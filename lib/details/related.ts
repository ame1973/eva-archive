import { staffLinks } from '../production-staff';
import { entityId, type WorkId } from '../works';
import { addReferences } from './references';
import { type DetailSection } from '../config';
import { localizedPath, pickLang, type Lang } from '../locale';
import pageMeta from '../../data/page-meta.json';
import { archive, detailItems, getDetail, type DetailItem } from './registry';
import { crossTargets } from './crosslink';
import { sectionName, SIDE_LABELS } from './sidebar';
import { escAttr, stripTags } from './text';

export function linkArchiveViews(html: string, view: string, lang: Lang, film?: WorkId): string {
  const link = (path: string, label: string) =>
    '<a href="' + localizedPath(path, lang) + '">' + escAttr(label) + '</a>';
  if (view === 'episodes') {
    return html.replace(/<details class="ep" id="ep(\d+)"[\s\S]*?<\/details>/g, (card, number) => {
      const scenes = archive.forEpisode(Number(number))
        .map((item) => link(item.path, stripTags(pickLang(item.titles, lang))));
      const label = escAttr(pickLang(SIDE_LABELS.related, lang));
      const episode = card.replace('<div class="epscenes"></div>', () => scenes.length
        ? '<div class="eprefs"><strong>' + label + '</strong><div>' + scenes.join('') + '</div></div>'
        : '');
      // A dedicated reference takes precedence over an inline mention.
      const references = new Set(
        Array.from(episode.matchAll(/<a href="([^"]+)"/g), (match) => match[1]),
      );
      return episode.replace(/<a class="entitylink" href="([^"]+)">([^<]+)<\/a>/g,
        (anchor, href, text) => references.has(href) ? text : anchor);
    });
  }
  if (view === 'people' || view === 'codex' || view === 'music' ||
      view === 'versions' || view === 'timeline' || view === 'questions') {
    return addReferences(html, view, lang);
  }
  if (view === 'games') {
    const features = detailItems('collab').filter((item) => item.archived);
    const entries = features.map((item) =>
      '<li>' + link(item.path, stripTags(pickLang(item.titles, lang))) + '</li>',
    );
    const label = escAttr(pickLang(pageMeta.collab.name, lang));
    return html.replace(/<\/section>\s*$/, () =>
      '<nav class="wrap relatedlinks"><h2>' + label + '</h2><ul>' +
      entries.join('') + '</ul></nav></section>');
  }
  if (view === 'story' || film) {
    const scenes = archive.forFilm(film ?? 'work:eoe').map(item =>
      link(item.path, stripTags(pickLang(item.titles, lang))));
    const heading = escAttr(pickLang(pageMeta.scenes.name, lang));
    const refs = '<div class="eprefs spoil"><strong>' + heading +
      '</strong><div>' + scenes.join('') + '</div></div>';
    if (film) {
      const credits = staffLinks(film, lang);
      const staff = escAttr(pickLang(pageMeta.behind.name, lang));
      html += refs + '<div class="chips">' + staff + ' · ' + credits.join('') +
        link('/versions/', pickLang(pageMeta.versions.name, lang)) + '</div>';
    } else html = html.replace(/(<div class="subpanel" id="story-eoe"[^>]*>)/, opening => opening + refs);
  }
  const destinations: Record<string, [keyof typeof pageMeta, string][]> = {
    anno: [['story', '#story-tv'], ['rebuild', '#rb-jo']],
    story: [['anno', '#anno-eva']],
    rebuild: [['anno', '#anno-shin']],
  };
  const links = destinations[view]?.map(([target, hash]) =>
    link('/' + target + '/' + hash, pickLang(pageMeta[target].name ?? [], lang)),
  );
  if (!links) return html;
  const label = escAttr(pickLang(SIDE_LABELS.related, lang));
  return html.replace(/<\/section>\s*$/, () =>
    '<nav class="wrap relatedlinks" aria-label="' + label + '">' + links.join(' · ') + '</nav></section>');
}

/** Cross-links between related records (split sessions/regions/
 *  phases stay separate records and link to each other). Entries
 *  are "section:id" or a bare id in the same section; unknown
 *  targets are skipped rather than linking nowhere.
 *
 *  Manual cross-links come first. When they number fewer than
 *  five, the block is filled with deterministic same-section
 *  neighbours — same organisation/person, same category/kind/
 *  arc, shared region, then closest publish date (listing-order
 *  adjacency for undated sections) — so every detail page
 *  carries crawlable related links in static HTML, not only in
 *  the JS-built sidebar. No relationship is fabricated: the
 *  fill is same-section proximity, labelled as related content
 *  like the sidebar. */
const RELATED_MIN = 5;
const relatedCache = new Map<string, DetailItem[]>();

/* Entity dimension (2026-12-24): people/codex names mentioned in a
   record's title/summary (English + Traditional Chinese forms).
   Peers sharing mentioned entities score higher, so e.g. Rei
   goods records relate to other Rei records, not just same-date
   neighbours. Precomputed once for all detail items. */
