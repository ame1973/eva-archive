/**
 * Date model shared by news / collab / impact records.
 *
 * Two different dates must never be conflated (Huan, 2026-12-16):
 *  - publishedAt: when the source message itself was published.
 *    With several sources this is the EARLIEST source date, and it
 *    is the date cards display and lists sort by.
 *  - eventPeriod: when the event / sale / exhibition itself runs,
 *    shown separately and labelled as the event period.
 * Dates may be partial (YYYY or YYYY-MM) when only that precision
 * is confirmed; unknown dates stay null and render as unconfirmed,
 * never invented. Every source carries its own publishedAt when
 * known (null when not).
 */
export interface SourceRef {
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
 * Card/detail date line: published date first (earliest source),
 * event period second and separately labelled. Label text is
 * localised via data-i18n keys (date.published / date.period /
 * date.unconfirmed in data/i18n/impact.json); the English fallback
 * text renders before localisation.
 */
export function dateLineHtml(meta: DateMeta): string {
  const published = meta.publishedAt ?? earliestSourceDate(meta.sources);
  const period = formatEventPeriod(meta.eventPeriod);
  const parts: string[] = [
    `<span class="dateitem"><span class="klabel"><span data-i18n="date.published">Published</span></span> ` +
      (published
        ? `<time datetime="${esc(published)}">${esc(published)}</time>` +
          (meta.publishedStatus === 'provisional'
            ? ` <span data-i18n="date.provisional">(earliest known)</span>`
            : '')
        : `<span data-i18n="date.unconfirmed">Unconfirmed</span>`) +
      `</span>`,
  ];
  if (period) {
    parts.push(
      `<span class="dateitem"><span class="klabel"><span data-i18n="date.period">Event period</span></span> ` +
        `<time datetime="${esc(meta.eventPeriod?.start)}">${esc(period)}</time></span>`,
    );
  }
  return `<p class="dateline">${parts.join('')}</p>`;
}
