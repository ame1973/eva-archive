# Development guide

[Quick start](../README.md#quick-start) · [Contribution guidelines](../CONTRIBUTING.md) · [npm scripts](../package.json)

## Where to make changes

| Task | Start here |
| --- | --- |
| Edit a guide, character or codex entry | [Page templates](../content/pages/) and [translation dictionaries](../data/i18n/) |
| Add news or a collaboration | [News](../data/news/), [collaborations](../data/collab/) and [record schemas](../src/content.config.ts) |
| Change navigation, page titles or share metadata | [Navigation](../data/navigation.json), [page metadata](../data/page-meta.json) and [SEO helpers](../lib/seo.ts) |
| Change a layout or interaction | [Components](../src/components/), [styles](../src/styles/), [client entry point](../src/scripts/client.ts) and [page interactions](../lib/page-runtime.ts) |
| Change character relationships | [Relationship data](../lib/relationships.ts), [graph](../lib/graph.ts) and [detail pages](../lib/details.ts) |
| Change search or bookmark entries | [Search base](../data/search-base.json), [curated bookmarks](../data/bookmarks-curated.json) and [generators](../scripts/) |
| Add a route or change a URL | [Astro routes](../src/pages/), [page rendering](../src/lib/routes.ts), [locales](../lib/locale.ts) and [slugs](../lib/slugs.ts) |
| Add a regression check | [Static tests](../tests/test.mjs) or [browser tests](../tests/interactive.mjs) |

## How a build works

1. `npm run generate` updates short links, bookmarks, translation dictionaries,
   search indexes and paginated lists. Both `npm run dev` and `npm run build`
   run this step automatically.
2. Astro validates the news and collaboration collections and checks their
   IDs against the records used to render detail pages. It then creates
   the HTML, RSS feeds, sitemap files and sidebar data for each locale.
3. The build writes redirect pages for QR short links and combines the
   sitemap files into `dist/sitemap.xml`. Run `npm run preview` to serve the
   result locally.

The build regenerates `.generated/`, runtime dictionaries and the search,
list and bookmark data under `public/data/`. Edit the source files in the
table above. The [tracked registries](../CONTRIBUTING.md#news-and-collaboration-records)
preserve short links and search positions across builds.

### URLs and localization

English uses unprefixed paths such as `/story/`. The equivalent Traditional
Chinese page is `/zh-Hant/story/`. Use `localizedPath()` to build links.
The [locale module](../lib/locale.ts) defines the seven published languages
and maps them to their positions in the eight-element translation arrays.

Detail pages use `/<section>/<slug>/`. The [slug registry](../data/slugs.json)
maps internal IDs to public paths. Use `slugFor()` when creating a link.
Legacy ID paths can return 404. The [link checker](../scripts/check-internal-links.mjs)
checks the rendered site, including links embedded in translations.

## Running checks

| Command | What it checks |
| --- | --- |
| `npm run validate` | Record dates, required fields, image references, slugs and short codes |
| `npm run check:language` | Translation errors and strings that warrant manual review |
| `npm run check:encoding` | Source files for damaged text |
| `npm run typecheck` | TypeScript sources |
| `npm audit` | Known advisories in the dependency tree |
| `npm test` | Built HTML, metadata, generated data and assets |
| `npm run check:links` | Internal links in the built HTML |
| `node scripts/check-encoding.mjs dist` | Encoding of the published output |

Run `npm run build` before the last three checks. Rebuild after changing
content or code to avoid testing an older copy of the site.

### Browser tests

The interaction suite uses Playwright Core with a local Chrome or Chromium
executable. Both browser commands serve `dist/` on a temporary local port.
Set `CHROME_PATH` to the executable on your system if discovery fails.

**Linux with Google Chrome**

```sh
export CHROME_PATH="$(command -v google-chrome)"
npm run test:interactive
npm run lighthouse
```

**Windows PowerShell**

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:EVA_LH_OUT = '.cache/lighthouse'
npm run test:interactive
npm run lighthouse
```

The interactive suite blocks external requests. Lighthouse audits the
home page, a news item and the collaboration list. Set `EVA_LH_OUT` to
choose where it writes JSON reports.

### Dependency updates

Use `npm outdated` to check direct dependencies. Review both the manifest
and lockfile, then verify the result with `npm ci`, `npm audit` and the
build and browser checks above.

SVGO 4.1.0 brings in `css-what` through two dependency paths. The scoped
override in [`package.json`](../package.json) selects the patched version
for both. When updating SVGO, check `npm ls svgo css-select css-what`
and confirm both paths resolve to a patched release before removing the
override.

### Fonts and brand assets

The site serves font subsets from [`public/assets/fonts/`](../public/assets/fonts/).
The subset generator checks the characters used in `data/`, `content/`,
`lib/` and `src/`. Run the following check with Python 3 after introducing
new characters.

```sh
python3 scripts/generate-font-subsets.py --check
```

Exit code 2 means the character set has changed. In a Python virtual
environment, install the FontTools and Brotli versions pinned in
[CI](../.github/workflows/ci.yml), then run the generator and check again.

```sh
python3 scripts/generate-font-subsets.py
python3 scripts/generate-font-subsets.py --check
```

The generator verifies the source font checksums. Review the font files,
`src/styles/fonts.css` and the character manifests in [`scripts/fonts/`](../scripts/fonts/)
together. The [brand image script](../scripts/generate-brand-images.py)
uses Pillow, Playfair Display and Noto CJK to generate logos and share cards.

## Deployment

The [CI workflow](../.github/workflows/ci.yml) checks pull requests and
runs weekly. The [Lighthouse workflow](../.github/workflows/lighthouse.yml)
runs weekly or on demand.

The [Pages workflow](../.github/workflows/pages.yml) runs on pushes to
`main` that include changes beyond Markdown, or on manual dispatch.

1. After generation and type checking, the staging script builds the data
   endpoints, hashes the data tree and stages the version for Cloudflare Pages.
2. One Astro build embeds the versioned URL through `DATA_BASE`. The workflow
   checks that the resulting data matches the staged hash, generates redirects
   and the sitemap index, runs the static tests and checks internal links.
3. The workflow publishes the data and checks the version, cache headers
   and allowed origin. It then removes the separate data directory from the
   HTML artifact and deploys the remaining site to GitHub Pages.

### Hosting a fork

For a single-origin deployment, leave `DATA_BASE` unset and publish all of
`dist/`, including `dist/data/`, at the root of your domain. The upstream
workflow targets the archive's own Cloudflare and GitHub Pages projects.

Review [`public/CNAME`](../public/CNAME), [Astro configuration](../astro.config.mjs),
[structured data](../src/layouts/BaseLayout.astro), [canonical URLs](../lib/seo.ts),
[sitemap generation](../scripts/generate-sitemap-index.mjs) and the
[issue tracker target](../lib/report.ts). Search for other production
references before publishing.

```sh
git grep -n -E 'huanxiang\.io|ame1973/eva-archive' -- astro.config.mjs src lib public scripts .github
```

Images referenced by absolute CDN URLs still load from their original
hosts. Review [content rights](../LICENSE) before redistributing assets.
