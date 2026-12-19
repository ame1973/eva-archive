/**
 * Shape of the metadata objects produced by lib/pages.ts
 * (pageMetadata) and lib/details.ts (detailMetadata). The Astro
 * layout renders these fields as plain head tags.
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

/** Build instant frozen for the whole build (footer last-updated). */
export const BUILD_TIME = new Date().toISOString();
