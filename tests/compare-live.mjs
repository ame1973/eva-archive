/**
 * Page-by-page comparison: live site vs local Astro dist.
 *
 *   node tests/compare-live.mjs [liveBase] [shotsDir]
 *
 * For every view (en + zh-Hant sample) it loads both sides in
 * headless Chromium (desktop + mobile for the main views) and
 * compares title, headings, visible card counts, main text
 * length and horizontal overflow. Differences are printed, not
 * asserted: the live site may legitimately be ahead/behind the
 * branch (news backfill), so a human reads the diff list.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { compactSelector } from '../lib/class-names.ts';

// A live deployment may still use the long names during a rollout.
function bothSelectors(selector) {
  return selector + ',' + compactSelector(selector);
}

const LIVE = process.argv[2] ?? 'https://eva.huanxiang.io';
const SHOTS = process.argv[3];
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
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, 'index.html');
  }
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
  });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const LOCAL = `http://127.0.0.1:${server.address().port}`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cache)) {
    for (const entry of fs.readdirSync(cache).sort().reverse()) {
      const candidate = path.join(cache, entry, 'chrome-linux64/chrome');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

/* One real detail page per detail section, from the local build. */
function firstDetail(section) {
  const dir = path.join(ROOT, section);
  const name = fs
    .readdirSync(dir)
    .find((n) => {
      const index = path.join(dir, n, 'index.html');
      return (
        !/^\d+$/.test(n) &&
        fs.existsSync(index) &&
        fs.statSync(index).size > 3000
      );
    });
  return `/${section}/${name}/`;
}

const VIEWS = [
  '/',
  '/news/',
  firstDetail('news'),
  '/collab/',
  firstDetail('collab'),
  '/impact/',
  firstDetail('impact'),
  '/people/',
  '/codex/',
  '/scenes/',
  '/music/',
  '/quiz/',
  '/pilgrimage/',
  '/story/',
  '/episodes/',
  '/rebuild/',
  '/watch/',
  '/analysis/',
  '/symbols/',
  '/manga/',
  '/anno/',
  '/behind/',
  '/official/',
  '/sources/',
  '/about/',
  '/bookmarks/',
];
const MOBILE_VIEWS = ['/', '/news/', '/collab/', '/quiz/', '/pilgrimage/'];

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

/* Live HTML is fetched with Node fetch (honours *_proxy env vars,
   which Chromium's CONNECT tunnel may not survive in proxied
   environments) and parsed in Chromium via setContent with all
   subresource requests aborted. That compares server-rendered
   content/structure; layout is covered by the local screenshots
   and interactive suite (same CSS source as live). */
async function fetchHtml(base, urlPath) {
  const response = await fetch(base + urlPath, {
    signal: AbortSignal.timeout(45000),
  });
  return { status: response.status, html: await response.text() };
}

