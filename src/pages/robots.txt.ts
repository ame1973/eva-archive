/**
 * robots.txt endpoint: allows crawling and points at the sitemap
 * index.
 */
import type { APIRoute } from 'astro';
import { SITE_URL } from '../../lib/seo';

/* Everything crawlable except faceted filter URLs (?cat=/?region=/?year=
   combinations on the news/collab lists) and /s/ short-link stubs: those are shareable
   views of the same lists, canonicalised to the unfiltered page,
   and crawling every combination wastes crawl budget. User
   sharing still works — robots only stops crawlers. News
   pagination stays crawlable so crawlers see its canonical;
   bookmarks carries a noindex meta. */
export const GET: APIRoute = () =>
  new Response(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /*?*cat=',
      'Disallow: /*?*region=',
      'Disallow: /*?*year=',
      'Disallow: /s/',
      '',
      `Sitemap: ${SITE_URL}/sitemap.xml`,
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
