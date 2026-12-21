import { eva, flash, reducedMotion, t, type JumpTarget } from './eva';
import { fetchDataJson } from './data-base';
import { SPOIL_DT_KEYS, SPOIL_KEYS } from './spoil-keys';
import { wireZoomable, wrapCardCovers, SHARE_TARGET_SELECTOR, ensureShare } from './runtime/cards';
import { initDetailSidebar } from './runtime/sidebar';
import { initCardImageRows } from './runtime/image-rows';
import {
  initSceneFilters,
  resetSceneFilters,
  initRandomScene,
  refreshScenes,
} from './runtime/scenes';

/* Bookmarkable ids, fetched lazily from the data CDN: bundling
   the ~105 KB list shipped it to every page for a badge count.
   Until it lands, counts include not-yet-validated saved ids and
   re-sync when the list arrives. */
let BOOKMARK_IDS: Set<string> | null = null;
let bookmarkIdsPromise: Promise<void> | null = null;
export function ensureBookmarkIds(): Promise<void> {
  bookmarkIdsPromise ??= fetchDataJson<string[]>('bookmarks/ids.json', 'bookmarks')
    .then((ids) => {
      BOOKMARK_IDS = new Set(ids);
      window.dispatchEvent(new CustomEvent('eva:bookmarks'));
    })
    .catch(() => {
      /* Retry on the next need; counts stay unvalidated. */
      bookmarkIdsPromise = null;
    });
  return bookmarkIdsPromise;
}
export function isKnownBookmark(id: string): boolean {
  return BOOKMARK_IDS === null || BOOKMARK_IDS.has(id);
}

import newsMerges from '../data/news-merges.json';

const mergedBookmarks = new Map(Object.entries(newsMerges).map(([id, { target }]) =>
  ['news:' + id, 'news:' + target] as const,
));

export function currentBookmark(id: string): string {
  return mergedBookmarks.get(id) ?? id;
}

export const BM_KEY = 'eva-bookmarks-v1';
export function loadBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(BM_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === 'string').map(currentBookmark))];
  } catch {
    return [];
  }
}

export function bookmarkCount(): number {
  const saved = loadBookmarks();
  if (saved.length) void ensureBookmarkIds();
  return saved.filter(isKnownBookmark).length;
}

function activateSub(targetId: string): void {
  const panel = document.getElementById(targetId);
  if (!panel) return;
  // Legacy hashes, bookmarks and search hits now target visible cards.
  if (panel.matches('.cast-grid > .subpanel')) {
    panel.scrollIntoView({ block: 'center' });
    return;
  }
  if (panel.matches('#eplist > details.ep')) {
    document.querySelector<HTMLButtonElement>('[data-epfilter="all"]')?.click();
    (panel as HTMLDetailsElement).open = true;
    panel.scrollIntoView({ block: 'start' });
    return;
  }
  const btn = document.querySelector('.seg button[data-target="' + targetId + '"]');
  if (!btn) return;
  const group = btn.getAttribute('data-group');
  document
    .querySelectorAll('.seg button[data-group="' + group + '"]')
    .forEach((b) => {
      const on = b === btn;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      const pp = document.getElementById(b.getAttribute('data-target')!);
      if (pp) pp.hidden = !on;
    });
  /* Pages that merge several independent sub-panel groups (e.g.
     people: main cast + supporting cast, both visible at once)
     have no single page-level "current" panel: announcing one
     group's selection would let whichever group ran last claim
     the breadcrumb (it showed the supporting group's default,
     Ritsuko, on the people list). Only a page with exactly one
     sub-panel group announces its selection; multi-group pages
     keep the breadcrumb at view level. */
  const segGroups = new Set<string>();
  document
    .querySelectorAll('.seg button[data-target]')
    .forEach((b) => segGroups.add(b.getAttribute('data-group') || ''));
  if (segGroups.size > 1) return;
  eva.sub = targetId;
  window.dispatchEvent(new CustomEvent('eva:sub', { detail: targetId }));
}

