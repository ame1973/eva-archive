/**
 * Assertions against the Astro build output (dist/).
 *
 * Run after `npm run build` (which also writes the redirect
 * stubs and sitemap index): `npm test`.
 *
 * Expected counts are derived from the data files, not hard-coded,
 * so adding news/collab records does not break the suite.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import sharp from 'sharp';
import { inspectPage, verifyPages } from './seo.mjs';
import { execFileSync } from 'node:child_process';
import { detailRecordIds } from '../scripts/detail-records.mjs';
import { newsYearStarts, newsYearRanges } from '../scripts/news-years.mjs';

const D = process.argv[2] ?? 'dist';
let pass = 0;
const ok = (cond, msg) => {
  assert(cond, msg);
  pass++;
  console.log('ok -', msg);
};
/* Generated pages drop attribute quotes where HTML allows;
   re-quote unquoted values so assertions can use one spelling. */
const requote = (html) =>
  html.replace(/([a-zA-Z-]+)=([^\s>"']+)(?=[\s>])/g, '$1="$2"');
const read = (p) => {
  const text = fs.readFileSync(path.join(D, p), 'utf8');
  return p.endsWith('.html') ? requote(text) : text;
};
const exists = (p) => fs.existsSync(path.join(D, p));

const LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
const PREFIXED = LANGS.filter((l) => l !== 'en');
const VIEWS = JSON.parse(
  fs.readFileSync('data/navigation.json', 'utf8'),
).views;
const DETAIL_SECTIONS = ['news', 'codex', 'impact', 'collab', 'scenes', 'people', 'games', 'music'];
const slugs = JSON.parse(fs.readFileSync('data/slugs.json', 'utf8'));
const newsCount = fs
  .readdirSync('data/news')
  .filter((f) => f.endsWith('.json')).length;
const collabRecords = fs
  .readdirSync('data/collab')
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join('data/collab', f), 'utf8')));
// Old game features retain detail URLs but no longer appear in lists.
const listedCollabs = collabRecords.filter((r) => !r.gameArchive);
const NEWS_PAGES = Math.ceil(newsCount / 30);
/* Detail counts: news/collab from record files; the other sections
   are extracted from content partials and mirrored in slugs.json. */
const DETAIL_COUNTS = {
  news: newsCount,
  collab: collabRecords.length,
  codex: Object.keys(slugs.codex).length,
  impact: Object.keys(slugs.impact).length,
  scenes: Object.keys(slugs.scenes).length,
  people: Object.keys(slugs.people).length,
  games: Object.keys(slugs.games).length,
  music: Object.keys(slugs.music).length,
};
const detailTotal = Object.values(DETAIL_COUNTS).reduce((a, b) => a + b, 0);
const prefix = (lang) => (lang === 'en' ? '' : `${lang}/`);

/* ---- walk dist once: classify every index.html ---- */
const realDetail = {}; // `${lang}:${section}` -> count (full pages)
const stubCount = {}; // lang -> redirect stubs
let htmlFiles = 0;
const walk = (dir, rel) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(path.join(dir, entry.name), childRel);
    else if (entry.name === 'index.html') {
      htmlFiles++;
      const segs = childRel.split('/').slice(0, -1);
      let lang = 'en';
      if (PREFIXED.includes(segs[0])) lang = segs.shift();
      if (segs[0] !== 's' && segs[0] !== 'yue') {
        inspectPage(path.join(dir, entry.name), '/' + childRel.slice(0, -10), lang);
      }
      if (segs.length === 2 && DETAIL_SECTIONS.includes(segs[0])) {
        const size = fs.statSync(path.join(dir, entry.name)).size;
        if (size > 2000) {
          const key = `${lang}:${segs[0]}`;
          realDetail[key] = (realDetail[key] ?? 0) + 1;
        } else {
          stubCount[lang] = (stubCount[lang] ?? 0) + 1;
        }
      }
    }
  }
};
walk(D, '');
await verifyPages(D, LANGS);
for (const lang of LANGS) {
  const manifest = JSON.parse(read(prefix(lang) + 'manifest.webmanifest'));
  assert.equal(manifest.lang, lang);
  assert.equal(manifest.start_url, '/' + prefix(lang));
  assert(manifest.shortcuts.every(({ url }) => url.startsWith(manifest.start_url) && exists(url + 'index.html')));
  for (const shot of manifest.screenshots) {
    const metadata = await sharp(path.join(D, shot.src)).metadata();
    assert.equal(metadata.width + 'x' + metadata.height, shot.sizes);
  }
  const styles = read(prefix(lang) + 'index.html');
  for (const page of ['', 'scenes/', 'scenes/' + slugs.scenes.sc1 + '/']) {
    assert(read(prefix(lang) + page + 'index.html').includes('/_astro/shippori.'));
  }
  assert.equal(read(prefix(lang) + 'about/index.html').includes('/_astro/shippori.'), ['zh-Hant', 'zh-Hans', 'ja', 'ko'].includes(lang));
  assert.equal(styles.includes('/_astro/notoserifkr.'), lang === 'ko');
  assert.equal(styles.includes('/_astro/notoserifsc.'), lang === 'zh-Hans');
  for (const view of ['quiz', 'music', 'pilgrimage']) {
    const css = '/_astro/' + view + '.';
    assert(!styles.includes(css) && read(prefix(lang) + view + '/index.html').includes(css));
  }
}


/* ---- routes for each published locale ---- */
for (const lang of LANGS) {
  for (const view of VIEWS) {
    const p =
      view === 'home'
        ? `${prefix(lang)}index.html`
        : `${prefix(lang)}${view}/index.html`;
    ok(exists(p), `${lang} view ${view}`);
  }
}

/* ---- detail counts per locale/section = data counts ---- */
for (const lang of LANGS) {
  for (const section of DETAIL_SECTIONS) {
    const expected =
      DETAIL_COUNTS[section] +
      (section === 'news' ? NEWS_PAGES : 0) +
      /* Six collab category landing pages share the
         /collab/<segment>/ shape with detail pages. */
      (section === 'collab' ? 6 : 0);
    ok(
      realDetail[`${lang}:${section}`] === expected,
      `${lang} ${section} detail pages ${realDetail[`${lang}:${section}`]} = ${expected}` +
        (section === 'news' ? ' (incl. pagination)' : ''),
    );
  }
  /* Only the frozen raw-id slug-redirect stubs may sit at detail
     shape; any other legacy stub is a regression. */
  const slugRedirectTotal = Object.values(
    JSON.parse(fs.readFileSync('data/slug-redirects.json', 'utf8')),
  ).reduce((n, map) => n + Object.keys(map).length, 0);
  ok(
    (stubCount[lang] ?? 0) === slugRedirectTotal,
    `${lang} slug-redirect stubs ${stubCount[lang] ?? 0} = ${slugRedirectTotal}`,
  );
}
const expectedPages =
  VIEWS.length * LANGS.length + detailTotal * LANGS.length + NEWS_PAGES * LANGS.length;
ok(
  htmlFiles >= expectedPages,
  `html files ${htmlFiles} >= generated pages ${expectedPages} (plus stubs)`,
);

/* ---- news pagination ---- */
for (const lang of LANGS) {
  ok(exists(`${prefix(lang)}news/1/index.html`), `${lang} news page 1`);
  ok(
    exists(`${prefix(lang)}news/${NEWS_PAGES}/index.html`),
    `${lang} news last page ${NEWS_PAGES}`,
  );
  ok(
    !exists(`${prefix(lang)}news/${NEWS_PAGES + 1}/index.html`),
    `${lang} no news page ${NEWS_PAGES + 1}`,
  );
}
const newsList = requote(read('news/index.html'));
ok(
  (newsList.match(/class="card newscard"/g) ?? []).length === 30,
  'news list renders 30 cards',
);
ok(newsList.includes(`data-news-total="${newsCount}"`), 'news total attribute');
/* Every news card has a cover: records without a source image
   show the brand OG card in the route's language instead of an
   empty cover area (presentation only, records stay image:null). */
ok(
  (newsList.match(/<figure class="cardimg(?: bgon)?"/g) ?? []).length === 30 &&
    newsList.includes('<figure class="cardimg bgon"'),
  'every news card renders a cover figure',
);
const zhNewsLast = requote(read(`zh-Hant/news/${NEWS_PAGES}/index.html`));
ok(
  zhNewsLast.includes('data-og-fallback') &&
    zhNewsLast.includes('/assets/images/og-zh-Hant.png') &&
    !/data-og-fallback[^>]*og-en\.png/.test(zhNewsLast),
  'no-image news cards use the zh-Hant OG card on zh-Hant routes',
);
ok(
  newsList.includes(`data-news-pages="${NEWS_PAGES}"`),
  'news pages attribute',
);
const newsPage2 = requote(read('news/2/index.html'));
ok(
  newsPage2.includes(
    '<link rel="canonical" href="https://eva.huanxiang.io/news/2/">',
  ),
  'news page 2 self-canonical',
);
ok(
  newsPage2.includes('<link rel="prev" href="https://eva.huanxiang.io/news/">'),
  'news page 2 prev',
);
ok(
  newsPage2.includes(
    '<link rel="next" href="https://eva.huanxiang.io/news/3/">',
  ),
  'news page 2 next',
);
ok(/<title>[^<]*· 2 · [^<]+<\/title>/.test(newsPage2), 'news page 2 includes number and date range');
const newsPage1 = requote(read('news/1/index.html'));
ok(
  newsPage1.includes(
    '<link rel="canonical" href="https://eva.huanxiang.io/news/">',
  ),
  'news page 1 canonicalises to /news/',
);

