/**
* Share feature: per-card share buttons that generate a branded
* image card (canvas, 1080x1350) plus promotional copy, both carrying
* the site identity (EVA Archive / EVA 整理站, eva.huanxiang.io, A1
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
siteName: [
'EVA 整理站', 'EVA 整理站', 'EVA 整理站', 'EVA Archive',
'EVA 整理站', 'EVA 아카이브', 'EVA Archive', 'EVA Archive',
],
tagline: [
'非官方 EVA 資訊站：劇情、人物、圖鑑、名場面與最新消息',
'非官方 EVA 資訊站：劇情、人物、圖鑑、名場面同最新消息',
'非官方 EVA 资讯站：剧情、人物、图鉴、名场面与最新消息',
'Unofficial EVA information site: story, characters, atlas, iconic scenes and latest news',
'非公式EVA情報サイト：物語・人物・図鑑・名場面・最新情報',
'비공식 EVA 정보 사이트: 스토리, 인물, 도감, 명장면, 최신 소식',
'Sitio no oficial de información de EVA: historia, personajes, atlas, escenas icónicas y noticias',
"Site d'information EVA non officiel: histoire, personnages, atlas, scènes cultes et actualités",
],
via: [
'來自', '來自', '来自', 'From', '出典', '출처', 'Desde', 'Depuis',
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
section: {
news: ['最新消息', '最新消息', '最新消息', 'Latest news', '最新情報', '최신 소식', 'Noticias', 'Actualités'],
codex: ['圖鑑', '圖鑑', '图鉴', 'Atlas', '図鑑', '도감', 'Atlas', 'Atlas'],
impact: ['EVA 的影響', 'EVA 嘅影響', 'EVA 的影响', "EVA's impact", 'EVAの影響', 'EVA의 영향', 'El impacto de EVA', "L'impact d'EVA"],
scenes: ['名場面', '名場面', '名场面', 'Iconic scenes', '名場面', '명장면', 'Escenas icónicas', 'Scènes cultes'],
about: ['關於本站', '關於本站', '关于本站', 'About this site', 'このサイトについて', '사이트 소개', 'Acerca de este sitio', 'À propos'],
} as Record<string, string[]>,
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
}

function clean(el: Element | null): string {
return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function extract(card: Element, section: string): ShareData {
const title =
clean(card.querySelector('h3')) ||
clean(card.querySelector('h2')) ||
s(STR.siteName);
const paras = Array.from(card.querySelectorAll('p'))
.map((p) => clean(p))
.filter((x) => x.length > 20 &&!x.startsWith(title));
const excerpt = (paras.sort((a, b) => b.length - a.length)[0] || '').slice(0, 220);
const img = card.querySelector('img');
const id = card.id || card.getAttribute('data-news-id') || '';
const path = location.pathname.replace(/\/\d+\/$/, '/');
return {
section,
title,
excerpt,
image: img? img.getAttribute('src'): null,
url: SITE_URL + path + (id? '#' + id: ''),
};
}

function shareText(d: ShareData): string {
return [
`${d.title}`,
d.excerpt,
`${s(STR.via)} ${s(STR.siteName)}（${s(STR.tagline)}）`,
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
const H = 1350;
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
ctx.fillText(s(STR.siteName) + ' EVA ARCHIVE', 216, 122);
ctx.fillStyle = '#9be15d';
ctx.font = font(500, 34);
ctx.fillText(SITE_HOST, 216, 172);

/* content image */
let y = 224;
const img = d.image? await loadImage(d.image): null;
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

/* section label */
ctx.fillStyle = '#f5821f';
ctx.font = font(700, 36);
ctx.fillText('> ' + s(STR.section[d.section] || STR.siteName), 64, y);
y += 66;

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
for (const line of wrap(ctx, d.excerpt, W - 128, 4)) {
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
const tag = wrap(ctx, s(STR.tagline), W - 128, 1)[0] || '';
ctx.fillText(tag, 64, H - 66);

return new Promise((resolve) => cv.toBlob(resolve, 'image/png'));
}

/* ---------------- modal ---------------- */

let modal: HTMLElement | null = null;

function closeModal(): void {
modal?.remove();
modal = null;
}

async function openShare(d: ShareData): Promise<void> {
closeModal();
const text = shareText(d);
modal = document.createElement('div');
modal.className = 'sharemodal';
modal.setAttribute('role', 'dialog');
modal.setAttribute('aria-label', s(STR.shareCard));
modal.innerHTML =
'<div class="sharebox">' +
'<button class="shareclose" aria-label="' + s(STR.close) + '">×</button>' +
'<div class="sharepreview"><p class="sharegen">' + s(STR.generating) + '</p></div>' +
'<textarea class="sharetext" readonly rows="6"></textarea>' +
'<div class="shareplatforms">' +
['WhatsApp','Facebook','X','Threads','Telegram','LINE','Instagram'].map((n)=>'<button class="shareplat" data-plat="'+n+'">'+n+'</button>').join('') +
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
];

export function initShare(view: string): void {
for (const [sel, section] of TARGETS) {
document.querySelectorAll(sel).forEach((card) => {
if (card.querySelector(':scope > .sharebtn')) return;
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'sharebtn';
btn.textContent = '↗ ' + s(STR.share);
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
btn.textContent = '↗ ' + s(STR.shareCard);
btn.addEventListener('click', () => {
const root = document.querySelector('#view-about')!;
void openShare({
section: 'about',
title: s(STR.siteName) + ' EVA ARCHIVE',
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
