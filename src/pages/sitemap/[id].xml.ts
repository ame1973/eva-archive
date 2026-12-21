/**
 * Sitemap shard endpoint: one XML file per section/language/year
 * group, referenced by the sitemap index (see
 * scripts/generate-sitemap-index.mjs). Keeps every shard well under
 * search-engine size limits despite tens of thousands of URLs.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import news, { NEWS_PAGES } from '../../../lib/news';
import { VIEWS } from '../../../lib/navigation';
import { absoluteUrl, routePath } from '../../../lib/seo';
import { detailItems } from '../../../lib/details';
import { LANGS, localizedPath } from '../../../lib/locale';
import {
  COLLAB_CATEGORIES,
  COLLAB_CATEGORY_PAGES,
  collabCategoryPath,
} from '../../../lib/collab';

/**
 * Sitemap shards (/sitemap/views.xml, /sitemap/content.xml,
 * /sitemap/news-<year>.xml); scripts/generate-sitemap-index.mjs
 * writes the
 * index at /sitemap.xml after the build. Every view and detail page
 * is listed once per language as loc + lastmod only: hreflang
 * alternates live in each page's HTML head (repeating nine of them
 * per URL was ~47MB of sitemap), and priority/changefreq are
 * ignored by search engines. Bookmarks and the /news/1/ alias are excluded. lastmod is the later of the publish date
 * (publishedAt) and the record's last substantive update
 * (updatedAt), when recorded.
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

/* Sitemap lastmod for one record: the later of publishedAt and
   updatedAt, considering full YYYY-MM-DD dates only (partial
   publish dates claim no lastmod). Undefined when neither is a
   full date. YYYY-MM-DD strings compare chronologically. */
function lastModifiedOf(d: {
  publishedAt?: string | null;
  updatedAt?: string | null;
}): string | undefined {
  const dates = [d.publishedAt, d.updatedAt].filter(
    (x): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x),
  );
  return dates.length ? dates.sort().at(-1) : undefined;
}

function entriesFor(id: string): SitemapEntry[] {
  /* Home/news views change with the newest news
     activity, publish or update alike. Without any updatedAt this
     is news[0].publishedAt, as before. */
  const latestNews = news
    .map((r) => lastModifiedOf(r))
    .filter((x): x is string => !!x)
    .sort()
    .at(-1);
  if (id === 'views') {
    const viewUrls = VIEWS.filter((view) => view !== 'bookmarks' && view !== 'downloads').flatMap(
      (view) =>
        LANGS.map((lang) => ({
          url: absoluteUrl(routePath(view, lang)),
          ...(view === 'home' || view === 'news'
            ? { lastModified: latestNews }
            : {}),
        })),
    );
    // Every page from 2 onwards has its own canonical and date range.
    const newsUrls = Array.from({ length: NEWS_PAGES - 1 }, (_, i) => i + 2).flatMap(
      (page) => LANGS.map((lang) => ({
        url: absoluteUrl(localizedPath('/news/' + page + '/', lang)),
      })),
    );
    const collabUrls = COLLAB_CATEGORIES.flatMap((cat) =>
      Array.from({ length: COLLAB_CATEGORY_PAGES[cat] }, (_, i) => i + 1).flatMap(
        (page) =>
          LANGS.map((lang) => ({
            url: absoluteUrl(localizedPath(collabCategoryPath(cat, page), lang)),
          })),
      ),
    );
    /* Feeds are not sitemap entries: RSS autodiscovery already
       advertises them, and a feed is not a page to index. */
    return [...viewUrls, ...newsUrls, ...collabUrls];
  }
  const items =
    id === 'content'
      ? detailItems().filter((d) => d.section !== 'news')
      : detailItems('news').filter(
          (d) => d.publishedAt?.slice(0, 4) === id.replace('news-', ''),
        );
  return items.flatMap((d) => {
    const lastModified = lastModifiedOf(d);
    return LANGS.map((lang) => ({
      url: absoluteUrl(localizedPath(d.path, lang)),
      ...(lastModified ? { lastModified } : {}),
    }));
  });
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
