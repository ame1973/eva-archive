/* Next.js static export emits the generateSitemaps() shards as
   out/sitemap/<id>.xml but no index at out/sitemap.xml, which is
   where robots.txt points. Generate that index after `next build`
   from whatever shards were actually emitted. */
import { readdirSync, statSync, writeFileSync } from 'node:fs';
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

const entries = shards.map((name) => {
  const lastmod = statSync(join(shardDir, name)).mtime.toISOString();
  return [
    '  <sitemap>',
    `    <loc>${SITE_URL}/sitemap/${name}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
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
