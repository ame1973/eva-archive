import { staticLinks, verifyReachability } from './navigation.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import worker from '../scripts/card-worker.mjs';
import { compactClasses } from '../lib/class-names.ts';

const articleBody = new RegExp(`<div class="${compactClasses('newsbody newsfull articlebody')}"><span>(.*?)</span></div>`, 's');
const titleLink = new RegExp(`<a\\b[^>]*class="?${compactClasses('cardtitlelink')}"?[^>]*>`, 'g');
const detailBack = new RegExp(`<p class=${compactClasses('detailback')}><a [^>]*href=([^ >]+)`);
const site = 'https://eva.huanxiang.io';
const dataBase = process.env.DATA_BASE;
const cards = new Set();
const titles = new Set();
const pages = new Map();
let duplicates = 0;

// Report editorial overlap without rejecting legitimate shared announcements.
// Hash paragraphs only, excluding galleries, navigation and source labels.
const coverage = new Map();
function trackCoverage(main, route, lang) {
  const section = route.match(/\/(news|collab)\/[^/]+\/$/)?.[1];
  if (!section) return;
  const body = main.match(articleBody)?.[1];
  if (!body) return;
  const paragraphs = [...body.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)]
    .map(([, text]) => text.replace(/<[^>]*>|\s/g, '')).join('');
  if (!paragraphs.trim()) return;
  const key = lang + ':' + createHash('sha256').update(paragraphs).digest('hex');
  const pair = coverage.get(key) ?? {};
  pair[section] = route;
  coverage.set(key, pair);
}

export function inspectPage(file, route, lang) {
  const html = fs.readFileSync(file, 'utf8');
  const head = html.split('</head>', 1)[0];
  if (/content=["']?noindex\b/.test(head)) return;
  assert(head.includes('rel=canonical'), route);
  const canonical = head.match(/rel=canonical href=([^ >]+)/)?.[1];
  if (route.endsWith('/news/1/')) {
    assert.equal(canonical, site + route.replace(/1\/$/, ''));
    return;
  }
  assert.equal(canonical, site + route, route);
  const alternates = new Map([...head.matchAll(/hreflang=([^ >]+) href=([^ >]+)/g)]
    .map(([, locale, url]) => [locale, url]));
  assert.equal(alternates.get(lang), canonical, route);
  assert(!alternates.has('yue'), route + ' must not declare a yue hreflang');
  assert.equal(alternates.get('x-default'), alternates.get('en'), route);
  pages.set(canonical, { lang, alternates, links: staticLinks(html, route) });
  const main = html.match(/<main\b[^>]*>(.*?)<\/main>/s)?.[1] ?? '';
  trackCoverage(main, route, lang);
  for (const [, open, close] of main.matchAll(/<h([1-6])\b[^>]*>.*?<\/h([1-6])>/gs)) {
    assert.equal(open, close, route + ' mismatched heading');
  }
  for (const [image] of main.matchAll(/<img\b[^>]+>/g)) {
    assert(/\salt=/.test(image) && /\swidth=[1-9]\d*/.test(image) &&
      /\sheight=[1-9]\d*/.test(image), route + ' image metadata: ' + image);
    const candidates = image.match(/srcset="([^"]+)"/)?.[1];
    if (candidates) {
      for (const candidate of candidates.split(', ')) {
        assert(/\s[1-9]\d*w$/.test(candidate), route + ' invalid source: ' + candidate);
      }
    }
  }
  const title = head.match(/<title>(.+?)<\/title>/)?.[1];
  assert(title && !/\bsc\d+\.src\b/.test(title), route);
  const key = lang + '/' + title;
  if (titles.has(key)) duplicates++;
  if (route.includes('/collab/')) assert(!titles.has(key), route + ' duplicate collab title');
  titles.add(key);
  const graphs = [...head.matchAll(/<script type=application\/ld\+json>(.*?)<\/script>/gs)]
    .map(([, text]) => JSON.parse(text)).flatMap(node => node['@graph'] ?? [node]);
  const items = graphs.find(node => node['@type'] === 'ItemList')?.itemListElement;
  if (items) {
    const links = pages.get(canonical).links;
    for (const item of items) {
      assert(links.has(new URL(item.url).pathname), route + ' missing ItemList link ' + item.url);
    }
    if (/\/collab\/$/.test(route)) {
      const cards = [...main.matchAll(titleLink)];
      const paths = cards.map(([tag]) => tag.match(/href="?([^" >]+)/)[1]);
      assert.deepEqual(items.map(item => new URL(item.url).pathname), paths, route);
    }
  }
  const page = graphs.find(node => ['CollectionPage', 'WebPage'].includes(node['@type']));
  assert(page?.name && page.inLanguage === lang, route);
  const crumb = page.breadcrumb?.itemListElement ?? graphs.find(node =>
    node['@type'] === 'BreadcrumbList')?.itemListElement;
  if (crumb) assert(crumb.length >= 2, route);
  const back = html.match(detailBack)?.[1];
  if (back) {
    assert.equal(crumb[0].item, site + back, route + ' breadcrumb');
    const shell = html.match(/<script src=\/shell\/[^>]+ data-view=([^ >]+)/)?.[1];
    assert.equal(shell, back.split('/').at(-2), route + ' navigation');
  }
  if (/\/news\/\d+\/$/.test(route) || /\/collab\/(?!year\/)[^/]+\/\d+\/$/.test(route)) {
    assert.equal(page['@type'], 'CollectionPage', route);
    assert.equal(page.url, canonical, route);
    assert(page.description && page.name.includes(' · '), route);
  }
  if (/\/collab\/year\/[^/]+\/$/.test(route)) {
    assert.equal(page['@type'], 'CollectionPage', route);
    assert.equal(page.url, canonical, route);
    assert(page.description && /Evangelion|エヴァンゲリオン|에반게리온/.test(page.name), route);
  }
  const image = head.match(/property=og:image content=([^ >]+)/)?.[1];
  assert(image && head.includes('property=og:image:alt '), route);
  const id = image.match(/\/og\/([a-f0-9]{16})\.jpg$/)?.[1];
  if (id) {
    assert.equal(image, (dataBase || site) + '/og/' + id + '.jpg', route);
    cards.add(id);
  }
}

