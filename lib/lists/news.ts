import { NEWS_CATEGORIES, NEWS_LABELS, REGIONS } from '../config';
import { esc, escHtml, eva, t } from '../eva';
import { localizedPath } from '../locale';
import { extArrowHtml } from '../icons';
import { IMG_SIZES, responsiveAttrs, thumbUrl } from '../cdn-image';
import { wireDynamicCards } from '../runtime/cards';
import { syncCardImageRows } from '../runtime/image-rows';
import {
  type NewsManifest,
  type NewsShardItem,
  decodeNewsItem,
  fetchShard,
  loadListManifest,
} from './shards';
import { dateLineClientHtml } from './dates';
import { registerListJump } from './jump';

let newsCat = 'all';
let newsRegion = 'all';
/* Third filter dimension; 'all' = unrestricted. A year on its
   own is not a filtered state — it jumps to the static listing
   page where that year starts (see initNewsList). */
let newsYear = 'all';
let newsPage = 1;

let newsLabels: NewsManifest['labels'] | null = null;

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
  /* Year row: always visible, two modes with different wording
     (matching the server render in lib/news.ts). Unfiltered it
     is jump navigation: summary is the jump label alone, no
     chip is marked current, and the first chip reads Latest.
     Filtered (category or region selected) year is the third
     filter dimension: summary names the filter plus the
     selected year (or All years), the selected chip is marked
     current, the first chip reads All years, and years with no
     records under the current category x region are dimmed.
     Synced from the mode on every render, so switching modes
     in either direction relabels the row. */
  document.querySelectorAll<HTMLElement>('[data-newsyears]').forEach((nav) => {
    nav.hidden = false;
    const filtered = newsFiltered();
    const links = [...nav.querySelectorAll<HTMLAnchorElement>('[data-year]')];
    const basePositions =
      filtered && newsManifest
        ? (newsManifest.filters[`${newsCat}-${newsRegion}`] ?? [])
        : null;
    links.forEach((a) => {
      const year = a.dataset.year!;
      const current = filtered && year === newsYear;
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
    const modeLabel = t(filtered ? 'nw.yearFilter' : 'nw.yearJump');
    const labelEl = nav.querySelector('[data-yearlabel]');
    if (labelEl) labelEl.textContent = modeLabel;
    nav
      .querySelector('.newsyearlinks')
      ?.setAttribute('aria-label', modeLabel);
    const allLabelEl = nav.querySelector('[data-yearalllabel]');
    if (allLabelEl) {
      allLabelEl.textContent = t(filtered ? 'nw.yearAll' : 'nw.yearLatest');
    }
    /* The selected-year suffix exists only in filter mode; in
       jump mode the summary carries no value at all. */
    const summary = nav.querySelector('summary');
    let currentEl = nav.querySelector('[data-yearcurrent]');
    if (filtered && summary) {
      if (!currentEl) {
        currentEl = document.createElement('span');
        currentEl.setAttribute('data-yearcurrent', '');
        summary.append(currentEl);
      }
      currentEl.textContent = ` · ${
        newsYear === 'all' ? t('nw.yearAll') : newsYear
      }`;
    } else if (currentEl) {
      currentEl.remove();
    }
  });
  document.querySelectorAll('[data-newspageinfo]').forEach((el) => {
    el.textContent = t('nw.pageInfo', { page, pages, total: newsTotal });
  });
  const totalEl = document.getElementById('newsTotal');
  if (totalEl) totalEl.textContent = String(newsTotal);
  const headEl = document.querySelector('.newshead [data-i18n="nw.listHead"]');
  if (headEl) {
    headEl.textContent =
      newsCat === 'all' ? t('nw.listHead') : t(NEWS_LABELS[newsCat] ?? 'nw.listHead');
  }
  const empty = document.querySelector<HTMLElement>('[data-newsempty]');
  if (empty) empty.hidden = newsTotal > 0;
}

/* Client twin of newsCardHtml in lib/news.ts (same classes and
 * data-i18n keys, so share/bookmark/search-jump keep working). */
function newsCardClientHtml(item: NewsShardItem): string {
  const parts: string[] = [
    `<article class="card newscard" data-news-id="${escHtml(item.id)}" data-newscat="${escHtml(item.cat)}" data-region="${escHtml(item.regions.join(' '))}"${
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
      `<figure class="cardimg" style="--img:url('${escHtml(thumbUrl(item.image))}')"><a class="cardimglink" href="${escHtml(localizedPath(`/news/${item.slug}/`, eva.lang))}"><img ${responsiveAttrs(item.image, IMG_SIZES.newsCard, item.imageSize?.[0])}${dimAttrs} alt="${escHtml(item.title.replace(/<[^>]+>/g, ''))}" data-i18n-alt="nw.r.${escHtml(item.id)}.t" loading="lazy" decoding="async"></a></figure>`,
    );
  } else {
    /* No source image: brand OG card in the current language as
       the cover, mirroring the server card in lib/news.ts. */
    const og = `/assets/images/og-${eva.lang}.png`;
    parts.push(
      `<figure class="cardimg" data-og-fallback="1" style="--img:url('${og}')"><a class="cardimglink" href="${escHtml(localizedPath(`/news/${item.slug}/`, eva.lang))}"><img src="${og}" width="1200" height="630" data-og-fallback="1" alt="${escHtml(item.title.replace(/<[^>]+>/g, ''))}" loading="lazy" decoding="async"></a></figure>`,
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
    `<h3><a class="cardtitlelink" href="${escHtml(localizedPath(`/news/${item.slug}/`, eva.lang))}"><span data-i18n="nw.r.${escHtml(item.id)}.t">${extArrowHtml(item.title)}</span></a></h3>`,
  );
  parts.push(
    `<p class="newsbody"><span data-i18n="nw.r.${escHtml(item.id)}.short">${extArrowHtml(item.short)}</span></p>`,
  );
  if (item.points.length) {
    parts.push(
      '<ul class="newspts">' +
        item.points
          .map(
            (point, i) =>
              `<li><span data-i18n="nw.r.${escHtml(item.id)}.p${i + 1}">${extArrowHtml(point)}</span></li>`,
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
  const years = document.querySelector<HTMLElement>('[data-newsyears]');
  if (ssrPage === 1 && years) {
    void import('./calendar').then(({ initCalendar }) => {
      if (years.isConnected) initCalendar(years);
    });
  }
  newsPages = Number(grid.getAttribute('data-news-pages')) || 1;
  newsTotal = Number(grid.getAttribute('data-news-total')) || 0;

  /* Filtered state arrives as query parameters on the listing. */
  const validCat = (value: string | null) =>
    value != null &&
    NEWS_CATEGORIES.includes(value);
  const validRegion = (value: string | null) =>
    value != null &&
    REGIONS.includes(value);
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
  registerListJump(disposers, async (view, searchIdx) => {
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
