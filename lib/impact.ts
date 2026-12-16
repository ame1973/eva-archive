/**
 * Impact-card date metadata: data/impact-meta.json maps each
 * evidence-card id (im.<id>.* in data/i18n/impact.json, cards in
 * content/pages/impact.ts) to its publishedAt (earliest source
 * publication date, null = unconfirmed), releaseAt (single-day
 * release date, absent/null when none), eventPeriod (the period
 * the impact evidence itself spans, shown separately) and sources
 * with per-source publication dates. See lib/dates.ts.
 * Server-only.
 */
import impactMeta from '../data/impact-meta.json';
import { dateLineHtml, type DateMeta } from './dates';

export type ImpactDateMeta = Required<DateMeta>;

const META = impactMeta as unknown as Record<string, ImpactDateMeta>;

export function impactDateMeta(id: string): ImpactDateMeta {
  /* Older records may omit releaseAt (and a missing card omits
   * everything); normalise so every DateMeta field is present. */
  const meta = META[id];
  return {
    publishedAt: meta?.publishedAt ?? null,
    publishedStatus: meta?.publishedStatus ?? 'unconfirmed',
    releaseAt: meta?.releaseAt ?? null,
    eventPeriod: meta?.eventPeriod ?? null,
    sources: meta?.sources ?? [],
  };
}

/** Insert the published/release/event date line after each evidence
 *  card's title in the impact page / detail card HTML. */
export function injectImpactDates(html: string): string {
  return html.replace(
    /(<h3>(?:<a class="cardtitlelink"[^>]*>)?<span data-i18n="im\.([a-z]+\d+)\.t">[\s\S]*?<\/h3>)/g,
    (whole, _h3, id: string) => whole + dateLineHtml(impactDateMeta(id)),
  );
}
