/**
 * Server-side localisation of page HTML for locale-prefixed routes.
 *
 * The content partials carry data-i18n keys (some elements empty);
 * the swap to the URL's language — English included — is done at
 * build time so first paint, crawlers and no-JS readers all get the
 * final text and the browser bundle needs no content dictionary.
 * Server-only: news-record strings come from data/news.
 */
import ui from '../data/i18n/ui.json';
import homeStory from '../data/i18n/home-story.json';
import episodesCodex from '../data/i18n/episodes-codex.json';
import peopleScenes from '../data/i18n/people-scenes.json';
import analysis from '../data/i18n/analysis.json';
import pilgrimageManga from '../data/i18n/pilgrimage-manga.json';
import rebuild from '../data/i18n/rebuild.json';
import episodesDetail from '../data/i18n/episodes-detail.json';
import scenesDetail from '../data/i18n/scenes-detail.json';
import behindNewsQuiz from '../data/i18n/behind-news-quiz.json';
import impact from '../data/i18n/impact.json';
import musicDict from '../data/i18n/music.json';
import news from './news';
import {
  eventPeriodLocalized,
  formatLocalizedDate,
} from './dates';
import collab from './collab';
import { OTHER_IMAGES_LABEL, structureCollabBody } from './collab-body';
import { DEFAULT_LANG, langIndex, localizedPath, type Lang } from './locale';
import { resolveDetailSegment, resolveInternalPath } from './slugs';
import { extArrowHtml } from './icons';

type Dict = Record<string, readonly string[]>;

const DICT: Dict = Object.assign(
  {},
  ui,
  homeStory,
  episodesCodex,
  peopleScenes,
  analysis,
  pilgrimageManga,
  rebuild,
  episodesDetail,
  scenesDetail,
  behindNewsQuiz,
  impact,
  musicDict,
) as Dict;

/* News-record strings (nw.r.*), derived from data/news records so
   adding news stays add-record-only. */
for (const record of news) {
  for (const [suffix, values] of Object.entries(record.i18n)) {
    DICT[`nw.r.${record.id}.${suffix}`] = values;
  }
  /* Date rule (lib/dates.ts): the card date is publishedAt (the
     earliest source date); an explicit publishedAt overrides the
     legacy i18n.date display, and the event period gets its own
     string so it is never rendered as the publish date. */
  if (record.publishedAt) {
    DICT[`nw.r.${record.id}.date`] = formatLocalizedDate(
      record.publishedAt,
    );
  }
  if (record.eventPeriod) {
    DICT[`nw.r.${record.id}.eventPeriod`] = eventPeriodLocalized(
      record.eventPeriod,
    );
  }
}

/* Collaboration-record strings (im.<id>.*), derived from
   data/collab records so adding a collaboration stays
   add-record-only. */
for (const record of collab) {
  for (const [suffix, values] of Object.entries(record.i18n)) {
    DICT[`im.${record.id}.${suffix}`] = values;
  }
  /* Detail body: heading hierarchy, TOC on long cards and
     stage-inline galleries (lib/collab-body.ts). The stored
     record text stays flat; structure is render-time only. */
  DICT[`im.${record.id}.p`] = record.i18n.p.map((_, langIdx) =>
    structureCollabBody(record, langIdx),
  );
  DICT[`im.${record.id}.otherimgs`] = OTHER_IMAGES_LABEL;
  if (record.publishedAt) {
    DICT[`im.${record.id}.publishedAt`] = formatLocalizedDate(
      record.publishedAt,
    );
  }
  if (record.eventPeriod) {
    DICT[`im.${record.id}.eventPeriod`] = eventPeriodLocalized(
      record.eventPeriod,
    );
  }
}

export function dictText(key: string): string[] {
  return [...(DICT[key] ?? ['', '', '', key, '', '', '', ''])];
}

export function dictValue(key: string, lang: Lang): string | null {
  const entry = DICT[key];
  if (!entry) return null;
  return entry[langIndex(lang)] || entry[langIndex(DEFAULT_LANG)] || '';
}

function escAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Replace the inner HTML of every element carrying data-i18n with
   that key's text in `lang`, mirroring applyLangToDocument (an
   outer keyed element wins over keyed descendants, which it
   replaces wholesale). */
function localizeInnerHtml(html: string, lang: Lang): string {
  const openRe =
    /<([a-zA-Z][\w-]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>/g;
  let out = '';
  let copied = 0;
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(html)) !== null) {
    const [openTag, tag, key] = match;
    if (openTag.endsWith('/>')) continue;
    const value = dictValue(key, lang);
    if (value == null) continue;
    /* Find the matching close tag, counting nested same-name tags. */
    const tagRe = new RegExp(`<${tag}\\b[^>]*>|</${tag}\\s*>`, 'g');
    tagRe.lastIndex = match.index;
    let depth = 0;
    let closeStart = -1;
    let closeEnd = -1;
    let token: RegExpExecArray | null;
    while ((token = tagRe.exec(html)) !== null) {
      if (token[0].startsWith('</')) {
        depth -= 1;
        if (depth === 0) {
          closeStart = token.index;
          closeEnd = tagRe.lastIndex;
          break;
        }
      } else if (!token[0].endsWith('/>')) {
        depth += 1;
      }
    }
    if (closeStart < 0) continue;
    const text = key.endsWith('.full')
      ? value.replace(/\n\n+/g, '<br><br>')
      : value;
    out += html.slice(copied, match.index) + openTag + text;
    copied = closeStart;
    openRe.lastIndex = closeEnd;
    /* The close tag itself is copied by the next slice. */
    out += html.slice(closeStart, closeEnd);
    copied = closeEnd;
  }
  return out + html.slice(copied);
}

