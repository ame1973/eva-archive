/**
 * Detail pages for every shareable item: news records, codex cards,
 * impact cards and iconic-scene cards each get an independent static
 * URL (/news/<id>/, /codex/<id>/, /impact/<id>/, /scenes/<id>/,
 * plus locale-prefixed forms such as /ja/news/<id>/) with
 * per-item metadata, so shared links land directly on the content
 * and search engines can index each item. Card HTML is extracted
 * verbatim from the existing content partials / news records — no
 * content changes. Server-only.
 */
import { createHash } from 'node:crypto';
import { archiveLinks } from './archive-links';
import { imageSize } from './image-size';
import type { EvaMetadata } from './metadata';
import news, {
  newsCardHtml,
  type EventStatus,
  type EventVenue,
  type NewsRecord,
} from './news';
import {
  absoluteLanguageAlternates,
  absoluteUrl,
  metaDescription,
  metaTitle,
  ORGANIZATION,
  ORG_ID,
  SITE_ID,
  siteName,
} from './seo';
import { dictText, localizeHtml } from './localize';
import {
  DATA_LANGS,
  DEFAULT_LANG,
  LANGS,
  OG_LOCALES,
  localizedPath,
  pickLang,
  type Lang,
} from './locale';
import pageMeta from '../data/page-meta.json';
import codexHtml from '../content/pages/codex';
import glossaryHtml from '../content/pages/glossary';
import impactHtml from '../content/pages/impact';
import collab, { collabCardHtml } from './collab';
import { impactDateMeta, impactDetailCardHtml } from './impact';
import scenesHtml from '../content/pages/scenes';
import { musicDetails } from './music';
import gamesHtml from '../content/pages/games';
import peopleHtml from '../content/pages/people';
import { slugFor } from './slugs';
import { publishedAtOf, type EventPeriod } from './dates';
import { EDGES } from './relationships';
import { uncroppedCardImages } from './card-images';
import { thumbUrl } from './cdn-image';

export type DetailSection =
  | 'news'
  | 'codex'
  | 'impact'
  | 'collab'
  | 'scenes'
  | 'games'
  | 'music'
  | 'people';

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

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function escAttr(x: string): string {
  return x
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Extract balanced elements whose opening tag matches `openRe`. */
function extractCards(html: string, openRe: RegExp): string[] {
  const cards: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(openRe.source, 'g');
  while ((m = re.exec(html)) !== null) {
    const tag = m[1];
    const start = m.index;
    const tagRe = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'g');
    tagRe.lastIndex = start;
    let depth = 0;
    let t: RegExpExecArray | null;
    let end = -1;
    while ((t = tagRe.exec(html)) !== null) {
      /* Some source cards omit their closing tag (browsers auto-close
         them); a sibling card opening at depth 1 ends this card. */
      if (
        depth === 1 &&
        t.index > start &&
        openRe.test(t[0])
      ) {
        end = t.index;
        break;
      }
      if (t[0].startsWith('</')) {
        depth -= 1;
        if (depth === 0) {
          end = tagRe.lastIndex;
          break;
        }
      } else if (!t[0].endsWith('/>')) {
        depth += 1;
      }
    }
    if (end > start) {
      cards.push(html.slice(start, end));
      re.lastIndex = end;
    }
  }
  return cards;
}

function firstImage(cardHtml: string): string | null {
  const m = cardHtml.match(/<img[^>]+src="([^"]+)"/);
  return m ? m[1] : null;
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

function codexItems(): DetailItem[] {
  // Retain previously shared codex URLs for entries moved to the glossary.
  return extractCards(codexHtml + glossaryHtml, /<(article)\b[^>]*class="cx"[^>]*>/).flatMap(
    (card) => {
      const idm = card.match(/\bid="cx-([^"]+)"/);
      if (!idm) return [];
      const id = idm[1];
      /* Organisation/place cards key their strings without the
         org-/place- id prefix (cx.nerv.name, not cx.org-nerv.name),
         so take the dictionary key from the card markup itself. */
      const keym = card.match(/data-i18n="(cx\.[a-z0-9-]+)\.name"/);
      const key = keym ? keym[1] : `cx.${id}`;
      return [
        {
          section: 'codex' as const,
          id,
          slug: slugFor('codex', id),
          path: `/codex/${slugFor('codex', id)}/`,
          titles: dictText(`${key}.name`),
          descs: dictText(`${key}.desc`).map(stripTags),
          group: card.match(/\bdata-kind="([^"]+)"/)?.[1],
          image: firstImage(card),
          html: card,
        },
      ];
    },
  );
}

