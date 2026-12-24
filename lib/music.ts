/**
 * Music discography sections for the music page, generated at build
 * time from data/music.json (albums, singles/EPs, key songs).
 * Titles, dates, catalog numbers and platform names are
 * language-neutral; notes and labels go through data/i18n/music.json
 * (md.* keys) so server localisation and the client runtime swap
 * them like every other page string. Platform buttons only carry
 * links verified to resolve to the correct album/song; "__ALL__"
 * is the label's official smart link covering multiple services.
 */
import musicData from '../data/music.json';
import musicDict from '../data/i18n/music.json';
import musicHtml from '../content/pages/music';
import { slugFor } from './slugs';
import { thumbUrl } from './cdn-image';

interface Platform {
  name: string;
  url: string;
}
interface Disk {
  name: string | null;
  tracks: string[];
}
interface Release {
  id: string;
  title: string;
  artist: string;
  date: string;
  label: string;
  catalog: string;
  noteKey: string;
  disks: Disk[];
  platforms: Platform[];
  cover?: string;
  editions?: Edition[];
  source: string | null;
  unconfirmed: boolean;
}
interface Edition {
  formatKey: string;
  date?: string;
  catalog?: string;
  note?: string;
  source?: string;
  unconfirmed?: boolean;
}
interface Song {
  releaseId?: string;
  source?: string;
  epTrack?: number;
  id: string;
  title: string;
  artist: string;
  credits: string;
  whereKey: string;
  platforms: Platform[];
}

const data = musicData as unknown as {
  albums: Release[];
  singles: Release[];
  songs: Song[];
};

const DICT = musicDict as unknown as Record<string, string[]>;

/** Release category for the discography filter. */
const CATEGORY: Record<string, string> = {
  'refrain-album': 'vocal', vox: 'vocal', 'day-second-impact': 'vocal',
  'birthday-rei': 'vocal', 'refrain-of': 'vocal', decade: 'vocal',
  finally: 'vocal', infinity: 'vocal', flashback: 'vocal',
  white1: 'vocal', white2: 'vocal',
  symphony: 'arrange', wind1: 'arrange', wind2: 'arrange',
  'piano-forte': 'arrange', extreme: 'arrange',
  '25th-box': 'box',
};
function categoryOf(r: Release): string {
  return CATEGORY[r.id] ?? 'soundtrack';
}
function songCategory(s: Song): string {
  if (s.id === 'classical') return 'classical';
  return s.artist === 'Shiro Sagisu' ? 'bgm' : 'vocal';
}

/** English fallback text inside keyed spans (dictionary index 3),
 *  so the unprefixed page reads correctly before/without the
 *  client-side language swap. */
function en(key: string): string {
  return esc(DICT[key]?.[3] ?? '');
}

