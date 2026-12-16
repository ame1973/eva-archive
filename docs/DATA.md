# Data rules

## Dates: published date vs event period

News, collaboration and impact records distinguish two dates.
They must never be conflated, and there is no single legacy `date`
field.

- **`publishedAt`** — when the source message itself was
  published. When a record has several sources, this is the
  **earliest** source publication date. Cards display it labelled
  as the published date （發佈日期）, news lists sort by it, and RSS
  `pubDate`, sitemap `lastModified`, Open Graph `publishedTime`
  and JSON-LD `datePublished` use it.
- **`eventPeriod`** — `{ "start": ..., "end": ... }`, when the
  event, sale or exhibition itself runs. Cards and detail pages
  show it separately, labelled as the event period （活動期間）.
  It is `null` when no period is confirmed.
- **`sources[]`** — every source as
  `{ "href", "label", "publishedAt" }`, where the per-source
  `publishedAt` is that source's own publication date, or `null`
  when it is not confirmed. Unknown dates are never invented;
  cards show the published date as unconfirmed （未確認） instead.

Dates may be partial — `YYYY` or `YYYY-MM` — when only that
precision is confirmed (common for older collaboration/impact
evidence). News records always carry a full `YYYY-MM-DD`
`publishedAt`; collaboration and impact records may have
`publishedAt: null` when no source date is confirmed.

When merging a new source into an existing record (for example a
Weibo post about an item already covered from EVA INFO JP), append
it to `sources[]` with its own publication date and set the
record's `publishedAt` to the earliest source date — do not create
a duplicate record, and do not overwrite the event period with a
publication date or vice versa. `npm run validate` enforces this
model, including that `publishedAt` equals the earliest confirmed
source date.

Record locations:

- News: `data/news/<id>.json` (`publishedAt`, `eventPeriod`,
  `sources`, plus `link`/`source` for the primary source).
- Collaborations: `data/collab/<id>.json` (same date fields).
- Impact evidence cards: `data/impact-meta.json`, keyed by card
  id, with the same date fields; card copy lives in
  `data/i18n/impact.json` and `content/pages/impact.ts`.

`scripts/migrate-dates.py` is the 2026-12-16 one-off migration and
audit that introduced this model (dry-run by default).
