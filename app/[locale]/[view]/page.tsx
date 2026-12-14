import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { renderViewRoute, viewRouteMetadata } from '../../../lib/route-pages';
import { PREFIXED_LANGS, isPrefixedLang } from '../../../lib/locale';
import { VIEWS } from '../../../lib/navigation';

/* Locale-prefixed main views: /ja/story/, /zh-Hant/news/, ...
   (locale home is app/[locale]/page.tsx). */
export function generateStaticParams(): { locale: string; view: string }[] {
  return PREFIXED_LANGS.flatMap((locale) =>
    VIEWS.filter((view) => view !== 'home').map((view) => ({ locale, view })),
  );
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; view: string }>;
}): Promise<Metadata> {
  const { locale, view } = await params;
  return isPrefixedLang(locale) ? viewRouteMetadata(view, locale) : {};
}

export default async function LocaleViewPage({
  params,
}: {
  params: Promise<{ locale: string; view: string }>;
}) {
  const { locale, view } = await params;
  if (!isPrefixedLang(locale)) notFound();
  const rendered = renderViewRoute(view, locale);
  if (!rendered) notFound();
  return rendered;
}