function esc(x: string): string {
  return x
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PRIMARY_PLATFORMS = ['__ALL__', 'YouTube Music', 'Apple Music', 'Spotify'];

function platformButton(p: Platform): string {
  return p.name === '__ALL__'
    ? `<a class="platbtn platall" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer"><span data-i18n="md.allPlatforms">All platforms ↗</span></a>`
    : `<a class="platbtn" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)} ↗</a>`;
}

/* Keep cards scannable as platform coverage grows: the official
   smart link and the three most common services stay visible, the
   rest fold into a labelled disclosure with an exact count. */
function platformButtons(platforms: Platform[], labelled = false): string {
  if (!platforms.length) return '';
  const primary = platforms.filter((p) => PRIMARY_PLATFORMS.includes(p.name));
  const rest = platforms.filter((p) => !PRIMARY_PLATFORMS.includes(p.name));
  const visible = primary.length ? primary : rest.splice(0, 3);
  const more = rest.length
    ? `<details class="moreplat"><summary><span data-i18n="md.morePlatforms">More platforms</span> (${rest.length})</summary><div class="platrow">${rest.map(platformButton).join('')}</div></details>`
    : '';
  const label = labelled
    ? `<span class="platlabel"><span data-i18n="md.listen">Listen</span></span>`
    : '';
  return `<div class="platblock">${label}<div class="platrow">${visible.map(platformButton).join('')}</div>${more}</div>`;
}

function editionsHtml(r: Release): string {
  if (!r.editions?.length) return '';
  const items = r.editions
    .map((e) => {
      const meta = [e.date, e.catalog, e.note].filter(Boolean).join(' · ');
      const unconf = e.unconfirmed
        ? ` <span class="unconf"><span data-i18n="md.unconf">Unconfirmed</span></span>`
        : '';
      const src = e.source
        ? ` <a class="edsrclink" href="${esc(e.source)}" target="_blank" rel="noopener noreferrer">↗</a>`
        : '';
      return `<li><span class="edfmt"><span data-i18n="${esc(e.formatKey)}">${en(e.formatKey)}</span></span>${meta ? ` <span class="edmeta">${esc(meta)}</span>` : ''}${unconf}${src}</li>`;
    })
    .join('');
  return `<div class="editions"><span class="edlabel"><span data-i18n="md.editions">Editions</span> (${r.editions.length})</span><ul>${items}</ul></div>`;
}

function musicLink(id: string, title: string): string {
  return `<a class="musiclink" href="/music/${slugFor('music', id)}/">${title}</a>`;
}

function releaseCard(r: Release, detail = false): string {
  const trackCount = r.disks.reduce((n, d) => n + d.tracks.length, 0);
  const disks = r.disks
    .map((d) => {
      const head = d.name ? `<p class="diskname">${esc(d.name)}</p>` : '';
      const items = d.tracks.map((t) => `<li>${esc(t)}</li>`).join('');
      return `${head}<ol class="trackol">${items}</ol>`;
    })
    .join('');
  const unconf = r.unconfirmed
    ? `<span class="unconf"><span data-i18n="md.unconf">Unconfirmed</span></span>`
    : '';
  const source = r.source
    ? `<a class="srclink" href="${esc(r.source)}" target="_blank" rel="noopener noreferrer"><span data-i18n="md.source">Source ↗</span></a>`
    : '';
  const era = r.date < '2007-01-01' ? 'tv' : 'rebuild';
  const search = esc(`${r.title} ${r.artist} ${r.catalog} ${r.date}`.toLowerCase());
  const cover = r.cover
    ? `<img class="albcover" src="${esc(thumbUrl(r.cover))}" alt="${esc(r.title)}" loading="lazy" decoding="async" width="480" height="480">`
    : '';
  return `<article class="albumcard" data-music-id="${esc(r.id)}" id="album-${esc(r.id)}" data-cat="${categoryOf(r)}" data-era="${era}" data-discsearch="${search}" data-i18n-share="${esc(r.noteKey)}">
  <div class="albtop">${cover}<div class="albhead">
  <div class="head"><h3>${detail ? esc(r.title) : musicLink(r.id, esc(r.title))}</h3>${unconf}</div>
  <p class="albmeta"><span class="metachip">${esc(r.date)}</span><span class="metachip">${esc(r.label)}</span><span class="metachip">${esc(r.catalog)}</span></p>
  <p class="albartist">${esc(r.artist)}</p>
  </div></div>
  <h4 class="albh"><span data-i18n="md.h.about">About this release</span></h4>
  <p class="albnote"><span data-i18n="${esc(r.noteKey)}">${en(r.noteKey)}</span></p>
  ${editionsHtml(r)}
  <details class="trackdetails"${detail ? " open" : ""}><summary><span data-i18n="md.tracklist">Tracklist</span> (${trackCount})</summary>${disks}</details>
  ${platformButtons(r.platforms, true)}
  ${detail && r.id === 'single-planitb' ? musicLink('single-onelastkiss', 'One Last Kiss · EP / 04') : ''}
  ${source}
</article>`;
}


/** Reuse the catalogue's edition, track and platform data on permalinks. */
const releaseLabels = {
  album: ['專輯', '專輯', '专辑', 'Album', 'アルバム', '앨범', 'Álbum', 'Album'],
  single: ['單曲／EP', '單曲／EP', '单曲／EP', 'Single / EP', 'シングル／EP', '싱글 / EP', 'Sencillo / EP', 'Single / EP'],
};

export function musicDetails() {
  const releases = [...data.albums, ...data.singles];
  const notes = new Map<string, string>();
  for (const match of musicHtml.matchAll(/<article class="track" data-song-id="([^"]+)"[^>]*>[\s\S]*?(<dl>[\s\S]*?<\/dl>)/g)) {
    notes.set(match[1], match[2]);
  }

  const songs = data.songs.map((song) => {
    const release = releases.find((record) => record.id === song.releaseId);
    const cover = release?.cover
      ? `<img class="albcover" src="${esc(release.cover)}" alt="${esc(release.title)}" loading="lazy" decoding="async">`
      : '';
    const source = song.source
      ? `<a href="${esc(song.source)}"><span data-i18n="md.source"></span></a>`
      : '';
    const track = song.epTrack
      ? musicLink('single-onelastkiss', `One Last Kiss · EP / 0${song.epTrack}`)
      : '';
    const record = release && release.id !== 'single-onelastkiss'
      ? musicLink(release.id, esc(release.title))
      : '';
    return {
      id: song.id,
      title: song.title,
      qualifiers: DICT['md.col.song'].map((label) =>
        song.artist && song.artist.length <= 36 ? label + ' · ' + song.artist : label,
      ),
      descriptionKey: song.whereKey,
      image: release?.cover ?? null,
      group: songCategory(song),
      html: `<article class="albumcard songdetail" data-music-id="${esc(song.id)}" data-i18n-share="${esc(song.whereKey)}">
        <div class="albtop">${cover}<div class="albhead">
          <h3>${esc(song.title)}</h3>
          <p><span data-i18n="md.col.artist"></span> · ${esc(song.artist)}</p>
          <p><span data-i18n="md.col.credits"></span> · ${esc(song.credits)}</p>
        </div></div>
        <p class="albnote"><span data-i18n="${esc(song.whereKey)}"></span></p>
        ${notes.get(song.id) ?? ''}
        ${platformButtons(song.platforms, true)}
        ${source ? `<div class="chips">${record}${track}${source}</div>` : ''}
      </article>`,
    };
  });
  return [
    ...releases.map((r) => ({
      id: r.id, title: r.title, descriptionKey: r.noteKey,
      qualifiers: data.singles.includes(r) ? releaseLabels.single : releaseLabels.album,
      image: r.cover ?? null, group: categoryOf(r), html: releaseCard(r, true),
    })),
    ...songs,
  ];
}

