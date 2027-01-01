import editions from '../../data/editions.json';
import { works, type WorkId } from '../../lib/works';

const columns = ['edition', 'format', 'changes', 'links'];
const headings = columns.map(id =>
  `<th scope="col"><span data-i18n="versions.${id}"></span></th>`).join('');
const rows = editions.map(({ key, work, format, url, label, searchIdx }) => {
  const guide = works[work as WorkId];
  if (!guide) throw new Error('Unknown edition guide ' + work);
  const path = work === 'work:tv' ? '/episodes/21/' : guide.path;
  const name = work === 'work:tv' ? 'TV 21' : guide.label;
  return `<tr data-search-idx="${searchIdx}">
    <td><span data-i18n="${key}.title"></span></td>
    <td data-i18n-h="versions.format">${format}</td>
    <td data-i18n-h="versions.changes"><span data-i18n="${key}.body"></span></td>
    <td data-i18n-h="versions.links"><div class="chips">
      <a href="${path}">${name}</a><a href="${url}">${label} ↗</a>
    </div></td>
  </tr>`;
}).join('');

export default `<section class="view" id="view-versions">
  <div class="wrap">
    <h2><span data-i18n="h.versions"></span></h2>
    <p class="lead" id="edition-summary"><span data-i18n="versions.lead"></span></p>
    <table class="editions" aria-labelledby="edition-summary">
      <thead><tr>${headings}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="chips">
      <a href="/watch/"><span data-i18n="sub.watch"></span> ›</a>
      <a href="/episodes/"><span data-i18n="sub.episodes"></span> ›</a>
      <a href="/rebuild/"><span data-i18n="sub.rebuild"></span> ›</a>
      <a href="/behind/#behind-staff"><span data-i18n="seg.behindStaff"></span> ›</a>
    </div>
  </div>
</section>`;
