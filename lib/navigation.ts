/**
 * Site navigation structure — generated from the original
 * data/navigation.js into data/navigation.json by
 * scripts/convert-from-site.py. View list and main-group ->
 * sub-navigation mapping are unchanged.
 */
import nav from '../data/navigation.json';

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

export function viewPath(view: ViewId): string {
  return view === 'home' ? '/' : '/' + view + '/';
}

export function viewFromPathname(pathname: string): ViewId {
  const seg = pathname.split('/').filter(Boolean)[0];
  if (!seg) return 'home';
  return VIEWS.includes(seg) ? seg : 'home';
}
