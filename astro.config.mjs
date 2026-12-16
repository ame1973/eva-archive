// Astro build for EVA Archive (migration branch; the Next.js app
// stays in place until the Astro build is accepted).
//
// URL space is identical to the Next static export: English is the
// default locale and keeps the original unprefixed URLs, the other
// seven languages are locale-prefixed, and every page is a
// directory with an index.html (trailing-slash URLs).
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://eva.huanxiang.io',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // Tens of thousands of detail pages; render several at once.
    concurrency: 4,
  },
  // Page bodies are verbatim content partials whose whitespace is
  // part of the current site's markup; do not rewrite it.
  compressHTML: false,
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'zh-Hant', 'yue', 'zh-Hans', 'ja', 'ko', 'es', 'fr'],
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
});
