import { eva, t } from '../eva';

/* Share and masonry are lazy chunks: pages without shareable
   cards / masonry grids never download them. */
let sharePromise: Promise<typeof import('../share')> | null = null;
export function ensureShare(): Promise<typeof import('../share')> {
  sharePromise ??= import('../share');
  return sharePromise;
}
export const SHARE_TARGET_SELECTOR =
  '.newscard, #codexgrid .cx, .detailcard .cx, .detailcard .gamecard, .impactcard, ' +
  '.detailcard [data-music-id], #scenegrid .scene, .detailcard .scene, #view-people .subpanel';

export function wireZoomable(img: HTMLImageElement | null): void {
  if (!img || img.dataset.zoomWired) return;
  /* The home hero is a background cover and sidebar thumbnails
     are links: neither is a zoom target, so neither becomes a
     focusable button. News / collab / impact list-card images
     are not zoom targets either (Huan, 2026-12-17): zoom lives
     in the detail-page gallery, whose first image is the
     cover. Other sections keep zoom; their card covers link
     to the detail page (wrapCardCovers) and are excluded as
     links. Keep in sync with lbExcluded in the shell lightbox
     (src/scripts/client.ts). */
  if (img.closest('.hero, .detailside, #bmList, a[href]')) return;
  if (
    !img.closest('.detailcard') &&
    img.closest('.newscard, .collabcard, .impactcard')
  )
    return;
  img.dataset.zoomWired = '1';
  img.setAttribute('tabindex', '0');
  img.setAttribute('role', 'button');
  img.setAttribute(
    'aria-label',
    t('ui.zoomAlt', { alt: img.getAttribute('alt') || t('ui.still') }),
  );
}

/* Card cover = first image of a card that has a detail page:
   clicking it goes to the detail page, like the title link
   (Huan, 2026-12-17), in every section. Collab / impact list
   cards link every shown image (at most two, "+N" badge
   included) since none of them opens a lightbox (Huan,
   2026-12-18); other sections' remaining card images keep
   their section behaviour (lightbox). Detail pages
   themselves are untouched: there the cover opens the
   gallery lightbox. */
export function wrapCardCovers(scope: ParentNode): void {
  scope
    .querySelectorAll<HTMLElement>(
      '.collabcard, .impactcard, .cx, .scene, .person',
    )
    .forEach((card) => {
      if (card.closest('.detailcard')) return;
      const link = card.querySelector<HTMLAnchorElement>(
        'a.cardtitlelink[href]',
      );
      if (!link) return;
      const imgs = card.matches('.collabcard, .impactcard')
        ? [...card.querySelectorAll<HTMLImageElement>('.cardimgs img, .imgstrip img')]
        : [card.querySelector<HTMLImageElement>('img')].filter(
            (img): img is HTMLImageElement => img !== null,
          );
      imgs.forEach((img) => {
        if (img.closest('a[href]')) return;
        const a = document.createElement('a');
        a.className = 'cardimglink';
        a.href = link.href;
        img.replaceWith(a);
        a.appendChild(img);
        const badge = a.parentElement?.querySelector('.imgmore');
        if (badge) a.appendChild(badge);
      });
    });
}

/* Wire share/bookmark buttons and zoomable images into cards that
 * were inserted after the initial page runtime ran, and let the
 * masonry layout know the card set changed. */
export function wireDynamicCards(scope: ParentNode, view: string): void {
  wrapCardCovers(scope);
  scope
    .querySelectorAll<HTMLImageElement>('img:not(.sidethumbimg)')
    .forEach((img) => wireZoomable(img));
  /* Share buttons first, then bookmark buttons (which move the
     share button into the card footer row), then masonry. */
  void ensureShare()
    .then((m) => {
      m.initShare(view);
    })
    .catch(() => {})
    .finally(() => {
      window.dispatchEvent(new CustomEvent('eva:bookmark-cards', { detail: scope }));
      window.dispatchEvent(new CustomEvent('eva:cards-changed'));
    });
}
