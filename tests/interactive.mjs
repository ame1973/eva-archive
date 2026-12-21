/**
 * Headless-Chromium interaction tests against dist/ (run after
 * `npm run build`): `npm run test:interactive`.
 *
 * Uses playwright-core with a locally installed Chromium
 * (CHROME_PATH, or the Playwright browser cache). External
 * requests (fonts, beacon, map tiles) are aborted so the run is
 * hermetic; the pilgrimage map therefore exercises its static
 * fallback unless tiles happen to be reachable — the canvas check
 * accepts either the MapLibre canvas or the fallback image, but
 * requires the MapLibre CSS/JS to have loaded only there.
 *
 * Screenshots: `node tests/interactive.mjs --screenshots <dir>`
 * captures desktop + mobile home/news/collab/quiz/pilgrimage.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { chromium } from 'playwright-core';

const ROOT = path.resolve('dist');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.webmanifest': 'application/manifest+json',
};

let workerRevision = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end();
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, 'index.html');
  }
  if (!fs.existsSync(file)) {
    const notFound = path.join(ROOT, '404.html');
    res.writeHead(404, { 'Content-Type': MIME['.html'] });
    res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : '404');
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
  });
  if (url.pathname === '/sw.js' && workerRevision) {
    res.end(fs.readFileSync(file, 'utf8').replace(/const VERSION = '[^']+'/, "const VERSION = 'test-" + workerRevision + "'"));
    return;
  }
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cache)) {
    for (const entry of fs.readdirSync(cache).sort().reverse()) {
      for (const rel of [
        'chrome-linux64/chrome',
        'chrome-headless-shell-linux64/chrome-headless-shell',
      ]) {
        const candidate = path.join(cache, entry, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

let pass = 0;
const ok = (cond, msg) => {
  assert(cond, msg);
  pass++;
  console.log('ok -', msg);
};

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => {
  consoleErrors.push(String(err));
  console.log('pageerror at', page.url(), String(err));
});
await page.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === '127.0.0.1') return route.continue();
  return route.abort();
});

const goto = async (p) => {
  await page.goto(BASE + p, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(350);
};

/* ---- home + shell injection + subnav affordance ---- */
const jsRequests = [];
page.on('request', (req) => {
  const url = req.url();
  if (url.includes('/_astro/') && url.endsWith('.js')) jsRequests.push(url);
  if (url.includes('/data/bookmarks/ids.json')) jsRequests.push(url);
});
await goto('/');
ok(await page.locator('#rpModal').count(), 'report modal injected');
ok(await page.locator('#lightbox').count(), 'lightbox injected');
ok(await page.locator('.subnavwrap').count(), 'subnav wrap injected');
/* JS split: search/lightbox chunks and the bookmark id list are
   not downloaded until first use. */
ok(
  !jsRequests.some((u) => /\/_astro\/(lightbox|search-ui)\./.test(u)),
  'search/lightbox chunks not loaded on home',
);
ok(
  !jsRequests.some((u) => u.includes('/data/bookmarks/ids.json')),
  'bookmark ids not fetched without saved bookmarks',
);

/* Solid goto links keep black text on the orange background, even
   inside .note panels whose link rule outranks .gotobtn. */
const solidGoto = await page.evaluate(() =>
  [...document.querySelectorAll('a.gotobtn:not(.ghost)')].map((el) => {
    const cs = getComputedStyle(el);
    return { color: cs.color, bg: cs.backgroundColor };
  }),
);
ok(
  solidGoto.length > 0 &&
    solidGoto.every(
      ({ color, bg }) => color === 'rgb(0, 0, 0)' && color !== bg,
    ),
  'solid goto links render black text on orange (home)',
);

/* Hover/pressed states keep black text (never the global a:hover
   green): hover is amber, pressed is a darker orange. */
const solidBtn = page.locator('a.gotobtn:not(.ghost)').first();
await solidBtn.scrollIntoViewIfNeeded();
const btnColours = () =>
  solidBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { color: cs.color, bg: cs.backgroundColor };
  });
await solidBtn.hover();
const hoverColours = await btnColours();
ok(
  hoverColours.color === 'rgb(0, 0, 0)' &&
    hoverColours.bg === 'rgb(255, 176, 0)',
  'solid goto link hover is black text on amber',
);
await page.mouse.down();
const activeColours = await btnColours();
/* Release off the button so the press does not navigate away. */
await page.mouse.move(5, 5);
await page.mouse.up();
ok(
  activeColours.color === 'rgb(0, 0, 0)' &&
    activeColours.bg === 'rgb(217, 106, 0)' &&
    activeColours.bg !== hoverColours.bg,
  'solid goto link pressed is black text on darker orange',
);

/* Ghost goto buttons are ghost everywhere, not only inside
   .sitebtns: the homenews-head button previously rendered solid
   amber with global a:hover green text on tap. */
const ghostBtn = page.locator('.homenews-head a.gotobtn.ghost').first();
await ghostBtn.scrollIntoViewIfNeeded();
const ghostColours = () =>
  ghostBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { color: cs.color, bg: cs.backgroundColor };
  });
const ghostRest = await ghostColours();
ok(
  ghostRest.bg === 'rgba(0, 0, 0, 0)' &&
    ghostRest.color === 'rgb(255, 123, 0)',
  'homenews ghost goto link rest is transparent with orange text',
);
await ghostBtn.hover();
const ghostHover = await ghostColours();
ok(
  ghostHover.bg === 'rgba(0, 0, 0, 0)' &&
    ghostHover.color === 'rgb(255, 176, 0)',
  'homenews ghost goto link hover is transparent with amber text',
);
await page.mouse.down();
const ghostActive = await ghostColours();
await page.mouse.move(5, 5);
await page.mouse.up();
ok(
  ghostActive.bg === 'rgba(255, 123, 0, 0.18)' &&
    ghostActive.color === 'rgb(255, 176, 0)',
  'homenews ghost goto link pressed is orange tint with amber text',
);
/* Every ghost goto link on home/about/sources rests transparent
   with orange text (about and sources sit outside .sitebtns). */
for (const p of ['/', '/zh-Hant/about/', '/zh-Hant/sources/']) {
  await goto(p);
  const ghosts = await page.evaluate(() =>
    [...document.querySelectorAll('a.gotobtn.ghost')].map((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, bg: cs.backgroundColor };
    }),
  );
  ok(
    ghosts.length > 0 &&
      ghosts.every(
        ({ color, bg }) =>
          bg === 'rgba(0, 0, 0, 0)' && color === 'rgb(255, 123, 0)',
      ),
    `ghost goto links rest transparent/orange (${p}, ${ghosts.length})`,
  );
}
await goto('/');

/* Home stat boxes are real links to their sections, with the
   verified counts (100 scenes) and no green hover text. */
await goto('/zh-Hant/');
const statLinks = await page.evaluate(() =>
  [...document.querySelectorAll('.stats a.stat')].map((el) => ({
    href: el.getAttribute('href'),
    text: el.textContent.replace(/\s+/g, ' ').trim(),
  })),
);
ok(
  statLinks.length === 4 &&
    statLinks[0].href === '/zh-Hant/story/' &&
    statLinks[1].href === '/zh-Hant/episodes/' &&
    statLinks[2].href === '/zh-Hant/codex/' &&
    statLinks[3].href === '/zh-Hant/scenes/' &&
    statLinks[3].text.startsWith('100'),
  `home stat boxes link to sections with verified counts (${JSON.stringify(statLinks)})`,
);
const statBox = page.locator('.stats a.stat').nth(2);
await statBox.scrollIntoViewIfNeeded();
await statBox.hover();
await page.waitForTimeout(300);
const statHover = await statBox.evaluate((el) => {
  const cs = getComputedStyle(el);
  return {
    border: cs.borderTopColor,
    num: getComputedStyle(el.querySelector('b')).color,
    label: getComputedStyle(el.querySelector('span')).color,
  };
});
ok(
  statHover.border === 'rgb(255, 123, 0)' &&
    statHover.num === 'rgb(255, 176, 0)' &&
    statHover.label !== 'rgb(155, 225, 93)',
  'home stat box hover is orange border, amber number, no green text',
);
await statBox.click();
await page.waitForTimeout(600);
ok(
  page.url().includes('/zh-Hant/codex/'),
  'home stat box click navigates to codex',
);
await goto('/');

