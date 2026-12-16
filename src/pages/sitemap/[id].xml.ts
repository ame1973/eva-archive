import type { APIRoute, GetStaticPaths } from 'astro';
import news from '../../../lib/news';
import { VIEWS } from '../../../lib/navigation';
import {
  absoluteLanguageAlternates,
  absoluteUrl,
  routePath,
} from '../../../lib/seo';
import { detailItems } from '../../../lib/details';
import { LANGS, localizedPath } from '../../../lib/locale';

/**
 * Sitemap shards (/sitemap/views.xml, /sitemap/content.xml,
 * /sitemap/news-<year>.xml), same split and entries as the Next
 * app/sitemap.ts; scripts/generate-sitemap-index.mjs writes the
 * index at /sitemap.xml after the build. Every view and detail page
 * is listed once per language with hreflang alternates for all
 * eight plus x-default. News pagination and bookmarks are excluded.
 */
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

interface SitemapEntry {
  url: string;
  alternates: Record<string, string>;
  lastModified?: string;
  changeFrequency: string;
  priority: number;
}

export const getStaticPaths: GetStaticPaths = () => {
  const years = [...new Set(news.map((r) => (r.publishedAt ?? r.date).slice(0, 4)))].sort();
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
  const latestNews = (news[0]?.publishedAt ?? news[0]?.date)
    ? new Date((news[0].publishedAt ?? news[0].date) + 'T00:00:00Z').toISOString()
    : undefined;
  if (id === 'views') {
    const viewUrls = VIEWS.filter((view) => view !== 'bookmarks').flatMap(
      (view) =>
        LANGS.map((lang) => ({
          url: absoluteUrl(routePath(view, lang)),
          alternates: absoluteLanguageAlternates(routePath(view)),
          ...(view === 'home' || view === 'news'
            ? { lastModified: latestNews, changeFrequency: 'daily' }
            : { changeFrequency: 'monthly' }),
          priority: PRIORITY[view] ?? 0.6,
        })),
    );
    const feedUrls = LANGS.map((lang) => ({
      url: absoluteUrl(localizedPath('/feed.xml', lang)),
      alternates: absoluteLanguageAlternates('/feed.xml'),
      lastModified: latestNews,
      changeFrequency: 'daily',
      priority: 0.5,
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
      alternates: absoluteLanguageAlternates(d.path),
      ...(d.publishedAt
        ? { lastModified: new Date(d.publishedAt + 'T00:00:00Z').toISOString() }
        : {}),
      changeFrequency: 'monthly',
      priority: 0.7,
    })),
  );
}

export const GET: APIRoute = ({ params }) => {
  const entries = entriesFor(params.id ?? 'views');
  const urls = entries
    .map((entry) => {
      const lines = ['  <url>', `    <loc>${esc(entry.url)}</loc>`];
      for (const [hreflang, href] of Object.entries(entry.alternates)) {
        lines.push(
          `    <xhtml:link rel="alternate" hreflang="${esc(hreflang)}" href="${esc(href)}" />`,
        );
      }
      if (entry.lastModified) {
        lines.push(`    <lastmod>${entry.lastModified}</lastmod>`);
      }
      lines.push(`    <changefreq>${entry.changeFrequency}</changefreq>`);
      lines.push(`    <priority>${entry.priority}</priority>`);
      lines.push('  </url>');
      return lines.join('\n');
    })
    .join('\n');
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ' +
    'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    urls +
    '\n</urlset>\n';
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
