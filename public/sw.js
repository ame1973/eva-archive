/* Only the installation shell rotates. Immutable assets are bounded by
   insertion order, and explicit downloads are owned by the reader. */
const VERSION = '__EVA_VERSION__';
const SHELL_CACHE = 'eva-shell-' + VERSION;
const ASSET_CACHE = 'eva-assets-v7';
const PAGE_CACHE = 'eva-pages-v7';
const MEDIA_CACHE = 'eva-images-v1';
const SAVED_CACHE = 'eva-saved-v1';
const PAGE_LIMIT = 60;
const DATA_LIMIT = 120;
const ASSET_LIMIT = 300;
const MEDIA_LIMIT = 120;
const MEDIA_BYTES = 48 * 1024 * 1024;
const CORE = /* build:core */ [];
const PRECACHE = [
  '/offline.html', '/manifest.webmanifest', '/icon-192.png',
  '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png',
  '/assets/images/logo-96.png',
];

function isPage(url) {
  return url.pathname.endsWith('/') || url.pathname.endsWith('.html');
}

async function trimCache(name) {
  const cache = await caches.open(name);
  const keys = (await cache.keys()).reverse();
  let pages = 0;
  let data = 0;
  let bytes = 0;
  for (const [index, key] of keys.entries()) {
    const url = new URL(key.url);
    let remove = index >= ASSET_LIMIT;
    if (name === PAGE_CACHE) {
      if (/^\/(?:zh-Hant\/|zh-Hans\/|ja\/|ko\/|es\/|fr\/)?(?:bookmarks\/|downloads\/)?$/.test(url.pathname)) continue;
      remove = isPage(url) ? ++pages > PAGE_LIMIT : ++data > DATA_LIMIT;
    } else if (name === MEDIA_CACHE) {
      const response = await cache.match(key);
      bytes += Number(response?.headers.get('content-length')) || 512 * 1024;
      remove = index >= MEDIA_LIMIT || bytes > MEDIA_BYTES;
    }
    if (remove) await cache.delete(key);
  }
}

// Coalesce concurrent writes, e.g. a burst of thumbnails on a long list.
const trimming = new Map();
async function safePut(name, request, response) {
  try {
    const cache = await caches.open(name);
    await cache.put(request, response);
    if (name === SHELL_CACHE) return;
    if (trimming.has(name)) {
      trimming.get(name).dirty = true;
      await trimming.get(name).promise;
      return;
    }
    const state = { dirty: false };
    state.promise = (async () => {
      try {
        do {
          state.dirty = false;
          await trimCache(name);
        } while (state.dirty);
      } finally {
        trimming.delete(name);
      }
    })();
    trimming.set(name, state);
    await state.promise;
  } catch {
    // A quota failure must not discard a successful network response.
  }
}

const warming = new Map();
async function warmAsset(cache, url) {
  if (await cache.match(url)) return;
  if (!warming.has(url)) {
    warming.set(url, cache.add(url).finally(() => warming.delete(url)));
  }
  await warming.get(url);
}

