#!/usr/bin/env node
/**
 * Split the client dictionary out of the full i18n corpus.
 *
 * Pages are server-rendered in the URL's language (lib/localize.ts),
 * so the browser no longer needs every string in every language:
 * bundling data/i18n/*.json wholesale shipped ~2.2 MB of JSON to
 * every visitor and dominated Lighthouse TBT/LCP. The client only
 * translates dynamic regions at runtime (shell, search, report,
 * bookmarks, news pager, spoiler/share labels), plus the quiz and
 * relationship graph on their own pages.
 *
 * Outputs (committed, like public/search-index.json, because
 * typecheck runs before build in CI):
 *   data/i18n-runtime.json — shell/dynamic keys, all languages
 *     (server-side shell rendering only; never bundled to client)
 *   data/i18n-runtime/<lang>.json — same keys, one language,
 *     dynamically imported by the client boot entry
 *   data/i18n-quiz.json    — qz.* keys, loaded with the quiz chunk
 *   data/i18n-graph.json   — gr.* keys, loaded with the graph chunk
 *   public/data/bookmarks/ids.json — bookmarkable ids, fetched
 *     lazily from the data CDN (not bundled)
 * Run after editing data/i18n/*.json keys in those namespaces:
 *   node scripts/generate-runtime-dict.mjs
 * (also wired into prebuild/predev so builds never ship stale keys)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'data', 'i18n');
const all = {};
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  Object.assign(all, JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
}

const RUNTIME_PREFIXES = new Set([
  'ui', 'rp', 'bm', 'cat', 'sub', 'nav', 'seg', 'name', 'aria', 'h', 'date',
]);
const runtime = {};
const quiz = {};
const graph = {};
for (const [key, value] of Object.entries(all)) {
  const prefix = key.split('.')[0];
  if (prefix === 'qz') quiz[key] = value;
  else if (prefix === 'gr') graph[key] = value;
  else if (
    RUNTIME_PREFIXES.has(prefix) ||
    (key.startsWith('nw.') && !key.startsWith('nw.r.'))
  ) {
    runtime[key] = value;
  }
}

/* Bookmark ids only, for the shell badge count without the full
   8-language bookmark data. Served from the data CDN and fetched
   lazily; bundling the id list shipped ~105 KB to every page. */
const bookmarkIds = Object.keys(
  JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'bookmarks', 'en.json'), 'utf8')),
).sort();
fs.writeFileSync(
  path.join(root, 'public', 'data', 'bookmarks', 'ids.json'),
  JSON.stringify(bookmarkIds) + '\n',
);
console.log(`bookmarks/ids.json: ${bookmarkIds.length} ids`);

for (const [name, dict] of [
  ['i18n-runtime.json', runtime],
  ['i18n-quiz.json', quiz],
  ['i18n-graph.json', graph],
]) {
  fs.writeFileSync(
    path.join(root, 'data', name),
    JSON.stringify(dict) + '\n',
  );
  console.log(`${name}: ${Object.keys(dict).length} keys`);
}

/* Per-language runtime dictionaries for the client: one string per
   key (English fallback baked in, matching translate()), so a page
   downloads only its own language instead of all eight. */
/* Dictionary order keeps the Cantonese slot (index 1) even though
   yue no longer renders; no yue chunk is generated. */
const LANGS = [
  ['zh-Hant', 0],
  ['zh-Hans', 2],
  ['en', 3],
  ['ja', 4],
  ['ko', 5],
  ['es', 6],
  ['fr', 7],
];
const perLangDir = path.join(root, 'data', 'i18n-runtime');
fs.mkdirSync(perLangDir, { recursive: true });
fs.rmSync(path.join(perLangDir, 'yue.json'), { force: true });
for (const [lang, i] of LANGS) {
  const dict = {};
  for (const [key, value] of Object.entries(runtime)) {
    dict[key] = value[i] || value[3];
  }
  fs.writeFileSync(
    path.join(perLangDir, `${lang}.json`),
    JSON.stringify(dict) + '\n',
  );
  console.log(`i18n-runtime/${lang}.json: ${Object.keys(dict).length} keys`);
}
