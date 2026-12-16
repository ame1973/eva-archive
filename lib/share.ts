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
import { eva} from './eva';
import { langIndex} from './i18n';
import { localizedPath} from './locale';
import { slugFor } from './slugs';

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

interface ShareData {
section: string;
title: string;
excerpt: string;
image: string | null;
url: string;
/** Dialogue/quote shown prominently (famous scenes). */
quote?: string;
}

function clean(el: Element | null): string {
return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

/** Independent detail URL for the card (SEO + share landing page). */
function detailPath(card: Element, section: string): string {
const newsId = card.getAttribute('data-news-id');
if (section === 'news' && newsId) return `/news/${slugFor('news', newsId)}/`;
if (section === 'codex' && card.id.startsWith('cx-'))
return `/codex/${slugFor('codex', card.id.slice(3))}/`;
/* Cards link their title to the detail page; that href (minus any
   locale prefix) is the share landing URL. data-i18n keys are not
   used: the Astro build strips them after server localisation. */
const titleLink = card.querySelector<HTMLAnchorElement>('a.cardtitlelink[href]');
if (titleLink) {
const href = titleLink.getAttribute('href') ?? '';
const unprefixed = href.replace(/^\/(?:zh-Hant|yue|zh-Hans|ja|ko|es|fr)(?=\/)/, '');
if (/^\/(?:news|codex|impact|collab|scenes|people)\/[^/]+\/$/.test(unprefixed))
return unprefixed;
}
const collabId = card.getAttribute('data-collab-id');
if (section === 'collab' && collabId)
return `/collab/${slugFor('collab', collabId)}/`;
const keyed = card.querySelector('[data-i18n]');
const key = keyed?.getAttribute('data-i18n') ?? '';
if (section === 'scenes') {
const m = card.innerHTML.match(/data-i18n="(sc\d+)\.src"/);
if (m) return `/scenes/${slugFor('scenes', m[1])}/`;
}
if (section === 'people' && card.id.startsWith('p-'))
return `/people/${slugFor('people', card.id.slice(2))}/`;
return `/${section}/`;
}

function extract(card: Element, section: string): ShareData {
const title =
clean(card.querySelector('h3')) ||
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
quote,
};
}

