#!/usr/bin/env node
/**
 * Generate the paginated list shards consumed by the news and
 * collaboration list pages:
 *
 *   public/data/list/news/<lang>/<category>-<region>/<page>.json
 *   public/data/list/news/<lang>/manifest.json
 *   public/data/list/collab/<lang>/<category>-<region>/<batch>.json
 *   public/data/list/collab/<lang>/manifest.json
 *
 * The list pages themselves server-render only their first page /
 * first batch; every other page or batch is fetched on demand from
 * these shards, so a list page no longer ships every record's card
 * in its HTML. Each shard carries one language only and only the
 * fields a list card shows (never the detail-page full text).
 *
 * Output is build-generated (gitignored): CI runs this via the
 * prebuild/predev hooks in package.json, after the news dictionary
 * generator so data/news-search-idx.json is current.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outRoot = path.join(root, 'public', 'data', 'list');

/* Dictionary order everywhere: [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr]. */
const LANGS = ['zh-Hant', 'yue', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
const EN = 3;

const NEWS_PER_PAGE = 30;
const COLLAB_BATCH = 30;

const NEWS_CATEGORIES = [
  'all',
  'new',
  'stream',
  'event',
  'food',
  'live',
  'goods',
  'official',
];
const REGIONS = ['all', 'jp', 'cn', 'hk', 'tw', 'kr', 'sg', 'global'];
const COLLAB_CATEGORIES = [
  'brands',
  'fashion',
  'games',
  'travel',
  'products',
  'events',
];

const CATKEY = {
  new: 'nw.cNew',
  stream: 'nw.cStream',
  event: 'nw.cEvent',
  food: 'nw.cFood',
  live: 'nw.cLive',
  goods: 'nw.cGoods',
  official: 'nw.cOfficial',
};
const REGKEY = {
  jp: 'nw.rJp',
  cn: 'nw.rCn',
  hk: 'nw.rHk',
  tw: 'nw.rTw',
  kr: 'nw.rKr',
  sg: 'nw.rSg',
  global: 'nw.rGlobal',
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function loadRecords(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => readJson(path.join(dir, file)));
}

/* UI labels (nw.*, im.*) from the full i18n corpus. */
const dict = {};
const i18nDir = path.join(root, 'data', 'i18n');
for (const file of fs.readdirSync(i18nDir).filter((f) => f.endsWith('.json')).sort()) {
  Object.assign(dict, readJson(path.join(i18nDir, file)));
}

const slugs = readJson(path.join(root, 'data', 'slugs.json'));
const slugFor = (section, id) => slugs[section]?.[id] ?? id;

function pick(values, li) {
  if (!Array.isArray(values)) return '';
  return values[li] || values[EN] || '';
}
function label(key, li) {
  return pick(dict[key], li);
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data) + '\n');
}

function chunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out.length ? out : [[]];
}

/* ---------------- news ---------------- */

const newsSearchIdx = readJson(path.join(root, 'data', 'news-search-idx.json'));
const news = loadRecords(path.join(root, 'data', 'news')).sort(
  (a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id),
);

function newsItem(r, li) {
  const points = Object.keys(r.i18n)
    .filter((k) => /^p\d+$/.test(k))
    .sort()
    .map((k) => pick(r.i18n[k], li))
    .filter(Boolean);
  return {
    id: r.id,
    slug: slugFor('news', r.id),
    cat: r.category,
    regions: r.regions,
    searchIdx: newsSearchIdx[r.id] ?? null,
    image: r.image
      ? r.image.startsWith('assets/')
        ? '/' + r.image
        : r.image
      : null,
    date: pick(r.i18n.date, li),
    publishedAt: r.publishedAt,
    releaseAt: r.releaseAt ?? null,
    eventPeriod: r.eventPeriod ?? null,
    publishedLabel: label('date.published', li),
    publishedStatus: r.publishedStatus,
    provisionalLabel: label('date.provisional', li),
    releaseLabel: label('date.release', li),
    periodLabel: label('date.period', li),
    dateUnconfirmedLabel: label('date.unconfirmed', li),
    title: pick(r.i18n.t, li),
    short: pick(r.i18n.short, li),
    points,
    catLabel: label(CATKEY[r.category] ?? 'nw.cOfficial', li),
    regionLabels: r.regions
      .filter((g) => g in REGKEY)
      .map((g) => label(REGKEY[g], li)),
  };
}

/* ---------------- collab ---------------- */

const collab = loadRecords(path.join(root, 'data', 'collab')).sort(
  (a, b) => a.order - b.order,
);