function impactItems(): DetailItem[] {
  return extractCards(
    impactHtml,
    /<(div)\b[^>]*class="[^"]*\bimpactcard\b[^"]*"[^>]*>/,
  ).flatMap((card) => {
    const km = card.match(/data-i18n="im\.([a-z]+\d+)\.t"/);
    if (!km) return [];
    const id = km[1];
    return [
      {
        section: 'impact' as const,
        id,
        slug: slugFor('impact', id),
        path: `/impact/${slugFor('impact', id)}/`,
        titles: dictText(`im.${id}.t`),
        descs: dictText(`im.${id}.s`).map(stripTags),
        image: firstImage(card),
        publishedAt: impactDateMeta(id).publishedAt ?? undefined,
        updatedAt: impactDateMeta(id).updatedAt ?? undefined,
        addedAt: impactDateMeta(id).addedAt ?? undefined,
        eventPeriod: impactDateMeta(id).eventPeriod,
        related: impactDateMeta(id).related,
        html: impactDetailCardHtml(card, id),
      },
    ];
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

function sceneItems(): DetailItem[] {
  return extractCards(scenesHtml, /<(article)\b[^>]*class="scene"[^>]*>/).flatMap(
    (card) => {
      const km = card.match(/data-i18n="(sc\d+)\.src"/);
      if (!km) return [];
      const id = km[1];
      const still = dictText(card.match(/data-i18n-alt="([^"]+)"/)![1]);
      return [
        {
          section: 'scenes' as const,
          id,
          slug: slugFor('scenes', id),
          path: `/scenes/${slugFor('scenes', id)}/`,
          titles: dictText(`${id}.src`),
          descs: dictText(id + '.ctx').map((context, index) =>
            [still[index], stripTags(context)].filter(Boolean).join(' · '),
          ),
          group: card.match(/\bdata-arc="([^"]+)"/)?.[1],
          org: card.match(/\bdata-person="([^"]+)"/)?.[1],
          image: firstImage(card),
          html: card,
        },
      ];
    },
  );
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

function peopleItems(): DetailItem[] {
  return extractCards(
    peopleHtml,
    /<(div)\b[^>]*class="subpanel"[^>]*id="p-[a-z]+"[^>]*>/,
  ).flatMap((card) => {
    const idm = card.match(/\bid="p-([a-z]+)"/);
    if (!idm) return [];
    const id = idm[1];
    return [
      {
        section: 'people' as const,
        id,
        slug: slugFor('people', id),
        path: `/people/${slugFor('people', id)}/`,
        titles: dictText(`pp.${id}.name`),
        descs: dictText(`pp.${id}.role`).map(stripTags),
        image: firstImage(card),
        html: card.replace(
          /data-i18n="pp\.dtRel">[^<]*<\/span><\/dt><dd>/,
          (heading) => heading + characterLinks(id),
        ),
      },
    ];
  });
}

function gameItems(): DetailItem[] {
  return extractCards(gamesHtml, /<(article) class="gamecard"/).map((card) => {
    const id = card.match(/data-game-id="([^"]+)"/)![1];
    const slug = slugFor('games', id);
    const body = dictText('games.' + id + '.body');
    const extra = dictText('games.' + id + '.extra');
    return {
      section: 'games',
      id, slug, path: `/games/${slug}/`,
      titles: dictText('games.' + id + '.title'),
      descs: body.map((text, i) => text + ' · ' + extra[i]),
      group: card.match(/data-game-tags="([^ "]+)/)?.[1],
      image: firstImage(card),
      html: card,
    };
  });
}

const ALL: DetailItem[] = [
  ...gameItems(),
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
  ...codexItems(),
  ...impactItems(),
  ...collabItems(),
  ...sceneItems(),
  ...peopleItems(),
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

const archive = archiveLinks(ALL);

// Recurring events can reuse a translated headline years apart.
const repeatedHeadlines = new Map<Lang, Set<string>>();
for (const lang of LANGS) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const item of detailItems('news')) {
    const title = pickLang(item.titles, lang);
    if (seen.has(title)) repeated.add(title);
    seen.add(title);
  }
  repeatedHeadlines.set(lang, repeated);
}

