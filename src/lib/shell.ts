/**
 * Shell constants shared by the server-rendered Astro shell
 * (src/components/SiteShell.astro) and its vanilla-JS behaviour
 * (src/scripts/client.ts). Values are carried over unchanged from
 * components/SiteShell.tsx (the Next.js shell).
 */

/* Search-result category labels, dictionary keys. */
export const CATKEY: Record<string, string> = {
  '劇情分章': 'cat.story', '逐集導讀': 'cat.episodes', '邊度睇': 'cat.watch',
  '使徒圖鑑': 'cat.angelCodex', '機體圖鑑': 'cat.evaCodex', '組織圖鑑': 'cat.orgCodex',
  '地點圖鑑': 'cat.placeCodex', '人物解析': 'cat.people', '配角速覽': 'cat.supporting',
  '名場面': 'cat.scenes', '音樂': 'cat.music', '冷知識': 'cat.trivia',
  '聲優': 'cat.voice', '製作人員': 'cat.staff', '版本差異': 'cat.versions',
  '時間線': 'cat.timeline', '世界觀詞彙': 'cat.world', '主題解析': 'cat.themes',
  '漫畫・外傳': 'cat.manga', '來源': 'cat.sources',
};

/* News-record categories (search filter chips), dictionary keys. */
export const NEWS_CATKEY: Record<string, string> = {
  new: 'nw.cNew',
  stream: 'nw.cStream',
  event: 'nw.cEvent',
  food: 'nw.cFood',
  live: 'nw.cLive',
  goods: 'nw.cGoods',
  official: 'nw.cOfficial',
};

/* Search filter / hot-keyword labels, dictionary order:
   [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr]. */
export const SEARCH_STR = {
  hot: ['熱門關鍵字', '熱門關鍵字', '热门关键词', 'Hot keywords', '人気キーワード', '인기 키워드', 'Palabras clave', 'Mots-clés populaires'],
  content: ['內容', '內容', '内容', 'Content', 'コンテンツ', '콘텐츠', 'Contenido', 'Contenu'],
  allCategories: ['全部分類', '全部分類', '全部分类', 'All categories', '全カテゴリ', '모든 카테고리', 'Todas las categorías', 'Toutes les catégories'],
  type: ['類型', '類型', '类型', 'Type', 'タイプ', '유형', 'Tipo', 'Type'],
  category: ['分類', '分類', '分类', 'Category', 'カテゴリ', '카테고리', 'Categoría', 'Catégorie'],
  results: ['{n} 個結果', '{n} 個結果', '{n} 个结果', '{n} results', '{n}件', '결과 {n}개', '{n} resultados', '{n} résultats'],
  incomplete: ['（部分索引載入失敗，結果可能不完整）', '（部分索引載入失敗，結果可能不完整）', '（部分索引加载失败，结果可能不完整）', '(some index shards failed to load; results may be incomplete)', '（一部の索引を読み込めませんでした。結果が不完全な場合があります）', '(일부 색인을 불러오지 못해 결과가 불완전할 수 있습니다)', '(algunos índices no se cargaron; los resultados pueden estar incompletos)', '(certains index n’ont pas pu être chargés ; résultats peut-être incomplets)'],
};

/* Hot keywords: label and query per language (the query is what
   actually matches the index in that language). */
export const HOT_KEYWORDS: { label: string[]; query: string[] }[] = [
  { label: ['綾波麗', '綾波麗', '绫波丽', 'Rei', 'レイ', '레이', 'Rei', 'Rei'],
    query: ['綾波麗', '綾波麗', '绫波丽', 'Rei', 'レイ', '레이', 'Rei', 'Rei'] },
  { label: ['明日香', '明日香', '明日香', 'Asuka', 'アスカ', '아스카', 'Asuka', 'Asuka'],
    query: ['明日香', '明日香', '明日香', 'Asuka', 'アスカ', '아스카', 'Asuka', 'Asuka'] },
  { label: ['碇真嗣', '碇真嗣', '碇真嗣', 'Shinji', 'シンジ', '신지', 'Shinji', 'Shinji'],
    query: ['碇真嗣', '碇真嗣', '碇真嗣', 'Shinji', 'シンジ', '신지', 'Shinji', 'Shinji'] },
  { label: ['渚薰', '渚薰', '渚薰', 'Kaworu', 'カヲル', '카오루', 'Kaworu', 'Kaworu'],
    query: ['渚薰', '渚薰', '渚薰', 'Kaworu', 'カヲル', '카오루', 'Kaworu', 'Kaworu'] },
  { label: ['初號機', '初號機', '初号机', 'Unit-01', '初号機', '초호기', 'Unidad-01', 'Unité-01'],
    query: ['初號機', '初號機', '初号机', 'Unit-01', '初号機', '초호기', 'Unidad-01', 'Unité-01'] },
  { label: ['使徒', '使徒', '使徒', 'Angels', '使徒', '사도', 'Ángeles', 'Anges'],
    query: ['使徒', '使徒', '使徒', 'Angel', '使徒', '사도', 'Ángel', 'Ange'] },
  { label: ['人類補完計劃', '人類補完計劃', '人类补完计划', 'Instrumentality', '人類補完計画', '인류보완계획', 'Complementación', 'Complémentarité'],
    query: ['人類補完計劃', '人類補完計劃', '人类补完计划', 'Instrumentality', '人類補完計画', '인류보완계획', 'Complementación', 'Complémentarité'] },
  { label: ['新劇場版', '新劇場版', '新剧场版', 'Rebuild', '新劇場版', '신극장판', 'Rebuild', 'Rebuild'],
    query: ['新劇場版', '新劇場版', '新剧场版', 'Rebuild', '新劇場版', '신극장판', 'Rebuild', 'Rebuild'] },
  { label: ['周邊聯乘', '周邊聯乘', '周边联乘', 'Goods & Collabs', 'グッズ・コラボ', '굿즈・콜라보', 'Productos y colaboraciones', 'Produits et collaborations'],
    query: ['周邊', '周邊', '周边', 'goods', 'グッズ', '굿즈', 'productos', 'produits'] },
];

/* Main-navigation group icons (inline SVG, as in the Next shell). */
export const GROUP_ICONS: Record<string, string> = {
  home: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></svg>',
  story: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19a2 2 0 0 1 2-2h13" /></svg>',
  codex: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>',
  scenes: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" /></svg>',
  analysis: '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z" /></svg>',
};

/* Footer navigation: view id + dictionary key, in display order. */
export const FOOTER_NAV: [string, string][] = [
  ['home', 'sub.home'],
  ['story', 'nav.story'],
  ['people', 'nav.codex'],
  ['scenes', 'nav.scenes'],
  ['analysis', 'nav.analysis'],
  ['impact', 'sub.impact'],
  ['collab', 'sub.collab'],
  ['news', 'sub.news'],
  ['official', 'sub.official'],
  ['about', 'sub.about'],
  ['bookmarks', 'sub.bookmarks'],
];

/* Per-language Google Fonts stylesheet (only this language's
   families). View pages link it in <head>; slim pages get it
   injected by the shell asset, so the long URL is not repeated
   in tens of thousands of generated pages. */
export const FONT_HREF: Record<string, string> = {
  en: 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&display=swap',
  'zh-Hant':
    'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@700;900&display=swap',
  yue: 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@700;900&display=swap',
  'zh-Hans':
    'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&family=Noto+Serif+SC:wght@700;900&display=swap',
  ja: 'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=Noto+Serif+JP:wght@700;900&display=swap',
  ko: 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@700;900&display=swap',
  es: 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&display=swap',
  fr: 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&display=swap',
};
