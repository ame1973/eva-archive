/**
 * Stage the build-generated JSON data tree for the data CDN
 * (Cloudflare Pages project huanxiang-eva-data, served at
 * data.cdn.huanxiang.io).
 *
 * The data tree (dist/data: search shards, list shards, bookmark
 * metadata, detail-sidebar pools) is content-hashed and deployed
 * under /v1/<hash>/, so every deploy's HTML/JS can embed an
 * immutable DATA_BASE for exactly the data it was built with.
 * /v1/current.json points at the current hash for the client's
 * retired-version fallback (lib/data-base.ts).
 *
 * The last three versions are kept in each deployment: the
 * previous versions are restored from the Actions cache
 * (--cache dir) and staged alongside the current one, so pages
 * cached from the last few deploys keep working. A cache miss
 * stages only the current version and still succeeds.
 *
 * Usage:
 *   node scripts/stage-data-cdn.mjs --generate <stagingDir> [--cache <dir>]
 *   node scripts/stage-data-cdn.mjs <dataDir> <stagingDir> [--cache <dir>]
 *   node scripts/stage-data-cdn.mjs --print-hash <dataDir>
 *
 * Prints hash/data_base/files/bytes and, in GitHub Actions,
 * writes them to $GITHUB_OUTPUT.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const DATA_ORIGIN = 'https://data.cdn.huanxiang.io';
export const KEEP_VERSIONS = 3;
const HASH_LENGTH = 16;

/**
 * _headers for the data deployment. Version directories are
 * immutable and cache forever; current.json is the mutable
 * pointer and caches for a minute. The :version placeholder
 * requires a path segment after the version, so the immutable
 * rule can never match /v1/current.json itself. CORS is scoped
 * to the site origin: only eva.huanxiang.io reads this data.
 */
export function headersFile() {
  return [
    '/v1/current.json',
    '  Cache-Control: public, max-age=60',
    '  Access-Control-Allow-Origin: https://eva.huanxiang.io',
    '/v1/:version/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  Access-Control-Allow-Origin: https://eva.huanxiang.io',
    '',
  ].join('\n');
}

/** Sorted relative file paths under dir (POSIX separators). */
function listFiles(dir, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...listFiles(path.join(dir, entry.name), childRel));
    } else if (entry.isFile()) {
      out.push(childRel);
    }
  }
  return out.sort();
}

/**
 * Content hash of a data tree: sha256 over each file's relative
 * path and bytes (length-prefixed so boundaries cannot blur),
 * truncated to HASH_LENGTH hex chars. Deterministic for
 * identical trees, which the workflow relies on to prove the
 * final build's data matches the staged copy.
 */
export function hashDataTree(dir) {
  const files = listFiles(dir);
  const hash = createHash('sha256');
  let bytes = 0;
  for (const rel of files) {
    const content = fs.readFileSync(path.join(dir, rel));
    bytes += content.length;
    hash.update(rel);
    hash.update('\0');
    hash.update(String(content.length));
    hash.update('\0');
    hash.update(content);
    hash.update('\0');
  }
  return {
    hash: hash.digest('hex').slice(0, HASH_LENGTH),
    files: files.length,
    bytes,
    list: files,
  };
}

/** Copy (hardlink when possible) every file of src into dest. */
function copyTree(src, dest, files = listFiles(src)) {
  for (const rel of files) {
    const from = path.join(src, rel);
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    try {
      fs.linkSync(from, to);
    } catch {
      fs.copyFileSync(from, to);
    }
  }
}

/**
 * Previous version hashes from the cache dir, newest first.
 * Any cache problem (missing, corrupt, unreadable) reads as
 * "no previous versions" — retention is best-effort and must
 * never fail a deploy.
 */
function cachedVersions(cacheDir) {
  try {
    const order = JSON.parse(
      fs.readFileSync(path.join(cacheDir, 'versions.json'), 'utf8'),
    );
    if (!Array.isArray(order)) return [];
    return order.filter(
      (hash) =>
        typeof hash === 'string' &&
        /^[a-f0-9]{8,64}$/.test(hash) &&
        fs.existsSync(path.join(cacheDir, 'versions', hash)),
    );
  } catch {
    return [];
  }
}

