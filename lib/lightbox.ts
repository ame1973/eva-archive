/**
 * Lightbox — lazy chunk, loaded on the first zoomable-image
 * click/keypress (thin trigger in src/scripts/client.ts).
 * Behaviour unchanged from the shell runtime: gallery cycling,
 * keyboard, wheel/trackpad paging, touch swipe with drag-follow.
 */
/* ---------------- lightbox ---------------- */

interface LightboxState {
  list: HTMLImageElement[];
  idx: number;
}
let lightbox: LightboxState | null = null;
let lbReturnFocus: Element | null = null;

function captionOf(img: HTMLImageElement): string {
  const fig = img.closest('figure');
  if (fig) {
    const fc = fig.querySelector('figcaption');
    if (fc) return fc.textContent ?? '';
  }
  const card = img.closest('.scene,.cx,.person,.staff,.randompanel');
  if (card) {
    const src = card.querySelector('.src');
    if (src && img.closest('.scene,.randompanel')) return src.textContent ?? '';
    const h = card.querySelector('h3');
    if (h) return h.textContent ?? '';
  }
  return img.getAttribute('alt') || '';
}

/* The 1600px derivative for the lightbox: derived from the CDN
   URL pattern (two-image list cards carry only the 480px URL,
   no srcset), falling back to the largest srcset candidate,
   then the displayed source. */
const CDN_IMG_RE =
  /^(https:\/\/[a-z]+\.cdn\.huanxiang\.io\/eva\/v1\/)(?:480|1600)(\/img-[0-9a-f]{32}\.webp)$/;
function fullSrcOf(img: HTMLImageElement): string {
  const src = img.getAttribute('src') || '';
  const cdn = src.match(CDN_IMG_RE);
  if (cdn) return `${cdn[1]}1600${cdn[2]}`;
  const srcset = img.getAttribute('srcset');
  if (srcset) {
    let best = '';
    let bestW = -1;
    for (const part of srcset.split(',')) {
      const [url, descriptor] = part.trim().split(/\s+/);
      const w = descriptor?.endsWith('w')
        ? Number(descriptor.slice(0, -1))
        : 0;
      if (url && w > bestW) {
        best = url;
        bestW = w;
      }
    }
    if (best) return best;
  }
  return img.currentSrc || src;
}

function renderLightbox(): void {
  const box = document.getElementById('lightbox');
  if (!box) return;
  box.hidden = !lightbox;
  const img = lightbox ? lightbox.list[lightbox.idx] : null;
  const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
  if (lbImg && img) {
    /* fullSrcOf derives the 1600px derivative: currentSrc is
       whatever small candidate the slot picked. */
    lbImg.src = fullSrcOf(img);
    lbImg.alt = img.getAttribute('alt') ?? '';
  }
  const count = document.getElementById('lbCount');
  if (count) {
    count.textContent = lightbox
      ? lightbox.idx + 1 + ' / ' + lightbox.list.length
      : '';
  }
  const cap = document.getElementById('lbCap');
  if (cap) cap.textContent = img ? captionOf(img) : '';
  const multi = !!lightbox && lightbox.list.length > 1;
  for (const id of ['lbPrev', 'lbNext']) {
    const b = document.getElementById(id);
    if (b) b.style.display = multi ? '' : 'none';
  }
  if (lightbox) {
    [lightbox.idx - 1, lightbox.idx + 1].forEach((i) => {
      const n =
        lightbox!.list[(i + lightbox!.list.length) % lightbox!.list.length];
      if (n) {
        const pre = new Image();
        pre.src = fullSrcOf(n);
      }
    });
  }
}

/* Images that are not lightbox material: the home hero is a
   background cover, detail-sidebar thumbnails are navigation
   links, and any image wrapped in a link should follow the link.
   News / collab / impact list-card images never open the
   lightbox either (Huan, 2026-12-17): zoom is unified in the
   detail-page gallery, whose first image is the cover. Other
   sections keep lightbox zoom; a card cover with a detail
   page links there instead (wrapped in a link by the page
   runtime, so excluded above). Cards inside a detail page
   are that page's own content, so they stay zoomable. They
   neither open the lightbox nor join its cycle. */
