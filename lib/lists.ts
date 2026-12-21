import { esc, eva, flash, reducedMotion, t } from './eva';
import { localizedPath } from './locale';
import { extArrowHtml } from './icons';
import { fetchData } from './data-base';
import { IMG_SIZES, responsiveAttrs, thumbAttrs, thumbUrl } from './cdn-image';
import { escAttr, syncCardImageRows, wireDynamicCards } from './page-runtime';

let newsCat = 'all';
let newsRegion = 'all';
/* Third filter dimension; 'all' = unrestricted. A year on its
   own is not a filtered state — it jumps to the static listing
   page where that year starts (see initNewsList). */
let newsYear = 'all';
let newsPage = 1;
export let ensureListCard:
  | ((view: string, searchIdx: number) => Promise<Element | null>)
  | null = null;


/* ---------------- paginated lists (news + collab) ----------------
 * List pages server-render only their first page / batch. Other
 * news pages, filtered news views, other collab category/region
 * combinations and later collab batches are fetched on
 * demand from the build-generated shards under /data/list/
 * (scripts/generate-list-shards.mjs): one language, list-card
 * fields only. */

interface NewsShardItem {
  id: string;
  slug: string;
  cat: string;
  regions: string[];
  searchIdx: number | null;
  image: string | null;
  /** Earliest source date (card date); eventPeriod is separate. */
  publishedAt: string;
  releaseAt?: string | null;
  publishedStatus: string;
  eventPeriod: { start: string; end?: string | null } | null;
  title: string;
  short: string;
  points: string[];
  /** Natural cover size [w, h] for width/height attributes. */
  imageSize: [number, number] | null;
}

/* Items are stored once per language in blocks; the manifest maps
   each category x region filter to ordered item positions and
   carries the shared labels (scripts/generate-list-shards.mjs). */
interface NewsManifest {
  perPage: number;
  total: number;
  pages: number;
  blockSize: number;
  filters: Record<string, number[]>;
  jump: Record<string, { page: number; id: string }>;
  /* Year -> contiguous [start, end) position slice in listing
     order; the year filter intersects with the category x
     region positions instead of shipping a third dimension. */
  years?: Record<string, [number, number]>;
  labels: {
    cat: Record<string, string>;
    region: Record<string, string>;
    date: DateLabels;
  };
}
interface DateLabels {
  published: string;
  provisional: string;
  release: string;
  period: string;
  unconfirmed: string;
}
let newsLabels: NewsManifest['labels'] | null = null;

interface CollabShardItem {
  id: string;
  slug: string;
  cat: string;
  regions: string[];
  searchIdx: number | null;
  unconfirmed: boolean;
  publishedAt: string | null;
  releaseAt?: string | null;
  publishedStatus: string;
  eventPeriod: { start: string; end?: string | null } | null;
  title: string;
  org: string;
  short: string;
  /* At most the first two images (list cards never show more);
     imageTotal is the record's full image count for the "+N"
     badge. The rest live on the detail page. */
  images: { src: string; strip: number; alt: string; size: [number, number] | null }[];
  imageTotal: number;
}

interface CollabManifest {
  batchSize: number;
  total: number;
  /* Ordered item positions per combined category x region
     filter, keyed "<category>-<region>" ('all' = unrestricted
     on that side). Items themselves are stored once in
     items.json, not duplicated per filter combination. */
  filters: Record<string, number[]>;
  jump: Record<string, { key: string; batch: number; id: string }>;
  labels: {
    org: string;
    src: string;
    unconf: string;
    region: Record<string, string>;
    date: DateLabels;
  };
}
let collabLabels: CollabManifest['labels'] | null = null;

/* Shard items are tuples (field order in
   scripts/generate-list-shards.mjs); decode once at fetch. */
type PeriodTuple = [string, string | null] | null;
const decodePeriod = (period: PeriodTuple) =>
  period ? { start: period[0], end: period[1] } : null;

function decodeNewsItem(tuple: unknown[]): NewsShardItem {
  return {
    id: tuple[0] as string,
    slug: tuple[1] as string,
    cat: tuple[2] as string,
    regions: tuple[3] as string[],
    searchIdx: tuple[4] as number | null,
    image: tuple[5] as string | null,
    publishedAt: tuple[6] as string,
    releaseAt: tuple[7] as string | null,
    eventPeriod: decodePeriod(tuple[8] as PeriodTuple),
    publishedStatus: tuple[9] as string,
    title: tuple[10] as string,
    short: tuple[11] as string,
    points: tuple[12] as string[],
    imageSize: (tuple[13] as [number, number] | null) ?? null,
  };
}

function decodeCollabItem(tuple: unknown[]): CollabShardItem {
  return {
    id: tuple[0] as string,
    slug: tuple[1] as string,
    cat: tuple[2] as string,
    regions: tuple[3] as string[],
    searchIdx: tuple[4] as number | null,
    unconfirmed: tuple[5] as boolean,
    publishedAt: tuple[6] as string | null,
    releaseAt: tuple[7] as string | null,
    publishedStatus: tuple[8] as string,
    eventPeriod: decodePeriod(tuple[9] as PeriodTuple),
    title: tuple[10] as string,
    org: tuple[11] as string,
    short: tuple[12] as string,
    images: (
      tuple[13] as [string, number, string, [number, number] | null][]
    ).map(([src, strip, alt, size]) => ({ src, strip, alt, size: size ?? null })),
    imageTotal:
      (tuple[14] as number) ??
      (tuple[13] as [string, number, string][]).length,
  };
}

const shardCache = new Map<string, Promise<unknown>>();

