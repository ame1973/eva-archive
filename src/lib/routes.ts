/**
 * Astro route rendering data. Page body HTML
 * comes from lib/pages.ts getPage / lib/details.ts detailPageHtml;
 * metadata from pageMetadata / detailMetadata; JSON-LD from
 * pageJsonLdFor / detailJsonLd. Server-only (build time).
 */
import { escAttr } from '../../lib/details/text';
import { guideLinks } from '../../lib/guides';
import { getPage, pageJsonLdFor, pageMetadata } from '../../lib/pages';
import news, { NEWS_PAGES, NEWS_PER_PAGE } from '../../lib/news';
import { PARTNER_PATH } from '../../lib/config';
import { partnerGroups, partnerIndexHtml } from '../../lib/collab-partners';
import collab, {
  firstCollabBatch,
  collabSortDate,
  collabCategoryBatch,
  COLLAB_CATEGORY_PAGES,
  collabCategoryKey,
  collabCategoryPageHtml,
  collabCategoryPath,
  COLLAB_YEAR_INDEX_PATH,
  collabYearGroup,
  collabYearGroups,
  collabYearIndexHtml,
  collabYearPageHtml,
  collabYearPath,
  type CollabCategory,
} from '../../lib/collab';
import { localizeHtml } from '../../lib/localize';
import { uncroppedCardImages } from '../../lib/card-images';
import impactDict from '../../data/i18n/impact.json';
import {
  detailItems,
  detailJsonLd,
  detailMetadata,
  detailParent,
  detailPageHtml,
  getDetail,
  linkArchiveViews,
  type DetailSection,
} from '../../lib/details';
import { absoluteUrl, metaDescription, pageJsonLd, siteName } from '../../lib/seo';
import { slugFor } from '../../lib/slugs';
import { localizedPath, pickLang, type Lang } from '../../lib/locale';
import type { EvaMetadata } from '../../lib/metadata';
import { SPOIL_DT_KEYS, SPOIL_KEYS } from '../../lib/spoil-keys';
import {
  ENTITY_LINK_DETAIL_SECTIONS,
  ENTITY_LINK_RECORD_CAP,
  ENTITY_LINK_VIEWS,
  linkEntities,
} from '../../lib/entity-links';

export { DETAIL_SECTIONS } from '../../lib/config';


/**
 * Slim the server-localised body HTML for the Astro build.
 *
 * Language switching is a full-page navigation to the locale URL,
 * so the data-i18n keys once used for in-page
 * re-translation are dead weight here (several KB per page across
 * tens of thousands of pages). The runtime hooks that remain:
 * spoiler marking (lib/spoil-keys), the news list heading
 * (nw.listHead, rewritten per category), episode numbers
 * (summary [data-i18n$=".no"]) and scene share URLs (sc<N>.src).
 * data-search duplicated the search shards and has no reader.
 */
const KEEP_I18N = (key: string): boolean =>
  SPOIL_KEYS.has(key) ||
  SPOIL_DT_KEYS.has(key) ||
  key === 'nw.listHead' ||
  key.endsWith('.no') ||
  /^sc\d+\.src$/.test(key);

