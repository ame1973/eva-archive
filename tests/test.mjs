/**
 * Assertions against the Astro build output (dist/).
 *
 * Run after `npm run build:astro` (which also writes the redirect
 * stubs and sitemap index): `npm test`.
 *
 * Expected counts are derived from the data files, not hard-coded,
 * so adding news/collab records does not break the suite.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const D = 'dist';
let pass = 0;
const ok = (cond, msg) => {
  assert(cond, msg);
  pass++;
  console.log('ok -', msg);
};
const read = (p) => fs.readFileSync(path.join(D, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(D, p));

const LANGS = ['zh-Hant', 'yue', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr'];
const PREFIXED = LANGS.filter((l) => l !== 'en');
const VIEWS = JSON.parse(
  fs.readFileSync('data/navigation.json', 'utf8'),
).views;
const DETAIL_SECTIONS = ['news', 'codex', 'impact', 'collab', 'scenes', 'people'];
const slugs = JSON.parse(fs.readFileSync('data/slugs.json', 'utf8'));
const newsCount = fs
  .readdirSync('data/news')
  .filter((f) => f.endsWith('.json')).length;
const collabCount = fs
  .readdirSync('data/collab')
  .filter((f) => f.endsWith('.json')).length;
const NEWS_PAGES = Math.ceil(newsCount / 30);
/* Detail counts: news/collab from record files; the other sections
   are extracted from content partials and mirrored in slugs.json. */