let entityMentions: Map<string, Set<string>> | null = null;
function mentionsOf(item: DetailItem): Set<string> {
  if (!entityMentions) {
    entityMentions = new Map();
    const names: { id: string; forms: string[] }[] = [];
    for (const section of ['people', 'codex'] as const) {
      for (const entity of detailItems(section)) {
        const forms = [entity.titles[0], entity.titles[3]]
          .map((t) => stripTags(t ?? '').trim())
          .filter((t) => t.length >= 3);
        if (forms.length) names.push({ id: `${section}:${entity.id}`, forms });
      }
    }
    for (const section of ['news', 'collab', 'impact', 'people', 'codex', 'scenes', 'games', 'music'] as const) {
      for (const d of detailItems(section)) {
        const text = [d.titles[0], d.titles[3], d.descs[0], d.descs[3]]
          .map((t) => stripTags(t ?? ''))
          .join(' ');
        const found = new Set<string>();
        for (const { id, forms } of names) {
          if (id === `${d.section}:${d.id}`) continue;
          if (forms.some((form) => text.includes(form))) found.add(id);
        }
        entityMentions.set(`${d.section}:${d.id}`, found);
      }
    }
  }
  return entityMentions.get(`${item.section}:${item.id}`) ?? new Set();
}

function peerInfo(d: DetailItem) {
  return {
    d, key: d.section + ':' + d.id,
    words: d.org?.split(/\s+/),
    mentions: mentionsOf(d),
    date: d.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt)
      ? Date.parse(d.publishedAt) : null,
  };
}

const peerCache = new Map<DetailSection, ReturnType<typeof peerInfo>[]>();
function nearest(item: DetailItem, seen: Set<string>, limit: number) {
  let peers = peerCache.get(item.section);
  if (!peers) {
    peers = detailItems(item.section).map(peerInfo);
    peerCache.set(item.section, peers);
  }
  const self = peerInfo(item);
  const words = new Set(self.words);
  let selfIndex = 0;
  for (const { d } of peers) {
    if (d === item) break;
    if (!d.archived) selfIndex++;
  }
  const best: { d: DetailItem; score: number; distance: number }[] = [];
  let i = 0;
  for (const { d, key, mentions, date, words: other } of peers) {
    if (d.archived || seen.has(key)) continue;
    let score = item.group && d.group === item.group ? 2 : 0;
    if (words.size && other?.some(word => words.has(word))) score += 4;
    if (self.mentions.size) {
      let shared = 0;
      for (const id of mentions) if (self.mentions.has(id)) shared++;
      score += Math.min(shared * 3, 6);
    }
    if (item.regions?.length && d.regions?.some(r => item.regions!.includes(r))) score++;
    const distance = self.date != null && date != null
      ? Math.abs(self.date - date) / 86400000 : Math.abs(i - selfIndex) * 30;
    i++;
    // Equal ranks stay in listing order, as in the original full stable sort.
    let at = best.length;
    while (at > 0) {
      const prev = best[at - 1];
      if (prev.score > score || (prev.score === score && prev.distance <= distance)) break;
      at--;
    }
    if (at >= limit) continue;
    best.splice(at, 0, { d, score, distance });
    if (best.length > limit) best.pop();
  }
  return best.map(({ d }) => d);
}

function relatedItems(item: DetailItem): DetailItem[] {
  const key = entityId(item);
  const cached = relatedCache.get(key);
  if (cached) return cached;
  const picked: DetailItem[] = [];
  const seen = new Set<string>([key]);
  /* News<->collab pairs render as cross-link jump cards in the
     body (lib/details/crosslink.ts); never list them again here. */
  for (const target of crossTargets(item)) {
    seen.add(entityId(target));
  }
  const connected = archive.related(item).map(entityId);
  for (const entry of [...connected, ...(item.related ?? [])]) {
    const [section, id] = entry.includes(':')
      ? entry.split(/:(.+)/).filter(Boolean)
      : [item.section, entry];
    const target = getDetail(section as DetailSection, id);
    if (!target || seen.has(entityId(target))) continue;
    seen.add(entityId(target));
    picked.push(target);
  }
  if (picked.length < RELATED_MIN) {
    picked.push(...nearest(item, seen, RELATED_MIN - picked.length));
  }
  relatedCache.set(key, picked);
  return picked;
}

export function relatedLinksHtml(item: DetailItem, lang: Lang): string {
  const links = relatedItems(item).map((target) => {
    const title = stripTags(pickLang(target.titles, lang)) || target.id;
    /* Unprefixed path: detailPageHtml runs the whole body through
       localizeHtml, which adds the locale prefix (same as the
       sidebar items). Pre-localising here produced duplicated
       /zh-Hant/zh-Hant/ links. */
    const label = target.section === item.section ? title : sectionName(target.section, lang) + ' · ' + title;
    return `<li><a href="${target.path}">${escAttr(label)}</a></li>`;
  });
  for (const dest of archive.destinations(item, lang)) {
    links.push(`<li><a href="${dest.path}">${escAttr(dest.label)}</a></li>`);
  }
  if (!links.length) return '';
  return (
    `<nav class="relatedlinks" aria-label="${escAttr(pickLang(SIDE_LABELS.related, lang))}">` +
    `<h2>${escAttr(pickLang(SIDE_LABELS.related, lang))}</h2>` +
    `<ul>${links.join('')}</ul></nav>`
  );
}
