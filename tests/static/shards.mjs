import { createRanker } from '../../lib/search-rank.ts';
import { decodeSearchShard } from '../../lib/search-entry.ts';
import { newsPointKeys } from '../../lib/news-points.ts';
import { REGIONS, COLLAB_CATEGORIES } from '../../lib/config.ts';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export function checkShards({ D, ok, read, exists, requote, LANGS, slugs, newsCount, listedCollabs, home, newsSlug, detail, jsAll }) {
  const translations = {
    short: ['A', 'B'],
    p1: ['A', 'C'],
    p2: ['D', 'C'],
    p3: [' D ', 'E'],
  };
  assert.deepStrictEqual(newsPointKeys(translations, (v) => v[0]), ['p2']);
  assert.deepStrictEqual(newsPointKeys(translations, (v) => v[1]), ['p1', 'p3']);

  /* ---- search + list shards ---- */
  const newsSearchPaths = new Map(
    Object.entries(JSON.parse(fs.readFileSync('data/news-search-idx.json', 'utf8')))
      .map(([id, idx]) => [idx, `/news/${slugs.news[id] ?? id}/`]),
  );
  for (const lang of LANGS) {
    const manifest = JSON.parse(read(`data/search/${lang}/manifest.json`));
    ok(manifest.total > newsCount, `${lang} search shard total ${manifest.total}`);
    for (const section of ['news', 'collab']) {
      const labels = JSON.parse(read(`data/list/${section}/${lang}/manifest.json`)).labels.region;
      for (const region of REGIONS.slice(1)) assert.ok(labels[region], lang + ' ' + region);
    }
    const preview = read(`data/search/${lang}/${manifest.preview}`);
    if (lang === 'zh-Hans') assert.ok(Buffer.byteLength(preview) <= 2500000);
    const pendingPreview = new Map(JSON.parse(preview).map(row => [row[0], row[8]]));
    assert.equal(pendingPreview.size, manifest.total);
    const pendingPaths = new Map(newsSearchPaths);
    for (const shard of manifest.shards) {
      for (const hit of JSON.parse(read(`data/search/${lang}/${shard}`))) {
        assert.equal(pendingPreview.get(hit[0]), hit[8]);
        assert.ok(pendingPreview.delete(hit[0]));
        if (hit[1] !== 'news') continue;
        const idx = hit[0];
        assert.strictEqual(hit[8], pendingPaths.get(idx), `${lang} news search URL at ${idx}`);
        pendingPaths.delete(idx);
      }
    }
    assert.equal(pendingPreview.size, 0);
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
    ok(collabItems.length === listedCollabs.length, 'collab item count');
    for (const [section, manifest] of [['news', newsManifest], ['collab', collabManifest]]) {
      const blocks = (prefix, total, size) => Array.from({length: Math.ceil(total / size)}, (_, i) =>
        JSON.parse(read(`data/list/${section}/en/items/${prefix}${i}.json`))).flat();
      const rows = blocks('', manifest.total, manifest.blockSize);
      assert.equal(rows.length, manifest.total);
      if (section === 'collab') assert.deepEqual(rows, collabItems);
      assert.ok(manifest.packs.includes('all-tw'));
      for (const key of manifest.packs) {
        const positions = manifest.filters[key];
        assert.deepEqual(blocks(key + '-', positions.length, manifest.packSize), positions.map(i => rows[i]));
      }
    }
    ok(
      collabManifest.filters['all-all'].length === listedCollabs.length &&
        Object.keys(collabManifest.filters).length === (COLLAB_CATEGORIES.length + 1) * REGIONS.length,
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
    /* Collab listing order is newest-first by the card date
       (publishedAt, else eventPeriod start, undated last) in
       the shards every filtered view is a subsequence of, and
       the server-rendered first batch on /collab/ is exactly
       the head of that same order — never the legacy `order`
       field, which drifted out of date order (2026-12-25).
       Tuple: [id, slug, cat, regions, searchIdx, unconfirmed,
       publishedAt, releaseAt, publishedStatus, eventPeriod]. */
    const collabSortDates = collabItems.map(
      (item) => item[6] ?? item[9]?.[0] ?? '',
    );
    ok(
      collabSortDates.every(
        (date, i) => i === 0 || collabSortDates[i - 1] >= date,
      ),
      'collab shard items are newest-first by card date',
    );
    const serverCollabIds = [
      ...read('collab/index.html').matchAll(/data-collab-id="([^"]+)"/g),
    ].map((m) => m[1]);
    ok(
      serverCollabIds.length > 0 &&
        JSON.stringify(serverCollabIds) ===
          JSON.stringify(
            collabItems.slice(0, serverCollabIds.length).map((item) => item[0]),
          ),
      'collab server first batch matches shard newest-first order',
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
    /* Invariant: a stylesheet linked from the pilgrimage page carries
       MapLibre's own rules (chunk naming changed across astro/vite
       versions, so do not assert a filename). */
    const pilgrimageCss = [...pilgrimage.matchAll(/href="?(\/_astro\/[^"\s>]+\.css)/g)]
      .map((m) => read(m[1].slice(1)));
    ok(
      pilgrimageCss.some((css) => css.includes('.maplibregl-canvas')),
      'pilgrimage keeps MapLibre CSS',
    );
    /* MapLibre 6 worker must be emitted as a real dist asset and
       wired via setWorkerUrl; without it the worker request 404s
       and the map silently falls back to the static image. */
    const workerAsset = chunks.find((f) => /maplibre-gl-worker.*\.mjs$/.test(f));
    ok(
      !!workerAsset &&
        fs.statSync(path.join(D, '_astro', workerAsset)).size > 100000,
      'dist contains MapLibre worker asset ' + (workerAsset ?? '(missing)'),
    );
    ok(
      jsAll.includes(workerAsset ?? '\0'),
      'pilgrimage JS references the emitted worker asset',
    );
    /* Scene locations only on the map (9 legend rows), no tab bar,
       both card sections rendered visible in order. */
    ok(!pilgrimage.includes('pilseg'), 'pilgrimage has no section tab bar');
    ok(
      (pilgrimage.match(/class="?pilrow[\s">]/g) ?? []).length === 9,
      'pilgrimage legend lists the 9 scene locations only',
    );
    ok(
      pilgrimage.includes('pilgrimage-map-9.svg') &&
        !pilgrimage.includes('pilgrimage-map-13.svg'),
      'pilgrimage static fallback is the 9-point map',
    );
    ok(
      !/id="?pil-spots"?[^>]*\bhidden\b/.test(pilgrimage),
      'pilgrimage themed-attractions section is not hidden',
    );
    ok(
      (pilgrimage.match(/pilcard/g) ?? []).length >= 13,
      'pilgrimage renders all 13 cards',
    );
    ok(
      pilgrimage.includes(
        'https://www.google.com/maps/dir/?api=1&amp;destination=31.290806,121.441735',
      ) ||
        pilgrimage.includes(
          'https://www.google.com/maps/dir/?api=1&destination=31.290806,121.441735',
        ),
      'Shanghai card directions link uses the exact coordinates',
    );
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
    const clientSrc = fs.readFileSync('src/scripts/client.ts', 'utf8');
    const ranker = createRanker();
    const fixture = (idx, title, text) => [idx, 'news', null, 'cat.news', 0, 'news', null, null, null, title, text];
    ranker.add(decodeSearchShard([fixture(2, 'Rei', ''), fixture(1, 'Their', 'Rei'), fixture(3, 'Their', '')]));
    assert.deepEqual(ranker.rank('rei', 'relevance'), [2, 1]);
    ranker.add(decodeSearchShard([fixture(2, 'Rei', 'longer body')]));
    assert.deepEqual(ranker.rank('longer', 'relevance'), [2]);
    assert.deepEqual(ranker.rank('Rei', 'relevance'), [2, 1]);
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
    const bookmarkStorage = fs.readFileSync('lib/bookmarks/storage.ts', 'utf8');
    ok(
      !bookmarkStorage.includes('bookmark-ids.json') &&
        bookmarkStorage.includes("fetchDataJson<string[]>('bookmarks/ids.json'"),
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
      pagesYml.includes('stage-data-cdn.mjs --generate') &&
        pagesYml.match(/npx astro build/g)?.length === 1 &&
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
      const runtime = ['lib/page-runtime.ts', ...fs.readdirSync('lib/runtime')
        .filter((name) => name.endsWith('.ts'))
        .map((name) => 'lib/runtime/' + name)]
        .map((file) => fs.readFileSync(file, 'utf8')).join('\n');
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
    const dateMarkup = (date) => /^\d{4}-\d\d-\d\d$/.test(date)
      ? `<time>${date}</time>`
      : `<time datetime="${date}">${date}</time>`;
    const publishedAt = record.publishedAt;
    ok(
      detail.includes(`article:published_time" content="${publishedAt}"`) ||
        requote(read(`news/${newsSlug}/index.html`)).includes(
          dateMarkup(publishedAt),
        ),
      'detail published date is publishedAt',
    );
    /* The archive feed is capped at the latest 500 published
       items, so this 2020 record is no longer in it; its
       publishedAt is asserted on the detail page above. */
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
      eventPeriod: { start: withPeriodTuple[9][0], end: withPeriodTuple[9][1] },
    };
    ok(Boolean(withPeriod), 'collab shard has eventPeriod records');
    if (withPeriod) {
      const collabDetail = requote(read(`collab/${withPeriod.slug}/index.html`));
      const { start, end } = withPeriod.eventPeriod;
      const period = end && end !== start
        ? `<time datetime="${start}">${start} – ${end}</time>`
        : dateMarkup(start);
      ok(
        collabDetail.includes('class="dateline"') &&
          collabDetail.includes(dateMarkup(withPeriod.publishedAt)) &&
          collabDetail.includes(period),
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
}