/* ---------------- spoiler marking (original key lists) ---------------- */
function markSpoilers(): void {
  document
    .querySelectorAll(
      'details.chapter .body, #a-endings table, #a-themes .card p, .term > p, #view-manga table',
    )
    .forEach((el) => el.classList.add('spoil'));
  document.querySelectorAll('.person dt').forEach((dt) => {
    const span = dt.querySelector('[data-i18n]');
    if (span && SPOIL_DT_KEYS.has(span.getAttribute('data-i18n')!)) {
      const dd = dt.nextElementSibling;
      if (dd) dd.classList.add('spoil');
    }
  });
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    if (!SPOIL_KEYS.has(el.getAttribute('data-i18n')!)) return;
    const block = el.closest('p,li,figcaption,dd,td');
    (block || el).classList.add('spoil');
  });
}

/* ---------------- jump handling ---------------- */
function handleJump(jump: JumpTarget): void {
  if (jump.sub) activateSub(jump.sub);
  let target: Element | null = null;
  if (jump.searchIdx != null) {
    /* Search-hit buttons carry the same data-search-idx and stay in
       the (hidden) results DOM, ahead of the card: exclude them or
       a same-page jump flashes the hidden button and never scrolls. */
    target = document.querySelector(
      '[data-search-idx="' + jump.searchIdx + '"]:not(.searchhit)',
    );
  } else if (jump.elementId) {
    target = document.getElementById(jump.elementId);
  } else if (jump.sceneIdx != null) {
    target = document.querySelectorAll('#scenegrid .scene')[jump.sceneIdx] ?? null;
  } else if (jump.bookmarkId) {
    const btn = document.querySelector('[data-bmid="' + jump.bookmarkId + '"]');
    target = btn?.closest('.scene, details.ep') ?? null;
  }
  if (jump.resetFilters) {
    if (jump.view === 'scenes') resetSceneFilters();
    if (jump.view === 'episodes') {
      document.querySelectorAll('.seg button[data-epfilter]').forEach((x) => {
        x.setAttribute(
          'aria-pressed',
          x.getAttribute('data-epfilter') === 'all' ? 'true' : 'false',
        );
      });
      document.querySelectorAll('#eplist details.ep').forEach((it) => {
        it.classList.remove('hide');
      });
    }
    if (jump.view === 'publications') {
      document.querySelector<HTMLButtonElement>('[data-bookfilter="all"]')?.click();
    }
    if (jump.view === 'games') {
      document.querySelector<HTMLButtonElement>('[data-gamefilter="all"]')?.click();
    }
    if (jump.view === 'codex') {
      document.querySelectorAll('#codexgrid .cx').forEach((c) => {
        c.classList.remove('hide');
      });
      document.querySelectorAll('.seg button[data-cxfilter]').forEach((x) => {
        x.setAttribute(
          'aria-pressed',
          x.getAttribute('data-cxfilter') === 'all' ? 'true' : 'false',
        );
      });
    }
  }
  if (!target) {
    /* Paginated lists: the card may live on a news page or collab
       batch that has not been loaded yet. Load it, then retry. */
    const ensureListCard = lists?.ensureListCard;
    if (jump.searchIdx != null && ensureListCard) {
      const searchIdx = jump.searchIdx;
      void ensureListCard(jump.view, searchIdx)
        .then((loaded) => {
          if (loaded) handleJump({ ...jump, sub: undefined });
        })
        .catch(() => {});
    }
    return;
  }
  target.classList.remove('hide');
  const det =
    target.tagName === 'DETAILS'
      ? (target as HTMLDetailsElement)
      : target.closest('details');
  if (det && (jump.openDetails || jump.searchIdx != null)) det.open = true;
  const el = target;
  setTimeout(() => {
    el.scrollIntoView({
      block: jump.block ?? 'center',
      behavior: jump.flashClass === 'bm-flash' && !reducedMotion() ? 'smooth' : 'auto',
    });
    flash(el, jump.flashClass ?? 'flash');
  }, 60);
}

/* ---------------- main per-page init ---------------- */
export interface PageRuntimeOptions {
  /** Initial news page from the /news/[page] route, if any. */
  newsPage?: number;
}

