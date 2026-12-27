function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function initPartnerIndex(root: HTMLElement) {
  const grid = root.querySelector<HTMLElement>('.partner-grid')!;
  const tools = root.querySelector<HTMLElement>('.partner-tools')!;
  const input = tools.querySelector('input')!;
  const sort = tools.querySelector('select')!;
  const nav = root.querySelector('nav')!;
  const empty = root.querySelector<HTMLElement>('[role=status]')!;
  const directory = root.querySelector<HTMLElement>('#partner-directory')!;
  const results = root.querySelector<HTMLElement>('#partner-results')!;
  const back = results.querySelector('a')!;
  const unknown = root.querySelector<HTMLElement>('.partner-unknown')!;
  const heading = root.querySelector('h1')!;
  const title = heading.querySelector('span')!;
  const indexName = title.textContent;
  const indexTitle = document.title;
  const entries = [...grid.querySelectorAll<HTMLAnchorElement>('.partner-link')].map(link => ({
    link,
    list: link.nextElementSibling as HTMLUListElement,
    terms: [link.querySelector('span')!.textContent, ...link.dataset.terms!.split('|')].map(normalize),
    count: Number(link.querySelector('small')!.textContent),
    latest: link.dataset.latest!,
  }));
  // Reuse the static fallback rows, keeping only the selected list in the DOM.
  for (const { link, list } of entries) {
    list.remove();
    link.hash = '';
  }
  const alphabetical = [...grid.children];

  function filter() {
    const query = normalize(input.value);
    const visible = entries.filter(entry => entry.terms.some(term => term.includes(query)));
    const grouped = !query && sort.value === 'name';
    nav.hidden = !grouped;
    empty.hidden = visible.length > 0;
    if (grouped) {
      grid.replaceChildren(...alphabetical);
      return;
    }
    if (sort.value === 'count') visible.sort((a, b) => b.count - a.count);
    if (sort.value === 'recent') visible.sort((a, b) => b.latest.localeCompare(a.latest));

    grid.replaceChildren(...visible.map(entry => entry.link));
  }

  function showPage() {
    const id = new URLSearchParams(location.search).get('brand');
    const selected = entries.find(entry => entry.link.id === 'p-' + id);
    directory.hidden = !!selected;
    results.hidden = !selected;
    unknown.hidden = !id || !!selected;
    results.querySelector('ul')?.remove();
    if (!selected) {
      title.textContent = indexName;
      document.title = indexTitle;
      const saved = history.state?.partnerDirectory;
      if (saved) {
        input.value = saved.query;
        sort.value = saved.sort;
        filter();
        document.getElementById(saved.focus)?.focus({ preventScroll: true });
        window.scrollTo(0, saved.y);
      }
      return;
    }
    title.textContent = selected.link.querySelector('span')!.textContent;
    if (location.hash === '#' + selected.link.id) {
      history.replaceState(history.state, '', location.pathname + location.search);
      window.scrollTo(0, 0);
    }
    document.title = title.textContent + ' · ' + indexTitle;
    results.querySelector('strong')!.textContent = String(selected.count);
    results.querySelector('span')!.textContent = selected.link.dataset.regions!;
    results.append(selected.list);
  }

  root.addEventListener('click', event => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest('a');
    if (link === back) {
      event.preventDefault();
      if (history.state?.fromPartnerDirectory) {
        history.back();
        return;
      }
      // A shared URL or detail page has no previous directory state.
      history.pushState(null, '', back.href);
      showPage();
      heading.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else if (link?.classList.contains('partner-link')) {
      event.preventDefault();
      const state = { query: input.value, sort: sort.value, focus: link.id, y: window.scrollY };
      history.replaceState({ ...history.state, partnerDirectory: state }, '');
      history.pushState({ fromPartnerDirectory: true }, '', link.href);
      showPage();
      heading.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  });
  window.addEventListener('popstate', showPage);
  input.addEventListener('input', filter);
  sort.addEventListener('change', filter);
  tools.hidden = false;
  showPage();
}
