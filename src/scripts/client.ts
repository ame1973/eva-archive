/**
 * Vanilla-JS shell behaviour + per-page runtime wiring.
 *
 * The shell markup is server-rendered in the URL's language
 * (src/components/SiteShell.astro), so language switching and view
 * navigation are full-page navigations to the equivalent URL.
 * Behaviour: nav/subnav/breadcrumb, sharded search, spoiler
 * toggle, font size, bookmark badge, mobile tools panel, lightbox,
 * back-to-top, report modal (lib/report.ts), and the per-page
 * runtime (lib/page-runtime.ts) with the same eva-nav / eva-jump /
 * scroll-position sessionStorage semantics. localStorage keys are
 * unchanged (eva-lang, eva-font-size, eva-bookmarks-v1,
 * eva-reports-v1).
 */
import {
  escHtml,
  eva,
  readScrollPos,
  reducedMotion,
  requestJump,
  saveScrollPos,
  t,
  takePendingJump,
  type NavigateOptions,
} from '../../lib/eva';
import { CLOSE_SVG } from '../../lib/icons';
import { isLang, type Lang } from '../../lib/i18n';
import {
  localizedPath,
  pathInLang,
  splitLocalePath,
} from '../../lib/locale';
import {
  GROUPS,
  GROUP_LABEL,
  GROUP_OF,
  VIEWS,
  viewPath,
} from '../../lib/navigation';
import { bookmarkCount, initPageRuntime } from '../../lib/page-runtime';

/* Slim pages (detail / news pagination) load the shell top from
   the cached per-language asset; the footer is appended here,
   before any shell control is wired below. View pages render the
   whole shell server-side and have no __evaShell. */
declare global {
  interface Window {
    __evaShell?: {
      foot: () => void;
      side: {
        related: string;
        latest: string;
        random: string;
        shuffle: string;
        viewAll: string;
        sections: Record<string, string>;
      };
    };
  }
}
window.__evaShell?.foot();

const main = document.getElementById('main');
const view = main?.getAttribute('data-view') ?? 'home';
const shellView = main?.getAttribute('data-shell-view') ?? view;
const newsPageAttr = main?.getAttribute('data-news-page');
const newsPage = newsPageAttr ? Number(newsPageAttr) : undefined;
const lang = (document.documentElement.getAttribute('data-lang') ??
  'en') as Lang;

eva.lang = lang;
eva.view = view;

/* ---------------- JS-only overlays (injected, not server-rendered) ----
   The report modal and lightbox only exist with JS, so their markup
   is built here instead of shipping in every generated page. The
   report module itself loads on first use. */