/** Blur-backdrop lazy loading: card/gallery figures carry --img
 *  for the letterbox fill, but the CSS background only applies
 *  with .bgon. Add it when a figure nears the viewport so
 *  offscreen card images are not downloaded on initial load
 *  (backgrounds ignore img loading=lazy). Detail covers are
 *  exempt in CSS. Shard-loaded cards are picked up through a
 *  MutationObserver. */
function initBackdropLazy(disposers: (() => void)[]): void {
  const selector =
    'figure[style*="--img"]:not(.detailcover), .galimg[style*="--img"], .stillimg[style*="--img"], .newsgalimg[style*="--img"]';
  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll(selector).forEach((el) => el.classList.add('bgon'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('bgon');
          io.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '400px 0px' },
  );
  const observe = (root: ParentNode) => {
    root.querySelectorAll?.(selector).forEach((el) => {
      if (!el.classList.contains('bgon')) io.observe(el);
    });
  };
  observe(document);
  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      m.addedNodes.forEach((node) => {
        if (node instanceof Element) {
          if (node.matches(selector)) io.observe(node);
          observe(node);
        }
      });
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
  disposers.push(() => {
    io.disconnect();
    mo.disconnect();
  });
}

let lists: typeof import('./lists') | undefined;

export async function initPageRuntime(
  view: string,
  opts: PageRuntimeOptions = {},
): Promise<() => void> {
  const disposers: (() => void)[] = [];
  eva.sub = null;
  eva.activateSub = activateSub;
  eva.handleJump = handleJump;
  disposers.push(() => {
    if (eva.activateSub === activateSub) eva.activateSub = null;
    if (eva.handleJump === handleJump) eva.handleJump = null;
  });

  /* Accessibility: generated content marks filter/sub-panel button
     groups as tablist/tab, but they are toggle buttons (no tabpanels
     or arrow-key tab pattern). Normalise to group + aria-pressed. */
  document.querySelectorAll('[role="tablist"]').forEach((el) => {
    el.setAttribute('role', 'group');
  });
  document.querySelectorAll('[role="tab"]').forEach((el) => {
    el.removeAttribute('role');
    const selected = el.getAttribute('aria-selected');
    if (selected !== null) {
      el.setAttribute('aria-pressed', selected);
      el.removeAttribute('aria-selected');
    }
  });

  /* Sync initial sub-panel visibility with the selected tab, so the
     default filter state always matches what is shown. */
  const seenGroups = new Set<string>();
  document.querySelectorAll('.seg button[data-target]').forEach((b) => {
    const group = b.getAttribute('data-group') || '';
    if (seenGroups.has(group)) return;
    seenGroups.add(group);
    const selected =
      document.querySelector(
        '.seg button[data-group="' + group + '"][aria-pressed="true"]',
      ) || b;
    activateSub(selected.getAttribute('data-target')!);
  });

  /* Sub-panel segment buttons */
  document.querySelectorAll('.seg button[data-target]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = b.getAttribute('data-target')!;
      activateSub(target);
      const viewEl = b.closest('.view');
      if (viewEl) {
        const h = '#' + viewEl.id.replace('view-', '') + '/' + target;
        if (location.hash !== h) history.pushState(null, '', h);
      }
    });
  });

  initBackdropLazy(disposers);

  /* Collaboration list: batched loading per category/region
     (first batch of the default category is server-rendered). */
  if (document.querySelector('#newsGrid, #view-collab [data-group="collab"]')) {
    lists = await import('./lists').catch(() => undefined);
    lists?.initCollabList(disposers);
  }

  /* In-page jumps (official channels list) */
  document.querySelectorAll('.view [data-official-jump]').forEach((b) => {
    b.addEventListener('click', () => {
      const el = document.getElementById(b.getAttribute('data-official-jump')!);
      if (el) {
        el.scrollIntoView({
          behavior: reducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    });
  });

  /* Cross-view goto links inside page content (real anchors;
     plain left clicks keep navigate() semantics, modified
     clicks open the href natively). */
  document.querySelectorAll('.view a[data-goto]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (
        (e as MouseEvent).button !== 0 ||
        (e as MouseEvent).metaKey ||
        (e as MouseEvent).ctrlKey ||
        (e as MouseEvent).shiftKey ||
        (e as MouseEvent).altKey
      )
        return;
      e.preventDefault();
      const cxgo = el.getAttribute('data-cxgo');
      if (cxgo) {
        try {
          sessionStorage.setItem('eva-cxfilter', cxgo);
        } catch {
          /* ignore */
        }
      }
      eva.navigate(el.getAttribute('data-goto')!, el.getAttribute('data-sub'), {});
    });
  });

  /* Filters: episodes / codex / music */
  function wireFilter(
    attr: string,
    itemSel: string,
    matchFn: (it: Element, f: string) => boolean,
  ): void {
    const btns = document.querySelectorAll('.seg button[' + attr + ']');
    btns.forEach((b) => {
      b.addEventListener('click', () => {
        btns.forEach((x) => x.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', 'true');
        const f = b.getAttribute(attr)!;
        document.querySelectorAll(itemSel).forEach((it) => {
          it.classList.toggle('hide', !matchFn(it, f));
        });
      });
    });
  }
  wireFilter('data-epfilter', '#eplist details.ep', (it, f) => f === 'all' || it.getAttribute('data-arc') === f);
  wireFilter('data-cxfilter', '#codexgrid .cx', (it, f) => f === 'all' || it.getAttribute('data-kind') === f);
  wireFilter('data-bookfilter', '.bookgrid .bookcard', (it, filter) =>
    filter === 'all' || it.getAttribute('data-book-kind') === filter,
  );
  wireFilter('data-gamefilter', '.gamegrid .gamecard', (it, filter) =>
    filter === 'all' || (it.getAttribute('data-game-tags') ?? '').split(' ').includes(filter),
  );
  wireFilter('data-mfilter', '#musiclist .track', (it, f) => f === 'all' || it.getAttribute('data-era') === f);

  /* Music discography: category x era x search, plus song filter */
  if (document.getElementById('discsearch')) {
    /* The sticky page head height varies by language and viewport
       (wrapped sub-navigation), so publish its stuck bottom edge
       for the music sub-navigation offset and anchor scroll margin. */
    const pagehead = document.querySelector<HTMLElement>('.pagehead');
    if (pagehead) {
      const publishPagehead = () => {
        const stuckTop = Number.parseFloat(getComputedStyle(pagehead).top) || 0;
        document.documentElement.style.setProperty(
          '--eva-musicnav-top',
          `${Math.round(stuckTop + pagehead.offsetHeight + 5)}px`,
        );
      };
      publishPagehead();
      if ('ResizeObserver' in window) new ResizeObserver(publishPagehead).observe(pagehead);
      window.addEventListener('resize', publishPagehead);
    }
    let discCat = 'all';
    let discEra = 'all';
    const applyDisc = () => {
      const q = (document.getElementById('discsearch') as HTMLInputElement).value
        .trim()
        .toLowerCase();
      let visible = 0;
      document.querySelectorAll<HTMLElement>('.albumcard').forEach((card) => {
        const show =
          (discCat === 'all' || card.getAttribute('data-cat') === discCat) &&
          (discEra === 'all' || card.getAttribute('data-era') === discEra) &&
          (!q || (card.getAttribute('data-discsearch') ?? '').includes(q));
        card.classList.toggle('hide', !show);
        if (show) visible += 1;
      });
      document.querySelectorAll<HTMLElement>('[data-eragrid]').forEach((grid) => {
        const any = grid.querySelector('.albumcard:not(.hide)');
        grid.classList.toggle('hide', !any);
        const head = document.querySelector(
          '[data-erahead="' + grid.getAttribute('data-eragrid') + '"]',
        );
        if (head) head.classList.toggle('hide', !any);
      });
      document.getElementById('discnone')?.classList.toggle('hide', visible > 0);
    };
    const wireDisc = (attr: string, set: (v: string) => void) => {
      const btns = document.querySelectorAll('.seg button[' + attr + ']');
      btns.forEach((b) => {
        b.addEventListener('click', () => {
          btns.forEach((x) => x.setAttribute('aria-pressed', 'false'));
          b.setAttribute('aria-pressed', 'true');
          set(b.getAttribute(attr)!);
          applyDisc();
        });
      });
    };
    wireDisc('data-discfilter', (v) => (discCat = v));
    wireDisc('data-discera', (v) => (discEra = v));
    document.getElementById('discsearch')!.addEventListener('input', applyDisc);
  }
  wireFilter(
    'data-songfilter',
    '.songtable tbody tr',
    (it, f) => f === 'all' || it.getAttribute('data-songcat') === f,
  );

  /* Pending codex filter from a data-cxgo goto on another page */
  if (view === 'codex') {
    try {
      const cxgo = sessionStorage.getItem('eva-cxfilter');
      if (cxgo) {
        sessionStorage.removeItem('eva-cxfilter');
        const fb = document.querySelector<HTMLElement>(
          '.seg button[data-cxfilter="' + cxgo + '"]',
        );
        if (fb) fb.click();
      }
    } catch {
      /* ignore */
    }
  }

  initSceneFilters();

  /* Copy line / playlist buttons */
  document.querySelectorAll('button[data-copy]').forEach((b) => {
    b.addEventListener('click', () => {
      const text = b.getAttribute('data-copy')!;
      const orig = b.innerHTML;
      const done = () => {
        b.textContent = t('ui.copied');
        setTimeout(() => {
          b.innerHTML = orig;
        }, 1600);
      };
      const fallback = () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          done();
        } catch {
          b.textContent = t('ui.copyFail');
        }
        document.body.removeChild(ta);
      };
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else fallback();
    });
  });

  /* Chapter / episode accordions: one open per group */
  document.querySelectorAll('details.chapter, details.ep').forEach((d) => {
    d.addEventListener('toggle', () => {
      const det = d as HTMLDetailsElement;
      if (!det.open) return;
      const scope = det.closest('.subpanel') || det.closest('#eplist');
      if (!scope) return;
      scope.querySelectorAll('details').forEach((o) => {
        if (o !== det) o.open = false;
      });
      /* Closing the previously open chapter above shifts the
         page, making the new chapter look like it expands
         upward. Anchor reading at the clicked title so the
         content opens downward from it. */
      requestAnimationFrame(() => {
        const y = det.getBoundingClientRect().top + window.scrollY - 84;
        if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: 'auto' });
      });
    });
  });

  /* Spoiler marking + click-to-reveal while hidden */
  markSpoilers();
  const onSpoilClick = (e: Event) => {
    if (!document.body.classList.contains('hide-spoil')) return;
    const target = e.target as Element;
    const s = target.closest?.('.spoil:not(.revealed)');
    if (s) {
      s.classList.add('revealed');
      e.preventDefault();
      e.stopPropagation();
    }
  };
  document.addEventListener('click', onSpoilClick, true);
  disposers.push(() => document.removeEventListener('click', onSpoilClick, true));
  /* Keyboard spoiler reveal: blurred blocks without interactive
     descendants become focusable buttons (Enter/Space reveals). */
  document.querySelectorAll<HTMLElement>('.spoil').forEach((el) => {
    if (el.querySelector('a, button, summary, input, select, textarea')) return;
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', t('ui.spoilerReveal'));
  });
  const onSpoilKey = (e: KeyboardEvent) => {
    if (!document.body.classList.contains('hide-spoil')) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target as Element;
    const s = target.closest?.('.spoil:not(.revealed)');
    if (s && target === s) {
      s.classList.add('revealed');
      s.removeAttribute('aria-label');
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onSpoilKey, true);
  disposers.push(() => document.removeEventListener('keydown', onSpoilKey, true));

  /* Card covers link to detail pages; then zoomable images
     (click handling lives in the shell lightbox). Sidebar
     thumbnails are links, not zoom targets. */
  wrapCardCovers(document);
  document
    .querySelectorAll<HTMLImageElement>('.view img:not(.sidethumbimg)')
    .forEach((img) => wireZoomable(img));

  /* Detail-page sidebar: latest blocks in date order, random
     blocks shuffle per visit. */
  initDetailSidebar(disposers);

  /* Load the relationship graph and quiz only on pages that use them. */
  let lazyDisposed = false;
  disposers.push(() => {
    lazyDisposed = true;
  });
  if (document.getElementById('relgraph')) {
    void import('./graph').then((m) => {
      if (!lazyDisposed) disposers.push(m.initGraph());
    });
  }
  if (document.getElementById('quizbody')) {
    void import('./quiz').then((m) => {
      if (!lazyDisposed) disposers.push(m.initQuiz());
    });
  }
  /* Share (lazy chunk, only where shareable cards exist), then
     bookmarks (buttons on people/scenes/episodes/news/collab,
     list and export/import on bookmarks), then ordered masonry
     for collab/impact grids — in that order so bookmark/share
     footer rows are included in card heights. */
  const initShareBookmarksMasonry = async () => {
    if (lazyDisposed) return;
    if (document.querySelector('#bmList, #eplist, #scenegrid, #view-people, .newscard, .collabcard, .detailcard .scene')) {
      await import('./bookmarks').then((m) => {
        if (!lazyDisposed) m.initBookmarks(disposers);
      }).catch(() => {});
    }
    if (
      document.querySelector(
        '#view-collab .grid.g2, #view-impact .subpanel .grid.g2',
      )
    ) {
      void import('./masonry').then((m) => {
        if (!lazyDisposed) disposers.push(m.initOrderedMasonry());
      });
    }
  };
  if (view === 'about' || document.querySelector(SHARE_TARGET_SELECTOR)) {
    void ensureShare()
      .then((m) => {
        if (!lazyDisposed) m.initShare(view);
      })
      .catch(() => {})
      .finally(initShareBookmarksMasonry);
  } else {
    initShareBookmarksMasonry();
  }

  initRandomScene(disposers);

  /* News list: static pagination + shard-loaded filtered views. */
  lists?.initNewsList(disposers, opts.newsPage);
  initCardImageRows(disposers);

  /* Pilgrimage map: MapLibre GL JS 6.x from npm, code-split and
     loaded only on this view (lib/pilgrimage-map.ts); it wires the
     legend rows and mounts the interactive map, keeping the static
     image + legend list as fallback. */
  if (view === 'pilgrimage') {
    let disposeMap: (() => void) | null = null;
    let cancelled = false;
    const jumpToCard = (row: HTMLElement) => {
      const seg = row.getAttribute('data-pil-seg');
      const card = document.getElementById(
        row.getAttribute('data-pil-card') || '',
      );
      if (seg) activateSub(seg);
      if (card) {
        setTimeout(() => {
          card.scrollIntoView({ block: 'center' });
          card.classList.remove('bm-flash');
          void card.offsetWidth;
          card.classList.add('bm-flash');
          setTimeout(() => card.classList.remove('bm-flash'), 1800);
        }, 60);
      }
    };
    import('./pilgrimage-map')
      .then((mod) => {
        if (cancelled) return;
        disposeMap = mod.mountPilgrimageMap(jumpToCard);
      })
      .catch(() => {
        /* static image + legend list remain as fallback */
      });
    disposers.push(() => {
      cancelled = true;
      disposeMap?.();
    });
  }

  /* Language-change refresh for dynamic regions on this page */
  const onLang = () => {
    refreshScenes();
    const spoilTag = document.getElementById('spoilTag');
    if (spoilTag) {
      spoilTag.textContent = eva.showSpoilers
        ? t('ui.spoilerAll')
        : t('ui.spoilerHidden');
    }

    lists?.applyNewsFilter();
  };
  eva.onLangCallbacks.add(onLang);
  disposers.push(() => eva.onLangCallbacks.delete(onLang));

  return () => {
    disposers.forEach((d) => {
      try {
        d();
      } catch {
        /* ignore */
      }
    });
  };
}
