/**
 * News record loading (build time only).
 *
 * One JSON file per record in data/news/ is the single source of
 * truth, under the date model and completeness rules
 * summarised below. This module reads, sorts and localises those records for
 * list cards, detail pages, RSS, search and bookmarks; adding a
 * news item never requires code changes here.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { LocalizedText } from './i18n';
import newsSearchIdx from '../data/news-search-idx.json';
import { slugFor } from './slugs';
import { imageSize } from './image-size';
import { IMG_SIZES, responsiveAttrs, thumbUrl } from './cdn-image';
import { dateLineHtml, dateSortKey, type EventPeriod, type PublishedStatus, type SourceRef } from './dates';
import { newsYearStarts } from '../scripts/news-years.mjs';

/**
 * Latest-news records, one JSON file per item: data/news/<id>.json.
 * Adding news = add one such file only (fields: id, publishedAt,
 * releaseAt?, eventPeriod, sources, category, regions, search,
 * image, images, coverage, link, source,
 * i18n{date,t,short,full,d,p1..,gal1..};
 * publishedAt is the earliest source publication date and is what
 * cards show and lists sort by; releaseAt is the single-day goods
 * release date and eventPeriod the event/sale period, each shown
 * separately — never conflated (see lib/dates.ts);
 * short = brief summary for lists/share, full = detailed translated * summary/key points for the detail page — never a verbatim repost,
 * always link the original. full must cover every actionable detail
 * in the source (dates, venues/addresses, prices, registration,
 * conditions, links) and images[] must carry every source image
 * beyond the main image, shown as a gallery on the detail page;
 * coverage records the source-image count so omissions are explicit
 * explicitly. Cards, pagination and nw.r.* strings
 * are derived at build time. Server-only; never import client-side.
 */
export interface EventVenue {
  /** Venue name in its original wording. */
  name: string;
  streetAddress: string;
  addressLocality: string;
  addressRegion?: string;
  postalCode?: string;
  /** ISO 3166-1 alpha-2 country code. */
  addressCountry: string;
}

export type EventStatus =
  | 'scheduled'
  | 'cancelled'
  | 'postponed'
  | 'rescheduled';

export interface NewsRecord {
  id: string;
  /** Earliest source publication date (YYYY-MM-DD). */
  publishedAt: string;
  publishedStatus: PublishedStatus;
  /** Single-day release date (YYYY-MM-DD) for goods, when
   *  confirmed; absent/null otherwise. */
  releaseAt?: string | null;
  /** Last substantive content update (YYYY-MM-DD); absent/null
   *  when never updated. Sitemap lastmod only (see lib/dates.ts). */
  updatedAt?: string | null;
  /** Date this record's page was first published on this site
   *  (YYYY-MM-DD), stamped at creation from 2026-12-20 on;
   *  absent on older records. Fallback datePublished only. */
  addedAt?: string | null;
  /** Event/sale/exhibition period, when confirmed; else null. */
  eventPeriod: EventPeriod | null;
  /** Single-venue physical public event venue, captured from the
   *  first-party source at creation time. Its presence is the
   *  editorial assertion that this record is one such event and
   *  may carry Event structured data; absent otherwise (never
   *  inferred from category). News records only. */
  eventVenue?: EventVenue | null;
  /** Event organiser, when the first-party source names one. */
  organizer?: { name: string; url?: string } | null;
  /** Event status when it deviates from scheduled. */
  eventStatus?: EventStatus | null;
  /** Every source with its own publication date (null = unknown). */
  sources: SourceRef[];
  /** Cross-links to related records ("section:id" or same-section id). */
  related?: string[];
  category: string;
  regions: string[];
  search: string;
  image: string | null;
  /** Additional source images beyond the main image, in source
   *  order; rendered as a gallery on the detail page only.
   *  altKey names the record's i18n alt/caption strings (gal1..). */
  images?: { src: string; altKey: string }[];
  /** Completeness audit against the first-party source:
   *  sourceImages = distinct images in the source article/post,
   *  detailsChecked = full text verified detail-by-detail.
   *  Omitted images need an explicit reason. */
  coverage?: {
    sourceImages: number;
    detailsChecked: boolean;
    imagesOmitted?: string;
  };
  link: string;
  source: string;
  i18n: {
    date: LocalizedText;
    t: LocalizedText;
    /** Brief summary (list cards, share copy, meta description). */
    short: LocalizedText;
    /** Detailed translated summary / key points (detail page). */
    full: LocalizedText;
    d: LocalizedText;
    [key: string]: LocalizedText;
  };
}

