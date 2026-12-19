<p align="center"><img src="public/assets/images/logo.png" alt="EVA Archive logo" width="160"></p>

# EVA Archive

An unofficial Evangelion archive in seven languages: story, characters,
codex, iconic scenes, music, analysis, cultural impact, collaboration
records and the latest news. Live site: <https://eva.huanxiang.io>

EVA Archive brings material that is otherwise scattered — the TV series,
the original films and the Rebuild films, official announcements,
collaboration records and verifiable public sources — into one archive
organised by theme. Lists use short introductions for quick browsing;
major items each have their own detail page with an article-length text,
background, key points and source links. It is written for a general
audience: first-time viewers finding their way between versions, and
returning viewers looking up an episode, a line, a setting or a past
collaboration.

## What is covered

- **Story and versions** — TV chapters, a 26-episode guide, film-by-film
  guides to the original and Rebuild films, where to watch, and how the
  versions differ.
- **Characters and codex** — 21 character profiles with a clickable
  relationship graph, plus a 36-entry codex of Angels, EVA units,
  organisations and locations.
- **Scenes, music and quiz** — 51 iconic scenes and lines with sources,
  albums, singles and songs, and a 36-question quiz with difficulty
  levels.
- **Analysis and behind the scenes** — world terminology, themes,
  religious and philosophical symbols, a pilgrimage map (MapLibre),
  Hideaki Anno's works, manga and spin-offs, production notes and voice
  cast.
- **Impact** — analysis of the process and results of Evangelion's
  influence on society, industry, music, academia, overseas audiences
  and later works, kept separate from activity listings.
- **Collaboration records** — brand, food, transport, fashion, game,
  exhibition and other collaborations, listed by category and date with
  descriptive records and their own detail pages.
- **Latest news and official channels** — translated news (below),
  official site, streaming, shop and publisher links, and a
  sources and verification page.

