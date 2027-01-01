import { REGIONS, NEWS_CATEGORIES } from '../../lib/config.ts';
import fs from 'node:fs';
import assert from 'node:assert';
import { newsYearStarts, newsYearRanges } from '../../scripts/news-years.mjs';

export function checkPagination({ ok, read, exists, requote, LANGS, NEWS_PAGES, newsCount, prefix }) {
  /* ---- news pagination ---- */
  for (const lang of LANGS) {
    ok(exists(`${prefix(lang)}news/1/index.html`), `${lang} news page 1`);
    ok(
      exists(`${prefix(lang)}news/${NEWS_PAGES}/index.html`),
      `${lang} news last page ${NEWS_PAGES}`,
    );
    ok(
      !exists(`${prefix(lang)}news/${NEWS_PAGES + 1}/index.html`),
      `${lang} no news page ${NEWS_PAGES + 1}`,
    );
  }
  const newsList = requote(read('news/index.html'));
  ok(
    (newsList.match(/class="card newscard"/g) ?? []).length === 30,
    'news list renders 30 cards',
  );
  ok(newsList.includes(`data-news-total="${newsCount}"`), 'news total attribute');
  /* Every news card has a cover: records without a source image
     show the brand OG card in the route's language instead of an
     empty cover area (presentation only, records stay image:null). */
  ok(
    (newsList.match(/<figure class="cardimg(?: bgon)?"/g) ?? []).length === 30 &&
      newsList.includes('<figure class="cardimg bgon"'),
    'every news card renders a cover figure',
  );
  const zhNewsLast = requote(read(`zh-Hant/news/${NEWS_PAGES}/index.html`));
  ok(
    zhNewsLast.includes('data-og-fallback') &&
      zhNewsLast.includes('/assets/images/og-zh-Hant.png') &&
      !/data-og-fallback[^>]*og-en\.png/.test(zhNewsLast),
    'no-image news cards use the zh-Hant OG card on zh-Hant routes',
  );
  ok(
    newsList.includes(`data-news-pages="${NEWS_PAGES}"`),
    'news pages attribute',
  );
  for (const lang of LANGS) {
    const root = prefix(lang) + 'news/';
    const first = read(root + 'index.html');
    for (const page of [2, 3]) {
      ok(first.includes('<a href="/' + root + page + '/">' + page + '</a>'),
        lang + ' links to news page ' + page);
    }
  }
  const newsPage2 = requote(read('news/2/index.html'));
  ok(
    newsPage2.includes(
      '<link rel="canonical" href="https://eva.huanxiang.io/news/2/">',
    ),
    'news page 2 self-canonical',
  );
  ok(
    newsPage2.includes('<link rel="prev" href="https://eva.huanxiang.io/news/">'),
    'news page 2 prev',
  );
  ok(
    newsPage2.includes(
      '<link rel="next" href="https://eva.huanxiang.io/news/3/">',
    ),
    'news page 2 next',
  );
  ok(/<title>[^<]*· 2 · [^<]+<\/title>/.test(newsPage2), 'news page 2 includes number and date range');
  const newsPage1 = requote(read('news/1/index.html'));
  ok(
    newsPage1.includes(
      '<link rel="canonical" href="https://eva.huanxiang.io/news/">',
    ),
    'news page 1 canonicalises to /news/',
  );

  /* ---- news year jumps + pager ±10/±20 (2026-12-20) ---- */
  {
    /* Fixture: year starting mid-page, two years starting on the
       same page, last year, invalid dates skipped. */
    const fixture = [
      ...Array(35).fill('2026-06-01'),
      ...Array(10).fill('2025-06-01'),
      '2024-01-01',
      '',
      'unknown',
    ];
    assert.deepEqual(newsYearStarts(fixture, 30), [
      { year: '2026', page: 1 },
      { year: '2025', page: 2 },
      { year: '2024', page: 2 },
    ]);
    ok(true, 'newsYearStarts mid-page year boundary fixture');
    /* Fixture: year starting exactly at a page boundary. */
    assert.deepEqual(
      newsYearStarts([...Array(30).fill('2026-01-01'), '2025-12-31'], 30),
      [
        { year: '2026', page: 1 },
        { year: '2025', page: 2 },
      ],
    );
    ok(true, 'newsYearStarts exact page boundary fixture');
    assert.deepEqual(newsYearStarts([], 30), []);
    ok(true, 'newsYearStarts empty fixture');
    /* Year ranges: contiguous slices, invalid dates in no year,
       last year ends at the record count. */
    assert.deepEqual(newsYearRanges(fixture), [
      { year: '2026', start: 0, end: 35 },
      { year: '2025', start: 35, end: 45 },
      { year: '2024', start: 45, end: 46 },
    ]);
    ok(true, 'newsYearRanges contiguous slice fixture');
    assert.deepEqual(newsYearRanges([]), []);
    ok(true, 'newsYearRanges empty fixture');

    /* Expected starts derived from the data in listing order
       (publishedAt desc, id desc — lib/news.ts loadNews). */
    const sortKey = (d) => {
      const [y = '', m = '00', day = '00'] = String(d ?? '').split('-');
      return `${y}-${m}-${day}`;
    };
    const records = fs
      .readdirSync('data/news')
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(`data/news/${f}`, 'utf8')))
      .sort(
        (a, b) =>
          sortKey(b.publishedAt).localeCompare(sortKey(a.publishedAt)) ||
          b.id.localeCompare(a.id),
      );
    const expectedYears = newsYearStarts(
      records.map((r) => r.publishedAt),
      30,
    );
    const yearHref = (lang, page) =>
      `/${prefix(lang)}news/${page <= 1 ? '' : `${page}/`}`;
    const yearLinks = (html) =>
      [...html.matchAll(/<a href="([^"]+)" data-year="(\d{4})" data-year-page="(\d+)"([^>]*)>/g)].map(
        (m) => ({ href: m[1], year: m[2], page: Number(m[3]), rest: m[4] }),
      );

    for (const lang of LANGS) {
      const html = requote(read(`${prefix(lang)}news/index.html`));
      const links = yearLinks(html);
      ok(
        links.length === expectedYears.length &&
          links.every(
            (l, i) =>
              l.year === expectedYears[i].year &&
              l.page === expectedYears[i].page &&
              l.href === yearHref(lang, l.page),
          ),
        `${lang} news year jumps match data-derived start pages`,
      );
      /* Unfiltered the year row is jump navigation only: no chip
         is marked current — neither a year (the section a page
         falls in must never read as a selected filter) nor the
         Latest chip (asserted below). */
      ok(
        links.every((l) => !l.rest.includes('aria-current')),
        `${lang} news page 1 marks no year current (jump mode)`,
      );
    }

    /* Deep page: same jump mode — no chip marked current. */
    const deep = expectedYears[Math.floor(expectedYears.length / 2)];
    const deepHtml = requote(read(`zh-Hant/news/${deep.page}/index.html`));
    ok(
      yearLinks(deepHtml).every((l) => !l.rest.includes('aria-current')) &&
        deepHtml.includes(
          '<a href="/zh-Hant/news/" data-year="all" data-year-page="1"><span data-yearalllabel>',
        ),
      `zh-Hant news page ${deep.page} marks no chip current (jump mode)`,
    );

    /* Collapsed year row (2026-12-20): native details, closed by
       default. Static pages are unfiltered jump mode, so the
       summary is the jump label alone — no value suffix, no year
       section, no All years; links stay in the static HTML. */
    const i18n = JSON.parse(
      fs.readFileSync('data/i18n/behind-news-quiz.json', 'utf8'),
    );
    const yearJumpLabels = i18n['nw.yearJump'];
    const yearLatestLabels = i18n['nw.yearLatest'];
    const labelIndex = {
      'zh-Hant': 0,
      'zh-Hans': 2,
      en: 3,
      ja: 4,
      ko: 5,
      es: 6,
      fr: 7,
    };
    for (const lang of LANGS) {
      const html = read(`${prefix(lang)}news/index.html`);
      ok(
        html.includes('<details class="newsyearnav" data-newsyears>') &&
          !html.includes('<details class="newsyearnav" data-newsyears open'),
        `${lang} news year row is a closed details element`,
      );
      ok(
        html.includes(
          `<summary><span data-yearlabel>${yearJumpLabels[labelIndex[lang]]}</span></summary>`,
        ) && !html.includes('data-yearcurrent'),
        `${lang} news year summary is jump label only (unfiltered)`,
      );
    }
    ok(
      deepHtml.includes(
        `<summary><span data-yearlabel>${yearJumpLabels[labelIndex['zh-Hant']]}</span></summary>`,
      ) && !deepHtml.includes('data-yearcurrent'),
      `zh-Hant news page ${deep.page} summary is jump label only`,
    );

    /* Year as third filter dimension once filtered: Latest chip
       first while unfiltered (jump back to page 1, unmarked),
       static hrefs kept; shared.json
       carries only year position ranges (no third set of filter
       lists), and intersecting a category x region list with a
       range matches the data-derived count. */
    for (const lang of LANGS) {
      const html = read(`${prefix(lang)}news/index.html`);
      ok(
        html.includes(
          `<a href="/${prefix(lang)}news/" data-year="all" data-year-page="1"><span data-yearalllabel>${yearLatestLabels[labelIndex[lang]]}</span></a>`,
        ),
        `${lang} news year row Latest chip unmarked with localised label`,
      );
    }
    const shared = JSON.parse(read('data/list/news/shared.json'));
    const expectedRanges = Object.fromEntries(
      newsYearRanges(records.map((r) => r.publishedAt)).map((r) => [
        r.year,
        [r.start, r.end],
      ]),
    );
    ok(
      JSON.stringify(shared.years) === JSON.stringify(expectedRanges),
      'news shared.json year ranges match data-derived slices',
    );
    ok(
      Object.keys(shared.filters).length === NEWS_CATEGORIES.length * REGIONS.length,
      'news filters stay category x region only (no year dimension lists)',
    );
    const inRange = (positions, [start, end]) =>
      positions.filter((p) => p >= start && p < end).length;
    const goodsYear = expectedYears[1].year;
    ok(
      inRange(shared.filters['goods-all'], shared.years[goodsYear]) ===
        records.filter(
          (r) =>
            r.category === 'goods' &&
            String(r.publishedAt).slice(0, 4) === goodsYear,
        ).length,
      `news goods x ${goodsYear} range intersection matches data count`,
    );
    const emptyYear = Object.keys(shared.years).find(
      (y) => inRange(shared.filters['all-hk'], shared.years[y]) === 0,
    );
    ok(
      emptyYear != null &&
        records.every(
          (r) =>
            !r.regions.includes('hk') ||
            String(r.publishedAt).slice(0, 4) !== emptyYear,
        ),
      `news hk x ${emptyYear} is a real empty combination`,
    );

    /* Pager jumps: boundaries disabled, in-range targets exact.
       Both pagers (top/bottom) render, hence counts of 2. */
    const jumpCount = (html, label) =>
      (html.match(new RegExp(`>${label.replace('»', '»')}<`, 'g')) ?? []).length;
    ok(
      jumpCount(newsList, '«20') === 2 &&
        newsList.includes('pgjump pgdisabled" aria-disabled="true">«20<') &&
        newsList.includes('pgjump pgdisabled" aria-disabled="true">«10<'),
      'news page 1 back jumps disabled',
    );
    ok(
      newsList.includes('href="/news/11/"') &&
        newsList.includes('>10»<') &&
        newsList.includes('href="/news/21/"') &&
        newsList.includes('>20»<'),
      'news page 1 forward jumps target pages 11 and 21',
    );
    const midPage = Math.min(50, NEWS_PAGES - 25);
    const midHtml = requote(read(`news/${midPage}/index.html`));
    ok(
      [`/news/${midPage - 20}/`, `/news/${midPage - 10}/`, `/news/${midPage + 10}/`, `/news/${midPage + 20}/`].every(
        (h) => midHtml.includes(`href="${h}"`),
      ) && !midHtml.includes('pgjump pgdisabled'),
      `news page ${midPage} all four jumps in range`,
    );
    const lastHtml = requote(read(`news/${NEWS_PAGES}/index.html`));
    ok(
      lastHtml.includes('pgjump pgdisabled" aria-disabled="true">10»<') &&
        lastHtml.includes('pgjump pgdisabled" aria-disabled="true">20»<') &&
        lastHtml.includes(`href="/news/${NEWS_PAGES - 10}/"`) &&
        lastHtml.includes(`href="/news/${NEWS_PAGES - 20}/"`),
      'news last page forward jumps disabled, back jumps in range',
    );
    const zhMid = requote(read(`zh-Hant/news/${midPage}/index.html`));
    ok(
      zhMid.includes(`href="/zh-Hant/news/${midPage + 20}/"`),
      'zh-Hant pager jump href localised',
    );
  }
}
