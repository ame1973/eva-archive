/**
 * Legacy Next.js site shell (header, navigation, toolbar, footer).
 * The Astro build renders the equivalent markup from
 * src/components/SiteShell.astro + src/scripts/client.ts; this file
 * remains only until the Astro version is accepted as production.
 */
'use client';

/**
 * Site shell — header/nav/toolbar/breadcrumb/footer/report modal/
 * lightbox, converted from the original index.html shell markup with
 * classes, ids and data-i18n keys unchanged. Persists across route
 * changes (root layout), like the original single-page shell.
 * Behaviour ported from js/app.js (nav/subnav/crumb, search, spoiler,
 * font size, lightbox, back-to-top), js/i18n.js (language switch) and
 * js/meta-bookmarks.js (per-view title/meta, bookmark badge).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  eva,
  reducedMotion,
  requestJump,
  runOnLangCallbacks,
  saveScrollPos,
  t,
  type NavigateOptions,
} from '../lib/eva';
import {
  applyLangToDocument,
  isLang,
  langIndex,
  type Lang,
} from '../lib/i18n';
import {
  OG_LOCALES,
  localizedPath,
  pathInLang,
  splitLocalePath,
} from '../lib/locale';
import {
  GROUPS,
  GROUP_LABEL,
  GROUP_OF,
  GROUP_ORDER,
  VIEWS,
  viewFromPathname,
  viewPath,
} from '../lib/navigation';
import { bookmarkCount } from '../lib/page-runtime';
import {
  decodeSearchShard,
  type SearchEntry,
  type SearchEntryTuple,
} from '../lib/search-entry';
import { initReport } from '../lib/report';
import pageMeta from '../data/page-meta.json';

const PAGE_META = pageMeta as unknown as Record<
  string,
  { img: string; name: string[] | null; desc: string[] }
>;
const CATKEY: Record<string, string> = {
  '劇情分章': 'cat.story', '逐集導讀': 'cat.episodes', '邊度睇': 'cat.watch',
  '使徒圖鑑': 'cat.angelCodex', '機體圖鑑': 'cat.evaCodex', '組織圖鑑': 'cat.orgCodex',
  '地點圖鑑': 'cat.placeCodex', '人物解析': 'cat.people', '配角速覽': 'cat.supporting',
  '名場面': 'cat.scenes', '音樂': 'cat.music', '冷知識': 'cat.trivia',
  '聲優': 'cat.voice', '製作人員': 'cat.staff', '版本差異': 'cat.versions',
  '時間線': 'cat.timeline', '世界觀詞彙': 'cat.world', '主題解析': 'cat.themes',
  '漫畫・外傳': 'cat.manga', '來源': 'cat.sources',
};

/* News-record categories (search filter chips), dictionary keys. */
const NEWS_CATKEY: Record<string, string> = {
  new: 'nw.cNew',
  stream: 'nw.cStream',
  event: 'nw.cEvent',
  food: 'nw.cFood',
  live: 'nw.cLive',
  goods: 'nw.cGoods',
  official: 'nw.cOfficial',
};

/* Search filter / hot-keyword labels, dictionary order:
   [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr]. */
const SEARCH_STR = {
  hot: ['熱門關鍵字', '熱門關鍵字', '热门关键词', 'Hot keywords', '人気キーワード', '인기 키워드', 'Palabras clave', 'Mots-clés populaires'],
  content: ['內容', '內容', '内容', 'Content', 'コンテンツ', '콘텐츠', 'Contenido', 'Contenu'],
  allCategories: ['全部分類', '全部分類', '全部分类', 'All categories', '全カテゴリ', '모든 카테고리', 'Todas las categorías', 'Toutes les catégories'],
  type: ['類型', '類型', '类型', 'Type', 'タイプ', '유형', 'Tipo', 'Type'],
  category: ['分類', '分類', '分类', 'Category', 'カテゴリ', '카테고리', 'Categoría', 'Catégorie'],
  results: ['{n} 個結果', '{n} 個結果', '{n} 个结果', '{n} results', '{n}件', '결과 {n}개', '{n} resultados', '{n} résultats'],
};

/* Hot keywords: label and query per language (the query is what
   actually matches the index in that language). */
const HOT_KEYWORDS: { label: string[]; query: string[] }[] = [
  { label: ['綾波麗', '綾波麗', '绫波丽', 'Rei', 'レイ', '레이', 'Rei', 'Rei'],
    query: ['綾波麗', '綾波麗', '绫波丽', 'Rei', 'レイ', '레이', 'Rei', 'Rei'] },
  { label: ['明日香', '明日香', '明日香', 'Asuka', 'アスカ', '아스카', 'Asuka', 'Asuka'],
    query: ['明日香', '明日香', '明日香', 'Asuka', 'アスカ', '아스카', 'Asuka', 'Asuka'] },
  { label: ['碇真嗣', '碇真嗣', '碇真嗣', 'Shinji', 'シンジ', '신지', 'Shinji', 'Shinji'],
    query: ['碇真嗣', '碇真嗣', '碇真嗣', 'Shinji', 'シンジ', '신지', 'Shinji', 'Shinji'] },
  { label: ['渚薰', '渚薰', '渚薰', 'Kaworu', 'カヲル', '카오루', 'Kaworu', 'Kaworu'],
    query: ['渚薰', '渚薰', '渚薰', 'Kaworu', 'カヲル', '카오루', 'Kaworu', 'Kaworu'] },
  { label: ['初號機', '初號機', '初号机', 'Unit-01', '初号機', '초호기', 'Unidad-01', 'Unité-01'],
    query: ['初號機', '初號機', '初号机', 'Unit-01', '初号機', '초호기', 'Unidad-01', 'Unité-01'] },
  { label: ['使徒', '使徒', '使徒', 'Angels', '使徒', '사도', 'Ángeles', 'Anges'],
    query: ['使徒', '使徒', '使徒', 'Angel', '使徒', '사도', 'Ángel', 'Ange'] },
  { label: ['人類補完計劃', '人類補完計劃', '人类补完计划', 'Instrumentality', '人類補完計画', '인류보완계획', 'Complementación', 'Complémentarité'],
    query: ['人類補完計劃', '人類補完計劃', '人类补完计划', 'Instrumentality', '人類補完計画', '인류보완계획', 'Complementación', 'Complémentarité'] },
  { label: ['新劇場版', '新劇場版', '新剧场版', 'Rebuild', '新劇場版', '신극장판', 'Rebuild', 'Rebuild'],
    query: ['新劇場版', '新劇場版', '新剧场版', 'Rebuild', '新劇場版', '신극장판', 'Rebuild', 'Rebuild'] },
  { label: ['周邊聯乘', '周邊聯乘', '周边联乘', 'Goods & Collabs', 'グッズ・コラボ', '굿즈・콜라보', 'Productos y colaboraciones', 'Produits et collaborations'],
    query: ['周邊', '周邊', '周边', 'goods', 'グッズ', '굿즈', 'productos', 'produits'] },
];


