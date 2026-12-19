#!/usr/bin/env node
/** Image-drop guard (2026-12-19, ABEMA incident): a re-audit batch
 * deleted a record's only image after checking just the source body
 * <img> tags and missing the og:image/header visual. Existing images
 * are presumed correct: any drop in included image count or in
 * coverage.sourceImages versus the base ref fails unless the record
 * carries explicit evidence in coverage.imagesOmitted:
 *   image-drop-evidence: checked og:image + header + body images of
 *   <source URL> on <YYYY-MM-DD>; <why each removed image is wrong>
 * Usage: node scripts/check-image-drops.mjs [baseRef]
 *   baseRef defaults to HEAD (working tree vs last commit); pass
 *   HEAD^ to audit a commit already made, or origin/main before push.
 * Run before every news/re-audit commit and push. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const base = process.argv[2] || 'HEAD';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
const included = (r) => (r?.image ? 1 : 0) + (Array.isArray(r?.images) ? r.images.length : 0);
const sourceImages = (r) => (Number.isInteger(r?.coverage?.sourceImages) ? r.coverage.sourceImages : null);
const hasEvidence = (r) => {
  const note = r?.coverage?.imagesOmitted || '';
  return /image-drop-evidence:/i.test(note) && /og:image/i.test(note) && /header/i.test(note);
};
let changed;
try {
  changed = git('diff', '--name-only', base, '--', 'data/news', 'data/collab')
    .split('\n').filter((f) => f.endsWith('.json'));
} catch {
  console.error(`check-image-drops: cannot diff against ${base}`);
  process.exit(2);
}
const errors = [];
// Merge deletions: a deleted record is allowed only when a surviving
// changed record carries image-drop-evidence naming the deleted id
// (its distinct images moved there, or none were distinct).
const evidenceNotes = [];
for (const file of changed) {
  const abs = path.join(root, file);
  if (!fs.existsSync(abs)) continue;
  try {
    const cur = JSON.parse(fs.readFileSync(abs, 'utf8'));
    if (hasEvidence(cur)) evidenceNotes.push(String(cur.coverage.imagesOmitted));
  } catch { /* validate reports malformed JSON */ }
}
for (const file of changed) {
  let old;
  try { old = JSON.parse(git('show', `${base}:${file}`)); } catch { continue; } // new record
  const abs = path.join(root, file);
  if (!fs.existsSync(abs)) {
    const deletedId = path.basename(file, '.json');
    if (evidenceNotes.some((note) => note.includes(deletedId))) {
      console.log(`${file}: record deleted with merge image-drop-evidence on surviving record`);
    } else {
      errors.push(`${file}: record deleted (was ${included(old)} image(s)) — merges must keep images on the surviving record and record image-drop-evidence naming ${deletedId} there`);
    }
    continue;
  }
  const cur = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const drops = [];
  if (included(cur) < included(old)) drops.push(`included images ${included(old)} -> ${included(cur)}`);
  const [os, cs] = [sourceImages(old), sourceImages(cur)];
  if (os !== null && cs !== null && cs < os) drops.push(`coverage.sourceImages ${os} -> ${cs}`);
  if (drops.length && !hasEvidence(cur))
    errors.push(`${file}: ${drops.join(', ')} without image-drop-evidence (og:image + header + body checked, source URL and date) in coverage.imagesOmitted — restore the image(s) or record the evidence`);
  else if (drops.length)
    console.log(`${file}: ${drops.join(', ')} with recorded image-drop-evidence`);
}
if (errors.length) {
  console.error(`check-image-drops vs ${base}: ${errors.length} unexplained image drop(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`check-image-drops vs ${base}: ok (${changed.length} changed record(s))`);