async function warmPage(path) {
  const response = await fetch(path);
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return;
  const html = await response.clone().text();
  const lang = html.match(/<html lang="?([\w-]+)/)?.[1] || 'en';
  const assets = new Set(CORE.filter((url) => {
    const locale = url.match(/^\/_astro\/(zh-Hans|zh-Hant|ja|ko|es|fr|en)\./)?.[1];
    if (locale) return locale === lang;
    if (url.includes('/lists.')) return /id="?newsGrid|data-group="?collab/.test(html);
    if (url.includes('/offline.')) return path.endsWith('/downloads/') || html.includes('detailcard') || /newscard|collabcard/.test(html);
    if (url.includes('/share.')) return /newscard|impactcard|detailcard|scenegrid|codexgrid|view-people/.test(html);
    return true;
  }));
  for (const [, url] of html.matchAll(/(?:src|href)="?(\/(?:_astro|shell)\/[\w.-]+\.(?:js|css))/g)) {
    assets.add(url);
  }
  const cache = await caches.open(ASSET_CACHE);
  await Promise.allSettled([...assets].map((asset) => warmAsset(cache, asset)));
  await safePut(PAGE_CACHE, path, response);
}

async function warmStart(url) {
  const prefix = url.pathname.match(/^\/(?:zh-Hant|zh-Hans|ja|ko|es|fr)\//)?.[0] || '/';
  const paths = new Set([url.pathname, prefix, prefix + 'bookmarks/', prefix + 'downloads/']);
  await Promise.allSettled([...paths].map(warmPage));
  await trimCache(ASSET_CACHE);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(PRECACHE);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.allSettled(windows.map((client) => warmStart(new URL(client.url))));
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'activate') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'warm' && event.source?.url) {
    event.waitUntil(warmStart(new URL(event.source.url)));
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('eva-shell-') && name !== SHELL_CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function cached(name, request, options) {
  try {
    return await caches.match(request, { ...options, cacheName: name }) ||
      await caches.match(request, { ...options, cacheName: SAVED_CACHE });
  } catch {
    return undefined;
  }
}

async function networkFirst(event, key, navigation = false) {
  try {
    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(safePut(PAGE_CACHE, key, response.clone()));
    if (response.status < 500) return response;
    return await cached(PAGE_CACHE, key) || response;
  } catch {
    const hit = await cached(PAGE_CACHE, key, { ignoreSearch: navigation });
    if (hit) return hit;
    if (navigation) return caches.match('/offline.html', { cacheName: SHELL_CACHE });
    return Response.error();
  }
}

async function cacheFirst(event, name, refresh = false) {
  const request = event.request;
  const hit = await cached(name, request);
  if (hit && !refresh) return hit;
  const update = (async () => {
    // CORS exposes the response size and avoids opaque storage padding.
    const response = name === MEDIA_CACHE
      ? await fetch(request.url, { mode: 'cors', credentials: 'omit' })
      : await fetch(request);
    if (response.ok && response.status !== 206) {
      const copy = response.clone();
      if (hit) await safePut(name, request, copy);
      else event.waitUntil(safePut(name, request, copy));
    }
    return response;
  })();
  if (hit) {
    event.waitUntil(update.catch(() => {}));
    return hit;
  }
  return update.catch(() => name === MEDIA_CACHE ? fetch(request) : Response.error());
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  const path = url.pathname;
  if (url.origin === 'https://data.cdn.huanxiang.io') {
    if (path === '/v1/current.json') event.respondWith(networkFirst(event, request));
    else if (/^\/v1\/[a-f0-9]+\/.+\.json$/.test(path)) event.respondWith(cacheFirst(event, PAGE_CACHE));
    return;
  }
  if (/^https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/(480|1600)\/img-[a-f0-9]{32}\.webp$/.test(url.href)) {
    event.respondWith((async () => {
      if (path.includes('/1600/')) {
        const thumb = url.href.replace('/1600/', '/480/');
        const saved = await caches.match(thumb, { cacheName: SAVED_CACHE });
        if (saved) {
          if (!self.navigator.onLine) return saved;
          const response = await cacheFirst(event, MEDIA_CACHE).catch(() => null);
          return response?.ok ? response : saved;
        }
      }
      return cacheFirst(event, MEDIA_CACHE);
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(event, url.pathname, true));
  } else if (isPage(url)) {
    // Explicit download fetches are managed by the saved-article store.
    return;
  } else if (path.startsWith('/_astro/') || /^\/shell\/[\w-]+\.[a-f0-9]+\.js$/.test(path)) {
    event.respondWith(cacheFirst(event, ASSET_CACHE));
  } else if (PRECACHE.includes(path)) {
    event.respondWith(cacheFirst(event, SHELL_CACHE));
  } else if (/\.(?:png|jpe?g|webp|svg|ico|woff2?)$/.test(path)) {
    event.respondWith(cacheFirst(event, ASSET_CACHE, !/-[a-f0-9]{8}\.woff2$/.test(path)));
  } else if (path === '/offline-assets.json' || path.startsWith('/data/') || path.startsWith('/shell/') || path.endsWith('.webmanifest')) {
    event.respondWith(networkFirst(event, request));
  } else {
    event.respondWith(cacheFirst(event, PAGE_CACHE, true));
  }
});
