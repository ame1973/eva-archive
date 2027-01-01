// Astro build for EVA Archive.
//
// English uses the site root. Other published locales use a URL prefix.
// lib/locale.ts defines the locales emitted by the static route generator.
import { DEFAULT_LANG, LANGS, SITE_URL } from './lib/config.ts';
import { defineConfig } from 'astro/config';
import { compactClassPlugin } from './scripts/compact-classes.mjs';
import { prepareAssets } from './scripts/prepare-assets.mjs';
import { slimPages } from './scripts/slim-pages.mjs';

await prepareAssets();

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
  integrations: [slimPages(!!DATA_BASE)],
  vite: {
    plugins: [compactClassPlugin],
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
