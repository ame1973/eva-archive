/**
 * Page registry: view id -> verbatim partial HTML (content/pages/*.ts,
 * generated from the original pages/*.html) plus any page-scoped
 * dictionary strings. Server-only: news cards/dictionary are derived
 * from data/news records here at build time.
 */
import { newsPageHtml } from './news';
import pageMeta from '../data/page-meta.json';
import { absoluteUrl, pageJsonLd, routePath } from './seo';

import home from '../content/pages/home';
import about from '../content/pages/about';
import newsSkeleton from '../content/pages/news';
import bookmarks from '../content/pages/bookmarks';
import official from '../content/pages/official';
import story from '../content/pages/story';
import episodes from '../content/pages/episodes';
import rebuild from '../content/pages/rebuild';
import watch from '../content/pages/watch';
import codex from '../content/pages/codex';
import people from '../content/pages/people';
import scenes from '../content/pages/scenes';
import music from '../content/pages/music';
import quiz from '../content/pages/quiz';
import analysis from '../content/pages/analysis';
import symbols from '../content/pages/symbols';
import pilgrimage from '../content/pages/pilgrimage';
import anno from '../content/pages/anno';
import manga from '../content/pages/manga';
import impact from '../content/pages/impact';
import behind from '../content/pages/behind';
import sources from '../content/pages/sources';

export interface PageContent {
  html: string;
}

/** Wrap card titles in links to their independent detail pages
 *  (build-time, so crawlers and no-JS readers get them too). */
function linkifyTitles(view: string, html: string): string {
  switch (view) {
    case 'home':
      return html.replace(
        /<h3>(<span data-i18n="nw\.r\.([a-z0-9-]+)\.t">)/g,
        '<h3><a class="cardtitlelink" href="/news/$2/">$1',
      ).replace(
        /(<span data-i18n="nw\.r\.[a-z0-9-]+\.t">[^<]*<\/span>)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'codex':
      return html.replace(
        /<h3>(<span data-i18n="cx\.([a-z0-9-]+)\.name">)/g,
        '<h3><a class="cardtitlelink" href="/codex/$2/">$1',
      ).replace(
        /(<span data-i18n="cx\.[a-z0-9-]+\.name">[^<]*<\/span>)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'impact':
      return html.replace(
        /<h3>(<span data-i18n="im\.([a-z]+\d+)\.t">)/g,
        '<h3><a class="cardtitlelink" href="/impact/$2/">$1',
      ).replace(
        /(<span data-i18n="im\.[a-z]+\d+\.t">[^<]*<\/span>)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'people':
      return html.replace(
        'style="font-size:20px;',
        'style="font-size:calc(20px*var(--fscale,1));',
      ).replace(
        /<h3>(<span data-i18n="pp\.([a-z]+)\.name">)/g,
        '<h3><a class="cardtitlelink" href="/people/$2/">$1',
      ).replace(
        /(<span data-i18n="pp\.[a-z]+\.name">[^<]*<\/span>)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'scenes':
      return html.replace(
        /<p class="src">(<span data-i18n="(sc\d+)\.src">)/g,
        '<p class="src"><a class="cardtitlelink" href="/scenes/$2/">$1',
      ).replace(
        /(<span data-i18n="sc\d+\.src">[^<]*<\/span>)<\/p>/g,
        '$1</a></p>',
      );
    default:
      return html;
  }
}

const PAGES: Record<string, () => PageContent> = {
  home: () => ({ html: linkifyTitles('home', home) }),
  about: () => ({ html: about }),
  news: () => ({ html: newsPageHtml(newsSkeleton) }),
  bookmarks: () => ({ html: bookmarks }),
  official: () => ({ html: official }),
  story: () => ({ html: story }),
  episodes: () => ({ html: episodes }),
  rebuild: () => ({ html: rebuild }),
  watch: () => ({ html: watch }),
  codex: () => ({ html: linkifyTitles('codex', codex) }),
  people: () => ({ html: linkifyTitles('people', people) }),
  scenes: () => ({ html: linkifyTitles('scenes', scenes) }),
  music: () => ({ html: music }),
  quiz: () => ({ html: quiz }),
  analysis: () => ({ html: analysis }),
  symbols: () => ({ html: symbols }),
  pilgrimage: () => ({ html: pilgrimage }),
  anno: () => ({ html: anno }),
  manga: () => ({ html: manga }),
  impact: () => ({ html: linkifyTitles('impact', impact) }),
  behind: () => ({ html: behind }),
  sources: () => ({ html: sources }),
};

export function getPage(view: string): PageContent | null {
  const make = PAGES[view];
  return make ? make() : null;
}

export interface PageMetaEntry {
  img: string;
  name: string[] | null;
  desc: string[];
}
export const PAGE_META = pageMeta as unknown as Record<string, PageMetaEntry>;

/** English-default share/SEO metadata for a view (the client runtime
 *  re-applies title/meta in the reader's language, as the original
 *  metaUpdate did). `canonicalPath` overrides the self-canonical for
 *  duplicate-content routes (news pagination canonicalises to
 *  /news/). No hreflang: see the limitation note in lib/seo.ts. */
export function pageMetadata(view: string, canonicalPath?: string) {
  const m = PAGE_META[view] ?? PAGE_META.home;
  const site = 'EVA Archive';
  const title = m.name ? m.name[3] + ' | ' + site : site;
  const desc = m.desc[3];
  const img = m.img.startsWith('assets/') ? '/' + m.img : m.img;
  const canonical = canonicalPath ?? routePath(view);
  return {
    title,
    description: desc,
    alternates: { canonical },
    // Bookmarks hold only the reader's own local data: keep the page
    // reachable but out of search indexes.
    robots:
      view === 'bookmarks'
        ? { index: false, follow: true }
        : { index: true, follow: true, 'max-image-preview': 'large' as const },
    openGraph: {
      type: 'website' as const,
      siteName: 'EVA Archive',
      title,
      description: desc,
      url: absoluteUrl(canonical),
      locale: 'en_US',
      alternateLocale: ['zh_HK', 'yue_HK', 'zh_CN', 'ja_JP', 'ko_KR', 'es_ES', 'fr_FR'],
      images: [{ url: img, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image' as const,
      title,
      description: desc,
      images: [img],
    },
  };
}

/** Per-route WebPage/BreadcrumbList JSON-LD from the same meta. */
export function pageJsonLdFor(view: string): object {
  const m = PAGE_META[view] ?? PAGE_META.home;
  const img = m.img.startsWith('assets/') ? '/' + m.img : m.img;
  return pageJsonLd({
    view,
    name: m.name ? m.name[3] : 'EVA Archive',
    description: m.desc[3],
    image: img,
  });
}
