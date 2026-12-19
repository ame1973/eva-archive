#!/usr/bin/env python3
"""Regenerate the Shippori Mincho B1 webfont subsets from the site charset.

The site text is set in Abril Fatface (Latin) + Shippori Mincho B1
ExtraBold (CJK/kana). Google Fonts slices Shippori by Japanese usage
frequency across its full 15k+ glyph set, so a Traditional Chinese
list page used to download ~97 subset files (4.5 MB) for ~700 distinct
characters. This script instead slices only the characters the site
actually renders, ranked by site frequency: the 1,024 most frequent
characters in 512-char files, the rest in 64-char files. Same glyphs,
same appearance; a zh-Hant collab page drops to ~32 files / ~1.1 MB.

Charset: every character occurring in data/, content/, lib/, src/,
app/ and components/ text files, intersected with the font's cmap and
minus the characters Abril Fatface already serves (its unicode-range
wins earlier in the font stack). Characters the font does not contain
keep falling back to system fonts, exactly as before.

The full ExtraBold source is downloaded from the google/fonts
repository at a pinned commit and verified by SHA-256, so future
characters can always be added. Subsets, src/styles/fonts.css (the
Shippori section) and scripts/fonts/shippori-charset.json (the
committed charset manifest) are regenerated together.

Usage:
  python3 scripts/generate-font-subsets.py           # regenerate
  python3 scripts/generate-font-subsets.py --check   # compare only

--check exits 0 when the site charset still matches the manifest and
2 when it changed (new characters would fall back to system fonts
until regeneration). CI runs --check and regenerates in the build
when it reports a change, so a content batch is never blocked; the
regenerated files should still be committed afterwards.

Requires fonttools + brotli (pip install fonttools brotli).
"""

import argparse
import collections
import hashlib
import json
import os
import re
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_URL = (
    "https://raw.githubusercontent.com/google/fonts/"
    "01fe2d31ea04a7d2d294f0698c16544b63bbc87d/"
    "ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf"
)
FONT_SHA256 = "bee99a242f32128e8d6a4acff2b3f1742cd42ea90748758e6e10456871887e76"
CACHE_DIR = os.environ.get(
    "EVA_FONT_CACHE", os.path.join(ROOT, ".cache", "fonts")
)
MANIFEST = os.path.join(ROOT, "scripts", "fonts", "shippori-charset.json")
FONTS_CSS = os.path.join(ROOT, "src", "styles", "fonts.css")
OUT_DIR = os.path.join(ROOT, "public", "assets", "fonts", "shippori")
SCAN_DIRS = ("data", "content", "lib", "src", "app", "components")
SCAN_EXTS = {
    ".json", ".ts", ".tsx", ".astro", ".js", ".mjs",
    ".css", ".html", ".md", ".txt", ".xml",
}
HEADER = """/* Abril Fatface + Shippori Mincho B1 ExtraBold (SIL OFL 1.1,
   self-hosted unicode-range subsets). Latin: Abril Fatface (Google
   Fonts slices); CJK/kana: Shippori Mincho B1 weight 800, sliced by
   site-charset frequency — regenerate with
   scripts/generate-font-subsets.py, do not edit by hand.
   Declared weight range 400-900 so the single heavy faces serve
   every weight without faux-bold synthesis. */
"""


def abril_ranges():
    """Codepoints Abril Fatface serves (parsed from fonts.css)."""
    css = open(FONTS_CSS, encoding="utf-8").read()
    cps = set()
    for m in re.finditer(
        r'font-family:"Abril Fatface";src:url\([^)]+\)[^}]*'
        r"unicode-range:([^}]+)\}",
        css,
    ):
        for part in m.group(1).split(","):
            part = part.strip().replace("U+", "")
            if "-" in part:
                a, b = part.split("-")
                cps.update(range(int(a, 16), int(b, 16) + 1))
            elif part:
                cps.add(int(part, 16))
    return cps


