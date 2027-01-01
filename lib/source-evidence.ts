import type { PublishedStatus, SourceRef } from './dates';

export const sourceKinds = ['manufacturer', 'organizer', 'press', 'store'] as const;

export function referenceType(sources: SourceRef[]) {
  if (!sources.length) return 'missing';
  const specific = sources.filter(({ href }) => {
    const url = URL.parse(href);
    if (!url || !/^https?:$/.test(url.protocol) || url.searchParams.has('author')) return false;
    return !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/i.test(url.pathname) ||
      ['p', 'id', 'pid'].some(key => url.searchParams.has(key));
  });
  if (!specific.length) return 'directory';
  const reviewed = specific.find(s => s.checkedAt && s.kind && sourceKinds.includes(s.kind));
  return reviewed?.kind ?? 'linked';
}

// Describe the evidence on file. A specific URL alone cannot prove a claim.
export function evidenceHtml(record: {
  sources?: SourceRef[];
  publishedStatus: PublishedStatus;
  coverage?: { detailsChecked: boolean };
}) {
  const labels: string[] = [referenceType(record.sources ?? []), record.publishedStatus];
  if (!record.coverage?.detailsChecked) labels.push('pending');
  return '<p class="source-evidence">' +
    labels.map(label => '<span data-i18n="evidence.' + label + '"></span>').join(' · ') + '</p>';
}
