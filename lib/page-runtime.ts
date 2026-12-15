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
import bookmarkIds from '../data/bookmark-ids.json';
import placesData from '../data/pilgrimage-places.json';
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
import { initOrderedMasonry } from './masonry';
import { initShare } from './share';

interface BookmarkInfo {
  kind: 'people' | 'scenes' | 'episodes';
  panelId?: string;
  img: string | null;
  alt: (string | null)[];
  title: string[];
  sub: string[];
}
/* Full bookmark/scene data (8 languages) loads lazily, only on
   pages that use it — bundling it everywhere cost ~460 KB of JSON
   parse on the homepage (see lib/i18n.ts). */
let BOOKMARKS: Record<string, BookmarkInfo> = {};
let bookmarksPromise: Promise<void> | null = null;
function ensureBookmarks(): Promise<void> {
  bookmarksPromise ??= import('../data/bookmarks.json').then((m) => {
    BOOKMARKS = m.default as unknown as Record<string, BookmarkInfo>;
  });
  return bookmarksPromise;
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
let newsPage = 1;
let lastRandom = -1;
let randomBusy = false;
let sceneBag: number[] = [];

const NEWS_PER_PAGE = 10;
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
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function bookmarkCount(): number {
  return loadBookmarks().filter((id) => bookmarkIds.includes(id)).length;
}

function activateSub(targetId: string): void {
  const panel = document.getElementById(targetId);
  if (!panel) return;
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
  img.dataset.zoomWired = '1';
  img.setAttribute('tabindex', '0');
  img.setAttribute('role', 'button');
  img.setAttribute(
    'aria-label',
    t('ui.zoomAlt', { alt: img.getAttribute('alt') || t('ui.still') }),
  );
}

function renderRandom(idx: number): void {
  const randomBody = document.getElementById('randomBody');
  const randomSys = document.getElementById('randomSys');
  const card = SCENES[idx];
  if (!randomBody || !randomSys || !card) return;
  const li = langIndex(eva.lang);
  randomSys.textContent = t('ui.randomTitle') + ' ' + (idx + 1) + ' / ' + SCENES.length;
  randomBody.innerHTML =
    '<img loading="lazy" decoding="async" src="' + esc(card.img ?? '') +
    '" alt="' + esc(card.alt[li] ?? '') + '">' +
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

/* ---------------- news filter + pager ---------------- */
function newsCards(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('#newsGrid .newscard[data-newscat]'),
  );
}

function filteredNews(cards: HTMLElement[]): HTMLElement[] {
  return cards.filter((c) => {
    const catOk = newsCat === 'all' || c.getAttribute('data-newscat') === newsCat;
    const regs = (c.getAttribute('data-region') || '').split(' ');
    const regOk = newsRegion === 'all' || regs.includes(newsRegion);
    return catOk && regOk;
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

function renderPager(page: number, pages: number, total: number): void {
  document.querySelectorAll('[data-newspager]').forEach((nav) => {
    nav.innerHTML = '';
    const btn = (
      label: string,
      pg: number,
      opts: { cls?: string; disabled?: boolean; current?: boolean; aria?: string } = {},
    ) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (opts.cls) b.className = opts.cls;
      if (opts.disabled) b.disabled = true;
      if (opts.current) b.setAttribute('aria-current', 'page');
      if (opts.aria) b.setAttribute('aria-label', opts.aria);
      b.addEventListener('click', () => gotoNewsPage(pg));
      nav.appendChild(b);
    };
    btn('‹ ' + t('nw.pagePrev'), page - 1, { cls: 'pgnav', disabled: page <= 1 });
    pageNumbers(page, pages).forEach((n) => {
      if (n === '…') {
        const sp = document.createElement('span');
        sp.className = 'pgellipsis';
        sp.textContent = '…';
        nav.appendChild(sp);
      } else {
        btn(String(n), n as number, { current: n === page, aria: t('nw.pageGo', { page: n }) });
      }
    });
    btn(t('nw.pageNext') + ' ›', page + 1, { cls: 'pgnav', disabled: page >= pages });
  });
  document.querySelectorAll('[data-newspageinfo]').forEach((el) => {
    el.textContent = total ? t('nw.pageInfo', { page, pages, total }) : '';
  });
}

function applyNewsFilter(): void {
  const cards = newsCards();
  if (!cards.length) return;
  const list = filteredNews(cards);
  const pages = Math.max(1, Math.ceil(list.length / NEWS_PER_PAGE));
  if (newsPage > pages) newsPage = pages;
  if (newsPage < 1) newsPage = 1;
  const from = (newsPage - 1) * NEWS_PER_PAGE;
  const to = from + NEWS_PER_PAGE;
  cards.forEach((c) => {
    c.hidden = true;
  });
  list.slice(from, to).forEach((c) => {
    c.hidden = false;
  });
  const empty = document.querySelector<HTMLElement>('[data-newsempty]');
  if (empty) empty.hidden = list.length > 0;
  renderPager(newsPage, pages, list.length);
}

function gotoNewsPage(pg: number): void {
  newsPage = pg;
  applyNewsFilter();
  const anchor = document.querySelector('[data-newspager]');
  if (anchor) anchor.scrollIntoView({ block: 'start' });
}

/* ---------------- bookmarks ---------------- */
function initBookmarks(disposers: (() => void)[]): void {
  /* Only people/scenes/episodes (buttons) and bookmarks (list)
     need the full bookmark data; skip the chunk elsewhere. */
  const needed =
    document.getElementById('bmList') ||
    document.querySelector('#view-people .subpanel, #scenegrid .scene, #eplist details.ep');
  if (!needed) return;
  let disposed = false;
  disposers.push(() => {
    disposed = true;
  });
  void ensureBookmarks().then(() => {
    if (!disposed) initBookmarksInner(disposers);
  });
}

function initBookmarksInner(disposers: (() => void)[]): void {
  let saved = loadBookmarks();
  const isSaved = (id: string) => saved.includes(id);
  const persist = () => {
    try {
      localStorage.setItem(BM_KEY, JSON.stringify(saved));
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('eva:bookmarks'));
  };

  /* Collect bookmarkable elements on this page (same ids as original). */
  const items: Record<string, { kind: string; el: Element; panelId?: string }> = {};
  document
    .querySelectorAll('#view-people .subpanel[id^="p-"]')
    .forEach((panel) => {
      const person = panel.querySelector('.person');
      if (!person) return;
      items['person:' + panel.id.slice(2)] = {
        kind: 'people',
        el: person,
        panelId: panel.id,
      };
    });
  document.querySelectorAll('#scenegrid .scene').forEach((card, idx) => {
    const cb = card.querySelector('[data-copykey]');
    const key = cb
      ? cb.getAttribute('data-copykey')!.replace(/\.copy$/, '')
      : 'sc' + (idx + 1);
    items['scene:' + key] = { kind: 'scenes', el: card };
  });
  document.querySelectorAll('#eplist details.ep').forEach((ep, idx) => {
    const no = ep.querySelector('summary [data-i18n$=".no"]');
    const key = no
      ? no.getAttribute('data-i18n')!.replace(/\.no$/, '')
      : 'ep' + (idx + 1);
    items['ep:' + key] = { kind: 'episodes', el: ep };
  });

  const bmBtns: HTMLButtonElement[] = [];
  Object.keys(items).forEach((id) => {
    if (items[id].el.querySelector('[data-bmid]')) return;
    const it = items[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bmbtn';
    b.setAttribute('data-bmid', id);
    b.innerHTML = '<span class="star" aria-hidden="true">☆</span><span class="bmtx"></span>';
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      saved = isSaved(id) ? saved.filter((x) => x !== id) : [...saved, id];
      persist();
      refresh();
    });
    if (it.kind === 'people') {
      const h = it.el.querySelector('h3');
      if (h?.parentNode) h.parentNode.insertBefore(b, h.nextSibling);
      else it.el.appendChild(b);
    } else if (it.kind === 'scenes') {
      const copy = it.el.querySelector('.copybtn');
      if (copy?.parentNode) {
        const row = document.createElement('div');
        row.className = 'bmrow';
        copy.parentNode.insertBefore(row, copy);
        row.appendChild(copy);
        row.appendChild(b);
      } else it.el.appendChild(b);
    } else {
      const sum = it.el.querySelector('summary');
      const chev = sum?.querySelector('.chev');
      if (sum) sum.insertBefore(b, chev ?? null);
    }
    bmBtns.push(b);
  });

  let clearArmed = false;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;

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
    } else {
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

  function renderList(): void {
    const wrap = document.getElementById('bmList');
    if (!wrap) return;
    const li = langIndex(eva.lang);
    wrap.innerHTML = '';
    const valid = saved.filter((id) => !!BOOKMARKS[id]);
    const cnt = document.getElementById('bmCount');
    if (cnt) cnt.textContent = valid.length ? t('bm.count', { n: valid.length }) : '';
    const clearBtn = document.getElementById('bmClear') as HTMLButtonElement | null;
    if (clearBtn) {
      clearBtn.hidden = !valid.length;
      if (!clearArmed) {
        const span = clearBtn.querySelector('span');
        if (span) span.textContent = t('bm.clear');
      }
    }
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
    (['people', 'scenes', 'episodes'] as const).forEach((kind) => {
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
        const card = document.createElement('article');
        card.className = 'bmitem';
        if (d.img) {
          const im = document.createElement('img');
          im.src = d.img;
          im.alt = d.alt[li] ?? d.title[li];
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
        h.textContent = d.title[li];
        const sub = document.createElement('p');
        sub.className = 'sub';
        sub.textContent = d.sub[li];
        const acts = document.createElement('div');
        acts.className = 'acts';
        const go = document.createElement('button');
        go.type = 'button';
        go.textContent = t('bm.goto');
        go.setAttribute('aria-label', t('bm.goto') + ' ' + d.title[li]);
        go.addEventListener('click', () => gotoItem(id));
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'rm';
        rm.textContent = '★ ' + t('bm.remove');
        rm.setAttribute('aria-label', t('bm.removeLabel', { title: d.title[li] }));
        rm.addEventListener('click', () => {
          saved = saved.filter((x) => x !== id);
          persist();
          refresh();
        });
        acts.appendChild(go);
        acts.appendChild(rm);
        tx.appendChild(k);
        tx.appendChild(h);
        tx.appendChild(sub);
        tx.appendChild(acts);
        card.appendChild(tx);
        list.appendChild(card);
      });
      wrap.appendChild(list);
    });
  }

  function refresh(): void {
    const li = langIndex(eva.lang);
    bmBtns.forEach((b) => {
      const id = b.getAttribute('data-bmid')!;
      const on = isSaved(id);
      const d = BOOKMARKS[id];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.querySelector('.star')!.textContent = on ? '★' : '☆';
      b.querySelector('.bmtx')!.textContent = on ? t('bm.saved') : t('bm.add');
      b.setAttribute(
        'aria-label',
        t(on ? 'bm.removeLabel' : 'bm.addLabel', { title: d ? d.title[li] : id }),
      );
    });
    renderList();
  }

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
    saved = [];
    persist();
    refresh();
  });

  const onLang = () => refresh();
  eva.onLangCallbacks.add(onLang);
  disposers.push(() => eva.onLangCallbacks.delete(onLang));
  refresh();
}

