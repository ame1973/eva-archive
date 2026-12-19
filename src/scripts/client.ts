/**
 * Vanilla-JS shell behaviour + per-page runtime wiring.
 *
 * This is the Astro counterpart of components/SiteShell.tsx and
 * components/PageRuntime.tsx: the shell markup is server-rendered in
 * the URL's language (src/components/SiteShell.astro), so language
 * switching and view navigation are full-page navigations to the
 * equivalent URL instead of React state changes. Everything else is
 * ported as-is: nav/subnav/breadcrumb, sharded search, spoiler
 * toggle, font size, bookmark badge, mobile tools panel, lightbox,
 * back-to-top, report modal (lib/report.ts), and the per-page
 * runtime (lib/page-runtime.ts) with the same eva-nav / eva-jump /
 * scroll-position sessionStorage semantics. localStorage keys are
 * unchanged (eva-lang, eva-font-size, eva-bookmarks-v1,
 * eva-reports-v1).
 */
import {
  eva,
  readScrollPos,
  reducedMotion,
  requestJump,
  saveScrollPos,
  t,
  takePendingJump,
  type NavigateOptions,
} from '../../lib/eva';
import { isLang, langIndex, type Lang } from '../../lib/i18n';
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
import { CATKEY, HOT_KEYWORDS, NEWS_CATKEY, SEARCH_STR } from '../lib/shell';
import {
  decodeSearchShard,
  type SearchEntry,
  type SearchEntryTuple,
} from '../../lib/search-entry';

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
    '<button class="lbclose" id="lbClose" aria-label="' + escHtml(t('ui.lbClose')) + '">✕</button></div>' +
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

