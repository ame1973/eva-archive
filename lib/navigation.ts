/**
 * Site navigation structure — generated from the original
 * data/navigation.js into data/navigation.json by
 * scripts/convert-from-site.py. View list and main-group ->
 * sub-navigation mapping are unchanged.
 */
import nav from '../data/navigation.json';
import {
  DEFAULT_LANG,
  localizedPath,
  splitLocalePath,
  type Lang,
} from './locale';

export type ViewId = string;

export const VIEWS: ViewId[] = nav.views;
export const GROUPS: Record<string, [ViewId, string][]> = nav.groups as unknown as Record<
  string,
  [ViewId, string][]
>;
export const GROUP_LABEL: Record<string, string> = nav.groupLabel;
export const GROUP_ORDER = ['home', 'story', 'codex', 'scenes', 'analysis'];

export const GROUP_OF: Record<ViewId, string> = {};
for (const g of Object.keys(GROUPS)) {
  for (const [view] of GROUPS[g]) GROUP_OF[view] = g;
}

export function viewPath(view: ViewId, lang: Lang = DEFAULT_LANG): string {
  return localizedPath(view === 'home' ? '/' : '/' + view + '/', lang);
}

/** View for a pathname in any language (/ja/story/ -> story). */
export function viewFromPathname(pathname: string): ViewId {
  const seg = splitLocalePath(pathname).path.split('/').filter(Boolean)[0];
  if (!seg) return 'home';
  return VIEWS.includes(seg) ? seg : 'home';
}
