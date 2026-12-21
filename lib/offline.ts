import { eva, t } from './eva';
import { localizedPath } from './locale';
import { dataUrl, fetchDataJson } from './data-base';
import { isCdnImage, thumbUrl } from './cdn-image';
import { CHECK_SVG, CLOSE_SVG, DOWNLOAD_SVG } from './icons';

const CACHE = 'eva-saved-v1';
const STORE = 'articles';
interface Download {
  href: string;
  title: string;
  savedAt: number;
  assets: Record<string, number>;
  /* Article + its images only; shared runtime/library resources
     are counted once in the management page total, not per item. */
  size?: number;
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
  /* The management page and the bookmarks page ride along with
     every download set, so both stay reachable offline. */
  const libraries = [
    localizedPath('/downloads/', eva.lang),
    localizedPath('/bookmarks/', eva.lang),
  ];
  const first = !Object.keys(shared).length;
  for (const path of first ? [target.pathname, ...libraries] : [target.pathname]) {
    if (libraries.includes(path)) common.add(path);
    const response = await store(path);
    // Inert template parsing keeps remote images from loading at full size.
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const doc = template.content;
    if (!doc.querySelector('#main')) throw new Error('Unknown archive page');
    doc.querySelectorAll('link[rel=stylesheet],script[src]').forEach((el) => {
      const url = el.getAttribute('href') ?? el.getAttribute('src');
      if (!url?.startsWith('/_astro/') && !url?.startsWith('/shell/')) return;
      if (libraries.includes(path)) common.add(url);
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
  entry.size = Object.entries(entry.assets)
    .filter(([url]) => !(url in shared))
    .reduce((total, [, bytes]) => total + bytes, 0);
  await commit(db, (index) => index.put(entry));
}

/* Per-item size for entries saved before `size` existed: everything
   except the shared runtime, library pages and bookmark data. */
function ownSize(entry: Download): number {
  if (typeof entry.size === 'number') return entry.size;
  return Object.entries(entry.assets)
    .filter(([url]) => {
      const path = new URL(url).pathname;
      return !path.startsWith('/_astro/') && !path.startsWith('/shell/')
        && !/\/(?:bookmarks|downloads)\/$/.test(path)
        && !path.includes('/bookmarks/');
    })
    .reduce((total, [, bytes]) => total + bytes, 0);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/* Second confirmation for download / remove / clear-all. A real
   dialog, not native confirm(): site-styled, Esc and backdrop
   cancel, focus trapped between the two buttons and restored to
   the opener afterwards. */
function confirmDialog(options: {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const opener = document.activeElement as HTMLElement | null;
    const modal = document.createElement('div');
    modal.className = 'dlmodal';
    const panel = document.createElement('div');
    panel.className = 'dlpanel';
    panel.setAttribute('role', 'alertdialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'dlDialogTitle');
    panel.setAttribute('aria-describedby', 'dlDialogBody');
    const heading = document.createElement('h2');
    heading.id = 'dlDialogTitle';
    heading.textContent = options.title;
    const body = document.createElement('p');
    body.id = 'dlDialogBody';
    body.textContent = options.body;
    const actions = document.createElement('div');
    actions.className = 'dlactions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'dlcancel';
    cancel.textContent = t('bm.cancel');
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'dlconfirm' + (options.danger ? ' danger' : '');
    confirm.textContent = options.confirmLabel;
    actions.append(cancel, confirm);
    panel.append(heading, body, actions);
    modal.append(panel);
    document.body.append(modal);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const close = (result: boolean) => {
      modal.remove();
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
      resolve(result);
    };
    cancel.onclick = () => close(false);
    confirm.onclick = () => close(true);
    modal.addEventListener('pointerdown', (event) => {
      if (event.target === modal) close(false);
    });
    modal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close(false);
      if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === confirm ? cancel : confirm).focus();
      }
    });
    (options.danger ? cancel : confirm).focus();
  });
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
function showToast(message: string, linkLabel?: string) {
  document.querySelector('.dltoast')?.remove();
  if (toastTimer) clearTimeout(toastTimer);
  const toast = document.createElement('div');
  toast.className = 'bmtoast dltoast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  const text = document.createElement('span');
  text.className = 'bmtoast-saved';
  text.textContent = message;
  toast.append(text);
  if (linkLabel) {
    const link = document.createElement('a');
    link.className = 'bmtoast-link';
    link.href = localizedPath('/downloads/', eva.lang);
    const action = document.createElement('span');
    action.className = 'bmtoast-action';
    action.textContent = linkLabel;
    link.append(action);
    toast.append(link);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'bmtoast-close';
  close.setAttribute('aria-label', t('bm.toastClose'));
  close.innerHTML = CLOSE_SVG;
  close.onclick = () => toast.remove();
  toast.append(close);
  document.body.append(toast);
  toastTimer = setTimeout(() => toast.remove(), 4500);
}

export async function setupDownloads() {
  const root = document.getElementById('dlRoot');
  const detail = document.querySelector<HTMLElement>('.detailcard');

  /* Detail pages whose card has no action row yet (people, codex,
     scenes, impact): one tidy row at the end of the card, download
     first, sharing the row with the share button when present.
     News/collaboration cards already carry their button from
     lib/bookmarks.ts, first in .cardactions. */
  if (detail && !detail.querySelector('[data-download]')) {
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'dlbtn';
    download.disabled = true;
    download.dataset.download = location.pathname;
    download.dataset.title = detail.querySelector('h1')?.textContent?.trim() || document.title;
    download.innerHTML = DOWNLOAD_SVG + '<span class="dltx"></span>';
    download.querySelector('.dltx')!.textContent = t('bm.download');
    const row = document.createElement('div');
    row.className = 'cardactions';
    const share = detail.querySelector('.sharebtn');
    if (share) {
      share.before(row);
      row.append(download, share);
    } else {
      detail.insertBefore(row, detail.querySelector('.relatedlinks'));
      row.append(download);
    }
  }

  const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('[data-download]')];
  if (!root && !buttons().length) return;

  /* Management page chrome, rendered once; the list re-renders on
     every index change. */
  let status: HTMLElement | null = null;
  let summary: HTMLElement | null = null;
  let listEl: HTMLElement | null = null;
  let bulkBtn: HTMLButtonElement | null = null;
  let clearBtn: HTMLButtonElement | null = null;
  if (root) {
    const bar = document.createElement('div');
    bar.className = 'bmbar dlbar';
    summary = document.createElement('span');
    summary.className = 'cnt';
    summary.setAttribute('aria-live', 'polite');
    const tools = document.createElement('div');
    tools.className = 'bmtools';
    bulkBtn = document.createElement('button');
    bulkBtn.type = 'button';
    bulkBtn.className = 'bmtool';
    bulkBtn.disabled = true;
    bulkBtn.innerHTML = DOWNLOAD_SVG + '<span></span>';
    bulkBtn.querySelector('span')!.textContent = t('bm.allOffline');
    clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'bmtool dlclear';
    clearBtn.disabled = true;
    clearBtn.textContent = t('bm.clearOffline');
    const bookmarksLink = document.createElement('a');
    bookmarksLink.className = 'bmtool dlentry';
    bookmarksLink.href = localizedPath('/bookmarks/', eva.lang);
    bookmarksLink.textContent = '☆ ' + t('bm.title');
    tools.append(bulkBtn, clearBtn, bookmarksLink);
    bar.append(summary, tools);
    status = document.createElement('p');
    status.className = 'bmstatus';
    status.setAttribute('role', 'status');
    listEl = document.createElement('div');
    root.replaceChildren(bar, status, listEl);
  }

  const db = await openIndex();
  const cache = await caches.open(CACHE);
  let saved: Download[] = [];
  let busy = false;
  let busyHref: string | null = null;
  const sizes = new Map<string, number>();
  /* Bookmarks not yet downloaded, for the bulk button. Loaded from
     the same metadata the bookmarks page uses; absent offline. */
  let pendingBookmarks: { href: string; title: string }[] | null = null;

  async function loadPendingBookmarks() {
    if (!root || !navigator.onLine) return;
    try {
      const ids: string[] = JSON.parse(localStorage.getItem('eva-bookmarks-v1') ?? '[]');
      if (!ids.length) {
        pendingBookmarks = [];
        return;
      }
      const [shared, localized] = await Promise.all([
        fetchDataJson<Record<string, unknown[]>>('bookmarks/shared.json', 'bookmarks'),
        fetchDataJson<Record<string, unknown[]>>(`bookmarks/${eva.lang}.json`, 'bookmarks'),
      ]);
      pendingBookmarks = ids.flatMap((id) => {
        const base = shared[id];
        const href = (base?.[4] || base?.[2]) as string | undefined;
        if (!href) return [];
        return [{
          href: localizedPath(href, eva.lang),
          title: (localized[id]?.[1] as string) || id,
        }];
      });
    } catch {
      pendingBookmarks = null;
    }
  }

  function refresh() {
    sizes.clear();
    for (const entry of saved) {
      for (const [url, bytes] of Object.entries(entry.assets)) sizes.set(url, bytes);
    }
    const total = [...sizes.values()].reduce((sum, n) => sum + n, 0);
    if (summary) {
      summary.textContent = saved.length
        ? t('bm.dlCount', { n: saved.length, size: formatSize(total) })
        : '';
    }
    if (listEl) {
      listEl.replaceChildren();
      if (!saved.length) {
        const empty = document.createElement('div');
        empty.className = 'bmempty';
        const icon = document.createElement('span');
        icon.className = 'star';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = DOWNLOAD_SVG;
        const p1 = document.createElement('p');
        p1.style.margin = '0 0 4px';
        const strong = document.createElement('strong');
        strong.textContent = t('bm.dlEmpty');
        p1.append(strong);
        const p2 = document.createElement('p');
        p2.style.margin = '0';
        p2.textContent = t('bm.dlEmptyHint');
        empty.append(icon, p1, p2);
        listEl.append(empty);
      } else {
        const list = document.createElement('ul');
        list.className = 'dllist';
        for (const entry of saved) {
          const li = document.createElement('li');
          const main = document.createElement('div');
          main.className = 'dlmain';
          const a = document.createElement('a');
          a.href = entry.href;
          a.textContent = entry.title;
          const meta = document.createElement('span');
          meta.className = 'dlmeta';
          const date = new Date(entry.savedAt).toLocaleDateString(eva.lang, {
            year: 'numeric', month: 'short', day: 'numeric',
          });
          meta.textContent = t('bm.dlDate', { date }) + ' · ' + formatSize(ownSize(entry));
          main.append(a, meta);
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'dlremove';
          remove.textContent = t('bm.removeOffline');
          remove.disabled = busy;
          remove.onclick = async () => {
            if (await confirmDialog({
              title: t('bm.confirmRemoveTitle'),
              body: t('bm.confirmRemoveBody', { title: entry.title }),
              confirmLabel: t('bm.removeOffline'),
              danger: true,
            })) {
              await run(() => commit(db, (index) => index.delete(entry.href)));
            }
          };
          li.append(main, remove);
          list.append(li);
        }
        listEl.append(list);
      }
    }
    const pending = pendingBookmarks?.filter(
      (item) => !saved.some((entry) => entry.href === item.href),
    );
    if (bulkBtn) bulkBtn.disabled = busy || !pending?.length || !navigator.onLine;
    if (clearBtn) clearBtn.disabled = busy || !saved.length;
    for (const button of buttons()) {
      const href = button.dataset.download!;
      const downloaded = saved.some((entry) => entry.href === href);
      const isBusy = busy && busyHref === href;
      button.disabled = busy || (!downloaded && !navigator.onLine);
      button.setAttribute('aria-pressed', downloaded ? 'true' : 'false');
      button.innerHTML = (downloaded ? CHECK_SVG : DOWNLOAD_SVG)
        + '<span class="dltx"></span>';
      button.querySelector('.dltx')!.textContent = isBusy
        ? t('bm.downloading')
        : t(downloaded ? 'bm.downloaded' : 'bm.download');
      button.setAttribute(
        'aria-label',
        t(downloaded ? 'bm.removeOffline' : 'bm.download') + ': ' + button.dataset.title,
      );
      button.onclick = async () => {
        if (downloaded) {
          if (await confirmDialog({
            title: t('bm.confirmRemoveTitle'),
            body: t('bm.confirmRemoveBody', { title: button.dataset.title! }),
            confirmLabel: t('bm.removeOffline'),
            danger: true,
          })) {
            await run(() => commit(db, (index) => index.delete(href)));
          }
          return;
        }
        if (await confirmDialog({
          title: t('bm.confirmDownloadTitle'),
          body: t('bm.confirmDownloadBody', { title: button.dataset.title! }),
          confirmLabel: t('bm.startDownload'),
        })) {
          busyHref = href;
          const ok = await run(() => save(db, cache, href, button.dataset.title!, sizes, {}));
          busyHref = null;
          if (ok) showToast('✓ ' + t('bm.downloaded'), t('bm.viewDownloads'));
          refresh();
        }
      };
    }
  }

  async function reload() {
    saved = (await records(db)).sort((a, b) => b.savedAt - a.savedAt);
    refresh();
  }
  const channel = new BroadcastChannel('eva-downloads');
  channel.onmessage = reload;
  async function run(action: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    if (status) status.textContent = t('bm.loading');
    refresh();
    let ok = true;
    try {
      await navigator.locks.request(CACHE, async () => {
        try {
          await action();
        } finally {
          await prune(db, cache);
        }
      });
      if (status) status.textContent = '';
    } catch {
      ok = false;
      if (status) status.textContent = t('bm.offlineFail');
      else showToast(t('bm.offlineFail'));
    } finally {
      busy = false;
      channel.postMessage('change');
      await reload();
    }
    return ok;
  }
  if (bulkBtn) {
    bulkBtn.onclick = async () => {
      const pending = (pendingBookmarks ?? []).filter(
        (item) => !saved.some((entry) => entry.href === item.href),
      );
      if (!pending.length) return;
      if (!await confirmDialog({
        title: t('bm.confirmAllTitle'),
        body: t('bm.confirmAllBody', { n: pending.length }),
        confirmLabel: t('bm.startDownload'),
      })) return;
      const ok = await run(async () => {
        const shared: Record<string, number> = {};
        let failures = 0;
        for (const [i, item] of pending.entries()) {
          if (status) status.textContent = t('bm.loading') + ' ' + (i + 1) + ' / ' + pending.length;
          try {
            await save(db, cache, item.href, item.title, sizes, shared);
          } catch {
            failures++;
          }
        }
        if (failures) throw new Error('Incomplete batch');
      });
      if (ok) showToast('✓ ' + t('bm.downloaded'));
    };
  }
  if (clearBtn) {
    clearBtn.onclick = async () => {
      if (await confirmDialog({
        title: t('bm.confirmClearTitle'),
        body: t('bm.confirmClearBody', { n: saved.length }),
        confirmLabel: t('bm.clearOffline'),
        danger: true,
      })) {
        await run(() => commit(db, (index) => index.clear()));
      }
    };
  }
  window.addEventListener('eva:download-buttons', refresh);
  window.addEventListener('online', () => {
    refresh();
    void loadPendingBookmarks().then(refresh);
  });
  window.addEventListener('offline', refresh);
  await loadPendingBookmarks();
  await reload();
}
