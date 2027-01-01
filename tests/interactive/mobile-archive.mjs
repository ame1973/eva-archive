/** Measure a cold search and a sparse filter without service-worker hits. */
export async function checkMobileArchive({ browser, BASE, ok }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    const blocks = [];
    let workers = 0;
    page.on('worker', () => workers++);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== BASE) return route.abort();
      if (url.pathname.includes('/list/news/zh-Hans/items/')) blocks.push(url.pathname);
      return route.continue();
    });
    await page.goto(BASE + '/zh-Hans/news/', { waitUntil: 'domcontentloaded' });
    await page.locator('input[type=date]').waitFor({ state: 'attached' });
    await page.click('[data-regionfilter="tw"]');
    await page.waitForFunction(() => location.search.includes('region=tw') &&
      document.querySelector('[data-regionfilter="tw"]').getAttribute('aria-pressed') === 'true');
    await page.waitForLoadState('networkidle');
    ok(blocks.length > 0 && blocks.length <= 5, 'mobile sparse news blocks ' + blocks.length);
    await page.click('#search');
    await page.waitForSelector('[data-hot-query]');
    await page.evaluate(() => {
      window.updates = 0;
      const observer = new MutationObserver(() => window.updates++);
      observer.observe(document.querySelector('#results'), { childList: true });
    });
    await page.fill('#search', 'EVA');
    await page.waitForFunction(() => document.querySelector('.searchhit') &&
      !document.querySelector('#results [role="status"]'));
    const count = await page.evaluate(() => window.updates);
    ok(workers > 0 && count <= 5, 'mobile worker search renders ' + count);
  } finally {
    await context.close();
  }
}
