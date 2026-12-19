/**
 * SEO constants and structured-data builders.
 *
 * Each language has its own crawlable URL (English unprefixed, the
 * rest locale-prefixed — see lib/locale.ts), so every route emits a
 * self-canonical for its language plus hreflang alternates for all
 * eight languages and x-default. The sitemap carries the same
 * alternates per URL.
 */
import {
  DEFAULT_LANG,
  LANGS,
  languageAlternates,
  localizedPath,
  type Lang,
} from './locale';

export const SITE_URL = 'https://eva.huanxiang.io';
export const SITE_NAME = 'EVA Archive';
/* One WebSite entity for the whole subdomain: the full node (name,
   url, alternate names) is declared once on the root homepage in
   BaseLayout, and every page references it by @id. Google reads a
   single site name per subdomain from that root node, so locale
   homepages must not declare their own WebSite name/url. */
export const SITE_ID = `${SITE_URL}/#website`;

export const SITE_NAMES: Record<Lang, string> = {
  en: 'EVA Archive',
  'zh-Hant': 'EVA 檔案',
  yue: 'EVA 檔案',
  'zh-Hans': 'EVA 档案',
  ja: 'EVA アーカイブ',
  ko: 'EVA 아카이브',
  es: 'Archivo EVA',
  fr: 'Archives EVA',
};

export function siteName(lang: Lang = DEFAULT_LANG): string {
  return SITE_NAMES[lang];
}
export const LANGUAGES = LANGS;

export function routePath(view: string, lang: Lang = DEFAULT_LANG): string {
  return localizedPath(view === 'home' ? '/' : `/${view}/`, lang);
}

export function absoluteUrl(path: string): string {
  /* Already-absolute URLs (CDN image URLs) pass through. */
  if (/^https?:\/\//.test(path)) return path;
  return SITE_URL + (path.startsWith('/') ? path : `/${path}`);
}

/** Absolute hreflang alternates for an unprefixed path, for the
 *  metadata `alternates.languages` field. */
export function absoluteLanguageAlternates(
  unprefixedPath: string,
): Record<string, string> {
  const alternates = languageAlternates(unprefixedPath);
  for (const key of Object.keys(alternates)) {
    alternates[key] = absoluteUrl(alternates[key]);
  }
  return alternates;
}

export interface PageJsonLdInput {
  view: string;
  name: string;
  description: string;
  image: string;
  lang?: Lang;
}

/** WebPage + BreadcrumbList for one route in one language. */
export function pageJsonLd({
  view,
  name,
  description,
  image,
  lang = DEFAULT_LANG,
}: PageJsonLdInput): object {
  const url = absoluteUrl(routePath(view, lang));
  const homeUrl = absoluteUrl(routePath('home', lang));
  const breadcrumb =
    view === 'home'
      ? [{ '@type': 'ListItem', position: 1, name: siteName(lang), item: homeUrl }]
      : [
          { '@type': 'ListItem', position: 1, name: siteName(lang), item: homeUrl },
          { '@type': 'ListItem', position: 2, name, item: url },
        ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': view === 'news' ? 'CollectionPage' : 'WebPage',
        '@id': url + '#webpage',
        url,
        name,
        description,
        inLanguage: lang,
        isPartOf: { '@id': SITE_ID },
        primaryImageOfPage: absoluteUrl(image),
        breadcrumb: { '@id': url + '#breadcrumb' },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': url + '#breadcrumb',
        itemListElement: breadcrumb,
      },
    ],
  };
}
