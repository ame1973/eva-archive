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
  const alphabetical = [...grid.children];
  const entries = [...grid.querySelectorAll<HTMLAnchorElement>('.partner-link')].map(link => ({
    link,
    list: link.nextElementSibling as HTMLUListElement,
    terms: link.dataset.terms!.split('|').map(normalize),
    count: Number(link.querySelector('small')!.textContent),
    latest: link.dataset.latest!,
  }));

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

    const nodes = document.createDocumentFragment();
    for (const entry of visible) {
      nodes.append(entry.link, entry.list);
    }
    grid.replaceChildren(nodes);
  }

  tools.hidden = false;
  input.addEventListener('input', filter);
  sort.addEventListener('change', filter);
}