const CATKEY: Record<string, string> = {
  new: 'nw.cNew',
  stream: 'nw.cStream',
  event: 'nw.cEvent',
  food: 'nw.cFood',
  live: 'nw.cLive',
  goods: 'nw.cGoods',
  official: 'nw.cOfficial',
};
const REGKEY: Record<string, string> = {
  jp: 'nw.rJp',
  cn: 'nw.rCn',
  hk: 'nw.rHk',
  tw: 'nw.rTw',
  kr: 'nw.rKr',
  sg: 'nw.rSg',
  global: 'nw.rGlobal',
};

function loadNews(): NewsRecord[] {
  const dir = path.join(process.cwd(), 'data', 'news');
  if (!fs.existsSync(dir)) return [];
  const records: NewsRecord[] = [];
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(path.join(dir, file), 'utf8'),
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`data/news/${file} must contain one record object`);
    }
    const r = parsed as NewsRecord;
    if (r.id !== file.replace(/\.json$/, '')) {
      throw new Error(`data/news/${file}: id must match the file name`);
    }
    records.push(r);
  }
  // Newest published first: (publishedAt, id) descending.
  return records.sort(
    (a, b) =>
      dateSortKey(b.publishedAt).localeCompare(dateSortKey(a.publishedAt)) ||      b.id.localeCompare(a.id),
  );
}

const news: NewsRecord[] = loadNews();
export default news;

export const LATEST_NEWS_DATE: string | null = news[0]?.publishedAt ?? null;export const NEWS_PER_PAGE = 30;
export const NEWS_PAGES = Math.max(1, Math.ceil(news.length / NEWS_PER_PAGE));

/** Home links straight to the article. Keep the record ID and heading
 *  so the standard bookmark and share controls can attach. */
export function newsHeadlineHtml(record: NewsRecord): string {
  const { id, category, image } = record;
  const href = `/news/${slugFor('news', id)}/`;
  const src = image?.startsWith('assets/') ? '/' + image : image;
  const cover = src ? `src="${esc(thumbUrl(src))}"` : 'src="/assets/images/og-en.png" data-og-fallback="1"';
  return `<article class="newscard" data-news-id="${esc(id)}">
    <a class="home-thumbnail" href="${href}" tabindex="-1" aria-hidden="true">
      <img ${cover} loading="lazy" decoding="async" alt="">
    </a>
    <div class="home-news-meta">
      <span data-i18n="${CATKEY[category] ?? 'nw.cOfficial'}"></span>
      <span data-i18n="nw.r.${id}.date"></span>
    </div>
    <h3><a class="cardtitlelink" href="${href}" data-i18n="nw.r.${id}.t"></a></h3>
  </article>`;
}

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/** Card markup identical to scripts/generate-news.py card() in the
 *  original site, except asset URLs are root-absolute and the card
 *  carries its search-index position. */