Site-wide tools include search with type and category filters, on-device
bookmarks (characters, iconic scenes, episodes, latest news and
collaboration records), a spoiler toggle, font-size settings, share cards
(generated image plus text, landing on the item's own detail URL), PWA
offline support, and error reporting via GitHub Issues. Language, font
size, spoiler setting, bookmarks and report lists stay in the reader's
browser and are never uploaded. Bookmarks can be exported as a JSON
backup and imported in another browser; importing merges with the
bookmarks already there.

## Languages and URLs

- English (default) — EVA Archive
- Traditional Chinese — EVA 檔案
- Simplified Chinese — EVA 档案
- Japanese — EVA アーカイブ
- Korean — EVA 아카이브
- Spanish — Archivo EVA
- French — Archives EVA

English keeps the original unprefixed URLs (`/`, `/story/`,
`/news/<slug>/`, ...); every other language has locale-prefixed URLs
(`/zh-Hant/story/`, `/ja/news/<slug>/`, ...) for the main views and
detail pages, each with its own canonical, hreflang alternates (English
is also x-default, and `/en/...` redirects to the unprefixed form),
Open Graph/Twitter metadata and JSON-LD. The chosen language is stored
in the browser; opening an old unprefixed link redirects to the stored
language's equivalent URL, and the language switcher navigates to the
same page in the chosen language. News pagination (`/news/2/`, ...) is
generated in every language (`/ja/news/2/`, ...); each page renders
only its own 30 cards and self-canonicalises. Filtered news views and
later collaboration batches load on demand from build-generated list
shards under `/data/list/` (see `scripts/generate-list-shards.mjs`), so
list pages never ship every card in their HTML.

Detail pages (news, codex, impact, collaborations, scenes, people) use
descriptive SEO slugs from `data/slugs.json`; earlier id-based URLs
redirect to the current slug, so shared links keep working.

Translations are proofread and polished with AI assistance, and
terminology in each language is checked against that region's official
Evangelion / ACG usage rather than translated word for word.

## Latest news, collaborations and impact updates

Official channels are checked twice a day. Each new item is added as one
JSON record with a short introduction for lists and sharing and a
detail article summarised and rewritten from the source in all seven
languages, with its date, region tags (Japan, mainland China, Hong Kong,
Taiwan, Korea, global/online), category and a link to the original.
News is never reposted word for word. When an item involves a brand
collaboration, an event or cultural impact, the Collaboration Records
and Impact sections are updated alongside the news item.

Each language has an RSS 2.0 feed: `/feed.xml` for English and
`/<locale>/feed.xml` for the other seven languages, linked from the
page head and footer and listed in the sitemap.

## Editorial principles

- **Facts and interpretation are kept apart.** Plot facts follow the
  publicly broadcast and released versions; interpretation is labelled
  as audience reading, not official canon, and gaps are not filled by
  speculation.
- **First-party sources first.** Official announcements and primary
  documents from the organisation or brand itself take priority.
  Second-hand reporting is a lead only: it is traced to a first-party
  source before use, and anything that cannot be confirmed is labelled
  unconfirmed.
- **Short introductions, article-length details.** List introductions
  stay brief; detail pages are written as articles summarised and
  rewritten from their sources, with source links.
- **Images that match, without duplicates.** Images must match their
  subject and come from the related first-party source where possible;
  non-first-party images are cross-checked against at least two
  sources, and different items do not share the same image.
- **Terminology and translation.** Translations in all seven languages
  are proofread and polished with AI assistance, and checked against
  each region's official Evangelion / ACG terminology rather than
  translated word for word.
- **Spoilers under the reader's control.** The site defaults to full
  spoilers, with a toolbar toggle covering endings, deaths and truths
  without hiding basic settings.

This is not an official news source, a shop or a ticket seller: event
dates, prices, stock and sales schedules follow official announcements,
and collaboration records are curation only. No derivative works are
published or sold here, and no pirated content is provided.

## Project structure

Built with Astro and TypeScript as a fully static site for GitHub
Pages. Content Collections (`src/content.config.ts`) validate the
per-record JSON data against a schema at build time, and Astro's i18n
routing serves English unprefixed plus seven locale-prefixed
languages. The shared page-content modules and logic the build
renders from live in `content/` and `lib/`.

```
src/                        Astro routes, layout, shell, styles and
                            client runtime (src/pages, src/layouts,
                            src/components, src/scripts, src/styles).
                            Routes cover every view (home, about,
                            news, bookmarks, official, story,
                            episodes, rebuild, watch, codex, people,
                            scenes, music, quiz, analysis, symbols,
                            pilgrimage, anno, manga, impact, collab,
                            behind, sources), detail pages under
                            codex/collab/impact/news/people/scenes,
                            static news pagination, locale-prefixed
                            forms, RSS feeds, sitemap, robots and
                            the PWA manifest
content/pages/              Page content modules, one per view
data/
  i18n/                     Translation dictionaries, split by topic.
                            Values are [zh-Hant, yue, zh-Hans, en, ja,
                            ko, es, fr]; the yue slot is a retained
                            placeholder (Cantonese is no longer
                            rendered or maintained) and new entries
                            copy the zh-Hant string into it.
  news/                     Latest-news records, one JSON file per item
                            (data/news/<id>.json). Adding news means
                            adding one such file only — no code changes;
                            list, pagination, detail pages, RSS and
                            search strings are generated at build time.
                            Dates: publishedAt
                            (earliest source publication date, shown
                            on cards) is distinct from eventPeriod
                            (the event/sale period, shown separately).
                            Each record carries i18n.short (brief
                            introduction for lists/share) and i18n.full
                            (detail article summarised from the source;
                            never a verbatim repost — always link the
                            original).
  collab/                   Collaboration records, one JSON file per
                            item (data/collab/<id>.json), same pattern
                            as news: adding a collaboration means
                            adding one such file only — category,
                            region tags, images, sources and the
                            short introduction (i18n.s)
                            and detail article (i18n.p) live in the
                            record; cards and detail pages are
                            generated at build time.
  navigation.json           Views and navigation groups
  page-meta.json            Per-view names, descriptions and images
  slugs.json                SEO slugs for every detail page
  scenes.json, music.json,  Structured data for scenes, music, quiz,
  quiz.json, ...            pilgrimage places and bookmarks
lib/                        Shared logic: i18n/localisation, SEO metadata,
                            news and detail-page generation, slugs, RSS,
                            share cards, search, pilgrimage map
public/
  assets/images/            Images as individual files, referenced by path
  assets/fonts/             Self-hosted open-license fonts (see below)
  data/                     Build-generated search/list shards
                            (gitignored, regenerated in CI)
  sw.js, offline.html       PWA service worker and offline page
  CNAME                     GitHub Pages custom domain
scripts/                    Generators for the news/runtime dictionaries,
                            bookmark metadata, detail-page slugs and
                            brand images
```

Content, data and logic are kept separate: copy lives in
`content/pages/` plus `data/i18n/`, structured data lives in `data/`,
and behaviour lives in `src/` and `lib/`. Generated
files (dictionaries, bookmark metadata, search/list shards, `dist/`)
are gitignored and regenerated by `npm run generate` / the build, so
builds never ship stale keys or miss newly added records.
Records stay one JSON file per item so each can be added,
reviewed and diffed independently.

## Running locally

```sh
npm ci
npm run dev
# then open the local URL Astro prints
```

Production build (static site to `dist/`), validation and tests:

```sh
npm run validate
npm run typecheck
npm run build
npm test
```

Forks: `public/CNAME`, the `site` URL in `astro.config.mjs` and the
Cloudflare Web Analytics beacon (loaded only on `eva.huanxiang.io`)
are specific to the production deployment — change or remove them
for your own deployment.

## Deployment

GitHub Actions builds the static site and publishes it to GitHub Pages
from the `main` branch, with the custom domain in `public/CNAME`
(`eva.huanxiang.io`). The Pages workflow validates data, builds with Astro, runs the
static-output test suite, reports the dist size and publishes
`dist/`. The build-generated JSON data (search/list shards, bookmark
metadata, sidebar pools) is deployed separately to a Cloudflare Pages
project under a content-hashed `data.cdn.huanxiang.io/v1/<hash>/`
directory (the last three versions are retained), and `dist/` ships
without it; the client embeds that versioned base at build time
(`DATA_BASE`, see `lib/data-base.ts`) and falls back to
`/v1/current.json` if its version has been retired. Local and CI
builds need no Cloudflare credentials: without `DATA_BASE` the client
reads the same-origin `/data/` tree from `dist/`. CI runs dependency
audit, validation, build and tests on pull requests (and weekly); a
Lighthouse workflow checks the built site weekly, and Dependabot keeps
dependencies current.

## Brand images and fonts

Logo, icons and per-language share (OG) images are generated by
`scripts/generate-brand-images.py` using only free/open-license fonts:
Playfair Display (vendored in `scripts/fonts/` with its license) and
Noto Sans/Serif CJK, both under the SIL Open Font License 1.1. The icon
is the A1 square with Playfair lettering, wider hazard stripes and a
faint hexagon honeycomb; the wide OG cards add the 機密 stamp. No
commercial or proprietary fonts are used anywhere.

Site text is set in Abril Fatface for Latin and Shippori Mincho B1
(weight 800) for CJK, self-hosted as subsets in `public/assets/fonts/`
with their OFL license texts alongside. The Shippori subsets are
sliced by site-charset frequency (only the characters the site
renders, most frequent first) instead of Google Fonts' Japanese
slicing, which cut a Traditional Chinese list page from ~4.5 MB of
font downloads to ~1.1 MB with identical glyphs. Regenerate with
`python3 scripts/generate-font-subsets.py` (needs fonttools + brotli;
the full ExtraBold source is downloaded from google/fonts at a pinned
commit and checksum-verified). CI checks the charset on every build
and regenerates in-build if new characters appeared, so content
batches never block on fonts; commit the regenerated files after.

## Disclaimer

This is an unofficial, non-commercial archive. It is not run by khara,
GAINAX, EVANGELION STORE or any official body, and no affiliation or
endorsement is implied. Evangelion and all related names, images and
material are the property of their respective rights holders, including
khara and the brands concerned. News summaries link back to their
original sources. See `LICENSE` for the distinction between site code
and content rights.

## Contributing and licence

Contributions are welcome — see `CONTRIBUTING.md` for source,
translation, data and commit conventions. Site code is licensed
under the MIT License; Evangelion and other third-party material
remains the property of its rights holders. See `LICENSE` for the
full distinction.
