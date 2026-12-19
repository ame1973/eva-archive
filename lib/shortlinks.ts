/**
 * Short links for share-image QR codes: /s/<6-char code>?l=<lang>.
 *
 * The code is a deterministic hash of "section:record-id" (never
 * the slug, so slug renames cannot break printed/shared QR codes),
 * computed identically here (browser, when drawing the QR) and in
 * scripts/generate-shortlinks.mjs + generate-redirects.mjs (build,
 * when writing the redirect stubs). data/shortlinks.json is the
 * permanent registry: codes are never reused or changed once
 * issued. If a future record's hash collides with an issued code,
 * the generator assigns a salted code and records it in
 * lib/shortlink-exceptions.json, which this module consults first;
 * validate-data fails until that file is committed, so a collision
 * can never silently shadow another record.
 */
import exceptions from './shortlink-exceptions.json';
import type { Lang } from './locale';

const EXCEPTIONS = exceptions as Record<string, string>;

/** cyrb53 — small, stable across JS engines (Math.imul based). */
function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

const CODE_SPACE = 36 ** 6;

export function shortCode(section: string, id: string, salt = 0): string {
  const key = `${section}:${id}`;
  if (!salt && EXCEPTIONS[key]) return EXCEPTIONS[key];
  const n = cyrb53(salt ? `${key}#${salt}` : key) % CODE_SPACE;
  return n.toString(36).padStart(6, '0');
}

/** One/two-letter language tag keeping the QR payload short. */
export const LANG_SHORT: Record<Lang, string> = {
  'zh-Hant': 't',
  yue: 'y',
  'zh-Hans': 's',
  en: 'e',
  ja: 'j',
  ko: 'k',
  es: 'es',
  fr: 'fr',
};

export function shortUrl(section: string, id: string, lang: Lang): string {
  return `https://eva.huanxiang.io/s/${shortCode(section, id)}?l=${LANG_SHORT[lang]}`;
}