/* Shell buttons (brand, groups, subnav, breadcrumb, footer). */
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  /* Only shell nav group buttons: in-page .seg switches reuse
     data-group for their panel group (e.g. collab categories). */
  const groupBtn = target.closest?.('.mainnav button[data-group]');
  if (groupBtn) {
    /* A group button always goes to the group's first view, even
       when the current page is another view in the same group
       (e.g. About -> the home/info group): treating "same group"
       as scroll-to-top made those buttons look unclickable. When
       already on the first view, navigate() resets/scrolls. */
    const g = groupBtn.getAttribute('data-group') ?? 'home';
    navigate(GROUPS[g][0][0], null, {});
    return;
  }
  const gotoBtn = target.closest?.('button[data-goto]');
  if (gotoBtn) {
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
    const b = document.createElement('button');
    b.type = 'button';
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
   overflow affordance ported from the Next shell: tappable arrows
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
  renderSearch();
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


/* ---------------- lightbox ---------------- */

interface LightboxState {
  list: HTMLImageElement[];
  idx: number;
}
let lightbox: LightboxState | null = null;
let lbReturnFocus: Element | null = null;

function captionOf(img: HTMLImageElement): string {
  const fig = img.closest('figure');
  if (fig) {
    const fc = fig.querySelector('figcaption');
    if (fc) return fc.textContent ?? '';
  }
  const card = img.closest('.scene,.cx,.person,.staff,.randompanel');
  if (card) {
    const src = card.querySelector('.src');
    if (src && img.closest('.scene,.randompanel')) return src.textContent ?? '';
    const h = card.querySelector('h3');
    if (h) return h.textContent ?? '';
  }
  return img.getAttribute('alt') || '';
}

/* The 1600px derivative for the lightbox: derived from the CDN
   URL pattern (two-image list cards carry only the 480px URL,
   no srcset), falling back to the largest srcset candidate,
   then the displayed source. */
const CDN_IMG_RE =
  /^(https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/)(?:480|1600)(\/img-[0-9a-f]{32}\.webp)$/;
function fullSrcOf(img: HTMLImageElement): string {
  const src = img.getAttribute('src') || '';
  const cdn = src.match(CDN_IMG_RE);
  if (cdn) return `${cdn[1]}1600${cdn[2]}`;
  const srcset = img.getAttribute('srcset');
  if (srcset) {
    let best = '';
    let bestW = -1;
    for (const part of srcset.split(',')) {
      const [url, descriptor] = part.trim().split(/\s+/);
      const w = descriptor?.endsWith('w')
        ? Number(descriptor.slice(0, -1))
        : 0;
      if (url && w > bestW) {
        best = url;
        bestW = w;
      }
    }
    if (best) return best;
  }
  return img.currentSrc || src;
}

function renderLightbox(): void {
  const box = document.getElementById('lightbox');
  if (!box) return;
  box.hidden = !lightbox;
  const img = lightbox ? lightbox.list[lightbox.idx] : null;
  const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
  if (lbImg && img) {
    /* fullSrcOf derives the 1600px derivative: currentSrc is
       whatever small candidate the slot picked. */
    lbImg.src = fullSrcOf(img);
    lbImg.alt = img.getAttribute('alt') ?? '';
  }
  const count = document.getElementById('lbCount');
  if (count) {
    count.textContent = lightbox
      ? lightbox.idx + 1 + ' / ' + lightbox.list.length
      : '';
  }
  const cap = document.getElementById('lbCap');
  if (cap) cap.textContent = img ? captionOf(img) : '';
  const multi = !!lightbox && lightbox.list.length > 1;
  for (const id of ['lbPrev', 'lbNext']) {
    const b = document.getElementById(id);
    if (b) b.style.display = multi ? '' : 'none';
  }
  if (lightbox) {
    [lightbox.idx - 1, lightbox.idx + 1].forEach((i) => {
      const n =
        lightbox!.list[(i + lightbox!.list.length) % lightbox!.list.length];
      if (n) {
        const pre = new Image();
        pre.src = fullSrcOf(n);
      }
    });
  }
}

/* Images that are not lightbox material: the home hero is a
   background cover, detail-sidebar thumbnails are navigation
   links, and any image wrapped in a link should follow the link.
   News / collab / impact list-card images never open the
   lightbox either (Huan, 2026-12-17): zoom is unified in the
   detail-page gallery, whose first image is the cover. Other
   sections keep lightbox zoom; a card cover with a detail
   page links there instead (wrapped in a link by the page
   runtime, so excluded above). Cards inside a detail page
   are that page's own content, so they stay zoomable. They
   neither open the lightbox nor join its cycle. */
const LB_EXCLUDE = '.hero, .detailside, #bmList, .lightbox, a[href]';
function lbExcluded(img: HTMLImageElement): boolean {
  if (img.closest(LB_EXCLUDE)) return true;
  return (
    !img.closest('.detailcard') &&
    !!img.closest('.newscard, .collabcard, .impactcard')
  );
}

function openLb(img: HTMLImageElement): void {
  if (lbExcluded(img)) return;
  /* On a detail page the cycle is that item's own images only —
     the sidebar's discovery thumbnails are unrelated. Elsewhere
     the whole view is the gallery. */
  const scope: ParentNode =
    img.closest('.detailcard') ?? img.closest('.view') ?? document;
  let list = Array.from(scope.querySelectorAll<HTMLImageElement>('img')).filter(
    (im) => im.getClientRects().length > 0 && !lbExcluded(im),
  );
  /* Detail cover = first gallery image (Huan, 2026-12-17): the
     top cover duplicates gallery image 1, so when a gallery is
     present the cycle is the gallery only and clicking the top
     cover opens it at index 0 instead of cycling the cover
     twice. */
  const gallery = list.filter((im) => im.closest('.newsgallery'));
  let idx = Math.max(0, list.indexOf(img));
  if (gallery.length) {
    idx = img.dataset.lbCover ? 0 : Math.max(0, gallery.indexOf(img));
    list = gallery;
  }
  if (!list.length) list = [img];
  lbReturnFocus = document.activeElement;
  lightbox = { list, idx };
  document.body.style.overflow = 'hidden';
  renderLightbox();
  requestAnimationFrame(() => document.getElementById('lbClose')?.focus());
}
function closeLb(): void {
  lightbox = null;
  document.body.style.overflow = '';
  const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
  if (lbImg) {
    lbImg.style.transition = '';
    lbImg.style.transform = '';
    lbImg.style.opacity = '';
    lbImg.classList.remove('lb-in-next', 'lb-in-prev');
  }
  renderLightbox();
  const back = lbReturnFocus as HTMLElement | null;
  if (back?.focus) back.focus();
}
function stepLb(d: number): void {
  if (lightbox && lightbox.list.length >= 2) {
    lightbox = {
      list: lightbox.list,
      idx: (lightbox.idx + d + lightbox.list.length) % lightbox.list.length,
    };
    renderLightbox();
    /* Clear any swipe-drag offset, then slide the new image in
       from the side it came from. */
    const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
    if (lbImg) {
      lbImg.style.transition = '';
      lbImg.style.transform = '';
      lbImg.style.opacity = '';
      lbImg.classList.remove('lb-in-next', 'lb-in-prev');
      void lbImg.offsetWidth;
      lbImg.classList.add(d > 0 ? 'lb-in-next' : 'lb-in-prev');
    }
  }
}
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  const img = target.closest?.('.view img') as HTMLImageElement | null;
  if (!img || lbExcluded(img)) return;
  if (
    document.body.classList.contains('hide-spoil') &&
    img.closest('.spoil:not(.revealed)')
  ) {
    return; /* spoiler reveal handles this click first */
  }
  openLb(img);
});
document.addEventListener('keydown', (e) => {
  const target = e.target as Element;
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    target.tagName === 'IMG' &&
    target.closest('.view') &&
    !lbExcluded(target as HTMLImageElement)
  ) {
    e.preventDefault();
    openLb(target as HTMLImageElement);
    return;
  }
  if (!lightbox) return;
  if (e.key === 'Escape') closeLb();
  else if (e.key === 'ArrowLeft') stepLb(-1);
  else if (e.key === 'ArrowRight') stepLb(1);
  else if (e.key === 'Tab') {
    const box = document.getElementById('lightbox');
    const focusables = box
      ? Array.from(
          box.querySelectorAll<HTMLElement>(
            'button:not([style*="display: none"])',
          ),
        ).filter((el) => el.offsetParent !== null)
      : [];
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
document.getElementById('lbClose')?.addEventListener('click', closeLb);
document.getElementById('lbPrev')?.addEventListener('click', (e) => {
  e.stopPropagation();
  stepLb(-1);
});
document.getElementById('lbNext')?.addEventListener('click', (e) => {
  e.stopPropagation();
  stepLb(1);
});
{
  const box = document.getElementById('lightbox');
  const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
  /* A swipe that ends on the stage background would otherwise
     fire a click there and close the lightbox it just paged. */
  let suppressClick = false;
  box?.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (e.target === e.currentTarget || (e.target as Element).id === 'lbStage') {
      closeLb();
    }
  });

  /* Mouse wheel / trackpad scroll pages through the gallery:
     down or right is next, up or left is previous. Deltas are
     accumulated so trackpads (many small events) and notched
     wheels (one large event) both take one deliberate scroll
     per image, and a short lock after each step swallows
     trackpad inertia. Ctrl+wheel stays browser zoom. */
  let wheelAcc = 0;
  let wheelAt = 0;
  let wheelLockUntil = 0;
  box?.addEventListener(
    'wheel',
    (e) => {
      if (!lightbox || e.ctrlKey) return;
      e.preventDefault();
      if (lightbox.list.length < 2) return;
      const now = performance.now();
      if (now < wheelLockUntil) return;
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const delta =
        (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
        unit;
      if (now - wheelAt > 250) wheelAcc = 0;
      wheelAt = now;
      wheelAcc += delta;
      if (Math.abs(wheelAcc) >= 40) {
        stepLb(wheelAcc > 0 ? 1 : -1);
        wheelAcc = 0;
        wheelLockUntil = now + 320;
      }
    },
    { passive: false },
  );

  /* Touch swipe with drag-follow: the image tracks the finger
     once the gesture commits to an axis, a short flick pages
     even under the distance threshold, anything less snaps
     back, and a downward drag past the threshold closes.
     `touch-action: none` on the lightbox (base.css) keeps the
     browser from stealing the gesture for scrolling or
     pull-to-refresh; multi-touch is left alone. */
  interface TouchTrack {
    id: number;
    x: number;
    y: number;
    t: number;
    axis: '' | 'x' | 'y';
  }
  let touch: TouchTrack | null = null;
  const resetDrag = (animate: boolean): void => {
    if (!lbImg) return;
    lbImg.style.transition = animate
      ? 'transform .22s ease, opacity .22s ease'
      : '';
    lbImg.style.transform = '';
    lbImg.style.opacity = '';
  };
  box?.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) {
        touch = null;
        resetDrag(true);
        return;
      }
      const t = e.changedTouches[0];
      touch = {
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        t: performance.now(),
        axis: '',
      };
      if (lbImg) lbImg.style.transition = '';
    },
    { passive: true },
  );
  box?.addEventListener(
    'touchmove',
    (e) => {
      if (!touch || !lbImg) return;
      const t = Array.from(e.changedTouches).find(
        (c) => c.identifier === touch!.id,
      );
      if (!t) return;
      const dx = t.clientX - touch.x;
      const dy = t.clientY - touch.y;
      if (!touch.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
        touch.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
      if (touch.axis === 'x') {
        e.preventDefault();
        /* Resistance when there is nothing to page to. */
        const single = !lightbox || lightbox.list.length < 2;
        lbImg.style.transform = `translateX(${single ? dx * 0.25 : dx}px)`;
        lbImg.style.opacity = String(
          Math.max(0.35, 1 - Math.abs(dx) / 600),
        );
      } else if (dy > 0) {
        e.preventDefault();
        lbImg.style.transform = `translateY(${dy}px)`;
        lbImg.style.opacity = String(Math.max(0.25, 1 - dy / 500));
      }
    },
    { passive: false },
  );
  box?.addEventListener('touchend', (e) => {
    if (!touch) return;
    const track = touch;
    touch = null;
    const t = Array.from(e.changedTouches).find(
      (c) => c.identifier === track.id,
    );
    if (!t) {
      resetDrag(true);
      return;
    }
    const dx = t.clientX - track.x;
    const dy = t.clientY - track.y;
    const vx = dx / Math.max(1, performance.now() - track.t);
    if (track.axis === 'x' && Math.abs(dx) > 10) suppressClick = true;
    if (
      track.axis === 'x' &&
      (Math.abs(dx) > 56 || (Math.abs(dx) > 24 && Math.abs(vx) > 0.35))
    ) {
      stepLb(dx < 0 ? 1 : -1);
    } else if (track.axis === 'y' && dy > 90) {
      suppressClick = true;
      resetDrag(false);
      closeLb();
    } else {
      resetDrag(true);
    }
  });
  box?.addEventListener('touchcancel', () => {
    touch = null;
    resetDrag(true);
  });
}

