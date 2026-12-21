/**
* Share feature: per-card share buttons that generate a branded
* image card (canvas, 1080x1350) plus promotional copy, both carrying
* the site identity (EVA ARCHIVE, eva.huanxiang.io, A1
* logo). Sharing uses the Web Share API (with the image file where
* supported); fallbacks are download-image and copy-text.
* Buttons are injected by the page runtime into news / codex /
* impact / scene cards and the About page, so content partials stay
* verbatim. All strings are eight-language, picked by current lang.
*/
import { encode as encodeQr } from 'uqr';
import { eva} from './eva';
import { langIndex} from './i18n';
import { localizedPath} from './locale';
import { shortUrl } from './shortlinks';
import { EXT_ARROW_SVG } from './icons';

const SITE_URL = 'https://eva.huanxiang.io';
const SITE_HOST = 'eva.huanxiang.io';

/* [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr] */
const STR = {
share: ['分享', '分享', '分享', 'Share', '共有', '공유', 'Compartir', 'Partager'],
sysShare: ['系統分享（附圖）', '系統分享（附圖）', '系统分享（附图）', 'System share (with image)', 'システム共有（画像付き）', '시스템 공유(이미지 포함)', 'Compartir del sistema (con imagen)', 'Partage système (avec image)'],
shareCard: [
'分享圖文', '分享圖文', '分享图文', 'Share image & text',
'画像とテキストを共有', '이미지와 텍스트 공유',
'Compartir imagen y texto', 'Partager image et texte',
],
download: [
'下載圖片', '下載圖片', '下载图片', 'Download image',
'画像を保存', '이미지 다운로드', 'Descargar imagen', "Télécharger l'image",
],
copyText: [
'複製文案', '複製文案', '复制文案', 'Copy text',
'テキストをコピー', '텍스트 복사', 'Copiar texto', 'Copier le texte',
],
copied: [
'已複製', '已複製', '已复制', 'Copied',
'コピーしました', '복사됨', 'Copiado', 'Copié',
],
close: ['關閉', '關閉', '关闭', 'Close', '閉じる', '닫기', 'Cerrar', 'Fermer'],
generating: [
'生成圖片中…', '生成緊圖片…', '生成图片中…', 'Generating image…',
'画像を生成中…', '이미지 생성 중…', 'Generando imagen…', "Génération de l'image…",
],
unavailable: [
'圖片產生失敗，請重試。', '圖片產生失敗，請重試。', '图片生成失败，请重试。', 'Could not create the image. Please try again.',
'画像の生成に失敗しました。もう一度お試しください。', '이미지를 만들 수 없습니다. 다시 시도해 주세요.', 'No se pudo crear la imagen. Vuelve a intentarlo.', 'Impossible de créer l’image. Réessayez.',
],
igNote: [
'Instagram 無網頁分享連結：手機撳 Instagram 會開系統分享揀 IG 附圖；桌面請下載圖片再上傳，文案可複製貼上。',
'Instagram 無網頁分享連結：手機撳 Instagram 會開系統分享揀 IG 附圖；桌面請下載圖片再上傳，文案可複製貼上。',
'Instagram 无网页分享链接：手机点 Instagram 会打开系统分享选 IG 附图；桌面请下载图片再上传，文案可复制粘贴。',
'Instagram has no web share link: on mobile, tap Instagram to share the image via the system sheet; on desktop, download the image and upload it, then paste the copied caption.',
'InstagramにはWeb共有リンクがありません。モバイルではInstagramを押してシステム共有から画像を送り、デスクトップでは画像を保存してアップロードし、コピーした文面を貼ってください。',
'Instagram은 웹 공유 링크가 없습니다. 모바일에서는 Instagram을 눌러 시스템 공유로 이미지를 보내고, 데스크톱에서는 이미지를 다운로드해 업로드한 뒤 복사한 문구를 붙여넣으세요.',
'Instagram no tiene enlace web para compartir: en móvil toca Instagram para enviar la imagen con la hoja del sistema; en escritorio descarga la imagen, súbela y pega el texto copiado.',
"Instagram n'a pas de lien de partage web : sur mobile, touchez Instagram pour envoyer l'image via le partage système ; sur ordinateur, téléchargez l'image, publiez-la et collez le texte copié.",
],
};

