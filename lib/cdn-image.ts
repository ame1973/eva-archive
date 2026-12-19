/**
 * Responsive attributes for CDN-shard images.
 *
 * Ingested images exist on the shards in two derivatives:
 * 480px (card/list slots) and 1600px (detail/lightbox). Records
 * store the 1600px URL; list markup derives the 480px URL from
 * it and offers both via srcset so the browser picks by slot
 * size and device pixel ratio. Derivatives are never upscaled,
 * so most are narrower than their nominal width: callers that
 * know the 1600px derivative's actual width (data/
 * cdn-image-sizes.json, via lib/image-size.ts or the list
 * shards) pass it in and the srcset descriptors state the real
 * widths — a descriptor claiming 1600w for a 900px file makes
 * the browser overestimate and download the large derivative
 * for slots the 480px one would have filled. The lightbox
 * derives the 1600px URL from the image URL pattern, so no
 * data-full attribute repeats the long URL on ~76k images
 * across the seven languages.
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
export function responsiveAttrs(
  src: string,
  sizes: string,
  fullWidth?: number | null,
): string {
  if (!isCdnImage(src)) return `src="${src}"`;
  const thumb = thumbUrl(src);
  const full = fullUrl(src);
  if (!fullWidth || fullWidth <= 0) {
    return `src="${thumb}" srcset="${thumb} 480w, ${full} 1600w" sizes="${sizes}"`;
  }
  if (fullWidth <= 480) {
    /* Both derivatives share the natural width; offer the
       higher-quality 1600px file as the single candidate
       instead of two candidates with one descriptor. */
    return `src="${thumb}" srcset="${full} ${fullWidth}w" sizes="${sizes}"`;
  }
  return `src="${thumb}" srcset="${thumb} 480w, ${full} ${fullWidth}w" sizes="${sizes}"`;
}

/**
 * Single 480px derivative, no srcset: the two-image collab card
 * slot, where the blurred backdrop already loads the 480px file
 * and a srcset would make high-DPR phones download the 1600px
 * derivative as well for a half-card cell. The lightbox derives
 * the large URL from this one. Non-shard sources pass through.
 */
export function thumbAttrs(src: string): string {
  return `src="${thumbUrl(src)}"`;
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
