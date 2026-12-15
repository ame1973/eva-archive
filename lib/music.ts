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

function platformButtons(platforms: Platform[]): string {
  if (!platforms.length) return '';
  const btns = platforms
    .map((p) =>
      p.name === '__ALL__'
        ? `<a class="platbtn platall" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer"><span data-i18n="md.allPlatforms">All platforms ↗</span></a>`
        : `<a class="platbtn" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)} ↗</a>`,
    )
    .join('');
  return `<div class="platrow">${btns}</div>`;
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
  return `<div class="editions"><span class="edlabel"><span data-i18n="md.editions">Editions</span></span><ul>${items}</ul></div>`;
}

function releaseCard(r: Release): string {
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
    ? `<img class="albcover" src="${esc(r.cover)}" alt="${esc(r.title)}" loading="lazy" decoding="async" width="480" height="480">`
    : '';
  return `<article class="albumcard" id="album-${esc(r.id)}" data-cat="${categoryOf(r)}" data-era="${era}" data-discsearch="${search}">
  <div class="albtop">${cover}<div class="albhead">
  <div class="head"><h3>${esc(r.title)}</h3>${unconf}</div>
  <p class="albmeta">${esc(r.date)} · ${esc(r.label)} · ${esc(r.catalog)}</p>
  <p class="albartist">${esc(r.artist)}</p>
  </div></div>
  <p class="albnote"><span data-i18n="${esc(r.noteKey)}">${en(r.noteKey)}</span></p>
  ${editionsHtml(r)}
  <details class="trackdetails"><summary><span data-i18n="md.tracklist">Tracklist</span> (${trackCount})</summary>${disks}</details>
  ${platformButtons(r.platforms)}
  ${source}
</article>`;
}

function songRows(): string {
  return data.songs
    .map(
      (s) => `<tr data-songcat="${songCategory(s)}">
  <td class="songtitle">${esc(s.title)}${platformButtons(s.platforms)}</td>
  <td>${esc(s.artist)}</td>
  <td>${esc(s.credits)}</td>
  <td><span data-i18n="${esc(s.whereKey)}">${en(s.whereKey)}</span></td>
</tr>`,
    )
    .join('\n');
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
      <a href="#music-playlist">${chip('md.nav.playlist', 'Playlist')}</a>
    </nav>
    <h2 id="music-albums"><span data-i18n="md.h.disc">Complete Album Discography</span></h2>
    <p class="lead"><span data-i18n="md.discLead">${en('md.discLead')}</span></p>
    <div class="discfilters">
      <div class="seg tight" role="group" aria-label="Album category">
        ${filterBtn('data-discfilter', 'all', 'md.filter.all', 'All', true)}
        ${filterBtn('data-discfilter', 'soundtrack', 'md.filter.soundtrack', 'Soundtracks')}
        ${filterBtn('data-discfilter', 'vocal', 'md.filter.vocal', 'Vocal / compilations')}
        ${filterBtn('data-discfilter', 'arrange', 'md.filter.arrange', 'Orchestral / arrangements')}
        ${filterBtn('data-discfilter', 'box', 'md.filter.box', 'Box sets')}
      </div>
      <div class="seg tight" role="group" aria-label="Album era">
        ${filterBtn('data-discera', 'all', 'md.filter.all', 'All', true)}
        ${filterBtn('data-discera', 'tv', 'md.filter.tv', 'TV / original films')}
        ${filterBtn('data-discera', 'rebuild', 'md.filter.rebuild', 'Rebuild & later')}
      </div>
      <input type="search" id="discsearch" class="discsearch" data-i18n-ph="md.searchPh" placeholder="Search albums, singles, catalog no.…">
    </div>
    <p class="discnone hide" id="discnone"><span data-i18n="md.noResults">No matching releases.</span></p>
    <h3 class="discera" data-erahead="tv"><span data-i18n="md.era.tv">TV &amp; Original Films (1995–2005)</span></h3>
    <div class="albumgrid" data-eragrid="tv">${tv.map(releaseCard).join('\n')}</div>
    <h3 class="discera" data-erahead="rebuild"><span data-i18n="md.era.rebuild">Rebuild Films &amp; Later (2007– )</span></h3>
    <div class="albumgrid" data-eragrid="rebuild">${rebuild.map(releaseCard).join('\n')}</div>
    <h2 id="music-singles"><span data-i18n="md.h.singles">Singles &amp; EPs</span></h2>
    <div class="albumgrid" data-eragrid="singles">${data.singles.map(releaseCard).join('\n')}</div>
    <h2 id="music-songs"><span data-i18n="md.h.songs">Key Songs at a Glance</span></h2>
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