/* ---- news year jumps + pager ±10/±20 (2026-12-20) ---- */
{
  /* Fixture: year starting mid-page, two years starting on the
     same page, last year, invalid dates skipped. */
  const fixture = [
    ...Array(35).fill('2026-06-01'),
    ...Array(10).fill('2025-06-01'),
    '2024-01-01',
    '',
    'unknown',
  ];
  assert.deepEqual(newsYearStarts(fixture, 30), [
    { year: '2026', page: 1 },
    { year: '2025', page: 2 },
    { year: '2024', page: 2 },
  ]);
  pass++;
  console.log('ok - newsYearStarts mid-page year boundary fixture');
  /* Fixture: year starting exactly at a page boundary. */
  assert.deepEqual(
    newsYearStarts([...Array(30).fill('2026-01-01'), '2025-12-31'], 30),
    [
      { year: '2026', page: 1 },
      { year: '2025', page: 2 },
    ],
  );
  pass++;
  console.log('ok - newsYearStarts exact page boundary fixture');
  assert.deepEqual(newsYearStarts([], 30), []);
  pass++;
  console.log('ok - newsYearStarts empty fixture');
  /* Year ranges: contiguous slices, invalid dates in no year,
     last year ends at the record count. */
  assert.deepEqual(newsYearRanges(fixture), [
    { year: '2026', start: 0, end: 35 },
    { year: '2025', start: 35, end: 45 },
    { year: '2024', start: 45, end: 46 },
  ]);
  pass++;
  console.log('ok - newsYearRanges contiguous slice fixture');
  assert.deepEqual(newsYearRanges([]), []);
  pass++;
  console.log('ok - newsYearRanges empty fixture');

  /* Expected starts derived from the data in listing order
     (publishedAt desc, id desc — lib/news.ts loadNews). */
  const sortKey = (d) => {
    const [y = '', m = '00', day = '00'] = String(d ?? '').split('-');
    return `${y}-${m}-${day}`;
  };
  const records = fs
    .readdirSync('data/news')
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(`data/news/${f}`, 'utf8')))
    .sort(
      (a, b) =>
        sortKey(b.publishedAt).localeCompare(sortKey(a.publishedAt)) ||
        b.id.localeCompare(a.id),
    );
  const expectedYears = newsYearStarts(
    records.map((r) => r.publishedAt),
    30,
  );
  const yearHref = (lang, page) =>
    `/${prefix(lang)}news/${page <= 1 ? '' : `${page}/`}`;
  const yearLinks = (html) =>
    [...html.matchAll(/<a href="([^"]+)" data-year="(\d{4})" data-year-page="(\d+)"([^>]*)>/g)].map(
      (m) => ({ href: m[1], year: m[2], page: Number(m[3]), rest: m[4] }),
    );

  for (const lang of LANGS) {
    const html = requote(read(`${prefix(lang)}news/index.html`));
    const links = yearLinks(html);
    ok(
      links.length === expectedYears.length &&
        links.every(
          (l, i) =>
            l.year === expectedYears[i].year &&
            l.page === expectedYears[i].page &&
            l.href === yearHref(lang, l.page),
        ),
      `${lang} news year jumps match data-derived start pages`,
    );
    ok(
      links[0].rest.includes('aria-current="true"') &&
        links.slice(1).every((l) => !l.rest.includes('aria-current')),
      `${lang} news page 1 marks newest year current`,
    );
  }

  /* Deep page: current marker is the year section the page is in. */
  const deep = expectedYears[Math.floor(expectedYears.length / 2)];
  const deepHtml = requote(read(`zh-Hant/news/${deep.page}/index.html`));
  const deepCurrent = yearLinks(deepHtml)
    .filter((l) => l.rest.includes('aria-current="true"'))
    .map((l) => l.year);
  ok(
    deepCurrent.includes(deep.year),
    `zh-Hant news page ${deep.page} marks ${deep.year} current`,
  );

  /* Collapsed year row (2026-12-20): native details, closed by
     default, summary carries the localised label plus the current
     year section; links stay in the static HTML. */
  const yearLabels = JSON.parse(
    fs.readFileSync('data/i18n/behind-news-quiz.json', 'utf8'),
  )['nw.yearLabel'];
  const labelIndex = {
    'zh-Hant': 0,
    'zh-Hans': 2,
    en: 3,
    ja: 4,
    ko: 5,
    es: 6,
    fr: 7,
  };
  for (const lang of LANGS) {
    const html = read(`${prefix(lang)}news/index.html`);
    ok(
      html.includes('<details class="newsyearnav" data-newsyears>') &&
        !html.includes('<details class="newsyearnav" data-newsyears open'),
      `${lang} news year row is a closed details element`,
    );
    ok(
      html.includes(
        `<summary><span>${yearLabels[labelIndex[lang]]}</span> · <span data-yearcurrent>${expectedYears[0].year}</span></summary>`,
      ),
      `${lang} news year summary label + current year`,
    );
  }
  ok(
    deepHtml.includes(
      `<span data-yearcurrent>${deepCurrent.join(' / ')}</span>`,
    ),
    `zh-Hant news page ${deep.page} summary shows current year section`,
  );

  /* Year as third filter dimension: All-years chip first, static
     hrefs kept; shared.json carries only year position ranges
     (no third set of filter lists), and intersecting a category
     x region list with a range matches the data-derived count. */
  const yearAllLabels = JSON.parse(
    fs.readFileSync('data/i18n/behind-news-quiz.json', 'utf8'),
  )['nw.yearAll'];
  for (const lang of LANGS) {
    const html = read(`${prefix(lang)}news/index.html`);
    ok(
      html.includes(
        `<a href="/${prefix(lang)}news/" data-year="all" data-year-page="1"><span>${yearAllLabels[labelIndex[lang]]}</span></a>`,
      ),
      `${lang} news year row All-years chip with localised label`,
    );
  }
  const shared = JSON.parse(read('data/list/news/shared.json'));
  const expectedRanges = Object.fromEntries(
    newsYearRanges(records.map((r) => r.publishedAt)).map((r) => [
      r.year,
      [r.start, r.end],
    ]),
  );
  ok(
    JSON.stringify(shared.years) === JSON.stringify(expectedRanges),
    'news shared.json year ranges match data-derived slices',
  );
  ok(
    Object.keys(shared.filters).length === 8 * 8,
    'news filters stay category x region only (no year dimension lists)',
  );
  const inRange = (positions, [start, end]) =>
    positions.filter((p) => p >= start && p < end).length;
  const goodsYear = expectedYears[1].year;
  ok(
    inRange(shared.filters['goods-all'], shared.years[goodsYear]) ===
      records.filter(
        (r) =>
          r.category === 'goods' &&
          String(r.publishedAt).slice(0, 4) === goodsYear,
      ).length,
    `news goods x ${goodsYear} range intersection matches data count`,
  );
  const emptyYear = Object.keys(shared.years).find(
    (y) => inRange(shared.filters['all-hk'], shared.years[y]) === 0,
  );
  ok(
    emptyYear != null &&
      records.every(
        (r) =>
          !r.regions.includes('hk') ||
          String(r.publishedAt).slice(0, 4) !== emptyYear,
      ),
    `news hk x ${emptyYear} is a real empty combination`,
  );

  /* Pager jumps: boundaries disabled, in-range targets exact.
     Both pagers (top/bottom) render, hence counts of 2. */
  const jumpCount = (html, label) =>
    (html.match(new RegExp(`>${label.replace('»', '»')}<`, 'g')) ?? []).length;
  ok(
    jumpCount(newsList, '«20') === 2 &&
      newsList.includes('pgjump pgdisabled" aria-disabled="true">«20<') &&
      newsList.includes('pgjump pgdisabled" aria-disabled="true">«10<'),
    'news page 1 back jumps disabled',
  );
  ok(
    newsList.includes('href="/news/11/"') &&
      newsList.includes('>10»<') &&
      newsList.includes('href="/news/21/"') &&
      newsList.includes('>20»<'),
    'news page 1 forward jumps target pages 11 and 21',
  );
  const midPage = Math.min(50, NEWS_PAGES - 25);
  const midHtml = requote(read(`news/${midPage}/index.html`));
  ok(
    [`/news/${midPage - 20}/`, `/news/${midPage - 10}/`, `/news/${midPage + 10}/`, `/news/${midPage + 20}/`].every(
      (h) => midHtml.includes(`href="${h}"`),
    ) && !midHtml.includes('pgjump pgdisabled'),
    `news page ${midPage} all four jumps in range`,
  );
  const lastHtml = requote(read(`news/${NEWS_PAGES}/index.html`));
  ok(
    lastHtml.includes('pgjump pgdisabled" aria-disabled="true">10»<') &&
      lastHtml.includes('pgjump pgdisabled" aria-disabled="true">20»<') &&
      lastHtml.includes(`href="/news/${NEWS_PAGES - 10}/"`) &&
      lastHtml.includes(`href="/news/${NEWS_PAGES - 20}/"`),
    'news last page forward jumps disabled, back jumps in range',
  );
  const zhMid = requote(read(`zh-Hant/news/${midPage}/index.html`));
  ok(
    zhMid.includes(`href="/zh-Hant/news/${midPage + 20}/"`),
    'zh-Hant pager jump href localised',
  );
}

/* ---- metadata samples ---- */
const home = read('index.html');
/* The generic card optimizer caps large images at 900 px. Check the
   actual shipped cover files against their responsive descriptors. */
const coverSet = home.match(/<header class="hero">\s*<picture>[\s\S]*?<img[^>]+srcset="([^"]+)"/)?.[1];
ok(coverSet?.includes('w,'), 'home ships responsive cover images');
for (const candidate of coverSet.split(',')) {
  const [src, width] = candidate.trim().split(/\s+/);
  const meta = await sharp(path.join(D, src)).metadata();
  ok(`${meta.width}w` === width, `home cover matches ${width} after optimization`);
}
ok(
  /<link rel="preload" href="\/assets\/fonts\/abril\/abril-1\.woff2" as="font"[^>]*crossorigin/.test(home) &&
    exists('assets/fonts/abril/abril-1.woff2'),
  'font used by navigation is preloaded on view pages',
);
ok(home.includes('<html lang="en" data-lang="en">'), 'en home html lang');
ok(home.includes('<title>EVA Archive</title>'), 'en home title');
ok(
  home.includes('<link rel="canonical" href="https://eva.huanxiang.io/">'),
  'en home canonical',
);
for (const lang of LANGS) {
  ok(home.includes(`hreflang="${lang}"`), `home hreflang ${lang}`);
}
ok(home.includes('hreflang="x-default"'), 'home hreflang x-default');
ok(
  home.includes('property="og:image" content="https://eva.huanxiang.io/assets/images/og-en.png"'),
  'home og:image brand card',
);
ok(home.includes('name="twitter:card" content="summary_large_image"'), 'home twitter card');
ok(home.includes('application/rss+xml') && home.includes('href="/feed.xml"'), 'home RSS autodiscovery');
ok(!home.includes('static.cloudflareinsights.com/beacon.min.js'), 'analytics beacon not hard-coded in HTML (client-injected, production hostname only)');
ok(home.includes("localStorage.getItem('eva-lang')"), 'preferences-init eva-lang');
ok(home.includes("localStorage.getItem('eva-font-size')"), 'preferences-init eva-font-size');

const zhHome = read('zh-Hant/index.html');
ok(zhHome.includes('<html lang="zh-Hant" data-lang="zh-Hant">'), 'zh-Hant html lang');
ok(zhHome.includes('<title>EVA 檔案</title>'), 'zh-Hant home title');
ok(
  zhHome.includes(
    '<link rel="canonical" href="https://eva.huanxiang.io/zh-Hant/">',
  ),
  'zh-Hant canonical',
);
ok(
  zhHome.includes('og-zh-Hant.png') && zhHome.includes('href="/zh-Hant/feed.xml"'),
  'zh-Hant og image + RSS',
);
ok(zhHome.includes('非官方'), 'zh-Hant unofficial wording');

const jaStory = read('ja/story/index.html');
ok(
  jaStory.includes(
    '<link rel="canonical" href="https://eva.huanxiang.io/ja/story/">',
  ),
  'ja story canonical',
);
ok(jaStory.includes('property="og:locale" content="ja_JP"'), 'ja og:locale');
ok(
  !(jaStory.match(/og:locale:alternate/g) ?? []).length,
  'ja no og:locale:alternate (hreflang covers alternates)',
);
ok(!jaStory.includes('name="keywords"'), 'non-home pages omit keywords');
ok(home.includes('name="keywords"'), 'home keeps keywords');