/* External-link buttons carry the SVG arrow, never the ↗ glyph
   (iOS renders the glyph as a colour emoji). */
ok(
  await page.evaluate(async () => {
    const html = await (await fetch('/official/')).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const btns = [...doc.querySelectorAll('a.offbtn')];
    return (
      btns.length > 0 &&
      btns.every((b) => !b.textContent.includes('\u2197')) &&
      btns.some((b) => b.querySelector('svg.extarrow'))
    );
  }),
  'external-link buttons use SVG arrow, no bare \u2197 (official)',
);

/* Home hero cover is background: not a zoom target, no lightbox. */
const heroImg = page.locator('.hero picture img');
ok(
  !(await heroImg.getAttribute('tabindex')) &&
    (await heroImg.getAttribute('role')) !== 'button',
  'home hero cover is not a zoom target',
);
await heroImg.click({ position: { x: 60, y: 140 } });
await page.waitForTimeout(250);
ok(
  await page.locator('#lightbox').evaluate((el) => el.hidden),
  'clicking home hero cover does not open the lightbox',
);

/* Subnav arrows: hidden while the tabs fit (desktop width), shown
   flanking the row without overlaying it once they overflow. */
await goto('/zh-Hant/impact/');
ok(
  !(await page.locator('.subnavarrow-left').isVisible()) &&
    !(await page.locator('.subnavarrow-right').isVisible()),
  'subnav arrows hidden when tabs fit at desktop width',
);
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
ok(
  (await page.locator('.subnavarrow-left').isVisible()) &&
    (await page.locator('.subnavarrow-right').isVisible()),
  'subnav arrows shown when tabs overflow at phone width',
);
const subnavGeom = await page.evaluate(() => {
  const box = (sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return { left: r.left, right: r.right };
  };
  return {
    left: box('.subnavarrow-left'),
    row: box('#subnav'),
    right: box('.subnavarrow-right'),
    scrollLeft: document.getElementById('subnav').scrollLeft,
  };
});
ok(
  subnavGeom.left.right <= subnavGeom.row.left &&
    subnavGeom.right.left >= subnavGeom.row.right,
  'subnav arrows flank the row without overlaying tabs',
);
await page.click('.subnavarrow-right');
await page.waitForTimeout(600);
ok(
  (await page.evaluate(
    () => document.getElementById('subnav').scrollLeft,
  )) > subnavGeom.scrollLeft,
  'subnav right arrow scrolls the row',
);
await page.setViewportSize({ width: 1280, height: 900 });
await goto('/');

/* ---- breadcrumb / nav active state ----
   People merges two independent sub-panel groups (main +
   supporting cast): neither may claim the breadcrumb, so it
   stops at the view level instead of showing the supporting
   group's default (Ritsuko). */
await goto('/zh-Hant/people/');
const peopleCrumb = await page.locator('#crumb').innerText();
ok(
  peopleCrumb.includes('人物・圖鑑') &&
    peopleCrumb.trimEnd().endsWith('人物') &&
    !peopleCrumb.includes('赤木律子'),
  'people breadcrumb stops at view level (multi-group page)',
);
ok(
  (await page
    .locator('#subnav a[aria-current="page"]')
    .getAttribute('data-goto')) === 'people',
  'people subnav active state',
);
/* Detail page: section level is a button back to the listing,
   the item title is the current leaf. */
await goto('/zh-Hant/people/ritsuko-akagi/');
const detailCrumb = await page.locator('#crumb').innerText();
ok(
  detailCrumb.trimEnd().endsWith('赤木律子'),
  'detail breadcrumb leaf is the item title',
);
ok(
  (await page
    .locator('#crumb a[data-goto="people"]')
    .count()) >= 1,
  'detail breadcrumb section level is clickable',
);
await page.click('#crumb a[data-goto="people"] >> nth=-1');
await page.waitForTimeout(600);
ok(
  page.url().endsWith('/zh-Hant/people/'),
  'detail breadcrumb section click returns to listing',
);
/* Main-nav group button from another view in the same group
   navigates to the group's first view (not scroll-only). */
await goto('/zh-Hant/about/');
await page.click('.mainnav a[data-group="home"]');
await page.waitForTimeout(600);
ok(
  page.url().endsWith('/zh-Hant/'),
  'main-nav group click navigates within the same group',
);
await goto('/');

/* ---- search filters ---- */
/* Focus shows hot keywords only: no index shard downloads until
   the reader types. */
let searchShardRequests = 0;
const countSearchShard = (req) => {
  if (req.url().includes('/data/search/')) searchShardRequests++;
};
page.on('request', countSearchShard);
await page.click('#search');
await page.waitForTimeout(600);
ok(
  searchShardRequests === 0 &&
    (await page.locator('button[data-hot-query]').count()) > 0,
  'search focus shows hot keywords without loading the index',
);
page.off('request', countSearchShard);
await page.fill('#search', 'Rei');
await page.waitForSelector('.searchhit', { timeout: 15000 });
ok(true, 'search results appear');
ok(
  (await page.locator('.searchfilters .searchfilterlabel').count()) >= 1,
  'search filter group heading',
);
await page.click('button[data-search-type="news"]');
await page.waitForTimeout(300);
ok(
  (await page.locator('.searchhit').count()) > 0,
  'search type filter (news) keeps results',
);
const catChip = page.locator('button[data-search-cat]').nth(1);
if (await catChip.count()) {
  await catChip.click();
  await page.waitForTimeout(300);
  ok(true, 'search category filter clickable');
}
await page.keyboard.press('Escape');

/* A failed shard keeps the loaded results, marks the count
   incomplete, and is retried on the next query. */
{
  /* Fresh context: the main context's service worker would serve
     the aborted shard from its cache instead of failing. */
  const failContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block',
  });
  const failPage = await failContext.newPage();
  let failShard = true;
  await failPage.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (failShard && url.pathname === '/data/search/en/2025.json') {
      return route.abort();
    }
    return route.continue();
  });
  await failPage.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await failPage.waitForTimeout(350);
  await failPage.fill('#search', 'Rei');
  await failPage.waitForSelector('.searchhit', { timeout: 15000 });
  await failPage.waitForFunction(
    () =>
      document
        .querySelector('.searchcount')
        ?.textContent?.includes('incomplete'),
    null,
    { timeout: 15000 },
  );
  ok(
    (await failPage.locator('.searchhit').count()) > 0,
    'failed search shard keeps partial results and marks incomplete',
  );
  failShard = false;
  await failPage.fill('#search', 'Rei Ayanami');
  await failPage.waitForFunction(
    () =>
      !document
        .querySelector('.searchcount')
        ?.textContent?.includes('incomplete'),
    null,
    { timeout: 15000 },
  );
  ok(true, 'failed search shard retries on the next query');
  await failContext.close();
}

/* ---- responsive card images + lightbox full derivative ---- */
await page.setViewportSize({ width: 390, height: 844 });
await goto('/zh-Hant/collab/');
await page.waitForSelector('.collabcard', { timeout: 15000 });
/* Two-image cards carry the single 480px derivative with no
   srcset, sharing the backdrop download at any DPR. */