export function linkArchiveViews(html: string, view: string, lang: Lang): string {
  const link = (path: string, label: string) =>
    '<a href="' + localizedPath(path, lang) + '">' + escAttr(label) + '</a>';
  if (view === 'episodes') {
    return html.replace(/<details class="ep" id="ep(\d+)"[\s\S]*?<\/details>/g, (card, number) => {
      const scenes = archive.forEpisode(Number(number))
        .filter((item) => item.section === 'scenes')
        .map((item) => link(item.path, stripTags(pickLang(item.titles, lang))));
      const label = escAttr(pickLang(pageMeta.scenes.name, lang));
      const episode = card.replace('<div class="epscenes"></div>', () => scenes.length
        ? '<div class="eprefs"><strong>' + label + '</strong><div>' + scenes.join('') + '</div></div>'
        : '');
      // A dedicated reference takes precedence over an inline mention.
      const references = new Set(
        Array.from(episode.matchAll(/<a href="([^"]+)"/g), (match) => match[1]),
      );
      return episode.replace(/<a class="entitylink" href="([^"]+)">([^<]+)<\/a>/g,
        (anchor, href, text) => references.has(href) ? text : anchor);
    });
  }
  if (view === 'games') {
    const features = detailItems('collab').filter((item) => item.archived);
    const entries = features.map((item) =>
      '<li>' + link(item.path, stripTags(pickLang(item.titles, lang))) + '</li>',
    );
    const label = escAttr(pickLang(pageMeta.collab.name, lang));
    return html.replace(/<\/section>\s*$/, () =>
      '<nav class="wrap relatedlinks"><h2>' + label + '</h2><ul>' +
      entries.join('') + '</ul></nav></section>');
  }
  const destinations: Record<string, [keyof typeof pageMeta, string][]> = {
    anno: [['story', '#story-tv'], ['rebuild', '#rb-jo']],
    story: [['anno', '#anno-eva']],
    rebuild: [['anno', '#anno-shin']],
  };
  const links = destinations[view]?.map(([target, hash]) =>
    link('/' + target + '/' + hash, pickLang(pageMeta[target].name ?? [], lang)),
  );
  if (!links) return html;
  const label = escAttr(pickLang(SIDE_LABELS.related, lang));
  return html.replace(/<\/section>\s*$/, () =>
    '<nav class="wrap relatedlinks" aria-label="' + label + '">' + links.join(' · ') + '</nav></section>');
}

function shareImage(item: DetailItem, lang: Lang) {
  const alt = stripTags(pickLang(item.titles, lang)).replace(/\s+/g, ' ').trim();
  const source = item.image || archive.related(item).find((peer) =>
    (item.section === 'news' || item.section === 'collab') && peer.image,
  )?.image;
  if (source) {
    // Local WebP files can be resized during the build.
    const [width, height] = source.includes('/1600/') ? imageSize(source) ?? [] : [];
    return { url: source, width, height, alt };
  }
  if (!ARTICLE_SECTIONS.includes(item.section)) {
    return { url: '/assets/images/og-' + lang + '.png', width: 1200, height: 630, alt: siteName(lang) };
  }
  const card = { headline: alt, section: item.section, date: publishDateOf(item) || '', lang };
  const id = createHash('sha256').update(JSON.stringify(card)).digest('hex').slice(0, 16);
  return { url: (process.env.DATA_BASE ?? '') + '/og/' + id + '.jpg', width: 1200, height: 630, alt };
}

/**
 * The one publish date every structured-data surface reports:
 * the record's source publishedAt — the date the page visibly
 * shows — falling back to addedAt (site first-published) only
 * when no source date is recorded, and omitted when neither
 * exists. Article datePublished, WebPage datePublished and
 * article:published_time all read from here so they can never
 * disagree. (Huan, 2026-12-20: datePublished follows the
 * visible source date for accuracy, reversing the earlier
 * addedAt-only rule that left most of the archive dateless.)
 */
export function publishDateOf(item: DetailItem): string | undefined {
  return item.publishedAt ?? item.addedAt;
}

/** dateModified for structured data: the recorded substantive
 *  update, omitted when it would predate datePublished (a
 *  contradiction no reader or crawler should be shown). */
export function modifiedDateOf(item: DetailItem): string | undefined {
  if (!item.updatedAt) return undefined;
  const published = publishDateOf(item);
  if (published && item.updatedAt < published) return undefined;
  return item.updatedAt;
}

/** Per-item SEO metadata in one language: localised
 *  title/description, self-canonical for that language's detail
 *  URL and hreflang alternates for all eight (the shell also
 *  re-applies title/meta from the data-detail-* attributes). */
