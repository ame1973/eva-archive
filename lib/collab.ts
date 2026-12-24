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
import {
  COLLAB_BATCH, COLLAB_CATEGORIES, COLLAB_CATEGORY_PER_PAGE,
  COLLAB_LABELS as CATKEY,
  REGION_LABELS as REGKEY, type CollabCategory,
} from './config';
export {
  COLLAB_BATCH, COLLAB_CATEGORIES, COLLAB_CATEGORY_PER_PAGE,
  type CollabCategory,
};

export interface CollabRecord {
  id: string;
  category: CollabCategory;
  /** Older release features remain accessible from their original URLs. */
  gameArchive?: boolean;
  /** Legacy archive position; same-date tie-break only, never
   *  the listing sort (see compareCollabNewestFirst). */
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

/** Listing sort date: the published date shown on the card,
 *  falling back to the event-period start when no source date
 *  is confirmed; '' (undated) sorts last. Partial dates
 *  (YYYY / YYYY-MM) sort at the end of their year/month. */
export function collabSortDate(r: CollabRecord): string {
  return r.publishedAt ?? r.eventPeriod?.start ?? '';
}

/** Every collab listing — the interactive /collab/ list (server
 *  first batch and list shards), the static category pages and
 *  the year archive — is newest-first by collabSortDate. The
 *  legacy `order` field is only the same-date tie-break: it is
 *  an archive position that drifted out of date order as cards
 *  were added and dates corrected, so it must never be the
 *  primary sort again (Huan spot-check, 2026-12-25). The shard
 *  generator (scripts/generate-list-shards.mjs) mirrors this
 *  comparator; keep the two in sync. */
export function compareCollabNewestFirst(
  a: CollabRecord,
  b: CollabRecord,
): number {
  return (
    collabSortDate(b).localeCompare(collabSortDate(a)) ||
    a.order - b.order
  );
}

const listedByDate = [...listed].sort(compareCollabNewestFirst);
const gameDirectory = '<p class="chips"><a href="/games/"><span data-i18n="games.directory"></span> ›</a></p>';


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
    `<h3><a class="cardtitlelink" href="/collab/${slugFor('collab', r.id)}/"><span data-i18n="im.${r.id}.t">${esc(r.titleFallback)}</span>` +
    (r.unconfirmed
      ? ' <span class="klabel"><span data-i18n="im.unconf">未確認</span></span>'
      : '') +
    '</a></h3>' +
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
  /* The displayed date's year links to that year's archive page
     (the same year key the archive groups by), so a detail page
     leads back to its contemporaries. Game-archive records are
     not in the year archive and keep a plain date. */
  const yearKey = r.gameArchive ? null : collabYearKeyOf(r);
  const dateLine = yearKey
    ? dateLineHtml(r).replace(
        /<time datetime="(\d{4})[^"]*">[^<]*<\/time>/,
        (whole, y: string) =>
          collabYearGroupKey(Number(y)) === yearKey
            ? `<a href="${collabYearPath(yearKey)}">${whole}</a>`
            : whole,
      )
    : dateLineHtml(r);
  out.push('        ' + dateLine);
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
     server-rendered newest-first, matching the list shards the
     runtime loads later batches and filtered views from;
     category panels load on demand. */
  let html = skeleton.replace('<!--COLLAB_CARDS:all-->', () =>
    listedByDate.slice(0, COLLAB_BATCH).map((r) => collabCardHtml(r)).join(''),
  );
  for (const cat of COLLAB_CATEGORIES) {
    html = html.replace(`<!--COLLAB_CARDS:${cat}-->`, '');
  }
  /* One category row only (Huan, 2026-12-21): the filter
     controls are real links to the static category pages —
     crawlers and no-JS readers follow them, the list runtime
     intercepts plain clicks for instant filtering. No second
     SEO nav row. */
  /* Year archive entry: collapsed details like the news year row
     (mobile first-screen budget), real links to the static year
     pages — never a JS filter dimension. */
  html = html.replace(
    '<div class="subpanel active" id="co-all">',
    () => collabYearDetailsHtml() + '<div class="subpanel active" id="co-all">',
  );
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
  /* Newest first (2026-12-24), same comparator as every other
     collab listing; undated records sort last. */
  return listed
    .filter((r) => r.category === cat)
    .sort(compareCollabNewestFirst);
}