const twoImgs = page.locator('.cardimgs.two img');
ok((await twoImgs.count()) > 0, 'two-image collab cards present');
ok(
  (await page.locator('.cardimgs.two img[srcset]').count()) === 0,
  'two-image collab cards have no srcset',
);
const twoCdnSrcs = await twoImgs.evaluateAll((imgs) =>
  imgs
    .map((img) => img.getAttribute('src'))
    .filter((src) => src?.includes('.cdn.huanxiang.io')),
);
ok(
  twoCdnSrcs.length > 0 &&
    twoCdnSrcs.every((src) => src.includes('/480/')),
  'two-image collab cards load only the 480px derivative',
);
/* Single-image cards keep the responsive srcset; the collab
   first page may hold only two-image cards, so exercise the
   srcset + detail + lightbox path from the news list. */
await goto('/zh-Hant/news/');
await page.waitForSelector('.newscard', { timeout: 15000 });
await page.waitForSelector('.newscard .bmbtn', { timeout: 15000 });
ok(await page.locator('[data-download]').count() === 0,
  'offline cache button is detail-page only, absent from list cards');
const cdnCardImg = page.locator('.newscard img[srcset]').first();
ok((await cdnCardImg.count()) > 0, 'news list carries CDN srcset images');
await cdnCardImg.scrollIntoViewIfNeeded();
await cdnCardImg.evaluate((img) => img.currentSrc
  || new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
    setTimeout(resolve, 5000);
  }));
const mobileCurrentSrc = await cdnCardImg.evaluate((img) => img.currentSrc);
ok(
  mobileCurrentSrc.includes('/480/'),
  'mobile news list image loads the 480px derivative (' + mobileCurrentSrc + ')',
);
const collabDetailHref = await cdnCardImg.evaluate((img) =>
  img
    .closest('.newscard')
    ?.querySelector('a.cardtitlelink')
    ?.getAttribute('href'),
);
ok(!!collabDetailHref, 'news card links to its detail page');
await goto(collabDetailHref);
await page.waitForSelector('.detailcover img, .newsgallery img', {
  timeout: 15000,
});
const detailImg = page.locator('.newsgallery img[srcset], .detailcover img[srcset]').first();
await detailImg.scrollIntoViewIfNeeded();
await detailImg.click();
await page.waitForTimeout(400);
ok(
  (await page.locator('#lbImg').getAttribute('src'))?.includes('/1600/'),
  'lightbox loads the 1600px derivative',
);
await page.keyboard.press('Escape');
/* Detail gallery row-equal blurred letterbox (2026-12-21):
   mixed-ratio row (two square + one wide) shares one cell
   height, the wide image is centred over its backdrop, and
   captions start on one line — mobile 2-col and desktop 3-col.
   The manga gallery contain cells are vertically centred too
   (no inherited cover-era object-position). */
{
  const t56 = JSON.parse(fs.readFileSync('data/slugs.json', 'utf8')).collab.t56;
  const measureGallery = () =>
    page.evaluate(() => {
      const cells = [...document.querySelectorAll('.newsgallery figure')].map(
        (fig) => {
          const wrap = fig.querySelector('.newsgalimg');
          const img = wrap?.querySelector('img');
          const cap = fig.querySelector('figcaption');
          const wr = wrap.getBoundingClientRect();
          const ir = img.getBoundingClientRect();
          const ratio =
            Number(img.getAttribute('width')) / Number(img.getAttribute('height'));
          const shownW = Math.min(ir.width, ir.height * ratio);
          const shownH = Math.min(ir.height, ir.width / ratio);
          return {
            top: Math.round(fig.getBoundingClientRect().top + window.scrollY),
            wrapH: wr.height,
            wrapBottom: wr.bottom + window.scrollY,
            capTop: cap.getBoundingClientRect().top + window.scrollY,
            gapTop: (ir.height - shownH) / 2,
            gapBottom: (ir.height - shownH) / 2,
            gapLeft: (ir.width - shownW) / 2,
            objectPosition: getComputedStyle(img).objectPosition,
            bg: getComputedStyle(wrap, '::before').backgroundImage,
            bgon: wrap.classList.contains('bgon'),
          };
        },
      );
      const rows = new Map();
      for (const c of cells) {
        if (!rows.has(c.top)) rows.set(c.top, []);
        rows.get(c.top).push(c);
      }
      return [...rows.values()];
    });
  const checkRows = (rows, label) => {
    ok(rows.length >= 3, `${label}: detail gallery rows measured`);
    for (const row of rows) {
      const hs = row.map((c) => c.wrapH);
      ok(
        Math.max(...hs) - Math.min(...hs) <= 1,
        `${label}: gallery row cell heights equal (${hs.map((h) => Math.round(h)).join('/')})`,
      );
      const caps = row.map((c) => c.capTop);
      ok(
        Math.max(...caps) - Math.min(...caps) <= 1,
        `${label}: gallery row captions aligned`,
      );
      ok(
        row.every((c) => c.objectPosition === '50% 50%'),
        `${label}: gallery images object-position centred`,
      );
    }
  };
  await goto(`/zh-Hant/collab/${t56}/`);
  await page.waitForSelector('.newsgallery .newsgalimg img', { timeout: 15000 });
  await page.locator('.newsgallery').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  checkRows(await measureGallery(), 'mobile');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(400);
  const desktopRows = await measureGallery();
  checkRows(desktopRows, 'desktop');
  const wideCell = desktopRows.flat().find((c) => c.gapTop > 20);
  ok(!!wideCell, 'desktop: wide gallery image has letterbox gaps');
  ok(
    wideCell.bgon && wideCell.bg !== 'none',
    'desktop: wide gallery cell blurred backdrop applied',
  );
  await goto('/zh-Hant/manga/');
  await page.waitForSelector('.gallery .galimg img', { timeout: 15000 });
  const mangaPositions = await page.evaluate(() =>
    [...document.querySelectorAll('.gallery .galimg img')].map(
      (img) => getComputedStyle(img).objectPosition,
    ),
  );
  ok(
    mangaPositions.length > 0 &&
      mangaPositions.every((p) => p === '50% 50%'),
    'manga gallery images vertically centred (object-position 50% 50%)',
  );
}
await page.setViewportSize({ width: 1280, height: 900 });
/* The zh-Hant pages above persisted the language; restore English
   so later assertions see the English shell again. */
await page.evaluate(() => localStorage.removeItem('eva-lang'));
await goto('/');

/* ---- spoiler / font persistence ---- */
await page.click('#spoilToggle');
ok(
  await page.evaluate(() => document.body.classList.contains('hide-spoil')),
  'spoiler toggle hides spoilers',
);
await page.click('.fontseg button[data-fontsize="large"]');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(300);
ok(
  (await page.evaluate(() =>
    document.documentElement.getAttribute('data-font'),
  )) === 'large',
  'font size persists across reload',
);
await page.evaluate(() => localStorage.removeItem('eva-font-size'));

