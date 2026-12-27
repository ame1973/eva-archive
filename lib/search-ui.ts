/**
 * Search UI (sharded index) — lazy chunk, loaded on first
 * search-box focus/input (thin trigger in src/scripts/client.ts).
 * Index shards still download only once the reader types or
 * picks a hot keyword. Behaviour unchanged.
 */
import { escHtml, eva, requestJump, saveScrollPos, t } from './eva';
import { extArrowHtml } from './icons';
import { langIndex } from './i18n';
import { localizedPath } from './locale';
import { CATKEY, HOT_KEYWORDS, NEWS_CATKEY, SEARCH_STR } from '../src/lib/shell';
import {
  decodeSearchShard,
  type SearchEntry,
  type SearchEntryTuple,
} from './search-entry';
import { fetchData } from './data-base';

let shellView = 'home';



let searchIndex: SearchEntry[] | null = null;
let searchHaystacks: string[] | null = null;
let query = '';
let resultsOpen = false;
let searchType: 'all' | 'news' | 'content' = 'all';
let searchCat = 'all';
let searchYear = '';
let sortBy = 'relevance';
const PAGE_SIZE = 20;
let visibleHits = PAGE_SIZE;

function resetFilters(): void {
  visibleHits = PAGE_SIZE;
  searchCat = 'all';
  searchYear = '';
  const results = document.getElementById('results');
  if (results) results.scrollTop = 0;
}

function searchLink(): string {
  const params = new URLSearchParams({ q: query.trim() });
  if (searchType !== 'all') params.set('type', searchType);
  if (searchCat !== 'all') params.set('category', searchCat);
  if (searchYear) params.set('year', searchYear);
  if (sortBy !== 'relevance') params.set('sort', sortBy);
  return localizedPath('/', eva.lang) + '#search?' + params;
}

export function openSearchLink(): void {
  const params = new URLSearchParams(location.hash.slice('#search?'.length));
  const input = document.querySelector<HTMLInputElement>('#search');
  if (!input || !params.get('q')?.trim()) return;
  resetFilters();
  query = input.value = params.get('q')!.slice(0, 300);
  const type = params.get('type');
  searchType = type === 'news' || type === 'content' ? type : 'all';
  searchCat = params.get('category') || 'all';
  const year = params.get('year') ?? '';
  searchYear = /^\d{4}$/.test(year) ? year : '';
  const sort = params.get('sort');
  sortBy = sort === 'oldest' || sort === 'newest' ? sort : 'relevance';
  resultsOpen = true;
  ensureSearchIndex();
  renderSearch();
}

function highlight(text: string, term: string): string {
  const start = text.toLowerCase().indexOf(term);
  if (start < 0) return extArrowHtml(escHtml(text));
  return extArrowHtml(escHtml(text.slice(0, start)) + '<mark>' +
    escHtml(text.slice(start, start + term.length)) + '</mark>' +
    escHtml(text.slice(start + term.length)));
}
/* Index loading state for the current language. Shards land in
   manifest-order slots so result indices stay stable; a failed
   shard is retried on the next query instead of discarding the
   shards that already loaded. */
let searchLang: string | null = null;
let searchShards: string[] | null = null;
/* Each slot caches its entries together with the normalized
   search haystacks built once when the shard decoded, so
   publishing a newly landed shard only merges references
   instead of re-lowercasing every entry loaded so far. */
interface SearchSlot {
  entries: SearchEntry[];
  haystacks: string[];
}
let searchSlots: (SearchSlot | null)[] = [];
let searchLoading = false;
let searchRetryQueued = false;
let searchIncomplete = false;

function publishSearchIndex(): void {
  searchIndex = searchSlots.flatMap((slot) => slot?.entries ?? []);
  searchHaystacks = searchSlots.flatMap((slot) => slot?.haystacks ?? []);
  renderSearch();
}