/* ---------------- search (sharded index) ---------------- */


let searchIndex: SearchEntry[] | null = null;
let searchHaystacks: string[] | null = null;
let query = '';
let resultsOpen = false;
let searchType: 'all' | 'news' | 'content' = 'all';
let searchCat = 'all';
/* Index loading state for the current language. Shards land in
   manifest-order slots so result indices stay stable; a failed
   shard is retried on the next query instead of discarding the
   shards that already loaded. */
let searchLang: string | null = null;
let searchShards: string[] | null = null;
/* Each slot caches its entries together with the normalized
   search haystacks built once when the shard decoded, so
   publishing a newly landed shard only merges references
   instead of re-lowercasing every entry loaded so far. */
interface SearchSlot {
  entries: SearchEntry[];
  haystacks: string[];
}
let searchSlots: (SearchSlot | null)[] = [];
let searchLoading = false;
let searchRetryQueued = false;
let searchIncomplete = false;

function publishSearchIndex(): void {
  searchIndex = searchSlots.flatMap((slot) => slot?.entries ?? []);
  searchHaystacks = searchSlots.flatMap((slot) => slot?.haystacks ?? []);
  renderSearch();
}

function ensureSearchIndex(): void {
  if (searchLang !== lang) {
    searchLang = lang;
    searchShards = null;
    searchSlots = [];
    searchIndex = null;
    searchHaystacks = null;
    searchIncomplete = false;
  }
  if (searchLoading) {
    /* A query typed mid-load still gets its retry pass. */
    searchRetryQueued = true;
    return;
  }
  if (
    searchShards &&
    searchSlots.every((slot) => slot !== null)
  ) {
    return;
  }
  searchLoading = true;
  const forLang = lang;
  /* Sharded by language/year: load current language only, content +
     newest years first, results appear progressively. Three
     shards in flight; each failure keeps the loaded results and
     is retried when the next query arrives. */
  void (async () => {
    try {
      if (!searchShards) {
        const manifest = (await fetch(
          `/data/search/${forLang}/manifest.json`,
        ).then((r) => {
          if (!r.ok) throw new Error(`manifest ${r.status}`);
          return r.json();
        })) as { shards: string[] };
        if (searchLang !== forLang) return;
        searchShards = manifest.shards;
        searchSlots = manifest.shards.map(() => null);
      }
      const pending = searchShards
        .map((shard, i) => ({ shard, i }))
        .filter(({ i }) => searchSlots[i] === null);
      let cursor = 0;
      const worker = async (): Promise<void> => {
        while (cursor < pending.length) {
          if (searchLang !== forLang) return;
          const { shard, i } = pending[cursor++];
          try {
            const data = decodeSearchShard(
              (await fetch(`/data/search/${forLang}/${shard}`).then(
                (r) => {
                  if (!r.ok) throw new Error(`shard ${r.status}`);
                  return r.json();
                },
              )) as SearchEntryTuple[],
            );
            if (searchLang !== forLang) return;
            searchSlots[i] = {
              entries: data,
              haystacks: data.map((entry) =>
                `${entry.title}\n${entry.text}`.toLowerCase(),
              ),
            };
            publishSearchIndex();
          } catch {
            /* Keep whatever already loaded; the next query retries
               this shard (its slot stays empty). */
            if (searchLang === forLang) searchIncomplete = true;
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (searchLang === forLang) {
        searchIncomplete = searchSlots.some((slot) => slot === null);
        if (searchIndex === null) publishSearchIndex();
        else renderSearch();
      }
    } catch {
      /* Manifest failed: keep any loaded results, retry next query. */
      if (searchLang === forLang) {
        searchIncomplete = true;
        if (searchIndex === null) {
          searchIndex = [];
          searchHaystacks = [];
        }
        renderSearch();
      }
    } finally {
      searchLoading = false;
      if (searchRetryQueued) {
        searchRetryQueued = false;
        if (query.trim()) ensureSearchIndex();
      }
    }
  })();
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSearch(): void {
  const results = document.getElementById('results');
  if (!results) return;
  results.hidden = !resultsOpen;
  if (!resultsOpen) return;
  const li = langIndex(lang);
  const q = query.trim();
  if (!q) {
    results.innerHTML =
      '<div class="hotkeys"><p class="searchfilterlabel">' +
      escHtml(SEARCH_STR.hot[li]) +
      '</p><div class="searchchips">' +
      HOT_KEYWORDS.map(
        (keyword) =>
          '<button type="button" class="searchchip" data-hot-query="' +
          escHtml(keyword.query[li]) +
          '">' +
          escHtml(keyword.label[li]) +
          '</button>',
      ).join('') +
      '</div></div>';
    return;
  }
  const qLower = q.toLowerCase();
  /* Latin-script queries match at a word start, so "Angel" does not
     match every "Evangelion" and "Rei" skips "their". */
  const qPattern = /^[a-z0-9][a-z0-9\s-]*$/i.test(q)
    ? new RegExp(
        '(?<![a-z0-9])' + qLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      )
    : null;
  const matchesQuery = (lowerText: string) =>
    qPattern ? qPattern.test(lowerText) : lowerText.includes(qLower);
  const entryType = (entry: SearchEntry) =>
    entry.type === 'news' || entry.view === 'news' ? 'news' : 'content';
  const entryCatKey = (entry: SearchEntry) =>
    entryType(entry) === 'news'
      ? `news:${entry.newsCat ?? 'official'}`
      : entry.cat;
  const catLabelOf = (entry: SearchEntry) => {
    if (entryType(entry) === 'news') {
      const key = NEWS_CATKEY[entry.newsCat ?? 'official'];
      return key ? t(key) : t('cat.news');
    }
    return CATKEY[entry.cat]
      ? t(CATKEY[entry.cat])
      : entry.cat.startsWith('cat.')
        ? t(entry.cat)
        : entry.cat;
  };
  const matched =
    searchIndex && searchHaystacks
      ? searchIndex
          .map((entry, idx) => ({ entry, idx }))
          .filter(
            ({ entry, idx }) =>
              !entry.removed && matchesQuery(searchHaystacks![idx]),
          )
          .sort((a, b) => {
            const rank = (entry: SearchEntry) =>
              matchesQuery(entry.title.toLowerCase()) ? 0 : 2;
            return (
              rank(a.entry) - rank(b.entry) ||
              (b.entry.date ?? '').localeCompare(a.entry.date ?? '') ||
              a.idx - b.idx
            );
          })
      : [];
  const typeMatched = matched.filter(
    ({ entry }) => searchType === 'all' || entryType(entry) === searchType,
  );
  const counts = new Map<string, { label: string; count: number }>();
  for (const { entry } of typeMatched) {
    const key = entryCatKey(entry);
    const current = counts.get(key);
    if (current) current.count += 1;
    else counts.set(key, { label: catLabelOf(entry), count: 1 });
  }
  const searchCategories = [...counts.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 12);
  const effectiveSearchCat = searchCategories.some(
    (category) => category.key === searchCat,
  )
    ? searchCat
    : 'all';
  const filteredHits = typeMatched.filter(
    ({ entry }) =>
      effectiveSearchCat === 'all' ||
      entryCatKey(entry) === effectiveSearchCat,
  );
  const hits = filteredHits.slice(0, 20);

  const typeChips = (
    [
      ['all', t('ui.all')],
      ['news', t('cat.news')],
      ['content', SEARCH_STR.content[li]],
    ] as const
  )
    .map(
      ([value, label]) =>
        '<button type="button" class="searchchip" data-search-type="' +
        value +
        '" aria-pressed="' +
        String(searchType === value) +
        '">' +
        escHtml(label) +
        '</button>',
    )
    .join('');
  let html =
    '<div class="searchfilters"><div class="searchchips" role="group" aria-label="' +
    escHtml(SEARCH_STR.type[li]) +
    '"><span class="searchfilterlabel">' +
    escHtml(SEARCH_STR.type[li]) +
    '</span>' +
    typeChips +
    '<span class="searchcount" aria-live="polite">' +
    escHtml(
      SEARCH_STR.results[li].replace('{n}', String(filteredHits.length)) +
        (searchIncomplete ? ' ' + SEARCH_STR.incomplete[li] : ''),
    ) +
    '</span></div>';
  if (searchCategories.length > 1) {
    html +=
      '<div class="searchchips" role="group" aria-label="' +
      escHtml(SEARCH_STR.category[li]) +
      '"><span class="searchfilterlabel">' +
      escHtml(SEARCH_STR.category[li]) +
      '</span>' +
      '<button type="button" class="searchchip" data-search-cat="all" aria-pressed="' +
      String(effectiveSearchCat === 'all') +
      '">' +
      escHtml(SEARCH_STR.allCategories[li]) +
      '</button>' +
      searchCategories
        .map(
          (category) =>
            '<button type="button" class="searchchip" data-search-cat="' +
            escHtml(category.key) +
            '" aria-pressed="' +
            String(effectiveSearchCat === category.key) +
            '">' +
            escHtml(category.label) +
            ' ' +
            category.count +
            '</button>',
        )
        .join('') +
      '</div>';
  }
  html += '</div>';
  if (searchIndex && hits.length === 0) {
    html += '<div class="none">' + escHtml(t('ui.searchNone', { q })) + '</div>';
  } else {
    html += hits
      .map(({ entry, idx }) => {
        const text = entry.text || '';
        const i = qPattern
          ? text.toLowerCase().search(qPattern)
          : text.toLowerCase().indexOf(qLower);
        const snip =
          i >= 0 ? text.slice(Math.max(0, i - 24), i + 64) : text.slice(0, 88);
        return (
          '<button type="button" class="searchhit" data-search-idx="' +
          idx +
          '"><span class="cat">' +
          escHtml(catLabelOf(entry)) +
          '</span> ' +
          escHtml(entry.title) +
          (entry.date
            ? '<span class="searchdate"> ' + escHtml(entry.date) + '</span>'
            : '') +
          '<span class="snip' +
          (!showSpoilers ? ' spoil' : '') +
          '">…' +
          escHtml(snip) +
          '…</span></button>'
        );
      })
      .join('');
  }
  results.innerHTML = html;
}

const searchInput = document.getElementById('search') as HTMLInputElement | null;
/* Focus only shows the hot keywords; the sharded index (several
   MB) downloads once the reader actually types or picks one. */
searchInput?.addEventListener('focus', () => {
  resultsOpen = true;
  renderSearch();
});
searchInput?.addEventListener('input', () => {
  query = searchInput.value;
  searchCat = 'all';
  resultsOpen = true;
  if (query.trim()) ensureSearchIndex();
  renderSearch();
});
searchInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    resultsOpen = false;
    renderSearch();
    searchInput.blur();
  }
});
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  if (!target.closest('.toolbar')) {
    if (resultsOpen) {
      resultsOpen = false;
      renderSearch();
    }
    return;
  }
  const hot = target.closest?.('button[data-hot-query]');
  if (hot) {
    query = hot.getAttribute('data-hot-query') ?? '';
    if (searchInput) searchInput.value = query;
    searchType = 'all';
    searchCat = 'all';
    resultsOpen = true;
    ensureSearchIndex();
    renderSearch();
    searchInput?.focus();
    return;
  }
  const typeBtn = target.closest?.('button[data-search-type]');
  if (typeBtn) {
    searchType = typeBtn.getAttribute('data-search-type') as typeof searchType;
    searchCat = 'all';
    renderSearch();
    return;
  }
  const catBtn = target.closest?.('button[data-search-cat]');
  if (catBtn) {
    searchCat = catBtn.getAttribute('data-search-cat') ?? 'all';
    renderSearch();
    return;
  }
  const hit = target.closest?.('button.searchhit[data-search-idx]');
  if (hit && searchIndex) {
    const entry = searchIndex[Number(hit.getAttribute('data-search-idx'))];
    if (!entry) return;
    resultsOpen = false;
    renderSearch();
    if (
      (entry.type === 'news' || entry.view === 'news') &&
      entry.path
    ) {
      saveScrollPos(shellView, window.scrollY);
      location.assign(localizedPath(entry.path, lang));
    } else {
      requestJump({
        view: entry.view,
        sub: entry.sub,
        searchIdx: entry.idx,
        openDetails: entry.details,
      });
    }
  }
});

/* ---------------- per-page runtime + entry semantics ---------------- */

initPageRuntime(view, { newsPage });

/* Honour (in order) a pending cross-page jump, a sub-panel hash, or
   scroll restoration — same order as components/PageRuntime.tsx. */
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
    eva.handleJump?.(jump);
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
  beacon.defer = true;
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
