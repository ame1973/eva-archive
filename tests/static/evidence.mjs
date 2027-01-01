import { referenceType } from '../../lib/source-evidence.ts';
import slugs from '../../data/slugs.json' with { type: 'json' };

export function checkEvidence({ LANGS, prefix, read, ok }) {
  const ref = href => ({ href, label: 'Source', publishedAt: null });
  ok(referenceType([]) === 'missing' &&
    referenceType([ref('https://example.com/')]) === 'directory' &&
    referenceType([ref('https://example.com/en/?author=4')]) === 'directory' &&
    referenceType([ref('https://example.com/?p=123')]) === 'linked',
  'homepages and author lists do not count as article links');
  for (const lang of LANGS) {
    const page = id => read(prefix(lang) + 'collab/' + slugs.collab[id] + '/index.html');
    const figure = page('t86');
    const event = page('e286');
    ok(figure.includes('hobby-wave.com/products/dt160/') &&
      /class="source-evidence">[^<]*<span[^>]*>[^<]+<\/span> · <span[^>]*>[^<]+/.test(figure),
      lang + ' localized source and date evidence');
    ok(event.includes('2017-05-01') && event.includes('2017-05-13') &&
      event.includes('prtimes.jp/main/html/rd/'), lang + ' release and event dates are distinct');
    ok(!read(prefix(lang) + 'news/index.html').includes('class="source-evidence"'),
      lang + ' evidence stays off list cards');
  }
}
