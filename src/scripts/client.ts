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
import { DETAIL_SECTIONS } from '../../lib/config';
import {
  eva,
  readScrollPos,
  reducedMotion,
  saveScrollPos,
  takePendingJump,
  type NavigateOptions,
} from '../../lib/eva';
import { initBreadcrumb, initSubnav } from './subnav';
import { initOverlays } from './overlays';
import { initPreferences } from './preferences';
import type { Lang } from '../../lib/i18n';
import {
  pathInLang,
  splitLocalePath,
} from '../../lib/locale';
import {
  GROUPS,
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

initOverlays();

/* ---------------- navigation (full-page) ---------------- */

function navigate(
  target: string,
  targetSub?: string | null,
  opts: NavigateOptions = {},
): void {
  let dest = target;
  let destSub = targetSub ?? null;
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
  const segs = path.split('/').filter(Boolean);
  const isRoute =
    segs.length === 0 ||
    (segs.length === 1 && VIEWS.includes(segs[0])) ||
    (segs.length === 2 && DETAIL_SECTIONS.some((section) => section === segs[0]));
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

const renderCrumb = initBreadcrumb(shellView, lang, main, newsPage);
initSubnav();
initPreferences(shellView, () => {
  if (searchPromise) void searchPromise.then((module) => module.refreshSearch());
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
let searchTimer: number | undefined;
function scheduleSearch() {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    if (document.activeElement !== searchInputEl) return;
    void loadSearch().then(m => m.syncSearchInput()).catch(() => { searchPromise = null; });
  }, 90);
}
searchInputEl?.addEventListener('compositionstart', () => window.clearTimeout(searchTimer));
searchInputEl?.addEventListener('compositionend', scheduleSearch);
searchInputEl?.addEventListener('input', event => {
  if (!(event instanceof InputEvent && event.isComposing)) scheduleSearch();
});
function handleSearchLink(): void {
  if (location.hash.startsWith('#search?')) {
    void loadSearch().then((search) => search.openSearchLink());
  }
}
window.addEventListener('hashchange', handleSearchLink);
handleSearchLink();
/* ---------------- per-page runtime + entry semantics ---------------- */
const partnerIndex = document.getElementById('partners');
if (partnerIndex) {
  void import('../../lib/lists/partners').then(({ initPartnerIndex }) => initPartnerIndex(partnerIndex));
}

await initPageRuntime(view, { newsPage });

function showStaffCredit(id: string) {
  const card = document.getElementById(id);
  if (!card?.matches('#behind-staff article.staff')) return false;
  eva.activateSub?.('behind-staff');
  card.scrollIntoView({ block: 'center' });
  return true;
}

/* Honour (in order) a pending cross-page jump, a sub-panel hash, or
   scroll restoration, in that order. */
{
  const jump = takePendingJump(view);
  const hash = location.hash.startsWith('#search?') ? '' : location.hash.slice(1);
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
  } else if (hashSub && showStaffCredit(hashSub)) {
    // The card was hidden until its staff panel opened.
  } else if (hashSub && document.getElementById(hashSub)?.matches('.cast-grid > .subpanel, #eplist > details.ep')) {
    eva.activateSub?.(hashSub);
  } else if (
    hashSub &&
    document.querySelector('.seg button[data-target="' + CSS.escape(hashSub) + '"]')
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
    if (!h || showStaffCredit(h)) return;
    const parts = h.split('/');
    let dest = parts[0];
    let destSub = parts[1] || null;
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
  if (VIEWS.includes(dest) && dest !== shellView && dest !== view) fromHash();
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

/* Google Analytics 4, injected client-side like the beacon above so
   the tag is not repeated in tens of thousands of pages. Production
   hostname only. No consent banner: consent-mode region defaults
   deny analytics storage for EEA/UK/CH visitors (cookieless pings
   only) and grant it elsewhere; advertising storage is denied
   everywhere. Outbound clicks on official buttons and other
   external links are sent as custom events; links stay direct. */
if (
  import.meta.env.PROD &&
  location.hostname === 'eva.huanxiang.io' &&
  !document.querySelector('script[src*="googletagmanager.com/gtag"]')
) {
  const w = window as unknown as {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  };
  w.dataLayer = w.dataLayer || [];
  function gtag(..._args: unknown[]) {
    w.dataLayer?.push(arguments);
  }
  w.gtag = gtag;
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  });
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    region: [
      'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
      'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
      'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO',
      'GB', 'CH',
    ],
  });
  gtag('js', new Date());
  gtag('config', 'G-X03PFP93NC');
  const ga = document.createElement('script');
  ga.async = true;
  ga.src = 'https://www.googletagmanager.com/gtag/js?id=G-X03PFP93NC';
  document.head.appendChild(ga);

  document.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor) return;
    let url: URL;
    try {
      url = new URL(anchor.href);
    } catch {
      return;
    }
    if (!/^https?:$/.test(url.protocol)) return;
    const segments = location.pathname.split('/').filter(Boolean);
    /* News<->collab cross-link jump cards (.xlink) are same-site, so
       they never reached the outbound events below. Measure the
       next-hop click separately: from/to section, the target slug
       (slug) plus the source slug under the registered content_slug
       dimension, and the page language. */
    if (url.hostname === location.hostname && anchor.classList.contains('xlink')) {
      const sectionOf = (parts: string[]) =>
        parts.includes('news') ? 'news' : parts.includes('collab') ? 'collab' : '';
      const targetSegments = url.pathname.split('/').filter(Boolean);
      gtag('event', 'crosslink_click', {
        from_section: sectionOf(segments),
        to_section: sectionOf(targetSegments),
        slug: targetSegments[targetSegments.length - 1] ?? '',
        content_slug: segments[segments.length - 1] ?? '',
        link_type: 'crosslink',
        page_language: lang,
        transport_type: 'beacon',
      });
      return;
    }
    if (url.hostname === location.hostname) return;
    const official = anchor.classList.contains('offbtn');
    gtag('event', official ? 'official_outbound_click' : 'external_link_click', {
      link_domain: url.hostname,
      link_url: url.href,
      link_type: official ? 'official_button' : 'body_external',
      page_language: lang,
      content_slug: segments[segments.length - 1] ?? '',
      transport_type: 'beacon',
    });
  });
}

/* ---------------- service worker (production only) ---------------- */

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => void import('./pwa').then((module) => module.registerPwa()).catch(() => {});
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