def site_frequency():
    """Character frequency across everything the site renders."""
    freq = collections.Counter()
    for base in SCAN_DIRS:
        for dirpath, dirs, files in os.walk(os.path.join(ROOT, base)):
            dirs[:] = [d for d in dirs if d != "node_modules"]
            for name in files:
                if os.path.splitext(name)[1].lower() not in SCAN_EXTS:
                    continue
                path = os.path.join(dirpath, name)
                if os.path.abspath(path) == os.path.abspath(FONTS_CSS):
                    continue
                try:
                    with open(path, encoding="utf-8") as fh:
                        freq.update(fh.read())
                except (OSError, UnicodeDecodeError):
                    continue
    return freq


def charset(freq, cmap, abril):
    """Site characters Shippori must serve, ranked by frequency."""
    chars = [
        ch for ch in freq
        if ord(ch) in cmap and ord(ch) not in abril
    ]
    # Deterministic: frequency desc, codepoint asc as tie-break.
    chars.sort(key=lambda ch: (-freq[ch], ord(ch)))
    return chars


def charset_hash(chars):
    payload = "".join(sorted(chars)).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def download_font():
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, "ShipporiMinchoB1-ExtraBold.ttf")
    if os.path.exists(path):
        digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
        if digest == FONT_SHA256:
            return path
    print(f"downloading full font source: {FONT_URL}")
    with urllib.request.urlopen(FONT_URL) as resp:
        data = resp.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != FONT_SHA256:
        sys.exit(f"font source checksum mismatch: {digest}")
    with open(path, "wb") as fh:
        fh.write(data)
    return path


def load_cmap(font_path):
    from fontTools.ttLib import TTFont

    return set(TTFont(font_path).getBestCmap())


def _subset_chunk(job):
    font_path, codepoints, out_path = job[:3]
    flavor = job[3] if len(job) > 3 else 'woff2'
    from fontTools import subset

    opts = subset.Options(flavor="woff2")
    opts.layout_features = ["*"]
    font = subset.load_font(font_path, opts)
    subsetter = subset.Subsetter(options=opts)
    subsetter.populate(unicodes=codepoints)
    subsetter.subset(font)
    # Options(flavor=...) alone does not compress on save in some
    # fontTools versions; set the flavour explicitly.
    font.flavor = flavor
    font.save(out_path)
    return out_path, os.path.getsize(out_path)


def chunks(ranked):
    """Frequency tiers: top 1,024 in 512-char files, rest 64-char."""
    groups = [ranked[i:i + 512] for i in range(0, 1024, 512)]
    groups += [ranked[i:i + 64] for i in range(1024, len(ranked), 64)]
    return [g for g in groups if g]


def unicode_range(chars):
    cps = sorted(ord(ch) for ch in chars)
    parts = []
    start = prev = cps[0]
    for cp in cps[1:]:
        if cp == prev + 1:
            prev = cp
            continue
        parts.append((start, prev))
        start = prev = cp
    parts.append((start, prev))
    return ", ".join(
        f"U+{a:x}" if a == b else f"U+{a:x}-{b:x}" for a, b in parts
    )


def abril_faces():
    css = open(FONTS_CSS, encoding="utf-8").read()
    return re.findall(
        r'@font-face\{font-family:"Abril Fatface"[^}]+\}', css
    )


def cmap_ranges(cmap):
    ranges = []
    for cp in sorted(cmap):
        if ranges and cp == ranges[-1][1] + 1:
            ranges[-1][1] = cp
        else:
            ranges.append([cp, cp])
    return ranges


