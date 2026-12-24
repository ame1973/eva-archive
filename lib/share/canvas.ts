import { encode as encodeQr } from 'uqr';
import { type ShareData } from './data';
import { SITE_URL } from '../config';

const SITE_HOST = new URL(SITE_URL).host;

/* Soft backdrop blur matching the article-card CSS
   (base.css: filter:blur(22px) brightness(.55) saturate(1.1)).
   CSS filter is applied by the compositor and works in every
   browser incl. iOS Safari; CanvasRenderingContext2D.filter is
   a separate API that iOS Safari ignores silently, so the share
   canvas cannot use it. Instead: cover-crop the source to the
   frame aspect, draw it at 1/3 scale, apply brightness/saturate
   per pixel, then three separable box-blur passes (which compose
   to a near-Gaussian, unlike a single tiny downscale whose
   bilinear upscale looks blocky/harsh), and draw back up with
   smoothing. Canvas is 2x CSS scale, so blur(22px) CSS = sigma
   44 canvas px = ~15px at 1/3 working scale; three box passes
   of radius 14 give sigma ~= 14.5 there. Edges clamp (CSS uses
   inset:-24px for the same reason: no dark/transparent rim). */
function blurredBackdrop(
  img: HTMLImageElement,
  frameW: number,
  frameH: number,
): HTMLCanvasElement | null {
  const scale = 1 / 3;
  const bw = Math.max(2, Math.round(frameW * scale));
  const bh = Math.max(2, Math.round(frameH * scale));
  const cv = document.createElement('canvas');
  cv.width = bw;
  cv.height = bh;
  const bctx = cv.getContext('2d', { willReadFrequently: true });
  if (!bctx) return null;
  const frameRatio = frameW / frameH;
  const srcRatio = img.width / img.height;
  let sw = img.width;
  let sh = img.height;
  if (srcRatio > frameRatio) sw = Math.round(sh * frameRatio);
  else sh = Math.round(sw / frameRatio);
  const sx = Math.round((img.width - sw) / 2);
  const sy = Math.round((img.height - sh) / 2);
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(img, sx, sy, sw, sh, 0, 0, bw, bh);
  let data: ImageData;
  try {
    data = bctx.getImageData(0, 0, bw, bh);
  } catch {
    return null;
  }
  const px = data.data;
  /* brightness(.55) saturate(1.1), same order as the CSS filter */
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] * 0.55;
    const g = px[i + 1] * 0.55;
    const b = px[i + 2] * 0.55;
    const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    px[i] = gray + (r - gray) * 1.1;
    px[i + 1] = gray + (g - gray) * 1.1;
    px[i + 2] = gray + (b - gray) * 1.1;
  }
  const radius = 14;
  const tmp = new Uint8ClampedArray(px.length);
  const pass = (horizontal: boolean) => {
    const src = horizontal ? px : tmp;
    const dst = horizontal ? tmp : px;
    const lines = horizontal ? bh : bw;
    const len = horizontal ? bw : bh;
    for (let line = 0; line < lines; line++) {
      for (let c = 0; c < 3; c++) {
        let acc = 0;
        for (let k = -radius; k <= radius; k++) {
          const p = Math.min(len - 1, Math.max(0, k));
          acc += src[((horizontal ? line * bw + p : p * bw + line) << 2) + c];
        }
        for (let i = 0; i < len; i++) {
          dst[((horizontal ? line * bw + i : i * bw + line) << 2) + c] = acc / (2 * radius + 1);
          const out = Math.min(len - 1, Math.max(0, i - radius));
          const inn = Math.min(len - 1, Math.max(0, i + radius + 1));
          acc +=
            src[((horizontal ? line * bw + inn : inn * bw + line) << 2) + c] -
            src[((horizontal ? line * bw + out : out * bw + line) << 2) + c];
        }
      }
    }
  };
  for (let n = 0; n < 3; n++) {
    pass(true);
    pass(false);
  }
  bctx.putImageData(data, 0, 0);
  return cv;
}

