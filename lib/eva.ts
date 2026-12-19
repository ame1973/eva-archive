/**
 * Shared client state between the site shell (layout, persists across
 * route changes) and the per-page runtime (lib/page-runtime.ts).
 * The original site was a single-page app where showView() swapped
 * hidden sections; here each view is a route, so navigation, sub-panel
 * activation and cross-page jumps go through this module instead.
 */
import type { Lang } from './i18n';
import { translate } from './i18n';
import type { ViewId } from './navigation';

export interface JumpTarget {
  view: ViewId;
  /** Sub-panel id to activate (e.g. 'p-rei'), if any. */
  sub?: string | null;
  /** Element to scroll to: by search-index position, by id, by scene
   *  card index, or by bookmark id. */
  searchIdx?: number;
  elementId?: string;
  sceneIdx?: number;
  bookmarkId?: string;
  /** Open the target <details> (episode/chapter jumps). */
  openDetails?: boolean;
  /** Reset the target page's filters before jumping (bookmark/scene). */
  resetFilters?: boolean;
  flashClass?: 'flash' | 'bm-flash';
  block?: ScrollLogicalPosition;
}

export interface NavigateOptions {
  keepScroll?: boolean;
  jump?: JumpTarget;
}

type NavigateFn = (view: ViewId, sub?: string | null, opts?: NavigateOptions) => void;

const JUMP_KEY = 'eva-jump';
const SCROLL_KEY = 'eva-scroll-pos';

/* Initial language: the preferences-init inline script has already
   put the saved language on <html data-lang> before first paint.
   Reading it here matters because the per-page runtime (child effect)
   applies eva.lang before the shell's restore effect runs — starting
   from 'en' clobbered data-lang and the saved language was lost. */
function initialLang(): Lang {
  if (typeof document === 'undefined') return 'en';
  const saved = document.documentElement.getAttribute('data-lang');
  return saved === 'zh-Hant' ||
    saved === 'zh-Hans' ||
    saved === 'en' ||
    saved === 'ja' ||
    saved === 'ko' ||
    saved === 'es' ||
    saved === 'fr'
    ? saved
    : 'en';
}

export const eva = {
  lang: initialLang(),
  view: 'home' as ViewId,
  sub: null as string | null,
  showSpoilers: true,
  /** Set by the shell. */
  navigate: (() => {}) as NavigateFn,
  /** Set by the page runtime while a page is mounted. */
  activateSub: null as ((targetId: string) => void) | null,
  handleJump: null as ((jump: JumpTarget) => void) | null,
  /** Dynamic-region re-renderers, called after every language apply
   *  (the original window.__evaOnLang chain). */
  onLangCallbacks: new Set<() => void>(),
};

export function t(key: string, vars?: Record<string, string | number>): string {
  return translate(eva.lang, key, vars);
}

export function runOnLangCallbacks(): void {
  eva.onLangCallbacks.forEach((cb) => {
    try {
      cb();
    } catch {
      /* a broken dynamic region must not block language switching */
    }
  });
}

/** Jump to an element, possibly on another route. */
export function requestJump(jump: JumpTarget): void {
  if (jump.view === eva.view && eva.handleJump) {
    eva.handleJump(jump);
    return;
  }
  try {
    sessionStorage.setItem(JUMP_KEY, JSON.stringify(jump));
  } catch {
    /* private mode: jump degrades to plain navigation */
  }
  eva.navigate(jump.view, jump.sub ?? null, { keepScroll: true, jump });
}

export function takePendingJump(view: ViewId): JumpTarget | null {
  try {
    const raw = sessionStorage.getItem(JUMP_KEY);
    if (!raw) return null;
    const jump = JSON.parse(raw) as JumpTarget;
    if (jump.view !== view) return null;
    sessionStorage.removeItem(JUMP_KEY);
    return jump;
  } catch {
    return null;
  }
}

/** Per-view scroll restoration, as the original scrollPos map. */
export function saveScrollPos(view: ViewId, y: number): void {
  try {
    const map = JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}') as Record<
      string,
      number
    >;
    map[view] = y;
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function readScrollPos(view: ViewId): number | null {
  try {
    const map = JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}') as Record<
      string,
      number
    >;
    return typeof map[view] === 'number' ? map[view] : null;
  } catch {
    return null;
  }
}

export function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escHtml(s: string): string {
  return esc(s).replace(/"/g, '&quot;');
}

export function flash(el: Element, cls: 'flash' | 'bm-flash' = 'flash'): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 1800);
}

export function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
