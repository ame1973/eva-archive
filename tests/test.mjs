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
import { classNames, compactClasses } from '../lib/class-names.ts';
import { checkClassNames } from './class-names.mjs';
import { checkPagination } from './static/pagination.mjs';
import { checkMetadata } from './static/metadata.mjs';
import { checkEvidence } from './static/evidence.mjs';
import { checkGuides } from './static/guides.mjs';
import { checkAssets } from './static/assets.mjs';
import { checkShards } from './static/shards.mjs';
import path from 'node:path';
import assert from 'node:assert';
import vm from 'node:vm';
import sharp from 'sharp';
import { inspectPage, verifyPages } from './seo.mjs';
import { detailRecordIds } from '../scripts/detail-records.mjs';

await import('./data-fallback.mjs');
await import('./generated-files.mjs');
checkClassNames();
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
// Expand only class attributes for the readable markup assertions below.
const originalClasses = new Map([...classNames].map(([name, alias]) => [alias, name]));
const read = (p) => {
  const text = fs.readFileSync(path.join(D, p), 'utf8');
  if (!p.endsWith('.html')) return text;
  return requote(text).replace(/ class="([^"]*)"/g, (_, value) =>
    ' class="' + value.replace(/\S+/g, name => originalClasses.get(name) ?? name) + '"');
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
   are mirrored in slugs.json. */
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
const merges = JSON.parse(fs.readFileSync('data/news-merges.json', 'utf8'));
const slugRedirects = JSON.parse(fs.readFileSync('data/slug-redirects.json', 'utf8'));
const rawIdCount = Object.values(slugRedirects).reduce((n, map) => n + Object.keys(map).length, 0);
const expectedStubs = rawIdCount + Object.keys(merges).length + 2; // moved game and collab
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
      /* Six categories and the year and partner directories. */
      (section === 'collab' ? 8 : 0);
    ok(
      realDetail[`${lang}:${section}`] === expected,
      `${lang} ${section} detail pages ${realDetail[`${lang}:${section}`]} = ${expected}` +
        (section === 'news' ? ' (incl. pagination)' : ''),
    );
  }
  ok(stubCount[lang] === expectedStubs, lang + ' registered redirects: ' + stubCount[lang]);
}
const expectedPages =
  VIEWS.length * LANGS.length + detailTotal * LANGS.length + NEWS_PAGES * LANGS.length;
ok(
  htmlFiles >= expectedPages,
  `html files ${htmlFiles} >= generated pages ${expectedPages} (plus stubs)`,
);

checkPagination({ ok, read, exists, requote, LANGS, NEWS_PAGES, newsCount, prefix });

const { home, newsSlug, detail, collabSlug, collabDetail } = await checkMetadata({
  D, ok, read, exists, requote, LANGS, slugs, collabRecords, listedCollabs, prefix,
});

const rawNews = fs.readFileSync(path.join(D, 'news/index.html'), 'utf8');
ok(rawNews.includes(`class="${compactClasses('card newscard')}"`) &&
  !rawNews.includes('class="card newscard"'), 'news cards use short class names');

