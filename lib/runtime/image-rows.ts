/* Card image areas have no fixed frame (Huan, 2026-12-18):
   each cover shows at its natural ratio, and cards in the same
   row share the tallest image's height (capped by the grid's
   --newsimgcap / --cardimgcap in base.css), the shorter image
   centred over its blurred backdrop. Pure CSS cannot equalise
   the figure row across cards with different text lengths, so
   this measures the natural ratio (width/height attributes,
   present before the lazy image loads — no layout jump) and
   sets figure heights per row. Runs on init, after shard
   renders, after filter/tab clicks, and on resize; without JS
   the figures keep natural capped heights. People cards are
   one per row (sticky image column), so they need no sync. */
const CARD_IMAGE_GRIDS: {
  grid: string;
  card: string;
  fig: string;
  capVar: string;
  fallbackCap: number;
}[] = [
  {
    grid: '.newsgrid',
    card: ':scope > .newscard:not([hidden])',
    fig: 'figure.cardimg:not(.detailcover)',
    capVar: '--newsimgcap',
    fallbackCap: 520,
  },
  {
    grid: '.scenes',
    card: ':scope > .scene',
    fig: 'figure.coverimg',
    capVar: '--cardimgcap',
    fallbackCap: 340,
  },
  {
    /* News/collab detail gallery: same row-equal blurred
       letterbox as cards (Huan, 2026-12-21). */
    grid: '.newsgallery',
    card: ':scope > figure',
    fig: ':scope > span',
    capVar: '--newsgalcap',
    fallbackCap: 340,
  },
  {
    grid: '.staffgrid',
    card: ':scope > .staff',
    fig: 'figure.coverimg',
    capVar: '--cardimgcap',
    fallbackCap: 340,
  },
];

export function syncCardImageRows(): void {
  for (const cfg of CARD_IMAGE_GRIDS) {
    document.querySelectorAll<HTMLElement>(cfg.grid).forEach((grid) => {
      const cap =
        parseFloat(getComputedStyle(grid).getPropertyValue(cfg.capVar)) ||
        cfg.fallbackCap;
      const entries: { fig: HTMLElement; h: number; top: number }[] = [];
      const found: { card: HTMLElement; fig: HTMLElement; img: HTMLImageElement }[] =
        [];
      grid.querySelectorAll<HTMLElement>(cfg.card).forEach((card) => {
        if (card.hidden || card.offsetParent === null) return;
        const fig = card.querySelector<HTMLElement>(cfg.fig);
        const img = fig?.querySelector('img');
        if (!fig || !img) return;
        fig.style.height = '';
        found.push({ card, fig, img });
      });
      /* Measure only after every figure is reset, so row tops are
         stable while grouping. */
      for (const { card, fig, img } of found) {
        const aw = Number(img.getAttribute('width'));
        const ah = Number(img.getAttribute('height'));
        const ratio =
          aw && ah
            ? ah / aw
            : img.naturalWidth
              ? img.naturalHeight / img.naturalWidth
              : 0;
        if (!ratio) {
          if (!img.complete && !img.dataset.rowsync) {
            img.dataset.rowsync = '1';
            img.addEventListener('load', () => syncCardImageRows(), {
              once: true,
            });
          }
          continue;
        }
        if (!fig.clientWidth) continue;
        entries.push({
          fig,
          /* +3 for the figure's accent border-bottom, so the
             image itself keeps its natural height (full-bleed
             width) inside the equalised area. */
          h: Math.min(fig.clientWidth * ratio + 3, cap),
          top: card.offsetTop,
        });
      }
      const rows = new Map<number, number>();
      for (const e of entries) {
        const key = Math.round(e.top);
        rows.set(key, Math.max(rows.get(key) ?? 0, e.h));
      }
      for (const e of entries) {
        const rowH = rows.get(Math.round(e.top)) ?? e.h;
        if (rowH > 0) e.fig.style.height = `${Math.round(rowH)}px`;
      }
    });
  }
}

export function initCardImageRows(disposers: (() => void)[]): void {
  if (
    !document.querySelector(
      CARD_IMAGE_GRIDS.map((c) => c.grid).join(','),
    )
  )
    return;
  syncCardImageRows();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(syncCardImageRows, 120);
  };
  /* Filter/tab clicks (scenes, codex) regroup rows. */
  const onClick = (e: Event) => {
    if ((e.target as Element).closest?.('.seg button')) schedule();
  };
  window.addEventListener('resize', schedule);
  document.addEventListener('click', onClick);
  disposers.push(() => {
    window.removeEventListener('resize', schedule);
    document.removeEventListener('click', onClick);
    clearTimeout(timer);
  });
}
