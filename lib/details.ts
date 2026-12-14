/**
 * Detail pages for every shareable item: news records, codex cards,
 * impact cards and iconic-scene cards each get an independent static
 * URL (/news/<id>/, /codex/<id>/, /impact/<id>/, /scenes/<id>/) with
 * per-item metadata, so shared links land directly on the content
 * and search engines can index each item. Card HTML is extracted
 * verbatim from the existing content partials / news records — no
 * content changes. Server-only.
 */
import type { Metadata } from 'next';
import news, { newsCardHtml, type NewsRecord } from './news';
import { absoluteUrl, LANGUAGES } from './seo';
import codexHtml from '../content/pages/codex';
import impactHtml from '../content/pages/impact';
import scenesHtml from '../content/pages/scenes';
import peopleHtml from '../content/pages/people';
import episodesCodex from '../data/i18n/episodes-codex.json';
import peopleScenes from '../data/i18n/people-scenes.json';
import scenesDetail from '../data/i18n/scenes-detail.json';
import impactDict from '../data/i18n/impact.json';

export type DetailSection = 'news' | 'codex' | 'impact' | 'scenes' | 'people';

export interface DetailItem {
  section: DetailSection;
  id: string;
  path: string;
  /** Eight-language title / description (dictionary order). */
  titles: string[];
  descs: string[];
  image: string | null;
  date?: string;
  html: string;
}

type Dict = Record<string, string[]>;
const DICT: Dict = Object.assign(
  {},
  episodesCodex,
  peopleScenes,
  scenesDetail,
  impactDict,
) as Dict;

function dictText(key: string): string[] {
  return DICT[key] ?? ['', '', '', key, '', '', '', ''];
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
    path: `/news/${r.id}/`,
    titles: [...r.i18n.t],
    descs: [...r.i18n.short],
    image: r.image
      ? r.image.startsWith('assets/')
        ? '/' + r.image
        : r.image
      : null,
    date: r.date,
    html: newsCardHtml(r, true),
  };
}

function codexItems(): DetailItem[] {
  return extractCards(codexHtml, /<(article)\b[^>]*class="cx"[^>]*>/).flatMap(
    (card) => {
      const idm = card.match(/\bid="cx-([^"]+)"/);
      if (!idm) return [];
      const id = idm[1];
      return [
        {
          section: 'codex' as const,
          id,
          path: `/codex/${id}/`,
          titles: dictText(`cx.${id}.name`),
          descs: dictText(`cx.${id}.desc`).map(stripTags),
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
        path: `/impact/${id}/`,
        titles: dictText(`im.${id}.t`),
        descs: dictText(`im.${id}.p`).map(stripTags),
        image: firstImage(card),
        html: card,
      },
    ];
  });
}

function sceneItems(): DetailItem[] {
  return extractCards(scenesHtml, /<(article)\b[^>]*class="scene"[^>]*>/).flatMap(
    (card) => {
      const km = card.match(/data-i18n="(sc\d+)\.src"/);
      if (!km) return [];
      const id = km[1];
      return [
        {
          section: 'scenes' as const,
          id,
          path: `/scenes/${id}/`,
          titles: dictText(`${id}.src`),
          descs: dictText(`${id}.ctx`).map(stripTags),
          image: firstImage(card),
          html: card,
        },
      ];
    },
  );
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
        path: `/people/${id}/`,
        titles: dictText(`pp.${id}.name`),
        descs: dictText(`pp.${id}.role`).map(stripTags),
        image: firstImage(card),
        html: card,
      },
    ];
  });
}

const ALL: DetailItem[] = [
  ...news.map(newsItem),
  ...codexItems(),
  ...impactItems(),
  ...sceneItems(),
  ...peopleItems(),
];

export function detailItems(section?: DetailSection): DetailItem[] {
  return section ? ALL.filter((d) => d.section === section) : ALL;
}

export function getDetail(
  section: DetailSection,
  id: string,
): DetailItem | null {
  return ALL.find((d) => d.section === section && d.id === id) ?? null;
}

const FALLBACK_IMAGE = '/assets/images/logo.png';

/** Per-item SEO metadata (English default, as elsewhere; the shell
 *  re-applies title/meta in the reader's language from the
 *  data-detail-* attributes rendered by detailPageHtml). */
export function detailMetadata(item: DetailItem): Metadata {
  const title = `${item.titles[3]} | EVA ARCHIVE`;
  const desc = (item.descs[3] || item.titles[3]).slice(0, 300);
  const img = item.image ?? FALLBACK_IMAGE;
  return {
    title,
    description: desc,
    alternates: { canonical: item.path },
    robots: { index: true, follow: true, 'max-image-preview': 'large' },
    openGraph: {
      type: 'article',
      siteName: 'EVA ARCHIVE',
      title,
      description: desc,
      url: absoluteUrl(item.path),
      locale: 'en_US',
      alternateLocale: ['zh_HK', 'yue_HK', 'zh_CN', 'ja_JP', 'ko_KR', 'es_ES', 'fr_FR'],
      images: [{ url: img, alt: item.titles[3] }],
      ...(item.date ? { publishedTime: item.date } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: desc,
      images: [img],
    },
  };
}

export function detailJsonLd(item: DetailItem): object {
  const url = absoluteUrl(item.path);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url + '#webpage',
        url,
        name: item.titles[3],
        description: (item.descs[3] || '').slice(0, 300),
        inLanguage: [...LANGUAGES],
        isPartOf: { '@type': 'WebSite', name: 'EVA ARCHIVE', url: absoluteUrl('/') },
        primaryImageOfPage: absoluteUrl(item.image ?? FALLBACK_IMAGE),
        breadcrumb: { '@id': url + '#breadcrumb' },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': url + '#breadcrumb',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'EVA ARCHIVE', item: absoluteUrl('/') },
          {
            '@type': 'ListItem',
            position: 2,
            name: item.section,
            item: absoluteUrl(`/${item.section}/`),
          },
          { '@type': 'ListItem', position: 3, name: item.titles[3], item: url },
        ],
      },
    ],
  };
}

/** Detail page body: the item's own card inside the parent view's
 *  section shell, with a back link to the listing. The data-detail-*
 *  attributes carry eight-language title/description/image so the
 *  shell can localise document meta on language switch. */
export function detailPageHtml(item: DetailItem): string {
  const titles = escAttr(JSON.stringify(item.titles));
  const descs = escAttr(JSON.stringify(item.descs.map((d) => d.slice(0, 300))));
  const img = escAttr(item.image ?? FALLBACK_IMAGE);
  return (
    `<section class="view detailview" id="view-${item.section}" ` +
    `data-detail-titles="${titles}" data-detail-descs="${descs}" data-detail-image="${img}">` +
    `<div class="wrap">` +
    `<p class="detailback"><a class="offbtn" href="/${item.section}/">← EVA ARCHIVE</a></p>` +
    `<div class="detailcard">${item.html}</div>` +
    `</div></section>`
  );
}