export function detailMetadata(
  item: DetailItem,
  lang: Lang = DEFAULT_LANG,
): EvaMetadata {
  const itemTitle = pickLang(item.titles, lang);
  const summary = pickLang(item.descs, lang) || itemTitle;
  const label = sectionName(item.section, lang);
  const period = item.eventPeriod;
  const date = [period?.start, period?.end].filter(Boolean).join(' – ') || item.publishedAt;
  const repeated = item.section === 'news' && repeatedHeadlines.get(lang)?.has(itemTitle);
  const suffix = item.qualifiers
    ? pickLang(item.qualifiers, lang)
    : item.section === 'collab' ? label : repeated && item.publishedAt;
  const title = metaTitle(suffix ? itemTitle + ' · ' + suffix : itemTitle, lang);
  const desc = metaDescription(item.section === 'collab'
    ? [label, date, summary].filter(Boolean).join(' · ')
    : repeated ? [item.publishedAt, summary].filter(Boolean).join(' · ') : summary, lang);
  const image = shareImage(item, lang);
  const canonical = localizedPath(item.path, lang);
  return {
    title,
    description: desc,
    alternates: {
      canonical,
      languages: absoluteLanguageAlternates(item.path),
    },
    robots: { index: true, follow: true, 'max-image-preview': 'large' },
    openGraph: {
      type: 'article',
      siteName: siteName(lang),
      title,
      description: desc,
      url: absoluteUrl(canonical),
      locale: OG_LOCALES[lang],
      alternateLocale: LANGS.filter((l) => l !== lang).map(
        (l) => OG_LOCALES[l],
      ),
      images: [image],
      ...(() => {
        const published = publishDateOf(item);
        return published && /^\d{4}-\d{2}-\d{2}$/.test(published)
          ? { publishedTime: published }
          : {};
      })(),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: desc,
      images: [image.url],
    },
  };
}

/* Sections whose detail pages are articles. Codex, scenes and
   people are reference entries and keep WebPage only. */
const ARTICLE_SECTIONS: DetailSection[] = ['news', 'collab', 'impact'];

const EVENT_STATUS_URL: Record<EventStatus, string> = {
  scheduled: 'https://schema.org/EventScheduled',
  cancelled: 'https://schema.org/EventCancelled',
  postponed: 'https://schema.org/EventPostponed',
  rescheduled: 'https://schema.org/EventRescheduled',
};

const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/* Build date (YYYY-MM-DD) in Asia/Hong_Kong, the site's editorial
   timezone. Event emission is gated on it (see eventJsonLd). */