function stage(dataDir, stagingDir, cacheDir) {
  const current = hashDataTree(dataDir);
  if (!current.files) {
    throw new Error(`no data files under ${dataDir}`);
  }

  /* Previous versions to retain alongside the current one. */
  const previous = cacheDir
    ? cachedVersions(cacheDir)
        .filter((hash) => hash !== current.hash)
        .slice(0, KEEP_VERSIONS - 1)
    : [];

  fs.rmSync(stagingDir, { recursive: true, force: true });
  copyTree(
    dataDir,
    path.join(stagingDir, 'v1', current.hash),
    current.list,
  );
  const retained = [];
  for (const hash of previous) {
    try {
      copyTree(
        path.join(cacheDir, 'versions', hash),
        path.join(stagingDir, 'v1', hash),
      );
      retained.push(hash);
    } catch (error) {
      console.warn(
        `warning: could not stage previous data version ${hash}: ${error.message}`,
      );
    }
  }

  const dataBase = `${DATA_ORIGIN}/v1/${current.hash}`;
  fs.writeFileSync(
    path.join(stagingDir, 'v1', 'current.json'),
    JSON.stringify(
      {
        version: current.hash,
        base: dataBase,
        files: current.files,
        bytes: current.bytes,
      },
      null,
      2,
    ) + '\n',
  );
  fs.writeFileSync(path.join(stagingDir, '_headers'), headersFile());

  if (fs.existsSync(path.join(dataDir, 'cards'))) {
    fs.copyFileSync(fileURLToPath(new URL('./card-worker.mjs', import.meta.url)), path.join(stagingDir, '_worker.js'));
    fs.writeFileSync(path.join(stagingDir, '_routes.json'), JSON.stringify({
      version: 1,
      include: [current.hash, ...retained].map((hash) => '/v1/' + hash + '/og/*'),
      exclude: [],
    }));
  }

  /* Refresh the cache: current version first, then the retained
     previous ones; anything older drops out of the next deploy. */
  if (cacheDir) {
    try {
      const keep = [current.hash, ...retained];
      const versionsDir = path.join(cacheDir, 'versions');
      fs.mkdirSync(versionsDir, { recursive: true });
      const cachedCurrent = path.join(versionsDir, current.hash);
      if (!fs.existsSync(cachedCurrent)) {
        copyTree(dataDir, cachedCurrent, current.list);
      }
      for (const entry of fs.readdirSync(versionsDir)) {
        if (!keep.includes(entry)) {
          fs.rmSync(path.join(versionsDir, entry), {
            recursive: true,
            force: true,
          });
        }
      }
      fs.writeFileSync(
        path.join(cacheDir, 'versions.json'),
        JSON.stringify(keep) + '\n',
      );
    } catch (error) {
      console.warn(
        `warning: could not refresh data version cache: ${error.message}`,
      );
    }
  }

  return { ...current, dataBase, retained };
}

function main(argv) {
  if (argv[0] === '--print-hash') {
    console.log(hashDataTree(argv[1]).hash);
    return;
  }
  const [dataDir, stagingDir, ...rest] = argv;
  if (!dataDir || !stagingDir) {
    console.error(
      'usage: stage-data-cdn.mjs <dataDir> <stagingDir> [--cache <dir>]',
    );
    process.exit(2);
  }
  let cacheDir = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--cache') cacheDir = rest[++i];
  }
  const result = stage(dataDir, stagingDir, cacheDir);
  console.log(`data version ${result.hash}`);
  console.log(`data_base ${result.dataBase}`);
  console.log(`files ${result.files}`);
  console.log(`bytes ${result.bytes}`);
  console.log(
    `retained previous versions: ${result.retained.join(', ') || '(none)'}`,
  );
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `hash=${result.hash}`,
        `data_base=${result.dataBase}`,
        `files=${result.files}`,
        `bytes=${result.bytes}`,
        '',
      ].join('\n'),
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--generate') {
    const { buildArchiveData } = await import('./build-archive-data.mjs');
    fs.mkdirSync('.cache', { recursive: true });
    const root = fs.mkdtempSync('.cache/archive-data-');
    try {
      await buildArchiveData(root, { stage: true, production: true });
      main([path.join(root, 'data'), ...args.slice(1)]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  } else {
    main(args);
  }
}
