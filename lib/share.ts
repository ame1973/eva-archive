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
if (section === 'news' && newsId) return `/news/${newsId}/`;
if (section === 'codex' && card.id.startsWith('cx-'))
return `/codex/${card.id.slice(3)}/`;
const keyed = card.querySelector('[data-i18n]');
const key = keyed?.getAttribute('data-i18n') ?? '';
if (section === 'impact') {
const m = key.match(/^im\.([a-z]+\d+)\.t$/);
if (m) return `/impact/${m[1]}/`;
}
if (section === 'scenes') {
const m = card.innerHTML.match(/data-i18n="(sc\d+)\.src"/);
if (m) return `/scenes/${m[1]}/`;
}
if (section === 'people' && card.id.startsWith('p-'))
return `/people/${card.id.slice(2)}/`;
return `/${section}/`;
}

function extract(card: Element, section: string): ShareData {
const title =
clean(card.querySelector('h3')) ||
clean(card.querySelector('h2')) ||
'EVA ARCHIVE';
const paras = Array.from(card.querySelectorAll('p'))
.map((p) => clean(p))
.filter((x) => x.length > 20 &&!x.startsWith(title));
const excerpt = (paras.sort((a, b) => b.length - a.length)[0] || '').slice(0, 220);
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
url: SITE_URL + detailPath(card, section),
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

function wrap(
ctx: CanvasRenderingContext2D,
text: string,
maxWidth: number,
maxLines: number,
): string[] {
const lines: string[] = [];
let line = '';
for (const ch of text) {
if (ctx.measureText(line + ch).width > maxWidth && line) {
lines.push(line);
line = ch.trimStart();
if (lines.length === maxLines) break;
} else {
line += ch;
}
}
if (lines.length < maxLines && line) lines.push(line);
if (lines.length === maxLines) {
lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, '…');
}
return lines;
}

async function renderCard(d: ShareData): Promise<Blob | null> {
const W = 1080;
const contentImg = d.image? await loadImage(d.image): null;
/* No content image: shorter card, no empty image space. */
const H = contentImg? 1350: 920;
const cv = document.createElement('canvas');
cv.width = W;
cv.height = H;
const ctx = cv.getContext('2d');
if (!ctx) return null;
const font = (w: number, px: number) =>
`${w} ${px}px "Noto Sans TC","Noto Sans JP","Noto Sans KR",system-ui,sans-serif`;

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
const logo = await loadImage('/assets/images/logo.png');
if (logo) ctx.drawImage(logo, 64, 64, 120, 120);
ctx.fillStyle = '#ffffff';
ctx.font = font(700, 54);
ctx.fillText('EVA ARCHIVE', 216, 122);
ctx.fillStyle = '#9be15d';
ctx.font = font(500, 34);
ctx.fillText(SITE_HOST, 216, 172);

/* content image */
let y = 224;
const img = contentImg;
if (img) {
const ih = 500;
const scale = Math.max(W / img.width, ih / img.height);
const dw = img.width * scale;
const dh = img.height * scale;
ctx.save();
ctx.beginPath();
ctx.rect(0, y, W, ih);
ctx.clip();
ctx.drawImage(img, (W - dw) / 2, y + (ih - dh) / 2, dw, dh);
ctx.restore();
y += ih + 48;
} else {
y += 24;
}


/* dialogue quote: same title-card div as the original scene card
   (black block, white serif 900 centred, translation in orange) */
if (d.quote) {
const serif = (px: number) =>
`900 ${px}px "Noto Serif TC","Noto Serif JP","Noto Serif KR","Songti TC","Hiragino Mincho ProN",serif`;
const parts = d.quote.split('\n').filter(Boolean);
ctx.font = serif(62);
const jpLines = parts[0] ? wrap(ctx, parts[0], W - 224, 3) : [];
ctx.font = font(700, 40);
const zhLines = parts[1] ? wrap(ctx, parts[1], W - 224, 2) : [];
const boxH =
48 + jpLines.length * 84 + (zhLines.length ? 18 + zhLines.length * 56 : 0) + 40;
ctx.fillStyle = '#000000';
ctx.fillRect(64, y, W - 128, boxH);
ctx.strokeStyle = '#221f19';
ctx.lineWidth = 2;
ctx.strokeRect(64, y, W - 128, boxH);
ctx.textAlign = 'center';
let qy = y + 48;
ctx.fillStyle = '#ffffff';
ctx.font = serif(62);
for (const line of jpLines) {
qy += 62;
ctx.fillText(line, W / 2, qy);
qy += 22;
}
if (zhLines.length) {
qy += 18;
ctx.fillStyle = '#ff7b00';
ctx.font = font(700, 40);
for (const line of zhLines) {
qy += 40;
ctx.fillText(line, W / 2, qy);
qy += 16;
}
}
ctx.textAlign = 'left';
y += boxH + 40;
}

/* title */
ctx.fillStyle = '#ffffff';
ctx.font = font(700, 58);
for (const line of wrap(ctx, d.title, W - 128, 3)) {
ctx.fillText(line, 64, y);
y += 74;
}
y += 10;

/* excerpt */
ctx.fillStyle = '#c9c9d4';
ctx.font = font(400, 38);
for (const line of wrap(ctx, d.excerpt, W - 128, img? 4: 7)) {
if (y > H - 210) break;
ctx.fillText(line, 64, y);
y += 54;
}

/* footer */
ctx.fillStyle = '#e60012';
ctx.fillRect(64, H - 176, W - 128, 4);
ctx.fillStyle = '#ffffff';
ctx.font = font(700, 40);
ctx.fillText(SITE_HOST, 64, H - 116);
ctx.fillStyle = '#9a9aa8';
ctx.font = font(400, 30);
ctx.fillText('EVA ARCHIVE', 64, H - 66);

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
['#codexgrid .cx', 'codex'],
['.impactcard', 'impact'],
['#scenegrid .scene', 'scenes'],
['#view-people .subpanel', 'people'],
];

export function initShare(view: string): void {
for (const [sel, section] of TARGETS) {
document.querySelectorAll(sel).forEach((card) => {
if (card.querySelector(':scope > .sharebtn')) return;
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'sharebtn';
btn.textContent = '> ' + s(STR.share) + ' ↗';
btn.setAttribute('aria-label', s(STR.shareCard));
btn.addEventListener('click', () => void openShare(extract(card, section)));
card.appendChild(btn);
});
}
if (view === 'about') {
const lead = document.querySelector('#view-about .lead');
if (lead &&!document.querySelector('.sharebtn-about')) {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'offbtn primary sharebtn-about';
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
url: SITE_URL + '/about/',
});
});
lead.after(btn);
}
}
}
