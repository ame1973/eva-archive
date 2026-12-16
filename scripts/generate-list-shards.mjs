#!/usr/bin/env node
/**
 * Generate the paginated list shards consumed by the news and
 * collaboration list pages:
 *
 *   public/data/list/news/<lang>/items/<block>.json
 *   public/data/list/news/<lang>/manifest.json
 *   public/data/list/collab/<lang>/items.json
 *   public/data/list/collab/<lang>/manifest.json
 *
 * Items are stored once per language. The manifests carry, per
 * filter, the ordered item positions that match it, so a filtered
 * page fetches only the item blocks its 30 cards live in instead
 * of shipping a copy of every record under every category x
 * region combination (that duplication was ~78MB of dist).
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
  (a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id),);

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
    link: r.link || '',
    source: r.source || '',
    publishedAt: r.publishedAt,
    eventPeriod: r.eventPeriod ?? null,
    sources: r.sources ?? [],
    publishedStatus: r.publishedStatus,
    dateUnconfirmedLabel: label('date.unconfirmed', li),    title: pick(r.i18n.t, li),
    short: pick(r.i18n.short, li),
    points,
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
    publishedAt: r.publishedAt ?? null,
    publishedStatus: r.publishedStatus,
    eventPeriod: r.eventPeriod ?? null,
    title: pick(r.i18n.t, li) || r.titleFallback || '',
    org: pick(r.i18n.o, li),
    short: pick(r.i18n.s, li),
    images: (r.images ?? []).map((im) => ({
      src: im.src,
      strip: im.strip ?? 0,
      alt: pick(r.i18n[im.altKey], li) || im.alt || '',
    })),
    sources: r.sources ?? [],
  };
}

/* ---------------- generate ---------------- */

fs.rmSync(outRoot, { recursive: true, force: true });

/* News item blocks: small enough that a sparse filtered page
   fetching one block per card stays bounded, large enough that
   an unfiltered page needs only two. */
const NEWS_BLOCK = 15;
let shardFiles = 0;

for (const [li, lang] of LANGS.entries()) {
  /* News: items once, in published order, blocked; the manifest
     maps every category x region filter to matching positions. */
  const items = news.map((r) => newsItem(r, li));
  chunks(items, NEWS_BLOCK).forEach((block, i) => {
    writeJson(path.join(outRoot, 'news', lang, 'items', `${i}.json`), block);
    shardFiles++;
  });
  const filters = {};
  for (const cat of NEWS_CATEGORIES) {
    for (const region of REGIONS) {
      filters[`${cat}-${region}`] = news.flatMap((r, pos) =>
        (cat === 'all' || r.category === cat) &&
        (region === 'all' || r.regions.includes(region))
          ? [pos]
          : [],
      );
    }
  }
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
    blockSize: NEWS_BLOCK,
    filters,
    jump,
    labels: {
      cat: Object.fromEntries(
        Object.entries(CATKEY).map(([cat, key]) => [cat, label(key, li)]),
      ),
      region: Object.fromEntries(
        Object.entries(REGKEY).map(([region, key]) => [
          region,
          label(key, li),
        ]),
      ),
      readOriginal: label('nw.readOriginal', li),
      date: {
        published: label('date.published', li),
        provisional: label('date.provisional', li),
        period: label('date.period', li),
        unconfirmed: label('date.unconfirmed', li),
      },
    },
  });

  /* Collab: one items file per language (the whole archive is
     ~160 records); the manifest maps category/region to positions. */
  writeJson(
    path.join(outRoot, 'collab', lang, 'items.json'),
    collab.map((r) => collabItem(r, li)),
  );
  shardFiles++;
  const positions = (match) =>
    collab.flatMap((r, pos) => (match(r) ? [pos] : []));
  const categories = Object.fromEntries(
    COLLAB_CATEGORIES.map((cat) => [
      cat,
      positions((r) => r.category === cat),
    ]),
  );
  const regions = Object.fromEntries(
    REGIONS.filter((g) => g !== 'all').map((region) => [
      region,
      positions((r) => r.regions.includes(region)),
    ]),
  );
  const collabJump = {};
  collab.forEach((r) => {
    if (r.searchIdx != null) {
      const inCat = categories[r.category];
      collabJump[r.searchIdx] = {
        key: `cat-${r.category}`,
        batch: Math.floor(inCat.indexOf(collab.indexOf(r)) / COLLAB_BATCH) + 1,
        id: r.id,
      };
    }
  });
  writeJson(path.join(outRoot, 'collab', lang, 'manifest.json'), {
    batchSize: COLLAB_BATCH,
    total: collab.length,
    categories,
    regions,
    jump: collabJump,
    labels: {
      org: label('im.org', li),
      src: label('im.src', li),
      unconf: label('im.unconf', li),
      date: {
        published: label('date.published', li),
        provisional: label('date.provisional', li),
        period: label('date.period', li),
        unconfirmed: label('date.unconfirmed', li),
      },
      region: Object.fromEntries(
        Object.entries(REGKEY).map(([region, key]) => [
          region,
          label(key, li),
        ]),
      ),
    },
  });
}

console.log(
  `list-shards: news ${news.length} records, collab ${collab.length} records, ${shardFiles} shard files (${LANGS.length} languages)`,
);
