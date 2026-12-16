#!/usr/bin/env node
/** CI schema validation: news/collab/impact date model + slugs.
 * Date rule (2026-12-16): publishedAt (earliest source publication
 * date, shown on cards) is distinct from eventPeriod (event/sale
 * period, shown separately). Sources carry per-source publishedAt
 * (null = unconfirmed, never invented); a record's publishedAt
 * must equal the earliest confirmed source date when any source
 * date is known. Partial dates (YYYY / YYYY-MM) are allowed where
 * only that precision is confirmed. */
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

const DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const sortKey = (d) => { const [y,m='00',day='00'] = String(d).split('-'); return `${y}-${m}-${day}`; };
function checkDates(file, r, { requirePublished }) {
  if (requirePublished && !DATE_RE.test(r.publishedAt || ''))
    errors.push(`${file}: bad/missing publishedAt`);
  if (!requirePublished && r.publishedAt != null && !DATE_RE.test(r.publishedAt))
    errors.push(`${file}: bad publishedAt`);
  if ('date' in r) errors.push(`${file}: legacy date field must be replaced by publishedAt/eventPeriod`);
  const ep = r.eventPeriod;
  if (ep != null) {
    if (!DATE_RE.test(ep.start || '')) errors.push(`${file}: bad eventPeriod.start`);
    if (ep.end != null && !DATE_RE.test(ep.end)) errors.push(`${file}: bad eventPeriod.end`);
    if (ep.end && sortKey(ep.end) < sortKey(ep.start)) errors.push(`${file}: eventPeriod end before start`);
  }
  if (!Array.isArray(r.sources)) {
    errors.push(`${file}: sources must be an array`);
    return;
  }
  if (!r.sources.length && requirePublished)
    errors.push(`${file}: sources must be non-empty`);
  const known = [];
  for (const src of r.sources) {
    if (!src.href || !src.label) errors.push(`${file}: source missing href/label`);
    if (!('publishedAt' in src)) errors.push(`${file}: source missing publishedAt (null if unconfirmed)`);
    else if (src.publishedAt != null && !DATE_RE.test(src.publishedAt))
      errors.push(`${file}: bad source publishedAt`);
    else if (src.publishedAt) known.push(src.publishedAt);
  }
  const status = !known.length ? 'unconfirmed'
    : known.length === r.sources.length ? 'confirmed' : 'provisional';
  if (r.publishedStatus !== status)
    errors.push(`${file}: publishedStatus ${r.publishedStatus} != ${status}`);
  if (known.length) {
    const earliest = known.sort((a,b)=>sortKey(a).localeCompare(sortKey(b)))[0];
    if (r.publishedAt !== earliest)
      errors.push(`${file}: publishedAt ${r.publishedAt} != earliest source date ${earliest}`);
  }
}

for (const {file,id,r} of records('news')) {
  if (r.id !== id) errors.push(`${file}: id mismatch`);
  checkDates(file, r, { requirePublished: true });  for (const f of ['category','source']) if (!r[f]) errors.push(`${file}: missing ${f}`);
  if (!Array.isArray(r.regions) || !r.regions.length) errors.push(`${file}: regions empty`);
  checkI18n(file, r, ['date','t','short','full']);
}
for (const {file,id,r} of records('collab')) {
  if (r.id !== id) errors.push(`${file}: id mismatch`);
  checkDates(file, r, { requirePublished: false });  if (!r.category) errors.push(`${file}: missing category`);
  if (!Array.isArray(r.regions) || !r.regions.length) errors.push(`${file}: regions empty`);
  checkI18n(file, r, ['t','o','s','p']);
}
const impactMeta = read(path.join(root,'data','impact-meta.json'));
for (const [id, r] of Object.entries(impactMeta)) checkDates(`data/impact-meta.json#${id}`, r, { requirePublished: false });
/* Cross-links: related entries are "section:id" or a bare
   same-section id, and must point at a real record (split
   sessions/regions/phases are separate, cross-linked records). */
const recordIds = {
  news: new Set(records('news').map(({id}) => id)),
  collab: new Set(records('collab').map(({id}) => id)),
  impact: new Set(Object.keys(impactMeta)),
};
function checkRelated(file, section, r) {
  if (r.related == null) return;
  if (!Array.isArray(r.related)) { errors.push(`${file}: related must be an array`); return; }
  for (const entry of r.related) {
    const [sec, id] = String(entry).includes(':')
      ? String(entry).split(/:(.+)/).filter(Boolean)
      : [section, entry];
    if (!recordIds[sec]?.has(id))
      errors.push(`${file}: related target ${entry} not found`);
  }
}
for (const {file,r} of records('news')) checkRelated(file, 'news', r);
for (const {file,r} of records('collab')) checkRelated(file, 'collab', r);
for (const [id, r] of Object.entries(impactMeta))
  checkRelated(`data/impact-meta.json#${id}`, 'impact', r);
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