/** Static pages per category at COLLAB_CATEGORY_PER_PAGE each.
 *  Vanished deeper page URLs from the old 30-per-page depth keep
 *  redirect stubs (scripts/generate-redirects.mjs). */
export const COLLAB_CATEGORY_PAGES: Record<CollabCategory, number> =
  Object.fromEntries(
    COLLAB_CATEGORIES.map((cat) => [
      cat,
      Math.max(
        1,
        Math.ceil(collabCategoryRecords(cat).length / COLLAB_CATEGORY_PER_PAGE),
      ),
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
 *  reachable through real links (60 per page), so crawlers and
 *  no-JS readers are not limited to the default view's first
 *  batch. The interactive filter list stays on /collab/; these
 *  pages carry no filter controls, so the list runtime leaves
 *  them alone. */
export function collabCategoryPageHtml(
  cat: CollabCategory,
  page: number,
): string {
  const records = collabCategoryRecords(cat);
  const pages = COLLAB_CATEGORY_PAGES[cat];
  const safePage = Math.min(Math.max(1, page), pages);
  const cards = records
    .slice(
      (safePage - 1) * COLLAB_CATEGORY_PER_PAGE,
      safePage * COLLAB_CATEGORY_PER_PAGE,
    )
    .map((r) => collabCardHtml(r))
    .join('');
  const pager = collabPagerHtml(cat, safePage, pages);
  return (
    `<section class="view" id="view-collab"><div class="wrap">` +
    /* Single flex item: the pageh1 is a flex row (diamond +
       title + rule), so the two label spans need one wrapper. */
    `<h1 class="pageh1"><span><span data-i18n="sub.collab"></span> · <span data-i18n="${CATKEY[cat]}"></span></span></h1>` +
    `<p class="lead"><span data-i18n="co.intro.${cat}"></span></p>` +
    collabCategoryNavHtml(cat) +
    collabRegionNavHtml(cat) +
    collabYearNavHtml() +
    (cat === 'games' ? gameDirectory : '') +
    pager +
    `<div class="grid g2">${cards}</div>` +
    pager +
    `</div></section>`
  );
}

/* ---- Year archive (/collab/year/<yyyy>/, 2026-12-24) ----
 * One static page per year from 2013, plus one combined page
 * for 2012 and earlier (thin years never get their own page).
 * Year key: publishedAt year, else eventPeriod.start year, else
 * the undated section on the combined early page — every listed
 * record appears on exactly one year page (test-asserted). Row
 * lists, no card images: the page is a link index, and every
 * detail page is two clicks from the collab list. */

export const COLLAB_YEAR_EARLY_KEY = '2012-and-before';
const COLLAB_YEAR_EARLY_MAX = 2012;

export interface CollabYearGroup {
  /** Route segment: '2026' … '2013' or '2012-and-before'. */
  key: string;
  /** The single year, or null for the combined early page. */
  year: number | null;
  records: CollabRecord[];
  /** Records with no usable year; only on the early page. */
  undated: CollabRecord[];
}

function collabYearOf(r: CollabRecord): number | null {
  const raw = collabSortDate(r);
  const year = Number(raw.slice(0, 4));
  return /^\d{4}/.test(raw) && year > 0 ? year : null;
}

function collabYearGroupKey(year: number): string {
  return year <= COLLAB_YEAR_EARLY_MAX ? COLLAB_YEAR_EARLY_KEY : String(year);
}

/** Year-page key for a record, or null when it has no year. */
export function collabYearKeyOf(r: CollabRecord): string | null {
  const year = collabYearOf(r);
  return year === null ? null : collabYearGroupKey(year);
}

export function collabYearGroups(): CollabYearGroup[] {
  const byKey = new Map<string, CollabYearGroup>();
  const early: CollabYearGroup = {
    key: COLLAB_YEAR_EARLY_KEY,
    year: null,
    records: [],
    undated: [],
  };
  byKey.set(early.key, early);
  for (const r of listed) {
    const year = collabYearOf(r);
    if (year === null) {
      early.undated.push(r);
      continue;
    }
    const key = collabYearGroupKey(year);
    let group = byKey.get(key);
    if (!group) {
      group = { key, year, records: [], undated: [] };
      byKey.set(key, group);
    }
    group.records.push(r);
  }
  const groups = [...byKey.values()];
  for (const group of groups) {
    group.records.sort(compareCollabNewestFirst);
    group.undated.sort((a, b) => a.order - b.order);
  }
  /* Newest year first, combined early page last. */
  return groups.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

export function collabYearGroup(key: string): CollabYearGroup | null {
  return collabYearGroups().find((g) => g.key === key) ?? null;
}

/** Unprefixed path of a year-archive page. */
export function collabYearPath(key: string): string {
  return `/collab/year/${key}/`;
}

function collabYearChipLabel(group: CollabYearGroup): string {
  return group.year === null
    ? '<span data-i18n="co.yearEarlyChip"></span>'
    : String(group.year);
}

function collabYearChipsHtml(currentKey?: string): string {
  return collabYearGroups()
    .map((group) => {
      const count = group.records.length + group.undated.length;
      const current =
        group.key === currentKey ? ' aria-current="true"' : '';
      return `<a href="${collabYearPath(group.key)}"${current}>${collabYearChipLabel(group)} · ${count}</a>`;
    })
    .join('');
}

/** Year nav for category and year pages: label + visible chips. */
function collabYearNavHtml(currentKey?: string): string {
  return (
    `<p class="filterlabel"><span data-i18n="co.yearLabel"></span></p>` +
    `<nav class="newsyearlinks collabyearlinks" aria-label="Browse by year" data-i18n-aria="co.yearLabel">${collabYearChipsHtml(currentKey)}</nav>`
  );
}

/** Collapsed year entry on the interactive collab list, matching
 *  the news year row's mobile footprint. */
function collabYearDetailsHtml(): string {
  return (
    `<details class="newsyearnav"><summary><span data-i18n="co.yearLabel"></span></summary>` +
    `<nav class="newsyearlinks" aria-label="Browse by year" data-i18n-aria="co.yearLabel">${collabYearChipsHtml()}</nav></details>`
  );
}

function collabYearRowHtml(r: CollabRecord): string {
  const date = collabSortDate(r);
  const time = date
    ? `<time datetime="${esc(date)}">${esc(date)}</time> `
    : '';
  return (
    `<li>${time}<a href="/collab/${slugFor('collab', r.id)}/">` +
    `<span data-i18n="im.${r.id}.t">${esc(r.titleFallback)}</span></a> ` +
    `<span class="regiontag"><span data-i18n="${CATKEY[r.category]}"></span></span></li>`
  );
}

/** Static year-archive page: H1 carries the core terms (filled
 *  from the co.yearTitle template at localisation time via the
 *  data-i18n key the route substitutes), chips on top, then the
 *  year's records as text rows. */
export function collabYearPageHtml(key: string): string {
  const group = collabYearGroup(key);
  if (!group) return '';
  const titleKey = group.year === null ? 'co.yearEarlyTitle' : 'co.yearTitle';
  const rows = group.records.map(collabYearRowHtml).join('');
  const undated = group.undated.length
    ? `<h2 class="minor"><span data-i18n="co.yearUndated"></span></h2>` +
      `<ul class="yearlist">${group.undated.map(collabYearRowHtml).join('')}</ul>`
    : '';
  return (
    `<section class="view" id="view-collab"><div class="wrap">` +
    /* {year} in the localised title template is substituted by
       the route after localisation (src/lib/routes.ts). */
    `<h1 class="pageh1"><span><span data-i18n="${titleKey}"></span></span></h1>` +
    collabCategoryNavHtml() +
    collabYearNavHtml(key) +
    `<ul class="yearlist">${rows}</ul>` +
    undated +
    `</div></section>`
  );
}
