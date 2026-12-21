#!/usr/bin/env node
/**
 * Enumerate every detail record from its real source — the same
 * sources lib/details.ts builds detail pages from:
 *   news/collab  data/<section>/<id>.json record files
 *   codex        content/pages/codex.ts   article.cx#cx-<id>
 *   impact       content/pages/impact.ts  im.<id>.t card titles
 *   scenes       content/pages/scenes.ts  sc<N>.src card titles
 *   people       content/pages/people.ts  div.subpanel#p-<id>
 *
 * data/slugs.json is NOT a record registry: records without a slug
 * entry still get a detail page at their raw-id URL (lib/slugs.ts
 * slugFor falls back to the id). Anything that must cover every
 * record (share-QR short links, validation) enumerates from here,
 * never from slugs.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function recordFileIds(section) {
  return fs
    .readdirSync(path.join(root, 'data', section))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
    .sort();
}

/* Content partials are a single JSON-escaped string literal. */
export function contentHtml(view) {
  const text = fs.readFileSync(
    path.join(root, 'content', 'pages', `${view}.ts`),
    'utf8',
  );
  const m = text.match(/const html: string = ("(?:[^"\\]|\\.)*");/s);
  if (!m) throw new Error(`content/pages/${view}.ts: html literal not found`);
  return JSON.parse(m[1]);
}

function contentIds(view, re) {
  const ids = [...contentHtml(view).matchAll(re)].map((m) => m[1]);
  return [...new Set(ids)];
}

/** Map of section -> record ids, in detail-page order. */
export function detailRecordIds() {
  const music = JSON.parse(fs.readFileSync(path.join(root, 'data', 'music.json'), 'utf8'));
  return {
    news: recordFileIds('news'),
    codex: ['codex', 'glossary'].flatMap((view) =>
      contentIds(view, /<article\b[^>]*class="cx"[^>]*\bid="cx-([^"]+)"/g),
    ),
    impact: contentIds('impact', /data-i18n="im\.([a-z]+\d+)\.t"/g),
    collab: recordFileIds('collab'),
    music: [...music.albums, ...music.singles, ...music.songs].map((item) => item.id),
    games: contentIds('games', /data-game-id="([^"]+)"/g),
    scenes: contentIds('scenes', /data-i18n="(sc\d+)\.src"/g),
    people: contentIds('people', /<div\b[^>]*class="subpanel"[^>]*\bid="p-([a-z]+)"/g),
  };
}
