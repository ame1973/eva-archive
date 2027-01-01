import { compactSelector as css } from '../../lib/class-names.ts';
import fs from 'node:fs';

export async function checkArchives({ page, goto, ok }) {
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

  await goto('/zh-Hans/rebuild/thrice/');
  await page.click('a[href="/zh-Hans/behind/#staff-fukushi"]');
  await page.waitForSelector('#behind-staff #staff-fukushi', { state: 'visible' });
  ok((await page.textContent('#staff-fukushi h3')).includes('福士享'),
    'film credit opens the localized staff panel');

  await page.fill('#search', 'Yusuke Matsui');
  const profile = page.locator('button.searchhit').filter({ hasText: '松井祐亮' }).first();
  await profile.waitFor({ state: 'visible', timeout: 15000 });
  ok(!/^(?:sub|seg)\./.test(await profile.locator('.cat').innerText()),
    'staff search results use a localized section label');
  await profile.click();
  await page.waitForURL('**/zh-Hans/behind/#staff-matsui');
  await page.waitForSelector('#staff-matsui', { state: 'visible' });
  ok(await page.locator('#staff-matsui').evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.top < innerHeight && rect.bottom > 0;
  }), 'search opens and scrolls to the requested staff member');

  /* ---- news category + region filters ---- */
  // The first date is publication. Releases and events can be in other years.
  const newsDates = () => page.locator(css('.newscard')).evaluateAll(
    (cards, selector) => cards.map(card => card.querySelector(selector))
      .filter(Boolean).map(date => date.dateTime || date.textContent),
    css('.dateline time'),
  );
  await goto('/news/');
  await page.waitForSelector(css('.newscard .bmbtn'), { timeout: 15000 });
  await page.click('.archive-calendar summary');
  await page.fill('.archive-calendar input', '2026-12-27');
  await page.waitForSelector('.archive-calendar li a');
  ok((await page.locator('.archive-calendar ol').innerText()).includes('2026-12-25 – 2027-01-03'),
    'calendar includes ongoing cross-year events');
  await page.selectOption('.archive-calendar select', 'history');
  await page.waitForSelector('.archive-calendar li a');
  ok((await page.locator('.archive-calendar li').allInnerTexts()).every(text =>
    text.slice(4, 10) === '-12-27' && text.slice(0, 4) < '2026'), 'history uses earlier years');
  await page.selectOption('.archive-calendar select', 'updates');
  await page.waitForSelector('.archive-calendar li a');
  ok(await page.locator('.archive-calendar input').isHidden(), 'updates are independent of event dates');
  await page.click('.archive-calendar summary');
  /* Unfiltered the year row is jump navigation: summary is the
     jump label alone (no year section, no All years), the first
     chip reads Latest, and no chip is marked current. */
  ok(
    (await page.locator('[data-newsyears] summary').textContent()).trim() ===
      'Jump to year' &&
      (await page
        .locator('[data-newsyears] a[data-year="all"]')
        .textContent()).trim() === 'Latest' &&
      (await page.locator('[data-newsyears] [aria-current]').count()) === 0,
    'news year row jump mode when unfiltered',
  );
  ok(true, 'news cards get bookmark buttons (share chunk loaded)');
  ok(
    (await page.locator(css('.newscard .sharebtn')).count()) > 0,
    'news cards get share buttons',
  );
  ok(
    await page.locator(css('.newscard .sharebtn')).evaluateAll((btns, arrow) => {
      return (
        btns.length > 0 &&
        btns.every(
          (b) =>
            b.querySelectorAll(arrow).length === 1 &&
            !b.textContent.includes('\u2197'),
        )
      );
    }, css('.extarrow')),
    'share buttons carry one SVG arrow, no bare \u2197',
  );
  await page.click('button[data-newsfilter="goods"]');
  await page.waitForFunction(
    () => location.search.includes('cat=goods'),
    null,
    { timeout: 15000 },
  );
  await page.waitForSelector(css('.newscard'), { timeout: 15000 });
  ok(true, 'news category filter loads shard cards');
  /* Entering filter mode relabels the year row: filter summary
     with All years selected, first chip reads All years. */
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-newsyears] summary')
        .textContent.trim() === 'Year filter · All years',
    null,
    { timeout: 15000 },
  );
  ok(
    (await page
      .locator('[data-newsyears] a[data-year="all"]')
      .textContent()).trim() === 'All years',
    'news year row filter mode after category filter',
  );
  await page.click('button[data-regionfilter="cn"]');
  await page.waitForFunction(
    () => location.search.includes('region=cn'),
    null,
    { timeout: 15000 },
  );
  await page.waitForTimeout(600);
  const filteredCount = await page.locator(css('.newscard')).count();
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
  const filteredDates = await newsDates();
  ok(
    filteredDates.length > 0 && filteredDates.every(date => date.startsWith('2025-')),
    'news cat+region+year filter shows only that year',
  );
  ok(
    (await page.locator('[data-newsyears] summary').textContent()).trim() ===
      'Year filter · 2025',
    'news year summary shows selected year filter',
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
  ok(
    (await page.locator('[data-newsyears] summary').textContent()).trim() ===
      'Year filter · All years',
    'news year summary back to All years after clearing year',
  );
  /* Empty combination: clear empty state, zero count, dimmed year. */
  await goto('/news/?cat=all&region=hk&year=2008&page=1');
  await page.waitForFunction(
    () => !document.querySelector('[data-newsempty]').hidden,
    null,
    { timeout: 15000 },
  );
  ok(
    (await page.locator('#newsTotal').textContent()) === '0' &&
      (await page.locator(css('.newscard')).count()) === 0,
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
  /* Landing back in jump mode relabels the row again. */
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-newsyears] summary')
        .textContent.trim() === 'Jump to year',
    null,
    { timeout: 15000 },
  );
  ok(
    (await page
      .locator('[data-newsyears] a[data-year="all"]')
      .textContent()).trim() === 'Latest' &&
      (await page.locator('[data-newsyears] [aria-current]').count()) === 0,
    'news year row back to jump mode after clearing filters',
  );
  await page.goBack();
  await page.waitForFunction(
    () =>
      location.search.includes('cat=goods') &&
      location.search.includes('year=2024'),
    null,
    { timeout: 15000 },
  );
  await page.waitForTimeout(600);
  const restoredDates = await newsDates();
  ok(
    restoredDates.length > 0 && restoredDates.every(date => date.startsWith('2024-')),
    'news back restores cat+year filtered state',
  );

  /* ---- bookmark add + list + export/import ---- */
  await goto('/news/');
  await page.waitForSelector(css('.newscard .bmbtn'), { timeout: 15000 });
  await page.locator(css('.newscard .bmbtn')).first().click();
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
  await page.waitForSelector(css('.newscard .bmbtn'), { timeout: 15000 });
  await page.locator(css('.newscard .bmbtn')).first().click();
  await page.waitForTimeout(300);
  ok(
    (await page.locator('.bmtoast').count()) === 0,
    'bookmark remove shows no toast',
  );
  await page.locator(css('.newscard .bmbtn')).first().click();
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
  await page.fill('.folder-input', 'Research');
  await page.press('.folder-input', 'Enter');
  await page.selectOption('.folder-select', 'Research');
  ok(await page.locator('.bmitem').count() === 1, 'folder filter retains its bookmark');
  await page.setViewportSize({ width: 390, height: 844 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'bookmark folder controls fit the mobile viewport');
  await page.setViewportSize({ width: 1280, height: 900 });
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
  ok(exported.folders[0][1] === 'Research', 'export includes the assigned folder');
  await page.evaluate(() => {
    localStorage.removeItem('eva-bookmarks-v1');
    localStorage.removeItem('eva-bookmark-folders');
  });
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
    ok(await page.locator('.folder-input').inputValue() === 'Research', 'import restores ids and folders');
  } else {
    ok(false, 'bookmark import file input present');
  }

  /* ---- share modal + canvas ---- */
  await goto('/news/');
  await page.waitForSelector(css('.newscard .sharebtn'), { timeout: 15000 });
  await page.locator(css('.newscard .sharebtn')).first().click();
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
  await page.locator(css('.detailcard [data-music-id="beautiful"] .sharebtn')).click();
  await page.waitForSelector('.sharemodal .sharepreview img[src^="blob:"]', {
    timeout: 15000,
  });
  ok(true, 'music detail loads share controls and renders a preview');
  await page.keyboard.press('Escape');

  /* ---- partner directory and record history ---- */
  await goto('/zh-Hant/collab/partners/');
  const partnerSearch = page.locator('.partner-tools input');
  const partnerSort = page.locator('.partner-tools select');
  const lawson = page.locator('#p-lawson');
  await partnerSort.selectOption('count');
  await partnerSearch.fill('ローソン');
  const count = Number(await lawson.locator('small').textContent());
  await lawson.click();
  ok(new URL(page.url()).searchParams.get('brand') === 'lawson' &&
    await page.locator('#partner-results li').count() === count && count > 1,
    'Japanese alias opens the complete Lawson history in Chinese');
  await page.locator('#partner-results > a').click();
  await lawson.waitFor();
  ok(await partnerSearch.inputValue() === 'ローソン' && await partnerSort.inputValue() === 'count',
    'directory restores partner search and sorting');
  await page.goForward();
  await page.locator('#partner-results li').first().waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#partner-results li').first().waitFor();
  ok(await page.locator('#partner-results li').count() === count,
    'partner deep links work after forward and reload');
  await goto('/collab/partners/?brand=lawson#p-lawson');
  await page.locator('#partner-results > a').click();
  await partnerSearch.waitFor();
  ok(!new URL(page.url()).search, 'a shared partner URL returns to the index');
  await goto('/collab/partners/?brand=missing-partner');
  await page.locator('.partner-unknown').waitFor();
  ok(await partnerSearch.isVisible(), 'unknown partner leaves the directory searchable');

  /* ---- collab category + region + masonry ---- */
  await goto('/collab/');
  await page.waitForSelector(css('.collabcard'), { timeout: 15000 });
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
        document.querySelector('.seg a[data-target="co-all"]')?.getAttribute('aria-current') === 'page' &&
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
    (await page.locator(css('.collabcard:visible')).count()) > 0,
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
      (await page.locator(css('.collabcard:visible')).count()) > 0,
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
    const visibleCats = await page.locator(css('.collabcard')).evaluateAll(
      cards => cards.filter(card => card.offsetParent !== null).length,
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
  await page.waitForSelector(css('.detailcard .collabcard'), { timeout: 15000 });
  const detailCardsBefore = await page.locator(css('.collabcard')).count();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1200);
  ok(
    (await page.locator(css('.collabcard')).count()) === detailCardsBefore,
    'collab detail does not waterfall-load collab cards on scroll',
  );
  ok(
    (await page.locator('.listloadmore').count()) === 0,
    'collab detail has no list load-more bar',
  );
  await goto('/collab/');
  await page.waitForSelector(css('.collabcard'), { timeout: 15000 });
  const listCardsBefore = await page.locator(css('.collabcard')).count();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1500);
  ok(
    (await page.locator(css('.collabcard')).count()) > listCardsBefore ||
      (await page.locator('.listloadmore').count()) > 0,
    'collab list waterfall still loads more cards',
  );
}
