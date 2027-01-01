import { entityId, sceneOrigins, works, type WorkId } from './works';
import type { DetailItem } from './details/registry';
import { pickLang, type Lang } from './locale';
import pageMeta from '../data/page-meta.json';

const pilots: Record<string, string[]> = {
  shinji: ['unit01', 'unit13'], rei: ['unit00'], asuka: ['unit02'],
  mari: ['unit05', 'unit08', 'mod08'], kaworu: ['unit13'], toji: ['unit03'],
};
// Only connect specific games covered by a historical feature.
const gameFeatures: Record<string, string[]> = {
  gm1: ['saturn', 'ayanami-ds'],
  gm2: ['srw-f', 'srw-f-final'],
  gm7: ['pixelity-xr'],
  gm11: ['srw-alpha', 'srw-v'],
  gm13: ['eva-2'],
  gm16: ['petit-eva', 'evangelion-jo'],
  gm19: ['sound-impact'],
  gm25: ['city-shrouded-in-shadow'],
  gm26: ['throne-of-souls'],
  gm32: ['battlefields'],
};
export const appearances: Record<string, number[]> = {
  sachiel: [1, 2], shamshel: [3], ramiel: [5, 6], gaghiel: [8],
  israfel: [9], sandalphon: [10], matarael: [11], sahaquiel: [12],
  ireul: [13], leliel: [16], bardiel: [18], zeruel: [19],
  arael: [22], armisael: [23], tabris: [24],
};
const viewLinks: Record<string, [keyof typeof pageMeta, string][]> = {
  sc23: [['music', '#album-ost3']],
  sc42: [['music', '#album-ost3']],
  sc25: [['music', '#album-eoe']],
  sc14: [['music', '#album-ost-ha']],
  sc28: [['music', '#album-ost-q']],
  sc50: [['music', '#album-ost-shin'], ['pilgrimage', '#pil-scene']],
  'place-tokyo3': [['pilgrimage', '#pil-scene']],
  'place-geofront': [['pilgrimage', '#pil-scene']],
  'place-village': [['pilgrimage', '#pil-scene']],
};

// Use explicit IDs and the scene's credited cast, never substring matches on names.
export function archiveLinks(items: DetailItem[]) {
  const links = new Map<DetailItem, Set<DetailItem>>();
  const episodes = new Map<DetailItem, Set<number>>();
  const byId = new Map(items.map((item) => [entityId(item), item]));
  const origins = sceneOrigins();
  function requireItem(key: string) {
    const item = byId.get(key);
    if (!item) throw new Error('Unknown archive reference ' + key);
    return item;
  }
  for (const id of origins.keys()) requireItem('scenes:' + id);
  for (const id of Object.keys(appearances)) requireItem('codex:' + id);
  const news = new Map(items.filter((item) => item.section === 'news').map((item) => [item.slug, item]));
  function connect(a?: DetailItem, b?: DetailItem) {
    if (!a || !b || a === b) return;
    links.get(a)!.add(b);
    links.get(b)!.add(a);
  }
  for (const item of items) links.set(item, new Set());
  for (const [feature, games] of Object.entries(gameFeatures)) {
    for (const game of games) connect(byId.get('games:' + game), byId.get('collab:' + feature));
  }
  for (const [person, units] of Object.entries(pilots)) {
    for (const unit of units) connect(requireItem('people:' + person), requireItem('codex:' + unit));
  }
  for (const [unit, related] of Object.entries({
    unit01: ['positron', 'dummy', 's2', 'sachiel', 'ramiel', 'zeruel'],
    unit00: ['ramiel', 'armisael'], unit02: ['beast', 'new02', 'gaghiel', 'arael'],
    unit08: ['eightalpha', 'mod08'], ramiel: ['yashima', 'positron'],
    israfel: ['unison'], bardiel: ['dummy', 'unit03'],
  })) {
    for (const target of related) connect(requireItem('codex:' + unit), requireItem('codex:' + target));
  }
  for (const item of items) {
    if (item.section === 'collab') {
      const peer = news.get(item.slug);
      if (peer && peer.titles[3] === item.titles[3]) connect(item, peer);
    }
    if (item.section === 'codex' && appearances[item.id]) {
      episodes.set(item, new Set(appearances[item.id]));
    }
    if (item.section !== 'scenes') continue;
    for (const [view, hash] of viewLinks[item.id] ?? []) {
      if (view === 'music') connect(item, byId.get('music:' + hash.slice('#album-'.length)));
    }
    const origin = origins.get(item.id);
    if (!origin) throw new Error('Missing scene origin for ' + item.id);
    const ep = origin.episode;
    if (ep) episodes.set(item, new Set([ep]));
    for (const id of item.org?.split(' ') ?? []) {
      if (!id) continue;
      const person = requireItem('people:' + id);
      connect(item, person);
      if (ep) {
        if (!episodes.has(person)) episodes.set(person, new Set());
        episodes.get(person)!.add(ep);
      }
    }
  }
  return {
    forFilm(work: WorkId) {
      return [...origins].filter(([, origin]) => origin.work === work && !origin.episode)
        .map(([id]) => requireItem('scenes:' + id));
    },
    forEpisode(ep: number) {
      return [...episodes].filter(([item, numbers]) =>
        item.section !== 'people' && numbers.has(ep),
      ).map(([item]) => item);
    },
    related(item: DetailItem) {
      return [...links.get(item) ?? []];
    },
    destinations(item: DetailItem, lang: Lang) {
      const result: [keyof typeof pageMeta, string][] = [...viewLinks[item.id] ?? []];
      for (const ep of [...episodes.get(item) ?? []].sort((a, b) => a - b)) {
        result.push(['episodes', '#ep' + String(ep).padStart(2, '0')]);
      }
      const destinations = result.map(([view, hash]) => ({
        path: view === 'episodes' ? '/episodes/' + hash.slice(3) + '/' : '/' + view + '/' + hash,
        label: pickLang(pageMeta[view].name ?? [], lang) + (view === 'episodes' ? ' · ' + hash.slice(3) : ''),
      }));
      const origin = item.section === 'scenes' && origins.get(item.id);
      if (origin && !origin.episode) destinations.push(works[origin.work]);
      return destinations;
    },
  };
}