function fetchShard<T>(path: string): Promise<T> {
  let cached = shardCache.get(path) as Promise<T> | undefined;
  if (!cached) {
    cached = fetchData(path).then((r) => {
      if (!r.ok) throw new Error(`shard ${path}: ${r.status}`);
      return r.json() as Promise<T>;
    });
    /* A failed shard must be retryable, not cached forever. */
    cached.catch(() => shardCache.delete(path));
    shardCache.set(path, cached);
  }
  return cached;
}

/* Manifest filters/jump are language-independent and stored once
   in shared.json; the per-language manifest carries only labels
   and paging metadata (scripts/generate-list-shards.mjs). */
async function loadListManifest<T>(section: 'news' | 'collab'): Promise<T> {
  const [shared, local] = await Promise.all([
    fetchShard<Record<string, unknown>>(`list/${section}/shared.json`),
    fetchShard<Record<string, unknown>>(
      `list/${section}/${eva.lang}/manifest.json`,
    ),
  ]);
  return { ...shared, ...local } as T;
}


/* ---------------- news filter + pager ---------------- */

let newsPages = 1;
let newsTotal = 0;
let newsRequestSeq = 0;
/* Last loaded manifest, so the year row can mark years with no
   records under the current category x region without refetching. */
let newsManifest: NewsManifest | null = null;

function newsGridEl(): HTMLElement | null {
  return document.getElementById('newsGrid');
}

/* Positions are ascending and a year is one contiguous slice,
   so the year intersection is a binary-searched sub-array. */
function positionsInYear(
  positions: number[],
  range: [number, number] | undefined,
): number[] {
  if (!range) return [];
  const [start, end] = range;
  let lo = 0;
  let hi = positions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < start) lo = mid + 1;
    else hi = mid;
  }
  const from = lo;
  hi = positions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < end) lo = mid + 1;
    else hi = mid;
  }
  return positions.slice(from, lo);
}

function newsFiltered(): boolean {
  return newsCat !== 'all' || newsRegion !== 'all';
}

function pageNumbers(page: number, pages: number): (number | string)[] {
  const out: number[] = [];
  const seen: Record<number, boolean> = {};
  [1, 2, page - 2, page - 1, page, page + 1, page + 2, pages - 1, pages].forEach(
    (n) => {
      if (n >= 1 && n <= pages && !seen[n]) {
        seen[n] = true;
        out.push(n);
      }
    },
  );
  out.sort((a, b) => a - b);
  const seq: (number | string)[] = [];
  let prev = 0;
  out.forEach((n) => {
    if (prev && n - prev > 1) seq.push('…');
    seq.push(n);
    prev = n;
  });
  return seq;
}

/** URL for the current news state: unfiltered pages keep their
 *  static /news/N/ URLs (a year on its own jumps to its static
 *  start page, never a query state); filtered views are query
 *  state on the listing so they stay shareable without
 *  generating a static page per filter combination. */
function newsStateUrl(
  cat: string,
  region: string,
  year: string,
  page: number,
): string {
  if (cat === 'all' && region === 'all') {
    return localizedPath(page <= 1 ? '/news/' : `/news/${page}/`, eva.lang);
  }
  const q = new URLSearchParams({ cat, region, year, page: String(page) });
  return localizedPath('/news/', eva.lang) + '?' + q.toString();
}

