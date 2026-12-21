/**
 * Per-page runtime — port of the original js/app.js (view switching
 * aside), js/meta-bookmarks.js (bookmarks) and the news filter/pager
 * half of js/news-report.js. Each route renders one view's markup
 * verbatim (content/pages/*.ts); this module wires the same
 * interactions the original wired after loading all partials, guarded
 * by element presence. Cross-page state that the original kept in the
 * single-page app (scene/news filters, random-scene bag, quiz, graph
 * selection) lives in module state so it survives route changes.
 */
import {
  esc,
  eva,
  flash,
  reducedMotion,
  requestJump,
  t,
  type JumpTarget,
} from './eva';
import { langIndex } from './i18n';
import { localizedPath } from './locale';
import { extArrowHtml } from './icons';
/* Share and masonry are lazy chunks: pages without shareable
   cards / masonry grids never download them. */
let sharePromise: Promise<typeof import('./share')> | null = null;
function ensureShare(): Promise<typeof import('./share')> {
  sharePromise ??= import('./share');
  return sharePromise;
}
const SHARE_TARGET_SELECTOR =
  '.newscard, #codexgrid .cx, .detailcard .cx, .detailcard .gamecard, .impactcard, ' +
  '.detailcard [data-music-id], #scenegrid .scene, .detailcard .scene, #view-people .subpanel';
import { fetchData, fetchDataJson } from './data-base';
import { SPOIL_DT_KEYS, SPOIL_KEYS } from './spoil-keys';
import { IMG_SIZES, responsiveAttrs, thumbUrl } from './cdn-image';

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

interface SceneCard {
  spoiler: boolean;
  img: string | null;
  alt: (string | null)[];
  src: string[];
  quote: string[];
  zh: string[];
  ctx: (string | null)[];
  copy: string[];
}
let SCENES: SceneCard[] = [];
let scenesPromise: Promise<void> | null = null;
function ensureScenes(): Promise<void> {
  scenesPromise ??= import('../data/scenes.json').then((m) => {
    SCENES = m.default as unknown as SceneCard[];
  });
  return scenesPromise;
}

/* ---------------- module state (survives route changes) ---------------- */
let scenePerson = 'all';
let sceneArc = 'all';
let lastRandom = -1;
let randomBusy = false;
let sceneBag: number[] = [];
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

function applySceneFilter(): void {
  let n = 0;
  document.querySelectorAll('#scenegrid .scene').forEach((card) => {
    const okP =
      scenePerson === 'all' ||
      (card.getAttribute('data-person') || '').split(' ').includes(scenePerson);
    const okA = sceneArc === 'all' || card.getAttribute('data-arc') === sceneArc;
    card.classList.toggle('hide', !(okP && okA));
    if (okP && okA) n++;
  });
  const c = document.getElementById('scenecount');
  if (c) c.textContent = n === 0 ? t('ui.sceneNone') : t('ui.sceneCount', { n });
}

function resetSceneFilters(): void {
  scenePerson = 'all';
  sceneArc = 'all';
  document.querySelectorAll('.seg button[data-personfilter]').forEach((x) => {
    x.setAttribute(
      'aria-pressed',
      x.getAttribute('data-personfilter') === 'all' ? 'true' : 'false',
    );
  });
  document.querySelectorAll('.seg button[data-arcfilter]').forEach((x) => {
    x.setAttribute(
      'aria-pressed',
      x.getAttribute('data-arcfilter') === 'all' ? 'true' : 'false',
    );
  });
  applySceneFilter();
}

/* ---------------- random scene (shuffle bag) ---------------- */
function refillBag(): void {
  sceneBag = SCENES.map((_, i) => i);
  for (let i = sceneBag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [sceneBag[i], sceneBag[j]] = [sceneBag[j], sceneBag[i]];
  }
  if (sceneBag.length > 1 && sceneBag[sceneBag.length - 1] === lastRandom) {
    const k = Math.floor(Math.random() * (sceneBag.length - 1));
    const last = sceneBag.length - 1;
    [sceneBag[last], sceneBag[k]] = [sceneBag[k], sceneBag[last]];
  }
}

