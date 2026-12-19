# Contributing

Thanks for helping improve EVA Archive. This is an unofficial,
non-commercial archive; please keep contributions in that spirit.

## Ground rules

- **Code, comments and documentation are written in English.**
  Site content is multilingual (seven languages); content changes
  must keep all seven languages in step. Cantonese is no longer
  rendered or maintained — its data slot is a placeholder copied
  from Traditional Chinese.
- **First-party sources first.** Official announcements and primary
  documents take priority. Second-hand reporting is a lead only: trace
  it to a first-party source before using it, and label anything that
  cannot be confirmed as unconfirmed. Never invent dates or details.
- **No verbatim reposting.** News items are original summaries that
  link back to the original source.
- **Images must match their subject** and come from the related
  first-party source where possible; do not reuse the same image for
  different items, and do not add material you have no right to share.
- **No secrets or personal data** in commits (tokens, cookies,
  private addresses or contact details).

## Data changes

- News and collaboration records are one JSON file per item in
  `data/news/` and `data/collab/`; adding an item means adding one
  file, no code changes. Dates use three distinct fields:
  `publishedAt` (earliest source publication date, shown on
  cards), `releaseAt` (single-day product release) and
  `eventPeriod` (the event/sale run, shown separately); never
  conflate them, and never invent an unconfirmed date. Every
  source is listed in `sources[]` with its own publication
  date, the full text covers every actionable detail in the
  source, and every distinct source image is included (main
  image plus gallery), with any omission explained in
  `coverage.imagesOmitted`.
- Different sessions, regions or phases are separate records,
  cross-linked; merge records only when they describe the same event,
  and then the title and body must cover every source in full.
- List cards never show sources; detail pages list every source with
  its own publication date.

## Development

```sh
npm ci
npm run dev      # local Astro dev server
npm run validate       # data schema validation
npm run typecheck
npm run build    # production build into dist/
npm test               # static-output tests (needs a build first)
npm run test:interactive  # headless-browser tests against dist/
```

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/)
  with a clear description, one logical change per commit, e.g.
  `fix(collab): combine category and region filters`.
- Keep generated files out of commits (`dist/`, `.generated/`,
  search/list shards and dictionaries are regenerated at build time).
- Describe what changed and how you verified it in the pull request.
  Corrections to facts or translations are welcome via issues too.

By contributing, you agree that your code contributions are licensed
under the MIT License (see `LICENSE`); third-party material remains
the property of its rights holders.