export function newsCardHtml(r: NewsRecord, full = false): string {
  const rid = r.id;
  const en = (suf: string): string => (r.i18n[suf] ?? ['', '', '', ''])[3];
  const idx = (newsSearchIdx as Record<string, number>)[rid];
  const out: string[] = [
    `      <article class="card newscard" data-news-id="${esc(rid)}" data-newscat="${esc(r.category)}" data-region="${esc(r.regions.join(' '))}" data-search="${esc(r.search)}"${idx != null ? ` data-search-idx="${idx}"` : ''}>`,
  ];
  if (r.image) {
    const src = r.image.startsWith('assets/') ? '/' + r.image : r.image;
    /* No date caption under the image: the labelled dateline
       below already shows the published date (Huan, 2026-12-16:
       do not show the published date twice). */
    /* List-card covers never open the lightbox (Huan,
       2026-12-17): they link to the detail page, where the
       same image is the first gallery image and zoom lives
       in the gallery. The detail cover stays at the top and
       is marked so the lightbox maps it to gallery index 0
       instead of cycling it twice. Covers are never cropped
       and carry no fixed frame (Huan, 2026-12-18): the image
       area follows the natural ratio, equalised per row to
       the tallest image under a height cap, the shorter or
       capped image centred over a blurred copy of itself
       (--img; base.css + row-sync in lib/page-runtime.ts).
       The detail cover is the same treatment full-width. */
    const dim = imageSize(src);
    const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
    out.push(
      full
        ? `        <figure class="cardimg detailcover" style="--img:url('${esc(thumbUrl(src))}')"><img ${responsiveAttrs(src, IMG_SIZES.detailHero, dim?.[0])}${dimAttrs} alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" data-lb-cover="1" loading="lazy" decoding="async"></figure>`
        : `        <figure class="cardimg" style="--img:url('${esc(thumbUrl(src))}')"><a class="cardimglink" href="/news/${slugFor('news', rid)}/"><img ${responsiveAttrs(src, IMG_SIZES.newsCard, dim?.[0])}${dimAttrs} alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" loading="lazy" decoding="async"></a></figure>`,
    );
  } else if (!full) {
    /* No source image (most records): the list card shows the
       designed brand OG card instead of an empty cover area
       (Huan, 2026-12-18). Presentation only — the record keeps
       image: null, so coverage/source-image counts are untouched
       and the detail page gains no fabricated cover. The English
       card is the placeholder; lib/localize.ts swaps in the
       route language's card (og-<lang>.png) at build time. */
    const og = '/assets/images/og-en.png';
    out.push(
      `        <figure class="cardimg" data-og-fallback="1" style="--img:url('${og}')"><a class="cardimglink" href="/news/${slugFor('news', rid)}/"><img src="${og}" width="1200" height="630" data-og-fallback="1" alt="" loading="lazy" decoding="async"></a></figure>`,
    );
  }
  let tags = `<span class="newstag"><span data-i18n="${CATKEY[r.category] ?? 'nw.cOfficial'}"></span></span>`;
  tags += r.regions
    .filter((g) => g in REGKEY)
    .map((g) => `<span class="regiontag"><span data-i18n="${REGKEY[g]}"></span></span>`)
    .join('');
  out.push(`        <p class="newsmeta">${tags}</p>`);
  out.push('        ' + dateLineHtml(r));
  out.push(
    full
      ? `        <h3><span data-i18n="nw.r.${rid}.t">${esc(en('t'))}</span></h3>`
      : `        <h3><a class="cardtitlelink" href="/news/${slugFor('news', rid)}/"><span data-i18n="nw.r.${rid}.t">${esc(en('t'))}</span></a></h3>`,
  );
  if (full) {
    /* Detail page: article-form full text (headed sections). */
    out.push(
      `        <div class="newsbody newsfull articlebody"><span data-i18n="nw.r.${rid}.full">${esc(en('full')).replace(/\n\n+/g, '<br><br>')}</span></div>`,
    );
  } else {
    out.push(
      `        <p class="newsbody"><span data-i18n="nw.r.${rid}.short">${esc(en('short'))}</span></p>`,
    );
  }
  if (full && r.images?.length) {
    /* Detail-page gallery: the cover image first (same image
       as the top cover, Huan 2026-12-17), then every
       additional source image in source order, so zoom is
       one gallery browsed in sequence. No link wrapper: the
       shell lightbox opens .view images in place with
       prev/next. List cards keep the single main image. */
    const galFig = (src: string, altKey: string): string => {
      const dim = imageSize(src);
      const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
      return `<figure><span class="newsgalimg" style="--img:url('${esc(thumbUrl(src))}')"><img ${responsiveAttrs(src, IMG_SIZES.detailGrid, dim?.[0])}${dimAttrs} alt="${esc(en(altKey))}" data-i18n-alt="nw.r.${rid}.${altKey}" loading="lazy" decoding="async"></span><figcaption><span data-i18n="nw.r.${rid}.${altKey}">${esc(en(altKey))}</span></figcaption></figure>`;
    };
    const coverFig = r.image
      ? galFig(r.image.startsWith('assets/') ? '/' + r.image : r.image, 't')
      : '';
    const figs =
      coverFig +
      r.images
        .map((im) =>
          galFig(im.src.startsWith('assets/') ? '/' + im.src : im.src, im.altKey),
        )
        .join('');
    out.push(`        <div class="newsgallery">${figs}</div>`);
  }
  const pts = full
    ? []
    : Object.keys(r.i18n)
        .filter((k) => /^p\d+$/.test(k))
        .sort();
  if (pts.length) {
    const lis = pts
      .map((k) => `<li><span data-i18n="nw.r.${rid}.${k}">${esc(en(k))}</span></li>`)
      .join('');
    out.push(`        <ul class="newspts">${lis}</ul>`);
  }
  /* Sources show on the detail page only, never on list cards
     (home / news list / filtered views) — Huan, 2026-12-16. */
  const srcs = !full
    ? []
    : r.sources?.length
      ? r.sources
      : r.link
        ? [{ href: r.link, label: r.source ?? '', publishedAt: r.publishedAt }]
        : [];
  if (srcs.length) {    out.push(
      '        <div class="offlinks">' +
        srcs
          .map(
            (s, i) =>
              `<a class="offbtn${i === 0 ? ' primary' : ''}" href="${esc(s.href)}" target="_blank" rel="noopener"><span data-i18n="nw.readOriginal">Read original</span> · ${esc(s.label)}${s.publishedAt ? ` · ${esc(s.publishedAt)}` : ''} ↗</a>`,
          )
          .join('') +
        '</div>',
    );
  }
  out.push('      </article>');
  return out.join('\n');
}