function pickRandom(): number {
  if (!SCENES.length) return 0;
  if (SCENES.length === 1) {
    lastRandom = 0;
    return 0;
  }
  if (!sceneBag.length) refillBag();
  const i = sceneBag.pop()!;
  lastRandom = i;
  return i;
}

function wireZoomable(img: HTMLImageElement | null): void {
  if (!img || img.dataset.zoomWired) return;
  /* The home hero is a background cover and sidebar thumbnails
     are links: neither is a zoom target, so neither becomes a
     focusable button. News / collab / impact list-card images
     are not zoom targets either (Huan, 2026-12-17): zoom lives
     in the detail-page gallery, whose first image is the
     cover. Other sections keep zoom; their card covers link
     to the detail page (wrapCardCovers) and are excluded as
     links. Keep in sync with lbExcluded in the shell lightbox
     (src/scripts/client.ts). */
  if (img.closest('.hero, .detailside, #bmList, a[href]')) return;
  if (
    !img.closest('.detailcard') &&
    img.closest('.newscard, .collabcard, .impactcard')
  )
    return;
  img.dataset.zoomWired = '1';
  img.setAttribute('tabindex', '0');
  img.setAttribute('role', 'button');
  img.setAttribute(
    'aria-label',
    t('ui.zoomAlt', { alt: img.getAttribute('alt') || t('ui.still') }),
  );
}

/* Card cover = first image of a card that has a detail page:
   clicking it goes to the detail page, like the title link
   (Huan, 2026-12-17), in every section. Collab / impact list
   cards link every shown image (at most two, "+N" badge
   included) since none of them opens a lightbox (Huan,
   2026-12-18); other sections' remaining card images keep
   their section behaviour (lightbox). Detail pages
   themselves are untouched: there the cover opens the
   gallery lightbox. */
function wrapCardCovers(scope: ParentNode): void {
  scope
    .querySelectorAll<HTMLElement>(
      '.collabcard, .impactcard, .cx, .scene, .person',
    )
    .forEach((card) => {
      if (card.closest('.detailcard')) return;
      const link = card.querySelector<HTMLAnchorElement>(
        'a.cardtitlelink[href]',
      );
      if (!link) return;
      const imgs = card.matches('.collabcard, .impactcard')
        ? [...card.querySelectorAll<HTMLImageElement>('.cardimgs img, .imgstrip img')]
        : [card.querySelector<HTMLImageElement>('img')].filter(
            (img): img is HTMLImageElement => img !== null,
          );
      imgs.forEach((img) => {
        if (img.closest('a[href]')) return;
        const a = document.createElement('a');
        a.className = 'cardimglink';
        a.href = link.href;
        img.replaceWith(a);
        a.appendChild(img);
        const badge = a.parentElement?.querySelector('.imgmore');
        if (badge) a.appendChild(badge);
      });
    });
}

/* Detail-page sidebar random blocks: the server renders only the
   visible picks; the section pool is fetched lazily from
   /data/side/<lang>/<section>.json and fresh random picks are
   swapped in on every visit and on shuffle. Latest blocks (news
   and collaborations) stay in publishedAt-descending pool order.
   A failed fetch leaves the server picks in place
   (reshuffled). */
interface SidePoolItem {
  href: string;
  title: string;
  meta: string;
  img: string | null;
}
const sidePoolCache = new Map<string, Promise<SidePoolItem[]>>();
function ensureSidePool(section: string): Promise<SidePoolItem[]> {
  const key = eva.lang + '/' + section;
  let pending = sidePoolCache.get(key);
  if (!pending) {
    pending = fetchData('side/' + key + '.json').then((r) => {
      if (!r.ok) throw new Error('side pool ' + r.status);
      return r.json() as Promise<SidePoolItem[]>;
    });
    sidePoolCache.set(key, pending);
  }
  return pending;
}

function shuffleSideList(list: HTMLElement): void {
  const show = Number(list.getAttribute('data-show')) || 4;
  const items = Array.from(list.children) as HTMLElement[];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  items.forEach((el, i) => {
    el.hidden = i >= show;
    list.appendChild(el);
  });
}

