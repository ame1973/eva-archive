/**
 * Metadata for the English-only legal pages (/privacy/, /terms/).
 * They have no locale variants, so the hreflang cluster is just
 * English plus x-default pointing at the same URL — never
 * alternates for pages that do not exist.
 */
import type { EvaMetadata } from '../../lib/metadata';
import { absoluteUrl } from '../../lib/seo';

export function legalMetadata(
  path: '/privacy/' | '/terms/',
  title: string,
  description: string,
): EvaMetadata {
  const url = absoluteUrl(path);
  const img = '/assets/images/og-en.png';
  return {
    title: `${title} | EVA Archive`,
    description,
    alternates: {
      canonical: path,
      languages: { en: url, 'x-default': url },
    },
    robots: { index: true, follow: true, 'max-image-preview': 'large' },
    openGraph: {
      type: 'website',
      siteName: 'EVA Archive',
      title: `${title} | EVA Archive`,
      description,
      url,
      locale: 'en_US',
      alternateLocale: [],
      images: [{ url: img, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | EVA Archive`,
      description,
      images: [img],
    },
  };
}

export function legalJsonLd(
  path: '/privacy/' | '/terms/',
  title: string,
  description: string,
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: absoluteUrl(path),
    inLanguage: 'en',
    isPartOf: { '@id': 'https://eva.huanxiang.io/#website' },
  };
}
