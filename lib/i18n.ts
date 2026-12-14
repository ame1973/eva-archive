/**
 * i18n engine — port of the original js/i18n.js.
 * Dictionaries: data/i18n/*.json, generated verbatim from the original
 * data/i18n/*.js by scripts/convert-from-site.py.
 * Values are 8-element arrays in dictionary order:
 * [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr]. Default: English;
 * the reader's choice is stored in localStorage ('eva-lang').
 * News-record strings (nw.r.*) are not in these files: they are derived
 * from data/news records at build time and registered per page via
 * registerExtraDict(), keeping news updates add-record-only.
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

export const LANGS = [
  'zh-Hant',
  'yue',
  'zh-Hans',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
] as const;
export type Lang = (typeof LANGS)[number];
export type LocalizedText = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
export type Dict = Record<string, LocalizedText>;

export function isLang(value: string | null | undefined): value is Lang {
  return value != null && (LANGS as readonly string[]).includes(value);
}

export function langIndex(lang: Lang): number {
  return LANGS.indexOf(lang);
}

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
) as Dict;

/** Merge page-scoped strings (news records) into the dictionary. */
export function registerExtraDict(extra: Dict | undefined): void {
  if (extra) Object.assign(DICT, extra);
}

export function translate(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const entry = DICT[key];
  let s = entry ? entry[langIndex(lang)] || entry[3] : key;
  if (vars) {
    for (const k of Object.keys(vars)) {
      s = s.split('{' + k + '}').join(String(vars[k]));
    }
  }
  return s;
}

/**
 * Apply a language to the whole document, exactly as the original
 * window.applyLang did: data-i18n (innerHTML), -aria, -ph, -alt, -h,
 * zoomable-image labels, <html lang/data-lang>. Document title is
 * owned by the shell's per-view meta effect (metaUpdate port) — setting
 * it here clobbered the per-view title when the news dictionary
 * arrived asynchronously. Dynamic regions (subnav, quiz, graph, news pager, bookmarks, report)
 * re-render through the onLang callbacks registered in lib/eva.ts.
 */
export function applyLangToDocument(lang: Lang): void {
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(lang, key, vars);
  document.documentElement.lang = lang;
  document.documentElement.setAttribute('data-lang', lang);
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n') ?? '';
    const v = DICT[key];
    if (v) {
      const text = v[langIndex(lang)] || v[3];
      /* News full text: blank lines become paragraph breaks. */
      el.innerHTML = key.endsWith('.full')
        ? text.replace(/\n\n+/g, '<br><br>')
        : text;
    }
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria') ?? ''));
  });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph') ?? ''));
  });
  document.querySelectorAll('[data-i18n-alt]').forEach((el) => {
    el.setAttribute('alt', t(el.getAttribute('data-i18n-alt') ?? ''));
  });
  document.querySelectorAll('[data-i18n-h]').forEach((el) => {
    el.setAttribute('data-h', t(el.getAttribute('data-i18n-h') ?? ''));
  });
  document.querySelectorAll('img[data-zoom-wired]').forEach((img) => {
    img.setAttribute(
      'aria-label',
      t('ui.zoomAlt', { alt: img.getAttribute('alt') || t('ui.still') }),
    );
  });
  document.querySelectorAll('[data-copykey]').forEach((b) => {
    b.setAttribute('data-copy', t(b.getAttribute('data-copykey') ?? ''));
  });
}
