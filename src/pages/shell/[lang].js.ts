/**
 * Per-language shell dictionary endpoint (/shell/<lang>.js):
 * the localised strings the client runtime needs for navigation,
 * search and detail-page sidebars, generated at build time so each
 * page ships only its own language.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { LANGS, localizedPath, pickLang, type Lang } from '../../../lib/locale';
import {
  SIDE_LABELS,
  sectionName,
  type DetailSection,
} from '../../../lib/details';
import { compactSelector } from '../../../lib/class-names';
import { BUILD_TIME } from '../../../lib/metadata';
import { PREFERENCES_INIT_FN } from '../../lib/prefs';
import { shellFootHtml, shellTopHtml } from '../../lib/shell-html';

/**
 * Per-language shell asset (/shell/<lang>.js), loaded as a
 * blocking script at the top of <body> on slim pages (detail and
 * news-pagination pages — tens of thousands of generated pages
 * that used to each ship the same ~6.9KB header/nav/footer plus
 * ~1KB preferences-init). It runs the preferences init (language
 * redirect / font size, before any body content is parsed),
 * injects the head links and the shell top for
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
  'games',
  'music',
];
const SECTIONS: DetailSection[] = [
  'news',
  'codex',
  'impact',
  'collab',
  'scenes',
  'people',
  'games',
  'music',
];

export const getStaticPaths: GetStaticPaths = () =>
  LANGS.map((lang) => ({ params: { lang } }));

export const GET: APIRoute = ({ params }) => {
  const lang = params.lang as Lang;
  const tops: Record<string, string> = {};
  for (const view of SLIM_VIEWS) tops[view] = shellTopHtml(lang, view);
  // Share the toolbar between navigation variants.
  const toolbar = tops.home.slice(tops.home.indexOf('<div class="toolbar">'), tops.home.indexOf('<div class="pagehead"'));
  for (const view of SLIM_VIEWS) tops[view] = tops[view].replace(toolbar, '<!--toolbar-->');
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
  const cover = '.detailcover[data-bg] > img';
  const js =
    '(function(){' +
    PREFERENCES_INIT_FN +
    'if(evaPrefs())return;' +
    'var tops=' + JSON.stringify(tops) + ';' +
    'var toolbar=' + JSON.stringify(toolbar) + ';' +
    'var foot=' + JSON.stringify(shellFootHtml(lang, BUILD_TIME)) + ';' +
    'var side=' + JSON.stringify(side) + ';' +
    /* Non-SEO head links slim pages omit (icons, manifest, theme
       colour): injected before <main> is parsed, so PWA/install
       and browser-chrome behaviour match the server-rendered view
       pages. Fonts are self-hosted subsets in the site CSS, so no
       font stylesheet is injected. */
    'var headLinks=[["icon","/favicon.ico"],' +
    '["apple-touch-icon","/apple-touch-icon.png"]];' +
    'if(!document.querySelector("link[rel=manifest]"))headLinks.push(["manifest",' +
    JSON.stringify(localizedPath('/manifest.webmanifest', lang)) + ']);' +
    'headLinks.forEach(function(pair){var link=document.createElement("link");' +
    'link.rel=pair[0];link.href=pair[1];document.head.appendChild(link);});' +
    'var theme=document.createElement("meta");theme.name="theme-color";' +
    'theme.content="#050505";document.head.appendChild(theme);' +
    'var view=(document.currentScript&&document.currentScript.dataset.view)||"home";' +
    'document.body.insertAdjacentHTML("afterbegin",(tops[view]||tops.home).replace("<!--toolbar-->",function(){return toolbar}));' +
    /* The cover's blurred background can be the largest paint. Start it
       while the parser creates the image, before the dictionary loads.
       Stop at DOMContentLoaded on lists and articles without a cover. */
    `if (view === "news" || view === "collab") {
      const covers = new MutationObserver(() => {
        const img = document.querySelector("${import.meta.env.PROD ? compactSelector(cover) : cover}");
        if (!img) return;
        img.parentElement.style.setProperty("--img", "url(" + JSON.stringify(img.src) + ")");
        img.parentElement.classList.add("bgon");
        covers.disconnect();
      });
      covers.observe(document.body, { subtree: true, childList: true });
      document.addEventListener("DOMContentLoaded", () => covers.disconnect(), { once: true });
    }` +
    'window.__evaShell={side:side,foot:function(){' +
    'if(!document.querySelector(".sitefooter"))' +
    'document.body.insertAdjacentHTML("beforeend",foot);}};' +
    '})();\n';
  return new Response(js, {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8' },
  });
};
