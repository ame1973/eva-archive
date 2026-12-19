/* EVA Archive service worker.
   Update-safe strategy:
   - Navigations (HTML): network-first, falling back to the cached
     page, then the offline page. New deploys are picked up on the
     next online visit; nothing stale is served while online.
   - Hashed build assets (/_astro/): cache-first,
     no revalidation (content-hashed names are immutable; a new
     deploy references new names from network-first HTML).
   - Images/fonts: cache-first, refreshed in background.
   - Generated data on the data CDN
     (data.cdn.huanxiang.io/v1/<hash>/...): cache-first, the
     versioned URLs are immutable; /v1/current.json (the
     retired-version fallback pointer) is network-first and
     never served stale while online.
   - Same-origin generated data (/data/list/, /data/side/,
     /data/bookmarks/; local builds and pages cached from
     before the CDN move) and the per-language shell asset
     (/shell/): network-first, so a new deploy's
     pagination/pools/shell are never mixed with stale copies;
     visited files stay available offline.
   - Everything else same-origin GET (search shards, feeds):
     stale-while-revalidate.
   Cache sizes are capped (oldest entries trimmed first) so
   browsing the archive cannot grow storage without bound, and
   only this site's own caches are ever deleted. Bump VERSION
   when this file's logic changes; old caches are deleted on
   activate. */
const VERSION = 'v7';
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
          keys
            .filter((k) => k.startsWith('eva-') && !keep.includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/* Entry caps per cache. PAGE_CACHE also holds data shards, so
   its page cap counts navigations (HTML) only and shards get a
   separate allowance; ASSET_CACHE covers hashed JS/CSS, fonts
   and same-origin images. */
const PAGE_LIMIT = 60;
const DATA_LIMIT = 120;
const ASSET_LIMIT = 300;

function isPageRequest(url) {
  return url.pathname.endsWith('/') || url.pathname.endsWith('.html');
}

/* Trim a cache to its cap, oldest entries first (Cache Storage
   keys are in insertion order). Best-effort: quota or storage
   errors must never break the fetch that triggered the trim. */
async function trimCache(cacheName, limit, match) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    const mine = match
      ? keys.filter((request) => match(new URL(request.url)))
      : keys;
    const excess = mine.length - limit;
    for (let i = 0; i < excess; i++) await cache.delete(mine[i]);
  } catch {
    /* storage unavailable: serving continues uncached */
  }
}

function trimPageCache() {
  return Promise.all([
    trimCache(PAGE_CACHE, PAGE_LIMIT, isPageRequest),
    trimCache(
      PAGE_CACHE,
      DATA_LIMIT,
      (url) => !isPageRequest(url),
    ),
  ]);
}

/* Cache a response copy without ever rejecting: a full quota
   or unavailable storage leaves the network response intact. */
function safePut(cacheName, request, response) {
  return caches
    .open(cacheName)
    .then((cache) => cache.put(request, response))
    .catch(() => {});
}

function isHashedAsset(url) {
  return url.pathname.startsWith('/_astro/');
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

  /* Generated data on the data CDN: versioned URLs are
     immutable, so cache-first (the CORS response is cacheable);
     current.json is the mutable fallback pointer and stays
     network-first. Visited shards remain available offline. */
  if (url.origin === 'https://data.cdn.huanxiang.io') {
    if (url.pathname === '/v1/current.json') {
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response.ok) {
              event.waitUntil(
                safePut(PAGE_CACHE, request, response.clone()).then(
                  trimPageCache,
                ),
              );
            }
            return response;
          })
          .catch(async () => {
            const cached = await caches.match(request);
            if (cached) return cached;
            throw new Error('offline and current.json not cached');
          }),
      );
      return;
    }
    if (/^\/v1\/[a-f0-9]+\//.test(url.pathname)) {
      event.respondWith(
        caches.open(PAGE_CACHE).then(async (cache) => {
          const cached = await cache.match(request);
          if (cached) return cached;
          const response = await fetch(request);
          if (response.ok) {
            event.waitUntil(
              safePut(PAGE_CACHE, request, response.clone()).then(
                trimPageCache,
              ),
            );
          }
          return response;
        }),
      );
      return;
    }
    return;
  }

  /* Other cross-origin (fonts, map tiles): network only, so
     tile/font updates and provider terms are never masked by a
     stale cache. */
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            event.waitUntil(
              safePut(PAGE_CACHE, request, response.clone()).then(
                trimPageCache,
              ),
            );
          }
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
        if (response.ok) {
          event.waitUntil(
            safePut(ASSET_CACHE, request, response.clone()).then(() =>
              trimCache(ASSET_CACHE, ASSET_LIMIT),
            ),
          );
        }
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
            if (response.ok) {
              event.waitUntil(
                safePut(ASSET_CACHE, request, response.clone()).then(
                  () => trimCache(ASSET_CACHE, ASSET_LIMIT),
                ),
              );
            }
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
            event.waitUntil(
              safePut(PAGE_CACHE, request, response.clone()).then(
                trimPageCache,
              ),
            );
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
          if (response.ok) {
            event.waitUntil(
              safePut(PAGE_CACHE, request, response.clone()).then(
                trimPageCache,
              ),
            );
          }
          return response;
        })
      return cached || network;
    }),
  );
});
