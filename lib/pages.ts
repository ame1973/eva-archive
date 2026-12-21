/**
 * Page registry: view id -> verbatim partial HTML (content/pages/*.ts,
 * generated from the original pages/*.html) plus any page-scoped
 * dictionary strings. Server-only: news cards/dictionary are derived
 * from data/news records here at build time.
 */
import { newsPageHtml } from './news';
import { collabPageHtml } from './collab';
import { injectImpactDates, stripImpactSources } from './impact';
import { uncroppedCardImages } from './card-images';
import { musicPageHtml } from './music';
import pageMeta from '../data/page-meta.json';
import uiDict from '../data/i18n/ui.json';
import {
  absoluteLanguageAlternates,
  absoluteUrl,
  pageJsonLd,
  routePath,
  siteName,
} from './seo';
import { localizeHtml } from './localize';
import { slugFor } from './slugs';
import type { EvaMetadata } from './metadata';
import {
  DEFAULT_LANG,
  LANGS,
  OG_LOCALES,
  localizedPath,
  pickLang,
  type Lang,
} from './locale';

import home from '../content/pages/home';
import about from '../content/pages/about';
import newsSkeleton from '../content/pages/news';
import bookmarks from '../content/pages/bookmarks';
import downloads from '../content/pages/downloads';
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
import glossary from '../content/pages/glossary';
import versions from '../content/pages/versions';
import interval from '../content/pages/interval';
import timeline from '../content/pages/timeline';
import series from '../content/pages/series';
import publications from '../content/pages/publications';
import games from '../content/pages/games';
import questions from '../content/pages/questions';
import analysis from '../content/pages/analysis';
import symbols from '../content/pages/symbols';
import pilgrimage from '../content/pages/pilgrimage';
import anno from '../content/pages/anno';
import manga from '../content/pages/manga';
import impact from '../content/pages/impact';
import collabSkeleton from '../content/pages/collab';
import behind from '../content/pages/behind';
import sources from '../content/pages/sources';

export interface PageContent {
  html: string;
}

/** Wrap card titles in links to their independent detail pages
 *  (build-time, so crawlers and no-JS readers get them too). */
