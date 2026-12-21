import { eva } from '../eva';
import { fetchDataJson } from '../data-base';

export type BookmarkKind = 'people' | 'scenes' | 'episodes' | 'news' | 'collab';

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
export let BOOKMARKS: Record<string, BookmarkInfo> = {};
let bookmarksLang: string | null = null;
let bookmarksPromise: Promise<void> | null = null;
export function ensureBookmarks(): Promise<void> {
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
