import directory from '../data/collab-partners.json';
import type { Lang } from './config';

export interface Partner {
  id: string;
  name: string;
  labels?: Partial<Record<Lang, string>>;
  aliases?: string[];
}

export const partners: Partner[] = directory;

export function partnerName(partner: Partner, lang: Lang): string {
  const label = partner.labels?.[lang];
  if (!label) return partner.name;
  return label.toLowerCase().includes(partner.name.toLowerCase())
    ? label
    : `${label} · ${partner.name}`;
}

/** The fragment also opens the static list when JavaScript is unavailable. */
export function partnerQuery(id: string): string {
  return `?brand=${id}#p-${id}`;
}
