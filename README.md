<p align="center"><img src="public/assets/images/logo.png" alt="EVA Archive logo" width="160"></p>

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

Built with React, Next.js and TypeScript, exported as a fully static site
(`output: 'export'`) for GitHub Pages.

```
app/                        Routes, one per view (home, story, episodes,
                            rebuild, watch, people, atlas, scenes, music,
                            quiz, analysis, symbols, pilgrimage, anno,
                            manga, behind, impact, news, sources, search,
                            bookmarks, about), plus static news pagination
components/                 Shell, navigation, cards and interactive pieces
content/                    Page content modules
data/
  i18n/                     Translation dictionaries, split by topic.
                            Values are [zh-Hant, yue, zh-Hans, en, ja, ko, es, fr].
  news/                     Latest-news records, one JSON file per item
                            (data/news/<id>.json). Adding news means adding
                            one such file only — no code changes; list,
                            pagination, detail pages and search strings are
                            generated at build time. Each record carries
                            i18n.short (brief summary for lists/share) and
                            i18n.full (detailed translated summary / key
                            points for the detail page; never a verbatim
                            repost — always link the original source).
lib/                        Shared logic, SEO metadata and data loading
public/
  assets/images/            Images as individual files, referenced by path
  CNAME                     GitHub Pages custom domain
```

Content, data and logic are kept separate: copy lives in `content/` plus
`data/i18n/`, structured data lives in `data/`, and behaviour lives in
`components/` and `lib/`.

## Running locally

```sh
npm ci
npm run dev
# then open http://localhost:3000
```

Production build (static export to `out/`):

```sh
npm run build
```

## Deployment

GitHub Actions builds the static export and publishes it to GitHub Pages
from the `main` branch, with the custom domain in `public/CNAME`
(`eva.huanxiang.io`). CI runs dependency audit, typecheck and build;
Dependabot keeps dependencies current.

## Disclaimer

This is an unofficial, non-commercial archive. Evangelion and all related
names, images and material are the property of their respective rights
holders, including khara. No affiliation or endorsement is implied. News
summaries link back to their original sources. See `LICENSE` for the
distinction between site code and content rights.
