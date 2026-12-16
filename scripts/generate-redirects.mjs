#!/usr/bin/env node
/**
 * Write tiny static redirect stubs into out/ after `next build`:
 *
 *   - old code-id detail URLs (/news/eva-12345/) -> slug URLs
 *   - moved collaboration URLs (/impact/<id|slug>/) -> /collab/<slug>/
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
const ORIGIN = 'https://eva.huanxiang.io';

function stubHtml(target) {
  /* ~38k stubs: the target URL is carried once by the canonical
     and once by the refresh; no script (meta refresh works
     without JS and is the redirect search engines follow) and a
     short anchor label. ASCII-only, so no charset declaration. */
  return (
    '<!DOCTYPE html><html><head><title>EVA Archive</title>' +
    `<link rel=canonical href="${ORIGIN}${target}">` +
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
    if (id === slug) continue;
    for (const prefix of PREFIXES) {
      writeStub(prefix, section, id, `/${section}/${slug}/`);
    }
  }
}
/* Collaboration cards that used to live under /impact/. */
for (const [id, slug] of Object.entries(slugs.collab ?? {})) {
  for (const prefix of PREFIXES) {
    writeStub(prefix, 'impact', slug, `/collab/${slug}/`);
    if (id !== slug) writeStub(prefix, 'impact', id, `/collab/${slug}/`);
  }
}

console.log(`redirect stubs: ${written} written, ${skipped} skipped (existing)`);
