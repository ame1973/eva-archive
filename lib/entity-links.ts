/**
 * Render-time internal linking for editorial prose.
 *
 * Mentions of people, codex entries (Angels, units, organisations,
 * locations) and scenes link to their detail page, so readers can
 * jump from a mention to the full entry. Rules:
 *   - first mention per entity per page only; later mentions stay
 *     plain text;
 *   - a page describing the entity itself never links to itself;
 *   - no linking inside existing links, headings, buttons, labels
 *     or figure captions. Spoiler-blurred prose still links: the
 *     blur hides the link with the text, and click-to-reveal
 *     intercepts the first tap, so nothing leaks or navigates
 *     early (whole editorial views sit inside .spoil containers);
 *   - hrefs are locale-correct (English unprefixed).
 *
 * The registry is derived from the detail items themselves (their
 * per-language titles), plus the curated short-form aliases below:
 * prose usually says 真嗣 / Shinji, not the full 碇真嗣 / Shinji
 * Ikari. Aliases are deliberately conservative — a form that is
 * also a common word in that language （麗, 薰, 토지 "land",
 * サクラ "cherry blossom", 高雄 the city) is never an alias, so
 * those entities link on their full name only.
 *
 * Server-only (build time): applied to the localised body HTML in
 * src/lib/routes.ts for editorial views and detail pages. Since
 * 2026-12-24 news/collab/impact detail prose also links (capped
 * at 8 links per page); link targets stay people/codex/scenes.
 */
import { entityId } from './works';
import { detailItems, isGlossaryItem } from './details';
import { langIndex, localizedPath, type Lang } from './locale';

export interface LinkEntity {
  /** "section:id", e.g. "people:shinji". */
  id: string;
  /** Locale-correct detail-page href. */
  href: string;
  /** Names/aliases to match in this language, longest first. */
  names: string[];
}

/** Views whose prose gets entity links. */
export const ENTITY_LINK_VIEWS: ReadonlySet<string> = new Set([
  'story',
  'episodes',
  'rebuild',
  'watch',
  'music',
  'analysis',
  'symbols',
  'pilgrimage',
  'anno',
  'manga',
  'behind',
  'sources',
]);

export const ENTITY_LINK_SECTIONS: ReadonlySet<string> = new Set([
  'people',
  'codex',
  'scenes',
]);

/** Detail sections whose prose gets entity links (2026-12-24:
 *  expanded from people/codex/scenes to news/collab/impact). */
export const ENTITY_LINK_DETAIL_SECTIONS: ReadonlySet<string> = new Set([
  'people',
  'codex',
  'scenes',
  'news',
  'collab',
  'impact',
]);

/** Link cap for news/collab/impact detail pages. */
export const ENTITY_LINK_RECORD_CAP = 8;

type AliasTable = Record<string, Partial<Record<Lang | '*', string[]>>>;

const LATIN: Lang[] = ['en', 'es', 'fr'];
const latin = (names: string[]): Partial<Record<Lang, string[]>> =>
  Object.fromEntries(LATIN.map((lang) => [lang, names]));

/**
 * Curated short forms, keyed "section:id". Full titles are added
 * automatically; only add a form here when prose really uses it
 * and it cannot be mistaken for another word in that language.
 */
