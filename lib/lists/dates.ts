import { esc } from '../eva';
import { escAttr } from '../page-runtime';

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
    `<p class="dateline"><span class="dateitem"><span class="klabel">${esc(labels?.published ?? 'Published')}</span> ` +
    (item.publishedAt
      ? `<time datetime="${escAttr(item.publishedAt)}">${esc(item.publishedAt)}</time>` +
        (item.publishedStatus === 'provisional'
          ? ` ${esc(labels?.provisional ?? '(earliest known)')}`
          : '')
      : esc(labels?.unconfirmed ?? 'Unconfirmed')) +
    `</span>` +
    (item.releaseAt
      ? `<span class="dateitem"><span class="klabel">${esc(labels?.release ?? 'Release date')}</span> <time datetime="${escAttr(item.releaseAt)}">${esc(item.releaseAt)}</time></span>`
      : '') +
    (period
      ? `<span class="dateitem"><span class="klabel">${esc(labels?.period ?? 'Event period')}</span> <time datetime="${escAttr(item.eventPeriod!.start)}">${esc(period)}</time></span>`
      : '') +
    `</p>`
  );
}