function songRows(): string {
  const cell = (key: string, fallback: string, value: string) =>
    `<td><span class="songcell-label"><span data-i18n="${key}">${fallback}</span></span>${value}</td>`;
  return data.songs
    .map(
      (s) => `<tr data-songcat="${songCategory(s)}">
  <td class="songtitle">${musicLink(s.id, esc(s.title))}${platformButtons(s.platforms)}</td>
  ${cell('md.col.artist', 'Vocal / Performer', esc(s.artist))}
  ${cell('md.col.credits', 'Music · Lyrics', esc(s.credits))}
  ${cell('md.col.where', 'Used in', `<span data-i18n="${esc(s.whereKey)}">${en(s.whereKey)}</span>`)}
</tr>`,
    )
    .join('\n');
}

function sectionHead(id: string, key: string, label: string, count: number): string {
  return `<h2 id="${id}" class="musicsec"><span data-i18n="${key}">${label}</span><span class="seccount">${count}</span></h2>`;
}

/* Page order: intro + gallery, catalogue (albums, singles, key
   songs), featured-track articles, playlist. The featured block is
   the content-file segment control + track list that originally sat
   before the playlist heading. */
export function musicPageHtml(base: string): string {
  const segAt = base.indexOf('<div class="seg"');
  const playlistAt = base.indexOf('<h2><span data-i18n="h.playlist">');
  if (segAt < 0 || playlistAt < segAt) {
    return base.replace(
      '<h2><span data-i18n="h.playlist">',
      musicDiscographyHtml() + '<h2 id="music-playlist"><span data-i18n="h.playlist">',
    );
  }
  const head = base.slice(0, segAt);
  const featured = base.slice(segAt, playlistAt).replace(
    /(<article class="track" data-song-id="([^"]+)"[^>]*>[\s\S]*?<h3>)(.*?)<\/h3>/g,
    (_, head, id, title) => head + musicLink(id, title) + '</h3>',
  );
  const playlist = base
    .slice(playlistAt)
    .replace('<h2><span data-i18n="h.playlist">', '<h2 id="music-playlist"><span data-i18n="h.playlist">');
  const featuredSection =
    `<h2 id="music-featured" class="musicsec"><span data-i18n="md.h.featured">Featured Songs in Depth</span><span class="seccount">10</span></h2>` +
    `<p class="lead"><span data-i18n="md.featuredLead">${en('md.featuredLead')}</span></p>` +
    featured;
  return head + musicDiscographyHtml() + featuredSection + playlist;
}

/** Discography + singles + key-song sections, injected into the
 *  music page before the playlist heading. */