function newsPageNumbers(page: number, pages: number): (number | string)[] {
  const seen = new Set<number>();
  [1, 2, page - 2, page - 1, page, page + 1, page + 2, pages - 1, pages]
    .filter((n) => n >= 1 && n <= pages)
    .forEach((n) => seen.add(n));
  const seq: (number | string)[] = [];
  let prev = 0;
  [...seen].sort((a, b) => a - b).forEach((n) => {
    if (prev && n - prev > 1) seq.push('…');
    seq.push(n);
    prev = n;
  });
  return seq;
}

export interface NewsYearStart {
  year: string;
  /** Listing page holding this year's first (newest) record. */
  page: number;
}

/* Derived from the same publishedAt-descending order the listing
   renders (scripts/news-years.mjs), so year jumps stay correct
   as records are added — never hard-code page numbers. */
export const NEWS_YEAR_STARTS: NewsYearStart[] = newsYearStarts(
  news.map((r) => r.publishedAt),
  NEWS_PER_PAGE,
);

/** Year row for the news listing: one static link per year to
 *  the page where that year starts, so historical records are a
 *  few clicks from the homepage instead of dozens of pager steps.
 *  Year is also the third filter dimension: with a category or
 *  region selected, the runtime intercepts these links and
 *  filters by year instead of navigating (data-year); the static
 *  hrefs stay for the unfiltered jump and for crawlers. The
 *  current section is the year with the greatest start page
 *  not past `page` (ties mark every year starting on that page).
 *  Hrefs are localised by lib/localize.ts; the client runtime
 *  re-marks the current year as it paginates (data-year-page). */
export function newsYearNavHtml(page: number): string {
  const href = (n: number) => (n <= 1 ? '/news/' : `/news/${n}/`);
  const sectionPage = Math.max(
    0,
    ...NEWS_YEAR_STARTS.filter((s) => s.page <= page).map((s) => s.page),
  );
  const links =
    `<a href="/news/" data-year="all" data-year-page="1"><span data-i18n="nw.yearAll">All years</span></a>` +
    NEWS_YEAR_STARTS.map((s) => {
      const current = s.page === sectionPage ? ' aria-current="true"' : '';
      return `<a href="${href(s.page)}" data-year="${s.year}" data-year-page="${s.page}"${current}>${s.year}</a>`;
    }).join('');
  const currentYears = NEWS_YEAR_STARTS.filter(
    (s) => s.page === sectionPage,
  )
    .map((s) => s.year)
    .join(' / ');
  /* Collapsed by default (native details: opens without JS, the
     year links stay in the static HTML for crawlers, click depth
     unchanged). The summary names the current year section; the
     runtime keeps it in sync as it paginates. */
  return `<details class="newsyearnav" data-newsyears><summary><span data-i18n="nw.yearLabel">Browse news by year</span> · <span data-yearcurrent>${currentYears}</span></summary><nav class="newsyearlinks" aria-label="Browse news by year" data-i18n-aria="nw.yearLabel">${links}</nav></details>`;
}