function todayInHongKong(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Event node for a news record, or null. Emitted only when the
 *  record carries a complete eventVenue (the editorial assertion
 *  that it is a single-venue, physical, public event), a
 *  full-precision eventPeriod, and the event has not ended at
 *  build time (end date, or start when no end, is today or later
 *  in Asia/Hong_Kong). Ended events keep their eventVenue as
 *  archive data but emit no Event node: the event rich result is
 *  for discovering events to attend, and marking historical
 *  events only earns missing-recommended-field warnings.
 *  Dates stay date-only: opening times are rarely confirmed and
 *  a midnight time would be invented. No offers — ticket prices
 *  and availability go stale, and an offers URL must be a
 *  purchasable page. */
function eventJsonLd(
  item: DetailItem,
  url: string,
  title: string,
  description: string,
  today: string = todayInHongKong(),
): object | null {
  const v = item.eventVenue;
  const period = item.eventPeriod;
  if (item.section !== 'news' || !v || !period) return null;
  if (!v.name || !v.streetAddress || !v.addressLocality || !v.addressCountry)
    return null;
  if (!FULL_DATE.test(period.start)) return null;
  if (period.end && (!FULL_DATE.test(period.end) || period.end < period.start))
    return null;
  if ((period.end ?? period.start) < today) return null;
  return {
    '@type': 'Event',
    name: title,
    description,
    startDate: period.start,
    ...(period.end ? { endDate: period.end } : {}),
    eventStatus: EVENT_STATUS_URL[item.eventStatus ?? 'scheduled'],
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url,
    location: {
      '@type': 'Place',
      name: v.name,
      address: {
        '@type': 'PostalAddress',
        streetAddress: v.streetAddress,
        addressLocality: v.addressLocality,
        ...(v.addressRegion ? { addressRegion: v.addressRegion } : {}),
        ...(v.postalCode ? { postalCode: v.postalCode } : {}),
        addressCountry: v.addressCountry,
      },
    },
    ...(item.image ? { image: absoluteUrl(item.image) } : {}),
    ...(item.organizer?.name
      ? {
          organizer: {
            '@type': 'Organization',
            name: item.organizer.name,
            ...(item.organizer.url ? { url: item.organizer.url } : {}),
          },
        }
      : {}),
  };
}

export function detailJsonLd(
  item: DetailItem,
  lang: Lang = DEFAULT_LANG,
): object {
  const url = absoluteUrl(localizedPath(item.path, lang));
  const homeUrl = absoluteUrl(localizedPath('/', lang));
  const parent = detailParent(item);
  const sectionMeta = (
    pageMeta as unknown as Record<
      string,
      { name: string[] | null } | undefined
    >
  )[parent];
  const sectionName = sectionMeta?.name
    ? pickLang(sectionMeta.name, lang)
    : parent;
  const itemTitle = pickLang(item.titles, lang);
  const headline = stripTags(itemTitle).replace(/\s+/g, ' ').trim();
  const description = (pickLang(item.descs, lang) || '').slice(0, 300);
  const graph: object[] = [
    {
      '@type': 'WebPage',
      '@id': url + '#webpage',
      url,
      name: itemTitle,
      description,
      inLanguage: lang,
      ...(publishDateOf(item)
        ? { datePublished: publishDateOf(item) }
        : {}),
      isPartOf: { '@id': SITE_ID },
      primaryImageOfPage: absoluteUrl(shareImage(item, lang).url),
      breadcrumb: { '@id': url + '#breadcrumb' },
    },
  ];
  if (ARTICLE_SECTIONS.includes(item.section)) {
    /* Article datePublished is the record's source publishedAt
       (the visible date), falling back to addedAt, omitted when
       neither is recorded — see publishDateOf. dateModified is
       the recorded substantive update. The image is the
       record's real image only — never the brand fallback. */
    graph.push(
      {
        '@type': 'Article',
        '@id': url + '#article',
        headline,
        description,
        inLanguage: lang,
        mainEntityOfPage: { '@id': url + '#webpage' },
        isPartOf: { '@id': SITE_ID },
        author: { '@id': ORG_ID },
        publisher: { '@id': ORG_ID },
        ...(item.image ? { image: absoluteUrl(item.image) } : {}),
        ...(publishDateOf(item)
          ? { datePublished: publishDateOf(item) }
          : {}),
        ...(modifiedDateOf(item)
          ? { dateModified: modifiedDateOf(item) }
          : {}),
      },
      ORGANIZATION,
    );
    const event = eventJsonLd(item, url, headline, description);
    if (event) graph.push(event);
  }
  graph.push({
    '@type': 'BreadcrumbList',
    '@id': url + '#breadcrumb',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: siteName(lang), item: homeUrl },
      {
        '@type': 'ListItem',
        position: 2,
        name: sectionName,
        item: absoluteUrl(localizedPath(`/${parent}/`, lang)),
      },
      { '@type': 'ListItem', position: 3, name: itemTitle, item: url },
    ],
  });
  return { '@context': 'https://schema.org', '@graph': graph };
}

/* ---------------- detail-page sidebar ----------------
 * The detail card is capped at reading width, which left the right
 * half of wide screens empty. The sidebar fills it with discovery
 * blocks: the item's own section first (latest for news and
 * collaborations, random picks for every other section), then the
 * latest news and latest collaborations (random scenes on
 * collaboration pages, where the first block already covers
 * collaborations).
 *
 * Random blocks render only the picks they show (a deterministic,
 * per-item selection for no-JS readers); the client runtime then
 * fetches the section pool (/data/side/<lang>/<section>.json) and
 * swaps in fresh random picks on every visit and on shuffle, so
 * tens of thousands of detail pages do not each ship a hidden
 * pool of extra items. */

export const SIDE_LABELS = {
  related: [
    '相關內容', '相關內容', '相关内容', 'Related content',
    '関連コンテンツ', '관련 콘텐츠', 'Contenido relacionado',
    'Contenu associé',
  ],
  latest: [
    '最新', '最新', '最新', 'Latest',
    '最新', '최신', 'Último', 'Récent',
  ],
  random: [
    '隨機', '隨機', '随机', 'Random',
    'ランダム', '랜덤', 'Aleatorio', 'Aléatoire',
  ],
  shuffle: [
    '換一批', '換一批', '换一批', 'Shuffle',
    'シャッフル', '다시 뽑기', 'Mezclar', 'Mélanger',
  ],
  viewAll: [
    '查看全部', '睇全部', '查看全部', 'View all',
    'すべて見る', '모두 보기', 'Ver todo', 'Tout voir',
  ],
} as const;

