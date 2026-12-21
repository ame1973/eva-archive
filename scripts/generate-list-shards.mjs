#!/usr/bin/env node
/**
 * Generate the paginated list shards consumed by the news and
 * collaboration list pages:
 *
 *   public/data/list/news/<lang>/items/<block>.json
 *   public/data/list/news/<lang>/manifest.json (labels only)
 *   public/data/list/news/shared.json (filters/jump, once)
 *   public/data/list/collab/<lang>/items.json
 *   public/data/list/collab/<lang>/manifest.json (labels only)
 *   public/data/list/collab/shared.json (filters/jump, once)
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
import { newsYearRanges } from './news-years.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outRoot = path.join(root, 'public', 'data', 'list');

/* Dictionary order everywhere: [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr]. */
/* Rendered languages (yue removed 2026-12-20); content arrays keep
   dictionary order, so li is the DATA_LANGS index. */
const DATA_LANGS = ['zh-Hant', 'yue', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
const LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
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

/* Natural image size from the file header (WebP/JPEG only, which
   is all news covers use), cached per path. Shipped in the news
   tuple so client-rendered cards carry width/height attributes:
   the browser reserves the natural ratio before the lazy image
   loads and the row-sync equalises image-area heights per row.
   lib/news.ts carries its own copy for server-rendered cards. */
const imageSizeCache = new Map();
/* CDN images have no local file; dimensions come from
   data/cdn-image-sizes.json (see lib/image-size.ts). */
const cdnSizes = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'cdn-image-sizes.json'), 'utf8'),
);
function imageSize(src) {
  const cached = imageSizeCache.get(src);
  if (cached !== undefined) return cached;
  let size = null;
  const cdn = src.match(
    /^https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/(?:480|1600)\/(img-[0-9a-f]{32})\.webp$/,
  );
  if (cdn) {
    size = cdnSizes[cdn[1]] ?? null;
    imageSizeCache.set(src, size);
    return size;
  }
  try {
    const fd = fs.openSync(path.join(root, 'public', src), 'r');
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
  } catch { /* missing file: no size, layout still works */ }
  imageSizeCache.set(src, size);
  return size;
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

/* Items are tuples, not objects: repeating the field names for
   every record in every language cost ~4.4MB of dist. Field
   order (decoded in lib/page-runtime.ts):
   news:   [id, slug, cat, regions, searchIdx, image,
            publishedAt, releaseAt, eventPeriod, publishedStatus,
            title, short, points, imageSize]
   collab: [id, slug, cat, regions, searchIdx, unconfirmed,
            publishedAt, releaseAt, publishedStatus, eventPeriod,
            title, org, short, images, imageTotal]
   eventPeriod is [start, end] or null; images are
   [src, strip, alt, size] tuples, trimmed to the first two (list
   cards show at most two; imageTotal feeds the "+N" badge and
   the rest live on the detail page). No sources: list cards
   never show them (detail pages carry sources with
   publishedAt). */
const periodTuple = (period) =>
  period ? [period.start, period.end ?? null] : null;

function newsItem(r, li) {
  const points = Object.keys(r.i18n)
    .filter((k) => /^p\d+$/.test(k))
    .sort()
    .map((k) => pick(r.i18n[k], li))
    .filter(Boolean);
  return [
    r.id,
    slugFor('news', r.id),
    r.category,
    r.regions,
    newsSearchIdx[r.id] ?? null,
    r.image
      ? r.image.startsWith('assets/')
        ? '/' + r.image
        : r.image
      : null,
    r.publishedAt,
    r.releaseAt ?? null,
    periodTuple(r.eventPeriod),
    r.publishedStatus,
    pick(r.i18n.t, li),
    pick(r.i18n.short, li),
    points,
    r.image
      ? imageSize(r.image.startsWith('assets/') ? '/' + r.image : r.image)
      : null,
  ];
}

/* ---------------- collab ---------------- */

const collab = loadRecords(path.join(root, 'data', 'collab')).filter((r) => !r.gameArchive).sort(
  (a, b) => a.order - b.order,
);

function collabItem(r, li) {
  return [
    r.id,
    slugFor('collab', r.id),
    r.category,
    r.regions,
    r.searchIdx ?? null,
    Boolean(r.unconfirmed),
    r.publishedAt ?? null,
    r.releaseAt ?? null,
    r.publishedStatus,
    periodTuple(r.eventPeriod),
    pick(r.i18n.t, li) || r.titleFallback || '',
    pick(r.i18n.o, li),
    pick(r.i18n.s, li),
    (r.images ?? []).slice(0, 2).map((im) => [
      im.src,
      im.strip ?? 0,
      pick(r.i18n[im.altKey], li) || im.alt || '',
      imageSize(im.src),
    ]),
    (r.images ?? []).length,
  ];
}

/* ---------------- generate ---------------- */

fs.rmSync(outRoot, { recursive: true, force: true });

/* Filters and jump maps are language-independent: store them
   once in shared.json instead of repeating ~280KB in each of the
   eight per-language manifests. */
const newsFilters = {};
for (const cat of NEWS_CATEGORIES) {
  for (const region of REGIONS) {
    newsFilters[`${cat}-${region}`] = news.flatMap((r, pos) =>
      (cat === 'all' || r.category === cat) &&
      (region === 'all' || r.regions.includes(region))
        ? [pos]
        : [],
    );
  }
}
const newsJump = {};
news.forEach((r, i) => {
  const idx = newsSearchIdx[r.id];
  if (idx != null) {
    newsJump[idx] = { page: Math.floor(i / NEWS_PER_PAGE) + 1, id: r.id };
  }
});
/* Year is the third filter dimension, but not a third set of
   position lists: listing order is publishedAt-descending, so
   each year is one contiguous [start, end) slice and the client
   intersects the category x region positions with it. */
const newsYears = Object.fromEntries(
  newsYearRanges(news.map((r) => r.publishedAt)).map((r) => [
    r.year,
    [r.start, r.end],
  ]),
);
writeJson(path.join(outRoot, 'news', 'shared.json'), {
  filters: newsFilters,
  jump: newsJump,
  years: newsYears,
});
const collabFilters = {};
for (const cat of ['all', ...COLLAB_CATEGORIES]) {
  for (const region of REGIONS) {
    collabFilters[`${cat}-${region}`] = collab.flatMap((r, pos) =>
      (cat === 'all' || r.category === cat) &&
      (region === 'all' || r.regions.includes(region))
        ? [pos]
        : [],
    );
  }
}
const collabJump = {};
collab.forEach((r, pos) => {
  if (r.searchIdx != null) {
    const inCat = collabFilters[`${r.category}-all`];
    collabJump[r.searchIdx] = {
      key: `${r.category}-all`,
      batch: Math.floor(inCat.indexOf(pos) / COLLAB_BATCH) + 1,
      id: r.id,
    };
  }
});
writeJson(path.join(outRoot, 'collab', 'shared.json'), {
  filters: collabFilters,
  jump: collabJump,
});

/* News item blocks: small enough that a sparse filtered page
   fetching one block per card stays bounded, large enough that
   an unfiltered page needs only two. */
const NEWS_BLOCK = 15;
let shardFiles = 0;

for (const lang of LANGS) {
  const li = DATA_LANGS.indexOf(lang);
  /* News: items once, in published order, blocked; the manifest
     maps every category x region filter to matching positions. */
  const items = news.map((r) => newsItem(r, li));
  chunks(items, NEWS_BLOCK).forEach((block, i) => {
    writeJson(path.join(outRoot, 'news', lang, 'items', `${i}.json`), block);
    shardFiles++;
  });
  writeJson(path.join(outRoot, 'news', lang, 'manifest.json'), {
    perPage: NEWS_PER_PAGE,
    total: news.length,
    pages: Math.max(1, Math.ceil(news.length / NEWS_PER_PAGE)),
    blockSize: NEWS_BLOCK,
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
      date: {
        published: label('date.published', li),
        provisional: label('date.provisional', li),
        release: label('date.release', li),
        period: label('date.period', li),
        unconfirmed: label('date.unconfirmed', li),
      },
    },
  });

  /* Collab: items once per language; the manifest maps every
     combined category x region filter ('all' = unrestricted on
     that side) to ordered item positions, so the AND filter
     does not duplicate records per combination. */
  writeJson(
    path.join(outRoot, 'collab', lang, 'items.json'),
    collab.map((r) => collabItem(r, li)),
  );
  shardFiles++;
  writeJson(path.join(outRoot, 'collab', lang, 'manifest.json'), {
    batchSize: COLLAB_BATCH,
    total: collab.length,
    labels: {
      org: label('im.org', li),
      src: label('im.src', li),
      unconf: label('im.unconf', li),
      date: {
        published: label('date.published', li),
        provisional: label('date.provisional', li),
        release: label('date.release', li),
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
