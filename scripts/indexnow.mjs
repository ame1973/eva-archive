// Notify IndexNow (Bing, Yandex, Seznam, Naver…) about recently
// changed pages after a deploy, so they are discovered without
// waiting for a crawl. The sitemap is an index of per-section/year
// shards; only shards whose index <lastmod> is within the last
// 3 days (Asia/Hong_Kong) are fetched, and only URLs whose own
// <lastmod> is within that window are submitted, plus the homepage.
// Deploys happen many times a day (news/re-audit batches), so this
// keeps each submission to the records that actually changed.
// Runs in CI after the Pages deploy; failures never fail the deploy
// (the workflow job is continue-on-error).
// Set INDEXNOW_DRY_RUN=1 to print what would be submitted, no POST.
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { SITE_URL } from '../lib/config.ts';
const HOST = new URL(SITE_URL).hostname;
const publicDir = path.join(process.cwd(), 'public');
const keyFile = (await readdir(publicDir)).find((name) =>
  /^[a-f0-9]{32}\.txt$/.test(name),
);
if (!keyFile) throw new Error('IndexNow key file not found in public');
const key = keyFile.replace(/\.txt$/, '');

// Cutoff date (YYYY-MM-DD) in Asia/Hong_Kong, 3 days back. Sitemap
// lastmod values here are date-only, so string comparison is exact.
const todayHkt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Hong_Kong',
}).format(new Date());
const cutoff = new Date(`${todayHkt}T00:00:00Z`);
cutoff.setUTCDate(cutoff.getUTCDate() - 3);
const cutoffDate = cutoff.toISOString().slice(0, 10);

const index = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const shardUrls = [];
for (const [, block] of index.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/g)) {
  const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
  const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
  if (loc && lastmod && lastmod.slice(0, 10) >= cutoffDate) shardUrls.push(loc);
}
console.log(
  `IndexNow: ${shardUrls.length} sitemap shards with lastmod >= ${cutoffDate}`,
);

const urls = new Set([`https://${HOST}/`]);
for (const shardUrl of shardUrls) {
  const shard = await (await fetch(shardUrl)).text();
  for (const [, block] of shard.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
    if (loc && lastmod && lastmod.slice(0, 10) >= cutoffDate) urls.add(loc);
  }
}
const urlList = [...urls];
console.log(
  `IndexNow: ${urlList.length} URLs with lastmod >= ${cutoffDate} (incl. homepage)`,
);

if (process.env.INDEXNOW_DRY_RUN === '1') {
  for (const url of urlList.slice(0, 10)) console.log(`  ${url}`);
  if (urlList.length > 10) console.log(`  … and ${urlList.length - 10} more`);
  process.exit(0);
}

for (let i = 0; i < urlList.length; i += 10000) {
  const chunk = urlList.slice(i, i + 10000);
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: HOST,
      key,
      keyLocation: `https://${HOST}/${keyFile}`,
      urlList: chunk,
    }),
  });
  console.log(`IndexNow: submitted ${chunk.length} URLs, HTTP ${response.status}`);
  if (!response.ok && response.status !== 202) {
    throw new Error(
      `IndexNow rejected the submission: HTTP ${response.status} ${await response.text()}`,
    );
  }
}
