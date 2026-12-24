import { SITE_URL } from '../config';
import { eva } from '../eva';
import { localizedPath } from '../locale';
import { shortUrl } from '../shortlinks';

export interface ShareData {
  section: string;
  title: string;
  excerpt: string;
  /** Optional social caption, distinct from the text printed on the card. */
  caption?: string;
  image: string | null;
  url: string;
  /** Short link encoded in the QR code (detail records only);
   *  the share copy keeps the full detail URL. */
  short?: string;
  /** Dialogue/quote shown prominently (famous scenes). */
  quote?: string;
}

export function clean(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

/** Independent detail URL for the card (SEO + share landing page). */
function detailPath(card: Element, section: string): string {
  /* List cards link title/cover to the detail page; that href
     (minus any locale prefix) is the share landing URL. */
  for (const sel of ['a.cardtitlelink[href]', 'a.cardimglink[href]']) {
    const href = card.querySelector<HTMLAnchorElement>(sel)?.getAttribute('href') ?? '';
    const unprefixed = href.replace(/^\/(?:zh-Hant|yue|zh-Hans|ja|ko|es|fr)(?=\/)/, '');
    if (/^\/(?:news|codex|impact|collab|scenes|people|games|music)\/[^/]+\/$/.test(unprefixed))
      return unprefixed;
  }
  /* Detail page: the card is the page itself and carries no
     self-link, so the current URL is its detail URL. (Falling
     back to the section listing here was the wrong-link bug.) */
  if (card.closest('.detailcard')) {
    const here = location.pathname.replace(/^\/(?:zh-Hant|yue|zh-Hans|ja|ko|es|fr)(?=\/)/, '');
    if (new RegExp(`^/${section}/[^/]+/$`).test(here)) return here;
  }
  return `/${section}/`;
}

/** Record id from the card markup, for the short-link code.
 *  Each section stamps its id differently; detail pages keep the
 *  same card markup, so this works on list and detail alike. */
function recordId(card: Element, section: string): string | null {
  const attr = (name: string) =>
    card.getAttribute(name) || card.querySelector(`[${name}]`)?.getAttribute(name) || null;
  if (section === 'music') return attr('data-music-id');
  if (section === 'games') return attr('data-game-id');
  if (section === 'news') return attr('data-news-id');
  if (section === 'collab') return attr('data-collab-id');
  if (section === 'codex') return card.id.replace(/^cx-/, '') || null;
  if (section === 'people') return card.id.replace(/^p-/, '') || null;
  if (section === 'scenes') {
    const m = card.innerHTML.match(/data-i18n="(sc\d+)\.src"/);
    return m ? m[1] : null;
  }
  if (section === 'impact') {
    const m = card.innerHTML.match(/data-i18n="im\.([a-z]+\d+)\.t"/);
    return m ? m[1] : null;
  }
  return null;
}

export function extract(card: Element, section: string): ShareData {
  const title =
    clean(card.querySelector('.detailh1, .cardheading, h3')) ||
    clean(card.querySelector('h2')) ||
    clean(card.querySelector('.src')) ||
    'EVA ARCHIVE';
  /* Excerpt is the record's summary field. Detail pages do not
     render it in the body, so scraping paragraphs here picked
     a body detail paragraph instead (the longest one) — never
     reintroduce that. The summary already ships in the detail
     page head at zero extra bytes: JSON-LD Article description
     (news/collab/impact, exact summary) or the meta
     description (other sections; collab prefixes label and
     date, repeated-headline news prefixes the date — strip
     those). Stamping it into every card instead pushed the
     Pages archive over its 950 MB gate. List cards render the
     summary visibly (news .newsbody, collab .shortdesc); that
     paragraph is the summary there. Last fallback is the first
     substantive paragraph, never the longest. */
  const detailSummary = ((): string => {
    if (!card.closest('.detailcard')) return '';
    for (const script of document.querySelectorAll(
      'script[type="application/ld+json"]',
    )) {
      try {
        const graph = JSON.parse(script.textContent || '')['@graph'] ?? [];
        const article = graph.find(
          (node: { '@type'?: string }) => node['@type'] === 'Article',
        );
        if (article?.description) return String(article.description).trim();
      } catch {
        /* not JSON-LD we can use */
      }
    }
    let meta =
      document
        .querySelector('meta[name="description"]')
        ?.getAttribute('content')
        ?.trim() || '';
    if (section === 'collab') {
      const parts = meta.split(' · ');
      if (parts.length >= 3 && /\d{4}/.test(parts[1]))
        meta = parts.slice(2).join(' · ');
    }
    return meta.replace(/^\d{4}-\d{2}-\d{2} · /, '');
  })();
  const listSummary = clean(card.querySelector('p.newsbody, p.shortdesc'));
  const fallback =
    detailSummary ||
    (listSummary && !listSummary.startsWith(title) ? listSummary : '') ||
    Array.from(card.querySelectorAll('p'))
      .filter(
        (p) =>
          !p.classList.contains('newsmeta') &&
          !p.classList.contains('regionline') &&
          !p.classList.contains('orgline') &&
          !p.classList.contains('org') &&
          !p.classList.contains('src') &&
          !p.closest('.dateline'),
      )
      .map((p) => clean(p))
      .find((x) => x.length > 20 && !x.startsWith(title)) || '';
  const excerpt =
    detailSummary || listSummary
      ? fallback
      : fallback.length > 220
        ? fallback.slice(0, 220).replace(/\s+\S*$/, '') + '…'
        : fallback;
  const img = card.querySelector('img');
  const quote =
    section === 'scenes'
      ? clean(card.querySelector('blockquote')) +
        (clean(card.querySelector('.zh')) ? '\n' + clean(card.querySelector('.zh')) : '')
      : undefined;
  return {
    section,
    title,
    excerpt,
    image: img ? img.getAttribute('src') : null,
    url: SITE_URL + localizedPath(detailPath(card, section), eva.lang),
    short: (() => {
      const id = recordId(card, section);
      return id ? shortUrl(section, id, eva.lang) : undefined;
    })(),
    quote,
  };
}

export function shareText(d: ShareData): string {
  if (d.caption) return [d.caption, d.url].join('\n\n');
  return [`${d.title}`, d.quote, d.excerpt, 'EVA ARCHIVE', d.url].filter(Boolean).join('\n\n');
}
