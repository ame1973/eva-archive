#!/usr/bin/env node
/** CI schema validation: news/collab records + slug uniqueness. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const errors = [];
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function records(dir) {
  return fs.readdirSync(path.join(root,'data',dir)).filter(f=>f.endsWith('.json')).sort()
    .map(f=>({file:`data/${dir}/${f}`, id:f.replace(/\.json$/,''), r:read(path.join(root,'data',dir,f))}));
}
function checkI18n(file, r, fields) {
  for (const f of fields) {
    const v = r.i18n?.[f];
    if (!Array.isArray(v) || v.length !== 8 || v.some(x=>typeof x!=='string'))
      errors.push(`${file}: i18n.${f} must be 8 strings`);
  }
}
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/* Date rule: publishedAt = earliest source date (card/RSS/sort);
   eventPeriod = separate event run, never a publish date. */
function checkDates(file, r) {
  if (r.publishedAt != null && !ISO_DATE.test(r.publishedAt))
    errors.push(`${file}: bad publishedAt`);
  const ep = r.eventPeriod;
  if (ep != null) {
    if (typeof ep !== 'object' || Array.isArray(ep))
      errors.push(`${file}: eventPeriod must be an object`);
    else {
      if (ep.start != null && !ISO_DATE.test(ep.start))
        errors.push(`${file}: bad eventPeriod.start`);
      if (ep.end != null && !ISO_DATE.test(ep.end))
        errors.push(`${file}: bad eventPeriod.end`);
      if (ep.start && ep.end && ep.end < ep.start)
        errors.push(`${file}: eventPeriod.end before start`);
      if (ep.label != null &&
          (!Array.isArray(ep.label) || ep.label.length !== 8 ||
           ep.label.some(x => typeof x !== 'string')))
        errors.push(`${file}: eventPeriod.label must be 8 strings`);
      if (!ep.start && !ep.end && !ep.label)
        errors.push(`${file}: eventPeriod needs start, end or label`);
    }
  }
}
for (const {file,id,r} of records('news')) {
  if (r.id !== id) errors.push(`${file}: id mismatch`);
  if (!ISO_DATE.test(r.date||'')) errors.push(`${file}: bad date`);
  checkDates(file, r);
  for (const f of ['category','source']) if (!r[f]) errors.push(`${file}: missing ${f}`);
  if (!Array.isArray(r.regions) || !r.regions.length) errors.push(`${file}: regions empty`);
  checkI18n(file, r, ['date','t','short','full']);
}
for (const {file,id,r} of records('collab')) {
  if (r.id !== id) errors.push(`${file}: id mismatch`);
  checkDates(file, r);
  if (!r.category) errors.push(`${file}: missing category`);
  if (!Array.isArray(r.regions) || !r.regions.length) errors.push(`${file}: regions empty`);
  checkI18n(file, r, ['t','o','s','p']);
}
const slugs = read(path.join(root,'data','slugs.json'));
for (const [section, map] of Object.entries(slugs)) {
  const seen = new Map();
  for (const [id, slug] of Object.entries(map)) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push(`slugs ${section}/${id}: bad slug ${slug}`);
    if (seen.has(slug)) errors.push(`slugs ${section}: duplicate ${slug} (${seen.get(slug)}, ${id})`);
    seen.set(slug, id);
  }
}
if (errors.length) { console.error(errors.slice(0,50).join('\n')); console.error(`validate-data: ${errors.length} errors`); process.exit(1); }
console.log('validate-data: OK');
