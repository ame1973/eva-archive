/**
 * Site-shell markup as strings, shared by the server-rendered
 * shell (src/components/SiteShell.astro, view pages) and the
 * per-language shell asset (src/pages/shell/[lang].js.ts) that
 * detail / news-pagination pages inject client-side instead of
 * shipping the same ~6.9KB of header/nav/footer in each of tens
 * of thousands of generated pages. One generator, so the two
 * shells cannot drift apart. Server-only (build time).
 */
import { registerRuntimeDict, translate, type Dict, type Lang } from '../../lib/i18n';
import runtimeDict from '../../data/i18n-runtime.json';

/* Server-only: the all-language runtime dict for shell rendering.
   The client registers its single language instead (boot entry). */
registerRuntimeDict(runtimeDict as unknown as Dict);
import { localizedPath } from '../../lib/locale';
import { FLAG_SVG } from '../../lib/icons';
import {
  GROUPS,
  GROUP_LABEL,
  GROUP_OF,
  GROUP_ORDER,
  viewPath,
} from '../../lib/navigation';
import { LATEST_NEWS_DATE } from '../../lib/news';
import { FOOTER_NAV, GROUP_ICONS } from './shell';

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/* Footer last-updated, rendered in Hong Kong time (UTC+8). */
export function formatBuildTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hkt = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    hkt.getUTCFullYear() +
    '-' + pad(hkt.getUTCMonth() + 1) +
    '-' + pad(hkt.getUTCDate()) +
    ' ' + pad(hkt.getUTCHours()) +
    ':' + pad(hkt.getUTCMinutes()) +
    ' HKT'
  );
}

/** Skiplink + main nav + toolbar + breadcrumb/subnav. */
export function shellTopHtml(lang: Lang, view: string): string {
  const t = (key: string, vars?: Record<string, string | number>) =>
    esc(translate(lang, key, vars));
  const group = GROUP_OF[view] ?? 'home';
  const subItems = GROUPS[group];
  const curItem = subItems.find((it) => it[0] === view);
  const langOptions = (
    [
      ['en', 'English'],
      ['zh-Hant', '繁體中文'],
      ['zh-Hans', '简体中文'],
      ['ja', '日本語'],
      ['ko', '한국어'],
      ['es', 'Español'],
      ['fr', 'Français'],
    ] as const
  )
    .map(
      ([code, label]) =>
        `<option value="${code}" lang="${code}"${lang === code ? ' selected' : ''}>${label}</option>`,
    )
    .join('');
  const crumb =
    view === 'home'
      ? ''
      : `<a href="${viewPath('home', lang)}" data-goto="home">${t('sub.home')}</a>` +
        `<span class="sep" aria-hidden="true">›</span>` +
        `<a href="${viewPath(GROUPS[group][0][0], lang)}" data-goto="${GROUPS[group][0][0]}">${t(GROUP_LABEL[group])}</a>` +
        `<span class="sep" aria-hidden="true">›</span>` +
        `<span class="cur" aria-current="page">${curItem ? t(curItem[1]) : ''}</span>`;
  return (
    `<a class="skiplink" href="#main">${t('ui.skipToContent')}</a>` +
    `<nav class="mainnav" aria-label="${t('ui.mainNav')}">` +
    `<a class="brand" href="${viewPath('home', lang)}" data-goto="home" aria-label="${t('ui.brandHome')}">` +
    `<img class="brandlogo" src="/assets/images/logo-96.png" alt="EVA ARCHIVE" width="96" height="96"></a>` +
    `<div class="row" role="group" aria-label="${t('ui.mainCats')}">` +
    GROUP_ORDER.map(
      (g) =>
        `<a href="${viewPath(GROUPS[g][0][0], lang)}" data-group="${g}"${group === g ? ' aria-current="true"' : ''}>` +
        GROUP_ICONS[g] +
        `<span>${t(GROUP_LABEL[g])}</span></a>`,
    ).join('') +
    `</div></nav>` +
    `<div class="toolbar"><div class="in">` +
    `<a class="brandlogo-btn" href="${viewPath('home', lang)}" data-goto="home" aria-label="${t('ui.brandHome')}">` +
    `<img src="/assets/images/logo-96.png" alt="EVA ARCHIVE" width="96" height="96"></a>` +
    `<span class="nervlabel" aria-hidden="true">NERV</span>` +
    `<label class="searchbox">` +
    `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>` +
    `<input id="search" type="search" placeholder="${t('ui.searchPh')}" aria-label="${t('ui.searchLabel')}" autocomplete="off">` +
    `</label>` +
    `<button type="button" class="toolstoggle" aria-expanded="false" aria-controls="toolPanel">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"></path><circle cx="16" cy="7" r="2.2"></circle><circle cx="10" cy="17" r="2.2"></circle></svg>` +
    `<span>${t('ui.tools')}</span><span class="chev" aria-hidden="true">▾</span></button>` +
    `<div class="toolpanel" id="toolPanel" data-open="false">` +
    `<button class="spoilbtn" id="spoilToggle" aria-pressed="true" aria-label="${t('ui.spoilerToggle')}">` +
    `<span id="spoilLabel">${t('ui.spoilerOn')}</span><span class="sw" aria-hidden="true"></span></button>` +
    `<div class="langwrap"><span class="langlabel" aria-hidden="true">LANG</span>` +
    `<select class="langsel" id="langSel" aria-label="${t('ui.language')}">${langOptions}</select></div>` +
    `<div class="fontseg" role="group" aria-label="${t('ui.fontSize')}">` +
    `<button data-fontsize="small" aria-pressed="false" aria-label="${t('ui.fontSmallLabel')}"><span>${t('ui.fontSmall')}</span></button>` +
    `<button data-fontsize="medium" aria-pressed="true" aria-label="${t('ui.fontMediumLabel')}"><span>${t('ui.fontMedium')}</span></button>` +
    `<button data-fontsize="large" aria-pressed="false" aria-label="${t('ui.fontLargeLabel')}"><span>${t('ui.fontLarge')}</span></button>` +
    `</div>` +
    `<a class="bmtoolbar" id="bmToolbar" href="${viewPath('bookmarks', lang)}" data-goto="bookmarks" aria-label="${t('bm.title')}">` +
    `<span class="star" aria-hidden="true">★</span><span class="bmlabel">${t('bm.toolbar')}</span>` +
    `<span class="bmbadge" id="bmBadge" hidden>0</span></a>` +
    `<button class="rpbtn" id="rpToolbar" aria-label="${t('rp.openLabel')}">` +
    `<span class="flag" aria-hidden="true">${FLAG_SVG}</span><span>${t('rp.toolbar')}</span></button>` +
    `</div>` +
    `<div class="results" id="results" hidden></div>` +
    `</div></div>` +
    `<div class="pagehead" id="pagehead"><div class="in">` +
    `<div class="subrow" id="subnav" role="group" aria-label="${t('ui.subNav')}">` +
    subItems
      .map(
        ([target, labelKey]) =>
          `<a href="${viewPath(target, lang)}" data-goto="${target}"${target === view ? ' aria-current="page"' : ''}>${t(labelKey)}</a>`,
      )
      .join('') +
    `</div></div></div>` +
    /* Breadcrumb sits below the sticky sub-nav, at the top of the
       content, so a long title can never push the nav tabs. */
    `<div class="crumbbar"${view === 'home' ? ' hidden' : ''}><div class="in">` +
    `<p class="crumb" id="crumb" aria-live="polite"${view === 'home' ? ' hidden' : ''}>${crumb}</p>` +
    `</div></div>`
  );
}

