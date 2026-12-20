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

/**
 * Contiguous [start, end) position range of each publication year
 * in listing order. The listing is publishedAt-descending, so one
 * year occupies a single slice; the client intersects a category
 * x region position list with this range instead of shipping a
 * third filter dimension. Invalid dates belong to no year.
 */
export function newsYearRanges(dates) {
  const ranges = [];
  dates.forEach((date, i) => {
    const year = String(date ?? '').slice(0, 4);
    if (!/^\d{4}$/.test(year)) return;
    const last = ranges[ranges.length - 1];
    if (last && last.year === year) last.end = i + 1;
    else ranges.push({ year, start: i, end: i + 1 });
  });
  return ranges;
}
