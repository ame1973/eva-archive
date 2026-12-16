/**
 * robots.txt endpoint: allows crawling and points at the sitemap
 * index.
 */
import type { APIRoute } from 'astro';
import { SITE_URL } from '../../lib/seo';

/* Everything crawlable (news pagination stays crawlable so crawlers
   see its canonical; bookmarks carries a noindex meta). Same rules
   as the Next app/robots.ts. */
export const GET: APIRoute = () =>
  new Response(
    [
      'User-agent: *',
      'Allow: /',
      '',
      `Sitemap: ${SITE_URL}/sitemap.xml`,
      `Host: ${SITE_URL}`,
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
