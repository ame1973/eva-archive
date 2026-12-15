/**
 * Shared route rendering for the unprefixed (English) routes and
 * the locale-prefixed routes, so every language serves identical
 * content and structure from the same code path. Server-only.
 */
import type { Metadata } from 'next';
import JsonLd from '../components/JsonLd';
import PageView from '../components/PageView';
import { getPage, pageJsonLdFor, pageMetadata } from './pages';
import news, { NEWS_PAGES } from './news';
import {
  detailJsonLd,
  detailMetadata,
  detailPageHtml,
  getDetail,
  type DetailSection,
} from './details';
import { absoluteUrl, siteName } from './seo';
import { DEFAULT_LANG, localizedPath, pickLang, type Lang } from './locale';
import { slugFor } from './slugs';

export const DETAIL_SECTIONS: DetailSection[] = [
  'news',
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
];

export function isDetailSection(value: string): value is DetailSection {
  return (DETAIL_SECTIONS as string[]).includes(value);
}

/* People detail pages have always wired the codex runtime view;
   keep that behaviour in every language. */
function runtimeView(section: DetailSection): string {
  return section === 'people' ? 'codex' : section;
}

export function viewRouteMetadata(
  view: string,
  lang: Lang = DEFAULT_LANG,
): Metadata {
  return pageMetadata(view, undefined, lang);
}

export function renderViewRoute(view: string, lang: Lang = DEFAULT_LANG) {
  const page = getPage(view, lang);
  if (!page) return null;
  return (
    <>
      <JsonLd data={pageJsonLdFor(view, lang)} />
      <PageView view={view} html={page.html} />
    </>
  );
}

export function isOldDetailId(section: DetailSection, id: string): boolean {
  const item = getDetail(section, id);
  return item != null && item.slug !== id;
}

export function detailRedirectMetadata(
  section: DetailSection,
  id: string,
  lang: Lang = DEFAULT_LANG,
): Metadata {
  const item = getDetail(section, id)!;
  const target = localizedPath(item.path, lang);
  return {
    title: 'EVA ARCHIVE',
    alternates: { canonical: absoluteUrl(target) },
    robots: { index: false, follow: true },
    other: { refresh: `0; url=${target}` },
  };
}

export function renderDetailRedirect(
  section: DetailSection,
  id: string,
  lang: Lang = DEFAULT_LANG,
) {
  const item = getDetail(section, id)!;
  const target = localizedPath(item.path, lang);
  return (
    <main style={{ padding: '2rem', fontFamily: 'monospace' }}>
      <meta httpEquiv="refresh" content={`0; url=${target}`} />
      <script
        dangerouslySetInnerHTML={{
          __html: `location.replace(${JSON.stringify(target)});`,
        }}
      />
      <p>
        <a href={target}>EVA ARCHIVE — {target}</a>
      </p>
    </main>
  );
}

export function detailRouteMetadata(
  section: DetailSection,
  id: string,
  lang: Lang = DEFAULT_LANG,
): Metadata {
  if (isOldDetailId(section, id))
    return detailRedirectMetadata(section, id, lang);
  const item = getDetail(section, id);
  return item ? detailMetadata(item, lang) : {};
}

export function renderDetailRoute(
  section: DetailSection,
  id: string,
  lang: Lang = DEFAULT_LANG,
) {
  if (isOldDetailId(section, id))
    return renderDetailRedirect(section, id, lang);
  const item = getDetail(section, id);
  if (!item) return null;
  return (
    <>
      <JsonLd data={detailJsonLd(item, lang)} />
      <PageView
        view={runtimeView(section)}
        html={detailPageHtml(item, lang)}
      />
    </>
  );
}

/* ItemList of the most recent records, linking to their detail
   pages in this language. Deliberately not NewsArticle: this site
   publishes translated summaries, not the articles themselves. */
function newsItemListJsonLd(lang: Lang): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Latest Evangelion News',
    numberOfItems: news.length,
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    itemListElement: news.slice(0, 20).map((record, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: pickLang(record.i18n.t, lang),
      url: absoluteUrl(localizedPath(`/news/${slugFor('news', record.id)}/`, lang)),
    })),
  };
}

export function newsRouteMetadata(
  page: string,
  lang: Lang = DEFAULT_LANG,
): Metadata {
  if (isOldDetailId('news', page))
    return detailRedirectMetadata('news', page, lang);
  const item = getDetail('news', page);
  if (item) return detailMetadata(item, lang);
  /* Pagination canonicalises to the news listing in each language. */
  const base = pageMetadata('news', '/news/', lang);
  return page === '1'
    ? base
    : { ...base, title: `Latest News (page ${page}) | ${siteName(lang)}` };
}

export function renderNewsRoute(page: string, lang: Lang = DEFAULT_LANG) {
  if (isOldDetailId('news', page))
    return renderDetailRedirect('news', page, lang);
  const item = getDetail('news', page);
  if (item) return renderDetailRoute('news', page, lang);
  const pageNumber = Number(page);
  if (
    !Number.isInteger(pageNumber) ||
    pageNumber < 1 ||
    pageNumber > NEWS_PAGES
  ) {
    return null;
  }
  const content = getPage('news', lang)!;
  return (
    <>
      <JsonLd data={pageJsonLdFor('news', lang)} />
      <JsonLd data={newsItemListJsonLd(lang)} />
      <PageView view="news" html={content.html} newsPage={pageNumber} />
    </>
  );
}

/* Concrete collaboration/activity/product cards moved from the
   impact archive to /collab/<id>/; their old /impact/<id>/ detail
   URLs (shared/indexed before the move) redirect to the new home.
   Static export has no server redirects, so these are generated
   meta-refresh pages with a canonical to the target. */
export function isMovedCollabId(id: string): boolean {
  return !getDetail('impact', id) && getDetail('collab', id) != null;
}

export function collabRedirectMetadata(
  id: string,
  lang: Lang = DEFAULT_LANG,
): Metadata {
  const target = localizedPath(`/collab/${slugFor('collab', id)}/`, lang);
  return {
    title: siteName(lang),
    alternates: { canonical: absoluteUrl(target) },
    robots: { index: false, follow: true },
    other: { refresh: `0; url=${target}` },
  };
}

export function renderCollabRedirect(
  id: string,
  lang: Lang = DEFAULT_LANG,
) {
  const target = localizedPath(`/collab/${slugFor('collab', id)}/`, lang);
  return (
    <main style={{ padding: '2rem', fontFamily: 'monospace' }}>
      <meta httpEquiv="refresh" content={`0; url=${target}`} />
      <script
        dangerouslySetInnerHTML={{
          __html: `location.replace(${JSON.stringify(target)});`,
        }}
      />
      <p>
        <a href={target}>{siteName(lang)} — {target}</a>
      </p>
    </main>
  );
}
