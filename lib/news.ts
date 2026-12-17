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
import { dateLineHtml, dateSortKey, type EventPeriod, type PublishedStatus, type SourceRef } from './dates';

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
  /** Event/sale/exhibition period, when confirmed; else null. */
  eventPeriod: EventPeriod | null;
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

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/* Natural image size from the file header (WebP/JPEG only, which
   is all news covers use), cached per path. Cards carry
   width/height attributes so the browser reserves the natural
   ratio before the lazy image loads, and the client row-sync
   (lib/page-runtime.ts) reads the same attributes to equalise
   image-area heights per row. The shard generator carries its
   own copy of this parser (scripts/generate-list-shards.mjs). */
const imageSizeCache = new Map<string, [number, number] | null>();
function imageSize(src: string): [number, number] | null {
  const cached = imageSizeCache.get(src);
  if (cached !== undefined) return cached;
  let size: [number, number] | null = null;
  try {
    const fd = fs.openSync(path.join(process.cwd(), 'public', src), 'r');
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const b = buf.subarray(0, n);
    if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8X') size = [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
      else if (kind === 'VP8L') {
        const v = b.readUInt32LE(21);
        size = [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
      } else if (kind === 'VP8 ') {
        size = [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      }
    } else if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          size = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
          break;
        }
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* missing file: no size attributes, layout still works */ }
  imageSizeCache.set(src, size);
  return size;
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
        ? `        <figure class="cardimg detailcover" style="--img:url('${esc(src)}')"><img src="${esc(src)}"${dimAttrs} alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" data-lb-cover="1" loading="lazy" decoding="async"></figure>`
        : `        <figure class="cardimg" style="--img:url('${esc(src)}')"><a class="cardimglink" href="/news/${slugFor('news', rid)}/"><img src="${esc(src)}"${dimAttrs} alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" loading="lazy" decoding="async"></a></figure>`,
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
    const coverFig = r.image
      ? `<figure><img src="${esc(r.image.startsWith('assets/') ? '/' + r.image : r.image)}" alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" loading="lazy" decoding="async"><figcaption><span data-i18n="nw.r.${rid}.t">${esc(en('t'))}</span></figcaption></figure>`
      : '';
    const figs =
      coverFig +
      r.images
      .map((im) => {
        const src = im.src.startsWith('assets/') ? '/' + im.src : im.src;
        return `<figure><img src="${esc(src)}" alt="${esc(en(im.altKey))}" data-i18n-alt="nw.r.${rid}.${im.altKey}" loading="lazy" decoding="async"><figcaption><span data-i18n="nw.r.${rid}.${im.altKey}">${esc(en(im.altKey))}</span></figcaption></figure>`;
      })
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

/** Server-rendered pager links (real URLs, so pagination works
 *  without JS and crawlers can follow it; the client runtime
 *  re-renders the same pager for filtered views). Labels carry
 *  data-i18n keys and hrefs are localised by lib/localize.ts. */
export function newsPagerHtml(page: number, pages: number): string {
  const href = (n: number) => (n <= 1 ? '/news/' : `/news/${n}/`);
  const parts: string[] = [];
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
