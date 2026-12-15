#!/usr/bin/env python3
"""Generate EVA Archive brand images: A1 logo icons + per-locale OG cards.

Logo lettering follows the approved 2026-12-15 Playfair design
(option2b2-playfair5): Playfair Display Bold, all caps, tight
tracking, mechanically compressed horizontally, V-A kerned closer
(E-V normal spacing). OG card = faint hex background, green >EVA,
red line, ARCHIVE, hazard stripe, 機密 stamp. Icon = approved icon-final-v2: original A1 square, Playfair
lettering one size down from full-bleed, wider hazard stripes,
faint hexagon honeycomb kept, no stamp.

Font licensing: only free/open-license fonts are used — Playfair
Display (vendored in scripts/fonts/ with its license) and Noto
Sans/Serif CJK Bold, both SIL Open Font License 1.1. Playfair
Display's OFL status was verified from the font's own name table
(license ID 13/14) and the google/fonts OFL.txt. No commercial or
proprietary fonts (no actual Helvetica or Matisse).
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "public")
BLACK = (0, 0, 0)
ORANGE = (255, 102, 0)
GREEN = (57, 255, 20)
RED = (230, 0, 18)
WHITE = (255, 255, 255)
GREY = (170, 170, 170)
HELV = os.path.join(ROOT, "scripts/fonts/PlayfairDisplay[wght].ttf")
MINCHO = "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc"
SANS_CJK = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"


def font(path, size):
    return ImageFont.truetype(path, size)


def helv(img, xy, text, size, fill, anchor="la", tracking=-1, compress=0.80,
         font_path=HELV):
    """Helvetica-style caps: tight tracking, horizontal compression."""
    if font_path == HELV:
        text = text.upper()
    f = font(font_path, size)
    if font_path == HELV:
        try:
            f.set_variation_by_axes([700])
        except Exception:
            pass
    tmp = Image.new("RGBA", (2400, size * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    x = 10
    prev = ""
    for c in text:
        if prev == "V" and c == "A" and size > 200:
            x -= int(size * 0.128)  # approved V-A kern, E-V normal
        d.text((x, 10), c, font=f, fill=fill + (255,))
        x += d.textlength(c, font=f) + tracking
        prev = c
    bbox = tmp.getbbox()
    tmp = tmp.crop(bbox)
    tmp = tmp.resize((max(1, int(tmp.width * compress)), tmp.height),
                     Image.LANCZOS)
    px, py = xy
    if anchor == "ra":
        px -= tmp.width
    elif anchor == "ma":
        px -= tmp.width // 2
    img.paste(tmp, (int(px), int(py)), tmp)
    return tmp.width, tmp.height


def hazard(d, y, h, w):
    d.rectangle([0, y, w, y + h], fill=BLACK)
    sw, gap, x = int(h * 1.17), int(h * 0.83), -h
    while x < w:
        d.polygon([(x, y + h), (x + sw, y + h), (x + sw + h, y), (x + h, y)],
                  fill=ORANGE)
        x += sw + gap


def hexpts(cx, cy, r):
    return [(cx + r * math.cos(math.radians(30 + 60 * i)),
             cy + r * math.sin(math.radians(30 + 60 * i))) for i in range(6)]

def _paste_fit(img, text, y, target_w, fill, tracking, stretch_y):
    """Render Playfair caps at a reference size, then scale to an
    exact width (full-bleed icon lettering) with vertical stretch."""
    S = img.width
    f = font(HELV, 1000)
    try:
        f.set_variation_by_axes([700])
    except Exception:
        pass
    tmp = Image.new("RGBA", (S * 3, 2000), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    x, prev = 10, ""
    for c in text.upper():
        if prev == "V" and c == "A":
            x -= int(1000 * 0.128)  # approved V-A kern, E-V normal
        d.text((x, 10), c, font=f, fill=fill + (255,))
        x += d.textlength(c, font=f) + tracking
        prev = c
    tmp = tmp.crop(tmp.getbbox())
    tmp = tmp.resize((max(1, int(tmp.width * 0.80)), tmp.height),
                     Image.LANCZOS)
    h = int(tmp.height * target_w / tmp.width * stretch_y)
    tmp = tmp.resize((target_w, h), Image.LANCZOS)
    img.paste(tmp, ((S - target_w) // 2, y), tmp)
    return h


def make_logo(size=1024, maskable=False):
    """Approved icon-final-v2 (2026-12-15): original A1 square,
    Playfair Display Bold lettering one size down from full-bleed
    (>EVA 1760/2048 width, ARCHIVE 1680/2048), wider hazard
    stripes (150/2048), faint hexagon honeycomb stronger to
    the right (kept from the OG design), no 機密 stamp."""
    S = 2048
    img = Image.new("RGB", (S, S), BLACK)
    d = ImageDraw.Draw(img)
    for yy in range(0, S, 8):
        d.line([(0, yy), (S, yy)], fill=(10, 14, 10))
    ov = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    r = 170
    dx, dy = r * 1.74, r * 1.5
    for row in range(-1, 12):
        for col in range(-1, 10):
            cx = col * dx + (dx / 2 if row % 2 else 0)
            cy = row * dy
            a = int(14 + 40 * max(0.0, (cx - S * 0.5) / (S * 0.5)) ** 1.5) \
                if cx > S * 0.5 else 14
            od.polygon(hexpts(cx, cy, r), outline=(255, 102, 0, a), width=7)
    img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
    d = ImageDraw.Draw(img)
    h1 = _paste_fit(img, ">EVA", 240, 1760, GREEN, tracking=-16,
                    stretch_y=1.24)
    line_y = 240 + h1 + 75
    d.rectangle([170, line_y, S - 170, line_y + 58], fill=RED)
    _paste_fit(img, "Archive", line_y + 125, 1680, WHITE, tracking=-8,
               stretch_y=1.38)
    hazard(d, 0, 150, S)
    hazard(d, S - 150, 150, S)
    if maskable:
        # Keep the full-bleed artwork inside the maskable safe zone.
        inner = img.resize((int(S * 0.82), int(S * 0.82)), Image.LANCZOS)
        canvas = Image.new("RGB", (S, S), BLACK)
        canvas.paste(inner, ((S - inner.width) // 2,
                             (S - inner.height) // 2))
        img = canvas
    return img.resize((size, size), Image.LANCZOS)


# lang -> (top line, unofficial label, font for top line)
OG_TEXT = {
    "en": ("Evangelion Information Archive", "Unofficial", HELV),
    "zh-Hant": ("EVA 資訊站", "非官方", SANS_CJK),
    "yue": ("EVA 資訊站", "非官方", SANS_CJK),
    "zh-Hans": ("EVA 资讯站", "非官方", SANS_CJK),
    "ja": ("エヴァ情報サイト", "非公式", SANS_CJK),
    "ko": ("EVA 정보 사이트", "비공식", SANS_CJK),
    "es": ("Archivo de información de Evangelion", "No oficial", HELV),
    "fr": ("Archives d'informations Evangelion", "Non officiel", HELV),
}


def make_og(lang):
    W, H = 1200, 630
    top, unofficial, top_font = OG_TEXT[lang]
    img = Image.new("RGB", (W, H), BLACK)
    d = ImageDraw.Draw(img)
    for yy in range(0, H, 4):
        d.line([(0, yy), (W, yy)], fill=(10, 14, 10))
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    r = 52
    dx, dy = r * 1.74, r * 1.5
    for row in range(-1, 11):
        for col in range(-1, 16):
            cx = col * dx + (dx / 2 if row % 2 else 0)
            cy = row * dy
            a = int(10 + 30 * max(0.0, (cx - 760) / 440) ** 1.5) if cx > 760 else 10
            od.polygon(hexpts(cx, cy, r), outline=(255, 102, 0, a), width=2)
    img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
    d = ImageDraw.Draw(img)
    helv(img, (92, 74), top, 34, (120, 170, 120), tracking=0,
         font_path=top_font, compress=0.80 if top_font == HELV else 1.0)
    helv(img, (92, 118), ">EVA", 250, GREEN, tracking=-4)
    d.rectangle([92, 392, 760, 408], fill=RED)
    helv(img, (92, 432), "Archive", 96, WHITE, tracking=-2)
    helv(img, (1090, 462), "eva.huanxiang.io", 30, ORANGE, anchor="ra",
         tracking=0)
    helv(img, (1090, 506), unofficial, 27, GREY, anchor="ra", tracking=2,
         font_path=top_font, compress=0.80 if top_font == HELV else 1.0)
    hazard(d, H - 36, 36, W)
    # 機密 stamp
    SW, SH = 196, 92
    stamp = Image.new("RGBA", (SW + 24, SH + 24), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stamp)
    ink = (220, 10, 24, 235)
    sd.rectangle([12, 12, 12 + SW, 12 + SH], outline=ink, width=5)
    sd.rectangle([20, 20, 12 + SW - 8, 12 + SH - 8], outline=ink, width=2)
    f = font(MINCHO, 56)
    sd.text((12 + SW / 2 - 34, 12 + SH / 2), "機", font=f, fill=ink,
            anchor="mm")
    sd.text((12 + SW / 2 + 34, 12 + SH / 2), "密", font=f, fill=ink,
            anchor="mm")
    random.seed(7)
    px = stamp.load()
    for _ in range(260):
        x = random.randrange(stamp.width)
        y = random.randrange(stamp.height)
        if px[x, y][3] > 0:
            px[x, y] = (0, 0, 0, 0)
    stamp = stamp.rotate(3, expand=True, resample=Image.BICUBIC)
    img.paste(stamp, (W - 64 - stamp.width, 34), stamp)
    return img


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print(path, img.size)


def main():
    logo = make_logo(1024)
    save(logo.resize((512, 512), Image.LANCZOS),
         os.path.join(PUB, "assets/images/logo.png"))
    save(logo.resize((96, 96), Image.LANCZOS),
         os.path.join(PUB, "assets/images/logo-96.png"))
    save(logo.resize((512, 512), Image.LANCZOS),
         os.path.join(PUB, "icon-512.png"))
    save(logo.resize((192, 192), Image.LANCZOS),
         os.path.join(PUB, "icon-192.png"))
    save(logo.resize((180, 180), Image.LANCZOS),
         os.path.join(PUB, "apple-touch-icon.png"))
    save(logo.resize((32, 32), Image.LANCZOS),
         os.path.join(PUB, "favicon-32.png"))
    save(logo.resize((16, 16), Image.LANCZOS),
         os.path.join(PUB, "favicon-16.png"))
    logo.resize((64, 64), Image.LANCZOS).save(
        os.path.join(PUB, "favicon.ico"),
        sizes=[(16, 16), (32, 32), (48, 48)])
    print(os.path.join(PUB, "favicon.ico"))
    maskable = make_logo(1024, maskable=True)
    save(maskable.resize((512, 512), Image.LANCZOS),
         os.path.join(PUB, "icon-maskable-512.png"))
    for lang in OG_TEXT:
        save(make_og(lang), os.path.join(PUB, f"assets/images/og-{lang}.png"))


if __name__ == "__main__":
    main()
