import { REGION_LABELS } from './config';

export function regionButtons(attribute: 'regionfilter' | 'collabregion'): string {
  return Object.entries(REGION_LABELS).map(([region, key]) =>
    '<button role="tab" data-' + attribute + '="' + region +
    '" aria-selected="false"><span data-i18n="' + key + '"></span></button>',
  ).join('');
}