export function slimHtml(html: string): string {
  return html
    /* Cover and list backdrops reuse the image's src. Leave
       promoted .bgon cards inline so they paint before the client runs. */
    .replace(
      /(<figure(?: class="cardimg(?: detailcover)?")?) style="--img:url\('([^']+)'\)"(?=>(?:<a class="cardimglink" [^>]*>)?<img src="\2")/g,
      '$1 data-bg',
    )
    .replace(/\sdata-search="[^"]*"/g, '')
    .replace(/\sdata-i18n-(?:aria|ph|alt|h)="[^"]*"/g, '')
    .replace(/\sdata-i18n="([^"]*)"/g, (whole, key: string) =>
      KEEP_I18N(key) ? whole : '',
    )
    /* Card templates are indented template literals; the newline
       indentation between tags is dead weight across tens of
       thousands of pages (compressHTML does not touch set:html
       bodies). Only whitespace containing a newline is collapsed,
       so meaningful inline spacing is preserved. */
    .replace(/>\s*\n\s*</g, '><')
    /* Bare <span> wrappers the i18n layer used for in-page
       re-translation, in the card patterns where no CSS or
       runtime hook targets the inner span. Text-only content. */
    .replace(
      /(<span class="(?:regiontag|klabel)">)<span>([^<]*)<\/span>/g,
      '$1$2',
    )
    .replace(/<figcaption><span>([^<]*)<\/span><\/figcaption>/g, '<figcaption>$1</figcaption>')
    .replace(/(<li>)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/(<a class="cardtitlelink"[^>]*>)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/(<p class="newsbody">)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/(<h3>|<h1 class="detailh1">)<span>([^<]*)<\/span>/g, '$1$2')
    .replace(/<h3 class="newshead">([\s\S]*?)<\/h3>/, '<h2 class="newshead minor">$1</h2>')
    .replace(/<h3>(<a class="cardtitlelink" href="[^"]*\/collab\/[^"]+"[^>]*>[\s\S]*?<\/a>)<\/h3>/g,
      '<h2 class="minor cardheading">$1</h2>');
}

export interface RenderedPage {
  /** View id the client runtime wires (people details wire codex). */
  runtimeView: string;
  /** View id the shell highlights (section for detail pages). */
  shellView: string;
  html: string;
  metadata: EvaMetadata;
  jsonLd: object[];
  newsPage?: number;
  /** Detail-page breadcrumb leaf (the item's own title); the
   *  section level above it links back to the listing. */
  crumbTitle?: string;
  prevHref?: string | null;
  nextHref?: string | null;
  /** Detail / news-pagination pages: essential SEO head only, shell
   *  injected from the cached per-language asset (see BaseLayout). */
  slim?: boolean;
}


/**
 * Concise JSON-LD for slim pages: keep the WebPage identity
 * (name, language, publish date, primaryImageOfPage) and the
 * breadcrumb trail, drop the @id/url duplication, description
 * and isPartOf (canonical and meta description already carry
 * those). primaryImageOfPage must stay: it is the same image
 * as og:image, but a search result thumbnail is not guaranteed
 * to follow og:image, so this is the second explicit signal
 * naming the page's main image — never drop it to save bytes.
 * Article/Event nodes (news/collab/impact detail pages) survive
 * in compact form: a @graph of WebPage + Article (+ Event) +
 * BreadcrumbList, with the Organization inlined as
 * author/publisher instead of a separate node — at ~37k detail
 * pages the inlined form is smaller than @id references plus a
 * node definition. View pages keep the full graph from
 * lib/seo.ts; listing pages have no Article node and keep the
 * single-object form.
 */
