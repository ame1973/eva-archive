import slugs from '../../data/slugs.json' with { type: 'json' };

export function checkGuides({ LANGS, prefix, read, ok, viewsShard }) {
  const { scenes, codex: entries } = slugs;
  for (const lang of LANGS) {
    for (const view of ['episodes', 'rebuild']) {
      const parent = prefix(lang) + view + '/';
      const overview = read(parent + 'index.html');
      const episodes = Array.from({ length: 26 }, (_, i) => String(i + 1).padStart(2, '0'));
      for (const id of view === 'episodes' ? episodes : ['jo', 'ha', 'q', 'thrice']) {
        const route = '/' + parent + id + '/';
        const guide = read(route.slice(1) + 'index.html');
        if (view === 'episodes') ok(/<details [^>]*\bopen\b/.test(guide), route + ' starts expanded');
        ok(overview.includes(route) && viewsShard.includes(route + '</loc>'), route + ' discoverable');
        ok(guide.includes(view === 'episodes' ? '"TVEpisode"' : '"Movie"') &&
          (guide.match(/<h1\b/g) ?? []).length === 1, route + ' guide metadata');
      }
    }
  }
  for (const lang of LANGS) {
    const directory = prefix(lang);
    const people = read(directory + 'people/index.html');
    const codex = read(directory + 'codex/index.html');
    const jo = read(directory + 'rebuild/jo/index.html');
    const scene = read(directory + 'scenes/' + scenes.sc26 + '/index.html');
    const unit = read(directory + 'codex/' + entries.unit01 + '/index.html');
    const story = read(directory + 'story/index.html');
    ok(jo.includes('href="/' + directory + 'scenes/' + scenes.sc26 + '/"') &&
      scene.includes('href="/' + directory + 'rebuild/jo/"'), lang + ' film and scene link both ways');
    ok(story.includes('href="/' + directory + 'scenes/' + scenes.sc11 + '/"'),
      lang + ' original film links to scenes');
    ok(unit.includes('href="/' + directory + 'codex/' + entries.ramiel + '/"'),
      lang + ' EVA links to an Angel encounter');
    const behind = read(directory + 'behind/index.html');
    ok(behind.includes('id="staff-matsui"') && behind.includes('cgworld.jp/feature/') &&
      jo.includes('href="/' + directory + 'behind/#staff-onizuka"'),
      lang + ' film credits and production sources');
    const editions = read(directory + 'versions/index.html');
    ok((editions.match(/<tr data-search-idx=/g) ?? []).length === 6 &&
      editions.includes('href="/' + directory + 'behind/#behind-staff"') &&
      editions.includes('href="/' + directory + 'rebuild/q/"') &&
      editions.includes('q3333_exposition/'), lang + ' editions retain sources and guide links');
    const music = read(directory + 'music/index.html');
    ok(people.includes('data-profile="shinji"') && people.includes('/behind/#behind-staff'),
      lang + ' character comparisons link to the voice cast');
    ok(codex.includes('data-profile="unit01"') && codex.includes('/episodes/06/'),
      lang + ' EVA comparison and battle guide');
    ok(/<details class="archive-ref">.*?href="[^"]*\/music\/[^"]+".*?href="[^"]*\/scenes\//s.test(music),
      lang + ' soundtrack references include linked scenes');
    for (const view of ['versions', 'questions', 'timeline']) {
      const html = read(directory + view + '/index.html');
      ok(['/story/#story-eoe', '/episodes/26/', '/rebuild/thrice/'].every(path =>
        html.includes('href="/' + directory + path.slice(1) + '"')), lang + ' endings referenced in ' + view);
    }
  }
}
