// Astro build for EVA Archive.
//
// English uses the site root. Other published locales use a URL prefix.
// lib/locale.ts defines the locales emitted by the static route generator.
import { DEFAULT_LANG, LANGS, SITE_URL } from './lib/config.ts';
import { defineConfig } from 'astro/config';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { prepareAssets } from './scripts/prepare-assets.mjs';
import { buildCards } from './scripts/share-cards.mjs';

await prepareAssets();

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
function unquoteAttrs(html) {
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
    out += tag.replace(
      /(\s[a-zA-Z-]+)="([^"]*)"/g,
      (whole, name, value) =>
        value && SAFE_UNQUOTED.test(value) ? `${name}=${value}` : whole,
    );
    i = j + 1;
    /* Script/style bodies are not markup: copy verbatim. */
    const raw = tag.match(/^<(script|style)[\s>]/i);
    if (raw && !tag.endsWith('/>')) {
      const close = html.toLowerCase().indexOf(`</${raw[1].toLowerCase()}>`, i);
      if (close !== -1) {
        out += html.slice(i, close);
        i = close;
      }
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
 * - Pages get attribute quotes dropped (see unquoteAttrs).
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

const slimPages = {
  name: 'slim-pages',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      /* fileURLToPath, not dir.pathname: the pathname of a file
         URL is not a native path on Windows (ENOENT). */
      const root = fileURLToPath(dir);
      const cards = new Map();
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
      let unquoted = 0;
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
              const card = html.match(/property="og:image" content="[^"]*\/og\/([a-f0-9]{16})\.jpg"/);
              if (card) {
                const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)[1]);
                const article = graph['@graph'].find((node) => node['@type'] === 'Article');
                cards.set(card[1], {
                  headline: article.headline,
                  section: childRel.split('/').at(-3),
                  date: article.datePublished,
                  lang: article.inLanguage,
                });
              }
              if (!/(^|\/)pilgrimage\/index\.html$/.test(childRel)) {
                next = next.replace(
                  /<link rel="stylesheet" href="\/_astro\/pilgrimage-map\.[^"]+\.css">/g,
                  '',
                );
                if (html.includes('pilgrimage-map.')) pruned++;
              }
              if (html.length > 2000) {
                const slimmed = unquoteAttrs(next);
                if (slimmed !== next) unquoted++;
                next = slimmed;
              }
              if (next !== html) await writeFile(file, next);
            }
          }
          active--;
        }
      };
      await Promise.all(Array.from({ length: 32 }, worker));
      const production = !!DATA_BASE || root.includes('data-probe-dist');
      await buildCards(root, cards, production);
      const workerPath = join(root, 'sw.js');
      const workerSource = await readFile(workerPath, 'utf8');
      const version = createHash('sha256').update(workerSource)
        .update((await readdir(join(root, '_astro'))).sort().join('/'))
        .update(await readFile(join(root, 'offline.html'))).digest('hex').slice(0, 12);
      const core = (await readdir(join(root, '_astro'))).filter((name) =>
        /^(client|boot|page-runtime|preload-helper|pwa|bookmarks|offline|lists|share|data-base|i18n|locale|eva|icons|cdn-image|zh-Hans|zh-Hant|ja|ko|es|fr|en)\.[\w-]+\.js$/.test(name),
      ).map((name) => '/_astro/' + name);
      await writeFile(join(root, 'offline-assets.json'), JSON.stringify(core));
      await writeFile(workerPath, workerSource.replace('__EVA_VERSION__', version)
        .replace('/* build:core */ []', JSON.stringify(core)));
      const images = await optimizeImages(root, logger);
      logger.info(
        `slim-pages: removed MapLibre CSS link from ${pruned} pages, ` +
          `unquoted attributes on ${unquoted} pages, ` +
          `optimized ${images.count} images ` +
          `(${(images.before / 1e6).toFixed(1)}MB -> ` +
          `${(images.after / 1e6).toFixed(1)}MB)`,
      );
    },
  },
};

/* Versioned data CDN base for the build-generated JSON data
   (search/list shards, bookmark metadata, sidebar pools),
   embedded into the client bundle as __EVA_DATA_BASE__
   (lib/data-base.ts). The Pages workflow sets DATA_BASE to
   https://data.cdn.huanxiang.io/v1/<content-hash> for the data
   version it deploys alongside the site; unset (local dev, CI)
   the client reads the same-origin /data/ tree from dist/.
   A malformed value fails the build rather than shipping a
   site whose data fetches all miss. */
const DATA_BASE = process.env.DATA_BASE ?? '';
if (
  DATA_BASE &&
  !/^https:\/\/data\.cdn\.huanxiang\.io\/v1\/[a-f0-9]{8,64}$/.test(DATA_BASE)
) {
  throw new Error(
    `DATA_BASE must be https://data.cdn.huanxiang.io/v1/<hash>, got: ${DATA_BASE}`,
  );
}

export default defineConfig({
  site: SITE_URL,
  trailingSlash: 'always',
  build: {
    inlineStylesheets: 'never',
    format: 'directory',
    // Tens of thousands of detail pages; render several at once.
    concurrency: 4,
  },
  // Collapse inter-tag whitespace: with tens of thousands of pages
  // the indentation alone was tens of MB of dist. No <pre> content
  // exists in the partials, so visible text is unaffected. Keep
  // `true` (HTML-aware, preserves a space between inline elements)
  // rather than the Astro 7 default 'jsx', which strips that space.
  compressHTML: true,
  // Render static pages across CPU cores instead of one. In a
  // benchmark on the 4-core GitHub Actions runner the build step
  // dropped from 46s to 33s (~29% faster) with identical output;
  // the extra memory (~0.8GB peak) fits the runner's 16GB easily.
  experimental: { parallelPrerender: true },
  integrations: [slimPages],
  vite: {
    define: {
      __EVA_DATA_BASE__: JSON.stringify(DATA_BASE),
    },
    environments: {
      client: {
        build: {
          assetsInlineLimit: 0,
          // Vite 8 minifies CSS with Lightning CSS; without a
          // target it assumes the latest browsers and drops
          // vendor prefixes (e.g. -webkit-line-clamp) that older
          // Safari still needs. These are Vite's default targets.
          cssTarget: [
            'chrome111',
            'edge111',
            'firefox114',
            'safari16.4',
            'ios16.4',
          ],
          rollupOptions: {
            output: {
              /* The client entry chunk name is repeated in every
                 generated page's script tag; Astro's default
                 (BaseLayout.astro_astro_type_script_index_0_lang)
                 cost ~1.6MB of dist across ~36k pages. */
              entryFileNames: (chunk) =>
                chunk.name.includes('BaseLayout')
                  ? '_astro/client.[hash].js'
                  : '_astro/[name].[hash].js',
            },
          },
        },
      },
    },
  },
  i18n: {
    defaultLocale: DEFAULT_LANG,
    locales: [...LANGS],
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
});
