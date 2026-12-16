/**
 * Shape of the metadata objects produced by lib/pages.ts
 * (pageMetadata) and lib/details.ts (detailMetadata). Those helpers
 * were written for the Next.js Metadata API; the Astro layout
 * renders the same fields as plain head tags, so only the type is
 * restated here — the values come from the shared helpers.
 */
export interface EvaMetadata {
  title: string;
  description: string;
  alternates: {
    canonical: string;
    languages: Record<string, string>;
  };
  robots:
    | { index: boolean; follow: boolean }
    | { index: boolean; follow: boolean; 'max-image-preview': 'large' };
  openGraph: {
    type: string;
    siteName: string;
    title: string;
    description: string;
    url: string;
    locale: string;
    alternateLocale: string[];
    images: { url: string; width?: number; height?: number; alt?: string }[];
    publishedTime?: string;
  };
  twitter: {
    card: string;
    title: string;
    description: string;
    images: string[];
  };
}

/** Build instant frozen for the whole build (footer last-updated),
 *  mirroring the Next build's NEXT_PUBLIC_BUILD_TIME. */
export const BUILD_TIME = new Date().toISOString();