/* ---------------- spoiler marking (original key lists) ---------------- */
function markSpoilers(): void {
  document
    .querySelectorAll(
      'details.chapter .body, #tl article p, #a-endings table, #a-themes .card p, .term > p, #view-manga table',
    )
    .forEach((el) => el.classList.add('spoil'));
  const SPOIL_DT: Record<string, boolean> = {
    'pp.dtWound': true, 'pp.dtCore': true, 'pp.dtRel': true,
    'pp.dtChoice': true, 'pp.dtVer': true,
  };
  document.querySelectorAll('.person dt').forEach((dt) => {
    const span = dt.querySelector('[data-i18n]');
    if (span && SPOIL_DT[span.getAttribute('data-i18n')!]) {
      const dd = dt.nextElementSibling;
      if (dd) dd.classList.add('spoil');
    }
  });
  const SPOIL_KEYS: Record<string, boolean> = {};
  [
    'home.vLoopP', 'home.vLoopCap', 'home.vTvCap', 'home.vReCap', 'home.galKaworu',
    'ep14.main', 'ep14.cap', 'ep15.main', 'ep15.cap', 'ep16.main', 'ep16.cap',
    'ep17.main', 'ep17.cap', 'ep18.main', 'ep18.cap', 'ep19.main', 'ep19.cap',
    'ep20.main', 'ep20.cap', 'ep21.main', 'ep21.cap', 'ep22.main', 'ep22.cap',
    'ep23.main', 'ep23.cap', 'ep24.main', 'ep24.cap', 'ep25.main', 'ep25.cap',
    'ep26.main', 'ep26.cap', 'ep.gal4',
    'cx.lead', 'cx.bardiel.desc', 'cx.arael.desc', 'cx.armisael.desc',
    'cx.tabris.desc', 'cx.lilith.desc', 'cx.unit01.desc', 'cx.unit02.desc',
    'cx.unit03.desc', 'cx.mp.desc', 'cx.mark06.desc', 'cx.unit13.desc',
    'cx.seele.desc', 'cx.wille.desc', 'cx.terminal.desc', 'cx.lcl.desc',
    'cx.village.desc',
    'pp.rei.role', 'pp.kaworu.role', 'pp.yui.role', 'pp.misato.role',
    'pp.rei.one', 'pp.kaworu.one', 'pp.yui.one',
    'sup.ritsuko.body', 'sup.kaji.body', 'sup.fuyutsuki.body', 'sup.toji.body',
    'sup.kensuke.body', 'sup.keel.body',
    'mg.007', 'mg.013', 'mg.gal2', 'mg.gal4',
    'bh.004', 'bh.017', 'bh.042', 'bh.046', 'bh.058',
    'an.092', 'an.093', 'an.094', 'an.095', 'an.096', 'an.097',
  ].forEach((k) => {
    SPOIL_KEYS[k] = true;
  });
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    if (!SPOIL_KEYS[el.getAttribute('data-i18n')!]) return;
    const block = el.closest('p,li,figcaption,dd,td');
    (block || el).classList.add('spoil');
  });
}

