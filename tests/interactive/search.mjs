import { compactSelector as css } from '../../lib/class-names.ts';
import fs from 'node:fs';

export async function checkSearchAndImages({ page, goto, ok, browser, BASE }) {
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
  await page.waitForSelector('[data-search-more]');
  await page.click('[data-search-more]');
  ok(await page.locator('.searchhit').count() > 20, 'show more than twenty matches');
  await page.selectOption('[data-sort]', 'oldest');
  // A worker may still be ranking while the previous batch remains visible.
  await page.waitForFunction(() => document.querySelector('[data-sort]')?.value === 'oldest' &&
    document.querySelectorAll('.searchhit').length === 20, undefined, { timeout: 10000 });
  const oldest = await page.locator('.searchhit .searchdate').allTextContents();
  ok(oldest.length === 20 && oldest.every((date, i) => !i || date >= oldest[i - 1]),
    'sorting resets the visible batch to the twenty oldest dated matches');
  await page.selectOption('[data-sort]', 'relevance');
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

  await goto('/#search?q=Rei&type=news&sort=oldest&year=2025');
  await page.waitForSelector('.searchhit');
  ok(await page.inputValue('#search') === 'Rei' &&
    await page.inputValue('#results [data-year]') === '2025' &&
    await page.inputValue('#results [data-sort]') === 'oldest', 'shared search restores query and filters');
  await page.click('#search');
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
    await failPage.addInitScript(() => { window.Worker = undefined; });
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
    ok(true, 'failed search shard retries without worker support');
    await failContext.close();
  }

  /* ---- responsive card images + lightbox full derivative ---- */
  await page.setViewportSize({ width: 390, height: 844 });
  await goto('/zh-Hant/collab/');
  await page.waitForSelector(css('.collabcard'), { timeout: 15000 });
  /* Two-image cards carry the single 480px derivative with no
     srcset, sharing the backdrop download at any DPR. */
  const twoImgs = page.locator(css('.cardimgs.two img'));
  ok((await twoImgs.count()) > 0, 'two-image collab cards present');
  ok(
    (await page.locator(css('.cardimgs.two img[srcset]')).count()) === 0,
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
  await page.waitForSelector(css('.newscard'), { timeout: 15000 });
  await page.waitForSelector(css('.newscard .bmbtn'), { timeout: 15000 });
  ok(await page.locator('[data-download]').count() === 0,
    'offline cache button is detail-page only, absent from list cards');
  const cdnCardImg = page.locator(css('.newscard img[srcset]')).first();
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
  const collabDetailHref = await cdnCardImg.evaluate((img, [card, link]) =>
    img.closest(card)?.querySelector(link)?.getAttribute('href'),
    [css('.newscard'), css('a.cardtitlelink')],
  );
  ok(!!collabDetailHref, 'news card links to its detail page');
  await goto(collabDetailHref);
  await page.waitForSelector(css('.detailcover img, .newsgallery img'), {
    timeout: 15000,
  });
  const detailImg = page.locator(css('.newsgallery img[srcset], .detailcover img[srcset]')).first();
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
      page.locator(css('.newsgallery figure')).evaluateAll(figures => {
        const cells = figures.map(
          (fig) => {
            const wrap = fig.querySelector(':scope > span');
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
              thumbnail: img.src,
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
    await page.waitForSelector(css('.newsgallery > figure > span > img'), { timeout: 15000 });
    await page.locator(css('.newsgallery')).scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    checkRows(await measureGallery(), 'mobile');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(400);
    const desktopRows = await measureGallery();
    checkRows(desktopRows, 'desktop');
    const wideCell = desktopRows.flat().find((c) => c.gapTop > 20);
    ok(!!wideCell, 'desktop: wide gallery image has letterbox gaps');
    ok(
      wideCell.bgon && wideCell.bg.includes(wideCell.thumbnail),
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
}
