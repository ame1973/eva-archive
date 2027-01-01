/**
 * Collab detail body structuring (build time only).
 *
 * Record bodies (i18n.p) are flat HTML where every heading is an
 * <h4>: top sections (聯動概要 / 內容與展開 …), stage headings
 * (one per merged stop/product) and generic sub-headings inside a
 * stage (概要 / 詳情 / 相關資訊 …) all render at one size, and the
 * whole image gallery sits after the text. On long merged cards
 * the stage boundaries are invisible and images are detached
 * from the stage they belong to (Huan, 2026-12-21).
 *
 * This module classifies headings at render time — major /
 * stage / sub — using the zh-Hant heading sequence as the
 * reference and applying the same class to the nth heading of
 * every other language (heading counts match across languages
 * except a handful of records, which fall back to per-language
 * generic-word sets). Stage headings get anchors and, on long
 * cards, a table of contents. Images are mapped to stages and
 * rendered inside the stage section; unmapped images stay in
 * the trailing gallery. Mapping evidence, strongest first:
 * an explicit `stage` field on the image, the image appearing
 * in a related news record whose date matches exactly one
 * stage, then caption-token overlap with the stage title.
 * Anything ambiguous stays unmapped rather than risk a wrong
 * placement. Simple cards (few stages/images) keep the plain
 * body + trailing gallery.
 */
import { loadRecords } from './archive-records';
import type { NewsRecord } from './news';
import { IMG_SIZES, responsiveAttrs } from './cdn-image';
import { imageSize } from './image-size';

export interface CollabBodyImage {
  src: string;
  alt: string;
  altKey: string;
  strip: number;
  /** Optional stage key: the stage heading's date prefix
   *  (YYYY-MM-DD) or its exact zh-Hant title. */
  stage?: string;
}

export interface CollabStage {
  id: string;
  /** One-based heading position, independent of the displayed title. */
  heading: number;
  date?: string;
  news?: string[];
}

export interface CollabBodyRecord {
  stages?: CollabStage[];
  id: string;
  related?: string[];
  images: CollabBodyImage[];
  i18n: { t: readonly string[]; o: readonly string[]; p: readonly string[]; [k: string]: readonly string[] };
}

type HeadingKind = 'major' | 'stage' | 'sub';

/* zh-Hant reference sets. Major = whole-card sections; sub =
   generic in-stage headings copied from news full text. */
const MAJOR_ZH = new Set([
  '聯動概要', '內容與展開', '記錄要點', '相關階段', '中國資訊', '其後階段',
]);
const SUB_ZH = new Set([
  '概要', '詳情', '相關資訊', '補充詳情', '官方詳情', '補充核實',
  '未確認事項', '規格與配件', '規格與售價', '訂購與規格',
  '規格與附屬品', '款式與規格', '主題店與條款', '餐點與周邊',
  '套裝內容', '成分與注意', '訂購條件', '商品', '中國發售',
  '連結與後續', '規格', '巡迴各站', '活動內容', '遊戲資料',
  '相關展開', '中國大陸發售', '販售店舖', '獎品詳情', '插畫集',
]);

/* Fallback generic sets for records whose heading count differs
   between languages (nth-heading alignment unsafe there). */
const MAJOR_ANY = new Set([
  ...MAJOR_ZH,
  '联动概要', '内容与展开', '记录要点', '相关阶段', '中国信息',
  'Collaboration overview', 'Contents and rollout', 'Content and rollout',
  'Content and roll-out', 'Record notes', 'Related stages', 'China update',
  'コラボ概要', '内容と展開', '記録の要点', '記録メモ', '関連ステージ',
  '関連段階', '中国情報',
  '콜라보 개요', '협업 개요', '내용과 전개', '기록 요점', '관련 단계', '중국 정보',
  'Resumen de la colaboración', 'Contenido y despliegue',
  'Contenido y desarrollo', 'Notas del registro', 'Etapas relacionadas',
  'Actualización China',
  'Aperçu de la collaboration', 'Contenu et déploiement',
  'Contenu et déroulement', 'Notes du registre', 'Étapes liées', 'Infos Chine',
]);
const SUB_ANY = new Set([
  ...SUB_ZH,
  '详情', '相关信息', '相关资讯', '补充详情', '官方详情', '补充核实',
  '未确认事项', '规格与配件', '规格与售价', '订购与规格', '规格与附属品',
  '款式与规格', '主题店与条款', '餐点与周边', '套装内容', '成分与注意',
  '订购条件',
  'Overview', 'Details', 'Related', 'Related information', 'Information',
  'Content', 'Notes', 'What was released', 'Line-up', 'Additional details',
  'Further details', 'Official details', 'Verified details',
  'Unconfirmed items', 'Specifications and price',
  'Specifications and accessories', 'Ordering conditions', 'Contents',
  'Collaboration', 'Links', 'Related stage',
  '概要', '詳細', '関連情報', '補足情報', '公式詳細', '追加詳細', '補足',
  '補足詳細', '未確認事項', '仕様と付属品', '商品', '仕様と価格',
  'ラインナップ', '記録',
  '개요', '상세', '관련 정보', '추가 정보', '공식 상세', '추가 상세',
  '미확인 사항', '사양과 가격', '사양과 부속품', '주문 조건', '구성', '기록',
  'Resumen', 'Detalles', 'Relacionado', 'Información relacionada',
  'Información', 'Contenido', 'Notas', 'Línea de productos',
  'Detalles adicionales', 'Más detalles', 'Detalles oficiales',
  'Condiciones de pedido', 'Datos sin confirmar', 'Productos',
  'Especificaciones y precio', 'Especificaciones y accesorios',
  'Colaboración', 'Enlaces', 'Etapa relacionada', 'Puntos de registro',
  'Aperçu', 'Détails', 'Liens', 'Notes', 'Contenu', 'Informations liées',
  'Informations', 'Informations associées', 'Gamme', 'Résumé',
  'Détails officiels', 'Détails supplémentaires', 'Conditions de commande',
  'Éléments non confirmés', 'Produits', 'Spécifications et prix',
  'Spécifications et accessoires', 'Collaboration', 'Étape liée', 'Lié',
  'Points de consignation', 'Notes du dossier',
]);

