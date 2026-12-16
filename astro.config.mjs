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
 * Drop the quotes around attribute values that do not need them
 * (valid HTML: unquoted values may not contain whitespace or
 * " ' = < > `). Tag-aware scan: script/style contents are copied
 * verbatim, and quoted values containing ">" are respected.
 * Applied to slim pages only (detail + news pagination), where
 * ~100 attributes per page across ~36k pages made the quotes
 * alone several MB of dist.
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

/* Slim pages: detail + news pagination (not view pages, not the
   tiny redirect stubs written after the build). */
const SLIM_PAGE =
  /^(?:(?:zh-Hant|yue|zh-Hans|ja|ko|es|fr)\/)?(?:news|codex|impact|collab|scenes|people)\/[^/]+\/index\.html$/;

/**
 * Post-build page slimming, one walk over dist:
 * - The pilgrimage map is a dynamic import, but Astro hoists its
 *   MapLibre stylesheet into every page that loads the client
 *   bundle. Only pilgrimage pages may carry that <link>; strip it
 *   elsewhere (the CSS file itself stays in dist/_astro).
 * - Slim pages get attribute quotes dropped (see unquoteAttrs).
 */
const slimPages = {
  name: 'slim-pages',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const root = dir.pathname;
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
              let next = html;
              if (!/(^|\/)pilgrimage\/index\.html$/.test(childRel)) {
                next = next.replace(
                  /<link rel="stylesheet" href="\/_astro\/pilgrimage-map\.[^"]+\.css">/g,
                  '',
                );
                if (next !== html) pruned++;
              }
              if (SLIM_PAGE.test(childRel) && html.length > 2000) {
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
      logger.info(
        `slim-pages: removed MapLibre CSS link from ${pruned} pages, ` +
          `unquoted attributes on ${unquoted} slim pages`,
      );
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
  integrations: [slimPages],
  vite: {
    build: {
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
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'zh-Hant', 'yue', 'zh-Hans', 'ja', 'ko', 'es', 'fr'],
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
});
