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

function srcOf(imgTag: string): string | null {
  const m = imgTag.match(/\bsrc="([^"]+)"/);
  return m ? m[1] : null;
}

/** Add width/height attributes (natural-ratio hint, no layout
 *  jump) unless the tag already carries them. */
function withDims(imgTag: string): string {
  if (/\bwidth="/.test(imgTag)) return imgTag;
  const src = srcOf(imgTag);
  const dim = src ? imageSize(src) : null;
  if (!dim) return imgTag;
  return imgTag.replace(
    /<img\b/,
    `<img width="${dim[0]}" height="${dim[1]}"`,
  );
}

export function uncroppedCardImages(html: string): string {
  let out = html;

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
        `<figure class="coverimg" style="--img:url('${src}')">` +
        withDims(img) +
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
            `<figure>${ws}<span class="galimg" style="--img:url('${src}')">` +
            withDims(img) +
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
          return `<figure style="--img:url('${src}')">` + withDims(img);
        })
        /* People/scene strips carry bare <img> children: wrap
           each in the same blurred-backdrop figure. */
        .replace(/(?<!<figure[^>]*>)(<img\b[^>]*>)/g, (_m, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return (
            `<figure style="--img:url('${src}')">` +
            withDims(img) +
            '</figure>'
          );
        }),
  );

  return out;
}
