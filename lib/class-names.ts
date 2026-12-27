// Keep these aliases stable across builds. Reserve them for high-frequency
// classes owned by the archive. Source templates and dev mode use long names.
export const classNames = new Map(Object.entries({
  entitylink: 'A', offbtn: 'B', dateline: 'C', minor: 'D',
  newscard: 'E', newsmeta: 'F', newsbody: 'G', cardimg: 'H',
  cardtitlelink: 'I', relatedlinks: 'J', articlebody: 'K', detailview: 'L',
  detailback: 'M', detailgrid: 'N', detailcard: 'O', detailside: 'P',
  detailh1: 'Q', offlinks: 'R', newsfull: 'S', newsgallery: 'T',
  detailcover: 'U', cardimglink: 'V', primary: 'W', nsnav: 'X',
  newspts: 'Y', card: 'Z', wrap: 'AA', collabcard: 'AB',
  regiontag: 'AC', klabel: 'AD', orgline: 'AE', 'cb-major': 'AF',
  'cb-stage': 'AG', impactcard: 'AH', cardheading: 'AI', 'cb-sub': 'AJ',
  'cb-date': 'AK', regionline: 'AL', shortdesc: 'AM', 'cb-sec': 'AN',
  extarrow: 'AO', cardimgs: 'AP', stagegal: 'AQ',
}));

const reserved = new Set(classNames.values());
if (reserved.size !== classNames.size) throw new Error('Duplicate class alias');

function shorten(name: string): string {
  if (reserved.has(name)) throw new Error(`Reserved class name: ${name}`);
  return classNames.get(name) ?? name;
}

export function compactClasses(value: string): string {
  return value.replace(/[^\t\n\f\r ]+/g, shorten);
}

// Astro may process scoped styles twice, so aliases must pass through.
// Skip attribute selectors, whose values can contain URLs and dictionary keys.
export function compactSelector(selector: string): string {
  return selector.replace(/\[[^\]]*\]|\.([\w\u0080-\uFFFF-]+)/g,
    (token, name) => classNames.has(name) ? '.' + classNames.get(name) : token);
}

// HTML snippets in client templates and 404 recommendations have quoted
// class attributes. A template expression may follow the last static token.
export function compactFragment(html: string): string {
  return html.replace(/(\sclass=["'])([^"']*)/g,
    (_, prefix, value) => prefix + compactClasses(value));
}
