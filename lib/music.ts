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
  source: string | null;
  unconfirmed: boolean;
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
  return `<article class="albumcard" id="album-${esc(r.id)}">
  <div class="head"><h3>${esc(r.title)}</h3>${unconf}</div>
  <p class="albmeta">${esc(r.date)} · ${esc(r.label)} · ${esc(r.catalog)}</p>
  <p class="albartist">${esc(r.artist)}</p>
  <p class="albnote"><span data-i18n="${esc(r.noteKey)}">${en(r.noteKey)}</span></p>
  <details class="trackdetails"><summary><span data-i18n="md.tracklist">Tracklist</span> (${trackCount})</summary>${disks}</details>
  ${platformButtons(r.platforms)}
  ${source}
</article>`;
}

function songRows(): string {
  return data.songs
    .map(
      (s) => `<tr>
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
  return `
    <h2><span data-i18n="md.h.disc">Complete Album Discography</span></h2>
    <p class="lead"><span data-i18n="md.discLead">${en('md.discLead')}</span></p>
    <h3 class="discera"><span data-i18n="md.era.tv">TV &amp; Original Films (1995–2005)</span></h3>
    <div class="albumgrid">${tv.map(releaseCard).join('\n')}</div>
    <h3 class="discera"><span data-i18n="md.era.rebuild">Rebuild Films &amp; Later (2007– )</span></h3>
    <div class="albumgrid">${rebuild.map(releaseCard).join('\n')}</div>
    <h2><span data-i18n="md.h.singles">Singles &amp; EPs</span></h2>
    <div class="albumgrid">${data.singles.map(releaseCard).join('\n')}</div>
    <h2><span data-i18n="md.h.songs">Key Songs at a Glance</span></h2>
    <p class="lead"><span data-i18n="md.songsLead">${en('md.songsLead')}</span></p>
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
