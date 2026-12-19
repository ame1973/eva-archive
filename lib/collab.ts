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

/** List-card markup identical to the original content partial
 *  (two-image design retained, Huan 2026-12-20). The detail
 *  page (full) instead uses the news detail design outright
 *  (lib/news.ts newsCardHtml full): cover, category/region
 *  tags, dateline, title, org line, article-form full text,
 *  then the captioned gallery and sources — content before
 *  gallery, same order and classes as news. The list version
 *  omits the article-form full text: shipping it in every list
 *  card was most of the list page's weight. */
const CATKEY: Record<CollabCategory, string> = {
  brands: 'seg.coBrands',
  fashion: 'seg.coFashion',
  games: 'seg.coGames',
  travel: 'seg.coTravel',
  products: 'seg.coProducts',
  events: 'seg.coEvents',
};

export function collabCardHtml(r: CollabRecord, full = false): string {
  if (full) return collabDetailHtml(r);
  /* Images are never cropped (posters/products carry text at
     the edges). List cards show at most the first two images
     at natural ratio under a height cap, with a numeric "+N"
     badge when more wait on the detail page. Keep the list
     markup in sync with collabCardClientHtml in
     lib/page-runtime.ts. */
  const fig = (
    im: CollabRecord['images'][number],
    sizes: string,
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
    return `<figure style="--img:url('${esc(thumbUrl(im.src))}')"><img ${attrs}${dimAttrs} alt="${esc(im.alt)}" data-i18n-alt="im.${r.id}.${im.altKey}" loading="lazy" decoding="async">${badge}</figure>`;
  };
  let imgHtml = '';
  if (r.images.length) {
    const shown = r.images.slice(0, 2);
    const more = r.images.length - shown.length;
    imgHtml =
      `<div class="cardimgs${shown.length > 1 ? ' two' : ''}">` +
      shown
        .map((im, i) =>
          fig(
            im,
            shown.length > 1 ? IMG_SIZES.collabTwo : IMG_SIZES.cardSingle,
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
    '</div>' +
    (r.extraCloseDiv ? '</div>' : '')
  );
}

/** Detail page: news detail design (see collabCardHtml). */
function collabDetailHtml(r: CollabRecord): string {
  const out: string[] = [
    `<article class="card newscard collabcard" data-collab-id="${esc(r.id)}" data-collabcat="${esc(r.category)}" data-region="${esc(r.regions.join(' '))}" data-search="${esc(r.search)}" data-search-idx="${r.searchIdx}">`,
  ];
  const cover = r.images[0];
  if (cover) {
    const dim = imageSize(cover.src);
    const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
    out.push(
      `        <figure class="cardimg detailcover" style="--img:url('${esc(thumbUrl(cover.src))}')"><img ${responsiveAttrs(cover.src, IMG_SIZES.detailHero, dim?.[0])}${dimAttrs} alt="${esc(cover.alt)}" data-i18n-alt="im.${r.id}.${cover.altKey}" data-lb-cover="1" loading="lazy" decoding="async"></figure>`,
    );
  }
  let tags = `<span class="newstag"><span data-i18n="${CATKEY[r.category]}"></span></span>`;
  tags += r.regions
    .filter((g) => g in REGKEY)
    .map((g) => `<span class="regiontag"><span data-i18n="${REGKEY[g]}"></span></span>`)
    .join('');
  out.push(`        <p class="newsmeta">${tags}</p>`);
  out.push('        ' + dateLineHtml(r));
  out.push(
    `        <h3><span data-i18n="im.${r.id}.t">${esc(r.titleFallback)}</span>${
      r.unconfirmed
        ? ' <span class="klabel"><span data-i18n="im.unconf">未確認</span></span>'
        : ''
    }</h3>`,
  );
  out.push(
    `        <p class="orgline"><span class="klabel"><span data-i18n="im.org">關聯品牌／機構</span></span> <span data-i18n="im.${r.id}.o"></span></p>`,
  );
  out.push(
    `        <div class="newsbody newsfull articlebody"><span data-i18n="im.${r.id}.p"></span></div>`,
  );
  if (r.images.length) {
    const figs = r.images
      .map((im) => {
        const dim = imageSize(im.src);
        const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
        return `<figure><img ${responsiveAttrs(im.src, IMG_SIZES.detailGrid, dim?.[0])}${dimAttrs} alt="${esc(im.alt)}" data-i18n-alt="im.${r.id}.${im.altKey}" loading="lazy" decoding="async"><figcaption><span data-i18n="im.${r.id}.${im.altKey}">${esc(im.alt)}</span></figcaption></figure>`;
      })
      .join('');
    out.push(`        <div class="newsgallery">${figs}</div>`);
  }
  if (r.sources.length) {
    out.push(
      '        <div class="offlinks">' +
        r.sources
          .map(
            (s, i) =>
              `<a class="offbtn${i === 0 ? ' primary' : ''}" href="${esc(s.href)}" target="_blank" rel="noopener"><span data-i18n="im.src">出處</span> · ${esc(s.label)}${s.publishedAt ? ` · ${esc(s.publishedAt)}` : ''}↗</a>`,
          )
          .join('') +
        '</div>',
    );
  }
  out.push('      </article>');
  return out.join('\n');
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
