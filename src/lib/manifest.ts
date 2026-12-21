/**
 * PWA web app manifest (name, icons, theme) as a static endpoint.
 */
import { localizedPath, pickLang, type Lang } from '../../lib/locale';
import { siteName } from '../../lib/seo';
import meta from '../../data/page-meta.json';

/* Icons derive from the existing A1 logo; colours match
   theme-color. */
export const manifest = (lang: Lang) =>
  new Response(
    JSON.stringify({
      id: '/',
      name: siteName(lang),
      short_name: siteName(lang),
      description: pickLang(meta.home.desc, lang),
      lang,
      start_url: localizedPath('/', lang),
      shortcuts: (['news', 'bookmarks', 'quiz'] as const).map((view) => ({
        name: pickLang(meta[view].name, lang), url: localizedPath('/' + view + '/', lang),
      })),
      screenshots: [
        { src: '/app-mobile.jpg', sizes: '412x844', type: 'image/jpeg', form_factor: 'narrow' },
        { src: '/app-wide.jpg', sizes: '1280x800', type: 'image/jpeg', form_factor: 'wide' },
      ],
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