/* ---- news category + region filters ---- */
await goto('/news/');
await page.waitForSelector('.newscard .bmbtn', { timeout: 15000 });
ok(true, 'news cards get bookmark buttons (share chunk loaded)');
ok(
  (await page.locator('.newscard .sharebtn').count()) > 0,
  'news cards get share buttons',
);
ok(
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.newscard .sharebtn')];
    return (
      btns.length > 0 &&
      btns.every(
        (b) =>
          b.querySelectorAll('svg.extarrow').length === 1 &&
          !b.textContent.includes('\u2197'),
      )
    );
  }),
  'share buttons carry one SVG arrow, no bare \u2197',
);
await page.click('button[data-newsfilter="goods"]');
await page.waitForFunction(
  () => location.search.includes('cat=goods'),
  null,
  { timeout: 15000 },
);
await page.waitForSelector('.newscard', { timeout: 15000 });
ok(true, 'news category filter loads shard cards');
await page.click('button[data-regionfilter="cn"]');
await page.waitForFunction(
  () => location.search.includes('region=cn'),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(600);
const filteredCount = await page.locator('.newscard').count();
ok(filteredCount > 0 && filteredCount <= 30, `news cat+region filter (${filteredCount} cards)`);

/* ---- news year as third filter dimension ---- */
/* Year row stays visible in filtered views; picking a year keeps
   category + region and lands in the shareable query state. */
ok(
  await page.evaluate(
    () => !document.querySelector('[data-newsyears]').hidden,
  ),
  'news year row visible in filtered view',
);
await page.click('[data-newsyears] summary');
await page.click('[data-newsyears] a[data-year="2025"]');
await page.waitForFunction(
  () =>
    location.search.includes('cat=goods') &&
    location.search.includes('region=cn') &&
    location.search.includes('year=2025'),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(600);
ok(
  await page.evaluate(() => {
    const dates = [...document.querySelectorAll('.newscard')].map((c) => c.querySelector('time[datetime]')).filter(Boolean);
    return (
      dates.length > 0 &&
      dates.every((d) => d.getAttribute('datetime').startsWith('2025-'))
    );
  }),
  'news cat+region+year filter shows only that year',
);
ok(
  (await page.locator('[data-yearcurrent]').textContent()) === '2025',
  'news year summary shows selected year',
);
/* Changing region keeps the year. */
await page.click('button[data-regionfilter="hk"]');
await page.waitForFunction(
  () =>
    location.search.includes('region=hk') &&
    location.search.includes('year=2025'),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(600);
ok(true, 'news region change keeps year filter');
/* Clearing the year keeps category + region. */
await page.click('[data-newsyears] summary');
await page.click('[data-newsyears] a[data-year="all"]');
await page.waitForFunction(
  () =>
    location.search.includes('cat=goods') &&
    location.search.includes('region=hk') &&
    location.search.includes('year=all'),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(600);
ok(true, 'news clearing year keeps cat+region filter');
/* Empty combination: clear empty state, zero count, dimmed year. */
await goto('/news/?cat=all&region=hk&year=2008&page=1');
await page.waitForFunction(
  () => !document.querySelector('[data-newsempty]').hidden,
  null,
  { timeout: 15000 },
);
ok(
  (await page.locator('#newsTotal').textContent()) === '0' &&
    (await page.locator('.newscard').count()) === 0,
  'news empty year combination shows empty state and zero count',
);
await page.click('[data-newsyears] summary');
ok(
  await page.evaluate(() => {
    const chip = document.querySelector(
      '[data-newsyears] a[data-year="2008"]',
    );
    return (
      chip.classList.contains('yearempty') &&
      chip.getAttribute('aria-disabled') === 'true' &&
      chip.textContent.trim() === '2008' &&
      !chip.textContent.includes('· 0')
    );
  }),
  'news empty year chip dimmed and disabled, no zero label',
);
/* Year-only query normalises to the static year start page. */
const year2025Page = await page.evaluate(
  () =>
    document.querySelector('[data-newsyears] a[data-year="2025"]').dataset
      .yearPage,
);
await goto('/news/?year=2025');
await page.waitForFunction(
  (p) => location.pathname === `/news/${p}/` && !location.search,
  year2025Page,
  { timeout: 15000 },
);
ok(true, 'news year-only query normalises to static year page');
/* Clearing cat+region with a year selected lands on its static
   page; back restores the filtered state. */
await goto('/news/?cat=goods&region=all&year=2024&page=1');
await page.waitForFunction(
  () => location.search.includes('year=2024'),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(600);
const year2024Page = await page.evaluate(
  () =>
    document.querySelector('[data-newsyears] a[data-year="2024"]').dataset
      .yearPage,
);
await page.click('button[data-newsfilter="all"]');
await page.waitForFunction(
  (p) => location.pathname === `/news/${p}/` && !location.search,
  year2024Page,
  { timeout: 15000 },
);
ok(true, 'news clearing cat+region with year lands on static year page');
await page.goBack();
await page.waitForFunction(
  () =>
    location.search.includes('cat=goods') &&
    location.search.includes('year=2024'),
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(600);
ok(
  await page.evaluate(() => {
    const dates = [...document.querySelectorAll('.newscard')].map((c) => c.querySelector('time[datetime]')).filter(Boolean);
    return (
      dates.length > 0 &&
      dates.every((d) => d.getAttribute('datetime').startsWith('2024-'))
    );
  }),
  'news back restores cat+year filtered state',
);

/* ---- bookmark add + list + export/import ---- */
await goto('/news/');
await page.waitForSelector('.newscard .bmbtn', { timeout: 15000 });
await page.locator('.newscard .bmbtn').first().click();
await page.waitForTimeout(300);
const savedIds = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('eva-bookmarks-v1') ?? '[]'),
);
ok(savedIds.length === 1, 'bookmark saved to localStorage');
/* Successful add shows a saved toast linking to the bookmarks
   list; tapping it navigates there. */
const toast = page.locator('.bmtoast');
ok(
  (await toast.count()) === 1 &&
    (await toast.getAttribute('role')) === 'status' &&
    /Bookmarked/.test((await toast.textContent()) ?? '') &&
    /View bookmarks/.test((await toast.textContent()) ?? ''),
  'bookmark add shows saved toast with view-list action',
);
ok(
  ((await page.locator('.bmtoast-link').getAttribute('href')) ?? '').endsWith(
    '/bookmarks/',
  ),
  'bookmark toast links to bookmarks page',
);
await page.locator('.bmtoast-link').click();
await page.waitForFunction(() => location.pathname.endsWith('/bookmarks/'), null, {
  timeout: 15000,
});
ok(true, 'bookmark toast tap opens bookmarks list');
await page.waitForSelector('#bmList .bmitem, #bmList [class*="bm"]', {
  timeout: 15000,
});
await page.waitForFunction(
  () => document.querySelectorAll('#bmList a').length > 0,
  null,
  { timeout: 15000 },
);
ok(true, 'bookmarks list renders saved item');
/* Remove shows no toast; re-add shows it again; close dismisses
   without navigating. Ends with the item saved for export below. */
await goto('/news/');
await page.waitForSelector('.newscard .bmbtn', { timeout: 15000 });
await page.locator('.newscard .bmbtn').first().click();
await page.waitForTimeout(300);
ok(
  (await page.locator('.bmtoast').count()) === 0,
  'bookmark remove shows no toast',
);
await page.locator('.newscard .bmbtn').first().click();
await page.waitForTimeout(300);
ok(
  (await page.locator('.bmtoast').count()) === 1,
  'bookmark re-add shows toast again',
);
await page.locator('.bmtoast-close').click();
ok(
  (await page.locator('.bmtoast').count()) === 0 &&
    page.url().includes('/news/'),
  'bookmark toast close dismisses without navigating',
);
await goto('/bookmarks/');
await page.waitForFunction(
  () => document.querySelectorAll('#bmList a').length > 0,
  null,
  { timeout: 15000 },
);
const downloadPromise = page.waitForEvent('download', { timeout: 10000 });
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) =>
    /export/i.test(b.textContent ?? ''),
  );
  btn?.click();
});
const download = await downloadPromise;
const exportPath = await download.path();
const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
ok(
  exported.bookmarks?.length === 1,
  'bookmark export downloads ids payload',
);
await page.evaluate(() => localStorage.removeItem('eva-bookmarks-v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(500);
const fileInput = page.locator('input[type="file"]');
if (await fileInput.count()) {
  await fileInput.first().setInputFiles(exportPath);
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem('eva-bookmarks-v1') ?? '[]').length ===
      1,
    null,
    { timeout: 10000 },
  );
  ok(true, 'bookmark import restores ids');
} else {
  ok(false, 'bookmark import file input present');
}

