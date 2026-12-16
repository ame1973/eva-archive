/**
 * Legacy Next.js per-page runtime wiring. The Astro counterpart is
 * src/scripts/client.ts together with lib/page-runtime.ts.
 */
'use client';

/**
 * Wires one view's interactions (markup is server-rendered by
 * PageView in the URL's language, so no client language pass or
 * news-dictionary fetch is needed on mount). Then honour (in order)
 * a pending cross-page jump, a sub-panel hash, or scroll restoration.
 */
import { useEffect } from 'react';
import { eva, readScrollPos, takePendingJump } from '../lib/eva';
import { initPageRuntime } from '../lib/page-runtime';

interface PageRuntimeProps {
  view: string;
  newsPage?: number;
}

export default function PageRuntime({ view, newsPage }: PageRuntimeProps) {
  useEffect(() => {
    const cleanup = initPageRuntime(view, { newsPage });

    const jump = takePendingJump(view);
    const hash = location.hash.replace('#', '');
    const hashParts = hash.split('/');
    const hashSub =
      hashParts.length === 2 && hashParts[0] === view
        ? hashParts[1]
        : hashParts.length === 1 && hashParts[0]
          ? hashParts[0]
          : null;

    let nav: { view?: string; keepScroll?: boolean; restore?: boolean } | null = null;
    try {
      const raw = sessionStorage.getItem('eva-nav');
      if (raw) nav = JSON.parse(raw);
      sessionStorage.removeItem('eva-nav');
    } catch {
      nav = null;
    }
    const fromNav = nav?.view === view;

    if (jump) {
      eva.handleJump?.(jump);
    } else if (hashSub && document.querySelector('.seg button[data-target="' + hashSub + '"]')) {
      eva.activateSub?.(hashSub);
      if (!fromNav || !nav?.keepScroll) window.scrollTo(0, 0);
    } else if (fromNav && nav?.keepScroll) {
      /* keep current scroll position */
    } else if (fromNav && nav?.restore) {
      const y = readScrollPos(view);
      window.scrollTo(0, y ?? 0);
    } else if (fromNav) {
      window.scrollTo(0, 0);
    }
    /* Direct load / refresh: leave scroll where the browser put it. */

    return cleanup;
    // html is stable per view; re-init only on view change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, newsPage]);

  return null;
}
