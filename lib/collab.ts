/**
 * Collaboration record loading (build time only).
 *
 * One JSON file per record in data/collab/, mirroring lib/news.ts:
 * category, region tags, images, sources and the eight-language
 * short/detail text live in the record; cards and detail pages are
 * generated from it. Collab copy is purely descriptive (impact
 * analysis lives in the impact section).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { LocalizedText } from './i18n';
import { dateLineHtml, type EventPeriod, type PublishedStatus, type SourceRef } from './dates';
import { IMG_SIZES, responsiveAttrs, thumbAttrs, thumbUrl } from './cdn-image';
import { imageSize } from './image-size';
/**
 * Collaboration records, one JSON file per item:
 * data/collab/<id>.json — the same data-source pattern as latest
 * news (data/news + lib/news.ts). Adding a collaboration = add one
 * such file only (fields: id, category, order, regions, search,
 * searchIdx, unconfirmed, titleFallback, images, sources,
 * publishedAt, releaseAt?, eventPeriod — publishedAt is the
 * earliest source publication date shown on cards, releaseAt the
 * single-day release date and eventPeriod the collaboration
 * period, each shown separately, never conflated (lib/dates.ts);
 * i18n{t,o,s,p,alt,alt2?}; s = short list description, p = article-
 * form detail text, o = related brand/organisation). Cards and
 * im.<id>.* dictionary strings are derived at build time.
 * Server-only; never import client-side.
 */
export type CollabCategory =
  | 'brands'
  | 'fashion'
  | 'games'
  | 'travel'
  | 'products'
  | 'events';

export interface CollabRecord {
  id: string;
  category: CollabCategory;
  /** Position within the whole archive (category panels keep it). */
  order: number;
  regions: string[];
  search: string;
  searchIdx: number;
  unconfirmed: boolean;
  /** Server-rendered fallback title (localised at build time). */
  titleFallback: string;
  images: { src: string; alt: string; altKey: string; strip: number }[];
  sources: SourceRef[];
  /** Earliest source publication date; null = unconfirmed. */
  publishedAt: string | null;
  publishedStatus: PublishedStatus;
  /** Single-day release date (YYYY-MM-DD), when confirmed;
   *  absent/null otherwise. */
  releaseAt?: string | null;
  /** Last substantive content update (YYYY-MM-DD); absent/null
   *  when never updated. Sitemap lastmod only (see lib/dates.ts). */
  updatedAt?: string | null;
  /** Collaboration period, when confirmed; else null. */
  eventPeriod: EventPeriod | null;
  /** One legacy card carries an extra closing tag; preserved so
   *  the generated markup stays byte-identical to the original. */
  extraCloseDiv?: boolean;
  /** Cross-links to related records ("section:id" or same-section id). */
  related?: string[];
  i18n: {
    t: LocalizedText;
    o: LocalizedText;
    s: LocalizedText;
    p: LocalizedText;
    alt: LocalizedText;
    [key: string]: LocalizedText;
  };
}

export const COLLAB_CATEGORIES: CollabCategory[] = [
  'brands',
  'fashion',
  'games',
  'travel',
  'products',
  'events',
];

const REGKEY: Record<string, string> = {
  jp: 'nw.rJp',
  cn: 'nw.rCn',
  hk: 'nw.rHk',
  tw: 'nw.rTw',
  kr: 'nw.rKr',
  sg: 'nw.rSg',
  global: 'nw.rGlobal',
};

function loadCollab(): CollabRecord[] {
  const dir = path.join(process.cwd(), 'data', 'collab');
  if (!fs.existsSync(dir)) return [];
  const records: CollabRecord[] = [];
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(path.join(dir, file), 'utf8'),
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`data/collab/${file} must contain one record object`);
    }
    const r = parsed as CollabRecord;
    if (r.id !== file.replace(/\.json$/, '')) {
      throw new Error(`data/collab/${file}: id must match the file name`);
    }
    records.push(r);
  }
  return records.sort((a, b) => a.order - b.order);
}

const collab: CollabRecord[] = loadCollab();
export default collab;

/** Cards per batch on the list page (first batch server-rendered
 *  for the default category; the rest load from list shards). */
export const COLLAB_BATCH = 30;
export const COLLAB_DEFAULT_CATEGORY: CollabCategory = 'brands';

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Card markup identical to the original content partial. The
 *  list version omits the article-form full text (hidden on the
 *  list page, shown on the detail page): shipping it in every
 *  list card was most of the list page's weight. */
