import fs from 'node:fs';
import path from 'node:path';
import type { LocalizedText } from './i18n';
import newsSearchIdx from '../data/news-search-idx.json';

/**
 * Latest-news records. Adding news = add a record to
 * data/news-data/YYYY-MM.json (create the file for a new month);
 * cards, pagination counts and the nw.r.* dictionary strings are all
 * derived here at build time. No other code changes — same contract as
 * the original scripts/generate-news.py, which this replaces.
 * Server-only (reads the filesystem); never import from client code.
 */
export interface NewsRecord {
  id: string;
  date: string;
  category: string;
  regions: string[];
  search: string;
  image: string | null;
  link: string;
  source: string;
  i18n: {
    date: LocalizedText;
    t: LocalizedText;
    d: LocalizedText;
    [key: string]: LocalizedText;
  };
}

const CATKEY: Record<string, string> = {
  new: 'nw.cNew',
  stream: 'nw.cStream',
  event: 'nw.cEvent',
  food: 'nw.cFood',
  live: 'nw.cLive',
  goods: 'nw.cGoods',
  official: 'nw.cOfficial',
};
const REGKEY: Record<string, string> = {
  jp: 'nw.rJp',
  cn: 'nw.rCn',
  hk: 'nw.rHk',
  tw: 'nw.rTw',
  kr: 'nw.rKr',
  sg: 'nw.rSg',
  global: 'nw.rGlobal',
};

function loadNews(): NewsRecord[] {
  const dir = path.join(process.cwd(), 'data', 'news-data');
  if (!fs.existsSync(dir)) return [];
  const records: NewsRecord[] = [];
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(path.join(dir, file), 'utf8'),
    );
    if (!Array.isArray(parsed)) {
      throw new Error(`data/news-data/${file} must contain an array of records`);
    }
    records.push(...(parsed as NewsRecord[]));
  }
  // Same order as the original generator: (date, id) descending.
  return records.sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
  );
}

const news: NewsRecord[] = loadNews();
export default news;

export const NEWS_PER_PAGE = 10;
export const NEWS_PAGES = Math.max(1, Math.ceil(news.length / NEWS_PER_PAGE));

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/** Card markup identical to scripts/generate-news.py card() in the
 *  original site, except asset URLs are root-absolute and the card
 *  carries its search-index position. */
export function newsCardHtml(r: NewsRecord): string {
  const rid = r.id;
  const en = (suf: string): string => (r.i18n[suf] ?? ['', '', '', ''])[3];
  const idx = (newsSearchIdx as Record<string, number>)[rid];
  const out: string[] = [
    `      <article class="card newscard" data-news-id="${esc(rid)}" data-newscat="${esc(r.category)}" data-region="${esc(r.regions.join(' '))}" data-search="${esc(r.search)}"${idx != null ? ` data-search-idx="${idx}"` : ''}>`,
  ];
  if (r.image) {
    const src = r.image.startsWith('assets/') ? '/' + r.image : r.image;
    out.push(
      `        <figure class="cardimg"><img src="${esc(src)}" alt="${esc(en('t'))}" data-i18n-alt="nw.r.${rid}.t" loading="lazy" decoding="async"><figcaption><span data-i18n="nw.r.${rid}.date">${esc(en('date'))}</span></figcaption></figure>`,
    );
  }
  let tags = `<span class="newstag"><span data-i18n="${CATKEY[r.category] ?? 'nw.cOfficial'}"></span></span>`;
  tags += r.regions
    .filter((g) => g in REGKEY)
    .map((g) => `<span class="regiontag"><span data-i18n="${REGKEY[g]}"></span></span>`)
    .join('');
  out.push(
    `        <p class="newsmeta">${tags}<span class="newsdate"><span data-i18n="nw.r.${rid}.date">${esc(en('date'))}</span></span></p>`,
  );
  out.push(`        <h3><span data-i18n="nw.r.${rid}.t">${esc(en('t'))}</span></h3>`);
  out.push(
    `        <p class="newsbody"><span data-i18n="nw.r.${rid}.d">${esc(en('d'))}</span></p>`,
  );
  const pts = Object.keys(r.i18n)
    .filter((k) => /^p\d+$/.test(k))
    .sort();
  if (pts.length) {
    const lis = pts
      .map((k) => `<li><span data-i18n="nw.r.${rid}.${k}">${esc(en(k))}</span></li>`)
      .join('');
    out.push(`        <ul class="newspts">${lis}</ul>`);
  }
  if (r.link) {
    out.push(
      `        <div class="offlinks"><a class="offbtn primary" href="${esc(r.link)}" target="_blank" rel="noopener"><span data-i18n="nw.readOriginal">Read original</span> · ${esc(r.source ?? '')} ↗</a></div>`,
    );
  }
  out.push('      </article>');
  return out.join('\n');
}

/** Fill the news page skeleton (content/pages/news.ts) from records. */
export function newsPageHtml(skeleton: string): string {
  return skeleton
    .replace('<!--NEWS_CARDS-->', () => '\n' + news.map(newsCardHtml).join('\n') + '\n      ')
    .replace('<!--NEWS_TOTAL-->', String(news.length));
}
