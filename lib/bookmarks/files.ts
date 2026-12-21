import { currentBookmark, ensureBookmarkIds, isKnownBookmark } from './storage';

export function downloadBookmarks(ids: string[]): void {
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
}

export async function readBookmarks(file: File): Promise<{ ids: string[]; total: number }> {
  if (file.size > 2_000_000) throw new Error('bookmark file too large');
  const parsed: unknown = JSON.parse(await file.text());
  const raw = Array.isArray(parsed) ? parsed : readEnvelope(parsed);
  const ids = raw.filter((id): id is string => typeof id === 'string');
  await ensureBookmarkIds();
  return {
    ids: [...new Set(ids.map(currentBookmark))].filter(isKnownBookmark),
    total: raw.length,
  };
}

function readEnvelope(value: unknown): unknown[] {
  if (
    value && typeof value === 'object' &&
    (!('type' in value) || value.type === 'eva-bookmarks') &&
    'bookmarks' in value && Array.isArray(value.bookmarks)
  ) {
    return value.bookmarks;
  }
  throw new Error('not a bookmarks file');
}
