/**
 * Date rule for the build scripts (mirror of lib/dates.ts; the
 * scripts are plain .mjs and cannot import the TypeScript lib):
 * publishedAt is the earliest source date shown on cards and
 * used for sorting/RSS/sitemap (docs/DATA.md; no legacy date
 * field); eventPeriod is the separate event run and is never a
 * publish date. Dates may be partial (YYYY, YYYY-MM).
 */
export function publishedAtOf(record) {
  if (record.publishedAt) return record.publishedAt;
  const dates = (record.sources ?? [])
    .map((src) => src.publishedAt)
    .filter(Boolean)
    .sort();
  return dates[0];
}

const MONTHS_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const MONTHS_ES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sept', 'oct', 'nov', 'dic',
];
const MONTHS_FR = [
  'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
  'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.',
];

/** Localised display date in dictionary order
 *  [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr]. */
export function formatLocalizedDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  if (!m) return Array(8).fill(String(y));
  if (!d) {
    const zh = `${y} 年 ${m} 月`;
    return [
      zh, zh, zh,
      `${MONTHS_EN[m - 1]} ${y}`,
      `${y}年${m}月`,
      `${y}년 ${m}월`,
      `${MONTHS_ES[m - 1]} ${y}`,
      `${MONTHS_FR[m - 1]} ${y}`,
    ];
  }
  const zh = `${y} 年 ${m} 月 ${d} 日`;
  return [
    zh,
    zh,
    zh,
    `${d} ${MONTHS_EN[m - 1]} ${y}`,
    `${y}年${m}月${d}日`,
    `${y}년 ${m}월 ${d}일`,
    `${d} ${MONTHS_ES[m - 1]} ${y}`,
    `${d} ${MONTHS_FR[m - 1]} ${y}`,
  ];
}

/** Localised event-period display text (label wins, else range). */
export function eventPeriodLocalized(period) {
  if (!period?.start) return null;
  const start = formatLocalizedDate(period.start);
  const end = period.end ? formatLocalizedDate(period.end) : null;
  return Array.from({ length: 8 }, (_, i) =>
    end && period.end !== period.start ? `${start[i]} – ${end[i]}` : start[i],
  );
}