/* ---------------- canvas card ---------------- */

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image();
    /* CDN images are cross-origin; without CORS mode the canvas is
   tainted and toBlob throws. The shards send
   Access-Control-Allow-Origin: *. */
    if (/^https?:\/\//.test(src)) im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

/** Curly apostrophes render with a wide fallback advance in some
 *  CJK font stacks ("mustn' t"); normalise for canvas text. */
function canvasText(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  /* Word-aware for Latin (keeps "mustn't" whole), char-break for CJK. */
  const tokens = canvasText(text).match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*|\s+|./gs) || [];
  const lines: string[] = [];
  let line = '';
  let truncated = false;
  for (const tok of tokens) {
    if (!line && /^\s+$/.test(tok)) continue;
    if (ctx.measureText(line + tok).width > maxWidth && line.trim()) {
      lines.push(line.trimEnd());
      line = /^\s+$/.test(tok) ? '' : tok;
      if (lines.length === maxLines) {
        truncated = true;
        break;
      }
    } else {
      line += tok;
    }
  }
  if (!truncated && line.trim() && lines.length < maxLines) lines.push(line.trim());
  else if (line.trim() && lines.length === maxLines) truncated = true;
  if (truncated && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    last = last.trimEnd();
    const sp = last.lastIndexOf(' ');
    if (sp > last.length * 0.6) last = last.slice(0, sp);
    lines[lines.length - 1] = last + '…';
  }
  return lines;
}

/* Excerpt lines for the card face: when the summary does not
   fit, cut at the last complete sentence that fits instead of
   breaking mid-sentence with an ellipsis. The share text keeps
   the full summary; only the printed card is shortened. A
   summary whose first sentence alone overflows keeps wrap()'s
   ellipsis cut. */