function ensureSearchIndex(): void {
  if (searchLang !== eva.lang) {
    searchLang = eva.lang;
    searchShards = null;
    searchSlots = [];
    searchIndex = null;
    searchHaystacks = null;
    searchIncomplete = false;
  }
  if (searchLoading) {
    /* A query typed mid-load still gets its retry pass. */
    searchRetryQueued = true;
    return;
  }
  if (
    searchShards &&
    searchSlots.every((slot) => slot !== null)
  ) {
    return;
  }
  searchLoading = true;
  const forLang = eva.lang;
  /* Sharded by language/year: load current language only, content +
     newest years first, results appear progressively. Three
     shards in flight; each failure keeps the loaded results and
     is retried when the next query arrives. */
  void (async () => {
    try {
      if (!searchShards) {
        const manifest = (await fetchData(
          `search/${forLang}/manifest.json`,
        ).then((r) => {
          if (!r.ok) throw new Error(`manifest ${r.status}`);
          return r.json();
        })) as { shards: string[] };
        if (searchLang !== forLang) return;
        searchShards = manifest.shards;
        searchSlots = manifest.shards.map(() => null);
      }
      const pending = searchShards
        .map((shard, i) => ({ shard, i }))
        .filter(({ i }) => searchSlots[i] === null);
      let cursor = 0;
      const worker = async (): Promise<void> => {
        while (cursor < pending.length) {
          if (searchLang !== forLang) return;
          const { shard, i } = pending[cursor++];
          try {
            const data = decodeSearchShard(
              (await fetchData(`search/${forLang}/${shard}`).then(
                (r) => {
                  if (!r.ok) throw new Error(`shard ${r.status}`);
                  return r.json();
                },
              )) as SearchEntryTuple[],
            );
            if (searchLang !== forLang) return;
            searchSlots[i] = {
              entries: data,
              haystacks: data.map((entry) =>
                `${entry.title}\n${entry.text}`.toLowerCase(),
              ),
            };
            publishSearchIndex();
          } catch {
            /* Keep whatever already loaded; the next query retries
               this shard (its slot stays empty). */
            if (searchLang === forLang) searchIncomplete = true;
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (searchLang === forLang) {
        searchIncomplete = searchSlots.some((slot) => slot === null);
        if (searchIndex === null) publishSearchIndex();
        else renderSearch();
      }
    } catch {
      /* Manifest failed: keep any loaded results, retry next query. */
      if (searchLang === forLang) {
        searchIncomplete = true;
        if (searchIndex === null) {
          searchIndex = [];
          searchHaystacks = [];
        }
        renderSearch();
      }
    } finally {
      searchLoading = false;
      renderSearch();
      if (searchRetryQueued) {
        searchRetryQueued = false;
        if (query.trim()) ensureSearchIndex();
      }
    }
  })();
}


function renderSearch(): void {
  const results = document.getElementById('results');
  if (!results) return;
  results.hidden = !resultsOpen;
  if (!resultsOpen) return;
  const li = langIndex(eva.lang);
  const q = query.trim();
  if (!q) {
    results.innerHTML =
      '<div class="hotkeys"><p class="searchfilterlabel">' +
      escHtml(SEARCH_STR.hot[li]) +
      '</p><div class="searchchips">' +
      HOT_KEYWORDS.map(
        (keyword) =>
          '<button type="button" class="searchchip" data-hot-query="' +
          escHtml(keyword.query[li]) +
          '">' +
          escHtml(keyword.label[li]) +
          '</button>',
      ).join('') +
      '</div></div>';
    return;
  }
  const qLower = q.toLowerCase();
  /* Latin-script queries match at a word start, so "Angel" does not
     match every "Evangelion" and "Rei" skips "their". */
  const qPattern = /^[a-z0-9][a-z0-9\s-]*$/i.test(q)
    ? new RegExp(
        '(?<![a-z0-9])' + qLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      )
    : null;
  const matchesQuery = (lowerText: string) =>
    qPattern ? qPattern.test(lowerText) : lowerText.includes(qLower);
  const entryType = (entry: SearchEntry) =>
    entry.type === 'news' || entry.view === 'news' ? 'news' : 'content';
  const entryCatKey = (entry: SearchEntry) =>
    entryType(entry) === 'news'
      ? `news:${entry.newsCat ?? 'official'}`
      : entry.cat;
  const catLabelOf = (entry: SearchEntry) => {
    if (entryType(entry) === 'news') {
      const key = NEWS_CATKEY[entry.newsCat ?? 'official'];
      return key ? t(key) : t('cat.news');
    }
    return CATKEY[entry.cat]
      ? t(CATKEY[entry.cat])
      : entry.cat.startsWith('cat.') || entry.cat.startsWith('sub.')
        ? t(entry.cat)
        : entry.cat;
  };
  const matched =
    searchIndex && searchHaystacks
      ? searchIndex
          .map((entry, idx) => ({ entry, idx }))
          .filter(
            ({ entry, idx }) =>
              !entry.removed && matchesQuery(searchHaystacks![idx]),
          )
          .sort((a, b) => {
            const rank = (entry: SearchEntry) =>
              matchesQuery(entry.title.toLowerCase()) ? 0 : 2;
            if (sortBy !== 'relevance') {
              const left = a.entry.date ?? '';
              const right = b.entry.date ?? '';
              if (!left || !right) return Number(!!right) - Number(!!left);
              return sortBy === 'newest' ? right.localeCompare(left) : left.localeCompare(right);
            }
            return (
              rank(a.entry) - rank(b.entry) ||
              (b.entry.date ?? '').localeCompare(a.entry.date ?? '') ||
              a.idx - b.idx
            );
          })
      : [];
  const byType = matched.filter(
    ({ entry }) => searchType === 'all' || entryType(entry) === searchType,
  );
  const years = [...new Set(byType.map(({ entry }) => entry.date?.slice(0, 4))
    .filter((year): year is string => !!year && /^\d{4}$/.test(year)))].sort().reverse();
  const typeMatched = searchYear
    ? byType.filter(({ entry }) => entry.date?.startsWith(searchYear))
    : byType;
  const counts = new Map<string, { label: string; count: number }>();
  for (const { entry } of typeMatched) {
    const key = entryCatKey(entry);
    const current = counts.get(key);
    if (current) current.count += 1;
    else counts.set(key, { label: catLabelOf(entry), count: 1 });
  }
  const searchCategories = [...counts.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .filter(({ key }, index) => index < 12 || key === searchCat);
  const effectiveSearchCat = searchLoading || searchCategories.some(
    (category) => category.key === searchCat,
  )
    ? searchCat
    : 'all';
  const filteredHits = typeMatched.filter(
    ({ entry }) =>
      effectiveSearchCat === 'all' ||
      entryCatKey(entry) === effectiveSearchCat,
  );
  const hits = filteredHits.slice(0, visibleHits);

  const typeChips = (
    [
      ['all', t('ui.all')],
      ['news', t('cat.news')],
      ['content', SEARCH_STR.content[li]],
    ] as const
  )
    .map(
      ([value, label]) =>
        '<button type="button" class="searchchip" data-search-type="' +
        value +
        '" aria-pressed="' +
        String(searchType === value) +
        '">' +
        escHtml(label) +
        '</button>',
    )
    .join('');
  let html =
    '<div class="searchfilters"><div class="searchchips" role="group" aria-label="' +
    escHtml(SEARCH_STR.type[li]) +
    '"><span class="searchfilterlabel">' +
    escHtml(SEARCH_STR.type[li]) +
    '</span>' +
    typeChips +
    '<span class="searchcount" aria-live="polite">' +
    escHtml(
      SEARCH_STR.results[li].replace('{n}', String(filteredHits.length)) +
        (searchIncomplete ? ' ' + SEARCH_STR.incomplete[li] : ''),
    ) +
    '</span></div>';
  if (searchCategories.length > 1) {
    html +=
      '<div class="searchchips" role="group" aria-label="' +
      escHtml(SEARCH_STR.category[li]) +
      '"><span class="searchfilterlabel">' +
      escHtml(SEARCH_STR.category[li]) +
      '</span>' +
      '<button type="button" class="searchchip" data-search-cat="all" aria-pressed="' +
      String(effectiveSearchCat === 'all') +
      '">' +
      escHtml(SEARCH_STR.allCategories[li]) +
      '</button>' +
      searchCategories
        .map(
          (category) =>
            '<button type="button" class="searchchip" data-search-cat="' +
            escHtml(category.key) +
            '" aria-pressed="' +
            String(effectiveSearchCat === category.key) +
            '">' +
            escHtml(category.label) +
            ' ' +
            category.count +
            '</button>',
        )
        .join('') +
      '</div>';
  }
  const options = (['relevance', 'newest', 'oldest'] as const).map((key) =>
    `<option value="${key}"${key === sortBy ? ' selected' : ''}>${SEARCH_STR[key][li]}</option>`,
  ).join('');
  html += `<div class="searchchips">
    <select data-sort aria-label="${SEARCH_STR.relevance[li]}">${options}</select>
    <select data-year aria-label="${SEARCH_STR.years[li]}">
      <option value="">${SEARCH_STR.years[li]}</option>
      ${years.map(year => `<option${year === searchYear ? ' selected' : ''}>${year}</option>`).join('')}
    </select>
    <a href="${escHtml(searchLink())}">${SEARCH_STR.link[li]}</a>
    ${searchLoading ? `<span role="status">${SEARCH_STR.loading[li]} ${searchSlots.filter(Boolean).length}/${searchSlots.length}</span>` : ''}
  </div></div>`;
  if (searchIndex && hits.length === 0 && !searchLoading) {
    html += '<div class="none">' + escHtml(t('ui.searchNone', { q })) + '</div>';
  } else {
    html += hits
      .map(({ entry, idx }) => {
        const text = entry.text || '';
        const i = qPattern
          ? text.toLowerCase().search(qPattern)
          : text.toLowerCase().indexOf(qLower);
        const snip =
          i >= 0 ? text.slice(Math.max(0, i - 24), i + 64) : text.slice(0, 88);
        return (
          '<button type="button" class="searchhit" data-search-idx="' +
          idx +
          '"><span class="cat">' +
          escHtml(catLabelOf(entry)) +
          '</span> ' +
          highlight(entry.title, qLower) +
          (entry.date
            ? '<span class="searchdate"> ' + escHtml(entry.date) + '</span>'
            : '') +
          '<span class="snip' +
          (!eva.showSpoilers ? ' spoil' : '') +
          '">…' +
          highlight(snip, qLower) +
          '…</span></button>'
        );
      })
      .join('');
  }
  if (filteredHits.length > visibleHits) {
    html += `<button type="button" data-search-more>${SEARCH_STR.more[li]} · ${hits.length} / ${filteredHits.length}</button>`;
  }
  results.innerHTML = html;
}


let searchWired = false;
export function initSearch(view: string): void {
  shellView = view;
  if (searchWired) return;
  searchWired = true;
  const searchInput = document.getElementById('search') as HTMLInputElement | null;
  /* Focus only shows the hot keywords; the sharded index (several
     MB) downloads once the reader actually types or picks one. */
  searchInput?.addEventListener('focus', () => {
    resultsOpen = true;
    renderSearch();
  });
  document.getElementById('results')?.addEventListener('change', (event) => {
    const select = event.target;
    if (!(select instanceof HTMLSelectElement)) return;
    if (select.hasAttribute('data-sort')) sortBy = select.value;
    if (select.hasAttribute('data-year')) {
      searchYear = select.value;
      searchCat = 'all';
    }
    visibleHits = PAGE_SIZE;
    renderSearch();
  });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      resultsOpen = false;
      renderSearch();
      searchInput.blur();
    }
  });
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (!target.closest('.toolbar')) {
      if (resultsOpen) {
        resultsOpen = false;
        renderSearch();
      }
      return;
    }
    if (target.closest('[data-search-more]')) {
      const firstNew = visibleHits;
      visibleHits += PAGE_SIZE;
      renderSearch();
      document.querySelectorAll<HTMLElement>('.searchhit')[firstNew]?.focus();
      return;
    }
    const hot = target.closest?.('button[data-hot-query]');
    if (hot) {
      query = hot.getAttribute('data-hot-query') ?? '';
      if (searchInput) searchInput.value = query;
      searchType = 'all';
      resetFilters();
      resultsOpen = true;
      ensureSearchIndex();
      renderSearch();
      searchInput?.focus();
      return;
    }
    const typeBtn = target.closest?.('button[data-search-type]');
    if (typeBtn) {
      searchType = typeBtn.getAttribute('data-search-type') as typeof searchType;
      resetFilters();
      renderSearch();
      return;
    }
    const catBtn = target.closest?.('button[data-search-cat]');
    if (catBtn) {
      visibleHits = PAGE_SIZE;
      searchCat = catBtn.getAttribute('data-search-cat') ?? 'all';
      renderSearch();
      return;
    }
    const hit = target.closest?.('button.searchhit[data-search-idx]');
    if (hit && searchIndex) {
      const entry = searchIndex[Number(hit.getAttribute('data-search-idx'))];
      if (!entry) return;
      resultsOpen = false;
      renderSearch();
      if (entry.path) {
        saveScrollPos(shellView, window.scrollY);
        location.assign(localizedPath(entry.path, eva.lang));
      } else {
        requestJump({
          view: entry.view,
          sub: entry.sub,
          searchIdx: entry.idx,
          openDetails: entry.details,
        });
      }
    }
  });

}

/** Focus semantics for the first focus, which fired before this
 *  chunk loaded: show the hot keywords. */
export function activateSearch(): void {
  resultsOpen = true;
  renderSearch();
}

/** Input semantics for text typed before this chunk loaded. */
export function syncSearchInput(): void {
  const input = document.getElementById('search') as HTMLInputElement | null;
  if (!input) return;
  query = input.value;
  resetFilters();
  resultsOpen = true;
  if (query.trim()) ensureSearchIndex();
  renderSearch();
}

/** Re-render after spoiler toggle, if search was ever opened. */
export function refreshSearch(): void {
  if (searchWired) renderSearch();
}
