'use client';

/**
 * Wires one view's interactions (markup is server-rendered by PageView).
 * On mount: register page-scoped dictionary strings, initialise the
 * page runtime, apply the current language, then honour (in order) a
 * pending cross-page jump, a sub-panel hash, or scroll restoration.
 */
import { useEffect } from 'react';
import { eva, readScrollPos, runOnLangCallbacks, takePendingJump } from '../lib/eva';
import { applyLangToDocument, registerExtraDict, type Dict } from '../lib/i18n';
import { initPageRuntime } from '../lib/page-runtime';

interface PageRuntimeProps {
  view: string;
  newsPage?: number;
}

export default function PageRuntime({ view, newsPage }: PageRuntimeProps) {
  useEffect(() => {
    /* News-record strings (nw.r.*) live in /news-dict.json, generated
       from data/news-data records at build time; only home (latest
       cards) and news reference them. Cards carry English text until
       the dictionary arrives, then the language is re-applied. */
    if (view === 'home' || view === 'news') {
      fetch('/news-dict.json')
        .then((r) => r.json())
        .then((dict: Dict) => {
          registerExtraDict(dict);
          applyLangToDocument(eva.lang);
          runOnLangCallbacks();
        })
        .catch(() => {});
    }
    const cleanup = initPageRuntime(view, { newsPage });
    applyLangToDocument(eva.lang);
    runOnLangCallbacks();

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