const ALIASES: AliasTable = {
  'people:shinji': {
    'zh-Hant': ['真嗣'],
    'zh-Hans': ['真嗣'],
    ja: ['シンジ'],
    ko: ['신지'],
    ...latin(['Shinji']),
  },
  'people:rei': {
    'zh-Hant': ['綾波'],
    'zh-Hans': ['绫波'],
    ja: ['綾波'],
    ko: ['아야나미'],
    ...latin(['Rei']),
  },
  'people:asuka': {
    'zh-Hant': ['明日香'],
    'zh-Hans': ['明日香'],
    ja: ['アスカ'],
    ko: ['아스카'],
    ...latin(['Asuka']),
  },
  'people:misato': {
    'zh-Hant': ['美里'],
    'zh-Hans': ['美里'],
    ja: ['ミサト'],
    ko: ['미사토'],
    ...latin(['Misato']),
  },
  'people:kaworu': {
    ja: ['カヲル'],
    ko: ['카오루'],
    ...latin(['Kaworu']),
  },
  'people:mari': {
    'zh-Hant': ['真希波'],
    'zh-Hans': ['真希波'],
    ja: ['真希波'],
    ko: ['마키나미'],
    ...latin(['Mari']),
  },
  'people:gendo': {
    'zh-Hant': ['源堂'],
    'zh-Hans': ['源堂'],
    ja: ['ゲンドウ'],
    ko: ['겐도'],
    ...latin(['Gendo']),
  },
  'people:yui': {
    ja: ['ユイ'],
    ...latin(['Yui']),
  },
  'people:ritsuko': {
    'zh-Hant': ['律子'],
    'zh-Hans': ['律子'],
    ja: ['リツコ'],
    ko: ['리츠코'],
    ...latin(['Ritsuko']),
  },
  'people:kaji': {
    'zh-Hant': ['加持'],
    'zh-Hans': ['加持'],
    ja: ['加持'],
    ko: ['카지'],
    ...latin(['Kaji']),
  },
  'people:fuyutsuki': {
    'zh-Hant': ['冬月'],
    'zh-Hans': ['冬月'],
    ja: ['冬月'],
    ko: ['후유츠키'],
    ...latin(['Fuyutsuki']),
  },
  'people:kensuke': {
    'zh-Hant': ['劍介'],
    'zh-Hans': ['剑介'],
    ja: ['ケンスケ'],
    ko: ['켄스케'],
    ...latin(['Kensuke']),
  },
  'people:toji': {
    'zh-Hant': ['東治'],
    'zh-Hans': ['东治'],
    ja: ['トウジ'],
    ...latin(['Toji']),
  },
  'people:aoba': {
    'zh-Hant': ['青葉'],
    'zh-Hans': ['青叶'],
    ja: ['青葉'],
    ko: ['아오바'],
    ...latin(['Aoba']),
  },
  'people:midori': { ...latin(['Midori']) },
  'people:sumire': { ...latin(['Sumire']) },
  'people:takao': { ...latin(['Takao']) },
  'codex:mp': {
    'zh-Hant': ['量產機'],
    'zh-Hans': ['量产机'],
    ja: ['量産機'],
    ko: ['양산형'],
    en: ['Mass Production EVA'],
  },
  'codex:org-jsdf': {
    'zh-Hant': ['戰略自衛隊'],
    'zh-Hans': ['战略自卫队'],
    ja: ['戦略自衛隊'],
    ...latin(['JSSDF']),
  },
  'codex:mod08': {
    en: ['modified Unit-08'],
    'zh-Hant': ['改8號機'],
    'zh-Hans': ['改8号机'],
  },
  'codex:place-tokyo3': {
    'zh-Hant': ['第3新東京市'],
    'zh-Hans': ['第3新东京市'],
    ja: ['第三新東京市'],
  },
  'codex:place-village': {
    'zh-Hant': ['第3村'],
    'zh-Hans': ['第3村'],
    ja: ['第3村'],
  },
  'codex:place-geofront': { '*': ['GeoFront', 'Geofront'] },
  'codex:org-nerv': { ja: ['NERV'], ko: ['NERV'] },
  'codex:org-seele': { ja: ['SEELE'], ko: ['SEELE'] },
  'codex:org-wille': { ja: ['WILLE'], ko: ['WILLE'] },
  'codex:org-gehirn': { ja: ['Gehirn'], ko: ['Gehirn'] },
  /* Unit titles use formal numerals / hyphenated forms （貳號機,
     弐号機, "8 號機", Unidad-02) while prose also writes the
     common forms （二號機, 2号機, 八號機, Unidad 02); both must
     link. Digit-led forms are safe: the matcher gives them an
     alphanumeric lookbehind, so 12號機 never matches 2號機.
     Longest name wins, so 改八號機 (mod08) and 暫設五號機
     (unit05) are never captured by 八號機 / 五號機. */
  'codex:unit00': {
    '*': ['EVA-00'],
    'zh-Hant': ['0號機'],
    'zh-Hans': ['0号机'],
    ja: ['0号機'],
    es: ['Unidad 00'],
    fr: ['Unité 00'],
  },
  'codex:unit01': {
    '*': ['EVA-01'],
    es: ['Unidad 01'],
    fr: ['Unité 01'],
  },
  'codex:unit02': {
    '*': ['EVA-02'],
    'zh-Hant': ['二號機', '2號機'],
    'zh-Hans': ['2号机'],
    ja: ['2号機'],
    es: ['Unidad 02'],
    fr: ['Unité 02'],
  },
  'codex:unit03': {
    '*': ['EVA-03'],
    'zh-Hant': ['三號機', '3號機'],
    'zh-Hans': ['3号机'],
    ja: ['3号機'],
    es: ['Unidad 03'],
    fr: ['Unité 03'],
  },
  'codex:unit04': {
    '*': ['EVA-04'],
    'zh-Hant': ['4號機'],
    'zh-Hans': ['4号机'],
    es: ['Unidad 04'],
    fr: ['Unité 04'],
  },
  'codex:unit05': {
    'zh-Hant': ['五號機', '5號機'],
    'zh-Hans': ['五号机', '5号机'],
    ja: ['5号機'],
    en: ['Unit-05'],
    es: ['Unidad 05', 'Unidad-05'],
    fr: ['Unité-05'],
  },
  'codex:unit08': {
    '*': ['EVA-08'],
    'zh-Hant': ['8號機', '八號機'],
    'zh-Hans': ['8号机', '八号机'],
    es: ['Unidad 08'],
    fr: ['Unité 08'],
  },
  'codex:unit13': {
    '*': ['EVA-13'],
    'zh-Hant': ['13號機', '十三號機'],
    'zh-Hans': ['13号机', '十三号机'],
    es: ['Unidad 13'],
    fr: ['Unité 13'],
  },
};