const TOC_LABEL = ['目錄', '目錄', '目录', 'Contents', '目次', '목차', 'Índice', 'Sommaire'];
export const OTHER_IMAGES_LABEL = [
  '其他圖片', '其他圖片', '其他图片', 'More images',
  'その他の画像', '기타 이미지', 'Más imágenes', 'Autres images',
];

function esc(x: unknown): string {
  return String(x ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function headingText(inner: string): string {
  return inner.replace(/<[^>]+>/g, '').trim();
}

interface Heading {
  kind: HeadingKind;
  text: string;
  /** Stage index (0-based) when kind === 'stage'. */
  stage: number;
}

/** Classify the zh-Hant heading sequence (reference). */
function classifyZh(html: string): Heading[] {
  const out: Heading[] = [];
  let stage = 0;
  for (const m of html.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g)) {
    const text = headingText(m[1]);
    /* Short "X與Y" headings without digits are in-stage
       sub-headings (規格與售價, 日期與連結 …), never stage
       titles; the one major of that shape is in MAJOR_ZH. */
    const kind: HeadingKind = MAJOR_ZH.has(text)
      ? 'major'
      : SUB_ZH.has(text) ||
          (text.includes('與') && text.length <= 12 && !/\d/.test(text))
        ? 'sub'
        : 'stage';
    out.push({ kind, text, stage: kind === 'stage' ? stage++ : -1 });
  }
  return out;
}

function classifyAny(text: string): HeadingKind {
  if (MAJOR_ANY.has(text)) return 'major';
  if (SUB_ANY.has(text)) return 'sub';
  return 'stage';
}

/* ---- image → stage mapping ---- */

const STOP = new Set([
  'evangelion', 'racing', 'eva', 'rt', 'the', 'and',
  '模型', '聯動', '推出', '預訂', '開始', '登場', '配色', '相關',
  '圖片', '主視', '視覺', '樣本', '實車', '多角', '角度', '包裝',
  '產品', '活動', '福音', '音戰', '戰士', '賽車', '車隊', '官方',
  '限定', '販售', '發售', '公布', '舉行', '合作', '系列', '商品',
]);

function tokens(s: string): Set<string> {
  const lower = s.toLowerCase();
  const out = new Set<string>();
  for (const t of lower.match(/[a-z0-9][a-z0-9-]{1,}/g) ?? []) out.add(t);
  for (const run of lower.match(/[぀-ヿ㐀-鿿]{2,}/g) ?? []) {
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2));
  }
  for (const t of [...out]) {
    if (STOP.has(t) || /^\d{4}(-\d{2}){0,2}$/.test(t)) out.delete(t);
  }
  return out;
}

/* Related-news image provenance: src -> publishedAt dates.
   Loaded once from data/news (build time only). */
let newsImageDates: Map<string, { dates: Set<string> }> | null = null;
function loadNewsImageDates(): Map<string, { dates: Set<string> }> {
  if (newsImageDates) return newsImageDates;
  const map = new Map<string, { dates: Set<string> }>();
  for (const n of loadRecords<NewsRecord>('news')) {
    if (!n.publishedAt) continue;
    for (const im of n.images ?? []) {
      if (!im.src) continue;
      const key = `${n.id}\0${im.src}`;
      if (!map.has(key)) map.set(key, { dates: new Set() });
      map.get(key)!.dates.add(n.publishedAt);
    }
  }
  newsImageDates = map;
  return map;
}

