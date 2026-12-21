#!/usr/bin/env node
/**
 * Enumerate every detail record from its real source — the same
 * sources lib/details.ts builds detail pages from:
 *   news/collab  data/<section>/<id>.json record files
 *   archive cards from grouped records in content/cards/*.json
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

export function contentCards(view) {
  const file = path.join(root, 'content', 'cards', `${view}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8')).groups.flatMap((group) => group.cards);
}

function contentIds(view) {
  return contentCards(view).map((card) => card.id);
}

/** Map of section -> record ids, in detail-page order. */
export function detailRecordIds() {
  const music = JSON.parse(fs.readFileSync(path.join(root, 'data', 'music.json'), 'utf8'));
  return {
    news: recordFileIds('news'),
    codex: ['codex', 'glossary'].flatMap(contentIds),
    impact: contentIds('impact'),
    collab: recordFileIds('collab'),
    music: [...music.albums, ...music.singles, ...music.songs].map((item) => item.id),
    games: contentIds('games'),
    scenes: contentIds('scenes'),
    people: contentIds('people'),
  };
}
