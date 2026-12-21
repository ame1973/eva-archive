import { esc, eva, reducedMotion, requestJump, t } from '../eva';
import { langIndex } from '../i18n';
import { IMG_SIZES, responsiveAttrs } from '../cdn-image';
import { wireZoomable } from './cards';

interface SceneCard {
  spoiler: boolean;
  img: string | null;
  alt: (string | null)[];
  src: string[];
  quote: string[];
  zh: string[];
  ctx: (string | null)[];
  copy: string[];
}
let SCENES: SceneCard[] = [];
let scenesPromise: Promise<void> | null = null;
function ensureScenes(): Promise<void> {
  scenesPromise ??= import('../../data/scenes.json').then((m) => {
    SCENES = m.default as unknown as SceneCard[];
  });
  return scenesPromise;
}

/* ---------------- module state (survives route changes) ---------------- */
let scenePerson = 'all';
let sceneArc = 'all';
let lastRandom = -1;
let randomBusy = false;
let sceneBag: number[] = [];

function applySceneFilter(): void {
  let n = 0;
  document.querySelectorAll('#scenegrid .scene').forEach((card) => {
    const okP =
      scenePerson === 'all' ||
      (card.getAttribute('data-person') || '').split(' ').includes(scenePerson);
    const okA = sceneArc === 'all' || card.getAttribute('data-arc') === sceneArc;
    card.classList.toggle('hide', !(okP && okA));
    if (okP && okA) n++;
  });
  const c = document.getElementById('scenecount');
  if (c) c.textContent = n === 0 ? t('ui.sceneNone') : t('ui.sceneCount', { n });
}

export function resetSceneFilters(): void {
  scenePerson = 'all';
  sceneArc = 'all';
  document.querySelectorAll('.seg button[data-personfilter]').forEach((x) => {
    x.setAttribute(
      'aria-pressed',
      x.getAttribute('data-personfilter') === 'all' ? 'true' : 'false',
    );
  });
  document.querySelectorAll('.seg button[data-arcfilter]').forEach((x) => {
    x.setAttribute(
      'aria-pressed',
      x.getAttribute('data-arcfilter') === 'all' ? 'true' : 'false',
    );
  });
  applySceneFilter();
}

/* ---------------- random scene (shuffle bag) ---------------- */
function refillBag(): void {
  sceneBag = SCENES.map((_, i) => i);
  for (let i = sceneBag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [sceneBag[i], sceneBag[j]] = [sceneBag[j], sceneBag[i]];
  }
  if (sceneBag.length > 1 && sceneBag[sceneBag.length - 1] === lastRandom) {
    const k = Math.floor(Math.random() * (sceneBag.length - 1));
    const last = sceneBag.length - 1;
    [sceneBag[last], sceneBag[k]] = [sceneBag[k], sceneBag[last]];
  }
}

function pickRandom(): number {
  if (!SCENES.length) return 0;
  if (SCENES.length === 1) {
    lastRandom = 0;
    return 0;
  }
  if (!sceneBag.length) refillBag();
  const i = sceneBag.pop()!;
  lastRandom = i;
  return i;
}

function renderRandom(idx: number): void {
  const randomBody = document.getElementById('randomBody');
  const randomSys = document.getElementById('randomSys');
  const card = SCENES[idx];
  if (!randomBody || !randomSys || !card) return;
  const li = langIndex(eva.lang);
  const context = card.ctx[li] ?? '';
  const preview = context.match(/<p>.*?<\/p>/s)?.[0] ?? context;
  randomSys.textContent = t('ui.randomTitle') + ' ' + (idx + 1) + ' / ' + SCENES.length;
  randomBody.innerHTML =
    '<img loading="lazy" decoding="async" ' +
    responsiveAttrs(card.img ?? '', IMG_SIZES.cardSingle) +
    ' alt="' + esc(card.alt[li] ?? '') + '">' +
    '<div><p class="src">' + esc(card.src[li]) + '</p>' +
    (card.quote[li] ? '<blockquote lang="ja">' + esc(card.quote[li]) + '</blockquote>' : '') +
    '<p class="zh' + (card.spoiler ? ' spoil' : '') + '">' + esc(card.zh[li]) + '</p>' +
    (preview ? '<div class="ctx spoil articlebody">' + preview + '</div>' : '') +
    '<div class="rbtns"><button class="copybtn" id="randomCopy">' +
    esc(t('ui.copyLine')) + '</button>' +
    '<button class="copybtn" id="randomGo">' + esc(t('ui.randomGo')) +
    '</button></div></div>';
  wireZoomable(randomBody.querySelector('img'));
  const cb = document.getElementById('randomCopy')!;
  cb.hidden = !card.quote[li];
  cb.addEventListener('click', () => {
    const text = card.copy[li] || card.quote[li];
    const done = () => {
      cb.textContent = t('ui.copied');
      setTimeout(() => {
        cb.textContent = t('ui.copyLine');
      }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => {
        cb.textContent = t('ui.copyFail');
      });
    } else cb.textContent = t('ui.copyFail');
  });
  document.getElementById('randomGo')!.addEventListener('click', () => {
    requestJump({ view: 'scenes', sceneIdx: idx, resetFilters: true });
  });
}