interface LightboxState {
  list: HTMLImageElement[];
  idx: number;
}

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

const GROUP_ICONS: Record<string, ReactNode> = {
  home: (
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></svg>
  ),
  story: (
    <svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19a2 2 0 0 1 2-2h13" /></svg>
  ),
  codex: (
    <svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>
  ),
  scenes: (
    <svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" /></svg>
  ),
  analysis: (
    <svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z" /></svg>
  ),
};


/* Footer last-updated: build instant frozen in next.config env,
   rendered deterministically in Hong Kong time (UTC+8) so server
   and client agree. */
const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME || '';
function formatBuildTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hkt = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    hkt.getUTCFullYear() +
    '-' + pad(hkt.getUTCMonth() + 1) +
    '-' + pad(hkt.getUTCDate()) +
    ' ' + pad(hkt.getUTCHours()) +
    ':' + pad(hkt.getUTCMinutes()) +
    ' HKT'
  );
}

export default function SiteShell({
  initialLang,
  children,
  latestNewsDate,
}: {
  /* The URL's language, server-rendered by the root layout for this
     locale — the shell's first paint is already in this language. */
  initialLang: Lang;
  children: ReactNode;
  latestNewsDate?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const view = viewFromPathname(pathname ?? '/');
  const [lang, setLang] = useState<Lang>(initialLang);
  const [sub, setSub] = useState<string | null>(null);
  const [subLabel, setSubLabel] = useState('');
  const [showSpoilers, setShowSpoilers] = useState(true);
  const [fontSize, setFontSizeState] = useState<'small' | 'medium' | 'large'>('medium');
  const [bmCount, setBmCount] = useState(0);
  const [query, setQuery] = useState('');
  const [resultsOpen, setResultsOpen] = useState(false);
  const [searchIndex, setSearchIndex] = useState<SearchEntry[] | null>(null);
  const [searchHaystacks, setSearchHaystacks] = useState<string[] | null>(
    null,
  );
  const [searchType, setSearchType] = useState<'all' | 'news' | 'content'>(
    'all',
  );
  const [searchCat, setSearchCat] = useState('all');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [subnavEdges, setSubnavEdges] = useState({
    overflow: false,
    left: false,
    right: false,
  });
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [backTopVisible, setBackTopVisible] = useState(false);
  const prevLang = useRef<Lang | null>(null);
  const lbReturnFocus = useRef<Element | null>(null);
  const subnavRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const langRef = useRef(lang);
  langRef.current = lang;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  eva.lang = lang;
  eva.view = view;

  const navigate = useCallback(
    (target: string, targetSub?: string | null, opts: NavigateOptions = {}) => {
      let dest = target;
      let destSub = targetSub ?? null;
      if (dest === 'timeline') {
        dest = 'behind';
        destSub = destSub || 'behind-timeline';
      }
      if (!VIEWS.includes(dest)) dest = 'home';
      const current = viewRef.current;
      const atListing =
        splitLocalePath(pathnameRef.current ?? '/').path === viewPath(dest);
      if (dest === current && atListing) {
        if (destSub) {
          eva.activateSub?.(destSub);
          const h = '#' + dest + '/' + destSub;
          if (location.hash !== h) history.pushState(null, '', h);
        }
        if (!opts.keepScroll) {
          saveScrollPos(current, 0);
          window.scrollTo(0, 0);
        }
        return;
      }
      saveScrollPos(current, window.scrollY);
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
      setSub(destSub);
      router.push(
        viewPath(dest, langRef.current) +
          (destSub ? '#' + dest + '/' + destSub : ''),
        { scroll: false },
      );
    },
    [router],
  );
  eva.navigate = navigate;

  /* Initial font size from the preferences-init inline script
     (which already applied it to <html> before first paint). The
     language itself is the URL's, server-rendered by the root
     layout; a saved non-English language on an unprefixed URL was
     already redirected to that language's URL by the same script,
     before first paint. */
  useEffect(() => {
    const savedFont = document.documentElement.getAttribute('data-font');
    if (savedFont === 'small' || savedFont === 'large') setFontSizeState(savedFont);
    setBmCount(bookmarkCount());
  }, []);

  /* Language switch: apply to document + dynamic regions, persist.
     The first run (initial 'en' state, before the restore above lands)
     must not apply or persist, or it clobbers the saved language. */
  useEffect(() => {
    if (prevLang.current === null) {
      prevLang.current = lang;
      return;
    }
    if (prevLang.current === lang) return;
    prevLang.current = lang;
    applyLangToDocument(lang);
    runOnLangCallbacks();
    try {
      localStorage.setItem('eva-lang', lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  /* Keep language in step with the URL on back/forward navigation
     between locale URLs (unprefixed = English). */
  useEffect(() => {
    setToolsOpen(false);
    const urlLang = splitLocalePath(pathname ?? '/').lang ?? 'en';
    if (urlLang !== langRef.current) setLang(urlLang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  /* Per-view title/meta in the current language (metaUpdate port).
     Next's head manager re-applies the route's static (English)
     metadata after hydration/navigation, overwriting the localized
     title set here, so re-apply after it settles. */
  useEffect(() => {
    const m = PAGE_META[view] ?? PAGE_META.home;
    const i = langIndex(lang);
    const site = t('ui.title');
    let title = m.name ? m.name[i] + (i === 3 ? ' | ' : '｜') + site : site;
    let desc = m.desc[i];
    // Section pages share with the designed brand OG card in the
    // current language; detail pages override with the item image
    // via data-detail-image below.
    let img = `/assets/images/og-${lang}.png`;
    /* Detail pages (/news/<id>/ etc.) carry per-item eight-language
       meta in data-detail-* attributes; prefer it over the listing
       page meta so shared/indexed items keep their own title. */
    const detailEl = document.querySelector('[data-detail-titles]');
    if (detailEl) {
      try {
        const titles = JSON.parse(detailEl.getAttribute('data-detail-titles') ?? '[]') as string[];
        const descs = JSON.parse(detailEl.getAttribute('data-detail-descs') ?? '[]') as string[];
        if (titles[i] || titles[3]) title = (titles[i] || titles[3]) + ' | ' + site;
        if (descs[i] || descs[3]) desc = descs[i] || descs[3];
        img = detailEl.getAttribute('data-detail-image') ?? img;
      } catch {
        /* keep listing meta */
      }
    }
    const applyMeta = () => {
      document.title = title;
      const setMeta = (sel: string, val: string) => {
        const el = document.querySelector(sel);
        if (el) el.setAttribute('content', val);
      };
      setMeta('meta[name="description"]', desc);
      setMeta('meta[property="og:title"]', title);
      setMeta('meta[property="og:description"]', desc);
      setMeta('meta[property="og:image"]', img);
      setMeta('meta[property="og:locale"]', OG_LOCALES[lang]);
      /* Canonical/og:url always point at the production origin,
         never location.origin (preview/localhost origins must not
         become the canonical). */
      setMeta(
        'meta[property="og:url"]',
        'https://eva.huanxiang.io' + location.pathname,
      );
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) {
        canonical.setAttribute(
          'href',
          'https://eva.huanxiang.io' + location.pathname,
        );
      }
      setMeta('meta[name="twitter:title"]', title);
      setMeta('meta[name="twitter:description"]', desc);
      setMeta('meta[name="twitter:image"]', img);
    };
    applyMeta();
    const raf = requestAnimationFrame(applyMeta);
    const timer = setTimeout(applyMeta, 200);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [view, lang, pathname]);

  /* Sub-panel state follows page-runtime activation. The page runtime
     (child effect) activates the initial sub-panel before this shell's
     effects run, so sync from eva.sub instead of resetting blindly —
     otherwise the breadcrumb loses its sub label on hash deep links. */
  useEffect(() => {
    setSub(eva.sub);
    if (!eva.sub) setSubLabel('');
  }, [view]);
  useEffect(() => {
    const onSub = (e: Event) => {
      const target = (e as CustomEvent<string>).detail;
      setSub(target);
      const btn = document.querySelector('.seg button[data-target="' + target + '"]');
      setSubLabel(btn ? (btn.textContent ?? '').replace(/\s+/g, ' ').trim() : '');
    };
    window.addEventListener('eva:sub', onSub);
    return () => window.removeEventListener('eva:sub', onSub);
  }, []);
  useEffect(() => {
    if (!sub) return;
    const btn = document.querySelector('.seg button[data-target="' + sub + '"]');
    if (btn) setSubLabel((btn.textContent ?? '').replace(/\s+/g, ' ').trim());
  }, [lang, sub]);

  /* Subnav overflow affordance: arrows flank the row in normal
     flow (never overlaying the tabs) and appear only while the
     tabs do not fit the available width, so a horizontally
     scrollable row reads as scrollable on touch screens (the
     scrollbar itself is hidden). Fit is judged against the wrap's
     full width, not the row's current width: showing the arrows
     shrinks the row, and judging by the shrunken width would keep
     them up where the tabs alone would have fitted. */
  const updateSubnavEdges = useCallback(() => {
    const nav = subnavRef.current;
    if (!nav) return;
    const wrapWidth = nav.parentElement?.clientWidth ?? nav.clientWidth;
    const overflow = nav.scrollWidth > wrapWidth + 4;
    const max = nav.scrollWidth - nav.clientWidth;
    const left = nav.scrollLeft > 4;
    const right = nav.scrollLeft < max - 4;
    setSubnavEdges((prev) =>
      prev.overflow === overflow && prev.left === left && prev.right === right
        ? prev
        : { overflow, left, right },
    );
  }, []);

  const scrollSubnav = useCallback((dir: 1 | -1) => {
    const nav = subnavRef.current;
    if (!nav) return;
    nav.scrollBy({ left: dir * nav.clientWidth * 0.7, behavior: 'smooth' });
  }, []);

  /* Centre the active subnav tab when it overflows (renderSubnav port). */
  useEffect(() => {
    const nav = subnavRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('button[aria-current="page"]');
    if (active && nav.scrollWidth > nav.clientWidth) {
      const target = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
      nav.scrollLeft = Math.max(0, target);
    }
    updateSubnavEdges();
  }, [view, lang, updateSubnavEdges]);

  useEffect(() => {
    updateSubnavEdges();
    /* Re-check after fonts/layout settle and whenever the row
       itself resizes (language, font size, rotation). */
    const raf = requestAnimationFrame(updateSubnavEdges);
    const timer = setTimeout(updateSubnavEdges, 350);
    const nav = subnavRef.current;
    const ro =
      nav && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateSubnavEdges)
        : null;
    if (nav && ro) ro.observe(nav);
    window.addEventListener('resize', updateSubnavEdges);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      ro?.disconnect();
      window.removeEventListener('resize', updateSubnavEdges);
    };
  }, [updateSubnavEdges]);

  /* Legacy hash URLs (#view/sub) from the single-page site. */
  useEffect(() => {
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
      if (dest !== viewRef.current) {
        navigate(dest, destSub, {});
      } else if (destSub) {
        eva.activateSub?.(destSub);
      }
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Internal content links (card titles, detail back links, ...)
     are plain anchors in the server-rendered HTML, so following one
     used to reload the whole page. Turn same-language internal
     links into client navigation instead: the shell persists, the
     language never re-applies, and there is no reload flash. Links
     into another language keep the full load, so that language's
     root layout server-renders its shell. An unprefixed link met
     while reading another language is rewritten into the current
     language rather than dropping the reader into English. */
  useEffect(() => {
    const DETAIL_SECTIONS = ['news', 'codex', 'impact', 'collab', 'scenes', 'people'];
    const onClick = (e: MouseEvent) => {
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
      if (urlLang && urlLang !== langRef.current) return;
      const segs = path.split('/').filter(Boolean);
      const isRoute =
        segs.length === 0 ||
        (segs.length === 1 && VIEWS.includes(segs[0])) ||
        (segs.length === 2 && DETAIL_SECTIONS.includes(segs[0]));
      if (!isRoute) return;
      const targetPath = urlLang
        ? url.pathname
        : pathInLang(url.pathname, langRef.current);
      e.preventDefault();
      if (targetPath === location.pathname && !url.hash) {
        window.scrollTo(0, 0);
        return;
      }
      saveScrollPos(viewRef.current, window.scrollY);
      router.push(targetPath + url.search + url.hash);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [router]);

  /* Report modal wiring (once). */
  useEffect(() => initReport(), []);

  /* Bookmark badge (including changes made in another tab). */
  useEffect(() => {
    const onBm = () => setBmCount(bookmarkCount());
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'eva-bookmarks-v1' || e.key === null) onBm();
    };
    window.addEventListener('eva:bookmarks', onBm);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('eva:bookmarks', onBm);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  /* Back-to-top + per-view scroll tracking. */
  useEffect(() => {
    let tick = false;
    const onScroll = () => {
      if (tick) return;
      tick = true;
      requestAnimationFrame(() => {
        tick = false;
        setBackTopVisible(window.scrollY > 600);
        saveScrollPos(viewRef.current, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /* Lightbox: open on .view img click/Enter (bookmark-list images were
     not zoomable in the original, as the list renders after wiring). */
  useEffect(() => {
    const openLb = (img: HTMLImageElement) => {
      const viewEl = img.closest('.view');
      const scope: ParentNode = viewEl ?? document;
      let list = Array.from(scope.querySelectorAll<HTMLImageElement>('img')).filter(
        (im) => im.getClientRects().length > 0 && !im.closest('#bmList'),
      );
      if (!list.length) list = [img];
      lbReturnFocus.current = document.activeElement;
      setLightbox({ list, idx: Math.max(0, list.indexOf(img)) });
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => document.getElementById('lbClose')?.focus());
    };
    const onClick = (e: Event) => {
      const target = e.target as Element;
      const img = target.closest?.('.view img') as HTMLImageElement | null;
      if (!img || img.closest('#bmList') || img.closest('.lightbox')) return;
      if (document.body.classList.contains('hide-spoil') && img.closest('.spoil:not(.revealed)')) {
        return; /* spoiler reveal handles this click first */
      }
      openLb(img);
    };
    const onKeydown = (e: KeyboardEvent) => {
      const target = e.target as Element;
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        target.tagName === 'IMG' &&
        target.closest('.view') &&
        !target.closest('#bmList')
      ) {
        e.preventDefault();
        openLb(target as HTMLImageElement);
      }
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeydown);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeydown);
    };
  }, []);

  const closeLb = useCallback(() => {
    setLightbox(null);
    document.body.style.overflow = '';
    const back = lbReturnFocus.current as HTMLElement | null;
    if (back?.focus) back.focus();
  }, []);
  const stepLb = useCallback((d: number) => {
    setLightbox((lb) =>
      lb && lb.list.length >= 2
        ? { list: lb.list, idx: (lb.idx + d + lb.list.length) % lb.list.length }
        : lb,
    );
  }, []);
  useEffect(() => {
    if (!lightbox) return;
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLb();
      else if (e.key === 'ArrowLeft') stepLb(-1);
      else if (e.key === 'ArrowRight') stepLb(1);
      else if (e.key === 'Tab') {
        const box = document.getElementById('lightbox');
        const focusables = box
          ? Array.from(
              box.querySelectorAll<HTMLElement>('button:not([style*="display: none"])'),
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
    };
    document.addEventListener('keydown', onKeydown);
    return () => document.removeEventListener('keydown', onKeydown);
  }, [lightbox, closeLb, stepLb]);
  const lbTouch = useRef<{ x: number; y: number } | null>(null);

  /* Search: index lazy-loaded on first focus. */
  const searchLangRef = useRef<string | null>(null);
  const ensureSearchIndex = useCallback(() => {
    if (searchLangRef.current === lang) return;
    searchLangRef.current = lang;
    setSearchIndex(null);
    setSearchHaystacks(null);
    /* Sharded by language/year: load current language only,
       content + newest years first, results appear progressively. */
    fetch(`/data/search/${lang}/manifest.json`)
      .then((r) => r.json())
      .then(async (manifest: { shards: string[] }) => {
        const all: SearchEntry[] = [];
        for (const shard of manifest.shards) {
          if (searchLangRef.current !== lang) return;
          const data = decodeSearchShard(
            (await fetch(`/data/search/${lang}/${shard}`).then((r) =>
              r.json(),
            )) as SearchEntryTuple[],
          );
          all.push(...data);
          setSearchIndex([...all]);
          setSearchHaystacks(
            all.map((entry) =>
              `${entry.title}\n${entry.text}`.toLowerCase(),
            ),
          );
        }
      })
      .catch(() => {
        if (searchLangRef.current !== lang) return;
        setSearchIndex([]);
        setSearchHaystacks([]);
      });
  }, [lang]);
  useEffect(() => {
    const onDocClick = (e: Event) => {
      if (!(e.target as Element).closest('.toolbar')) setResultsOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const li = langIndex(lang);
  const q = query.trim();
  const qLower = q.toLowerCase();
  /* Latin-script queries match at a word start, so "Angel" does
     not match every "Evangelion" and "Rei" skips "their". */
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
    q && searchIndex && searchHaystacks
      ? searchIndex
          .map((entry, idx) => ({ entry, idx }))
          .filter(
            ({ entry, idx }) =>
              !entry.removed && matchesQuery(searchHaystacks[idx]),
          )
          .sort((a, b) => {
            const rank = (entry: SearchEntry) =>
              matchesQuery(entry.title.toLowerCase())
                ? 0
                : false
                  ? 1
                  : 2;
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
  const searchCategories = (() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const { entry } of typeMatched) {
      const key = entryCatKey(entry);
      const current = counts.get(key);
      if (current) current.count += 1;
      else counts.set(key, { label: catLabelOf(entry), count: 1 });
    }
    return [...counts.entries()]
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 12);
  })();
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

  const group = GROUP_OF[view] ?? 'home';
  const subItems = GROUPS[group];
  const curItem = subItems.find((it) => it[0] === view);

  const onGroupClick = (g: string) => {
    if (GROUP_OF[view] === g) {
      saveScrollPos(view, 0);
      window.scrollTo(0, 0);
    } else {
      navigate(GROUPS[g][0][0], null, {});
    }
  };

  const onSpoilerToggle = () => {
    const show = !showSpoilers;
    setShowSpoilers(show);
    eva.showSpoilers = show;
    document.body.classList.toggle('hide-spoil', !show);
    const spoilTag = document.getElementById('spoilTag');
    if (spoilTag) spoilTag.textContent = show ? t('ui.spoilerAll') : t('ui.spoilerHidden');
    if (show) {
      document
        .querySelectorAll('.spoil.revealed')
        .forEach((el) => el.classList.remove('revealed'));
    }
  };

  const onFontSize = (size: 'small' | 'medium' | 'large') => {
    setFontSizeState(size);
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
  };

  const lbImg = lightbox ? lightbox.list[lightbox.idx] : null;
  useEffect(() => {
    if (!lightbox) return;
    [lightbox.idx - 1, lightbox.idx + 1].forEach((i) => {
      const n = lightbox.list[(i + lightbox.list.length) % lightbox.list.length];
      if (n) {
        const pre = new Image();
        pre.src = n.getAttribute('src') ?? '';
      }
    });
  }, [lightbox]);

  return (
    <>
      <a className="skiplink" href="#main" data-i18n="ui.skipToContent">
        {t('ui.skipToContent')}
      </a>
      <nav className="mainnav" aria-label={t('ui.mainNav')} data-i18n-aria="ui.mainNav">
        <button
          className="brand"
          data-goto="home"
          aria-label={t('ui.brandHome')}
          data-i18n-aria="ui.brandHome"
          onClick={() => navigate('home', null, {})}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="brandlogo" src="/assets/images/logo-96.png" alt="EVA ARCHIVE" width={96} height={96} />
        </button>
        <div className="row" role="group" aria-label={t('ui.mainCats')} data-i18n-aria="ui.mainCats">
          {GROUP_ORDER.map((g) => (
            <button
              key={g}
              data-group={g}
              aria-current={group === g ? 'true' : undefined}
              onClick={() => onGroupClick(g)}
            >
              {GROUP_ICONS[g]}
              <span data-i18n={GROUP_LABEL[g]}>{t(GROUP_LABEL[g])}</span>
            </button>
          ))}
        </div>
      </nav>

      <div className="toolbar">
        <div className="in">
          <button
            className="brandlogo-btn"
            data-goto="home"
            aria-label={t('ui.brandHome')}
            data-i18n-aria="ui.brandHome"
            onClick={() => navigate('home', null, {})}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/images/logo-96.png" alt="EVA ARCHIVE" width={96} height={96} />
          </button>
          <span className="nervlabel" aria-hidden="true">NERV</span>
          <label className="searchbox">
            <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input
              id="search"
              type="search"
              placeholder={t('ui.searchPh')}
              aria-label={t('ui.searchLabel')}
              data-i18n-ph="ui.searchPh"
              data-i18n-aria="ui.searchLabel"
              autoComplete="off"
              value={query}
              onFocus={() => {
                setResultsOpen(true);
                ensureSearchIndex();
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchCat('all');
                setResultsOpen(true);
                ensureSearchIndex();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setResultsOpen(false);
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
          </label>
          {/* Mobile only: secondary controls fold behind this toggle
              so the header stays one row (logo + search + tools).
              On desktop the toggle is hidden and .toolpanel is
              display:contents, leaving the toolbar unchanged. */}
          <button
            type="button"
            className="toolstoggle"
            aria-expanded={toolsOpen}
            aria-controls="toolPanel"
            onClick={() => setToolsOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2.2" /><circle cx="10" cy="17" r="2.2" /></svg>
            <span data-i18n="ui.tools">{t('ui.tools')}</span>
            <span className="chev" aria-hidden="true">▾</span>
          </button>
          <div className="toolpanel" id="toolPanel" data-open={toolsOpen}>
          <button
            className="spoilbtn"
            id="spoilToggle"
            aria-pressed={showSpoilers}
            aria-label={t('ui.spoilerToggle')}
            data-i18n-aria="ui.spoilerToggle"
            onClick={onSpoilerToggle}
          >
            <span id="spoilLabel">{showSpoilers ? t('ui.spoilerOn') : t('ui.spoilerOff')}</span>
            <span className="sw" aria-hidden="true"></span>
          </button>
          <div className="langwrap">
            <span className="langlabel" aria-hidden="true">LANG</span>
            <select
              className="langsel"
              id="langSel"
              aria-label={t('ui.language')}
              data-i18n-aria="ui.language"
              value={lang}
              onChange={(e) => {
                if (!isLang(e.target.value)) return;
                const nextLang = e.target.value;
                setLang(nextLang);
                const target =
                  pathInLang(pathname ?? '/', nextLang) +
                  location.search +
                  location.hash;
                if (
                  target !==
                  location.pathname + location.search + location.hash
                ) {
                  router.push(target, { scroll: false });
                }
              }}
            >
              <option value="en" lang="en">English</option>
              <option value="zh-Hant" lang="zh-Hant">繁體中文</option>
              <option value="yue" lang="yue">廣東話</option>
              <option value="zh-Hans" lang="zh-Hans">简体中文</option>
              <option value="ja" lang="ja">日本語</option>
              <option value="ko" lang="ko">한국어</option>
              <option value="es" lang="es">Español</option>
              <option value="fr" lang="fr">Français</option>
            </select>
          </div>
          <div className="fontseg" role="group" aria-label={t('ui.fontSize')} data-i18n-aria="ui.fontSize">
            <button data-fontsize="small" aria-pressed={fontSize === 'small'} aria-label={t('ui.fontSmallLabel')} data-i18n-aria="ui.fontSmallLabel" onClick={() => onFontSize('small')}>
              <span data-i18n="ui.fontSmall">{t('ui.fontSmall')}</span>
            </button>
            <button data-fontsize="medium" aria-pressed={fontSize === 'medium'} aria-label={t('ui.fontMediumLabel')} data-i18n-aria="ui.fontMediumLabel" onClick={() => onFontSize('medium')}>
              <span data-i18n="ui.fontMedium">{t('ui.fontMedium')}</span>
            </button>
            <button data-fontsize="large" aria-pressed={fontSize === 'large'} aria-label={t('ui.fontLargeLabel')} data-i18n-aria="ui.fontLargeLabel" onClick={() => onFontSize('large')}>
              <span data-i18n="ui.fontLarge">{t('ui.fontLarge')}</span>
            </button>
          </div>
          <button
            className="bmtoolbar"
            id="bmToolbar"
            aria-label={t('bm.title')}
            data-i18n-aria="bm.title"
            onClick={() => navigate('bookmarks', null, {})}
          >
            <span className="star" aria-hidden="true">★</span>
            <span className="bmlabel" data-i18n="bm.toolbar">{t('bm.toolbar')}</span>
            <span className="bmbadge" id="bmBadge" hidden={bmCount === 0}>{bmCount}</span>
          </button>
          <button className="rpbtn" id="rpToolbar" aria-label={t('rp.openLabel')} data-i18n-aria="rp.openLabel">
            <span className="flag" aria-hidden="true">⚑</span>
            <span data-i18n="rp.toolbar">{t('rp.toolbar')}</span>
          </button>
          </div>
          <div className="results" id="results" hidden={!resultsOpen}>
            {!q ? (
              <div className="hotkeys">
                <p className="searchfilterlabel">{SEARCH_STR.hot[li]}</p>
                <div className="searchchips">
                  {HOT_KEYWORDS.map((keyword) => (
                    <button
                      key={keyword.query[3]}
                      type="button"
                      className="searchchip"
                      onClick={() => {
                        setQuery(keyword.query[li]);
                        setSearchType('all');
                        setSearchCat('all');
                        setResultsOpen(true);
                        ensureSearchIndex();
                        document.getElementById('search')?.focus();
                      }}
                    >
                      {keyword.label[li]}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="searchfilters">
                  <div
                    className="searchchips"
                    role="group"
                    aria-label={SEARCH_STR.type[li]}
                  >
                    <span className="searchfilterlabel">
                      {SEARCH_STR.type[li]}
                    </span>
                    {(
                      [
                        ['all', t('ui.all')],
                        ['news', t('cat.news')],
                        ['content', SEARCH_STR.content[li]],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className="searchchip"
                        aria-pressed={searchType === value}
                        onClick={() => {
                          setSearchType(value);
                          setSearchCat('all');
                        }}
                      >
                        {label}
                      </button>
                    ))}
                    <span className="searchcount" aria-live="polite">
                      {SEARCH_STR.results[li].replace(
                        '{n}',
                        String(filteredHits.length),
                      )}
                    </span>
                  </div>
                  {searchCategories.length > 1 && (
                    <div
                      className="searchchips"
                      role="group"
                      aria-label={SEARCH_STR.category[li]}
                    >
                      <span className="searchfilterlabel">
                        {SEARCH_STR.category[li]}
                      </span>
                      <button
                        type="button"
                        className="searchchip"
                        aria-pressed={effectiveSearchCat === 'all'}
                        onClick={() => setSearchCat('all')}
                      >
                        {SEARCH_STR.allCategories[li]}
                      </button>
                      {searchCategories.map((category) => (
                        <button
                          key={category.key}
                          type="button"
                          className="searchchip"
                          aria-pressed={effectiveSearchCat === category.key}
                          onClick={() => setSearchCat(category.key)}
                        >
                          {category.label} {category.count}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {searchIndex && hits.length === 0 ? (
                  <div className="none">{t('ui.searchNone', { q })}</div>
                ) : (
                  hits.map(({ entry, idx }) => {
                    const text = entry.text || '';
                    const i = qPattern
                      ? text.toLowerCase().search(qPattern)
                      : text.toLowerCase().indexOf(qLower);
                    const snip =
                      i >= 0
                        ? text.slice(Math.max(0, i - 24), i + 64)
                        : text.slice(0, 88);
                    return (
                      <button
                        key={idx}
                        type="button"
                        className="searchhit"
                        onClick={() => {
                          setResultsOpen(false);
                          if (entryType(entry) === 'news' && entry.path) {
                            router.push(localizedPath(entry.path, lang), {
                              scroll: false,
                            });
                          } else {
                            requestJump({
                              view: entry.view,
                              sub: entry.sub,
                              searchIdx: entry.idx,
                              openDetails: entry.details,
                            });
                          }
                        }}
                      >
                        <span className="cat">{catLabelOf(entry)}</span>{' '}
                        {entry.title}
                        {entry.date && (
                          <span className="searchdate"> {entry.date}</span>
                        )}
                        <span
                          className={'snip' + (!showSpoilers ? ' spoil' : '')}
                        >
                          {'…' + snip + '…'}
                        </span>
                      </button>
                    );
                  })
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="pagehead" id="pagehead">
        <div className="in">
          <p className="crumb" id="crumb" aria-live="polite" hidden={view === 'home'}>
            {view !== 'home' && (
              <>
                <button type="button" onClick={() => navigate('home', null, {})}>
                  {t('sub.home')}
                </button>
                <span className="sep" aria-hidden="true">›</span>
                <button type="button" onClick={() => navigate(GROUPS[group][0][0], null, {})}>
                  {t(GROUP_LABEL[group])}
                </button>
                <span className="sep" aria-hidden="true">›</span>
                {sub && subLabel ? (
                  <>
                    <button type="button" onClick={() => navigate(view, null, {})}>
                      {curItem ? t(curItem[1]) : ''}
                    </button>
                    <span className="sep" aria-hidden="true">›</span>
                    <span className="sub" aria-current="page">{subLabel}</span>
                  </>
                ) : (
                  <span className="cur" aria-current="page">
                    {curItem ? t(curItem[1]) : ''}
                  </span>
                )}
              </>
            )}
          </p>
          <div
            className="subnavwrap"
            data-overflow={subnavEdges.overflow || undefined}
          >
            <button
              type="button"
              className="subnavarrow subnavarrow-left"
              aria-label={t('ui.subNavPrev')}
              disabled={!subnavEdges.left}
              onClick={() => scrollSubnav(-1)}
            >
              ‹
            </button>
            <div
              className="subrow"
              id="subnav"
              role="group"
              aria-label={t('ui.subNav')}
              data-i18n-aria="ui.subNav"
              ref={subnavRef}
              onScroll={updateSubnavEdges}
            >
              {subItems.map(([target, labelKey]) => (
                <button
                  key={target}
                  aria-current={target === view ? 'page' : undefined}
                  onClick={() => navigate(target, null, {})}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="subnavarrow subnavarrow-right"
              aria-label={t('ui.subNavNext')}
              disabled={!subnavEdges.right}
              onClick={() => scrollSubnav(1)}
            >
              ›
            </button>
          </div>
        </div>
      </div>

      <main id="main" tabIndex={-1}>{children}</main>

      <footer className="sitefooter">
        <span data-i18n="ui.footer">{t('ui.footer')}</span>
        <p className="footmeta">
          <span className="footbrand" data-i18n="ui.title">{t('ui.title')}</span>
          {' · '}
          <span data-i18n="ui.unofficialSite">{t('ui.unofficialSite')}</span>
          {BUILD_TIME && (
            <>
              {' · '}
              <span data-i18n="ui.lastUpdated">{t('ui.lastUpdated')}</span>{' '}
              <time dateTime={BUILD_TIME}>{formatBuildTime(BUILD_TIME)}</time>
            </>
          )}
          {latestNewsDate && (
            <>
              {' · '}
              <span>
                {t('ui.latestNewsTo', { date: latestNewsDate })}
              </span>
            </>
          )}
        </p>
        <nav className="footnav" aria-label={t('ui.footerNav')} data-i18n-aria="ui.footerNav">
          <button data-goto="home" onClick={() => navigate('home', null, {})}>
            <span data-i18n="sub.home">{t('sub.home')}</span>
          </button>
          <button data-goto="story" onClick={() => navigate('story', null, {})}>
            <span data-i18n="nav.story">{t('nav.story')}</span>
          </button>
          <button data-goto="people" onClick={() => navigate('people', null, {})}>
            <span data-i18n="nav.codex">{t('nav.codex')}</span>
          </button>
          <button data-goto="scenes" onClick={() => navigate('scenes', null, {})}>
            <span data-i18n="nav.scenes">{t('nav.scenes')}</span>
          </button>
          <button data-goto="analysis" onClick={() => navigate('analysis', null, {})}>
            <span data-i18n="nav.analysis">{t('nav.analysis')}</span>
          </button>
          <button data-goto="impact" onClick={() => navigate('impact', null, {})}>
            <span data-i18n="sub.impact">{t('sub.impact')}</span>
          </button>
          <button data-goto="collab" onClick={() => navigate('collab', null, {})}>
            <span data-i18n="sub.collab">{t('sub.collab')}</span>
          </button>
          <button data-goto="news" onClick={() => navigate('news', null, {})}>
            <span data-i18n="sub.news">{t('sub.news')}</span>
          </button>
          <button data-goto="official" onClick={() => navigate('official', null, {})}>
            <span data-i18n="sub.official">{t('sub.official')}</span>
          </button>
          <button data-goto="about" onClick={() => navigate('about', null, {})}>
            <span data-i18n="sub.about">{t('sub.about')}</span>
          </button>
          <button data-goto="bookmarks" onClick={() => navigate('bookmarks', null, {})}>
            <span data-i18n="sub.bookmarks">{t('sub.bookmarks')}</span>
          </button>
          <a
            className="footrss"
            href={lang === 'en' ? '/feed.xml' : `/${lang}/feed.xml`}
            aria-label={t('ui.rssFeed')}
            title={t('ui.rssFeed')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="5" cy="19" r="2.2" fill="currentColor" />
            </svg>
            <span data-i18n="ui.rssFeed">{t('ui.rssFeed')}</span>
          </a>
        </nav>
      </footer>

      <div className="rpmodal" id="rpModal" hidden role="dialog" aria-modal="true" aria-labelledby="rpTitle">
        <div className="rppanel">
          <h2 id="rpTitle"><span data-i18n="rp.title">{t('rp.title')}</span></h2>
          <p className="lead"><span data-i18n="rp.lead">{t('rp.lead')}</span></p>
          <div className="rpfield">
            <span className="rplabel" id="rpTypeLabel"><span data-i18n="rp.type">{t('rp.type')}</span></span>
            <div className="seg tight" role="group" aria-labelledby="rpTypeLabel" style={{ margin: 0 }}>
              <button data-rptype="content" aria-pressed="true"><span data-i18n="rp.tContent">{t('rp.tContent')}</span></button>
              <button data-rptype="trans" aria-pressed="false"><span data-i18n="rp.tTrans">{t('rp.tTrans')}</span></button>
              <button data-rptype="link" aria-pressed="false"><span data-i18n="rp.tLink">{t('rp.tLink')}</span></button>
              <button data-rptype="other" aria-pressed="false"><span data-i18n="rp.tOther">{t('rp.tOther')}</span></button>
            </div>
          </div>
          <div className="rpfield">
            <label htmlFor="rpPage"><span data-i18n="rp.page">{t('rp.page')}</span></label>
            <select id="rpPage"></select>
          </div>
          <div className="rpfield">
            <label htmlFor="rpQuote"><span data-i18n="rp.quote">{t('rp.quote')}</span></label>
            <textarea id="rpQuote" rows={3} data-i18n-ph="rp.quotePh" placeholder={t('rp.quotePh')}></textarea>
          </div>
          <div className="rpfield">
            <label htmlFor="rpDetail"><span data-i18n="rp.detail">{t('rp.detail')}</span></label>
            <textarea id="rpDetail" rows={4} data-i18n-ph="rp.detailPh" placeholder={t('rp.detailPh')}></textarea>
          </div>
          <div className="rpactions">
            <button className="gotobtn" id="rpGithub" style={{ margin: 0 }}><span data-i18n="rp.github">{t('rp.github')}</span></button>
            <button className="shufflebtn" id="rpCopy"><span data-i18n="rp.copy">{t('rp.copy')}</span></button>
            <button className="shufflebtn" id="rpSave"><span data-i18n="rp.save">{t('rp.save')}</span></button>
            <button className="shufflebtn" id="rpClose"><span data-i18n="rp.close">{t('rp.close')}</span></button>
          </div>
          <p className="rpstatus" id="rpStatus" aria-live="polite"></p>
          <p className="rpnote"><span data-i18n="rp.ghNote">{t('rp.ghNote')}</span></p>
          <div className="rpfield">
            <span className="rplabel"><span data-i18n="rp.listTitle">{t('rp.listTitle')}</span></span>
            <div className="rplist" id="rpList"></div>
          </div>
        </div>
      </div>

      <div
        className="lightbox"
        id="lightbox"
        hidden={!lightbox}
        role="dialog"
        aria-modal="true"
        aria-label={t('ui.lbLabel')}
        data-i18n-aria="ui.lbLabel"
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).id === 'lbStage') {
            closeLb();
          }
        }}
        onTouchStart={(e) => {
          lbTouch.current = {
            x: e.changedTouches[0].clientX,
            y: e.changedTouches[0].clientY,
          };
        }}
        onTouchEnd={(e) => {
          if (!lbTouch.current) return;
          const dx = e.changedTouches[0].clientX - lbTouch.current.x;
          const dy = e.changedTouches[0].clientY - lbTouch.current.y;
          lbTouch.current = null;
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            stepLb(dx < 0 ? 1 : -1);
          } else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.4) closeLb();
        }}
      >
        <div className="lbtop">
          <span className="lbcount" id="lbCount">
            {lightbox ? lightbox.idx + 1 + ' / ' + lightbox.list.length : ''}
          </span>
          <span className="lbhint"><span data-i18n="ui.lbHint">{t('ui.lbHint')}</span></span>
          <button className="lbclose" id="lbClose" aria-label={t('ui.lbClose')} data-i18n-aria="ui.lbClose" onClick={closeLb}>✕</button>
        </div>
        <div className="lbstage" id="lbStage">
          <button
            className="lbnav lbprev"
            id="lbPrev"
            aria-label={t('ui.lbPrev')}
            data-i18n-aria="ui.lbPrev"
            style={{ display: lightbox && lightbox.list.length > 1 ? '' : 'none' }}
            onClick={(e) => {
              e.stopPropagation();
              stepLb(-1);
            }}
          >
            ‹
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            id="lbImg"
            alt={lbImg?.getAttribute('alt') ?? ''}
            src={lbImg ? lbImg.currentSrc || lbImg.getAttribute('src') || undefined : undefined}
          />
          <button
            className="lbnav lbnext"
            id="lbNext"
            aria-label={t('ui.lbNext')}
            data-i18n-aria="ui.lbNext"
            style={{ display: lightbox && lightbox.list.length > 1 ? '' : 'none' }}
            onClick={(e) => {
              e.stopPropagation();
              stepLb(1);
            }}
          >
            ›
          </button>
        </div>
        <p className="lbcap" id="lbCap">{lbImg ? captionOf(lbImg) : ''}</p>
      </div>

      <button
        className={'backtop' + (backTopVisible ? ' show' : '')}
        id="backTop"
        aria-label={t('ui.backTopLabel')}
        data-i18n-aria="ui.backTopLabel"
        hidden={!backTopVisible}
        onClick={() => {
          window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
        }}
      >
        <span data-i18n="ui.backTop">{t('ui.backTop')}</span>
      </button>
    </>
  );
}

