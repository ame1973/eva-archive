/**
 * Client boot entry: load only the page language's runtime
 * dictionary chunk, register it, then start the shell runtime.
 * Language switching is a full-page navigation, so no other
 * language's strings are ever needed in the browser.
 */
import { isLang, registerRuntimeDict, type LangDict } from '../../lib/i18n';

const lang = document.documentElement.getAttribute('data-lang');
const dictLang = isLang(lang) ? lang : 'en';

const dictionary = import(`../../data/i18n-runtime/${dictLang}.json`)
  .then((m) => registerRuntimeDict(m.default as LangDict))
  .catch(() => {
    /* Dictionary chunk failed: dynamic regions fall back to
       showing keys; server-rendered text is unaffected. */
  });

// Fetch runtime dependencies in parallel with translations, then wire the page.
void Promise.all([dictionary, import('../../lib/page-runtime')])
  .then(() => import('./client'));
