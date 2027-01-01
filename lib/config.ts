// Dependency-free configuration for the browser, Astro and Node generators.
export const SITE_URL = 'https://eva.huanxiang.io';

// Preserve the eight dictionary positions, including the retired Cantonese slot.
export const DATA_LANGS = [
  'zh-Hant',
  'yue',
  'zh-Hans',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
] as const;

export const LANGS = [
  'zh-Hant',
  'zh-Hans',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = 'en';

export const DETAIL_SECTIONS = [
  'news',
  'collab',
  'impact',
  'codex',
  'people',
  'scenes',
  'games',
  'music',
] as const;
export type DetailSection = (typeof DETAIL_SECTIONS)[number];

export const NEWS_PER_PAGE = 30;
/* Interactive collab list waterfall batch. Static category
   pagination uses its own depth below; the two never merge —
   raising the static depth must not slow the list first paint. */
export const COLLAB_BATCH = 30;
export const PARTNER_PATH = '/collab/partners/';
export const COLLAB_CATEGORY_PER_PAGE = 60;

export const NEWS_LABELS: Record<string, string> = {
  new: 'nw.cNew',
  stream: 'nw.cStream',
  event: 'nw.cEvent',
  food: 'nw.cFood',
  live: 'nw.cLive',
  goods: 'nw.cGoods',
  official: 'nw.cOfficial',
};
export const REGION_LABELS: Record<string, string> = {
  jp: 'nw.rJp',
  cn: 'nw.rCn',
  hk: 'nw.rHk',
  tw: 'nw.rTw',
  kr: 'nw.rKr',
  sg: 'nw.rSg',
  global: 'nw.rGlobal',
  us: 'nw.rUs',
  gb: 'nw.rGb',
  ie: 'nw.rIe',
  fr: 'nw.rFr',
  mo: 'nw.rMo',
  ca: 'nw.rCa',
  au: 'nw.rAu',
  nz: 'nw.rNz',
  th: 'nw.rTh',
  my: 'nw.rMy',
  vn: 'nw.rVn',
  mx: 'nw.rMx',
  gt: 'nw.rGt',
};
export const COLLAB_LABELS = {
  brands: 'seg.coBrands',
  fashion: 'seg.coFashion',
  games: 'seg.coGames',
  travel: 'seg.coTravel',
  products: 'seg.coProducts',
  events: 'seg.coEvents',
};

export type CollabCategory = keyof typeof COLLAB_LABELS;
export const COLLAB_CATEGORIES = Object.keys(COLLAB_LABELS) as CollabCategory[];
export const NEWS_CATEGORIES = ['all', ...Object.keys(NEWS_LABELS)];
export const REGIONS = ['all', ...Object.keys(REGION_LABELS)];
