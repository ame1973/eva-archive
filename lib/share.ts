import { SITE_URL } from './config';
import { eva } from './eva';
import { langIndex } from './i18n';
import { localizedPath } from './locale';
import { EXT_ARROW_SVG } from './icons';
import { clean, extract, shareText, type ShareData } from './share/data';
import { renderCard } from './share/canvas';

export type { ShareData } from './share/data';

/* [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr] */
const STR = {
  share: ['分享', '分享', '分享', 'Share', '共有', '공유', 'Compartir', 'Partager'],
  sysShare: [
    '系統分享（附圖）',
    '系統分享（附圖）',
    '系统分享（附图）',
    'System share (with image)',
    'システム共有（画像付き）',
    '시스템 공유(이미지 포함)',
    'Compartir del sistema (con imagen)',
    'Partage système (avec image)',
  ],
  shareCard: [
    '分享圖文',
    '分享圖文',
    '分享图文',
    'Share image & text',
    '画像とテキストを共有',
    '이미지와 텍스트 공유',
    'Compartir imagen y texto',
    'Partager image et texte',
  ],
  download: [
    '下載圖片',
    '下載圖片',
    '下载图片',
    'Download image',
    '画像を保存',
    '이미지 다운로드',
    'Descargar imagen',
    "Télécharger l'image",
  ],
  copyText: [
    '複製文案',
    '複製文案',
    '复制文案',
    'Copy text',
    'テキストをコピー',
    '텍스트 복사',
    'Copiar texto',
    'Copier le texte',
  ],
  copied: ['已複製', '已複製', '已复制', 'Copied', 'コピーしました', '복사됨', 'Copiado', 'Copié'],
  close: ['關閉', '關閉', '关闭', 'Close', '閉じる', '닫기', 'Cerrar', 'Fermer'],
  generating: [
    '生成圖片中…',
    '生成緊圖片…',
    '生成图片中…',
    'Generating image…',
    '画像を生成中…',
    '이미지 생성 중…',
    'Generando imagen…',
    "Génération de l'image…",
  ],
  unavailable: [
    '圖片產生失敗，請重試。',
    '圖片產生失敗，請重試。',
    '图片生成失败，请重试。',
    'Could not create the image. Please try again.',
    '画像の生成に失敗しました。もう一度お試しください。',
    '이미지를 만들 수 없습니다. 다시 시도해 주세요.',
    'No se pudo crear la imagen. Vuelve a intentarlo.',
    'Impossible de créer l’image. Réessayez.',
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

/* Platform brand icons (inline SVG, currentColor). */
const ICONS: Record<string, string> = {
  Instagram:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9 0 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3 0-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9 0-1.3-.1-1.6-.1-4.8s0-3.6.1-4.8C2.4 4 4 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2Zm0 3.6a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4Zm0 10.2a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.4-11.8a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9Z"/></svg>',
};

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
  const image = renderCard(data)
    .catch(() => null)
    .then((blob) => {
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
    '<button class="shareclose" aria-label="' +
    s(STR.close) +
    '">×</button>' +
    '<div class="sharepreview"><p class="sharegen">' +
    s(STR.generating) +
    '</p></div>' +
    '<textarea class="sharetext" readonly rows="6"></textarea>' +
    /* Only Instagram needs special handling (no web share link);
   every other platform goes through the system share sheet
   instead of a wall of platform buttons. */
    '<div class="shareplatforms"><button class="shareplat" data-plat="Instagram">' +
    ICONS.Instagram +
    '<span>Instagram</span></button></div>' +
    '<p class="shareignote">' +
    s(STR.igNote) +
    '</p>' +
    '<div class="shareactions">' +
    '<button class="offbtn primary" data-act="share">' +
    s(typeof navigator.share === 'function' ? STR.sysShare : STR.share) +
    '</button>' +
    '<button class="offbtn" data-act="download">' +
    s(STR.download) +
    '</button>' +
    '<button class="offbtn" data-act="copy">' +
    s(STR.copyText) +
    '</button>' +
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
    file = new File([blob], filename, { type: 'image/png' });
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
    } catch {
      return;
    }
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
      canShare?: (data: ShareData & { files?: File[] }) => boolean;
    };
    try {
      if (file && nav.canShare?.({ files: [file] })) {
        await nav.share({
          title: d.title,
          text: text.replace(d.url, '').trimEnd(),
          url: d.url,
          files: [file],
        });
      } else if (nav.share) {
        await nav.share({ title: d.title, text: text.replace(d.url, '').trimEnd(), url: d.url });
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
    span.innerHTML = [1, 3, 5]
      .map(
        (i) =>
          '<span class="synseg"><span class="synlabel">' +
          parts[i].trim() +
          '</span><span class="syntext">' +
          parts[i + 1].trim() +
          '</span></span>',
      )
      .join('');
  });
}

export function initShare(view: string): void {
  formatSynthCards();
  if (!synthHooked) {
    synthHooked = true;
    eva.onLangCallbacks.add(() => {
      formatSynthCards();
      document
        .querySelectorAll('.sharebtn:not(.sharebtn-about):not(#quizshare)')
        .forEach((b) => setShareLabel(b, s(STR.share)));
      document
        .querySelectorAll('.sharebtn-about')
        .forEach((b) => setShareLabel(b, s(STR.shareCard)));
    });
  }
  for (const [sel, section] of TARGETS) {
    document.querySelectorAll(sel).forEach((card) => {
      /* Keep the subpanel as the share data source on profile pages. */
      const host =
        section === 'people' && card.closest('.detailcard')
          ? (card.querySelector('.person .in') ?? card)
          : section === 'scenes'
            ? (card.querySelector(':scope > .in') ?? card)
            : card;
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
    if (lead && !document.querySelector('.sharebtn-about')) {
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
            root.querySelector('.gallery img')?.getAttribute('src') || '/assets/images/logo.png',
          url: SITE_URL + localizedPath('/about/', eva.lang),
        });
      });
      lead.after(btn);
    }
  }
}
