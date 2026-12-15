import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import RootLayout, {
  ROOT_METADATA,
  ROOT_VIEWPORT,
} from '../../components/RootLayout';
import { PREFIXED_LANGS, isPrefixedLang } from '../../lib/locale';

/* Locale root layout: /zh-Hant/, /ja/, ... The shell (nav, toolbar,
   footer) is server-rendered in the URL's language, so navigation
   and reloads paint in that language immediately — no English
   first paint waiting for client-side language application. */
export const metadata: Metadata = ROOT_METADATA;
export const viewport: Viewport = ROOT_VIEWPORT;

export function generateStaticParams(): { locale: string }[] {
  return PREFIXED_LANGS.map((locale) => ({ locale }));
}

export const dynamicParams = false;

export default async function LocaleLayout({
  children,
  params,
}: Readonly<{
  children: ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  const lang = isPrefixedLang(locale) ? locale : 'en';
  return <RootLayout lang={lang}>{children}</RootLayout>;
}
