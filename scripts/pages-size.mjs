// Attribute published bytes to the routes that own them. The Pages
// workflow measures the exact tar size independently with GNU tar.
import fs from 'node:fs';
import path from 'node:path';
import { COLLAB_CATEGORIES as categories, LANGS, SITE_URL } from '../lib/config.ts';

const root = process.argv[2] ?? 'dist';
const canonical = new Set();
const sitemap = path.join(root, 'sitemap');
for (const name of fs.readdirSync(sitemap)) {
  if (!name.endsWith('.xml')) continue;
  const xml = fs.readFileSync(path.join(sitemap, name), 'utf8');
  for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    canonical.add(url.slice(SITE_URL.length));
  }
}

function category(file) {
  if (!file.endsWith('.html')) {
    return /\.(webp|png|jpe?g|svg|ico|gif|avif)$/i.test(file) ? 'Images' : 'Other assets';
  }
  const route = '/' + file.replace(/index\.html$/, '');
  const parts = route.split('/').filter(Boolean);
  if (LANGS.includes(parts[0])) parts.shift();
  const [section, slug] = parts;
  if (!canonical.has(route)) {
    if (section === 's' || fs.readFileSync(path.join(root, file), 'utf8').includes('data-redirect')) {
      return 'Redirects';
    }
    return 'Other HTML';
  }
  if (section === 'news') return !slug || /^\d+$/.test(slug) ? 'Listings' : 'News details';
  if (section === 'collab') {
    return !slug || slug === 'year' || slug === 'partners' || categories.includes(slug)
      ? 'Listings'
      : 'Collaboration details';
  }
  if (slug && ['episodes', 'rebuild'].includes(section)) return 'Episode and film guides';
  return 'Other HTML';
}

const totals = new Map();
let raw = 0;
let blocks = 0;
function visit(relative = '') {
  const directory = path.join(root, relative);
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    if (item.name.startsWith('.') || (!relative && ['data', 'og'].includes(item.name))) continue;
    const file = relative ? relative + '/' + item.name : item.name;
    const directoryEntry = item.isDirectory();
    const size = directoryEntry ? 0 : fs.statSync(path.join(root, file)).size;
    // GNU tar stores long names in a separate header and payload.
    const length = Buffer.byteLength('./' + file) + Number(directoryEntry);
    blocks += 1 + Math.ceil(size / 512);
    if (length > 100) blocks += 1 + Math.ceil((length + 1) / 512);
    if (directoryEntry) {
      visit(file);
      continue;
    }
    const group = category(file);
    const count = totals.get(group) ?? { files: 0, bytes: 0 };
    count.files++;
    count.bytes += size;
    raw += size;
    totals.set(group, count);
  }
}
visit();
const archive = Math.ceil((blocks + 3) / 20) * 10240; // root directory and two end blocks
for (const [group, { files, bytes }] of [...totals].sort((a, b) => b[1].bytes - a[1].bytes)) {
  console.log(`| ${group} | ${files} | ${(bytes / 1e6).toFixed(2)} MB |`);
}
const tar = Number(process.argv[3]) || archive;
console.log(`| Tar overhead${process.argv[3] ? '' : ' (estimate)'} | — | ${((tar - raw) / 1e6).toFixed(2)} MB |`);
console.log(`| Total${process.argv[3] ? '' : ' (estimate)'} | — | ${(tar / 1e6).toFixed(2)} MB |`);
