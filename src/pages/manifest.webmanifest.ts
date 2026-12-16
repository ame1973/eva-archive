/**
 * PWA web app manifest (name, icons, theme) as a static endpoint.
 */
import type { APIRoute } from 'astro';

/* PWA manifest, same content as the Next app/manifest.ts. Icons
   derive from the existing A1 logo; colours match theme-color. */
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      id: '/',
      name: 'EVA Archive',
      short_name: 'EVA Archive',
      description:
        'An unofficial Evangelion archive: story and episode guides, characters, codex, iconic scenes, music, latest news and official channels, in eight languages.',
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
    }),
    { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } },
  );
