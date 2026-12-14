import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  DETAIL_SECTIONS,
  isDetailSection,
  newsRouteMetadata,
  renderDetailRoute,
  renderNewsRoute,
  detailRouteMetadata,
} from '../../../../lib/route-pages';
import { detailItems } from '../../../../lib/details';
import { PREFIXED_LANGS, isPrefixedLang } from '../../../../lib/locale';

/**
 * Locale-prefixed detail pages (/ja/news/<id>/, /fr/codex/<id>/,
 * ...), mirroring the unprefixed detail routes. News pagination
 * has no locale forms (see pathInLang in lib/locale.ts).
 */
export function generateStaticParams(): {
  locale: string;
  view: string;
  id: string;
}[] {
  const details = DETAIL_SECTIONS.flatMap((section) =>
    detailItems(section).map((item) => ({ view: section, id: item.id })),
  );
  return PREFIXED_LANGS.flatMap((locale) =>
    details.map((entry) => ({ locale, ...entry })),
  );
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; view: string; id: string }>;
}): Promise<Metadata> {
  const { locale, view, id } = await params;
  if (!isPrefixedLang(locale) || !isDetailSection(view)) return {};
  return view === 'news'
    ? newsRouteMetadata(id, locale)
    : detailRouteMetadata(view, id, locale);
}

export default async function LocaleDetailPage({
  params,
}: {
  params: Promise<{ locale: string; view: string; id: string }>;
}) {
  const { locale, view, id } = await params;
  if (!isPrefixedLang(locale) || !isDetailSection(view)) notFound();
  const rendered =
    view === 'news'
      ? renderNewsRoute(id, locale)
      : renderDetailRoute(view, id, locale);
  if (!rendered) notFound();
  return rendered;
}
