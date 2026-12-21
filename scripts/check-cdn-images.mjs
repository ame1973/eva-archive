#!/usr/bin/env node
// CDN image deployment gate (DATA.md ch.5). Before any commit/push whose
// records reference new CDN images, every new image's 480 + 1600 derivative
// URL must return HTTP 200 from its shard. A record pointing at an
// undeployed shard is a live 404 (2026-12-19 batch 19 incident: 208 images
// referenced before deployment).
// Usage:
//   node scripts/check-cdn-images.mjs img-<32hex> [img-...]
//   node scripts/check-cdn-images.mjs --changed [git-ref]   (default HEAD;
//     image IDs added in data/ diff vs ref; before push use origin/main)
// Exit 1 if any URL is not 200.
import { execFileSync } from 'node:child_process';
const CODENAMES = {0:'adam',1:'lilith',2:'sachiel',3:'shamshel',4:'ramiel',5:'gaghiel',6:'israfel',7:'sandalphon',8:'matarael',9:'sahaquiel',a:'iruel',b:'leliel',c:'bardiel',d:'zeruel',e:'arael',f:'armisael'};
const args = process.argv.slice(2);
let ids = [];
if (args[0] === '--changed') {
  const ref = args[1] || 'HEAD';
  const diff = execFileSync('git', ['diff', ref, '--', 'data/', 'content/'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const before = new Set();
  const added = new Set();
  for (const line of diff.split('\n')) {
    const m = line.matchAll(/img-([0-9a-f]{32})/g);
    for (const x of m) {
      if (line.startsWith('-') && !line.startsWith('---')) before.add(x[1]);
      else if (line.startsWith('+') && !line.startsWith('+++')) added.add(x[1]);
    }
  }
  ids = [...added].filter(id => !before.has(id));
} else {
  ids = args.map(a => a.replace(/^img-/, ''));
}
ids = [...new Set(ids)].filter(id => /^[0-9a-f]{32}$/.test(id));
if (!ids.length) { console.log('cdn image gate: no new image IDs to check'); process.exit(0); }
let failures = [];
const queue = [];
for (const id of ids) for (const size of [480, 1600]) queue.push([id, size]);
async function worker() {
  while (queue.length) {
    const [id, size] = queue.shift();
    const url = `https://${CODENAMES[id[0]]}.cdn.huanxiang.io/eva/v1/${size}/img-${id}.webp`;
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (res.status !== 200) failures.push(`${url} -> ${res.status}`);
    } catch (e) { failures.push(`${url} -> ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: 16 }, worker));
for (const f of failures.slice(0, 50)) console.log('FAIL', f);
if (failures.length > 50) console.log(`... and ${failures.length - 50} more`);
console.log(`cdn image gate: ${ids.length} images, ${ids.length * 2} URLs, ${failures.length} failures`);
process.exit(failures.length ? 1 : 0);
