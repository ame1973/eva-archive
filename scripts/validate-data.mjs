#!/usr/bin/env node
/** CI schema validation: news/collab/impact date model + slugs.
 * Date rule (2026-12-16): publishedAt (earliest source publication
 * date, shown on cards) is distinct from releaseAt (single-day
 * goods release date, optional; full YYYY-MM-DD when present) and
 * from eventPeriod (event/sale period, shown separately). Sources
 * carry per-source publishedAt
 * (null = unconfirmed, never invented); a record's publishedAt
 * must equal the earliest confirmed source date when any source
 * date is known. Partial dates (YYYY / YYYY-MM) are allowed where
 * only that precision is confirmed. */
import { sourceKinds } from '../lib/source-evidence.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentCards, detailRecordIds } from './detail-records.mjs';
import { LANGS, REGION_LABELS } from '../lib/config.ts';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const errors = [];
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
import { records } from '../lib/archive-records.ts';
function checkI18n(file, r, fields) {
  for (const f of fields) {
    const v = r.i18n?.[f];
    if (!Array.isArray(v) || v.length !== 8 || v.some(x=>typeof x!=='string'))
      errors.push(`${file}: i18n.${f} must be 8 strings`);
  }
}

const DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const FULL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isRealFullDate = (d) => {
  if (!FULL_DATE_RE.test(d || '')) return false;
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
};
const sortKey = (d) => { const [y,m='00',day='00'] = String(d).split('-'); return `${y}-${m}-${day}`; };
function checkDates(file, r, { requirePublished }) {
  if (requirePublished && !DATE_RE.test(r.publishedAt || ''))
    errors.push(`${file}: bad/missing publishedAt`);
  if (!requirePublished && r.publishedAt != null && !DATE_RE.test(r.publishedAt))
    errors.push(`${file}: bad publishedAt`);
  if ('date' in r) errors.push(`${file}: legacy date field must be replaced by publishedAt/eventPeriod`);
  /* releaseAt is optional (older records omit it); when present
   * and non-null it must be one real, full YYYY-MM-DD day. */
  if (r.releaseAt != null && !isRealFullDate(r.releaseAt))
    errors.push(`${file}: bad releaseAt (must be a real YYYY-MM-DD date)`);
  /* updatedAt is optional (absent until a record is substantively
   * updated); when present and non-null it must be one real, full
   * YYYY-MM-DD day. It only feeds the sitemap lastmod. */
  if (r.updatedAt != null && !isRealFullDate(r.updatedAt))
    errors.push(`${file}: bad updatedAt (must be a real YYYY-MM-DD date)`);
  /* addedAt is optional (site first-published date, stamped at
     creation from 2026-12-20 on; never backfilled); when present
     and non-null it must be one real, full YYYY-MM-DD day. It
     only feeds the Article structured-data datePublished. */
  if (r.addedAt != null && !isRealFullDate(r.addedAt))
    errors.push(`${file}: bad addedAt (must be a real YYYY-MM-DD date)`);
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
    if ((src.kind != null || src.checkedAt != null) &&
        (!sourceKinds.includes(src.kind) || !isRealFullDate(src.checkedAt)))
      errors.push(`${file}: inspected source needs a valid kind and checkedAt date`);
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

/* Image references are either a local asset path (file must
   exist under public/) or a CDN shard URL. CDN URLs are checked
   by shape only — host must be one of the sixteen shard
   codenames, the codename must match the image id's first hex
   digit, and the path must be a v1 derivative — never by HTTP
   request, which would slow validation to a crawl. Other
   absolute URLs are legacy hotlinks and pass unchecked. */
const CDN_CODENAMES = {
  0: 'adam', 1: 'lilith', 2: 'sachiel', 3: 'shamshel',
  4: 'ramiel', 5: 'gaghiel', 6: 'israfel', 7: 'sandalphon',
  8: 'matarael', 9: 'sahaquiel', a: 'iruel', b: 'leliel',
  c: 'bardiel', d: 'zeruel', e: 'arael', f: 'armisael',
};
/* Every referenced CDN image must have its 1600px derivative
   dimensions recorded in data/cdn-image-sizes.json at ingest
   time: card width/height attributes and the srcset width
   descriptors are derived from that table, and a missing entry
   silently degrades both. */
const cdnImageSizes = read(path.join(root, 'data/cdn-image-sizes.json'));
const cdnSizeReported = new Set();
const assetExists = (src) => {
  const s = String(src);
  const cdn = s.match(
    /^https:\/\/([a-z]+)\.cdn\.huanxiang\.io\/eva\/v1\/(?:480|1600)\/(img-([0-9a-f])[0-9a-f]{31})\.webp$/,
  );
  if (cdn) {
    if (!(cdn[2] in cdnImageSizes) && !cdnSizeReported.has(cdn[2])) {
      cdnSizeReported.add(cdn[2]);
      errors.push(
        `cdn-image-sizes: ${cdn[2]} referenced but missing from data/cdn-image-sizes.json (record its 1600px derivative dimensions at ingest)`,
      );
    }
    return CDN_CODENAMES[cdn[3]] === cdn[1];
  }
  if (s.includes('.cdn.huanxiang.io')) return false;
  return (
    /^https?:\/\//.test(s) ||
    fs.existsSync(path.join(root, 'public', s.replace(/^\//, '')))
  );
};
/* Internal discovery provenance (which second-hand lead surfaced
   an item) is editorial bookkeeping, not public data: this repo is
   public, so such fields must never enter a record file. They are
   kept in a private ledger outside the repo. Reject them here so
   they cannot leak via the repo, rendering, search, RSS or
   sitemap. */
function checkNoInternalFields(file, r) {
  for (const k of Object.keys(r))
    if (/^(discovery|provenance|internal)/i.test(k))
      errors.push(`${file}: internal field "${k}" must not be in a public record (keep provenance in the private ledger)`);
}
/* Event structured data (news only): a complete eventVenue is
   the editorial assertion that the record is a single-venue,
   physical, public event. Malformed venue data fails here so it
   can never ship as a broken Event node; an absent venue simply
   means no Event node. Collab/impact cards aggregate stops and
   must never carry one. */
const EVENT_STATUSES = ['scheduled', 'cancelled', 'postponed', 'rescheduled'];
function checkEventFields(file, r, { allow }) {
  for (const k of ['eventVenue', 'organizer', 'eventStatus']) {
    if (r[k] != null && !allow)
      errors.push(`${file}: ${k} is news-only (collab/impact never carry Event data)`);
  }
  if (!allow) return;
  const v = r.eventVenue;
  if (v != null) {
    for (const k of ['name', 'streetAddress', 'addressLocality', 'addressCountry'])
      if (!v[k] || typeof v[k] !== 'string')
        errors.push(`${file}: eventVenue.${k} is required (complete venue or none)`);
    if (v.addressCountry && !/^[A-Z]{2}$/.test(v.addressCountry))
      errors.push(`${file}: eventVenue.addressCountry must be an ISO alpha-2 code`);
    for (const k of ['addressRegion', 'postalCode'])
      if (v[k] != null && typeof v[k] !== 'string')
        errors.push(`${file}: eventVenue.${k} must be a string`);
    /* Event dates come from eventPeriod and must be full
       precision; a partial period cannot carry an Event node. */
    if (!r.eventPeriod || !FULL_DATE_RE.test(r.eventPeriod.start || ''))
      errors.push(`${file}: eventVenue requires a full-precision eventPeriod.start`);
    else if (r.eventPeriod.end != null &&
        (!FULL_DATE_RE.test(r.eventPeriod.end) || r.eventPeriod.end < r.eventPeriod.start))
      errors.push(`${file}: eventVenue requires eventPeriod.end >= start (full dates)`);
  }
  if (r.organizer != null && !r.organizer.name)
    errors.push(`${file}: organizer.name is required when organizer is present`);
  if (r.eventStatus != null && !EVENT_STATUSES.includes(r.eventStatus))
    errors.push(`${file}: eventStatus must be one of ${EVENT_STATUSES.join('/')}`);
}
const newsBodies = new Map();
const newsSources = new Map();
for (const {file,id,r} of records('news')) {
  const body = JSON.stringify(r.i18n?.full?.filter((_, index) => index !== 1));
  if (body && newsBodies.has(body)) errors.push(file + ': duplicate article body with ' + newsBodies.get(body));
  newsBodies.set(body, id);
  for (const source of r.sources ?? []) {
    const key = JSON.stringify([source.href, r.i18n?.t?.[3], r.publishedAt]);
    if (newsSources.has(key) && newsSources.get(key) !== id) errors.push(file + ': repeated source and headline with ' + newsSources.get(key));
    newsSources.set(key, id);
  }
  if (r.id !== id) errors.push(`${file}: id mismatch`);
  checkNoInternalFields(file, r);
  checkEventFields(file, r, { allow: true });
  checkDates(file, r, { requirePublished: true });  for (const f of ['category','source']) if (!r[f]) errors.push(`${file}: missing ${f}`);
  if (!Array.isArray(r.regions) || !r.regions.length) errors.push(`${file}: regions empty`);
  else for (const region of r.regions) if (!Object.hasOwn(REGION_LABELS, region)) errors.push(file + ': unsupported region ' + region);
  checkI18n(file, r, ['date','t','short','full']);
  /* Completeness (2026-12-16): full must cover every actionable
     source detail and every source image must be included (main
     image + detail gallery) or explicitly omitted with a reason.
     Records published from 2026-12-16 on must carry coverage;
     older records gain it during the full re-audit. */
  const gallery = r.images ?? [];
  if (!Array.isArray(gallery)) errors.push(`${file}: images must be an array`);
  else {
    const seen = new Set(r.image ? [r.image] : []);
    for (const im of gallery) {
      if (!im.src || !im.altKey) { errors.push(`${file}: gallery image missing src/altKey`); continue; }
      if (seen.has(im.src)) errors.push(`${file}: duplicate image ${im.src}`);
      seen.add(im.src);
      if (!assetExists(im.src)) errors.push(`${file}: gallery image not found ${im.src}`);
      checkI18n(file, r, [im.altKey]);
    }
  }
  if (r.image && !assetExists(r.image)) errors.push(`${file}: image not found ${r.image}`);
  if (r.publishedAt >= '2026-12-16' && !r.coverage)
    errors.push(`${file}: missing coverage (sourceImages/detailsChecked)`);
  if (r.coverage) {
    const included = (r.image ? 1 : 0) + (Array.isArray(gallery) ? gallery.length : 0);
    if (!Number.isInteger(r.coverage.sourceImages) || r.coverage.sourceImages < 0)
      errors.push(`${file}: coverage.sourceImages must be a non-negative integer`);
    else if (included < r.coverage.sourceImages && !r.coverage.imagesOmitted)
      errors.push(`${file}: ${r.coverage.sourceImages - included} source image(s) omitted without coverage.imagesOmitted reason`);
    /* A retrieval failure is not an omission reason:
       read the raw page HTML / direct image URLs and try the
       download before omitting anything. */
    if (/could not be retrieved|not retrieved|拎唔到|抓取失敗|detail_missing/i.test(r.coverage.imagesOmitted || ''))
      errors.push(`${file}: coverage.imagesOmitted cites a retrieval failure — retry via raw HTML/direct image URLs, or leave pending re-audit`);
    if (r.coverage.detailsChecked !== true)
      errors.push(`${file}: coverage.detailsChecked must be true once audited`);
    /* Image-drop evidence (2026-12-19 ABEMA incident): removing an
       existing image or lowering sourceImages needs the evidence
       note to name the og:image and header checks; the drop itself
       is gated by scripts/check-image-drops.mjs before commit. */
    if (/image-drop-evidence:/i.test(r.coverage.imagesOmitted || '') &&
        !(/og:image/i.test(r.coverage.imagesOmitted) && /header/i.test(r.coverage.imagesOmitted)))
      errors.push(`${file}: image-drop-evidence must state og:image and header were checked`);
  }
}
const partnerIds = new Set();
const usedPartners = new Set();
const validName = (value) => typeof value === 'string' && value.trim().length > 0;
for (const { id, name, labels = {}, aliases = [] } of read(path.join(root, 'data/collab-partners.json'))) {
  if (!validName(id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || partnerIds.has(id))
    errors.push(`Invalid or duplicate collaboration partner ID: ${id}`);
  if (!validName(name) || !Array.isArray(aliases) || !aliases.every(validName))
    errors.push(`Invalid partner name or aliases: ${id}`);
  if (!labels || typeof labels !== 'object' || Array.isArray(labels) ||
      Object.entries(labels).some(([lang, label]) => !LANGS.includes(lang) || !validName(label)))
    errors.push(`Invalid partner translation: ${id}`);
  partnerIds.add(id);
}
// The NERV bags and Japanese doll have no confirmed maker in the archive.
const unidentifiedPartners = new Set(['b444', 't151']);
for (const {file,id,r} of records('collab')) {
  if (r.stages !== undefined) {
    const keys = new Set();
    const news = new Set();
    const counts = r.i18n.p.map(html => (html.match(/<h[1-6]\b/g) ?? []).length);
    if (!Array.isArray(r.stages) || !r.stages.length || new Set(counts).size !== 1) {
      errors.push(file + ': structured stages need aligned headings');
    } else {
      let previous = 0;
      for (const stage of r.stages) {
        if (!/^[a-z0-9-]+$/.test(stage.id ?? '') || keys.has(stage.id) ||
            !Number.isInteger(stage.heading) || stage.heading <= previous || stage.heading > counts[0] ||
            (stage.date !== undefined && !isRealFullDate(stage.date))) errors.push(file + ': invalid stage ' + stage.id);
        previous = stage.heading;
        keys.add(stage.id);
        for (const n of stage.news ?? []) {
          if (!r.related?.includes('news:' + n) || news.has(n)) errors.push(file + ': invalid stage news ' + n);
          news.add(n);
        }
      }
    }
  }
  if (!r.gameArchive || r.partners !== undefined) {
    if (!Array.isArray(r.partners) || (!r.partners.length && !unidentifiedPartners.has(id))) {
      errors.push(`${file}: missing partners`);
    } else {
      if (new Set(r.partners).size !== r.partners.length) errors.push(`${file}: duplicate partner`);
      for (const partner of r.partners) {
        if (!partnerIds.has(partner)) errors.push(`${file}: unknown partner ${partner}`);
        if (!r.gameArchive) usedPartners.add(partner);
      }
    }
  }
  if (r.id !== id) errors.push(`${file}: id mismatch`);
  checkNoInternalFields(file, r);
  checkEventFields(file, r, { allow: false });
  checkDates(file, r, { requirePublished: false });  if (!r.category) errors.push(`${file}: missing category`);
  if (!Array.isArray(r.regions) || !r.regions.length) errors.push(`${file}: regions empty`);
  else for (const region of r.regions) if (!Object.hasOwn(REGION_LABELS, region)) errors.push(file + ': unsupported region ' + region);
  checkI18n(file, r, ['t','o','s','p']);
  for (const im of r.images ?? []) {
    if (!im.src || !assetExists(im.src)) errors.push(`${file}: collab image not found ${im.src}`);
    if (im.altKey) checkI18n(file, r, [im.altKey]);
  }
}
for (const id of partnerIds) {
  if (!usedPartners.has(id)) errors.push(`Partner without listed collaborations: ${id}`);
}
const impactMeta = read(path.join(root,'data','impact-meta.json'));
for (const [id, r] of Object.entries(impactMeta)) { checkDates(`data/impact-meta.json#${id}`, r, { requirePublished: false }); checkNoInternalFields(`data/impact-meta.json#${id}`, r); checkEventFields(`data/impact-meta.json#${id}`, r, { allow: false }); }
/* Cross-links: related entries are "section:id" or a bare
   same-section id, and must point at a real record (split
   sessions/regions/phases are separate, cross-linked records). */
const recordIds = {
  news: new Set(records('news').map(({id}) => id)),
  collab: new Set(records('collab').map(({id}) => id)),
  impact: new Set(Object.keys(impactMeta)),
};
const merges = read(path.join(root, 'data/news-merges.json'));
const retiredSlugs = new Set();
for (const [id, { target, slug }] of Object.entries(merges)) {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || retiredSlugs.has(slug)) {
    errors.push('Invalid or duplicate retired news slug: ' + id);
  }
  retiredSlugs.add(slug);
  if (recordIds.news.has(id) || !recordIds.news.has(target)) errors.push('Invalid news merge: ' + id);
}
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
/* Search-index positions must be unique and aligned: a duplicate
   position shadows one record's search entry and sends jumps to
   the wrong card (parallel batches appending the same position
   caused this for news, collab and several static sections). */
const newsPos = read(path.join(root,'data','news-search-idx.json'));
{
  const seen = new Map();
  for (const [id, pos] of Object.entries(newsPos)) {
    if (seen.has(pos)) errors.push(`news-search-idx: duplicate position ${pos} (${seen.get(pos)}, ${id})`);
    seen.set(pos, id);
    if (!recordIds.news.has(id)) errors.push(`news-search-idx: unknown record ${id}`);
  }
  for (const id of recordIds.news)
    if (!(id in newsPos)) errors.push(`news-search-idx: missing position for ${id}`);
}
{
  const seen = new Map();
  for (const {file,id,r} of records('collab')) {
    if (!Number.isInteger(r.searchIdx)) { errors.push(`${file}: searchIdx must be an integer`); continue; }
    if (seen.has(r.searchIdx)) errors.push(`${file}: duplicate collab searchIdx ${r.searchIdx} (${seen.get(r.searchIdx)}, ${id})`);
    seen.set(r.searchIdx, id);
  }
}
{
  const base = read(path.join(root,'data','search-base.json'));
  const posByView = new Map();
  for (const {pos, entry} of base) {
    if (!posByView.has(entry.view)) posByView.set(entry.view, []);
    posByView.get(entry.view).push(pos);
  }
  for (const [view, positions] of posByView) {
    const structured = fs.existsSync(path.join(root, 'content', 'cards', view + '.json'));
    const file = structured ? 'content/cards/' + view + '.json' : 'content/pages/' + view + '.ts';
    if (!fs.existsSync(path.join(root, file))) continue;
    const cards = view === 'versions'
      ? read(path.join(root, 'data/editions.json')).map(row => row.searchIdx)
      : structured
      ? contentCards(view).flatMap((card) => card.searchIdx == null ? [] : [card.searchIdx])
      : [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(/data-search-idx=\\"(\d+)\\"/g)]
          .map((match) => Number(match[1]));
    if (!structured && !cards.length) continue;
    const cardSet = new Set(cards), posSet = new Set(positions);
    if (cardSet.size !== cards.length)
      errors.push(`${file}: duplicate data-search-idx on cards`);
    for (const pos of positions)
      if (!cardSet.has(pos)) errors.push(`${file}: no card for search position ${pos}`);
    for (const idx of cards)
      if (!posSet.has(idx)) errors.push(`${file}: card data-search-idx ${idx} has no search-base entry`);
  }
}
const slugs = read(path.join(root,'data','slugs.json'));
for (const id of recordIds.news) {
  if (retiredSlugs.has(slugs.news[id] ?? id)) errors.push('Retired news slug reused by ' + id);
}
for (const [section, map] of Object.entries(slugs)) {
  const seen = new Map();
  for (const [id, slug] of Object.entries(map)) {
    if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push(`slugs ${section}/${id}: bad slug ${slug}`);
    if (seen.has(slug)) errors.push(`slugs ${section}: duplicate ${slug} (${seen.get(slug)}, ${id})`);
    seen.set(slug, id);
  }
}
/* Slug completeness (2026-12-22): every detail record must have
   a slug entry, enumerated from the real record sources, never
   from slugs.json itself. 178 news/collab records once rendered
   at raw-id URLs because nothing checked this; a missing entry
   now fails validation — run python3 scripts/generate-slugs.py
   (existing slugs are preserved) before pushing. A record that
   was already live at its raw-id URL also needs an entry in
   data/slug-redirects.json so the old URL keeps a stub. */
{
  const liveIds = detailRecordIds();
  for (const [section, ids] of Object.entries(liveIds)) {
    for (const id of ids) {
      if (!slugs[section]?.[id])
        errors.push(`slugs ${section}/${id}: missing slug (run python3 scripts/generate-slugs.py)`);
    }
  }
  const redirects = read(path.join(root,'data','slug-redirects.json'));
  for (const [section, map] of Object.entries(redirects)) {
    const liveSlugs = new Set(Object.values(slugs[section] ?? {}));
    for (const [oldId, slug] of Object.entries(map)) {
      if (!liveIds[section]?.includes(oldId))
        errors.push(`slug-redirects ${section}/${oldId}: record no longer exists`);
      if (slugs[section]?.[oldId] !== slug)
        errors.push(`slug-redirects ${section}/${oldId}: target ${slug} != current slug ${slugs[section]?.[oldId]}`);
      if (oldId === slug)
        errors.push(`slug-redirects ${section}/${oldId}: old id equals slug, no stub needed`);
      if (liveSlugs.has(oldId) && slugs[section]?.[oldId] !== oldId)
        errors.push(`slug-redirects ${section}/${oldId}: old id is another record's slug, stub would shadow its page`);
    }
  }
}
/* Short-link registry (share QR codes): every detail record must
   have exactly one permanent 6-char code, codes must be unique,
   and each code must match the deterministic hash of
   "section:id" (lib/shortlinks.ts) unless it is a recorded
   collision exception. A missing entry means the record's QR
   would have no redirect stub — run generate-shortlinks. */
{
  const registry = read(path.join(root,'data','shortlinks.json'));
  const codes = registry.codes ?? {};
  const exceptions = registry.exceptions ?? {};
  const byKey = new Map();
  for (const [code, key] of Object.entries(codes)) {
    if (!/^[0-9a-z]{6}$/.test(code)) errors.push(`shortlinks: bad code ${code}`);
    if (byKey.has(key)) errors.push(`shortlinks: duplicate entry for ${key}`);
    byKey.set(key, code);
  }
  const cyrb53 = (str) => {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  };
  /* Every real detail record needs a code — enumerating
     slugs.json here once hid ~178 records whose share QR had
     no stub (they then rendered at raw-id URLs, no slug). */
  for (const [section, ids] of Object.entries(detailRecordIds())) {
    for (const id of ids) {
      const key = `${section}:${id}`;
      const code = byKey.get(key);
      if (!code) { errors.push(`shortlinks: missing code for ${key} (run node scripts/generate-shortlinks.mjs)`); continue; }
      const expected = exceptions[key]
        ?? (cyrb53(key) % 36 ** 6).toString(36).padStart(6, '0');
      if (code !== expected)
        errors.push(`shortlinks: ${key} code ${code} != expected ${expected}`);
    }
  }
  const clientExceptions = read(path.join(root,'lib','shortlink-exceptions.json'));
  if (JSON.stringify(clientExceptions) !== JSON.stringify(exceptions))
    errors.push('shortlinks: lib/shortlink-exceptions.json out of sync with registry (run node scripts/generate-shortlinks.mjs)');
}
if (errors.length) { console.error(errors.slice(0,50).join('\n')); console.error(`validate-data: ${errors.length} errors`); process.exit(1); }
console.log('validate-data: OK');
