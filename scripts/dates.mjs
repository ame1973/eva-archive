/**
 * Date rule for the build scripts (mirror of lib/dates.ts; the
 * scripts are plain .mjs and cannot import the TypeScript lib):
 * publishedAt (legacy `date`) is the earliest source date shown
 * on cards and used for sorting/RSS/sitemap; eventPeriod is the
 * separate event run and is never a publish date.
 */
export function publishedAtOf(record) {
  return record.publishedAt ?? record.date;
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
  if (!period) return null;
  if (period.label) return period.label;
  const start = period.start ? formatLocalizedDate(period.start) : null;
  const end = period.end ? formatLocalizedDate(period.end) : null;
  return Array.from({ length: 8 }, (_, i) => {
    if (start && end) return `${start[i]} – ${end[i]}`;
    if (start) return start[i];
    if (end) return `– ${end[i]}`;
    return '';
  });
}