export function conciseJsonLd(data: object): object {
  const graph = (data as { '@graph'?: Record<string, unknown>[] })['@graph'];
  if (!Array.isArray(graph)) return data;
  const page = graph.find((node) => ['WebPage', 'CollectionPage'].includes(String(node['@type'])));
  if (!page) return data;
  const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList');
  const article = graph.find((node) => node['@type'] === 'Article');
  const event = graph.find((node) => node['@type'] === 'Event');
  const org = graph.find((node) => node['@type'] === 'Organization');
  const itemList = graph.find((node) => node['@type'] === 'ItemList');
  const person = graph.find((node) => node['@type'] === 'Person');
  const breadcrumb = crumbs
    ? {
        '@type': 'BreadcrumbList',
        /* Section + current page only: the home item repeats the
           site name and root URL in every detail page. */
        itemListElement: (
          crumbs.itemListElement as Record<string, unknown>[]
        )
          .slice(-2)
          .map((item, i, all) => {
            const entry: Record<string, unknown> = {
              '@type': 'ListItem',
              position: i + 1,
              name: item.name,
            };
            /* The current page's own URL is the canonical; Google
               accepts a breadcrumb whose last item omits `item`. */
            if (i < all.length - 1) entry.item = item.item;
            return entry;
          }),
      }
    : undefined;
  const webPage: Record<string, unknown> = {
    '@type': page['@type'],
    name: page.name,
    inLanguage: page.inLanguage,
  };
  if (page.datePublished) webPage.datePublished = page.datePublished;
  if (page.primaryImageOfPage)
    webPage.primaryImageOfPage = page.primaryImageOfPage;
  if (!article) {
    if (itemList || person) {
      if (page['@type'] === 'CollectionPage') {
        webPage.url = page.url;
        webPage.description = page.description;
      }
      if (page.mainEntity) webPage.mainEntity = page.mainEntity;
      return {
        '@context': 'https://schema.org',
        '@graph': [
          webPage,
          ...(person ? [person] : []),
          ...(itemList ? [itemList] : []),
          ...(breadcrumb ? [breadcrumb] : []),
        ],
      };
    }
    const out: Record<string, unknown> = {
      '@context': 'https://schema.org',
      ...webPage,
    };
    if (page['@type'] === 'CollectionPage') {
      out.url = page.url;
      out.description = page.description;
    }
    if (breadcrumb) out.breadcrumb = breadcrumb;
    return out;
  }
  const author = org
    ? { '@type': 'Organization', name: org.name, url: org.url }
    : article.author;
  const publisher = org
    ? {
        '@type': 'Organization',
        name: org.name,
        url: org.url,
        ...(org.logo ? { logo: org.logo } : {}),
      }
    : article.publisher;
  const compactArticle: Record<string, unknown> = {
    '@type': 'Article',
    headline: article.headline,
    description: article.description,
    inLanguage: article.inLanguage,
    mainEntityOfPage: page.url,
    isPartOf: article.isPartOf,
    author,
    publisher,
  };
  if (article.image) compactArticle.image = article.image;
  if (article.datePublished)
    compactArticle.datePublished = article.datePublished;
  if (article.dateModified) compactArticle.dateModified = article.dateModified;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      webPage,
      compactArticle,
      ...(event ? [event] : []),
      ...(breadcrumb ? [breadcrumb] : []),
    ],
  };
}


/* Detail sidebar is discovery content, identical in structure on
 * every page of a section: shipping its ~4.4KB of picks in each
 * detail page cost ~152MB of dist. Slim pages carry the empty
 * lazy placeholder detailPageHtml emits directly; the runtime
 * builds the same blocks from the /data/side/<lang>/<section>.json
 * pools. No-JS readers keep the card, related cross-links and
 * sources. */

/** The first card image on a list page is the LCP candidate:
 *  promote it out of lazy loading (the rest stay lazy). */
function promoteFirstImage(html: string): string {
  const first = html.replace(
    'loading="lazy"',
    'loading="eager" fetchpriority="high"',
  );
  // The first visible card's backdrop can itself be the LCP element.
  return first.replace(/<div class="cardimgs(?: two)?">[\s\S]*?<\/div>|<figure class="cardimg" style="--img:[^>]+>/, (card) =>
    card.replaceAll('loading="lazy"', 'loading="eager" fetchpriority="high"')
      .replaceAll('<figure style=', '<figure class="bgon" style=')
      .replace('class="cardimg"', 'class="cardimg bgon"'),
  );
}


/** ItemList entries for card-list hub views (2026-12-24). */
function viewItems(
  view: string,
  lang: Lang,
): { name: string; url: string }[] | undefined {
  const sections: Record<string, DetailSection> = {
    people: 'people', codex: 'codex', scenes: 'scenes',
    games: 'games', impact: 'impact', music: 'music',
  };
  const section = sections[view];
  if (view === 'collab') {
    return firstCollabBatch.map((record) => ({
      name: pickLang(record.i18n.t, lang),
      url: localizedPath(`/collab/${slugFor('collab', record.id)}/`, lang),
    }));
  }
  if (view === 'news') {
    return detailItems('news').slice(0, NEWS_PER_PAGE).map((item) => ({
      name: pickLang(item.titles, lang),
      url: localizedPath(item.path, lang),
    }));
  }
  if (!section && view !== 'glossary') return undefined;
  const entries = view === 'glossary' || view === 'codex'
    ? detailItems('codex').filter((item) => detailParent(item) === view)
    : detailItems(section);
  return entries.map((item) => ({
    name: pickLang(item.titles, lang),
    url: localizedPath(item.path, lang),
  }));
}

