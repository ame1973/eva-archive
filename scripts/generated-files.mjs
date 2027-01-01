import fs from 'node:fs';
import path from 'node:path';

export function writeChanged(file, text, tracked = false) {
  if (fs.existsSync(file)) {
    const current = fs.readFileSync(file, 'utf8');
    if (current === text || (tracked && current.replaceAll('\r\n', '\n') === text)) return false;
  }
  fs.writeFileSync(file, text);
  return true;
}

/** Only prune JSON owned by this generator, after all writes succeeded. */
export function outputTree(root) {
  const remaining = new Set();
  if (fs.existsSync(root)) {
    for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.json')) {
        remaining.add(path.join(entry.parentPath, entry.name));
      }
    }
  }
  let written = 0;
  let reused = 0;
  return {
    write(file, text) {
      remaining.delete(file);
      if (writeChanged(file, text)) written++;
      else reused++;
    },
    finish() {
      for (const file of remaining) fs.unlinkSync(file);
      console.log('[output]', path.basename(root), { written, reused, removed: remaining.size });
    },
  };
}
