import fs from 'node:fs';
import path from 'node:path';
import { classNames } from '../../lib/class-names.ts';

export function checkAssets({ D, ok, read, exists, home }) {
  /* ---- client bundle: localStorage/sessionStorage keys ---- */
  const astroAssets = fs.readdirSync(path.join(D, '_astro'));
  /* The client entry may be a small shim re-exporting a hashed
     chunk, and several client.* assets can exist; the one the home
     page actually loads is the entry. */
  const mainJs =
    home.match(/src="?\/_astro\/(client\.[^" >]+\.js)/)?.[1] ??
    astroAssets.find((f) => f.startsWith('client.') && f.endsWith('.js'));
  ok(!!mainJs, 'client JS bundle present');
  const js = read(`_astro/${mainJs}`);
  /* Storage keys may live in lazy chunks (report, share, ...). */
  const allJs = astroAssets
    .filter((f) => f.endsWith('.js'))
    .map((f) => read(`_astro/${f}`))
    .join('\n');
  /* Entry may be a shim; content checks run over every chunk. */
  const jsAll = js + '\n' + allJs;
  // This selector lives in a constant and starts with an attribute.
  // Missing its nested classes breaks lazy backdrops on detail galleries.
  ok(allJs.includes(`:not(.${classNames.get('detailcover')})`) &&
    allJs.includes(`.${classNames.get('newsgallery')} > figure > span`),
    'client backdrop selectors match the compressed cover and gallery');
  const offline = new Set(JSON.parse(read('offline-assets.json')));
  for (const asset of offline) {
    const source = read(asset.slice(1));
    // Dynamic imports are optional. Static imports must resolve while offline.
    for (const [, dependency] of source.matchAll(/\b(?:from|import)\s*['"]\.\/([\w.-]+\.js)['"]/g)) {
      ok(offline.has('/_astro/' + dependency), asset + ' caches ' + dependency);
    }
  }
  for (const key of [
    'eva-lang',
    'eva-font-size',
    'eva-bookmarks-v1',
    'eva-reports-v1',
    'eva-nav',
    'eva-jump',
    'eva-scroll-pos',
  ]) {
    ok(allJs.includes(key), `client JS keeps storage key ${key}`);
  }
  ok(
    allJs.includes('search/') && allJs.includes('manifest.json'),
    'client JS loads search shards',
  );
  /* Data base: production builds embed the versioned data CDN
     base (DATA_BASE env, set by pages.yml); local/CI builds fall
     back to the same-origin /data/ tree. */
  if (process.env.DATA_BASE) {
    ok(
      allJs.includes(process.env.DATA_BASE),
      'client JS embeds the DATA_BASE data CDN version',
    );
    ok(
      allJs.includes('/current.json'),
      'client JS has the retired-version current.json fallback',
    );
  } else {
    // The bundler can remove the version lookup when DATA_BASE is empty.
    ok(/["'`]\/data\//.test(allJs), 'client JS uses root-relative /data/ URLs');
    ok(!allJs.includes('data.cdn.huanxiang.io/v1/'), 'local build uses no versioned data CDN');
  }
  ok(home.includes(`src="/_astro/${mainJs}"`) || home.includes(`src=/_astro/${mainJs}`), 'home loads client JS');
  const homeStyles = Array.from(
    home.matchAll(/<link rel="stylesheet" href="\/(_astro\/[^"]+\.css)"/g),
    ([, file]) => file,
  );
  ok(homeStyles.length > 0 && homeStyles.every(exists), 'all home CSS assets exist');

  /* ---- responsive images + font stacks ---- */
  {
    const css = homeStyles.map(read).join('\n');
    ok(
      css.includes('--serif:') &&
        css.includes('"Shippori Mincho B1","Songti TC"') &&
        css.includes('"Shippori Mincho B1","Noto Serif SC"') &&
        css.includes('"Shippori Mincho B1","Noto Serif KR"'),
      'headings retain the display font stack with local Noto Serif SC/KR fallback',
    );
    ok(
      !home.includes('fonts.googleapis.com') &&
        !home.includes('fonts.gstatic.com'),
      'home loads no Google Fonts stylesheet',
    );
    /* Font subsets are sliced by site charset: every character in each
       committed manifest must be covered by a unicode-range in the
       built CSS, and every referenced subset file must exist. */
    const allCss = fs
      .readdirSync(path.join(D, '_astro'))
      .filter((f) => f.endsWith('.css'))
      .map((f) => read(`_astro/${f}`))
      .join('');
    const longSelector = new RegExp(`\\.(?:${[...classNames.keys()].join('|')})(?![\\w-])`);
    ok(!longSelector.test(allCss), 'built CSS uses short names for mapped classes');
    ok(
      !allCss.includes('fonts.googleapis.com') &&
        !allCss.includes('fonts.gstatic.com'),
      'built CSS references no Google Fonts hosts',
    );
    /* Uncropped contain surfaces are centred: a contain rule
       without object-position:center inherits cover-era focal
       positioning (e.g. .gallery figure img center 25%) and the
       letterbox goes lopsided (manga gallery, 2026-12-21). */
    {
      const containRules = allCss.match(/\{[^{}]*object-fit:\s*contain[^{}]*\}/g) ?? [];
      ok(containRules.length > 0, 'built CSS has contain image rules');
      ok(
        containRules.every((r) => /object-position:\s*center/.test(r)),
        'every contain rule centres with object-position:center',
      );
      ok(
        new RegExp(String.raw`\.${classNames.get('newsgallery')}\s*>\s*figure\s*>\s*span`).test(allCss) &&
          allCss.includes('--newsgalcap'),
        'detail gallery row-equal backdrop CSS present',
      );
    }
    for (const [key, family] of [
      ['shippori', 'Shippori Mincho B1'],
      ['notoserifsc', 'Noto Serif SC'],
      ['notoserifkr', 'Noto Serif KR'],
    ]) {
      const fontManifest = JSON.parse(
        fs.readFileSync(`scripts/fonts/${key}-charset.json`, 'utf8'),
      );
      const faces = [
        ...allCss.matchAll(
          new RegExp(
            `font-family:"?${family}"?;src:url\\(([^)]+)\\)[^}]*unicode-range:([^}]+)\\}`,
            'g',
          ),
        ),
      ];
      ok(
        faces.length === fontManifest.files,
        `built CSS carries every ${family} subset face`,
      );
      const covered = new Set();
      for (const [, url, ranges] of faces) {
        ok(exists(url.slice(1)), `${family} subset exists: ${url}`);
        for (const part of ranges.split(',')) {
          const range = part.trim().replace('U+', '');
          if (range.includes('-')) {
            const [a, b] = range.split('-');
            for (let cp = parseInt(a, 16); cp <= parseInt(b, 16); cp++) {
              covered.add(cp);
            }
          } else if (range) {
            covered.add(parseInt(range, 16));
          }
        }
      }
      ok(
        [...fontManifest.characters].every((ch) =>
          covered.has(ch.codePointAt(0)),
        ),
        `${family} subsets cover the whole site charset manifest`,
      );
    }
    const collabList = read('zh-Hant/collab/index.html');
    /* Srcset descriptors state the derivatives' actual widths
       (data/cdn-image-sizes.json), never a nominal 1600w for a
       narrower file; images at most 480px wide offer one
       candidate. */
    const cdnSizes = JSON.parse(
      fs.readFileSync('data/cdn-image-sizes.json', 'utf8'),
    );
    let srcsetChecked = 0;
    let srcsetNarrow = 0;
    /* The collab list's first page may carry only two-image cards
       (no srcset by design); scan the news and impact lists too. */
    const srcsetPages =
      collabList +
      read('zh-Hant/news/index.html') +
      read('zh-Hant/impact/index.html');
    for (const m of srcsetPages.matchAll(/srcset="([^"]+)"/g)) {
      for (const part of m[1].split(', ')) {
        const cand = part.match(
          /^https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/(480|1600)\/(img-[0-9a-f]{32})\.webp (\d+)w$/,
        );
        if (!cand) continue;
        const actual = cdnSizes[cand[2]]?.[0];
        ok(actual !== undefined, `cdn size recorded for ${cand[2]}`);
        const expected = cand[1] === '480' ? Math.min(480, actual) : actual;
        ok(
          Number(cand[3]) === expected,
          `srcset descriptor ${cand[3]}w is the actual ${cand[1]} derivative width of ${cand[2]}`,
        );
        srcsetChecked++;
        if (cand[1] === '1600' && actual < 1600) srcsetNarrow++;
      }
    }
    ok(srcsetChecked > 0, `list srcset candidates checked (${srcsetChecked})`);
    ok(
      srcsetNarrow > 0,
      `list srcset states sub-1600 actual widths (${srcsetNarrow})`,
    );
    /* Two-image collab cards: single 480px URL, no srcset, and the
       blurred backdrop (--img) is that same URL, so high-DPR
       phones download one derivative, not two. */
    const twoBlocks = [
      ...collabList.matchAll(/cardimgs two">([\s\S]*?)<\/div>/g),
    ].map((m) => m[1]);
    ok(twoBlocks.length > 0, `two-image collab cards present (${twoBlocks.length})`);
    const firstPair = collabList.match(/<div class="cardimgs two">([\s\S]*?)<\/div>/);
    if (firstPair && collabList.indexOf('class="cardimgs') === firstPair.index + 5) {
      ok((firstPair[1].match(/fetchpriority="high"/g) ?? []).length === 2,
        'both images of the leading pair load eagerly');
    }
    let twoCdn = 0;
    for (const block of twoBlocks) {
      ok(!block.includes('srcset='), 'two-image collab card has no srcset');
      for (const fig of block.matchAll(
        /<figure (?:class="bgon" style="--img:url\('([^']+)'\)"|data-bg)><img src="([^"]+)"/g,
      )) {
        ok(!fig[1] || fig[1] === fig[2], 'two-image backdrop and foreground share one URL');
        if (fig[2].includes('.cdn.huanxiang.io')) {
          ok(
            fig[2].includes('/480/'),
            'two-image collab card loads the 480px derivative',
          );
          twoCdn++;
        }
      }
    }
    ok(twoBlocks.some((block) => block.includes('<figure data-bg><img src=')),
      'lazy two-image cards derive the backdrop from the thumbnail');
    ok(twoCdn > 0, `two-image CDN cards checked (${twoCdn})`);
    ok(
      !collabList.includes('data-full='),
      'collab list images do not duplicate the full URL in data-full',
    );
    ok(
      !/--img:url\('https:\/\/[^']+\/1600\//.test(collabList),
      'collab list blurred backdrops use the 480px derivative',
    );
    const newsDetail = read(
      'news/evangelion-1-11-you-are-not-alone-announced/index.html',
    );
    ok(!newsDetail.includes('data-crumb-title='),
      'news detail avoids repeating its heading in the breadcrumb attribute');
    ok(
      /<aside class="detailside" data-side-lazy="news" aria-label="[^"]*"><\/aside>/.test(
        newsDetail,
      ),
      'news detail carries the empty lazy sidebar placeholder',
    );
  }
  return jsAll;
}
