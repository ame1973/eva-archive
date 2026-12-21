#!/usr/bin/env node
/**
 * Internal-link integrity gate over the built site.
 *
 * Scans every HTML file in dist/ for <a>/<link> hrefs, resolves
 * site-internal ones (absolute paths, relative paths, and absolute
 * https://eva.huanxiang.io URLs) against the actual files in
 * dist/, and fails when any target does not exist. Directory
 * index pages, short-link stubs and static assets are all real
 * files in dist/, so they are covered by the same file set.
 * Query strings and anchors are stripped before the check;
 * external, mailto:/tel:/data: and pure-anchor hrefs are skipped.
 *
 * Why this exists: removing the legacy id redirect stubs
 * (2026-12-20) left ~3,000 in-body links pointing at old id URLs
 * that 404, and no existing test or Lighthouse run saw them.
 * Render-time href resolution (lib/slugs.ts resolveInternalPath,
 * wired in lib/localize.ts) is the fix; this gate is what stops
 * the class from coming back.
 *
 * Usage: node scripts/check-internal-links.mjs [distDir]
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2] ?? 'dist';
import { SITE_URL as SITE_ORIGIN } from '../lib/config.ts';

if (!fs.existsSync(DIST)) {
  console.error(`check-internal-links: ${DIST} does not exist`);
  process.exit(2);
}

/* Every file in dist as a URL path, plus the directory form of
   each index.html (with and without the trailing slash). */
const targets = new Set();
const htmlFiles = [];
const walk = (dir, rel) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walk(path.join(dir, entry.name), childRel);
    } else {
      targets.add(`/${childRel}`);
      if (entry.name === 'index.html') {
        const dirPath = rel ? `/${rel}` : '';
        targets.add(`${dirPath}/`);
        if (dirPath) targets.add(dirPath);
        htmlFiles.push(childRel);
      } else if (entry.name.endsWith('.html')) {
        htmlFiles.push(childRel);
      }
    }
  }
};
walk(DIST, '');

const exists = (urlPath) =>
  targets.has(urlPath) ||
  targets.has(`${urlPath}/`) ||
  targets.has(`${urlPath}index.html`) ||
  targets.has(`${urlPath}/index.html`);

/* Page URL directory for resolving relative hrefs:
   news/<slug>/index.html -> /news/<slug>/, 404.html -> /. */
const pageDir = (rel) => {
  const dir = path.posix.dirname(rel);
  return dir === '.' ? '/' : `/${dir}/`;
};

const tagRe = /<(?:a|link)\b[^>]*>/gi;
const hrefRe = /\bhref=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

let checked = 0;
const broken = [];
for (const rel of htmlFiles) {
  const html = fs.readFileSync(path.join(DIST, rel), 'utf8');
  const base = pageDir(rel);
  for (const tag of html.matchAll(tagRe)) {
    const m = tag[0].match(hrefRe);
    if (!m) continue;
    let href = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (
      !href ||
      /* JS template fragments inside inline scripts (e.g.
         href="' + prefix + '/") are not rendered hrefs. */
      /[\s'"<>]/.test(href) ||
      href.startsWith('#') ||
      href.startsWith('//') ||
      /^(?:mailto|tel|data|javascript):/i.test(href)
    ) {
      continue;
    }
    if (href.startsWith(`${SITE_ORIGIN}/`) || href === SITE_ORIGIN) {
      href = href.slice(SITE_ORIGIN.length) || '/';
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      continue; // external
    }
    const clean = href.split(/[?#]/)[0];
    if (!clean) continue;
    let urlPath;
    try {
      urlPath = decodeURIComponent(
        clean.startsWith('/')
          ? clean
          : new URL(clean, `https://x${base}`).pathname,
      );
    } catch {
      urlPath = clean;
    }
    checked++;
    if (!exists(urlPath)) broken.push({ page: base, href, urlPath });
  }
}

const unique = new Set(broken.map((b) => b.urlPath));
console.log(
  `check-internal-links: ${htmlFiles.length} HTML files, ` +
    `${checked} internal hrefs checked, ` +
    `${broken.length} broken (${unique.size} unique targets)`,
);
if (broken.length > 0) {
  const byTarget = new Map();
  for (const b of broken) {
    if (!byTarget.has(b.urlPath)) byTarget.set(b.urlPath, b);
  }
  for (const b of [...byTarget.values()].slice(0, 100)) {
    console.error(`  broken: ${b.href} (from ${b.page})`);
  }
  if (byTarget.size > 100) {
    console.error(`  ... and ${byTarget.size - 100} more unique targets`);
  }
  process.exit(1);
}