function sideItemClientHtml(item: SidePoolItem): string {
  return (
    '<a class="sideitem" href="' + escAttr(item.href) + '">' +
    (item.img
      ? '<img class="sidethumbimg" src="' + escAttr(thumbUrl(item.img)) +
        '" alt="" loading="lazy" decoding="async">'
      : '<span class="sidethumbimg sidethumbempty" aria-hidden="true">EVA</span>') +
    '<span class="sidetext"><span class="sidetitle">' +
    extArrowHtml(esc(item.title)) + '</span>' +
    (item.meta
      ? '<span class="sidemeta">' + esc(item.meta) + '</span>'
      : '') +
    '</span></a>'
  );
}

function renderSidePicks(list: HTMLElement, pool: SidePoolItem[]): void {
  const show = Number(list.getAttribute('data-show')) || 4;
  const candidates = pool.filter((item) => item.href !== location.pathname);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const picks = candidates.slice(0, show);
  if (!picks.length) return;
  list.innerHTML = picks.map(sideItemClientHtml).join('');
}

/* Latest-first block (news/collaborations): pool order is
   publishedAt-descending. */
function renderLatestPicks(list: HTMLElement, pool: SidePoolItem[]): void {
  const show = Number(list.getAttribute('data-show')) || 4;
  const picks = pool
    .filter((item) => item.href !== location.pathname)
    .slice(0, show);
  if (!picks.length) return;
  list.innerHTML = picks.map(sideItemClientHtml).join('');
}

function refreshSideList(list: HTMLElement): void {
  const section = list.getAttribute('data-side-section');
  if (!section) {
    shuffleSideList(list);
    return;
  }
  void ensureSidePool(section)
    .then((pool) => {
      if (list.isConnected) renderSidePicks(list, pool);
    })
    .catch(() => shuffleSideList(list));
}

interface SideLabels {
  related: string;
  latest: string;
  random: string;
  shuffle: string;
  viewAll: string;
  sections: Record<string, string>;
}

/* Slim detail pages carry an empty sidebar placeholder instead of
   server-rendered picks (detailPageHtml sidebar: 'lazy').
   Build the same blocks lib/details.ts renders server-side
   — own section first (latest for news/collaborations,
   random otherwise), latest news, then latest collaborations
   (random scenes on collaboration pages) — from the section
   pools. Labels come
   from the per-language shell asset. */
function buildLazySidebar(aside: HTMLElement): void {
  const section = aside.getAttribute('data-side-lazy') ?? 'news';
  const labels = (
    window as unknown as { __evaShell?: { side: SideLabels } }
  ).__evaShell?.side;
  if (!labels) return;
  const blocks: { section: string; show: number; random: boolean }[] =
    section === 'news'
      ? [{ section: 'news', show: 5, random: false }]
      : [
          {
            section,
            show: 5,
            random: section !== 'collab',
          },
          { section: 'news', show: 4, random: false },
        ];
  blocks.push(
    section === 'collab'
      ? { section: 'scenes', show: 4, random: true }
      : { section: 'collab', show: 4, random: false },
  );
  aside.innerHTML = blocks
    .map(
      (block) =>
        '<div class="sideblock"><div class="sidehead"><h2>' +
        esc(labels.sections[block.section] ?? block.section) +
        '</h2><span class="sidetag">' +
        esc(block.random ? labels.random : labels.latest) +
        '</span>' +
        (block.random
          ? '<button type="button" class="sideshuffle" data-side-shuffle>↻ ' +
            esc(labels.shuffle) +
            '</button>'
          : '') +
        '</div><div class="sidelist"' +
        (block.random
          ? ' data-side-random data-side-section="' + block.section +
            '" data-show="' + block.show + '"'
          : ' data-side-latest data-side-section="' + block.section +
            '" data-show="' + block.show + '"') +
        '></div><a class="sidemore" href="' +
        escAttr(localizedPath('/' + block.section + '/', eva.lang)) +
        '">' +
        esc(labels.viewAll) +
        ' ›</a></div>',
    )
    .join('');
  aside
    .querySelectorAll<HTMLElement>('[data-side-latest]')
    .forEach((list) => {
      const poolSection = list.getAttribute('data-side-section');
      if (!poolSection) return;
      void ensureSidePool(poolSection)
        .then((pool) => {
          if (list.isConnected) renderLatestPicks(list, pool);
        })
        .catch(() => {
          /* Pool unavailable: leave the block empty rather than
             breaking the page; the card itself is unaffected. */
        });
    });
}