const newsSlug = slugs.news['eva-10005'];
const detail = requote(read(`zh-Hant/news/${newsSlug}/index.html`));
ok(
  detail.includes(
    `<link rel="canonical" href="https://eva.huanxiang.io/zh-Hant/news/${newsSlug}/">`,
  ),
  'news detail canonical',
);
for (const lang of LANGS) {
  ok(detail.includes(`hreflang="${lang}"`), `news detail hreflang ${lang}`);
}
ok(detail.includes('property="og:type" content="article"'), 'news detail og:type article');
ok(detail.includes('article:published_time'), 'news detail published_time');
ok(!detail.includes('data-detail-'), 'news detail data-detail attrs stripped');
ok(
  detail.includes('class="detailside" data-side-lazy="news"'),
  'news detail lazy sidebar placeholder',
);
ok(
  !(detail.match(/class="sideitem"/g) ?? []).length,
  'news detail sidebar picks not server-rendered (pool-built)',
);
/* English metadata caps: a long English title drops the site-name
   suffix and the meta description fits 160 chars. Sample derived
   from the data, not hard-coded. */
{
  const sample = fs
    .readdirSync('data/news')
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(`data/news/${f}`, 'utf8')))
    .find((r) => r.i18n.t[3].length > 80 && r.i18n.short[3].length > 160);
  ok(sample, 'long English metadata sample exists');
  const page = read(`news/${slugs.news[sample.id]}/index.html`);
  const title = page.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  ok(
    title.length > 80 && !title.endsWith('| EVA Archive'),
    'long English title drops site suffix',
  );
  const desc =
    page.match(/name="description" content="([^"]*)"/)?.[1] ?? '';
  ok(desc.length > 0 && desc.length <= 160, 'English meta description <=160');
}
/* Quiz progress uses the same question and option IDs in every language. */
{
  let expectedSignature;
  for (const lang of LANGS) {
    const { questions, labels } = JSON.parse(read(`data/quiz/${lang}.json`));
    const signature = JSON.stringify(
      questions.map(({ id, kind, correct, stage }) => [id, kind, correct, stage]),
    );
    expectedSignature ??= signature;
    ok(
      questions.length === 300 && signature === expectedSignature,
      `quiz IDs, answer keys and viewing stages consistent in ${lang}`,
    );
    ok(
      questions.every((q) =>
        labels[q.cat] && labels[q.kind] && exists(prefix(lang) + q.path.slice(1) + 'index.html'),
      ),
      `quiz topics, formats and archive links resolve in ${lang}`,
    );
  }
}
ok(exists('data/side/en/news.json'), 'side pool news en');
ok(
  JSON.parse(read('data/side/en/news.json')).length <= 6,
  'side pool news is latest-only, not every record',
);
ok(exists('data/side/en/collab.json'), 'side pool collab en');
ok(exists('data/side/zh-Hant/scenes.json'), 'side pool scenes zh-Hant');
const sidePool = JSON.parse(read('data/side/en/collab.json'));
ok(
  sidePool.length <= 6,
  'side pool collab is latest-only, not every record',
);
const latestCollabDates = listedCollabs
  .map((r) => r.publishedAt)
  .filter(Boolean)
  .sort()
  .reverse()
  .slice(0, sidePool.length);
ok(
  JSON.stringify(sidePool.map((item) => item.meta)) ===
    JSON.stringify(latestCollabDates),
  'side pool collab newest publishedAt first',
);
const ldBlocks = [...detail.matchAll(/application\/ld\+json">([^<]+)/g)].map(
  (m) => JSON.parse(m[1]),
);
ok(ldBlocks.length === 1, 'news detail one JSON-LD block (page only)');
const ldGraph = ldBlocks[0]['@graph'] ?? [];
const ldNode = (type) => ldGraph.find((n) => n['@type'] === type);
ok(
  ldNode('WebPage') &&
    ldNode('BreadcrumbList')?.itemListElement.length === 2 &&
    ldNode('WebPage').datePublished,
  'news detail concise JSON-LD (WebPage + breadcrumb)',
);
/* Article structured data (2026-12-20): news/collab/impact detail
   pages carry an Article node authored/published by the EVA
   Archive organisation. datePublished is the record's source
   publishedAt (the visible date), falling back to addedAt and
   omitted when neither exists; WebPage datePublished and
   article:published_time report the same date. dateModified
   only from updatedAt, omitted when it would predate
   datePublished; image only when the record has a real image
   (never the brand fallback). Samples are derived from the
   data, not hard-coded. */
{
  const readRecords = (dir) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const newsRecords = readRecords('data/news');
  const impactMeta = JSON.parse(
    fs.readFileSync('data/impact-meta.json', 'utf8'),
  );
  const detailLd = (section, id, lang = 'en') => {
    const slug = slugs[section]?.[id] ?? id;
    const html = read(`${prefix(lang)}${section}/${slug}/index.html`);
    const blocks = [...html.matchAll(/application\/ld\+json">([^<]+)/g)].map(
      (m) => JSON.parse(m[1]),
    );
    const graph = blocks.flatMap((b) => b['@graph'] ?? [b]);
    return (type) => graph.find((n) => n['@type'] === type);
  };
  /* primaryImageOfPage (2026-12-21): slim detail pages keep the
     WebPage primary image, identical to og:image, as the second
     explicit main-image signal — a search thumbnail is not
     guaranteed to follow og:image. Covers a record with a real
     image, one with only the generated share card, and the
     non-Article reference sections. */
  const checkPrimaryImage = (section, id, lang = 'en') => {
    const slug = slugs[section]?.[id] ?? id;
    const html = read(`${prefix(lang)}${section}/${slug}/index.html`);
    const ogImage = html.match(
      /property="?og:image"? content="?([^"\s>]+)/,
    )?.[1];
    const webPage = detailLd(section, id, lang)('WebPage');
    ok(
      ogImage && webPage?.primaryImageOfPage === ogImage,
      `${section} ${id} primaryImageOfPage = og:image`,
    );
  };
  const checkArticle = (section, record, lang = 'en') => {
    const node = detailLd(section, record.id, lang);
    const article = node('Article');
    ok(article, `${section} ${record.id} Article JSON-LD present`);
    ok(
      article.author?.['@type'] === 'Organization' &&
        article.author?.name === 'EVA Archive' &&
        article.publisher?.name === 'EVA Archive' &&
        article.publisher?.logo,
      `${section} ${record.id} Article author/publisher EVA Archive`,
    );
    ok(
      article.headline && article.inLanguage === lang,
      `${section} ${record.id} Article headline + inLanguage`,
    );
    const expectedPublished = record.publishedAt ?? record.addedAt;
    ok(
      expectedPublished
        ? article.datePublished === expectedPublished
        : !('datePublished' in article),
      `${section} ${record.id} Article datePublished = publishedAt ?? addedAt`,
    );
    ok(
      node('WebPage').datePublished === article.datePublished,
      `${section} ${record.id} WebPage/Article datePublished agree`,
    );
    const expectedModified =
      record.updatedAt &&
      (!expectedPublished || record.updatedAt >= expectedPublished)
        ? record.updatedAt
        : undefined;
    ok(
      expectedModified
        ? article.dateModified === expectedModified
        : !('dateModified' in article),
      `${section} ${record.id} Article dateModified only from updatedAt`,
    );
    return { article, node };
  };
  /* News with image + updatedAt, and news with neither. */
  const newsFull = newsRecords.find((r) => r.image && r.updatedAt);
  const { article: newsArticle } = checkArticle('news', newsFull);
  ok(
    newsArticle.image && !newsArticle.image.includes('logo.png'),
    'news Article image is the record image, not the brand fallback',
  );
  const newsBare = newsRecords.find((r) => !r.image && !r.updatedAt);
  const { article: bareArticle, node: bareNode } = checkArticle(
    'news',
    newsBare,
  );
  ok(!('image' in bareArticle), 'news without image omits Article image');
  checkPrimaryImage('news', newsFull.id);
  checkPrimaryImage('news', newsBare.id);
  ok(!bareNode('Event'), 'news without eventVenue has no Event node');
  /* Collab + impact carry Article; codex/scenes/people do not. */
  const collabSample = collabRecords.find((r) => r.images.length);
  const { node: collabNode } = checkArticle('collab', collabSample);
  ok(!collabNode('Event'), 'collab detail has no Event node');
  const impactId = Object.keys(impactMeta)[0];
  checkArticle('impact', { id: impactId, ...impactMeta[impactId] });
  /* A legacy (pre-2026) news record carries its source date as
     datePublished in every language, matching published_time. */
  const legacyNews = newsRecords.find(
    (r) => r.publishedAt?.startsWith('2022-') && !r.addedAt,
  );
  ok(legacyNews, 'legacy 2022 news sample exists');
  for (const lang of LANGS) {
    const { article } = checkArticle('news', legacyNews, lang);
    ok(
      article.datePublished === legacyNews.publishedAt,
      `legacy news Article datePublished = publishedAt (${lang})`,
    );
  }
  const legacyHtml = read(
    `news/${slugs.news[legacyNews.id] ?? legacyNews.id}/index.html`,
  );
  ok(
    legacyHtml.includes(
      `property="article:published_time" content="${legacyNews.publishedAt}"`,
    ),
    'legacy news article:published_time matches datePublished',
  );
  /* No publishedAt and no addedAt: datePublished omitted, never
     invented (collab + impact samples derived from the data). */
  const datelessCollab = collabRecords.find(
    (r) => !r.publishedAt && !r.addedAt,
  );
  if (datelessCollab) checkArticle('collab', datelessCollab);
  const datelessImpactId = Object.keys(slugs.impact).find(
    (id) => !impactMeta[id]?.publishedAt && !impactMeta[id]?.addedAt,
  );
  if (datelessImpactId) {
    checkArticle('impact', {
      id: datelessImpactId,
      ...(impactMeta[datelessImpactId] ?? {}),
    });
  }
  /* Fallback: a record with addedAt but no publishedAt reports
     addedAt (none in the current data; the derived expectation
     in checkArticle covers it when one appears). */
  const fallbackRecord =
    newsRecords.find((r) => !r.publishedAt && r.addedAt) ??
    collabRecords.find((r) => !r.publishedAt && r.addedAt);
  if (fallbackRecord) {
    checkArticle(
      newsRecords.includes(fallbackRecord) ? 'news' : 'collab',
      fallbackRecord,
    );
  }
  checkPrimaryImage('collab', collabSample.id);
  for (const section of ['codex', 'scenes', 'people']) {
    const id = Object.keys(slugs[section])[0];
    ok(
      !detailLd(section, id)('Article'),
      `${section} detail has no Article node`,
    );
    checkPrimaryImage(section, id);
  }
  /* Event structured data (2026-12-20, date gate 2026-12-21):
     only news records with a complete eventVenue whose event has
     not ended at build time carry an Event node, with the venue
     address and date-only period from the record. Ended events
     keep eventVenue as archive data but emit no node. The build
     and this suite run in the same CI job, so deriving "today"
     (Asia/Hong_Kong) here matches the build's gate. */
  const eventRecords = newsRecords.filter((r) => r.eventVenue);
  ok(eventRecords.length > 0, 'eventVenue records exist');
  const todayHk = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  let endedCount = 0;
  let currentCount = 0;
  for (const record of eventRecords) {
    const node = detailLd('news', record.id);
    const event = node('Event');
    const lastDay = record.eventPeriod.end ?? record.eventPeriod.start;
    if (lastDay < todayHk) {
      endedCount++;
      ok(!event, `news ${record.id} ended event has no Event node`);
      ok(
        node('Article'),
        `news ${record.id} ended event keeps Article node`,
      );
      continue;
    }
    currentCount++;
    ok(event, `news ${record.id} Event JSON-LD present`);
    ok(
      event.startDate === record.eventPeriod.start &&
        (!record.eventPeriod.end ||
          event.endDate === record.eventPeriod.end) &&
        event.location?.name === record.eventVenue.name &&
        event.location?.address?.streetAddress ===
          record.eventVenue.streetAddress &&
        event.location?.address?.addressCountry ===
          record.eventVenue.addressCountry &&
        event.eventAttendanceMode ===
          'https://schema.org/OfflineEventAttendanceMode' &&
        !('offers' in event) &&
        !('performer' in event),
      `news ${record.id} Event location/dates match record, no offers/performer`,
    );
    ok(
      record.organizer?.name
        ? event.organizer?.['@type'] === 'Organization' &&
            event.organizer?.name === record.organizer.name &&
            (record.organizer.url
              ? event.organizer?.url === record.organizer.url
              : !('url' in event.organizer))
        : !('organizer' in event),
      `news ${record.id} Event organizer matches record`,
    );
  }
  ok(
    endedCount > 0 && currentCount > 0,
    `Event date gate covers ended (${endedCount}) and current (${currentCount}) records`,
  );
}
const homeLd = [...home.matchAll(/application\/ld\+json">([^<]+)/g)];
ok(homeLd.length === 2, 'home keeps site + page JSON-LD');
/* Google site name: one WebSite node on the root homepage only,
   with the required name + url; locale homepages declare none and
   every page references the root entity by @id instead. */
const siteLd = homeLd
  .map((m) => JSON.parse(m[1]))
  .find((b) => b['@type'] === 'WebSite');
ok(
  siteLd?.name === 'EVA Archive' &&
    siteLd?.url === 'https://eva.huanxiang.io/' &&
    siteLd?.['@id'] === 'https://eva.huanxiang.io/#website' &&
    siteLd?.alternateName?.[0] === 'EVA 檔案' &&
    siteLd?.alternateName?.at(-1) === 'eva.huanxiang.io',
  'root WebSite JSON-LD declares EVA Archive site name with url',
);
ok(
  home.includes('property="og:site_name" content="EVA Archive"'),
  'root og:site_name matches WebSite name',
);
const zhHomeLd = [...zhHome.matchAll(/application\/ld\+json">([^<]+)/g)].map(
  (m) => JSON.parse(m[1]),
);
ok(
  zhHomeLd.length === 1 &&
    !zhHomeLd.some((b) => b['@type'] === 'WebSite') &&
    zhHomeLd[0]['@graph']?.[0]?.isPartOf?.['@id'] ===
      'https://eva.huanxiang.io/#website',
  'locale homepage declares no WebSite node, references root entity',
);

const collabSlug = slugs.collab['b1'];
const collabDetail = requote(read(`collab/${collabSlug}/index.html`));
ok(collabDetail.includes('data-collab-id="b1"'), 'collab detail card');
/* Collab detail uses the news detail design/order (Huan,
   2026-12-20): cover, meta, title, full text, gallery, sources;
   list cards keep the two-image design. */
{
  const order = ['detailcover', 'newsmeta', 'newsfull', 'newsgallery', 'offlinks'].map(
    (cls) => collabDetail.indexOf(cls),
  );
  ok(
    order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])),
    'collab detail order: cover/meta/full/gallery/sources',
  );
  ok(!collabDetail.includes('detailimgs'), 'collab detail has no old image grid');
  /* Detail gallery cells carry the blurred-backdrop wrapper
     (row-equalised like card covers, Huan 2026-12-21). */
  ok(
    /class="newsgalimg" style="--img:url\('[^']+'\)"/.test(collabDetail),
    'collab detail gallery cells carry --img backdrop wrapper',
  );
}
ok(
  collabDetail.includes(
    `<link rel="canonical" href="https://eva.huanxiang.io/collab/${collabSlug}/">`,
  ),
  'collab detail canonical',
);
/* Collab detail body hierarchy + stage-inline images (Huan,
   2026-12-21): long multi-stage cards (b15) render major /
   stage / sub heading levels, a TOC, and images inside their
   stage section; only unmapped images stay in the trailing
   gallery, and the rendered image count still equals the
   record's image count plus the hero cover. */
{
  const b15 = JSON.parse(fs.readFileSync('data/collab/b15.json', 'utf8'));
  const page = read(`zh-Hant/collab/${slugs.collab['b15']}/index.html`);
  ok(page.includes('class="cb-major"'), 'b15 major headings');
  ok(page.includes('class="cb-stage" id="stage-1"'), 'b15 stage headings anchored');
  ok(page.includes('class="cb-sub"'), 'b15 generic sub-headings demoted');
  ok(page.includes('class="collabtoc"'), 'b15 long card has TOC');
  ok(page.includes('class="newsgallery stagegal"'), 'b15 stage-inline galleries');
  ok(page.includes('otherimgs'), 'b15 trailing gallery labelled');
  const imgs = (page.match(/<img[\s>]/g) ?? []).length;
  const sideImgs = (page.match(/sidethumbimg/g) ?? []).length;
  ok(
    imgs - sideImgs >= b15.images.length + 1,
    'b15 rendered images cover record images plus cover',
  );
  const en = read(`collab/${slugs.collab['b15']}/index.html`);
  ok(
    en.includes('class="cb-stage"') && en.includes('More images'),
    'b15 English hierarchy and trailing label',
  );
}

