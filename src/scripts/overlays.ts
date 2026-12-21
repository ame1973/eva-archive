import { escHtml, t } from '../../lib/eva';
import { CLOSE_SVG } from '../../lib/icons';

/* ---------------- JS-only overlays (injected, not server-rendered) ----
   The report modal and lightbox only exist with JS, so their markup
   is built here instead of shipping in every generated page. The
   report module itself loads on first use. */
function injectOverlays(): void {
  if (document.getElementById('rpModal')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML =
    '<div class="rpmodal" id="rpModal" hidden role="dialog" aria-modal="true" aria-labelledby="rpTitle">' +
    '<div class="rppanel">' +
    '<h2 id="rpTitle"><span>' + escHtml(t('rp.title')) + '</span></h2>' +
    '<p class="lead"><span>' + escHtml(t('rp.lead')) + '</span></p>' +
    '<div class="rpfield"><span class="rplabel" id="rpTypeLabel"><span>' +
    escHtml(t('rp.type')) + '</span></span>' +
    '<div class="seg tight" role="group" aria-labelledby="rpTypeLabel" style="margin: 0">' +
    '<button data-rptype="content" aria-pressed="true"><span>' + escHtml(t('rp.tContent')) + '</span></button>' +
    '<button data-rptype="trans" aria-pressed="false"><span>' + escHtml(t('rp.tTrans')) + '</span></button>' +
    '<button data-rptype="link" aria-pressed="false"><span>' + escHtml(t('rp.tLink')) + '</span></button>' +
    '<button data-rptype="other" aria-pressed="false"><span>' + escHtml(t('rp.tOther')) + '</span></button>' +
    '</div></div>' +
    '<div class="rpfield"><label for="rpPage"><span>' + escHtml(t('rp.page')) + '</span></label>' +
    '<select id="rpPage"></select></div>' +
    '<div class="rpfield"><label for="rpQuote"><span>' + escHtml(t('rp.quote')) + '</span></label>' +
    '<textarea id="rpQuote" rows="3" placeholder="' + escHtml(t('rp.quotePh')) + '"></textarea></div>' +
    '<div class="rpfield"><label for="rpDetail"><span>' + escHtml(t('rp.detail')) + '</span></label>' +
    '<textarea id="rpDetail" rows="4" placeholder="' + escHtml(t('rp.detailPh')) + '"></textarea></div>' +
    '<div class="rpactions">' +
    '<button class="gotobtn" id="rpGithub" style="margin: 0"><span>' + escHtml(t('rp.github')) + '</span></button>' +
    '<button class="shufflebtn" id="rpCopy"><span>' + escHtml(t('rp.copy')) + '</span></button>' +
    '<button class="shufflebtn" id="rpSave"><span>' + escHtml(t('rp.save')) + '</span></button>' +
    '<button class="shufflebtn" id="rpClose"><span>' + escHtml(t('rp.close')) + '</span></button>' +
    '</div>' +
    '<p class="rpstatus" id="rpStatus" aria-live="polite"></p>' +
    '<p class="rpnote"><span>' + escHtml(t('rp.ghNote')) + '</span></p>' +
    '<div class="rpfield"><span class="rplabel"><span>' + escHtml(t('rp.listTitle')) + '</span></span>' +
    '<div class="rplist" id="rpList"></div></div>' +
    '</div></div>' +
    '<div class="lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="' +
    escHtml(t('ui.lbLabel')) + '">' +
    '<div class="lbtop"><span class="lbcount" id="lbCount"></span>' +
    '<span class="lbhint"><span>' + escHtml(t('ui.lbHint')) + '</span></span>' +
    '<button class="lbclose" id="lbClose" aria-label="' + escHtml(t('ui.lbClose')) + '">' + CLOSE_SVG + '</button></div>' +
    '<div class="lbstage" id="lbStage">' +
    '<button class="lbnav lbprev" id="lbPrev" aria-label="' + escHtml(t('ui.lbPrev')) +
    '" style="display: none">‹</button>' +
    '<img id="lbImg" alt="" draggable="false" />' +
    '<button class="lbnav lbnext" id="lbNext" aria-label="' + escHtml(t('ui.lbNext')) +
    '" style="display: none">›</button>' +
    '</div><p class="lbcap" id="lbCap"></p></div>';
  while (wrap.firstChild) document.body.appendChild(wrap.firstChild);
}

/* The report module is lazy-loaded on first use, so every entry
   point must be able to trigger that load: the toolbar button and
   any in-page [data-report-open] button (about / sources). The
   handlers inside lib/report.ts only exist after initReport(), so
   the first click loads the module and re-clicks the same trigger
   to open the modal. reportState is already 'ready' by then, so
   these bootstrap handlers no-op on the re-click (and on every
   later click, which report.ts handles itself) — no double init,
   no double open. A failed load resets to 'idle' so the next
   click retries. */
let reportState: 'idle' | 'loading' | 'ready' = 'idle';
function loadReport(trigger: HTMLElement): void {
  if (reportState !== 'idle') return;
  reportState = 'loading';
  void import('../../lib/report')
    .then((m) => {
      m.initReport();
      reportState = 'ready';
      const target = trigger.isConnected
        ? trigger
        : document.getElementById('rpToolbar');
      target?.click();
    })
    .catch(() => {
      reportState = 'idle';
    });
}

export function initOverlays(): void {
  injectOverlays();
  document.getElementById('rpToolbar')?.addEventListener('click', (e) => {
    loadReport(e.currentTarget as HTMLElement);
  });
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest<HTMLElement>('[data-report-open]');
    if (trigger) loadReport(trigger);
  });
}