function renderPager(): void {
  const page = newsPage;
  const pages = newsPages;
  document.querySelectorAll('[data-newspager]').forEach((nav) => {
    nav.innerHTML = '';
    const link = (
      label: string,
      pg: number,
      opts: { cls?: string; disabled?: boolean; current?: boolean; aria?: string } = {},
    ) => {
      if (opts.disabled) {
        const sp = document.createElement('span');
        sp.className = (opts.cls ?? '') + ' pgdisabled';
        sp.setAttribute('aria-disabled', 'true');
        sp.textContent = label;
        nav.appendChild(sp);
        return;
      }
      const a = document.createElement('a');
      if (opts.cls) a.className = opts.cls;
      a.href = newsStateUrl(newsCat, newsRegion, newsYear, pg);
      a.textContent = label;
      if (opts.current) a.setAttribute('aria-current', 'page');
      if (opts.aria) a.setAttribute('aria-label', opts.aria);
      a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
        void loadNewsPage(pg, { push: true, scroll: true });
      });
      nav.appendChild(a);
    };
    /* ±10/±20 jumps mirror the server pager (lib/news.ts). */
    link('«20', page - 20, {
      cls: 'pgnav pgjump',
      disabled: page - 20 < 1,
      aria: t('nw.pageBack20'),
    });
    link('«10', page - 10, {
      cls: 'pgnav pgjump',
      disabled: page - 10 < 1,
      aria: t('nw.pageBack10'),
    });
    link('‹ ' + t('nw.pagePrev'), page - 1, {
      cls: 'pgnav',
      disabled: page <= 1,
    });
    pageNumbers(page, pages).forEach((n) => {
      if (n === '…') {
        const sp = document.createElement('span');
        sp.className = 'pgellipsis';
        sp.textContent = '…';
        nav.appendChild(sp);
      } else {
        link(String(n), n as number, {
          current: n === page,
          aria: t('nw.pageGo', { page: n }),
        });
      }
    });
    link(t('nw.pageNext') + ' ›', page + 1, {
      cls: 'pgnav',
      disabled: page >= pages,
    });
    link('10»', page + 10, {
      cls: 'pgnav pgjump',
      disabled: page + 10 > pages,
      aria: t('nw.pageForward10'),
    });
    link('20»', page + 20, {
      cls: 'pgnav pgjump',
      disabled: page + 20 > pages,
      aria: t('nw.pageForward20'),
    });
  });
  /* Year row: third filter dimension, always visible. Filtered
     views mark the selected year (or All years) and dim years
     with no records under the current category x region;
     unfiltered browsing marks the year section the page is in
     (greatest start page not past the current page), matching
     the server-rendered marker in lib/news.ts. */
  document.querySelectorAll<HTMLElement>('[data-newsyears]').forEach((nav) => {
    nav.hidden = false;
    const filtered = newsFiltered();
    const links = [...nav.querySelectorAll<HTMLAnchorElement>('[data-year]')];
    const yearLinks = links.filter((a) => a.dataset.year !== 'all');
    const sectionPage = Math.max(
      0,
      ...yearLinks
        .map((a) => Number(a.dataset.yearPage))
        .filter((n) => n <= page),
    );
    const basePositions =
      filtered && newsManifest
        ? (newsManifest.filters[`${newsCat}-${newsRegion}`] ?? [])
        : null;
    links.forEach((a) => {
      const year = a.dataset.year!;
      const current = filtered
        ? year === newsYear
        : year !== 'all' && Number(a.dataset.yearPage) === sectionPage;
      if (current) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
      let empty = false;
      if (basePositions && year !== 'all') {
        empty =
          positionsInYear(basePositions, newsManifest?.years?.[year])
            .length === 0;
      }
      a.classList.toggle('yearempty', empty);
      /* Empty years are dimmed and disabled only — no "· 0"
         label (Huan, 2026-12-20). */
      if (empty) a.setAttribute('aria-disabled', 'true');
      else a.removeAttribute('aria-disabled');
    });
    const currentEl = nav.querySelector('[data-yearcurrent]');
    if (currentEl) {
      currentEl.textContent = filtered
        ? newsYear === 'all'
          ? t('nw.yearAll')
          : newsYear
        : yearLinks
            .filter((a) => Number(a.dataset.yearPage) === sectionPage)
            .map((a) => a.dataset.year)
            .join(' / ');
    }
  });
  document.querySelectorAll('[data-newspageinfo]').forEach((el) => {
    el.textContent = t('nw.pageInfo', { page, pages, total: newsTotal });
  });
  const totalEl = document.getElementById('newsTotal');
  if (totalEl) totalEl.textContent = String(newsTotal);
  const headEl = document.querySelector('.newshead [data-i18n="nw.listHead"]');
  if (headEl) {
    const catKeys: Record<string, string> = {
      new: 'nw.cNew',
      stream: 'nw.cStream',
      event: 'nw.cEvent',
      food: 'nw.cFood',
      live: 'nw.cLive',
      goods: 'nw.cGoods',
      official: 'nw.cOfficial',
    };
    headEl.textContent =
      newsCat === 'all' ? t('nw.listHead') : t(catKeys[newsCat] ?? 'nw.listHead');
  }
  const empty = document.querySelector<HTMLElement>('[data-newsempty]');
  if (empty) empty.hidden = newsTotal > 0;
}

/* Client twin of dateLineHtml in lib/dates.ts: published date
 * (earliest source) first, event period separately labelled. */
function dateLineClientHtml(
  item: {
    publishedAt: string | null;
    releaseAt?: string | null;
    eventPeriod: { start: string; end?: string | null } | null;
    publishedStatus: string;
  },
  labels: DateLabels | undefined,
): string {  const period = item.eventPeriod?.start
    ? item.eventPeriod.end && item.eventPeriod.end !== item.eventPeriod.start
      ? `${item.eventPeriod.start} – ${item.eventPeriod.end}`
      : item.eventPeriod.start
    : null;
  return (
    `<p class="dateline"><span class="dateitem"><span class="klabel">${esc(labels?.published ?? 'Published')}</span> ` +
    (item.publishedAt
      ? `<time datetime="${escAttr(item.publishedAt)}">${esc(item.publishedAt)}</time>` +
        (item.publishedStatus === 'provisional'
          ? ` ${esc(labels?.provisional ?? '(earliest known)')}`
          : '')
      : esc(labels?.unconfirmed ?? 'Unconfirmed')) +
    `</span>` +
    (item.releaseAt
      ? `<span class="dateitem"><span class="klabel">${esc(labels?.release ?? 'Release date')}</span> <time datetime="${escAttr(item.releaseAt)}">${esc(item.releaseAt)}</time></span>`
      : '') +
    (period
      ? `<span class="dateitem"><span class="klabel">${esc(labels?.period ?? 'Event period')}</span> <time datetime="${escAttr(item.eventPeriod!.start)}">${esc(period)}</time></span>`
      : '') +
    `</p>`
  );
}

/* Client twin of newsCardHtml in lib/news.ts (same classes and
 * data-i18n keys, so share/bookmark/search-jump keep working). */
