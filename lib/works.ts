// Canonical IDs are independent of translated titles and public URL slugs.
export function entityId(item: { section: string; id: string }) {
  return item.section + ':' + item.id;
}

export const works = {
  'work:tv': { path: '/episodes/', label: 'TV' },
  'work:eoe': { path: '/story/#story-eoe', label: 'The End of Evangelion' },
  'work:jo': { path: '/rebuild/jo/', label: '1.0' },
  'work:ha': { path: '/rebuild/ha/', label: '2.0' },
  'work:q': { path: '/rebuild/q/', label: '3.0' },
  'work:thrice': { path: '/rebuild/thrice/', label: '3.0+1.0' },
};
export type WorkId = keyof typeof works;

const tvScenes: Record<number, string[]> = {
  1: ['sc31', 'sc1', 'sc52', 'sc53'],
  2: ['sc17', 'sc54', 'sc55'],
  3: ['sc56', 'sc57'],
  4: ['sc32', 'sc58', 'sc59'],
  5: ['sc33', 'sc60', 'sc61'],
  6: ['sc2', 'sc62', 'sc63'],
  7: ['sc34', 'sc64', 'sc65'],
  8: ['sc3', 'sc66', 'sc67'],
  9: ['sc18', 'sc68', 'sc69'],
  10: ['sc35', 'sc70'],
  11: ['sc36', 'sc71', 'sc72'],
  12: ['sc4', 'sc19', 'sc73', 'sc74'],
  13: ['sc37', 'sc75', 'sc76'],
  14: ['sc20', 'sc51', 'sc77', 'sc78'],
  15: ['sc38', 'sc79', 'sc80'],
  16: ['sc21', 'sc81', 'sc82'],
  17: ['sc83', 'sc84', 'sc85'],
  18: ['sc39', 'sc5', 'sc86', 'sc87'],
  19: ['sc6', 'sc88', 'sc89'],
  20: ['sc22', 'sc90', 'sc91'],
  21: ['sc30', 'sc40', 'sc92', 'sc93'],
  22: ['sc7', 'sc94'],
  23: ['sc8', 'sc41', 'sc95'],
  24: ['sc23', 'sc9', 'sc42', 'sc96'],
  25: ['sc43', 'sc97', 'sc98'],
  26: ['sc24', 'sc10', 'sc99', 'sc100'],
};
const filmScenes: Record<Exclude<WorkId, 'work:tv'>, string[]> = {
  'work:eoe': ['sc11', 'sc12', 'sc44', 'sc25', 'sc13'],
  'work:jo': ['sc26'],
  'work:ha': ['sc45', 'sc27', 'sc46', 'sc14', 'sc15'],
  'work:q': ['sc47', 'sc28'],
  'work:thrice': ['sc29', 'sc48', 'sc49', 'sc16', 'sc50'],
};

export function sceneOrigins() {
  const origins = new Map<string, { work: WorkId; episode?: number }>();
  function add(ids: string[], work: WorkId, episode?: number) {
    for (const id of ids) {
      if (origins.has(id)) throw new Error('Duplicate scene origin for ' + id);
      origins.set(id, { work, episode });
    }
  }
  for (const [n, ids] of Object.entries(tvScenes)) {
    if (!Number.isInteger(+n) || +n < 1 || +n > 26) throw new Error('Invalid episode ' + n);
    add(ids, 'work:tv', +n);
  }
  for (const [work, ids] of Object.entries(filmScenes)) add(ids, work as WorkId);
  return origins;
}
