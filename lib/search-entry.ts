/**
 * Search shard entries (public/data/search/<lang>/<shard>.json,
 * written by scripts/generate-search-shards.mjs).
 *
 * On disk each entry is a tuple
 *   [idx, view, sub, cat, details, type, newsCat, date, path,
 *    title, text]
 * instead of an object: the repeated key names were several MB
 * across eight languages. `date` is the publish date
 * (publishedAt; see lib/dates.ts), used for result ordering.
 */
export interface SearchEntry {
  view: string;
  sub: string | null;
  cat: string;
  details: boolean;
  idx: number;
  title: string;
  text: string;
  type?: string;
  newsCat?: string;
  date?: string;
  path?: string;
  removed?: boolean;
}

export type SearchEntryTuple = [
  number,
  string,
  string | null,
  string,
  0 | 1,
  string | null,
  string | null,
  string | null,
  string | null,
  string,
  string,
];

export function decodeSearchShard(
  tuples: SearchEntryTuple[],
): SearchEntry[] {
  return tuples.map(
    ([idx, view, sub, cat, details, type, newsCat, date, path, title, text]) => ({
      idx,
      view,
      sub,
      cat,
      details: details === 1,
      type: type ?? undefined,
      newsCat: newsCat ?? undefined,
      date: date ?? undefined,
      path: path ?? undefined,
      title,
      text,
    }),
  );
}