function drawRandom(animate: boolean): void {
  const randomPanel = document.getElementById('randomPanel');
  const randomSys = document.getElementById('randomSys');
  if (!SCENES.length || randomBusy || !randomPanel) return;
  const idx = pickRandom();
  if (animate && !reducedMotion()) {
    randomBusy = true;
    if (randomSys) randomSys.textContent = t('ui.randomDrawing');
    randomPanel.classList.add('drawing');
    setTimeout(() => {
      renderRandom(idx);
      randomPanel.classList.remove('drawing');
      randomBusy = false;
    }, 220);
  } else renderRandom(idx);
}

export function initSceneFilters(): void {
  /* Scene dual filter: person x arc */
  document.querySelectorAll('.seg button[data-personfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.seg button[data-personfilter]').forEach((x) => {
        x.setAttribute('aria-pressed', 'false');
      });
      b.setAttribute('aria-pressed', 'true');
      scenePerson = b.getAttribute('data-personfilter')!;
      applySceneFilter();
    });
  });
  document.querySelectorAll('.seg button[data-arcfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.seg button[data-arcfilter]').forEach((x) => {
        x.setAttribute('aria-pressed', 'false');
      });
      b.setAttribute('aria-pressed', 'true');
      sceneArc = b.getAttribute('data-arcfilter')!;
      applySceneFilter();
    });
  });
  if (document.getElementById('scenegrid')) {
    document.querySelectorAll('.seg button[data-personfilter]').forEach((x) => {
      x.setAttribute(
        'aria-pressed',
        x.getAttribute('data-personfilter') === scenePerson ? 'true' : 'false',
      );
    });
    document.querySelectorAll('.seg button[data-arcfilter]').forEach((x) => {
      x.setAttribute(
        'aria-pressed',
        x.getAttribute('data-arcfilter') === sceneArc ? 'true' : 'false',
      );
    });
    applySceneFilter();
  }
}

export function initRandomScene(disposers: (() => void)[]): void {
  let lazyDisposed = false;
  disposers.push(() => { lazyDisposed = true; });
  /* Random scene panel (home) + scenes-page random jump. The scene
     data chunk loads when the panel approaches the viewport, not
     during initial hydration (it sits well below the fold). */
  const randomPanelEl = document.getElementById('randomPanel');
  if (randomPanelEl) {
    const loadRandom = () => {
      void ensureScenes().then(() => {
        if (lazyDisposed) return;
        if (lastRandom >= 0) renderRandom(lastRandom);
        else drawRandom(false);
      });
    };
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            loadRandom();
          }
        },
        { rootMargin: '600px' },
      );
      io.observe(randomPanelEl);
      disposers.push(() => io.disconnect());
    } else {
      loadRandom();
    }
    document
      .getElementById('randomAgain')
      ?.addEventListener('click', () => drawRandom(true));
  }
  document.getElementById('sceneRandomJump')?.addEventListener('click', () => {
    void ensureScenes().then(() => {
      requestJump({ view: 'scenes', sceneIdx: pickRandom(), resetFilters: true });
    });
  });
}

export function refreshScenes(): void {
  applySceneFilter();
  if (lastRandom >= 0 && document.getElementById('randomPanel')) {
    renderRandom(lastRandom);
  }
}