def generate(ranked, font_path, cmap):
    groups = chunks(ranked)
    os.makedirs(OUT_DIR, exist_ok=True)
    # First cut the full font down to the site charset once; chunking
    # from the small font is far faster than from the 15 MB source.
    site_font = os.path.join(CACHE_DIR, "shippori-site-charset.ttf")
    # Uncompressed intermediate: brotli on the whole charset is the
    # slow step and the file is only fed back into the chunker.
    _subset_chunk(
        (font_path, [ord(ch) for ch in ranked], site_font, None)
    )
    jobs = []
    tmp_paths = []
    for i, group in enumerate(groups):
        tmp = os.path.join(CACHE_DIR, f"chunk-{i}.woff2")
        tmp_paths.append(tmp)
        jobs.append((site_font, [ord(ch) for ch in group], tmp))
    workers = min(8, os.cpu_count() or 1)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(_subset_chunk, jobs))

    # Content-hashed filenames: the service worker caches fonts
    # cache-first, so a changed slice must get a new URL.
    faces = []
    keep = set()
    total = 0
    for i, (group, (tmp, size)) in enumerate(zip(groups, results)):
        digest = hashlib.sha256(open(tmp, "rb").read()).hexdigest()[:8]
        name = f"shippori-{i}-{digest}.woff2"
        keep.add(name)
        os.replace(tmp, os.path.join(OUT_DIR, name))
        total += size
        faces.append(
            '@font-face{font-family:"Shippori Mincho B1";'
            f"src:url(/assets/fonts/shippori/{name}) "
            'format("woff2");font-weight:400 900;font-style:normal;'
            f"font-display:swap;unicode-range:{unicode_range(group)}}}"
        )
    for name in os.listdir(OUT_DIR):
        if name.endswith(".woff2") and name not in keep:
            os.remove(os.path.join(OUT_DIR, name))

    # Read the Abril faces before truncating fonts.css for writing.
    preserved = abril_faces()
    if len(preserved) != 2:
        sys.exit(f"expected 2 Abril @font-face rules, found {len(preserved)}")
    with open(FONTS_CSS, "w", encoding="utf-8") as fh:
        fh.write(HEADER + "\n".join(preserved + faces) + "\n")

    manifest = {
        "font": "Shippori Mincho B1 ExtraBold",
        "source": FONT_URL,
        "sourceSha256": FONT_SHA256,
        "charsetSha256": charset_hash(ranked),
        "characters": "".join(sorted(ranked)),
        "count": len(ranked),
        "files": len(groups),
        # Full cmap as ranges so --check needs no font download.
        "cmapRanges": cmap_ranges(cmap),
    }
    with open(MANIFEST, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(
        f"generated {len(groups)} subsets, {total / 1e6:.2f} MB, "
        f"charset {len(ranked)} chars"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="only compare the site charset with the manifest",
    )
    args = parser.parse_args()

    freq = site_frequency()
    manifest_cmap = None
    if args.check:
        try:
            manifest = json.load(open(MANIFEST, encoding="utf-8"))
            manifest_cmap = {
                cp
                for a, b in manifest["cmapRanges"]
                for cp in range(a, b + 1)
            }
        except (OSError, KeyError, json.JSONDecodeError):
            manifest_cmap = None
    if manifest_cmap is not None:
        ranked = charset(freq, manifest_cmap, abril_ranges())
    else:
        font_path = download_font()
        cmap = load_cmap(font_path)
        ranked = charset(freq, cmap, abril_ranges())

    if args.check:
        try:
            manifest = json.load(open(MANIFEST, encoding="utf-8"))
            committed = set(manifest["characters"])
        except (OSError, KeyError, json.JSONDecodeError):
            committed = set()
        current = set(ranked)
        if current == committed:
            print(f"font charset unchanged ({len(current)} chars)")
            return 0
        added = sorted(current - committed)
        removed = sorted(committed - current)
        print(
            f"font charset changed: +{len(added)} "
            f"({''.join(added[:20])}) -{len(removed)}; "
            "run scripts/generate-font-subsets.py and commit the result"
        )
        return 2

    generate(ranked, font_path, cmap)
    return 0


if __name__ == "__main__":
    sys.exit(main())
