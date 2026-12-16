/**
 * Impact-card date metadata: data/impact-meta.json maps each
 * evidence-card id (im.<id>.* in data/i18n/impact.json, cards in
 * content/pages/impact.ts) to its publishedAt (earliest source
 * publication date, null = unconfirmed), eventPeriod (the period
 * the impact evidence itself spans, shown separately) and sources
 * with per-source publication dates. See lib/dates.ts.
 * Server-only.
 */
import impactMeta from '../data/impact-meta.json';
import { dateLineHtml, type DateMeta } from './dates';

export type ImpactDateMeta = Required<DateMeta> & {
  /** Cross-links to related records ("section:id" or same-section id). */
  related?: string[];
};

const META = impactMeta as unknown as Record<string, ImpactDateMeta>;

export function impactDateMeta(id: string): ImpactDateMeta {
  return (
    META[id] ?? { publishedAt: null, eventPeriod: null, sources: [] }
  );
}

/** Insert the published/event date line after each evidence
 *  card's title in the impact page / detail card HTML.
 *  Source display rule: list cards show no sources; detail
 *  pages show every source with its publishedAt. */
export function injectImpactDates(
  html: string,
  opts: { detailId?: string } = {},
): string {
  let out = html.replace(
    /(<h3>(?:<a class="cardtitlelink"[^>]*>)?<span data-i18n="im\.([a-z]+\d+)\.t">[\s\S]*?<\/h3>)/g,
    (whole, _h3, id: string) => whole + dateLineHtml(impactDateMeta(id)),
  );
  if (!opts.detailId) {
    /* List view: strip the source link rows baked into the
       content partial. */
    out = out.replace(/<div class="offlinks">[\s\S]*?<\/div>/g, '');
    return out;
  }
  /* Detail view: annotate each source link with its own
     publishedAt from impact-meta (null = unconfirmed, no date
     invented). */
  const meta = impactDateMeta(opts.detailId);
  for (const src of meta.sources) {
    if (!src.publishedAt) continue;
    const href = src.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`(<a class="offbtn" href="${href}"[^>]*>[\\s\\S]*?)(↗</a>)`),
      `$1 · ${src.publishedAt} $2`,
    );
  }
  return out;
}
