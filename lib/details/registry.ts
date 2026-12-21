import { archiveLinks } from '../archive-links';

import news, {
  newsCardHtml,
  type EventStatus,
  type EventVenue,
  type NewsRecord,
} from '../news';

import collab, { collabCardHtml } from '../collab';
import { impactDateMeta } from '../impact';
import { cardHtml, cardKey, cardsFor, titleKey, type CardView } from '../cards';
import { musicDetails } from '../music';
import { slugFor } from '../slugs';
import { publishedAtOf, type EventPeriod } from '../dates';
import { EDGES } from '../relationships';

import type { DetailSection } from '../config';
import { DATA_LANGS } from '../locale';
import { dictText } from '../localize';
import { stripTags } from './text';

export interface DetailItem {
  section: DetailSection;
  id: string;
  slug: string;
  path: string;
  /** Eight-language title / description (dictionary order). */
  titles: string[];
  descs: string[];
  qualifiers?: string[];
  image: string | null;
  /** Earliest source date; card/RSS/sitemap/published_time date.
   *  The event period is separate and never used here. */
  publishedAt?: string;
  /** Last substantive content update (YYYY-MM-DD) from the source
   *  record, when recorded; sitemap lastmod is the later of this
   *  and publishedAt. */
  updatedAt?: string;
  /** Date this page was first published on this site
   *  (YYYY-MM-DD), stamped at creation for new records. Only a
   *  fallback for Article/WebPage datePublished when the record
   *  has no source publishedAt. */
  addedAt?: string;
  eventPeriod?: EventPeriod | null;
  /** News only: single-venue physical public event venue. Its
   *  presence (complete) is what allows an Event node. */
  eventVenue?: EventVenue | null;
  organizer?: { name: string; url?: string } | null;
  eventStatus?: EventStatus | null;
  /** Cross-links to related records ("section:id" or same-section id):
   *  different sessions/regions/phases are separate records linked
   *  to each other, never merged into one card. */
  related?: string[];
  /** Auto-related grouping key (news/collab category, codex kind,
   *  scene arc) and organisation (collab), for filling the
   *  related-links block when manual cross-links are absent. */
  archived?: boolean;
  group?: string;
  org?: string;
  regions?: string[];
  html: string;
}

function newsItem(r: NewsRecord): DetailItem {
  return {
    section: 'news',
    id: r.id,
    slug: slugFor('news', r.id),
    path: `/news/${slugFor('news', r.id)}/`,
    titles: [...r.i18n.t],
    descs: [...r.i18n.short],
    image: r.image
      ? r.image.startsWith('assets/')
        ? '/' + r.image
        : r.image
      : null,
    publishedAt: publishedAtOf(r),
    updatedAt: r.updatedAt ?? undefined,
    addedAt: r.addedAt ?? undefined,
    eventPeriod: r.eventPeriod,
    eventVenue: r.eventVenue ?? undefined,
    organizer: r.organizer ?? undefined,
    eventStatus: r.eventStatus ?? undefined,
    related: r.related,
    group: r.category,
    regions: r.regions,
    html: newsCardHtml(r, true),
  };
}

export function isGlossaryItem(item: DetailItem): boolean {
  return item.section === 'codex' && (item.group === 'tech' || item.group === 'term');
}

export function detailParent(item: DetailItem): DetailSection | 'glossary' {
  return isGlossaryItem(item) ? 'glossary' : item.section;
}

