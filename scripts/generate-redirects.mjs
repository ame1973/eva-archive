#!/usr/bin/env node
/**
 * Write share-QR short-link stubs into dist/ after the build:
 * /s/<code>?l=<lang> -> detail URL, one stub per record with the
 * language chosen by script at runtime. GitHub Pages is static
 * hosting with no server redirects, so each short link needs a
 * physical stub file (~0.5KB, canonical + noindex + refresh).
 * Legacy code-id and moved-section URL stubs were removed on
 * 2026-12-20; those old URLs now 404.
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

for (const { slug, target } of Object.values(merges)) {
  const destination = slugs.news[target] ?? target;
  for (const prefix of prefixes) {
    redirect(prefix + 'news/' + slug, '/' + prefix + 'news/' + destination + '/');
  }
}
for (const prefix of prefixes) {
  redirect(prefix + 'games/girlfriend-of-steel-2nd', '/' + prefix + 'manga/#angelic-days');
}

const traditional = path.join(outDir, 'zh-Hant');
for (const name of fs.readdirSync(traditional, { recursive: true })) {
  if (path.basename(name) !== 'index.html') continue;
  const relative = name.slice(0, -'index.html'.length).split(path.sep).join('/');
  const old = Object.values(merges).find(({ slug }) => relative === 'news/' + slug + '/');
  let target = '/zh-Hant/' + relative;
  if (old) target = '/zh-Hant/news/' + (slugs.news[old.target] ?? old.target) + '/';
  if (relative === 'games/girlfriend-of-steel-2nd/') target = '/zh-Hant/manga/#angelic-days';
  redirect('yue/' + relative, target);
}
let skipped = 0;

const shortlinks = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'shortlinks.json'), 'utf8'),
);
/* Only records that still exist get a stub. A merged/deleted
   record's code stays in the registry forever (codes are never
   reused) but must not emit a stub pointing at a 404. */
const liveKeys = new Set(
  Object.entries(detailRecordIds()).flatMap(([section, ids]) =>
    ids.map((id) => `${section}:${id}`),
  ),
);
let shortWritten = 0;
let stale = 0;
for (const [code, key] of Object.entries(shortlinks.codes ?? {})) {
  const movedComic = key === 'games:girlfriend-of-steel-2nd';
  const merged = key.startsWith('news:') ? merges[key.slice(5)] : null;
  if (!movedComic && !merged && !liveKeys.has(key)) { stale += 1; continue; }
  const sep = key.indexOf(':');
  const section = key.slice(0, sep);
  const id = merged?.target ?? key.slice(sep + 1);
  /* Records without a slug entry live at their raw-id URL
     (lib/slugs.ts slugFor fallback); their stub targets it. */
  const slug = slugs[section]?.[id] ?? id;
  const targetPath = movedComic ? '/manga/#angelic-days' : `/${section}/${slug}/`;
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
