#!/usr/bin/env node
/**
 * Generate the paginated list shards consumed by the news and
 * collaboration list pages:
 *
 *   public/data/list/news/<lang>/items/<block>.json
 *   public/data/list/news/<lang>/manifest.json (labels only)
 *   public/data/list/news/shared.json (filters/jump, once)
 *   public/data/list/collab/<lang>/items/<block>.json
 *   public/data/list/collab/<lang>/manifest.json (labels only)
 *   public/data/list/collab/shared.json (filters/jump, once)
 *
 * Each language has base blocks and selected dense projections. Per
 * filter, the manifest carries ordered item positions so a filtered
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
import { newsPointKeys } from '../lib/news-points.ts';
import { listedCollabs } from '../lib/collab-list.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newsYearRanges } from './news-years.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outRoot = path.join(root, 'public', 'data', 'list');

import {
  LANGS, DATA_LANGS, NEWS_PER_PAGE, COLLAB_BATCH, NEWS_CATEGORIES,
  REGIONS, COLLAB_CATEGORIES, NEWS_LABELS as CATKEY, REGION_LABELS as REGKEY,
} from '../lib/config.ts';

const EN = DATA_LANGS.indexOf('en');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

import { imageSize } from '../lib/image-size.ts';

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
  const points = newsPointKeys(r.i18n, (values) => pick(values, li))
    .map((key) => pick(r.i18n[key], li));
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

const collab = listedCollabs(loadRecords(path.join(root, 'data', 'collab')));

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

// Split the calendar by month so a visit loads only the chosen dates.
// A missing end date establishes the start alone, not an indefinite run.
function writeCalendar(lang, li) {
  const months = Array.from({ length: 12 }, () => []);
  const updates = [];
  const full = date => /^\d{4}-\d{2}-\d{2}$/.test(date);
  for (const [section, records] of [['news', news], ['collab', collab]]) {
    for (const record of records) {
      const href = `/${section}/${slugFor(section, record.id)}/`;
      const title = pick(record.i18n.t, li) || record.titleFallback;
      const add = (kind, start, end) => {
        if (!full(start)) return;
        const final = full(end) && end >= start ? end : start;
        const firstMonth = Number(start.slice(5, 7)) - 1;
        const lastMonth = Number(final.slice(5, 7)) - 1;
        const span = (Number(final.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + lastMonth - firstMonth;
        for (let offset = 0; offset <= Math.min(11, span); offset++) {
          months[(firstMonth + offset) % 12].push([kind, start, final, href, title]);
        }
      };
      if (section === 'news' && record.publishedStatus === 'confirmed') {
        add('history', record.publishedAt);
      }
      if (!['cancelled', 'postponed'].includes(record.eventStatus) && !record.unconfirmed) {
        add('event', record.eventPeriod?.start, record.eventPeriod?.end);
        add('release', record.releaseAt);
      }
      if (full(record.updatedAt)) {
        updates.push(['updates', record.updatedAt, record.updatedAt, href, title]);
      }
    }
  }
  const directory = path.join(outRoot, 'calendar', lang);
  months.forEach((rows, index) => writeJson(path.join(directory, (index + 1) + '.json'), rows));
  updates.sort((a, b) => b[1].localeCompare(a[1]));
  writeJson(path.join(directory, 'updates.json'), updates.slice(0, 100));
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

// Reuse a single dimension across combined filters. For example, a
// Taiwan event uses positions in all-tw, never a separate event-tw copy.
function writeBlocks(section, lang, items, filters, blockSize) {
  const packs = [];
  function emit(prefix, rows, size) {
    chunks(rows, size).forEach((block, i) => {
      writeJson(path.join(outRoot, section, lang, 'items', prefix + i + '.json'), block);
      shardFiles++;
    });
  }
  emit('', items, blockSize);
  for (const [key, positions] of Object.entries(filters)) {
    if (!positions.length || key === 'all-all') continue;
    const limit = section === 'news' ? 800 : items.length / 2;
    if (positions.length > limit || !(key.startsWith('all-') || key.endsWith('-all'))) continue;
    packs.push(key);
    emit(key + '-', positions.map(pos => items[pos]), 60);
  }
  return { blockSize, packs, packSize: 60 };
}

for (const lang of LANGS) {
  const li = DATA_LANGS.indexOf(lang);
  writeCalendar(lang, li);
  /* News: items once, in published order, blocked; the manifest
     maps every category x region filter to matching positions. */
  const items = news.map((r) => newsItem(r, li));

  writeJson(path.join(outRoot, 'news', lang, 'manifest.json'), {
    perPage: NEWS_PER_PAGE,
    total: news.length,
    pages: Math.max(1, Math.ceil(news.length / NEWS_PER_PAGE)),
    ...writeBlocks('news', lang, items, newsFilters, NEWS_BLOCK),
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

  const cards = collab.map((r) => collabItem(r, li));
  // Retired clients can still recover from a version rollover.
  writeJson(path.join(outRoot, 'collab', lang, 'items.json'), cards);
  shardFiles++;
  writeJson(path.join(outRoot, 'collab', lang, 'manifest.json'), {
    ...writeBlocks('collab', lang, cards, collabFilters, COLLAB_BATCH),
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