/* ---- slim pages: shell from cached asset, noscript nav ---- */
ok(
  /<script src="\/shell\/zh-Hant\.[a-f0-9]{12}\.js" data-view="news"><\/script>/.test(detail),
  'news detail loads shell asset',
);
ok(!detail.includes('class="mainnav"'), 'news detail shell not server-rendered');
ok(!detail.includes('cloudflareinsights'), 'news detail beacon client-injected');
ok(
  detail.includes('<noscript><nav class="nsnav"') &&
    detail.includes('href="/zh-Hant/news/"'),
  'news detail noscript nav',
);
ok(detail.includes('<title>') && detail.includes('class="offlinks"'), 'news detail content server-rendered');
for (const lang of LANGS) {
  const shellJs = read(`shell/${lang}.js`);
  ok(shellJs.includes('mainnav') && shellJs.includes('toolbar'), `${lang} shell asset mainnav`);
  ok(shellJs.includes('langSel') && shellJs.includes('spoilToggle'), `${lang} shell asset search + language`);
  ok(shellJs.includes("localStorage.getItem('eva-lang')"), `${lang} shell asset preferences init`);
  ok(!shellJs.includes('fonts.googleapis.com'), `${lang} shell asset loads no Google Fonts`);
  ok(shellJs.includes('sitefooter') && shellJs.includes('backTop'), `${lang} shell asset footer`);
}

const bookmarks = read('bookmarks/index.html');
ok(
  bookmarks.includes('name="robots" content="noindex,follow"'),
  'bookmarks noindex',
);
const downloadsPage = read('downloads/index.html');
ok(
  downloadsPage.includes('name="robots" content="noindex,follow"')
    && downloadsPage.includes('id="dlRoot"'),
  'offline cache page noindex with management root',
);
ok(
  read('zh-Hant/downloads/index.html').includes('離線緩存'),
  'localised offline cache page',
);

/* ---- shell ids/classes on every locale home ---- */
const SHELL_IDS = [
  'search', 'results', 'toolPanel', 'spoilToggle', 'spoilLabel', 'langSel',
  'bmToolbar', 'bmBadge', 'rpToolbar', 'pagehead', 'crumb', 'subnav', 'main',
  'backTop',
];
for (const lang of LANGS) {
  const html = read(`${prefix(lang)}index.html`);
  for (const id of SHELL_IDS) {
    ok(html.includes(`id="${id}"`), `${lang} shell id ${id}`);
  }
  for (const cls of ['mainnav', 'toolbar', 'toolstoggle', 'sitefooter', 'footnav', 'skiplink']) {
    ok(html.includes(`class="${cls}"`), `${lang} shell class ${cls}`);
  }
  ok(!html.includes('id="rpModal"'), `${lang} report modal not server-rendered`);
  ok(!html.includes('id="lightbox"'), `${lang} lightbox not server-rendered`);
  ok(
    html.includes(`<option value="${lang}" lang="${lang}" selected>`),
    `${lang} language select selected`,
  );
}

