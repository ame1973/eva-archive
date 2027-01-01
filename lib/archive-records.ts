import fs from 'node:fs';
import path from 'node:path';

type Section = 'news' | 'collab';
type Row = { file: string; id: string; r: { id: string } };
const cache = new Map<Section, Row[]>();

/** One immutable record snapshot per build process. Sort a copy, never the snapshot. */
export function records(section: Section): readonly Row[] {
  const cached = cache.get(section);
  if (cached) return cached;
  const dir = path.join(process.cwd(), 'data', section);
  const rows = fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort().map(name => {
    const file = 'data/' + section + '/' + name;
    const id = name.slice(0, -5);
    const r = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      throw new Error(file + ' must contain one record object');
    }
    if (r.id !== id) throw new Error(file + ': id must match the file name');
    return { file, id, r };
  });
  cache.set(section, rows);
  return rows;
}

export function loadRecords<T extends { id: string }>(section: Section): T[] {
  return records(section).map(row => row.r as T);
}
