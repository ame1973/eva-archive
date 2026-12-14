import type { MetadataRoute } from 'next';

/* Static export: emitted as out/manifest.webmanifest. Icons derive
   from the existing A1 logo (192/512 any-purpose + 512 maskable
   with safe-zone padding); colours match the existing theme-color. */
export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'EVA Archive',
    short_name: 'EVA Archive',
    description:
      'An unofficial Evangelion information site: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels, in eight languages.',
    lang: 'en',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#050505',
    theme_color: '#050505',
    categories: ['entertainment', 'reference'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