/* ---- real navigation links + exactly one H1 ---- */
for (const lang of LANGS) {
  const html = read(`${prefix(lang)}index.html`);
  const p = lang === 'en' ? '' : `/${lang}`;
  ok(html.includes(`href="${p}/news/" data-goto="news"`), `${lang} subnav news is a real link`);
  ok(html.includes(`href="${p}/collab/" data-goto="collab"`), `${lang} footer collab is a real link`);
  ok(html.includes(`class="brand" href="${p}/"`), `${lang} brand logo links home`);
  ok(!html.includes('<button data-goto') && !html.includes('<button data-group'), `${lang} no goto/group buttons left`);
  ok((html.match(/<h1[\s>]/g) ?? []).length === 1, `${lang} home exactly one h1`);
  ok(/<header class="hero">\s*<picture>[\s\S]*?<img[^>]+\salt="[^"]+"/.test(html), `${lang} cover has alt text`);
  const directory = html.match(/<nav id="archive-directory"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  ok(
    VIEWS.every((view) => view === 'home' || view === 'downloads' || directory.includes(`href="${p}/${view}/"`)),
    `${lang} home directory links to every section`,
  );
  const episodes = read(`${prefix(lang)}episodes/index.html`);
  const episodeIds = [...episodes.matchAll(/<details class="ep" id="(ep\d+)"/g)];
  ok(
    episodeIds.length === 26 && episodeIds.every(([, id]) => html.includes(`href="${p}/episodes/#${id}"`)),
    `${lang} episode shortcuts point to the guide accordions`,
  );
  for (const view of ['news', 'collab', 'people', 'about']) {
    const page = read(`${prefix(lang)}${view}/index.html`);
    ok((page.match(/<h1[\s>]/g) ?? []).length === 1, `${lang} ${view} exactly one h1`);
  }
}
{
  const peopleSlug = slugs.people['shinji'];
  const person = read(`people/${peopleSlug}/index.html`);
  ok((person.match(/<h1[\s>]/g) ?? []).length === 1 && person.includes('class="detailh1"'), 'people detail title is the h1');
  ok((collabDetail.match(/<h1[\s>]/g) ?? []).length === 1, 'collab detail exactly one h1');
  const sceneSlug = Object.values(slugs.scenes)[0];
  const scene = read(`scenes/${sceneSlug}/index.html`);
  ok((scene.match(/<h1[\s>]/g) ?? []).length === 1, 'scene detail exactly one h1');
}

/* ---- share-QR short links cover every detail record ---- */
{
  const registry = JSON.parse(fs.readFileSync('data/shortlinks.json', 'utf8'));
  const byKey = new Map(Object.entries(registry.codes).map(([code, key]) => [key, code]));
  let missing = 0;
  let total = 0;
  for (const [section, ids] of Object.entries(detailRecordIds())) {
    for (const id of ids) {
      total++;
      const code = byKey.get(`${section}:${id}`);
      if (!code || !exists(`s/${code}/index.html`)) missing++;
    }
  }
  ok(missing === 0, `every detail record has a short-link stub (${total} records)`);
}

/* ---- slug completeness + raw-id redirect stubs ----
   Every detail record has a slug (validate-data gate), and
   records backfilled after their raw-id URL was live keep a
   stub per locale from the old URL to the slug URL. */
{
  let missingSlug = 0;
  for (const [section, ids] of Object.entries(detailRecordIds())) {
    for (const id of ids) if (!slugs[section]?.[id]) missingSlug++;
  }
  ok(missingSlug === 0, 'every detail record has a slug entry');
  const redirects = JSON.parse(fs.readFileSync('data/slug-redirects.json', 'utf8'));
  let badStub = 0;
  let stubTotal = 0;
  for (const [section, map] of Object.entries(redirects)) {
    for (const [oldId, slug] of Object.entries(map)) {
      for (const locale of ['', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'es', 'fr']) {
        stubTotal++;
        const prefixPath = locale ? `${locale}/` : '';
        const stub = exists(`${prefixPath}${section}/${oldId}/index.html`)
          ? read(`${prefixPath}${section}/${oldId}/index.html`) : '';
        if (!stub.includes(`url=/${prefixPath}${section}/${slug}/`)) badStub++;
      }
    }
  }
  ok(badStub === 0, `raw-id slug-redirect stubs cover every locale (${stubTotal} stubs)`);
}

/* ---- collab category pagination + related links ---- */
{
  const cats = ['brands', 'fashion', 'games', 'travel', 'products', 'events'];
  const byCat = {};
  for (const r of listedCollabs) {
    (byCat[r.category] ??= []).push(r.id);
  }
  const reachable = new Set();
  let categoryPages = 0;
  for (const cat of cats) {
    const pages = Math.ceil(byCat[cat].length / 30);
    for (let n = 1; n <= pages; n++) {
      const rel = n <= 1 ? `collab/${cat}/index.html` : `collab/${cat}/${n}/index.html`;
      ok(exists(rel), `collab category page ${rel}`);
      categoryPages++;
      const html = read(rel);
      for (const m of html.matchAll(/href="\/collab\/([^"/]+)\/"/g)) {
        if (!cats.includes(m[1])) reachable.add(m[1]);
      }
      ok((html.match(/<h1[\s>]/g) ?? []).length === 1, `${rel} exactly one h1`);
    }
  }
  const expected = new Set(
    listedCollabs.map(({ id }) => slugs.collab[id] ?? id),
  );
  ok(
    reachable.size === expected.size &&
      [...expected].every((slug) => reachable.has(slug)),
    `all ${expected.size} collab records reachable via static category pages (${categoryPages} pages)`,
  );
  const collabHome = read('collab/index.html');
  ok(collabHome.includes('href="/collab/brands/"'), 'collab list links category pages');
  ok(
    collabHome.includes('href="/collab/" data-group="collab" data-target="co-all" aria-pressed="true"') &&
      !collabHome.includes('cat=all&region=all'),
    'collab default all view at clean URL, no explicit all query',
  );
  const viewsSitemap = read('sitemap/views.xml');
  ok(viewsSitemap.includes('https://eva.huanxiang.io/collab/brands/2/'), 'sitemap lists collab category page 2');
  ok(viewsSitemap.includes('https://eva.huanxiang.io/zh-Hant/collab/events/'), 'sitemap lists localised collab category page');
  const locs = [...viewsSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  ok(new Set(locs).size === locs.length, 'views sitemap has no duplicate URLs');
  for (const lang of ['en', 'zh-Hant', 'ja']) {
    const detailPage = read(`${prefix(lang)}collab/${slugs.collab.f26}/index.html`);
    const related = detailPage.match(/class="relatedlinks"[\s\S]*?<\/nav>/)?.[0] ?? '';
    const hrefs = [...related.matchAll(/href="[^"]+"/g)];
    ok(hrefs.length >= 5, `${lang} collab detail server-renders >=5 related links (${hrefs.length})`);
  }
}

/* ---- no fan-club branding on view pages ---- */
for (const lang of LANGS) {
  for (const view of ['home', 'about', 'official']) {
    const html = read(
      view === 'home'
        ? `${prefix(lang)}index.html`
        : `${prefix(lang)}${view}/index.html`,
    );
    ok(
      !/\bFan\b|粉絲|影迷/.test(html),
      `${lang} ${view} no Fan/粉絲/影迷 wording`,
    );
  }
}
ok(!home.includes('_next') && !home.includes('__NEXT_DATA__'), 'no Next runtime markers');

/* ---- client bundle: localStorage/sessionStorage keys ---- */
const astroAssets = fs.readdirSync(path.join(D, '_astro'));
/* The client entry may be a small shim re-exporting a hashed
   chunk, and several client.* assets can exist; the one the home
   page actually loads is the entry. */
const mainJs =
  home.match(/src="?\/_astro\/(client\.[^" >]+\.js)/)?.[1] ??
  astroAssets.find((f) => f.startsWith('client.') && f.endsWith('.js'));
ok(!!mainJs, 'client JS bundle present');
const js = read(`_astro/${mainJs}`);
/* Storage keys may live in lazy chunks (report, share, ...). */
const allJs = astroAssets
  .filter((f) => f.endsWith('.js'))
  .map((f) => read(`_astro/${f}`))
  .join('\n');
/* Entry may be a shim; content checks run over every chunk. */
const jsAll = js + '\n' + allJs;
for (const key of [
  'eva-lang',
  'eva-font-size',
  'eva-bookmarks-v1',
  'eva-reports-v1',
  'eva-nav',
  'eva-jump',
  'eva-scroll-pos',
]) {
  ok(allJs.includes(key), `client JS keeps storage key ${key}`);
}
ok(
  allJs.includes('search/') && allJs.includes('manifest.json'),
  'client JS loads search shards',
);
/* Data base: production builds embed the versioned data CDN
   base (DATA_BASE env, set by pages.yml); local/CI builds fall
   back to the same-origin /data/ tree. */
if (process.env.DATA_BASE) {
  ok(
    allJs.includes(process.env.DATA_BASE),
    'client JS embeds the DATA_BASE data CDN version',
  );
  ok(
    allJs.includes('/current.json'),
    'client JS has the retired-version current.json fallback',
  );
} else {
  // The bundler can remove the version lookup when DATA_BASE is empty.
  ok(/["'`]\/data\//.test(allJs), 'client JS uses root-relative /data/ URLs');
  ok(!allJs.includes('data.cdn.huanxiang.io/v1/'), 'local build uses no versioned data CDN');
}
ok(home.includes(`src="/_astro/${mainJs}"`) || home.includes(`src=/_astro/${mainJs}`), 'home loads client JS');
const homeStyles = Array.from(
  home.matchAll(/<link rel="stylesheet" href="\/(_astro\/[^"]+\.css)"/g),
  ([, file]) => file,
);
ok(homeStyles.length > 0 && homeStyles.every(exists), 'all home CSS assets exist');

/* ---- responsive images + font stacks ---- */
{
  const css = homeStyles.map(read).join('\n');
  ok(
    css.includes('--serif:') &&
      css.includes('"Shippori Mincho B1","Songti TC"') &&
      css.includes('"Shippori Mincho B1","Noto Serif SC"') &&
      css.includes('"Shippori Mincho B1","Noto Serif KR"'),
    'headings retain the display font stack with local Noto Serif SC/KR fallback',
  );
  ok(
    !home.includes('fonts.googleapis.com') &&
      !home.includes('fonts.gstatic.com'),
    'home loads no Google Fonts stylesheet',
  );
  /* Font subsets are sliced by site charset: every character in each
     committed manifest must be covered by a unicode-range in the
     built CSS, and every referenced subset file must exist. */
  const allCss = fs
    .readdirSync(path.join(D, '_astro'))
    .filter((f) => f.endsWith('.css'))
    .map((f) => read(`_astro/${f}`))
    .join('');
  ok(
    !allCss.includes('fonts.googleapis.com') &&
      !allCss.includes('fonts.gstatic.com'),
    'built CSS references no Google Fonts hosts',
  );
  /* Uncropped contain surfaces are centred: a contain rule
     without object-position:center inherits cover-era focal
     positioning (e.g. .gallery figure img center 25%) and the
     letterbox goes lopsided (manga gallery, 2026-12-21). */
  {
    const containRules = allCss.match(/\{[^{}]*object-fit:\s*contain[^{}]*\}/g) ?? [];
    ok(containRules.length > 0, 'built CSS has contain image rules');
    ok(
      containRules.every((r) => /object-position:\s*center/.test(r)),
      'every contain rule centres with object-position:center',
    );
    ok(
      allCss.includes('.newsgallery .newsgalimg') &&
        allCss.includes('--newsgalcap'),
      'detail gallery row-equal backdrop CSS present',
    );
  }
  for (const [key, family] of [
    ['shippori', 'Shippori Mincho B1'],
    ['notoserifsc', 'Noto Serif SC'],
    ['notoserifkr', 'Noto Serif KR'],
  ]) {
    const fontManifest = JSON.parse(
      fs.readFileSync(`scripts/fonts/${key}-charset.json`, 'utf8'),
    );
    const faces = [
      ...allCss.matchAll(
        new RegExp(
          `font-family:"?${family}"?;src:url\\(([^)]+)\\)[^}]*unicode-range:([^}]+)\\}`,
          'g',
        ),
      ),
    ];
    ok(
      faces.length === fontManifest.files,
      `built CSS carries every ${family} subset face`,
    );
    const covered = new Set();
    for (const [, url, ranges] of faces) {
      ok(exists(url.slice(1)), `${family} subset exists: ${url}`);
      for (const part of ranges.split(',')) {
        const range = part.trim().replace('U+', '');
        if (range.includes('-')) {
          const [a, b] = range.split('-');
          for (let cp = parseInt(a, 16); cp <= parseInt(b, 16); cp++) {
            covered.add(cp);
          }
        } else if (range) {
          covered.add(parseInt(range, 16));
        }
      }
    }
    ok(
      [...fontManifest.characters].every((ch) =>
        covered.has(ch.codePointAt(0)),
      ),
      `${family} subsets cover the whole site charset manifest`,
    );
  }
  const collabList = read('zh-Hant/collab/index.html');
  /* Srcset descriptors state the derivatives' actual widths
     (data/cdn-image-sizes.json), never a nominal 1600w for a
     narrower file; images at most 480px wide offer one
     candidate. */
  const cdnSizes = JSON.parse(
    fs.readFileSync('data/cdn-image-sizes.json', 'utf8'),
  );
  let srcsetChecked = 0;
  let srcsetNarrow = 0;
  /* The collab list's first page may carry only two-image cards
     (no srcset by design); scan the news and impact lists too. */
  const srcsetPages =
    collabList +
    read('zh-Hant/news/index.html') +
    read('zh-Hant/impact/index.html');
  for (const m of srcsetPages.matchAll(/srcset="([^"]+)"/g)) {
    for (const part of m[1].split(', ')) {
      const cand = part.match(
        /^https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/(480|1600)\/(img-[0-9a-f]{32})\.webp (\d+)w$/,
      );
      if (!cand) continue;
      const actual = cdnSizes[cand[2]]?.[0];
      ok(actual !== undefined, `cdn size recorded for ${cand[2]}`);
      const expected = cand[1] === '480' ? Math.min(480, actual) : actual;
      ok(
        Number(cand[3]) === expected,
        `srcset descriptor ${cand[3]}w is the actual ${cand[1]} derivative width of ${cand[2]}`,
      );
      srcsetChecked++;
      if (cand[1] === '1600' && actual < 1600) srcsetNarrow++;
    }
  }
  ok(srcsetChecked > 0, `list srcset candidates checked (${srcsetChecked})`);
  ok(
    srcsetNarrow > 0,
    `list srcset states sub-1600 actual widths (${srcsetNarrow})`,
  );
  /* Two-image collab cards: single 480px URL, no srcset, and the
     blurred backdrop (--img) is that same URL, so high-DPR
     phones download one derivative, not two. */
  const twoBlocks = [
    ...collabList.matchAll(/cardimgs two">([\s\S]*?)<\/div>/g),
  ].map((m) => m[1]);
  ok(twoBlocks.length > 0, `two-image collab cards present (${twoBlocks.length})`);
  const firstPair = collabList.match(/<div class="cardimgs two">([\s\S]*?)<\/div>/);
  if (firstPair && collabList.indexOf('class="cardimgs') === firstPair.index + 5) {
    ok((firstPair[1].match(/fetchpriority="high"/g) ?? []).length === 2,
      'both images of the leading pair load eagerly');
  }
  let twoCdn = 0;
  for (const block of twoBlocks) {
    ok(!block.includes('srcset='), 'two-image collab card has no srcset');
    for (const fig of block.matchAll(
      /--img:url\('([^']+)'\)"><img src="([^"]+)"/g,
    )) {
      ok(fig[1] === fig[2], 'two-image backdrop and foreground share one URL');
      if (fig[2].includes('.cdn.huanxiang.io')) {
        ok(
          fig[2].includes('/480/'),
          'two-image collab card loads the 480px derivative',
        );
        twoCdn++;
      }
    }
  }
  ok(twoCdn > 0, `two-image CDN cards checked (${twoCdn})`);
  ok(
    !collabList.includes('data-full='),
    'collab list images do not duplicate the full URL in data-full',
  );
  ok(
    !/--img:url\('https:\/\/[^']+\/1600\//.test(collabList),
    'collab list blurred backdrops use the 480px derivative',
  );
  const newsDetail = read(
    'news/evangelion-1-11-you-are-not-alone-announced/index.html',
  );
  ok(
    /<aside class="detailside" data-side-lazy="news" aria-label="[^"]*"><\/aside>/.test(
      newsDetail,
    ),
    'news detail carries the empty lazy sidebar placeholder',
  );
}

