// Astro build for EVA Archive (migration branch; the Next.js app
// stays in place until the Astro build is accepted).
//
// URL space is identical to the Next static export: English is the
// default locale and keeps the original unprefixed URLs, the other
// seven languages are locale-prefixed, and every page is a
// directory with an index.html (trailing-slash URLs).
import { defineConfig } from 'astro/config';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The pilgrimage map is a dynamic import, but Astro hoists its
 * MapLibre stylesheet into every page that loads the client bundle.
 * Only pilgrimage pages may carry that <link>; strip it elsewhere
 * after the build (the CSS file itself stays in dist/_astro).
 */
const pruneMapCss = {
  name: 'prune-map-css',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const root = dir.pathname;
      let pruned = 0;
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
            } else if (
              entry.name === 'index.html' &&
              !/(^|\/)pilgrimage\/index\.html$/.test(childRel)
            ) {
              const file = join(current, entry.name);
              const html = await readFile(file, 'utf8');
              const next = html.replace(
                /<link rel="stylesheet" href="\/_astro\/pilgrimage-map\.[^"]+\.css">/g,
                '',
              );
              if (next !== html) {
                await writeFile(file, next);
                pruned++;
              }
            }
          }
          active--;
        }
      };
      await Promise.all(Array.from({ length: 32 }, worker));
      logger.info(`prune-map-css: removed MapLibre CSS link from ${pruned} pages`);
    },
  },
};

export default defineConfig({
  site: 'https://eva.huanxiang.io',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // Tens of thousands of detail pages; render several at once.
    concurrency: 4,
  },
  // Collapse inter-tag whitespace: with tens of thousands of pages
  // the indentation alone was tens of MB of dist. No <pre> content
  // exists in the partials, so visible text is unaffected.
  compressHTML: true,
  integrations: [pruneMapCss],
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'zh-Hant', 'yue', 'zh-Hans', 'ja', 'ko', 'es', 'fr'],
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
});
