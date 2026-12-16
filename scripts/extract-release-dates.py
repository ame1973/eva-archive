#!/usr/bin/env python3
"""Conservatively extract single-day release dates into releaseAt.

Scans news records (data/news/*.json) in the goods / official
categories and looks in the zh-Hant copy (i18n short + full) for an
explicit single-day release statement:

    YYYY 年 M 月 D 日（正式|開始|全面）?（發售|上市|開售|上線）

Only that shape counts. Deliberately excluded, because none of
them is a confirmed single release day:

- period-shaped sales: 「X 日起（陸續）發售」, date ranges
  (「X 日至 Y 日…發售」) — those belong in eventPeriod;
- pre-sale / reservation openings （預售） — a pre-sale opening is
  not a release;
- planned / unconfirmed wording near the date （預計/預定/未確認/
  待定/延期/左右）;
- announcement-shaped wording (「X 日公布…發售」 never matches:
  the verb must follow the date directly);
- records with several different candidate days (multiple
  products / waves — ambiguous, needs a human);
- a candidate day already expressed by the record's eventPeriod
  (releaseAt and eventPeriod must not express the same day
  twice; see docs/DATA.md);
- records that already carry releaseAt.

Dry-run by default: prints candidate counts, skip reasons and a
sample for review, writes nothing. Pass --apply to write
releaseAt into the candidate records (inserted after eventPeriod,
file formatting preserved: indent=1, ensure_ascii=False).
"""

import argparse
import datetime
import glob
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATEGORIES = {"goods", "official"}

# YYYY 年 M 月 D 日 + optional 正式/開始/全面 (optionally 全渠道正式)
# + release verb, with nothing else in between. In particular
# 「日起發售」/「日左右發售」/「日公布…發售」 do not match.
PATTERN = re.compile(
    r"(?<!\d)(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日"
    r"\s*(?:全渠道)?(?:正式|開始|全面)?\s*"
    r"(發售|上市|開售|上線)"
)

# Wording that makes the day planned / unconfirmed / a pre-sale
# rather than a confirmed release, when it appears shortly before
# the date (same clause). Checked in the window before the match.
GUARD_WORDS = ("預售", "預計", "預定", "未確認", "待定", "延期", "左右", "陸續")
GUARD_WINDOW = 30

TAG_RE = re.compile(r"<[^>]+>")


def zh_text(record, field):
    values = (record.get("i18n") or {}).get(field) or []
    return values[0] if values and isinstance(values[0], str) else ""


def candidates_in(record):
    """Distinct (date, context) release days stated in the copy."""
    found = {}
    rejected = Counter()
    for field in ("short", "full"):
        text = TAG_RE.sub("", zh_text(record, field))
        for m in PATTERN.finditer(text):
            year, month, day = (int(g) for g in m.groups()[:3])
            try:
                date = datetime.date(year, month, day).isoformat()
            except ValueError:
                rejected["invalid-date"] += 1
                continue
            before = text[max(0, m.start() - GUARD_WINDOW):m.start()]
            # Range end: 「…至/到/～ Y 日發售」 is a period, not a day.
            if before.rstrip()[-1:] in ("至", "到", "～", "~", "-", "–"):
                rejected["range-end"] += 1
                continue
            # Only guard within the same clause: cut at the last
            # clause boundary so an earlier, separate 預售 mention
            # does not veto a later explicit release day.
            clause = re.split(r"[。；\n]", before)[-1]
            # Magazine issue date: 「X 日發售的《Young Ace》」 dates
            # the magazine, not the goods in the mail-order offer.
            if re.match(r"\s*的?\s*《", text[m.end():m.end() + 4]):
                rejected["magazine-issue-date"] += 1
                continue
            if any(w in clause for w in GUARD_WORDS):
                rejected["guard-word"] += 1
                continue
            if date not in found:
                ctx = text[max(0, m.start() - 30):m.end() + 15].strip()
                found[date] = (m.group(4), ctx)
    return found, rejected


def in_event_period(record, date):
    period = record.get("eventPeriod") or {}
    start, end = period.get("start"), period.get("end")
    if not start:
        return False
    # Partial period bounds compare lexically at their precision.
    if date[:len(start)] < start:
        return False
    if end and date[:len(end)] > end:
        return False
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true",
                        help="write releaseAt (default: dry-run only)")
    parser.add_argument("--sample", type=int, default=20,
                        help="candidate rows to print (default 20)")
    args = parser.parse_args()

    files = sorted(glob.glob(os.path.join(ROOT, "data", "news", "*.json")))
    stats = Counter()
    skips = Counter()
    rows = []

    for path in files:
        with open(path, encoding="utf-8") as fh:
            record = json.load(fh)
        stats["scanned"] += 1
        if record.get("category") not in CATEGORIES:
            skips["category-not-goods/official"] += 1
            continue
        stats["in-category"] += 1
        if record.get("releaseAt"):
            skips["already-has-releaseAt"] += 1
            continue
        found, rejected = candidates_in(record)
        skips.update(rejected)
        if not found:
            skips["no-explicit-single-day"] += 1
            continue
        if len(found) > 1:
            skips["multiple-candidate-days"] += 1
            continue
        (date, (verb, ctx)), = found.items()
        if in_event_period(record, date):
            skips["already-in-eventPeriod"] += 1
            continue
        rows.append({
            "path": path,
            "id": record["id"],
            "category": record["category"],
            "publishedAt": record.get("publishedAt"),
            "eventPeriod": record.get("eventPeriod"),
            "releaseAt": date,
            "verb": verb,
            "context": ctx,
            "record": record,
        })

    print(f"scanned {stats['scanned']} news records, "
          f"{stats['in-category']} in goods/official")
    print(f"candidates: {len(rows)}")
    print("skips: " + ", ".join(f"{k}={v}" for k, v in sorted(skips.items())))
    by_verb = Counter(r["verb"] for r in rows)
    print("by verb: " + ", ".join(f"{k}={v}" for k, v in sorted(by_verb.items())))
    print(f"\nsample ({min(args.sample, len(rows))} of {len(rows)}):")
    for r in rows[:args.sample]:
        period = r["eventPeriod"]
        period_s = (f" period={period['start']}..{period.get('end')}"
                    if period else "")
        print(f"- {r['id']} [{r['category']}] published={r['publishedAt']} "
              f"releaseAt={r['releaseAt']}{period_s} :: …{r['context']}…")

    if not args.apply:
        print("\ndry-run: nothing written (pass --apply to write)")
        return 0

    for r in rows:
        record = r["record"]
        rebuilt = {}
        for key, value in record.items():
            rebuilt[key] = value
            if key == "eventPeriod":
                rebuilt["releaseAt"] = r["releaseAt"]
        if "releaseAt" not in rebuilt:
            rebuilt["releaseAt"] = r["releaseAt"]
        with open(r["path"], "w", encoding="utf-8") as fh:
            json.dump(rebuilt, fh, ensure_ascii=False, indent=1)
            fh.write("\n")
    print(f"\napplied releaseAt to {len(rows)} records")
    return 0


if __name__ == "__main__":
    sys.exit(main())
