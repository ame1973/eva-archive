import { chapters as episodes } from '../content/pages/episodes';
import { chapters as films } from '../content/pages/rebuild';
import { dictValue, localizeHtml } from './localize';
import { works, type WorkId } from './works';
import { linkArchiveViews } from './details/related';
import { escAttr, stripTags } from './details/text';
import { uncroppedCardImages } from './card-images';
import { linkEntities } from './entity-links';
import { localizedPath, pickLang, type Lang } from './locale';
import { pageMetadata, PAGE_META } from './pages';
import { absoluteUrl, metaDescription, metaTitle, pageJsonLd } from './seo';

export const guides = { episodes, rebuild: films };
export type Guide = keyof typeof guides;

const fullGuide = [
  '獨立導讀', '獨立導讀', '独立导读', 'Full guide', '個別ガイド',
  '개별 가이드', 'Guía completa', 'Guide complet',
];

function guideTitle(view: Guide, slug: string, lang: Lang): string {
  if (view === 'rebuild') return stripTags(dictValue(`rb.${slug}.title`, lang)!);
  const number = dictValue(`ep${slug}.no`, lang)!.split('<small>')[0];
  return stripTags(number + ' · ' + dictValue(`ep${slug}.t`, lang));
}

export function guideLinks(body: string, view: string, lang: Lang): string {
  if (view !== 'episodes' && view !== 'rebuild') return body;
  const link = (slug: string) =>
    `<p class="chips"><a href="${localizedPath(`/${view}/${slug}/`, lang)}">${pickLang(fullGuide, lang)} · ${escAttr(guideTitle(view, slug, lang))} ›</a></p>`;
  if (view === 'episodes') {
    return body.replace(/<details class="ep" id="ep(\d+)"[^>]*>.*?<\/summary><div class="body">/gs,
      (opening, slug) => opening + link(slug));
  }
  return body.replace(/<div class="subpanel" id="rb-([a-z]+)"[^>]*>.*?<\/article>/gs,
    (opening, slug) => opening + link(slug));
}

export function renderGuide(view: Guide, slug: string, lang: Lang) {
  const entries = guides[view];
  const index = entries.findIndex(entry => entry.slug === slug);
  if (index === -1) throw new Error(`Unknown guide ${view}/${slug}`);
  const chapter = entries[index];
  const path = `/${view}/${slug}/`;
  const section = pickLang(PAGE_META[view].name!, lang);
  const title = guideTitle(view, slug, lang);
  const episode = view === 'episodes';
  const summaryKey = episode ? `ep${slug}.main` : `rb.${slug}.synopsis`;
  const description = metaDescription(stripTags(dictValue(summaryKey, lang)!
    .replace(/<span class="klabel">.*?<\/span>/, '')), lang);
  const content = episode
    ? chapter.open.replace(/>(\s*)<summary>/, ' open>$1<summary>') + chapter.body + '</details>'
    : chapter.body.replace(/<h3>.*?<\/h3>/s, '');
  const localized = localizeHtml(uncroppedCardImages(content, view), lang);
  const work = (episode ? 'work:tv' : 'work:' + slug) as WorkId;
  if (!episode && works[work]?.path !== path) throw new Error('Missing film ' + path);
  const body = linkArchiveViews(linkEntities(localized, lang), view, lang, episode ? undefined : work)
    .replace('loading="lazy"', 'loading="eager" fetchpriority="high"');
  const metadata = pageMetadata(view, path, lang);
  metadata.title = metaTitle(episode ? `Evangelion · ${title}` : title, lang);
  metadata.description = description;
  const image = body.match(/<img\b[^>]*?\ssrc="([^"]+)"/)?.[1] ?? metadata.openGraph.images[0].url;
  const fullImage = image.replace('/480/', '/1600/');
  Object.assign(metadata.openGraph, {
    title: metadata.title, description, images: [{ url: fullImage, alt: title }],
  });
  metadata.twitter = { ...metadata.twitter, title: metadata.title, description, images: [fullImage] };
  const href = (i: number) => entries[i]
    ? localizedPath(`/${view}/${entries[i].slug}/`, lang)
    : null;
  const adjacent = (i: number, rel: string) => {
    const url = href(i);
    if (!url) return '';
    const label = escAttr(guideTitle(view, entries[i].slug, lang));
    return `<a href="${url}" rel="${rel}">${rel === 'prev' ? '‹ ' : ''}${label}${rel === 'next' ? ' ›' : ''}</a>`;
  };
  const graph = pageJsonLd({ view, name: title, description, image: fullImage, lang,
    path: metadata.alternates.canonical }) as { '@graph': Record<string, unknown>[] };
  const url = absoluteUrl(metadata.alternates.canonical);
  const entity = {
    '@type': episode ? 'TVEpisode' : 'Movie', '@id': url + '#work',
    url, name: title, description, image: absoluteUrl(fullImage),
    ...(episode ? { episodeNumber: Number(slug), partOfSeries: {
      '@type': 'TVSeries', name: 'Neon Genesis Evangelion',
    } } : {}),
  };
  graph['@graph'][0].mainEntity = { '@id': entity['@id'] };
  graph['@graph'].push(entity);
  const back = localizedPath(`/${view}/`, lang);
  return {
    shellView: view, runtimeView: view, metadata, jsonLd: [graph], crumbTitle: title,
    prevHref: href(index - 1), nextHref: href(index + 1),
    html: `<section class="view" id="view-${view}" data-work="${work}"><div class="wrap">
      <p class="chips"><a href="${back}">‹ ${escAttr(section)}</a></p>
      <h1 class="pageh1"><span>${escAttr(title)}</span></h1>
      <div${episode ? ' id="eplist"' : ''}>${body}</div>
      <nav class="chips">${adjacent(index - 1, 'prev')}${adjacent(index + 1, 'next')}</nav>
    </div></section>`,
  };
}
