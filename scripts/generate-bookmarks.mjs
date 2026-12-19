#!/usr/bin/env node
/**
 * Generate public/data/bookmarks/<lang>.json plus shared.json,
 * the lazy-loaded metadata behind “My Bookmarks” — one language
 * per file, so the bookmarks page downloads ~1MB instead of an
 * 8.3MB all-language JS chunk. Language-independent fields
 * (kind, panelId, href, img) live once in shared.json instead of
 * repeating in all eight language files.
 *
 * Characters, iconic scenes and episodes are curated entries already
 * present in data/bookmarks-curated.json and are preserved as-is. Latest-news
 * and collaboration entries are derived from their one-record-per-file
 * data sources, so adding data/news/<id>.json or data/collab/<id>.json
 * is enough to make the new item bookmarkable after the next build.
 *
 * Only bookmark IDs are stored in the reader's browser. This file is
 * public site metadata (title, short introduction, image and detail
 * URL in eight languages), loaded only on the bookmarks page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishedAtOf, formatLocalizedDate } from './dates.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDir = path.join(root, 'data');
const outDir = path.join(root, 'public', 'data', 'bookmarks');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function cleanText(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(value, max = 130) {
  const text = cleanText(value);
  const chars = [...text];
  if (chars.length <= max) return text;
  let cut = chars.slice(0, max - 1).join('').trimEnd();
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > max * 0.65) cut = cut.slice(0, lastSpace).trimEnd();
  return `${cut}…`;
}

function localized(record, field, file) {
  const values = record.i18n?.[field];
  if (!Array.isArray(values) || values.length !== 8) {
    throw new Error(`${file}: i18n.${field} must contain eight languages`);
  }
  return values.map(cleanText);
}

function localizedSub(record, prefixField, bodyField, file) {
  const prefixes = localized(record, prefixField, file);
  const bodies = localized(record, bodyField, file);
  return prefixes.map((prefix, i) =>
    truncate(prefix ? `${prefix} · ${bodies[i]}` : bodies[i]),
  );
}

function loadRecords(dirName) {
  const dir = path.join(dataDir, dirName);
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const record = readJson(path.join(dir, file));
      const expectedId = file.replace(/\.json$/, '');
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new Error(`data/${dirName}/${file} must contain one record object`);
      }
      if (record.id !== expectedId) {
        throw new Error(`data/${dirName}/${file}: id must match the file name`);
      }
      return { record, file: `data/${dirName}/${file}` };
    });
}

const curatedPath = path.join(dataDir, 'bookmarks-curated.json');
const existing = fs.existsSync(curatedPath) ? readJson(curatedPath) : {};
const bookmarks = {};
const legacyKinds = new Set(['people', 'scenes', 'episodes']);
for (const [id, info] of Object.entries(existing)) {
  if (legacyKinds.has(info?.kind)) bookmarks[id] = info;
}

const slugs = readJson(path.join(dataDir, 'slugs.json'));
const slugFor = (section, id) => slugs[section]?.[id] ?? id;

const news = loadRecords('news')
  .map(({ record, file }) => ({ record, file }))
  .sort(
    (a, b) =>
      b.record.publishedAt.localeCompare(a.record.publishedAt) ||      b.record.id.localeCompare(a.record.id),
  );
for (const { record, file } of news) {
  const image = record.image
    ? record.image.startsWith('assets/')
      ? `/${record.image}`
      : record.image
    : null;
  bookmarks[`news:${record.id}`] = {
    kind: 'news',
    href: `/news/${slugFor('news', record.id)}/`,
    img: image,
    title: localized(record, 't', file),
    sub: record.publishedAt
      ? localizedSub(
          {
            i18n: {
              ...record.i18n,
              date: formatLocalizedDate(record.publishedAt),
            },
          },
          'date',
          'short',
          file,
        )
      : localizedSub(record, 'date', 'short', file),
  };
}

const collab = loadRecords('collab').sort(
  (a, b) => a.record.order - b.record.order || a.record.id.localeCompare(b.record.id),
);
for (const { record, file } of collab) {
  bookmarks[`collab:${record.id}`] = {
    kind: 'collab',
    href: `/collab/${slugFor('collab', record.id)}/`,
    img: record.images?.[0]?.src ?? null,
    title: localized(record, 't', file),
    sub: localizedSub(record, 'o', 's', file),
  };
}

/* Rendered languages (yue removed 2026-12-20); content arrays keep
   dictionary order, so li is the DATA_LANGS index. */
const DATA_LANGS = ['zh-Hant', 'yue', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
const LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
/* Tuples, not objects: field names repeated per entry per
   language cost over a megabyte of dist. Order (decoded in
   lib/page-runtime.ts): shared [kind, panelId, href, img],
   per-language [alt, title, sub]. */
const shared = {};
for (const [id, info] of Object.entries(bookmarks)) {
  shared[id] = [
    info.kind,
    info.panelId ?? null,
    info.href ?? null,
    info.img ?? null,
  ];
}
fs.writeFileSync(path.join(outDir, 'shared.json'), `${JSON.stringify(shared)}\n`);
for (const lang of LANGS) {
  const li = DATA_LANGS.indexOf(lang);
  const pick = (values) =>
    Array.isArray(values) ? values[li] || values[3] || '' : values;
  const localized = {};
  for (const [id, info] of Object.entries(bookmarks)) {
    localized[id] = [
      info.alt ? pick(info.alt) : null,
      pick(info.title),
      pick(info.sub),
    ];
  }
  fs.writeFileSync(
    path.join(outDir, `${lang}.json`),
    `${JSON.stringify(localized)}\n`,
  );
}
const counts = Object.values(bookmarks).reduce((acc, info) => {
  acc[info.kind] = (acc[info.kind] ?? 0) + 1;
  return acc;
}, {});
console.log(
  `bookmarks: ${Object.keys(bookmarks).length} items x ${LANGS.length} languages ` +
    `(${Object.entries(counts)
      .map(([kind, count]) => `${kind} ${count}`)
      .join(', ')})`,
);
