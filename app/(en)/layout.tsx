import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import RootLayout, {
  ROOT_METADATA,
  ROOT_VIEWPORT,
} from '../../components/RootLayout';

/* English root layout: the unprefixed URL space (/, /story/, ...).
   The shell is server-rendered in English; the preferences-init
   script in the head redirects readers with a saved non-English
   language to that language's URL before first paint. */
export const metadata: Metadata = ROOT_METADATA;
export const viewport: Viewport = ROOT_VIEWPORT;

export default function EnglishLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return <RootLayout lang="en">{children}</RootLayout>;
}
