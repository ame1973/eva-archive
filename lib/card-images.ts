/**
 * Uncropped card/gallery images for the static content partials
 * (people / codex / scenes / staff cards, .gallery stills and
 * .imgstrip supplementary images), applied at build time to page
 * and detail HTML (Huan, 2026-12-18: no card image is cropped;
 * the image shows at its natural ratio, centred over a blurred
 * copy of itself — --img, no extra download — wherever it does
 * not fill its cell; see base.css and the row-sync in
 * lib/page-runtime.ts). News/collab/impact markup is generated
 * with the same treatment already and passes through untouched.
 * Server-only; idempotent.
 */
import { imageSize } from './image-size';
import { IMG_SIZES, responsiveAttrs, thumbUrl } from './cdn-image';

function srcOf(imgTag: string): string | null {
  const m = imgTag.match(/\bsrc="([^"]+)"/);
  return m ? m[1] : null;
}

/** Add width/height attributes (natural-ratio hint, no layout
 *  jump) unless the tag already carries them, and point shard
 *  images at the responsive derivative pair for the slot
 *  (lib/cdn-image.ts). Tags that already carry a srcset are
 *  left alone. */
function withDims(imgTag: string, sizes: string): string {
  let out = imgTag;
  const src = srcOf(out);
  const dim = src ? imageSize(src) : null;
  if (src && !/\bsrcset="/.test(out)) {
    out = out.replace(
      /\bsrc="[^"]+"/,
      responsiveAttrs(src, sizes, dim?.[0]),
    );
  }
  if (/\bwidth="/.test(out)) return out;
  if (!dim) return out;
  return out.replace(
    /<img\b/,
    `<img width="${dim[0]}" height="${dim[1]}"`,
  );
}

export function uncroppedCardImages(html: string): string {
  let out = html;

  /* Four-still entries (episode guide: representative frame +
     three supplementary stills) become a 2x2 quad grid of
     equal cells instead of one large image over a 3-image
     strip with an empty slot (Huan, 2026-12-20). The
     representative caption moves below the grid. */
  out = out.replace(
    /<figure>\s*(<img\b[^>]*>)<figcaption>((?:(?!<figure|<\/figcaption>)[\s\S])*?)<\/figcaption><\/figure>\s*<div class="imgstrip">((?:<img\b[^>]*>){3})<\/div>/g,
    (_m, main: string, caption: string, strip: string) => {
      const imgs = [main, ...strip.match(/<img\b[^>]*>/g)!];
      const cells = imgs
        .map((img) => {
          const src = srcOf(img);
          if (!src) return `<figure>${img}</figure>`;
          return (
            `<figure style="--img:url('${thumbUrl(src)}')">` +
            withDims(img, IMG_SIZES.strip) +
            '</figure>'
          );
        })
        .join('');
      return `<div class="quadgrid">${cells}</div><figcaption class="quadcap">${caption}</figcaption>`;
    },
  );

  /* Card covers: the first <img> of a people/codex/scene/staff
     card becomes a .coverimg figure carrying --img. Click
     behaviour is unchanged: wrapCardCovers still wraps the
     cover image in the detail link client-side (staff covers
     keep lightbox zoom). */
  out = out.replace(
    /(<article class="(?:person|cx|scene|staff)"[^>]*>\s*)(<img\b[^>]*>)/g,
    (_m, open: string, img: string) => {
      const src = srcOf(img);
      if (!src) return open + img;
      return (
        open +
        `<figure class="coverimg" style="--img:url('${thumbUrl(src)}')">` +
        withDims(img, IMG_SIZES.cover) +
        '</figure>'
      );
    },
  );

  /* Section stills galleries: keep the tidy 4:3 cells, but the
     image is contained and centred over its blurred copy
     instead of cover-cropped (same as the news gallery). */
  out = out.replace(
    /<div class="gallery">[\s\S]*?<\/div>/g,
    (block) =>
      block.replace(
        /<figure>(\s*)(<img\b[^>]*>)/g,
        (_m, ws: string, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return (
            `<figure>${ws}<span class="galimg" style="--img:url('${thumbUrl(src)}')">` +
            withDims(img, IMG_SIZES.gallery) +
            '</span>'
          );
        },
      ),
  );

  /* Supplementary image strips (people/scenes/anno/symbols/
     pilgrimage/film/manga cards): contain + blurred backdrop
     in the existing cells. Figures that already carry --img
     (impact) are left alone. */
  out = out.replace(
    /<div class="imgstrip">[\s\S]*?<\/div>/g,
    (block) =>
      block
        .replace(/<figure>(<img\b[^>]*>)/g, (_m, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return `<figure style="--img:url('${thumbUrl(src)}')">` + withDims(img, IMG_SIZES.strip);
        })
        /* People/scene strips carry bare <img> children: wrap
           each in the same blurred-backdrop figure. */
        .replace(/(?<!<figure[^>]*>)(<img\b[^>]*>)/g, (_m, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return (
            `<figure style="--img:url('${thumbUrl(src)}')">` +
            withDims(img, IMG_SIZES.strip) +
            '</figure>'
          );
        }),
  );

  /* Editorial still figures (story chapters, episode guide and
     any other bare figure+figcaption): same treatment as news
     cards — the still fills the column width at its natural
     ratio (small stills scale up to the width, never cropped
     to a site ratio), height-capped with the blurred backdrop
     filling any letterbox. Gallery/imgstrip figures above are
     already transformed, so they no longer match this pattern. */
  out = out.replace(
    /<figure>(\s*)(<img\b[^>]*>)/g,
    (_m, ws: string, img: string) => {
      const src = srcOf(img);
      if (!src) return _m;
      return (
        `<figure>${ws}<span class="stillimg" style="--img:url('${thumbUrl(src)}')">` +
        withDims(img, IMG_SIZES.detailHero) +
        '</span>'
      );
    },
  );

  return out;
}