function injectOverlays(): void {
  if (document.getElementById('rpModal')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML =
    '<div class="rpmodal" id="rpModal" hidden role="dialog" aria-modal="true" aria-labelledby="rpTitle">' +
    '<div class="rppanel">' +
    '<h2 id="rpTitle"><span>' + escHtml(t('rp.title')) + '</span></h2>' +
    '<p class="lead"><span>' + escHtml(t('rp.lead')) + '</span></p>' +
    '<div class="rpfield"><span class="rplabel" id="rpTypeLabel"><span>' +
    escHtml(t('rp.type')) + '</span></span>' +
    '<div class="seg tight" role="group" aria-labelledby="rpTypeLabel" style="margin: 0">' +
    '<button data-rptype="content" aria-pressed="true"><span>' + escHtml(t('rp.tContent')) + '</span></button>' +
    '<button data-rptype="trans" aria-pressed="false"><span>' + escHtml(t('rp.tTrans')) + '</span></button>' +
    '<button data-rptype="link" aria-pressed="false"><span>' + escHtml(t('rp.tLink')) + '</span></button>' +
    '<button data-rptype="other" aria-pressed="false"><span>' + escHtml(t('rp.tOther')) + '</span></button>' +
    '</div></div>' +
    '<div class="rpfield"><label for="rpPage"><span>' + escHtml(t('rp.page')) + '</span></label>' +
    '<select id="rpPage"></select></div>' +
    '<div class="rpfield"><label for="rpQuote"><span>' + escHtml(t('rp.quote')) + '</span></label>' +
    '<textarea id="rpQuote" rows="3" placeholder="' + escHtml(t('rp.quotePh')) + '"></textarea></div>' +
    '<div class="rpfield"><label for="rpDetail"><span>' + escHtml(t('rp.detail')) + '</span></label>' +
    '<textarea id="rpDetail" rows="4" placeholder="' + escHtml(t('rp.detailPh')) + '"></textarea></div>' +
    '<div class="rpactions">' +
    '<button class="gotobtn" id="rpGithub" style="margin: 0"><span>' + escHtml(t('rp.github')) + '</span></button>' +
    '<button class="shufflebtn" id="rpCopy"><span>' + escHtml(t('rp.copy')) + '</span></button>' +
    '<button class="shufflebtn" id="rpSave"><span>' + escHtml(t('rp.save')) + '</span></button>' +
    '<button class="shufflebtn" id="rpClose"><span>' + escHtml(t('rp.close')) + '</span></button>' +
    '</div>' +
    '<p class="rpstatus" id="rpStatus" aria-live="polite"></p>' +
    '<p class="rpnote"><span>' + escHtml(t('rp.ghNote')) + '</span></p>' +
    '<div class="rpfield"><span class="rplabel"><span>' + escHtml(t('rp.listTitle')) + '</span></span>' +
    '<div class="rplist" id="rpList"></div></div>' +
    '</div></div>' +
    '<div class="lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="' +
    escHtml(t('ui.lbLabel')) + '">' +
    '<div class="lbtop"><span class="lbcount" id="lbCount"></span>' +
    '<span class="lbhint"><span>' + escHtml(t('ui.lbHint')) + '</span></span>' +
    '<button class="lbclose" id="lbClose" aria-label="' + escHtml(t('ui.lbClose')) + '">' + CLOSE_SVG + '</button></div>' +
    '<div class="lbstage" id="lbStage">' +
    '<button class="lbnav lbprev" id="lbPrev" aria-label="' + escHtml(t('ui.lbPrev')) +
    '" style="display: none">‹</button>' +
    '<img id="lbImg" alt="" draggable="false" />' +
    '<button class="lbnav lbnext" id="lbNext" aria-label="' + escHtml(t('ui.lbNext')) +
    '" style="display: none">›</button>' +
    '</div><p class="lbcap" id="lbCap"></p></div>';
  while (wrap.firstChild) document.body.appendChild(wrap.firstChild);
}
injectOverlays();

/* The report module is lazy-loaded on first use, so every entry
   point must be able to trigger that load: the toolbar button and
   any in-page [data-report-open] button (about / sources). The
   handlers inside lib/report.ts only exist after initReport(), so
   the first click loads the module and re-clicks the same trigger
   to open the modal. reportState is already 'ready' by then, so
   these bootstrap handlers no-op on the re-click (and on every
   later click, which report.ts handles itself) — no double init,
   no double open. A failed load resets to 'idle' so the next
   click retries. */
let reportState: 'idle' | 'loading' | 'ready' = 'idle';
function loadReport(trigger: HTMLElement): void {
  if (reportState !== 'idle') return;
  reportState = 'loading';
  void import('../../lib/report')
    .then((m) => {
      m.initReport();
      reportState = 'ready';
      const target = trigger.isConnected
        ? trigger
        : document.getElementById('rpToolbar');
      target?.click();
    })
    .catch(() => {
      reportState = 'idle';
    });
}
document.getElementById('rpToolbar')?.addEventListener('click', (e) => {
  loadReport(e.currentTarget as HTMLElement);
});
document.addEventListener('click', (e) => {
  const target = e.target;
  if (!(target instanceof Element)) return;
  const trigger = target.closest<HTMLElement>('[data-report-open]');
  if (trigger) loadReport(trigger);
});

/* ---------------- navigation (full-page) ---------------- */

function navigate(
  target: string,
  targetSub?: string | null,
  opts: NavigateOptions = {},
): void {
  let dest = target;
  let destSub = targetSub ?? null;
  if (dest === 'timeline') {
    dest = 'behind';
    destSub = destSub || 'behind-timeline';
  }
  if (!VIEWS.includes(dest)) dest = 'home';
  const atListing = splitLocalePath(location.pathname).path === viewPath(dest);
  if (dest === shellView && atListing) {
    if (destSub) {
      eva.activateSub?.(destSub);
      const h = '#' + dest + '/' + destSub;
      if (location.hash !== h) history.pushState(null, '', h);
    } else if (location.hash || location.search) {
      /* Breadcrumb / subnav / group click back to this view's
         plain listing: drop the sub-panel hash or filter query
         so the click visibly resets to the default selection
         instead of only scrolling (which read as "not
         clickable" when already at the top). */
      saveScrollPos(dest, 0);
      location.assign(viewPath(dest, lang));
      return;
    }
    if (!opts.keepScroll) {
      saveScrollPos(dest, 0);
      window.scrollTo(0, 0);
    }
    return;
  }
  saveScrollPos(shellView, window.scrollY);
  try {
    sessionStorage.setItem(
      'eva-nav',
      JSON.stringify({
        view: dest,
        keepScroll: !!opts.keepScroll,
        restore: !destSub && !opts.jump && !opts.keepScroll,
      }),
    );
  } catch {
    /* ignore */
  }
  location.assign(
    viewPath(dest, lang) + (destSub ? '#' + dest + '/' + destSub : ''),
  );
}
eva.navigate = navigate;

/* Shell navigation links (brand, groups, subnav, breadcrumb,
   footer). They are real <a href> so crawlers, no-JS readers and
   middle-click work; a plain left click keeps the navigate()
   semantics (scroll save/restore, same-view reset). */
document.addEventListener('click', (e) => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return;
  const target = e.target as Element;
  /* Only shell nav group links: in-page .seg switches reuse
     data-group for their panel group (e.g. collab categories). */
  const groupBtn = target.closest?.('.mainnav a[data-group]');
  if (groupBtn) {
    e.preventDefault();
    /* A group button always goes to the group's first view, even
       when the current page is another view in the same group
       (e.g. About -> the home/info group): treating "same group"
       as scroll-to-top made those buttons look unclickable. When
       already on the first view, navigate() resets/scrolls. */
    const g = groupBtn.getAttribute('data-group') ?? 'home';
    navigate(GROUPS[g][0][0], null, {});
    return;
  }
  const gotoBtn = target.closest?.('a[data-goto]');
  if (gotoBtn) {
    e.preventDefault();
    navigate(gotoBtn.getAttribute('data-goto') ?? 'home', null, {});
  }
});