export function sectionName(section: DetailSection, lang: Lang): string {
  const meta = (
    pageMeta as unknown as Record<
      string,
      { name: string[] | null } | undefined
    >
  )[section];
  return meta?.name ? pickLang(meta.name, lang) : section;
}

/** Deterministic PRNG (mulberry32) seeded from a string, so the
 *  server-rendered pool is stable across builds and languages. */
function seededRng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const poolCache = new Map<string, DetailItem[]>();

/** Random pool from one section, excluding the current item. */
function randomPool(
  item: DetailItem,
  section: DetailSection,
  poolSize: number,
): DetailItem[] {
  const key = `${item.section}:${item.id}:${section}`;
  const cached = poolCache.get(key);
  if (cached) return cached;
  const candidates = (BY_SECTION.get(section) ?? []).filter(
    (d) => !d.archived && !(d.section === item.section && d.id === item.id),
  );
  const rng = seededRng(key);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const pool = candidates.slice(0, poolSize);
  poolCache.set(key, pool);
  return pool;
}

/** Newest news first (ALL keeps news in date-descending order). */
function latestNews(item: DetailItem, count: number): DetailItem[] {
  return (BY_SECTION.get('news') ?? [])
    .filter((d) => !(item.section === 'news' && d.id === item.id))
    .slice(0, count);
}

/* Collaborations in listing order are not date order, so sort a
   copy once by publishedAt descending (records without a confirmed
   date last; ties keep listing order) for the latest blocks. */
const LATEST_COLLAB: DetailItem[] = (BY_SECTION.get('collab') ?? [])
  .filter((d) => !d.archived)
  .map((d, i) => ({ d, i }))
  .sort((a, b) => {
    const da = a.d.publishedAt ?? '';
    const db = b.d.publishedAt ?? '';
    if (da !== db) return da < db ? 1 : -1;
    return a.i - b.i;
  })
  .map(({ d }) => d);

/** Newest collaborations first, excluding the current item. */
function latestCollab(item: DetailItem, count: number): DetailItem[] {
  return LATEST_COLLAB.filter(
    (d) => !(item.section === 'collab' && d.id === item.id),
  ).slice(0, count);
}

interface SideItemData {
  href: string;
  title: string;
  meta: string;
  img: string | null;
}

function sideItemData(d: DetailItem, lang: Lang): SideItemData {
  /* A missing dictionary entry falls back to its raw key; never
     show that to readers. */
  const keyLike = (x: string) =>
    /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(x.trim());
  const rawTitle = stripTags(pickLang(d.titles, lang));
  const title = keyLike(rawTitle) ? sectionName(d.section, lang) : rawTitle;
  const rawMeta = d.publishedAt
    ? d.publishedAt
    : stripTags(pickLang(d.descs, lang)).slice(0, 46);
  const meta = keyLike(rawMeta) ? '' : rawMeta;
  const img = d.image
    ? d.image.startsWith('assets/')
      ? '/' + d.image
      : d.image
    : null;
  return { href: localizedPath(d.path, lang), title, meta, img };
}

/** Every item of a section as sidebar data, for the lazy pool
 *  (/data/side/<lang>/<section>.json): detail pages render only
 *  the visible picks, the runtime fetches this pool to shuffle in
 *  fresh random ones (or take the newest, for news/collaborations)
 *  instead of shipping a hidden pool in every page's HTML.
 *  Collaborations are returned newest-first by publishedAt. */
export function sidePoolItems(
  section: DetailSection,
  lang: Lang,
): SideItemData[] {
  const items =
    section === 'collab' ? LATEST_COLLAB : (BY_SECTION.get(section) ?? []);
  return items.map((d) => sideItemData(d, lang));
}

function sideItemHtml(d: DetailItem, lang: Lang, hidden: boolean): string {
  const { title, meta, img } = sideItemData(d, lang);
  const thumb = img
    ? `<img class="sidethumbimg" src="${escAttr(thumbUrl(img))}" alt="" loading="lazy" decoding="async">`
    : `<span class="sidethumbimg sidethumbempty" aria-hidden="true">EVA</span>`;
  return (
    `<a class="sideitem" href="${d.path}"${hidden ? ' hidden' : ''}>` +
    thumb +
    `<span class="sidetext"><span class="sidetitle">${escAttr(title)}</span>` +
    (meta ? `<span class="sidemeta">${escAttr(meta)}</span>` : '') +
    `</span></a>`
  );
}

interface SideBlock {
  section: DetailSection;
  items: DetailItem[];
  show: number;
  random: boolean;
}