/** Footer + back-to-top (report modal / lightbox are injected by
 *  the client runtime; they only exist with JS). */
export function shellFootHtml(lang: Lang, buildTime: string): string {
  const t = (key: string, vars?: Record<string, string | number>) =>
    esc(translate(lang, key, vars));
  const footMeta =
    `<span class="footbrand">${t('ui.title')}</span> · ` +
    `<span>${t('ui.unofficialSite')}</span>` +
    (buildTime
      ? ` · <span>${t('ui.lastUpdated')}</span> ` +
        `<time datetime="${esc(buildTime)}">${formatBuildTime(buildTime)}</time>`
      : '') +
    (LATEST_NEWS_DATE
      ? ` · <span>${t('ui.latestNewsTo', { date: LATEST_NEWS_DATE })}</span>`
      : '') +
    /* Legal body is English in every locale; small muted links
       in the footer meta line, routed to the current locale. */
    ` · <a href="${localizedPath('/privacy/', lang)}">${t('ui.privacy')}</a>` +
    ` · <a href="${localizedPath('/terms/', lang)}">${t('ui.terms')}</a>`;
  return (
    `<footer class="sitefooter"><span>${t('ui.footer')}</span>` +
    `<p class="footmeta">${footMeta}</p>` +
    `<nav class="footnav" aria-label="${t('ui.footerNav')}">` +
    FOOTER_NAV.map(
      ([target, labelKey]) =>
        `<a href="${viewPath(target, lang)}" data-goto="${target}"><span>${t(labelKey)}</span></a>`,
    ).join('') +
    `<a class="footrss" href="${lang === 'en' ? '/feed.xml' : `/${lang}/feed.xml`}" aria-label="${t('ui.rssFeed')}" title="${t('ui.rssFeed')}">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
    `<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"></path>` +
    `<circle cx="5" cy="19" r="2.2" fill="currentColor"></circle></svg>` +
    `<span>${t('ui.rssFeed')}</span></a></nav></footer>` +
    `<button class="backtop" id="backTop" aria-label="${t('ui.backTopLabel')}" hidden>` +
    `<span>${t('ui.backTop')}</span></button>`
  );
}

/** Minimal navigation for no-JS readers of slim pages (the full
 *  shell is client-injected there): plain links into the main
 *  sections, in the page's language. */
export function noscriptNavHtml(lang: Lang): string {
  const t = (key: string) => esc(translate(lang, key));
  const links: [string, string][] = [
    ['/', 'sub.home'],
    ['/news/', 'sub.news'],
    ['/impact/', 'sub.impact'],
    ['/collab/', 'sub.collab'],
    ['/about/', 'sub.about'],
  ];
  return (
    `<noscript><nav class="nsnav" aria-label="${t('ui.mainNav')}">` +
    links
      .map(
        ([path, key]) =>
          `<a href="${localizedPath(path, lang)}">${t(key)}</a>`,
      )
      .join('') +
    `</nav></noscript>`
  );
}
