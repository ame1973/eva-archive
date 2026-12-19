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
const DATA_LANGS = ['zh-Hant','yue','zh-Hans','en','ja','ko','es','fr'];
const LANGS = ['zh-Hant','zh-Hans','en','ja','ko','es','fr'];
const index = JSON.parse(fs.readFileSync(path.join(root,'.generated','search-index.json'),'utf8'));
const outRoot = path.join(root,'public','data','search');
fs.rmSync(outRoot,{recursive:true,force:true});
for (const lang of LANGS) { const li = DATA_LANGS.indexOf(lang);
  const shards = new Map();
  index.forEach((e, idx) => {
    if (e.removed) return;
    const key = e.view==='news' && e.date ? e.date.slice(0,4) : 'content';
    if (!shards.has(key)) shards.set(key, []);
    /* Tuple form (lib/search-entry.ts): key names repeated per
       entry were several MB across eight languages. Unused fields
       (id, regions) are dropped; date is the publish date. */
    shards.get(key).push([
      idx, e.view, e.sub ?? null, e.cat, e.details ? 1 : 0,
      e.type ?? null, e.newsCat ?? null, e.date ?? null,
      e.path ?? null,
      e.title?.[li] || e.title?.[3] || '',
      e.text?.[li] || e.text?.[3] || '',
    ]);
  });
  const dir = path.join(outRoot, lang);
  fs.mkdirSync(dir,{recursive:true});
  const names=[...shards.keys()].sort((a,b)=> a==='content'?-1:b==='content'?1:b.localeCompare(a));
  for (const name of names) fs.writeFileSync(path.join(dir,`${name}.json`), JSON.stringify(shards.get(name))+'\n');
  fs.writeFileSync(path.join(dir,'manifest.json'), JSON.stringify({lang:lang,shards:names.map(n=>`${n}.json`),total:[...shards.values()].reduce((a,s)=>a+s.length,0)})+'\n');
}
console.log(`search-shards: ${index.length} entries x ${LANGS.length} languages`);