// Slash-separated titles often share a prefix (Mark.10 / 11 / 12).
// Only explicitly curated aliases may stand for part of such a title.
function titleNames(title: string): string[] {
  const clean = title.replace(/<[^>]+>/g, '').trim();
  if (!clean) return [];
  const names = new Set<string>([clean]);
  const base = clean.replace(/[（(][^（）()]*[）)]\s*$/, '').trim();
  if (base && base !== clean) names.add(base);
  return [...names];
}

const registryCache = new Map<Lang, LinkEntity[]>();

export function entityRegistry(lang: Lang): LinkEntity[] {
  const cached = registryCache.get(lang);
  if (cached) return cached;
  const idx = langIndex(lang);
  const entities: LinkEntity[] = [];
  for (const section of ENTITY_LINK_SECTIONS) {
    for (const item of detailItems(
      section as 'people' | 'codex' | 'scenes',
    )) {
      const id = entityId(item);
      const names = new Set<string>(titleNames(item.titles[idx] ?? ''));
      const alias = ALIASES[id];
      if (alias) {
        for (const name of alias['*'] ?? []) names.add(name);
        for (const name of alias[lang] ?? []) names.add(name);
      }
      /* A one-character name is never safe to substring-match. */
      const usable = [...names].filter((name) => name.length >= 2 && /\p{L}/u.test(name));
      if (!usable.length) continue;
      usable.sort((a, b) => b.length - a.length);
      entities.push({
        id,
        href: localizedPath(isGlossaryItem(item) ? `/glossary/#cx-${item.id}` : item.path, lang),
        names: usable,
      });
    }
  }
  registryCache.set(lang, entities);
  return entities;
}

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * One alternation over every name, longest first so 美里公寓 wins
 * over 美里 and 碇真嗣 over 真嗣. Latin-script names get
 * alphanumeric lookarounds so "Rei" never matches inside another
 * word; CJK names match as substrings (no word boundaries exist).
 * Matching is case-sensitive: fr "mari" (husband) must not match
 * the name Mari.
 */
