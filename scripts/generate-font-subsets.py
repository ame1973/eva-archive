#!/usr/bin/env python3
"""Regenerate the self-hosted webfont subsets from the site charset.

The site text is set in Abril Fatface (Latin) + Shippori Mincho B1
ExtraBold (CJK/kana), with Noto Serif SC serving the characters
Shippori does not contain (Simplified-only forms) and Noto Serif KR
serving Hangul. Google Fonts slices these families by regional usage
frequency across their full glyph sets, so a Traditional Chinese list
page used to download ~97 Shippori subset files (4.5 MB) for ~700
distinct characters, plus a large Google Fonts stylesheet per
language. This script instead slices only the characters the site
actually renders, ranked by site frequency: the 1,024 most frequent
characters in 512-char files, the rest in 64-char files. Same glyphs,
same appearance; a zh-Hant collab page drops to ~32 files / ~1.1 MB,
and no page loads anything from Google Fonts.

Charset per family: every character occurring in data/, content/,
lib/ and src/ text files, intersected with the family's cmap, minus
the characters an earlier family in the font stack already serves
(Abril Fatface for all three; Shippori additionally for the two Noto
families, matching the CSS stack order). Characters no family
contains keep falling back to system fonts, exactly as before.

Noto Serif SC/KR ship as variable fonts; the 700 and 900 instances
(the weights the Google Fonts stylesheet used to declare, and the
weights the CSS renders) are instantiated before slicing, so weight
matching behaves exactly as it did with the hosted stylesheet.

The full sources are downloaded from the google/fonts repository at
pinned commits and verified by SHA-256, so future characters can
always be added. Subsets, src/styles/fonts.css and the
scripts/fonts/*-charset.json manifests are regenerated together.

Usage:
  python3 scripts/generate-font-subsets.py           # regenerate
  python3 scripts/generate-font-subsets.py --check   # compare only

--check exits 0 when the site charset still matches every manifest
and 2 when it changed (new characters would fall back to system
fonts until regeneration). CI runs --check and regenerates in the
build when it reports a change, so a content batch is never blocked;
the regenerated files should still be committed afterwards.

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

# Windows consoles may not be able to encode the changed glyphs.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(errors="backslashreplace")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE_DIR = os.environ.get(
    "EVA_FONT_CACHE", os.path.join(ROOT, ".cache", "fonts")
)
FONTS_CSS = os.path.join(ROOT, "src", "styles", "fonts.css")
SCAN_DIRS = ("data", "content", "lib", "src")
SCAN_EXTS = {
    ".json", ".ts", ".tsx", ".astro", ".js", ".mjs",
    ".css", ".html", ".md", ".txt", ".xml",
}
HEADER = """/* Abril Fatface + Shippori Mincho B1 ExtraBold + Noto Serif SC/KR
   (SIL OFL 1.1, self-hosted unicode-range subsets). Latin: Abril
   Fatface; CJK/kana: Shippori Mincho B1 weight 800; Simplified-only
   characters: Noto Serif SC 700/900; Hangul: Noto Serif KR 700/900.
   All sliced by site-charset frequency — regenerate with
   scripts/generate-font-subsets.py, do not edit by hand.
   Shippori is declared weight range 400-900 so the single heavy
   face serves every weight without faux-bold synthesis. */
