/**
 * Astro route rendering data: the same content/metadata the Next
 * routes serve (lib/route-pages.tsx), without React. Page body HTML
 * comes from lib/pages.ts getPage / lib/details.ts detailPageHtml;
 * metadata from pageMetadata / detailMetadata; JSON-LD from
 * pageJsonLdFor / detailJsonLd. Server-only (build time).
 */
import { getPage, pageJsonLdFor, pageMetadata } from '../../lib/pages';
import news, { NEWS_PAGES, NEWS_PER_PAGE } from '../../lib/news';
import {
  detailJsonLd,
  detailMetadata,
  detailPageHtml,
  getDetail,
  type DetailSection,
} from '../../lib/details';
import { absoluteUrl } from '../../lib/seo';
import { localizedPath, pickLang, type Lang } from '../../lib/locale';
import { slugFor } from '../../lib/slugs';
import type { EvaMetadata } from './metadata';
import { SPOIL_DT_KEYS, SPOIL_KEYS } from '../../lib/spoil-keys';

export const DETAIL_SECTIONS: DetailSection[] = [
  'news',
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
];


/**
 * Slim the server-localised body HTML for the Astro build.
 *
 * Language switching is a full-page navigation to the locale URL,
 * so the data-i18n keys the Next shell used for in-page
 * re-translation are dead weight here (several KB per page across
 * tens of thousands of pages). The runtime hooks that remain:
 * spoiler marking (lib/spoil-keys), the news list heading
 * (nw.listHead, rewritten per category), episode numbers
 * (summary [data-i18n$=".no"]) and scene share URLs (sc<N>.src).
 * data-detail-* carried eight-language meta for the Next shell's
 * in-page language switch; Astro renders meta per locale already.
 * data-search duplicated the search shards and has no reader.
 */
const KEEP_I18N = (key: string): boolean =>
  SPOIL_KEYS.has(key) ||
  SPOIL_DT_KEYS.has(key) ||
  key === 'nw.listHead' ||
  key.endsWith('.no') ||
  /^sc\d+\.src$/.test(key);

export function slimHtml(html: string): string {
  return html
    .replace(/\sdata-detail-(?:titles|descs|image)="[^"]*"/g, '')
    .replace(/\sdata-search="[^"]*"/g, '')
    .replace(/\sdata-i18n-(?:aria|ph|alt|h)="[^"]*"/g, '')
    .replace(/\sdata-i18n="([^"]*)"/g, (whole, key: string) =>
      KEEP_I18N(key) ? whole : '',
    );
}

export interface RenderedPage {
  /** View id the client runtime wires (people details wire codex). */
  runtimeView: string;
  /** View id the shell highlights (section for detail pages). */
  shellView: string;
  html: string;
  metadata: EvaMetadata;
  jsonLd: object[];
  newsPage?: number;
  prevHref?: string | null;
  nextHref?: string | null;
}

export function renderView(view: string, lang: Lang): RenderedPage | null {
  const page = getPage(view, lang);
  if (!page) return null;
  return {
    runtimeView: view,
    shellView: view,
    html: slimHtml(page.html),
    metadata: pageMetadata(view, undefined, lang) as EvaMetadata,
    jsonLd: [pageJsonLdFor(view, lang)],
  };
}

export function renderDetail(
  section: DetailSection,
  id: string,
  lang: Lang,
): RenderedPage | null {
  const item = getDetail(section, id);
  if (!item) return null;
  return {
    runtimeView: section === 'people' ? 'codex' : section,
    shellView: section,
    html: slimHtml(detailPageHtml(item, lang)),
    metadata: detailMetadata(item, lang) as unknown as EvaMetadata,
    jsonLd: [detailJsonLd(item, lang)],
  };
}

/* ItemList of the page's records, linking to their detail pages in
   this language (same as the Next news route). */
function newsItemListJsonLd(lang: Lang, page = 1): object {
  const start = (page - 1) * NEWS_PER_PAGE;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Latest Evangelion News',
    numberOfItems: news.length,
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    itemListElement: news
      .slice(start, start + NEWS_PER_PAGE)
      .map((record, i) => ({
        '@type': 'ListItem',
        position: start + i + 1,
        name: pickLang(record.i18n.t, lang),
        url: absoluteUrl(
          localizedPath(`/news/${slugFor('news', record.id)}/`, lang),
        ),
      })),
  };
}

/** News listing page N (1 is also served at /news/). Each pagination
 *  page self-canonicalises with hreflang to the same page in every
 *  language, as in the Next route. */
export function renderNewsPage(
  pageNumber: number,
  lang: Lang,
): RenderedPage | null {
  if (
    !Number.isInteger(pageNumber) ||
    pageNumber < 1 ||
    pageNumber > NEWS_PAGES
  ) {
    return null;
  }
  const content = getPage('news', lang, pageNumber)!;
  const pagePath = (n: number) =>
    localizedPath(n <= 1 ? '/news/' : `/news/${n}/`, lang);
  const base =
    pageNumber <= 1
      ? (pageMetadata('news', '/news/', lang) as EvaMetadata)
      : (pageMetadata('news', `/news/${pageNumber}/`, lang) as EvaMetadata);
  const metadata =
    pageNumber <= 1
      ? base
      : { ...base, title: `${base.title} · ${pageNumber}` };
  return {
    runtimeView: 'news',
    shellView: 'news',
    html: slimHtml(content.html),
    metadata,
    jsonLd: [pageJsonLdFor('news', lang), newsItemListJsonLd(lang, pageNumber)],
    newsPage: pageNumber,
    prevHref:
      pageNumber > 1 ? absoluteUrl(pagePath(pageNumber - 1)) : null,
    nextHref:
      pageNumber < NEWS_PAGES
        ? absoluteUrl(pagePath(pageNumber + 1))
        : null,
  };
}
