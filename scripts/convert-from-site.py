#!/usr/bin/env python3
"""Convert the current static EVA Archive site into Next.js project inputs.

Source of truth: ../eva-archive-site (read-only; never modified here).
Tech-stack change only: content, data-i18n keys, text, images and CSS are
carried over verbatim. The only markup transforms are:
  - the active view <section> loses `hidden` (each route renders one view)
  - relative asset URLs become root-absolute (/assets/...) for nested routes
  - indexed elements gain data-search-idx so search/bookmark jumps can find
    them after a route change
  - the news card region becomes a placeholder filled at build time from
    data/news-data/*.json records (add-record-only contract)

Generated outputs (do not edit by hand; re-run this script instead):
  src/styles/*.css            verbatim CSS, same order as index.html
  public/assets/images/*      all images verbatim
  public/{favicon*,apple-touch-icon.png,CNAME,pilgrimage-map.js}
  data/i18n/*.json            11 dictionaries (news-records is derived from
                              news-data records at build time, not copied)
  data/{navigation,quiz,pilgrimage-places,page-meta}.json
  content/pages/<view>.ts     page partial HTML as a typed string module
  data/bookmarks.json         bookmarkable items with per-language info
  data/scenes.json            scene cards for the random-scene panel
  public/search-index.json    cross-page search index (lazy-loaded)

Usage: python3 scripts/convert-from-site.py [path-to-eva-archive-site]
"""
import html as htmlmod
import json
import os
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, '..', 'eva-archive-site')
LANGS = ['zh-Hant', 'yue', 'zh-Hans', 'en', 'ja', 'ko', 'es', 'fr']
# Partial order in the original index.html (drives search-index order).
PARTIAL_ORDER = ['home', 'story', 'episodes', 'rebuild', 'watch', 'codex', 'people',
                 'scenes', 'music', 'behind', 'quiz', 'sources', 'symbols',
                 'pilgrimage', 'anno', 'manga', 'analysis', 'impact', 'news',
                 'bookmarks', 'official', 'about']
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
        'meta', 'param', 'source', 'track', 'wbr'}


# ---------------------------------------------------------------- DOM tree
class Node:
    __slots__ = ('tag', 'attrs', 'children', 'parent')

    def __init__(self, tag, attrs, parent=None):
        self.tag = tag
        self.attrs = list(attrs)  # [(name, value|None)] order preserved
        self.children = []        # Node | str
        self.parent = parent

    def get(self, name, default=None):
        for k, v in self.attrs:
            if k == name:
                return v
        return default

    def set(self, name, value):
        for i, (k, _v) in enumerate(self.attrs):
            if k == name:
                self.attrs[i] = (k, value)
                return
        self.attrs.append((name, value))

    def drop(self, name):
        self.attrs = [(k, v) for k, v in self.attrs if k != name]

    def has_class(self, cls):
        return cls in (self.get('class') or '').split()

    def walk(self):
        yield self
        for c in self.children:
            if isinstance(c, Node):
                yield from c.walk()

    def find_all(self, pred):
        return [n for n in self.walk() if pred(n)]

    def first(self, pred):
        for n in self.walk():
            if pred(n):
                return n
        return None

    def closest(self, pred):
        n = self
        while n is not None:
            if pred(n):
                return n
            n = n.parent
        return None


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.root = Node('#root', [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.stack[-1])
        self.stack[-1].children.append(n)
        if tag not in VOID:
            self.stack.append(n)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs, self.stack[-1]))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)

    def handle_entityref(self, name):
        self.stack[-1].children.append('&%s;' % name)

    def handle_charref(self, name):
        self.stack[-1].children.append('&#%s;' % name)

    def handle_comment(self, data):
        self.stack[-1].children.append('<!--%s-->' % data)


def parse_html(text):
    p = TreeBuilder()
    p.feed(text)
    p.close()
    return p.root


def serialize(node):
    if isinstance(node, str):
        return node
    if node.tag == '#root':
        return ''.join(serialize(c) for c in node.children)
    attrs = ''.join(
        ' %s' % k if v is None else ' %s="%s"' % (k, htmlmod.escape(v, quote=True))
        for k, v in node.attrs)
    if node.tag in VOID:
        return '<%s%s>' % (node.tag, attrs)
    inner = ''.join(serialize(c) for c in node.children)
    return '<%s%s>%s</%s>' % (node.tag, attrs, inner, node.tag)


