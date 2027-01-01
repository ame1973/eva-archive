import type { SearchEntry } from './search-entry';

export function queryPattern(q: string) {
  const qLower = q.toLowerCase();
  /* Latin-script queries match at a word start, so "Angel" does not
     match every "Evangelion" and "Rei" skips "their". */
  const qPattern = /^[a-z0-9][a-z0-9\s-]*$/i.test(q)
    ? new RegExp(
        '(?<![a-z0-9])' + qLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      )
    : null;
  return qPattern;
}

export function createRanker() {
  const rows = new Map<number, { title: string; text: string; date: string }>();
  return {
    add(entries: SearchEntry[]) {
      for (const { idx, title, text, date } of entries) {
        rows.set(idx, { title: title.toLowerCase(), text: (title + '\n' + text).toLowerCase(), date: date ?? '' });
      }
    },
    rank(q: string, sort: string) {
      const pattern = queryPattern(q);
      const term = q.toLowerCase();
      const matches = (s: string) => pattern ? pattern.test(s) : s.includes(term);
      const hits = [];
      for (const [idx, row] of rows) {
        if (matches(row.text)) hits.push({ idx, date: row.date, rank: Number(!matches(row.title)) });
      }
      hits.sort((a, b) => {
        if (sort === 'relevance') return a.rank - b.rank || b.date.localeCompare(a.date) || a.idx - b.idx;
        if (!a.date || !b.date) return Number(!!b.date) - Number(!!a.date) || a.idx - b.idx;
        return (sort === 'newest' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.idx - b.idx;
      });
      return hits.map(hit => hit.idx);
    },
  };
}
