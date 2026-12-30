import { addReferences } from './references';
import { type DetailSection } from '../config';
import { localizedPath, pickLang, type Lang } from '../locale';
import pageMeta from '../../data/page-meta.json';
import { archive, detailItems, getDetail, type DetailItem } from './registry';
import { crossTargets } from './crosslink';
import { sectionName, SIDE_LABELS } from './sidebar';
import { escAttr, stripTags } from './text';

export function linkArchiveViews(html: string, view: string, lang: Lang): string {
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

function relatedItems(item: DetailItem): DetailItem[] {
  const key = `${item.section}:${item.id}`;
  const cached = relatedCache.get(key);
  if (cached) return cached;
  const picked: DetailItem[] = [];
  const seen = new Set<string>([key]);
  /* News<->collab pairs render as cross-link jump cards in the
     body (lib/details/crosslink.ts); never list them again here. */
  for (const target of crossTargets(item)) {
    seen.add(`${target.section}:${target.id}`);
  }
  const connected = archive.related(item).map((target) => target.section + ':' + target.id);
  for (const entry of [...connected, ...(item.related ?? [])]) {
    const [section, id] = entry.includes(':')
      ? entry.split(/:(.+)/).filter(Boolean)
      : [item.section, entry];
    const target = getDetail(section as DetailSection, id);
    if (!target || seen.has(`${target.section}:${target.id}`)) continue;
    seen.add(`${target.section}:${target.id}`);
    picked.push(target);
  }
  if (picked.length < RELATED_MIN) {
    const peers = detailItems(item.section).filter((d) => !d.archived || d === item);
    const selfIndex = peers.indexOf(item);
    const dateOf = (d: DetailItem) =>
      d.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt)
        ? Date.parse(d.publishedAt)
        : null;
    const selfDate = dateOf(item);
    const scored = peers
      .filter((d) => !seen.has(`${d.section}:${d.id}`))
      .map((d, i) => {
        let score = 0;
        if (item.org && d.org) {
          const mine = new Set(item.org.split(/\s+/));
          if (d.org.split(/\s+/).some((w) => mine.has(w))) score += 4;
        }
        if (item.group && d.group === item.group) score += 2;
        const mine = mentionsOf(item);
        if (mine.size) {
          let shared = 0;
          for (const id of mentionsOf(d)) if (mine.has(id)) shared++;
          score += Math.min(shared * 3, 6);
        }
        if (item.regions?.length && d.regions?.length) {
          if (d.regions.some((r) => item.regions!.includes(r))) score += 1;
        }
        const dDate = dateOf(d);
        const distance =
          selfDate != null && dDate != null
            ? Math.abs(selfDate - dDate) / 86400000
            : Math.abs(i - selfIndex) * 30;
        return { d, score, distance, i };
      })
      .sort(
        (a, b) =>
          b.score - a.score || a.distance - b.distance || a.i - b.i,
      );
    for (const { d } of scored) {
      if (picked.length >= RELATED_MIN) break;
      picked.push(d);
    }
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
