import type { MetadataRoute } from 'next';
import news from '../lib/news';
import { VIEWS } from '../lib/navigation';
import { absoluteUrl, routePath } from '../lib/seo';
import { detailItems } from '../lib/details';
import { LANGS, localizedPath } from '../lib/locale';

/* Static export: shards are emitted as out/sitemap/<id>.xml at
   build time; scripts/generate-sitemap-index.mjs then writes the
   index at out/sitemap.xml (Next does not emit one itself).
   Every view and detail page is listed once per language (English
   unprefixed, the rest locale-prefixed) as loc + lastmod only:
   hreflang alternates live in each page's HTML head, and
   priority/changefreq are ignored by search engines.
   News pagination (/news/2/ ... and locale forms) is intentionally
   excluded — each page self-canonicalises and is discovered via
   the listing's pager links.
   Bookmarks is excluded (noindex, reader-local data only).
   lastModified is only claimed where a real date exists (the
   later of a record's publishedAt and updatedAt); other pages
   omit it rather than fake freshness. */
export const dynamic = 'force-static';

/* Split into a sitemap index: views/feeds, undated content, and
   news by year — no single multi-MB sitemap file. */
export function generateSitemaps(): { id: string }[] {
  const years = [...new Set(news.map((r) => r.publishedAt.slice(0, 4)))].sort();
  return [
    { id: 'views' },
    { id: 'content' },
    ...years.map((y) => ({ id: `news-${y}` })),
  ];
}

/* Sitemap lastmod for one record: the later of publishedAt and
   updatedAt, full YYYY-MM-DD dates only. Mirrors the Astro shard
   endpoint (src/pages/sitemap/[id].xml.ts). */
function lastModifiedOf(d: {
  publishedAt?: string | null;
  updatedAt?: string | null;
}): Date | undefined {
  const dates = [d.publishedAt, d.updatedAt].filter(
    (x): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x),
  );
  const latest = dates.length ? dates.sort().at(-1) : undefined;
  return latest ? new Date(latest + 'T00:00:00Z') : undefined;
}

export default async function sitemap({
  id: idPromise,
}: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = await idPromise;
  const latestNews = news
    .map((r) => lastModifiedOf(r))
    .filter((x): x is Date => !!x)
    .sort((a, b) => a.getTime() - b.getTime())
    .at(-1);
  const viewUrls = VIEWS.filter((view) => view !== 'bookmarks').flatMap(
    (view) =>
      LANGS.map((lang) => ({
        url: absoluteUrl(routePath(view, lang)),
        ...(view === 'home' || view === 'news'
          ? { lastModified: latestNews }
          : {}),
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
  const detailUrls = items.flatMap((d) => {
    const lastModified = lastModifiedOf(d);
    return LANGS.map((lang) => ({
      url: absoluteUrl(localizedPath(d.path, lang)),
      ...(lastModified ? { lastModified } : {}),
    }));
  });
  const feedUrls = LANGS.map((lang) => ({
    url: absoluteUrl(localizedPath('/feed.xml', lang)),
    lastModified: latestNews,
  }));
  return id === 'views' ? [...viewUrls, ...feedUrls] : detailUrls;
}
