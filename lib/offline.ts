import { eva, t } from './eva';
import { localizedPath } from './locale';
import { dataUrl } from './data-base';
import { isCdnImage, thumbUrl } from './cdn-image';

const CACHE = 'eva-saved-v1';
const STORE = 'articles';
interface Download {
  href: string;
  title: string;
  savedAt: number;
  assets: Record<string, number>;
}

function openIndex(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('eva-offline', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'href' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function records(db: IDBDatabase): Promise<Download[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function commit(db: IDBDatabase, change: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    change(tx.objectStore(STORE));
  });
}

// All mutations share a cross-tab lock. Commit the index only after the last
// resource is present. Preserve dependencies referenced by other downloads.
async function prune(db: IDBDatabase, cache: Cache) {
  const keep = new Set((await records(db)).flatMap((entry) => Object.keys(entry.assets)));
  for (const key of await cache.keys()) {
    if (!keep.has(key.url)) await cache.delete(key);
  }
}

async function save(
  db: IDBDatabase, cache: Cache, href: string, title: string,
  sizes: Map<string, number>, shared: Record<string, number>,
) {
  const entry: Download = { href, title, savedAt: Date.now(), assets: {} };
  async function store(url: string) {
    const absolute = new URL(url, location.origin).href;
    const hit = await cache.match(absolute);
    const response = hit ?? await fetch(absolute);
    if (!response.ok) throw new Error('Offline resource unavailable');
    const size = hit && sizes.has(absolute)
      ? sizes.get(absolute)!
      : (await response.clone().arrayBuffer()).byteLength;
    entry.assets[absolute] = size;
    sizes.set(absolute, size);
    if (!hit) await cache.put(absolute, response.clone());
    return response;
  }

  const files = new Set<string>();
  const common = new Set<string>();
  const target = new URL(href, location.origin);
  if (target.origin !== location.origin) throw new Error('Invalid bookmark');
  const library = localizedPath('/bookmarks/', eva.lang);
  const first = !Object.keys(shared).length;
  for (const path of first ? [target.pathname, library] : [target.pathname]) {
    if (path === library) common.add(path);
    const response = await store(path);
    // Inert template parsing keeps remote images from loading at full size.
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const doc = template.content;
    if (!doc.querySelector('#main')) throw new Error('Unknown archive page');
    doc.querySelectorAll('link[rel=stylesheet],script[src]').forEach((el) => {
      const url = el.getAttribute('href') ?? el.getAttribute('src');
      if (!url?.startsWith('/_astro/') && !url?.startsWith('/shell/')) return;
      if (path === library) common.add(url);
      files.add(url);
    });
    if (path !== target.pathname) continue;
    const scope = target.hash ? doc.getElementById(target.hash.slice(1)) : doc.querySelector('#main');
    if (!scope) throw new Error('Bookmark target unavailable');
    scope.querySelectorAll('img[src]').forEach((image) => {
      const src = image.getAttribute('src')!;
      if (src.startsWith('/assets/') || isCdnImage(src)) files.add(thumbUrl(src));
    });
  }
  // Each batch shares one set of runtime, dictionary and library resources.
  if (first) {
    const core: string[] = await fetch('/offline-assets.json').then((res) => res.json());
    for (const file of core) {
      const locale = file.match(/^\/_astro\/(zh-Hans|zh-Hant|ja|ko|es|fr|en)\./)?.[1];
      if ((!locale || locale === eva.lang) && file.startsWith('/_astro/')) common.add(file);
    }
    for (const file of ['ids', 'shared', eva.lang]) common.add(dataUrl('bookmarks/' + file + '.json'));
    for (const file of common) files.add(file);
  }
  for (const url of files) {
    if (!(new URL(url, location.origin).href in shared)) await store(url);
  }
  for (const file of common) {
    const url = new URL(file, location.origin).href;
    shared[url] = entry.assets[url];
  }
  Object.assign(entry.assets, shared);
  await commit(db, (index) => index.put(entry));
}

export async function setupDownloads() {
  const list = document.getElementById('bmList');
  const detail = document.querySelector<HTMLElement>('.detailcard');
  const panel = document.createElement('details');
  panel.id = 'downloads';
  panel.open = location.hash === '#downloads' || !navigator.onLine;
  const summary = document.createElement('summary');
  const all = document.createElement('button');
  const clear = document.createElement('button');
  all.disabled = clear.disabled = true;
  summary.textContent = t('bm.downloads');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const links = document.createElement('ul');
  all.textContent = t('bm.allOffline');
  clear.textContent = t('bm.clearOffline');
  panel.append(summary, all, clear, status, links);
  if (list) {
    list.before(panel);
  } else if (detail) {
    const download = document.createElement('button');
    download.dataset.download = location.pathname;
    download.dataset.title = detail.querySelector('h1')?.textContent?.trim() || document.title;
    download.disabled = true;
    download.textContent = t('bm.download');
    const row = document.createElement('div');
    row.id = 'downloads';
    row.append(download, status);
    const related = detail.querySelector('.relatedlinks');
    detail.insertBefore(row, related);
  } else return;
  if (location.hash === '#downloads') panel.scrollIntoView();
  const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('[data-download]')];
  const db = await openIndex();
  const cache = await caches.open(CACHE);
  let saved: Download[] = [];
  let busy = false;
  const sizes = new Map<string, number>();
  function refresh() {
    sizes.clear();
    links.replaceChildren();
    for (const entry of saved) {
      for (const [url, bytes] of Object.entries(entry.assets)) sizes.set(url, bytes);
      if (!list) continue;
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = entry.href;
      a.textContent = entry.title;
      const remove = document.createElement('button');
      remove.textContent = t('bm.removeOffline');
      remove.disabled = busy;
      remove.onclick = () => run(() => commit(db, (index) => index.delete(entry.href)));
      li.append(a, remove);
      links.append(li);
    }
    const mb = [...sizes.values()].reduce((total, n) => total + n, 0) / 1e6;
    summary.textContent = t('bm.downloads') + ' · ' + saved.length + ' · ' + mb.toFixed(1) + ' MB';
    const pending = buttons().filter((button) => !saved.some((entry) => entry.href === button.dataset.download));
    all.disabled = busy || !pending.length || !navigator.onLine;
    clear.disabled = busy || !saved.length;
    for (const button of buttons()) {
      const downloaded = !pending.includes(button);
      button.disabled = busy || (!downloaded && !navigator.onLine);
      button.textContent = t(downloaded ? 'bm.removeOffline' : 'bm.download');
      button.onclick = () => {
        const href = button.dataset.download!;
        run(() => downloaded
          ? commit(db, (index) => index.delete(href))
          : save(db, cache, href, button.dataset.title!, sizes, {}));
      };
    }
  }
  async function reload() {
    saved = (await records(db)).sort((a, b) => b.savedAt - a.savedAt);
    refresh();
  }
  const channel = new BroadcastChannel('eva-downloads');
  channel.onmessage = reload;
  async function run(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    status.textContent = t('bm.loading');
    refresh();
    try {
      await navigator.locks.request(CACHE, async () => {
        try {
          await action();
        } finally {
          await prune(db, cache);
        }
      });
      status.textContent = '';
    } catch {
      panel.open = true;
      status.textContent = t('bm.offlineFail');
    } finally {
      busy = false;
      channel.postMessage('change');
      await reload();
    }
  }
  all.onclick = () => run(async () => {
    const pending = buttons().filter((button) => !saved.some((entry) => entry.href === button.dataset.download));
    const shared: Record<string, number> = {};
    let failures = 0;
    for (const [i, button] of pending.entries()) {
      status.textContent = t('bm.loading') + ' ' + (i + 1) + ' / ' + pending.length;
      try {
        await save(db, cache, button.dataset.download!, button.dataset.title!, sizes, shared);
      } catch {
        failures++;
      }
    }
    if (failures) throw new Error('Incomplete batch');
  });
  clear.onclick = () => {
    if (confirm(t('bm.clearOffline') + ' (' + saved.length + ')?')) run(() => commit(db, (index) => index.clear()));
  };
  list?.addEventListener('eva:rendered', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('offline', refresh);
  await reload();
}
