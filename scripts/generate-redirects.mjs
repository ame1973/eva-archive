#!/usr/bin/env node
/**
 * Write share-QR short-link stubs into dist/ after the build:
 * /s/<code>?l=<lang> -> detail URL, one stub per record with the
 * language chosen by script at runtime. GitHub Pages is static
 * hosting with no server redirects, so each short link needs a
 * physical stub file (canonical + noindex + refresh). The
 * language-choosing redirect logic is one shared, content-hashed
 * JS file under /s/ referenced by every stub, instead of ~700
 * bytes of identical inline script repeated thousands of times.
 * Also preserve published raw IDs and merged records. Legacy /yue/
 * paths are redirected at the Cloudflare edge, not by stubs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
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
import {
  COLLAB_CATEGORIES,
  COLLAB_CATEGORY_PER_PAGE,
  LANGS,
  DEFAULT_LANG,
  SITE_URL,
} from '../lib/config.ts';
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

// Final destination for each moved/merged record, per locale.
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

/* Collab category pagination deepened from 30 to
   COLLAB_CATEGORY_PER_PAGE per page (2026-12-24): page URLs
   beyond the new depth were live and sitemapped, so each keeps
   a canonical stub to the category page 1 instead of 404ing.
   The old depth is frozen here; as records grow, pages that
   become real again simply stop being stubbed. */
const OLD_COLLAB_CATEGORY_PER_PAGE = 30;
const collabDir = path.join(root, 'data', 'collab');
const collabByCat = new Map(COLLAB_CATEGORIES.map((cat) => [cat, 0]));
for (const file of fs.readdirSync(collabDir).filter((f) => f.endsWith('.json'))) {
  const record = JSON.parse(fs.readFileSync(path.join(collabDir, file), 'utf8'));
  if (!record.gameArchive && collabByCat.has(record.category)) {
    collabByCat.set(record.category, collabByCat.get(record.category) + 1);
  }
}
let paginationStubs = 0;
for (const [cat, count] of collabByCat) {
  const oldPages = Math.ceil(count / OLD_COLLAB_CATEGORY_PER_PAGE);
  const newPages = Math.max(1, Math.ceil(count / COLLAB_CATEGORY_PER_PAGE));
  for (let page = newPages + 1; page <= oldPages; page++) {
    for (const prefix of prefixes) {
      redirect(
        `${prefix}collab/${cat}/${page}/`,
        `/${prefix}collab/${cat}/`,
      );
      paginationStubs++;
    }
  }
}
console.log('Vanished collab pagination stubs:', paginationStubs);

let skipped = 0;

/* Shared short-link redirect script. Classic (parser-blocking)
   external script: it runs before the meta refresh below it is
   parsed, so the language-aware replace wins; if the script
   fails to load, the refresh still lands on the English target.
   The target is read from the stub's canonical link, so one file
   serves every code. Content-hashed name: a logic change gets a
   new URL, never a stale cached copy. */
const SHORTLINK_JS =
  '(function(){' +
  'var c=document.querySelector(\'link[rel="canonical"]\');if(!c)return;' +
  'var u=new URL(c.href);var target=u.pathname+u.hash;' +
  'var m={t:"zh-Hant",y:"zh-Hant",s:"zh-Hans",e:"",j:"ja",k:"ko",es:"es",fr:"fr"};' +
  'var l=new URLSearchParams(location.search).get("l");var p;' +
  /* An explicit ?l= wins and is remembered — otherwise the
     landing page's preference init would bounce ?l=e (English,
     unprefixed) back to the stored language. */
  'if(l!==null&&Object.prototype.hasOwnProperty.call(m,l)){p=m[l];' +
  'try{localStorage.setItem("eva-lang",p||"en")}catch(e){}}' +
  'else{var v=null;try{v=localStorage.getItem("eva-lang")}catch(e){}' +
  'p=v==="yue"?"zh-Hant":v&&v!=="en"&&Object.values(m).includes(v)?v:""}' +
  'location.replace((p?"/"+p:"")+target)})();\n';
const shortlinkJsName =
  'redirect.' +
  createHash('sha256').update(SHORTLINK_JS).digest('hex').slice(0, 12) +
  '.js';
fs.mkdirSync(path.join(outDir, 's'), { recursive: true });
fs.writeFileSync(path.join(outDir, 's', shortlinkJsName), SHORTLINK_JS);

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
    `<script src="/s/${shortlinkJsName}"></script>` +
    `<meta http-equiv=refresh content="0;url=${targetPath}">` +
    `</head><body><a href="${targetPath}">EVA Archive</a></body></html>\n`);
  shortWritten += 1;
}

console.log(`short-link stubs: ${shortWritten} written, ${skipped} skipped (existing), ${stale} stale codes without a live record`);