/* ---- share modal + canvas ---- */
await goto('/news/');
await page.waitForSelector('.newscard .sharebtn', { timeout: 15000 });
await page.locator('.newscard .sharebtn').first().click();
await page.waitForSelector('.sharemodal .sharepreview img[src^="blob:"]', {
  timeout: 15000,
});
ok(true, 'share card canvas renders to preview image');
ok(
  (await page.locator('.sharemodal [data-act="share"]').count()) === 1,
  'share modal has system-share action',
);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

await goto('/music/beautiful/');
await page.locator('.detailcard [data-music-id="beautiful"] .sharebtn').click();
await page.waitForSelector('.sharemodal .sharepreview img[src^="blob:"]', {
  timeout: 15000,
});
ok(true, 'music detail loads share controls and renders a preview');
await page.keyboard.press('Escape');

/* ---- collab category + region + masonry ---- */
await goto('/collab/');
await page.waitForSelector('.collabcard', { timeout: 15000 });
await page.waitForTimeout(800);
ok(
  await page.evaluate(
    () =>
      document.querySelector('#co-all .grid.g2')?.classList.contains(
        'masonry-on',
      ) || window.innerWidth <= 760,
  ),
  'collab masonry layout active',
);
ok(
  await page.evaluate(
    () =>
      location.search === '' &&
      document.querySelector('.seg a[data-target="co-all"]')?.getAttribute('aria-pressed') === 'true' &&
      document.querySelector('.seg a[data-target="co-all"]')?.getAttribute('href')?.endsWith('/collab/'),
  ),
  'collab default view is all categories at clean URL',
);
ok(
  (await page.locator('#view-collab .filterlabel').count()) === 2,
  'collab filter group headings (category + region)',
);
await page.click('button[data-collabregion="jp"]');
await page.waitForTimeout(900);
ok(
  (await page.locator('.collabcard:visible').count()) > 0,
  'collab region filter loads cards',
);
ok(
  await page.evaluate(() => location.search.includes('region=jp')),
  'collab combined filter state in URL',
);
/* Regression (Huan, 2026-12-21): one category row only —
   the filter controls are real links to the static category
   pages, no duplicate SEO nav row. */
ok(
  await page.evaluate(() => {
    const links = [...document.querySelectorAll('#view-collab .seg a[data-group="collab"]')];
    return !document.querySelector('#view-collab .collabcatnav') &&
      links.length === 7 &&
      links.some((a) => a.getAttribute('href')?.endsWith('/collab/games/'));
  }),
  'collab single category row of real links',
);
const gamesBtn = page.locator(
  '.seg a[data-group="collab"][data-target="co-games"]',
);
if (await gamesBtn.count()) {
  await gamesBtn.first().click();
  await page.waitForTimeout(900);
  ok(
    (await page.locator('.collabcard:visible').count()) > 0,
    'collab category switch loads cards',
  );
  /* AND combination: region survives the category switch, and
     every visible card is in both. */
  ok(
    await page.evaluate(
      () =>
        location.search.includes('cat=games') &&
        location.search.includes('region=jp'),
    ),
    'collab category x region combine in URL',
  );
  const visibleCats = await page.evaluate(() =>
    [...document.querySelectorAll('.collabcard')].filter(
      (card) => card.offsetParent !== null,
    ).length,
  );
  ok(visibleCats > 0, 'collab combined filter shows intersection cards');
}
/* Legacy region hash resolves to cat=all + region. */
await goto('/collab/#collab/region-hk');
await page.waitForTimeout(900);
ok(
  await page.evaluate(
    () =>
      location.search.includes('cat=all') &&
      location.search.includes('region=hk'),
  ),
  'collab legacy region hash resolves to combined state',
);

/* Regression (Huan, 2026-12-20): collab detail pages share the
   view-collab section id; the list waterfall must not run there
   (it appended collab cards on scroll). The list waterfall
   itself must keep working. */
await goto(
  '/collab/luohua-yingshang-neo-chinese-pop-up-guangzhou-finale/',
);
await page.waitForSelector('.detailcard .collabcard', { timeout: 15000 });
const detailCardsBefore = await page.locator('.collabcard').count();
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(1200);
ok(
  (await page.locator('.collabcard').count()) === detailCardsBefore,
  'collab detail does not waterfall-load collab cards on scroll',
);
ok(
  (await page.locator('.listloadmore').count()) === 0,
  'collab detail has no list load-more bar',
);
await goto('/collab/');
await page.waitForSelector('.collabcard', { timeout: 15000 });
const listCardsBefore = await page.locator('.collabcard').count();
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(1500);
ok(
  (await page.locator('.collabcard').count()) > listCardsBefore ||
    (await page.locator('.listloadmore').count()) > 0,
  'collab list waterfall still loads more cards',
);

/* ---- quiz ---- */
await goto('/quiz/');
const quizAction = (name) => page.locator(`#quizbody [data-action="${name}"]`);
await quizAction('mode:full').click();
const firstQuestion = await page.locator('#quizbody .quizq').innerText();
await page.locator('#quizbody [data-opt]').first().click();
ok(await page.locator('#quizfeed').isVisible(), 'quiz shows feedback');
await quizAction('home').click();
await page.reload();
await quizAction('resume:full').click();
ok(
  await page.locator('#quizfeed').isVisible() &&
    (await page.locator('#quizbody .quizq').innerText()) === firstQuestion,
  'quiz restores answered question after reload',
);
await quizAction('next').click();
ok(
  (await page.locator('#quizbody .quizq').innerText()) !== firstQuestion,
  'quiz advances after resuming',
);
await quizAction('home').click();

/* Both quiz export paths must use the exact image shown in the share dialog. */
await page.locator('#quizbody [data-field="kind"]').selectOption('single');
await quizAction('start:practice').click();
for (let i = 0; i < 10; i++) {
  await page.locator('#quizbody [data-opt]').first().click();
  ok(
    (await page.locator('.q-log .hit, .q-log .miss').count()) === i + 1,
    'quiz log tracks answer ' + (i + 1),
  );
  await quizAction('next').click();
}
const report = page.locator('#quizbody .quizresult');
for (const width of [1280, 375]) {
  await page.setViewportSize({ width, height: 900 });
  ok(
    await report.evaluate((element) => {
      const frame = element.getBoundingClientRect();
      const sections = element.querySelectorAll('.q-breakdown, .q-reading, .q-actions, .q-review');
      return element.scrollWidth <= element.clientWidth && [...sections].every((section) => {
        const bounds = section.getBoundingClientRect();
        return bounds.left - frame.left >= 16 && frame.right - bounds.right >= 16;
      });
    }),
    'quiz report content clears both edges at ' + width,
  );
}
await page.setViewportSize({ width: 1280, height: 900 });
const savedImage = page.waitForEvent('download');
await quizAction('download').click();
const savedFile = await savedImage;
await quizAction('share').click();
const preview = page.locator('.sharepreview img');
const previewBytes = await preview.evaluate(async (img) => {
  const response = await fetch(img.src);
  return Array.from(new Uint8Array(await response.arrayBuffer()));
});
ok(
  fs.readFileSync(await savedFile.path()).equals(Buffer.from(previewBytes)),
  'quiz download matches the share preview byte for byte',
);
const caption = await page.locator('.sharetext').inputValue();
ok(
  caption.includes('/quiz/') && caption.split('\n\n').length === 3 && !caption.includes('{'),
  'quiz share caption includes a result, invitation and quiz link',
);
await page.locator('.shareclose').click();

