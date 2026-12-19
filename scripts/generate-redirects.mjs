#!/usr/bin/env node
/**
 * Write tiny static redirect stubs into out/ after `next build`:
 *
 *   - old code-id detail URLs (/news/eva-12345/) -> slug URLs
 *   - moved collaboration URLs (/impact/<id|slug>/) -> /collab/<slug>/
 *   - share-QR short links (/s/<code>?l=<lang>) -> detail URLs
 *     (one stub per record, language chosen by script at runtime
 *     instead of eight per-language stubs)
 *
 * in every language. These used to be Next routes, which meant
 * ~35k extra statically generated pages (half the build), each
 * shipping the full site shell (~76KB per stub directory). A stub
 * only needs a canonical, noindex and a meta refresh, so it is
 * written directly here (~0.5KB) and the Next routes generate
 * only real detail pages. Existing files are never overwritten,
 * so a stub can never shadow a real page on an id/slug collision.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* Output directory: Next export (out/, default) or Astro (dist/). */
const outDir = path.join(root, process.argv[2] ?? 'out');
if (!fs.existsSync(outDir)) {
  console.error(`generate-redirects: ${process.argv[2] ?? 'out'}/ missing, run the build first`);
  process.exit(1);
}

const slugs = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'slugs.json'), 'utf8'),
);
const PREFIXES = ['', 'zh-Hant', 'yue', 'zh-Hans', 'ja', 'ko', 'es', 'fr'];

function stubHtml(target) {
  /* ~38k stubs: a zero-second meta refresh is the redirect
     search engines follow (treated as permanent), so no script
     and no duplicate canonical; short anchor label. ASCII-only,
     so no charset declaration. */
  return (
    '<!DOCTYPE html><html><head><title>EVA Archive</title>' +
    '<meta name=robots content="noindex,follow">' +
    `<meta http-equiv=refresh content="0;url=${target}">` +
    `</head><body><a href="${target}">EVA Archive</a></body></html>\n`
  );
}

let written = 0;
let skipped = 0;
function writeStub(prefix, section, id, targetPath) {
  const target = prefix ? `/${prefix}${targetPath}` : targetPath;
  const dir = path.join(outDir, prefix, section, id);
  const file = path.join(dir, 'index.html');
  if (fs.existsSync(file)) {
    skipped += 1;
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, stubHtml(target));
  written += 1;
}

for (const [section, items] of Object.entries(slugs)) {
  for (const [id, slug] of Object.entries(items)) {
    if (typeof slug !== 'string' || id === slug) continue;
    for (const prefix of PREFIXES) {
      writeStub(prefix, section, id, `/${section}/${slug}/`);
    }
  }
}
/* Collaboration cards that used to live under /impact/. */
for (const [id, slug] of Object.entries(slugs.collab ?? {})) {
  if (typeof slug !== 'string') continue;
  for (const prefix of PREFIXES) {
    writeStub(prefix, 'impact', slug, `/collab/${slug}/`);
    if (id !== slug) writeStub(prefix, 'impact', id, `/collab/${slug}/`);
  }
}

/* Short links: code -> "section:id" from the permanent registry
   (data/shortlinks.json, maintained by generate-shortlinks.mjs).
   The stub script maps ?l= (t/y/s/e/j/k/es/fr) to the language
   prefix, falling back to the reader's stored language, then
   English; the meta refresh is the no-JS fallback to English.
   A registry entry whose record no longer exists keeps its code
   reserved but gets no stub (its QR lands on the 404 dossier). */
const shortlinks = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'shortlinks.json'), 'utf8'),
);
let shortWritten = 0;
for (const [code, key] of Object.entries(shortlinks.codes ?? {})) {
  const sep = key.indexOf(':');
  const section = key.slice(0, sep);
  const id = key.slice(sep + 1);
  const slug = slugs[section]?.[id];
  if (typeof slug !== 'string') continue;
  const targetPath = `/${section}/${slug}/`;
  const dir = path.join(outDir, 's', code);
  const file = path.join(dir, 'index.html');
  if (fs.existsSync(file)) { skipped += 1; continue; }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file,
    '<!DOCTYPE html><html><head><title>EVA Archive</title>' +
    '<meta name=robots content="noindex,follow">' +
    `<link rel=canonical href="https://eva.huanxiang.io${targetPath}">` +
    '<script>(function(){var m={t:"zh-Hant",y:"yue",s:"zh-Hans",e:"",j:"ja",k:"ko",es:"es",fr:"fr"};' +
    'var l=new URLSearchParams(location.search).get("l");var p;' +
    /* An explicit ?l= wins and is remembered — otherwise the
       landing page's preference init would bounce ?l=e (English,
       unprefixed) back to the stored language. */
    'if(l!==null&&Object.prototype.hasOwnProperty.call(m,l)){p=m[l];' +
    'try{localStorage.setItem("eva-lang",p||"en")}catch(e){}}' +
    'else{var v=null;try{v=localStorage.getItem("eva-lang")}catch(e){}' +
    'p=v&&v!=="en"&&Object.values(m).includes(v)?v:""}' +
    `location.replace((p?"/"+p:"")+"${targetPath}")})()</script>` +
    `<meta http-equiv=refresh content="0;url=${targetPath}">` +
    `</head><body><a href="${targetPath}">EVA Archive</a></body></html>\n`);
  shortWritten += 1;
}

console.log(`redirect stubs: ${written} written, ${skipped} skipped (existing), ${shortWritten} short links`);
