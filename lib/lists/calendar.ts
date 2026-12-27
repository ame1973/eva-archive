import { fetchDataJson } from '../data-base';
import { eva } from '../eva';
import { localizedPath, pickLang } from '../locale';

const labels = {
  calendar: ['活動日曆與歷史上的今天', '', '活动日历与历史上的今天', 'Calendar and on this day', 'イベントと過去の今日', '행사 달력과 역사 속 오늘', 'Calendario y efemérides', 'Calendrier et éphémérides'],
  event: ['活動', '', '活动', 'Events', 'イベント', '행사', 'Eventos', 'Événements'],
  release: ['發售', '', '发售', 'Releases', '発売', '발매', 'Lanzamientos', 'Sorties'],
  history: ['歷年同日新聞', '', '历年同日新闻', 'On this day', '過去の同日のニュース', '지난해 오늘의 뉴스', 'Tal día como hoy', 'Ce jour dans l’histoire'],
  updates: ['最近更新', '', '最近更新', 'Latest updates', '最近の更新', '최근 업데이트', 'Últimas actualizaciones', 'Dernières mises à jour'],
  empty: ['當日沒有記錄', '', '当日没有记录', 'No entries for this day', '該当なし', '기록 없음', 'Sin registros', 'Aucune entrée'],
  retry: ['重新載入', '', '重新加载', 'Retry', '再試行', '다시 시도', 'Reintentar', 'Réessayer'],
};
type Entry = ['event' | 'release' | 'history' | 'updates', string, string, string, string];

export function initCalendar(anchor: HTMLElement): void {
  const label = (key: keyof typeof labels) => pickLang(labels[key], eva.lang);
  const panel = document.createElement('details');
  panel.className = 'archive-calendar';
  const header = document.createElement('summary');
  header.textContent = label('calendar');
  const date = document.createElement('input');
  date.type = 'date';
  date.setAttribute('aria-label', label('calendar'));
  date.value = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Hong_Kong' }).format(new Date());
  const mode = document.createElement('select');
  mode.setAttribute('aria-label', label('calendar'));
  mode.add(new Option(label('event') + ' / ' + label('release'), 'event'));
  mode.add(new Option(label('history'), 'history'));
  mode.add(new Option(label('updates'), 'updates'));
  const results = document.createElement('ol');
  results.setAttribute('aria-live', 'polite');
  panel.append(header, mode, date, results);
  anchor.before(panel);

  let sequence = 0;
  const cache = new Map<string, Entry[]>();
  async function render() {
    const request = ++sequence;
    const day = date.value;
    const tab = mode.value;
    date.hidden = tab === 'updates';
    results.replaceChildren();
    if (!day && !date.hidden) return;
    const key = date.hidden ? 'updates' : String(Number(day.slice(5, 7)));
    results.textContent = '…';
    try {
      const data = cache.get(key) ?? await fetchDataJson<Entry[]>(`list/calendar/${eva.lang}/${key}.json`, 'calendar');
      cache.set(key, data);
      if (sequence !== request) return;
      const rows = data.filter(([kind, start, end]) => {
        if (tab === 'updates') return kind === 'updates';
        if (tab === 'history') return kind === 'history' && start < day && start.slice(5) === day.slice(5);
        return kind !== 'history' && start <= day && end >= day;
      });
      rows.sort((a, b) => b[1].localeCompare(a[1]));
      results.textContent = rows.length ? '' : label('empty');
      for (const [kind, start, end, href, title] of rows) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = localizedPath(href, eva.lang);
        link.textContent = title;
        const range = start === end ? start : start + ' – ' + end;
        const prefix = tab === 'event' ? label(kind) + ' · ' : '';
        row.append(prefix + range + ' · ', link);
        results.append(row);
      }
    } catch {
      if (request !== sequence) return;
      const retry = document.createElement('button');
      retry.textContent = label('retry');
      retry.onclick = render;
      results.replaceChildren(retry);
    }
  }
  panel.ontoggle = () => { if (panel.open) void render(); };
  mode.onchange = date.onchange = render;
}