export function renderView(view: string, lang: Lang): RenderedPage | null {
  const page = getPage(view, lang);
  if (!page) return null;
  const body = slimHtml(
    view === 'home' ? page.html : promoteFirstImage(page.html),
  );
  return {
    runtimeView: view,
    shellView: view,
    /* Editorial prose: first mention of a person/codex/scene
       entity links to its detail page (lib/entity-links.ts). */
    html: guideLinks(linkArchiveViews(
      ENTITY_LINK_VIEWS.has(view) ? linkEntities(body, lang) : body, view, lang,
    ), view, lang),
    metadata: pageMetadata(view, undefined, lang),
    jsonLd: [pageJsonLdFor(view, lang, viewItems(view, lang))],
  };
}

export function renderDetail(
  section: DetailSection,
  id: string,
  lang: Lang,
): RenderedPage | null {
  const item = getDetail(section, id);
  if (!item) return null;
  const metadata = detailMetadata(item, lang);
  const body = slimHtml(
    detailPageHtml(item, lang)
      .replace(/<h4>(.*?)<\/h4>/gs, '<h2 class="minor">$1</h2>'),
  ).replace(
      /* The detail card's first image is the page hero: lazy
         loading it only delays LCP. List cards keep lazy. */
      / loading="lazy"(?: decoding="async")?/,
      ' fetchpriority="high" decoding="async"',
    );
  const plainTitle = (text: string) => text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const title = plainTitle(pickLang(item.titles, lang));
  const heading = body.match(/<h1 class="detailh1">([\s\S]*?)<\/h1>/)?.[1];
  return {
    runtimeView: section === 'people' ? 'codex' : section,
    shellView: detailParent(item),
    /* Detail prose links other entities' first mentions; never
       the page's own entity. News/collab/impact cap at 8. */
    html: ENTITY_LINK_DETAIL_SECTIONS.has(section)
      ? linkEntities(body, lang, {
          selfId: `${section}:${item.id}`,
          maxLinks:
            section === 'news' || section === 'collab' || section === 'impact'
              ? ENTITY_LINK_RECORD_CAP
              : undefined,
        })
      : body,
    metadata,
    jsonLd: [conciseJsonLd(detailJsonLd(item, lang, metadata.openGraph.images[0].url))],
    // The client can read identical titles from the localized heading.
    crumbTitle: heading && plainTitle(heading) === escAttr(title) ? undefined : title,
    slim: true,
  };
}

function listingMetadata(base: EvaMetadata, lang: Lang, name: string, description: string): EvaMetadata {
  description = metaDescription(description, lang);
  const title = name + (lang === 'en' ? ' | ' : '｜') + siteName(lang);
  return {
    ...base, title, description,
    openGraph: { ...base.openGraph, title, description },
    twitter: { ...base.twitter, title, description },
  };
}

function listingGraph(
  view: string,
  lang: Lang,
  metadata: EvaMetadata,
  items?: { name: string; url: string }[],
) {
  return conciseJsonLd(pageJsonLd({
    view, lang, name: metadata.title, description: metadata.description,
    path: metadata.alternates.canonical, image: metadata.openGraph.images[0].url,
    items,
  }));
}

/** News listing page N (1 is also served at /news/). Each pagination
 *  page self-canonicalises with hreflang to the same page in every
 *  language. */
