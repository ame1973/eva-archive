/**
 * Responsive attributes for CDN-shard images.
 *
 * Ingested images exist on the shards in two derivatives:
 * 480px (card/list slots) and 1600px (detail/lightbox). Records
 * store the 1600px URL; list markup derives the 480px URL from
 * it and offers both via srcset so the browser picks by slot
 * size and device pixel ratio. The lightbox must not inherit
 * the small candidate the browser picked for the slot, so it
 * reads the largest candidate back out of the srcset (a separate
 * data-full attribute would repeat the long URL on ~76k images
 * across the eight languages).
 *
 * Images not yet ingested stay in-repo with a single file; they
 * pass through unchanged (no srcset, no data-full).
 */

const CDN_RE =
  /^(https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/)(?:480|1600)(\/img-[0-9a-f]{32}\.webp)$/;

/** 480px derivative URL, or the source unchanged when not on a shard. */
export function thumbUrl(src: string): string {
  const m = src.match(CDN_RE);
  return m ? `${m[1]}480${m[2]}` : src;
}

/** 1600px derivative URL, or the source unchanged when not on a shard. */
export function fullUrl(src: string): string {
  const m = src.match(CDN_RE);
  return m ? `${m[1]}1600${m[2]}` : src;
}

export function isCdnImage(src: string): boolean {
  return CDN_RE.test(src);
}

/**
 * src/srcset/sizes attributes for an <img> in a slot described
 * by `sizes`. Non-shard sources get a plain src.
 * URLs come from validated records and contain no characters
 * that need attribute escaping.
 */
export function responsiveAttrs(src: string, sizes: string): string {
  if (!isCdnImage(src)) return `src="${src}"`;
  const thumb = thumbUrl(src);
  const full = fullUrl(src);
  return `src="${thumb}" srcset="${thumb} 480w, ${full} 1600w" sizes="${sizes}"`;
}

/** Slot sizes shared by server and client list markup. */
export const IMG_SIZES = {
  /** Two-image collab card row (each cell half the card). */
  collabTwo: '(max-width: 640px) 45vw, 260px',
  /** Single-image collab/impact card. */
  cardSingle: '(max-width: 640px) 92vw, 480px',
  /** News list card cover (full card width, height-capped). */
  newsCard: '(max-width: 640px) 92vw, 480px',
  /** Detail page first/hero image. */
  detailHero: '(max-width: 820px) 92vw, 760px',
  /** Detail gallery grid cell. */
  detailGrid: '(max-width: 640px) 45vw, 250px',
  /** Content card cover (people/codex/scenes/staff). */
  cover: '(max-width: 640px) 92vw, 480px',
  /** Stills gallery cell. */
  gallery: '(max-width: 640px) 45vw, 260px',
  /** Supplementary image strip cell. */
  strip: '(max-width: 640px) 45vw, 400px',
} as const;