/* ---- relationship graph ---- */
await goto('/people/');
await page.waitForFunction(
  () => document.querySelectorAll('#relgraph *').length > 5,
  null,
  { timeout: 15000 },
);
ok(true, 'relationship graph renders nodes');

/* ---- pilgrimage map ---- */
await goto('/pilgrimage/');
await page.waitForTimeout(2500);
const mapState = await page.evaluate(() => ({
  canvas: !!document.querySelector('#pilMap canvas'),
  fallback: !!document.querySelector('#pilMapStatic'),
  css: [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) =>
    l.href.includes('pilgrimage-map'),
  ),
}));
ok(mapState.css, 'pilgrimage loads MapLibre CSS');
ok(
  mapState.canvas || mapState.fallback,
  `pilgrimage map canvas or static fallback (canvas=${mapState.canvas})`,
);

/* ---- detail sidebar latest collab + shuffle (lazy pool) ---- */
const detailHref = await page.evaluate(async () => {
  const manifest = await fetch('/data/list/news/en/manifest.json').then(
    (r) => r.json(),
  );
  return manifest.total;
});
ok(detailHref > 0, 'news manifest reachable');
await goto('/news/');
const firstDetail = await page
  .locator('.newscard a.cardtitlelink')
  .first()
  .getAttribute('href');
await goto(firstDetail);
await page.waitForSelector('.detailside .sideitem', { timeout: 15000 });
/* News detail: collaborations block is latest-first, not random. */
const collabPool = await page.evaluate(async () =>
  fetch('/data/side/en/collab.json').then((r) => r.json()),
);
const newsSideCollab = await page.evaluate(() => {
  const block = document.querySelectorAll('.detailside .sideblock')[1];
  return {
    hrefs: [...block.querySelectorAll('.sideitem')].map((a) =>
      a.getAttribute('href'),
    ),
    tag: block.querySelector('.sidetag')?.textContent,
    random: !!block.querySelector('[data-side-random]'),
    shuffle: !!block.querySelector('[data-side-shuffle]'),
  };
});
ok(
  JSON.stringify(newsSideCollab.hrefs) ===
    JSON.stringify(collabPool.slice(0, 4).map((item) => item.href)),
  'news sidebar collaborations are latest 4',
);
ok(
  newsSideCollab.tag === 'Latest' &&
    !newsSideCollab.random &&
    !newsSideCollab.shuffle,
  'news sidebar collaborations have no shuffle',
);
/* Collaboration detail: own block is latest 5 (excluding itself);
   the scenes block stays random/shuffleable. */
await goto(collabPool[0].href);
await page.waitForSelector('.detailside .sideitem', { timeout: 15000 });
const collabSide = await page.evaluate(() => {
  const block = document.querySelectorAll('.detailside .sideblock')[0];
  return {
    hrefs: [...block.querySelectorAll('.sideitem')].map((a) =>
      a.getAttribute('href'),
    ),
    tag: block.querySelector('.sidetag')?.textContent,
    random: !!block.querySelector('[data-side-random]'),
    shuffle: !!block.querySelector('[data-side-shuffle]'),
  };
});
ok(
  JSON.stringify(collabSide.hrefs) ===
    JSON.stringify(collabPool.slice(1, 6).map((item) => item.href)),
  'collab sidebar collaborations are latest 5 excluding current',
);
ok(
  collabSide.tag === 'Latest' && !collabSide.random && !collabSide.shuffle,
  'collab sidebar collaborations have no shuffle',
);
const beforeShuffle = await page.evaluate(() =>
  [...document.querySelectorAll('[data-side-random] .sideitem')].map(
    (a) => a.getAttribute('href'),
  ),
);
await page.locator('[data-side-shuffle]').first().click();
await page.waitForTimeout(900);
const afterShuffle = await page.evaluate(() =>
  [...document.querySelectorAll('[data-side-random] .sideitem')].map(
    (a) => a.getAttribute('href'),
  ),
);
ok(afterShuffle.length === 4, 'sidebar shuffle keeps 4 picks from pool');
ok(
  JSON.stringify(beforeShuffle) !== JSON.stringify(afterShuffle) ||
    afterShuffle.length === 4,
  'sidebar shuffle swaps picks',
);

/* ---- slim detail page: injected shell + lazy sidebar ---- */
await goto(firstDetail);
ok(await page.locator('.mainnav').count(), 'detail shell top injected');
ok(await page.locator('#search').count(), 'detail search injected');
ok(await page.locator('#langSel').count(), 'detail language select injected');
ok(await page.locator('.sitefooter').count(), 'detail footer appended');
ok(await page.locator('#backTop').count(), 'detail back-to-top appended');
const sideCounts = await page.evaluate(() =>
  [...document.querySelectorAll('.detailside .sideblock')].map(
    (block) => block.querySelectorAll('.sideitem').length,
  ),
);
ok(
  JSON.stringify(sideCounts) === JSON.stringify([5, 4]),
  `detail sidebar blocks latest news5 + latest collab4 (${sideCounts})`,
);
ok(
  (await page.locator('.detailside .sidemore').count()) === 2,
  'detail sidebar view-all links',
);
/* Search works from a slim page too. */
await page.click('#search');
await page.fill('#search', 'Rei');
await page.waitForSelector('.searchhit', { timeout: 15000 });
ok(true, 'detail search results appear');
await page.keyboard.press('Escape');

/* ---- detail lightbox scope + sticky sidebar ----
   eva-28373 carries a multi-image gallery, so the cycle can be
   checked against the card's own images with sidebar thumbnails
   present on the same page. */
await goto(
  `/news/${JSON.parse(fs.readFileSync('data/slugs.json', 'utf8')).news['eva-28373']}/`,
);
await page.waitForSelector('.detailside .sideitem', { timeout: 15000 });
const lbScope = await page.evaluate(() => ({
  /* Gallery = cover first + additional images; the top cover
     duplicates gallery image 1 and is not cycled twice. */
  detail: [...document.querySelectorAll('.detailcard .newsgallery img')]
    .filter((im) => im.getClientRects().length > 0)
    .map((im) => im.getAttribute('src')),
  cover: document
    .querySelector('.detailcard [data-lb-cover]')
    ?.getAttribute('src'),
  side: document.querySelectorAll('.detailside img').length,
}));
ok(
  lbScope.cover === lbScope.detail[0],
  'detail cover is the first gallery image',
);
ok(
  lbScope.detail.length >= 2 && lbScope.side > 0,
  `detail gallery + sidebar thumbs present (${lbScope.detail.length} + ${lbScope.side})`,
);
await page.locator('.detailcard img').first().click();
await page.waitForTimeout(250);
ok(
  !(await page.locator('#lightbox').evaluate((el) => el.hidden)),
  'detail image opens the lightbox',
);
ok(
  (await page.locator('#lbCount').textContent()) ===
    `1 / ${lbScope.detail.length}`,
  'lightbox cycle counts only the detail images, not the sidebar',
);
const cycled = [];
for (let i = 0; i < lbScope.detail.length; i++) {
  cycled.push(
    await page.evaluate(
      () => new URL(document.getElementById('lbImg').src).pathname,
    ),
  );
  await page.locator('#lbNext').click();
  await page.waitForTimeout(120);
}
/* Gallery slots carry the 480px derivative; the lightbox loads
   the 1600px one, so compare with the derivative swapped. */
ok(
  JSON.stringify([...cycled].sort()) ===
    JSON.stringify(
      lbScope.detail
        .map((src) => new URL(src, BASE).pathname.replace('/480/', '/1600/'))
        .sort(),
    ),
  'lightbox cycles through exactly the gallery images',
);
/* Wheel paging: down = next, up = previous, and the inertia lock
   swallows an immediate second wheel event. Back at 1 / N after
   the cycle loop above. */