const DETAIL_COUNTS = {
  news: newsCount,
  collab: collabCount,
  codex: Object.keys(slugs.codex).length,
  impact: Object.keys(slugs.impact).length,
  scenes: Object.keys(slugs.scenes).length,
  people: Object.keys(slugs.people).length,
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
      if (segs.length === 2 && DETAIL_SECTIONS.includes(segs[0])) {
        const size = fs.statSync(path.join(dir, entry.name)).size;
        if (size > 4000) {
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

/* ---- routes: every view x 8 locales ---- */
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
      DETAIL_COUNTS[section] + (section === 'news' ? NEWS_PAGES : 0);
    ok(
      realDetail[`${lang}:${section}`] === expected,
      `${lang} ${section} detail pages ${realDetail[`${lang}:${section}`]} = ${expected}` +
        (section === 'news' ? ' (incl. pagination)' : ''),
    );
  }
  ok(stubCount[lang] > 4000, `${lang} redirect stubs ${stubCount[lang]}`);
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
const newsList = read('news/index.html');
ok(
  (newsList.match(/class="card newscard"/g) ?? []).length === 30,
  'news list renders 30 cards',
);
ok(newsList.includes(`data-news-total="${newsCount}"`), 'news total attribute');
ok(
  newsList.includes(`data-news-pages="${NEWS_PAGES}"`),
  'news pages attribute',
);
const newsPage2 = read('news/2/index.html');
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
ok(/<title>[^<]*· 2<\/title>/.test(newsPage2), 'news page 2 title suffix');
const newsPage1 = read('news/1/index.html');
ok(
  newsPage1.includes(
    '<link rel="canonical" href="https://eva.huanxiang.io/news/">',
  ),
  'news page 1 canonicalises to /news/',
);

/* ---- metadata samples ---- */
const home = read('index.html');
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
ok(home.includes('static.cloudflareinsights.com/beacon.min.js'), 'cloudflare beacon');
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
  (jaStory.match(/og:locale:alternate/g) ?? []).length === 7,
  'ja og:locale:alternate x7',
);

const newsSlug = slugs.news['eva-10005'];
const detail = read(`zh-Hant/news/${newsSlug}/index.html`);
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
ok(detail.includes('data-detail-titles'), 'news detail data-detail attrs');
ok(detail.includes('class="detailside"'), 'news detail sidebar');
const ldBlocks = [...detail.matchAll(/application\/ld\+json">([^<]+)/g)].map(
  (m) => JSON.parse(m[1]),
);
ok(ldBlocks.length === 2, 'news detail two JSON-LD blocks (site + page)');
ok(
  ldBlocks[1]['@graph']?.[1]?.['@type'] === 'BreadcrumbList',
  'news detail breadcrumb JSON-LD',
);

const collabSlug = slugs.collab['b1'];
const collabDetail = read(`collab/${collabSlug}/index.html`);
ok(collabDetail.includes('data-collab-id="b1"'), 'collab detail card');
ok(
  collabDetail.includes(
    `<link rel="canonical" href="https://eva.huanxiang.io/collab/${collabSlug}/">`,
  ),
  'collab detail canonical',
);

const bookmarks = read('bookmarks/index.html');
ok(
  bookmarks.includes('name="robots" content="noindex,follow"'),
  'bookmarks noindex',
);

/* ---- shell ids/classes on every locale home ---- */
const SHELL_IDS = [
  'search', 'results', 'toolPanel', 'spoilToggle', 'spoilLabel', 'langSel',
  'bmToolbar', 'bmBadge', 'rpToolbar', 'pagehead', 'crumb', 'subnav', 'main',
  'rpModal', 'rpTitle', 'rpPage', 'rpQuote', 'rpDetail', 'rpGithub', 'rpCopy',
  'rpSave', 'rpClose', 'rpStatus', 'rpList', 'lightbox', 'lbCount', 'lbClose',
  'lbStage', 'lbPrev', 'lbImg', 'lbNext', 'lbCap', 'backTop',
];
for (const lang of LANGS) {
  const html = read(`${prefix(lang)}index.html`);
  for (const id of SHELL_IDS) {
    ok(html.includes(`id="${id}"`), `${lang} shell id ${id}`);
  }
  for (const cls of ['mainnav', 'toolbar', 'toolstoggle', 'sitefooter', 'footnav', 'skiplink']) {
    ok(html.includes(`class="${cls}"`), `${lang} shell class ${cls}`);
  }
  ok(html.includes('data-i18n="ui.title"'), `${lang} shell data-i18n`);
  ok(
    html.includes(`<option value="${lang}" lang="${lang}" selected>`),
    `${lang} language select selected`,
  );
}

/* ---- no Fan/粉絲/影迷 branding on view pages ---- */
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
const mainJs = astroAssets.find(
  (f) => f.startsWith('BaseLayout') && f.endsWith('.js'),
);
ok(!!mainJs, 'client JS bundle present');
const js = read(`_astro/${mainJs}`);
for (const key of [
  'eva-lang',
  'eva-font-size',
  'eva-bookmarks-v1',
  'eva-reports-v1',
  'eva-nav',
  'eva-jump',
  'eva-scroll-pos',
]) {
  ok(js.includes(key), `client JS keeps storage key ${key}`);
}
ok(js.includes('/data/search/'), 'client JS loads search shards');
ok(home.includes(`src="/_astro/${mainJs}"`), 'home loads client JS');
const cssRef = home.match(/href="(\/_astro\/[^"]+\.css)"/);
ok(!!cssRef && exists(cssRef[1].slice(1)), 'home CSS asset exists');

/* ---- search + list shards ---- */
for (const lang of LANGS) {
  const manifest = JSON.parse(read(`data/search/${lang}/manifest.json`));
  ok(manifest.total > newsCount, `${lang} search shard total ${manifest.total}`);
  ok(exists(`data/list/news/${lang}/manifest.json`), `${lang} news list shards`);
  ok(exists(`data/list/collab/${lang}/manifest.json`), `${lang} collab list shards`);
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
ok(
  (viewsShard.match(/<url>/g) ?? []).length ===
    (VIEWS.length - 1 + 1) * LANGS.length,
  'sitemap views shard url count',
);
ok(viewsShard.includes('hreflang="x-default"'), 'sitemap hreflang alternates');
const contentShard = read('sitemap/content.xml');
ok(
  (contentShard.match(/<url>/g) ?? []).length ===
    (detailTotal - newsCount) * LANGS.length,
  'sitemap content shard url count',
);
ok(read('robots.txt').includes('Sitemap: https://eva.huanxiang.io/sitemap.xml'), 'robots sitemap');
const manifest = JSON.parse(read('manifest.webmanifest'));
ok(manifest.name === 'EVA Archive' && manifest.icons.length === 4, 'PWA manifest');
const notFound = read('404.html');
ok(notFound.includes('noindex') && notFound.includes('location.replace'), '404 redirects home');
ok(exists('sw.js') && exists('offline.html') && exists('CNAME'), 'PWA shell files copied');
for (const lang of LANGS) {
  ok(exists(`assets/images/og-${lang}.png`), `og image ${lang}`);
}
const stub = read('zh-Hant/news/eva-10005/index.html');
ok(
  stub.includes('noindex') &&
    stub.includes('http-equiv="refresh"') &&
    stub.includes(newsSlug),
  'old news id redirect stub',
);
const movedStub = read(`impact/${collabSlug}/index.html`);
ok(
  movedStub.includes(`/collab/${collabSlug}/`),
  'moved collab impact redirect stub',
);

/* ---- internal links on sample pages resolve ---- */
for (const sample of ['index.html', `zh-Hant/news/${newsSlug}/index.html`, 'zh-Hant/collab/index.html']) {
  const html = read(sample);
  const hrefs = [
    ...new Set(
      [...html.matchAll(/href="(\/[^"#]+)"/g)].map((m) => m[1]),
    ),
  ].slice(0, 60);
  for (const href of hrefs) {
    const p = href.endsWith('/')
      ? href.slice(1) + 'index.html'
      : href.slice(1);
    ok(exists(p), `${sample} link ${href}`);
  }
}

console.log(`\n${pass} assertions passed`);