"""

# Stack order matters: each family's charset excludes the characters
# the families before it in its CSS stack already serve. Shippori
# precedes both Noto families; SC and KR never share a stack, so
# neither excludes the other.
FAMILIES = [
    {
        "key": "shippori",
        "family": "Shippori Mincho B1",
        "label": "Shippori Mincho B1 ExtraBold",
        "url": (
            "https://raw.githubusercontent.com/google/fonts/"
            "01fe2d31ea04a7d2d294f0698c16544b63bbc87d/"
            "ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf"
        ),
        "sha256": "bee99a242f32128e8d6a4acff2b3f1742cd42ea90748758e6e10456871887e76",
        "cache": "ShipporiMinchoB1-ExtraBold.ttf",
        # Static source; declared 400-900 (see HEADER).
        "weights": [None],
        "declared": "400 900",
    },
    {
        "key": "notoserifsc",
        "family": "Noto Serif SC",
        "label": "Noto Serif SC",
        "url": (
            "https://raw.githubusercontent.com/google/fonts/"
            "ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/"
            "ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf"
        ),
        "sha256": "050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9",
        "cache": "NotoSerifSC-wght.ttf",
        "weights": [700, 900],
        "exclude_prior": ["shippori"],
    },
    {
        "key": "notoserifkr",
        "family": "Noto Serif KR",
        "label": "Noto Serif KR",
        "url": (
            "https://raw.githubusercontent.com/google/fonts/"
            "ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/"
            "ofl/notoserifkr/NotoSerifKR%5Bwght%5D.ttf"
        ),
        "sha256": "11f8d5de6f1b79195efba3828aaa2ec95c1178f5ae976fb23c8d53250a9938f3",
        "cache": "NotoSerifKR-wght.ttf",
        "weights": [700, 900],
        "exclude_prior": ["shippori"],
    },
]


def manifest_path(fam):
    return os.path.join(
        ROOT, "scripts", "fonts", f"{fam['key']}-charset.json"
    )


def out_dir(fam):
    return os.path.join(ROOT, "public", "assets", "fonts", fam["key"])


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


def charset(freq, cmap, exclude):
    """Site characters this family must serve, ranked by frequency."""
    chars = [
        ch for ch in freq
        if ord(ch) in cmap and ord(ch) not in exclude
    ]
    # Deterministic: frequency desc, codepoint asc as tie-break.
    chars.sort(key=lambda ch: (-freq[ch], ord(ch)))
    return chars


def charset_hash(chars):
    payload = "".join(sorted(chars)).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def download_font(fam):
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, fam["cache"])
    if os.path.exists(path):
        digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
        if digest == fam["sha256"]:
            return path
    print(f"downloading full font source: {fam['url']}")
    with urllib.request.urlopen(fam["url"]) as resp:
        data = resp.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != fam["sha256"]:
        sys.exit(f"font source checksum mismatch: {digest}")
    with open(path, "wb") as fh:
        fh.write(data)
    return path


def load_cmap(font_path):
    from fontTools.ttLib import TTFont

    return set(TTFont(font_path).getBestCmap())


def manifest_cmap(fam):
    """Cmap from the committed manifest, so --check needs no download."""
    try:
        manifest = json.load(open(manifest_path(fam), encoding="utf-8"))
        return {
            cp
            for a, b in manifest["cmapRanges"]
            for cp in range(a, b + 1)
        }
    except (OSError, KeyError, json.JSONDecodeError):
        return None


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


def static_source(fam, weight):
    """Path to a static font for this weight (instantiating if variable)."""
    source = download_font(fam)
    if weight is None:
        return source
    path = os.path.join(
        CACHE_DIR, f"{fam['key']}-{weight}.ttf"
    )
    if not os.path.exists(path):
        from fontTools.ttLib import TTFont
        from fontTools.varLib.instancer import instantiateVariableFont

        font = TTFont(source)
        instantiateVariableFont(font, {"wght": weight}, inplace=True)
        font.save(path)
    return path


def generate_family(fam, ranked, cmap):
    """Slice one family; returns its @font-face rules."""
    groups = chunks(ranked)
    directory = out_dir(fam)
    os.makedirs(directory, exist_ok=True)
    faces = []
    keep = set()
    total = 0
    for weight in fam["weights"]:
        source = static_source(fam, weight)
        # First cut the full font down to the site charset once;
        # chunking from the small font is far faster than from the
        # multi-MB source. Uncompressed intermediate: brotli on the
        # whole charset is the slow step and the file is only fed
        # back into the chunker.
        tag = fam["key"] if weight is None else f"{fam['key']}-{weight}"
        site_font = os.path.join(CACHE_DIR, f"{tag}-site-charset.ttf")
        _subset_chunk(
            (source, [ord(ch) for ch in ranked], site_font, None)
        )
        jobs = []
        tmp_paths = []
        for i, group in enumerate(groups):
            tmp = os.path.join(CACHE_DIR, f"{tag}-chunk-{i}.woff2")
            tmp_paths.append(tmp)
            jobs.append((site_font, [ord(ch) for ch in group], tmp))
        workers = min(8, os.cpu_count() or 1)
        with ProcessPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(_subset_chunk, jobs))

        # Content-hashed filenames: the service worker caches fonts
        # cache-first, so a changed slice must get a new URL.
        declared = fam.get("declared", str(weight))
        for i, (group, (tmp, size)) in enumerate(zip(groups, results)):
            digest = hashlib.sha256(
                open(tmp, "rb").read()
            ).hexdigest()[:8]
            name = f"{tag}-{i}-{digest}.woff2"
            keep.add(name)
            os.replace(tmp, os.path.join(directory, name))
            total += size
            faces.append(
                f'@font-face{{font-family:"{fam["family"]}";'
                f"src:url(/assets/fonts/{fam['key']}/{name}) "
                'format("woff2");'
                f"font-weight:{declared};font-style:normal;"
                f"font-display:swap;unicode-range:{unicode_range(group)}}}"
            )
    for name in os.listdir(directory):
        if name.endswith(".woff2") and name not in keep:
            os.remove(os.path.join(directory, name))

    manifest = {
        "font": fam["label"],
        "source": fam["url"],
        "sourceSha256": fam["sha256"],
        "charsetSha256": charset_hash(ranked),
        "characters": "".join(sorted(ranked)),
        "count": len(ranked),
        "files": len(faces),
        # Full cmap as ranges so --check needs no font download.
        "cmapRanges": cmap_ranges(cmap),
    }
    if fam["weights"] != [None]:
        manifest["weights"] = fam["weights"]
    with open(manifest_path(fam), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(
        f"{fam['key']}: generated {len(faces)} subsets, "
        f"{total / 1e6:.2f} MB, charset {len(ranked)} chars"
    )
    return faces


def ranked_charsets(freq, cmaps):
    """Ranked charset per family, honouring stack-order exclusion."""
    abril = abril_ranges()
    ranked = {}
    for fam in FAMILIES:
        exclude = set(abril)
        for prior in fam.get("exclude_prior", []):
            exclude |= cmaps[prior]
        ranked[fam["key"]] = charset(freq, cmaps[fam["key"]], exclude)
    return ranked


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="only compare the site charset with the manifests",
    )
    args = parser.parse_args()

    freq = site_frequency()
    cmaps = {}
    for fam in FAMILIES:
        cmap = manifest_cmap(fam) if args.check else None
        if cmap is None:
            cmap = load_cmap(download_font(fam))
        cmaps[fam["key"]] = cmap
    ranked = ranked_charsets(freq, cmaps)

    if args.check:
        changed = False
        for fam in FAMILIES:
            try:
                manifest = json.load(
                    open(manifest_path(fam), encoding="utf-8")
                )
                committed = set(manifest["characters"])
            except (OSError, KeyError, json.JSONDecodeError):
                committed = set()
            current = set(ranked[fam["key"]])
            if current == committed:
                print(
                    f"{fam['key']} font charset unchanged "
                    f"({len(current)} chars)"
                )
                continue
            changed = True
            added = sorted(current - committed)
            removed = sorted(committed - current)
            print(
                f"{fam['key']} font charset changed: +{len(added)} "
                f"({''.join(added[:20])}) -{len(removed)}; "
                "run scripts/generate-font-subsets.py and commit "
                "the result"
            )
        return 2 if changed else 0

    # Read the Abril faces before truncating fonts.css for writing.
    preserved = abril_faces()
    if len(preserved) != 2:
        sys.exit(f"expected 2 Abril @font-face rules, found {len(preserved)}")
    faces = []
    for fam in FAMILIES:
        faces += generate_family(
            fam, ranked[fam["key"]], cmaps[fam["key"]]
        )
    with open(FONTS_CSS, "w", encoding="utf-8") as fh:
        fh.write(HEADER + "\n".join(preserved + faces) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
