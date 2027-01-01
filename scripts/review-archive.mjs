#!/usr/bin/env node
// Offline triage. Do not turn link presence or date precision into fact checks.
import fs from 'node:fs';
import { records } from '../lib/archive-records.ts';
import { referenceType } from '../lib/source-evidence.ts';
import { LANGS, DATA_LANGS as slots } from '../lib/config.ts';

const report = [];
for (const section of ['news', 'collab']) {
  const rows = records(section).map(({ file, id, r }) => {
    const sources = r.sources ?? [];
    const reference = referenceType(sources);
    const reasons = [];
    if (reference === 'missing' || reference === 'directory') reasons.push(reference);
    if (!r.coverage?.detailsChecked) reasons.push('coverage');
    if (r.publishedStatus !== 'confirmed') reasons.push('date');
    if (r.unconfirmed) reasons.push('unconfirmed');
    const headings = section === 'collab' ? Object.fromEntries(LANGS.map(lang =>
      [lang, r.i18n.p[slots.indexOf(lang)].match(/<h4\b/gi)?.length ?? 0])) : {};
    if (new Set(Object.values(headings)).size > 1) reasons.push('headings');
    const titles = r.i18n.t;
    const missing = LANGS.filter(lang => !titles[slots.indexOf(lang)]?.trim());
    if (missing.length) reasons.push('title');
    const date = r.publishedAt ?? '';
    return {
      file, id, section, date, precision: ['unknown', 'year', 'month', 'day'][date ? date.split('-').length : 0],
      reference, status: r.publishedStatus, missing, headings, reasons, sources, related: r.related ?? [],
    };
  });
  const counts = Object.fromEntries(['missing', 'directory', 'coverage', 'date', 'unconfirmed', 'title', 'headings']
    .map(key => [key, rows.filter(row => row.reasons.includes(key)).length]));
  console.log(section, rows.length, counts);
  report.push(...rows);
}
report.sort((a, b) => a.date.localeCompare(b.date) || a.file.localeCompare(b.file));
fs.mkdirSync('.cache', { recursive: true });
fs.writeFileSync('.cache/archive-review.json', JSON.stringify(report, null, 2) + '\n');
const queue = report.filter(r => r.reasons.length);
fs.writeFileSync('.cache/archive-review.md', [
  '# Archive review queue', '',
  'Offline inventory of ' + report.length + ' records. ' + queue.length + ' need attention.',
  'A dated link does not establish that a claim was verified. See archive-review.json for sources.',
  '', '| Record | Date | Reference | Review | Missing titles |', '| --- | --- | --- | --- | --- |',
  ...queue.map(r => '| [' + r.section + ':' + r.id + '](../' + r.file + ') | ' + (r.date || '—') +
    ' | ' + r.reference + ' | ' + r.reasons.join(', ') + ' | ' + r.missing.join(', ') + ' |'),
].join('\n') + '\n');
console.log(queue.length, 'records in .cache/archive-review.md');