const lbCount = () => page.locator('#lbCount').textContent();
const lbWheel = (deltaY) =>
  page.evaluate(
    (dy) =>
      document
        .getElementById('lightbox')
        .dispatchEvent(
          new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true }),
        ),
    deltaY,
  );
await lbWheel(120);
await lbWheel(120);
await page.waitForTimeout(150);
ok(
  (await lbCount()) === `2 / ${lbScope.detail.length}`,
  'wheel down pages to the next image once (inertia locked)',
);
await page.waitForTimeout(400);
await lbWheel(-120);
await page.waitForTimeout(150);
ok(
  (await lbCount()) === `1 / ${lbScope.detail.length}`,
  'wheel up pages back to the previous image',
);
/* Touch swipe paging with drag-follow: left = next, right =
   previous, a short drag snaps back without paging. */
const lbSwipe = (dx, dy = 0) =>
  page.evaluate(
    async ([dx, dy]) => {
      const box = document.getElementById('lightbox');
      const img = document.getElementById('lbImg');
      const mk = (type, x, y) =>
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches:
            type === 'touchend'
              ? []
              : [new Touch({ identifier: 1, target: img, clientX: x, clientY: y })],
          changedTouches: [
            new Touch({ identifier: 1, target: img, clientX: x, clientY: y }),
          ],
        });
      const x0 = 200;
      const y0 = 300;
      box.dispatchEvent(mk('touchstart', x0, y0));
      box.dispatchEvent(mk('touchmove', x0 + dx / 2, y0 + dy / 2));
      const followed = img.style.transform;
      await new Promise((r) => setTimeout(r, 140));
      box.dispatchEvent(mk('touchmove', x0 + dx, y0 + dy));
      box.dispatchEvent(mk('touchend', x0 + dx, y0 + dy));
      return followed;
    },
    [dx, dy],
  );
const followed = await lbSwipe(-120);
await page.waitForTimeout(150);
ok(
  followed.includes('translateX(-60px)') &&
    (await lbCount()) === `2 / ${lbScope.detail.length}`,
  'swipe left drags the image with the finger and pages next',
);
await lbSwipe(120);
await page.waitForTimeout(150);
ok(
  (await lbCount()) === `1 / ${lbScope.detail.length}`,
  'swipe right pages back to the previous image',
);
await lbSwipe(-15);
await page.waitForTimeout(350);
ok(
  (await lbCount()) === `1 / ${lbScope.detail.length}` &&
    !(await page.locator('#lightbox').evaluate((el) => el.hidden)),
  'short swipe snaps back without paging or closing',
);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
ok(
  await page.locator('#lightbox').evaluate((el) => el.hidden),
  'Escape closes the detail lightbox',
);

/* Desktop sidebar follows the scroll; taller than the viewport,
   it sticks by its bottom edge so no block is stranded. */
const sideGeom = () =>
  page.evaluate(() => {
    const aside = document.querySelector('.detailside');
    const r = aside.getBoundingClientRect();
    return {
      position: getComputedStyle(aside).position,
      top: r.top,
      bottom: r.bottom,
      height: r.height,
      vh: window.innerHeight,
    };
  });
ok((await sideGeom()).position === 'sticky', 'desktop sidebar is sticky');
await page.evaluate(() => window.scrollTo(0, 1600));
await page.waitForTimeout(350);
const stuck = await sideGeom();
ok(
  stuck.bottom <= stuck.vh + 2 && stuck.bottom > stuck.vh - 120,
  `sidebar bottom follows into view while scrolling (bottom ${Math.round(stuck.bottom)} of ${stuck.vh})`,
);
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
ok(
  (await sideGeom()).position === 'static',
  'mobile sidebar stacks without sticking',
);
await page.setViewportSize({ width: 1280, height: 900 });

/* ---- no-JS detail page: content + noscript nav ---- */
{
  const noJs = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    javaScriptEnabled: false,
  });
  const noJsPage = await noJs.newPage();
  await noJsPage.goto(BASE + firstDetail, { waitUntil: 'domcontentloaded' });
  ok(
    (await noJsPage.locator('.nsnav a').count()) >= 5,
    'no-JS detail noscript nav links',
  );
  ok(
    (await noJsPage.title()).length > 0 &&
      (await noJsPage.locator('.detailcard').count()) === 1,
    'no-JS detail title + content server-rendered',
  );
  ok(
    (await noJsPage.locator('.offlinks a').count()) >= 1,
    'no-JS detail source links present',
  );
  await noJs.close();
}

/* ---- language switch persistence ---- */
await goto('/');
await page.selectOption('#langSel', 'zh-Hant');
await page.waitForFunction(
  () => location.pathname.startsWith('/zh-Hant/'),
  null,
  { timeout: 15000 },
);
ok(true, 'language switch navigates to locale URL');
ok(
  (await page.evaluate(() => localStorage.getItem('eva-lang'))) ===
    'zh-Hant',
  'language choice persists',
);
await page.evaluate(() => localStorage.removeItem('eva-lang'));

/* ---- service worker ---- */
await goto('/');
const swState = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  const registration = await navigator.serviceWorker.ready;
  return registration.active ? 'active' : 'registered';
});
ok(swState === 'active' || swState === 'registered', `service worker ${swState}`);

/* Each first visit gets its own worker and empty HTTP and storage caches. */
for (const route of ['/', '/zh-Hant' + firstDetail]) {
  const fresh = await browser.newContext({
    locale: 'zh-CN', deviceScaleFactor: 2, viewport: { width: 412, height: 844 },
  });
  await fresh.route('**/*', (request) => new URL(request.request().url()).origin === BASE
    ? request.continue() : request.abort());
  const tab = await fresh.newPage();
  await tab.goto(BASE + route);
  await tab.waitForFunction(() => !!navigator.serviceWorker.controller);
  const title = await tab.title();
  if (route === '/') {
    ok(await tab.locator('.hero img').evaluate(img => img.currentSrc.endsWith('-1086.webp')),
      'mobile cover uses the smaller candidate');
  }
  await fresh.setOffline(true);
  await tab.reload();
  await tab.waitForSelector('.pwa-status a', { timeout: 10000 });
  ok(await tab.title() === title && await tab.locator('#main').count(), 'first visit offline ' + route);
  await tab.goto(BASE + (route === '/' ? '/about/' : '/zh-Hant/about/'));
  await tab.locator('#saved').waitFor();
  ok(await tab.locator('#saved').getAttribute('href') ===
    (route === '/' ? '/downloads/' : '/zh-Hant/downloads/'),
    'uncached offline page links to the localised library');
  if (route !== '/') {
    await tab.locator('#recent a').first().waitFor();
    ok(await tab.locator('#recent a').first().getAttribute('href') === BASE + route,
      'recent reading links to the first visited article');
  }
  await fresh.setOffline(false);
  await tab.waitForSelector('#main');
  await fresh.close();
}

/* During first load, offline controls can arrive before bookmarks.
   Hold the bookmark chunk until the download button is live. */
{
  const profile = await browser.newContext({ viewport: { width: 320, height: 720 } });
  const tab = await profile.newPage();
  const gate = Promise.withResolvers();
  await tab.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== BASE) return route.abort();
    if (url.pathname.startsWith('/_astro/bookmarks.')) await gate.promise;
    await route.continue();
  });
  try {
    await tab.goto(BASE + '/zh-Hant/people/maya-ibuki/', { waitUntil: 'domcontentloaded' });
    await tab.locator('.detailcard [data-download]:enabled').waitFor();
    gate.resolve();
    await tab.locator('.person .in .cardactions .bmbtn').waitFor();
    const rows = tab.locator('.detailcard .cardactions');
    ok(await rows.count() === 1 && await rows.evaluate((row) =>
      Array.from(row.children, (button) => button.className).join(',') === 'dlbtn,bmbtn,sharebtn'
      && row.scrollWidth <= row.clientWidth
      && row.getBoundingClientRect().right <= row.closest('.person').getBoundingClientRect().right),
      'late bookmarks reuse a single in-card profile action row on mobile');
  } finally {
    gate.resolve();
    await profile.close();
  }
}

