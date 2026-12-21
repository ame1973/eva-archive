/** Server-side responsive image markup for the static partials. */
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

export function uncroppedCardImages(html: string, view = ''): string {
  let out = html;
  const natural = ['story', 'episodes', 'rebuild', 'watch', 'people', 'codex'].includes(view);

  // A full-width frame needs no second request for a blurred backdrop.
  const backdrop = (src: string) =>
    natural ? '' : ` style="--img:url('${thumbUrl(src)}')"`;

  function proportion(src: string): string {
    const dim = natural && imageSize(src);
    return dim ? ` style="--ratio:${dim[0] / dim[1]}"` : '';
  }

  // Balance a lead still against two stacked stills, including the row gap.
  if (view === 'story') {
    out = out.replace(/<figure class="chapter-media">[\s\S]*?<figcaption>/g, (block) => {
      const ratios = Array.from(block.matchAll(/<img\b[^>]*src="([^"]+)"/g), ([, src]) => {
        const size = imageSize(src);
        return size ? size[0] / size[1] : 0;
      });
      if (ratios.length !== 3 || ratios.includes(0)) return block;
      const [lead, top, bottom] = ratios;
      const scale = lead * (1 / top + 1 / bottom);
      const side = `calc((100% - ${8 * (1 + lead)}px) / ${1 + scale})`;
      return block.replace('class="chapter-media"', `class="chapter-media" style="--side:${side}"`);
    });
  }

  // Two proportional pairs keep the caption below the episode stills.
  out = out.replace(
    /<figure>\s*(<img\b[^>]*>)<figcaption>((?:(?!<figure|<\/figcaption>)[\s\S])*?)<\/figcaption><\/figure>\s*<div class="imgstrip">((?:<img\b[^>]*>){3})<\/div>/g,
    (_m, main: string, caption: string, strip: string) => {
      const imgs = [main, ...strip.match(/<img\b[^>]*>/g)!];
      const cells = imgs
        .map((img) => {
          const src = srcOf(img);
          if (!src) return `<figure>${img}</figure>`;
          return (
            `<figure${proportion(src)}${backdrop(src)}>` +
            withDims(img, IMG_SIZES.strip) +
            '</figure>'
          );
        });
      const first = cells.slice(0, 2).join('');
      const last = cells.slice(2).join('');
      return `<div class="quadgrid"><div>${first}</div><div>${last}</div></div><p class="quadcap">${caption}</p>`;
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
        `<figure class="coverimg"${backdrop(src)}>` +
        withDims(img, IMG_SIZES.cover) +
        '</figure>'
      );
    },
  );

  // Keep the caption outside the image frame.
  out = out.replace(
    /<div class="gallery">[\s\S]*?<\/div>/g,
    (block) => {
      const gallery = block.replace(
        /<figure>(\s*)(<img\b[^>]*>)/g,
        (_m, ws: string, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return (
            `<figure${proportion(src)}>${ws}<span class="galimg"${backdrop(src)}>` +
            withDims(img, IMG_SIZES.gallery) +
            '</span>'
          );
        },
      );
      if (!natural) return gallery;
      // A pair shares one row on small screens, even with mixed ratios.
      return gallery.replace(
        /(?:<figure\b[^>]*>[\s\S]*?<\/figure>\s*){2}/g,
        '<div class="gallery-pair">$&</div>',
      );
    },
  );

  // Strips may have plain images, editorial figures or prepared covers.
  out = out.replace(
    /<div class="imgstrip">[\s\S]*?<\/div>/g,
    (block) =>
      block
        .replace(/<figure>(<img\b[^>]*>)/g, (_m, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return `<figure${proportion(src)}${backdrop(src)}>` + withDims(img, IMG_SIZES.strip);
        })
        .replace(/(?<!<figure[^>]*>)(<img\b[^>]*>)/g, (_m, img: string) => {
          const src = srcOf(img);
          if (!src) return _m;
          return (
            `<figure${proportion(src)}${backdrop(src)}>` +
            withDims(img, IMG_SIZES.strip) +
            '</figure>'
          );
        }),
  );

  // Bare editorial figures, including story chapter leads.
  out = out.replace(
    /<figure>(\s*)(<img\b[^>]*>)/g,
    (_m, ws: string, img: string) => {
      const src = srcOf(img);
      if (!src) return _m;
      return (
        `<figure>${ws}<span class="stillimg"${backdrop(src)}>` +
        withDims(img, IMG_SIZES.detailHero) +
        '</span>'
      );
    },
  );

  // Preserve authored slot sizes and fill missing intrinsic dimensions on
  // standalone covers, thumbnails and images embedded in article prose.
  return out.replace(/<img\b[^>]*>/g, (tag) => {
    if (tag.includes(' width=') && tag.includes(' height=')) return tag;
    const src = srcOf(tag);
    const size = src && imageSize(src);
    if (!size) return tag;
    const [width, height] = size;
    const attrs = (tag.includes(' width=') ? '' : ' width="' + width + '"') +
      (tag.includes(' height=') ? '' : ' height="' + height + '"');
    return tag.replace('<img', '<img' + attrs);
  });
}
