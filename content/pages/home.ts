import { GROUP_LABEL, GROUP_ORDER, GROUPS } from '../../lib/navigation';
import { thumbUrl } from '../../lib/cdn-image';
import news, { newsHeadlineHtml } from '../../lib/news';

const shortcuts = [
  ['people', '<circle cx="9" cy="8" r="3.5"></circle><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"></path><circle cx="17.5" cy="9" r="2.8"></circle><path d="M16 15.2c2.6.2 4.7 1.7 5.4 4.8"></path>'],
  ['music', '<path d="M9 18V5l11-2v13"></path><circle cx="6.5" cy="18" r="2.5"></circle><circle cx="17.5" cy="16" r="2.5"></circle>'],
  ['collab', '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.7 1.7"></path><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.7-1.7"></path>'],
  ['pilgrimage', '<path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z"></path><circle cx="12" cy="10" r="2.6"></circle>'],
  ['analysis', '<path d="M9 18h6M10 21h4"></path><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z"></path>'],
  ['bookmarks', '<path d="M5 3h14v18l-7-5-7 5z"></path>'],
];

const guides = [
  ['story', '3', 'https://gaghiel.cdn.huanxiang.io/eva/v1/1600/img-539833a06bb848a80cc1a054d911f86e.webp'],
  ['episodes', '26', 'https://sandalphon.cdn.huanxiang.io/eva/v1/1600/img-71a2f7438f3c22d4082f3e197ca69b13.webp'],
  ['codex', '80', 'https://matarael.cdn.huanxiang.io/eva/v1/1600/img-8672addee24c06a7e9704cd6da97424a.webp'],
  ['scenes', '100', 'https://sahaquiel.cdn.huanxiang.io/eva/v1/1600/img-97c84f8d4085047e1fd0455ef9cd6f58.webp'],
];

const pilots = [
  ['shinji', 'https://adam.cdn.huanxiang.io/eva/v1/1600/img-0889331e5bd3e07637360109bca887b3.webp'],
  ['rei', 'https://sachiel.cdn.huanxiang.io/eva/v1/1600/img-24216dc31a67404707fd6aeeb20f331b.webp'],
  ['asuka', 'https://sachiel.cdn.huanxiang.io/eva/v1/1600/img-2608d0e62944bc66fe5dbbcd7a42c4e0.webp'],
  ['kaworu', 'https://shamshel.cdn.huanxiang.io/eva/v1/1600/img-3fec9a061ddc122b1ad0645e497733e1.webp'],
];

const versions = [
  ['Tv', 'https://ramiel.cdn.huanxiang.io/eva/v1/1600/img-47d8a7d9cc48d2caf2800a57f0b6a6a1.webp', 'home.vTvAlt'],
  ['Re', 'https://ramiel.cdn.huanxiang.io/eva/v1/1600/img-441e1f55b4689c424bad1134312d6db2.webp', 'home.vReAlt'],
  ['Loop', 'https://gaghiel.cdn.huanxiang.io/eva/v1/1600/img-5bf91582569e3ec4d334a262e88abae1.webp', 'imgalt.p083'],
];

function icon(shapes: string): string {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">${shapes}</svg>`;
}

const arrow = icon('<path d="M4 12h16m-7-7 7 7-7 7"></path>');

function sectionHead(title: string, view: string, label: string): string {
  return `<div class="home-heading">
    <h2 data-i18n="${title}"></h2>
    <a class="gotobtn ghost" href="/${view}/"><span data-i18n="${label}"></span>${arrow}</a>
  </div>`;
}

function directoryGroup(group: string): string {
  const links = GROUPS[group]
    .filter(([view]) => view !== 'home')
    .map(([view, key]) => `<a href="/${view}/" data-i18n="${key}"></a>`);
  if (group === 'codex') {
    links.push('<a href="/codex/" data-goto="codex" data-cxgo="org" data-i18n="home.eOrgT"></a>');
  }
  if (group === 'analysis') {
    links.push(
      '<a href="/behind/#behind/behind-timeline" data-i18n="seg.behindTimeline"></a>',
      '<a href="/behind/#behind/behind-staff" data-i18n="home.eStaffT"></a>',
    );
  }
  return `<div class="home-group">
    <h3 data-i18n="${GROUP_LABEL[group]}"></h3>
    <div>${links.join('')}</div>
  </div>`;
}

const episodeLinks = Array.from({ length: 26 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return `<a href="/episodes/#ep${number}">${number}</a>`;
});