/* Internal content links are plain anchors in the server-rendered
   HTML. An unprefixed link met while reading another language is
   rewritten into the current language rather than dropping the
   reader into English; scroll position is saved for restoration. */
document.addEventListener('click', (e) => {
  if (
    e.defaultPrevented ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey
  ) {
    return;
  }
  const a = (e.target as Element).closest?.(
    'a[href]',
  ) as HTMLAnchorElement | null;
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
  const href = a.getAttribute('href') ?? '';
  if (!href.startsWith('/') || href.startsWith('//')) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin) return;
  const { lang: urlLang, path } = splitLocalePath(url.pathname);
  if (urlLang && urlLang !== lang) return;
  const DETAIL_SECTIONS = ['news', 'codex', 'impact', 'collab', 'scenes', 'people'];
  const segs = path.split('/').filter(Boolean);
  const isRoute =
    segs.length === 0 ||
    (segs.length === 1 && VIEWS.includes(segs[0])) ||
    (segs.length === 2 && DETAIL_SECTIONS.includes(segs[0]));
  if (!isRoute) return;
  const targetPath = urlLang ? url.pathname : pathInLang(url.pathname, lang);
  saveScrollPos(shellView, window.scrollY);
  if (targetPath === location.pathname && !url.hash) {
    e.preventDefault();
    window.scrollTo(0, 0);
    return;
  }
  if (targetPath !== url.pathname) {
    e.preventDefault();
    location.assign(targetPath + url.search + url.hash);
  }
});

