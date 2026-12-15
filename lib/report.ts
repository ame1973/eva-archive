/**
 * Error-report modal — port of the report half of the original
 * js/news-report.js. Reports go to GitHub Issues on the public repo
 * (prefilled), with copy-to-clipboard and local-list fallbacks.
 * Initialised once by the shell; the modal markup lives in the shell.
 */
import { eva, t } from './eva';

const PAGEKEYS: [string, string][] = [
  ['home', 'nav.home'], ['about', 'sub.about'], ['news', 'sub.news'],
  ['bookmarks', 'sub.bookmarks'], ['official', 'sub.official'],
  ['story', 'sub.story'], ['episodes', 'sub.episodes'], ['rebuild', 'sub.rebuild'],
  ['watch', 'sub.watch'], ['codex', 'sub.codex'], ['people', 'sub.people'],
  ['scenes', 'sub.scenes'], ['music', 'sub.music'], ['quiz', 'sub.quiz'],
  ['analysis', 'sub.analysis'], ['symbols', 'sub.symbols'],
  ['pilgrimage', 'sub.pilgrimage'], ['anno', 'sub.anno'], ['manga', 'sub.manga'],
  ['impact', 'sub.impact'], ['collab', 'sub.collab'], ['behind', 'sub.behind'], ['sources', 'sub.sources'],
];
const TYPEKEYS: Record<string, string> = {
  content: 'rp.tContent',
  trans: 'rp.tTrans',
  link: 'rp.tLink',
  other: 'rp.tOther',
};

interface SavedReport {
  type: string;
  page: string;
  quote: string;
  detail: string;
  date: string;
}

