#!/usr/bin/env node
/**
 * Encoding gate: fail if any scanned text file contains the Unicode
 * replacement character (U+FFFD), invalid UTF-8 bytes, or a lone
 * surrogate. These are the fingerprints of text that was truncated or
 * transcoded through the wrong encoding somewhere upstream; once they
 * reach the built HTML they are visible to every reader, so the check
 * runs on the source content and again on the build output before
 * deploy.
 *
 * Usage: node scripts/check-encoding.mjs [dir ...]
 * Defaults to the content directory. JavaScript bundles are skipped:
 * libraries legitimately embed U+FFFD as a fallback glyph, and any
 * garbled copy in our own data also surfaces in the HTML/JSON output.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPLACEMENT = '\uFFFD';
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const TEXT_EXT = /\.(html?|json|xml|txt|md|mdx|astro|tsx?|rss|csv|ya?ml|css)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', '.astro']);
const MAX_REPORTS = 50;

const roots = process.argv.slice(2);
if (roots.length === 0) roots.push('content');

const decoder = new TextDecoder('utf-8', { fatal: true });
let scanned = 0;
let problems = 0;

const report = (file, message) => {
  problems += 1;
  if (problems <= MAX_REPORTS) console.log(`FAIL ${file}: ${message}`);
};

const checkFile = async (file) => {
  scanned += 1;
  let text;
  try {
    text = decoder.decode(await fs.promises.readFile(file));
  } catch {
    report(file, 'invalid UTF-8 bytes');
    return;
  }
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const at = line.indexOf(REPLACEMENT);
    if (at !== -1) {
      const context = line.slice(Math.max(0, at - 20), at + 21).trim();
      report(file, `line ${i + 1} contains U+FFFD: …${context}…`);
    } else if (LONE_SURROGATE.test(line)) {
      report(file, `line ${i + 1} contains a lone surrogate`);
    }
  }
};

const collect = (target, files) => {
  if (!fs.existsSync(target)) {
    report(target, 'path does not exist');
    return;
  }
  if (!fs.statSync(target).isDirectory()) {
    if (TEXT_EXT.test(target)) files.push(target);
    return;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collect(path.join(target, entry.name), files);
    } else if (TEXT_EXT.test(entry.name)) {
      files.push(path.join(target, entry.name));
    }
  }
};

const files = [];
for (const root of roots) collect(root, files);
// Read with bounded concurrency: a full build output is thousands of
// small files, and serial reads dominate the check's run time.
const CONCURRENCY = 32;
for (let i = 0; i < files.length; i += CONCURRENCY) {
  await Promise.all(files.slice(i, i + CONCURRENCY).map(checkFile));
}

if (problems) {
  if (problems > MAX_REPORTS) console.log(`…and ${problems - MAX_REPORTS} more`);
  console.error(`check-encoding: ${problems} problem(s) in ${scanned} file(s) scanned`);
  process.exit(1);
}
console.log(`check-encoding: ok (${scanned} file(s) scanned)`);
