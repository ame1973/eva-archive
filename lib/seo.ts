/**
 * SEO constants and structured-data builders.
 *
 * hreflang limitation (honest note): the eight languages are switched
 * client-side on a single URL per route (localStorage preference, as
 * in the original site — content/style parity requirement). Valid
 * hreflang requires a distinct crawlable URL per language, so we do
 * NOT emit hreflang alternates pointing every language at the same
 * URL: search engines ignore that pattern and it would misrepresent
 * the site structure. The languages are declared via og:locale /
 * og:locale:alternate and JSON-LD inLanguage instead. Real hreflang
 * becomes possible only with a future [locale] route segment
 * (22 views x 8 languages), which is a content-URL change needing
 * separate user approval.
 */
export const SITE_URL = 'https://eva.huanxiang.io';
export const SITE_NAME = 'EVA Archive';
export const LANGUAGES = ['en', 'zh-Hant', 'yue', 'zh-Hans', 'ja', 'ko', 'es', 'fr'] as const;

export function routePath(view: string): string {
  return view === 'home' ? '/' : `/${view}/`;
}

export function absoluteUrl(path: string): string {
  return SITE_URL + (path.startsWith('/') ? path : `/${path}`);
}

export interface PageJsonLdInput {
  view: string;
  name: string;
  description: string;
  image: string;
}

/** WebPage + BreadcrumbList for one route (English default, matching
 *  the server-rendered metadata; the client runtime re-applies
 *  title/meta in the reader's language). */
export function pageJsonLd({ view, name, description, image }: PageJsonLdInput): object {
  const url = absoluteUrl(routePath(view));
  const breadcrumb =
    view === 'home'
      ? [{ '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE_URL + '/' }]
      : [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE_URL + '/' },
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
        inLanguage: [...LANGUAGES],
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL + '/' },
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
