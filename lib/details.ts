import { uncroppedCardImages } from './card-images';
import { localizeHtml } from './localize';
import { DEFAULT_LANG, pickLang, type Lang } from './locale';
import { siteName } from './seo';
import { detailParent, type DetailItem } from './details/registry';
import { SIDE_LABELS } from './details/sidebar';
import { relatedLinksHtml } from './details/related';
import { insertCrosslinks } from './details/crosslink';
import { escAttr } from './details/text';

export type { DetailSection } from './config';
export { detailItems, detailParent, getDetail, isGlossaryItem, type DetailItem } from './details/registry';
export { detailJsonLd, detailMetadata, modifiedDateOf, publishDateOf } from './details/metadata';
export { linkArchiveViews } from './details/related';
export { sectionName, sidePoolItems, SIDE_LABELS } from './details/sidebar';

/** The detail card's main title is the page H1 (CSS renders
 *  h1.detailh1 exactly like the h3 / scene source line it
 *  replaces, so nothing moves visually). */
function promoteDetailTitle(item: DetailItem): string {
  if (item.section === 'scenes') {
    return item.html.replace(
      /<p class="src">([\s\S]*?)<\/p>/,
      '<h1 class="src detailh1">$1</h1>',
    );
  }
  return item.html.replace(
    /<h3>([\s\S]*?)<\/h3>/,
    '<h1 class="detailh1">$1</h1>',
  );
}

export function detailPageHtml(
  item: DetailItem,
  lang: Lang = DEFAULT_LANG,
): string {
  const parent = detailParent(item);
  const backLabel = ['people', 'codex', 'glossary', 'games', 'music'].includes(parent)
    ? `<span data-i18n="h.${parent}"></span>`
    : siteName(lang);
  /* Cross-link cards insert after localisation: collab stage
     sections exist only once the body string is structured. */
  return insertCrosslinks(
    item,
    localizeHtml(
      `<section class="view detailview" id="view-${item.section}">` +
      `<div class="wrap">` +
      `<p class="detailback"><a class="offbtn" href="/${parent}/">← ${backLabel}</a></p>` +
      `<div class="detailgrid"><div class="detailcard">${uncroppedCardImages(promoteDetailTitle(item), item.section)}${relatedLinksHtml(item, lang)}</div>` +
      `<aside class="detailside" data-side-lazy="${item.section}" aria-label="${escAttr(pickLang(SIDE_LABELS.related, lang))}"></aside>` +
      `</div>` +
        `</div></section>`,
      lang,
    ),
    lang,
  );
}