function archiveItems(view: CardView): DetailItem[] {
  // Entries moved to the glossary retain their original codex URLs.
  const section = view === 'glossary' ? 'codex' : view;
  return cardsFor(view).map((card): DetailItem => {
    const { id, image } = card;
    const slug = slugFor(section, id);
    const key = cardKey(view, card);
    const item = {
      section, id, slug, image,
      path: `/${section}/${slug}/`,
      titles: dictText(titleKey(view, card)),
      html: cardHtml(view, card, true),
    };
    switch (view) {
      case 'codex':
      case 'glossary':
        return { ...item, group: card.group, descs: dictText(key + '.desc').map(stripTags) };
      case 'games': {
        const extra = dictText(key + '.extra');
        return {
          ...item,
          group: card.group?.split(' ')[0],
          descs: dictText(key + '.body').map((text, i) => text + ' · ' + extra[i]),
        };
      }
      case 'impact': {
        const dates = impactDateMeta(id);
        return {
          ...item,
          descs: dictText(key + '.s').map(stripTags),
          publishedAt: dates.publishedAt ?? undefined,
          updatedAt: dates.updatedAt ?? undefined,
          addedAt: dates.addedAt ?? undefined,
          eventPeriod: dates.eventPeriod,
          related: dates.related,
        };
      }
      case 'scenes': {
        const still = dictText(card.altKey!);
        return {
          ...item,
          group: card.group,
          org: card.person,
          descs: dictText(key + '.ctx').map((context, index) =>
            [still[index], stripTags(context)].filter(Boolean).join(' · '),
          ),
        };
      }
      case 'people':
        return {
          ...item,
          descs: dictText(key + '.role').map(stripTags),
          html: item.html.replace(
            /data-i18n="pp\.dtRel">[^<]*<\/span><\/dt><dd>/,
            (heading) => heading + characterLinks(id),
          ),
        };
    }
  });
}

function collabItems(): DetailItem[] {
  return collab.map((r) => ({
    section: 'collab' as const,
    id: r.id,
    slug: slugFor('collab', r.id),
    path: `/collab/${slugFor('collab', r.id)}/`,
    titles: [...r.i18n.t],
    descs: r.i18n.s.map(stripTags),
    image: r.images[0]?.src ?? null,
    publishedAt: r.publishedAt ?? undefined,
    updatedAt: r.updatedAt ?? undefined,
    addedAt: r.addedAt ?? undefined,
    eventPeriod: r.eventPeriod,
    related: r.related,
    group: r.category,
    org: r.i18n.o[3]?.trim().toLowerCase() || undefined,
    regions: r.regions,
    html: collabCardHtml(r, true),
    archived: r.gameArchive,
  }));
}

function characterLinks(id: string): string {
  const links = EDGES.flatMap(([a, b, label]) => {
    if (a !== id && b !== id) return [];
    const other = a === id ? b : a;
    return [`<a href="/people/${slugFor('people', other)}/">` +
      `<span data-i18n="gr.${other}.label"></span>` +
      `<span data-i18n="${label}"></span></a>`];
  });
  return `<div class="relationships spoil">${links.join('')}</div>`;
}

const ALL: DetailItem[] = [
  ...archiveItems('games'),
  ...musicDetails().map(({ id, title, descriptionKey, image, group, html, qualifiers }): DetailItem => {
    const slug = slugFor('music', id);
    return {
      section: 'music',
      id, slug, path: `/music/${slug}/`,
      titles: DATA_LANGS.map(() => title),
      qualifiers,
      descs: dictText(descriptionKey).map(stripTags),
      image, group, html,
    };
  }),
  ...news.map(newsItem),
  ...archiveItems('codex'),
  ...archiveItems('glossary'),
  ...archiveItems('impact'),
  ...collabItems(),
  ...archiveItems('scenes'),
  ...archiveItems('people'),
];

/* Indexed lookups: static generation resolves every detail route
   (metadata + render, seven languages), so a linear scan of ALL
   per lookup costs hundreds of millions of comparisons per build. */
const BY_SECTION = new Map<DetailSection, DetailItem[]>();
const BY_KEY = new Map<string, DetailItem>();
for (const item of ALL) {
  const list = BY_SECTION.get(item.section);
  if (list) list.push(item);
  else BY_SECTION.set(item.section, [item]);
  /* First item wins, matching the previous Array.find semantics
     if a slug ever collides with another item's id. */
  if (!BY_KEY.has(`${item.section}:${item.slug}`))
    BY_KEY.set(`${item.section}:${item.slug}`, item);
  if (!BY_KEY.has(`${item.section}:${item.id}`))
    BY_KEY.set(`${item.section}:${item.id}`, item);
}

export function detailItems(section?: DetailSection): DetailItem[] {
  return section ? (BY_SECTION.get(section) ?? []) : ALL;
}

export function getDetail(
  section: DetailSection,
  id: string,
): DetailItem | null {
  return BY_KEY.get(`${section}:${id}`) ?? null;
}

export const archive = archiveLinks(ALL);
