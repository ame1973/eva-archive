/**
 * News <-> collab cross-link cards (Huan, 2026-12-31).
 *
 * A news record and its collab card link to each other through the
 * manual `related` field. Those pairs used to surface only as plain
 * rows in the page-bottom related list, mixed with same-section
 * neighbours. They now render as a distinct jump card:
 *
 * - news detail: after the body, before the gallery — a
 *   「關聯聯動」 card per related collab record;
 * - collab detail: a 「關聯消息」 card at the end of the timeline
 *   stage the news belongs to (stage body + stage images, before
 *   the next stage heading), matched by the news publishedAt
 *   equalling exactly one stage heading's date prefix — the same
 *   provenance evidence stage images use (lib/collab-body.ts).
 *   News that match no stage, or several stages share the date,
 *   collect at the end of the body, before the trailing gallery /
 *   source buttons, so no card is ever lost. Cards without a
 *   timeline render them after the body.
 *
 * Either direction in `related` is enough: the reverse card is
 * generated automatically and duplicates collapse. Unknown targets
 * are skipped. Cards extracted here are excluded from the
 * page-bottom related list (lib/details/related.ts) so a pair is
 * never listed twice; same-section manual links and the neighbour
 * fill stay as they were.
 *
 * Insertion runs on the localised page HTML (detailPageHtml),
 * because collab stage sections only exist after the body
 * dictionary string is structured during localisation.
 */
import { thumbAttrs, thumbUrl } from '../cdn-image';
import { imageSize } from '../image-size';
import { eventPeriodLocalized } from '../dates';
import { localizedPath, pickLang, type Lang } from '../locale';
import { detailItems, getDetail, type DetailItem } from './registry';
import { escAttr, stripTags } from './text';

/* Eight-slot dictionary order (zh-Hant, yue placeholder mirroring
   zh-Hant, zh-Hans, en, ja, ko, es, fr), same as SIDE_LABELS. */
export const CROSSLINK_LABELS = {
  toCollab: [
    '關聯聯動', '關聯聯動', '关联联动', 'Related collaboration',
    '関連コラボ', '관련 콜라보', 'Colaboración relacionada',
    'Collaboration associée',
  ],
  toNews: [
    '關聯消息', '關聯消息', '关联消息', 'Related news',
    '関連ニュース', '관련 소식', 'Noticia relacionada',
    'Actualité associée',
  ],
  collabRecord: [
    '聯動記錄', '聯動記錄', '联动记录', 'Collaboration record',
    'コラボ記録', '콜라보 기록', 'Registro de colaboración',
    'Fiche collaboration',
  ],
  newsRecord: [
    '消息', '消息', '消息', 'News',
    'ニュース', '소식', 'Noticia', 'Actualité',
  ],
} as const;

const otherSection = (item: DetailItem): 'news' | 'collab' | null =>
  item.section === 'news' ? 'collab' : item.section === 'collab' ? 'news' : null;

/* Reverse index over manual related entries, built once:
   "section:id" of the target -> items that link to it. */
let reverseIndex: Map<string, DetailItem[]> | null = null;
function reverseLinks(): Map<string, DetailItem[]> {
  if (reverseIndex) return reverseIndex;
  reverseIndex = new Map();
  for (const section of ['news', 'collab'] as const) {
    for (const item of detailItems(section)) {
      for (const entry of item.related ?? []) {
        if (!entry.includes(':')) continue;
        const list = reverseIndex.get(entry) ?? [];
        list.push(item);
        reverseIndex.set(entry, list);
      }
    }
  }
  return reverseIndex;
}

/** Manual news<->collab cross-link targets for a detail item,
 *  from its own related entries plus reverse entries written on
 *  the other side, deduplicated, unknown targets skipped. */
