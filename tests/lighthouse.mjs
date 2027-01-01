/**
 * Local Lighthouse against dist/ (run after `npm run build`):
 * `npm run lighthouse`. Serves dist on localhost and audits home,
 * a news detail page and the collab list. Prints category scores;
 * full JSON reports land in /tmp/eva-lighthouse/ (EVA_LH_OUT overrides).
 */
import fs from 'node:fs';
import http from 'node:http';
import { createGzip } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import lighthouse from 'lighthouse';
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
  const gzip = /\.(html|css|js|json|svg|xml)$/.test(file) && req.headers['accept-encoding']?.includes('gzip');
  if (gzip) res.setHeader('Content-Encoding', 'gzip');
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
  });
  const stream = fs.createReadStream(file);
  (gzip ? stream.pipe(createGzip()) : stream).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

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

/* A real news detail page (not a pagination or stub page). */
const newsDetail = fs
  .readdirSync(path.join(ROOT, 'news'))
  .find((name) => {
    const index = path.join(ROOT, 'news', name, 'index.html');
    return (
      !/^\d+$/.test(name) &&
      fs.existsSync(index) &&
      fs.statSync(index).size > 3000
    );
  });

const pages = [
  ['home', '/'],
  ['news-detail', `/news/${newsDetail}/`],
  ['collab', '/collab/'],
  ['home-zh', '/zh-Hant/'],
  ['collab-zh', '/zh-Hant/collab/'],
];

const outDir = process.env.EVA_LH_OUT || '/tmp/eva-lighthouse';
fs.mkdirSync(outDir, { recursive: true });
// Give this run its own profile and let Chrome select an unused CDP port.
// Playwright closes the process over its pipe before profile cleanup on Windows.
const profile = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'eva-lighthouse-'));
let browser;
try {
  browser = await chromium.launchPersistentContext(profile, {
    executablePath: findChrome(),
    args: ['--remote-debugging-port=0', '--disable-dev-shm-usage'],
    headless: true,
  });
  const endpoint = await fs.promises.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8');
  const port = Number(endpoint.split('\n')[0]);
  if (!Number.isInteger(port) || port <= 0) throw new Error('Missing Lighthouse port');
  for (const [name, urlPath] of pages) {
    const result = await lighthouse(BASE + urlPath, {
      port,
      output: 'json',
      logLevel: 'error',
      onlyCategories: [
        'performance',
        'accessibility',
        'best-practices',
        'seo',
      ],
    });
    const categories = result.lhr.categories;
    const scores = Object.fromEntries(
      Object.entries(categories).map(([key, cat]) => [
        key,
        Math.round((cat.score ?? 0) * 100),
      ]),
    );
    fs.writeFileSync(
      path.join(outDir, `${name}.json`),
      JSON.stringify(result.lhr, null, 2),
    );
    const audits = result.lhr.audits;
    const fonts = audits['resource-summary'].details.items.find((item) => item.resourceType === 'font');
    console.log(name, urlPath, JSON.stringify(scores), 'LCP', audits['largest-contentful-paint'].displayValue,
      'fonts', fonts?.transferSize, 'bytes');
  }
} finally {
  server.close();
  await browser?.close();
  await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 });
}
