#!/usr/bin/env node
/**
 * Write share-QR short-link stubs into dist/ after the build:
 * /s/<code>?l=<lang> -> detail URL, one stub per record with the
 * language chosen by script at runtime. GitHub Pages is static
 * hosting with no server redirects, so each short link needs a
 * physical stub file (~0.5KB, canonical + noindex + refresh).
 * Legacy code-id and moved-section URL stubs were removed on
 * 2026-12-20; those old URLs now 404. The one exception is
 * data/slug-redirects.json: records that were live at a raw-id
 * URL before their slug was backfilled (2026-12-22) keep a
 * stub per locale from the old raw-id URL to the slug URL.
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
  if (!movedComic && !liveKeys.has(key)) { stale += 1; continue; }
  const sep = key.indexOf(':');
  const section = key.slice(0, sep);
  const id = key.slice(sep + 1);
  /* Every record has a slug entry (validate-data gate); the
     raw-id fallback only guards a registry edited by hand. */
  const slug = slugs[section]?.[id] ?? id;
  const targetPath = movedComic ? '/manga/#angelic-days' : `/${section}/${slug}/`;
  const dir = path.join(outDir, 's', code);
  const file = path.join(dir, 'index.html');
  if (fs.existsSync(file)) { skipped += 1; continue; }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file,
    '<!DOCTYPE html><html><head><title>EVA Archive</title>' +
    '<meta name=robots content="noindex,follow">' +
    `<link rel=canonical href="https://eva.huanxiang.io${targetPath}">` +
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

/* Raw-id -> slug stubs for records whose slug arrived after the
   raw-id URL was already live (data/slug-redirects.json, frozen
   registry: section -> {old id: slug}). One stub per rendered
   locale, English unprefixed. A registry entry whose record is
   gone, or whose target no longer matches slugs.json, is a
   validate-data error — here it is skipped with a warning so a
   stale entry can never stub over a real page. */
const slugRedirects = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'slug-redirects.json'), 'utf8'),
);
const LOCALE_PREFIXES = ['', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'es', 'fr'];
let legacyWritten = 0;
let legacySkipped = 0;
for (const [section, map] of Object.entries(slugRedirects)) {
  for (const [oldId, slug] of Object.entries(map)) {
    if (!liveKeys.has(`${section}:${oldId}`) || slugs[section]?.[oldId] !== slug) {
      console.error(`generate-redirects: stale slug-redirect ${section}/${oldId} -> ${slug}, skipped`);
      legacySkipped += 1;
      continue;
    }
    for (const locale of LOCALE_PREFIXES) {
      const prefix = locale ? `/${locale}` : '';
      const targetPath = `${prefix}/${section}/${slug}/`;
      const dir = path.join(outDir, ...(locale ? [locale] : []), section, oldId);
      const file = path.join(dir, 'index.html');
      const stub =
        '<!DOCTYPE html><html><head><title>EVA Archive</title>' +
        '<meta name=robots content="noindex,follow">' +
        `<link rel=canonical href="https://eva.huanxiang.io${targetPath}">` +
        `<script>location.replace("${targetPath}"+location.search+location.hash)</script>` +
        `<meta http-equiv=refresh content="0;url=${targetPath}">` +
        `</head><body><a href="${targetPath}">EVA Archive</a></body></html>\n`;
      if (fs.existsSync(file)) {
        if (fs.readFileSync(file, 'utf8') === stub) { legacySkipped += 1; continue; }
        console.error(`generate-redirects: ${file} already exists and is not this stub — old id collides with a real page`);
        process.exit(1);
      }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, stub);
      legacyWritten += 1;
    }
  }
}
console.log(`slug-redirect stubs: ${legacyWritten} written, ${legacySkipped} skipped`);
