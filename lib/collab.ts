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
import { slugFor } from './slugs';
import {
  collabBodyPlan,
  collabTrailingImages,
  OTHER_IMAGES_LABEL,
} from './collab-body';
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
  /** Older release features remain accessible from their original URLs. */
  gameArchive?: boolean;
  /** Position within the whole archive (category panels keep it). */
  order: number;
  regions: string[];
  search: string;
  searchIdx: number;
  unconfirmed: boolean;
  /** Server-rendered fallback title (localised at build time). */
  titleFallback: string;
  images: {
    src: string;
    alt: string;
    altKey: string;
    strip: number;
    /** Optional stage key (stage heading date prefix or exact
     *  zh-Hant title) pinning the image to that stage section
     *  on the detail page; see lib/collab-body.ts. */
    stage?: string;
  }[];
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
  /** Date this card's page was first published on this site
   *  (YYYY-MM-DD), stamped at creation from 2026-12-20 on;
   *  absent on older cards. Fallback datePublished only. */
  addedAt?: string | null;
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
const listed = collab.filter((r) => !r.gameArchive);
const gameDirectory = '<p class="chips"><a href="/games/"><span data-i18n="games.directory"></span> ›</a></p>';

/** Cards per batch on the list page (first batch server-rendered
 *  for the default all-categories view; the rest load from list shards). */