function s(arr: string[]): string {
return arr[langIndex(eva.lang)] || arr[3];
}

/* Share-button label with the SVG external arrow (the ↗ glyph
   renders as a colour emoji on iOS). Re-labelling replaces the
   whole content, so the icon never duplicates. */
function setShareLabel(btn: Element, label: string): void {
btn.textContent = '> ' + label + ' ';
btn.insertAdjacentHTML('beforeend', EXT_ARROW_SVG);
}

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
img: HTMLImageElement, frameW: number, frameH: number,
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
try { data = bctx.getImageData(0, 0, bw, bh); } catch { return null; }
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
dst[((horizontal ? line * bw + i : i * bw + line) << 2) + c] =
acc / (2 * radius + 1);
const out = Math.min(len - 1, Math.max(0, i - radius));
const inn = Math.min(len - 1, Math.max(0, i + radius + 1));
acc += src[((horizontal ? line * bw + inn : inn * bw + line) << 2) + c]
- src[((horizontal ? line * bw + out : out * bw + line) << 2) + c];
}
}
}
};
for (let n = 0; n < 3; n++) { pass(true); pass(false); }
bctx.putImageData(data, 0, 0);
return cv;
}

export interface ShareData {
section: string;
title: string;
excerpt: string;
/** Optional social caption, distinct from the text printed on the card. */
caption?: string;
image: string | null;
url: string;
/** Short link encoded in the QR code (detail records only);
 *  the share copy keeps the full detail URL. */
short?: string;
/** Dialogue/quote shown prominently (famous scenes). */
quote?: string;
}