function newsCardClientHtml(item: NewsShardItem): string {
  const parts: string[] = [
    `<article class="card newscard" data-news-id="${escAttr(item.id)}" data-newscat="${escAttr(item.cat)}" data-region="${escAttr(item.regions.join(' '))}"${
      item.searchIdx != null ? ` data-search-idx="${item.searchIdx}"` : ''
    }>`,
  ];
  if (item.image) {
    /* No date caption under the image: the labelled dateline
       below already shows the published date. */
    const dimAttrs = item.imageSize
      ? ` width="${item.imageSize[0]}" height="${item.imageSize[1]}"`
      : '';
    parts.push(
      `<figure class="cardimg" style="--img:url('${escAttr(thumbUrl(item.image))}')"><a class="cardimglink" href="${escAttr(localizedPath(`/news/${item.slug}/`, eva.lang))}"><img ${responsiveAttrs(item.image, IMG_SIZES.newsCard, item.imageSize?.[0])}${dimAttrs} alt="${escAttr(item.title.replace(/<[^>]+>/g, ''))}" data-i18n-alt="nw.r.${escAttr(item.id)}.t" loading="lazy" decoding="async"></a></figure>`,
    );
  } else {
    /* No source image: brand OG card in the current language as
       the cover, mirroring the server card in lib/news.ts. */
    const og = `/assets/images/og-${eva.lang}.png`;
    parts.push(
      `<figure class="cardimg" data-og-fallback="1" style="--img:url('${og}')"><a class="cardimglink" href="${escAttr(localizedPath(`/news/${item.slug}/`, eva.lang))}"><img src="${og}" width="1200" height="630" data-og-fallback="1" alt="" loading="lazy" decoding="async"></a></figure>`,
    );
  }
  const tags =
    `<span class="newstag"><span>${esc(newsLabels?.cat[item.cat] ?? item.cat)}</span></span>` +
    item.regions
      .filter((g) => newsLabels?.region[g])
      .map(
        (g) =>
          `<span class="regiontag"><span>${esc(newsLabels!.region[g])}</span></span>`,
      )
      .join('');
  parts.push(`<p class="newsmeta">${tags}</p>`);
  parts.push(dateLineClientHtml(item, newsLabels?.date));  parts.push(
    `<h3><a class="cardtitlelink" href="${escAttr(localizedPath(`/news/${item.slug}/`, eva.lang))}"><span data-i18n="nw.r.${escAttr(item.id)}.t">${extArrowHtml(item.title)}</span></a></h3>`,
  );
  parts.push(
    `<p class="newsbody"><span data-i18n="nw.r.${escAttr(item.id)}.short">${extArrowHtml(item.short)}</span></p>`,
  );
  if (item.points.length) {
    parts.push(
      '<ul class="newspts">' +
        item.points
          .map(
            (point, i) =>
              `<li><span data-i18n="nw.r.${escAttr(item.id)}.p${i + 1}">${extArrowHtml(point)}</span></li>`,
          )
          .join('') +
        '</ul>',
    );
  }
  parts.push('</article>');
  return parts.join('');
}

function setNewsError(show: boolean, retryPage?: number): void {
  let bar = document.querySelector<HTMLElement>('[data-newserror]');
  if (!show) {
    if (bar) bar.hidden = true;
    return;
  }
  const grid = newsGridEl();
  if (!grid) return;
  if (!bar) {
    bar = document.createElement('p');
    bar.className = 'newsempty';
    bar.setAttribute('data-newserror', '');
    bar.setAttribute('role', 'alert');
    grid.after(bar);
  }
  bar.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = t('ui.loadError') + ' ';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'offbtn';
  btn.textContent = t('ui.retry');
  btn.addEventListener('click', () => {
    void loadNewsPage(retryPage ?? newsPage, { scroll: false });
  });
  bar.appendChild(text);
  bar.appendChild(btn);
  bar.hidden = false;
}

async function loadNewsPage(
  page: number,
  opts: { push?: boolean; replace?: boolean; scroll?: boolean } = {},
): Promise<boolean> {
  const grid = newsGridEl();
  if (!grid) return false;
  const seq = ++newsRequestSeq;
  const cat = newsCat;
  const region = newsRegion;
  const year = newsYear;
  grid.setAttribute('aria-busy', 'true');
  try {
    const manifest = await loadListManifest<NewsManifest>('news');
    newsLabels = manifest.labels;
    newsManifest = manifest;
    const basePositions = manifest.filters[`${cat}-${region}`] ?? [];
    const positions =
      year === 'all'
        ? basePositions
        : positionsInYear(basePositions, manifest.years?.[year]);
    const total = positions.length;
    const pages = Math.max(1, Math.ceil(total / manifest.perPage));
    const clampedPage = Math.min(Math.max(1, page), pages);
    const pagePositions = positions.slice(
      (clampedPage - 1) * manifest.perPage,
      clampedPage * manifest.perPage,
    );
    const blockIds = [
      ...new Set(pagePositions.map((pos) => Math.floor(pos / manifest.blockSize))),
    ];
    const blocks = new Map<number, NewsShardItem[]>();
    await Promise.all(
      blockIds.map(async (blockId) => {
        blocks.set(
          blockId,
          (
            await fetchShard<unknown[][]>(
              `list/news/${eva.lang}/items/${blockId}.json`,
            )
          ).map(decodeNewsItem),
        );
      }),
    );
    if (seq !== newsRequestSeq || !newsGridEl()) return false;
    const items = pagePositions
      .map(
        (pos) =>
          blocks.get(Math.floor(pos / manifest.blockSize))?.[
            pos % manifest.blockSize
          ],
      )
      .filter((item): item is NewsShardItem => !!item);
    newsPage = clampedPage;
    newsPages = pages;
    newsTotal = total;
    grid.innerHTML = items.map(newsCardClientHtml).join('');
    wireDynamicCards(grid, 'news');
    syncCardImageRows();
    setNewsError(false);
    renderPager();
    const url = newsStateUrl(cat, region, year, clampedPage);
    if (opts.push) {
      history.pushState(
        { evaNews: { cat, region, year, page: clampedPage } },
        '',
        url,
      );
    } else if (opts.replace) {
      history.replaceState(
        { evaNews: { cat, region, year, page: clampedPage } },
        '',
        url,
      );
    }
    if (opts.scroll) {
      document
        .querySelector('[data-newspager]')
        ?.scrollIntoView({ block: 'start' });
    }
    return true;
  } catch {
    if (seq === newsRequestSeq) setNewsError(true, page);
    return false;
  } finally {
    if (seq === newsRequestSeq) grid.removeAttribute('aria-busy');
  }
}