export function musicDiscographyHtml(): string {
  const tv = data.albums.filter((a) => a.date < '2007-01-01');
  const rebuild = data.albums.filter((a) => a.date >= '2007-01-01');
  const chip = (key: string, fallback: string) =>
    `<span data-i18n="${key}">${fallback}</span>`;
  const filterBtn = (attr: string, value: string, key: string, fallback: string, pressed = false) =>
    `<button type="button" ${attr}="${value}" aria-pressed="${pressed}">${chip(key, fallback)}</button>`;
  return `
    <nav class="musicnav" aria-label="Music sections">
      <a href="#music-albums">${chip('md.nav.albums', 'Albums')} (${data.albums.length})</a>
      <a href="#music-singles">${chip('md.nav.singles', 'Singles / EP')} (${data.singles.length})</a>
      <a href="#music-songs">${chip('md.nav.songs', 'Key songs')} (${data.songs.length})</a>
      <a href="#music-featured">${chip('md.nav.featured', 'Featured')}</a>
      <a href="#music-playlist">${chip('md.nav.playlist', 'Playlist')}</a>
    </nav>
    ${sectionHead('music-albums', 'md.h.disc', 'Complete Album Discography', data.albums.length)}
    <p class="lead"><span data-i18n="md.discLead">${en('md.discLead')}</span></p>
    <div class="discfilters">
      <div class="filtergroup"><span class="filterlabel"><span data-i18n="md.filter.category">Category</span></span><div class="seg tight" role="group" aria-label="Album category">
        ${filterBtn('data-discfilter', 'all', 'md.filter.all', 'All', true)}
        ${filterBtn('data-discfilter', 'soundtrack', 'md.filter.soundtrack', 'Soundtracks')}
        ${filterBtn('data-discfilter', 'vocal', 'md.filter.vocal', 'Vocal / compilations')}
        ${filterBtn('data-discfilter', 'arrange', 'md.filter.arrange', 'Orchestral / arrangements')}
        ${filterBtn('data-discfilter', 'box', 'md.filter.box', 'Box sets')}
      </div></div>
      <div class="filtergroup"><span class="filterlabel"><span data-i18n="md.filter.era">Era</span></span><div class="seg tight" role="group" aria-label="Album era">
        ${filterBtn('data-discera', 'all', 'md.filter.all', 'All', true)}
        ${filterBtn('data-discera', 'tv', 'md.filter.tv', 'TV / original films')}
        ${filterBtn('data-discera', 'rebuild', 'md.filter.rebuild', 'Rebuild & later')}
      </div></div>
      <input type="search" id="discsearch" class="discsearch" data-i18n-ph="md.searchPh" data-i18n-aria="md.searchPh" aria-label="Search albums, singles, catalog no.…" placeholder="Search albums, singles, catalog no.…">
    </div>
    <p class="discnone hide" id="discnone"><span data-i18n="md.noResults">No matching releases.</span></p>
    <h3 class="discera" data-erahead="tv"><span data-i18n="md.era.tv">TV &amp; Original Films (1995–2005)</span></h3>
    <div class="albumgrid" data-eragrid="tv">${tv.map((release) => releaseCard(release)).join('\n')}</div>
    <h3 class="discera" data-erahead="rebuild"><span data-i18n="md.era.rebuild">Rebuild Films &amp; Later (2007– )</span></h3>
    <div class="albumgrid" data-eragrid="rebuild">${rebuild.map((release) => releaseCard(release)).join('\n')}</div>
    ${sectionHead('music-singles', 'md.h.singles', 'Singles &amp; EPs', data.singles.length)}
    <div class="albumgrid" data-eragrid="singles">${data.singles.map((release) => releaseCard(release)).join('\n')}</div>
    ${sectionHead('music-songs', 'md.h.songs', 'Key Songs at a Glance', data.songs.length)}
    <p class="lead"><span data-i18n="md.songsLead">${en('md.songsLead')}</span></p>
    <div class="seg tight" role="group" aria-label="Song category">
      ${filterBtn('data-songfilter', 'all', 'md.filter.all', 'All', true)}
      ${filterBtn('data-songfilter', 'vocal', 'md.songFilter.vocal', 'Vocal songs')}
      ${filterBtn('data-songfilter', 'bgm', 'md.songFilter.bgm', 'Score cues')}
      ${filterBtn('data-songfilter', 'classical', 'md.songFilter.classical', 'Classical')}
    </div>
    <div class="songtablewrap"><table class="songtable">
      <thead><tr>
        <th><span data-i18n="md.col.song">Song</span></th>
        <th><span data-i18n="md.col.artist">Vocal / Performer</span></th>
        <th><span data-i18n="md.col.credits">Music · Lyrics</span></th>
        <th><span data-i18n="md.col.where">Used in</span></th>
      </tr></thead>
      <tbody>${songRows()}</tbody>
    </table></div>
`;
}
