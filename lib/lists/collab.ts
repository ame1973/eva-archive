import { esc, escHtml, eva, t } from '../eva';
import { localizedPath } from '../locale';
import { extArrowHtml } from '../icons';
import { IMG_SIZES, responsiveAttrs, thumbAttrs, thumbUrl } from '../cdn-image';
import { wireDynamicCards } from '../runtime/cards';
import {
  type CollabManifest,
  type CollabShardItem,
  decodeCollabItem,
  fetchShard,
  loadListManifest,
} from './shards';
import { dateLineClientHtml } from './dates';
import { registerListJump } from './jump';

let collabLabels: CollabManifest['labels'] | null = null;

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
            `<figure style="--img:url('${escHtml(thumbUrl(im.src))}')"><img ${
              shown.length > 1
                ? thumbAttrs(im.src)
                : responsiveAttrs(im.src, IMG_SIZES.cardSingle, im.size?.[0])
            }${im.size ? ` width="${im.size[0]}" height="${im.size[1]}"` : ''} alt="${escHtml(im.alt)}" loading="lazy" decoding="async">${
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
    `<div class="card trivia impactcard collabcard" data-collab-id="${escHtml(item.id)}" data-region="${escHtml(item.regions.join(' '))}" data-share-excerpt="${escHtml(item.short.replace(/<[^>]+>/g, ''))}"${
      item.searchIdx != null ? ` data-search-idx="${item.searchIdx}"` : ''
    }>` +
    `<h2 class="minor cardheading"><a class="cardtitlelink" href="${escHtml(localizedPath(`/collab/${item.slug}/`, eva.lang))}"><span data-i18n="im.${escHtml(item.id)}.t">${extArrowHtml(item.title)}</span>${
      item.unconfirmed
        ? ` <span class="klabel"><span>${esc(collabLabels?.unconf ?? '')}</span></span>`
        : ''
    }</a></h2>` +
    imgHtml +
    `<p class="regionline">${regionTags}</p>` +
    dateLineClientHtml(item, collabLabels?.date) +
    `<p class="orgline"><span class="klabel"><span>${esc(collabLabels?.org ?? '')}</span></span> <span data-i18n="im.${escHtml(item.id)}.o">${item.org}</span></p>` +    `<p class="shortdesc"><span data-i18n="im.${escHtml(item.id)}.s">${extArrowHtml(item.short)}</span></p>` +    '</div>'
  );
}

export function initCollabList(disposers: (() => void)[]): void {
  const view = document.getElementById('view-collab');
  /* Detail pages share the section id (view-collab) but are not
     the list: without this guard the list waterfall built its
     panels/load-more bar on detail pages and appended collab
     cards on scroll (Huan, 2026-12-20). */
  if (!view || view.classList.contains('detailview')) return;
  if (!view.querySelector('.seg a[data-group="collab"][data-target]'))
    return;
  const wrap = view.querySelector('.wrap') ?? view;
  const categoryBtns = Array.from(
    view.querySelectorAll<HTMLElement>(
      '.seg a[data-group="collab"][data-target]',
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
     category panels (the default view's first batch is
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

  const states = new Map<string, CollabListState>();
  const stateFor = (key: string): CollabListState => {
    let state = states.get(key);
    if (!state) {
      state = {
        /* The default all-categories first batch is server-rendered. */
        loadedBatches: key === 'all-all' ? 1 : 0,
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

  let activeCat = 'all';
  let activeRegion = 'all';
  let activeKey = 'all-all';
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
    if (cat === 'all' && region === 'all') {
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
    btn.addEventListener('click', (event) => {
      /* Category controls are real links to the static category
         pages; intercept only a plain primary click for instant
         filtering (keeping the region). Modified/middle clicks
         open the static page as a normal link. */
      const e = event as MouseEvent;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      e.preventDefault();
      const cat = btn.getAttribute('data-target')!.replace(/^co-/, '');
      activate(cat, activeRegion, { push: true });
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
  registerListJump(disposers, async (viewName, searchIdx) => {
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
      const region =
        qRegion && regions.includes(qRegion) ? qRegion : 'all';
      return {
        cat: qCat,
        region,
        /* The default view lives at the clean URL; rewrite the
           old explicit ?cat=all&region=all form. */
        legacy: qCat === 'all' && region === 'all',
      };
    }
    const parts = location.hash.replace('#', '').split('/');
    if (parts[0] === 'collab') {
      let cat = 'all';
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
    return { cat: 'all', region: 'all', legacy: false };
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
