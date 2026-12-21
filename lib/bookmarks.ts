import { eva, requestJump, t } from './eva';
import { localizedPath, langIndex } from './locale';
import { fetchDataJson } from './data-base';
import { thumbUrl } from './cdn-image';
import { DOWNLOAD_SVG } from './icons';
import { BM_KEY, currentBookmark, ensureBookmarkIds, isKnownBookmark, loadBookmarks } from './page-runtime';

type BookmarkKind = 'people' | 'scenes' | 'episodes' | 'news' | 'collab';

interface BookmarkInfo {
  kind: BookmarkKind;
  panelId?: string;
  /** Unprefixed detail URL for news/collaboration bookmarks. */
  href?: string;
  img: string | null;
  alt?: string | null;
  title: string;
  sub: string;
}

/* Bookmark metadata loads lazily, only on the bookmarks page, and
   only the current language's file (~1MB, not the old 8.3MB
   all-language chunk). Buttons elsewhere need only the item ID,
   which is already present in the card markup, so list/detail
   pages do not download metadata for thousands of records. */
let BOOKMARKS: Record<string, BookmarkInfo> = {};
let bookmarksLang: string | null = null;
let bookmarksPromise: Promise<void> | null = null;
function ensureBookmarks(): Promise<void> {
  if (bookmarksLang !== eva.lang) {
    bookmarksLang = eva.lang;
    const fetchJson = (path: string) =>
      fetchDataJson<Record<string, unknown[]>>(path, 'bookmarks');
    bookmarksPromise = Promise.all([
      fetchJson('bookmarks/shared.json'),
      fetchJson(`bookmarks/${eva.lang}.json`),
    ]).then(([shared, data]) => {
      /* Tuple entries (scripts/generate-bookmarks.mjs): shared
         [kind, panelId, href, img], per-language [alt, title, sub]. */
      BOOKMARKS = Object.fromEntries(
        Object.entries(data).map(([id, tuple]) => {
          const base = shared[id] ?? [];
          return [
            id,
            {
              kind: base[0] as BookmarkKind,
              panelId: (base[1] as string | null) ?? undefined,
              href: (base[2] as string | null) ?? undefined,
              img: base[3] as string | null,
              alt: tuple[0] as string | null,
              title: tuple[1] as string,
              sub: tuple[2] as string,
            },
          ];
        }),
      );
    })
      .catch((error) => {
        bookmarksLang = null;
        bookmarksPromise = null;
        throw error;
      });
  }
  return bookmarksPromise ?? Promise.resolve();
}

const BM_CONFIRM = [
  '再點一次確認清除', '再撳一次確認清除', '再点一次确认清除',
  'Tap again to confirm', 'もう一度押して確認', '한 번 더 눌러 확인',
  'Toca de nuevo para confirmar', 'Appuyez à nouveau pour confirmer',
];


/* ---------------- bookmarks ---------------- */
interface BookmarkItem {
  kind: BookmarkKind;
  el: Element;
  titleEl: Element | null;
}