/* Language-change refresh: labels re-render; a filtered view
 * reloads its shard in the new language (the shell navigates to
 * the locale URL right after, so this is only a bridge). */
export function applyNewsFilter(): void {
  if (!newsGridEl()) return;
  if (newsFiltered()) {
    void loadNewsPage(newsPage);
  } else {
    renderPager();
  }
}

function syncNewsFilterButtons(): void {
  document.querySelectorAll('.seg button[data-newsfilter]').forEach((x) => {
    x.setAttribute(
      'aria-pressed',
      x.getAttribute('data-newsfilter') === newsCat ? 'true' : 'false',
    );
  });
  document.querySelectorAll('.seg button[data-regionfilter]').forEach((x) => {
    x.setAttribute(
      'aria-pressed',
      x.getAttribute('data-regionfilter') === newsRegion ? 'true' : 'false',
    );
  });
}

export function initNewsList(disposers: (() => void)[], initialPage?: number): void {
  const grid = newsGridEl();
  if (!grid) return;

  /* Server-rendered state (unfiltered slice for this route). */
  const ssrPage = Number(grid.getAttribute('data-news-page')) || initialPage || 1;
  newsPages = Number(grid.getAttribute('data-news-pages')) || 1;
  newsTotal = Number(grid.getAttribute('data-news-total')) || 0;

  /* Filtered state arrives as query parameters on the listing. */
  const validCat = (value: string | null) =>
    value != null &&
    ['all', 'new', 'stream', 'event', 'food', 'live', 'goods', 'official'].includes(
      value,
    );
  const validRegion = (value: string | null) =>
    value != null &&
    ['all', 'jp', 'cn', 'hk', 'tw', 'kr', 'sg', 'global'].includes(value);
  const yearChips = () => [
    ...document.querySelectorAll<HTMLAnchorElement>(
      '[data-newsyears] a[data-year]',
    ),
  ];
  const validYear = (value: string | null) =>
    value === 'all' ||
    (value != null && yearChips().some((a) => a.dataset.year === value));
  const yearStartPage = (year: string) =>
    Number(yearChips().find((a) => a.dataset.year === year)?.dataset.yearPage) ||
    1;
  /* Read cat/region/year from the query into module state and
     return the page to show. A year with no category/region
     filter is not a query state: it normalises to the static
     listing page where that year starts. */
  const readQueryState = (q: URLSearchParams, fallbackPage: number) => {
    newsCat = validCat(q.get('cat')) ? q.get('cat')! : 'all';
    newsRegion = validRegion(q.get('region')) ? q.get('region')! : 'all';
    const queryPage = Number(q.get('page'));
    const page =
      Number.isInteger(queryPage) && queryPage > 0 ? queryPage : fallbackPage;
    const queryYear = q.get('year');
    if (newsFiltered()) {
      newsYear = validYear(queryYear) ? queryYear! : 'all';
      return page;
    }
    newsYear = 'all';
    if (queryYear && queryYear !== 'all' && validYear(queryYear)) {
      return yearStartPage(queryYear);
    }
    return page;
  };
  newsPage = readQueryState(new URLSearchParams(location.search), ssrPage);
  syncNewsFilterButtons();

  /* Changing category/region keeps the year; clearing both
     while a year is selected lands on that year's static page. */
  const onFilterChange = () => {
    syncNewsFilterButtons();
    if (!newsFiltered() && newsYear !== 'all') {
      const page = yearStartPage(newsYear);
      newsYear = 'all';
      void loadNewsPage(page, { push: true, scroll: true });
    } else {
      void loadNewsPage(1, { push: true });
    }
  };
  document.querySelectorAll('.seg button[data-newsfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      newsCat = b.getAttribute('data-newsfilter')!;
      onFilterChange();
    });
  });
  document.querySelectorAll('.seg button[data-regionfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      newsRegion = b.getAttribute('data-regionfilter')!;
      onFilterChange();
    });
  });
  /* Year chips are static links: unfiltered, a year navigates to
     its start page (default link behaviour, no JS needed);
     filtered, the click becomes the third filter dimension. */
  yearChips().forEach((a) => {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }
      const year = a.dataset.year!;
      if (a.classList.contains('yearempty') && year !== newsYear) {
        e.preventDefault();
        return;
      }
      if (!newsFiltered()) {
        if (year === 'all') {
          e.preventDefault();
          newsYear = 'all';
          a.closest('details')?.removeAttribute('open');
          void loadNewsPage(1, { push: true, scroll: true });
        }
        return;
      }
      e.preventDefault();
      newsYear = year;
      a.closest('details')?.removeAttribute('open');
      void loadNewsPage(1, { push: true });
    });
  });

  const onPopState = () => {
    if (!newsGridEl()) return;
    const q = new URLSearchParams(location.search);
    const pathPage = location.pathname.match(/\/news\/(\d+)\/$/);
    const page = readQueryState(q, pathPage ? Number(pathPage[1]) : 1);
    syncNewsFilterButtons();
    void loadNewsPage(page, { scroll: false, replace: true });
  };
  window.addEventListener('popstate', onPopState);
  disposers.push(() => window.removeEventListener('popstate', onPopState));

  /* Search jump to a card that is not on the rendered page:
     resolve its unfiltered page from the manifest, load it. */
  ensureListCard = async (view, searchIdx) => {
    if (view !== 'news') return null;
    const manifest = await loadListManifest<NewsManifest>('news');
    const target = manifest.jump[String(searchIdx)];
    if (!target) return null;
    newsCat = 'all';
    newsRegion = 'all';
    newsYear = 'all';
    syncNewsFilterButtons();
    const ok = await loadNewsPage(target.page, { push: true });
    if (!ok) return null;
    return document.querySelector(
      `.newscard[data-news-id="${target.id}"]`,
    );
  };
  disposers.push(() => {
    ensureListCard = null;
  });

  if (newsFiltered() || newsPage !== ssrPage) {
    void loadNewsPage(newsPage, { replace: true });
  } else {
    renderPager();
    history.replaceState(
      {
        evaNews: {
          cat: newsCat,
          region: newsRegion,
          year: newsYear,
          page: newsPage,
        },
      },
      '',
      newsStateUrl(newsCat, newsRegion, newsYear, newsPage),
    );
  }
}