/* ---------------- breadcrumb sub-panel label ---------------- */

const group = GROUP_OF[shellView] ?? 'home';
const curItem = GROUPS[group].find((it) => it[0] === shellView);

function renderCrumb(sub: string | null): void {
  const crumb = document.getElementById('crumb');
  if (!crumb || shellView === 'home') return;
  const btn = sub
    ? document.querySelector('.seg button[data-target="' + sub + '"]')
    : null;
  const subLabel = btn
    ? (btn.textContent ?? '').replace(/\s+/g, ' ').trim()
    : '';
  const mkBtn = (goto: string, label: string) => {
    const b = document.createElement('a');
    b.href = viewPath(goto, lang);
    b.setAttribute('data-goto', goto);
    b.textContent = label;
    return b;
  };
  const sep = () => {
    const s = document.createElement('span');
    s.className = 'sep';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = '›';
    return s;
  };
  crumb.replaceChildren(
    mkBtn('home', t('sub.home')),
    sep(),
    mkBtn(GROUPS[group][0][0], t(GROUP_LABEL[group])),
    sep(),
  );
  /* Leaf below the view level: a sub-panel selection, a detail
     page's own title, or a news pagination page number. With a
     leaf present the view level is a button back to the listing
     (on detail pages it used to be the current-page span, so the
     section name was not clickable). */
  const leaf =
    sub && subLabel
      ? subLabel
      : main?.getAttribute('data-crumb-title') ||
        (newsPage && newsPage > 1 ? String(newsPage) : '');
  if (leaf) {
    const cur = document.createElement('span');
    cur.className = 'sub';
    cur.setAttribute('aria-current', 'page');
    cur.textContent = leaf;
    crumb.append(mkBtn(shellView, curItem ? t(curItem[1]) : ''), sep(), cur);
  } else {
    const cur = document.createElement('span');
    cur.className = 'cur';
    cur.setAttribute('aria-current', 'page');
    cur.textContent = curItem ? t(curItem[1]) : '';
    crumb.append(cur);
  }
}
window.addEventListener('eva:sub', (e) => {
  renderCrumb((e as CustomEvent<string>).detail);
});

