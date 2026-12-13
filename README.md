<p align="center"><img src="assets/images/logo.png" alt="EVA Archive logo" width="160"></p>

# EVA Archive

An unofficial Evangelion archive covering story, characters, codex and latest
news in eight languages. Live site: <https://eva.huanxiang.io>

EVA Archive brings together material on the TV series, the original films and
the Rebuild films in one place: story summaries and timelines, episode and
film guides, character profiles and relationships, an Angels / EVA units /
organisations / locations codex, notable scenes and lines, music, production
notes and voice cast, religious and philosophical symbols, pilgrimage
locations, and the wider works of Hideaki Anno.

Latest news is curated from official sources, primarily EVA INFO JP, with
translated summaries and links to the original articles.

## Languages

- English (default)
- Traditional Chinese
- Cantonese
- Simplified Chinese
- Japanese
- Korean
- Spanish
- French

The chosen language is stored in the browser and reused on the next visit.
Latest-news items carry region tags (Japan, mainland China, Hong Kong,
Taiwan, Korea, global/online) with a region filter.

## Project structure

The site is a static single-page app. Each view's markup is a separate file
under `pages/`; `js/page-loader.js` fetches the partials into the `index.html`
shell, then loads data and logic scripts in order. This keeps shared state
(language, spoiler toggle, search, bookmarks, quiz, lightbox) working across
views while keeping every file small and readable.

```text
index.html                  Shell: head/meta, navigation, toolbar, footer
pages/                      One HTML partial per view (home, story, episodes,
                            codex, people, scenes, music, quiz, news, about, ...)
css/
  base.css                  Variables, layout, navigation (load order matters)
  content.css               Story / episode / people content styles
  components.css            Toolbar, codex, scenes, quiz, dialogs
  features.css              Bookmarks, symbols, pilgrimage, news
js/
  page-loader.js            Loads page partials, then data + logic in order
  preferences-init.js       Restores saved language / font size before paint
  i18n.js                   Language engine (dictionary data is in data/i18n/)
  app.js                    Navigation, filters, spoiler toggle, search,
                            relationship graph, quiz, lightbox, random scene
  meta-bookmarks.js         Per-view title/meta, on-device bookmarks
  pilgrimage-map.js         Interactive pilgrimage map (static fallback)
  news-report.js            News category filter, correction-report dialog
data/
  i18n/                     Translation dictionaries, split by topic.
                            Values are [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr].
  navigation.js             View list and nav group structure
  quiz.js                   Quiz question index (text is in data/i18n/)
  page-meta.js              Per-view share/SEO titles and descriptions
  pilgrimage-places.js      Pilgrimage map locations
assets/images/              Images as individual files, referenced by path
CNAME                       GitHub Pages custom domain
```

Content, data and logic are kept separate: page copy lives in `pages/` plus
`data/i18n/`, structured data lives in `data/`, and behaviour lives in `js/`.

## Running locally

Page partials are loaded with `fetch()`, so serve the folder over HTTP rather
than opening `index.html` as a `file://` URL:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deployment

The site is published with GitHub Pages from the `main` branch root, with the
custom domain in `CNAME` (`eva.huanxiang.io`). There is no build step.

## Disclaimer

This is an unofficial, non-commercial archive. Evangelion and all related
names, images and material are the property of their respective rights
holders, including khara. No affiliation or endorsement is implied. News
summaries link back to their original sources. See `LICENSE` for the
distinction between site code and content rights.
