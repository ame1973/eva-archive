/* Static export emits the sitemap shards as <out>/sitemap/<id>.xml
   but no index at <out>/sitemap.xml, which is where robots.txt
   points. Generate that index after the build from whatever shards
   were actually emitted. Each shard's index lastmod is the newest
   <lastmod> inside the shard itself (a content date), never the
   shard file's mtime: build time would claim every shard changed
   on every deploy. A shard with no lastmod gets none in the index
   either, rather than a fabricated date. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SITE_URL = 'https://eva.huanxiang.io';
/* Output directory: Next export (out/, default) or Astro (dist/). */
const outDir = process.argv[2] ?? 'out';
const shardDir = join(process.cwd(), outDir, 'sitemap');
const indexPath = join(process.cwd(), outDir, 'sitemap.xml');

const order = (name) =>
  name === 'views.xml' ? 0 : name === 'content.xml' ? 1 : 2;

const shards = readdirSync(shardDir)
  .filter((name) => name.endsWith('.xml'))
  .sort((a, b) => order(a) - order(b) || a.localeCompare(b));

if (shards.length === 0) {
  throw new Error(`No sitemap shards found in ${shardDir}`);
}

/* Newest valid <lastmod> value in a shard, kept in its original
   form (shards emit date-only YYYY-MM-DD). Unparseable values are
   ignored; returns null when the shard carries no lastmod. */
function newestLastmod(name) {
  const xml = readFileSync(join(shardDir, name), 'utf8');
  let best = null;
  let bestTime = -Infinity;
  for (const [, value] of xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
    const time = Date.parse(value.trim());
    if (!Number.isNaN(time) && time > bestTime) {
      best = value.trim();
      bestTime = time;
    }
  }
  return best;
}

const entries = shards.map((name) => {
  const lastmod = newestLastmod(name);
  return [
    '  <sitemap>',
    `    <loc>${SITE_URL}/sitemap/${name}</loc>`,
    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
    '  </sitemap>',
  ].join('\n');
});

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...entries,
  '</sitemapindex>',
  '',
].join('\n');

writeFileSync(indexPath, xml);
console.log(`sitemap index: ${shards.length} shards -> ${outDir}/sitemap.xml`);
