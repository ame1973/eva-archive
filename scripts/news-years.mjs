/**
 * First listing page of each publication year, derived from the
 * news listing order (publishedAt descending) so year jumps stay
 * correct as records are added — never hard-code page numbers.
 * Shared by lib/news.ts (rendering) and tests/test.mjs (fixtures).
 * `dates` must already be in listing order.
 */
export function newsYearStarts(dates, perPage = 30) {
  const starts = [];
  const seen = new Set();
  dates.forEach((date, i) => {
    const year = String(date ?? '').slice(0, 4);
    if (!/^\d{4}$/.test(year) || seen.has(year)) return;
    seen.add(year);
    starts.push({ year, page: Math.floor(i / perPage) + 1 });
  });
  return starts;
}
