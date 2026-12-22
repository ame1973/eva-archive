#!/usr/bin/env node
/**
 * Write share-QR short-link stubs into dist/ after the build:
 * /s/<code>?l=<lang> -> detail URL, one stub per record with the
 * language chosen by script at runtime. GitHub Pages is static
 * hosting with no server redirects, so each short link needs a
 * physical stub file (~0.5KB, canonical + noindex + refresh).
 * Also preserve published raw IDs, merged records and /yue/ paths.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detailRecordIds } from './detail-records.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* Output directory (dist/ by default). */
const outDir = path.join(root, process.argv[2] ?? 'dist');
if (!fs.existsSync(outDir)) {
  console.error(`generate-redirects: ${process.argv[2] ?? 'dist'}/ missing, run the build first`);
  process.exit(1);
}

const slugs = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'slugs.json'), 'utf8'),
);
const merges = JSON.parse(fs.readFileSync(path.join(root, 'data/news-merges.json'), 'utf8'));
import { LANGS, DEFAULT_LANG, SITE_URL } from '../lib/config.ts';
const prefixes = LANGS.map((lang) => lang === DEFAULT_LANG ? '' : lang + '/');

// GitHub Pages serves static files. Give old routes an immediate refresh
// and a canonical target even when JavaScript is disabled.
function redirect(from, to) {
  const dir = path.join(outDir, from);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'index.html');
  if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes('data-redirect')) {
    throw new Error('Redirect collides with a page: ' + from);
  }
  const script = '<script>location.replace(' + JSON.stringify(to.split('#')[0]) +
    '+location.search+' + (to.includes('#') ? JSON.stringify('#' + to.split('#')[1]) : 'location.hash') +
    ')</script>';
  fs.writeFileSync(file, '<!doctype html><html data-redirect><head><meta charset=utf-8>' +
    '<title>EVA Archive</title><meta name=robots content=noindex,follow>' +
    '<link rel=canonical href="' + SITE_URL + to + '">' +
    script + '<meta http-equiv=refresh content="0;url=' + to + '">' +
    '</head><body><a href="' + to + '">EVA Archive</a></body></html>\n');
}

const liveKeys = new Set(
  Object.entries(detailRecordIds()).flatMap(([section, ids]) =>
    ids.map((id) => `${section}:${id}`),
  ),
);

const movedRecords = new Map([
  ['games:girlfriend-of-steel-2nd', 'manga/#angelic-days'],
  ['collab:t55', 'collab/' + slugs.collab.t315 + '/'],
]);
for (const [id, { target }] of Object.entries(merges)) {
  movedRecords.set('news:' + id, 'news/' + slugs.news[target] + '/');
}

// Keep the final destination for each locale so /yue/ never chains
// through another redirect on its way to the Traditional Chinese page.
const redirects = new Map();
for (const [key, target] of movedRecords) {
  const [section, id] = key.split(':');
  const slug = section === 'news' ? merges[id].slug : slugs[section][id] ?? id;
  redirects.set(section + '/' + slug + '/', target);
}
const slugRedirects = JSON.parse(fs.readFileSync(path.join(root, 'data/slug-redirects.json'), 'utf8'));
for (const [section, map] of Object.entries(slugRedirects)) {
  for (const [oldId, slug] of Object.entries(map)) {
    const from = section + '/' + oldId + '/';
    if (!liveKeys.has(section + ':' + oldId) || slugs[section]?.[oldId] !== slug || redirects.has(from)) {
      throw new Error('Invalid slug redirect: ' + from);
    }
    redirects.set(from, section + '/' + slug + '/');
  }
}
for (const [from, to] of redirects) {
  for (const prefix of prefixes) redirect(prefix + from, '/' + prefix + to);
}
console.log('Localized redirect stubs:', redirects.size * prefixes.length);

const traditional = path.join(outDir, 'zh-Hant');
for (const name of fs.readdirSync(traditional, { recursive: true })) {
  if (path.basename(name) !== 'index.html') continue;
  const relative = name.slice(0, -'index.html'.length).split(path.sep).join('/');
  redirect('yue/' + relative, '/zh-Hant/' + (redirects.get(relative) ?? relative));
}
let skipped = 0;

const shortlinks = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'shortlinks.json'), 'utf8'),
);
/* Only live records and known moves get a stub. A merged/deleted
   record's code stays in the registry forever (codes are never
   reused) but must not emit a stub pointing at a 404. */
let shortWritten = 0;
let stale = 0;
for (const [code, key] of Object.entries(shortlinks.codes ?? {})) {
  const moved = movedRecords.get(key);
  if (!moved && !liveKeys.has(key)) { stale += 1; continue; }
  const [section, id] = key.split(':');
  const targetPath = moved ? '/' + moved : `/${section}/${slugs[section][id]}/`;
  const dir = path.join(outDir, 's', code);
  const file = path.join(dir, 'index.html');
  if (fs.existsSync(file)) { skipped += 1; continue; }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file,
    '<!DOCTYPE html><html><head><title>EVA Archive</title>' +
    '<meta name=robots content="noindex,follow">' +
    `<link rel=canonical href="${SITE_URL}${targetPath}">` +
    '<script>(function(){var m={t:"zh-Hant",y:"zh-Hant",s:"zh-Hans",e:"",j:"ja",k:"ko",es:"es",fr:"fr"};' +
    'var l=new URLSearchParams(location.search).get("l");var p;' +
    /* An explicit ?l= wins and is remembered — otherwise the
       landing page's preference init would bounce ?l=e (English,
       unprefixed) back to the stored language. */
    'if(l!==null&&Object.prototype.hasOwnProperty.call(m,l)){p=m[l];' +
    'try{localStorage.setItem("eva-lang",p||"en")}catch(e){}}' +
    'else{var v=null;try{v=localStorage.getItem("eva-lang")}catch(e){}' +
    'p=v==="yue"?"zh-Hant":v&&v!=="en"&&Object.values(m).includes(v)?v:""}' +
    `location.replace((p?"/"+p:"")+"${targetPath}")})()</script>` +
    `<meta http-equiv=refresh content="0;url=${targetPath}">` +
    `</head><body><a href="${targetPath}">EVA Archive</a></body></html>\n`);
  shortWritten += 1;
}

console.log(`short-link stubs: ${shortWritten} written, ${skipped} skipped (existing), ${stale} stale codes without a live record`);
