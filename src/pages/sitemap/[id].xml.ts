/**
 * Sitemap shard endpoint: one XML file per section/language/year
 * group, referenced by the sitemap index (see
 * scripts/generate-sitemap-index.mjs). Keeps every shard well under
 * search-engine size limits despite tens of thousands of URLs.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { PARTNER_PATH } from '../../../lib/config';
import { guides } from '../../../lib/guides';
import news, { NEWS_PAGES } from '../../../lib/news';
import { VIEWS } from '../../../lib/navigation';
import { absoluteUrl, routePath } from '../../../lib/seo';
import { detailItems } from '../../../lib/details';
import { LANGS, localizedPath } from '../../../lib/locale';
import {
  COLLAB_CATEGORIES,
  COLLAB_CATEGORY_PAGES,
  COLLAB_YEAR_INDEX_PATH,
  collabCategoryPath,
  collabYearGroups,
  collabYearPath,
} from '../../../lib/collab';

/**
 * Sitemap shards (/sitemap/views.xml, /sitemap/content.xml,
 * /sitemap/news-<year>.xml); scripts/generate-sitemap-index.mjs
 * writes the
 * index at /sitemap.xml after the build. Every view and detail page
 * is listed once per language as loc + lastmod only: hreflang
 * alternates live in each page's HTML head (repeating nine of them
 * per URL was ~47MB of sitemap), and priority/changefreq are
 * ignored by search engines. Bookmarks and the /news/1/ alias are excluded. lastmod includes source publication, site addition and substantive updates.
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

/* Legacy floor (2026-12-24): records backfilled from years before
   the site existed carried lastmod dates from their source year,
   so old shards looked untouched since e.g. 2020 although the
   pages first appeared when the sitemap was submitted on
   2026-12-15. Sitemap lastmod is floored at that date; visible
   page dates are unchanged. Applied once as a floor, never
   refreshed per deploy. */
const LASTMOD_FLOOR = '2026-12-15';

/* Only full dates are comparable for sitemap and IndexNow. */
function lastModifiedOf(d: {
  publishedAt?: string | null;
  addedAt?: string | null;
  updatedAt?: string | null;
}): string | undefined {
  const dates = [d.publishedAt, d.addedAt, d.updatedAt].filter(
    (x): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x),
  );
  if (!dates.length) return undefined;
  const latest = dates.sort().at(-1)!;
  return latest < LASTMOD_FLOOR ? LASTMOD_FLOOR : latest;
}

function entriesFor(id: string): SitemapEntry[] {
  if (id === 'views') {
    const latestNews = news
      .map(lastModifiedOf)
      .filter((date): date is string => !!date)
      .sort()
      .at(-1);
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
    /* Chronicle index + year-archive pages, lastmod from the
       records themselves (content dates, never build time). */
    const chronicleLastModified = collabYearGroups()
      .flatMap((group) => [...group.records, ...group.undated])
      .map(lastModifiedOf)
      .filter((date): date is string => !!date)
      .sort()
      .at(-1);
    const collabIndexUrls = [COLLAB_YEAR_INDEX_PATH, PARTNER_PATH].flatMap((path) =>
      LANGS.map((lang) => ({
        url: absoluteUrl(localizedPath(path, lang)),
        ...(chronicleLastModified ? { lastModified: chronicleLastModified } : {}),
      })),
    );
    const collabYearUrls = collabYearGroups().flatMap((group) => {
      const lastModified = [...group.records, ...group.undated]
        .map(lastModifiedOf)
        .filter((date): date is string => !!date)
        .sort()
        .at(-1);
      return LANGS.map((lang) => ({
        url: absoluteUrl(localizedPath(collabYearPath(group.key), lang)),
        ...(lastModified ? { lastModified } : {}),
      }));
    });
    /* Legal pages: English body, one route per language. */
    const legalUrls = ['/privacy/', '/terms/'].flatMap((path) =>
      LANGS.map((lang) => ({
        url: absoluteUrl(localizedPath(path, lang)),
        lastModified: '2026-12-23',
      })),
    );
    /* Feeds are not sitemap entries: RSS autodiscovery already
       advertises them, and a feed is not a page to index. */
    const guideUrls = Object.entries(guides).flatMap(([view, entries]) =>
      entries.flatMap(({ slug }) => LANGS.map(lang => ({
        url: absoluteUrl(localizedPath(`/${view}/${slug}/`, lang)),
      }))),
    );
    return [...guideUrls, ...viewUrls, ...newsUrls, ...collabUrls, ...collabIndexUrls, ...collabYearUrls, ...legalUrls];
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
