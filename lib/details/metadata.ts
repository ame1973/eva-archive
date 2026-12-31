import { createHash } from 'node:crypto';
import { type EvaMetadata } from '../metadata';
import { imageSize } from '../image-size';
import { type EventStatus } from '../news';
import {
  absoluteLanguageAlternates,
  absoluteUrl,
  metaDescription,
  metaTitle,
  titleDescriptor,
  ORGANIZATION,
  ORG_ID,
  SITE_ID,
  siteName,
} from '../seo';
import { type DetailSection } from '../config';
import { localizedPath, pickLang, DEFAULT_LANG, LANGS, OG_LOCALES, type Lang } from '../locale';
import pageMeta from '../../data/page-meta.json';
import { dictText } from '../localize';
import { archive, detailItems, detailParent, type DetailItem } from './registry';
import { sectionName } from './sidebar';
import { stripTags } from './text';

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

interface ShareCard {
  headline: string;
  section: DetailSection;
  date: string;
  lang: Lang;
}

function shareImage(item: DetailItem, lang: Lang, cards?: Map<string, ShareCard>) {
  const alt = stripTags(pickLang(item.titles, lang)).replace(/\s+/g, ' ').trim();
  const source = item.image || archive.related(item).find((peer) =>
    (item.section === 'news' || item.section === 'collab') && peer.image,
  )?.image;
  if (source) {
    // Local WebP files can be resized during the build.
    const [width, height] = source.includes('/1600/') ? imageSize(source) ?? [] : [];
    /* 16:9 OG pilot (2026-12-31): recent news/collab/impact
       records whose own representative image is not already a
       large 16:9 use the blurred-backdrop 1600x900 derivative
       deployed beside the 1600px derivative on the same CDN
       shard (eva/v1/og16x9/). The original is never cropped;
       page imagery keeps the natural-ratio derivative. */
    const qualified = width && height && width >= 1200 &&
      Math.abs(width / height - 16 / 9) < 0.08 && width * height > 300000;
    if (
      item.image === source && !qualified && width && height &&
      ARTICLE_SECTIONS.includes(item.section) &&
      item.publishedAt && item.publishedAt >= '2026-10-02' &&
      source.includes('/eva/v1/1600/')
    ) {
      return {
        url: source.replace('/eva/v1/1600/', '/eva/v1/og16x9/'),
        width: 1600,
        height: 900,
        alt,
      };
    }
    return { url: source, width, height, alt };
  }
  if (!ARTICLE_SECTIONS.includes(item.section)) {
    return { url: '/assets/images/og-' + lang + '.png', width: 1200, height: 630, alt: siteName(lang) };
  }
  const card = { headline: alt, section: item.section, date: publishDateOf(item) || '', lang };
  const id = createHash('sha256').update(JSON.stringify(card)).digest('hex').slice(0, 16);
  cards?.set(id, card);
  return { url: (process.env.DATA_BASE ?? '') + '/og/' + id + '.jpg', width: 1200, height: 630, alt };
}

/** Use the metadata image selection and hash for both local JPEGs and CDN packs. */
export function shareCards(): Map<string, ShareCard> {
  const cards = new Map<string, ShareCard>();
  for (const section of ARTICLE_SECTIONS) {
    for (const item of detailItems(section)) {
      if (item.image) continue;
      for (const lang of LANGS) shareImage(item, lang, cards);
    }
  }
  return cards;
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

/* Entity CTR pilot (2026-12-31): head Angels/characters only.
   Title gains the cross-language alias (Japanese name outside
   ja, romanised name on ja) and the description becomes a
   direct-answer sentence instead of a heading-word excerpt or
   bare role label. Rollback = empty this set; widening to all
   entities is a separate decision after pilot measurement. */
const ENTITY_PILOT: ReadonlySet<string> = new Set([
  'codex:sahaquiel', 'codex:matarael', 'codex:gaghiel',
  'codex:unit00', 'people:kaworu', 'people:kaji',
  'people:ritsuko', 'people:yui', 'people:keel', 'people:misato',
]);

function entityPilot(item: DetailItem, lang: Lang) {
  if (!ENTITY_PILOT.has(`${item.section}:${item.id}`)) return null;
  const name = stripTags(pickLang(item.titles, lang)).trim();
  const alias = stripTags(
    pickLang(item.titles, lang === 'ja' ? 'en' : 'ja'),
  ).replace(/[（(][^）)]*[）)]/g, '').trim();
  const usableAlias = alias && alias !== name && !name.includes(alias)
    ? alias
    : null;
  const head = usableAlias ? `${name}（${usableAlias}）` : name;
  const summary = stripTags(pickLang(item.descs, lang) || '')
    .replace(/\s+/g, ' ')
    .replace(/^(概要|Overview|Resumen|Aperçu|개요)\s*/, '')
    .replace(/\s*(設定と役割|設定與角色|设定与角色)\s*/g, ' ')
    .trim();
  let desc: string;
  if (item.section === 'codex') {
    const meta = pickLang(dictText(`cx.${item.id}.meta`), lang).trim();
    desc = [meta, summary].filter(Boolean).join('。');
  } else {
    desc = summary ? `${head}: ${summary}` : head;
  }
  return { head, desc };
}

export function detailMetadata(
  item: DetailItem,
  lang: Lang = DEFAULT_LANG,
): EvaMetadata {
  const itemTitle = pickLang(item.titles, lang);
  const summary = pickLang(item.descs, lang) || itemTitle;
  const pilot = entityPilot(item, lang);
  const label = sectionName(item.section, lang);
  const period = item.eventPeriod;
  const date = [period?.start, period?.end].filter(Boolean).join(' – ') || item.publishedAt;
  const repeated = item.section === 'news' && repeatedHeadlines.get(lang)?.has(itemTitle);
  const suffix = item.qualifiers
    ? pickLang(item.qualifiers, lang)
    : item.section === 'collab' ? label : repeated && item.publishedAt;
  /* Entity sections (people/codex/games, music without a qualifier)
     get a title descriptor; a qualifier already describes the page,
     so never stack both. */
  const descriptor = suffix
    ? undefined
    : titleDescriptor(item.section, item.group, lang);
  const title = metaTitle(
    suffix ? itemTitle + ' · ' + suffix : pilot ? pilot.head : itemTitle,
    lang,
    descriptor,
  );
  const desc = metaDescription(pilot
    ? pilot.desc
    : item.section === 'collab'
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
  lang: Lang,
  imageUrl: string,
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
      primaryImageOfPage: absoluteUrl(imageUrl),
      breadcrumb: { '@id': url + '#breadcrumb' },
    },
  ];
  if (item.section === 'people') {
    /* Person node with every language's name as alternateName
       (2026-12-24), so translated name variants resolve to one
       entity. Fictional character: no birthDate etc. invented. */
    const names = [...new Set(
      item.titles.map((t) => stripTags(t ?? '').trim()).filter(Boolean),
    )];
    graph.push({
      '@type': 'Person',
      '@id': url + '#person',
      name: headline,
      alternateName: names.filter((n) => n !== headline),
      description,
      url,
      ...(item.image ? { image: absoluteUrl(item.image) } : {}),
    });
    (graph[0] as Record<string, unknown>).mainEntity = { '@id': url + '#person' };
  }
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
        // Article image follows og:image (16:9 pilot derivative
        // included); records without their own image keep none.
        ...(item.image ? { image: absoluteUrl(imageUrl) } : {}),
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