function collabItem(r, li) {
  return {
    id: r.id,
    slug: slugFor('collab', r.id),
    cat: r.category,
    regions: r.regions,
    searchIdx: r.searchIdx ?? null,
    unconfirmed: Boolean(r.unconfirmed),
    title: pick(r.i18n.t, li) || r.titleFallback || '',
    org: pick(r.i18n.o, li),
    short: pick(r.i18n.s, li),
    images: (r.images ?? []).map((im) => ({
      src: im.src,
      strip: im.strip ?? 0,
      alt: pick(r.i18n[im.altKey], li) || im.alt || '',
    })),
    publishedAt: r.publishedAt ?? null,
    releaseAt: r.releaseAt ?? null,
    eventPeriod: r.eventPeriod ?? null,
    publishedLabel: label('date.published', li),
    publishedStatus: r.publishedStatus,
    provisionalLabel: label('date.provisional', li),
    releaseLabel: label('date.release', li),
    periodLabel: label('date.period', li),
    dateUnconfirmedLabel: label('date.unconfirmed', li),
    regionLabels: r.regions
      .filter((g) => g in REGKEY)
      .map((g) => label(REGKEY[g], li)),
    orgLabel: label('im.org', li),
    unconfLabel: label('im.unconf', li),
  };
}

/* ---------------- generate ---------------- */

fs.rmSync(outRoot, { recursive: true, force: true });

let shardFiles = 0;

for (const [li, lang] of LANGS.entries()) {
  /* News: one shard set per category x region filter. */
  const filters = {};
  for (const cat of NEWS_CATEGORIES) {
    for (const region of REGIONS) {
      const list = news.filter(
        (r) =>
          (cat === 'all' || r.category === cat) &&
          (region === 'all' || r.regions.includes(region)),
      );
      const pages = chunks(list, NEWS_PER_PAGE);
      const key = `${cat}-${region}`;
      filters[key] = { total: list.length, pages: pages.length };
      pages.forEach((pageItems, i) => {
        writeJson(
          path.join(outRoot, 'news', lang, key, `${i + 1}.json`),
          {
            total: list.length,
            pages: pages.length,
            page: i + 1,
            perPage: NEWS_PER_PAGE,
            items: pageItems.map((r) => newsItem(r, li)),
          },
        );
        shardFiles++;
      });
    }
  }
  /* Search-jump map: search-index position -> unfiltered page. */
  const jump = {};
  news.forEach((r, i) => {
    const idx = newsSearchIdx[r.id];
    if (idx != null) {
      jump[idx] = { page: Math.floor(i / NEWS_PER_PAGE) + 1, id: r.id };
    }
  });
  writeJson(path.join(outRoot, 'news', lang, 'manifest.json'), {
    perPage: NEWS_PER_PAGE,
    total: news.length,
    pages: Math.max(1, Math.ceil(news.length / NEWS_PER_PAGE)),
    filters,
    jump,
  });

  /* Collab: one shard set per category x region filter (the two
     filter groups combine, like news; 'all' on either side means
     no restriction on that side). */
  const collabFilters = {};
  const collabJump = {};
  const writeCollabSet = (key, list) => {
    const batches = chunks(list, COLLAB_BATCH);
    batches.forEach((batchItems, i) => {
      writeJson(path.join(outRoot, 'collab', lang, key, `${i + 1}.json`), {
        total: list.length,
        batches: batches.length,
        batch: i + 1,
        batchSize: COLLAB_BATCH,
        items: batchItems.map((r) => collabItem(r, li)),
      });
      shardFiles++;
    });
    return list.length;
  };
  for (const cat of ['all', ...COLLAB_CATEGORIES]) {
    for (const region of REGIONS) {
      const list = collab.filter(
        (r) =>
          (cat === 'all' || r.category === cat) &&
          (region === 'all' || r.regions.includes(region)),
      );
      const key = `${cat}-${region}`;
      collabFilters[key] = writeCollabSet(key, list);
      /* Search-jump map: position within the record's own
         category, unfiltered by region. */
      if (cat !== 'all' && region === 'all') {
        list.forEach((r, i) => {
          if (r.searchIdx != null) {
            collabJump[r.searchIdx] = {
              key,
              batch: Math.floor(i / COLLAB_BATCH) + 1,
              id: r.id,
            };
          }
        });
      }
    }
  }
  writeJson(path.join(outRoot, 'collab', lang, 'manifest.json'), {
    batchSize: COLLAB_BATCH,
    total: collab.length,
    filters: collabFilters,
    jump: collabJump,
  });
}

console.log(
  `list-shards: news ${news.length} records, collab ${collab.length} records, ${shardFiles} shard files (${LANGS.length} languages)`,
);
