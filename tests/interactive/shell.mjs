import { compactSelector as css } from '../../lib/class-names.ts';

export async function checkShell({ page, goto, ok }) {
  /* ---- home + shell injection + subnav affordance ---- */
  const jsRequests = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('/_astro/') && url.endsWith('.js')) jsRequests.push(url);
    if (url.includes('/data/bookmarks/ids.json')) jsRequests.push(url);
  });
  await goto('/');
  ok(await page.locator('#rpModal').count(), 'report modal injected');
  ok(await page.locator('#lightbox').count(), 'lightbox injected');
  ok(await page.locator('.subnavwrap').count(), 'subnav wrap injected');
  /* JS split: search/lightbox chunks and the bookmark id list are
     not downloaded until first use. */
  ok(
    !jsRequests.some((u) => /\/_astro\/(lightbox|search-ui)\./.test(u)),
    'search/lightbox chunks not loaded on home',
  );
  ok(
    !jsRequests.some((u) => u.includes('/data/bookmarks/ids.json')),
    'bookmark ids not fetched without saved bookmarks',
  );

  /* Solid goto links keep black text on the orange background, even
     inside .note panels whose link rule outranks .gotobtn. */
  const solidGoto = await page.evaluate(() =>
    [...document.querySelectorAll('a.gotobtn:not(.ghost)')].map((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, bg: cs.backgroundColor };
    }),
  );
  ok(
    solidGoto.length > 0 &&
      solidGoto.every(
        ({ color, bg }) => color === 'rgb(0, 0, 0)' && color !== bg,
      ),
    'solid goto links render black text on orange (home)',
  );

  /* Hover/pressed states keep black text (never the global a:hover
     green): hover is amber, pressed is a darker orange. */
  const solidBtn = page.locator('a.gotobtn:not(.ghost)').first();
  await solidBtn.scrollIntoViewIfNeeded();
  const btnColours = () =>
    solidBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, bg: cs.backgroundColor };
    });
  await solidBtn.hover();
  const hoverColours = await btnColours();
  ok(
    hoverColours.color === 'rgb(0, 0, 0)' &&
      hoverColours.bg === 'rgb(255, 176, 0)',
    'solid goto link hover is black text on amber',
  );
  await page.mouse.down();
  const activeColours = await btnColours();
  /* Release off the button so the press does not navigate away. */
  await page.mouse.move(5, 5);
  await page.mouse.up();
  ok(
    activeColours.color === 'rgb(0, 0, 0)' &&
      activeColours.bg === 'rgb(217, 106, 0)' &&
      activeColours.bg !== hoverColours.bg,
    'solid goto link pressed is black text on darker orange',
  );

  /* Ghost goto buttons are ghost everywhere, not only inside
     .sitebtns: the homenews-head button previously rendered solid
     amber with global a:hover green text on tap. */
  const ghostBtn = page.locator('.homenews-head a.gotobtn.ghost').first();
  await ghostBtn.scrollIntoViewIfNeeded();
  const ghostColours = () =>
    ghostBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, bg: cs.backgroundColor };
    });
  const ghostRest = await ghostColours();
  ok(
    ghostRest.bg === 'rgba(0, 0, 0, 0)' &&
      ghostRest.color === 'rgb(255, 123, 0)',
    'homenews ghost goto link rest is transparent with orange text',
  );
  await ghostBtn.hover();
  const ghostHover = await ghostColours();
  ok(
    ghostHover.bg === 'rgba(0, 0, 0, 0)' &&
      ghostHover.color === 'rgb(255, 176, 0)',
    'homenews ghost goto link hover is transparent with amber text',
  );
  await page.mouse.down();
  const ghostActive = await ghostColours();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  ok(
    ghostActive.bg === 'rgba(255, 123, 0, 0.18)' &&
      ghostActive.color === 'rgb(255, 176, 0)',
    'homenews ghost goto link pressed is orange tint with amber text',
  );
  /* Every ghost goto link on home/about/sources rests transparent
     with orange text (about and sources sit outside .sitebtns). */
  for (const p of ['/', '/zh-Hant/about/', '/zh-Hant/sources/']) {
    await goto(p);
    const ghosts = await page.evaluate(() =>
      [...document.querySelectorAll('a.gotobtn.ghost')].map((el) => {
        const cs = getComputedStyle(el);
        return { color: cs.color, bg: cs.backgroundColor };
      }),
    );
    ok(
      ghosts.length > 0 &&
        ghosts.every(
          ({ color, bg }) =>
            bg === 'rgba(0, 0, 0, 0)' && color === 'rgb(255, 123, 0)',
        ),
      `ghost goto links rest transparent/orange (${p}, ${ghosts.length})`,
    );
  }
  await goto('/');

  /* Home stat boxes are real links to their sections, with the
     verified counts (100 scenes) and no green hover text. */
  await goto('/zh-Hant/');
  const statLinks = await page.evaluate(() =>
    [...document.querySelectorAll('.stats a.stat')].map((el) => ({
      href: el.getAttribute('href'),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
    })),
  );
  ok(
    statLinks.length === 4 &&
      statLinks[0].href === '/zh-Hant/story/' &&
      statLinks[1].href === '/zh-Hant/episodes/' &&
      statLinks[2].href === '/zh-Hant/codex/' &&
      statLinks[3].href === '/zh-Hant/scenes/' &&
      statLinks[3].text.startsWith('100'),
    `home stat boxes link to sections with verified counts (${JSON.stringify(statLinks)})`,
  );
  const statBox = page.locator('.stats a.stat').nth(2);
  await statBox.scrollIntoViewIfNeeded();
  await statBox.hover();
  await page.waitForTimeout(300);
  const statHover = await statBox.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      border: cs.borderTopColor,
      num: getComputedStyle(el.querySelector('b')).color,
      label: getComputedStyle(el.querySelector('span')).color,
    };
  });
  ok(
    statHover.border === 'rgb(255, 123, 0)' &&
      statHover.num === 'rgb(255, 176, 0)' &&
      statHover.label !== 'rgb(155, 225, 93)',
    'home stat box hover is orange border, amber number, no green text',
  );
  await statBox.click();
  await page.waitForTimeout(600);
  ok(
    page.url().includes('/zh-Hant/codex/'),
    'home stat box click navigates to codex',
  );
  await goto('/');

  /* External-link buttons carry the SVG arrow, never the ↗ glyph
     (iOS renders the glyph as a colour emoji). */
  ok(
    await page.evaluate(async ([button, arrow]) => {
      const html = await (await fetch('/official/')).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const btns = [...doc.querySelectorAll(button)];
      return (
        btns.length > 0 &&
        btns.every((b) => !b.textContent.includes('\u2197')) &&
        btns.some((b) => b.querySelector(arrow))
      );
    }, [css('a.offbtn'), css('.extarrow')]),
    'external-link buttons use SVG arrow, no bare \u2197 (official)',
  );

  /* Home hero cover is background: not a zoom target, no lightbox. */
  const heroImg = page.locator('.hero picture img');
  ok(
    !(await heroImg.getAttribute('tabindex')) &&
      (await heroImg.getAttribute('role')) !== 'button',
    'home hero cover is not a zoom target',
  );
  await heroImg.click({ position: { x: 60, y: 140 } });
  await page.waitForTimeout(250);
  ok(
    await page.locator('#lightbox').evaluate((el) => el.hidden),
    'clicking home hero cover does not open the lightbox',
  );

  /* Subnav arrows: hidden while the tabs fit (desktop width), shown
     flanking the row without overlaying it once they overflow. */
  await goto('/zh-Hant/impact/');
  ok(
    !(await page.locator('.subnavarrow-left').isVisible()) &&
      !(await page.locator('.subnavarrow-right').isVisible()),
    'subnav arrows hidden when tabs fit at desktop width',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  ok(
    (await page.locator('.subnavarrow-left').isVisible()) &&
      (await page.locator('.subnavarrow-right').isVisible()),
    'subnav arrows shown when tabs overflow at phone width',
  );
  const subnavGeom = await page.evaluate(() => {
    const box = (sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { left: r.left, right: r.right };
    };
    return {
      left: box('.subnavarrow-left'),
      row: box('#subnav'),
      right: box('.subnavarrow-right'),
      scrollLeft: document.getElementById('subnav').scrollLeft,
    };
  });
  ok(
    subnavGeom.left.right <= subnavGeom.row.left &&
      subnavGeom.right.left >= subnavGeom.row.right,
    'subnav arrows flank the row without overlaying tabs',
  );
  await page.click('.subnavarrow-right');
  await page.waitForTimeout(600);
  ok(
    (await page.evaluate(
      () => document.getElementById('subnav').scrollLeft,
    )) > subnavGeom.scrollLeft,
    'subnav right arrow scrolls the row',
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await goto('/');

  /* ---- breadcrumb / nav active state ----
     People merges two independent sub-panel groups (main +
     supporting cast): neither may claim the breadcrumb, so it
     stops at the view level instead of showing the supporting
     group's default (Ritsuko). */
  await goto('/zh-Hant/people/');
  const peopleCrumb = await page.locator('#crumb').innerText();
  ok(
    peopleCrumb.includes('人物・圖鑑') &&
      peopleCrumb.trimEnd().endsWith('人物') &&
      !peopleCrumb.includes('赤木律子'),
    'people breadcrumb stops at view level (multi-group page)',
  );
  ok(
    (await page
      .locator('#subnav a[aria-current="page"]')
      .getAttribute('data-goto')) === 'people',
    'people subnav active state',
  );
  /* Detail page: section level is a button back to the listing,
     the item title is the current leaf. */
  await goto('/zh-Hant/people/ritsuko-akagi/');
  const detailCrumb = await page.locator('#crumb').innerText();
  ok(
    detailCrumb.trimEnd().endsWith('赤木律子'),
    'detail breadcrumb leaf is the item title',
  );
  ok(
    (await page
      .locator('#crumb a[data-goto="people"]')
      .count()) >= 1,
    'detail breadcrumb section level is clickable',
  );
  await page.click('#crumb a[data-goto="people"] >> nth=-1');
  await page.waitForTimeout(600);
  ok(
    page.url().endsWith('/zh-Hant/people/'),
    'detail breadcrumb section click returns to listing',
  );
  /* Main-nav group button from another view in the same group
     navigates to the group's first view (not scroll-only). */
  await goto('/zh-Hant/about/');
  await page.click('.mainnav a[data-group="home"]');
  await page.waitForTimeout(600);
  ok(
    page.url().endsWith('/zh-Hant/'),
    'main-nav group click navigates within the same group',
  );
  await goto('/');
}
