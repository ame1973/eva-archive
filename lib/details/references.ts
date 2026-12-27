import { appearances } from '../archive-links';
import { localizedPath, pickLang, type Lang } from '../locale';
import { dictValue } from '../localize';
import { archive, detailItems, getDetail, type DetailItem } from './registry';
import { escAttr, stripTags } from './text';

const labels = {
  compare: ['並排比較', '', '并排比较', 'Compare side by side', '並べて比較', '나란히 비교', 'Comparar', 'Comparer'],
  battles: ['使徒出場與戰鬥', '', '使徒出场与战斗', 'Angel appearances and battles', '使徒の登場と戦闘', '사도 등장과 전투', 'Apariciones y batallas de los ángeles', 'Apparitions et combats des Anges'],
  units: ['機體改裝與裝備', '', '机体改装与装备', 'EVA upgrades and equipment', '機体の改修と装備', '기체 개조와 장비', 'Mejoras y equipo EVA', 'Modifications et équipements des EVA'],
  music: ['場景與原聲專輯', '', '场景与原声专辑', 'Scenes and soundtrack albums', '場面とサウンドトラック', '장면과 사운드트랙', 'Escenas y bandas sonoras', 'Scènes et bandes originales'],
};

// Voice cast entries use the same credit keys as the sourced staff cards.
const cast: Record<string, string> = {
  shinji: 'bh.028', rei: 'bh.032', asuka: 'bh.036', kaworu: 'bh.040',
  misato: 'bh.044', gendo: 'bh.048', mari: 'bh.052', kaji: 'bh.056',
};

export function addReferences(html: string, view: string, lang: Lang): string {
  const text = (key: string) => escAttr(stripTags(dictValue(key, lang) ?? ''));
  const label = (key: keyof typeof labels) => pickLang(labels[key], lang);
  const link = (path: string, name: string) => `<a href="${localizedPath(path, lang)}">${name}</a>`;
  const entry = (item: DetailItem) => link(item.path, escAttr(stripTags(pickLang(item.titles, lang))));
  const directory = (name: string, rows: string[]) => `<details class="archive-ref"><summary>${name}</summary>
    <ul>${rows.map(row => `<li>${row}</li>`).join('')}</ul></details>`;
  const content: string[] = [];
  if (view === 'people' || view === 'codex') {
    const people = view === 'people';
    const records = detailItems(view).filter(item => people || item.group === 'eva');
    const options = records.map(item =>
      `<option value="${item.id}">${escAttr(stripTags(pickLang(item.titles, lang)))}</option>`,
    ).join('');
    const panels = records.map(item => {
      const key = (people ? 'pp.' : 'cx.') + item.id;
      const credit = people && cast[item.id] ? link('/behind/#behind-staff', text(cast[item.id])) : '';
      const summary = people ? text(key + '.role') : text(key + '.meta');
      const description = people ? text(key + '.ver') || text(key + '.surface') : text(key + '.desc');
      const peers = archive.related(item).filter(other => other.section === 'codex' ||
        other.section === 'people').map(entry);
      return `<div data-profile="${item.id}"><h3>${entry(item)}</h3>${credit}
        ${summary ? `<p>${summary}</p>` : ''}
        ${description ? `<p class="spoil">${description}</p>` : ''}
        ${peers.join(' · ')}</div>`;
    });
    content.push(`<details class="archive-ref" data-compare><summary>${label('compare')}</summary>
      <div class="compare-grid">${[1, 2].map(n => `<select aria-label="${label('compare')} ${n}">${options}</select>`).join('')}
      ${panels.join('')}</div></details>`);
    if (people) {
      content.push(directory(text('seg.behindStaff'), Object.entries(cast).map(([id, key]) =>
        entry(getDetail('people', id)!) + ' · ' + link('/behind/#behind-staff', text(key)),
      ).concat(['060', '064', '068', '072', '076', '080', '084', '088'].map(id =>
        link('/behind/#behind-staff', text('bh.' + id)) + ' · ' + text('bh.' + String(Number(id) + 1).padStart(3, '0')),
      ))));
    } else {
      content.push(directory(label('battles'), Object.entries(appearances).map(([id, episodes]) =>
        entry(getDetail('codex', id)!) + ' · ' + episodes.map(n =>
          link('/episodes/' + String(n).padStart(2, '0') + '/', 'TV ' + n),
        ).join(' / ') + `<p class="spoil">${text('cx.' + id + '.spoil')}</p>`,
      )));
      content.push(directory(label('units'), ['unit01', 'unit02', 'unit08'].map(id => {
        const unit = getDetail('codex', id)!;
        return entry(unit) + ' · ' + archive.related(unit).filter(item => item.section === 'codex').map(entry).join(' / ');
      })));
    }
  }
  if (view === 'music') {
    const rows = detailItems('music').flatMap(album => {
      const scenes = archive.related(album).filter(item => item.section === 'scenes');
      return scenes.length ? [entry(album) + ' · ' + scenes.map(entry).join(' / ')] : [];
    });
    if (rows.length) content.push(directory(label('music'), rows));
  }
  if (view === 'timeline' || view === 'versions' || view === 'questions') {
    const endings = [
      ['/episodes/26/', 'seg.storyTv', 'tl.tvend.p'],
      ['/story/#story-eoe', 'eoe.t', 'eoe.point'],
      ['/rebuild/thrice/', 'rb.thrice.title', 'rb.thrice.v1'],
    ];
    content.push(directory(text('pp.dtVer'), endings.map(([path, title, description]) =>
      link(path, text(title)) + `<p class="spoil">${text(description)}</p>`,
    ).concat([link('/timeline/#timeline-tv', text('seg.tlTv')) + ' · ' +
      link('/timeline/#timeline-rebuild', text('seg.rebuildOnly')) + ' · ' +
      link('/versions/', text('h.versions'))])));
  }
  return html.replace(/<\/h1>/, () => '</h1>' + content.join(''));
}