function linkifyTitles(view: string, html: string): string {
  switch (view) {
    case 'games':
      return html.replace(/<article class="gamecard" data-game-id="([^"]+)"[\s\S]*?<\/article>/g,
        (card, id) => card
          .replace(/<div class="gamesources">[\s\S]*$/, '</div></div></article>')
          .replace('<h3>', `<h3><a class="cardtitlelink" href="/games/${slugFor('games', id)}/">`)
          .replace('</h3>', '</a></h3>'),
      );
    case 'codex':
      // Text-only cards need their synopsis in place of an illustration.
      return html.replace(/<article class="cx"[\s\S]*?<\/article>/g, (card) => {
        if (!card.includes('<img ')) return card.replace(/<div class="chips">[\s\S]*$/, '</div></div></article>');
        return card.replace(/<div class="articlebody">[\s\S]*$/, '</div></article>');
      }).replace(
        /<h3>(<span data-i18n="cx\.([a-z0-9-]+)\.name">)/g,
        (_m, span, id) => `<h3><a class="cardtitlelink" href="/codex/${slugFor('codex', id)}/">${span}`,
      ).replace(
        /(<span data-i18n="cx\.[a-z0-9-]+\.name">[^<]*<\/span>)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'impact':
      return html.replace(
        /<h3>(<span data-i18n="im\.([a-z]+\d+)\.t">)/g,
        (_m, span, id) => `<h3><a class="cardtitlelink" href="/impact/${slugFor('impact', id)}/">${span}`,
      ).replace(
        // Some titles carry an unconfirmed badge after the title
        // span; the link must close after it, not be left open.
        /(<span data-i18n="im\.[a-z]+\d+\.t">[^<]*<\/span>(?:\s*<span class="(?:klabel|unconf)"><span data-i18n="im\.unconf">[^<]*<\/span><\/span>)?)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'collab':
      return html.replace(
        /<h3>(<span data-i18n="im\.([a-z]+\d+)\.t">)/g,
        (_m, span, id) => `<h3><a class="cardtitlelink" href="/collab/${slugFor('collab', id)}/">${span}`,
      ).replace(
        /(<span data-i18n="im\.[a-z]+\d+\.t">[^<]*<\/span>(?:\s*<span class="(?:klabel|unconf)"><span data-i18n="im\.unconf">[^<]*<\/span><\/span>)?)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'people':
      return html.replace(
        /<dl>[\s\S]*?<\/article>/g,
        '</div></article>',
      ).replace(
        /<h3>(<span data-i18n="pp\.([a-z]+)\.name">)/g,
        (_m, span, id) => `<h3><a class="cardtitlelink" href="/people/${slugFor('people', id)}/">${span}`,
      ).replace(
        /(<span data-i18n="pp\.[a-z]+\.name">[^<]*<\/span>)<\/h3>/g,
        '$1</a></h3>',
      );
    case 'scenes':
      return html.replace(
        /<p class="src">(<span data-i18n="(sc\d+)\.src">)/g,
        (_m, span, id) => `<p class="src"><a class="cardtitlelink" href="/scenes/${slugFor('scenes', id)}/">${span}`,
      ).replace(
        /(<span data-i18n="sc\d+\.src">[^<]*<\/span>)<\/p>/g,
        '$1</a></p>',
      );
    default:
      return html;
  }
}

/** Cross-view goto controls in content partials are real links:
 *  crawlers, no-JS readers and middle-click follow the href; the
 *  runtime intercepts plain left clicks for navigate() semantics
 *  (data-sub panel, data-cxgo filter). */
function linkifyGoto(html: string): string {
  return html.replace(
    /<button\b([^>]*\bdata-goto="([a-z]+)"[^>]*)>([\s\S]*?)<\/button>/g,
    (_whole, attrs: string, view: string, inner: string) => {
      const sub = attrs.match(/\bdata-sub="([^"]+)"/)?.[1];
      const href =
        (view === 'home' ? '/' : `/${view}/`) +
        (sub ? `#${view}/${sub}` : '');
      return `<a${attrs} href="${href}">${inner}</a>`;
    },
  );
}

/** Exactly one H1 per page: the view's first heading (an h2 in
 *  the partials) is the page title. CSS renders h1.pageh1 exactly
 *  like the h2 it replaces. Home already carries its hero h1. */
function promotePageHeading(view: string, html: string): string {
  if (view === 'home') return html;
  return html.replace(/<h2>([\s\S]*?)<\/h2>/, '<h1 class="pageh1">$1</h1>');
}

const PAGES: Record<string, (variant?: number) => PageContent> = {
  home: () => ({ html: home }),
  about: () => ({ html: about }),
  news: (page) => ({ html: newsPageHtml(newsSkeleton, page ?? 1) }),
  bookmarks: () => ({ html: bookmarks }),
  downloads: () => ({ html: downloads }),
  official: () => ({ html: official }),
  story: () => ({ html: story }),
  episodes: () => ({ html: episodes }),
  rebuild: () => ({ html: rebuild }),
  watch: () => ({ html: watch }),
  codex: () => ({ html: linkifyTitles('codex', codex) }),
  people: () => ({ html: linkifyTitles('people', people) }),
  scenes: () => ({ html: linkifyTitles('scenes', scenes) }),
  music: () => ({ html: musicPageHtml(music) }),
  quiz: () => ({ html: quiz }),
  glossary: () => ({ html: glossary }),
  versions: () => ({ html: versions }),
  interval: () => ({ html: interval }),
  timeline: () => ({ html: timeline }),
  series: () => ({ html: series }),
  publications: () => ({ html: publications }),
  games: () => ({ html: linkifyTitles('games', games) }),
  questions: () => ({ html: questions }),
  analysis: () => ({ html: analysis }),
  symbols: () => ({ html: symbols }),
  pilgrimage: () => ({ html: pilgrimage }),
  anno: () => ({ html: anno }),
  manga: () => ({ html: manga }),
  /* List cards show no sources; detail pages do (2026-12-16). */
  impact: () => ({
    html: stripImpactSources(injectImpactDates(linkifyTitles('impact', impact))),
  }),
  collab: () => ({ html: linkifyTitles('collab', collabPageHtml(collabSkeleton)) }),
  behind: () => ({ html: behind }),
  sources: () => ({ html: sources }),
};

