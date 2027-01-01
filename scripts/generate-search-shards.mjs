#!/usr/bin/env node
/** Shard the generated search index by language and (for news) year:
 *  public/data/search/<lang>/manifest.json + <year|content>.json
 *  Each shard carries one language only; the client lazy-loads the
 *  current language's shards (content + newest years first) instead
 *  of one 30MB+ all-language file. Generated/gitignored. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* Rendered languages (yue removed 2026-12-20); li stays the
   dictionary-order data index. */
import { DATA_LANGS, LANGS } from '../lib/config.ts';
const index = JSON.parse(fs.readFileSync(path.join(root,'.generated','search-index.json'),'utf8'));
// The legacy index has only a subset of collaborations and releases.
// Keep the original positions for accordion jumps, use canonical paths
// for complete record collections that can be opened directly.
const readData = name => JSON.parse(fs.readFileSync(path.join(root, 'data', name), 'utf8'));
const slugs = readData('slugs.json');
const music = readData('music.json');
const notes = readData('i18n/music.json');
import { loadRecords } from '../lib/archive-records.ts';
const collabs = loadRecords('collab');
for (const [pos, entry] of index.entries()) {
  if (entry.view === 'episodes' && pos < 26) {
    entry.path = `/episodes/${String(pos + 1).padStart(2, '0')}/`;
  }
  if (entry.view === 'rebuild' && /^rb-(jo|ha|q|thrice)$/.test(entry.sub)) {
    entry.path = `/rebuild/${entry.sub.slice(3)}/`;
  }
  if (entry.view === 'collab') index[pos] = { removed: true };
}
for (const record of collabs) {
  const { id, i18n } = record;
  index.push({
    view: 'collab', cat: 'cat.collab', path: `/collab/${slugs.collab[id] ?? id}/`,
    date: record.publishedAt ?? record.eventPeriod?.start,
    title: i18n.t, text: i18n.s.map((summary, i) => [i18n.o[i], summary].join(' ')),
  });
}
for (const release of [...music.albums, ...music.singles, ...music.songs]) {
  const note = notes[release.noteKey ?? release.whereKey];
  index.push({
    view: 'music', cat: 'sub.music', path: `/music/${slugs.music[release.id] ?? release.id}/`,
    date: release.date, title: DATA_LANGS.map(() => release.title),
    text: DATA_LANGS.map((_, i) => [release.artist, release.catalog, note?.[i]]
      .filter(Boolean).join(' · ').replace(/<[^>]+>/g, '')),
  });
}

for (const profile of readData('production-staff.json')) {
  index.push({
    view: 'behind', cat: 'seg.behindStaff', path: '/behind/#staff-' + profile.id,
    title: profile.name,
    text: profile.note.map((note, i) => [profile.name[4], profile.name[3], profile.role[i], note].join(' ')),
  });
}

function aliases(entry) {
  if (!['people', 'codex', 'glossary'].includes(entry.view)) return '';
  const names = new Set(entry.title.filter(Boolean));
  if (entry.view === 'people') {
    const parts = entry.title[3].split(' ');
    if (parts.length === 2) names.add(parts.reverse().join(' '));
    if (entry.sub === 'p-rei') names.add('綾波零 绫波零');
  }
  return [...names].join(' ');
}

const outRoot = path.join(root,'public','data','search');
import { outputTree } from './generated-files.mjs';
const output = outputTree(outRoot);
for (const lang of LANGS) { const li = DATA_LANGS.indexOf(lang);
  const shards = new Map();
  const preview = [];
  index.forEach((e, idx) => {
    if (e.removed) return;
    const key = e.view==='news' && e.date ? e.date.slice(0,4) : 'content';
    if (!shards.has(key)) shards.set(key, []);
    /* Tuple form (lib/search-entry.ts): key names repeated per
       entry were several MB across eight languages. Unused fields
       (id, regions) are dropped; date is the publish date. */
    const row = [
      idx, e.view, e.sub ?? null, e.cat, e.details ? 1 : 0,
      e.type ?? null, e.newsCat ?? null, e.date ?? null,
      e.path ?? null,
      e.title?.[li] || e.title?.[3] || '',
      [e.text?.[li] || e.text?.[3], aliases(e)].filter(Boolean).join(' '),
    ];
    shards.get(key).push(row);
    const summary = e.preview?.[li] ?? Array.from(row[10]).slice(0, 60).join('');
    preview.push([...row.slice(0, 10), [summary, aliases(e)].filter(Boolean).join(' ')]);
  });
  const dir = path.join(outRoot, lang);
  fs.mkdirSync(dir,{recursive:true});
  output.write(path.join(dir, 'preview.json'), JSON.stringify(preview) + '\n');
  const names=[...shards.keys()].sort((a,b)=> a==='content'?-1:b==='content'?1:b.localeCompare(a));
  for (const name of names) output.write(path.join(dir,`${name}.json`), JSON.stringify(shards.get(name))+'\n');
  output.write(path.join(dir,'manifest.json'), JSON.stringify({lang,preview:'preview.json',shards:names.map(n=>`${n}.json`),total:[...shards.values()].reduce((a,s)=>a+s.length,0)})+'\n');
}
output.finish();
console.log(`search-shards: ${index.length} entries x ${LANGS.length} languages`);
