/**
 * Ordered masonry for the collab / impact card grids.
 *
 * Cards are chronological, so packing must never scramble reading
 * order. CSS columns fill down one column before the next, and a
 * plain row grid stretches short cards to the row height, leaving
 * blank space inside them. Instead each card is placed, in DOM
 * order, into whichever of the two columns is currently shorter
 * (ties go to the left column).
 *
 * That keeps order unambiguous: a card's top is the smaller column
 * bottom, and the smaller column bottom never decreases as cards
 * are placed, so card tops are non-decreasing in chronological
 * order — sorting by top, then left, reproduces the DOM order
 * exactly. At the same time every card keeps its natural height
 * and stacks tightly under the previous card in its column, so
 * there is no blank inside cards and no large gap between them.
 *
 * Without JS (or on mobile, single column) the CSS grid fallback
 * in features.css applies: natural heights, chronological order.
 */
import { eva } from './eva';

const GRID_SELECTOR =
  '#view-collab .grid.g2, #view-impact .subpanel .grid.g2';
const GAP = 14;
const MOBILE = '(max-width: 760px)';

interface GridState {
  grid: HTMLElement;
  cards: HTMLElement[];
  /** Last measured card heights, to ignore no-op resize reports. */
  heights: number[];
  width: number;
}

export function initOrderedMasonry(): () => void {
  const grids: GridState[] = [];
  function scanGrids(): void {
    document
      .querySelectorAll<HTMLElement>(GRID_SELECTOR)
      .forEach((grid) => {
        const cards = Array.from(grid.children).filter(
          (el): el is HTMLElement => el instanceof HTMLElement,
        );
        const existing = grids.find((g) => g.grid === grid);
        if (existing) {
          existing.cards = cards;
        } else {
          grids.push({ grid, cards, heights: [], width: 0 });
        }
      });
  }
  scanGrids();
  if (!grids.length && !document.getElementById('view-collab')) {
    return () => {};
  }

  let raf = 0;
  let disposed = false;

  function clearGrid(state: GridState): void {
    state.grid.classList.remove('masonry-on');
    state.grid.style.height = '';
    state.cards.forEach((card) => {
      card.style.left = '';
      card.style.top = '';
      card.style.width = '';
    });
    state.heights = [];
    state.width = 0;
  }

  function layoutGrid(state: GridState): void {
    const { grid, cards } = state;
    /* Hidden sub-panel (inactive tab): no measurable size. Leave it;
       the eva:sub handler re-runs layout when the tab is shown. */
    if (!grid.clientWidth || grid.offsetParent === null) return;
    if (window.matchMedia(MOBILE).matches) {
      if (grid.classList.contains('masonry-on')) clearGrid(state);
      return;
    }
    const width = grid.clientWidth;
    const colWidth = (width - GAP) / 2;

    grid.classList.add('masonry-on');
    /* Fix every card to the column width first, then measure all
       natural heights in one pass before placing anything. */
    cards.forEach((card) => {
      card.style.width = colWidth + 'px';
    });
    const heights = cards.map((card) => card.offsetHeight);
    state.heights = heights;
    state.width = width;

    const bottoms = [0, 0];
    let prevTop = 0;
    cards.forEach((card, i) => {
      /* Region-filtered-out cards take no space. */
      if (card.classList.contains('hide')) return;
      /* Shorter column wins; a tie goes left so equal tops still
         read left-to-right. The max() is a belt-and-braces guard:
         shortest-column placement already yields non-decreasing
         tops, but never let a later card start above an earlier
         one even if heights change mid-layout. */
      const col = bottoms[1] < bottoms[0] ? 1 : 0;
      const top = Math.max(bottoms[col], prevTop);
      card.style.left = (col === 0 ? 0 : colWidth + GAP) + 'px';
      card.style.top = top + 'px';
      bottoms[col] = top + heights[i] + GAP;
      prevTop = top;
    });
    grid.style.height = Math.max(bottoms[0], bottoms[1]) - GAP + 'px';
  }

  function layoutAll(): void {
    raf = 0;
    if (disposed) return;
    grids.forEach(layoutGrid);
  }

  function schedule(): void {
    if (disposed || raf) return;
    raf = requestAnimationFrame(layoutAll);
  }

  /* Card height changes (late-loading images, font swap, language
     or font-size change) and container width changes re-pack.
     Position-only changes do not alter card size, and unchanged
     sizes are filtered out, so this cannot loop. */
  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver((entries) => {
          for (const entry of entries) {
            const state = grids.find(
              (g) => g.grid === entry.target || g.cards.includes(entry.target as HTMLElement),
            );
            if (!state) continue;
            if (entry.target === state.grid) {
              if (Math.abs(entry.contentRect.width - state.width) > 0.5) {
                schedule();
                return;
              }
            } else {
              const i = state.cards.indexOf(entry.target as HTMLElement);
              const h =
                entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
              if (
                i >= 0 &&
                state.heights.length &&
                Math.abs(h - state.heights[i]) > 0.5
              ) {
                schedule();
                return;
              }
            }
          }
        })
      : null;
  grids.forEach((state) => {
    ro?.observe(state.grid);
    state.cards.forEach((card) => ro?.observe(card));
  });

  const onResize = () => schedule();
  const onSub = () => schedule();
  /* Batched list loading appends cards (and region grids) after
     init: rescan, observe the new cards, then re-pack. */
  const onCardsChanged = () => {
    scanGrids();
    grids.forEach((state) => {
      ro?.observe(state.grid);
      state.cards.forEach((card) => ro?.observe(card));
    });
    schedule();
  };
  /* Language switch reflows card text; callbacks run after the new
     language is applied to the document. */
  const onLang = () => schedule();
  /* Images inside cards may finish loading after first layout. */
  const onLoad = (e: Event) => {
    if (e.target instanceof HTMLImageElement) schedule();
  };
  /* Font-size toggle flips data-font on <html> with no event. */
  const mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-font'],
  });

  window.addEventListener('resize', onResize);
  window.addEventListener('eva:sub', onSub);
  window.addEventListener('eva:cards-changed', onCardsChanged);
  document.addEventListener('load', onLoad, true);
  eva.onLangCallbacks.add(onLang);
  if (document.fonts?.ready) document.fonts.ready.then(schedule).catch(() => {});

  layoutAll();

  return () => {
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    ro?.disconnect();
    mo.disconnect();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('eva:sub', onSub);
    window.removeEventListener('eva:cards-changed', onCardsChanged);
    document.removeEventListener('load', onLoad, true);
    eva.onLangCallbacks.delete(onLang);
    grids.forEach(clearGrid);
  };
}