export function initBookmarks(disposers: (() => void)[]): void {
  const listWrap = document.getElementById('bmList');

  /* Collect bookmarkable elements on this page. News and
     collaboration cards carry their record ID in markup, so their
     buttons work on list, home and detail pages without loading the
     full bookmark metadata chunk. */
  function collectItems(
    scope: ParentNode,
  ): [string, BookmarkItem][] {
    const found: Record<string, BookmarkItem> = {};
    document
      .querySelectorAll('#view-people .subpanel[id^="p-"]')
      .forEach((panel) => {
      const person = panel.querySelector('.person');
      if (!person) return;
      found['person:' + panel.id.slice(2)] = {
        kind: 'people',
        el: person,
        titleEl: person.querySelector('h3, h1.detailh1'),
      };
    });
    document.querySelectorAll('#scenegrid .scene').forEach((card, idx) => {
    const source = card.querySelector('[data-i18n$=".src"]');
    const key = source?.getAttribute('data-i18n')?.replace(/\.src$/, '') ?? 'sc' + (idx + 1);
    found['scene:' + key] = {
      kind: 'scenes',
      el: card,
      titleEl: card.querySelector('.src'),
    };
    });
    document.querySelectorAll('#eplist details.ep').forEach((ep, idx) => {
    const no = ep.querySelector('summary [data-i18n$=".no"]');
    const key = no
      ? no.getAttribute('data-i18n')!.replace(/\.no$/, '')
      : 'ep' + (idx + 1);
    found['ep:' + key] = {
      kind: 'episodes',
      el: ep,
      titleEl: ep.querySelector('summary'),
    };
    });
    scope
      .querySelectorAll('.newscard[data-news-id]')
      .forEach((card) => {
      const id = card.getAttribute('data-news-id');
      if (!id) return;
      found['news:' + id] = {
        kind: 'news',
        el: card,
        titleEl: card.querySelector('.detailh1, .cardheading, h3'),
      };
    });
    scope
      .querySelectorAll('.collabcard[data-collab-id]')
      .forEach((card) => {
      const id = card.getAttribute('data-collab-id');
      if (!id) return;
      found['collab:' + id] = {
        kind: 'collab',
        el: card,
        titleEl: card.querySelector('.detailh1, .cardheading, h3'),
      };
    });
    return Object.entries(found);
  }

  const items: Record<string, BookmarkItem> = Object.fromEntries(
    collectItems(document),
  );

  if (
    !listWrap &&
    !Object.keys(items).length &&
    !document.querySelector('#newsGrid, #view-collab')
  ) {
    return;
  }

  let saved = loadBookmarks();
  let metadataReady = Object.keys(BOOKMARKS).length > 0;
  let disposed = false;
  let clearArmed = false;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  let status: {
    key: string;
    vars?: Record<string, string | number>;
    error?: boolean;
  } | null = null;
  let noticeText: HTMLElement | null = null;
  let exportBtn: HTMLButtonElement | null = null;
  let importBtn: HTMLButtonElement | null = null;
  let importInput: HTMLInputElement | null = null;
  let statusEl: HTMLElement | null = null;

  const isSaved = (id: string) => saved.includes(id);
  const knownSaved = () => saved.filter(isKnownBookmark);

  function renderStatus(): void {
    if (!statusEl) return;
    statusEl.textContent = status
      ? t(status.key, status.vars)
      : t('bm.importHint');
    statusEl.classList.toggle('error', !!status?.error);
  }

  function setStatus(
    key: string,
    vars?: Record<string, string | number>,
    error = false,
  ): void {
    status = { key, vars, error };
    renderStatus();
  }

  const persist = (): boolean => {
    try {
      localStorage.setItem(BM_KEY, JSON.stringify(saved));
    } catch {
      return false;
    }
    window.dispatchEvent(new CustomEvent('eva:bookmarks'));
    return true;
  };

  const updateSaved = (next: string[]): boolean => {
    const previous = saved;
    saved = [...new Set(next)];
    if (persist()) return true;
    saved = previous;
    setStatus('bm.saveError', undefined, true);
    return false;
  };

  function itemTitle(id: string, item: BookmarkItem): string {
    const info = BOOKMARKS[id];
    if (info) {
      return info.title || id;
    }
    if (!item.titleEl) return id;
    const clone = item.titleEl.cloneNode(true) as Element;
    clone
      .querySelectorAll('.bmbtn, .sharebtn, .chev, .klabel')
      .forEach((el) => el.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim() || id;
  }

  /* Saved toast: shown only after a successful bookmark ADD via a
     .bmbtn. The whole label is a link to the bookmarks list in the
     current language; a small close button dismisses without
     navigating. Never steals focus, auto-dismisses, and a new add
     replaces the existing toast instead of stacking. */
  let bmToast: HTMLElement | null = null;
  let bmToastTimer: ReturnType<typeof setTimeout> | null = null;
  const dismissBmToast = (): void => {
    if (bmToastTimer) clearTimeout(bmToastTimer);
    bmToastTimer = null;
    bmToast?.remove();
    bmToast = null;
  };
  const showBmToast = (): void => {
    dismissBmToast();
    const toast = document.createElement('div');
    toast.className = 'bmtoast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    const link = document.createElement('a');
    link.className = 'bmtoast-link';
    link.href = localizedPath('/bookmarks/', eva.lang);
    const savedLabel = document.createElement('span');
    savedLabel.className = 'bmtoast-saved';
    savedLabel.textContent = '★ ' + t('bm.saved');
    const action = document.createElement('span');
    action.className = 'bmtoast-action';
    action.textContent = t('bm.viewList');
    link.append(savedLabel, action);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'bmtoast-close';
    close.setAttribute('aria-label', t('bm.toastClose'));
    close.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    close.addEventListener('click', dismissBmToast);
    toast.append(link, close);
    document.body.appendChild(toast);
    bmToast = toast;
    bmToastTimer = setTimeout(dismissBmToast, 3500);
  };

  const bmBtns: HTMLButtonElement[] = [];
  function addButtons(entries: [string, BookmarkItem][]): void {
    entries.forEach(([id, item]) => {
      if (item.el.querySelector('[data-bmid]')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bmbtn';
      b.setAttribute('data-bmid', id);
      b.innerHTML =
        '<span class="star" aria-hidden="true">☆</span><span class="bmtx"></span>';
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const wasSaved = isSaved(id);
        const ok = updateSaved(
          wasSaved ? saved.filter((x) => x !== id) : [...saved, id],
        );
        if (ok && !wasSaved) showBmToast();
        else if (ok && wasSaved) dismissBmToast();
        refresh();
      });

      if (item.kind === 'people' && !item.el.closest('.detailcard')) {
        const panel = item.el.closest('.subpanel');
        const share = panel?.querySelector('.sharebtn');
        if (panel && share) panel.insertBefore(b, share);
        else item.el.appendChild(b);
      } else if (item.kind === 'scenes') {
        const copy = item.el.querySelector('.copybtn');
        if (copy?.parentNode) {
          const row = document.createElement('div');
          row.className = 'bmrow';
          copy.parentNode.insertBefore(row, copy);
          row.appendChild(copy);
          row.appendChild(b);
        } else item.el.appendChild(b);
      } else if (item.kind === 'episodes') {
        const sum = item.el.querySelector('summary');
        const chev = sum?.querySelector('.chev');
        if (sum) sum.insertBefore(b, chev ?? null);
      } else {
        const host = item.kind === 'people'
          ? item.el.querySelector('.in') ?? item.el
          : item.el;
        // The service worker can finish loading before bookmarks.
        // Move its live controls together so their handlers survive.
        const detail = item.el.closest('.detailcard');
        const row = detail?.querySelector('.cardactions') ?? document.createElement('div');
        row.className = 'cardactions';
        const share = row.querySelector('.sharebtn') ?? host.querySelector(':scope > .sharebtn');
        host.appendChild(row);
        /* Offline cache first, then bookmark, then share — detail
           pages only (Huan, 2026-12-21): list/home/sidebar cards
           get no cache button. The button is inert until
           lib/offline.ts wires it (it owns the cached state,
           confirmation and storage); pages without service-worker
           support never show it. */
        if (
          detail && !row.querySelector('[data-download]')
          && 'serviceWorker' in navigator && 'caches' in window && 'indexedDB' in window
        ) {
          const href = item.el.querySelector<HTMLAnchorElement>(
            'a.cardtitlelink',
          )?.pathname ?? location.pathname;
          const download = document.createElement('button');
          download.type = 'button';
          download.className = 'dlbtn';
          download.disabled = true;
          download.dataset.download = href;
          download.dataset.title = itemTitle(id, item);
          download.innerHTML =
            DOWNLOAD_SVG + '<span class="dltx"></span>';
          download.querySelector('.dltx')!.textContent = t('bm.download');
          row.appendChild(download);
        }
        row.appendChild(b);
        if (share) row.appendChild(share);
      }
      bmBtns.push(b);
    });
  }
  addButtons(Object.entries(items));
  window.dispatchEvent(new Event('eva:bookmarks-ready'));

  function gotoItem(id: string): void {
    const info = BOOKMARKS[id];
    if (!info) return;
    if (info.kind === 'people') {
      requestJump({
        view: 'people',
        sub: info.panelId,
        elementId: info.panelId,
        flashClass: 'bm-flash',
        block: 'start',
      });
    } else if (info.kind === 'scenes') {
      requestJump({
        view: 'scenes',
        bookmarkId: id,
        resetFilters: true,
        flashClass: 'bm-flash',
        block: 'start',
      });
    } else if (info.kind === 'episodes') {
      requestJump({
        view: 'episodes',
        bookmarkId: id,
        resetFilters: true,
        openDetails: true,
        flashClass: 'bm-flash',
        block: 'start',
      });
    }
  }

  function exportBookmarks(): void {
    const ids = knownSaved();
    if (!ids.length) return;
    const payload = {
      app: 'EVA ARCHIVE',
      type: 'eva-bookmarks',
      version: 1,
      exportedAt: new Date().toISOString(),
      bookmarks: ids,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `eva-archive-bookmarks-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('bm.exported', { n: ids.length });
  }

  async function importBookmarks(file: File): Promise<void> {
    try {
      if (file.size > 2_000_000) throw new Error('bookmark file too large');
      const parsed: unknown = JSON.parse(await file.text());
      const raw = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { bookmarks?: unknown }).bookmarks)
          ? ((parsed as { bookmarks: unknown[] }).bookmarks as unknown[])
          : null;
      if (!raw) throw new Error('not a bookmarks file');
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        'type' in parsed &&
        (parsed as { type?: unknown }).type !== 'eva-bookmarks'
      ) {
        throw new Error('not a bookmarks file');
      }

      const incoming = raw.filter(
        (id): id is string => typeof id === 'string',
      );
      await ensureBookmarkIds();
      const valid = [...new Set(incoming.map(currentBookmark))].filter(isKnownBookmark);
      const added = valid.filter((id) => !saved.includes(id));
      const skipped = raw.length - added.length;
      if (!added.length) {
        setStatus('bm.importNone');
      } else if (updateSaved([...saved, ...added])) {
        setStatus('bm.imported', { added: added.length, skipped });
      }
    } catch {
      setStatus('bm.importError', undefined, true);
    }
    refresh();
  }

  function setupListControls(): void {
    const view = document.getElementById('view-bookmarks');
    if (!view) return;

    let notice = view.querySelector<HTMLElement>('.bmnotice');
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'bmnotice';
      const star = document.createElement('span');
      star.className = 'star';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = '☆';
      noticeText = document.createElement('p');
      notice.appendChild(star);
      notice.appendChild(noticeText);
      const lead = view.querySelector('.lead');
      if (lead) lead.after(notice);
      else view.querySelector('.wrap')?.prepend(notice);
    } else {
      noticeText = notice.querySelector('p');
    }

    const bar = view.querySelector<HTMLElement>('.bmbar');
    if (!bar) return;
    let tools = bar.querySelector<HTMLElement>('.bmtools');
    if (!tools) {
      tools = document.createElement('div');
      tools.className = 'bmtools';

      exportBtn = document.createElement('button');
      exportBtn.type = 'button';
      exportBtn.className = 'bmtool';
      exportBtn.innerHTML =
        '<span aria-hidden="true">⇩</span> <span class="bmtool-label"></span>';
      exportBtn.addEventListener('click', exportBookmarks);

      importBtn = document.createElement('button');
      importBtn.type = 'button';
      importBtn.className = 'bmtool';
      importBtn.innerHTML =
        '<span aria-hidden="true">⇪</span> <span class="bmtool-label"></span>';

      importInput = document.createElement('input');
      importInput.type = 'file';
      importInput.accept = 'application/json,.json';
      importInput.hidden = true;
      importInput.addEventListener('change', () => {
        const file = importInput?.files?.[0];
        if (importInput) importInput.value = '';
        if (file) void importBookmarks(file);
      });
      importBtn.addEventListener('click', () => importInput?.click());

      /* Offline downloads are managed on their own page; this is
         only the entry point, no duplicate list here. */
      const downloadsLink = document.createElement('a');
      downloadsLink.className = 'bmtool dlentry';
      downloadsLink.href = localizedPath('/downloads/', eva.lang);
      downloadsLink.innerHTML =
        DOWNLOAD_SVG + '<span class="dlentry-label"></span>';
      downloadsLink.querySelector('.dlentry-label')!.textContent =
        t('bm.downloads');

      tools.appendChild(downloadsLink);
      tools.appendChild(exportBtn);
      tools.appendChild(importBtn);
      tools.appendChild(importInput);
      const clearBtn = bar.querySelector('#bmClear');
      if (clearBtn) bar.insertBefore(tools, clearBtn);
      else bar.appendChild(tools);
    } else {
      const buttons = tools.querySelectorAll<HTMLButtonElement>('button.bmtool');
      exportBtn = buttons[0] ?? null;
      importBtn = buttons[1] ?? null;
      importInput = tools.querySelector<HTMLInputElement>('input[type="file"]');
    }

    statusEl = view.querySelector<HTMLElement>('.bmstatus');
    if (!statusEl) {
      statusEl = document.createElement('p');
      statusEl.className = 'bmstatus';
      statusEl.setAttribute('aria-live', 'polite');
      bar.after(statusEl);
    }
  }

  function renderList(): void {
    const wrap = document.getElementById('bmList');
    if (!wrap) return;
    const li = langIndex(eva.lang);
    const known = knownSaved();
    const cnt = document.getElementById('bmCount');
    if (cnt) {
      cnt.textContent = known.length
        ? t('bm.count', { n: known.length })
        : '';
    }
    const clearBtn = document.getElementById(
      'bmClear',
    ) as HTMLButtonElement | null;
    if (clearBtn) {
      clearBtn.hidden = !known.length;
      if (!clearArmed) {
        const span = clearBtn.querySelector('span');
        if (span) span.textContent = t('bm.clear');
      }
    }
    if (exportBtn) exportBtn.disabled = !known.length;

    wrap.innerHTML = '';
    if (!metadataReady) {
      const loading = document.createElement('div');
      loading.className = 'bmempty';
      loading.textContent = t('bm.loading');
      wrap.appendChild(loading);
      return;
    }

    const valid = saved.filter((id) => !!BOOKMARKS[id]);
    if (!valid.length) {
      const empty = document.createElement('div');
      empty.className = 'bmempty';
      const star = document.createElement('span');
      star.className = 'star';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = '☆';
      const p1 = document.createElement('p');
      p1.style.margin = '0 0 4px';
      const strong = document.createElement('strong');
      strong.textContent = t('bm.empty');
      p1.appendChild(strong);
      const p2 = document.createElement('p');
      p2.style.margin = '0';
      p2.textContent = t('bm.emptyHint');
      empty.appendChild(star);
      empty.appendChild(p1);
      empty.appendChild(p2);
      wrap.appendChild(empty);
      return;
    }

    (['news', 'collab', 'people', 'scenes', 'episodes'] as const).forEach(
      (kind) => {
        const group = valid.filter((id) => BOOKMARKS[id].kind === kind);
        if (!group.length) return;
        const gh = document.createElement('p');
        gh.className = 'bmgroup';
        gh.textContent = '// ' + t('bm.' + kind) + ' (' + group.length + ')';
        wrap.appendChild(gh);
        const list = document.createElement('div');
        list.className = 'bmlist';
        group.forEach((id) => {
          const d = BOOKMARKS[id];
          const title = d.title || id;
          const sub = d.sub || '';
          const card = document.createElement('article');
          card.className = 'bmitem';
          if (d.img) {
            const im = document.createElement('img');
            im.src = thumbUrl(d.img);
            im.alt = d.alt ?? title;
            im.loading = 'lazy';
            im.decoding = 'async';
            card.appendChild(im);
          }
          const tx = document.createElement('div');
          tx.className = 'tx';
          const k = document.createElement('p');
          k.className = 'kind';
          k.textContent = t('bm.' + kind);
          const h = document.createElement('h3');
          h.textContent = title;
          const subEl = document.createElement('p');
          subEl.className = 'sub';
          subEl.textContent = sub;
          const acts = document.createElement('div');
          acts.className = 'acts';
          if (d.href) {
            const go = document.createElement('a');
            go.className = 'go';
            go.href = localizedPath(d.href, eva.lang);
            go.textContent = t('bm.goto');
            go.setAttribute('aria-label', t('bm.goto') + ' ' + title);
            acts.appendChild(go);
          } else {
            const go = document.createElement('button');
            go.type = 'button';
            go.textContent = t('bm.goto');
            go.setAttribute('aria-label', t('bm.goto') + ' ' + title);
            go.addEventListener('click', () => gotoItem(id));
            acts.appendChild(go);
          }
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'rm';
          rm.textContent = '★ ' + t('bm.remove');
          rm.setAttribute(
            'aria-label',
            t('bm.removeLabel', { title }),
          );
          rm.addEventListener('click', () => {
            if (updateSaved(saved.filter((x) => x !== id)))
              dismissBmToast();
            refresh();
          });
          acts.appendChild(rm);
          tx.appendChild(k);
          tx.appendChild(h);
          tx.appendChild(subEl);
          tx.appendChild(acts);
          card.appendChild(tx);
          list.appendChild(card);
        });
        wrap.appendChild(list);
      },
    );
  }

  function refresh(): void {
    bmBtns.forEach((b) => {
      const id = b.getAttribute('data-bmid')!;
      const item = items[id];
      const on = isSaved(id);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.querySelector('.star')!.textContent = on ? '★' : '☆';
      b.querySelector('.bmtx')!.textContent = on
        ? t('bm.saved')
        : t('bm.add');
      b.setAttribute(
        'aria-label',
        t(on ? 'bm.removeLabel' : 'bm.addLabel', {
          title: item ? itemTitle(id, item) : id,
        }),
      );
    });
    if (noticeText) noticeText.textContent = t('bm.notice');
    const exportLabel = exportBtn?.querySelector('.bmtool-label');
    if (exportLabel) exportLabel.textContent = t('bm.export');
    const importLabel = importBtn?.querySelector('.bmtool-label');
    if (importLabel) importLabel.textContent = t('bm.import');
    if (importInput) importInput.setAttribute('aria-label', t('bm.import'));
    renderStatus();
    renderList();
    listWrap?.dispatchEvent(new Event('eva:rendered'));
  }

  /* Cards inserted later by the paginated lists get buttons too. */
  const dynamicButtons = (scope: ParentNode) => {
    const entries = collectItems(scope).filter(
      ([, item]) => !item.el.querySelector('[data-bmid]'),
    );
    if (!entries.length) return;
    entries.forEach(([id, item]) => {
      items[id] = item;
    });
    addButtons(entries);
    refresh();
    window.dispatchEvent(new Event('eva:download-buttons'));
  };
  const onCards = (event: Event) => dynamicButtons((event as CustomEvent<ParentNode>).detail);
  window.addEventListener('eva:bookmark-cards', onCards);
  disposers.push(() => window.removeEventListener('eva:bookmark-cards', onCards));

  if (listWrap) setupListControls();

  const clearBtn = document.getElementById('bmClear');
  clearBtn?.addEventListener('click', () => {
    if (!clearArmed) {
      clearArmed = true;
      const span = clearBtn.querySelector('span');
      if (span) span.textContent = BM_CONFIRM[langIndex(eva.lang)];
      clearTimer = setTimeout(() => {
        clearArmed = false;
        renderList();
      }, 3000);
      return;
    }
    if (clearTimer) clearTimeout(clearTimer);
    clearArmed = false;
    if (updateSaved([])) { status = null; dismissBmToast(); }
    refresh();
  });

  const onLang = () => refresh();
  const onStorage = (e: StorageEvent) => {
    if (e.key !== BM_KEY && e.key !== null) return;
    saved = loadBookmarks();
    refresh();
    window.dispatchEvent(new CustomEvent('eva:bookmarks'));
  };
  eva.onLangCallbacks.add(onLang);
  window.addEventListener('storage', onStorage);
  disposers.push(() => {
    disposed = true;
    eva.onLangCallbacks.delete(onLang);
    window.removeEventListener('storage', onStorage);
    if (clearTimer) clearTimeout(clearTimer);
    dismissBmToast();
  });

  refresh();

  if (listWrap) {
    void ensureBookmarkIds().then(() => {
      if (!disposed) refresh();
    });
    void ensureBookmarks()
      .then(() => {
        if (disposed) return;
        metadataReady = true;
        refresh();
      })
      .catch(() => {
        if (disposed) return;
        metadataReady = true;
        setStatus('bm.loadError', undefined, true);
        refresh();
      });
  }
}