/* Centre the active subnav tab when it overflows, and show the
   overflow affordance: tappable arrows
   flanking the row in normal flow, so they never overlay the
   tabs, and only while the tabs do not fit the available width
   (the row's scrollbar is hidden, so otherwise nothing reads as
   scrollable). The wrap/arrows are injected here rather than
   server-rendered into every page. */
{
  const nav = document.getElementById('subnav');
  if (nav) {
    const wrap = document.createElement('div');
    wrap.className = 'subnavwrap';
    nav.parentNode?.insertBefore(wrap, nav);
    const mkArrow = (dir: 1 | -1, labelKey: string, glyph: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className =
        'subnavarrow ' + (dir < 0 ? 'subnavarrow-left' : 'subnavarrow-right');
      b.setAttribute('aria-label', t(labelKey));
      b.textContent = glyph;
      b.addEventListener('click', () => {
        nav.scrollBy({ left: dir * nav.clientWidth * 0.7, behavior: 'smooth' });
      });
      return b;
    };
    const leftArrow = mkArrow(-1, 'ui.subNavPrev', '‹');
    const rightArrow = mkArrow(1, 'ui.subNavNext', '›');
    wrap.append(leftArrow, nav, rightArrow);
    const updateEdges = () => {
      /* Fit is judged against the wrap's full width, not the row's
         current width: showing the arrows shrinks the row, and
         judging by the shrunken width would keep them up in the
         band where the tabs alone would have fitted. */
      const overflow = nav.scrollWidth > wrap.clientWidth + 4;
      const max = nav.scrollWidth - nav.clientWidth;
      wrap.toggleAttribute('data-overflow', overflow);
      leftArrow.disabled = nav.scrollLeft <= 4;
      rightArrow.disabled = nav.scrollLeft >= max - 4;
    };
    /* Show/hide the arrows first so centring uses the row's final
       width, then refresh the arrows' enabled state. */
    updateEdges();
    const active = nav.querySelector<HTMLElement>(
      'button[aria-current="page"]',
    );
    if (active && nav.scrollWidth > nav.clientWidth) {
      const target =
        active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
      nav.scrollLeft = Math.max(0, target);
    }
    updateEdges();
    nav.addEventListener('scroll', updateEdges, { passive: true });
    window.addEventListener('resize', updateEdges);
    requestAnimationFrame(updateEdges);
    setTimeout(updateEdges, 350);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(updateEdges).observe(nav);
    }
  }
}

/* ---------------- toolbar: tools / spoiler / font / language -------- */

const toolsToggle = document.querySelector<HTMLButtonElement>('.toolstoggle');
const toolPanel = document.getElementById('toolPanel');
toolsToggle?.addEventListener('click', () => {
  const open = toolPanel?.getAttribute('data-open') !== 'true';
  toolPanel?.setAttribute('data-open', String(open));
  toolsToggle.setAttribute('aria-expanded', String(open));
});

let showSpoilers = true;
document.getElementById('spoilToggle')?.addEventListener('click', () => {
  showSpoilers = !showSpoilers;
  eva.showSpoilers = showSpoilers;
  document.body.classList.toggle('hide-spoil', !showSpoilers);
  const btn = document.getElementById('spoilToggle');
  btn?.setAttribute('aria-pressed', String(showSpoilers));
  const label = document.getElementById('spoilLabel');
  if (label) label.textContent = showSpoilers ? t('ui.spoilerOn') : t('ui.spoilerOff');
  const spoilTag = document.getElementById('spoilTag');
  if (spoilTag) {
    spoilTag.textContent = showSpoilers
      ? t('ui.spoilerAll')
      : t('ui.spoilerHidden');
  }
  if (showSpoilers) {
    document
      .querySelectorAll('.spoil.revealed')
      .forEach((el) => el.classList.remove('revealed'));
  }
  if (searchPromise) void searchPromise.then((m) => m.refreshSearch());
});

function syncFontButtons(): void {
  const saved = document.documentElement.getAttribute('data-font');
  const size = saved === 'small' || saved === 'large' ? saved : 'medium';
  document
    .querySelectorAll<HTMLButtonElement>('.fontseg button[data-fontsize]')
    .forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        String(b.getAttribute('data-fontsize') === size),
      );
    });
}
syncFontButtons();
document
  .querySelectorAll<HTMLButtonElement>('.fontseg button[data-fontsize]')
  .forEach((b) => {
    b.addEventListener('click', () => {
      const size = b.getAttribute('data-fontsize') ?? 'medium';
      if (size === 'small' || size === 'large') {
        document.documentElement.setAttribute('data-font', size);
      } else {
        document.documentElement.removeAttribute('data-font');
      }
      try {
        localStorage.setItem('eva-font-size', size);
      } catch {
        /* ignore */
      }
      syncFontButtons();
    });
  });

