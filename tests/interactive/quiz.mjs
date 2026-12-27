import fs from 'node:fs';

export async function checkQuizAndGuides({ page, goto, ok }) {
  for (const [path, choice] of [['/people/', 'asuka'], ['/codex/', 'unit02']]) {
    await goto(path);
    await page.click('[data-compare] summary');
    await page.locator('[data-compare] select').first().selectOption(choice);
    ok(await page.locator('[data-profile]:visible').count() === 2 &&
      await page.locator(`[data-profile="${choice}"]`).isVisible(), path + ' compares two selected entries');
  }
  await goto('/episodes/');
  await page.selectOption('.reading-tools select', '5');
  await page.check('.reading-tools input');
  await page.click('.reading-tools a');
  await page.waitForSelector('#ep06[open] .ep-reveal');
  ok(await page.locator('#ep06 .body').isHidden(), 'next episode waits for explicit reveal');
  await page.click('#ep06 .ep-reveal');
  ok(await page.locator('#ep06 .body').isVisible(), 'reveal shows the episode guide');
  ok(await page.locator('#ep06 [data-bmid="ep:ep06"]').count() === 1, 'episode keeps its bookmark id');
  await page.uncheck('.reading-tools input');
  await goto('/bookmarks/');
  await page.waitForSelector('details:has(a[href="/episodes/06/"])', { state: 'attached' });
  ok(true, 'reading history links to the last guide');

  /* ---- quiz ---- */
  await goto('/quiz/');
  const quizAction = (name) => page.locator(`#quizbody [data-action="${name}"]`);
  await quizAction('mode:full').click();
  const firstQuestion = await page.locator('#quizbody .quizq').innerText();
  await page.locator('#quizbody [data-opt]').first().click();
  ok(await page.locator('#quizfeed').isVisible(), 'quiz shows feedback');
  await quizAction('home').click();
  await page.reload();
  await quizAction('resume:full').click();
  ok(
    await page.locator('#quizfeed').isVisible() &&
      (await page.locator('#quizbody .quizq').innerText()) === firstQuestion,
    'quiz restores answered question after reload',
  );
  await quizAction('next').click();
  ok(
    (await page.locator('#quizbody .quizq').innerText()) !== firstQuestion,
    'quiz advances after resuming',
  );
  await quizAction('home').click();

  /* Both quiz export paths must use the exact image shown in the share dialog. */
  await page.locator('#quizbody [data-field="kind"]').selectOption('single');
  await quizAction('start:practice').click();
  for (let i = 0; i < 10; i++) {
    await page.locator('#quizbody [data-opt]').first().click();
    ok(
      (await page.locator('.q-log .hit, .q-log .miss').count()) === i + 1,
      'quiz log tracks answer ' + (i + 1),
    );
    await quizAction('next').click();
  }
  const report = page.locator('#quizbody .quizresult');
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    ok(
      await report.evaluate((element) => {
        const frame = element.getBoundingClientRect();
        const sections = element.querySelectorAll('.q-breakdown, .q-reading, .q-actions, .q-review');
        return element.scrollWidth <= element.clientWidth && [...sections].every((section) => {
          const bounds = section.getBoundingClientRect();
          return bounds.left - frame.left >= 16 && frame.right - bounds.right >= 16;
        });
      }),
      'quiz report content clears both edges at ' + width,
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const savedImage = page.waitForEvent('download');
  await quizAction('download').click();
  const savedFile = await savedImage;
  await quizAction('share').click();
  const preview = page.locator('.sharepreview img');
  const previewBytes = await preview.evaluate(async (img) => {
    const response = await fetch(img.src);
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  });
  ok(
    fs.readFileSync(await savedFile.path()).equals(Buffer.from(previewBytes)),
    'quiz download matches the share preview byte for byte',
  );
  const caption = await page.locator('.sharetext').inputValue();
  ok(
    caption.includes('/quiz/') && caption.split('\n\n').length === 3 && !caption.includes('{'),
    'quiz share caption includes a result, invitation and quiz link',
  );
  await page.locator('.shareclose').click();

  /* ---- relationship graph ---- */
  await goto('/people/');
  await page.waitForFunction(
    () => document.querySelectorAll('#relgraph *').length > 5,
    null,
    { timeout: 15000 },
  );
  ok(true, 'relationship graph renders nodes');

  /* ---- pilgrimage map ---- */
  /* The interactive map must actually load: canvas + 9 markers +
     static fallback hidden. Accepting the fallback here once hid
     a missing MapLibre worker asset (404) behind a green test.
     The tile style is stubbed locally so the run stays hermetic;
     the worker, JS and CSS under test are the real dist assets. */
  const badResponses = [];
  const workerResponses = [];
  const onResponse = (res) => {
    if (res.status() >= 400) badResponses.push(res.status() + ' ' + res.url());
    if (res.url().includes('maplibre-gl-worker')) {
      workerResponses.push(res.status() + ' ' + res.url());
    }
  };
  page.on('response', onResponse);
  await page.route('https://basemaps.cartocdn.com/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        version: 8,
        sources: {
          places: {
            type: 'geojson',
            data: {
              type: 'Feature', properties: {},
              geometry: { type: 'Point', coordinates: [139.7, 35.6] },
            },
          },
        },
        layers: [
          {
            id: 'bg',
            type: 'background',
            paint: { 'background-color': '#07131c' },
          },
          { id: 'test-place', type: 'circle', source: 'places' },
        ],
      }),
    }),
  );
  await goto('/pilgrimage/');
  await page.waitForFunction(
    () =>
      !!document.querySelector('#pilMap canvas') &&
      document.querySelectorAll('#pilMap .pilpin').length === 9 &&
      document.getElementById('pilMapStatic')?.style.display === 'none',
    null,
    { timeout: 20000 },
  );
  const mapState = await page.evaluate(() => {
    const top = (el) => el.getBoundingClientRect().top + window.scrollY;
    const cards = [...document.querySelectorAll('.pilcard')];
    return {
      canvas: !!document.querySelector('#pilMap canvas'),
      markers: document.querySelectorAll('#pilMap .pilpin').length,
      staticHidden:
        document.getElementById('pilMapStatic')?.style.display === 'none',
      staticSrc: document.getElementById('pilMapStatic')?.getAttribute('src'),
      css: [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) =>
        l.href.includes('maplibre-gl'),
      ),
      legendRows: document.querySelectorAll('#pilLegend .pilrow').length,
      tabBar: !!document.querySelector('#view-pilgrimage .pilseg'),
      spotsHidden: document.getElementById('pil-spots')?.hidden,
      cards: cards.length,
      cardsVisible: cards.filter((c) => c.checkVisibility()).length,
      orderOk:
        top(document.getElementById('pil-c9')) <
          top(document.getElementById('pil-spots')) &&
        top(document.getElementById('pil-spots')) <
          top(document.getElementById('pil-c10')),
      shanghaiHref: document.querySelector('#pil-c13 .pildir a')?.href,
    };
  });
  await page.unroute('https://basemaps.cartocdn.com/**');
  page.removeListener('response', onResponse);
  ok(mapState.css, 'pilgrimage loads MapLibre CSS');
  ok(mapState.canvas, 'pilgrimage interactive map canvas renders');
  ok(mapState.markers === 9, 'pilgrimage map shows 9 scene markers only');
  ok(mapState.staticHidden, 'pilgrimage static fallback hidden after load');
  ok(
    (mapState.staticSrc ?? '').includes('pilgrimage-map-9'),
    'pilgrimage static fallback is the 9-point map',
  );
  ok(
    workerResponses.length > 0 &&
      workerResponses.every((r) => r.startsWith('200 ')),
    'MapLibre worker asset loads (' + workerResponses.join(', ') + ')',
  );
  ok(
    badResponses.length === 0,
    'pilgrimage has no >=400 responses (' + badResponses.join(', ') + ')',
  );
  ok(mapState.legendRows === 9, 'pilgrimage legend lists 9 scene rows');
  ok(!mapState.tabBar, 'pilgrimage has no section tab bar');
  ok(mapState.spotsHidden === false, 'pilgrimage second section not hidden');
  ok(
    mapState.cards === 13 && mapState.cardsVisible === 13,
    'pilgrimage all 13 cards visible',
  );
  ok(
    mapState.orderOk,
    'pilgrimage second section directly follows the first',
  );
  ok(
    mapState.shanghaiHref ===
      'https://www.google.com/maps/dir/?api=1&destination=31.290806,121.441735',
    'Shanghai card directions link uses the exact coordinates',
  );
}
