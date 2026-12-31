import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export async function checkMetadata({ D, ok, read, exists, requote, LANGS, slugs, collabRecords, listedCollabs, prefix }) {
  /* ---- metadata samples ---- */
  const home = read('index.html');
  /* The generic card optimizer caps large images at 900 px. Check the
     actual shipped cover files against their responsive descriptors. */
  const coverSet = home.match(/<header class="hero">\s*<picture>[\s\S]*?<img[^>]+srcset="([^"]+)"/)?.[1];
  ok(coverSet?.includes('w,'), 'home ships responsive cover images');
  for (const candidate of coverSet.split(',')) {
    const [src, width] = candidate.trim().split(/\s+/);
    const meta = await sharp(path.join(D, src)).metadata();
    ok(`${meta.width}w` === width, `home cover matches ${width} after optimization`);
  }
  ok(
    /<link rel="preload" href="\/assets\/fonts\/abril\/abril-1\.woff2" as="font"[^>]*crossorigin/.test(home) &&
      exists('assets/fonts/abril/abril-1.woff2'),
    'font used by navigation is preloaded on view pages',
  );
  ok(home.includes('<html lang="en" data-lang="en">'), 'en home html lang');
  ok(home.includes('<title>EVA Archive — Evangelion Collabs, Exhibitions &amp; News (Unofficial)</title>'), 'en home title');
  ok(
    home.includes('<link rel="canonical" href="https://eva.huanxiang.io/">'),
    'en home canonical',
  );
  for (const lang of LANGS) {
    ok(home.includes(`hreflang="${lang}"`), `home hreflang ${lang}`);
  }
  ok(home.includes('hreflang="x-default"'), 'home hreflang x-default');
  ok(
    home.includes('property="og:image" content="https://eva.huanxiang.io/assets/images/og-en.png"'),
    'home og:image brand card',
  );
  ok(home.includes('name="twitter:card" content="summary_large_image"'), 'home twitter card');
  /* 16:9 OG pilot: a recent news record whose representative
     image is not large 16:9 points og:image at the og16x9
     derivative with 1600x900 dimensions. */
  const ogPilot = read(
    'zh-Hant/news/a-t-field-mandom-vol-4-tg-004e-unit-01-and-unit-00-dial-safety-sneakers/index.html',
  );
  ok(
    ogPilot.includes('/eva/v1/og16x9/img-0cf68dbcae49c251f18301a50e711ec0.webp'),
    'recent gap record og:image uses og16x9 derivative',
  );
  /* Entity CTR pilot: alias in title, answer-sentence
     description without the Overview heading word. */
  const sahaquiel = read('codex/sahaquiel/index.html');
  ok(
    sahaquiel.includes('<title>Sahaquiel（サハクィエル）'),
    'entity pilot title carries Japanese alias',
  );
  ok(
    sahaquiel.includes('Tenth Angel') && !sahaquiel.includes('content="Overview'),
    'entity pilot description is a direct answer',
  );
  const kaji = read('people/ryoji-kaji/index.html');
  ok(
    kaji.includes('<title>Ryoji Kaji（加持リョウジ）'),
    'people pilot title carries Japanese alias',
  );
  ok(home.includes('application/rss+xml') && home.includes('href="/feed.xml"'), 'home RSS autodiscovery');
  ok(!home.includes('static.cloudflareinsights.com/beacon.min.js'), 'analytics beacon not hard-coded in HTML (client-injected, production hostname only)');
  ok(
    !home.includes('googletagmanager.com/gtag') && !home.includes('G-X03PFP93NC'),
    'GA4 tag not hard-coded in HTML (client-injected, production hostname only)',
  );
  const clientSrc = fs.readFileSync('src/scripts/client.ts', 'utf8');
  ok(
    clientSrc.includes("gtag('config', 'G-X03PFP93NC')") &&
      clientSrc.includes("analytics_storage: 'denied'") &&
      clientSrc.includes("'GB', 'CH'") &&
      clientSrc.includes('official_outbound_click') &&
      clientSrc.includes('external_link_click'),
    'GA4 client injection with consent-mode region defaults and outbound events',
  );
  ok(
    clientSrc.includes("'crosslink_click'") &&
      clientSrc.includes("classList.contains('xlink')") &&
      clientSrc.includes('from_section') &&
      clientSrc.includes('to_section'),
    'GA4 crosslink_click measures news<->collab jump-card next-hop clicks',
  );
  ok(home.includes("localStorage.getItem('eva-lang')"), 'preferences-init eva-lang');
  ok(home.includes("localStorage.getItem('eva-font-size')"), 'preferences-init eva-font-size');

  const zhHome = read('zh-Hant/index.html');
  ok(zhHome.includes('<html lang="zh-Hant" data-lang="zh-Hant">'), 'zh-Hant html lang');
  ok(zhHome.includes('<title>EVA 檔案｜新世紀福音戰士聯動・展覽・消息非官方檔案</title>'), 'zh-Hant home title');
  ok(
    zhHome.includes(
      '<link rel="canonical" href="https://eva.huanxiang.io/zh-Hant/">',
    ),
    'zh-Hant canonical',
  );
  ok(
    zhHome.includes('og-zh-Hant.png') && zhHome.includes('href="/zh-Hant/feed.xml"'),
    'zh-Hant og image + RSS',
  );
  ok(zhHome.includes('非官方'), 'zh-Hant unofficial wording');
  ok(
    read('about/index.html').includes(
      'This site uses Google Analytics to understand page views and clicks on official links.',
    ) &&
      read('zh-Hant/about/index.html').includes(
        '本站使用 Google Analytics 了解瀏覽及官方連結點擊情況',
      ),
    'about page discloses Google Analytics use',
  );
  const privacy = read('privacy/index.html');
  const terms = read('terms/index.html');
  ok(
    privacy.includes('<title>Privacy Policy | EVA Archive</title>') &&
      privacy.includes(
        '<link rel="canonical" href="https://eva.huanxiang.io/privacy/">',
      ) &&
      privacy.includes('Google Analytics 4') &&
      privacy.includes('read-only access') &&
      privacy.includes('does not access any other') &&
      privacy.includes('HuanXiang Site Analytics') &&
      !privacy.includes('analytics.readonly') &&
      !privacy.includes('webmasters.readonly') &&
      !privacy.includes('Nexa') &&
      !terms.includes('analytics.readonly') &&
      !terms.includes('webmasters.readonly') &&
      privacy.includes('AI NCII (non-consensual intimate') &&
      privacy.includes('mailto:info@huanxiang.io') &&
      privacy.includes('hreflang="zh-Hant"') &&
      read('zh-Hant/privacy/index.html').includes('以英文版本為準'),
    'privacy policy page with Google user data section and locale notice',
  );
  ok(
    terms.includes('<title>Terms of Service | EVA Archive</title>') &&
      terms.includes(
        '<link rel="canonical" href="https://eva.huanxiang.io/terms/">',
      ) &&
      terms.includes('unofficial archive') &&
      terms.includes('Google API') &&
      terms.includes('AI NCII (non-consensual intimate') &&
      terms.includes('mailto:info@huanxiang.io') &&
      terms.includes('hreflang="zh-Hant"') &&
      read('ja/terms/index.html').includes('英語版が優先されます'),
    'terms of service page with locale notice',
  );
  ok(
    home.includes('href="/privacy/"') &&
      home.includes('href="/terms/"') &&
      read('about/index.html').includes('href="/privacy/"') &&
      read('zh-Hant/about/index.html').includes('href="/zh-Hant/privacy/"') &&
      read('zh-Hant/index.html').includes('href="/zh-Hant/terms/"') &&
      read('zh-Hant/index.html').includes('私隱政策') &&
      read('ja/index.html').includes('プライバシーポリシー'),
    'footer and about link to privacy/terms',
  );

  const jaStory = read('ja/story/index.html');
  ok(
    jaStory.includes(
      '<link rel="canonical" href="https://eva.huanxiang.io/ja/story/">',
    ),
    'ja story canonical',
  );
  ok(jaStory.includes('property="og:locale" content="ja_JP"'), 'ja og:locale');
  ok(
    !(jaStory.match(/og:locale:alternate/g) ?? []).length,
    'ja no og:locale:alternate (hreflang covers alternates)',
  );
  ok(!jaStory.includes('name="keywords"'), 'non-home pages omit keywords');
  ok(home.includes('name="keywords"'), 'home keeps keywords');

  const newsSlug = slugs.news['eva-10005'];
  const detail = requote(read(`zh-Hant/news/${newsSlug}/index.html`));
  ok(
    detail.includes(
      `<link rel="canonical" href="https://eva.huanxiang.io/zh-Hant/news/${newsSlug}/">`,
    ),
    'news detail canonical',
  );
  for (const lang of LANGS) {
    ok(detail.includes(`hreflang="${lang}"`), `news detail hreflang ${lang}`);
  }
  ok(detail.includes('property="og:type" content="article"'), 'news detail og:type article');
  ok(detail.includes('article:published_time'), 'news detail published_time');
  ok(!detail.includes('data-detail-'), 'news detail data-detail attrs stripped');
  ok(
    detail.includes('class="detailside" data-side-lazy="news"'),
    'news detail lazy sidebar placeholder',
  );
  ok(
    !(detail.match(/class="sideitem"/g) ?? []).length,
    'news detail sidebar picks not server-rendered (pool-built)',
  );
  /* English metadata caps: a long English title drops the site-name
     suffix and the meta description fits 160 chars. Sample derived
     from the data, not hard-coded. */
  {
    const sample = fs
      .readdirSync('data/news')
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(`data/news/${f}`, 'utf8')))
      .find((r) => r.i18n.t[3].length > 80 && r.i18n.short[3].length > 160);
    ok(sample, 'long English metadata sample exists');
    const page = read(`news/${slugs.news[sample.id]}/index.html`);
    const title = page.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    ok(
      title.length > 80 && !title.endsWith('| EVA Archive'),
      'long English title drops site suffix',
    );
    const desc =
      page.match(/name="description" content="([^"]*)"/)?.[1] ?? '';
    ok(desc.length > 0 && desc.length <= 160, 'English meta description <=160');
  }
  /* Quiz progress uses the same question and option IDs in every language. */
  {
    let expectedSignature;
    for (const lang of LANGS) {
      const { questions, labels } = JSON.parse(read(`data/quiz/${lang}.json`));
      const signature = JSON.stringify(
        questions.map(({ id, kind, correct, stage }) => [id, kind, correct, stage]),
      );
      expectedSignature ??= signature;
      ok(
        questions.length === 300 && signature === expectedSignature,
        `quiz IDs, answer keys and viewing stages consistent in ${lang}`,
      );
      ok(
        questions.every((q) =>
          labels[q.cat] && labels[q.kind] && exists(prefix(lang) + q.path.slice(1) + 'index.html'),
        ),
        `quiz topics, formats and archive links resolve in ${lang}`,
      );
    }
  }
  ok(exists('data/side/en/news.json'), 'side pool news en');
  ok(
    JSON.parse(read('data/side/en/news.json')).length <= 6,
    'side pool news is latest-only, not every record',
  );
  ok(exists('data/side/en/collab.json'), 'side pool collab en');
  ok(exists('data/side/zh-Hant/scenes.json'), 'side pool scenes zh-Hant');
  const sidePool = JSON.parse(read('data/side/en/collab.json'));
  ok(
    sidePool.length <= 6,
    'side pool collab is latest-only, not every record',
  );
  const latestCollabDates = listedCollabs
    .map((r) => r.publishedAt)
    .filter(Boolean)
    .sort()
    .reverse()
    .slice(0, sidePool.length);
  ok(
    JSON.stringify(sidePool.map((item) => item.meta)) ===
      JSON.stringify(latestCollabDates),
    'side pool collab newest publishedAt first',
  );
  const ldBlocks = [...detail.matchAll(/application\/ld\+json">([^<]+)/g)].map(
    (m) => JSON.parse(m[1]),
  );
  ok(ldBlocks.length === 1, 'news detail one JSON-LD block (page only)');
  const ldGraph = ldBlocks[0]['@graph'] ?? [];
  const ldNode = (type) => ldGraph.find((n) => n['@type'] === type);
  ok(
    ldNode('WebPage') &&
      ldNode('BreadcrumbList')?.itemListElement.length === 2 &&
      ldNode('WebPage').datePublished,
    'news detail concise JSON-LD (WebPage + breadcrumb)',
  );
  /* Article structured data (2026-12-20): news/collab/impact detail
     pages carry an Article node authored/published by the EVA
     Archive organisation. datePublished is the record's source
     publishedAt (the visible date), falling back to addedAt and
     omitted when neither exists; WebPage datePublished and
     article:published_time report the same date. dateModified
     only from updatedAt, omitted when it would predate
     datePublished; image only when the record has a real image
     (never the brand fallback). Samples are derived from the
     data, not hard-coded. */
  {
    const readRecords = (dir) =>
      fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    const newsRecords = readRecords('data/news');
    const impactMeta = JSON.parse(
      fs.readFileSync('data/impact-meta.json', 'utf8'),
    );
    const detailLd = (section, id, lang = 'en') => {
      const slug = slugs[section]?.[id] ?? id;
      const html = read(`${prefix(lang)}${section}/${slug}/index.html`);
      const blocks = [...html.matchAll(/application\/ld\+json">([^<]+)/g)].map(
        (m) => JSON.parse(m[1]),
      );
      const graph = blocks.flatMap((b) => b['@graph'] ?? [b]);
      return (type) => graph.find((n) => n['@type'] === type);
    };
    /* primaryImageOfPage (2026-12-21): slim detail pages keep the
       WebPage primary image, identical to og:image, as the second
       explicit main-image signal — a search thumbnail is not
       guaranteed to follow og:image. Covers a record with a real
       image, one with only the generated share card, and the
       non-Article reference sections. */
    const checkPrimaryImage = (section, id, lang = 'en') => {
      const slug = slugs[section]?.[id] ?? id;
      const html = read(`${prefix(lang)}${section}/${slug}/index.html`);
      const ogImage = html.match(
        /property="?og:image"? content="?([^"\s>]+)/,
      )?.[1];
      const webPage = detailLd(section, id, lang)('WebPage');
      ok(
        ogImage && webPage?.primaryImageOfPage === ogImage,
        `${section} ${id} primaryImageOfPage = og:image`,
      );
    };
    const checkArticle = (section, record, lang = 'en') => {
      const node = detailLd(section, record.id, lang);
      const article = node('Article');
      ok(article, `${section} ${record.id} Article JSON-LD present`);
      ok(
        article.author?.['@type'] === 'Organization' &&
          article.author?.name === 'EVA Archive' &&
          article.publisher?.name === 'EVA Archive' &&
          article.publisher?.logo,
        `${section} ${record.id} Article author/publisher EVA Archive`,
      );
      ok(
        article.headline && article.inLanguage === lang,
        `${section} ${record.id} Article headline + inLanguage`,
      );
      const expectedPublished = record.publishedAt ?? record.addedAt;
      ok(
        expectedPublished
          ? article.datePublished === expectedPublished
          : !('datePublished' in article),
        `${section} ${record.id} Article datePublished = publishedAt ?? addedAt`,
      );
      ok(
        node('WebPage').datePublished === article.datePublished,
        `${section} ${record.id} WebPage/Article datePublished agree`,
      );
      const expectedModified =
        record.updatedAt &&
        (!expectedPublished || record.updatedAt >= expectedPublished)
          ? record.updatedAt
          : undefined;
      ok(
        expectedModified
          ? article.dateModified === expectedModified
          : !('dateModified' in article),
        `${section} ${record.id} Article dateModified only from updatedAt`,
      );
      return { article, node };
    };
    /* News with image + updatedAt, and news with neither. */
    const newsFull = newsRecords.find((r) => r.image && r.updatedAt);
    const { article: newsArticle } = checkArticle('news', newsFull);
    ok(
      newsArticle.image && !newsArticle.image.includes('logo.png'),
      'news Article image is the record image, not the brand fallback',
    );
    const newsBare = newsRecords.find((r) => !r.image && !r.updatedAt);
    const { article: bareArticle, node: bareNode } = checkArticle(
      'news',
      newsBare,
    );
    ok(!('image' in bareArticle), 'news without image omits Article image');
    checkPrimaryImage('news', newsFull.id);
    checkPrimaryImage('news', newsBare.id);
    ok(!bareNode('Event'), 'news without eventVenue has no Event node');
    /* Collab + impact carry Article; codex/scenes/people do not. */
    const collabSample = collabRecords.find((r) => r.images.length);
    const { node: collabNode } = checkArticle('collab', collabSample);
    ok(!collabNode('Event'), 'collab detail has no Event node');
    const impactId = Object.keys(impactMeta)[0];
    checkArticle('impact', { id: impactId, ...impactMeta[impactId] });
    /* A legacy (pre-2026) news record carries its source date as
       datePublished in every language, matching published_time. */
    const legacyNews = newsRecords.find(
      (r) => r.publishedAt?.startsWith('2022-') && !r.addedAt,
    );
    ok(legacyNews, 'legacy 2022 news sample exists');
    for (const lang of LANGS) {
      const { article } = checkArticle('news', legacyNews, lang);
      ok(
        article.datePublished === legacyNews.publishedAt,
        `legacy news Article datePublished = publishedAt (${lang})`,
      );
    }
    const legacyHtml = read(
      `news/${slugs.news[legacyNews.id] ?? legacyNews.id}/index.html`,
    );
    ok(
      legacyHtml.includes(
        `property="article:published_time" content="${legacyNews.publishedAt}"`,
      ),
      'legacy news article:published_time matches datePublished',
    );
    /* No publishedAt and no addedAt: datePublished omitted, never
       invented (collab + impact samples derived from the data). */
    const datelessCollab = collabRecords.find(
      (r) => !r.publishedAt && !r.addedAt,
    );
    if (datelessCollab) checkArticle('collab', datelessCollab);
    const datelessImpactId = Object.keys(slugs.impact).find(
      (id) => !impactMeta[id]?.publishedAt && !impactMeta[id]?.addedAt,
    );
    if (datelessImpactId) {
      checkArticle('impact', {
        id: datelessImpactId,
        ...(impactMeta[datelessImpactId] ?? {}),
      });
    }
    /* Fallback: a record with addedAt but no publishedAt reports
       addedAt (none in the current data; the derived expectation
       in checkArticle covers it when one appears). */
    const fallbackRecord =
      newsRecords.find((r) => !r.publishedAt && r.addedAt) ??
      collabRecords.find((r) => !r.publishedAt && r.addedAt);
    if (fallbackRecord) {
      checkArticle(
        newsRecords.includes(fallbackRecord) ? 'news' : 'collab',
        fallbackRecord,
      );
    }
    checkPrimaryImage('collab', collabSample.id);
    for (const section of ['codex', 'scenes', 'people']) {
      const id = Object.keys(slugs[section])[0];
      ok(
        !detailLd(section, id)('Article'),
        `${section} detail has no Article node`,
      );
      checkPrimaryImage(section, id);
    }
    /* Event structured data (2026-12-20, date gate 2026-12-21):
       only news records with a complete eventVenue whose event has
       not ended at build time carry an Event node, with the venue
       address and date-only period from the record. Ended events
       keep eventVenue as archive data but emit no node. The build
       and this suite run in the same CI job, so deriving "today"
       (Asia/Hong_Kong) here matches the build's gate. */
    const eventRecords = newsRecords.filter((r) => r.eventVenue);
    ok(eventRecords.length > 0, 'eventVenue records exist');
    const todayHk = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Hong_Kong',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    let endedCount = 0;
    let currentCount = 0;
    for (const record of eventRecords) {
      const node = detailLd('news', record.id);
      const event = node('Event');
      const lastDay = record.eventPeriod.end ?? record.eventPeriod.start;
      if (lastDay < todayHk) {
        endedCount++;
        ok(!event, `news ${record.id} ended event has no Event node`);
        ok(
          node('Article'),
          `news ${record.id} ended event keeps Article node`,
        );
        continue;
      }
      currentCount++;
      ok(event, `news ${record.id} Event JSON-LD present`);
      ok(
        event.startDate === record.eventPeriod.start &&
          (!record.eventPeriod.end ||
            event.endDate === record.eventPeriod.end) &&
          event.location?.name === record.eventVenue.name &&
          event.location?.address?.streetAddress ===
            record.eventVenue.streetAddress &&
          event.location?.address?.addressCountry ===
            record.eventVenue.addressCountry &&
          event.eventAttendanceMode ===
            'https://schema.org/OfflineEventAttendanceMode' &&
          !('offers' in event) &&
          !('performer' in event),
        `news ${record.id} Event location/dates match record, no offers/performer`,
      );
      ok(
        record.organizer?.name
          ? event.organizer?.['@type'] === 'Organization' &&
              event.organizer?.name === record.organizer.name &&
              (record.organizer.url
                ? event.organizer?.url === record.organizer.url
                : !('url' in event.organizer))
          : !('organizer' in event),
        `news ${record.id} Event organizer matches record`,
      );
    }
    ok(
      endedCount > 0 && currentCount > 0,
      `Event date gate covers ended (${endedCount}) and current (${currentCount}) records`,
    );
  }
  const homeLd = [...home.matchAll(/application\/ld\+json">([^<]+)/g)];
  ok(homeLd.length === 2, 'home keeps site + page JSON-LD');
  /* Google site name: one WebSite node on the root homepage only,
     with the required name + url; locale homepages declare none and
     every page references the root entity by @id instead. */
  const siteLd = homeLd
    .map((m) => JSON.parse(m[1]))
    .find((b) => b['@type'] === 'WebSite');
  ok(
    siteLd?.name === 'EVA Archive' &&
      siteLd?.url === 'https://eva.huanxiang.io/' &&
      siteLd?.['@id'] === 'https://eva.huanxiang.io/#website' &&
      siteLd?.alternateName?.[0] === 'EVA 檔案' &&
      siteLd?.alternateName?.at(-1) === 'eva.huanxiang.io',
    'root WebSite JSON-LD declares EVA Archive site name with url',
  );
  ok(
    home.includes('property="og:site_name" content="EVA Archive"'),
    'root og:site_name matches WebSite name',
  );
  const zhHomeLd = [...zhHome.matchAll(/application\/ld\+json">([^<]+)/g)].map(
    (m) => JSON.parse(m[1]),
  );
  ok(
    zhHomeLd.length === 1 &&
      !zhHomeLd.some((b) => b['@type'] === 'WebSite') &&
      zhHomeLd[0]['@graph']?.[0]?.isPartOf?.['@id'] ===
        'https://eva.huanxiang.io/#website',
    'locale homepage declares no WebSite node, references root entity',
  );

  const topToy = read(`zh-Hant/collab/${slugs.collab.b54}/index.html`);
  ok(topToy.includes('公告全文與細節') &&
    topToy.includes('/zh-Hant/news/' + slugs.news['weibo-toptoy-mini-sitting-blind-box-20250124'] + '/'),
    'matching collaboration points to the localized announcement');
  const kl = `collab/${slugs.collab.t288}/index.html`;
  ok(read(kl).includes('Announcement details') && !read('zh-Hant/' + kl).includes('公告全文與細節'),
    'shared English coverage preserves the distinct Traditional Chinese account');
  const cospa = read(`zh-Hant/collab/${slugs.collab.f161}/index.html`);
  ok(cospa.includes('公告全文與細節') && cospa.includes('/zh-Hant/news/' + slugs.news['eva-27311'] + '/'),
    'a paragraph break alone does not duplicate COSPA coverage');
  const collabSlug = slugs.collab['b1'];
  const collabDetail = requote(read(`collab/${collabSlug}/index.html`));
  ok(collabDetail.includes('data-collab-id="b1"'), 'collab detail card');
  /* Collab detail uses the news detail design/order (Huan,
     2026-12-20): cover, meta, title, full text, gallery, sources;
     list cards keep the two-image design. */
  {
    const order = ['detailcover', 'newsmeta', 'newsfull', 'newsgallery', 'offlinks'].map(
      (cls) => collabDetail.indexOf(cls),
    );
    ok(
      order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])),
      'collab detail order: cover/meta/full/gallery/sources',
    );
    ok(
      /<figure class="cardimg detailcover" data-bg><img src="[^"]+"[^>]*fetchpriority="high"/.test(collabDetail),
      'detail cover keeps a high-priority foreground and reuses its src',
    );
    ok(
      /<figcaption>[^<]+<\/figcaption>/.test(collabDetail),
      'gallery captions keep their text directly in the figcaption',
    );
    ok(!collabDetail.includes('detailimgs'), 'collab detail has no old image grid');
    /* Detail gallery cells carry the blurred-backdrop wrapper
       (row-equalised like card covers, Huan 2026-12-21). */
    ok(
      collabDetail.includes('<figure><span><img src='),
      'collab detail galleries reuse the image URL for the backdrop',
    );
  }
  ok(
    collabDetail.includes(
      `<link rel="canonical" href="https://eva.huanxiang.io/collab/${collabSlug}/">`,
    ),
    'collab detail canonical',
  );
  /* Collab detail body hierarchy + stage-inline images (Huan,
     2026-12-21): long multi-stage cards (b15) render major /
     stage / sub heading levels, a TOC, and images inside their
     stage section; only unmapped images stay in the trailing
     gallery, and the rendered image count still equals the
     record's image count plus the hero cover. */
  {
    const b15 = JSON.parse(fs.readFileSync('data/collab/b15.json', 'utf8'));
    const page = read(`zh-Hant/collab/${slugs.collab['b15']}/index.html`);
    ok(page.includes('class="cb-major"'), 'b15 major headings');
    ok(page.includes('class="cb-stage" id="stage-1"'), 'b15 stage headings anchored');
    ok(page.includes('class="cb-sub"'), 'b15 generic sub-headings demoted');
    ok(page.includes('class="collabtoc"'), 'b15 long card has TOC');
    ok(page.includes('class="newsgallery stagegal"'), 'b15 stage-inline galleries');
    ok(page.includes('otherimgs'), 'b15 trailing gallery labelled');
    const imgs = (page.match(/<img[\s>]/g) ?? []).length;
    const sideImgs = (page.match(/sidethumbimg/g) ?? []).length;
    ok(
      imgs - sideImgs >= b15.images.length + 1,
      'b15 rendered images cover record images plus cover',
    );
    const en = read(`collab/${slugs.collab['b15']}/index.html`);
    ok(
      en.includes('class="cb-stage"') && en.includes('More images'),
      'b15 English hierarchy and trailing label',
    );
  }
  return { home, newsSlug, detail, collabSlug, collabDetail };
}
