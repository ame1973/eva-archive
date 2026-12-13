import type { MetadataRoute } from 'next';

/* Static export: emitted as out/manifest.webmanifest. Icons are the
   existing site icons (A1 logo 512px, apple touch icon 180px);
   colours match the existing theme-color. No visual change. */
export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'EVA Archive',
    short_name: 'EVA Archive',
    description:
      'An unofficial Evangelion information site: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels, in eight languages.',
    start_url: '/',
    display: 'standalone',
    background_color: '#050505',
    theme_color: '#050505',
    icons: [
      { src: '/assets/images/logo.png', sizes: '512x512', type: 'image/png' },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
