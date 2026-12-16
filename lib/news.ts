import fs from 'node:fs';
import path from 'node:path';
import type { LocalizedText } from './i18n';
import newsSearchIdx from '../data/news-search-idx.json';
import { slugFor } from './slugs';
import {
  eventPeriodLocalized,
  formatLocalizedDate,
  publishedAtOf,
  type EventPeriod,
} from './dates';

export type { EventPeriod };

/**
 * Latest-news records, one JSON file per item: data/news/<id>.json.
 * Adding news = add one such file only (fields: id, date, category,
 * publishedAt?, eventPeriod? — see lib/dates.ts for the date rule:
 * publishedAt/date is the earliest source date shown on cards and
 * used for sorting/RSS/sitemap; eventPeriod is the separate event
 * run and is never a publish date,
 * regions, search, image, link, source, i18n{date,t,short,full,d,p1..};
 * short = brief summary for lists/share, full = detailed translated
 * summary/key points for the detail page — never a verbatim repost,
 * always link the original). Cards, pagination and nw.r.* strings
 * are derived at build time. Server-only; never import client-side.
 */
export interface NewsRecord {
  id: string;
  /** Earliest source date (legacy name for publishedAt). */
  date: string;
  /** Explicit publish date; overrides `date` when present. */
  publishedAt?: string;
  /** Separate event run; never used as the publish date. */
  eventPeriod?: EventPeriod;
  category: string;
  regions: string[];
  search: string;
  image: string | null;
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
  // Newest published first: (publishedAt, id) descending. The
  // event period never affects ordering.
  return records.sort(
    (a, b) =>
      (publishedAtOf(b) ?? '').localeCompare(publishedAtOf(a) ?? '') ||
      b.id.localeCompare(a.id),
  );
}

const news: NewsRecord[] = loadNews();
export default news;

export const LATEST_NEWS_DATE: string | null =
  (news[0] && publishedAtOf(news[0])) || null;
export const NEWS_PER_PAGE = 30;
export const NEWS_PAGES = Math.max(1, Math.ceil(news.length / NEWS_PER_PAGE));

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
  /* Card date is the publish date (earliest source date). When an
     explicit publishedAt overrides the legacy date, the display
     string is derived from it (lib/localize.ts does the same for
     the other languages); the event period is shown separately
     on the detail page only. */
  const publishedAt = publishedAtOf(r) ?? r.date;
  const publishedDisplay = r.publishedAt
    ? formatLocalizedDate(r.publishedAt)[3]
    : en('date');
  const idx = (newsSearchIdx as Record<string, number>)[rid];
  const out: string[] = [
    `      <article class="card newscard" data-news-id="${esc(rid)}" data-newscat="${esc(r.category)}" data-region="${esc(r.regions.join(' '))}" data-search="${esc(r.search)}"${idx != null ? ` data-search-idx="${idx}"` : ''}>`,
  ];
  if (r.image) {
    const src = r.image.startsWith('assets/') ? '/' + r.image : r.image;
    out.push(
      `        <figure class="cardimg"><img src="${esc(src)}" alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" loading="lazy" decoding="async"><figcaption><time datetime="${esc(publishedAt)}"><span data-i18n="nw.r.${rid}.date">${esc(publishedDisplay)}</span></time></figcaption></figure>`,
    );
  }
  let tags = `<span class="newstag"><span data-i18n="${CATKEY[r.category] ?? 'nw.cOfficial'}"></span></span>`;
  tags += r.regions
    .filter((g) => g in REGKEY)
    .map((g) => `<span class="regiontag"><span data-i18n="${REGKEY[g]}"></span></span>`)
    .join('');
  out.push(
    `        <p class="newsmeta">${tags}<span class="newsdate"><span data-i18n="nw.r.${rid}.date">${esc(en('date'))}</span></span></p>`,
  );
  out.push(
    full
      ? `        <h3><span data-i18n="nw.r.${rid}.t">${esc(en('t'))}</span></h3>`
      : `        <h3><a class="cardtitlelink" href="/news/${slugFor('news', rid)}/"><span data-i18n="nw.r.${rid}.t">${esc(en('t'))}</span></a></h3>`,
  );
  if (full && r.eventPeriod) {
    out.push(
      `        <p class="eventperiod"><span class="klabel"><span data-i18n="nw.eventPeriod">Event period</span></span> <span data-i18n="nw.r.${rid}.eventPeriod">${esc(eventPeriodLocalized(r.eventPeriod)[3])}</span></p>`,
    );
  }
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
  if (r.link) {
    out.push(
      `        <div class="offlinks"><a class="offbtn primary" href="${esc(r.link)}" target="_blank" rel="noopener"><span data-i18n="nw.readOriginal">Read original</span> · ${esc(r.source ?? '')} ↗</a></div>`,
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
