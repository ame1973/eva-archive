/**
 * Metadata for the legal pages (/privacy/, /terms/). The body is
 * English in every locale, but each language has its own route so
 * the shell stays in the reader's language; canonical is
 * self-referencing per locale with a full hreflang cluster.
 */
import type { EvaMetadata } from '../../lib/metadata';
import { LANGS, OG_LOCALES, localizedPath, type Lang } from '../../lib/locale';
import { absoluteLanguageAlternates, absoluteUrl, siteName } from '../../lib/seo';

export function legalMetadata(
  kind: 'privacy' | 'terms',
  title: string,
  description: string,
  lang: Lang,
): EvaMetadata {
  const unprefixed = `/${kind}/`;
  const canonical = localizedPath(unprefixed, lang);
  const img = `/assets/images/og-${lang}.png`;
  return {
    title: `${title} | ${siteName(lang)}`,
    description,
    alternates: {
      canonical,
      languages: absoluteLanguageAlternates(unprefixed),
    },
    robots: { index: true, follow: true, 'max-image-preview': 'large' },
    openGraph: {
      type: 'website',
      siteName: siteName(lang),
      title: `${title} | ${siteName(lang)}`,
      description,
      url: absoluteUrl(canonical),
      locale: OG_LOCALES[lang],
      alternateLocale: LANGS.filter((l) => l !== lang).map(
        (l) => OG_LOCALES[l],
      ),
      images: [{ url: img, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${siteName(lang)}`,
      description,
      images: [img],
    },
  };
}

export function legalJsonLd(
  kind: 'privacy' | 'terms',
  title: string,
  description: string,
  lang: Lang,
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: absoluteUrl(localizedPath(`/${kind}/`, lang)),
    inLanguage: lang,
    isPartOf: { '@id': 'https://eva.huanxiang.io/#website' },
  };
}
