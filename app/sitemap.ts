import type { MetadataRoute } from 'next';
import news from '../lib/news';
import { VIEWS } from '../lib/navigation';
import { absoluteUrl, routePath } from '../lib/seo';
import { detailItems } from '../lib/details';

/* Static export: emitted as out/sitemap.xml at build time.
   News pagination (/news/2/ ...) is intentionally excluded — those
   routes canonicalise to /news/ (same full list, client pager).
   Bookmarks is excluded (noindex, reader-local data only).
   lastModified is only claimed where a real date exists (latest
   news record); other pages omit it rather than fake freshness. */
export const dynamic = 'force-static';

const PRIORITY: Record<string, number> = {
  home: 1,
  news: 0.9,
  story: 0.9,
  episodes: 0.8,
  rebuild: 0.8,
  people: 0.8,
  scenes: 0.8,
  impact: 0.8,
};

export default function sitemap(): MetadataRoute.Sitemap {
  const latestNews = news[0]?.date ? new Date(news[0].date + 'T00:00:00Z') : undefined;
  const detailUrls = detailItems().map((d) => ({
    url: absoluteUrl(d.path),
    ...(d.date
      ? { lastModified: new Date(d.date + 'T00:00:00Z') }
      : {}),
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));
  return [...VIEWS.filter((view) => view !== 'bookmarks').map((view) => ({
    url: absoluteUrl(routePath(view)),
    ...(view === 'home' || view === 'news'
      ? { lastModified: latestNews, changeFrequency: 'daily' as const }
      : { changeFrequency: 'monthly' as const }),
    priority: PRIORITY[view] ?? 0.6,
  })), ...detailUrls];
}