function sideBlockHtml(block: SideBlock, lang: Lang): string {
  if (!block.items.length) return '';
  const tag = pickLang(
    block.random ? SIDE_LABELS.random : SIDE_LABELS.latest,
    lang,
  );
  const shuffleBtn = block.random
    ? `<button type="button" class="sideshuffle" data-side-shuffle>` +
      `↻ ${escAttr(pickLang(SIDE_LABELS.shuffle, lang))}</button>`
    : '';
  const listAttrs = block.random
    ? ` data-side-random data-side-section="${block.section}" data-show="${block.show}"`
    : '';
  return (
    `<div class="sideblock">` +
    `<div class="sidehead"><h2>${escAttr(sectionName(block.section, lang))}</h2>` +
    `<span class="sidetag">${escAttr(tag)}</span>${shuffleBtn}</div>` +
    `<div class="sidelist"${listAttrs}>` +
    block.items
      .map((d, i) => sideItemHtml(d, lang, i >= block.show))
      .join('') +
    `</div>` +
    `<a class="sidemore" href="/${block.section}/">` +
    `${escAttr(pickLang(SIDE_LABELS.viewAll, lang))} ›</a>` +
    `</div>`
  );
}

function detailSidebarHtml(item: DetailItem, lang: Lang): string {
  const blocks: SideBlock[] = [
    item.section === 'news'
      ? {
          section: 'news',
          items: latestNews(item, 5),
          show: 5,
          random: false,
        }
      : item.section === 'collab'
        ? {
            section: 'collab',
            items: latestCollab(item, 5),
            show: 5,
            random: false,
          }
        : {
            section: item.section,
            items: randomPool(item, item.section, 5),
            show: 5,
            random: true,
          },
  ];
  if (item.section !== 'news') {
    blocks.push({
      section: 'news',
      items: latestNews(item, 4),
      show: 4,
      random: false,
    });
  }
  if (item.section === 'collab') {
    blocks.push({
      section: 'scenes',
      items: randomPool(item, 'scenes', 4),
      show: 4,
      random: true,
    });
  } else {
    blocks.push({
      section: 'collab',
      items: latestCollab(item, 4),
      show: 4,
      random: false,
    });
  }
  return (
    `<aside class="detailside" aria-label="${escAttr(pickLang(SIDE_LABELS.related, lang))}">` +
    blocks.map((b) => sideBlockHtml(b, lang)).join('') +
    `</aside>`
  );
}

/** Detail page body: the item's own card inside the parent view's
 *  section shell, with a back link to the listing and a discovery
 *  sidebar beside the card on wide screens (below it on narrow
 *  ones). The data-detail-* attributes carry eight-language
 *  title/description/image so the shell can localise document meta
 *  on language switch. */
/** Cross-links between related records (split sessions/regions/
 *  phases stay separate records and link to each other). Entries
 *  are "section:id" or a bare id in the same section; unknown
 *  targets are skipped rather than linking nowhere.
 *
 *  Manual cross-links come first. When they number fewer than
 *  five, the block is filled with deterministic same-section
 *  neighbours — same organisation/person, same category/kind/
 *  arc, shared region, then closest publish date (listing-order
 *  adjacency for undated sections) — so every detail page
 *  carries crawlable related links in static HTML, not only in
 *  the JS-built sidebar. No relationship is fabricated: the
 *  fill is same-section proximity, labelled as related content
 *  like the sidebar. */
const RELATED_MIN = 5;
const relatedCache = new Map<string, DetailItem[]>();

function relatedItems(item: DetailItem): DetailItem[] {
  const key = `${item.section}:${item.id}`;
  const cached = relatedCache.get(key);
  if (cached) return cached;
  const picked: DetailItem[] = [];
  const seen = new Set<string>([key]);
  const connected = archive.related(item).map((target) => target.section + ':' + target.id);
  for (const entry of [...connected, ...(item.related ?? [])]) {
    const [section, id] = entry.includes(':')
      ? entry.split(/:(.+)/).filter(Boolean)
      : [item.section, entry];
    const target = BY_KEY.get(`${section}:${id}`);
    if (!target || seen.has(`${target.section}:${target.id}`)) continue;
    seen.add(`${target.section}:${target.id}`);
    picked.push(target);
  }
  if (picked.length < RELATED_MIN) {
    const peers = (BY_SECTION.get(item.section) ?? []).filter((d) => !d.archived || d === item);
    const selfIndex = peers.indexOf(item);
    const dateOf = (d: DetailItem) =>
      d.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt)
        ? Date.parse(d.publishedAt)
        : null;
    const selfDate = dateOf(item);
    const scored = peers
      .filter((d) => !seen.has(`${d.section}:${d.id}`))
      .map((d, i) => {
        let score = 0;
        if (item.org && d.org) {
          const mine = new Set(item.org.split(/\s+/));
          if (d.org.split(/\s+/).some((w) => mine.has(w))) score += 4;
        }
        if (item.group && d.group === item.group) score += 2;
        if (item.regions?.length && d.regions?.length) {
          if (d.regions.some((r) => item.regions!.includes(r))) score += 1;
        }
        const dDate = dateOf(d);
        const distance =
          selfDate != null && dDate != null
            ? Math.abs(selfDate - dDate) / 86400000
            : Math.abs(i - selfIndex) * 30;
        return { d, score, distance, i };
      })
      .sort(
        (a, b) =>
          b.score - a.score || a.distance - b.distance || a.i - b.i,
      );
    for (const { d } of scored) {
      if (picked.length >= RELATED_MIN) break;
      picked.push(d);
    }
  }
  relatedCache.set(key, picked);
  return picked;
}

