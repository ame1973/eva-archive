import directory from '../data/collab-partners.json';
import type { CollabRecord } from './collab';
import { collabSortDate, listedCollabs } from './collab-list';
import { COLLAB_LABELS, PARTNER_PATH, REGION_LABELS, type Lang } from './config';
import { escAttr as escape } from './details/text';
import { pickLang, localizedPath } from './locale';
import { slugFor } from './slugs';
import { dictValue } from './localize';

interface Partner {
  id: string;
  name: string;
  labels?: Partial<Record<Lang, string>>;
  aliases?: string[];
}

export function partnerName(partner: Partner, lang: Lang): string {
  const label = partner.labels?.[lang];
  if (!label) return partner.name;
  return label.toLowerCase().includes(partner.name.toLowerCase())
    ? label
    : `${label} · ${partner.name}`;
}

export function partnerGroups(records: CollabRecord[]) {
  const byId = new Map<string, CollabRecord[]>();
  let count = 0;
  for (const record of listedCollabs(records)) {
    if (record.partners?.length) count++;
    for (const id of record.partners ?? []) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id)!.push(record);
    }
  }
  const groups = new Map<string, { partner: Partner; records: CollabRecord[] }[]>();
  const sorted: Partner[] = [...directory].sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }),
  );
  for (const partner of sorted) {
    const items = byId.get(partner.id);
    if (!items) continue;
    const initial = partner.name[0].toUpperCase();
    const letter = /^[A-Z]$/.test(initial) ? initial : '#';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter)!.push({ partner, records: items });
  }
  return { groups, count, total: byId.size };
}

export function partnerIndexHtml(index: ReturnType<typeof partnerGroups>, lang: Lang, total: string) {
  const t = (key: string) => escape(dictValue(key, lang) ?? key);
  const tag = (key: string) => `<span class="regiontag">${t(key)}</span>`;
  const row = (record: CollabRecord) => {
    const date = collabSortDate(record);
    const path = localizedPath(`/collab/${slugFor('collab', record.id)}/`, lang);
    const regions = record.regions.map((region) => tag(REGION_LABELS[region])).join('');
    return `<li>${date ? `<time>${date}</time> ` : ''}<a href="${path}">${escape(pickLang(record.i18n.t, lang))}</a>` +
      tag(COLLAB_LABELS[record.category]) + regions +
      (record.unconfirmed ? tag('im.unconf') : '') + '</li>';
  };
  const links: string[] = [];
  const sections: string[] = [];
  for (const [letter, entries] of index.groups) {
    const anchor = 'letter-' + (letter === '#' ? 'other' : letter);
    links.push(`<a href="#${anchor}">${letter}</a>`);
    sections.push(`<h2 id="${anchor}">${letter}</h2>`);
    for (const { partner, records } of entries) {
      const { id, name, labels, aliases } = partner;
      const terms = new Set([name, ...Object.values(labels ?? {}), ...aliases ?? []]);
      const keywords = escape([...terms].join('|'));
      const regions = new Set(records.flatMap(record => record.regions));
      const regionNames = [...regions].map(region => t(REGION_LABELS[region])).join(' · ');
      // Fragment targets reveal the sibling list even without JavaScript.
      sections.push(
        `<a class="partner-link" id="p-${id}" href="?brand=${id}#p-${id}"` +
        ` data-terms="${keywords}" data-regions="${regionNames}" data-latest="${collabSortDate(records[0])}">` +
        `<span>${escape(partnerName(partner, lang))}</span><small>${records.length}</small></a>` +
        `<ul class="yearlist">${records.map(row).join('')}</ul>`,
      );
    }
  }
  const search = t('co.partnerSearch');
  return `<section class="view" id="view-collab"><div class="wrap" id="partners">
  <h1 class="pageh1" tabindex="-1"><span>${t('co.partners')}</span></h1>
  <div id="partner-directory">
    <p class="lead">${escape(total)}</p>
    <p class="partner-unknown" role="alert" hidden>${t('co.partnerUnknown')}</p>
    <div class="partner-tools" hidden>
      <input type="search" aria-label="${search}" placeholder="${search}">
      <label>${t('co.partnerSort')}
        <select>
          <option value="name">${t('co.partnerName')}</option>
          <option value="count">${t('co.partnerCount')}</option>
          <option value="recent">${t('co.partnerRecent')}</option>
        </select>
      </label>
    </div>
    <nav aria-label="${t('co.partnerLetters')}">${links.join('')}</nav>
    <p role="status" hidden>${t('co.partnerEmpty')}</p>
    <div class="partner-grid">${sections.join('')}</div>
  </div>
  <div id="partner-results" hidden>
    <a href="${localizedPath(PARTNER_PATH, lang)}">‹ ${t('co.partnerBack')}</a>
    <p class="lead">${t('co.partnerRecords')} <strong></strong> · <span></span></p>
  </div>
  </div></section>`;
}
