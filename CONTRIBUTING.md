# Contributing to EVA Archive

You can help by reporting a broken link, correcting an episode reference,
improving a translation or submitting a patch. Use English for code,
comments and repository documentation. The published site has seven
languages.

## Report a problem

Search [existing issues](https://github.com/ame1973/eva-archive/issues) for
the affected page or record. If you open an issue, include the page URL and
language so a maintainer can find the exact version you saw.

| Report | Details to include |
| --- | --- |
| Bug | Steps to reproduce, expected and actual results, browser and device |
| Translation | Current text, proposed wording and the context in which it appears |
| Factual correction | The disputed claim, a primary source and the relevant passage or timestamp |
| Incorrect image | Page section, current subject, intended subject and episode or film edition |

Remove personal details, cookies and credentials from screenshots, logs and
patches.

## Prepare a change

1. Fork the repository and create a branch from the latest `main`.
2. Follow the [quick start](README.md#quick-start) with your fork's clone URL.
3. Make one focused change. Use the [directory guide](docs/development.md#where-to-make-changes)
   to find the source files.
4. Check the affected pages locally and run the relevant [checks](#verify-your-change).

### Translations

Keep the seven published languages in sync when the meaning changes. A
spelling or grammar correction can be limited to the affected language.
Use the terminology of the relevant regional release. The archive uses
AI-assisted proofreading, so check names, quoted dialogue and factual
claims against the source before submitting.

Translation arrays have **eight positions**. Keep this order, including
the reserved second position, so every language reads the correct string.

```text
zh-Hant | yue | zh-Hans | en | ja | ko | es | fr
```

For a new string, copy the Traditional Chinese value into the legacy
`yue` position. In TypeScript, use `pickLang()` or `langIndex()` from
[`lib/locale.ts`](lib/locale.ts). Check any related titles, search entries,
bookmarks, captions and alternative text.

### Editorial sources

- Cite the relevant episode, film cut or official release for a story detail.
  Label interpretations and identify details that remain unconfirmed.
- Trace reports to the publisher, organiser or brand. Write an original
  summary and link to each primary source. Include practical details such as
  dates, prices, venues, eligibility and registration links when available.
- Keep introductions concise. Put the full account and dated source links
  on the detail page. Cross-link distinct sessions, regions or phases.
  When combining reports about the same event, retain each source.

### News and collaboration records

Use one JSON file per item in [`data/news/`](data/news/) or
[`data/collab/`](data/collab/). Match the file name to the record ID.
Check the [collection schemas](src/content.config.ts) for required fields
and the [validator](scripts/validate-data.mjs) for cross-record checks.

| Field | Meaning |
| --- | --- |
| `sources[].publishedAt` | Publication date of each source. Use `null` for an unknown date. |
| `publishedAt` | Earliest known source date, used for display and sorting. News requires a full date. |
| `releaseAt` | A single product release date |
| `eventPeriod` | Start and end of an event or sales period |
| `addedAt` | Date the archive first published the record |
| `updatedAt` | Date of the last substantive edit |

Use `YYYY-MM-DD` for full dates. Keep partial dates only where the schema
allows them. If a required date is unknown, leave the record pending.
Use `i18n.short` and `i18n.full` for news summaries and articles, or
`i18n.s` and `i18n.p` for collaborations.

Set `partners` on each listed collaboration to the IDs of the credited
brands, institutions or works in [the directory](data/collab-partners.json).
Use one ID across regional spellings and list each co-partner once. Keep
the original credit in `i18n.o`. New directory entries have a stable
URL-safe `id`, a common `name` for sorting, optional locale-specific
`labels` and searchable `aliases`. Run `node scripts/audit-collab-partners.mjs`
with a name or record ID to compare credits and assignments.

For new detail pages, generate the slug on a POSIX system with Python 3,
then refresh the tracked registries before validation.

```sh
python3 scripts/generate-slugs.py
npm run generate
npm run validate
```

Review changes to [slugs](data/slugs.json), [short links](data/shortlinks.json),
[short-link exceptions](lib/shortlink-exceptions.json) and
[news search positions](data/news-search-idx.json). Include relevant
registry updates in your patch. Preserve existing public URLs and issued
short codes.

### Images

Use material you have permission to share. Prefer first-party sources,
identify the subject and edition, and check the full frame at narrow and
wide screen sizes. Describe what is visible in each language.

For news, put the lead image in `image` and the remaining distinct images
in `images[]` in source order. Check the lead visual, social preview, body
and any linked original post. Record the count in `coverage.sourceImages`,
verify details shown in images and set `coverage.detailsChecked`. Explain
omissions in `coverage.imagesOmitted`. When removing an image, follow the
[evidence format](scripts/check-image-drops.mjs) and check for shared uses
before deleting the file.

For a new CDN reference, use a published 1600-pixel variant and record its
actual dimensions in [`data/cdn-image-sizes.json`](data/cdn-image-sizes.json).
Check both size variants before committing. The commands below compare
uncommitted record changes with `HEAD`. For committed changes, substitute
the base branch for `HEAD` in both commands.

```sh
npm run check:images -- HEAD
npm run check:cdn-images -- --changed HEAD
```

The CDN comparison reads `data/`. For a URL added directly to a page
template, pass the image ID to `npm run check:cdn-images --` as an argument.

## Verify your change

For content or code changes, run these commands from the repository root.

```sh
npm run generate
npm run validate
npm run check:language
npm run check:encoding
npm run typecheck
npm run build
npm test
npm run check:links
```

For user interface changes, also run the [browser tests](docs/development.md#browser-tests)
and check both mobile and desktop layouts. For documentation changes,
preview the Markdown and check links and command examples.

## Submit a pull request

- Use [Conventional Commits](https://www.conventionalcommits.org/) with a
  descriptive subject, such as `fix(collab): combine category and region filters`.
- Review the diff for unrelated files. Keep build output, caches and local
  configuration out of the patch.
- Explain the problem, the change and how you verified it. Link related
  issues and sources. Include screenshots for visible layout changes.

## Licensing of contributions

By submitting a contribution, you agree that it is licensed under the
license that applies to its kind of material: code contributions under
the [MIT License](LICENSE), and editorial text, translation and data
contributions under [CC BY-SA 4.0](LICENSE-CONTENT.md). You confirm
that you have the right to submit the contribution under that license.

Do not submit third-party text or images unless you identify their
source and rights status in the pull request. Third-party material
retains its own terms and is not relicensed by being included here.