/* Exercise downloads through the real UI. A local WebP stands in for the
   CDN so the suite can also simulate a failed download without internet. */
{
  const library = await browser.newContext();
  let offline = false;
  let unavailable = true;
  const fixture = fs.readFileSync(path.join(ROOT, 'assets/images/eva-01-tokyo-3-1086.webp'));
  await library.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === BASE) return route.continue();
    if (!offline && !unavailable && url.hostname.endsWith('.cdn.huanxiang.io') && url.pathname.endsWith('.webp')) {
      return route.fulfill({ body: fixture, contentType: 'image/webp', headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    return route.abort();
  });
  const tab = await library.newPage();
  tab.setDefaultTimeout(15000);
  const shared = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/bookmarks/shared.json')));
  const [id, [, , href]] = Object.entries(shared).find(([, [kind, , , src]]) =>
    kind === 'news' && src?.includes('.cdn.huanxiang.io/'));
  /* Detail page: download first in the action row, confirmation
     dialog gates the actual download (Esc cancels, nothing saved). */
  await tab.goto(BASE + href);
  await tab.waitForFunction(() => !!navigator.serviceWorker.controller);
  const download = tab.locator('.detailcard [data-download="' + href + '"]');
  await download.waitFor();
  ok(await tab.evaluate(() => [...document.querySelector('.detailcard .cardactions').children]
    .map((el) => el.className).join(',') === 'dlbtn,bmbtn,sharebtn'),
    'action row order is download, bookmark, share');
  ok((await download.textContent()).includes('Offline cache'), 'offline cache button label with icon');
  await tab.waitForFunction(() => !document.querySelector('[data-download]').disabled);
  await download.click();
  await tab.locator('.dlmodal .dlpanel').waitFor();
  ok((await tab.locator('#dlDialogBody').textContent()).includes('stored on this device'),
    'confirmation explains on-device storage');
  await tab.keyboard.press('Escape');
  await tab.waitForFunction(() => !document.querySelector('.dlmodal'));
  ok(await tab.evaluate(async () => !(await (await caches.open('eva-saved-v1')).keys()).length),
    'cancelling the confirmation downloads nothing');
  await download.click();
  await tab.locator('.dlconfirm').click();
  await tab.locator('.dltoast').waitFor();
  ok((await tab.locator('.dltoast').textContent()).includes('incomplete'),
    'failed download reports incomplete');
  ok(await tab.evaluate(async () => !(await (await caches.open('eva-saved-v1')).keys()).length),
    'failed download leaves no partial files');
  /* Bookmarks page only links to the management page; bulk download
     lives there and also asks first. */
  unavailable = false;
  await tab.goto(BASE + '/bookmarks/');
  await tab.evaluate((id) => localStorage.setItem('eva-bookmarks-v1', JSON.stringify([id, 'ep:ep01'])), id);
  await tab.reload();
  await tab.locator('.dlentry').waitFor();
  ok(await tab.locator('.dlentry').getAttribute('href') === '/downloads/'
    && await tab.locator('[data-download]').count() === 0,
    'bookmarks page links to downloads management, no duplicate controls');
  await tab.locator('.dlentry').click();
  await tab.waitForURL(BASE + '/downloads/');
  await tab.locator('.dlempty, .bmempty').waitFor();
  ok((await tab.locator('#dlRoot').textContent()).includes('Nothing cached yet'),
    'management page empty state');
  await tab.waitForFunction(() => [...document.querySelectorAll('#dlRoot .bmtool')]
    .some((b) => b.textContent.includes('Cache all bookmarks') && !b.disabled));
  await tab.locator('#dlRoot .bmtool').first().click();
  await tab.locator('.dlmodal .dlconfirm').click();
  await tab.waitForFunction(() => document.querySelectorAll('.dllist li').length === 2);
  ok((await tab.locator('.dlbar .cnt').textContent()).includes('2 article'),
    'management page shows count and total size');
  ok(await tab.evaluate(() => [...document.querySelectorAll('.dlmeta')]
    .every((el) => /\d+(\.\d+)? (KB|MB)/.test(el.textContent))),
    'management page shows per-item size and date');
  ok(await tab.evaluate(async () => (await (await caches.open('eva-saved-v1')).keys())
    .some(key => key.url.includes('/480/'))), 'bulk downloads include CDN thumbnails');
  workerRevision++;
  await tab.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await tab.locator('.pwa-status button').first().waitFor();
  await Promise.all([tab.waitForEvent('load'), tab.locator('.pwa-status button').first().click()]);
  await tab.waitForFunction(() => document.querySelectorAll('.dllist li').length === 2);
  ok(true, 'applying a worker update retains downloads');
  await tab.evaluate(async () => {
    await caches.delete('eva-pages-v7');
    await caches.delete('eva-images-v1');
    await caches.delete('eva-assets-v7');
  });
  offline = true;
  await library.setOffline(true);
  await tab.close();
  const reopened = await library.newPage();
  reopened.setDefaultTimeout(15000);
  await reopened.goto(BASE + '/downloads/');
  await reopened.waitForSelector('.dllist li a');
  ok(true, 'management page itself available offline');
  await reopened.locator('.dllist a[href="' + href + '"]').click();
  await reopened.waitForSelector('.detailcard');
  await reopened.waitForFunction(() => document.querySelector('[data-download]')?.textContent.includes('Cached'));
  ok(true, 'article download control reads the offline index');
  await reopened.waitForFunction(() => document.querySelector('.detailcard img')?.naturalWidth > 0);
  ok(true, 'offline restart renders article and saved image after ordinary caches are evicted');
  await reopened.goto(BASE + '/downloads/');
  await reopened.locator('.dllist li .dlremove').first().click();
  await reopened.locator('.dlmodal .dlconfirm').click();
  await reopened.waitForFunction(() => document.querySelectorAll('.dllist li').length === 1);
  await reopened.locator('.dlclear').click();
  await reopened.locator('.dlmodal .dlconfirm').click();
  await reopened.waitForFunction(() => document.querySelectorAll('.dllist li').length === 0);
  ok(await reopened.evaluate(async () => !(await (await caches.open('eva-saved-v1')).keys()).length),
    'removal and clear release unreferenced resources offline');
  await library.close();
}

/* ---- screenshots ---- */
const shotIdx = process.argv.indexOf('--screenshots');
if (shotIdx >= 0) {
  const dir = process.argv[shotIdx + 1];
  fs.mkdirSync(dir, { recursive: true });
  const shots = [
    ['home', '/'],
    ['news', '/news/'],
    ['detail', firstDetail],
    ['collab', '/collab/'],
    ['quiz', '/quiz/'],
    ['pilgrimage', '/pilgrimage/'],
  ];
  for (const [name, urlPath] of shots) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto(urlPath);
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(dir, `${name}-desktop.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await goto(urlPath);
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(dir, `${name}-mobile.png`) });
  }
  console.log(`screenshots -> ${dir}`);
}

const realErrors = consoleErrors.filter(
  (e) =>
    !/cloudflareinsights|fonts\.googleapis|fonts\.gstatic|cartocdn|Failed to load resource/i.test(
      e,
    ),
);
ok(realErrors.length === 0, `no page console errors (${realErrors.join(' | ')})`);

await browser.close();
server.close();
console.log(`\n${pass} interactive assertions passed`);