/* ---- search + list shards ---- */
const newsSearchPaths = new Map(
  Object.entries(JSON.parse(fs.readFileSync('data/news-search-idx.json', 'utf8')))
    .map(([id, idx]) => [idx, `/news/${slugs.news[id] ?? id}/`]),
);
for (const lang of LANGS) {
  const manifest = JSON.parse(read(`data/search/${lang}/manifest.json`));
  ok(manifest.total > newsCount, `${lang} search shard total ${manifest.total}`);
  const pendingPaths = new Map(newsSearchPaths);
  for (const shard of manifest.shards) {
    for (const hit of JSON.parse(read(`data/search/${lang}/${shard}`))) {
      if (hit[1] !== 'news') continue;
      const idx = hit[0];
      assert.strictEqual(hit[8], pendingPaths.get(idx), `${lang} news search URL at ${idx}`);
      pendingPaths.delete(idx);
    }
  }
  ok(pendingPaths.size === 0, `${lang} news search covers all public URLs`);
  ok(exists(`data/list/news/${lang}/manifest.json`), `${lang} news list shards`);
  ok(exists(`data/list/collab/${lang}/manifest.json`), `${lang} collab list shards`);
}

/* ---- deduped shards, bookmarks, chunks, date rule ---- */
{
  const newsManifest = {
    ...JSON.parse(read('data/list/news/shared.json')),
    ...JSON.parse(read('data/list/news/en/manifest.json')),
  };
  ok(
    newsManifest.filters['all-all'].length === newsCount,
    'news manifest all-all positions = news count',
  );
  ok(
    newsManifest.filters['goods-cn'].length > 0 &&
      newsManifest.filters['goods-cn'].length < newsCount,
    'news manifest filtered positions subset',
  );
  const block0 = JSON.parse(read('data/list/news/en/items/0.json'));
  ok(block0.length === newsManifest.blockSize, 'news item block size');
  /* Tuple order: [id, slug, cat, regions, searchIdx, image,
     publishedAt, releaseAt, eventPeriod, publishedStatus, ...,
     imageSize] */
  ok(
    Array.isArray(block0[0]) &&
      /^\d{4}-\d{2}-\d{2}$/.test(block0[0][6]) &&
      block0[0].length === 14,
    'news shard tuple date model (publishedAt/eventPeriod, no sources)',
  );
  ok(
    newsManifest.labels.date?.published &&
      newsManifest.labels.date?.period,
    'news manifest carries shared date labels',
  );
  const collabManifest = {
    ...JSON.parse(read('data/list/collab/shared.json')),
    ...JSON.parse(read('data/list/collab/en/manifest.json')),
  };
  const collabItems = JSON.parse(read('data/list/collab/en/items.json'));
  ok(collabItems.length === listedCollabs.length, 'collab items stored once');
  ok(
    collabManifest.filters['all-all'].length === listedCollabs.length &&
      Object.keys(collabManifest.filters).length === 7 * 8,
    'collab combined category x region filter positions',
  );
  ok(
    collabManifest.filters['brands-jp'].length <=
      collabManifest.filters['brands-all'].length &&
      collabManifest.filters['brands-jp'].every((pos) =>
        collabManifest.filters['all-jp'].includes(pos),
      ),
    'collab AND filter is the intersection of its sides',
  );
  const searchManifest = JSON.parse(read('data/search/en/manifest.json'));
  const firstShard = JSON.parse(
    read(`data/search/en/${searchManifest.shards[0]}`),
  );
  ok(
    Array.isArray(firstShard[0]) && firstShard[0].length === 11,
    'search shard tuple entries',
  );
  const bookmarksEn = JSON.parse(read('data/bookmarks/en.json'));
  ok(
    Object.keys(bookmarksEn).length > newsCount,
    'bookmarks per-language file',
  );
  ok(
    typeof Object.values(bookmarksEn)[0][1] === 'string',
    'bookmark title single language',
  );
  const chunks = fs.readdirSync(path.join(D, '_astro'));
  ok(
    chunks.some((f) => f.startsWith('bookmarks.')) &&
      chunks.filter((f) => f.startsWith('bookmarks.')).every((f) =>
        fs.statSync(path.join(D, '_astro', f)).size < 20000),
    'no all-language bookmarks chunk',
  );
  ok(chunks.some((f) => f.startsWith('share.')), 'share lazy chunk');
  ok(chunks.some((f) => f.startsWith('masonry.')), 'masonry lazy chunk');
  ok(chunks.some((f) => f.startsWith('report.')), 'report lazy chunk');
  for (const [chunk, limit] of Object.entries({
    boot: 4000, client: 20000, 'page-runtime': 30000, lists: 24000, offline: 12000,
  })) {
    const size = chunks.filter((name) => name.startsWith(chunk + '.') && name.endsWith('.js'))
      .reduce((total, name) => total + fs.statSync(path.join(D, '_astro', name)).size, 0);
    ok(size > 0 && size < limit, chunk + ' JS ' + size + ' bytes');
  }
  ok(jsAll.includes('subnavwrap'), 'client subnav overflow affordance');
  ok(jsAll.includes('rpModal') && jsAll.includes('lightbox'), 'client injects overlays');
  const pilgrimage = read('pilgrimage/index.html');
  ok(pilgrimage.includes('pilgrimage-map') && pilgrimage.includes('.css'), 'pilgrimage keeps MapLibre CSS');
  ok(!home.includes('pilgrimage-map'), 'home has no MapLibre CSS/JS');
  const sw = read('sw.js');
  ok(/VERSION = '[a-f0-9]{12}'/.test(sw), 'service worker build identity');
  ok(!sw.includes('/_next/'), 'sw has no Next asset rule');
  ok(
    sw.includes('trimCache') &&
      sw.includes('PAGE_LIMIT = 60') &&
      sw.includes('ASSET_LIMIT'),
    'sw cache size caps with trim',
  );
  ok(
    sw.includes("name.startsWith('eva-shell-')"),
    'sw only deletes its own caches',
  );
  ok(sw.includes('safePut'), 'sw cache writes tolerate quota failures');
  /* Search haystacks are built once per shard at decode time;
     publishing only merges slot references. */
  const clientSrc = fs.readFileSync('src/scripts/client.ts', 'utf8');
  const searchSrc = fs.readFileSync('lib/search-ui.ts', 'utf8');
  ok(
    searchSrc.includes('haystacks: data.map(') &&
      !/function publishSearchIndex\(\)[^}]*toLowerCase/.test(searchSrc),
    'search haystacks built incrementally per shard',
  );
  const lightboxSrc = fs.readFileSync('lib/lightbox.ts', 'utf8');
  ok(
    lightboxSrc.includes('CDN_IMG_RE') &&
      lightboxSrc.includes('1600${cdn[2]}'),
    'lightbox derives the 1600px derivative from the URL pattern',
  );
  /* JS split: search/lightbox are lazy chunks behind thin
     triggers, bookmark ids load from the data CDN, and the
     client dictionary is one language at a time. */
  ok(
    clientSrc.includes("import('../../lib/search-ui')") &&
      clientSrc.includes("import('../../lib/lightbox')") &&
      !clientSrc.includes('function renderSearch') &&
      !clientSrc.includes('function renderLightbox'),
    'search and lightbox lazy-loaded behind thin triggers',
  );
  const pageRuntimeSrc = fs.readFileSync('lib/page-runtime.ts', 'utf8');
  ok(
    !pageRuntimeSrc.includes('bookmark-ids.json') &&
      pageRuntimeSrc.includes("fetchDataJson<string[]>('bookmarks/ids.json'"),
    'bookmark ids fetched lazily, not bundled',
  );
  const bootSrc = fs.readFileSync('src/scripts/boot.ts', 'utf8');
  const i18nSrc = fs.readFileSync('lib/i18n.ts', 'utf8');
  ok(
    bootSrc.includes('data/i18n-runtime/${dictLang}.json') &&
      !i18nSrc.includes("from '../data/i18n-runtime.json'"),
    'client dictionary split per language',
  );
  /* CI wiring: interactive suite in ci.yml (local /data mode,
     no secrets), data CDN deploy + per-category dist report
     with the size gate in pages.yml. */
  const ciYml = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  ok(ciYml.includes('npm run test:interactive'), 'ci runs interactive tests');
  ok(
    !ciYml.includes('CLOUDFLARE') && !ciYml.includes('wrangler'),
    'ci needs no Cloudflare secret (local data mode)',
  );
  const pagesYml = fs.readFileSync('.github/workflows/pages.yml', 'utf8');
  ok(
    pagesYml.includes('950000000') &&
      pagesYml.includes('850000000') &&
      pagesYml.includes('cancel-in-progress: false') &&
      pagesYml.includes('timeout: 600000'),
    'pages dist size gate and deploy settings kept',
  );
  ok(
    pagesYml.includes('stage-data-cdn.mjs') &&
      pagesYml.includes('DATA_BASE') &&
      pagesYml.includes('wrangler@4.176.0 pages deploy') &&
      pagesYml.includes('huanxiang-eva-data') &&
      pagesYml.includes('rm -rf dist/data'),
    'pages deploys versioned data to the CDN and drops it from dist',
  );
  ok(sw.includes('/shell/'), 'sw unversioned shell network-first');
  ok(sw.includes('/_astro/') && sw.includes('/data/'), 'sw cache strategies');
  ok(
    sw.includes('data.cdn.huanxiang.io') &&
      sw.includes('/v1/current.json'),
    'sw caches versioned CDN data, current.json network-first',
  );
  /* Data CDN staging: content hash is deterministic, _headers
     scopes CORS to the site and never lets the immutable rule
     match current.json, and the previous version is retained
     from the cache alongside the current one. */
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-data-cdn-'));
    const dataDir = path.join(tmp, 'data');
    const staging = path.join(tmp, 'staging');
    const cache = path.join(tmp, 'cache');
    fs.mkdirSync(path.join(dataDir, 'search', 'en'), { recursive: true });
    fs.writeFileSync(
      path.join(dataDir, 'search', 'en', 'manifest.json'),
      '{"shards":[]}\n',
    );
    const stage = () =>
      execFileSync(
        process.execPath,
        ['scripts/stage-data-cdn.mjs', dataDir, staging, '--cache', cache],
        { encoding: 'utf8' },
      );
    const hashOf = (out) => out.match(/data version ([a-f0-9]+)/)[1];
    const first = hashOf(stage());
    ok(hashOf(stage()) === first, 'data version hash is deterministic');
    fs.writeFileSync(
      path.join(dataDir, 'search', 'en', 'manifest.json'),
      '{"shards":["2026.json"]}\n',
    );
    const second = hashOf(stage());
    ok(second !== first, 'data version hash follows content');
    ok(
      fs.existsSync(path.join(staging, 'v1', first, 'search/en/manifest.json')) &&
        fs.existsSync(path.join(staging, 'v1', second, 'search/en/manifest.json')),
      'staging retains the previous data version',
    );
    const current = JSON.parse(
      fs.readFileSync(path.join(staging, 'v1', 'current.json'), 'utf8'),
    );
    ok(
      current.version === second &&
        current.base === `https://data.cdn.huanxiang.io/v1/${second}`,
      'current.json points at the current data version',
    );
    const headers = fs.readFileSync(path.join(staging, '_headers'), 'utf8');
    ok(
      headers.includes('/v1/current.json') &&
        headers.includes('max-age=60') &&
        headers.includes('/v1/:version/*') &&
        headers.includes('max-age=31536000, immutable') &&
        headers.split('Access-Control-Allow-Origin: https://eva.huanxiang.io')
          .length === 3,
      '_headers: immutable versions, short-lived current.json, site CORS',
    );
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  /* Client data fetching goes through lib/data-base.ts only:
     no hard-coded /data/ fetch paths remain in the runtime. */
  {
    const runtime = fs.readFileSync('lib/page-runtime.ts', 'utf8');
    ok(
      !runtime.includes("'/data/") && !runtime.includes('`/data/'),
      'page runtime fetches data via DATA_BASE only',
    );
    ok(
      !clientSrc.includes("'/data/") && !clientSrc.includes('`/data/'),
      'client fetches data via DATA_BASE only',
    );
    const dataBase = fs.readFileSync('lib/data-base.ts', 'utf8');
    ok(
      dataBase.includes('response.status !== 404') &&
        dataBase.includes('currentJsonUrl'),
      'data fetch falls back once on a retired-version 404',
    );
  }
  /* Date model: publishedAt is the earliest source
     date; eventPeriod is separate; no legacy date field. */
  const record = JSON.parse(
    fs.readFileSync('data/news/eva-10005.json', 'utf8'),
  );
  ok(!('date' in record), 'news record has no legacy date field');
  ok(
    ['confirmed', 'provisional', 'unconfirmed'].includes(
      record.publishedStatus,
    ) &&
      record.sources.every((src) => 'publishedAt' in src),
    'news record publishedStatus + per-source publishedAt',
  );
  const publishedAt = record.publishedAt;
  ok(
    detail.includes(`article:published_time" content="${publishedAt}"`) ||
      requote(read(`news/${newsSlug}/index.html`)).includes(
        `datetime="${publishedAt}"`,
      ),
    'detail published date is publishedAt',
  );
  ok(
    read('feed-archive.xml').includes(
      `<pubDate>${new Date(publishedAt + 'T00:00:00Z').toUTCString()}</pubDate>`,
    ),
    'archive feed pubDate is publishedAt',
  );
  /* A record with an event period shows both dates, separately
     labelled, and the period never becomes the publish date. */
  /* Collab tuple: [id, slug, cat, regions, searchIdx,
     unconfirmed, publishedAt, releaseAt, publishedStatus,
     eventPeriod, ...]; eventPeriod is [start, end]. */
  const withPeriodTuple = collabItems.find(
    (item) => item[9]?.[0] && item[6],
  );
  const withPeriod = withPeriodTuple && {
    slug: withPeriodTuple[1],
    publishedAt: withPeriodTuple[6],
    eventPeriod: { start: withPeriodTuple[9][0] },
  };
  ok(Boolean(withPeriod), 'collab shard has eventPeriod records');
  if (withPeriod) {
    const collabDetail = requote(read(`collab/${withPeriod.slug}/index.html`));
    ok(
      collabDetail.includes('class="dateline"') &&
        collabDetail.includes(`datetime="${withPeriod.publishedAt}"`) &&
        collabDetail.includes(
          `datetime="${withPeriod.eventPeriod.start}"`,
        ),
      'collab detail dateline separates publishedAt and eventPeriod',
    );
  }
  /* Source display rule: list cards show no sources; detail
     pages show every source with its publishedAt. */
  ok(
    !read('news/index.html').includes('class="offlinks"'),
    'news list cards show no sources',
  );
  ok(
    !read('collab/index.html').includes('class="offlinks"'),
    'collab list cards show no sources',
  );
  ok(
    !read('impact/index.html').includes('class="offlinks"'),
    'impact list cards show no sources',
  );
  ok(
    Array.isArray(block0[0]) && Array.isArray(collabItems[0]),
    'list shards carry no sources',
  );
  /* Published date shows once per card: in the labelled
     dateline only, never again as an image caption. */
  ok(
    !read('news/index.html').includes('<figcaption><time'),
    'news list cards show the published date only in the dateline',
  );
  const newsDetailHtml = requote(read(`news/${newsSlug}/index.html`));
  ok(
    !newsDetailHtml.includes('<figcaption><time'),
    'news detail shows the published date only in the dateline',
  );
  ok(
    newsDetailHtml.includes('class="offlinks"') &&
      record.sources.every(
        (src) =>
          newsDetailHtml.includes(src.label) &&
          (!src.publishedAt || newsDetailHtml.includes(src.publishedAt)),
      ),
    'news detail shows sources with publishedAt',
  );
  if (withPeriod) {
    const collabDetailHtml = requote(read(`collab/${withPeriod.slug}/index.html`));
    ok(
      collabDetailHtml.includes('class="offlinks"'),
      'collab detail shows sources',
    );
  }
  /* Cross-links: any record carrying related[] must render
     related links on its detail page (split records). */
  const relatedRecords = [];
  for (const section of ['news', 'collab']) {
    for (const file of fs.readdirSync(`data/${section}`)) {
      const r = JSON.parse(
        fs.readFileSync(`data/${section}/${file}`, 'utf8'),
      );
      if (r.related?.length) relatedRecords.push([section, r]);
    }
  }
  for (const [section, r] of relatedRecords.slice(0, 3)) {
    const slug = slugs[section][r.id] ?? r.id;
    ok(
      requote(read(`${section}/${slug}/index.html`)).includes(
        'class="relatedlinks"',
      ),
      `${section} detail renders related cross-links`,
    );
  }
  if (!relatedRecords.length) {
    ok(
      fs
        .readFileSync('lib/details.ts', 'utf8')
        .includes('relatedLinksHtml'),
      'related cross-link rendering present (no related data yet)',
    );
  }
  /* releaseAt: single-day release date, separate from
     publishedAt and eventPeriod, shown in the dateline. */
  ok(
    newsManifest.labels.date?.release,
    'manifest carries release-date label',
  );
  const withRelease = block0.find((item) => item[7]);
  if (withRelease) {
    ok(
      /^\d{4}-\d{2}-\d{2}$/.test(withRelease[7]),
      'shard releaseAt is a full date',
    );
  }
  const zhDetail = requote(read(`zh-Hant/news/${newsSlug}/index.html`));
  ok(
    zhDetail.includes('發佈日期') || zhDetail.includes('发布日期'),
    'zh-Hant detail dateline label localised',
  );
}