function relatedLinksHtml(item: DetailItem, lang: Lang): string {
  const links = relatedItems(item).map((target) => {
    const title = stripTags(pickLang(target.titles, lang)) || target.id;
    /* Unprefixed path: detailPageHtml runs the whole body through
       localizeHtml, which adds the locale prefix (same as the
       sidebar items). Pre-localising here produced duplicated
       /zh-Hant/zh-Hant/ links. */
    const label = target.section === item.section ? title : sectionName(target.section, lang) + ' · ' + title;
    return `<li><a href="${target.path}">${escAttr(label)}</a></li>`;
  });
  for (const dest of archive.destinations(item, lang)) {
    links.push(`<li><a href="${dest.path}">${escAttr(dest.label)}</a></li>`);
  }
  if (!links.length) return '';
  return (
    `<nav class="relatedlinks" aria-label="${escAttr(pickLang(SIDE_LABELS.related, lang))}">` +
    `<h2>${escAttr(pickLang(SIDE_LABELS.related, lang))}</h2>` +
    `<ul>${links.join('')}</ul></nav>`
  );
}

/** The detail card's main title is the page H1 (CSS renders
 *  h1.detailh1 exactly like the h3 / scene source line it
 *  replaces, so nothing moves visually). */
function promoteDetailTitle(item: DetailItem): string {
  if (item.section === 'scenes') {
    return item.html.replace(
      /<p class="src">([\s\S]*?)<\/p>/,
      '<h1 class="src detailh1">$1</h1>',
    );
  }
  return item.html.replace(
    /<h3>([\s\S]*?)<\/h3>/,
    '<h1 class="detailh1">$1</h1>',
  );
}

export function detailPageHtml(
  item: DetailItem,
  lang: Lang = DEFAULT_LANG,
  options: { sidebar?: 'full' | 'lazy' } = {},
): string {
  const titles = escAttr(JSON.stringify(item.titles));
  const descs = escAttr(
    JSON.stringify(
      DATA_LANGS.map((lang, i) =>
        lang === 'en'
          ? metaDescription(item.descs[i] ?? '', lang)
          : (item.descs[i] ?? '').slice(0, 300),
      ),
    ),
  );
  const img = escAttr(shareImage(item, lang).url);
  const parent = detailParent(item);
  const backLabel = ['people', 'codex', 'glossary', 'games', 'music'].includes(parent)
    ? `<span data-i18n="h.${parent}"></span>`
    : siteName(lang);
  return localizeHtml(
    `<section class="view detailview" id="view-${item.section}" ` +
      `data-detail-titles="${titles}" data-detail-descs="${descs}" data-detail-image="${img}">` +
      `<div class="wrap">` +
      `<p class="detailback"><a class="offbtn" href="/${parent}/">← ${backLabel}</a></p>` +
      `<div class="detailgrid"><div class="detailcard">${uncroppedCardImages(promoteDetailTitle(item), item.section)}${relatedLinksHtml(item, lang)}</div>` +
      /* Slim (Astro) pages carry an empty placeholder the runtime
         fills from the /data/side pools; rendering the full picks
         only to strip them again cost a latest-news scan and a
         pool shuffle for every detail page. */
      (options.sidebar === 'lazy'
        ? `<aside class="detailside" data-side-lazy="${item.section}" aria-label="${escAttr(pickLang(SIDE_LABELS.related, lang))}"></aside>`
        : detailSidebarHtml(item, lang)) +
      `</div>` +
      `</div></section>`,
    lang,
  );
}
