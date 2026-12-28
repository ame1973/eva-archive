import { compactSelector as css } from '../../lib/class-names.ts';
import fs from 'node:fs';
import path from 'node:path';

export async function checkOffline({ page, goto, ok, browser, BASE, ROOT, firstDetail, reviseWorker }) {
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
      await tab.locator(css('.detailcard [data-download]:enabled')).waitFor();
      gate.resolve();
      await tab.locator('.person .in .cardactions .bmbtn').waitFor();
      const rows = tab.locator(css('.detailcard .cardactions'));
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
    const download = tab.locator(css('.detailcard [data-download="' + href + '"]'));
    await download.waitFor();
    ok(await tab.locator(css('.detailcard .cardactions')).evaluate(row => [...row.children]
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
    reviseWorker();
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
    await reopened.waitForSelector(css('.detailcard'));
    await reopened.waitForFunction(() => document.querySelector('[data-download]')?.textContent.includes('Cached'));
    ok(true, 'article download control reads the offline index');
    await reopened.waitForFunction(selector => document.querySelector(selector)?.naturalWidth > 0,
      css('.detailcard img'));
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
}