function verifyMergedNews(root, langs) {
  const merges = JSON.parse(fs.readFileSync('data/news-merges.json', 'utf8'));
  const { news } = JSON.parse(fs.readFileSync('data/slugs.json', 'utf8'));
  const { codes } = JSON.parse(fs.readFileSync('data/shortlinks.json', 'utf8'));
  const byKey = new Map(Object.entries(codes).map(([code, key]) => [key, code]));
  function check(from, to) {
    const html = fs.readFileSync(path.join(root, from, 'index.html'), 'utf8');
    assert(html.includes('content="0;url=' + to + '"'), from);
    assert(html.includes('href="' + site + to + '"'), from);
    assert(pages.has(site + to), to);
  }
  for (const [id, { slug, target }] of Object.entries(merges)) {
    const dest = '/news/' + (news[target] ?? target) + '/';
    for (const lang of langs) {
      const prefix = lang === 'en' ? '' : '/' + lang;
      check(prefix + '/news/' + slug, prefix + dest);
    }
    const code = byKey.get('news:' + id);
    assert(code, id);
    check('/s/' + code, dest);
  }
}

export async function verifyPages(root, langs) {
  assert(coverage.size > 0, 'missing article bodies in SEO coverage');
  const overlaps = [...coverage.values()].filter(pair => pair.news && pair.collab);
  console.log('Matching news and collaboration bodies:', overlaps.length);
  for (const pair of overlaps.slice(0, 20)) console.log(pair.news, pair.collab);
  verifyReachability(pages, langs, site);
  verifyMergedNews(root, langs);
  for (const [url, { lang, alternates }] of pages) {
    for (const locale of langs) {
      const other = pages.get(alternates.get(locale));
      assert.equal(other?.lang, locale, url);
      assert.equal(other.alternates.get(lang), url, url);
    }
  }
  assert(pages.size > 0 && duplicates / pages.size < 0.005, duplicates + ' duplicate titles');
  console.log('SEO', pages.size, 'canonical pages,', duplicates, 'repeated titles,', cards.size, 'share cards');
  const [sample] = cards;
  assert(sample, 'missing generated share cards');
  if (!dataBase) {
    const files = new Set(fs.readdirSync(path.join(root, 'og')));
    for (const id of cards) assert(files.has(id + '.jpg'), id);
    const metadata = await sharp(path.join(root, 'og', sample + '.jpg')).metadata();
    assert.deepEqual([metadata.width, metadata.height], [1200, 630]);
    return;
  }
  const dir = path.join(root, 'data/cards');
  for (const name of fs.readdirSync(dir)) {
    const bytes = fs.readFileSync(path.join(dir, name));
    assert(bytes.length < 25 * 1024 * 1024, name);
    let offset = 0;
    while (offset < bytes.length) {
      const id = bytes.toString('ascii', offset, offset + 16);
      assert(name.startsWith(id.slice(0, 2)) && cards.delete(id), id);
      offset += 20 + bytes.readUInt32BE(offset + 16);
    }
    assert.equal(offset, bytes.length, name);
  }
  assert.equal(cards.size, 0);
  const env = { ASSETS: { fetch(url) {
    const file = path.join(dir, path.basename(url.pathname));
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response(null, { status: 404 });
  } } };
  const url = dataBase + '/og/' + sample + '.jpg';
  const card = await worker.fetch(new Request(url), env);
  assert.equal(card.headers.get('content-type'), 'image/jpeg');
  const meta = await sharp(Buffer.from(await card.arrayBuffer())).metadata();
  assert.deepEqual([meta.width, meta.height], [1200, 630]);
  const head = await worker.fetch(new Request(url, { method: 'HEAD' }), env);
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  const missing = await worker.fetch(new Request(url.replace(sample, sample.slice(0, 2) + '0'.repeat(14))), env);
  assert.equal(missing.status, 404);
}
