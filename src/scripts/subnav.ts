import { t } from '../../lib/eva';
import { type Lang } from '../../lib/i18n';
import { GROUPS, GROUP_LABEL, GROUP_OF, viewPath } from '../../lib/navigation';

export function initBreadcrumb(
  shellView: string,
  lang: Lang,
  main: HTMLElement | null,
  newsPage?: number,
): (sub: string | null) => void {
  const group = GROUP_OF[shellView] ?? 'home';
  const curItem = GROUPS[group].find((it) => it[0] === shellView);

  const pageTitle = main?.getAttribute('data-crumb-title') ||
    main?.querySelector('.detailcard h1.detailh1')?.textContent?.replace(/\s+/g, ' ').trim();

  function renderCrumb(sub: string | null): void {
    const crumb = document.getElementById('crumb');
    if (!crumb || shellView === 'home') return;
    const btn = sub
      ? document.querySelector('.seg button[data-target="' + sub + '"]')
      : null;
    const subLabel = btn
      ? (btn.textContent ?? '').replace(/\s+/g, ' ').trim()
      : '';
    const mkBtn = (goto: string, label: string) => {
      const b = document.createElement('a');
      b.href = viewPath(goto, lang);
      b.setAttribute('data-goto', goto);
      b.textContent = label;
      return b;
    };
    const sep = () => {
      const s = document.createElement('span');
      s.className = 'sep';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = '›';
      return s;
    };
    crumb.replaceChildren(
      mkBtn('home', t('sub.home')),
      sep(),
      mkBtn(GROUPS[group][0][0], t(GROUP_LABEL[group])),
      sep(),
    );
    /* Leaf below the view level: a sub-panel selection, a detail
       page's own title, or a news pagination page number. With a
       leaf present the view level is a button back to the listing
       (on detail pages it used to be the current-page span, so the
       section name was not clickable). */
    const leaf =
      sub && subLabel
        ? subLabel
        : pageTitle ||
          (newsPage && newsPage > 1 ? String(newsPage) : '');
    if (leaf) {
      const cur = document.createElement('span');
      cur.className = 'sub';
      cur.setAttribute('aria-current', 'page');
      cur.textContent = leaf;
      crumb.append(mkBtn(shellView, curItem ? t(curItem[1]) : ''), sep(), cur);
    } else {
      const cur = document.createElement('span');
      cur.className = 'cur';
      cur.setAttribute('aria-current', 'page');
      cur.textContent = curItem ? t(curItem[1]) : '';
      crumb.append(cur);
    }
  }
  window.addEventListener('eva:sub', (e) => {
    renderCrumb((e as CustomEvent<string>).detail);
  });
  return renderCrumb;
}

/* Centre the active subnav tab when it overflows, and show the
   overflow affordance: tappable arrows
   flanking the row in normal flow, so they never overlay the
   tabs, and only while the tabs do not fit the available width
   (the row's scrollbar is hidden, so otherwise nothing reads as
   scrollable). The wrap/arrows are injected here rather than
   server-rendered into every page. */
export function initSubnav(): void {
  const nav = document.getElementById('subnav');
  if (nav) {
    const wrap = document.createElement('div');
    wrap.className = 'subnavwrap';
    nav.parentNode?.insertBefore(wrap, nav);
    const mkArrow = (dir: 1 | -1, labelKey: string, glyph: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className =
        'subnavarrow ' + (dir < 0 ? 'subnavarrow-left' : 'subnavarrow-right');
      b.setAttribute('aria-label', t(labelKey));
      b.textContent = glyph;
      b.addEventListener('click', () => {
        nav.scrollBy({ left: dir * nav.clientWidth * 0.7, behavior: 'smooth' });
      });
      return b;
    };
    const leftArrow = mkArrow(-1, 'ui.subNavPrev', '‹');
    const rightArrow = mkArrow(1, 'ui.subNavNext', '›');
    wrap.append(leftArrow, nav, rightArrow);
    const updateEdges = () => {
      /* Fit is judged against the wrap's full width, not the row's
         current width: showing the arrows shrinks the row, and
         judging by the shrunken width would keep them up in the
         band where the tabs alone would have fitted. */
      const overflow = nav.scrollWidth > wrap.clientWidth + 4;
      const max = nav.scrollWidth - nav.clientWidth;
      wrap.toggleAttribute('data-overflow', overflow);
      leftArrow.disabled = nav.scrollLeft <= 4;
      rightArrow.disabled = nav.scrollLeft >= max - 4;
    };
    /* Show/hide the arrows first so centring uses the row's final
       width, then refresh the arrows' enabled state. */
    updateEdges();
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (active && nav.scrollWidth > nav.clientWidth) {
      const offset = active.getBoundingClientRect().left - nav.getBoundingClientRect().left;
      nav.scrollLeft += offset - (nav.clientWidth - active.offsetWidth) / 2;
    }
    updateEdges();
    nav.addEventListener('scroll', updateEdges, { passive: true });
    window.addEventListener('resize', updateEdges);
    requestAnimationFrame(updateEdges);
    setTimeout(updateEdges, 350);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(updateEdges).observe(nav);
    }
  }
}