/* ---------------- jump handling ---------------- */
function handleJump(jump: JumpTarget): void {
  if (jump.sub) activateSub(jump.sub);
  let target: Element | null = null;
  if (jump.searchIdx != null) {
    target = document.querySelector('[data-search-idx="' + jump.searchIdx + '"]');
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
  if (!target) return;
  target.classList.remove('hide');
  /* News cards are paged: bring the target card's page into view.
     (The original left off-page cards hidden after a search jump;
     this makes the jump land where the reader expects.) */
  if (target.classList.contains('newscard') && target.hasAttribute('data-newscat')) {
    const cards = newsCards();
    const pos = cards.indexOf(target as HTMLElement);
    if (pos >= 0) {
      newsCat = 'all';
      newsRegion = 'all';
      document.querySelectorAll('.seg button[data-newsfilter]').forEach((x) => {
        x.setAttribute(
          'aria-pressed',
          x.getAttribute('data-newsfilter') === 'all' ? 'true' : 'false',
        );
      });
      document.querySelectorAll('.seg button[data-regionfilter]').forEach((x) => {
        x.setAttribute(
          'aria-pressed',
          x.getAttribute('data-regionfilter') === 'all' ? 'true' : 'false',
        );
      });
      newsPage = Math.floor(pos / NEWS_PER_PAGE) + 1;
      applyNewsFilter();
    }
  }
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

  /* Collab region filter (same region codes/labels as news).
     A specific region searches across every category: all panels
     show, non-matching cards and empty panels hide. Choosing a
     category tab resets the region to all. */
  const collabRegionBtns = document.querySelectorAll(
    '#view-collab .seg button[data-collabregion]',
  );
  if (collabRegionBtns.length) {
    const applyCollabRegion = (region: string) => {
      collabRegionBtns.forEach((x) => {
        x.setAttribute(
          'aria-pressed',
          x.getAttribute('data-collabregion') === region ? 'true' : 'false',
        );
      });
      document
        .querySelectorAll('#view-collab .collabcard')
        .forEach((card) => {
          const ok =
            region === 'all' ||
            (card.getAttribute('data-region') || '')
              .split(' ')
              .includes(region);
          card.classList.toggle('hide', !ok);
        });
      if (region !== 'all') {
        document
          .querySelectorAll('#view-collab .subpanel')
          .forEach((panel) => {
            const any = panel.querySelector('.collabcard:not(.hide)');
            (panel as HTMLElement).hidden = !any;
          });
        document
          .querySelectorAll(
            '.seg button[data-group="collab"][data-target]',
          )
          .forEach((x) => x.setAttribute('aria-pressed', 'false'));
      }
      window.dispatchEvent(new CustomEvent('eva:sub', { detail: 'collab-region' }));
    };
    collabRegionBtns.forEach((b) => {
      b.addEventListener('click', () => {
        const region = b.getAttribute('data-collabregion')!;
        if (region === 'all') {
          applyCollabRegion('all');
          const selected =
            document.querySelector(
              '.seg button[data-group="collab"][data-target][aria-pressed="true"]',
            ) ||
            document.querySelector(
              '.seg button[data-group="collab"][data-target]',
            );
          if (selected) activateSub(selected.getAttribute('data-target')!);
        } else {
          applyCollabRegion(region);
        }
      });
    });
    document
      .querySelectorAll('.seg button[data-group="collab"][data-target]')
      .forEach((b) => {
        b.addEventListener('click', () => applyCollabRegion('all'));
      });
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

  /* Cross-view goto buttons inside page content */
  document.querySelectorAll('.view [data-goto]').forEach((el) => {
    el.addEventListener('click', () => {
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
    });
  });

  /* Episode -> codex card jump */
  document.querySelectorAll('button[data-codex]').forEach((b) => {
    b.addEventListener('click', () => {
      requestJump({
        view: 'codex',
        elementId: b.getAttribute('data-codex')!,
        resetFilters: true,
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

  /* Zoomable images (click handling lives in the shell lightbox) */
  document
    .querySelectorAll<HTMLImageElement>('.view img')
    .forEach((img) => wireZoomable(img));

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
  initShare(view);
  /* Ordered masonry for collab/impact card grids (after share
     buttons exist, since they contribute to card height). */
  disposers.push(initOrderedMasonry());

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

  /* News filter + pager */
  if (document.getElementById('newsGrid')) {
    if (opts.newsPage != null) newsPage = opts.newsPage;
    document.querySelectorAll('.seg button[data-newsfilter]').forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        b.getAttribute('data-newsfilter') === newsCat ? 'true' : 'false',
      );
      b.addEventListener('click', () => {
        newsCat = b.getAttribute('data-newsfilter')!;
        newsPage = 1;
        document.querySelectorAll('.seg button[data-newsfilter]').forEach((x) => {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        applyNewsFilter();
      });
    });
    document.querySelectorAll('.seg button[data-regionfilter]').forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        b.getAttribute('data-regionfilter') === newsRegion ? 'true' : 'false',
      );
      b.addEventListener('click', () => {
        newsRegion = b.getAttribute('data-regionfilter')!;
        newsPage = 1;
        document.querySelectorAll('.seg button[data-regionfilter]').forEach((x) => {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        applyNewsFilter();
      });
    });
    applyNewsFilter();
  }

  /* Bookmarks (buttons on people/scenes/episodes, list on bookmarks) */
  initBookmarks(disposers);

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
        disposeMap = mod.mountPilgrimageMap(
          placesData as never,
          jumpToCard,
        );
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