/* Desktop detail sidebar follows the scroll (position:sticky in
   features.css). The sidebar is usually taller than the viewport,
   so a fixed top offset would strand its lower blocks below the
   fold: when it does not fit, stick by its bottom edge instead —
   it scrolls with the page until the bottom is visible, then
   follows. Recomputed as the lazy blocks load and on resize. */
function initStickySidebar(
  aside: HTMLElement,
  disposers: (() => void)[],
): void {
  const mq = window.matchMedia('(min-width:1021px)');
  const update = () => {
    if (!mq.matches) {
      aside.style.top = '';
      return;
    }
    const navOffset = 140;
    aside.style.top =
      Math.min(navOffset, window.innerHeight - aside.offsetHeight - 16) +
      'px';
  };
  update();
  window.addEventListener('resize', update);
  disposers.push(() => window.removeEventListener('resize', update));
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(update);
    ro.observe(aside);
    disposers.push(() => ro.disconnect());
  }
}

function initDetailSidebar(disposers: (() => void)[]): void {
  document
    .querySelectorAll<HTMLElement>('.detailside')
    .forEach((aside) => initStickySidebar(aside, disposers));
  document
    .querySelectorAll<HTMLElement>('[data-side-lazy]')
    .forEach((aside) => buildLazySidebar(aside));
  document
    .querySelectorAll<HTMLElement>('[data-side-random]')
    .forEach((list) => refreshSideList(list));
  document
    .querySelectorAll<HTMLButtonElement>('[data-side-shuffle]')
    .forEach((btn) => {
      const onClick = () => {
        const list = btn
          .closest('.sideblock')
          ?.querySelector<HTMLElement>('[data-side-random]');
        if (list) refreshSideList(list);
      };
      btn.addEventListener('click', onClick);
      disposers.push(() => btn.removeEventListener('click', onClick));
    });
}

function renderRandom(idx: number): void {
  const randomBody = document.getElementById('randomBody');
  const randomSys = document.getElementById('randomSys');
  const card = SCENES[idx];
  if (!randomBody || !randomSys || !card) return;
  const li = langIndex(eva.lang);
  const context = card.ctx[li] ?? '';
  const preview = context.match(/<p>.*?<\/p>/s)?.[0] ?? context;
  randomSys.textContent = t('ui.randomTitle') + ' ' + (idx + 1) + ' / ' + SCENES.length;
  randomBody.innerHTML =
    '<img loading="lazy" decoding="async" ' +
    responsiveAttrs(card.img ?? '', IMG_SIZES.cardSingle) +
    ' alt="' + esc(card.alt[li] ?? '') + '">' +
    '<div><p class="src">' + esc(card.src[li]) + '</p>' +
    (card.quote[li] ? '<blockquote lang="ja">' + esc(card.quote[li]) + '</blockquote>' : '') +
    '<p class="zh' + (card.spoiler ? ' spoil' : '') + '">' + esc(card.zh[li]) + '</p>' +
    (preview ? '<div class="ctx spoil articlebody">' + preview + '</div>' : '') +
    '<div class="rbtns"><button class="copybtn" id="randomCopy">' +
    esc(t('ui.copyLine')) + '</button>' +
    '<button class="copybtn" id="randomGo">' + esc(t('ui.randomGo')) +
    '</button></div></div>';
  wireZoomable(randomBody.querySelector('img'));
  const cb = document.getElementById('randomCopy')!;
  cb.hidden = !card.quote[li];
  cb.addEventListener('click', () => {
    const text = card.copy[li] || card.quote[li];
    const done = () => {
      cb.textContent = t('ui.copied');
      setTimeout(() => {
        cb.textContent = t('ui.copyLine');
      }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => {
        cb.textContent = t('ui.copyFail');
      });
    } else cb.textContent = t('ui.copyFail');
  });
  document.getElementById('randomGo')!.addEventListener('click', () => {
    requestJump({ view: 'scenes', sceneIdx: idx, resetFilters: true });
  });
}