/** Server-rendered pager links (real URLs, so pagination works
 *  without JS and crawlers can follow it; the client runtime
 *  re-renders the same pager for filtered views). Labels carry
 *  data-i18n keys and hrefs are localised by lib/localize.ts.
 *  ±10/±20 jumps sit outside prev/next; out-of-range jumps render
 *  disabled, matching the prev/next convention. */
export function newsPagerHtml(page: number, pages: number): string {
  const href = (n: number) => (n <= 1 ? '/news/' : `/news/${n}/`);
  const jump = (delta: number, label: string, key: string): string => {
    const target = page + delta;
    return target >= 1 && target <= pages
      ? `<a class="pgnav pgjump" href="${href(target)}" aria-label="${label}" data-i18n-aria="${key}">${delta < 0 ? `«${-delta}` : `${delta}»`}</a>`
      : `<span class="pgnav pgjump pgdisabled" aria-disabled="true">${delta < 0 ? `«${-delta}` : `${delta}»`}</span>`;
  };
  const parts: string[] = [];
  parts.push(jump(-20, 'Jump back 20 pages', 'nw.pageBack20'));
  parts.push(jump(-10, 'Jump back 10 pages', 'nw.pageBack10'));
  parts.push(
    page > 1
      ? `<a class="pgnav" href="${href(page - 1)}" rel="prev">‹ <span data-i18n="nw.pagePrev">Previous</span></a>`
      : '<span class="pgnav pgdisabled" aria-disabled="true">‹ <span data-i18n="nw.pagePrev">Previous</span></span>',
  );
  for (const n of newsPageNumbers(page, pages)) {
    if (n === '…') {
      parts.push('<span class="pgellipsis">…</span>');
    } else {
      const current = n === page ? ' aria-current="page"' : '';
      parts.push(`<a href="${href(n as number)}"${current}>${n}</a>`);
    }
  }
  parts.push(
    page < pages
      ? `<a class="pgnav" href="${href(page + 1)}" rel="next"><span data-i18n="nw.pageNext">Next</span> ›</a>`
      : '<span class="pgnav pgdisabled" aria-disabled="true"><span data-i18n="nw.pageNext">Next</span> ›</span>',
  );
  parts.push(jump(10, 'Jump forward 10 pages', 'nw.pageForward10'));
  parts.push(jump(20, 'Jump forward 20 pages', 'nw.pageForward20'));
  return parts.join('');
}

/** Fill the news page skeleton (content/pages/news.ts) with one
 *  page of records. Only that page's cards are in the HTML; other
 *  pages and filtered views load from the list shards generated by
 *  scripts/generate-list-shards.mjs. */
export function newsPageHtml(skeleton: string, page = 1): string {
  const safePage = Math.min(Math.max(1, page), NEWS_PAGES);
  const start = (safePage - 1) * NEWS_PER_PAGE;
  const cards = news.slice(start, start + NEWS_PER_PAGE);
  return skeleton
    .replace(
      '<nav class="newspager"',
      () => `${newsYearNavHtml(safePage)}\n    <nav class="newspager"`,
    )
    .replace(
      '<!--NEWS_CARDS-->',
      () => '\n' + cards.map((r) => newsCardHtml(r)).join('\n') + '\n      ',
    )
    .replace('<!--NEWS_TOTAL-->', String(news.length))
    .replace(
      /(<nav class="newspager" data-newspager[^>]*>)<\/nav>/g,
      `$1${newsPagerHtml(safePage, NEWS_PAGES)}</nav>`,
    )
    .replace(
      '<div class="newsgrid" data-newsgrid id="newsGrid">',
      `<div class="newsgrid" data-newsgrid id="newsGrid" data-news-page="${safePage}" data-news-pages="${NEWS_PAGES}" data-news-total="${news.length}">`,
    );
}
