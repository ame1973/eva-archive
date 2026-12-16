/**
 * Legacy Next.js service-worker registration. The Astro client
 * runtime (src/scripts/client.ts) registers /sw.js directly.
 */
'use client';

import { useEffect } from 'react';

/* Registers the PWA service worker (public/sw.js). Production only,
   so local dev is never served from cache. updateViaCache 'none'
   makes the browser always revalidate sw.js itself, so worker
   updates are not delayed by HTTP caching. */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch(() => {
          /* offline support is progressive enhancement */
        });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);
  return null;
}