function clean(el: Element | null): string {
return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

/** Independent detail URL for the card (SEO + share landing page). */
function detailPath(card: Element, section: string): string {
  /* List cards link title/cover to the detail page; that href
     (minus any locale prefix) is the share landing URL. */
  for (const sel of ['a.cardtitlelink[href]', 'a.cardimglink[href]']) {
    const href = card.querySelector<HTMLAnchorElement>(sel)?.getAttribute('href') ?? '';
    const unprefixed = href.replace(/^\/(?:zh-Hant|yue|zh-Hans|ja|ko|es|fr)(?=\/)/, '');
    if (/^\/(?:news|codex|impact|collab|scenes|people|games|music)\/[^/]+\/$/.test(unprefixed))
      return unprefixed;
  }
  /* Detail page: the card is the page itself and carries no
     self-link, so the current URL is its detail URL. (Falling
     back to the section listing here was the wrong-link bug.) */
  if (card.closest('.detailcard')) {
    const here = location.pathname.replace(/^\/(?:zh-Hant|yue|zh-Hans|ja|ko|es|fr)(?=\/)/, '');
    if (new RegExp(`^/${section}/[^/]+/$`).test(here)) return here;
  }
  return `/${section}/`;
}

/** Record id from the card markup, for the short-link code.
 *  Each section stamps its id differently; detail pages keep the
 *  same card markup, so this works on list and detail alike. */
function recordId(card: Element, section: string): string | null {
  const attr = (name: string) =>
    card.getAttribute(name) || card.querySelector(`[${name}]`)?.getAttribute(name) || null;
  if (section === 'music') return attr('data-music-id');
  if (section === 'games') return attr('data-game-id');
  if (section === 'news') return attr('data-news-id');
  if (section === 'collab') return attr('data-collab-id');
  if (section === 'codex') return card.id.replace(/^cx-/, '') || null;
  if (section === 'people') return card.id.replace(/^p-/, '') || null;
  if (section === 'scenes') {
    const m = card.innerHTML.match(/data-i18n="(sc\d+)\.src"/);
    return m ? m[1] : null;
  }
  if (section === 'impact') {
    const m = card.innerHTML.match(/data-i18n="im\.([a-z]+\d+)\.t"/);
    return m ? m[1] : null;
  }
  return null;
}

function extract(card: Element, section: string): ShareData {
const title =
clean(card.querySelector('.detailh1, .cardheading, h3')) ||
clean(card.querySelector('h2')) ||
clean(card.querySelector('.src')) ||
'EVA ARCHIVE';
const paras = Array.from(card.querySelectorAll('p'))
.map((p) => clean(p))
.filter((x) => x.length > 20 &&!x.startsWith(title));
const longest = paras.sort((a, b) => b.length - a.length)[0] || '';
const excerpt = longest.length > 220 ? longest.slice(0, 220).replace(/\s+\S*$/, '') + '…' : longest;
const img = card.querySelector('img');
const quote =
section === 'scenes'
? clean(card.querySelector('blockquote')) +
(clean(card.querySelector('.zh'))
? '\n' + clean(card.querySelector('.zh'))
: '')
: undefined;
return {
section,
title,
excerpt,
image: img? img.getAttribute('src'): null,
url: SITE_URL + localizedPath(detailPath(card, section), eva.lang),
short: (() => {
  const id = recordId(card, section);
  return id ? shortUrl(section, id, eva.lang) : undefined;
})(),
quote,
};
}

function shareText(d: ShareData): string {
if (d.caption) return [d.caption, d.url].join('\n\n');
return [
`${d.title}`,
d.quote,
d.excerpt,
'EVA ARCHIVE',
d.url,
]
.filter(Boolean)
.join('\n\n');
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
if (lines.length === maxLines) { truncated = true; break; }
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

async function renderCard(d: ShareData): Promise<Blob | null> {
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
quoteBoxH =
44 + jpLines.length * 80 + (zhLines.length ? 16 + zhLines.length * 54 : 0) + 40;
}

/* Skip a title that just repeats the brand (header/footer carry it). */
const showTitle = d.title.trim().toUpperCase() !== 'EVA ARCHIVE';
const titlePx = d.quote ? 40 : 56;
meas.font = font(700, titlePx);
const titleLines = showTitle ? wrap(meas, d.title, W - PAD * 2, 3) : [];
const titleLH = d.quote ? 54 : 72;

meas.font = font(400, 38);
const excerptLines = d.excerpt
? wrap(meas, d.excerpt, W - PAD * 2, d.quote ? 3 : contentImg ? 4 : 7)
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
try { (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'; } catch { /* older engines */ }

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
if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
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
return (
(rr < 7 && cc < 7) || (rr < 7 && cc >= n - 7) || (rr >= n - 7 && cc < 7)
);
};
for (let r = 0; r < qr.size; r++)
for (let c = 0; c < qr.size; c++) {
if (!qr.data[r][c]) continue;
ctx.fillStyle = finder(r, c) ? '#f5821f' : '#8ee63a';
ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
}
} catch { /* URL too long to encode: card still shares without QR */ }

return new Promise((resolve) => cv.toBlob(resolve, 'image/png'));
}


/* Platform brand icons (inline SVG, currentColor). */
const ICONS: Record<string, string> = {
Instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9 0 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3 0-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9 0-1.3-.1-1.6-.1-4.8s0-3.6.1-4.8C2.4 4 4 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2Zm0 3.6a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4Zm0 10.2a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.4-11.8a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9Z"/></svg>',
}

/* ---------------- modal ---------------- */

let modal: HTMLElement | null = null;

function closeModal(): void {
const preview = modal?.querySelector<HTMLImageElement>('.sharepreview img');
if (preview) URL.revokeObjectURL(preview.src);
modal?.remove();
modal = null;
document.body.style.overflow = '';
}

// A result owns one image, even when download and preview start together.
const cards = new WeakMap<ShareData, Promise<Blob | null>>();

function cardImage(data: ShareData) {
  const pending = cards.get(data);
  if (pending) return pending;
  const image = renderCard(data).catch(() => null).then((blob) => {
    if (!blob) cards.delete(data);
    return blob;
  });
  cards.set(data, image);
  return image;
}

const filename = 'eva-archive-share.png';

function saveImage(blob: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function downloadShare(data: ShareData): Promise<boolean> {
  const blob = await cardImage(data);
  if (blob) saveImage(blob);
  return !!blob;
}

export async function openShare(d: ShareData): Promise<void> {
closeModal();
const text = shareText(d);
modal = document.createElement('div');
modal.className = 'sharemodal';
modal.setAttribute('role', 'dialog');
modal.setAttribute('aria-label', s(STR.shareCard));
modal.innerHTML =
'<div class="sharebox">' +
/* No modal header: the share image itself carries the site
   logo/name/host, so repeating it here is duplicate branding. */
'<button class="shareclose" aria-label="' + s(STR.close) + '">×</button>' +
'<div class="sharepreview"><p class="sharegen">' + s(STR.generating) + '</p></div>' +
'<textarea class="sharetext" readonly rows="6"></textarea>' +
/* Only Instagram needs special handling (no web share link);
   every other platform goes through the system share sheet
   instead of a wall of platform buttons. */
'<div class="shareplatforms"><button class="shareplat" data-plat="Instagram">' + ICONS.Instagram + '<span>Instagram</span></button></div>' +
'<p class="shareignote">' + s(STR.igNote) + '</p>' +
'<div class="shareactions">' +
'<button class="offbtn primary" data-act="share">' + s(typeof navigator.share === 'function' ? STR.sysShare : STR.share) + '</button>' +
'<button class="offbtn" data-act="download">' + s(STR.download) + '</button>' +
'<button class="offbtn" data-act="copy">' + s(STR.copyText) + '</button>' +
'</div></div>';
document.body.appendChild(modal);
/* Lock background scroll; the modal box scrolls on its own. */
document.body.style.overflow = 'hidden';
const ta = modal.querySelector<HTMLTextAreaElement>('.sharetext')!;
ta.value = text;
modal.querySelector('.shareclose')!.addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
if (e.target === modal) closeModal();
});

const dialog = modal;
const blob = await cardImage(d);
if (modal !== dialog) return;
let file: File | null = null;
if (blob) {
const url = URL.createObjectURL(blob);
const prev = modal.querySelector('.sharepreview')!;
prev.innerHTML = '';
const im = document.createElement('img');
im.src = url;
im.alt = d.title;
prev.appendChild(im);
file = new File([blob], filename, { type: 'image/png'});
} else {
modal.querySelector('.sharegen')!.textContent = s(STR.unavailable);
modal.querySelector<HTMLButtonElement>('[data-act="download"]')!.disabled = true;
modal.querySelector('[data-act="share"]')!.textContent = s(STR.share);
}

modal.querySelector('[data-plat="Instagram"]')!.addEventListener('click', async () => {
  const nav = navigator as Navigator & { canShare?: (x: { files?: File[] }) => boolean };
  try {
    if (file && nav.canShare?.({ files: [file] })) {
      await nav.share({ title: d.title, text, files: [file] });
      return;
    }
  } catch { return; }
  await navigator.clipboard.writeText(text).catch(() => undefined);
  if (blob) saveImage(blob);
});
modal.querySelector('[data-act="download"]')!.addEventListener('click', () => {
if (blob) saveImage(blob);
});
modal.querySelector('[data-act="copy"]')!.addEventListener('click', async (e) => {
const copy = e.currentTarget as HTMLElement;
try {
await navigator.clipboard.writeText(text);
} catch {
ta.select();
document.execCommand('copy');
}
copy.textContent = s(STR.copied);
});
modal.querySelector('[data-act="share"]')!.addEventListener('click', async () => {
const nav = navigator as Navigator & {
canShare?: (data: ShareData & { files?: File[]}) => boolean;
};
try {
if (file && nav.canShare?.({ files: [file]})) {
await nav.share({ title: d.title, text: text.replace(d.url, '').trimEnd(), url: d.url, files: [file]});
} else if (nav.share) {
await nav.share({ title: d.title, text: text.replace(d.url, '').trimEnd(), url: d.url});
} else {
ta.select();
await navigator.clipboard.writeText(text).catch(() => undefined);
}
} catch {
/* user cancelled */
}
});
}