export interface CollabBodyPlan {
  headings: Heading[];
  stageCount: number;
  /** image index -> stage index; absent = trailing gallery. */
  imageStage: Map<number, number>;
  inline: boolean;
}

const planCache = new Map<string, CollabBodyPlan>();

export function collabBodyPlan(r: CollabBodyRecord): CollabBodyPlan {
  const cached = planCache.get(r.id);
  if (cached) return cached;
  const headings = classifyZh(r.i18n.p[0] ?? '');
  if (r.stages) {
    for (const h of headings) {
      if (h.kind === 'stage') h.kind = 'sub';
      h.stage = -1;
    }
    r.stages.forEach(({ heading }, stage) => {
      Object.assign(headings[heading - 1], { kind: 'stage', stage });
    });
  }
  const stages = headings.filter((h) => h.kind === 'stage');
  const inline = (stages.length >= 3 && r.images.length >= 6) || !!r.stages?.length;
  const imageStage = new Map<number, number>();
  if (inline) {
    const brand = new Set([...tokens(r.i18n.t[0] ?? ''), ...tokens(r.i18n.o[0] ?? '')]);
    const stageToks = stages.map((s) => {
      const t = tokens(s.text);
      for (const b of brand) t.delete(b);
      return t;
    });
    const df = new Map<string, number>();
    for (const st of stageToks) for (const t of st) df.set(t, (df.get(t) ?? 0) + 1);
    const newsDates = loadNewsImageDates();
    const relatedNews = (r.related ?? [])
      .filter((x) => x.startsWith('news:'))
      .map((x) => x.slice(5));

    r.images.forEach((im, idx) => {
      if (idx === 0) return; /* cover stays hero + trailing gallery */
      if (im.stage) {
        const explicit = r.stages?.findIndex(s => s.id === im.stage) ?? -1;
        const hit = explicit >= 0 ? explicit : stages.findIndex(
          (s) => s.text === im.stage || s.text.startsWith(im.stage!),
        );
        if (hit >= 0) imageStage.set(idx, hit);
        return;
      }
      const altToks = tokens(im.alt);
      for (const b of brand) altToks.delete(b);
      const scores = stageToks.map((st) => {
        let sc = 0;
        for (const t of altToks) if (st.has(t)) sc += 1 / (df.get(t) ?? 1);
        return sc;
      });
      const order = scores
        .map((sc, i) => [sc, i] as const)
        .sort((a, b) => b[0] - a[0]);
      /* Provenance: image in a related news record dated like
         exactly one stage. A caption that clearly names a
         different stage overrides provenance (reused images). */
      const dates = new Set<string>();
      for (const nid of relatedNews) {
        for (const d of newsDates.get(`${nid}\0${im.src}`)?.dates ?? []) {
          dates.add(d);
        }
      }
      const dateStages = stages
        .map((s, i) => [s, i] as const)
        .filter(([s]) => [...dates].some((d) => s.text.startsWith(d)))
        .map(([, i]) => i);
      if (dateStages.length === 1) {
        const ds = dateStages[0];
        const contradicted =
          order[0][1] !== ds && order[0][0] >= 1.2 && scores[ds] < order[0][0] - 0.5;
        if (!contradicted) {
          imageStage.set(idx, ds);
          return;
        }
      }
      if (order.length && order[0][0] >= 0.9 && order[0][0] >= (order[1]?.[0] ?? 0) + 0.45) {
        imageStage.set(idx, order[0][1]);
      }
    });
    /* Sandwich fill: a generic-caption image between two images
       of the same stage belongs to that stage. */
    for (let idx = 1; idx < r.images.length; idx++) {
      if (imageStage.has(idx)) continue;
      let prev = -1;
      let next = -1;
      for (let j = idx - 1; j >= 1; j--) if (imageStage.has(j)) { prev = imageStage.get(j)!; break; }
      for (let j = idx + 1; j < r.images.length; j++) if (imageStage.has(j)) { next = imageStage.get(j)!; break; }
      if (prev >= 0 && prev === next) imageStage.set(idx, prev);
    }
  }
  const plan: CollabBodyPlan = {
    headings,
    stageCount: stages.length,
    imageStage,
    inline,
  };
  planCache.set(r.id, plan);
  return plan;
}

/** Images that stay in the trailing gallery, in record order. */
export function collabTrailingImages(r: CollabBodyRecord): CollabBodyImage[] {
  const plan = collabBodyPlan(r);
  if (!plan.inline) return r.images;
  return r.images.filter((_, i) => !plan.imageStage.has(i));
}