export function initReport(): () => void {
  const modal = document.getElementById('rpModal');
  if (!modal) return () => {};
  const pageSel = document.getElementById('rpPage') as HTMLSelectElement;
  const quoteEl = document.getElementById('rpQuote') as HTMLTextAreaElement;
  const detailEl = document.getElementById('rpDetail') as HTMLTextAreaElement;
  const statusEl = document.getElementById('rpStatus')!;
  const listEl = document.getElementById('rpList')!;
  let rpType = 'content';
  let lastFocus: Element | null = null;
  const KEY = 'eva-reports-v1';
  let saved: SavedReport[] = [];
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw) || [];
  } catch {
    saved = [];
  }
  if (!Array.isArray(saved)) saved = [];
  function persist(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      /* ignore */
    }
  }

  function fillPages(keep?: string): void {
    const cur = keep || pageSel.value || eva.view || 'home';
    pageSel.innerHTML = '';
    PAGEKEYS.forEach((p) => {
      const o = document.createElement('option');
      o.value = p[0];
      o.textContent = t(p[1]);
      pageSel.appendChild(o);
    });
    pageSel.value = cur;
    if (pageSel.value !== cur) pageSel.value = 'home';
  }
  function pageName(v: string): string {
    for (const p of PAGEKEYS) if (p[0] === v) return t(p[1]);
    return v;
  }
  function renderList(): void {
    listEl.innerHTML = '';
    if (!saved.length) {
      const p = document.createElement('p');
      p.style.color = 'var(--mut)';
      p.style.margin = '0';
      p.textContent = t('rp.listEmpty');
      listEl.appendChild(p);
      return;
    }
    saved.forEach((r, idx) => {
      const card = document.createElement('div');
      card.className = 'rpitem';
      const meta = document.createElement('p');
      meta.className = 'rpmeta';
      meta.textContent =
        t(TYPEKEYS[r.type] || 'rp.tOther') + ' // ' + pageName(r.page) +
        ' // ' + (r.date || '');
      card.appendChild(meta);
      if (r.quote) {
        const q = document.createElement('p');
        q.textContent = '「' + r.quote + '」';
        card.appendChild(q);
      }
      if (r.detail) {
        const d = document.createElement('p');
        d.textContent = r.detail;
        card.appendChild(d);
      }
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = t('rp.delete');
      del.addEventListener('click', () => {
        saved.splice(idx, 1);
        persist();
        renderList();
      });
      card.appendChild(del);
      listEl.appendChild(card);
    });
  }
  function buildReport(): { text: string; quote: string; detail: string; date: string } | null {
    const quote = quoteEl.value.trim();
    const detail = detailEl.value.trim();
    if (!quote && !detail) {
      statusEl.textContent = t('rp.needDetail');
      return null;
    }
    const now = new Date();
    const date =
      now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) +
      '-' + ('0' + now.getDate()).slice(-2);
    const lines = [
      t('rp.subject'),
      t('rp.fType') + '：' + t(TYPEKEYS[rpType]),
      t('rp.fPage') + '：' + pageName(pageSel.value),
      t('rp.fLang') + '：' + t('rp.langName'),
    ];
    if (quote) lines.push(t('rp.fQuote') + '：「' + quote + '」');
    if (detail) lines.push(t('rp.fDetail') + '：' + detail);
    lines.push(t('rp.fDate') + '：' + date);
    return { text: lines.join('\n'), quote, detail, date };
  }
  function openReport(): void {
    lastFocus = document.activeElement;
    let sel = '';
    try {
      sel = String(window.getSelection() || '').trim();
    } catch {
      /* ignore */
    }
    if (sel) quoteEl.value = sel.slice(0, 600);
    fillPages(eva.view || 'home');
    statusEl.textContent = '';
    renderList();
    modal!.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => detailEl.focus(), 60);
  }
  function closeReport(): void {
    modal!.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && (lastFocus as HTMLElement).focus) {
      (lastFocus as HTMLElement).focus();
    }
  }

  const toolbarBtn = document.getElementById('rpToolbar');
  toolbarBtn?.addEventListener('click', openReport);
  const onDocClick = (e: Event) => {
    const target = e.target as Element;
    if (target.closest('[data-report-open]')) openReport();
  };
  document.addEventListener('click', onDocClick);
  document.getElementById('rpClose')?.addEventListener('click', closeReport);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeReport();
  });
  const onKeydown = (e: KeyboardEvent) => {
    if (modal!.hidden) return;
    if (e.key === 'Escape') closeReport();
    else if (e.key === 'Tab') {
      const focusables = Array.from(
        modal!.querySelectorAll<HTMLElement>(
          'button, select, textarea, input, a[href]',
        ),
      ).filter((el) => el.offsetParent !== null);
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
  };
  document.addEventListener('keydown', onKeydown);
  document.querySelectorAll('.seg button[data-rptype]').forEach((b) => {
    b.addEventListener('click', () => {
      rpType = b.getAttribute('data-rptype')!;
      document.querySelectorAll('.seg button[data-rptype]').forEach((x) => {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
    });
  });
  document.getElementById('rpCopy')?.addEventListener('click', () => {
    const r = buildReport();
    if (!r) return;
    const done = () => {
      statusEl.textContent = t('rp.copied');
    };
    const fail = () => {
      statusEl.textContent = t('rp.copyFail');
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(r.text).then(done, () => {
        const ta = document.createElement('textarea');
        ta.value = r.text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          if (document.execCommand('copy')) done();
          else fail();
        } catch {
          fail();
        }
        document.body.removeChild(ta);
      });
    } else fail();
  });
  document.getElementById('rpGithub')?.addEventListener('click', () => {
    const r = buildReport();
    if (!r) return;
    const title =
      t('rp.subject') + ' ' + t(TYPEKEYS[rpType]) + '｜' + pageName(pageSel.value);
    let body = r.text;
    if (body.length > 5500) body = body.slice(0, 5500) + '\n' + t('rp.ghTrunc');
    const url =
      'https://github.com/ame1973/eva-archive/issues/new?title=' +
      encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    statusEl.textContent = t('rp.ghOpened');
  });
  document.getElementById('rpSave')?.addEventListener('click', () => {
    const r = buildReport();
    if (!r) return;
    saved.unshift({
      type: rpType,
      page: pageSel.value,
      quote: r.quote,
      detail: r.detail,
      date: r.date,
    });
    persist();
    renderList();
    statusEl.textContent = t('rp.saved');
  });

  const onLang = () => {
    fillPages();
    renderList();
  };
  eva.onLangCallbacks.add(onLang);
  fillPages(eva.view || 'home');
  renderList();

  return () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKeydown);
    eva.onLangCallbacks.delete(onLang);
  };
}
