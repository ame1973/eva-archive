/**
 * Astro route rendering data: the same content/metadata the Next
 * routes serve (lib/route-pages.tsx), without React. Page body HTML
 * comes from lib/pages.ts getPage / lib/details.ts detailPageHtml;
 * metadata from pageMetadata / detailMetadata; JSON-LD from
 * pageJsonLdFor / detailJsonLd. Server-only (build time).
 */
import { getPage, pageJsonLdFor, pageMetadata } from '../../lib/pages';
import { NEWS_PAGES } from '../../lib/news';
import {
  detailJsonLd,
  detailMetadata,
  detailPageHtml,
  getDetail,
  type DetailSection,
} from '../../lib/details';
import { absoluteUrl } from '../../lib/seo';
import { localizedPath, pickLang, type Lang } from '../../lib/locale';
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
    )
    /* Card templates are indented template literals; the newline
       indentation between tags is dead weight across tens of
       thousands of pages (compressHTML does not touch set:html
       bodies). Only whitespace containing a newline is collapsed,
       so meaningful inline spacing is preserved. */
    .replace(/>\s*\n\s*</g, '><')
    /* Bare <span> wrappers the i18n layer used for in-page
       re-translation, in the card patterns where no CSS or
       runtime hook targets the inner span. Text-only content. */
    .replace(
      /(<span class="(?:newstag|regiontag|klabel)">)<span>([^<]*)<\/span>/g,
      '$1$2',
    )
    .replace(/(<li>)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/(<a class="cardtitlelink"[^>]*>)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/(<p class="newsbody">)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/(<h3>)<span>([^<]*)<\/span>/g, '$1$2');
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
  /** Detail-page breadcrumb leaf (the item's own title); the
   *  section level above it links back to the listing. */
  crumbTitle?: string;
  prevHref?: string | null;
  nextHref?: string | null;
  /** Detail / news-pagination pages: essential SEO head only, shell
   *  injected from the cached per-language asset (see BaseLayout). */
  slim?: boolean;
}


/**
 * Concise JSON-LD for slim pages: keep the WebPage identity
 * (name, language, publish date) and the breadcrumb trail, drop
 * the @id/url duplication, description, isPartOf and
 * primaryImageOfPage (canonical, meta description and og:image
 * already carry those).
 * View pages keep the full graph from lib/seo.ts.
 */
export function conciseJsonLd(data: object): object {
  const graph = (data as { '@graph'?: Record<string, unknown>[] })['@graph'];
  if (!Array.isArray(graph)) return data;
  const page = graph.find((node) => node['@type'] === 'WebPage') ?? {};
  const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList');
  const out: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: page.name,
    inLanguage: page.inLanguage,
  };
  if (page.datePublished) out.datePublished = page.datePublished;
  if (crumbs) {
    out.breadcrumb = {
      '@type': 'BreadcrumbList',
      /* Section + current page only: the home item repeats the
         site name and root URL in every detail page. */
      itemListElement: (
        crumbs.itemListElement as Record<string, unknown>[]
      )
        .slice(-2)
        .map((item, i, all) => {
          const entry: Record<string, unknown> = {
            '@type': 'ListItem',
            position: i + 1,
            name: item.name,
          };
          /* The current page's own URL is the canonical; Google
             accepts a breadcrumb whose last item omits `item`. */
          if (i < all.length - 1) entry.item = item.item;
          return entry;
        }),
    };
  }
  return out;
}


/**
 * Detail sidebar is discovery content, identical in structure on
 * every page of a section: shipping its ~4.4KB of picks in each
 * of ~35k detail pages cost ~152MB of dist. Slim pages carry an
 * empty placeholder; the runtime builds the same blocks from the
 * /data/side/<lang>/<section>.json pools (latest news and
 * collaborations in publishedAt order, other blocks shuffled per
 * visit). No-JS
 * readers keep the card, related cross-links and sources.
 */
export function stripSidebar(html: string, section: string): string {
  return html.replace(
    /<aside class="detailside" aria-label="([^"]*)">[\s\S]*?<\/aside>/,
    `<aside class="detailside" data-side-lazy="${section}" aria-label="$1"></aside>`,
  );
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
    html: slimHtml(
      stripSidebar(detailPageHtml(item, lang), section),
    ).replace(
      /* The detail card's first image is the page hero: lazy
         loading it only delays LCP. List cards keep lazy. */
      ' loading="lazy" decoding="async"',
      '',
    ),
    metadata: detailMetadata(item, lang) as unknown as EvaMetadata,
    jsonLd: [conciseJsonLd(detailJsonLd(item, lang))],
    crumbTitle: pickLang(item.titles, lang)
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    slim: true,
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
    jsonLd: [conciseJsonLd(pageJsonLdFor('news', lang))],
    slim: true,
    newsPage: pageNumber,
    prevHref:
      pageNumber > 1 ? absoluteUrl(pagePath(pageNumber - 1)) : null,
    nextHref:
      pageNumber < NEWS_PAGES
        ? absoluteUrl(pagePath(pageNumber + 1))
        : null,
  };
}
