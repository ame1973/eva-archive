import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { compactClasses } from '../lib/class-names.ts';
import { writeOfflineAssets } from './offline-assets.mjs';
import { buildArchiveData } from './build-archive-data.mjs';


/**
 * Drop the quotes around attribute values that do not need them
 * (valid HTML: unquoted values may not contain whitespace or
 * " ' = < > `). Tag-aware scan: script/style contents are copied
 * verbatim, and quoted values containing ">" are respected.
 * Applied to every generated page, where ~100 attributes per
 * page across tens of thousands of pages made the quotes alone
 * several MB of dist.
 */
const SAFE_UNQUOTED = /^[^\s"'=<>`]+$/;
// Search the original string so Unicode case folding cannot shift offsets.
const RAW_END = Object.fromEntries(
  ['script', 'style', 'textarea', 'title'].map((name) => [name, new RegExp('</' + name + '>', 'ig')]),
);
// Only omit end tags beside an implicit close. Any intervening space
// belongs to the parent element.
const AFTER_LI = /<(?:li[ >]|\/(?:ul|ol)>)/y;
const AFTER_P = /<(?:p|h[1-6]|ul|ol|div|figure|section)[ >]/y;
function compactHtml(html) {
  let out = '';
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt);
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt);
      const stop = end === -1 ? html.length : end + 3;
      out += html.slice(lt, stop);
      i = stop;
      continue;
    }
    /* Find the end of this tag, respecting quoted values. */
    let j = lt + 1;
    let quote = null;
    while (j < html.length) {
      const ch = html[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j++;
    }
    const tag = html.slice(lt, Math.min(j + 1, html.length));
    i = j + 1;
    if (tag === '</li>' || tag === '</p>') {
      const next = tag === '</li>' ? AFTER_LI : AFTER_P;
      next.lastIndex = i;
      if (next.test(html)) continue;
    }
    // A plain ISO date is its own machine-readable value. Ranges and
    // localized labels still need the explicit datetime attribute.
    if (tag.startsWith('<time datetime=')) {
      const date = tag.match(/^<time datetime="(\d{4}-\d\d-\d\d)">$/);
      if (date && html.startsWith(date[1] + '</time>', i)) {
        out += '<time>';
        continue;
      }
    }
    out += tag.replace(
      /(\s[a-zA-Z-]+)="([^"]*)"/g,
      (_, name, value) => {
        if (name.slice(1) === 'class') value = compactClasses(value);
        if (value && SAFE_UNQUOTED.test(value)) return `${name}=${value}`;
        return `${name}="${value}"`;
      },
    );
    /* Text in these elements must remain verbatim. */
    const raw = tag.match(/^<(script|style|textarea|title)[\s>]/i);
    if (raw && !tag.endsWith('/>')) {
      const end = RAW_END[raw[1].toLowerCase()];
      end.lastIndex = i;
      const close = end.exec(html)?.index ?? html.length;
      out += html.slice(i, close);
      i = close;
    }
  }
  return out;
}

/**
 * Post-build page slimming, one walk over dist:
 * - The pilgrimage map is a dynamic import, but Astro hoists its
 *   MapLibre stylesheet into every page that loads the client
 *   bundle. Only pilgrimage pages may carry that <link>; strip it
 *   elsewhere (the CSS file itself stays in dist/_astro).
 * - Compact class names, optional tags, dates and attribute quotes (see compactHtml).
 */

/**
 * Dist image optimization: backfill batches add tens of MB of
 * source WebP per merge (tall infographics at 1000-1200px wide,
 * quality ~80), which pushed dist back over the 400MB budget
 * even after the HTML slimming. Source assets stay untouched
 * (main keeps the originals); the dist copies over 50KB are
 * capped at 900px wide and re-encoded at WebP quality 70 —
 * card display width is at most ~760px, and the lightbox still
 * gets a 900px image. Results are cached by content hash in
 * .cache/image-opt (CI caches that directory), so repeat builds
 * only process new or changed images. Animated WebP is skipped.
 */
