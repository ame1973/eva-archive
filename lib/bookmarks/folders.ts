import { currentBookmark } from './storage';

export const folderKey = 'eva-bookmark-folders';

export function loadFolders(): Map<string, string> {
  try {
    const pairs: unknown = JSON.parse(localStorage.getItem(folderKey) ?? '[]');
    const folders = new Map<string, string>();
    if (!Array.isArray(pairs)) return folders;
    for (const pair of pairs) {
      if (!Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') continue;
      const name = pair[1].trim().slice(0, 60);
      if (name) folders.set(currentBookmark(pair[0]), name);
    }
    return folders;
  } catch {
    return new Map();
  }
}

export function saveFolders(folders: Map<string, string>): boolean {
  try {
    localStorage.setItem(folderKey, JSON.stringify([...folders]));
    return true;
  } catch {
    return false;
  }
}
