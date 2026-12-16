/**
 * Language/font preferences init, run before first paint: a locale
 * prefix in the URL wins and is remembered; /en/... redirects to
 * the unprefixed English URL; an unprefixed URL with a saved
 * non-English language redirects to that language's equivalent
 * URL. Unknown paths are left for the 404.
 *
 * View pages inline this in <head>; slim pages (detail / news
 * pagination) run the same code from the cached per-language
 * shell asset instead of shipping ~1KB in every generated page.
 * Returns true when a redirect was started, so the shell asset
 * can skip injecting the shell into a page that is leaving.
 */
export const PREFERENCES_INIT_FN =
  'function evaPrefs(){' +
  "try{var f=localStorage.getItem('eva-font-size');" +
  "if(f=='small'||f=='large')document.documentElement.dataset.font=f}catch(e){}" +
  "try{var s=location.pathname.split('/')[1]||''," +
  "p=['zh-Hant','yue','zh-Hans','ja','ko','es','fr'],l='en';" +
  "if(p.includes(s)){l=s;try{localStorage.setItem('eva-lang',l)}catch(e){}}" +
  "else if(s=='en'){location.replace((location.pathname.slice(3)||'/')+location.search+location.hash);return true}" +
  "else{var v=null;try{v=localStorage.getItem('eva-lang')}catch(e){}" +
  'if(p.includes(v)){l=v;' +
  "if(/^\\/$|^\\/(?:about|news|bookmarks|official|story|episodes|rebuild|watch|codex|people|scenes|music|quiz|analysis|symbols|pilgrimage|anno|manga|impact|collab|behind|sources)\\/$|^\\/(?:news|codex|impact|collab|scenes|people)\\/[a-z0-9-]+\\/$/.test(location.pathname))" +
  "{location.replace('/'+l+(location.pathname=='/'?'/':location.pathname)+location.search+location.hash);return true}}}" +
  'document.documentElement.lang=l;document.documentElement.dataset.lang=l' +
  "}catch(e){document.documentElement.lang='en'}" +
  'return false}';

export const PREFERENCES_INIT = PREFERENCES_INIT_FN + 'evaPrefs();';