export default `
<section class="view" id="view-home">
  <header class="hero">
    <picture>
    <source media="(max-width: 480px)" srcset="/assets/images/eva-01-tokyo-3-1086.webp">
    <source media="(max-width: 720px)" sizes="clamp(690px, 168vw, 930px)"
      srcset="/assets/images/eva-01-tokyo-3-1086.webp 1086w, /assets/images/eva-01-tokyo-3-1536.webp 1536w">
    <img src="/assets/images/eva-01-tokyo-3-1536.webp"
      srcset="/assets/images/eva-01-tokyo-3-1086.webp 1086w,
              /assets/images/eva-01-tokyo-3-1536.webp 1536w,
              /assets/images/eva-01-tokyo-3-2172.webp 2172w"
      sizes="100vw" width="2172" height="724"
      alt="" data-i18n-alt="home.heroAlt" fetchpriority="high" decoding="async">
    </picture>
    <div class="wrap">
      <div class="home-caption">
        <div class="home-kicker">NEON GENESIS EVANGELION</div>
        <h1 data-i18n="ui.title"></h1>
        <p data-i18n="home.coverIntro"></p>
        <div class="home-actions">
          <a class="gotobtn" href="/watch/">${icon('<rect x="3" y="5" width="18" height="13"></rect><path d="M10 9l5 2.5-5 2.5z"></path><path d="M8 21h8"></path>')}<span data-i18n="sub.watch"></span></a>
          <a class="home-quiz" href="/quiz/">${icon('<circle cx="12" cy="12" r="9"></circle><path d="M9.5 9.3A2.6 2.6 0 1 1 12 12.4V14"></path><path d="M12 17.2h.01"></path>')}<span data-i18n="home.eQuizT"></span></a>
        </div>
      </div>
    </div>
  </header>

  <div class="wrap home-content">
    <nav aria-labelledby="quick-title">
      <div class="home-heading">
        <h2 id="quick-title" data-i18n="home.quick"></h2>
        <a class="home-jump" href="#archive-directory"><span data-i18n="home.directory"></span>${arrow}</a>
      </div>
      <div class="stats">
        ${guides.map(([view, count, image], i) => `
          <a class="stat" href="/${view}/">
            <img src="${thumbUrl(image)}" alt="" aria-hidden="true" decoding="async" fetchpriority="low">
            <b>${count}</b><span data-i18n="home.stat${i + 1}"></span>${arrow}
          </a>`).join('')}
      </div>
      <div class="home-shortcuts">
        ${shortcuts.map(([view, shapes]) => `
          <a href="/${view}/">${icon(shapes)}<span data-i18n="sub.${view}"></span></a>`).join('')}
      </div>
    </nav>

    <div class="home-highlights">
      <section class="homenews-head">
        ${sectionHead('home.newsH', 'news', 'nw.listHead')}
        <div id="homeNewsGrid">${news.slice(0, 4).map(newsHeadlineHtml).join('')}</div>
      </section>
      <section class="home-people">
        ${sectionHead('home.ePeopleT', 'people', 'seg.allPeople')}
        <div class="home-pilots">
          ${pilots.map(([name, image]) => `
            <a href="/people/${name}/">
              <img loading="lazy" src="${thumbUrl(image)}" alt="" aria-hidden="true" decoding="async">
              <span data-i18n="name.${name}"></span>${arrow}
            </a>`).join('')}
        </div>
      </section>
    </div>

    <section class="home-episodes">
      ${sectionHead('home.eEpT', 'episodes', 'seg.epAll')}
      <div>${episodeLinks.join('')}</div>
    </section>

    <nav id="archive-directory" aria-labelledby="directory-title">
      <div class="home-heading"><h2 id="directory-title" data-i18n="home.directory"></h2></div>
      ${GROUP_ORDER.map(directoryGroup).join('')}
    </nav>

    <div class="randompanel" id="randomPanel">
      <div class="rhead">
        <span class="sys" id="randomSys" data-i18n="ui.randomTitle"></span>
        <button class="again" id="randomAgain" data-i18n="ui.randomAgain"></button>
      </div>
      <div class="rbody" id="randomBody" aria-live="polite"></div>
    </div>

    <details class="home-versions">
      <summary><span data-i18n="home.versionsH"></span><span class="tag" id="spoilTag" data-i18n="ui.spoilerAll"></span></summary>
      <div class="grid g3">
        ${versions.map(([id, src, alt]) => `
          <div class="card">
            <figure class="cardimg">
              <img loading="lazy" src="${src}" alt="" data-i18n-alt="${alt}" decoding="async">
              <figcaption data-i18n="home.v${id}Cap"></figcaption>
            </figure>
            <h3 data-i18n="home.v${id}T"></h3>
            <p class="spoil" data-i18n="home.v${id}P"></p>
          </div>`).join('')}
      </div>
      <div class="note" data-i18n="home.note"></div>
    </details>
    <aside class="home-about">
      <a href="/about/" data-i18n="sub.about"></a>
      <p data-i18n="home.heroIntro"></p>
    </aside>
  </div>
</section>`;