/* ---------------- collab batches ---------------- */

interface CollabListState {
  loadedBatches: number;
  total: number | null;
  loading: boolean;
  error: boolean;
}

/* Client twin of the list markup in collabCardHtml
   (lib/collab.ts): at most two images at natural ratio, "+N"
   badge when the detail page holds more. Rendering every
   strip here was the 1-2-2 all-images list layout. */
function collabCardClientHtml(item: CollabShardItem): string {
  const shown = item.images.slice(0, 2);
  const more = item.imageTotal - shown.length;
  const imgHtml = shown.length
    ? `<div class="cardimgs${shown.length > 1 ? ' two' : ''}">` +
      shown
        .map(
          (im, i) =>
            `<figure style="--img:url('${escAttr(thumbUrl(im.src))}')"><img ${
              shown.length > 1
                ? thumbAttrs(im.src)
                : responsiveAttrs(im.src, IMG_SIZES.cardSingle, im.size?.[0])
            }${im.size ? ` width="${im.size[0]}" height="${im.size[1]}"` : ''} alt="${escAttr(im.alt)}" loading="lazy" decoding="async">${
              i === 1 && more > 0
                ? `<span class="imgmore" aria-hidden="true">+${more}</span>`
                : ''
            }</figure>`,
        )
        .join('') +
      '</div>'
    : '';
  const regionTags = item.regions
    .filter((g) => collabLabels?.region[g])
    .map(
      (g) =>
        `<span class="regiontag"><span>${esc(collabLabels!.region[g])}</span></span>`,
    )
    .join('');
  return (
    `<div class="card trivia impactcard collabcard" data-collab-id="${escAttr(item.id)}" data-region="${escAttr(item.regions.join(' '))}"${
      item.searchIdx != null ? ` data-search-idx="${item.searchIdx}"` : ''
    }>` +
    `<h2 class="minor cardheading"><a class="cardtitlelink" href="${escAttr(localizedPath(`/collab/${item.slug}/`, eva.lang))}"><span data-i18n="im.${escAttr(item.id)}.t">${extArrowHtml(item.title)}</span>${
      item.unconfirmed
        ? ` <span class="klabel"><span>${esc(collabLabels?.unconf ?? '')}</span></span>`
        : ''
    }</a></h2>` +
    imgHtml +
    `<p class="regionline">${regionTags}</p>` +
    dateLineClientHtml(item, collabLabels?.date) +
    `<p class="orgline"><span class="klabel"><span>${esc(collabLabels?.org ?? '')}</span></span> <span data-i18n="im.${escAttr(item.id)}.o">${item.org}</span></p>` +    `<p class="shortdesc"><span data-i18n="im.${escAttr(item.id)}.s">${extArrowHtml(item.short)}</span></p>` +    '</div>'
  );
}