function buildMatcher(entities: LinkEntity[]): {
  pattern: RegExp;
  byName: Map<string, LinkEntity>;
} {
  const byName = new Map<string, LinkEntity>();
  const alternatives: { name: string; pattern: string }[] = [];
  for (const entity of entities) {
    for (const name of entity.names) {
      if (byName.has(name)) continue;
      byName.set(name, entity);
      const boundary = '[\\p{Script=Latin}\\p{Number}_]';
      const left = /^[\p{Script=Latin}\p{Number}]/u.test(name) ? '(?<!' + boundary + ')' : '';
      const right = /[\p{Script=Latin}\p{Number}]$/u.test(name) ? '(?!' + boundary + '|[αβγ])' : '';
      alternatives.push({
        name,
        pattern: left + escapeRegExp(name) + right,
      });
    }
  }
  alternatives.sort((a, b) => b.name.length - a.name.length);
  return {
    pattern: new RegExp(alternatives.map((a) => a.pattern).join('|'), 'gu'),
    byName,
  };
}

const matcherCache = new Map<
  Lang,
  { pattern: RegExp; byName: Map<string, LinkEntity> }
>();

function matcherFor(lang: Lang) {
  let matcher = matcherCache.get(lang);
  if (!matcher) {
    matcher = buildMatcher(entityRegistry(lang));
    matcherCache.set(lang, matcher);
  }
  return matcher;
}

/** Elements whose text is never prose to link. */
const SKIP_TAGS = new Set([
  'a',
  'button',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'figcaption',
  'time',
  'code',
  'pre',
  'q',
  'blockquote',
  'summary',
  'script',
  'style',
  'textarea',
  'select',
  'option',
  'label',
]);

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

function isSkippedElement(tag: string, attrs: string): boolean {
  if (SKIP_TAGS.has(tag)) return true;
  const cls = attrs.match(/\bclass="([^"]*)"/)?.[1] ?? '';
  if (/(?:^|\s)(?:klabel|newsmeta|dateline|regiontag|meta|yr|src|quote|jp|zh)(?:\s|$)/.test(cls)) return true;
  return false;
}

export interface LinkOptions {
  /** "section:id" of the entity this page describes, if any. */
  selfId?: string;
  /** Maximum entity links to add (default unlimited). */
  maxLinks?: number;
}

/**
 * Link first mentions of registered entities in localised body
 * HTML. Text nodes only: attributes (alt/aria/title) are never
 * touched, and existing markup is passed through unchanged.
 */
export function linkEntities(
  html: string,
  lang: Lang,
  options: LinkOptions = {},
): string {
  const { pattern, byName } = matcherFor(lang);
  const linked = new Set<string>();
  if (options.selfId) linked.add(options.selfId);
  let added = 0;
  const cap = options.maxLinks ?? Number.POSITIVE_INFINITY;

  const linkText = (text: string): string => {
    pattern.lastIndex = 0;
    let out = '';
    let cursor = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      if (added >= cap) break;
      const entity = byName.get(match[0]);
      if (!entity || linked.has(entity.id)) continue;
      linked.add(entity.id);
      added++;
      out +=
        text.slice(cursor, match.index) +
        `<a class="entitylink" href="${entity.href}">${match[0]}</a>`;
      cursor = match.index + match[0].length;
    }
    return cursor === 0 ? text : out + text.slice(cursor);
  };

  /* Tokenise tags vs text, tracking skip-element nesting. The
     generated body HTML is well-formed, so a stack suffices. */
  const stack: { tag: string; skipped: boolean }[] = [];
  let skipDepth = 0;
  let out = '';
  let cursor = 0;
  const tagPattern = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html)) !== null) {
    const text = html.slice(cursor, match.index);
    out += skipDepth > 0 ? text : linkText(text);
    out += match[0];
    cursor = match.index + match[0].length;
    const [, closing, rawTag, attrs, selfClosing] = match;
    if (!rawTag) continue; // comment
    const tag = rawTag.toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          for (const entry of stack.splice(i)) {
            if (entry.skipped) skipDepth--;
          }
          break;
        }
      }
    } else if (!selfClosing && !VOID_TAGS.has(tag)) {
      const skipped = isSkippedElement(tag, attrs ?? '');
      if (skipped) skipDepth++;
      stack.push({ tag, skipped });
    }
  }
  const tail = html.slice(cursor);
  out += skipDepth > 0 ? tail : linkText(tail);
  return out;
}
