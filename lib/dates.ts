/**
 * Date model shared by news / collab / impact records.
 *
 * Two different dates must never be conflated (Huan, 2026-12-16):
 *  - publishedAt: when the source message itself was published.
 *    With several sources this is the EARLIEST source date, and it
 *    is the date cards display and lists sort by.
 *  - releaseAt: the single-day release date of goods / a product
 *    (release date), shown separately. Period-shaped sales and events
 *    keep using eventPeriod instead; the two may coexist but must
 *    not express the same day twice.
 *  - eventPeriod: when the event / sale / exhibition itself runs,
 *    shown separately and labelled as the event period.
 *  - addedAt: when the record page was first published here
 *    (structured data only, never displayed, never backfilled).
 * Dates may be partial (YYYY or YYYY-MM) when only that precision
 * is confirmed; unknown dates stay null and render as unconfirmed,
 * never invented. Every source carries its own publishedAt when
 * known (null when not).
 */
export interface SourceRef {
  /** Explicit editorial attribution. checkedAt dates a source inspection only. */
  kind?: typeof import('./source-evidence').sourceKinds[number];
  checkedAt?: string;
  href: string;
  label: string;
  publishedAt: string | null;
}

export interface EventPeriod {
  start: string;
  end?: string | null;
}

export type PublishedStatus = 'confirmed' | 'provisional' | 'unconfirmed';

export interface DateMeta {
  publishedAt: string | null;
  /** confirmed = every source dated (earliest is certain);
   *  provisional = earliest known, an undated source may be
   *  earlier; unconfirmed = no source date known. */
  publishedStatus?: PublishedStatus;
  /** Single-day release date (full YYYY-MM-DD) for goods, when
   *  confirmed; absent/null otherwise. Never a period — that is
   *  eventPeriod. */
  releaseAt?: string | null;
  /** Date of the last substantive content update to the record
   *  itself (full YYYY-MM-DD), when one is recorded; absent/null
   *  otherwise. Feeds the sitemap lastmod alongside publishedAt and
   *  addedAt so corrected pages can signal freshness without
   *  moving the displayed publish date. */
  updatedAt?: string | null;
  /** Date this record's page was first published on this site
   *  (full YYYY-MM-DD), stamped at creation from 2026-12-20 on.
   *  Absent on older records (unknown, never backfilled). Not
   *  displayed; structured-data datePublished falls back to it
   *  only when the record has no source publishedAt. */
  addedAt?: string | null;
  eventPeriod?: EventPeriod | null;
  sources?: SourceRef[];
}

/** Sortable form of a possibly-partial date (missing parts = 00). */
export function dateSortKey(d: string | null | undefined): string {
  if (!d) return '';
  const [y = '', m = '00', day = '00'] = d.split('-');
  return `${y}-${m}-${day}`;
}

/** Earliest confirmed date among sources, or null. */
export function earliestSourceDate(
  sources: SourceRef[] | undefined,
): string | null {
  const dates = (sources ?? [])
    .map((s) => s.publishedAt)
    .filter((d): d is string => Boolean(d))
    .sort((a, b) => dateSortKey(a).localeCompare(dateSortKey(b)));
  return dates[0] ?? null;
}

export function formatEventPeriod(
  period: EventPeriod | null | undefined,
): string | null {
  if (!period?.start) return null;
  return period.end && period.end !== period.start
    ? `${period.start} – ${period.end}`
    : period.start;
}

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Card/detail date line, in order: published date (earliest
 * source), release date when present, then event period — each
 * separately labelled. Label text is localised via data-i18n keys
 * (date.published / date.release / date.period / date.unconfirmed
 * in data/i18n/impact.json); the English fallback text renders
 * before localisation.
 */
export function dateLineHtml(meta: DateMeta): string {
  const published = meta.publishedAt ?? earliestSourceDate(meta.sources);
  const period = formatEventPeriod(meta.eventPeriod);
  const parts: string[] = [
    `<span><b data-i18n="date.published">Published</b> ` +
      (published
        ? `<time datetime="${esc(published)}">${esc(published)}</time>` +
          (meta.publishedStatus === 'provisional'
            ? ` <span data-i18n="date.provisional">(earliest known)</span>`
            : '')
        : `<span data-i18n="date.unconfirmed">Unconfirmed</span>`) +
      `</span>`,
  ];
  if (meta.releaseAt) {
    parts.push(
      `<span><b data-i18n="date.release">Release date</b> ` +
        `<time datetime="${esc(meta.releaseAt)}">${esc(meta.releaseAt)}</time></span>`,
    );
  }
  if (period) {
    parts.push(
      `<span><b data-i18n="date.period">Event period</b> ` +
        `<time datetime="${esc(meta.eventPeriod?.start)}">${esc(period)}</time></span>`,
    );
  }
  return `<p class="dateline">${parts.join('')}</p>`;
}

/* ---- Astro branch helpers (server localisation) ---- */
import type { LocalizedText } from './i18n';

/** Publish date of a record under the date model: the
 *  record's publishedAt (earliest source date), falling back to
 *  the earliest dated source. There is no legacy date field. */
export function publishedAtOf(record: {
  publishedAt?: string | null;
  sources?: SourceRef[];
}): string | undefined {
  return record.publishedAt ?? earliestSourceDate(record.sources) ?? undefined;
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
 *  i18n.date strings the records already carry. Partial dates
 *  (YYYY, YYYY-MM) display at that precision. */
export function formatLocalizedDate(iso: string): LocalizedText {
  const [y, m, d] = iso.split('-').map(Number);
  if (!m) return Array(8).fill(String(y)) as unknown as LocalizedText;
  if (!d) {
    const zh = `${y} 年 ${m} 月`;
    return [
      zh, zh, zh,
      `${MONTHS_EN[m - 1]} ${y}`,
      `${y}年${m}月`,
      `${y}년 ${m}월`,
      `${MONTHS_ES[m - 1]} ${y}`,
      `${MONTHS_FR[m - 1]} ${y}`,
    ] as LocalizedText;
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
  ] as LocalizedText;
}

/** Localised event-period display text (start–end range).
 *  Never a publish date. */
export function eventPeriodLocalized(
  period: EventPeriod,
): LocalizedText {
  const start = formatLocalizedDate(period.start);
  const end = period.end ? formatLocalizedDate(period.end) : null;
  return Array.from({ length: 8 }, (_, i) =>
    end && period.end !== period.start
      ? `${start[i]} – ${end[i]}`
      : start[i],
  ) as unknown as LocalizedText;
}
