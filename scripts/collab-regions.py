#!/usr/bin/env python3
"""Apply region tags/filter data to content/pages/collab.ts.

Region = where the collaboration was held / sold (same codes and
8-language labels as latest news: jp cn hk tw kr sg global).
Mapping lives in data/collab-regions.json; cards missing from the
mapping default to jp and are reported. Idempotent: re-running
replaces the region filter row, data-region attributes and region
tag lines. Detail pages reuse the card HTML, so they show the
region tags too.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGKEY = {'jp':'nw.rJp','cn':'nw.rCn','hk':'nw.rHk','tw':'nw.rTw',
          'kr':'nw.rKr','sg':'nw.rSg','global':'nw.rGlobal'}
ORDER = ['jp','cn','hk','tw','kr','sg','global']

mapping = json.loads((ROOT/'data/collab-regions.json').read_text())
src = (ROOT/'content/pages/collab.ts').read_text()
m = re.search(r'const html: string = "(.*)";\nexport', src, re.S)
html = json.loads('"' + m.group(1) + '"')

# 1) region filter row (replace existing or insert after category seg)
buttons = ''.join(
    f'<button role="tab" data-collabregion="{r}" aria-selected="{"true" if r=="all" else "false"}">'
    f'<span data-i18n="{"nw.rAll" if r=="all" else REGKEY[r]}"></span></button>'
    for r in ['all'] + ORDER)
row = (f'<div class="seg seg-region" role="tablist" aria-label="Filter by region" '
       f'data-i18n-aria="nw.regionLabel">{buttons}</div>')
html = re.sub(r'<div class="seg seg-region"[^>]*>.*?</div>', '', html, count=1)
anchor = '</div><div class="subpanel active" id="co-brands">'
assert anchor in html
html = html.replace(anchor, '</div>' + row + '<div class="subpanel active" id="co-brands">', 1)

# 2) per-card data-region + tag line
seen, missing = [], []
def fix_card(cm):
    card = cm.group(0)
    km = re.search(r'data-i18n="im\.([a-z]+\d+)\.t"', card)
    if not km:
        return card
    cid = km.group(1)
    seen.append(cid)
    regions = mapping.get(cid)
    if not regions:
        missing.append(cid); regions = ['jp']
    regions = [r for r in ORDER if r in regions]
    # strip previous region artefacts
    card = re.sub(r'\sdata-region="[^"]*"', '', card)
    card = re.sub(r'<p class="regionline">.*?</p>', '', card)
    card = card.replace('collabcard" data-search=',
                        f'collabcard" data-region="{" ".join(regions)}" data-search=', 1)
    tags = ''.join(f'<span class="regiontag"><span data-i18n="{REGKEY[r]}"></span></span>'
                   for r in regions)
    line = f'<p class="regionline">{tags}</p>'
    # insert before orgline (fallback: before shortdesc)
    if '<p class="orgline">' in card:
        card = card.replace('<p class="orgline">', line + '<p class="orgline">', 1)
    else:
        card = card.replace('<p class="shortdesc">', line + '<p class="shortdesc">', 1)
    return card

# cards are sibling divs; split on card openings, keeping delimiters
parts = re.split(r'(?=<div class="card trivia impactcard collabcard")', html)
html = ''.join(fix_card(type('M', (), {'group': lambda s, i=0, p=p: p})())
               if p.startswith('<div class="card trivia impactcard collabcard"') else p
               for p in parts)

out = src[:m.start(1)] + json.dumps(html, ensure_ascii=False)[1:-1] + src[m.end(1):]
(ROOT/'content/pages/collab.ts').write_text(out)
from collections import Counter
cnt = Counter(r for cid in seen for r in mapping.get(cid, ['jp']))
print(f'cards={len(seen)} regions={dict(cnt)} missing={missing}')
