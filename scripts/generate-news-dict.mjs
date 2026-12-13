#!/usr/bin/env node
/**
 * Derive public/news-dict.json (nw.r.* strings) from
 * data/news-data/*.json records. Runs automatically via npm
 * prebuild/predev, so adding news stays add-record-only: append a
 * record to the month's JSON, then build. Replaces the dictionary
 * half of the original scripts/generate-news.py.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'data', 'news-data');
const dict = {};
let count = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const records = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  for (const r of records) {
    count++;
    for (const [suf, vals] of Object.entries(r.i18n)) {
      dict[`nw.r.${r.id}.${suf}`] = vals;
    }
  }
}
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'public', 'news-dict.json'),
  JSON.stringify(dict) + '\n',
);
console.log(`news-dict: ${count} records, ${Object.keys(dict).length} keys`);
