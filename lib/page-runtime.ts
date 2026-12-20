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
  '.newscard, #codexgrid .cx, .detailcard .cx, .impactcard, ' +
  '#scenegrid .scene, .detailcard .scene, #view-people .subpanel';
import { fetchData, fetchDataJson } from './data-base';
import { SPOIL_DT_KEYS, SPOIL_KEYS } from './spoil-keys';
import { IMG_SIZES, responsiveAttrs, thumbAttrs, thumbUrl } from './cdn-image';

type BookmarkKind = 'people' | 'scenes' | 'episodes' | 'news' | 'collab';

interface BookmarkInfo {
  kind: BookmarkKind;
  panelId?: string;
  /** Unprefixed detail URL for news/collaboration bookmarks. */
  href?: string;
  img: string | null;
  alt?: string | null;
  title: string;
  sub: string;
}

/* Bookmarkable ids, fetched lazily from the data CDN: bundling
   the ~105 KB list shipped it to every page for a badge count.
   Until it lands, counts include not-yet-validated saved ids and
   re-sync when the list arrives. */
let BOOKMARK_IDS: Set<string> | null = null;
let bookmarkIdsPromise: Promise<void> | null = null;
function ensureBookmarkIds(): Promise<void> {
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
function isKnownBookmark(id: string): boolean {
  return BOOKMARK_IDS === null || BOOKMARK_IDS.has(id);
}

/* Bookmark metadata loads lazily, only on the bookmarks page, and
   only the current language's file (~1MB, not the old 8.3MB
   all-language chunk). Buttons elsewhere need only the item ID,
   which is already present in the card markup, so list/detail
   pages do not download metadata for thousands of records. */
let BOOKMARKS: Record<string, BookmarkInfo> = {};
let bookmarksLang: string | null = null;
let bookmarksPromise: Promise<void> | null = null;
function ensureBookmarks(): Promise<void> {
  if (bookmarksLang !== eva.lang) {
    bookmarksLang = eva.lang;
    const fetchJson = (path: string) =>
      fetchDataJson<Record<string, unknown[]>>(path, 'bookmarks');
    bookmarksPromise = Promise.all([
      fetchJson('bookmarks/shared.json'),
      fetchJson(`bookmarks/${eva.lang}.json`),
    ]).then(([shared, data]) => {
      /* Tuple entries (scripts/generate-bookmarks.mjs): shared
         [kind, panelId, href, img], per-language [alt, title, sub]. */
      BOOKMARKS = Object.fromEntries(
        Object.entries(data).map(([id, tuple]) => {
          const base = shared[id] ?? [];
          return [
            id,
            {
              kind: base[0] as BookmarkKind,
              panelId: (base[1] as string | null) ?? undefined,
              href: (base[2] as string | null) ?? undefined,
              img: base[3] as string | null,
              alt: tuple[0] as string | null,
              title: tuple[1] as string,
              sub: tuple[2] as string,
            },
          ];
        }),
      );
    })
      .catch((error) => {
        bookmarksLang = null;
        bookmarksPromise = null;
        throw error;
      });
  }
  return bookmarksPromise ?? Promise.resolve();
}

interface SceneCard {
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
let newsCat = 'all';
let newsRegion = 'all';
/* Third filter dimension; 'all' = unrestricted. A year on its
   own is not a filtered state — it jumps to the static listing
   page where that year starts (see initNewsList). */
let newsYear = 'all';
let newsPage = 1;
let lastRandom = -1;
let randomBusy = false;
let sceneBag: number[] = [];
/* Registered by initBookmarks / the list initialisers so cards
 * inserted later (pagination shards, collab batches) get their
 * bookmark buttons, and search jumps can load a card that is not
 * in the DOM yet. */
let addBookmarkButtons: ((scope: ParentNode) => void) | null = null;
let ensureListCard:
  | ((view: string, searchIdx: number) => Promise<Element | null>)
  | null = null;

const BM_KEY = 'eva-bookmarks-v1';
const BM_CONFIRM = [
  '再點一次確認清除', '再撳一次確認清除', '再点一次确认清除',
  'Tap again to confirm', 'もう一度押して確認', '한 번 더 눌러 확인',
  'Toca de nuevo para confirmar', 'Appuyez à nouveau pour confirmer',
];

function loadBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(BM_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === 'string'))];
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
  randomSys.textContent = t('ui.randomTitle') + ' ' + (idx + 1) + ' / ' + SCENES.length;
  randomBody.innerHTML =
    '<img loading="lazy" decoding="async" ' +
    responsiveAttrs(card.img ?? '', IMG_SIZES.cardSingle) +
    ' alt="' + esc(card.alt[li] ?? '') + '">' +
    '<div><p class="src">' + esc(card.src[li]) + '</p>' +
    '<blockquote>' + esc(card.quote[li]) + '</blockquote>' +
    '<p class="zh">' + esc(card.zh[li]) + '</p>' +
    (card.ctx[li] ? '<p class="ctx spoil">' + card.ctx[li] + '</p>' : '') +
    '<div class="rbtns"><button class="copybtn" id="randomCopy">' +
    esc(t('ui.copyLine')) + '</button>' +
    '<button class="copybtn" id="randomGo">' + esc(t('ui.randomGo')) +
    '</button></div></div>';
  wireZoomable(randomBody.querySelector('img'));
  const cb = document.getElementById('randomCopy')!;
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

