#!/usr/bin/env python3
"""One-off 2026-12-16 date-model migration + audit.

Distinguishes publishedAt (earliest source publication date, shown
on cards) from eventPeriod (event/sale period, shown separately)
for news, collab and impact. Unknown source dates stay null
(unconfirmed) — never invented. Run with --write to apply; default
is a dry-run audit printing coverage statistics.
"""
import argparse
import collections
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.expanduser("~/workspace/eva-weibo/backfill/ledger.json")
WEIBO_LABEL = "微博 @新世纪福音战士_中国"

MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
             "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
MONTHS_ES = ["ene", "feb", "mar", "abr", "may", "jun",
             "jul", "ago", "sep", "oct", "nov", "dic"]
MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin",
             "juil.", "août", "sept.", "oct.", "nov.", "déc."]


def localized_date(iso):
    y, m, d = (int(x) for x in iso.split("-"))
    zh = f"{y} 年 {m} 月 {d} 日"
    return [zh, zh, zh, f"{d} {MONTHS_EN[m-1]} {y}",
            f"{y}年{m}月{d}日", f"{y}년 {m}월 {d}일",
            f"{d} {MONTHS_ES[m-1]} {y}", f"{d} {MONTHS_FR[m-1]} {y}"]


def sort_key(d):
    parts = str(d).split("-")
    return "-".join(parts + ["00"] * (3 - len(parts)))


def published_status(sources):
    known = [s for s in sources if s.get("publishedAt")]
    if not known:
        return "unconfirmed"
    return "confirmed" if len(known) == len(sources) else "provisional"


def earliest(dates):
    known = [d for d in dates if d]
    return min(known, key=sort_key) if known else None


ZH_RANGE = re.compile(
    r"(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[至到\-–—~～]\s*"
    r"(?:(20\d{2})\s*年\s*)?(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日")


def zh_event_period(text, published):
    """First explicit full-date range in the zh-Hant text that is
    not plainly a past reference: prefer the earliest range whose
    end is on/after the publication date."""
    cands = []
    for m in ZH_RANGE.finditer(text):
        y1, mo1, d1, y2, mo2, d2 = m.groups()
        start = f"{y1}-{int(mo1):02d}-{int(d1):02d}"
        end = f"{y2 or y1}-{int(mo2 or mo1):02d}-{int(d2):02d}"
        if end < start:
            # e.g. 2026年12月19日至2月18日 -> end year rolls over
            end = f"{int(y1)+1}-{int(mo2 or mo1):02d}-{int(d2):02d}"
            if end < start:
                continue
        cands.append((start, end))
    if not cands:
        return None
    future = [c for c in cands if not published or c[1] >= published]
    start, end = (future or cands)[0]
    return {"start": start, "end": end}


def title_year_period(title):
    """Event period from a trailing （YYYY）/（YYYY–YYYY）/（YYYY／YYYY）
    in a card title. Year precision only — that is all the title
    confirms."""
    m = re.search(r"（([^）]*?)）\s*$", title or "")
    if not m:
        return None
    years = re.findall(r"(?:19|20)\d{2}", m.group(1))
    if not years:
        return None
    if len(years) == 1:
        return {"start": years[0], "end": None}
    return {"start": years[0], "end": years[-1]}


# Domains whose URL path date is the article publication date.
URL_DATE_OK = (
    "animenewsnetwork.com", "gigazine.net", "game.watch.impress.co.jp",
    "4gamer.net", "gamer.ne.jp", "itmedia.co.jp", "hypebeast.com",
    "gkids.com", "press.aboutamazon.com", "animeherald.com",
    "techtimes.com", "fashionsnap.com", "asahi.com", "excite.co.jp",
    "mynavi.jp", "dengeki.com", "atpress.ne.jp", "prtimes.jp",
    "inside-games.jp", "animeanime.jp", "gamespark.jp",
    "soranews24.com", "globenewswire.com", "playstation.com",
    "ucc.co.jp", "yamazakipan.co.jp", "uniqlo.com",
    "alpen-group.jp", "bandainamcoent.co.jp", "docomo.ne.jp",
    "monster-strike.com", "towerofsaviors.com", "kyodonewsprwire.jp",
    "ichibanya.co.jp", "lawson.co.jp", "post.japanpost.jp",
)