function drawRandom(animate: boolean): void {
  const randomPanel = document.getElementById('randomPanel');
  const randomSys = document.getElementById('randomSys');
  if (!SCENES.length || randomBusy || !randomPanel) return;
  const idx = pickRandom();
  if (animate && !reducedMotion()) {
    randomBusy = true;
    if (randomSys) randomSys.textContent = t('ui.randomDrawing');
    randomPanel.classList.add('drawing');
    setTimeout(() => {
      renderRandom(idx);
      randomPanel.classList.remove('drawing');
      randomBusy = false;
    }, 220);
  } else renderRandom(idx);
}
export function escAttr(s: string): string {
  return esc(s).replace(/"/g, '&quot;');
}

/* Wire share/bookmark buttons and zoomable images into cards that
 * were inserted after the initial page runtime ran, and let the
 * masonry layout know the card set changed. */
export function wireDynamicCards(scope: ParentNode, view: string): void {
  wrapCardCovers(scope);
  scope
    .querySelectorAll<HTMLImageElement>('img:not(.sidethumbimg)')
    .forEach((img) => wireZoomable(img));
  /* Share buttons first, then bookmark buttons (which move the
     share button into the card footer row), then masonry. */
  void ensureShare()
    .then((m) => {
      m.initShare(view);
    })
    .catch(() => {})
    .finally(() => {
      window.dispatchEvent(new CustomEvent('eva:bookmark-cards', { detail: scope }));
      window.dispatchEvent(new CustomEvent('eva:cards-changed'));
    });
}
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
    fig: '.newsgalimg',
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

function initCardImageRows(disposers: (() => void)[]): void {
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

  /* Scene dual filter: person x arc */
  document.querySelectorAll('.seg button[data-personfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.seg button[data-personfilter]').forEach((x) => {
        x.setAttribute('aria-pressed', 'false');
      });
      b.setAttribute('aria-pressed', 'true');
      scenePerson = b.getAttribute('data-personfilter')!;
      applySceneFilter();
    });
  });
  document.querySelectorAll('.seg button[data-arcfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.seg button[data-arcfilter]').forEach((x) => {
        x.setAttribute('aria-pressed', 'false');
      });
      b.setAttribute('aria-pressed', 'true');
      sceneArc = b.getAttribute('data-arcfilter')!;
      applySceneFilter();
    });
  });
  if (document.getElementById('scenegrid')) {
    document.querySelectorAll('.seg button[data-personfilter]').forEach((x) => {
      x.setAttribute(
        'aria-pressed',
        x.getAttribute('data-personfilter') === scenePerson ? 'true' : 'false',
      );
    });
    document.querySelectorAll('.seg button[data-arcfilter]').forEach((x) => {
      x.setAttribute(
        'aria-pressed',
        x.getAttribute('data-arcfilter') === sceneArc ? 'true' : 'false',
      );
    });
    applySceneFilter();
  }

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

  /* Random scene panel (home) + scenes-page random jump. The scene
     data chunk loads when the panel approaches the viewport, not
     during initial hydration (it sits well below the fold). */
  const randomPanelEl = document.getElementById('randomPanel');
  if (randomPanelEl) {
    const loadRandom = () => {
      void ensureScenes().then(() => {
        if (lazyDisposed) return;
        if (lastRandom >= 0) renderRandom(lastRandom);
        else drawRandom(false);
      });
    };
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            loadRandom();
          }
        },
        { rootMargin: '600px' },
      );
      io.observe(randomPanelEl);
      disposers.push(() => io.disconnect());
    } else {
      loadRandom();
    }
    document
      .getElementById('randomAgain')
      ?.addEventListener('click', () => drawRandom(true));
  }
  document.getElementById('sceneRandomJump')?.addEventListener('click', () => {
    void ensureScenes().then(() => {
      requestJump({ view: 'scenes', sceneIdx: pickRandom(), resetFilters: true });
    });
  });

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
    applySceneFilter();
    const spoilTag = document.getElementById('spoilTag');
    if (spoilTag) {
      spoilTag.textContent = eva.showSpoilers
        ? t('ui.spoilerAll')
        : t('ui.spoilerHidden');
    }
    if (lastRandom >= 0 && document.getElementById('randomPanel')) {
      renderRandom(lastRandom);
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
