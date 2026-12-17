/**
 * Sitemap shard endpoint: one XML file per section/language/year
 * group, referenced by the sitemap index (see
 * scripts/generate-sitemap-index.mjs). Keeps every shard well under
 * search-engine size limits despite tens of thousands of URLs.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import news from '../../../lib/news';
import { VIEWS } from '../../../lib/navigation';
import { absoluteUrl, routePath } from '../../../lib/seo';
import { detailItems } from '../../../lib/details';
import { LANGS, localizedPath } from '../../../lib/locale';

/**
 * Sitemap shards (/sitemap/views.xml, /sitemap/content.xml,
 * /sitemap/news-<year>.xml), same split and entries as the Next
 * app/sitemap.ts; scripts/generate-sitemap-index.mjs writes the
 * index at /sitemap.xml after the build. Every view and detail page
 * is listed once per language as loc + lastmod only: hreflang
 * alternates live in each page's HTML head (repeating nine of them
 * per URL was ~47MB of sitemap), and priority/changefreq are
 * ignored by search engines. News pagination and bookmarks are
 * excluded. lastmod is the publish date (publishedAt).
 */
interface SitemapEntry {
  url: string;
  lastModified?: string;
}

export const getStaticPaths: GetStaticPaths = () => {
  const years = [...new Set(news.map((r) => r.publishedAt.slice(0, 4)))].sort();
  return [
    { params: { id: 'views' } },
    { params: { id: 'content' } },
    ...years.map((y) => ({ params: { id: `news-${y}` } })),
  ];
};

function esc(x: string): string {
  return x
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function entriesFor(id: string): SitemapEntry[] {
  const latestNews = news[0]?.publishedAt
    ? news[0].publishedAt
    : undefined;
  if (id === 'views') {
    const viewUrls = VIEWS.filter((view) => view !== 'bookmarks').flatMap(
      (view) =>
        LANGS.map((lang) => ({
          url: absoluteUrl(routePath(view, lang)),
          ...(view === 'home' || view === 'news'
            ? { lastModified: latestNews }
            : {}),
        })),
    );
    const feedUrls = LANGS.map((lang) => ({
      url: absoluteUrl(localizedPath('/feed.xml', lang)),
      lastModified: latestNews,
    }));
    return [...viewUrls, ...feedUrls];
  }
  const items =
    id === 'content'
      ? detailItems().filter((d) => d.section !== 'news')
      : detailItems('news').filter(
          (d) => d.publishedAt?.slice(0, 4) === id.replace('news-', ''),
        );
  return items.flatMap((d) =>
    LANGS.map((lang) => ({
      url: absoluteUrl(localizedPath(d.path, lang)),
      ...(d.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt)
        ? { lastModified: d.publishedAt }
        : {}),
    })),
  );
}

export const GET: APIRoute = ({ params }) => {
  const entries = entriesFor(params.id ?? 'views');
  /* No indentation and date-only lastmod: tens of thousands of
     URLs made pretty-printing whitespace and the T00:00:00.000Z
     suffix over a megabyte of dist. */
  const urls = entries
    .map(
      (entry) =>
        `<url><loc>${esc(entry.url)}</loc>` +
        (entry.lastModified
          ? `<lastmod>${entry.lastModified}</lastmod>`
          : '') +
        '</url>',
    )
    .join('');
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls +
    '</urlset>\n';
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
