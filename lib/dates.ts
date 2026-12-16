/**
 * Date model shared by news / collab / impact records.
 *
 * Two different dates must never be conflated (Huan, 2026-12-16):
 *  - publishedAt: when the source message itself was published.
 *    With several sources this is the EARLIEST source date, and it
 *    is the date cards display and lists sort by.
 *  - releaseAt: the single-day release date of goods / a product
 *    (發售日期), shown separately. Period-shaped sales and events
 *    keep using eventPeriod instead; the two may coexist but must
 *    not express the same day twice.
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
  /** Single-day release date (full YYYY-MM-DD) for goods, when
   *  confirmed; absent/null otherwise. Never a period — that is
   *  eventPeriod. */
  releaseAt?: string | null;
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
    `<span class="dateitem"><span class="klabel"><span data-i18n="date.published">Published</span></span> ` +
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
      `<span class="dateitem"><span class="klabel"><span data-i18n="date.release">Release date</span></span> ` +
        `<time datetime="${esc(meta.releaseAt)}">${esc(meta.releaseAt)}</time></span>`,
    );
  }
  if (period) {
    parts.push(
      `<span class="dateitem"><span class="klabel"><span data-i18n="date.period">Event period</span></span> ` +
        `<time datetime="${esc(meta.eventPeriod?.start)}">${esc(period)}</time></span>`,
    );
  }
  return `<p class="dateline">${parts.join('')}</p>`;
}
