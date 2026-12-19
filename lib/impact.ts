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
import { IMG_SIZES, responsiveAttrs, thumbUrl } from './cdn-image';
import { imageSize } from './image-size';

export type ImpactDateMeta = Required<DateMeta> & {
  /** Cross-links to related records ("section:id" or same-section id). */
  related?: string[];
};

const META = impactMeta as unknown as Record<string, ImpactDateMeta>;

export function impactDateMeta(id: string): ImpactDateMeta {
  /* Older records may omit releaseAt (and a missing card omits
   * everything); normalise so every DateMeta field is present. */
  const meta = META[id];
  return {
    publishedAt: meta?.publishedAt ?? null,
    publishedStatus: meta?.publishedStatus ?? 'unconfirmed',
    releaseAt: meta?.releaseAt ?? null,
    updatedAt: meta?.updatedAt ?? null,
    addedAt: meta?.addedAt ?? null,
    eventPeriod: meta?.eventPeriod ?? null,
    sources: meta?.sources ?? [],
    related: meta?.related,
  };
}

/** Insert the published/release/event date line after each evidence
 *  card's title in the impact page / detail card HTML, and tag each
 *  strip figure with --img so CSS can fill the letterbox around the
 *  uncropped image with a blurred copy of itself (base.css, same
 *  treatment as news/collab cards). */
export function injectImpactDates(html: string): string {
  return html
    .replace(
      /(<h3>(?:<a class="cardtitlelink"[^>]*>)?<span data-i18n="im\.([a-z]+\d+)\.t">[\s\S]*?<\/h3>)/g,
      (whole, _h3, id: string) => whole + dateLineHtml(impactDateMeta(id)),
    )
    .replace(
      /<div class="imgstrip"><figure><img src="([^"]+)"/g,
      (_m, src: string) =>
        `<div class="imgstrip"><figure style="--img:url('${thumbUrl(src)}')"><img ${responsiveAttrs(src, IMG_SIZES.cardSingle, imageSize(src)?.[0])}`,
    );
}

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Sources show on detail pages only, never on list cards
 * (Huan, 2026-12-16). The impact list page reuses the same card
 * HTML as the detail pages, so the list strips the source block
 * and the detail page rebuilds it from impact-meta (every source,
 * each with its own publication date when known). */
export function stripImpactSources(html: string): string {
  return html.replace(
    /<div class="offlinks">(?:(?!<div class="offlinks">)[\s\S])*?<\/div>/g,
    '',
  );
}

export function impactDetailCardHtml(card: string, id: string): string {
  const meta = impactDateMeta(id);
  const sources = meta.sources.length
    ? '<div class="offlinks">' +
      meta.sources
        .map(
          (s) =>
            `<a class="offbtn" href="${esc(s.href)}" target="_blank" rel="noopener"><span data-i18n="im.src">出處</span> · ${esc(s.label)}${s.publishedAt ? ` · ${esc(s.publishedAt)}` : ''}↗</a>`,
        )
        .join('') +
      '</div>'
    : '';
  const stripped = stripImpactSources(card);
  /* Insert before the card's final closing tag when possible. */
  const withSources = sources
    ? stripped.replace(/<\/div>\s*$/, `${sources}</div>`)
    : stripped;
  return injectImpactDates(withSources);
}
