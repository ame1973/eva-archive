import fs from 'node:fs';

export async function checkQuizAndGuides({ page, goto, ok }) {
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
  await goto('/pilgrimage/');
  await page.waitForTimeout(2500);
  const mapState = await page.evaluate(() => ({
    canvas: !!document.querySelector('#pilMap canvas'),
    fallback: !!document.querySelector('#pilMapStatic'),
    css: [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) =>
      l.href.includes('pilgrimage-map'),
    ),
  }));
  ok(mapState.css, 'pilgrimage loads MapLibre CSS');
  ok(
    mapState.canvas || mapState.fallback,
    `pilgrimage map canvas or static fallback (canvas=${mapState.canvas})`,
  );
}
