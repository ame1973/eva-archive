/**
 * Headless-Chromium interaction tests against dist/ (run after
 * `npm run build`): `npm run test:interactive`.
 *
 * Uses playwright-core with a locally installed Chromium
 * (CHROME_PATH, or the Playwright browser cache). External
 * requests (fonts, beacon, map tiles) are aborted so the run is
 * hermetic; the pilgrimage check stubs the tile style locally and
 * requires the real MapLibre canvas, markers and worker asset to
 * load — the static fallback is never accepted as a pass.
 *
 * Screenshots: `node tests/interactive.mjs --screenshots <dir>`
 * captures desktop + mobile home/news/collab/quiz/pilgrimage.
 */
import fs from 'node:fs';
import { checkMobileArchive } from './interactive/mobile-archive.mjs';
import { checkShell } from './interactive/shell.mjs';
import { checkSearchAndImages } from './interactive/search.mjs';
import { checkArchives } from './interactive/archives.mjs';
import { checkQuizAndGuides } from './interactive/quiz.mjs';
import { checkDetails } from './interactive/details.mjs';
import { checkOffline } from './interactive/offline.mjs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { chromium } from 'playwright-core';

const ROOT = path.resolve('dist');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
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
function reviseWorker() {
  workerRevision++;
}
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

await checkShell({ page, goto, ok });

await checkSearchAndImages({ page, goto, ok, browser, BASE });

await checkMobileArchive({ browser, BASE, ok });
await checkArchives({ page, goto, ok });

await checkQuizAndGuides({ page, goto, ok });

const firstDetail = await checkDetails({ page, goto, ok, browser, BASE });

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

await checkOffline({ page, goto, ok, browser, BASE, ROOT, firstDetail, reviseWorker });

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