/* ---------------- button injection ---------------- */

const TARGETS: [string, string][] = [
['.collabcard', 'collab'],
['.detailcard .gamecard', 'games'],
['.detailcard [data-music-id]', 'music'],
['.newscard', 'news'],
['#codexgrid .cx, .detailcard .cx', 'codex'],
['.impactcard', 'impact'],
['#scenegrid .scene, .detailcard .scene', 'scenes'],
['#view-people .subpanel', 'people'],
];


/* Impact-chain summary cards: split the single start/process/result
   paragraph into labelled segments (re-run on language change,
   after applyLangToDocument restores the plain text). */
let synthHooked = false;
function formatSynthCards(): void {
  document.querySelectorAll('.synthcard > p:not(.org) > span').forEach((span) => {
    const text = span.textContent || '';
    if (span.querySelector('.synseg')) return;
    const parts = text.split(/(?:^|。\s*|\.\s+)([^。.:：]{2,14})[:：]\s*/);
    if (parts.length !== 7) return;
    span.innerHTML = [1, 3, 5].map((i) =>
      '<span class="synseg"><span class="synlabel">' + parts[i].trim() +
      '</span><span class="syntext">' + parts[i + 1].trim() + '</span></span>'
    ).join('');
  });
}

export function initShare(view: string): void {
formatSynthCards();
if (!synthHooked) { synthHooked = true; eva.onLangCallbacks.add(() => { formatSynthCards(); document.querySelectorAll('.sharebtn:not(.sharebtn-about):not(#quizshare)').forEach((b) => setShareLabel(b, s(STR.share))); document.querySelectorAll('.sharebtn-about').forEach((b) => setShareLabel(b, s(STR.shareCard))); }); }
for (const [sel, section] of TARGETS) {
document.querySelectorAll(sel).forEach((card) => {
/* Keep the subpanel as the share data source on profile pages. */
const host = section === 'people' && card.closest('.detailcard')
  ? card.querySelector('.person .in') ?? card
  : section === 'scenes' ? card.querySelector(':scope > .in') ?? card : card;
/* Descendant, not just direct child: the bookmark wiring moves
   the share button into a .cardactions footer, and a direct-child
   check would add a second button on the next initShare pass
   (paginated lists re-run it for each loaded batch). */
const actions = card.closest('.detailcard')?.querySelector('.cardactions');
if ((actions ?? host).querySelector('.sharebtn')) return;
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'sharebtn';
setShareLabel(btn, s(STR.share));
btn.setAttribute('aria-label', s(STR.shareCard));
btn.addEventListener('click', () => void openShare(extract(card, section)));
(actions ?? host).appendChild(btn);
});
}
if (view === 'about') {
const lead = document.querySelector('#view-about .lead');
if (lead &&!document.querySelector('.sharebtn-about')) {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'sharebtn sharebtn-about';
setShareLabel(btn, s(STR.shareCard));
btn.addEventListener('click', () => {
const root = document.querySelector('#view-about')!;
void openShare({
section: 'about',
title: 'EVA ARCHIVE',
excerpt: clean(lead),
image:
root.querySelector('.gallery img')?.getAttribute('src') ||
'/assets/images/logo.png',
url: SITE_URL + localizedPath('/about/', eva.lang),
});
});
lead.after(btn);
}
}
}