/* ---- feeds, sitemap, manifest, robots, 404, stubs ---- */
for (const f of ['feed.xml', 'zh-Hant/feed.xml', 'ja/feed.xml']) {
  const x = read(f);
  ok(
    x.startsWith('<?xml') && (x.match(/<item>/g) ?? []).length === 100,
    `${f} 100 items`,
  );
}
ok(
  (read('feed-archive.xml').match(/<item>/g) ?? []).length === detailTotal,
  `archive feed all ${detailTotal} detail items`,
);
const sitemapIndex = read('sitemap.xml');
ok(sitemapIndex.includes('<sitemapindex'), 'sitemap index');
ok(
  (sitemapIndex.match(/<sitemap>/g) ?? []).length >= 3,
  'sitemap index shards',
);
const viewsShard = read('sitemap/views.xml');
const collabCatPages = (() => {
  const byCat = {};
  for (const r of listedCollabs) {
    byCat[r.category] = (byCat[r.category] ?? 0) + 1;
  }
  return Object.values(byCat).reduce((sum, n) => sum + Math.ceil(n / 30), 0);
})();
ok(
  (viewsShard.match(/<url>/g) ?? []).length ===
    (VIEWS.length - 2 + NEWS_PAGES - 1 + collabCatPages) * LANGS.length,
  'sitemap views shard url count including canonical news and collab pages',
);
ok(!viewsShard.includes('feed.xml'), 'sitemap excludes feeds');
ok(!viewsShard.includes('/downloads/'), 'sitemap excludes offline cache page');
ok(!viewsShard.includes('/bookmarks/'), 'sitemap excludes bookmarks page');
ok(!viewsShard.includes('hreflang'), 'sitemap loc+lastmod only, no hreflang');
const contentShard = read('sitemap/content.xml');
ok(
  (contentShard.match(/<url>/g) ?? []).length ===
    (detailTotal - newsCount) * LANGS.length,
  'sitemap content shard url count',
);
const robotsTxt = read('robots.txt');
ok(robotsTxt.includes('Sitemap: https://eva.huanxiang.io/sitemap.xml'), 'robots sitemap');
ok(
  robotsTxt.includes('Disallow: /*?*cat=') &&
    robotsTxt.includes('Disallow: /*?*region='),
  'robots blocks faceted filter URLs',
);
ok(!exists('yue/index.html'), 'yue locale removed');
ok(!home.includes('hreflang="yue"'), 'home has no yue hreflang');
const manifest = JSON.parse(read('manifest.webmanifest'));
ok(manifest.name === 'EVA Archive' && manifest.icons.length === 4, 'PWA manifest');
const notFound = read('404.html');
ok(
  notFound.includes('noindex') &&
    notFound.includes('404') &&
    notFound.includes('nf-nav'),
  '404 shows a proper not-found page with nav (no silent home bounce)',
);
ok(
  notFound.includes('LOCALES') && notFound.includes('location.replace'),
  '404 collapses duplicated locale prefixes to the single-locale URL',
);
ok(exists('sw.js') && exists('offline.html') && exists('CNAME'), 'PWA shell files copied');
for (const lang of LANGS) {
  ok(exists(`assets/images/og-${lang}.png`), `og image ${lang}`);
}
ok(
  !exists('zh-Hant/news/eva-10005/index.html'),
  'legacy code-id URLs have no redirect stub (removed 2026-12-20)',
);
ok(
  !exists(`impact/${collabSlug}/index.html`),
  'moved collab impact URLs have no redirect stub (removed 2026-12-20)',
);

