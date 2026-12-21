/**
 * SEO constants and structured-data builders.
 *
 * Each language has its own crawlable URL (English unprefixed, the
 * rest locale-prefixed — see lib/locale.ts), so every route emits a
 * self-canonical for its language plus hreflang alternates for all
 * seven languages and x-default. The sitemap carries the same
 * alternates per URL.
 */
import {
  DEFAULT_LANG,
  LANGS,
  languageAlternates,
  localizedPath,
  type Lang,
} from './locale';

import { SITE_URL } from './config';
export { SITE_URL };
export const SITE_NAME = 'EVA Archive';
/* One WebSite entity for the whole subdomain: the full node (name,
   url, alternate names) is declared once on the root homepage in
   BaseLayout, and every page references it by @id. Google reads a
   single site name per subdomain from that root node, so locale
   homepages must not declare their own WebSite name/url. */
export const SITE_ID = `${SITE_URL}/#website`;
/* The archive itself as Article author/publisher (Huan, 2026-12-20:
   the organisation, never a personal identity). Declared as a node
   in the full detail graph; the concise slim form inlines it. */
export const ORG_ID = `${SITE_URL}/#organization`;
export const ORGANIZATION = {
  '@type': 'Organization',
  '@id': ORG_ID,
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/assets/images/logo.png`,
};

export const SITE_NAMES: Record<Lang, string> = {
  en: 'EVA Archive',
  'zh-Hant': 'EVA 檔案',
  'zh-Hans': 'EVA 档案',
  ja: 'EVA アーカイブ',
  ko: 'EVA 아카이브',
  es: 'Archivo EVA',
  fr: 'Archives EVA',
};

export function siteName(lang: Lang = DEFAULT_LANG): string {
  return SITE_NAMES[lang];
}

/** Detail-page <title>: the site-name suffix is dropped when the
 *  English title is already long (>80 chars), so search results
 *  keep the informative front of the title instead of truncating
 *  it for the suffix. Other languages keep the suffix. */
export function metaTitle(itemTitle: string, lang: Lang): string {
  if (lang === 'en' && itemTitle.length > 80) return itemTitle;
  return `${itemTitle} | ${siteName(lang)}`;
}

/** Meta description: English is capped at 160 chars on a sentence
 *  boundary (word boundary + ellipsis when the first sentence is
 *  longer), instead of a hard 300-char cut that can end
 *  mid-sentence in search snippets. Other languages keep the
 *  300-char cap; their descriptions are far shorter in practice. */
export function metaDescription(text: string, lang: Lang): string {
  if (lang !== 'en') return text.slice(0, 300);
  if (text.length <= 160) return text;
  const head = text.slice(0, 160);
  const sentence = Math.max(
    head.lastIndexOf('. '),
    head.lastIndexOf('! '),
    head.lastIndexOf('? '),
  );
  if (sentence >= 80) return head.slice(0, sentence + 1);
  const word = head.lastIndexOf(' ', 157);
  return `${head.slice(0, word > 0 ? word : 157).trimEnd()}…`;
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
  path?: string;
}

/** WebPage + BreadcrumbList for one route in one language. */
export function pageJsonLd({
  view,
  name,
  description,
  image,
  lang = DEFAULT_LANG,
  path,
}: PageJsonLdInput): object {
  const url = absoluteUrl(path ?? routePath(view, lang));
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
        '@type': view === 'news' || view === 'collab' ? 'CollectionPage' : 'WebPage',
        '@id': url + '#webpage',
        url,
        name,
        description,
        inLanguage: lang,
        isPartOf: { '@id': SITE_ID },
        primaryImageOfPage: absoluteUrl(image),
        ...(view === 'home' ? {} : { breadcrumb: { '@id': url + '#breadcrumb' } }),
      },
      ...(view === 'home' ? [] : [{
        '@type': 'BreadcrumbList',
        '@id': url + '#breadcrumb',
        itemListElement: breadcrumb,
      }]),
    ],
  };
}
