import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { renderViewRoute, viewRouteMetadata } from '../../lib/route-pages';
import { PREFIXED_LANGS, isPrefixedLang } from '../../lib/locale';

/* Locale home pages: /zh-Hant/, /ja/, ... (English home is the
   unprefixed app/(en)/page.tsx; English views are app/(en)/[view]/.) */
export function generateStaticParams(): { locale: string }[] {
  return PREFIXED_LANGS.map((locale) => ({ locale }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return isPrefixedLang(locale) ? viewRouteMetadata('home', locale) : {};
}

export default async function LocaleHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isPrefixedLang(locale)) notFound();
  const rendered = renderViewRoute('home', locale);
  if (!rendered) notFound();
  return rendered;
}