export const COLLAB_BATCH = 30;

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
  if (r.gameArchive) out.push(gameDirectory);
  let tags = `<span class="newstag"><span data-i18n="${r.gameArchive ? "sub.games" : CATKEY[r.category]}"></span></span>`;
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
  /* Long multi-stage cards render most images inside their
     stage section (lib/collab-body.ts); only unmapped images
     (cover included) stay in the trailing gallery, labelled
     so readers know the rest are in the text above. */
  const trailing = collabTrailingImages(r);
  if (trailing.length) {
    if (collabBodyPlan(r).inline) {
      out.push(
        `        <h4 class="cb-major otherimgs"><span data-i18n="im.${r.id}.otherimgs">${esc(OTHER_IMAGES_LABEL[0])}</span></h4>`,
      );
    }
    const figs = trailing
      .map((im) => {
        const dim = imageSize(im.src);
        const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
        return `<figure><span class="newsgalimg" style="--img:url('${esc(thumbUrl(im.src))}')"><img ${responsiveAttrs(im.src, IMG_SIZES.detailGrid, dim?.[0])}${dimAttrs} alt="${esc(im.alt)}" data-i18n-alt="im.${r.id}.${im.altKey}" loading="lazy" decoding="async"></span><figcaption><span data-i18n="im.${r.id}.${im.altKey}">${esc(im.alt)}</span></figcaption></figure>`;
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
  /* Default view is all categories + all regions at the clean
     /collab/ URL (Huan, 2026-12-21): its first batch is
     server-rendered; category panels load on demand. */
  let html = skeleton.replace('<!--COLLAB_CARDS:all-->', () =>
    listed.slice(0, COLLAB_BATCH).map((r) => collabCardHtml(r)).join(''),
  );
  for (const cat of COLLAB_CATEGORIES) {
    html = html.replace(`<!--COLLAB_CARDS:${cat}-->`, '');
  }
  /* One category row only (Huan, 2026-12-21): the filter
     controls are real links to the static category pages —
     crawlers and no-JS readers follow them, the list runtime
     intercepts plain clicks for instant filtering. No second
     SEO nav row. */
  return html.replace(
    /<button role="tab" data-group="collab" data-target="co-([a-z]+)" aria-selected="(true|false)">/g,
    (_m, cat, sel) =>
      `<a href="${cat === 'all' ? '/collab/' : collabCategoryPath(cat as CollabCategory)}" data-group="collab" data-target="co-${cat}" aria-pressed="${sel}">`,
  ).replace(
    /(<a href="[^"]*" data-group="collab"[^>]*><span data-i18n="[^"]*">[^<]*<\/span>)<\/button>/g,
    '$1</a>',
  );
}

/** Category label dictionary key (seg.co* in data/i18n/impact.json). */
export function collabCategoryKey(cat: CollabCategory): string {
  return CATKEY[cat];
}

export function collabCategoryRecords(cat: CollabCategory): CollabRecord[] {
  return listed.filter((r) => r.category === cat);
}

/** Static pages per category at COLLAB_BATCH records each. */
export const COLLAB_CATEGORY_PAGES: Record<CollabCategory, number> =
  Object.fromEntries(
    COLLAB_CATEGORIES.map((cat) => [
      cat,
      Math.max(1, Math.ceil(collabCategoryRecords(cat).length / COLLAB_BATCH)),
    ]),
  ) as Record<CollabCategory, number>;

/** Unprefixed path of a category page (page 1 is the bare
 *  category URL, mirroring /news/ vs /news/<n>/). */
export function collabCategoryPath(cat: CollabCategory, page = 1): string {
  return page <= 1 ? `/collab/${cat}/` : `/collab/${cat}/${page}/`;
}

function collabCategoryNavHtml(current?: CollabCategory): string {
  const links =
    `<a href="/collab/"><span data-i18n="ui.all"></span></a>` +
    COLLAB_CATEGORIES.map(
    (cat) =>
      `<a href="${collabCategoryPath(cat)}"${cat === current ? ' aria-current="page"' : ''}>` +
      `<span data-i18n="${CATKEY[cat]}"></span></a>`,
    ).join('');
  return `<nav class="footnav collabcatnav" aria-label="Collaboration categories" data-i18n-aria="ui.filterCategory">${links}</nav>`;
}

function collabRegionNavHtml(cat: CollabCategory): string {
  const regions: [string, string][] = [
    ['all', 'nw.rAll'],
    ...Object.entries(REGKEY),
  ];
  const links = regions
    .map(
      ([region, key]) =>
        `<a href="/collab/?cat=${cat}&region=${region}"><span data-i18n="${key}"></span></a>`,
    )
    .join('');
  return `<p class="filterlabel"><span data-i18n="ui.filterRegion"></span></p><nav class="footnav collabcatnav" aria-label="Filter by region" data-i18n-aria="nw.regionLabel">${links}</nav>`;
}

function collabPagerHtml(cat: CollabCategory, page: number, pages: number): string {
  const href = (n: number) => collabCategoryPath(cat, n);
  const nums = new Set(
    [1, 2, page - 2, page - 1, page, page + 1, page + 2, pages - 1, pages]
      .filter((n) => n >= 1 && n <= pages),
  );
  const parts: string[] = [
    page > 1
      ? `<a class="pgnav" href="${href(page - 1)}" rel="prev">‹ <span data-i18n="nw.pagePrev">Previous</span></a>`
      : '<span class="pgnav pgdisabled" aria-disabled="true">‹ <span data-i18n="nw.pagePrev">Previous</span></span>',
  ];
  let prev = 0;
  for (const n of [...nums].sort((a, b) => a - b)) {
    if (prev && n - prev > 1) parts.push('<span class="pgellipsis">…</span>');
    parts.push(
      `<a href="${href(n)}"${n === page ? ' aria-current="page"' : ''}>${n}</a>`,
    );
    prev = n;
  }
  parts.push(
    page < pages
      ? `<a class="pgnav" href="${href(page + 1)}" rel="next"><span data-i18n="nw.pageNext">Next</span> ›</a>`
      : '<span class="pgnav pgdisabled" aria-disabled="true"><span data-i18n="nw.pageNext">Next</span> ›</span>',
  );
  return `<nav class="newspager" aria-label="Pagination">${parts.join('')}</nav>`;
}

/** Static category listing page: every record in the category is
 *  reachable through real links (30 per page, same batch size as
 *  the interactive list), so crawlers and no-JS readers are not
 *  limited to the default view's first batch. The interactive
 *  filter list stays on /collab/; these pages carry no filter
 *  controls, so the list runtime leaves them alone. */
export function collabCategoryPageHtml(
  cat: CollabCategory,
  page: number,
): string {
  const records = collabCategoryRecords(cat);
  const pages = COLLAB_CATEGORY_PAGES[cat];
  const safePage = Math.min(Math.max(1, page), pages);
  const cards = records
    .slice((safePage - 1) * COLLAB_BATCH, safePage * COLLAB_BATCH)
    .map((r) => collabCardHtml(r))
    .join('')
    .replace(
      /<h3>(<span data-i18n="im\.([a-z]+\d+)\.t">)/g,
      (_m, span, id) =>
        `<h3><a class="cardtitlelink" href="/collab/${slugFor('collab', id)}/">${span}`,
    )
    .replace(
      /(<span data-i18n="im\.[a-z]+\d+\.t">[^<]*<\/span>(?:\s*<span class="(?:klabel|unconf)"><span data-i18n="im\.unconf">[^<]*<\/span><\/span>)?)<\/h3>/g,
      '$1</a></h3>',
    );
  const pager = collabPagerHtml(cat, safePage, pages);
  return (
    `<section class="view" id="view-collab"><div class="wrap">` +
    /* Single flex item: the pageh1 is a flex row (diamond +
       title + rule), so the two label spans need one wrapper. */
    `<h1 class="pageh1"><span><span data-i18n="sub.collab"></span> · <span data-i18n="${CATKEY[cat]}"></span></span></h1>` +
    collabCategoryNavHtml(cat) +
    collabRegionNavHtml(cat) +
    (cat === 'games' ? gameDirectory : '') +
    pager +
    `<div class="grid g2">${cards}</div>` +
    pager +
    `</div></section>`
  );
}
