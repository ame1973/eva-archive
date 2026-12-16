import type { MetadataRoute } from 'next';
import news from '../lib/news';
import { VIEWS } from '../lib/navigation';
import { absoluteLanguageAlternates, absoluteUrl, routePath } from '../lib/seo';
import { detailItems } from '../lib/details';
import { LANGS, localizedPath } from '../lib/locale';

/* Static export: shards are emitted as out/sitemap/<id>.xml at
   build time; scripts/generate-sitemap-index.mjs then writes the
   index at out/sitemap.xml (Next does not emit one itself).
   Every view and detail page is listed once per language (English
   unprefixed, the rest locale-prefixed), each entry carrying
   hreflang alternates for all eight languages plus x-default.
   News pagination (/news/2/ ... and locale forms) is intentionally
   excluded — each page self-canonicalises and is discovered via
   the listing's pager links.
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
  collab: 0.8,
};

/* Split into a sitemap index: views/feeds, undated content, and
   news by year — no single multi-MB sitemap file. */
export function generateSitemaps(): { id: string }[] {
  const years = [...new Set(news.map((r) => (r.publishedAt ?? r.date).slice(0, 4)))].sort();
  return [
    { id: 'views' },
    { id: 'content' },
    ...years.map((y) => ({ id: `news-${y}` })),
  ];
}

export default async function sitemap({
  id: idPromise,
}: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = await idPromise;
  const latestNews = (news[0]?.publishedAt ?? news[0]?.date) ? new Date((news[0].publishedAt ?? news[0].date) + 'T00:00:00Z') : undefined;
  const viewUrls = VIEWS.filter((view) => view !== 'bookmarks').flatMap(
    (view) =>
      LANGS.map((lang) => ({
        url: absoluteUrl(routePath(view, lang)),
        alternates: { languages: absoluteLanguageAlternates(routePath(view)) },
        ...(view === 'home' || view === 'news'
          ? { lastModified: latestNews, changeFrequency: 'daily' as const }
          : { changeFrequency: 'monthly' as const }),
        priority: PRIORITY[view] ?? 0.6,
      })),
  );
  const items =
    id === 'views'
      ? []
      : id === 'content'
        ? detailItems().filter((d) => d.section !== 'news')
        : detailItems('news').filter(
            (d) => d.publishedAt?.slice(0, 4) === id.replace('news-', ''),
          );
  const detailUrls = items.flatMap((d) =>
    LANGS.map((lang) => ({
      url: absoluteUrl(localizedPath(d.path, lang)),
      alternates: { languages: absoluteLanguageAlternates(d.path) },
      ...(d.publishedAt
        ? { lastModified: new Date(d.publishedAt + 'T00:00:00Z') }
        : {}),
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
  );
  const feedUrls = LANGS.map((lang) => ({
    url: absoluteUrl(localizedPath('/feed.xml', lang)),
    alternates: { languages: absoluteLanguageAlternates('/feed.xml') },
    lastModified: latestNews,
    changeFrequency: 'daily' as const,
    priority: 0.5,
  }));
  return id === 'views' ? [...viewUrls, ...feedUrls] : detailUrls;
}
