import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { renderViewRoute, viewRouteMetadata } from '../../lib/route-pages';
import { PREFIXED_LANGS, isPrefixedLang } from '../../lib/locale';
import { VIEWS } from '../../lib/navigation';

/**
 * One segment, two route families (Next allows a single dynamic
 * segment name per level): a locale prefix is that language's home
 * page (/ja/), anything else is an unprefixed English view
 * (/story/). Home in English is app/page.tsx.
 */
export function generateStaticParams(): { locale: string }[] {
  return [
    ...PREFIXED_LANGS.map((locale) => ({ locale })),
    ...VIEWS.filter((view) => view !== 'home').map((locale) => ({
      locale,
    })),
  ];
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return isPrefixedLang(locale)
    ? viewRouteMetadata('home', locale)
    : viewRouteMetadata(locale);
}

export default async function LocaleOrViewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const rendered = isPrefixedLang(locale)
    ? renderViewRoute('home', locale)
    : renderViewRoute(locale);
  if (!rendered) notFound();
  return rendered;
}