function figureHtml(r: CollabBodyRecord, im: CollabBodyImage, langIdx: number): string {
  const dim = imageSize(im.src);
  const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
  const alt = r.i18n[im.altKey]?.[langIdx] || im.alt;
  return `<figure><span><img ${responsiveAttrs(im.src, IMG_SIZES.detailGrid, dim?.[0])}${dimAttrs} alt="${esc(alt)}" loading="lazy"></span><figcaption>${esc(alt)}</figcaption></figure>`;
}

/**
 * Render one language's body with heading hierarchy, optional
 * TOC and inline stage galleries. `langIdx` is the dictionary
 * index (0 zh-Hant … 7 fr; 1 yue placeholder mirrors zh-Hant).
 */
export function structureCollabBody(
  r: CollabBodyRecord,
  langIdx: number,
): string {
  const html = r.i18n.p[langIdx] || r.i18n.p[0] || '';
  const plan = collabBodyPlan(r);
  const parts = html.split(/(<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>)/g);
  const headingCount = parts.filter((p) => /^<h[1-6][\s>]/.test(p)).length;
  const aligned = headingCount === plan.headings.length;

  /* Stage galleries grouped for insertion. */
  const stageFigs = new Map<number, string[]>();
  if (plan.inline) {
    r.images.forEach((im, idx) => {
      const st = plan.imageStage.get(idx);
      if (st === undefined) return;
      if (!stageFigs.has(st)) stageFigs.set(st, []);
      stageFigs.get(st)!.push(figureHtml(r, im, langIdx));
    });
  }

  const tocEntries: { stage: number; text: string }[] = [];
  let out = '';
  let hIdx = 0;
  let stageCounter = 0;
  let openSection = false;
  let hasMajor = false;
  /* Gallery insertion waits for the stage's first paragraph so
     the lead text stays tight under its heading. */
  let pendingGallery = '';

  const flushGallery = () => {
    if (pendingGallery) {
      out += pendingGallery;
      pendingGallery = '';
    }
  };

  for (const part of parts) {
    const hm = part.match(/^<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>$/);
    if (!hm) {
      if (pendingGallery && /<\/p>/.test(part)) {
        const cut = part.indexOf('</p>') + 4;
        out += part.slice(0, cut);
        flushGallery();
        out += part.slice(cut);
      } else {
        out += part;
      }
      continue;
    }
    const text = headingText(hm[1]);
    let kind: HeadingKind;
    let stage = -1;
    if (aligned) {
      kind = plan.headings[hIdx].kind;
      stage = plan.headings[hIdx].stage;
    } else {
      kind = classifyAny(text);
      if (kind === 'stage') stage = stageCounter;
    }
    hIdx++;
    flushGallery();
    if (kind === 'stage') {
      if (openSection) out += '</section>';
      stageCounter++;
      tocEntries.push({ stage, text });
      const dateM = text.match(/^(\d{4}-\d{2}-\d{2})\s*[｜|]?\s*/);
      const canonical = aligned ? plan.headings[hIdx - 1].text : text;
      const metadata = aligned ? r.stages?.[stage] : undefined;
      const identity = metadata ? ' data-stage="' + esc(metadata.id) + '"' : '';
      const links = metadata?.news?.length ? ' data-news="' + esc(metadata.news.join(' ')) + '"' : '';
      const date = metadata?.date ?? canonical.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? dateM?.[1];
      const dateAttr = date ? ' data-date="' + date + '"' : '';
      const inner = dateM
        ? `<span class="cb-date">${esc(dateM[1])}</span>${esc(text.slice(dateM[0].length))}`
        : esc(text);
      const level = hasMajor ? 3 : 2;
      out += `<section class="cb-sec"><h${level} class="cb-stage" id="stage-${stage + 1}"${dateAttr}${identity}${links}>${inner}</h${level}>`;
      openSection = true;
      const figs = stageFigs.get(stage);
      if (figs?.length) {
        pendingGallery = `<div class="newsgallery stagegal">${figs.join('')}</div>`;
      }
    } else if (kind === 'major') {
      if (openSection) {
        out += '</section>';
        openSection = false;
      }
      hasMajor = true;
      out += `<h2 class="cb-major">${esc(text)}</h2>`;
    } else {
      const level = 2 + Number(hasMajor) + Number(openSection);
      out += `<h${level} class="cb-sub">${esc(text)}</h${level}>`;
    }
  }
  flushGallery();
  if (openSection) out += '</section>';

  if (plan.stageCount >= 8 && tocEntries.length >= 8) {
    const items = tocEntries
      .map((e) => `<li><a href="#stage-${e.stage + 1}">${esc(e.text)}</a></li>`)
      .join('');
    out =
      `<nav class="collabtoc" aria-label="${esc(TOC_LABEL[langIdx] ?? TOC_LABEL[0])}">` +
      `<p class="collabtoc-h">${esc(TOC_LABEL[langIdx] ?? TOC_LABEL[0])}</p><ol>${items}</ol></nav>` +
      out;
  }
  return out;
}