export function renderNewsPage(
  pageNumber: number,
  lang: Lang,
): RenderedPage | null {
  if (
    !Number.isInteger(pageNumber) ||
    pageNumber < 1 ||
    pageNumber > NEWS_PAGES
  ) {
    return null;
  }
  const content = getPage('news', lang, pageNumber)!;
  const pagePath = (n: number) =>
    localizedPath(n <= 1 ? '/news/' : `/news/${n}/`, lang);
  const base =
    pageNumber <= 1
      ? pageMetadata('news', '/news/', lang)
      : pageMetadata('news', `/news/${pageNumber}/`, lang);
  const offset = (pageNumber - 1) * NEWS_PER_PAGE;
  const entries = news.slice(offset, offset + NEWS_PER_PAGE);
  const dates = [entries.at(-1)?.publishedAt, entries[0]?.publishedAt].filter(Boolean).join(' – ');
  const name = base.title.split(/ \| |｜/)[0] + ' · ' + pageNumber;
  const metadata = pageNumber === 1 ? base : listingMetadata(base, lang,
    name + ' · ' + dates, [dates, ...entries.slice(0, 2).map((entry) => pickLang(entry.i18n.t, lang))].join(' · '));
  return {
    runtimeView: 'news',
    shellView: 'news',
    html: slimHtml(promoteFirstImage(content.html)),
    metadata,
    jsonLd: [listingGraph('news', lang, metadata, entries.map((entry) => ({
      name: pickLang(entry.i18n.t, lang),
      url: localizedPath(`/news/${slugFor('news', entry.id)}/`, lang),
    })))],
    slim: true,
    newsPage: pageNumber,
    prevHref:
      pageNumber > 1 ? absoluteUrl(pagePath(pageNumber - 1)) : null,
    nextHref:
      pageNumber < NEWS_PAGES
        ? absoluteUrl(pagePath(pageNumber + 1))
        : null,
  };
}

/** Static collab category listing page N (1 is /collab/<cat>/).
 *  Self-canonical with hreflang to the same page in every
 *  language, like news pagination; every collab record is
 *  reachable through these pages' real links. */
export function renderCollabCategoryPage(
  cat: CollabCategory,
  pageNumber: number,
  lang: Lang,
): RenderedPage | null {
  const pages = COLLAB_CATEGORY_PAGES[cat];
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pages) {
    return null;
  }
  const label = pickLang(
    (impactDict as Record<string, string[]>)[collabCategoryKey(cat)],
    lang,
  );
  const base = pageMetadata('collab', collabCategoryPath(cat, pageNumber), lang);
  const category = label + (pageNumber > 1 ? ' · ' + pageNumber : '');
  const name = category + ' · ' + base.title.split(/ \| |｜/)[0];
  const pageRecords = collabCategoryBatch(cat, pageNumber);
  /* Description is the category scope intro, not example card
     titles (2026-12-24). */
  const intro = pickLang(
    (impactDict as Record<string, string[]>)[`co.intro.${cat}`] ?? [],
    lang,
  );
  const dates = pageRecords.map(collabSortDate).filter(Boolean);
  const range = [...new Set([dates.at(-1), dates[0]])].filter(Boolean).join(' – ');
  const description = pageNumber === 1 ? intro : [category, range, intro].filter(Boolean).join(' · ');
  const metadata = listingMetadata(base, lang, name, description || category);
  const pagePath = (n: number) =>
    localizedPath(collabCategoryPath(cat, n), lang);
  return {
    runtimeView: 'collab',
    shellView: 'collab',
    html: slimHtml(
      promoteFirstImage(
        localizeHtml(
          uncroppedCardImages(collabCategoryPageHtml(cat, pageNumber, pageRecords)),
          lang,
        ),
      ),
    ),
    metadata,
    jsonLd: [listingGraph('collab', lang, metadata, pageRecords.map((item) => ({
      name: pickLang(item.i18n.t, lang),
      url: localizedPath(`/collab/${slugFor('collab', item.id)}/`, lang),
    })))],
    slim: true,
    crumbTitle: label,
    prevHref:
      pageNumber > 1 ? absoluteUrl(pagePath(pageNumber - 1)) : null,
    nextHref:
      pageNumber < pages ? absoluteUrl(pagePath(pageNumber + 1)) : null,
  };
}

/** Static collab year-archive page (/collab/year/<yyyy>/ and the
 *  combined 2012-and-before page). Self-canonical with hreflang
 *  to the same year in every language, like category pages.
 *  Title/H1 carry the core terms per language (co.yearTitle). */
