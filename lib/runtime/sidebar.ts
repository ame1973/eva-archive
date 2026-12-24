import { esc, escHtml, eva } from '../eva';
import { localizedPath } from '../locale';
import { extArrowHtml } from '../icons';
import { thumbUrl } from '../cdn-image';
import { fetchData } from '../data-base';

// Fetch the section pool on demand for latest and shuffled picks.
interface SidePoolItem {
  href: string;
  title: string;
  meta: string;
  img: string | null;
}
const sidePoolCache = new Map<string, Promise<SidePoolItem[]>>();
function ensureSidePool(section: string): Promise<SidePoolItem[]> {
  const key = eva.lang + '/' + section;
  let pending = sidePoolCache.get(key);
  if (!pending) {
    pending = fetchData('side/' + key + '.json').then((r) => {
      if (!r.ok) throw new Error('side pool ' + r.status);
      return r.json() as Promise<SidePoolItem[]>;
    });
    sidePoolCache.set(key, pending);
  }
  return pending;
}

function shuffleSideList(list: HTMLElement): void {
  const show = Number(list.getAttribute('data-show')) || 4;
  const items = Array.from(list.children) as HTMLElement[];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  items.forEach((el, i) => {
    el.hidden = i >= show;
    list.appendChild(el);
  });
}

function sideItemClientHtml(item: SidePoolItem): string {
  return (
    '<a class="sideitem" href="' + escHtml(item.href) + '">' +
    (item.img
      ? '<img class="sidethumbimg" src="' + escHtml(thumbUrl(item.img)) +
        '" alt="" aria-hidden="true" loading="lazy" decoding="async">'
      : '<span class="sidethumbimg sidethumbempty" aria-hidden="true">EVA</span>') +
    '<span class="sidetext"><span class="sidetitle">' +
    extArrowHtml(esc(item.title)) + '</span>' +
    (item.meta
      ? '<span class="sidemeta">' + esc(item.meta) + '</span>'
      : '') +
    '</span></a>'
  );
}

function renderSidePicks(list: HTMLElement, pool: SidePoolItem[]): void {
  const show = Number(list.getAttribute('data-show')) || 4;
  const candidates = pool.filter((item) => item.href !== location.pathname);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const picks = candidates.slice(0, show);
  if (!picks.length) return;
  list.innerHTML = picks.map(sideItemClientHtml).join('');
}

/* Latest-first block (news/collaborations): pool order is
   publishedAt-descending. */
function renderLatestPicks(list: HTMLElement, pool: SidePoolItem[]): void {
  const show = Number(list.getAttribute('data-show')) || 4;
  const picks = pool
    .filter((item) => item.href !== location.pathname)
    .slice(0, show);
  if (!picks.length) return;
  list.innerHTML = picks.map(sideItemClientHtml).join('');
}

function refreshSideList(list: HTMLElement): void {
  const section = list.getAttribute('data-side-section');
  if (!section) {
    shuffleSideList(list);
    return;
  }
  void ensureSidePool(section)
    .then((pool) => {
      if (list.isConnected) renderSidePicks(list, pool);
    })
    .catch(() => shuffleSideList(list));
}

interface SideLabels {
  related: string;
  latest: string;
  random: string;
  shuffle: string;
  viewAll: string;
  sections: Record<string, string>;
}

/* Slim detail pages carry an empty sidebar placeholder instead of
   server-rendered picks (detailPageHtml sidebar: 'lazy').
   Build the same blocks lib/details.ts renders server-side
   — own section first (latest for news/collaborations,
   random otherwise), latest news, then latest collaborations
   (random scenes on collaboration pages) — from the section
   pools. Labels come
   from the per-language shell asset. */
function buildLazySidebar(aside: HTMLElement): void {
  const section = aside.getAttribute('data-side-lazy') ?? 'news';
  const labels = (
    window as unknown as { __evaShell?: { side: SideLabels } }
  ).__evaShell?.side;
  if (!labels) return;
  const blocks: { section: string; show: number; random: boolean }[] =
    section === 'news'
      ? [{ section: 'news', show: 5, random: false }]
      : [
          {
            section,
            show: 5,
            random: section !== 'collab',
          },
          { section: 'news', show: 4, random: false },
        ];
  blocks.push(
    section === 'collab'
      ? { section: 'scenes', show: 4, random: true }
      : { section: 'collab', show: 4, random: false },
  );
  aside.innerHTML = blocks
    .map(
      (block) =>
        '<div class="sideblock"><div class="sidehead"><h2>' +
        esc(labels.sections[block.section] ?? block.section) +
        '</h2><span class="sidetag">' +
        esc(block.random ? labels.random : labels.latest) +
        '</span>' +
        (block.random
          ? '<button type="button" class="sideshuffle" data-side-shuffle>↻ ' +
            esc(labels.shuffle) +
            '</button>'
          : '') +
        '</div><div class="sidelist"' +
        (block.random
          ? ' data-side-random data-side-section="' + block.section +
            '" data-show="' + block.show + '"'
          : ' data-side-latest data-side-section="' + block.section +
            '" data-show="' + block.show + '"') +
        '></div><a class="sidemore" href="' +
        escHtml(localizedPath('/' + block.section + '/', eva.lang)) +
        '">' +
        esc(labels.viewAll) +
        ' ›</a></div>',
    )
    .join('');
  aside
    .querySelectorAll<HTMLElement>('[data-side-latest]')
    .forEach((list) => {
      const poolSection = list.getAttribute('data-side-section');
      if (!poolSection) return;
      void ensureSidePool(poolSection)
        .then((pool) => {
          if (list.isConnected) renderLatestPicks(list, pool);
        })
        .catch(() => {
          /* Pool unavailable: leave the block empty rather than
             breaking the page; the card itself is unaffected. */
        });
    });
}

/* Desktop detail sidebar follows the scroll (position:sticky in
   features.css). The sidebar is usually taller than the viewport,
   so a fixed top offset would strand its lower blocks below the
   fold: when it does not fit, stick by its bottom edge instead —
   it scrolls with the page until the bottom is visible, then
   follows. Recomputed as the lazy blocks load and on resize. */
function initStickySidebar(
  aside: HTMLElement,
  disposers: (() => void)[],
): void {
  const mq = window.matchMedia('(min-width:1021px)');
  const update = () => {
    if (!mq.matches) {
      aside.style.top = '';
      return;
    }
    const navOffset = 140;
    aside.style.top =
      Math.min(navOffset, window.innerHeight - aside.offsetHeight - 16) +
      'px';
  };
  update();
  window.addEventListener('resize', update);
  disposers.push(() => window.removeEventListener('resize', update));
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(update);
    ro.observe(aside);
    disposers.push(() => ro.disconnect());
  }
}

export function initDetailSidebar(disposers: (() => void)[]): void {
  document
    .querySelectorAll<HTMLElement>('.detailside')
    .forEach((aside) => initStickySidebar(aside, disposers));
  document
    .querySelectorAll<HTMLElement>('[data-side-lazy]')
    .forEach((aside) => buildLazySidebar(aside));
  document
    .querySelectorAll<HTMLElement>('[data-side-random]')
    .forEach((list) => refreshSideList(list));
  document
    .querySelectorAll<HTMLButtonElement>('[data-side-shuffle]')
    .forEach((btn) => {
      const onClick = () => {
        const list = btn
          .closest('.sideblock')
          ?.querySelector<HTMLElement>('[data-side-random]');
        if (list) refreshSideList(list);
      };
      btn.addEventListener('click', onClick);
      disposers.push(() => btn.removeEventListener('click', onClick));
    });
}