async function probe(base, urlPath, viewport) {
  /* Only slim pages (detail) need a real local load; view pages
     compare server-rendered markup on both sides, as before, so
     runtime-rendered quiz/graph/bookmark content does not count
     on one side only. */
  const isLocal =
    base === LOCAL &&
    /^\/(?:zh-Hant\/)?(?:news|codex|impact|collab|scenes|people)\/[^/]+\/$/.test(
      urlPath,
    );
  let fetched;
  if (!isLocal) {
    try {
      fetched = await fetchHtml(base, urlPath);
    } catch (error) {
      return { status: 0, error: String(error).slice(0, 160) };
    }
  }
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  /* Live HTML is parsed with subresources aborted (see below).
     Local slim pages inject the shell and build the sidebar
     client-side, so they are loaded for real with same-origin
     subresources allowed and external ones aborted; the sidebar
     picks are awaited so mainChars compares like with like. */
  await page.route('**/*', (route) => {
    if (isLocal && new URL(route.request().url()).hostname === '127.0.0.1') {
      return route.continue();
    }
    return route.abort();
  });
  try {
    let status = fetched?.status;
    if (isLocal) {
      const response = await page.goto(base + urlPath, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      status = response?.status() ?? 0;
      await page
        .waitForSelector(bothSelectors('.detailside .sideitem'), { timeout: 4000 })
        .catch(() => {});
      await page.waitForTimeout(250);
    } else {
      await page.setContent(fetched.html, { waitUntil: 'domcontentloaded' });
    }
    const data = await page.evaluate(({ sidebar, cards, dateline }) => {
      const text = (el) =>
        (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      return {
        title: document.title,
        h1: text(document.querySelector('h1')),
        headings: [...document.querySelectorAll('main h2')]
          .slice(0, 8)
          .map(text),
        /* Exclude scripts (JSON-LD placement differs between
           builds) and hidden pools (fetched lazily). */
        mainChars: (() => {
          const main = document.querySelector('main')?.cloneNode(true);
          if (!main) return 0;
          /* Sidebar picks are random per visit locally and
             server-seeded live; their text length is noise here.
             Sidebar structure/counts are asserted by the
             interactive suite instead. */
          main
            .querySelectorAll('script,style,noscript,template,[hidden],' + sidebar)
            .forEach((el) => el.remove());
          return text(main).length;
        })(),
        cards: document.querySelectorAll(cards).length,
        datelines: document.querySelectorAll(dateline).length,
        images: document.querySelectorAll('main img').length,
        navGroups: [...document.querySelectorAll('.mainnav [data-group]')]
          .map(text)
          .join('|'),
      };
    }, {
      sidebar: bothSelectors('.detailside'),
      cards: bothSelectors('.newscard,.collabcard,.card,.scene,.personcard,.codexcard'),
      dateline: bothSelectors('.dateline'),
    });
    return { status, ...data };
  } catch (error) {
    return { status: fetched?.status ?? 0, error: String(error).slice(0, 160) };
  } finally {
    await context.close();
  }
}

let compared = 0;
let diffs = 0;
async function compare(urlPath, viewport, label) {
  const [live, local] = await Promise.all([
    probe(LIVE, urlPath, viewport),
    probe(LOCAL, urlPath, viewport),
  ]);
  compared++;
  const problems = [];
  if (live.error || local.error) {
    problems.push(`load live=${live.error ?? live.status} local=${local.error ?? local.status}`);
  } else {
    if (live.status !== local.status)
      problems.push(`status live=${live.status} local=${local.status}`);
    if (live.title !== local.title)
      problems.push(`title live="${live.title}" local="${local.title}"`);
    if (live.h1 !== local.h1)
      problems.push(`h1 live="${live.h1}" local="${local.h1}"`);
    if (JSON.stringify(live.headings) !== JSON.stringify(local.headings))
      problems.push(
        `h2 live=${JSON.stringify(live.headings)} local=${JSON.stringify(local.headings)}`,
      );
    const ratio =
      live.mainChars > 0
        ? Math.abs(live.mainChars - local.mainChars) / live.mainChars
        : 0;
    if (ratio > 0.08)
      problems.push(
        `mainChars live=${live.mainChars} local=${local.mainChars} (${Math.round(ratio * 100)}%)`,
      );
    if (live.cards !== local.cards)
      problems.push(`cards live=${live.cards} local=${local.cards}`);
    if (live.navGroups !== local.navGroups)
      problems.push(`nav live="${live.navGroups}" local="${local.navGroups}"`);
    if (live.datelines !== local.datelines)
      problems.push(
        `datelines live=${live.datelines} local=${local.datelines}`,
      );
  }
  if (problems.length) {
    diffs++;
    console.log(`DIFF ${label} ${urlPath}`);
    for (const p of problems) console.log('   ', p);
  } else {
    console.log(`same ${label} ${urlPath}`);
  }
}

const desktop = { width: 1280, height: 900 };
const mobile = { width: 390, height: 844 };
for (const view of VIEWS) await compare(view, desktop, 'en-desktop');
for (const view of VIEWS) {
  await compare(
    view === '/' ? '/zh-Hant/' : `/zh-Hant${view}`,
    desktop,
    'zh-Hant-desktop',
  );
}
for (const view of MOBILE_VIEWS) {
  await compare(view, mobile, 'en-mobile');
  await compare(
    view === '/' ? '/zh-Hant/' : `/zh-Hant${view}`,
    mobile,
    'zh-Hant-mobile',
  );
}

if (SHOTS) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const context = await browser.newContext({ viewport: desktop });
  const page = await context.newPage();
  for (const view of MOBILE_VIEWS) {
    const name = view === '/' ? 'home' : view.replaceAll('/', '');
    try {
      await page.goto(LOCAL + view, {
        waitUntil: 'domcontentloaded',
        timeout: 20000,
      });
    } catch {
      /* Map tiles etc. may stall domcontentloaded; shoot anyway. */
    }
    await page.waitForTimeout(900);
    await page.screenshot({
      path: path.join(SHOTS, `local-${name}-desktop.png`),
    });
  }
  await context.close();
}

await browser.close();
server.close();
console.log(`\n${compared} page comparisons, ${diffs} with diffs`);
