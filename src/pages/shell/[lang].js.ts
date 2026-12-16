import type { APIRoute, GetStaticPaths } from 'astro';
import { LANGS, pickLang, type Lang } from '../../../lib/locale';
import {
  SIDE_LABELS,
  sectionName,
  type DetailSection,
} from '../../../lib/details';
import { BUILD_TIME } from '../../lib/metadata';
import { PREFERENCES_INIT_FN } from '../../lib/prefs';
import { FONT_HREF } from '../../lib/shell';
import { shellFootHtml, shellTopHtml } from '../../lib/shell-html';

/**
 * Per-language shell asset (/shell/<lang>.js), loaded as a
 * blocking script at the top of <body> on slim pages (detail and
 * news-pagination pages — tens of thousands of generated pages
 * that used to each ship the same ~6.9KB header/nav/footer plus
 * ~1KB preferences-init). It runs the preferences init (language
 * redirect / font size, before any body content is parsed),
 * injects this language's font stylesheet and the shell top for
 * the page's view (data-view on the script tag), and exposes
 * __evaShell.foot() for the client runtime to append the footer
 * before it wires shell controls, plus the sidebar labels the
 * lazy detail sidebar is built with. View pages keep the
 * server-rendered shell and do not load this asset.
 */
const SLIM_VIEWS = [
  'home',
  'news',
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
];
const SECTIONS: DetailSection[] = [
  'news',
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
];

export const getStaticPaths: GetStaticPaths = () =>
  LANGS.map((lang) => ({ params: { lang } }));

export const GET: APIRoute = ({ params }) => {
  const lang = params.lang as Lang;
  const tops: Record<string, string> = {};
  for (const view of SLIM_VIEWS) tops[view] = shellTopHtml(lang, view);
  const side = {
    related: pickLang(SIDE_LABELS.related, lang),
    latest: pickLang(SIDE_LABELS.latest, lang),
    random: pickLang(SIDE_LABELS.random, lang),
    shuffle: pickLang(SIDE_LABELS.shuffle, lang),
    viewAll: pickLang(SIDE_LABELS.viewAll, lang),
    sections: Object.fromEntries(
      SECTIONS.map((section) => [section, sectionName(section, lang)]),
    ),
  };
  const js =
    '(function(){' +
    PREFERENCES_INIT_FN +
    'if(evaPrefs())return;' +
    'var tops=' + JSON.stringify(tops) + ';' +
    'var foot=' + JSON.stringify(shellFootHtml(lang, BUILD_TIME)) + ';' +
    'var side=' + JSON.stringify(side) + ';' +
    'var font=document.createElement("link");' +
    'font.rel="stylesheet";font.href=' + JSON.stringify(FONT_HREF[lang]) + ';' +
    'document.head.appendChild(font);' +
    'var view=(document.currentScript&&document.currentScript.dataset.view)||"home";' +
    'document.body.insertAdjacentHTML("afterbegin",tops[view]||tops.home);' +
    'window.__evaShell={side:side,foot:function(){' +
    'if(!document.querySelector(".sitefooter"))' +
    'document.body.insertAdjacentHTML("beforeend",foot);}};' +
    '})();\n';
  return new Response(js, {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8' },
  });
};