document
  .getElementById('langSel')
  ?.addEventListener('change', (e) => {
    const next = (e.target as HTMLSelectElement).value;
    if (!isLang(next)) return;
    try {
      localStorage.setItem('eva-lang', next);
    } catch {
      /* ignore */
    }
    const target =
      pathInLang(location.pathname, next) + location.search + location.hash;
    if (target !== location.pathname + location.search + location.hash) {
      saveScrollPos(shellView, window.scrollY);
      location.assign(target);
    }
  });

/* ---------------- bookmark badge ---------------- */

function syncBookmarkBadge(): void {
  const badge = document.getElementById('bmBadge');
  if (!badge) return;
  const count = bookmarkCount();
  badge.textContent = String(count);
  badge.hidden = count === 0;
}
syncBookmarkBadge();
window.addEventListener('eva:bookmarks', syncBookmarkBadge);
window.addEventListener('storage', (e) => {
  if (e.key === 'eva-bookmarks-v1' || e.key === null) syncBookmarkBadge();
});

/* ---------------- back-to-top + scroll tracking ---------------- */

const backTop = document.getElementById('backTop');
backTop?.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
});
{
  let tick = false;
  window.addEventListener(
    'scroll',
    () => {
      if (tick) return;
      tick = true;
      requestAnimationFrame(() => {
        tick = false;
        const visible = window.scrollY > 600;
        if (backTop) {
          backTop.hidden = !visible;
          backTop.classList.toggle('show', visible);
        }
        saveScrollPos(shellView, window.scrollY);
      });
    },
    { passive: true },
  );
}


/* ---------------- lightbox (lazy) ---------------- */

/* Thin trigger only: the lightbox itself is a lazy chunk
   (lib/lightbox.ts) loaded on the first zoomable-image
   click/keypress. The exclusion rule mirrors lbExcluded there
   (and wireZoomable in lib/page-runtime.ts) so excluded images
   never trigger the download. */
const LB_EXCLUDE = '.hero, .detailside, #bmList, .lightbox, a[href]';
function lbTriggerExcluded(img: HTMLImageElement): boolean {
  if (img.closest(LB_EXCLUDE)) return true;
  return (
    !img.closest('.detailcard') &&
    !!img.closest('.newscard, .collabcard, .impactcard')
  );
}
let lightboxPromise: Promise<typeof import('../../lib/lightbox')> | null =
  null;
function openLightboxLazy(img: HTMLImageElement): void {
  lightboxPromise ??= import('../../lib/lightbox');
  void lightboxPromise
    .then((m) => m.openLightbox(img))
    .catch(() => {
      lightboxPromise = null;
    });
}
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  const img = target.closest?.('.view img') as HTMLImageElement | null;
  if (!img || lbTriggerExcluded(img)) return;
  if (
    document.body.classList.contains('hide-spoil') &&
    img.closest('.spoil:not(.revealed)')
  ) {
    return; /* spoiler reveal handles this click first */
  }
  openLightboxLazy(img);
});
document.addEventListener('keydown', (e) => {
  const target = e.target as Element;
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    target.tagName === 'IMG' &&
    target.closest('.view') &&
    !lbTriggerExcluded(target as HTMLImageElement)
  ) {
    e.preventDefault();
    openLightboxLazy(target as HTMLImageElement);
  }
});
/* ---------------- search (lazy) ---------------- */

/* Thin trigger only: the search UI is a lazy chunk
   (lib/search-ui.ts) loaded on first focus/input; the sharded
   index still downloads only once the reader types. */
const searchInputEl = document.getElementById(
  'search',
) as HTMLInputElement | null;
let searchPromise: Promise<typeof import('../../lib/search-ui')> | null =
  null;
function loadSearch(): Promise<typeof import('../../lib/search-ui')> {
  searchPromise ??= import('../../lib/search-ui').then((m) => {
    m.initSearch(shellView);
    return m;
  });
  return searchPromise;
}
searchInputEl?.addEventListener('focus', () => {
  void loadSearch()
    .then((m) => m.activateSearch())
    .catch(() => {
      searchPromise = null;
    });
});
searchInputEl?.addEventListener('input', () => {
  void loadSearch()
    .then((m) => m.syncSearchInput())
    .catch(() => {
      searchPromise = null;
    });
});
/* ---------------- per-page runtime + entry semantics ---------------- */

