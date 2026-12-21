import { type DetailSection } from '../config';
import { localizedPath, pickLang, type Lang } from '../locale';
import pageMeta from '../../data/page-meta.json';
import { detailItems, type DetailItem } from './registry';
import {  } from './sidebar';
import { stripTags } from './text';

export const SIDE_LABELS = {
  related: [
    '相關內容', '相關內容', '相关内容', 'Related content',
    '関連コンテンツ', '관련 콘텐츠', 'Contenido relacionado',
    'Contenu associé',
  ],
  latest: [
    '最新', '最新', '最新', 'Latest',
    '最新', '최신', 'Último', 'Récent',
  ],
  random: [
    '隨機', '隨機', '随机', 'Random',
    'ランダム', '랜덤', 'Aleatorio', 'Aléatoire',
  ],
  shuffle: [
    '換一批', '換一批', '换一批', 'Shuffle',
    'シャッフル', '다시 뽑기', 'Mezclar', 'Mélanger',
  ],
  viewAll: [
    '查看全部', '睇全部', '查看全部', 'View all',
    'すべて見る', '모두 보기', 'Ver todo', 'Tout voir',
  ],
} as const;

export function sectionName(section: DetailSection, lang: Lang): string {
  const meta = (
    pageMeta as unknown as Record<
      string,
      { name: string[] | null } | undefined
    >
  )[section];
  return meta?.name ? pickLang(meta.name, lang) : section;
}

/* Collaborations in listing order are not date order, so sort a
   copy once by publishedAt descending (records without a confirmed
   date last; ties keep listing order) for the latest blocks. */
const LATEST_COLLAB: DetailItem[] = detailItems('collab')
  .filter((d) => !d.archived)
  .map((d, i) => ({ d, i }))
  .sort((a, b) => {
    const da = a.d.publishedAt ?? '';
    const db = b.d.publishedAt ?? '';
    if (da !== db) return da < db ? 1 : -1;
    return a.i - b.i;
  })
  .map(({ d }) => d);

interface SideItemData {
  href: string;
  title: string;
  meta: string;
  img: string | null;
}

function sideItemData(d: DetailItem, lang: Lang): SideItemData {
  /* A missing dictionary entry falls back to its raw key; never
     show that to readers. */
  const keyLike = (x: string) =>
    /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(x.trim());
  const rawTitle = stripTags(pickLang(d.titles, lang));
  const title = keyLike(rawTitle) ? sectionName(d.section, lang) : rawTitle;
  const rawMeta = d.publishedAt
    ? d.publishedAt
    : stripTags(pickLang(d.descs, lang)).slice(0, 46);
  const meta = keyLike(rawMeta) ? '' : rawMeta;
  const img = d.image
    ? d.image.startsWith('assets/')
      ? '/' + d.image
      : d.image
    : null;
  return { href: localizedPath(d.path, lang), title, meta, img };
}

/** Latest collaborations first. Other sections retain their listing order. */
export function sidePoolItems(
  section: DetailSection,
  lang: Lang,
): SideItemData[] {
  const items =
    section === 'collab' ? LATEST_COLLAB : detailItems(section);
  return items.map((d) => sideItemData(d, lang));
}