const IMAGE_CACHE = join(process.cwd(), '.cache', 'image-opt');
async function optimizeImages(root, logger) {
  const dir = join(root, 'assets', 'images');
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return { count: 0, before: 0, after: 0 };
  }
  await mkdir(IMAGE_CACHE, { recursive: true });
  // The full-width cover is already encoded at each advertised srcset width.
  const targets = names.filter(
    (name) => name.endsWith('.webp') && !name.startsWith('eva-01-tokyo-3-'),
  );
  let count = 0;
  let before = 0;
  let after = 0;
  let index = 0;
  const worker = async () => {
    while (index < targets.length) {
      const name = targets[index++];
      const file = join(dir, name);
      const input = await readFile(file);
      if (input.length <= 50 * 1024) continue;
      const hash = createHash('sha256')
        .update(input)
        .update('cap900-q70')
        .digest('hex')
        .slice(0, 24);
      const cached = join(IMAGE_CACHE, `${hash}.webp`);
      let output;
      try {
        output = await readFile(cached);
      } catch {
        const image = sharp(input, { animated: true });
        const meta = await image.metadata();
        if ((meta.pages ?? 1) > 1) continue;
        output = await sharp(input)
          .resize({ width: 900, withoutEnlargement: true })
          .webp({ quality: 70 })
          .toBuffer();
        await writeFile(cached, output);
      }
      if (output.length < input.length) {
        await writeFile(file, output);
        count++;
        before += input.length;
        after += output.length;
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { count, before, after };
}

export const slimPages = (production) => ({
  name: 'slim-pages',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      /* fileURLToPath, not dir.pathname: the pathname of a file
         URL is not a native path on Windows (ENOENT). */
      let since = performance.now();
      const report = (name) => {
        logger.info(name + ' ' + Math.round(performance.now() - since) + ' ms');
        since = performance.now();
      };
      const root = fileURLToPath(dir);
      const shells = new Map();
      for (const name of await readdir(join(root, 'shell'))) {
        if (!/^[a-zA-Z-]+\.js$/.test(name)) continue;
        const bytes = await readFile(join(root, 'shell', name));
        const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
        const hashed = name.replace('.js', '.' + digest + '.js');
        shells.set(name, hashed);
        await writeFile(join(root, 'shell', hashed), bytes);
      }
      let pruned = 0;
      let compacted = 0;
      const queue = [['', root]];
      let active = 0;
      const worker = async () => {
        while (queue.length || active > 0) {
          if (!queue.length) {
            await new Promise((resolve) => setTimeout(resolve, 5));
            continue;
          }
          active++;
          const [rel, current] = queue.pop();
          for (const entry of await readdir(current, {
            withFileTypes: true,
          })) {
            const childRel = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
              queue.push([childRel, join(current, entry.name)]);
            } else if (entry.name === 'index.html') {
              const file = join(current, entry.name);
              const html = await readFile(file, 'utf8');
              let next = html.replace(/src="\/shell\/([a-zA-Z-]+\.js)"/,
                (_, name) => 'src="/shell/' + shells.get(name) + '"');
              if (!/(^|\/)pilgrimage\/index\.html$/.test(childRel)) {
                next = next.replace(
                  /<link rel="stylesheet" href="\/_astro\/pilgrimage-map\.[^"]+\.css">/g,
                  '',
                );
                if (html.includes('pilgrimage-map.')) pruned++;
              }
              if (html.length > 2000) {
                const slimmed = compactHtml(next);
                if (slimmed !== next) compacted++;
                next = slimmed;
              }
              if (next !== html) await writeFile(file, next);
            }
          }
          active--;
        }
      };
      await Promise.all(Array.from({ length: 32 }, worker));
      report('compact HTML');
      await buildArchiveData(root, { production });
      report('archive data');
      await writeOfflineAssets(root);
      report('offline assets');
      const images = await optimizeImages(root, logger);
      report('images');
      logger.info(
        `slim-pages: removed MapLibre CSS link from ${pruned} pages, ` +
          `compacted markup on ${compacted} pages, ` +
          `optimized ${images.count} images ` +
          `(${(images.before / 1e6).toFixed(1)}MB -> ` +
          `${(images.after / 1e6).toFixed(1)}MB)`,
      );
    },
  },
});
