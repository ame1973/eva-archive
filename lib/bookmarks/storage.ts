import { fetchDataJson } from '../data-base';

/* Bookmarkable ids, fetched lazily from the data CDN: bundling
   the ~105 KB list shipped it to every page for a badge count.
   Until it lands, counts include not-yet-validated saved ids and
   re-sync when the list arrives. */
let BOOKMARK_IDS: Set<string> | null = null;
let bookmarkIdsPromise: Promise<void> | null = null;
export function ensureBookmarkIds(): Promise<void> {
  bookmarkIdsPromise ??= fetchDataJson<string[]>('bookmarks/ids.json', 'bookmarks')
    .then((ids) => {
      BOOKMARK_IDS = new Set(ids);
      window.dispatchEvent(new CustomEvent('eva:bookmarks'));
    })
    .catch(() => {
      /* Retry on the next need; counts stay unvalidated. */
      bookmarkIdsPromise = null;
    });
  return bookmarkIdsPromise;
}
export function isKnownBookmark(id: string): boolean {
  return BOOKMARK_IDS === null || BOOKMARK_IDS.has(id);
}

import newsMerges from '../../data/news-merges.json';

const mergedBookmarks = new Map(Object.entries(newsMerges).map(([id, { target }]) =>
  ['news:' + id, 'news:' + target] as const,
));

export function currentBookmark(id: string): string {
  return mergedBookmarks.get(id) ?? id;
}

export const BM_KEY = 'eva-bookmarks-v1';
export function loadBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(BM_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === 'string').map(currentBookmark))];
  } catch {
    return [];
  }
}

export function bookmarkCount(): number {
  const saved = loadBookmarks();
  if (saved.length) void ensureBookmarkIds();
  return saved.filter(isKnownBookmark).length;
}


export function saveBookmarks(saved: string[]): boolean {
  try {
    localStorage.setItem(BM_KEY, JSON.stringify(saved));
  } catch {
    return false;
  }
  window.dispatchEvent(new CustomEvent('eva:bookmarks'));
  return true;
}