export function initCollabList(disposers: (() => void)[]): void {
  const view = document.getElementById('view-collab');
  /* Detail pages share the section id (view-collab) but are not
     the list: without this guard the list waterfall built its
     panels/load-more bar on detail pages and appended collab
     cards on scroll (Huan, 2026-12-20). */
  if (!view || view.classList.contains('detailview')) return;
  if (!view.querySelector('.seg button[data-group="collab"][data-target]'))
    return;
  const wrap = view.querySelector('.wrap') ?? view;
  const categoryBtns = Array.from(
    view.querySelectorAll<HTMLElement>(
      '.seg button[data-group="collab"][data-target]',
    ),
  );
  const regionBtns = Array.from(
    view.querySelectorAll<HTMLElement>('.seg button[data-collabregion]'),
  );
  const categories = categoryBtns.map((btn) =>
    btn.getAttribute('data-target')!.replace(/^co-/, ''),
  );
  const regions = regionBtns.map(
    (btn) => btn.getAttribute('data-collabregion')!,
  );

  /* Category and region are two independent filter groups that
     combine (AND), like the news list: the active view is the
     "<category>-<region>" pair, with 'all' meaning unrestricted
     on that side. Each combination gets its own panel/grid on
     first use so switching back keeps its loaded batches; the
     unfiltered-by-region combinations reuse the server-rendered
     category panels (the default category's first batch is
     already in its grid). */
  const panels = new Map<string, HTMLElement>();
  const grids = new Map<string, HTMLElement>();
  /* Dynamic combination panels insert before the load-more bar
     (set once the bar exists), never after it. */
  let barAnchor: HTMLElement | null = null;
  function panelFor(cat: string, region: string): HTMLElement {
    const key = `${cat}-${region}`;
    let panel = panels.get(key);
    if (!panel) {
      panel =
        (region === 'all'
          ? document.getElementById(`co-${cat}`)
          : null) ?? document.createElement('div');
      if (!panel.id) {
        panel.className = 'subpanel';
        panel.id = `co-${cat}-${region}`;
        panel.hidden = true;
        const grid = document.createElement('div');
        grid.className = 'grid g2';
        panel.appendChild(grid);
        if (barAnchor) wrap.insertBefore(panel, barAnchor);
        else wrap.appendChild(panel);
      }
      const grid = panel.querySelector<HTMLElement>('.grid');
      if (grid) grids.set(key, grid);
      panels.set(key, panel);
    }
    return panel;
  }
  categories.forEach((cat) => panelFor(cat, 'all'));

  /* Load-more bar: button (always available) + status, the
     empty-combination note, and the IntersectionObserver
     sentinel for scroll loading. */
  const empty = document.createElement('p');
  empty.className = 'newsempty';
  empty.setAttribute('data-collabempty', '');
  empty.hidden = true;
  wrap.appendChild(empty);
  barAnchor = empty;
  const bar = document.createElement('div');
  bar.className = 'listloadmore';
  const status = document.createElement('p');
  status.className = 'listloadstatus';
  status.setAttribute('aria-live', 'polite');
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'offbtn listmorebtn';
  bar.appendChild(moreBtn);
  bar.appendChild(status);
  wrap.appendChild(bar);
  /* The static category-page links (collabCategoryNavHtml) are
     server-rendered after the category panels for crawlers and
     no-JS readers. Dynamic category x region panels insert
     before the load-more bar, which would leave that nav sitting
     between the filter groups and the filtered cards — a second,
     identical-looking category row (Huan, 2026-12-21). Keep it
     as a footer nav below the load-more bar instead. */
  const catNav = view.querySelector('.collabcatnav');
  if (catNav) wrap.appendChild(catNav);

  const states = new Map<string, CollabListState>();
  const stateFor = (key: string): CollabListState => {
    let state = states.get(key);
    if (!state) {
      state = {
        /* The default category's first batch is server-rendered. */
        loadedBatches: key === 'brands-all' ? 1 : 0,
        total: null,
        loading: false,
        error: false,
      };
      states.set(key, state);
    }
    return state;
  };
  const shownCount = (key: string) =>
    grids.get(key)?.querySelectorAll('.collabcard').length ?? 0;
  const hasMore = (key: string) => {
    const state = stateFor(key);
    return state.total != null && shownCount(key) < state.total;
  };

  let activeCat = 'brands';
  let activeRegion = 'all';
  let activeKey = 'brands-all';
  let manifest: CollabManifest | null = null;

  function renderBar(): void {
    const state = stateFor(activeKey);
    const shown = shownCount(activeKey);
    if (state.loading) {
      moreBtn.hidden = false;
      moreBtn.disabled = true;
      moreBtn.textContent = t('ui.loading');
    } else if (state.error) {
      moreBtn.hidden = false;
      moreBtn.disabled = false;
      moreBtn.textContent = t('ui.retry');
    } else if (hasMore(activeKey)) {
      moreBtn.hidden = false;
      moreBtn.disabled = false;
      moreBtn.textContent = t('ui.loadMore');
    } else {
      moreBtn.hidden = true;
      moreBtn.disabled = false;
      moreBtn.textContent = t('ui.loadMore');
    }
    status.textContent = state.error
      ? t('ui.loadError')
      : state.total != null && state.total > 0
        ? t('ui.showingCount', { shown, total: state.total })
        : '';
    empty.textContent = t('ui.noResults');
    empty.hidden = state.total !== 0;
  }

  async function loadNextBatch(key: string): Promise<boolean> {
    const state = stateFor(key);
    const grid = grids.get(key);
    if (!grid || state.loading) return false;
    if (state.total != null && shownCount(key) >= state.total) return true;
    state.loading = true;
    state.error = false;
    if (key === activeKey) renderBar();
    try {
      const [m, allItems] = await Promise.all([
        loadListManifest<CollabManifest>('collab'),
        fetchShard<unknown[][]>(
          `list/collab/${eva.lang}/items.json`,
        ).then((tuples) => tuples.map(decodeCollabItem)),
      ]);
      manifest = m;
      collabLabels = m.labels;
      const positions = m.filters[key] ?? [];
      state.total = positions.length;
      const batchPositions = positions.slice(
        state.loadedBatches * m.batchSize,
        (state.loadedBatches + 1) * m.batchSize,
      );
      state.loadedBatches += 1;
      grid.insertAdjacentHTML(
        'beforeend',
        batchPositions
          .map((pos) => allItems[pos])
          .filter((item): item is CollabShardItem => !!item)
          .map(collabCardClientHtml)
          .join(''),
      );
      wireDynamicCards(grid, 'collab');
      return true;
    } catch {
      state.error = true;
      return false;
    } finally {
      state.loading = false;
      if (key === activeKey) renderBar();
      window.dispatchEvent(
        new CustomEvent('eva:sub', { detail: `co-${activeCat}` }),
      );
      maybeAutoLoad();
    }
  }

  /* Keep loading while the bar stays within reach of the
     viewport (short batches on tall screens); the observer alone
     would not re-fire while the bar remains intersecting. */
  let autoLoadTimer: ReturnType<typeof setTimeout> | null = null;
  function maybeAutoLoad(): void {
    if (autoLoadTimer) return;
    /* Wait for the masonry layout (and lazy images) to settle
       before deciding the bar is still near the viewport;
       checking immediately chains batch after batch while the
       new cards still have no height. */
    autoLoadTimer = setTimeout(() => {
      autoLoadTimer = null;
      const state = stateFor(activeKey);
      if (state.loading || state.error || !hasMore(activeKey)) return;
      const rect = bar.getBoundingClientRect();
      if (rect.top < window.innerHeight + 200) {
        void loadNextBatch(activeKey);
      }
    }, 350);
  }

  /* Shareable state as query parameters, like the news list;
     the default view keeps the plain listing URL. */
  function stateUrl(cat: string, region: string): string {
    if (cat === 'brands' && region === 'all') {
      return localizedPath('/collab/', eva.lang);
    }
    const q = new URLSearchParams({ cat, region });
    return localizedPath('/collab/', eva.lang) + '?' + q.toString();
  }

  function activate(
    cat: string,
    region: string,
    opts: { push?: boolean; replace?: boolean } = {},
  ): void {
    activeCat = cat;
    activeRegion = region;
    activeKey = `${cat}-${region}`;
    panelFor(cat, region);
    panels.forEach((panel, key) => {
      panel.hidden = key !== activeKey;
    });
    categoryBtns.forEach((b) =>
      b.setAttribute(
        'aria-pressed',
        b.getAttribute('data-target') === `co-${cat}` ? 'true' : 'false',
      ),
    );
    regionBtns.forEach((b) =>
      b.setAttribute(
        'aria-pressed',
        b.getAttribute('data-collabregion') === region ? 'true' : 'false',
      ),
    );
    eva.sub = `co-${cat}`;
    const url = stateUrl(cat, region);
    if (opts.push && location.pathname + location.search !== url) {
      history.pushState({ evaCollab: { cat, region } }, '', url);
    } else if (opts.replace) {
      history.replaceState({ evaCollab: { cat, region } }, '', url);
    }
    renderBar();
    if (shownCount(activeKey) === 0) void loadNextBatch(activeKey);
    window.dispatchEvent(
      new CustomEvent('eva:sub', { detail: `co-${cat}` }),
    );
  }

  categoryBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.getAttribute('data-target')!.replace(/^co-/, '');
      /* The generic sub-panel wiring already ran (it is registered
         first) and pushed a #collab/co-<cat> hash entry; replace
         that entry with the combined-filter URL so one click is
         one history entry and the region selection survives. */
      activate(cat, activeRegion, { replace: true });
    });
  });
  regionBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activate(activeCat, btn.getAttribute('data-collabregion')!, {
        push: true,
      });
    });
  });
  moreBtn.addEventListener('click', () => {
    void loadNextBatch(activeKey);
  });

  /* Scroll loading: fetch the next batch as the bar approaches.
     The button remains for keyboard/no-observer readers. */
  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((e) => e.isIntersecting) &&
          hasMore(activeKey) &&
          !stateFor(activeKey).loading &&
          !stateFor(activeKey).error
        ) {
          void loadNextBatch(activeKey);
        }
      },
      { rootMargin: '600px' },
    );
    observer.observe(bar);
    disposers.push(() => observer?.disconnect());
  }

  const onLang = () => renderBar();
  eva.onLangCallbacks.add(onLang);
  disposers.push(() => eva.onLangCallbacks.delete(onLang));

  /* Search jump to a card in a batch that is not loaded yet:
     activate its category unfiltered by region and load batches
     up to it. */
  ensureListCard = async (viewName, searchIdx) => {
    if (viewName !== 'collab') return null;
    const m =
      manifest ??
      (await loadListManifest<CollabManifest>('collab'));
    manifest = m;
    const target = m.jump[String(searchIdx)];
    if (!target) return null;
    const cat = target.key.replace(/-all$/, '');
    activate(cat, 'all', { push: true });
    while (stateFor(target.key).loadedBatches < target.batch) {
      const ok = await loadNextBatch(target.key);
      if (!ok) break;
    }
    return document.querySelector(
      `.collabcard[data-collab-id="${target.id}"]`,
    );
  };
  disposers.push(() => {
    ensureListCard = null;
  });

  /* Initial state: ?cat=&region= query parameters, or the legacy
     hash forms (#collab/co-games, #collab/region-jp — the latter
     meant that region across all categories, i.e. cat=all — and
     #collab/co-games/region-jp). A legacy hash is replaced with
     the query form so back/forward stays in one scheme. */
  function stateFromUrl(): { cat: string; region: string; legacy: boolean } {
    const query = new URLSearchParams(location.search);
    const qCat = query.get('cat');
    const qRegion = query.get('region');
    if (qCat && categories.includes(qCat)) {
      return {
        cat: qCat,
        region: qRegion && regions.includes(qRegion) ? qRegion : 'all',
        legacy: false,
      };
    }
    const parts = location.hash.replace('#', '').split('/');
    if (parts[0] === 'collab') {
      let cat = 'brands';
      let region = 'all';
      let legacy = false;
      for (const part of parts.slice(1)) {
        if (part.startsWith('co-') && categories.includes(part.slice(3))) {
          cat = part.slice(3);
          legacy = true;
        } else if (
          part.startsWith('region-') &&
          regions.includes(part.slice(7))
        ) {
          region = part.slice(7);
          if (!parts.some((x) => x.startsWith('co-'))) cat = 'all';
          legacy = true;
        }
      }
      if (legacy) return { cat, region, legacy };
    }
    return { cat: 'brands', region: 'all', legacy: false };
  }

  const initial = stateFromUrl();
  activate(initial.cat, initial.region, { replace: initial.legacy });

  const onPopState = () => {
    if (!document.getElementById('view-collab')) return;
    const state = stateFromUrl();
    activate(state.cat, state.region, { replace: state.legacy });
  };
  window.addEventListener('popstate', onPopState);
  disposers.push(() => window.removeEventListener('popstate', onPopState));

  void loadListManifest<CollabManifest>('collab')
    .then((m) => {
      manifest = m;
      collabLabels = m.labels;
      for (const [key, positions] of Object.entries(m.filters)) {
        stateFor(key).total = positions.length;
      }
      renderBar();
      /* If the bar is already in view (short first batch), the
         observer may have fired before totals were known. */
      maybeAutoLoad();
    })
    .catch(() => {
      /* Totals stay unknown; the button still loads batches. */
      renderBar();
    });
}