function excerptLinesFor(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const fits = (candidate: string): string[] | null => {
    const lines = wrap(ctx, candidate, maxWidth, maxLines);
    const joined = lines.join('').replace(/\s+/g, '');
    return joined === candidate.replace(/\s+/g, '') ? lines : null;
  };
  const full = fits(text);
  if (full) return full;
  const ends = [
    ...text.matchAll(/[。！？]+[」』"')\]]*|[.!?]+(?=[\s」』"')\]]|$)/g),
  ].map((m) => (m.index ?? 0) + m[0].length);
  for (let i = ends.length - 1; i >= 0; i--) {
    const candidate = text.slice(0, ends[i]).trim();
    if (candidate.length < 20) continue;
    const lines = fits(candidate);
    if (lines) return lines;
  }
  return wrap(ctx, text, maxWidth, maxLines);
}

export async function renderCard(d: ShareData): Promise<Blob | null> {
  const W = 1080;
  const PAD = 64;
  const FOOTER_H = 252;
  const contentImg = d.image ? await loadImage(d.image) : null;
  const logo = await loadImage('/assets/images/logo.png');
  const font = (w: number, px: number) =>
    `${w} ${px}px "Abril Fatface","Shippori Mincho B1","Noto Serif SC","Noto Serif KR",serif`;
  const serif = (px: number) =>
    `900 ${px}px "Abril Fatface","Shippori Mincho B1","Noto Serif SC","Noto Serif KR",serif`;

  /* ---- measure every block first; canvas height adapts so the
   footer can never overlap title / quote / excerpt ---- */
  const meas = document.createElement('canvas').getContext('2d');
  if (!meas) return null;
  /* Cover follows the site display rule (2026-12-18): natural
   ratio, never cropped. Height is the image's own ratio at full
   card width, capped; past the cap the image is contained over
   a blurred copy of itself instead of being cropped. */
  const imgCap = d.quote ? 640 : 840;
  const imgH = contentImg
    ? Math.min(imgCap, Math.round((W * contentImg.height) / contentImg.width))
    : 0;

  let jpLines: string[] = [];
  let zhLines: string[] = [];
  let quoteBoxH = 0;
  if (d.quote) {
    const parts = d.quote.split('\n').filter(Boolean);
    meas.font = serif(58);
    jpLines = parts[0] ? wrap(meas, parts[0], W - 224, 3) : [];
    meas.font = font(700, 38);
    zhLines = parts[1] ? wrap(meas, parts[1], W - 224, 3) : [];
    quoteBoxH = 44 + jpLines.length * 80 + (zhLines.length ? 16 + zhLines.length * 54 : 0) + 40;
  }

  /* Skip a title that just repeats the brand (header/footer carry it). */
  const showTitle = d.title.trim().toUpperCase() !== 'EVA ARCHIVE';
  const titlePx = d.quote ? 40 : 56;
  meas.font = font(700, titlePx);
  const titleLines = showTitle ? wrap(meas, d.title, W - PAD * 2, 3) : [];
  const titleLH = d.quote ? 54 : 72;

  meas.font = font(400, 38);
  const excerptLines = d.excerpt
    ? excerptLinesFor(meas, d.excerpt, W - PAD * 2, d.quote ? 3 : contentImg ? 4 : 7)
    : [];

  let contentH = 224; /* header */
  if (contentImg) contentH += imgH + 44;
  else contentH += 20;
  if (quoteBoxH) contentH += quoteBoxH + 40;
  if (titleLines.length) contentH += titleLines.length * titleLH + 14;
  if (excerptLines.length) contentH += excerptLines.length * 54;
  const H = Math.max(contentImg ? 1350 : 920, contentH + 36 + FOOTER_H);

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.textBaseline = 'alphabetic';
  try {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  } catch {
    /* older engines */
  }

  ctx.fillStyle = '#050505';
  ctx.fillRect(0, 0, W, H);

  /* Site background: subtle hexagonal tiling across the whole
   card, same design as the webpage body (orange stroke at 9%
   opacity, regular hexagons; tile scaled 2x for the 1080px
   canvas). The QR plate below is transparent, so this pattern
   shows through it seamlessly. */
  ctx.strokeStyle = 'rgba(255,123,0,0.09)';
  ctx.lineWidth = 2;
  const hexW = 51.96 * 2;
  const hexH = 60 * 2;
  for (let row = -1; row * (hexH * 0.75) < H + hexH; row++) {
    for (let col = -1; col * hexW < W + hexW; col++) {
      const cx = col * hexW + (row % 2 ? hexW / 2 : 0);
      const cy = row * hexH * 0.75;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k - Math.PI / 2;
        const px = cx + (hexH / 2) * Math.cos(a);
        const py = cy + (hexH / 2) * Math.sin(a);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  /* Hazard stripes top/bottom (A1 logo motif): solid orange/dark
   blocks — fill the whole band with the dark block first so the
   hexagonal card background never shows through between the
   orange blocks. Dark matches --stripe-dark in base.css. */
  const stripe = (y: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, 26);
    ctx.clip();
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, y, W, 26);
    ctx.fillStyle = '#f5821f';
    for (let x = -40; x < W + 40; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, y + 26);
      ctx.lineTo(x + 28, y);
      ctx.lineTo(x + 56, y);
      ctx.lineTo(x + 28, y + 26);
      ctx.fill();
    }
    ctx.restore();
  };
  stripe(0);
  stripe(H - 26);

  /* header: logo + site name */
  if (logo) ctx.drawImage(logo, PAD, 64, 120, 120);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 54);
  ctx.fillText('EVA ARCHIVE', 216, 122);
  ctx.fillStyle = '#9be15d';
  ctx.font = font(500, 34);
  ctx.fillText(SITE_HOST, 216, 172);

  /* content image */
  let y = 224;
  if (contentImg) {
    const ratio = contentImg.width / contentImg.height;
    const containH = Math.min(imgH, W / ratio);
    const containW = containH * ratio;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, imgH);
    ctx.clip();
    if (containW < W - 1 || containH < imgH - 1) {
      /* Blurred backdrop fills the capped frame (site cover rule),
       same strength as the article card: CSS blur(22px)
       brightness(.55) saturate(1.1), reproduced in software by
       blurredBackdrop() because iOS Safari ignores ctx.filter. */
      const backdrop = blurredBackdrop(contentImg, W, imgH);
      if (backdrop) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(backdrop, 0, y, W, imgH);
      }
    }
    ctx.drawImage(contentImg, (W - containW) / 2, y + (imgH - containH) / 2, containW, containH);
    ctx.restore();
    y += imgH + 44;
  } else {
    y += 20;
  }

  /* dialogue quote: same title-card div as the original scene card
   (black block, white serif 900 centred, translation in orange) */
  if (quoteBoxH) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(PAD, y, W - PAD * 2, quoteBoxH);
    ctx.strokeStyle = '#221f19';
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD, y, W - PAD * 2, quoteBoxH);
    ctx.textAlign = 'center';
    let qy = y + 44;
    ctx.fillStyle = '#ffffff';
    ctx.font = serif(58);
    for (const line of jpLines) {
      qy += 58;
      ctx.fillText(line, W / 2, qy);
      qy += 22;
    }
    if (zhLines.length) {
      qy += 16;
      ctx.fillStyle = '#ff7b00';
      ctx.font = font(700, 38);
      for (const line of zhLines) {
        qy += 38;
        ctx.fillText(line, W / 2, qy);
        qy += 16;
      }
    }
    ctx.textAlign = 'left';
    y += quoteBoxH + 40;
  }

  /* title (baseline = top of block + font size) */
  if (titleLines.length) {
    ctx.fillStyle = '#ffffff';
    ctx.font = font(700, titlePx);
    for (const line of titleLines) {
      ctx.fillText(line, PAD, y + titlePx);
      y += titleLH;
    }
    y += 14;
  }

  /* excerpt */
  if (excerptLines.length) {
    ctx.fillStyle = '#c9c9d4';
    ctx.font = font(400, 38);
    for (const line of excerptLines) {
      ctx.fillText(line, PAD, y + 38);
      y += 54;
    }
  }

  /* footer: single block, anchored to canvas bottom, clear of content */
  const fy = H - FOOTER_H;
  ctx.fillStyle = '#e60012';
  ctx.fillRect(PAD, fy, W - PAD * 2, 4);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 40);
  ctx.fillText(SITE_HOST, PAD, fy + 62);
  ctx.fillStyle = '#9a9aa8';
  ctx.font = font(400, 30);
  ctx.fillText('EVA ARCHIVE', PAD, fy + 112);

  /* QR code (bottom-right) linking back to this item's detail
   page via its short link, so the image alone is an entry
   point. Unit-01 inverted styling (Huan's pick): transparent plate over the
   card's site hexagonal background, neon-green modules,
   orange finder eyes, no centre mark. Inverted codes are the scannability
   risk — some camera apps only read dark-on-light — so the
   plate sits frameless on the dark card (Huan's pick), with
   a full 4-module quiet zone and a larger 192px plate.
   No centre mark, so ECC M suffices and modules stay larger
   (29x29 vs 37x37 at ECC H for a short link).
   The short payload (37 chars vs ~119 for a full detail URL)
   keeps modules ~25% larger at the same plate size. */
  try {
    const qr = encodeQr(d.short ?? d.url, { ecc: 'M', border: 4 });
    const plate = 192;
    const cell = Math.floor(plate / qr.size);
    const qrPx = cell * qr.size;
    const qx = W - PAD - plate;
    const qy = fy + 20;
    /* transparent plate: card background shows through */
    const ox = qx + Math.floor((plate - qrPx) / 2);
    const oy = qy + Math.floor((plate - qrPx) / 2);
    /* modules; finder-eye zones (7x7 at three corners, inside the
   quiet-zone border) in orange, the rest neon green */
    const finder = (r: number, c: number) => {
      const n = qr.size - 8; /* modules excluding 4+4 border */
      const rr = r - 4;
      const cc = c - 4;
      return (rr < 7 && cc < 7) || (rr < 7 && cc >= n - 7) || (rr >= n - 7 && cc < 7);
    };
    for (let r = 0; r < qr.size; r++)
      for (let c = 0; c < qr.size; c++) {
        if (!qr.data[r][c]) continue;
        ctx.fillStyle = finder(r, c) ? '#f5821f' : '#8ee63a';
        ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
  } catch {
    /* URL too long to encode: card still shares without QR */
  }

  return new Promise((resolve) => cv.toBlob(resolve, 'image/png'));
}