def text_of(node):
    """Static textContent of a subtree (entities decoded)."""
    if isinstance(node, str):
        return htmlmod.unescape(node)
    if node.tag in ('script', 'style'):
        return ''
    return ''.join(text_of(c) for c in node.children)


# ------------------------------------------------------- JS data extraction
def eval_js_data(files):
    """Evaluate original data scripts in a Node vm sandbox, dump window.*."""
    script = """
const fs=require('fs'),vm=require('vm');
const window={};
const ctx=vm.createContext({window,console});
for(const f of process.argv.slice(1)){ vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f}); }
const out={};
for(const k of Object.keys(window)) out[k]=window[k];
process.stdout.write(JSON.stringify(out));
"""
    paths = [os.path.join(SITE, f) for f in files]
    r = subprocess.run(['node', '-e', script] + paths, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError('node eval failed: ' + r.stderr[:2000])
    return json.loads(r.stdout)


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')


def copy(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)


def main():
    assert os.path.isdir(SITE), 'site not found: ' + SITE

    # --- dictionaries + data modules -------------------------------------
    i18n_files = ['ui', 'home-story', 'episodes-codex', 'people-scenes', 'analysis',
                  'pilgrimage-manga', 'rebuild', 'episodes-detail', 'scenes-detail',
                  'behind-news-quiz', 'impact']
    dict_all = {}
    for name in i18n_files:
        got = eval_js_data(['data/i18n/%s.js' % name])
        d = got.get('EVA_DICT') or {}
        write_json(os.path.join(ROOT, 'data/i18n/%s.json' % name), d)
        dict_all.update(d)
        print('i18n %-18s %d keys' % (name, len(d)))
    # news record strings: needed here for search/bookmark extraction; at
    # runtime they are derived from data/news-data records instead.
    news_dict = (eval_js_data(['data/i18n/news-records.js']).get('EVA_DICT') or {})
    print('i18n %-18s %d keys (runtime: derived from records)' % ('news-records', len(news_dict)))
    full_dict = dict(dict_all)
    full_dict.update(news_dict)
    print('dictionary total %d keys' % len(full_dict))

    nav = eval_js_data(['data/navigation.js'])
    write_json(os.path.join(ROOT, 'data/navigation.json'),
               {'views': nav['EVA_VIEWS'], 'groups': nav['EVA_GROUPS'],
                'groupLabel': nav['EVA_GROUP_LABEL']})
    quiz = eval_js_data(['data/quiz.js'])['EVA_QUIZ']
    write_json(os.path.join(ROOT, 'data/quiz.json'), quiz)
    places = eval_js_data(['data/pilgrimage-places.js'])['EVA_PLACES']
    write_json(os.path.join(ROOT, 'data/pilgrimage-places.json'), places)
    meta = eval_js_data(['data/page-meta.js'])['EVA_PAGE_META']
    write_json(os.path.join(ROOT, 'data/page-meta.json'), meta)
    print('navigation %d views, quiz %d, places %d, page-meta %d'
          % (len(nav['EVA_VIEWS']), len(quiz), len(places), len(meta)))

    # --- verbatim CSS / images / public files -----------------------------
    for css in ['base.css', 'components.css', 'content.css', 'features.css']:
        copy(os.path.join(SITE, 'css', css), os.path.join(ROOT, 'src/styles', css))
    img_src = os.path.join(SITE, 'assets/images')
    img_dst = os.path.join(ROOT, 'public/assets/images')
    if os.path.isdir(img_dst):
        shutil.rmtree(img_dst)
    shutil.copytree(img_src, img_dst)
    n_img = len(os.listdir(img_dst))
    for f in ['favicon.ico', 'favicon-16.png', 'favicon-32.png',
              'apple-touch-icon.png', 'CNAME']:
        copy(os.path.join(SITE, f), os.path.join(ROOT, 'public', f))
    copy(os.path.join(SITE, 'js/pilgrimage-map.js'),
         os.path.join(ROOT, 'public/pilgrimage-map.js'))
    print('css 4 files, images %d' % n_img)

    # --- page partials -----------------------------------------------------
    trees = {}
    for view in PARTIAL_ORDER:
        with open(os.path.join(SITE, 'pages/%s.html' % view), encoding='utf-8') as f:
            trees[view] = parse_html(f.read())

    def resolved_text(node, li):
        """textContent after applyLang(li): outermost data-i18n wins."""
        if isinstance(node, str):
            return htmlmod.unescape(node)
        key = node.get('data-i18n')
        if key and key in full_dict:
            vals = full_dict[key]
            s = vals[li] if li < len(vals) and vals[li] else vals[3]
            return text_of(parse_html(s))
        if node.tag in ('script', 'style'):
            return ''
        return ''.join(resolved_text(c, li) for c in node.children)

    def resolved_html(node, li):
        """innerHTML after applyLang(li) for a subtree root's children."""
        out = []
        for c in node.children:
            if isinstance(c, str):
                out.append(c)
                continue
            key = c.get('data-i18n')
            if key and key in full_dict:
                vals = full_dict[key]
                s = vals[li] if li < len(vals) and vals[li] else vals[3]
                clone_attrs = list(c.attrs)
                out.append(serialize(Node(c.tag, clone_attrs)) .replace(
                    '</%s>' % c.tag, s + '</%s>' % c.tag) if c.tag not in VOID else serialize(c))
            else:
                out.append(serialize(c))
        return ''.join(out)

    def clean(s):
        return re.sub(r'\s+', ' ', s or '').strip()

    # --- search index (replicates js/app.js addIndex order/rules) ---------
    entries = []          # dicts for search-index.json
    indexed = {}          # id(node) -> entry index

    def add_index(view, el, title, cat):
        if el is None or id(el) in indexed:
            return
        sub_el = el.closest(lambda n: n.has_class('subpanel') and n.get('id'))
        entry = {
            'view': view,
            'sub': sub_el.get('id') if sub_el else None,
            'cat': cat,
            'details': el.tag == 'details',
            'title': [title] * 8,
            'text': [clean(resolved_text(el, li) + ' ' + (el.get('data-search') or ''))
                     for li in range(8)],
        }
        # __evaOnLang title recomputation rules (js/app.js)
        if el.tag == 'details':
            tt = el.first(lambda n: n.has_class('t') and n.parent and n.parent.tag == 'summary')
            ss = el.first(lambda n: n.has_class('sub') and n.parent and n.parent.tag == 'summary')
            if tt is not None:
                entry['title'] = [clean((resolved_text(ss, li) + ' ' if ss is not None else '')
                                        + resolved_text(tt, li)) for li in range(8)]
        elif cat in ('cat.people', 'cat.world', 'cat.timeline', 'cat.themes',
                     'cat.supporting', 'cat.official', 'cat.news', 'cat.about'):
            h = el.first(lambda n: n.tag == 'h3')
            if h is not None:
                entry['title'] = [clean(resolved_text(h, li)) for li in range(8)]
        if cat in ('名場面', 'cat.scenes'):
            bq = el.first(lambda n: n.tag == 'blockquote')
            if bq is not None:
                entry['title'] = [clean(resolved_text(bq, li)) for li in range(8)]
        indexed[id(el)] = len(entries)
        el.set('data-search-idx', str(len(entries)))
        entries.append(entry)

    for view in PARTIAL_ORDER:
        for el in trees[view].find_all(lambda n: n.get('data-search')):
            parts = el.get('data-search').split('|')
            add_index(view, el, parts[0], parts[1] if len(parts) > 1 else '')
    for view in PARTIAL_ORDER:
        for el in trees[view].find_all(lambda n: n.tag == 'details' and n.has_class('chapter')):
            t = el.first(lambda n: n.has_class('t') and n.parent and n.parent.tag == 'summary')
            s = el.first(lambda n: n.has_class('sub') and n.parent and n.parent.tag == 'summary')
            add_index(view, el, (text_of(s) + ' ' if s is not None else '') + (text_of(t) if t is not None else ''), 'cat.story')
    for view in PARTIAL_ORDER:
        for el in trees[view].find_all(lambda n: n.has_class('subpanel') and (n.get('id') or '').startswith('p-')):
            h = el.first(lambda n: n.tag == 'h3')
            add_index(view, el, text_of(h) if h is not None else '', 'cat.people')
    for view in PARTIAL_ORDER:
        for el in trees[view].find_all(lambda n: n.has_class('term')):
            h = el.first(lambda n: n.tag == 'h3')
            add_index(view, el, text_of(h) if h is not None else '', 'cat.world')
    for view in PARTIAL_ORDER:
        tl = trees[view].first(lambda n: n.get('id') == 'tl')
        if tl is not None:
            for el in tl.find_all(lambda n: n.tag == 'article'):
                h = el.first(lambda n: n.tag == 'h3')
                add_index(view, el, text_of(h) if h is not None else '', 'cat.timeline')
    for view in PARTIAL_ORDER:
        themes = trees[view].first(lambda n: n.get('id') == 'a-themes')
        if themes is not None:
            for el in themes.find_all(lambda n: n.has_class('card')):
                h = el.first(lambda n: n.tag == 'h3')
                add_index(view, el, text_of(h) if h is not None else '', 'cat.themes')
    people_view = trees['people'].first(lambda n: n.get('id') == 'view-people')
    for grid in people_view.find_all(lambda n: n.has_class('grid')):
        for el in grid.find_all(lambda n: n.has_class('card')):
            h = el.first(lambda n: n.tag == 'h3')
            add_index('people', el, text_of(h) if h is not None else '', 'cat.supporting')
    write_json(os.path.join(ROOT, 'public/search-index.json'), entries)
    # News cards are generated from records at build time; they need the
    # same data-search-idx the index assigned them here.
    news_idx = {}
    grid = trees['news'].first(lambda n: n.get('id') == 'newsGrid')
    if grid is not None:
        for card in grid.find_all(lambda n: n.get('data-news-id')):
            if card.get('data-search-idx') is not None:
                news_idx[card.get('data-news-id')] = int(card.get('data-search-idx'))
    write_json(os.path.join(ROOT, 'data/news-search-idx.json'), news_idx)
    print('search index %d entries, news card idx %d' % (len(entries), len(news_idx)))

    # --- bookmarks data (replicates js/meta-bookmarks.js info()) ----------
    def img_info(el):
        img = el.first(lambda n: n.tag == 'img')
        if img is None:
            return None, [None] * 8
        src = img.get('src') or ''
        if src.startswith('assets/'):
            src = '/' + src
        alt_key = img.get('data-i18n-alt')
        if alt_key and alt_key in full_dict:
            alt = [full_dict[alt_key][li] or full_dict[alt_key][3] for li in range(8)]
        else:
            alt = [img.get('alt') or ''] * 8
        return src, alt

    bookmarks = {}
    for panel in trees['people'].find_all(
            lambda n: n.has_class('subpanel') and (n.get('id') or '').startswith('p-')):
        person = panel.first(lambda n: n.has_class('person'))
        if person is None:
            continue
        bid = 'person:' + panel.get('id')[2:]
        h = person.first(lambda n: n.tag == 'h3')
        r = person.first(lambda n: n.has_class('role'))
        src, alt = img_info(person)
        bookmarks[bid] = {
            'kind': 'people', 'panelId': panel.get('id'), 'img': src, 'alt': alt,
            'title': [clean(resolved_text(h, li)) if h is not None else bid for li in range(8)],
            'sub': [clean(resolved_text(r, li)) if r is not None else '' for li in range(8)],
        }
    scenegrid = trees['scenes'].first(lambda n: n.get('id') == 'scenegrid')
    scene_cards = scenegrid.find_all(lambda n: n.has_class('scene')) if scenegrid else []
    for idx, card in enumerate(scene_cards):
        cb = card.first(lambda n: n.get('data-copykey'))
        key = re.sub(r'\.copy$', '', cb.get('data-copykey')) if cb is not None else 'sc%d' % (idx + 1)
        bid = 'scene:' + key
        bq = card.first(lambda n: n.tag == 'blockquote')
        src_el = card.first(lambda n: n.has_class('src'))
        src, alt = img_info(card)
        bookmarks[bid] = {
            'kind': 'scenes', 'img': src, 'alt': alt,
            'title': [clean(resolved_text(bq, li)) if bq is not None else bid for li in range(8)],
            'sub': [clean(resolved_text(src_el, li)) if src_el is not None else '' for li in range(8)],
        }
    eplist = trees['episodes'].first(lambda n: n.get('id') == 'eplist')
    for idx, ep in enumerate(eplist.find_all(lambda n: n.tag == 'details' and n.has_class('ep')) if eplist else []):
        no = ep.first(lambda n: (n.get('data-i18n') or '').endswith('.no'))
        key = re.sub(r'\.no$', '', no.get('data-i18n')) if no is not None else 'ep%d' % (idx + 1)
        bid = 'ep:' + key
        tt = ep.first(lambda n: n.has_class('t') and n.parent and n.parent.tag == 'summary')
        nn = ep.first(lambda n: n.has_class('no') and n.parent and n.parent.tag == 'summary')
        cap = ep.first(lambda n: n.tag == 'figcaption')
        src, alt = img_info(ep)
        titles = []
        for li in range(8):
            no_txt = ''
            if nn is not None and nn.children:
                first_child = nn.children[0]
                no_txt = clean(resolved_text(first_child, li) if isinstance(first_child, Node)
                               else htmlmod.unescape(first_child))
            titles.append((no_txt + ' ' if no_txt else '') +
                          (clean(resolved_text(tt, li)) if tt is not None else bid))
        bookmarks[bid] = {
            'kind': 'episodes', 'img': src, 'alt': alt, 'title': titles,
            'sub': [clean(resolved_text(cap, li)) if cap is not None else '' for li in range(8)],
        }
    write_json(os.path.join(ROOT, 'data/bookmarks.json'), bookmarks)
    print('bookmarks %d items' % len(bookmarks))

    # --- scene cards for random panel (replicates renderRandom fields) ----
    scenes = []
    for card in scene_cards:
        img = card.first(lambda n: n.tag == 'img')
        src_el = card.first(lambda n: n.has_class('src'))
        quote = card.first(lambda n: n.tag == 'blockquote')
        zh = card.first(lambda n: n.has_class('zh'))
        ctx = card.first(lambda n: n.tag == 'p' and n.has_class('ctx'))
        copy_btn = card.first(lambda n: n.tag == 'button' and n.get('data-copy') is not None)
        copy_key = copy_btn.get('data-copykey') if copy_btn is not None else None
        img_src, img_alt = img_info(card)
        scenes.append({
            'img': img_src, 'alt': img_alt,
            'src': [resolved_text(src_el, li) if src_el is not None else '' for li in range(8)],
            'quote': [resolved_text(quote, li) if quote is not None else '' for li in range(8)],
            'zh': [resolved_text(zh, li) if zh is not None else '' for li in range(8)],
            'ctx': [resolved_html(ctx, li) if ctx is not None else None for li in range(8)],
            'copy': [(full_dict[copy_key][li] or full_dict[copy_key][3])
                     if copy_key and copy_key in full_dict
                     else (copy_btn.get('data-copy') if copy_btn is not None else '')
                     for li in range(8)],
        })
    write_json(os.path.join(ROOT, 'data/scenes.json'), scenes)
    print('scenes %d cards' % len(scenes))

    # --- emit page modules --------------------------------------------------
    for view in PARTIAL_ORDER:
        tree = trees[view]
        section = tree.first(lambda n: n.tag == 'section' and n.has_class('view'))
        if section is not None:
            section.drop('hidden')
        for n in tree.walk():
            for attr in ('src', 'href'):
                v = n.get(attr)
                if v and v.startswith('assets/'):
                    n.set(attr, '/' + v)
        if view == 'news':
            grid = tree.first(lambda n: n.get('id') == 'newsGrid')
            if grid is not None:
                grid.children = ['\n<!--NEWS_CARDS-->\n      ']
            total = tree.first(lambda n: n.get('id') == 'newsTotal')
            if total is not None:
                total.children = ['<!--NEWS_TOTAL-->']
        page_html = serialize(tree).strip() + '\n'
        ts = ('// Generated by scripts/convert-from-site.py from '
              'eva-archive-site/pages/%s.html — do not edit by hand.\n'
              'const html: string = %s;\nexport default html;\n'
              % (view, json.dumps(page_html, ensure_ascii=False)))
        path = os.path.join(ROOT, 'content/pages/%s.ts' % view)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(ts)
    print('pages %d modules' % len(PARTIAL_ORDER))


if __name__ == '__main__':
    main()
