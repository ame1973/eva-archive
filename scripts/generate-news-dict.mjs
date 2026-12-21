#!/usr/bin/env node
/**
 * Derive public/news-dict.json (nw.r.* strings) and the news
 * entries of public/search-index.json from data/news/<id>.json
 * records (one file per item). Runs via npm prebuild/predev, so
 * adding news stays add-record-only: add one data/news/<id>.json
 * file, then build. Replaces the dictionary half of the original
 * scripts/generate-news.py.
 *
 * Search-index positions are stable: content cards reference
 * entries by index (data-search-idx), so existing news entries are
 * regenerated in place (data/news-search-idx.json maps record id
 * to position) and new records are appended. Non-news entries are
 * left untouched. A removed record leaves an empty tombstone entry
 * so later positions do not shift.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  publishedAtOf,
  formatLocalizedDate,
  eventPeriodLocalized,
} from './dates.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'data', 'news');
const newsSlugs = JSON.parse(fs.readFileSync(path.join(root, 'data', 'slugs.json'), 'utf8')).news;
const byFile = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
/* Newest published first, matching the news listing order
   (publishedAt, never the event period). */
const records = [...byFile].sort(
  (a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id),);

const dict = {};
for (const r of byFile) {
  for (const [suf, vals] of Object.entries(r.i18n)) {
    dict[`nw.r.${r.id}.${suf}`] = vals;
  }
}
/* nw.r.* strings are localised server-side from the records
   (lib/localize.ts); no client fetch needs this dictionary, so it
   is no longer written to public/ (was a 26MB shipped file). */
console.log(`news-dict: ${records.length} records, ${Object.keys(dict).length} keys (server-side only)`);

/* ---- search index: one entry per news record, eight languages ---- */

const labelDict = Object.assign(
  {},
  JSON.parse(
    fs.readFileSync(
      path.join(root, 'data', 'i18n', 'behind-news-quiz.json'),
      'utf8',
    ),
  ),
  JSON.parse(
    fs.readFileSync(
      path.join(root, 'data', 'i18n', 'scenes-detail.json'),
      'utf8',
    ),
  ),
);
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

function plain(text) {
  return String(text ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function newsSearchEntry(r) {
  const text = [];
  for (let i = 0; i < 8; i++) {
    const at = (vals) => (vals ? vals[i] || vals[3] || '' : '');
    const short = plain(at(r.i18n.short));
    const full = plain(at(r.i18n.full));
    const points = Object.keys(r.i18n)
      .filter((k) => /^p\d+$/.test(k))
      .sort()
      .map((k) => plain(at(r.i18n[k])));
    text.push(
      [
        plain(at(labelDict[CATKEY[r.category] ?? 'nw.cOfficial'])),
        ...r.regions
          .filter((g) => g in REGKEY)
          .map((g) => plain(at(labelDict[REGKEY[g]]))),
        /* Publish date display (publishedAt), plus the event
           period as searchable text only — never as the date. */
        plain(
          r.publishedAt
            ? formatLocalizedDate(r.publishedAt)[i]
            : at(r.i18n.date),
        ),
        plain(eventPeriodLocalized(r.eventPeriod)?.[i] ?? ''),
        plain(at(r.i18n.t)),
        /* short + full: full usually opens with the short text,
           so only prepend short when it adds anything. */
        full.includes(short) ? full : `${short} ${full}`,
        ...points,
        plain(r.search),
        plain(r.source),
      ]
        .filter(Boolean)
        .join(' '),
    );
  }
  return {
    view: 'news',
    sub: null,
    cat: 'cat.news',
    details: false,
    type: 'news',
    id: r.id,
    newsCat: r.category,
    regions: r.regions,
    date: r.publishedAt,
    path: `/news/${newsSlugs[r.id] ?? r.id}/`,
    title: r.i18n.t,
    text,
  };
}

const indexPath = path.join(root, '.generated', 'search-index.json');
const mapPath = path.join(root, 'data', 'news-search-idx.json');
/* Reconstruct from the tracked non-news base entries (with their
   stable positions); the full index itself is generated/gitignored. */
const base = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'search-base.json'), 'utf8'),
);
const index = [];
for (const { pos, entry } of base) index[pos] = entry;
const scenes = JSON.parse(fs.readFileSync(path.join(root, 'data/scenes.json'), 'utf8'));
const scenePositions = new Set(scenes.map((scene) => scene.searchIdx));
if (scenePositions.size !== scenes.length ||
    index.filter((entry) => entry?.view === 'scenes').length !== scenes.length) {
  throw new Error('Scene search index out of sync');
}
for (const scene of scenes) {
  const entry = index[scene.searchIdx];
  if (entry?.view !== 'scenes') throw new Error('Invalid search index for ' + scene.id);
  entry.title = scene.quote.map((line, j) => line || scene.zh[j]);
  entry.text = scene.src.map((source, j) =>
    [source, scene.quote[j], scene.zh[j], scene.ctx[j]].join(' ').replace(/<[^>]*>/g, ' '),
  );
}
const positions = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
const recordIds = new Set(records.map((r) => r.id));
let appended = 0;
const claimed = new Set();

for (const r of records) {
  const entry = newsSearchEntry(r);
  const pos = positions[r.id];
  /* A position already claimed by another record (parallel batches
     appending the same position) must not shadow that record's
     entry: append this one instead and heal the map. */
  if (pos != null && !claimed.has(pos) && (!index[pos] || index[pos].view === 'news')) {
    claimed.add(pos);
    index[pos] = entry;
  } else {
    positions[r.id] = index.length;
    index.push(entry);
    appended++;
  }
}
for (const [id, pos] of Object.entries(positions)) {
  if (recordIds.has(id)) continue;
  if (index[pos] && index[pos].view === 'news') {
    index[pos] = {
      view: 'news',
      sub: null,
      cat: 'cat.news',
      details: false,
      type: 'news',
      removed: true,
      title: ['', '', '', '', '', '', '', ''],
      text: ['', '', '', '', '', '', '', ''],
    };
  }
  delete positions[id];
}

for (let i = 0; i < index.length; i++) {
  if (!index[i]) {
    index[i] = {
      view: 'news', sub: null, cat: 'cat.news', details: false,
      type: 'news', removed: true,
      title: ['', '', '', '', '', '', '', ''],
      text: ['', '', '', '', '', '', '', ''],
    };
  }
}
fs.mkdirSync(path.dirname(indexPath), { recursive: true });
fs.writeFileSync(indexPath, JSON.stringify(index) + '\n');
/* Write the position map only when it actually changed, so a
   plain build never dirties the working tree; new records append
   deterministically (published order) and that change is meant
   to be committed with the records. */
const mapJson = JSON.stringify(positions) + '\n';
if (!fs.existsSync(mapPath) || fs.readFileSync(mapPath, 'utf8') !== mapJson) {
  fs.writeFileSync(mapPath, mapJson);
}
console.log(
  `search-index: ${index.length} entries, ${records.length} news (${appended} appended)`,
);
