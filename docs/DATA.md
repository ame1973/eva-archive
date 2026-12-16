# Data rules

## Dates: published date vs release date vs event period

News, collaboration and impact records distinguish three dates.
They must never be conflated, and there is no single legacy `date`
field. Cards and detail pages show them in this order, each with
its own label: published date, then release date (when present),
then event period.

- **`publishedAt`** — when the source message itself was
  published. When a record has several sources, this is the
  **earliest** source publication date. Cards display it labelled
  as the published date （發佈日期）, news lists sort by it, and RSS
  `pubDate`, sitemap `lastModified`, Open Graph `publishedTime`
  and JSON-LD `datePublished` use it.
- **`releaseAt`** — the single-day release date of goods or a
  product, labelled as the release date （發售日期）. Always a full
  `YYYY-MM-DD` day. It is optional: absent or `null` when no
  single release day is confirmed (older records simply omit it).
- **`eventPeriod`** — `{ "start": ..., "end": ... }`, when the
  event, sale or exhibition itself runs. Cards and detail pages
  show it separately, labelled as the event period （活動期間）.
  It is `null` when no period is confirmed.

Single-day releases use `releaseAt`; period-shaped sales and
events (a sale window, an exhibition run, a campaign period) use
`eventPeriod` — do not squeeze a period into `releaseAt`, and do
not stretch a single release day into a one-day `eventPeriod`.
The two may coexist on one record (for example a product released
on one day inside a longer campaign), but they must not express
the same day twice: if the release day is already the whole
`eventPeriod`, keep only one of them. A pre-sale / reservation
opening date is not a release date and belongs in neither field
unless it is itself a confirmed period.
- **`sources[]`** — every source as
  `{ "href", "label", "publishedAt" }`, where the per-source
  `publishedAt` is that source's own publication date, or `null`
  when it is not confirmed. Unknown dates are never invented;
  cards show the published date as unconfirmed （未確認） instead.

`publishedAt` and `eventPeriod` dates may be partial — `YYYY` or
`YYYY-MM` — when only that precision is confirmed (common for
older collaboration/impact evidence). `releaseAt` is never
partial. News records always carry a full `YYYY-MM-DD`
`publishedAt`; collaboration and impact records may have
`publishedAt: null` when no source date is confirmed.

When merging a new source into an existing record (for example a
Weibo post about an item already covered from EVA INFO JP), append
it to `sources[]` with its own publication date and set the
record's `publishedAt` to the earliest source date — do not create
a duplicate record, and do not overwrite the event period with a
publication date or vice versa. The same applies when a duplicate
record is merged away: every source carried by the duplicate
moves into the surviving record's `sources[]` and counts towards
the earliest-date calculation, so `publishedAt` is the earliest
confirmed date across all merged sources (the duplicate's own
`publishedAt` included) and `publishedStatus` is recomputed from
the merged source list — a duplicate must never be dropped in a
way that loses an earlier source date. `npm run validate`
enforces this model, including that `publishedAt` equals the
earliest confirmed source date and that a present `releaseAt` is
a real full `YYYY-MM-DD` date.

## Merging vs splitting records

**News** records distinguish stops, regions and stages: each stop
or stage gets its own news record with its own title, copy,
`publishedAt`, `eventPeriod`, `sources` and image.

**Collaboration and impact** records may merge the stops, regions
or stages of one collaboration/theme into a single card, but the
title **and** body must then be adjusted to cover every stop —
for example the afternoon-tea card's title names both the
Shanghai and Shenzhen stops, and the body gives each stop its own
section with dates, venue and content. `publishedAt` is the
earliest source date across all stops; `eventPeriod` spans the
whole run, with each stop's own period stated in the body.

It is never allowed to write the title/body about one stop and
tuck another in as a supplementary section (for example a
trailing 「中國資訊」/"China update" supplement) without adjusting
the title and body. Series records (multi-year product lines,
touring exhibitions) must say so in the title, including the year
range covered. Fundamentally different collaborations or themes
are still separate records. When a source cannot be verified,
mark the record unconfirmed instead of guessing.

## Merging vs splitting records

**News** records distinguish stops, regions and stages: each stop
or stage gets its own news record with its own title, copy,
`publishedAt`, `eventPeriod`, `sources` and image.

**Collaboration and impact** records may merge the stops, regions
or stages of one collaboration/theme into a single card, but the
title **and** body must then be adjusted to cover every stop —
for example the afternoon-tea card's title names both the
Shanghai and Shenzhen stops, and the body gives each stop its own
section with dates, venue and content. `publishedAt` is the
earliest source date across all stops; `eventPeriod` spans the
whole run, with each stop's own period stated in the body.

It is never allowed to write the title/body about one stop and
tuck another in as a supplementary section (for example a
trailing 「中國資訊」/"China update" supplement) without adjusting
the title and body. Series records (multi-year product lines,
touring exhibitions) must say so in the title, including the year
range covered. Fundamentally different collaborations or themes
are still separate records. When a source cannot be verified,
mark the record unconfirmed instead of guessing.

Record locations:

- News: `data/news/<id>.json` (`publishedAt`, optional
  `releaseAt`, `eventPeriod`, `sources`, plus `link`/`source` for
  the primary source).
- Collaborations: `data/collab/<id>.json` (same date fields).
- Impact evidence cards: `data/impact-meta.json`, keyed by card
  id, with the same date fields; card copy lives in
  `data/i18n/impact.json` and `content/pages/impact.ts`.

`scripts/migrate-dates.py` is the 2026-12-16 one-off migration and
audit that introduced this model (dry-run by default).
`scripts/extract-release-dates.py` conservatively extracts
explicit single-day release dates from news copy into `releaseAt`
(dry-run by default; `--apply` writes).

## Completeness: details and images (2026-12-16)

A record is not done when its headline facts are present. For every
news item, collaboration update and merged source:

- **`i18n.full` covers every actionable detail in the source** —
  dates and times, venues with names and addresses, prices and what
  they include, registration/booking method and deadlines, capacity,
  eligibility and other conditions, and the relevant links. A short
  summary that drops these is a defect, not a style choice.
  `i18n.short` still leads with the main points for lists/share.
- **Every distinct source image is included.** The main image goes
  in `image`; all remaining source images go in `images[]`
  (`{src, altKey}`, alt/caption strings in `i18n.gal1..`), in source
  order, rendered as a gallery on the news detail page. Look at each
  image: details that exist only inside an image (designs, sizes,
  variants) belong in the text too. Collaboration cards likewise
  carry the additional images in `images[]` (later strips show on
  the detail page only). Downloaded images are stored as WebP,
  quality ~80, max width 1200px (never upscale, keep aspect ratio);
  gallery images open in the in-page lightbox, never a new tab.
- **`coverage` records the audit**: `{sourceImages, detailsChecked}`
  on every news record published from 2026-12-16 on. If an image is
  genuinely unusable (duplicate, unrelated, broken), say so in
  `coverage.imagesOmitted` instead of silently dropping it.
  `npm run validate` enforces this, including that gallery files
  exist and alt strings are present in all eight languages.
- When a source links to an official detail/booking page, follow it
  and fold its concrete details (itinerary, conditions) into `full`
  with the link, instead of stopping at the announcement summary.

Older records predate `coverage`; the full re-audit (every article
against its first-party source: detail completeness, source-image
count vs included images, image/content match, source validity)
adds it batch by batch. A record without `coverage` is unaudited,
not verified.
