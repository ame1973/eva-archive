import { esc, escHtml } from '../eva';

export interface DateLabels {
  published: string;
  provisional: string;
  release: string;
  period: string;
  unconfirmed: string;
}

/* Client twin of dateLineHtml in lib/dates.ts: published date
 * (earliest source) first, event period separately labelled. */
export function dateLineClientHtml(
  item: {
    publishedAt: string | null;
    releaseAt?: string | null;
    eventPeriod: { start: string; end?: string | null } | null;
    publishedStatus: string;
  },
  labels: DateLabels | undefined,
): string {
  const period = item.eventPeriod?.start
    ? item.eventPeriod.end && item.eventPeriod.end !== item.eventPeriod.start
      ? `${item.eventPeriod.start} – ${item.eventPeriod.end}`
      : item.eventPeriod.start
    : null;
  return (
    `<p class="dateline"><span><b>${esc(labels?.published ?? 'Published')}</b> ` +
    (item.publishedAt
      ? `<time datetime="${escHtml(item.publishedAt)}">${esc(item.publishedAt)}</time>` +
        (item.publishedStatus === 'provisional'
          ? ` ${esc(labels?.provisional ?? '(earliest known)')}`
          : '')
      : esc(labels?.unconfirmed ?? 'Unconfirmed')) +
    `</span>` +
    (item.releaseAt
      ? `<span><b>${esc(labels?.release ?? 'Release date')}</b> <time datetime="${escHtml(item.releaseAt)}">${esc(item.releaseAt)}</time></span>`
      : '') +
    (period
      ? `<span><b>${esc(labels?.period ?? 'Event period')}</b> <time datetime="${escHtml(item.eventPeriod!.start)}">${esc(period)}</time></span>`
      : '') +
    `</p>`
  );
}