export function crossTargets(item: DetailItem): DetailItem[] {
  const want = otherSection(item);
  if (!want) return [];
  const picked: DetailItem[] = [];
  const seen = new Set<string>([`${item.section}:${item.id}`]);
  const add = (target: DetailItem | null) => {
    if (!target || target.section !== want) return;
    const key = `${target.section}:${target.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    picked.push(target);
  };
  for (const entry of item.related ?? []) {
    if (!entry.startsWith(`${want}:`)) continue;
    add(getDetail(want, entry.slice(want.length + 1)));
  }
  for (const source of reverseLinks().get(`${item.section}:${item.id}`) ?? []) {
    add(source);
  }
  return picked;
}

function cardHtml(target: DetailItem, lang: Lang): string {
  const toCollab = target.section === 'collab';
  const label = pickLang(
    toCollab ? CROSSLINK_LABELS.toCollab : CROSSLINK_LABELS.toNews,
    lang,
  );
  const title = stripTags(pickLang(target.titles, lang)) || target.id;
  const kind = pickLang(
    toCollab ? CROSSLINK_LABELS.collabRecord : CROSSLINK_LABELS.newsRecord,
    lang,
  );
  const when = toCollab
    ? target.eventPeriod
      ? pickLang(eventPeriodLocalized(target.eventPeriod), lang)
      : target.publishedAt ?? ''
    : target.publishedAt ?? '';
  const meta = when ? `${kind} · ${when}` : kind;
  const img = target.image
    ? target.image.startsWith('assets/')
      ? '/' + target.image
      : target.image
    : null;
  const dim = img ? imageSize(img) : null;
  const dimAttrs = dim ? ` width="${dim[0]}" height="${dim[1]}"` : '';
  const thumb = img
    ? `<span class="xlinkthumb" style="--img:url('${escAttr(thumbUrl(img))}')"><img ${thumbAttrs(img)}${dimAttrs} alt="" loading="lazy" decoding="async"></span>`
    : '';
  return (
    `<a class="xlink" href="${escAttr(localizedPath(target.path, lang))}">` +
    thumb +
    `<span class="xlinkmain"><span class="tag xlinktag">${escAttr(label)}</span>` +
    `<span class="xlinktitle">${escAttr(title)}</span>` +
    `<span class="xlinkmeta">${escAttr(meta)}</span></span>` +
    `<span class="xlinkarrow" aria-hidden="true">›</span></a>`
  );
}

function cardsHtml(targets: DetailItem[], lang: Lang): string {
  if (!targets.length) return '';
  return `<div class="xlinks">${targets.map((t) => cardHtml(t, lang)).join('')}</div>`;
}

/* Insert before the first of the given markers, else before the
   article close, else append. */
function insertBefore(html: string, block: string, markers: string[]): string {
  for (const marker of markers) {
    const at = html.indexOf(marker);
    if (at >= 0) return html.slice(0, at) + block + html.slice(at);
  }
  const close = html.lastIndexOf('</article>');
  if (close >= 0) return html.slice(0, close) + block + html.slice(close);
  return html + block;
}

/** Stage sections in localised collab HTML: each
 *  `<section class="cb-sec">` with its heading date (cb-date). */
interface StageSpan {
  news: string[];
  date: string | null;
  /** Offset of the section's closing </section>. */
  closeAt: number;
}
function stageSpans(html: string): StageSpan[] {
  const spans: StageSpan[] = [];
  const re = /<section class="cb-sec">|<\/section>/g;
  let depth = 0;
  let start = -1;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    if (match[0].startsWith('<section')) {
      if (depth === 0) start = match.index;
      depth++;
    } else if (depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        const inner = html.slice(start, match.index);
        const date = inner.match(
          /class="cb-stage"[^>]* data-date="(\d{4}-\d{2}-\d{2})"/,
        )?.[1];
        const news = inner.match(/class="cb-stage"[^>]* data-news="([^"]+)"/)?.[1].split(' ') ?? [];
        spans.push({ news, date: date ?? null, closeAt: match.index });
        start = -1;
      }
    }
  }
  return spans;
}

/** Insert the cross-link cards into a localised detail page. */
export function insertCrosslinks(
  item: DetailItem,
  html: string,
  lang: Lang,
): string {
  const targets = crossTargets(item);
  if (!targets.length) return html;
  if (item.section === 'news') {
    return insertBefore(html, cardsHtml(targets, lang), [
      '<div class="newsgallery">',
      '<div class="offlinks">',
    ]);
  }
  /* Collab: stage-end placement by unique date match. */
  const spans = stageSpans(html);
  const byStage = new Map<number, DetailItem[]>();
  const fallback: DetailItem[] = [];
  for (const target of targets) {
    const date = target.publishedAt;
    const explicit = spans.findIndex(span => span.news.includes(target.id));
    const hits = explicit >= 0 ? [explicit] :
      date && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? spans
            .map((span, i) => (span.date === date ? i : -1))
            .filter((i) => i >= 0)
        : [];
    if (hits.length === 1) {
      const list = byStage.get(hits[0]) ?? [];
      list.push(target);
      byStage.set(hits[0], list);
    } else {
      fallback.push(target);
    }
  }
  /* Insert from the last stage backwards so offsets stay valid. */
  let out = html;
  for (const stage of [...byStage.keys()].sort((a, b) => b - a)) {
    const at = spans[stage].closeAt;
    out = out.slice(0, at) + cardsHtml(byStage.get(stage)!, lang) + out.slice(at);
  }
  if (fallback.length) {
    out = insertBefore(out, cardsHtml(fallback, lang), [
      '<h2 class="cb-major otherimgs">',
      '<div class="newsgallery">',
      '<div class="offlinks">',
    ]);
  }
  return out;
}