function escAttr(s: string): string {
  return esc(s).replace(/"/g, '&quot;');
}

/* Wire share/bookmark buttons and zoomable images into cards that
 * were inserted after the initial page runtime ran, and let the
 * masonry layout know the card set changed. */
function wireDynamicCards(scope: ParentNode, view: string): void {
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
      addBookmarkButtons?.(scope);
      window.dispatchEvent(new CustomEvent('eva:cards-changed'));
    });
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
    grid: '.staffgrid',
    card: ':scope > .staff',
    fig: 'figure.coverimg',
    capVar: '--cardimgcap',
    fallbackCap: 340,
  },
];

function syncCardImageRows(): void {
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
function applyNewsFilter(): void {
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

function initNewsList(disposers: (() => void)[], initialPage?: number): void {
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
    `<h3><a class="cardtitlelink" href="${escAttr(localizedPath(`/collab/${item.slug}/`, eva.lang))}"><span data-i18n="im.${escAttr(item.id)}.t">${extArrowHtml(item.title)}</span>${
      item.unconfirmed
        ? ` <span class="klabel"><span>${esc(collabLabels?.unconf ?? '')}</span></span>`
        : ''
    }</a></h3>` +
    imgHtml +
    `<p class="regionline">${regionTags}</p>` +
    dateLineClientHtml(item, collabLabels?.date) +
    `<p class="orgline"><span class="klabel"><span>${esc(collabLabels?.org ?? '')}</span></span> <span data-i18n="im.${escAttr(item.id)}.o">${item.org}</span></p>` +    `<p class="shortdesc"><span data-i18n="im.${escAttr(item.id)}.s">${extArrowHtml(item.short)}</span></p>` +    '</div>'
  );
}

function initCollabList(disposers: (() => void)[]): void {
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

/* ---------------- bookmarks ---------------- */
interface BookmarkItem {
  kind: BookmarkKind;
  el: Element;
  titleEl: Element | null;
}

function initBookmarks(disposers: (() => void)[]): void {
  const listWrap = document.getElementById('bmList');

  /* Collect bookmarkable elements on this page. News and
     collaboration cards carry their record ID in markup, so their
     buttons work on list, home and detail pages without loading the
     full bookmark metadata chunk. */
  function collectItems(
    scope: ParentNode,
  ): [string, BookmarkItem][] {
    const found: Record<string, BookmarkItem> = {};
    document
      .querySelectorAll('#view-people .subpanel[id^="p-"]')
      .forEach((panel) => {
      const person = panel.querySelector('.person');
      if (!person) return;
      found['person:' + panel.id.slice(2)] = {
        kind: 'people',
        el: person,
        titleEl: person.querySelector('h3'),
      };
    });
    document.querySelectorAll('#scenegrid .scene').forEach((card, idx) => {
    const cb = card.querySelector('[data-copykey]');
    const key = cb
      ? cb.getAttribute('data-copykey')!.replace(/\.copy$/, '')
      : 'sc' + (idx + 1);
    found['scene:' + key] = {
      kind: 'scenes',
      el: card,
      titleEl: card.querySelector('.src'),
    };
    });
    document.querySelectorAll('#eplist details.ep').forEach((ep, idx) => {
    const no = ep.querySelector('summary [data-i18n$=".no"]');
    const key = no
      ? no.getAttribute('data-i18n')!.replace(/\.no$/, '')
      : 'ep' + (idx + 1);
    found['ep:' + key] = {
      kind: 'episodes',
      el: ep,
      titleEl: ep.querySelector('summary'),
    };
    });
    scope
      .querySelectorAll('.newscard[data-news-id]')
      .forEach((card) => {
      const id = card.getAttribute('data-news-id');
      if (!id) return;
      found['news:' + id] = {
        kind: 'news',
        el: card,
        titleEl: card.querySelector('h3'),
      };
    });
    scope
      .querySelectorAll('.collabcard[data-collab-id]')
      .forEach((card) => {
      const id = card.getAttribute('data-collab-id');
      if (!id) return;
      found['collab:' + id] = {
        kind: 'collab',
        el: card,
        titleEl: card.querySelector('h3'),
      };
    });
    return Object.entries(found);
  }

  const items: Record<string, BookmarkItem> = Object.fromEntries(
    collectItems(document),
  );

  if (
    !listWrap &&
    !Object.keys(items).length &&
    !document.querySelector('#newsGrid, #view-collab')
  ) {
    return;
  }

  let saved = loadBookmarks();
  let metadataReady = Object.keys(BOOKMARKS).length > 0;
  let disposed = false;
  let clearArmed = false;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  let status: {
    key: string;
    vars?: Record<string, string | number>;
    error?: boolean;
  } | null = null;
  let noticeText: HTMLElement | null = null;
  let exportBtn: HTMLButtonElement | null = null;
  let importBtn: HTMLButtonElement | null = null;
  let importInput: HTMLInputElement | null = null;
  let statusEl: HTMLElement | null = null;

  const isSaved = (id: string) => saved.includes(id);
  const knownSaved = () => saved.filter(isKnownBookmark);

  function renderStatus(): void {
    if (!statusEl) return;
    statusEl.textContent = status
      ? t(status.key, status.vars)
      : t('bm.importHint');
    statusEl.classList.toggle('error', !!status?.error);
  }

  function setStatus(
    key: string,
    vars?: Record<string, string | number>,
    error = false,
  ): void {
    status = { key, vars, error };
    renderStatus();
  }

  const persist = (): boolean => {
    try {
      localStorage.setItem(BM_KEY, JSON.stringify(saved));
    } catch {
      return false;
    }
    window.dispatchEvent(new CustomEvent('eva:bookmarks'));
    return true;
  };

  const updateSaved = (next: string[]): boolean => {
    const previous = saved;
    saved = [...new Set(next)];
    if (persist()) return true;
    saved = previous;
    setStatus('bm.saveError', undefined, true);
    return false;
  };

  function itemTitle(id: string, item: BookmarkItem): string {
    const info = BOOKMARKS[id];
    if (info) {
      return info.title || id;
    }
    if (!item.titleEl) return id;
    const clone = item.titleEl.cloneNode(true) as Element;
    clone
      .querySelectorAll('.bmbtn, .sharebtn, .chev, .klabel')
      .forEach((el) => el.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim() || id;
  }

  /* Saved toast: shown only after a successful bookmark ADD via a
     .bmbtn. The whole label is a link to the bookmarks list in the
     current language; a small close button dismisses without
     navigating. Never steals focus, auto-dismisses, and a new add
     replaces the existing toast instead of stacking. */
  let bmToast: HTMLElement | null = null;
  let bmToastTimer: ReturnType<typeof setTimeout> | null = null;
  const dismissBmToast = (): void => {
    if (bmToastTimer) clearTimeout(bmToastTimer);
    bmToastTimer = null;
    bmToast?.remove();
    bmToast = null;
  };
  const showBmToast = (): void => {
    dismissBmToast();
    const toast = document.createElement('div');
    toast.className = 'bmtoast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    const link = document.createElement('a');
    link.className = 'bmtoast-link';
    link.href = localizedPath('/bookmarks/', eva.lang);
    const savedLabel = document.createElement('span');
    savedLabel.className = 'bmtoast-saved';
    savedLabel.textContent = '★ ' + t('bm.saved');
    const action = document.createElement('span');
    action.className = 'bmtoast-action';
    action.textContent = t('bm.viewList');
    link.append(savedLabel, action);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'bmtoast-close';
    close.setAttribute('aria-label', t('bm.toastClose'));
    close.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    close.addEventListener('click', dismissBmToast);
    toast.append(link, close);
    document.body.appendChild(toast);
    bmToast = toast;
    bmToastTimer = setTimeout(dismissBmToast, 3500);
  };

  const bmBtns: HTMLButtonElement[] = [];
  function addButtons(entries: [string, BookmarkItem][]): void {
    entries.forEach(([id, item]) => {
      if (item.el.querySelector('[data-bmid]')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bmbtn';
      b.setAttribute('data-bmid', id);
      b.innerHTML =
        '<span class="star" aria-hidden="true">☆</span><span class="bmtx"></span>';
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const wasSaved = isSaved(id);
        const ok = updateSaved(
          wasSaved ? saved.filter((x) => x !== id) : [...saved, id],
        );
        if (ok && !wasSaved) showBmToast();
        else if (ok && wasSaved) dismissBmToast();
        refresh();
      });

      if (item.kind === 'people') {
        const panel = item.el.closest('.subpanel');
        const share = panel?.querySelector('.sharebtn');
        if (panel && share) panel.insertBefore(b, share);
        else item.el.appendChild(b);
      } else if (item.kind === 'scenes') {
        const copy = item.el.querySelector('.copybtn');
        if (copy?.parentNode) {
          const row = document.createElement('div');
          row.className = 'bmrow';
          copy.parentNode.insertBefore(row, copy);
          row.appendChild(copy);
          row.appendChild(b);
        } else item.el.appendChild(b);
      } else if (item.kind === 'episodes') {
        const sum = item.el.querySelector('summary');
        const chev = sum?.querySelector('.chev');
        if (sum) sum.insertBefore(b, chev ?? null);
      } else {
        /* News/collaboration: sit beside the share button in one
           right-aligned card-footer row. initBookmarks runs before
           the collab masonry layout, so the row is included in the
           measured card height. */
        const row = document.createElement('div');
        row.className = 'cardactions';
        const share = item.el.querySelector(':scope > .sharebtn');
        if (share) {
          item.el.insertBefore(row, share);
          row.appendChild(b);
          row.appendChild(share);
        } else {
          row.appendChild(b);
          item.el.appendChild(row);
        }
      }
      bmBtns.push(b);
    });
  }
  addButtons(Object.entries(items));

  function gotoItem(id: string): void {
    const info = BOOKMARKS[id];
    if (!info) return;
    if (info.kind === 'people') {
      requestJump({
        view: 'people',
        sub: info.panelId,
        elementId: info.panelId,
        flashClass: 'bm-flash',
        block: 'start',
      });
    } else if (info.kind === 'scenes') {
      requestJump({
        view: 'scenes',
        bookmarkId: id,
        resetFilters: true,
        flashClass: 'bm-flash',
        block: 'start',
      });
    } else if (info.kind === 'episodes') {
      requestJump({
        view: 'episodes',
        bookmarkId: id,
        resetFilters: true,
        openDetails: true,
        flashClass: 'bm-flash',
        block: 'start',
      });
    }
  }

  function exportBookmarks(): void {
    const ids = knownSaved();
    if (!ids.length) return;
    const payload = {
      app: 'EVA ARCHIVE',
      type: 'eva-bookmarks',
      version: 1,
      exportedAt: new Date().toISOString(),
      bookmarks: ids,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `eva-archive-bookmarks-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('bm.exported', { n: ids.length });
  }

  async function importBookmarks(file: File): Promise<void> {
    try {
      if (file.size > 2_000_000) throw new Error('bookmark file too large');
      const parsed: unknown = JSON.parse(await file.text());
      const raw = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { bookmarks?: unknown }).bookmarks)
          ? ((parsed as { bookmarks: unknown[] }).bookmarks as unknown[])
          : null;
      if (!raw) throw new Error('not a bookmarks file');
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        'type' in parsed &&
        (parsed as { type?: unknown }).type !== 'eva-bookmarks'
      ) {
        throw new Error('not a bookmarks file');
      }

      const incoming = raw.filter(
        (id): id is string => typeof id === 'string',
      );
      await ensureBookmarkIds();
      const valid = [...new Set(incoming)].filter(isKnownBookmark);
      const added = valid.filter((id) => !saved.includes(id));
      const skipped = raw.length - added.length;
      if (!added.length) {
        setStatus('bm.importNone');
      } else if (updateSaved([...saved, ...added])) {
        setStatus('bm.imported', { added: added.length, skipped });
      }
    } catch {
      setStatus('bm.importError', undefined, true);
    }
    refresh();
  }

  function setupListControls(): void {
    const view = document.getElementById('view-bookmarks');
    if (!view) return;

    let notice = view.querySelector<HTMLElement>('.bmnotice');
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'bmnotice';
      const star = document.createElement('span');
      star.className = 'star';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = '☆';
      noticeText = document.createElement('p');
      notice.appendChild(star);
      notice.appendChild(noticeText);
      const lead = view.querySelector('.lead');
      if (lead) lead.after(notice);
      else view.querySelector('.wrap')?.prepend(notice);
    } else {
      noticeText = notice.querySelector('p');
    }

    const bar = view.querySelector<HTMLElement>('.bmbar');
    if (!bar) return;
    let tools = bar.querySelector<HTMLElement>('.bmtools');
    if (!tools) {
      tools = document.createElement('div');
      tools.className = 'bmtools';

      exportBtn = document.createElement('button');
      exportBtn.type = 'button';
      exportBtn.className = 'bmtool';
      exportBtn.innerHTML =
        '<span aria-hidden="true">⇩</span> <span class="bmtool-label"></span>';
      exportBtn.addEventListener('click', exportBookmarks);

      importBtn = document.createElement('button');
      importBtn.type = 'button';
      importBtn.className = 'bmtool';
      importBtn.innerHTML =
        '<span aria-hidden="true">⇪</span> <span class="bmtool-label"></span>';

      importInput = document.createElement('input');
      importInput.type = 'file';
      importInput.accept = 'application/json,.json';
      importInput.hidden = true;
      importInput.addEventListener('change', () => {
        const file = importInput?.files?.[0];
        if (importInput) importInput.value = '';
        if (file) void importBookmarks(file);
      });
      importBtn.addEventListener('click', () => importInput?.click());

      tools.appendChild(exportBtn);
      tools.appendChild(importBtn);
      tools.appendChild(importInput);
      const clearBtn = bar.querySelector('#bmClear');
      if (clearBtn) bar.insertBefore(tools, clearBtn);
      else bar.appendChild(tools);
    } else {
      const buttons = tools.querySelectorAll<HTMLButtonElement>('.bmtool');
      exportBtn = buttons[0] ?? null;
      importBtn = buttons[1] ?? null;
      importInput = tools.querySelector<HTMLInputElement>('input[type="file"]');
    }

    statusEl = view.querySelector<HTMLElement>('.bmstatus');
    if (!statusEl) {
      statusEl = document.createElement('p');
      statusEl.className = 'bmstatus';
      statusEl.setAttribute('aria-live', 'polite');
      bar.after(statusEl);
    }
  }

  function renderList(): void {
    const wrap = document.getElementById('bmList');
    if (!wrap) return;
    const li = langIndex(eva.lang);
    const known = knownSaved();
    const cnt = document.getElementById('bmCount');
    if (cnt) {
      cnt.textContent = known.length
        ? t('bm.count', { n: known.length })
        : '';
    }
    const clearBtn = document.getElementById(
      'bmClear',
    ) as HTMLButtonElement | null;
    if (clearBtn) {
      clearBtn.hidden = !known.length;
      if (!clearArmed) {
        const span = clearBtn.querySelector('span');
        if (span) span.textContent = t('bm.clear');
      }
    }
    if (exportBtn) exportBtn.disabled = !known.length;

    wrap.innerHTML = '';
    if (!metadataReady) {
      const loading = document.createElement('div');
      loading.className = 'bmempty';
      loading.textContent = t('bm.loading');
      wrap.appendChild(loading);
      return;
    }

    const valid = saved.filter((id) => !!BOOKMARKS[id]);
    if (!valid.length) {
      const empty = document.createElement('div');
      empty.className = 'bmempty';
      const star = document.createElement('span');
      star.className = 'star';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = '☆';
      const p1 = document.createElement('p');
      p1.style.margin = '0 0 4px';
      const strong = document.createElement('strong');
      strong.textContent = t('bm.empty');
      p1.appendChild(strong);
      const p2 = document.createElement('p');
      p2.style.margin = '0';
      p2.textContent = t('bm.emptyHint');
      empty.appendChild(star);
      empty.appendChild(p1);
      empty.appendChild(p2);
      wrap.appendChild(empty);
      return;
    }

    (['news', 'collab', 'people', 'scenes', 'episodes'] as const).forEach(
      (kind) => {
        const group = valid.filter((id) => BOOKMARKS[id].kind === kind);
        if (!group.length) return;
        const gh = document.createElement('p');
        gh.className = 'bmgroup';
        gh.textContent = '// ' + t('bm.' + kind) + ' (' + group.length + ')';
        wrap.appendChild(gh);
        const list = document.createElement('div');
        list.className = 'bmlist';
        group.forEach((id) => {
          const d = BOOKMARKS[id];
          const title = d.title || id;
          const sub = d.sub || '';
          const card = document.createElement('article');
          card.className = 'bmitem';
          if (d.img) {
            const im = document.createElement('img');
            im.src = thumbUrl(d.img);
            im.alt = d.alt ?? title;
            im.loading = 'lazy';
            im.decoding = 'async';
            card.appendChild(im);
          }
          const tx = document.createElement('div');
          tx.className = 'tx';
          const k = document.createElement('p');
          k.className = 'kind';
          k.textContent = t('bm.' + kind);
          const h = document.createElement('h3');
          h.textContent = title;
          const subEl = document.createElement('p');
          subEl.className = 'sub';
          subEl.textContent = sub;
          const acts = document.createElement('div');
          acts.className = 'acts';
          if (d.href) {
            const go = document.createElement('a');
            go.className = 'go';
            go.href = localizedPath(d.href, eva.lang);
            go.textContent = t('bm.goto');
            go.setAttribute('aria-label', t('bm.goto') + ' ' + title);
            acts.appendChild(go);
          } else {
            const go = document.createElement('button');
            go.type = 'button';
            go.textContent = t('bm.goto');
            go.setAttribute('aria-label', t('bm.goto') + ' ' + title);
            go.addEventListener('click', () => gotoItem(id));
            acts.appendChild(go);
          }
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'rm';
          rm.textContent = '★ ' + t('bm.remove');
          rm.setAttribute(
            'aria-label',
            t('bm.removeLabel', { title }),
          );
          rm.addEventListener('click', () => {
            if (updateSaved(saved.filter((x) => x !== id)))
              dismissBmToast();
            refresh();
          });
          acts.appendChild(rm);
          tx.appendChild(k);
          tx.appendChild(h);
          tx.appendChild(subEl);
          tx.appendChild(acts);
          card.appendChild(tx);
          list.appendChild(card);
        });
        wrap.appendChild(list);
      },
    );
  }

  function refresh(): void {
    bmBtns.forEach((b) => {
      const id = b.getAttribute('data-bmid')!;
      const item = items[id];
      const on = isSaved(id);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.querySelector('.star')!.textContent = on ? '★' : '☆';
      b.querySelector('.bmtx')!.textContent = on
        ? t('bm.saved')
        : t('bm.add');
      b.setAttribute(
        'aria-label',
        t(on ? 'bm.removeLabel' : 'bm.addLabel', {
          title: item ? itemTitle(id, item) : id,
        }),
      );
    });
    if (noticeText) noticeText.textContent = t('bm.notice');
    const exportLabel = exportBtn?.querySelector('.bmtool-label');
    if (exportLabel) exportLabel.textContent = t('bm.export');
    const importLabel = importBtn?.querySelector('.bmtool-label');
    if (importLabel) importLabel.textContent = t('bm.import');
    if (importInput) importInput.setAttribute('aria-label', t('bm.import'));
    renderStatus();
    renderList();
  }

  /* Cards inserted later by the paginated lists get buttons too. */
  const dynamicButtons = (scope: ParentNode) => {
    const entries = collectItems(scope).filter(
      ([, item]) => !item.el.querySelector('[data-bmid]'),
    );
    if (!entries.length) return;
    entries.forEach(([id, item]) => {
      items[id] = item;
    });
    addButtons(entries);
    refresh();
  };
  addBookmarkButtons = dynamicButtons;
  disposers.push(() => {
    if (addBookmarkButtons === dynamicButtons) addBookmarkButtons = null;
  });

  if (listWrap) setupListControls();

  const clearBtn = document.getElementById('bmClear');
  clearBtn?.addEventListener('click', () => {
    if (!clearArmed) {
      clearArmed = true;
      const span = clearBtn.querySelector('span');
      if (span) span.textContent = BM_CONFIRM[langIndex(eva.lang)];
      clearTimer = setTimeout(() => {
        clearArmed = false;
        renderList();
      }, 3000);
      return;
    }
    if (clearTimer) clearTimeout(clearTimer);
    clearArmed = false;
    if (updateSaved([])) { status = null; dismissBmToast(); }
    refresh();
  });

  const onLang = () => refresh();
  const onStorage = (e: StorageEvent) => {
    if (e.key !== BM_KEY && e.key !== null) return;
    saved = loadBookmarks();
    refresh();
    window.dispatchEvent(new CustomEvent('eva:bookmarks'));
  };
  eva.onLangCallbacks.add(onLang);
  window.addEventListener('storage', onStorage);
  disposers.push(() => {
    disposed = true;
    eva.onLangCallbacks.delete(onLang);
    window.removeEventListener('storage', onStorage);
    if (clearTimer) clearTimeout(clearTimer);
    dismissBmToast();
  });

  refresh();

  if (listWrap) {
    void ensureBookmarkIds().then(() => {
      if (!disposed) refresh();
    });
    void ensureBookmarks()
      .then(() => {
        if (disposed) return;
        metadataReady = true;
        refresh();
      })
      .catch(() => {
        if (disposed) return;
        metadataReady = true;
        setStatus('bm.loadError', undefined, true);
        refresh();
      });
  }
}

/* ---------------- spoiler marking (original key lists) ---------------- */
function markSpoilers(): void {
  document
    .querySelectorAll(
      'details.chapter .body, #tl article p, #a-endings table, #a-themes .card p, .term > p, #view-manga table',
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
    'figure[style*="--img"]:not(.detailcover), .galimg[style*="--img"], .stillimg[style*="--img"]';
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

export function initPageRuntime(
  view: string,
  opts: PageRuntimeOptions = {},
): () => void {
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
  initCollabList(disposers);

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

  /* Filters: timeline / episodes / codex / music */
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
  wireFilter('data-filter', '#tl article', (it, f) => f === 'all' || it.getAttribute('data-cat') === f);
  wireFilter('data-epfilter', '#eplist details.ep', (it, f) => f === 'all' || it.getAttribute('data-arc') === f);
  wireFilter('data-cxfilter', '#codexgrid .cx', (it, f) => f === 'all' || it.getAttribute('data-kind') === f);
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

  /* Relationship graph + quiz: lazy chunks (with their qz/gr
     dictionaries) only on pages that contain them. */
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
  const initShareBookmarksMasonry = () => {
    if (lazyDisposed) return;
    initBookmarks(disposers);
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
  initNewsList(disposers, opts.newsPage);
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
    applyNewsFilter();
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