export function collabCardHtml(r: CollabRecord, full = false): string {
  /* Images are never cropped (posters/products carry text at
     the edges). List cards show at most the first two images
     at natural ratio under a height cap, with a numeric "+N"
     badge when more wait on the detail page; the detail page
     shows every image: the first full-width like a cover, the
     rest in a natural-ratio grid (base.css). Keep the list
     markup in sync with collabCardClientHtml in
     lib/page-runtime.ts. */
  const fig = (
    im: CollabRecord['images'][number],
    sizes: string,
    cls = '',
    badge = '',
    fixedThumb = false,
  ): string => {
    const dim = imageSize(im.src);
    const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
    /* Two-image list cards load the single 480px derivative the
       blurred backdrop already uses; a srcset there made
       high-DPR phones download the 1600px derivative too. */
    const attrs = fixedThumb
      ? thumbAttrs(im.src)
      : responsiveAttrs(im.src, sizes, dim?.[0]);
    return `<figure${cls ? ` class="${cls}"` : ''} style="--img:url('${esc(thumbUrl(im.src))}')"><img ${attrs}${dimAttrs} alt="${esc(im.alt)}" data-i18n-alt="im.${r.id}.${im.altKey}" loading="lazy" decoding="async">${badge}</figure>`;
  };
  let imgHtml = '';
  if (full) {
    if (r.images.length) {
      imgHtml =
        fig(r.images[0], IMG_SIZES.detailHero, 'detailfirst') +
        (r.images.length > 1
          ? `<div class="detailimgs">${r.images
              .slice(1)
              .map((im) => fig(im, IMG_SIZES.detailGrid))
              .join('')}</div>`
          : '');
    }
  } else if (r.images.length) {
    const shown = r.images.slice(0, 2);
    const more = r.images.length - shown.length;
    imgHtml =
      `<div class="cardimgs${shown.length > 1 ? ' two' : ''}">` +
      shown
        .map((im, i) =>
          fig(
            im,
            shown.length > 1 ? IMG_SIZES.collabTwo : IMG_SIZES.cardSingle,
            '',
            i === 1 && more > 0
              ? `<span class="imgmore" aria-hidden="true">+${more}</span>`
              : '',
            shown.length > 1,
          ),
        )
        .join('') +
      '</div>';
  }
  const regionTags = r.regions
    .filter((g) => g in REGKEY)
    .map(
      (g) =>
        `<span class="regiontag"><span data-i18n="${REGKEY[g]}"></span></span>`,
    )
    .join('');
  return (
    `<div class="card trivia impactcard collabcard" data-collab-id="${esc(r.id)}" data-region="${r.regions.join(' ')}" data-search="${esc(r.search)}" data-search-idx="${r.searchIdx}">` +
    `<h3><span data-i18n="im.${r.id}.t">${esc(r.titleFallback)}</span>` +
    (r.unconfirmed
      ? ' <span class="klabel"><span data-i18n="im.unconf">未確認</span></span>'
      : '') +
    '</h3>' +
    imgHtml +
    `<p class="regionline">${regionTags}</p>` +
    dateLineHtml(r) +
    `<p class="orgline"><span class="klabel"><span data-i18n="im.org">關聯品牌／機構</span></span> <span data-i18n="im.${r.id}.o"></span></p>` +
    `<p class="shortdesc"><span data-i18n="im.${r.id}.s"></span></p>` +
    (full
      ? `<div class="fulldesc articlebody"><span data-i18n="im.${r.id}.p"></span></div>`
      : '') +
    /* Sources show on the detail page only, never on list cards
       (Huan, 2026-12-16). */
    (full && r.sources.length      ? '<div class="offlinks">' +
        r.sources
          .map(
            (s) =>
              `<a class="offbtn" href="${s.href}" target="_blank" rel="noopener"><span data-i18n="im.src">出處</span> · ${esc(s.label)}${s.publishedAt ? ` · ${esc(s.publishedAt)}` : ''}↗</a>`,
          )
          .join('') +
        '</div>'
      : '') +
    '</div>' +
    (r.extraCloseDiv ? '</div>' : '')
  );
}

/** Fill the collab page skeleton (content/pages/collab.ts). Only
 *  the default category's first batch is server-rendered; other
 *  categories, later batches and region views load on demand from
 *  the list shards (scripts/generate-list-shards.mjs), so the list
 *  page no longer ships every card. Detail pages still render the
 *  full card via collabCardHtml(r, true). */
export function collabPageHtml(skeleton: string): string {
  let html = skeleton;
  for (const cat of COLLAB_CATEGORIES) {
    html = html.replace(`<!--COLLAB_CARDS:${cat}-->`, () =>
      cat === COLLAB_DEFAULT_CATEGORY
        ? collab
            .filter((r) => r.category === cat)
            .slice(0, COLLAB_BATCH)
            .map((r) => collabCardHtml(r))
            .join('')
        : '',
    );
  }
  return html;
}
