import profiles from '../data/production-staff.json';
import { escAttr } from './details/text';
import { localizedPath, pickLang, type Lang } from './locale';
import { works, type WorkId } from './works';

export function staffLinks(work: WorkId, lang: Lang) {
  return profiles.filter(profile => profile.works.includes(work)).map(profile =>
    '<a href="' + localizedPath('/behind/#staff-' + profile.id, lang) + '">' +
      escAttr(pickLang(profile.name, lang)) + '</a>');
}

export function productionStaff(lang: Lang) {
  const text = (values: string[]) => escAttr(pickLang(values, lang));
  return profiles.map(profile => {
    const films = profile.works.map(key => {
      const work = works[key as WorkId];
      if (!work) throw new Error('Unknown staff credit ' + key);
      return '<a href="' + localizedPath(work.path, lang) + '">' + work.label + '</a>';
    });
    return `<article class="staff" id="staff-${profile.id}"><div class="in">
      <h3>${text(profile.name)}</h3><p class="role">${text(profile.role)}</p>
      <p>${text(profile.note)}</p><div class="chips">${films.join('')}
      <a href="${escAttr(profile.href)}">${escAttr(profile.source)} ↗</a></div>
    </div></article>`;
  }).join('');
}
