import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  collabRedirectMetadata,
  DETAIL_SECTIONS,
  isMovedCollabId,
  renderCollabRedirect,
  isDetailSection,
  newsRouteMetadata,
  renderDetailRoute,
  renderNewsRoute,
  detailRouteMetadata,
} from '../../../../lib/route-pages';
import { detailItems } from '../../../../lib/details';
import { NEWS_PAGES } from '../../../../lib/news';
import { PREFIXED_LANGS, isPrefixedLang } from '../../../../lib/locale';

/**
 * Locale-prefixed detail pages (/ja/news/<id>/, /fr/codex/<id>/,
 * ...), mirroring the unprefixed detail routes, plus locale news
 * pagination (/ja/news/2/ ...), each rendering only its own slice
 * of cards.
 */
export function generateStaticParams(): {
  locale: string;
  view: string;
  id: string;
}[] {
  /* Real detail pages only. Old code-id URLs and moved-collab
     impact URLs are tiny post-build redirect stubs
     (scripts/generate-redirects.mjs), not Next routes: as routes
     they doubled the static page count (~35k shell pages). */
  const details = DETAIL_SECTIONS.flatMap((section) =>
    detailItems(section).map((item) => ({ view: section, id: item.slug })),
  );
  const newsPages = Array.from({ length: NEWS_PAGES }, (_, i) => ({
    view: 'news',
    id: String(i + 1),
  }));
  return PREFIXED_LANGS.flatMap((locale) =>
    [...details, ...newsPages].map((entry) => ({ locale, ...entry })),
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
  if (view === 'impact' && isMovedCollabId(id))
    return collabRedirectMetadata(id, locale);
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
  if (view === 'impact' && isMovedCollabId(id))
    return renderCollabRedirect(id, locale);
  const rendered =
    view === 'news'
      ? renderNewsRoute(id, locale)
      : renderDetailRoute(view, id, locale);
  if (!rendered) notFound();
  return rendered;
}
