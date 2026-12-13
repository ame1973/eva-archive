import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/seo';

/* Static export: emitted as out/robots.txt at build time.
   Everything crawlable (news pagination stays crawlable so crawlers
   see its canonical to /news/); bookmarks carries a noindex meta. */
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: SITE_URL + '/sitemap.xml',
    host: SITE_URL,
  };
}
