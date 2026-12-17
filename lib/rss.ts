/**
 * RSS 2.0 feeds, one per language: /feed.xml (English) and
 * /<locale>/feed.xml for the seven prefixed languages.
 *
 * The main feed carries the latest 100 published items; the archive
 * feed (/feed-archive.xml) carries every detail page (news, codex, impact, collab,
 * scenes, people) in that language, newest news first; items without a
 * publishedAt follow without a pubDate rather than a fabricated
 * one. Generated at build time from the same detail data as the
 * sitemap, so new records appear automatically. Server-only.
 */
import { detailItems } from './details';
import { DEFAULT_LANG, localizedPath, pickLang, type Lang } from './locale';
import { absoluteUrl } from './seo';

const SITE_NAMES: Record<Lang, string> = {
  en: 'EVA Archive',
  'zh-Hant': 'EVA 檔案',
  yue: 'EVA 檔案',
  'zh-Hans': 'EVA 档案',
  ja: 'EVA アーカイブ',
  ko: 'EVA 아카이브',
  es: 'Archivo EVA',
  fr: 'Archives EVA',
};

const DESCRIPTIONS: Record<Lang, string> = {
  en: 'Unofficial Evangelion archive: latest news, characters, codex, iconic scenes, impact and collaborations.',
  'zh-Hant': '非官方新世紀福音戰士檔案：最新消息、人物、圖鑑、名場面、影響與聯動。',
  yue: '非官方新世紀福音戰士檔案：最新消息、人物、圖鑑、名場面、影響同聯動。',
  'zh-Hans': '非官方新世纪福音战士档案：最新消息、人物、图鉴、名场面、影响与联动。',
  ja: '非公式エヴァンゲリオン・アーカイブ：最新ニュース、人物、図鑑、名場面、影響とコラボ。',
  ko: '비공식 에반게리온 아카이브: 최신 소식, 인물, 도감, 명장면, 영향과 콜라보.',
  es: 'Archivo no oficial de Evangelion: noticias, personajes, códice, escenas icónicas, impacto y colaboraciones.',
  fr: 'Archives non officielles d’Evangelion : actualités, personnages, codex, scènes iconiques, impact et collaborations.',
};

export function feedPath(lang: Lang = DEFAULT_LANG): string {
  return localizedPath('/feed.xml', lang);
}

function esc(x: string): string {
  return x
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cdata(x: string): string {
  return `<![CDATA[${x.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

export function buildFeed(lang: Lang, archive = false): string {
  const items = detailItems();
  const published = items
    .filter((d) => d.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt))
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  const unpublished = items.filter(
    (d) => !d.publishedAt || !/^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt),
  );
  const ordered = archive ? [...published, ...unpublished] : published.slice(0, 100);  const home = absoluteUrl(localizedPath('/', lang));
  const self = absoluteUrl(localizedPath(archive ? '/feed-archive.xml' : '/feed.xml', lang));
  const lastBuild = published[0]?.publishedAt
    ? new Date(published[0].publishedAt + 'T00:00:00Z').toUTCString()
    : new Date(0).toUTCString();

  const itemXml = ordered
    .map((d) => {
      const url = absoluteUrl(localizedPath(d.path, lang));
      const title = pickLang(d.titles, lang) || d.id;
      const desc = pickLang(d.descs, lang);
      const lines = [
        '    <item>',
        `      <title>${esc(title)}</title>`,
        `      <link>${esc(url)}</link>`,
      ];
      /* The archive feed repeats every detail item in every
         language; guid (a copy of link) and category there cost
         several MB of dist. The main feed keeps both. */
      if (!archive) {
        lines.push(
          `      <guid isPermaLink="true">${esc(url)}</guid>`,
          `      <category>${esc(d.section)}</category>`,
        );
      }
      if (d.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(d.publishedAt)) {        lines.push(
          `      <pubDate>${new Date(d.publishedAt + 'T00:00:00Z').toUTCString()}</pubDate>`,
        );
      }
      /* Archive feed: title/link/date only. Repeating every
         description and image URL in eight languages was most of
         its ~18MB; the main feed keeps both for the latest 100. */
      if (!archive && desc) {
        lines.push(`      <description>${cdata(desc)}</description>`);
      }
      if (!archive && d.image) {
        const img = d.image.startsWith('http')
          ? d.image
          : absoluteUrl(d.image.startsWith('/') ? d.image : `/${d.image}`);
        lines.push(`      <media:content url="${esc(img)}" medium="image" />`);
      }
      lines.push('    </item>');
      return lines.join('\n');
    })
    .join('\n');

  /* No indentation: the archive feed repeats the item template
     for every detail page in every language, so pretty-printing
     whitespace alone was over a megabyte of dist. */
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>${esc(SITE_NAMES[lang])}</title>
<link>${esc(home)}</link>
<description>${esc(DESCRIPTIONS[lang])}</description>
<language>${esc(lang)}</language>
<lastBuildDate>${lastBuild}</lastBuildDate>
<atom:link href="${esc(self)}" rel="self" type="application/rss+xml" />
${itemXml}
</channel>
</rss>
`;
  return xml.replace(/\n +</g, '<');
}

export function feedResponse(lang: Lang, archive = false): Response {
  return new Response(buildFeed(lang, archive), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