function shareText(d: ShareData): string {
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
const FOOTER_H = 176;
const contentImg = d.image ? await loadImage(d.image) : null;
const logo = await loadImage('/assets/images/logo.png');
const font = (w: number, px: number) =>
`${w} ${px}px "Abril Fatface","Shippori Mincho B1","Noto Serif TC","Noto Serif JP","Noto Serif KR",serif`;
const serif = (px: number) =>
`900 ${px}px "Abril Fatface","Shippori Mincho B1","Noto Serif TC","Noto Serif JP","Noto Serif KR",serif`;

/* ---- measure every block first; canvas height adapts so the
   footer can never overlap title / quote / excerpt ---- */
const meas = document.createElement('canvas').getContext('2d');
if (!meas) return null;
const imgH = contentImg ? (d.quote ? 420 : 500) : 0;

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

ctx.fillStyle = '#0b0b10';
ctx.fillRect(0, 0, W, H);

/* hazard stripes top/bottom (A1 logo motif) */
const stripe = (y: number) => {
ctx.save();
ctx.beginPath();
ctx.rect(0, y, W, 26);
ctx.clip();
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
const scale = Math.max(W / contentImg.width, imgH / contentImg.height);
const dw = contentImg.width * scale;
const dh = contentImg.height * scale;
ctx.save();
ctx.beginPath();
ctx.rect(0, y, W, imgH);
ctx.clip();
ctx.drawImage(contentImg, (W - dw) / 2, y + (imgH - dh) / 2, dw, dh);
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

return new Promise((resolve) => cv.toBlob(resolve, 'image/png'));
}


/* Platform brand icons (inline SVG, currentColor). */
const ICONS: Record<string, string> = {
WhatsApp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.3Z"/></svg>',
Facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V4.5h-3c-2.2 0-4 1.8-4 4V11H7v3.5h3V22h3.5v-7.5h3l.5-3.5h-3.5V8.7c0-.4.3-.7.5-.7Z"/></svg>',
X: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2.1l7.3-8.3L2 3h6.4l4.4 5.9L17.8 3Zm-1.1 16.1h1.7L7.6 4.8H5.8l10.9 14.3Z"/></svg>',
Threads: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c4.6 0 8.5-3.1 9.7-7.3-.3.1-.7.2-1 .2-1.2 3.4-4.5 5.8-8.3 5.8-4.9 0-8.9-4-8.9-8.9S7.5 3.9 12.4 3.9c3.9 0 7.2 2.5 8.4 6-.4.1-.9.2-1.3.2-1-2.7-3.6-4.6-6.7-4.6-3.9 0-7 3.2-7 7s3.1 7 7 7c2.9 0 5.4-1.8 6.5-4.3.3.6.5 1.3.5 2 0 .8-.2 1.6-.5 2.3.9-.7 1.6-1.6 2.1-2.7.3-.7.5-1.5.5-2.3 0-1.2-.4-2.4-1-3.4C20.9 8.4 17 5 12.4 5c-.1 0-.3 0-.4 0Z" transform="translate(-.4 0)"/></svg>',
Telegram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.9 4.4 18.8 19c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.4-4.7 8.5-7.7c.4-.3-.1-.5-.6-.2L7 13.1 2.4 11.7c-1-.3-1-1 .2-1.5l18-6.9c.8-.3 1.6.2 1.3 1.1Z"/></svg>',
LINE: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C6.5 3 2 6.6 2 11.1c0 4 3.5 7.3 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1 1c0 .3-.2 1.2 1 .6 1.3-.6 6.8-4 9.3-6.9C23.1 13.3 22 3 12 3Zm-4.9 9.9H5.4c-.3 0-.5-.2-.5-.5V8.6c0-.3.2-.5.5-.5s.5.2.5.5v3.3h1.2c.3 0 .5.2.5.5s-.2.5-.5.5Zm2.6-.5c0 .3-.2.5-.5.5s-.5-.2-.5-.5V8.6c0-.3.2-.5.5-.5s.5.2.5.5v3.8Zm5.5 0c0 .2-.1.4-.3.5-.1 0-.2.1-.3 0-.2 0-.3-.1-.4-.2l-2.3-3.1v2.8c0 .3-.2.5-.5.5s-.5-.2-.5-.5V8.6c0-.2.1-.4.3-.5.2-.1.5 0 .6.2l2.3 3.1V8.6c0-.3.2-.5.5-.5s.5.2.5.5v3.8Zm3.4-3.3h-1.7v1h1.7c.3 0 .5.2.5.5s-.2.5-.5.5h-1.7v1h1.7c.3 0 .5.2.5.5s-.2.5-.5.5h-2.2c-.3 0-.5-.2-.5-.5V8.6c0-.3.2-.5.5-.5h2.2c.3 0 .5.2.5.5s-.2.5-.5.5Z"/></svg>',
Instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9 0 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3 0-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9 0-1.3-.1-1.6-.1-4.8s0-3.6.1-4.8C2.4 4 4 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2Zm0 3.6a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4Zm0 10.2a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.4-11.8a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9Z"/></svg>',
};

/* ---------------- modal ---------------- */

let modal: HTMLElement | null = null;

function closeModal(): void {
modal?.remove();
modal = null;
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
'<div class="sharehead"><span class="sharehead-logo"></span><span class="sharehead-name">EVA ARCHIVE</span><span class="sharehead-host">' + SITE_HOST + '</span></div>' +
'<button class="shareclose" aria-label="' + s(STR.close) + '">×</button>' +
'<div class="sharepreview"><p class="sharegen">' + s(STR.generating) + '</p></div>' +
'<textarea class="sharetext" readonly rows="6"></textarea>' +
'<div class="shareplatforms">' +
['WhatsApp','Facebook','X','Threads','Telegram','LINE','Instagram'].map((n)=>'<button class="shareplat" data-plat="'+n+'">'+ICONS[n]+'<span>'+n+'</span></button>').join('') +
'</div><p class="shareignote">' + s(STR.igNote) + '</p>' +
'<div class="shareactions">' +
'<button class="offbtn primary" data-act="share">' + s(typeof navigator.share === 'function' ? STR.sysShare : STR.share) + '</button>' +
'<button class="offbtn" data-act="download">' + s(STR.download) + '</button>' +
'<button class="offbtn" data-act="copy">' + s(STR.copyText) + '</button>' +
'</div></div>';
document.body.appendChild(modal);
const ta = modal.querySelector<HTMLTextAreaElement>('.sharetext')!;
ta.value = text;
modal.querySelector('.shareclose')!.addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
if (e.target === modal) closeModal();
});

