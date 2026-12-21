/**
 * Language/font preferences init, run before first paint: a locale
 * prefix in the URL wins and is remembered; /en/... redirects to
 * the unprefixed English URL; the homepage (/) with a saved
 * non-English language redirects to that language's homepage.
 * Unprefixed deep links are explicit English URLs and are never
 * redirected by preference (2026-12-20: a shared English detail
 * link must open in English even for a reader whose saved
 * language is not English). Unknown paths are left for the 404.
 *
 * View pages inline this in <head>; slim pages (detail / news
 * pagination) run the same code from the cached per-language
 * shell asset instead of shipping ~1KB in every generated page.
 * Returns true when a redirect was started, so the shell asset
 * can skip injecting the shell into a page that is leaving.
 */
import { PREFIXED_LANGS } from '../../lib/locale';

export const PREFERENCES_INIT_FN =
  'function evaPrefs(){' +
  "try{var f=localStorage.getItem('eva-font-size');" +
  "if(f=='small'||f=='large')document.documentElement.dataset.font=f}catch(e){}" +
  "try{var s=location.pathname.split('/')[1]||''," +
  'p=' + JSON.stringify(PREFIXED_LANGS) + ",l='en';" +
  /* Cantonese was removed 2026-12-20: legacy /yue/ URLs land on
     the zh-Hant equivalent, a stored yue preference becomes
     zh-Hant. */
  "if(p.includes(s)){l=s;try{localStorage.setItem('eva-lang',l)}catch(e){}}" +
  "else if(s=='yue'){try{localStorage.setItem('eva-lang','zh-Hant')}catch(e){}location.replace('/zh-Hant'+(location.pathname.slice(4)||'/')+location.search+location.hash);return true}" +
  "else if(s=='en'){location.replace((location.pathname.slice(3)||'/')+location.search+location.hash);return true}" +
  "else if(location.pathname=='/'){var v=null;try{v=localStorage.getItem('eva-lang')}catch(e){}if(v=='yue')v='zh-Hant';" +
  "if(p.includes(v)){location.replace('/'+v+'/'+location.search+location.hash);return true}}" +
  'document.documentElement.lang=l;document.documentElement.dataset.lang=l' +
  "}catch(e){document.documentElement.lang='en'}" +
  'return false}';

export const PREFERENCES_INIT = PREFERENCES_INIT_FN + 'evaPrefs();';