/* ---- slim pages: shell from cached asset, noscript nav ---- */
ok(
  /<script src="\/shell\/zh-Hant\.[a-f0-9]{12}\.js" data-view="news"><\/script>/.test(detail),
  'news detail loads shell asset',
);
ok(!detail.includes('class="mainnav"'), 'news detail shell not server-rendered');
ok(!detail.includes('cloudflareinsights'), 'news detail beacon client-injected');
ok(
  !detail.includes('googletagmanager.com/gtag') && !detail.includes('G-X03PFP93NC'),
  'news detail GA4 tag client-injected',
);
ok(
  detail.includes('<noscript><nav class="nsnav"') &&
    detail.includes('href="/zh-Hant/news/"'),
  'news detail noscript nav',
);
ok(detail.includes('<title>') && detail.includes('class="offlinks"'), 'news detail content server-rendered');
for (const lang of LANGS) {
  const shellJs = read(`shell/${lang}.js`);
  ok(shellJs.includes(`.${classNames.get('detailcover')}[data-bg]`), `${lang} early cover selector`);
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

for (const lang of LANGS) {
  const body = read((lang === 'en' ? '' : lang + '/') + 'collab/' + slugs.collab.b388 + '/index.html');
  const stage = body.split('id="stage-1"')[1]?.split('</section>')[0];
  ok(stage?.includes('/news/' + slugs.news['eva-20880'] + '/'), lang + ' first stage contains its news');
}

/* ---- share-QR short links cover every detail record ---- */
{
  const registry = JSON.parse(fs.readFileSync('data/shortlinks.json', 'utf8'));
  for (const [code, target] of [['1v8060', 'eva-17129'], ['wfppwr', 'eva-17194']]) {
    ok(read('s/' + code + '/index.html').includes('/news/' + slugs.news[target] + '/'), code + ' merged news');
  }
  ok(registry.codes.e3ulmy === 'collab:b597' && !exists('s/e3ulmy/index.html'), 'unresolved short code stays reserved');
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

  /* Stubs share one external redirect script instead of inlining
     the language logic thousands of times. */
  const sharedJs = fs
    .readdirSync(path.join(D, 's'))
    .filter((f) => /^redirect\.[a-f0-9]+\.js$/.test(f));
  ok(sharedJs.length === 1, 'exactly one shared short-link redirect script');
  const scriptTag = `<script src="/s/${sharedJs[0]}"></script>`;
  let badStub = 0;
  let stubCount = 0;
  for (const entry of fs.readdirSync(path.join(D, 's'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    stubCount++;
    const stub = fs.readFileSync(path.join(D, 's', entry.name, 'index.html'), 'utf8');
    if (
      !stub.includes(scriptTag) ||
      stub.includes('URLSearchParams') ||
      !stub.includes('noindex') ||
      !stub.includes('rel=canonical') ||
      !stub.includes('http-equiv=refresh')
    ) badStub++;
  }
  ok(
    badStub === 0 && stubCount >= total,
    `all ${stubCount} short-link stubs use the shared script, none inline it`,
  );

  /* Run the shared script against mocked browser globals for
     every ?l= value plus the stored-preference paths. */
  const js = fs.readFileSync(path.join(D, 's', sharedJs[0]), 'utf8');
  const runStub = (search, stored) => {
    let replaced = null;
    const store = new Map(stored ? [['eva-lang', stored]] : []);
    vm.runInNewContext(js, {
      document: {
        querySelector: () => ({
          href: 'https://eva.huanxiang.io/news/example-slug/',
        }),
      },
      location: { search, replace: (url) => { replaced = url; } },
      localStorage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, v),
      },
      URL,
      URLSearchParams,
    });
    return { replaced, stored: store.get('eva-lang') ?? null };
  };
  const cases = [
    ['?l=t', null, '/zh-Hant/news/example-slug/', 'zh-Hant'],
    ['?l=y', null, '/zh-Hant/news/example-slug/', 'zh-Hant'],
    ['?l=s', null, '/zh-Hans/news/example-slug/', 'zh-Hans'],
    ['?l=e', 'ja', '/news/example-slug/', 'en'],
    ['?l=j', null, '/ja/news/example-slug/', 'ja'],
    ['?l=k', null, '/ko/news/example-slug/', 'ko'],
    ['?l=es', null, '/es/news/example-slug/', 'es'],
    ['?l=fr', null, '/fr/news/example-slug/', 'fr'],
    ['', 'ko', '/ko/news/example-slug/', 'ko'],
    ['', 'yue', '/zh-Hant/news/example-slug/', 'yue'],
    ['', 'en', '/news/example-slug/', 'en'],
    ['', null, '/news/example-slug/', null],
    ['?l=xx', 'fr', '/fr/news/example-slug/', 'fr'],
  ];
  for (const [search, stored, wantUrl, wantStored] of cases) {
    const got = runStub(search, stored);
    ok(
      got.replaced === wantUrl && got.stored === wantStored,
      `short-link redirect ${search || '(no param)'} stored=${stored} -> ${wantUrl}`,
    );
  }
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
  let badStub = 0;
  let stubTotal = 0;
  for (const [section, map] of Object.entries(slugRedirects)) {
    for (const [oldId, slug] of Object.entries(map)) {
      for (const locale of LANGS) {
        stubTotal++;
        const prefixPath = prefix(locale);
        const targetPrefix = prefixPath;
        const stub = exists(`${prefixPath}${section}/${oldId}/index.html`)
          ? read(`${prefixPath}${section}/${oldId}/index.html`) : '';
        if (!stub.includes(`url=/${targetPrefix}${section}/${slug}/`)) badStub++;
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
    const pages = Math.ceil(byCat[cat].length / 60);
    for (let n = 1; n <= pages; n++) {
      const rel = n <= 1 ? `collab/${cat}/index.html` : `collab/${cat}/${n}/index.html`;
      ok(exists(rel), `collab category page ${rel}`);
      categoryPages++;
      const html = read(rel);
      for (const m of html.matchAll(/href="\/collab\/([^"/]+)\/"/g)) {
        if (!cats.includes(m[1]) && !['year', 'partners'].includes(m[1])) reachable.add(m[1]);
      }
      ok((html.match(/<h1[\s>]/g) ?? []).length === 1, `${rel} exactly one h1`);
      ok(
        (html.match(/data-collab-id=/g) ?? []).length <= 60,
        `${rel} at most 60 cards`,
      );
    }
    /* Page URLs vanished by the 30 -> 60 deepening keep stubs. */
    const oldPages = Math.ceil(byCat[cat].length / 30);
    for (let n = pages + 1; n <= oldPages; n++) {
      for (const lang of LANGS) {
        const rel = `${prefix(lang)}collab/${cat}/${n}/index.html`;
        const stub = exists(rel) ? read(rel) : '';
        ok(
          stub.includes(`url=/${prefix(lang)}collab/${cat}/`) &&
            stub.includes('noindex'),
          `vanished pagination stub ${rel}`,
        );
      }
    }
    const intro = read(`zh-Hant/collab/${cat}/index.html`);
    ok(
      /<p class="lead"><span>[^<]{10,}<\/span><\/p>/.test(intro),
      `${cat} category page carries a scope intro`,
    );
    ok(
      intro.includes('href="/zh-Hant/collab/year/'),
      `${cat} category page links the year archive`,
    );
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
    collabHome.includes('href="/collab/" data-group="collab" data-target="co-all" aria-current="page"') &&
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

/* News<->collab cross-link jump cards (2026-12-31): manual related
   pairs render as a distinct card (news: after body, before gallery;
   collab: at the matching timeline stage's end), generated in both
   directions, and never repeated in the page-bottom related list. */
{
  const newsSlug = slugs.news['evangelion-30th-hong-kong-movie-fest-2026'];
  const collabSlug = slugs.collab.t276;
  const newsPage = read(`zh-Hant/news/${newsSlug}/index.html`);
  const cardAt = newsPage.indexOf('class="xlink"');
  ok(cardAt >= 0 && newsPage.includes('關聯聯動'), 'news detail renders 關聯聯動 cross-link card');
  ok(
    newsPage.includes(`class="xlink" href="/zh-Hant/collab/${collabSlug}/"`),
    'news cross-link card jumps to the related collab page in-locale',
  );
  const galleryAt = newsPage.indexOf('class="newsgallery"');
  const sourcesAt = newsPage.indexOf('class="offlinks"');
  ok(
    cardAt > 0 && (galleryAt < 0 || cardAt < galleryAt) && (sourcesAt < 0 || cardAt < sourcesAt),
    'news cross-link card sits after the body, before gallery/sources',
  );
  const newsRelated = newsPage.match(/class="relatedlinks"[\s\S]*?<\/nav>/)?.[0] ?? '';
  ok(
    !newsRelated.includes(`/collab/${collabSlug}/`),
    'cross-linked collab is not repeated in the news related list',
  );

  const collabPage = read(`zh-Hant/collab/${collabSlug}/index.html`);
  ok(
    collabPage.includes('關聯消息') &&
      collabPage.includes(`class="xlink" href="/zh-Hant/news/${newsSlug}/"`),
    'collab detail renders 關聯消息 card back to the news page',
  );
  const collabRelated = collabPage.match(/class="relatedlinks"[\s\S]*?<\/nav>/)?.[0] ?? '';
  ok(
    !collabRelated.includes(`/news/${newsSlug}/`),
    'cross-linked news is not repeated in the collab related list',
  );

  /* Multi-stage timeline: the 2026-11-04 stage of the A.T.FIELD
     card carries its same-date news card inside that stage section,
     before the next stage heading. */
  const stagePage = read(`zh-Hant/collab/${slugs.collab.b5}/index.html`);
  const stageAt = stagePage.indexOf('>2026-11-04</span>');
  const stageCardAt = stagePage.indexOf(
    'class="xlink" href="/zh-Hant/news/',
    stageAt,
  );
  const nextStageAt = stagePage.indexOf('class="cb-stage"', stageAt + 1);
  ok(
    stageAt >= 0 && stageCardAt > stageAt &&
      (nextStageAt < 0 || stageCardAt < nextStageAt),
    'collab cross-link card sits at its timeline stage end, not the article end',
  );

  /* No manual cross relation in either direction: no card. */
  const plainPage = read(
    `zh-Hant/news/${slugs.news['aaa-wunder-model-20150710']}/index.html`,
  );
  ok(!plainPage.includes('class="xlink"'), 'news without cross relation renders no cross-link card');

  /* Labels localise with the page. */
  const jaPage = read(`ja/news/${newsSlug}/index.html`);
  ok(
    jaPage.includes('関連コラボ') &&
      jaPage.includes(`class="xlink" href="/ja/collab/${collabSlug}/"`),
    'cross-link card label and href follow the page language',
  );
}

/* Every public partner credit is reachable in each locale, including
   co-credits. A directory count must match the actual linked records. */
{
  const partners = JSON.parse(fs.readFileSync('data/collab-partners.json', 'utf8'));
  const viewsSitemap = read('sitemap/views.xml');
  const expected = new Map(partners.map(({ id }) => [id, []]));
  for (const record of listedCollabs) {
    for (const id of record.partners) expected.get(id).push(slugs.collab[record.id] ?? record.id);
  }
  for (const lang of LANGS) {
    const base = `${prefix(lang)}collab/`;
    const directory = read(base + 'partners/index.html');
    ok(read(base + 'index.html').includes(`href="/${base}partners/"`), lang + ' partner entry');
    ok(viewsSitemap.includes(`/${base}partners/</loc>`), lang + ' partner sitemap entry');
    const seen = new Set();
    const groups = /<a class="partner-link" id="p-([^"]+)"[^>]*>.*?<small>(\d+)<\/small><\/a><ul class="yearlist">(.*?)<\/ul>/gs;
    for (const [, id, count, rows] of directory.matchAll(groups)) {
      assert(!seen.has(id), 'duplicate partner ' + id);
      seen.add(id);
      const links = [...rows.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
      assert.equal(links.length, Number(count), lang + ' partner count ' + id);
      assert.deepEqual(links.sort(), expected.get(id).map(slug => `/${base}${slug}/`).sort(), lang + ' ' + id);
    }
    ok(seen.size === expected.size, `${lang} directory links all records for ${seen.size} partners`);
    const sample = listedCollabs.find(record => record.partners.length >= 3);
    const detail = read(base + (slugs.collab[sample.id] ?? sample.id) + '/index.html');
    ok(sample.partners.every(id => detail.includes(`href="/${base}partners/?brand=${id}#p-${id}"`)),
      lang + ' detail links every co-partner');
  }
}

/* ---- collab year archive ---- */
{
  const cats = ['brands', 'fashion', 'games', 'travel', 'products', 'events'];
  const yearOf = (r) => {
    const raw = r.publishedAt ?? r.eventPeriod?.start ?? '';
    return /^\d{4}/.test(raw) ? Number(raw.slice(0, 4)) : null;
  };
  const keys = new Set(['2012-and-before']);
  for (const r of listedCollabs) {
    const y = yearOf(r);
    if (y !== null && y > 2012) keys.add(String(y));
  }
  const seen = new Map();
  for (const key of keys) {
    for (const lang of LANGS) {
      const rel = `${prefix(lang)}collab/year/${key}/index.html`;
      ok(exists(rel), `collab year page ${rel}`);
    }
    const html = read(`collab/year/${key}/index.html`);
    ok((html.match(/<h1[\s>]/g) ?? []).length === 1, `year ${key} exactly one h1`);
    for (const m of html.matchAll(/href="\/collab\/([^"/]+)\/"/g)) {
      if (cats.includes(m[1]) || m[1] === 'year') continue;
      seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
    }
  }
  const expected = new Set(
    listedCollabs.map(({ id }) => slugs.collab[id] ?? id),
  );
  ok(
    seen.size === expected.size &&
      [...expected].every((slug) => seen.get(slug) === 1),
    `every listed collab record on exactly one year page (${seen.size}/${expected.size}, ${keys.size} year pages x ${LANGS.length} languages)`,
  );
  const zhYear = read('zh-Hant/collab/year/2026/index.html');
  ok(
    zhYear.includes('2026 年 Evangelion 福音戰士聯動記錄'),
    'zh-Hant year page title/H1 carries core terms',
  );
  ok(
    zhYear.includes('rel="canonical"') &&
      zhYear.includes('https://eva.huanxiang.io/zh-Hant/collab/year/2026/'),
    'year page self-canonical',
  );
  const viewsSitemap = read('sitemap/views.xml');
  ok(
    viewsSitemap.includes('https://eva.huanxiang.io/zh-Hant/collab/year/2026/'),
    'sitemap lists collab year page',
  );
  ok(
    /collab\/year\/2026\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(viewsSitemap),
    'sitemap year page carries content-date lastmod',
  );
  const collabHome = read('zh-Hant/collab/index.html');
  ok(
    collabHome.includes('href="/zh-Hant/collab/year/2026/"'),
    'collab list links the year archive',
  );
  /* Chronicle （編年索引） is a separate index, not a filter row:
     entry strip on list + category pages, decade index page,
     older/newer trail on year pages, no category nav there. */
  ok(
    collabHome.includes('chronicle-entry') &&
      collabHome.includes('聯動編年索引') &&
      collabHome.includes('href="/zh-Hant/collab/year/"') &&
      !collabHome.includes('按年份瀏覽'),
    'collab list chronicle entry strip, no year filter label',
  );
  const brandsPage = read('zh-Hant/collab/brands/index.html');
  ok(
    brandsPage.includes('chronicle-entry') &&
      brandsPage.includes('href="/zh-Hant/collab/year/"'),
    'collab category page chronicle entry strip',
  );
  for (const lang of LANGS) {
    ok(
      exists(`${prefix(lang)}collab/year/index.html`),
      `collab chronicle index ${lang}`,
    );
  }
  const zhIndex = read('zh-Hant/collab/year/index.html');
  const indexCounts = [...zhIndex.matchAll(/chronicle-count[^>]*>(\d+)</g)].map(
    (m) => Number(m[1]),
  );
  ok(
    zhIndex.includes('Evangelion 福音戰士聯動編年索引') &&
      zhIndex.includes('2020–2029') &&
      zhIndex.includes('2010–2019') &&
      indexCounts.length === keys.size &&
      indexCounts.reduce((sum, n) => sum + n, 0) === listedCollabs.length,
    `chronicle index decade groups, counts sum to listed records (${indexCounts.length} years)`,
  );
  ok(
    /collab\/year\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(viewsSitemap),
    'sitemap lists collab chronicle index',
  );
  ok(
    zhYear.includes('chronicle-nav') &&
      zhYear.includes('href="/zh-Hant/collab/year/"') &&
      zhYear.includes('href="/zh-Hant/collab/year/2025/"') &&
      !zhYear.includes('collabcatnav'),
    'year page chronicle trail, no category nav',
  );
  /* A dated detail page links its date year to the year page. */
  const dated = listedCollabs.find((r) => (r.publishedAt ?? '').startsWith('2026'));
  const detailPage = read(`zh-Hant/collab/${slugs.collab[dated.id] ?? dated.id}/index.html`);
  ok(
    detailPage.includes('href="/zh-Hant/collab/year/2026/"'),
    'collab detail date year links the year archive',
  );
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

const jsAll = checkAssets({ D, ok, read, exists, home });

checkShards({
  D, ok, read, exists, requote, LANGS, slugs, newsCount, listedCollabs, home, newsSlug, detail, jsAll,
});

/* ---- feeds, sitemap, manifest, robots, 404, stubs ---- */
for (const f of ['feed.xml', 'zh-Hant/feed.xml', 'ja/feed.xml']) {
  const x = read(f);
  ok(
    x.startsWith('<?xml') && (x.match(/<item>/g) ?? []).length === 100,
    `${f} 100 items`,
  );
}
for (const lang of LANGS) {
  const archiveFeed = read(prefix(lang) + 'feed-archive.xml');
  const pubDates = [...archiveFeed.matchAll(/<pubDate>([^<]+)<\/pubDate>/g)].map(
    (m) => Date.parse(m[1]),
  );
  ok(
    (archiveFeed.match(/<item>/g) ?? []).length === 500 &&
      pubDates.length === 500 &&
      pubDates.every((d, i) => i === 0 || pubDates[i - 1] >= d),
    `${lang} archive feed latest 500 items, newest first`,
  );
}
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
  return Object.values(byCat).reduce((sum, n) => sum + Math.ceil(n / 60), 0);
})();
const collabYearPages = (() => {
  const keys = new Set(['2012-and-before']);
  for (const r of listedCollabs) {
    const raw = r.publishedAt ?? r.eventPeriod?.start ?? '';
    const y = /^\d{4}/.test(raw) ? Number(raw.slice(0, 4)) : null;
    if (y !== null && y > 2012) keys.add(String(y));
  }
  return keys.size;
})();
ok(
  (viewsShard.match(/<url>/g) ?? []).length ===
    (VIEWS.length - 2 + 26 + 4 + NEWS_PAGES - 1 + collabCatPages + collabYearPages + 2) * LANGS.length +
      2 * LANGS.length /* /privacy/ and /terms/ per language */,
  'sitemap views shard url count including canonical news and collab pages',
);
checkEvidence({ LANGS, prefix, read, ok });
checkGuides({ LANGS, prefix, read, ok, viewsShard });
ok(!viewsShard.includes('feed.xml'), 'sitemap excludes feeds');
ok(!viewsShard.includes('/downloads/'), 'sitemap excludes offline cache page');
ok(!viewsShard.includes('/bookmarks/'), 'sitemap excludes bookmarks page');
ok(!viewsShard.includes('hreflang'), 'sitemap loc+lastmod only, no hreflang');
const contentShard = read('sitemap/content.xml');
for (const section of ['news', 'collab']) {
  const source = section === 'news' ? 'evangelion-cross-reflections-special-event-akihabara-20261202' : 'b428';
  const record = JSON.parse(fs.readFileSync('data/' + section + '/' + source + '.json', 'utf8'));
  const shard = section === 'news' ? read('sitemap/news-2026.xml') : contentShard;
  const date = [record.updatedAt, record.addedAt, record.publishedAt].filter(Boolean).sort().at(-1);
  for (const lang of LANGS) {
    const suffix = prefix(lang) + section + '/' + slugs[section][source] + '/</loc>';
    ok(shard.includes(suffix + '<lastmod>' + date + '</lastmod>'), lang + ' sitemap date for ' + source);
  }
}
ok(
  (contentShard.match(/<url>/g) ?? []).length ===
    (detailTotal - newsCount) * LANGS.length,
  'sitemap content shard url count',
);
/* Cantonese (yue) is retired: no stubs are generated (the
   Cloudflare edge 301s /yue/* to /zh-Hant/*), and yue must
   never re-enter the sitemap or hreflang/SEO output. */
ok(!exists('yue'), 'no yue stub directory in dist');
for (const f of fs.readdirSync(path.join(D, 'sitemap'))) {
  ok(!read('sitemap/' + f).includes('/yue/'), 'sitemap/' + f + ' has no yue URLs');
}
ok(!sitemapIndex.includes('/yue/'), 'sitemap index has no yue URLs');
const robotsTxt = read('robots.txt');
ok(robotsTxt.includes('Sitemap: https://eva.huanxiang.io/sitemap.xml'), 'robots sitemap');
ok(
  robotsTxt.includes('Disallow: /*?*cat=') &&
    robotsTxt.includes('Disallow: /*?*region=') &&
    robotsTxt.includes('Disallow: /*?*year=') &&
    robotsTxt.includes('Disallow: /s/'),
  'robots blocks faceted filter URLs and short-link stubs',
);
for (const [from, target] of [
  ['collab/' + slugs.collab.t55 + '/', '/collab/' + slugs.collab.t315 + '/'],
  ['s/70b8yw/', '/collab/' + slugs.collab.t315 + '/'],
  ['games/girlfriend-of-steel-2nd/', '/manga/#angelic-days'],
]) {
  const stub = read(from + 'index.html');
  ok(stub.includes('0;url=' + target) && stub.includes('noindex'), 'legacy route ' + from);
}
ok(!home.includes('hreflang="yue"'), 'home has no yue hreflang');
const manifest = JSON.parse(read('manifest.webmanifest'));
ok(manifest.name === 'EVA Archive' && manifest.icons.length === 4, 'PWA manifest');
const notFound = read('404.html');
ok(notFound.includes(String.raw`class=\"${compactClasses('card newscard')}\"`) &&
  !notFound.includes('newscard'), 'embedded 404 cards use short class names');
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
  /* News/collab/impact detail prose links entities, capped at 8
     (2026-12-24 expansion). Sample a recent news page per language
     via the listing's first detail link. */
  for (const prefix of ['', 'zh-Hant/', 'ja/']) {
    const listing = read(prefix + 'news/index.html');
    const first = listing.match(new RegExp('href="(/' + prefix + 'news/[a-z0-9-]+/)"'))?.[1];
    if (first) {
      const page = read(first.slice(1) + 'index.html');
      ok(entityHrefs(page).length <= 8,
        prefix + 'news detail entity links capped at 8');
    }
  }
  /* Unit common prose forms link, not only the formal titles
     （貳號機/弐号機/Unidad-02): 二號機, 三號機, 八號機, 2号机,
     2号機, Unidad 02. 改八號機 stays on the modified unit and a
     digit-led form never matches inside a longer number. */
  const unitLink = (prefix, id, text) =>
    `<a class="entitylink" href="/${prefix}codex/${slugs.codex[id]}/">${text}</a>`;
  const rebuildZh = read('zh-Hant/rebuild/index.html');
  for (const [id, text] of [
    ['unit02', '二號機'],
    ['unit03', '三號機'],
    ['unit13', '十三號機'],
    ['mod08', '改八號機'],
  ]) {
    ok(
      rebuildZh.includes(unitLink('zh-Hant/', id, text)),
      `zh-Hant rebuild links ${text} to ${id}`,
    );
  }
  ok(
    read('zh-Hant/news/unit-08-alpha-joins-moderoid/index.html').includes(
      unitLink('zh-Hant/', 'unit08', '八號機'),
    ),
    'zh-Hant news links 八號機 to unit08',
  );
  ok(
    read(
      'zh-Hans/news/tenyo-evangelion-kin-badge-vol-1-ten-designs-released-16-december/index.html',
    ).includes(unitLink('zh-Hans/', 'unit02', '2号机')),
    'zh-Hans news links 2号机 to unit02',
  );
  const rebuildJa = read('ja/rebuild/index.html');
  ok(
    rebuildJa.includes(unitLink('ja/', 'unit02', '2号機')) &&
      rebuildJa.includes(unitLink('ja/', 'unit03', '3号機')),
    'ja rebuild links 2号機/3号機 to unit02/unit03',
  );
  ok(
    read(`es/codex/${slugs.codex.secondchild}/index.html`).includes(
      unitLink('es/', 'unit02', 'Unidad 02'),
    ),
    'es codex links Unidad 02 to unit02',
  );
  for (const page of [rebuildZh, read('zh-Hant/story/index.html')]) {
    ok(
      !page.includes(`改${unitLink('zh-Hant/', 'unit08', '八號機')}`),
      '改八號機 is not captured by unit08 八號機',
    );
    ok(
      !new RegExp(`[0-9]${unitLink('zh-Hant/', 'unit02', '2號機')}`).test(page),
      '2號機 never matches inside a longer number (12號機)',
    );
  }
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

/* ---- SEO Phase 0/1/3/4 (2026-12-24) ---- */
{
  const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  /* Hub seoName in title + H1, homepage unchanged. */
  ok(titleOf(read('news/index.html')).includes('Evangelion: Latest News'),
    'news hub title carries core term');
  ok(read('zh-Hant/news/index.html').includes('新世紀福音戰士最新消息'),
    'zh-Hant news hub H1/title carries core term');
  ok(titleOf(read('index.html')) ===
    'EVA Archive — Evangelion Collabs, Exhibitions &amp; News (Unofficial)',
    'homepage title carries positioning keywords');
  ok(titleOf(read('watch/index.html')).includes('Where to Watch Evangelion'),
    'watch title carries core term');
  ok(read('watch/index.html').includes('Last updated: 2026-12-24'),
    'watch page shows last-updated date');
  /* Title descriptors on entity detail pages. */
  ok(titleOf(read('people/rei-ayanami/index.html'))
      .includes('Evangelion character'),
    'people detail title has descriptor');
  ok(titleOf(read('zh-Hant/people/rei-ayanami/index.html'))
      .includes('新世紀福音戰士人物'),
    'zh-Hant people title has descriptor');
  ok(titleOf(read('ja/codex/gaghiel/index.html'))
      .includes('エヴァンゲリオン使徒'),
    'ja codex angel title has descriptor');
  /* ItemList on listings, Person on people detail. */
  ok(read('news/index.html').includes('"ItemList"'),
    'news listing emits ItemList');
  ok(read('collab/brands/index.html').includes('"ItemList"'),
    'collab category emits ItemList');
  ok(read('people/index.html').includes('"ItemList"'),
    'people hub emits ItemList');
  const rei = read('people/rei-ayanami/index.html');
  ok(rei.includes('"Person"') && rei.includes('alternateName'),
    'people detail emits Person with alternateName');
  /* Sitemap lastmod floor: no lastmod before 2026-12-15. */
  for (const f of fs.readdirSync(path.join(D, 'sitemap'))) {
    const xml = read('sitemap/' + f);
    const dates = [...xml.matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)]
      .map((m) => m[1]);
    ok(dates.every((d) => d >= '2026-12-15'),
      'sitemap/' + f + ' lastmod floored at 2026-12-15');
  }
  /* Collab category newest first: first card date >= last card date
     on page 1 (dates render in card meta). */
  const brands = read('collab/brands/index.html');
  const cardDates = [...brands.matchAll(/20\d{2}-\d{2}-\d{2}/g)].map((m) => m[0]);
  ok(cardDates.length > 1 && cardDates[0] >= cardDates.at(-1),
    'collab category page is newest-first');
}

console.log(`\n${pass} assertions passed`);