const blob = await renderCard(d);
let file: File | null = null;
if (blob && modal) {
const url = URL.createObjectURL(blob);
const prev = modal.querySelector('.sharepreview')!;
prev.innerHTML = '';
const im = document.createElement('img');
im.src = url;
im.alt = d.title;
prev.appendChild(im);
file = new File([blob], 'eva-archive-share.png', { type: 'image/png'});
}

modal.querySelectorAll('.shareplat').forEach((b) => {
b.addEventListener('click', async () => {
const plat = b.getAttribute('data-plat');
const enc = encodeURIComponent;
const urls: Record<string, string> = {
WhatsApp: 'https://wa.me/?text=' + enc(text),
Facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + enc(d.url) + '&quote=' + enc(text),
X: 'https://twitter.com/intent/tweet?text=' + enc(text),
Threads: 'https://www.threads.net/intent/post?text=' + enc(text),
Telegram: 'https://t.me/share/url?url=' + enc(d.url) + '&text=' + enc(text),
LINE: 'https://social-plugins.line.me/lineit/share?url=' + enc(d.url) + '&text=' + enc(text),
};
if (plat === 'Instagram') {
const nav = navigator as Navigator & { canShare?: (x: { files?: File[] }) => boolean };
try {
if (file && nav.canShare?.({ files: [file] })) {
await nav.share({ title: d.title, text, files: [file] });
return;
}
} catch { return; }
await navigator.clipboard.writeText(text).catch(() => undefined);
if (blob) {
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = 'eva-archive-share.png';
a.click();
}
return;
}
if (plat && urls[plat]) window.open(urls[plat], '_blank', 'noopener,width=640,height=640');
});
});
modal.querySelector('[data-act="download"]')!.addEventListener('click', () => {
if (!blob) return;
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = 'eva-archive-share.png';
a.click();
});
modal.querySelector('[data-act="copy"]')!.addEventListener('click', async (e) => {
try {
await navigator.clipboard.writeText(text);
} catch {
ta.select();
document.execCommand('copy');
}
(e.currentTarget as HTMLElement).textContent = s(STR.copied);
});
modal.querySelector('[data-act="share"]')!.addEventListener('click', async () => {
const nav = navigator as Navigator & {
canShare?: (data: ShareData & { files?: File[]}) => boolean;
};
try {
if (file && nav.canShare?.({ files: [file]})) {
await nav.share({ title: d.title, text, url: d.url, files: [file]});
} else if (nav.share) {
await nav.share({ title: d.title, text, url: d.url});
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
['.newscard', 'news'],
['#codexgrid .cx, .detailcard .cx', 'codex'],
['#view-collab .impactcard', 'collab'],
['.impactcard', 'impact'],
['#scenegrid .scene, .detailcard .scene', 'scenes'],
['#view-people .subpanel', 'people'],
];


/* Impact-chain summary cards: split the single 起點/過程/結果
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
if (!synthHooked) { synthHooked = true; eva.onLangCallbacks.add(() => { formatSynthCards(); document.querySelectorAll('.sharebtn:not(.sharebtn-about):not(#quizshare)').forEach((b) => { b.textContent = '> ' + s(STR.share) + ' ↗'; }); document.querySelectorAll('.sharebtn-about').forEach((b) => { b.textContent = '> ' + s(STR.shareCard) + ' ↗'; }); }); }
for (const [sel, section] of TARGETS) {
document.querySelectorAll(sel).forEach((card) => {
/* Footer placement: scene cards keep the button inside their
   padded text block; codex/people text blocks scroll internally
   (max-height + overflow), so their button must sit in the card
   footer outside the scroll area. Other cards take it directly. */
const host =
section === 'scenes'
? (card.querySelector(':scope > .in') ?? card)
: card;
/* Descendant, not just direct child: the bookmark wiring moves
   the share button into a .cardactions footer, and a direct-child
   check would add a second button on the next initShare pass
   (paginated lists re-run it for each loaded batch). */
if (host.querySelector('.sharebtn')) return;
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'sharebtn';
btn.textContent = '> ' + s(STR.share) + ' ↗';
btn.setAttribute('aria-label', s(STR.shareCard));
btn.addEventListener('click', () => void openShare(extract(card, section)));
host.appendChild(btn);
});
}
if (view === 'about') {
const lead = document.querySelector('#view-about .lead');
if (lead &&!document.querySelector('.sharebtn-about')) {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'sharebtn sharebtn-about';
btn.textContent = '> ' + s(STR.shareCard) + ' ↗';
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