const LB_EXCLUDE = '.hero, .detailside, #bmList, .lightbox, a[href]';
export function lbExcluded(img: HTMLImageElement): boolean {
  if (img.closest(LB_EXCLUDE)) return true;
  return (
    !img.closest('.detailcard') &&
    !!img.closest('.newscard, .collabcard, .impactcard')
  );
}

export function openLightbox(img: HTMLImageElement): void {
  wireControls();
  if (lbExcluded(img)) return;
  /* On a detail page the cycle is that item's own images only —
     the sidebar's discovery thumbnails are unrelated. Elsewhere
     the whole view is the gallery. */
  const scope: ParentNode =
    img.closest('.detailcard') ?? img.closest('.view') ?? document;
  let list = Array.from(scope.querySelectorAll<HTMLImageElement>('img')).filter(
    (im) => im.getClientRects().length > 0 && !lbExcluded(im),
  );
  // Stage galleries may precede the cover's thumbnail in document order.
  const gallery = list.filter((im) => im.closest('.newsgallery'));
  let idx = Math.max(0, list.indexOf(img));
  if (gallery.length) {
    list = gallery;
    if (img.dataset.lbCover) {
      const cover = fullSrcOf(img);
      idx = gallery.findIndex((entry) => fullSrcOf(entry) === cover);
      if (idx < 0) {
        list = [img, ...gallery];
        idx = 0;
      }
    } else {
      idx = Math.max(0, gallery.indexOf(img));
    }
  }
  if (!list.length) list = [img];
  lbReturnFocus = document.activeElement;
  lightbox = { list, idx };
  document.body.style.overflow = 'hidden';
  renderLightbox();
  requestAnimationFrame(() => document.getElementById('lbClose')?.focus());
}
function closeLb(): void {
  lightbox = null;
  document.body.style.overflow = '';
  const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
  if (lbImg) {
    lbImg.style.transition = '';
    lbImg.style.transform = '';
    lbImg.style.opacity = '';
    lbImg.classList.remove('lb-in-next', 'lb-in-prev');
  }
  renderLightbox();
  const back = lbReturnFocus as HTMLElement | null;
  if (back?.focus) back.focus();
}
function stepLb(d: number): void {
  if (lightbox && lightbox.list.length >= 2) {
    lightbox = {
      list: lightbox.list,
      idx: (lightbox.idx + d + lightbox.list.length) % lightbox.list.length,
    };
    renderLightbox();
    /* Clear any swipe-drag offset, then slide the new image in
       from the side it came from. */
    const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
    if (lbImg) {
      lbImg.style.transition = '';
      lbImg.style.transform = '';
      lbImg.style.opacity = '';
      lbImg.classList.remove('lb-in-next', 'lb-in-prev');
      void lbImg.offsetWidth;
      lbImg.classList.add(d > 0 ? 'lb-in-next' : 'lb-in-prev');
    }
  }
}
let controlsWired = false;
function wireControls(): void {
  if (controlsWired) return;
  controlsWired = true;
  document.addEventListener('keydown', (e) => {
    if (!lightbox) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') stepLb(-1);
    else if (e.key === 'ArrowRight') stepLb(1);
    else if (e.key === 'Tab') {
      const box = document.getElementById('lightbox');
      const focusables = box
        ? Array.from(
            box.querySelectorAll<HTMLElement>(
              'button:not([style*="display: none"])',
            ),
          ).filter((el) => el.offsetParent !== null)
        : [];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  document.getElementById('lbClose')?.addEventListener('click', closeLb);
  document.getElementById('lbPrev')?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepLb(-1);
  });
  document.getElementById('lbNext')?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepLb(1);
  });
  {
    const box = document.getElementById('lightbox');
    const lbImg = document.getElementById('lbImg') as HTMLImageElement | null;
    /* A swipe that ends on the stage background would otherwise
       fire a click there and close the lightbox it just paged. */
    let suppressClick = false;
    box?.addEventListener('click', (e) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (e.target === e.currentTarget || (e.target as Element).id === 'lbStage') {
        closeLb();
      }
    });

    /* Mouse wheel / trackpad scroll pages through the gallery:
       down or right is next, up or left is previous. Deltas are
       accumulated so trackpads (many small events) and notched
       wheels (one large event) both take one deliberate scroll
       per image, and a short lock after each step swallows
       trackpad inertia. Ctrl+wheel stays browser zoom. */
    let wheelAcc = 0;
    let wheelAt = 0;
    let wheelLockUntil = 0;
    box?.addEventListener(
      'wheel',
      (e) => {
        if (!lightbox || e.ctrlKey) return;
        e.preventDefault();
        if (lightbox.list.length < 2) return;
        const now = performance.now();
        if (now < wheelLockUntil) return;
        const unit =
          e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
        const delta =
          (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
          unit;
        if (now - wheelAt > 250) wheelAcc = 0;
        wheelAt = now;
        wheelAcc += delta;
        if (Math.abs(wheelAcc) >= 40) {
          stepLb(wheelAcc > 0 ? 1 : -1);
          wheelAcc = 0;
          wheelLockUntil = now + 320;
        }
      },
      { passive: false },
    );

    /* Touch swipe with drag-follow: the image tracks the finger
       once the gesture commits to an axis, a short flick pages
       even under the distance threshold, anything less snaps
       back, and a downward drag past the threshold closes.
       `touch-action: none` on the lightbox (base.css) keeps the
       browser from stealing the gesture for scrolling or
       pull-to-refresh; multi-touch is left alone. */
    interface TouchTrack {
      id: number;
      x: number;
      y: number;
      t: number;
      axis: '' | 'x' | 'y';
    }
    let touch: TouchTrack | null = null;
    const resetDrag = (animate: boolean): void => {
      if (!lbImg) return;
      lbImg.style.transition = animate
        ? 'transform .22s ease, opacity .22s ease'
        : '';
      lbImg.style.transform = '';
      lbImg.style.opacity = '';
    };
    box?.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) {
          touch = null;
          resetDrag(true);
          return;
        }
        const t = e.changedTouches[0];
        touch = {
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
          t: performance.now(),
          axis: '',
        };
        if (lbImg) lbImg.style.transition = '';
      },
      { passive: true },
    );
    box?.addEventListener(
      'touchmove',
      (e) => {
        if (!touch || !lbImg) return;
        const t = Array.from(e.changedTouches).find(
          (c) => c.identifier === touch!.id,
        );
        if (!t) return;
        const dx = t.clientX - touch.x;
        const dy = t.clientY - touch.y;
        if (!touch.axis) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
          touch.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        }
        if (touch.axis === 'x') {
          e.preventDefault();
          /* Resistance when there is nothing to page to. */
          const single = !lightbox || lightbox.list.length < 2;
          lbImg.style.transform = `translateX(${single ? dx * 0.25 : dx}px)`;
          lbImg.style.opacity = String(
            Math.max(0.35, 1 - Math.abs(dx) / 600),
          );
        } else if (dy > 0) {
          e.preventDefault();
          lbImg.style.transform = `translateY(${dy}px)`;
          lbImg.style.opacity = String(Math.max(0.25, 1 - dy / 500));
        }
      },
      { passive: false },
    );
    box?.addEventListener('touchend', (e) => {
      if (!touch) return;
      const track = touch;
      touch = null;
      const t = Array.from(e.changedTouches).find(
        (c) => c.identifier === track.id,
      );
      if (!t) {
        resetDrag(true);
        return;
      }
      const dx = t.clientX - track.x;
      const dy = t.clientY - track.y;
      const vx = dx / Math.max(1, performance.now() - track.t);
      if (track.axis === 'x' && Math.abs(dx) > 10) suppressClick = true;
      if (
        track.axis === 'x' &&
        (Math.abs(dx) > 56 || (Math.abs(dx) > 24 && Math.abs(vx) > 0.35))
      ) {
        stepLb(dx < 0 ? 1 : -1);
      } else if (track.axis === 'y' && dy > 90) {
        suppressClick = true;
        resetDrag(false);
        closeLb();
      } else {
        resetDrag(true);
      }
    });
    box?.addEventListener('touchcancel', () => {
      touch = null;
      resetDrag(true);
    });
  }

}
