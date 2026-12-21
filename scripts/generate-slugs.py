#!/usr/bin/env python3
"""Generate SEO slugs for every detail page from its English title.

Output: data/slugs.json  {section: {internal-id: slug}}
Slugs are descriptive English keywords, lowercase, hyphenated,
unique within their section. Internal ids stay unchanged (data,
i18n keys, bookmarks); only URLs use slugs. Re-run after adding
items; existing slugs are preserved so URLs never churn.
Entries for records that no longer exist (merged/deleted) are
kept too: their slug URLs were once live, and dropping the
registry entry would silently lose that history. Run this
before validate whenever records are added — validate fails
on any detail record without a slug entry.
"""
import glob
import json
import re
import unicodedata

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load(path):
    with open(f'{ROOT}/{path}', encoding='utf-8') as f:
        return json.load(f)


def content_ids(page, pattern):
    text = open(f'{ROOT}/content/pages/{page}.ts', encoding='utf-8').read()
    seen, out = set(), []
    for m in re.finditer(pattern, text):
        if m.group(1) not in seen:
            seen.add(m.group(1))
            out.append(m.group(1))
    return out


def slugify(title):
    s = unicodedata.normalize('NFKD', title)
    s = s.encode('ascii', 'ignore').decode()
    s = s.replace('&', ' and ').replace("'", '').replace('’', '')
    s = re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()
    s = re.sub(r'-+', '-', s)
    if len(s) > 80:
        s = s[:80].rsplit('-', 1)[0]
    return s or 'evangelion'


def main():
    dicts = {}
    for path in glob.glob(f'{ROOT}/data/i18n/*.json'):
        dicts.update(json.load(open(path, encoding='utf-8')))

    def en(key):
        v = dicts.get(key) or []
        return v[3] if len(v) > 3 and v[3] else key

    items = {'news': {}, 'codex': {}, 'impact': {}, 'collab': {},
             'scenes': {}, 'people': {}, 'games': {}, 'music': {}}
    music = load('data/music.json')
    for item in music['albums'] + music['singles'] + music['songs']:
        items['music'][item['id']] = item['id']
    for path in sorted(glob.glob(f'{ROOT}/data/news/*.json')):
        r = json.load(open(path, encoding='utf-8'))
        items['news'][r['id']] = r['i18n']['t'][3]
    for view in ('codex', 'glossary'):
        for i in content_ids(view, r'id=\\"cx-([^\\"]+)\\"'):
            items['codex'][i] = en(f'cx.{i}.name')
    for i in content_ids('impact', r'data-i18n=\\"im\.([a-z]+\d+)\.t\\"'):
        items['impact'][i] = en(f'im.{i}.t')
    for path in sorted(glob.glob(f'{ROOT}/data/collab/*.json')):
        r = json.load(open(path, encoding='utf-8'))
        items['collab'][r['id']] = r['i18n']['t'][3]
    for i in content_ids('scenes', r'data-i18n=\\"(sc\d+)\.src\\"'):
        items['scenes'][i] = en(f'{i}.src')
    for i in content_ids('games', r'data-game-id=\\"([^\\"]+)\\"'):
        items['games'][i] = i
    for i in content_ids('people', r'id=\\"p-([a-z]+)\\"'):
        items['people'][i] = en(f'pp.{i}.name')

    try:
        existing = load('data/slugs.json')
    except FileNotFoundError:
        existing = {}

    out = {}
    for section, titles in items.items():
        used, slugs = set(), {}
        # Reserve slugs of merged/deleted records first so a new
        # record can never reuse a once-live slug URL.
        for i, slug in existing.get(section, {}).items():
            if i not in titles:
                slugs[i] = slug
                used.add(slug)
        for i, title in titles.items():
            slug = existing.get(section, {}).get(i) or slugify(title)
            base, n = slug, 2
            while slug in used:
                slug = f'{base}-{n}'
                n += 1
            used.add(slug)
            slugs[i] = slug
        out[section] = slugs
        print(section, len(slugs))

    with open(f'{ROOT}/data/slugs.json', 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write('\n')


if __name__ == '__main__':
    main()