await initPageRuntime(view, { newsPage });

/* Honour (in order) a pending cross-page jump, a sub-panel hash, or
   scroll restoration, in that order. */
{
  const jump = takePendingJump(view);
  const hash = location.hash.replace('#', '');
  const hashParts = hash.split('/');
  const hashSub =
    hashParts.length === 2 && hashParts[0] === view
      ? hashParts[1]
      : hashParts.length === 1 && hashParts[0]
        ? hashParts[0]
        : null;

  let nav: { view?: string; keepScroll?: boolean; restore?: boolean } | null =
    null;
  try {
    const raw = sessionStorage.getItem('eva-nav');
    if (raw) nav = JSON.parse(raw);
    sessionStorage.removeItem('eva-nav');
  } catch {
    nav = null;
  }
  const fromNav = nav?.view === view || nav?.view === shellView;

  if (jump) {
    if (jump.bookmarkId && !document.querySelector('[data-bmid]')) {
      window.addEventListener('eva:bookmarks-ready', () => eva.handleJump?.(jump), { once: true });
    } else eva.handleJump?.(jump);
  } else if (hashSub && document.getElementById(hashSub)?.matches('.cast-grid > .subpanel, #eplist > details.ep')) {
    eva.activateSub?.(hashSub);
  } else if (
    hashSub &&
    document.querySelector('.seg button[data-target="' + hashSub + '"]')
  ) {
    eva.activateSub?.(hashSub);
    if (!fromNav || !nav?.keepScroll) window.scrollTo(0, 0);
  } else if (fromNav && nav?.keepScroll) {
    /* keep current scroll position */
  } else if (fromNav && nav?.restore) {
    const y = readScrollPos(shellView);
    window.scrollTo(0, y ?? 0);
  } else if (fromNav) {
    window.scrollTo(0, 0);
  }
  /* Direct load / refresh: leave scroll where the browser put it. */
  /* Always re-render: detail / pagination pages need their leaf
     (title / page number) added to the generic shell breadcrumb,
     and multi-group pages need any stale sub label cleared. */
  renderCrumb(eva.sub);
}

/* Legacy hash URLs (#view/sub) from the single-page site. */
{
  const fromHash = () => {
    const h = location.hash.replace('#', '');
    if (!h) return;
    const parts = h.split('/');
    let dest = parts[0];
    let destSub = parts[1] || null;
    if (dest === 'timeline') {
      dest = 'behind';
      destSub = destSub || 'behind-timeline';
    }
    if (!VIEWS.includes(dest)) return;
    if (dest !== shellView) {
      navigate(dest, destSub, {});
    } else if (destSub) {
      eva.activateSub?.(destSub);
    }
  };
  /* The entry block above already honoured a same-view sub hash;
     only cross-view legacy hashes still need the redirect. */
  const h = location.hash.replace('#', '');
  const dest = h.split('/')[0];
  if (dest && dest !== shellView && dest !== view) fromHash();
  window.addEventListener('hashchange', fromHash);
}

/* Cloudflare Web Analytics beacon, injected client-side instead of
   repeating the tag in tens of thousands of pages. Production
   hostname only, so forks and local builds never report into the
   production analytics property. */
if (
  import.meta.env.PROD &&
  location.hostname === 'eva.huanxiang.io' &&
  !document.querySelector('script[src*="cloudflareinsights"]')
) {
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.dataset.cfBeacon = '{"token": "e39f52014d76465b882ba416f86095c4"}';
  document.body.appendChild(beacon);
}

/* ---------------- service worker (production only) ---------------- */

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        /* offline support is progressive enhancement */
      });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
