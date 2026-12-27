import { eva, t } from '../eva';
import { localizedPath, pickLang } from '../locale';

const progressKey = 'eva-watched';
const recentKey = 'eva-recent';
const labels = {
  watched: ['已看到', '', '已看到', 'Watched through', '視聴済み', '시청 진도', 'Visto hasta', 'Vu jusqu’à'],
  protect: ['隱藏未看集數的內容', '', '隐藏未看集数的内容', 'Hide unwatched episodes', '未視聴の内容を隠す', '미시청 내용 숨기기', 'Ocultar episodios pendientes', 'Masquer les épisodes à voir'],
  next: ['繼續觀看', '', '继续观看', 'Continue', '続きから', '이어보기', 'Continuar', 'Continuer'],
  recent: ['最近瀏覽', '', '最近浏览', 'Recently viewed', '閲覧履歴', '최근 본 항목', 'Vistos recientemente', 'Consultés récemment'],
  clear: ['清除瀏覽記錄', '', '清除浏览记录', 'Clear history', '履歴を消去', '기록 지우기', 'Borrar historial', 'Effacer l’historique'],
  cite: ['複製引用', '', '复制引用', 'Copy citation', '引用をコピー', '인용 복사', 'Copiar cita', 'Copier la référence'],
  copied: ['已複製', '', '已复制', 'Copied', 'コピーしました', '복사됨', 'Copiado', 'Copié'],
};
const label = (key: keyof typeof labels) => pickLang(labels[key], eva.lang);

function load(key: string): string {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function store(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

function initProgress(list: HTMLElement): void {
  const row = document.createElement('div');
  row.className = 'reading-tools';
  const select = document.createElement('select');
  const watched = document.createElement('label');
  watched.append(label('watched') + ' ', select);
  for (let n = 0; n <= 26; n++) {
    select.add(new Option(n ? `EP ${n} / 26` : '0 / 26', String(n)));
  }
  select.value = '0';
  const protect = document.createElement('input');
  protect.type = 'checkbox';
  try {
    const progress = JSON.parse(load(progressKey) || '{}');
    if (Number.isInteger(progress?.count) && progress.count >= 0 && progress.count <= 26) {
      select.value = String(progress.count);
      protect.checked = progress.protect === true;
    }
  } catch { /* Ignore corrupt preferences. */ }
  const control = document.createElement('label');
  control.append(protect, ' ' + label('protect'));
  const next = document.createElement('a');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  row.append(watched, control, next, status);
  list.before(row);

  function apply(): void {
    const count = Number(select.value);
    const number = String(count + 1).padStart(2, '0');
    next.hidden = count === 26;
    if (count === 26) next.removeAttribute('href');
    else next.href = localizedPath(`/episodes/${number}/`, eva.lang);
    next.textContent = label('next') + ' · EP ' + number + ' ›';
    for (const ep of list.querySelectorAll<HTMLDetailsElement>('details.ep')) {
      const hide = protect.checked && Number(ep.id.slice(2)) > count;
      const body = ep.querySelector<HTMLElement>('.body')!;
      body.hidden = hide;
      let reveal = ep.querySelector<HTMLButtonElement>('.ep-reveal');
      if (!reveal) {
        reveal = document.createElement('button');
        reveal.type = 'button';
        reveal.className = 'ep-reveal bmtool';
        reveal.textContent = t('ui.spoilerReveal');
        reveal.onclick = () => {
          body.hidden = false;
          reveal!.hidden = true;
          body.querySelector<HTMLElement>('a')?.focus();
        };
        body.before(reveal);
      }
      reveal.hidden = !hide;
    }
    for (const figure of document.querySelectorAll<HTMLElement>('#view-episodes .gallery figure')) {
      figure.hidden = protect.checked && count < 26;
    }
  }
  row.onchange = () => {
    const saved = store(progressKey, JSON.stringify({ count: Number(select.value), protect: protect.checked }));
    status.textContent = saved ? '' : t('bm.saveError');
    apply();
  };
  apply();
  document.documentElement.classList.remove('pending-progress');
}

interface Visit { path: string; title: string }

function historyItems(): Visit[] {
  try {
    const items = JSON.parse(load(recentKey) || '[]');
    if (!Array.isArray(items)) return [];
    return items.filter(item => typeof item?.title === 'string' &&
      typeof item.path === 'string' && /^\/[A-Za-z0-9/-]+\/$/.test(item.path) &&
      !item.path.startsWith('//')).slice(0, 20);
  } catch { return []; }
}

function historyPanel(list: HTMLElement): void {
  const recent = historyItems();
  if (!recent.length) return;
  const panel = document.createElement('details');
  panel.className = 'chapter';
  const summary = document.createElement('summary');
  summary.textContent = label('recent') + ' · ' + recent.length;
  const links = document.createElement('ol');
  for (const item of recent) {
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.href = item.path;
    link.textContent = item.title;
    row.append(link);
    links.append(row);
  }
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'bmtool';
  clear.textContent = label('clear');
  clear.onclick = () => {
    if (store(recentKey, '[]')) panel.remove();
    else clear.textContent = t('bm.saveError');
  };
  panel.append(summary, links, clear);
  list.after(panel);
}

export function initReading(): void {
  const episodes = document.getElementById('eplist');
  if (episodes) initProgress(episodes);
  const bookmarks = document.getElementById('bmList');
  if (bookmarks) historyPanel(bookmarks);
  const title = document.querySelector('main h1')?.textContent?.trim();
  const heading = document.querySelector('main .detailcard h1, main[data-crumb-title] h1');
  if (!heading || !title || !document.querySelector('.detailcard, #eplist, .filmhead')) return;
  const path = location.pathname;
  const visits = historyItems().filter(item => item.path !== path);
  store(recentKey, JSON.stringify([{ path, title }, ...visits].slice(0, 20)));

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bmtool cite';
  button.textContent = label('cite');
  button.onclick = async () => {
    const url = document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href;
    const sources = Array.from(document.querySelectorAll<HTMLAnchorElement>(
      '.detailcard .offlinks a, .epfacts a[href^="https:"], .filmhead .chips a',
    ), link => link.href);
    const text = [title, 'EVA Archive', url, ...new Set(sources)].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = label('copied');
      setTimeout(() => { button.textContent = label('cite'); }, 2000);
    } catch {
      window.prompt(label('cite'), text);
    }
  };
  const host = document.querySelector('.detailback') ?? heading;
  host.insertAdjacentElement(host === heading ? 'afterend' : 'beforeend', button);
}
