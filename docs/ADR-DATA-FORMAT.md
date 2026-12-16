# ADR: keep per-record JSON, do not migrate to per-slug Markdown folders

Status: accepted for the Astro migration (2026-12-16).

## Context

A proposal was evaluated to migrate the content data from
per-record JSON files (`data/news/<slug>.json`,
`data/collab/<slug>.json`, ...) to per-slug multilingual
Markdown folders (one folder per record, one `.md` per
language). It is **not** adopted in this migration: changing
the storage format mid-migration would break the acceptance
criteria (URL parity, dist budget, build time, test coverage)
for no measured benefit.

## Decision

Keep per-record JSON as the single source of truth:

- Structured fields stay structured: `publishedAt` /
  `releaseAt` / `eventPeriod`, `sources` (each with its own
  `publishedAt`), `regions`, `publishedStatus` — see
  `docs/DATA.md`. Frontmatter would push these back into
  loosely-typed YAML and invite date conflation.
- Eight-language fields live in one record, so a translation
  gap is visible in one file and one diff.
- Automation (backfill, re-audit, merges) writes exactly one
  file per record change; per-language folders would multiply
  file churn and merge conflicts across 8 files.
- Zod validation (`npm run validate`) checks the whole record
  shape at once; Markdown bodies would need a second
  validation layer for frontmatter.

Images stay as separate files under `public/assets/images/`,
referenced by path from the record. They are not embedded in
record folders: the same image can be shared, the build
optimizes dist copies by content hash, and source originals
remain untouched.

## Future option

If long-form body editing in JSON strings becomes a proven
pain point, a hybrid is possible: keep the JSON record for
all structured fields and move only the per-language body
text to Markdown files referenced from the record. That is a
separate decision, to be taken on evidence of editing pain,
not as part of a framework migration.
