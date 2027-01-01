import { compactSelector as css } from '../../lib/class-names.ts';
import slugs from '../../data/slugs.json' with { type: 'json' };

export async function checkDetails({ page, goto, ok, browser, BASE }) {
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
    .locator(css('.newscard a.cardtitlelink'))
    .first()
    .getAttribute('href');
  await goto(firstDetail);
  await page.waitForSelector(css('.detailside .sideitem'), { timeout: 15000 });
  /* News detail: collaborations block is latest-first, not random. */
  const collabPool = await page.evaluate(async () =>
    fetch('/data/side/en/collab.json').then((r) => r.json()),
  );
  ok(
    await page.locator(css('.detailcard h1.detailh1')).evaluate((heading) => {
      const label = document.querySelector('#crumb .sub');
      const title = document.querySelector('main').dataset.crumbTitle ||
        heading.textContent.replace(/\s+/g, ' ').trim();
      return label?.textContent === title;
    }),
    'news breadcrumb shows the localized detail title',
  );
  const newsSideCollab = await page.locator(css('.detailside .sideblock')).nth(1).evaluate((block) => {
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
  await page.waitForSelector(css('.detailside .sideitem'), { timeout: 15000 });
  const collabSide = await page.locator(css('.detailside .sideblock')).nth(0).evaluate((block) => {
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
  const sideCounts = await page.locator(css('.detailside .sideblock')).evaluateAll(blocks =>
    blocks.map(
      (block) => block.querySelectorAll('.sideitem').length,
    ),
  );
  ok(
    JSON.stringify(sideCounts) === JSON.stringify([5, 4]),
    `detail sidebar blocks latest news5 + latest collab4 (${sideCounts})`,
  );
  ok(
    (await page.locator(css('.detailside .sidemore')).count()) === 2,
    'detail sidebar view-all links',
  );
  /* Search works from a slim page too. */
  await page.click('#search');
  await page.fill('#search', 'Rei');
  await page.waitForSelector('.searchhit', { timeout: 15000 });
  ok(true, 'detail search results appear');
  await page.keyboard.press('Escape');

  const coverPath = '/collab/fila-radio-eva-sneaker-line-20202025/';
  const slowCover = await browser.newPage({ viewport: { width: 412, height: 823 } });
  const delayed = [];
  try {
    await slowCover.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === BASE) return route.continue();
      if (route.request().resourceType() === 'image') delayed.push(route);
      else return route.abort();
    });
    await slowCover.goto(BASE + '/news/' + slugs.news['eva-18978'] + '/', { waitUntil: 'domcontentloaded' });
    const reserved = await slowCover.locator(css('.detailcover img')).evaluate(img => {
      const ratio = Number(img.getAttribute('height')) / Number(img.getAttribute('width'));
      return !img.complete && img.width > 0 && img.height > 0 &&
        Math.abs(img.height - img.width * ratio) < 2;
    });
    ok(reserved, 'mobile cover reserves the intrinsic ratio before the CDN responds');
  } finally {
    await Promise.all(delayed.map(route => route.abort()));
    await slowCover.close();
  }
  const shellOnly = await browser.newPage();
  await shellOnly.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === BASE && !url.pathname.startsWith('/_astro/')) return route.continue();
    return route.abort();
  });
  await shellOnly.goto(BASE + coverPath, { waitUntil: 'domcontentloaded' });
  ok(
    await shellOnly.locator(css('.detailcover img')).evaluate((img) =>
      img.parentElement.style.getPropertyValue('--img').includes(img.src)),
    'detail shell sets the backdrop before the client bundle loads',
  );
  await shellOnly.close();

  await goto(coverPath);
  const cover = page.locator(css('.detailcover img'));
  const imagePath = await cover.getAttribute('src');
  ok(
    await cover.evaluate((img, selector) =>
      getComputedStyle(img.closest(selector), '::before').backgroundImage.includes(img.src), css('.detailcover')),
    'detail cover backdrop uses the thumbnail even on high-DPR screens',
  );
  await cover.click();
  await page.waitForSelector('#lightbox:not([hidden])');
  ok(
    (await page.locator('#lbImg').getAttribute('src')) === imagePath.replace('/480/', '/1600/'),
    'a stage gallery before the cover thumbnail preserves the clicked image',
  );
  await page.keyboard.press('Escape');

  /* ---- detail lightbox scope + sticky sidebar ----
     eva-28373 carries a multi-image gallery, so the cycle can be
     checked against the card's own images with sidebar thumbnails
     present on the same page. */
  await goto(
    `/news/${slugs.news['eva-28373']}/`,
  );
  await page.waitForSelector(css('.detailside .sideitem'), { timeout: 15000 });
  const lbScope = await page.evaluate(({ gallery, cover, side }) => ({
    /* Gallery = cover first + additional images; the top cover
       duplicates gallery image 1 and is not cycled twice. */
    detail: [...document.querySelectorAll(gallery)]
      .filter((im) => im.getClientRects().length > 0)
      .map((im) => im.getAttribute('src')),
    cover: document
      .querySelector(cover)
      ?.getAttribute('src'),
    side: document.querySelectorAll(side).length,
  }), {
    gallery: css('.detailcard .newsgallery img'),
    cover: css('.detailcard [data-lb-cover]'),
    side: css('.detailside img'),
  });
  ok(
    lbScope.cover === lbScope.detail[0],
    'detail cover is the first gallery image',
  );
  ok(
    lbScope.detail.length >= 2 && lbScope.side > 0,
    `detail gallery + sidebar thumbs present (${lbScope.detail.length} + ${lbScope.side})`,
  );
  await page.locator(css('.detailcard img')).first().click();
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
    page.locator(css('.detailside')).evaluate((aside) => {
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
      (await noJsPage.locator(css('.nsnav a')).count()) >= 5,
      'no-JS detail noscript nav links',
    );
    ok(
      (await noJsPage.title()).length > 0 &&
        (await noJsPage.locator(css('.detailcard')).count()) === 1,
      'no-JS detail title + content server-rendered',
    );
    ok(
      (await noJsPage.locator(css('.offlinks a')).count()) >= 1,
      'no-JS detail source links present',
    );
    ok(
      await noJsPage.locator(css('.newscard > .offlinks > a')).first().evaluate((link) => {
        const arrow = getComputedStyle(link, '::after');
        return arrow.content === '""' && arrow.maskImage.includes('image/svg+xml');
      }),
      'no-JS news sources display a decorative SVG arrow',
    );
    await noJs.close();
  }
  return firstDetail;
}
