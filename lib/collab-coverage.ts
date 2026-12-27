import news, { type NewsRecord } from './news';
import type { CollabRecord } from './collab';
import { collabBodyPlan } from './collab-body';
import { stripTags, escAttr } from './details/text';
import { slugFor } from './slugs';

const labels = [
  '公告全文與細節', '公告全文與細節', '公告全文与细节', 'Announcement details',
  '発表内容の詳細', '발표 세부 정보', 'Detalles del anuncio', 'Détails de l’annonce',
];

// Headings differ between the two templates. Only consolidate when
// all paragraphs in this language have an exact, unambiguous match.
function paragraphs(html: string): string {
  return Array.from(html.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs), ([, text]) =>
    stripTags(text).replace(/\s+/g, ''),
  ).join('');
}

const announcements = new Map<number, Map<string, NewsRecord | null>>();

function announcementFor(body: string, index: number): NewsRecord | null {
  let byText = announcements.get(index);
  if (!byText) {
    byText = new Map();
    for (const item of news) {
      const key = paragraphs(item.i18n.full[index] ?? '');
      if (key) byText.set(key, byText.has(key) ? null : item);
    }
    announcements.set(index, byText);
  }
  return byText.get(paragraphs(body)) ?? null;
}

export function coverageSummary(record: CollabRecord, index: number): string | null {
  const body = record.i18n.p[index];
  if (!body || collabBodyPlan(record).inline) return null;
  if (body.replace(/<h[1-6]\b[^>]*>.*?<\/h[1-6]>|<p\b[^>]*>.*?<\/p>/gs, '').trim()) return null;
  const match = announcementFor(body, index);
  if (!match || !record.i18n.s[index]) return null;
  // Preserve extra tables, lists, source links and multi-stage histories.
  if (/<(?:table|li|figure|img|section|ol|ul)\b/i.test(body)) return null;
  for (const [href] of body.matchAll(/href="[^"]+"/g)) {
    if (!match.i18n.full[index].includes(href)) return null;
  }
  const path = `/news/${slugFor('news', match.id)}/`;
  const heading = escAttr(stripTags(match.i18n.t[index]));
  return `<p>${record.i18n.s[index]}</p><p class="chips"><a href="${path}">${labels[index]} · ${heading} ›</a></p>`;
}
