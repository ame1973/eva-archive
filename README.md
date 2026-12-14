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

English keeps the original unprefixed URLs (`/`, `/story/`,
`/news/<id>/`, ...); every other language has locale-prefixed URLs
(`/zh-Hant/story/`, `/ja/news/<id>/`, ...) for the main views and
detail pages, each with its own canonical and hreflang alternates
(English is also x-default, and `/en/...` redirects to the
unprefixed form). The chosen language is stored in the browser;
opening an old unprefixed link redirects to the stored language's
equivalent URL, and the language switcher navigates to the same
page in the chosen language. News pagination (`/news/2/`, ...) has
no locale forms — it canonicalises to the news listing in each
language.
Latest-news items carry region tags (Japan, mainland China, Hong Kong,
Taiwan, Korea, global/online) with a region filter.

Site search covers the guide content and every latest-news record
(title, short and full summaries in all eight languages, regenerated
from the records at build time), with type (news/content) and
category filters plus hot-keyword shortcuts; news results open the
record's detail page in the current language.

## Project structure

Built with React, Next.js and TypeScript, exported as a fully static site
(`output: 'export'`) for GitHub Pages.

```
app/                        Routes, one per view (home, story, episodes,
                            rebuild, watch, people, atlas, scenes, music,
                            quiz, analysis, symbols, pilgrimage, anno,
                            manga, behind, impact, news, sources, search,
                            bookmarks, about), plus static news pagination
                            and locale-prefixed forms of every view and
                            detail page (app/[locale]/...)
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
