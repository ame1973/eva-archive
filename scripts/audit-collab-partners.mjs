#!/usr/bin/env node
// Review existing credits alongside their assignments. Run from the repo
// root, optionally with a name (any language) or record ID to narrow the list.
import { readFileSync } from 'node:fs';
import { detailRecordIds } from './detail-records.mjs';
import { listedCollabs } from '../lib/collab-list.ts';

const query = process.argv.slice(2).join(' ').normalize('NFKC').toLowerCase();
const records = detailRecordIds().collab.map((id) =>
  JSON.parse(readFileSync('data/collab/' + id + '.json', 'utf8')),
);
const groups = new Map();
let total = 0;
for (const record of listedCollabs(records)) {
  const names = record.i18n.o;
  const partners = record.partners ?? [];
  const terms = [record.id, ...names, ...partners].join('\n').normalize('NFKC');
  if (!terms.toLowerCase().includes(query)) continue;
  total++;
  const key = JSON.stringify([names[0], names[3], partners]);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(record.id);
}

for (const [key, ids] of groups) {
  const [name, english, partners] = JSON.parse(key);
  const flags = [];
  if (!partners.length) flags.push('unassigned');
  if (/[／、×&・/]/.test(name)) flags.push('check grouping');
  if (name.length > 50 || /[。；]/.test(name)) flags.push('check text');
  console.log([ids.join(','), name, english, partners.join(','), ...flags].join('\t'));
}
console.error(total + ' records, ' + groups.size + ' distinct credits and assignments');