/* Base (English) and localised HTML are cached per view/language
   (and per news page variant: each pagination route renders only
   its own slice of cards). */
const baseCache = new Map<string, PageContent>();
const localisedCache = new Map<string, PageContent>();

export function getPage(
  view: string,
  lang: Lang = DEFAULT_LANG,
  variant?: number,
): PageContent | null {
  const make = PAGES[view];
  if (!make) return null;
  const baseKey = variant == null ? view : `${view}:${variant}`;
  let base = baseCache.get(baseKey);
  if (!base) {
    base = {
      html: uncroppedCardImages(
        promotePageHeading(view, linkifyGoto(make(variant).html)),
        view,
      ),
    };
    baseCache.set(baseKey, base);
  }
  const cacheKey = `${lang}:${baseKey}`;
  let localised = localisedCache.get(cacheKey);
  if (!localised) {
    localised = { html: localizeHtml(base.html, lang) };
    localisedCache.set(cacheKey, localised);
  }
  return localised;
}

export interface PageMetaEntry {
  img: string;
  name: string[] | null;
  desc: string[];
}
export const PAGE_META = pageMeta as unknown as Record<string, PageMetaEntry>;

/** Share/SEO metadata for a view in one language: localised
 *  title/description, self-canonical for that language's URL and
 *  hreflang alternates for every locale. The unprefixed canonical
 *  path also identifies a specific listing page. */
export function pageMetadata(
  view: string,
  canonicalPath?: string,
  lang: Lang = DEFAULT_LANG,
): EvaMetadata {
  const m = PAGE_META[view] ?? PAGE_META.home;
  const site = pickLang(
    (uiDict as Record<string, string[]>)['ui.title'],
    lang,
  );
  const name = m.name ? pickLang(m.name, lang) : null;
  const title = name ? name + (lang === 'en' ? ' | ' : '｜') + site : site;
  const desc = pickLang(m.desc, lang);
  // Every section page shares with the designed brand OG card in
  // the route's language (English on the unprefixed route).
  // Detail pages keep their own item image (lib/details.ts).
  const img = `/assets/images/og-${lang}.png`;
  const unprefixedCanonical = canonicalPath ?? routePath(view);
  const canonical = localizedPath(unprefixedCanonical, lang);
  return {
    title,
    description: desc,
    alternates: {
      canonical,
      languages: absoluteLanguageAlternates(unprefixedCanonical),
    },
    // Bookmarks and offline downloads hold only the reader's own
    // local data: keep the pages reachable but out of search indexes.
    robots:
      view === 'bookmarks' || view === 'downloads'
        ? { index: false, follow: true }
        : { index: true, follow: true, 'max-image-preview': 'large' as const },
    openGraph: {
      type: 'website' as const,
      siteName: siteName(lang),
      title,
      description: desc,
      url: absoluteUrl(canonical),
      locale: OG_LOCALES[lang],
      alternateLocale: LANGS.filter((l) => l !== lang).map(
        (l) => OG_LOCALES[l],
      ),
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
export function pageJsonLdFor(
  view: string,
  lang: Lang = DEFAULT_LANG,
): object {
  const m = PAGE_META[view] ?? PAGE_META.home;
  const img = `/assets/images/og-${lang}.png`;
  return pageJsonLd({
    view,
    name: m.name ? pickLang(m.name, lang) : siteName(lang),
    description: pickLang(m.desc, lang),
    image: img,
    lang,
  });
}
