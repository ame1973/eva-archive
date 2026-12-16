/* EVA Archive service worker.
   Update-safe strategy:
   - Navigations (HTML): network-first, falling back to the cached
     page, then the offline page. New deploys are picked up on the
     next online visit; nothing stale is served while online.
   - Hashed build assets (/_astro/, /_next/static/): cache-first,
     no revalidation (content-hashed names are immutable; a new
     deploy references new names from network-first HTML).
   - Images/fonts: cache-first, refreshed in background.
   - Generated data (/data/list/, /data/side/, /data/bookmarks/)
     and the per-language shell asset (/shell/): network-first,
     so a new deploy's pagination/pools/shell are never mixed
     with stale copies; visited files stay available offline.
   - Everything else same-origin GET (search shards, feeds):
     stale-while-revalidate.
   Bump VERSION when this file's logic changes; old caches are
   deleted on activate. */
const VERSION = 'v4';
const SHELL_CACHE = 'eva-shell-' + VERSION;
const ASSET_CACHE = 'eva-assets-' + VERSION;
const PAGE_CACHE = 'eva-pages-' + VERSION;
const PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, ASSET_CACHE, PAGE_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isHashedAsset(url) {
  return (
    url.pathname.startsWith('/_astro/') ||
    url.pathname.startsWith('/_next/static/')
  );
}

function isImmutableAsset(url) {
  return (
    url.pathname.startsWith('/assets/images/') ||
    /\.(?:png|jpe?g|webp|svg|ico|woff2?)$/.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  /* Cross-origin (fonts, map tiles): network only, so tile/font
     updates and provider terms are never masked by a stale cache. */
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches
            .open(PAGE_CACHE)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request, { ignoreSearch: true });
          if (cached) return cached;
          const home = await caches.match('/', { ignoreSearch: true });
          if (home && url.pathname === '/') return home;
          return caches.match('/offline.html');
        }),
    );
    return;
  }

  if (isHashedAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
    return;
  }

  if (isImmutableAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
    return;
  }

  /* Generated data shards: network-first so a new deploy's
     pagination/pools are never mixed with stale shards; visited
     files remain available offline. */
  if (
    url.pathname.startsWith('/data/list/') ||
    url.pathname.startsWith('/data/side/') ||
    url.pathname.startsWith('/data/bookmarks/') ||
    url.pathname.startsWith('/shell/')
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches
              .open(PAGE_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          throw new Error('offline and shard not cached');
        }),
    );
    return;
  }

  /* Same-origin data/other GETs: stale-while-revalidate. */
  event.respondWith(
    caches.open(PAGE_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