def url_date(url):
    """Publication date encoded in a source URL, or None.

    Only patterns verified against this corpus: dated article /
    press-release paths. Traps excluded: archive.org capture dates,
    document years in slugs, product codes, upload-path dates that
    disagree with a press-release filename (filename wins).
    """
    host = re.sub(r"https?://([^/]+).*", r"\1", url)
    if "web.archive.org" in host or host.endswith("gwern.net"):
        return None
    if "kadokawa.co.jp" in host and "/product/" in url:
        return None
    # Uniqlo press releases: press-release/YYYY/MM/YYMMDDxx_...
    m = re.search(r"press-release/(20\d{2})/(\d{2})/(\d{2})(\d{2})(\d{2})", url)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(5)}"
    m = re.search(r"release/?(20\d{2})(\d{2})(\d{2})", url)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"/h(\d{2})(\d{2})(\d{2})_", url)  # Japan Post Heisei
    if m and host.endswith("post.japanpost.jp"):
        return f"{1988 + int(m.group(1))}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"(?:release|rel|press_)(\d{2})(\d{2})(\d{2})", url)
    if m and 1 <= int(m.group(2)) <= 12 and 1 <= int(m.group(3)) <= 31:
        return f"20{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"press_(20\d{2})(\d{2})(\d{2})", url)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"/whatsnew/(\d{2})(\d{2})(\d{2})_", url)
    if m:
        return f"20{m.group(1)}-{m.group(2)}-{m.group(3)}"
    # ITmedia: articles/YYMM/DD or spv/YYMM/DD
    m = re.search(r"/(?:articles|spv)/(\d{2})(\d{2})/(\d{2})(?:/|_|$)", url)
    if m and host.endswith("itmedia.co.jp"):
        return f"20{m.group(1)}-{m.group(2)}-{m.group(3)}"
    # McDonald's Japan: news/YYYY/MMDDa/ ; USJ: news/YYYY/pdf/MMDD.pdf
    m = re.search(r"/news/(20\d{2})/(\d{2})(\d{2})[a-z]/", url)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"/news/(20\d{2})/pdf/(\d{2})(\d{2})\.pdf", url)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    for pat in (r"/(20\d{2})[-/](\d{1,2})[-/](\d{1,2})(?:/|[-_.])",
                r"/(20\d{2})(\d{2})(\d{2})\d*(?:/|[-_.])"):
        m = re.search(pat, url)
        if m:
            y, mo, d = (int(x) for x in m.groups())
            if 1995 <= y <= 2027 and 1 <= mo <= 12 and 1 <= d <= 31:
                return f"{y}-{mo:02d}-{d:02d}"
    # YYMMDD segment (SEGA topics, GungHo, evangelion.jp, ...)
    m = re.search(r"/(\d{2})(\d{2})(\d{2})(?:_|-|/|$)", url)
    if m:
        yy, mo, d = (int(x) for x in m.groups())
        if 10 <= yy <= 27 and 1 <= mo <= 12 and 1 <= d <= 31:
            return f"20{yy:02d}-{mo:02d}-{d:02d}"
    if host.endswith("press.aboutamazon.com"):
        m = re.search(r"/(20\d{2})/(\d{1,2})/", url)
        if m:
            return f"{m.group(1)}-{int(m.group(2)):02d}"
    return None


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def dump_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    stats = collections.Counter()
    examples = collections.defaultdict(list)

    ledger = load_json(LEDGER) if os.path.exists(LEDGER) else {"posts": {}}
    by_news = collections.defaultdict(list)
    by_collab = collections.defaultdict(list)
    for pid, v in (ledger.get("posts") or {}).items():
        if not isinstance(v, dict) or not v.get("date"):
            continue
        if v.get("news_id"):
            by_news[v["news_id"]].append((pid, v["date"][:10]))
        if v.get("collab_id"):
            by_collab[v["collab_id"]].append((pid, v["date"][:10]))

    # ---------- news ----------
    news_by_id = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "data/news/*.json"))):
        r = load_json(path)
        news_by_id[r["id"]] = r
        old_date = r.get("publishedAt") or r.get("date")
        sources = [{"href": r["link"], "label": r["source"],
                    "publishedAt": old_date}]
        for pid, pdate in sorted(by_news.get(r["id"], []),
                                 key=lambda x: x[1]):
            href = f"https://m.weibo.cn/detail/{pid}"
            if any(s["href"] == href for s in sources):
                continue
            if "weibo" in r["link"] and pdate == old_date:
                continue  # the record's own post, already the source
            sources.append({"href": href, "label": WEIBO_LABEL,
                            "publishedAt": pdate})
        sources.sort(key=lambda s: sort_key(s["publishedAt"]))
        published = earliest([s["publishedAt"] for s in sources])
        text = (r["i18n"]["short"][0] + "\n" + r["i18n"]["full"][0])
        period = zh_event_period(text, published)
        stats["news_total"] += 1
        if len(sources) > 1:
            stats["news_multi_source"] += 1
        if published != old_date:
            stats["news_published_corrected"] += 1
            examples["news_corrected"].append(
                (r["id"], old_date, published))
        if period:
            stats["news_event_period"] += 1
            if len(examples["news_period"]) < 5:
                examples["news_period"].append((r["id"], published, period))
        if args.write:
            new = {}
            for k, v in r.items():
                if k == "date":
                    new["publishedAt"] = published
                    new["publishedStatus"] = published_status(sources)
                    new["eventPeriod"] = period
                    new["sources"] = sources
                elif k in ("publishedAt", "publishedStatus", "eventPeriod", "sources"):
                    continue
                else:
                    new[k] = v
            if "publishedAt" not in new:
                new = {"id": r["id"], "publishedAt": published,
                       "publishedStatus": published_status(sources),
                       "eventPeriod": period, "sources": sources,
                       **{k: v for k, v in r.items()
                          if k not in ("id", "date")}}
            new["i18n"]["date"] = localized_date(published)
            dump_json(path, new)
        r["_publishedAt"] = published

    def norm_url(u):
        return re.sub(r"^https?://(www\.)?", "", u).rstrip("/").split("?")[0]
    news_by_link = {norm_url(r["link"]): r for r in news_by_id.values()}

    def source_date(href):
        rec = news_by_link.get(norm_url(href))
        if rec:
            return rec.get("_publishedAt") or rec.get("date")
        m = re.search(r"eva-info\.jp/(\d+)", href)
        if m:
            rec = news_by_id.get(f"eva-{m.group(1)}")
            if rec:
                return rec.get("_publishedAt") or rec.get("date")
        return url_date(href)

    # ---------- collab ----------
    for path in sorted(glob.glob(os.path.join(ROOT, "data/collab/*.json"))):
        r = load_json(path)
        sources = []
        for s in r["sources"]:
            sources.append({"href": s["href"], "label": s["label"].strip(),
                            "publishedAt": s.get("publishedAt")
                            or source_date(s["href"])})
        # Ledger posts that created/updated this card are sources too.
        for pid, pdate in sorted(by_collab.get(r["id"], []),
                                 key=lambda x: x[1]):
            href = f"https://m.weibo.cn/detail/{pid}"
            if any(s["href"] == href for s in sources):
                continue
            undated_weibo = next(
                (s for s in sources
                 if "weibo" in s["href"] and not s["publishedAt"]), None)
            if undated_weibo:
                undated_weibo["publishedAt"] = pdate
            else:
                sources.append({"href": href, "label": WEIBO_LABEL,
                                "publishedAt": pdate})
        published = earliest([s["publishedAt"] for s in sources])
        text = (r["i18n"]["s"][0] + "\n" + r["i18n"]["p"][0])
        period = zh_event_period(text, published) or \
            title_year_period(r["titleFallback"])
        stats["collab_total"] += 1
        stats[f"collab_published_{published_status(sources)}"] += 1
        if period:
            stats["collab_event_period"] += 1
        if not published and len(examples["collab_unconfirmed"]) < 8:
            examples["collab_unconfirmed"].append(
                (r["id"], r["titleFallback"]))
        if args.write:
            r["sources"] = sources
            r["publishedAt"] = published
            r["publishedStatus"] = published_status(sources)
            r["eventPeriod"] = period
            dump_json(path, r)

    # ---------- impact ----------
    html = open(os.path.join(ROOT, "content/pages/impact.ts"),
                encoding="utf-8").read()
    html = html.encode().decode("unicode_escape") \
        if "\\u" in html else html
    # The TS file stores HTML with escaped quotes; unescape simply.
    raw = open(os.path.join(ROOT, "content/pages/impact.ts"),
               encoding="utf-8").read()
    m = re.search(r'const html: string = "(.*)";', raw, re.S)
    page = json.loads('"' + m.group(1) + '"') if m else ""
    cards = re.findall(
        r'data-i18n="im\.([a-z]+\d+)\.t">([^<]*)</span>(.*?)(?='
        r'<div class="card trivia impactcard"|</div></div></div>|$)',
        page, re.S)
    meta = {}
    seen = set()
    for cid, title, rest in cards:
        if cid in seen or cid.startswith("syn"):
            continue  # six impact-chain summaries are not evidence cards
            continue
        seen.add(cid)
        srcs = re.findall(
            r'<a class="offbtn" href="([^"]+)"[^>]*>'
            r'<span data-i18n="im\.src">[^<]*</span> · ([^<]*?)↗</a>', rest)
        sources = [{"href": h, "label": label.strip(),
                    "publishedAt": source_date(h)} for h, label in srcs]
        published = earliest([s["publishedAt"] for s in sources])
        period = title_year_period(title)
        meta[cid] = {"publishedAt": published,
                     "publishedStatus": published_status(sources),
                     "eventPeriod": period,
                     "sources": sources}
        stats["impact_total"] += 1
        stats[f"impact_published_{published_status(sources)}"] += 1
        if period:
            stats["impact_event_period"] += 1
        if not sources:
            stats["impact_no_sources"] += 1
            examples["impact_no_sources"].append((cid, title))
    if args.write:
        dump_json(os.path.join(ROOT, "data/impact-meta.json"),
                  dict(sorted(meta.items())))

    print(json.dumps(dict(stats), ensure_ascii=False, indent=1))
    for k, v in examples.items():
        print(k, v)
    return 0


if __name__ == "__main__":
    sys.exit(main())
