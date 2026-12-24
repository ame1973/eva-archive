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

/** Title descriptors for entity detail pages (2026-12-24): people /
 *  codex / games / music titles are bare names, so the <title> adds
 *  a section descriptor carrying the work's full name in that
 *  language ("Rei Ayanami \u00b7 Evangelion character | EVA Archive").
 *  H1, URL and JSON-LD name stay the bare name. Scenes, news,
 *  collab and impact titles already describe their subject and get
 *  no descriptor. */
export const TITLE_DESCRIPTORS: Record<string, Record<Lang, string>> = {
  people: {
    en: 'Evangelion character', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u4eba\u7269',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u4eba\u7269', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u767b\u5834\u4eba\u7269',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \ub4f1\uc7a5\uc778\ubb3c', es: 'personaje de Evangelion',
    fr: "personnage d'Evangelion",
  },
  'codex:angel': {
    en: 'Evangelion Angel', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u4f7f\u5f92',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u4f7f\u5f92', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u4f7f\u5f92',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uc0ac\ub3c4', es: '\u00c1ngel de Evangelion',
    fr: "Ange d'Evangelion",
  },
  'codex:eva': {
    en: 'Evangelion unit', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb EVA \u6a5f\u9ad4',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb EVA \u673a\u4f53', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u6a5f\u4f53',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uae30\uccb4', es: 'unidad Evangelion',
    fr: 'unit\u00e9 Evangelion',
  },
  'codex:place': {
    en: 'Evangelion location', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u5730\u9ede',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u5730\u70b9', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u821e\u53f0',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uc7a5\uc18c', es: 'lugar de Evangelion',
    fr: "lieu d'Evangelion",
  },
  'codex:org': {
    en: 'Evangelion organization', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u7d44\u7e54',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u7ec4\u7ec7', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u7d44\u7e54',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uc870\uc9c1', es: 'organizaci\u00f3n de Evangelion',
    fr: "organisation d'Evangelion",
  },
  'codex:tech': {
    en: 'Evangelion term', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u7528\u8a9e',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u7528\u8bed', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u7528\u8a9e',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uc6a9\uc5b4', es: 't\u00e9rmino de Evangelion',
    fr: "terme d'Evangelion",
  },
  games: {
    en: 'Evangelion game', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u904a\u6232',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u6e38\u620f', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u30b2\u30fc\u30e0',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uac8c\uc784', es: 'juego de Evangelion',
    fr: 'jeu Evangelion',
  },
  music: {
    en: 'Evangelion music', 'zh-Hant': '\u65b0\u4e16\u7d00\u798f\u97f3\u6230\u58eb\u97f3\u6a02',
    'zh-Hans': '\u65b0\u4e16\u7eaa\u798f\u97f3\u6218\u58eb\u97f3\u4e50', ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3\u97f3\u697d',
    ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628 \uc74c\uc545', es: 'm\u00fasica de Evangelion',
    fr: "musique d'Evangelion",
  },
};
TITLE_DESCRIPTORS['codex:term'] = TITLE_DESCRIPTORS['codex:tech'];

/** Short descriptor form used when the full one would overflow the
 *  title length budget. */
const TITLE_DESCRIPTOR_SHORT: Record<Lang, string> = {
  en: 'Evangelion', 'zh-Hant': '\u798f\u97f3\u6230\u58eb', 'zh-Hans': '\u798f\u97f3\u6218\u58eb',
  ja: '\u30a8\u30f4\u30a1\u30f3\u30b2\u30ea\u30aa\u30f3', ko: '\uc5d0\ubc18\uac8c\ub9ac\uc628',
  es: 'Evangelion', fr: 'Evangelion',
};

/** Descriptor for a detail section/group, or undefined when the
 *  section gets none (news/collab/impact/scenes). */
export function titleDescriptor(
  section: string,
  group: string | undefined,
  lang: Lang,
): string | undefined {
  const key = section === 'codex' && group ? `codex:${group}` : section;
  return TITLE_DESCRIPTORS[key]?.[lang];
}

const LATIN_LANGS: ReadonlySet<Lang> = new Set(['en', 'es', 'fr']);

/** Detail-page <title>. Latin-script languages drop the site-name
 *  suffix when the title is already long (>80 chars) so search
 *  results keep the informative front. With a descriptor, the
 *  budget is 60 chars (Latin) / 32 chars (CJK): overflow drops the
 *  site suffix first, then shortens the descriptor; the name
 *  itself is never truncated. */
export function metaTitle(
  itemTitle: string,
  lang: Lang,
  descriptor?: string,
): string {
  if (!descriptor) {
    if (LATIN_LANGS.has(lang) && itemTitle.length > 80) return itemTitle;
    return `${itemTitle} | ${siteName(lang)}`;
  }
  const budget = LATIN_LANGS.has(lang) ? 60 : 32;
  const full = `${itemTitle} \u00b7 ${descriptor} | ${siteName(lang)}`;
  if (full.length <= budget) return full;
  const noSuffix = `${itemTitle} \u00b7 ${descriptor}`;
  if (noSuffix.length <= budget) return noSuffix;
  const short = `${itemTitle} \u00b7 ${TITLE_DESCRIPTOR_SHORT[lang]}`;
  if (short.length <= budget) return short;
  return itemTitle;
}

/** Meta description: Latin-script languages are capped at 160
 *  chars on a sentence boundary (word boundary + ellipsis when the
 *  first sentence is longer), instead of a hard 300-char cut that
 *  can end mid-sentence in search snippets. CJK languages keep the
 *  300-char cap; their descriptions are far shorter in practice. */
export function metaDescription(text: string, lang: Lang): string {
  if (!LATIN_LANGS.has(lang)) return text.slice(0, 300);
  if (text.length <= 160) return text;
  const head = text.slice(0, 160);
  const sentence = Math.max(
    head.lastIndexOf('. '),
    head.lastIndexOf('! '),
    head.lastIndexOf('? '),
  );
  if (sentence >= 80) return head.slice(0, sentence + 1);
  const word = head.lastIndexOf(' ', 157);
  return `${head.slice(0, word > 0 ? word : 157).trimEnd()}\u2026`;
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
  /** Listing entries for an ItemList node (2026-12-24). */
  items?: { name: string; url: string }[];
}

/** WebPage + BreadcrumbList for one route in one language. */
export function pageJsonLd({
  view,
  name,
  description,
  image,
  lang = DEFAULT_LANG,
  path,
  items,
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
        '@type': view === 'news' || view === 'collab' || items?.length ? 'CollectionPage' : 'WebPage',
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
      ...(items?.length ? [{
        '@type': 'ItemList',
        '@id': url + '#itemlist',
        numberOfItems: items.length,
        itemListElement: items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: item.name,
          url: absoluteUrl(item.url),
        })),
      }] : []),
    ],
  };
}
