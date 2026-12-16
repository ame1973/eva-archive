/**
 * Date rule for records (news, collaborations):
 *
 * - `publishedAt` is the earliest source date (when the source
 *   published the announcement). It is the date shown on cards,
 *   the sort key, the RSS pubDate, the sitemap lastmod and the
 *   article:published_time. The legacy `date` field on news
 *   records already carries this meaning; `publishedAt`, when
 *   present, overrides it.
 * - `eventPeriod` is the separate period the event / sale /
 *   exhibition itself runs. It is displayed on the detail page
 *   as its own line and must never be used as the publish date
 *   (not for sorting, RSS, sitemap or card dates), however
 *   prominently the title states it.
 */
import type { LocalizedText } from './i18n';

export interface EventPeriod {
  /** ISO date (YYYY-MM-DD) the event starts, if known. */
  start?: string;
  /** ISO date (YYYY-MM-DD) the event ends, if known. */
  end?: string;
  /** Localised display text, when the period is not a plain
   *  date range (e.g. "from 18 December, while stocks last").
   *  Wins over start/end for display. */
  label?: LocalizedText;
}

/** The publish date of a record: explicit publishedAt wins over
 *  the legacy date field, which carries the same meaning. */
export function publishedAtOf(record: {
  date?: string;
  publishedAt?: string;
}): string | undefined {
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
 *  [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr], matching the
 *  i18n.date strings the records already carry. */
export function formatLocalizedDate(iso: string): LocalizedText {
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
  ] as LocalizedText;
}

/** Localised event-period display text (label wins, else the
 *  start–end range). Never a publish date. */
export function eventPeriodLocalized(
  period: EventPeriod,
): LocalizedText {
  if (period.label) return period.label;
  const start = period.start ? formatLocalizedDate(period.start) : null;
  const end = period.end ? formatLocalizedDate(period.end) : null;
  return Array.from({ length: 8 }, (_, i) => {
    if (start && end) return `${start[i]} – ${end[i]}`;
    if (start) return start[i];
    if (end) return `– ${end[i]}`;
    return '';
  }) as unknown as LocalizedText;
}
