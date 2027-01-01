#!/usr/bin/env node
/**
 * Maintain data/shortlinks.json, the permanent registry of
 * share-QR short-link codes (/s/<code>?l=<lang>).
 *
 * Codes are a deterministic hash of "section:record-id" — the
 * same algorithm as lib/shortlinks.ts, which the browser uses
 * when drawing the QR code, so no lookup table ships to visitors.
 * This script runs in the `generate` pipeline: existing registry
 * entries are preserved verbatim (codes are never reused or
 * changed, even if a record is later removed), new records get
 * their hash code, and a hash collision with an already-issued
 * code is resolved with a salted code recorded in
 * lib/shortlink-exceptions.json (the small file the browser
 * imports). validate-data.mjs checks the registry is complete
 * and consistent, so a new record cannot deploy with a QR code
 * that has no redirect stub.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeChanged } from './generated-files.mjs';
import { detailRecordIds } from './detail-records.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const registryPath = path.join(root, 'data', 'shortlinks.json');
const exceptionsPath = path.join(root, 'lib', 'shortlink-exceptions.json');

/* Keep in sync with lib/shortlinks.ts. */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export function shortCode(section, id, salt = 0) {
  const key = `${section}:${id}`;
  const n = cyrb53(salt ? `${key}#${salt}` : key) % 36 ** 6;
  return n.toString(36).padStart(6, '0');
}

function main() {
  /* Enumerate the real detail records, not data/slugs.json:
     records without a slug entry still render at their raw-id
     URL and their share QR must resolve too. */
  const records = detailRecordIds();
  const registry = fs.existsSync(registryPath)
    ? JSON.parse(fs.readFileSync(registryPath, 'utf8'))
    : { codes: {}, exceptions: {} };
  registry.codes ??= {};
  registry.exceptions ??= {};
  const byKey = new Map(Object.entries(registry.codes).map(([code, key]) => [key, code]));
  let added = 0;
  for (const [section, ids] of Object.entries(records)) {
    for (const id of ids) {
      const key = `${section}:${id}`;
      if (byKey.has(key)) continue;
      let salt = 0;
      let code = shortCode(section, id);
      while (registry.codes[code] && registry.codes[code] !== key) {
        salt += 1;
        code = shortCode(section, id, salt);
      }
      registry.codes[code] = key;
      if (salt) registry.exceptions[key] = code;
      byKey.set(key, code);
      added += 1;
    }
  }
  const sorted = Object.fromEntries(Object.entries(registry.codes).sort(([a], [b]) => a.localeCompare(b)));
  writeChanged(registryPath, JSON.stringify({ codes: sorted, exceptions: registry.exceptions }, null, 1) + '\n', true);
  writeChanged(exceptionsPath, JSON.stringify(registry.exceptions) + '\n', true);
  console.log(`shortlinks: ${Object.keys(sorted).length} codes (${added} new, ${Object.keys(registry.exceptions).length} exceptions)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