const ATTR_KEYS: [string, string][] = [
  ['data-i18n-aria', 'aria-label'],
  ['data-i18n-ph', 'placeholder'],
  ['data-i18n-alt', 'alt'],
  ['data-i18n-h', 'data-h'],
  ['data-copykey', 'data-copy'],
  /* Share-card excerpt: the record's summary string, localised
     into data-share-excerpt at build time so lib/share/data.ts
     never scrapes body paragraphs for the card intro. */
  ['data-i18n-share', 'data-share-excerpt'],
];

/* Localise keyed attributes and point internal links at the same
   language's URL space. Asset and generated-file URLs stay put. */
function localizeAttributes(html: string, lang: Lang): string {
  return html.replace(/<[a-zA-Z][^>]*>/g, (tag) => {
    let next = tag;
    /* News cards without a source image carry the brand OG card
       as their cover (lib/news.ts); point it at this route's
       language card, in both the <img src> and the figure's
       blurred-backdrop --img. */
    if (next.includes('data-og-fallback')) {
      next = next.replaceAll(
        '/assets/images/og-en.png',
        `/assets/images/og-${lang}.png`,
      );
    }
    for (const [keyAttr, targetAttr] of ATTR_KEYS) {
      const keyMatch = next.match(
        new RegExp(`\\b${keyAttr}="([^"]+)"`),
      );
      if (!keyMatch) continue;
      const value = dictValue(keyMatch[1], lang);
      if (value == null) continue;
      const plain = value.replace(/<[^>]+>/g, '');
      const attrRe = new RegExp(`(?<=\\s)${targetAttr}="[^"]*"`);
      next = attrRe.test(next)
        ? next.replace(attrRe, `${targetAttr}="${escAttr(plain)}"`)
        : next.replace(/\/?>$/, ` ${targetAttr}="${escAttr(plain)}"$&`);
      /* The share key has done its job once localised; dropping
         it keeps tens of thousands of detail pages leaner
         (dist size gate). */
      if (keyAttr === 'data-i18n-share')
        next = next.replace(/\sdata-i18n-share="[^"]*"/, '');
    }
    /* Internal hrefs resolve to the current slug URL before the
       locale prefix is applied: record bodies still carry legacy
       id hrefs (/news/eva-25105/) and relative ones
       (../eva-28313/), and the old id URLs no longer redirect.
       External, mailto: and pure-anchor hrefs never match. */
    next = next.replace(
      /\bhref="((?:\/|\.\.\/|\.\/)[^"]*)"/g,
      (whole, href: string) => {
        if (
          href.startsWith('//') ||
          href.startsWith('/assets/') ||
          /\.(?:json|js|css|png|jpg|jpeg|gif|svg|ico|xml|txt|webmanifest)(?:[?#]|$)/.test(
            href,
          )
        ) {
          return whole;
        }
        const [path, ...rest] = href.split(/(?=[?#])/);
        const suffix = rest.join('');
        if (path.startsWith('/')) {
          return `href="${localizedPath(resolveInternalPath(path), lang)}${suffix}"`;
        }
        const segment = path.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/\/$/, '');
        const resolved = /^[a-z0-9-]+$/.test(segment)
          ? resolveDetailSegment(segment)
          : null;
        return resolved
          ? `href="${localizedPath(resolved, lang)}${suffix}"`
          : whole;
      },
    );
    return next;
  });
}

/* The ↗ glyph (U+2197) is absent from the Shippori/Abril subsets,
   so iOS renders it as a colour emoji. Swap it for the inline SVG
   arrow in text nodes only: attributes (alt, aria-label, copy
   strings) and script/style bodies keep the plain character. */
function replaceExtArrows(html: string): string {
  if (!html.includes('↗')) return html;
  let rawText = false;
  return html
    .split(/(<[^>]*>)/g)
    .map((part) => {
      if (part.startsWith('<')) {
        if (/^<(script|style)\b/i.test(part)) rawText = true;
        else if (/^<\/(script|style)\s*>/i.test(part)) rawText = false;
        return part;
      }
      return rawText ? part : extArrowHtml(part);
    })
    .join('');
}

export function localizeHtml(html: string, lang: Lang): string {
  /* English too: many keyed elements ship empty in the partials and
     were only filled by the client runtime after mount, which kept
     the full dictionary in the browser bundle and left no-JS/crawler
     readers with blanks. Filling at build time matches what
     applyLangToDocument produced after hydration. */
  const localized = localizeAttributes(localizeInnerHtml(html, lang), lang);
  /* Detail/list record keys (nw.r.*, im.*) are not in the client
     runtime dictionary, so applyLangToDocument cannot use them;
     strip the attributes to slim every generated page. */
  return replaceExtArrows(
    localized.replace(
      /\sdata-i18n(?:-alt|-aria|-ph|-h)?="(?:nw\.r\.|im\.)[^"]*"/g,
      '',
    ),
  );
}
