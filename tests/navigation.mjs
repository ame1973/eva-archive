import assert from 'node:assert/strict';

export function staticLinks(html, route) {
  const body = html.slice(html.indexOf('<body')).replace(/<script\b[^>]*>.*?<\/script>/gs, '');
  const links = new Set();
  for (const [, quoted, bare] of body.matchAll(/<a\b[^>]*?\shref=(?:"([^"]+)"|([^\s>]+))/g)) {
    const path = (quoted ?? bare).split(/[?#]/, 1)[0];
    if (path.startsWith('/') && path !== route) links.add(path);
  }
  for (const [pager] of body.matchAll(/<nav class="?newspager\b[^>]*>.*?<\/nav>/gs)) {
    const [, base, current] = route.match(/^(.*?\/)(?:(\d+)\/)?$/);
    const page = Number(current ?? 1);
    let selected = 0;
    for (const [, tag, label] of pager.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)) {
      let number = Number(label);
      if (tag.includes('rel=next')) number = page + 1;
      if (tag.includes('rel=prev')) number = page - 1;
      if (label.startsWith('«')) number = page - Number(label.slice(1));
      if (label.endsWith('»')) number = page + Number(label.slice(0, -1));
      assert(Number.isInteger(number) && number > 0, route + ' invalid page ' + label);
      const target = number === 1 ? base : base + number + '/';
      assert.equal(tag.match(/\bhref="?([^" >]+)/)?.[1], target, route + ' pager');
      if (tag.includes('aria-current=page')) {
        assert.equal(number, page, route);
        selected++;
      }
    }
    assert.equal(selected, 1, route);
  }
  return links;
}

export function verifyReachability(pages, langs, site) {
  const reachable = new Set(langs.map(lang => site + (lang === 'en' ? '/' : '/' + lang + '/')));
  for (const url of reachable) {
    const page = pages.get(url);
    assert(page, url);
    for (const link of page.links) {
      if (pages.get(site + link)?.lang === page.lang) reachable.add(site + link);
    }
  }
  const missing = [...pages.keys()].filter(url => !reachable.has(url));
  assert.deepEqual(missing.slice(0, 10), [], missing.length + ' unreachable canonical pages');
}