export function renderCollabYearPage(
  key: string,
  lang: Lang,
): RenderedPage | null {
  const group = collabYearGroup(key);
  if (!group) return null;
  const dict = impactDict as Record<string, string[]>;
  const name = (
    group.year === null
      ? pickLang(dict['co.yearEarlyTitle'], lang)
      : pickLang(dict['co.yearTitle'], lang).replace(
          '{year}',
          String(group.year),
        )
  );
  const count = group.records.length + group.undated.length;
  const examples = group.records
    .slice(0, 2)
    .map((item) => pickLang(item.i18n.t, lang));
  const description = [
    pickLang(dict['co.yearDesc'], lang).replace('{count}', String(count)),
    ...examples,
  ].join(' · ');
  const base = pageMetadata('collab', collabYearPath(key), lang);
  const metadata = listingMetadata(base, lang, name, description);
  const html = slimHtml(
    localizeHtml(collabYearPageHtml(key), lang),
  ).replaceAll('{year}', String(group.year ?? ''));
  /* Chronicle movement: prev = older year, next = newer year,
     matching the in-page trail. */
  const groups = collabYearGroups();
  const index = groups.findIndex((g) => g.key === key);
  const newer = index > 0 ? groups[index - 1] : null;
  const older =
    index >= 0 && index < groups.length - 1 ? groups[index + 1] : null;
  return {
    runtimeView: 'collab',
    shellView: 'collab',
    html,
    metadata,
    jsonLd: [listingGraph('collab', lang, metadata,
      [...group.records, ...group.undated].map((item) => ({
        name: pickLang(item.i18n.t, lang),
        url: localizedPath(`/collab/${slugFor('collab', item.id)}/`, lang),
      })))],
    slim: true,
    crumbTitle:
      group.year === null
        ? pickLang(dict['co.yearEarlyChip'], lang)
        : String(group.year),
    prevHref: older
      ? absoluteUrl(localizedPath(collabYearPath(older.key), lang))
      : null,
    nextHref: newer
      ? absoluteUrl(localizedPath(collabYearPath(newer.key), lang))
      : null,
  };
}

export function renderPartnerIndex(lang: Lang): RenderedPage {
  const index = partnerGroups(collab);
  const name = pickLang(impactDict['co.partners'], lang);
  const total = pickLang(impactDict['co.partnerTotal'], lang)
    .replace('{partners}', index.total.toLocaleString(lang))
    .replace('{records}', index.count.toLocaleString(lang));
  const description = pickLang(impactDict['co.partnerDesc'], lang) + ' · ' + total;
  const metadata = listingMetadata(pageMetadata('collab', PARTNER_PATH, lang), lang, name, description);
  return {
    runtimeView: 'collab',
    shellView: 'collab',
    html: slimHtml(partnerIndexHtml(index, lang, total)),
    metadata,
    jsonLd: [listingGraph('collab', lang, metadata)],
    slim: true,
    crumbTitle: name,
  };
}

/** Chronicle index page (/collab/year/): decade-grouped entry
 *  to every year page. Self-canonical with hreflang, ItemList
 *  of the year pages. */
export function renderCollabYearIndexPage(lang: Lang): RenderedPage {
  const dict = impactDict as Record<string, string[]>;
  const groups = collabYearGroups();
  const total = groups.reduce(
    (sum, g) => sum + g.records.length + g.undated.length,
    0,
  );
  const name = pickLang(dict['co.chronicleTitle'], lang);
  const description = [
    pickLang(dict['co.chronicleDesc'], lang),
    pickLang(dict['co.chronicleTotal'], lang).replace('{count}', String(total)),
  ].join(' · ');
  const base = pageMetadata('collab', COLLAB_YEAR_INDEX_PATH, lang);
  const metadata = listingMetadata(base, lang, name, description);
  const html = slimHtml(
    localizeHtml(collabYearIndexHtml(), lang),
  ).replaceAll('{count}', String(total));
  return {
    runtimeView: 'collab',
    shellView: 'collab',
    html,
    metadata,
    jsonLd: [listingGraph('collab', lang, metadata,
      groups.map((group) => ({
        name:
          group.year === null
            ? pickLang(dict['co.yearEarlyTitle'], lang)
            : pickLang(dict['co.yearTitle'], lang).replace(
                '{year}',
                String(group.year),
              ),
        url: localizedPath(collabYearPath(group.key), lang),
      })))],
    slim: true,
    crumbTitle: pickLang(dict['co.chronicle'], lang),
  };
}
