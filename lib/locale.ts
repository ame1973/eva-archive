/**
 * Locale routing.
 *
 * English is the default language and keeps the original unprefixed
 * URLs (/, /story/, /news/<id>/, ...), which are also the x-default
 * alternates. Every other language has its own crawlable URL space
 * (/zh-Hant/story/, /ja/news/<id>/, ...), statically generated from
 * the same content. Content arrays keep the historical dictionary
 * order [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr] (DATA_LANGS);
 * Cantonese (yue) was removed from the rendered site on 2026-12-20
 * to cut build/render volume, so LANGS — every route, hreflang,
 * sitemap, feed and shard the site generates — no longer includes
 * it. The yue strings stay in the data (index 1) untouched, so
 * langIndex maps a rendered language to its dictionary position.
 * Legacy /yue/ URLs redirect to the zh-Hant equivalent (404 page
 * and preferences init), and a stored yue preference becomes
 * zh-Hant.
 */
export const DATA_LANGS = [
  'zh-Hant',
  'yue',
  'zh-Hans',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
] as const;

export const LANGS = [
  'zh-Hant',
  'zh-Hans',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = 'en';

/** Languages with a URL prefix (all except the English default). */
export const PREFIXED_LANGS: Lang[] = LANGS.filter(
  (lang) => lang !== DEFAULT_LANG,
);

export function isLang(value: string | null | undefined): value is Lang {
  return value != null && (LANGS as readonly string[]).includes(value);
}

export function isPrefixedLang(
  value: string | null | undefined,
): value is Lang {
  return isLang(value) && value !== DEFAULT_LANG;
}

export function langIndex(lang: Lang): number {
  return DATA_LANGS.indexOf(lang);
}

/** Pick a language's string from a dictionary-order array. */
export function pickLang(values: readonly string[], lang: Lang): string {
  return values[langIndex(lang)] || values[langIndex(DEFAULT_LANG)] || '';
}

/**
 * Localised form of an unprefixed site path: English keeps the path
 * as-is, other languages gain their prefix (/ja/ for the home page).
 */
export function localizedPath(path: string, lang: Lang): string {
  let clean = path.startsWith('/') ? path : `/${path}`;
  /* Idempotent: strip any existing locale prefix(es) first, so a
     path that was already localised (e.g. a related-content link
     passing through localizeHtml a second time) never gains a
     duplicated /zh-Hant/zh-Hant/ prefix. */
  for (;;) {
    const seg = clean.split('/')[1] ?? '';
    if (!isLang(seg) && seg !== 'yue') break;
    clean = clean.slice(seg.length + 1) || '/';
  }
  if (lang === DEFAULT_LANG) return clean;
  return clean === '/' ? `/${lang}/` : `/${lang}${clean}`;
}

/** Split a pathname into its locale prefix (if any) and the
 *  equivalent unprefixed path. */
export function splitLocalePath(pathname: string): {
  lang: Lang | null;
  path: string;
} {
  const seg = pathname.split('/').filter(Boolean)[0];
  if (seg === 'yue') {
    const rest = pathname.slice(seg.length + 1);
    return { lang: 'zh-Hant', path: rest === '' ? '/' : rest };
  }
  if (!isPrefixedLang(seg)) return { lang: null, path: pathname || '/' };
  const rest = pathname.slice(seg.length + 1);
  return { lang: seg, path: rest === '' ? '/' : rest };
}

/** The same page in another language, from any current pathname. */
export function pathInLang(pathname: string, lang: Lang): string {
  const path = splitLocalePath(pathname).path;
  return localizedPath(path, lang);
}

/**
 * hreflang alternates for an unprefixed path: one entry per
 * language (English at the unprefixed URL) plus x-default pointing
 * at the English default.
 */
export function languageAlternates(
  unprefixedPath: string,
): Record<string, string> {
  const alternates: Record<string, string> = {};
  for (const lang of LANGS) {
    alternates[lang] = localizedPath(unprefixedPath, lang);
  }
  alternates['x-default'] = unprefixedPath;
  return alternates;
}

/** Open Graph locale per language (dictionary order). */
export const OG_LOCALES: Record<Lang, string> = {
  'zh-Hant': 'zh_HK',
  'zh-Hans': 'zh_CN',
  en: 'en_US',
  ja: 'ja_JP',
  ko: 'ko_KR',
  es: 'es_ES',
  fr: 'fr_FR',
};