/* ---- internal links on sample pages resolve ---- */
for (const sample of ['index.html', `zh-Hant/news/${newsSlug}/index.html`, 'zh-Hant/collab/index.html']) {
  const html = read(sample);
  const hrefs = [
    ...new Set(
      [...html.matchAll(/href="?([^"#\s>]+)"?/g)]
        .map((m) => m[1])
        .filter((href) => href.startsWith('/')),
    ),
  ].slice(0, 60);
  for (const href of hrefs) {
    const pathOnly = href.split(/[?#]/)[0];
    const p = pathOnly.endsWith('/')
      ? pathOnly.slice(1) + 'index.html'
      : pathOnly.slice(1);
    ok(exists(p), `${sample} link ${href}`);
  }
}

/* ---- no duplicated locale prefixes in generated links ---- */
for (const sample of [
  `zh-Hant/news/${newsSlug}/index.html`,
  `zh-Hant/collab/${collabSlug}/index.html`,
  'zh-Hant/collab/index.html',
  'ja/news/index.html',
]) {
  const html = read(sample);
  ok(
    !/\/(zh-Hant|yue|zh-Hans|en|ja|ko|es|fr)\/(zh-Hant|yue|zh-Hans|en|ja|ko|es|fr)\//.test(
      html,
    ),
    `${sample} has no duplicated locale prefix links`,
  );
}

/* ---- entity internal links (lib/entity-links.ts) ---- */
{
  const entityHrefs = (html) =>
    [...html.matchAll(/class="entitylink" href="([^"]+)"/g)].map((m) => m[1]);
  /* Editorial views link first mentions, once per entity, with
     locale-correct hrefs. */
  for (const [sample, prefixPath] of [
    ['zh-Hant/analysis/index.html', '/zh-Hant/'],
    ['story/index.html', '/'],
    ['ja/rebuild/index.html', '/ja/'],
    ['ko/episodes/index.html', '/ko/'],
    ['fr/manga/index.html', '/fr/'],
  ]) {
    const hrefs = entityHrefs(read(sample));
    ok(hrefs.length > 0, `${sample} has entity links`);
    ok(
      new Set(hrefs).size === hrefs.length,
      `${sample} entity links are first-mention only`,
    );
    ok(
      hrefs.every((href) => href.startsWith(prefixPath)),
      `${sample} entity hrefs are locale-correct`,
    );
  }
  for (const prefix of ['', 'zh-Hant/', 'zh-Hans/', 'ja/', 'ko/', 'es/', 'fr/']) {
    for (const view of ['watch', 'episodes', 'story']) {
      const page = read(prefix + view + '/index.html');
      ok(!/<a class="entitylink"[^>]*>[^\p{L}<]+<\/a>/u.test(page),
        prefix + view + ' never links standalone dates or numbers');
    }
  }
  const episodes = read('zh-Hant/episodes/index.html').match(/<details class="ep"[^>]*>[\s\S]*?<\/details>/g) ?? [];
  ok(episodes.length === 26 && episodes.every((episode) =>
    entityHrefs(episode).every((href) => !episode.includes(`<a href="${href}"`))),
  'episode prose avoids duplicate links to dedicated references');
  /* A detail page never entity-links to itself, but links others. */
  const shinji = read('ja/people/shinji-ikari/index.html');
  const shinjiHrefs = entityHrefs(shinji);
  ok(shinjiHrefs.length > 0, 'people detail page links other entities');
  ok(
    !shinjiHrefs.includes('/ja/people/shinji-ikari/'),
    'people detail page has no entity self-link',
  );
  const unit01 = read('ko/codex/unit-01/index.html');
  ok(
    !entityHrefs(unit01).includes('/ko/codex/unit-01/'),
    'codex detail page has no entity self-link',
  );
  /* Out of scope: news listing and quiz carry no entity links. */
  ok(
    entityHrefs(read('news/index.html')).length === 0,
    'news listing has no entity links',
  );
  ok(
    entityHrefs(read('quiz/index.html')).length === 0,
    'quiz has no entity links',
  );
  /* No nested anchors anywhere on a linked page. */
  const story = read('story/index.html');
  ok(
    !/<a [^>]*>(?:(?!<\/a>)[\s\S])*<a /.test(story),
    'story page has no nested links',
  );
}

/* ---- internal href resolution + slim metadata + prefs ----
   Legacy id hrefs in record bodies resolve to current slug URLs
   at render time (lib/slugs.ts + lib/localize.ts); the full-site
   gate is scripts/check-internal-links.mjs in CI. */
{
  const slugOf = (section, id) => slugs[section]?.[id] ?? id;
  /* eva-* legacy id, English + localised prefix. */
  const srcEn = read(`news/${slugOf('news', 'eva-24093')}/index.html`);
  ok(
    srcEn.includes(`href="/news/${slugOf('news', 'eva-25105')}/"`),
    'legacy /news/eva-25105/ href resolves to slug URL',
  );
  ok(!srcEn.includes('/news/eva-25105/'), 'no legacy id href remains (en)');
  const srcZh = read(`zh-Hant/news/${slugOf('news', 'eva-24093')}/index.html`);
  ok(
    srcZh.includes(`href="/zh-Hant/news/${slugOf('news', 'eva-25105')}/"`),
    'legacy id href resolves with locale prefix',
  );
  /* pick-n* legacy id. */
  const pickSrc = read(`news/${slugOf('news', 'eva-27531')}/index.html`);
  ok(
    pickSrc.includes(`href="/news/${slugOf('news', 'pick-n4')}/"`) &&
      !pickSrc.includes('/news/pick-n4/'),
    'legacy /news/pick-n4/ href resolves to slug URL',
  );
  /* weibo-* legacy id from a collab body. */
  const weiboSrc = read(`collab/${slugOf('collab', 'b283')}/index.html`);
  ok(
    !weiboSrc.includes('/news/weibo-fun4yeah-yesterdays-light-wave1-20260321/'),
    'legacy weibo-* href resolves away from the old id',
  );
  /* Relative ../<id>/ href on a collab page means the news record. */
  const relSrc = read(`collab/${slugOf('collab', 'e149')}/index.html`);
  ok(
    relSrc.includes(`href="/news/${slugOf('news', 'eva-28313')}/"`) &&
      !relSrc.includes('../eva-28313/'),
    'relative ../eva-28313/ href resolves across sections',
  );
  /* Codex dictionary keys link to the org-/place- record slugs. */
  const codexList = read('codex/index.html');
  for (const [key, id] of [
    ['seele', 'org-seele'],
    ['gehirn', 'org-gehirn'],
    ['apartment', 'place-apartment'],
  ]) {
    ok(
      codexList.includes(`href="/codex/${slugOf('codex', id)}/"`) &&
        !codexList.includes(`href="/codex/${key}/"`),
      `codex ${key} card links to ${slugOf('codex', id)}`,
    );
  }
  /* External source links are never rewritten. */
  ok(
    /href="https:\/\/(?!eva\.huanxiang\.io)/.test(srcEn),
    'external hrefs stay external',
  );

  /* Slim detail pages carry x-default + full OG set, with
     og:url identical to the canonical and locale per language. */
  for (const [sample, locale] of [
    [`news/${slugOf('news', 'eva-24093')}/index.html`, 'en_US'],
    [`zh-Hant/news/${slugOf('news', 'eva-24093')}/index.html`, 'zh_HK'],
    [`collab/${slugOf('collab', 'b283')}/index.html`, 'en_US'],
  ]) {
    const html = read(sample);
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    ok(html.includes('hreflang="x-default"'), `${sample} slim x-default`);
    ok(
      canonical != null &&
        html.includes(`property="og:url" content="${canonical}"`),
      `${sample} slim og:url matches canonical`,
    );
    ok(
      /property="og:description" content="[^"]+"/.test(html),
      `${sample} slim og:description`,
    );
    ok(
      html.includes(`property="og:locale" content="${locale}"`),
      `${sample} slim og:locale ${locale}`,
    );
  }

  /* Preference redirect: homepage only. The shell asset (slim
     pages) and the inline init (view pages) must not carry the
     old deep-link redirect pattern. */
  for (const [label, text] of [
    ['shell/en.js', read('shell/en.js')],
    ['home', read('index.html')],
  ]) {
    ok(
      text.includes("location.pathname=='/'"),
      `${label} prefs redirect is homepage-only`,
    );
    ok(
      !text.includes('bookmarks|official'),
      `${label} prefs has no deep-link redirect pattern`,
    );
    ok(
      text.includes("s=='yue'"),
      `${label} prefs keeps legacy /yue/ redirect`,
    );
  }
}

console.log(`\n${pass} assertions passed`);
