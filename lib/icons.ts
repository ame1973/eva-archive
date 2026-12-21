/**
 * Inline SVG symbols for glyphs the webfont subsets do not cover
 * (↗ U+2197, ⚑ U+2691, ✕ U+2715): as text they fall back to the
 * platform emoji font on iOS and render as colour emoji, clashing
 * with the terminal style. Stroke icons in currentColor so they
 * follow the surrounding text colour in every state.
 */
export const EXT_ARROW_SVG =
  '<svg class="extarrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" ' +
  'stroke-width="2.4" stroke-linecap="square"/></svg>';

export const FLAG_SVG =
  '<svg class="inlineicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M6 21V3" fill="none" stroke="currentColor" stroke-width="2.2" ' +
  'stroke-linecap="square"/>' +
  '<path d="M6 4h11l-3 4 3 4H6z" fill="currentColor"/></svg>';

export const CLOSE_SVG =
  '<svg class="inlineicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" ' +
  'stroke-width="2.4" stroke-linecap="square"/></svg>';

export const DOWNLOAD_SVG =
  '<svg class="inlineicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" fill="none" ' +
  'stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/></svg>';

export const CHECK_SVG =
  '<svg class="inlineicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M4.5 12.5l5 5L19.5 7" fill="none" stroke="currentColor" ' +
  'stroke-width="2.4" stroke-linecap="square"/></svg>';

/** Swap ↗ for the SVG arrow in an HTML fragment's text (callers
 *  pass text/escaped strings, never attribute values). */
export function extArrowHtml(html: string): string {
  return html.replace(/ ?↗/g, EXT_ARROW_SVG);
}
