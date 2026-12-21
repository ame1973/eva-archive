/** Build one locale at a time. Only the resulting JSON reaches the browser. */
import codex from '../../content/cards/codex.json';
import portraits from '../../content/cards/people.json';
import original from '../../data/quiz.json';
import scenes from '../../data/scenes.json';
import music from '../../data/music.json';
import strings from '../../data/quiz-text.json';
import ui from '../../data/quiz-interface.json';
import { dictValue } from '../localize';
import { detailPath } from '../slugs';
import { pickLang, type Lang } from '../locale';
import { categories, stages as views, type Category, type Question, type QuizData } from './types';

function plain(value: string) {
  return value
    .replace(/<h4>.*?<\/h4>|<span class="klabel">.*?<\/span>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;|\s+/g, ' ')
    .trim();
}

// Use the same reviewed cover as the archive, including CDN migrations.
const covers = new Map<string, string>();
for (const group of [...codex.groups, ...portraits.groups]) {
  for (const card of group.cards) {
    const key = 'key' in card && card.key ? card.key.split('.').at(-1)! : card.id;
    if (card.image) covers.set(key, card.image);
  }
}

export function buildQuiz(lang: Lang): QuizData {
  const labels: Record<string, string> = {};
  for (const [key, values] of Object.entries(strings)) labels[key] = pickLang(values, lang);
  function t(key: string) {
    const value = labels[key] || dictValue(key, lang);
    if (!value) throw Error('Missing quiz text ' + lang + ' ' + key);
    return plain(value);
  }
  const questions: Question[] = [];
  const person = (id: string) => {
    const full = id === 'asuka' ? t('bh.037') : t('pp.' + id + '.name');
    return full.replace(/\s*[（(].*$/, '');
  };
  const name = (id: string) => t('cx.' + id + '.name');
  const meta = (id: string) => t('cx.' + id + '.meta');
  const description = (id: string) => t('cx.' + id + '.desc');
  const overview = (id: string) => {
    const raw = dictValue('cx.' + id + '.desc', lang)!;
    return plain(raw.split('</p>')[0]);
  };
  const epKey = (n: number) => 'ep' + String(n).padStart(2, '0');
  const title = (n: number) => t(epKey(n) + '.t');
  const episode = (n: number) => 'TV ' + String(n).padStart(2, '0');
  const scope = (n: number) => (n <= 6 ? 0 : n <= 13 ? 1 : 2);
  const bh = (n: number) => t('bh.' + String(n).padStart(3, '0'));
  const mg = (n: number) => t('mg.' + String(n).padStart(3, '0'));
  const group = (items: string) => items.split(' ');
  const people = (ids: string) => group(ids).map(person);
  const units = (ids: string) => group(ids).map(name);
  const facts = (ids: string) => group(ids).map(t);
  const info = (id: string) => {
    const section = id.split('/')[0];
    const key = id.split('/')[1];
    return key ? detailPath(section, key) : '/' + section + '/';
  };
  // Author choices with the answer first. Rotate them even for sequential play.
  function add(
    cat: Category,
    id: string,
    level: number,
    stage: number,
    prompt: string,
    options: string[],
    why: string,
    ref: string,
    extra: Partial<Question> = {},
  ) {
    const kind = extra.kind || 'single';
    const shift =
      Array.from(id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % options.length;
    const correct = extra.correct || [0];
    const path = info(ref);
    const section = ref.split('/')[0];
    const source = section === 'story' ? t('sub.story') : t('h.' + section);
    const question: Question = {
      cat,
      id: cat + '-' + id,
      level,
      stage,
      kind,
      prompt,
      why,
      path,
      source,
      ...extra,
      options: options.slice(shift).concat(options.slice(0, shift)),
      correct: correct.map((i) => (i + options.length - shift) % options.length),
    };
    if (['order', 'pair'].includes(kind) && shift === 0) {
      question.options.reverse();
      question.correct = question.correct.map((i) => options.length - 1 - i);
    }
    questions.push(question);
  }
  function picture(image: string | undefined, fallback: string): Partial<Question> {
    if (!image) throw Error('Missing image for ' + fallback);
    return { kind: 'image', image, fallback };
  }
  function check(value: boolean): Partial<Question> {
    return { kind: 'boolean', correct: [value ? 0 : 1] };
  }
  const yesNo = facts('true false');
  const multiple = (count: number): Partial<Question> => ({
    kind: 'multi',
    correct: Array.from({ length: count }, (_, i) => i),
  });
  function sequence(pairs?: string[]): Partial<Question> {
    return { kind: pairs ? 'pair' : 'order', pairs, correct: [0, 1, 2, 3] };
  }
  function clues(...values: string[]): Partial<Question> {
    return { kind: 'clue', clues: values };
  }
  const sceneText = (i: number, field: 'src' | 'ctx' | 'zh' | 'alt') =>
    plain(pickLang(scenes[i][field], lang));
  const sceneRef = (i: number) => 'scenes/' + scenes[i].id;

  const stages = [
    1, 0, 1, 2, 2, 2, 0, 3, 2, 7, 2, 7, 2, 2, 2, 2, 2, 3, 2, 1, 2, 2, 3, 3, 1, 2, 2, 2, 2, 2, 4, 2,
    1, 2, 2, 2,
  ];
  const originalAngels: Record<number, number> = {
    13: 3,
    14: 7,
    15: 12,
    16: 14,
    17: 11,
    18: 18,
    31: 5,
    32: 4,
    33: 8,
    34: 16,
    35: 15,
    36: 13,
  };
  const cast = group(
    'shinji rei asuka kaworu misato gendo mari yui ritsuko kaji fuyutsuki toji kensuke keel sakura midori sumire tama takao aoba penpen',
  );
  const angels = group(
    'sachiel shamshel ramiel gaghiel israfel sandalphon matarael sahaquiel ireul leliel bardiel zeruel arael armisael tabris',
  );
  const related: Record<number, string> = {
    7: 'rei',
    8: 'asuka',
    9: 'misato',
    10: 'gendo',
    11: 'kaworu',
    12: 'mari',
    25: 'misato',
    26: 'rei',
    27: 'ritsuko',
    28: 'fuyutsuki',
    29: 'asuka',
    30: 'kaworu',
  };
  for (const { k, cat, lv, a } of original) {
    const n = Number(k.slice(4));
    const angel = originalAngels[n];
    let ref = 'episodes';
    if (angel) ref = angel === 18 ? 'story' : 'codex/' + angels[angel - 3];
    if (related[n]) ref = 'people/' + related[n];
    if (n === 23 || n === 24) ref = 'story';
    add(
      cat as Category,
      k,
      lv,
      stages[n - 1],
      t(k + '.q'),
      [1, 2, 3, 4].map((j) => t(k + '.o' + j)),
      t(k + '.why'),
      ref,
      { source: t(k + '.src'), correct: [a], angel },
    );
  }

  const stills = [
    [0, 1],
    [2, 2],
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 7],
    [9, 10],
    [10, 11],
    [13, 13],
    [16, 15],
    [23, 21],
    [30, 25],
  ];
  for (const [i, n] of stills) {
    const start = scope(n) === 0 ? 1 : scope(n) === 1 ? 7 : 14;
    const others = [start, start + 1, start + 2, start + 3, start + 4, start + 5].filter(
      (x) => x !== n,
    );
    add(
      'ep',
      'scene' + n,
      n <= 6 ? 1 : (n % 3) + 2,
      scope(n),
      t('whichEp'),
      [n, ...others.slice(-3)].map(episode),
      sceneText(i, 'ctx'),
      sceneRef(i),
      { ...picture(scenes[i].img, title(n)), source: sceneText(i, 'src') },
    );
  }
  for (const nums of [
    [1, 2, 4, 6],
    [7, 9, 10, 13],
    [12, 14, 16, 17],
    [18, 20, 22, 23],
    [15, 19, 24, 26],
    [3, 5, 8, 11],
  ]) {
    const list = nums.map((n) => episode(n) + ' · ' + title(n));
    add(
      'ep',
      'order' + nums[0],
      nums[3] > 13 ? 4 : 2,
      scope(nums[3]),
      t('epOrder'),
      nums.map(title),
      list.join(' → '),
      'episodes',
      sequence(),
    );
  }

  const portraitsByRole = group(
    'shinji rei asuka kaworu gendo yui fuyutsuki toji kensuke keel sakura sumire takao penpen',
  );
  for (const [i, id] of portraitsByRole.entries()) {
    const pool = i < 2 ? group('shinji rei gendo misato') : cast.slice(0, 14);
    const alternatives = [...pool.slice(i % pool.length), ...pool].filter((x) => x !== id);
    const options = [id, ...Array.from(new Set(alternatives)).slice(0, 3)].map(person);
    const role = t('pp.' + id + '.role');
    const stage = [0, 0, 2, 2, 2, 2, 2, 2, 2, 2, 6, 6, 6, 2][i];
    const image = i % 2 === 0;
    add(
      'people',
      id,
      i === 11 ? 4 : i < 5 ? 1 : 3,
      stage,
      image ? t('who') : t('who') + ' · ' + role,
      options,
      person(id) + ' · ' + role,
      'people/' + id,
      image ? picture(covers.get(id), role) : {},
    );
  }
  for (const [id, other, valid] of [
    ['gendo', 'fuyutsuki', false],
    ['yui', 'yui', true],
    ['kensuke', 'toji', false],
    ['sakura', 'sakura', true],
  ] as const) {
    add(
      'people',
      'role' + id,
      id === 'sakura' ? 4 : 2,
      id === 'sakura' ? 6 : 2,
      person(id) + ' · ' + t('pp.' + other + '.role'),
      yesNo,
      person(other) + ' · ' + t('pp.' + other + '.role'),
      'people/' + other,
      check(valid),
    );
  }

  const debut = [1, 3, 5, 8, 9, 10, 11, 12, 13, 16, 18, 19, 22, 23, 24];
  for (const [i, id] of angels.entries()) {
    const pool = angels.slice(0, i < 9 ? 9 : 15).filter((x) => x !== id);
    const others = [0, 2, 5].map((j) => pool[(i + j) % pool.length]);
    const stage = i < 9 ? 1 : 2;
    const hint = [title(debut[i]), episode(debut[i]), overview(id)];
    const extra = [2, 4, 8, 11, 14].includes(i)
      ? clues(...hint)
      : picture(covers.get(id), hint.join(' · '));
    add(
      'angel',
      id,
      [1, 2, 2, 2, 3, 3, 2, 3, 4, 2, 3, 2, 4, 4, 1][i],
      stage,
      t('identify') + ' · TV',
      [id, ...others].map(name),
      meta(id) + ' · ' + overview(id),
      'codex/' + id,
      { ...extra, angel: i + 3 },
    );
  }
  for (const indices of [
    [0, 1, 2, 3],
    [5, 6, 7, 8],
    [9, 11, 12, 14],
  ]) {
    add(
      'angel',
      'order' + indices[0],
      4,
      indices[0] === 9 ? 2 : 1,
      'TV · ' + t('first'),
      indices.map((i) => name(angels[i])),
      indices.map((i) => meta(angels[i])).join(' → '),
      'codex',
      { ...sequence(), angel: indices[3] + 3 },
    );
  }

  const movie = (id: string) => t('rb.' + id + '.title');
  const models = group('unit00 unit01 unit02 unit03 unit04 mp mark06 unit08 unit13');
  for (const [i, id] of models.entries()) {
    const pool = models.slice(0, Math.max(5, i + 1)).filter((x) => x !== id);
    const options = [id, ...pool.slice(-3)].map(name);
    const stage = [5, 7, 5, 5, 2, 3, 5, 7, 7][i];
    add(
      'unit',
      id,
      [1, 1, 1, 2, 4, 2, 3, 3, 3][i],
      stage,
      t('identify'),
      options,
      name(id) + ' · ' + meta(id),
      'codex/' + id,
      picture(covers.get(id), overview(id)),
    );
  }
  for (const [i, id] of group('unit01 unit02 unit03 mark06 unit08').entries()) {
    const pilot = group('shinji asuka toji kaworu mari')[i];
    const work = ['TV', 'TV', 'TV', movie('ha'), movie('q')][i];
    const others = group('shinji rei toji kaworu').filter((x) => x !== pilot);
    add(
      'unit',
      'pilot' + id,
      i + 1 > 3 ? 3 : 1,
      [2, 2, 5, 5, 7][i],
      [work, name(id), t('pilot')].join(' · '),
      [pilot, ...others.slice(0, 3)].map(person),
      meta(id),
      'codex/' + id,
    );
  }
  const tvUnits = 'unit00 unit01 unit02 unit03';
  add(
    'unit',
    'pair',
    2,
    2,
    t('pilotPair'),
    units(tvUnits),
    t('pilotPair') + ' · ' + units(tvUnits).join(' / '),
    'codex',
    sequence(people('rei shinji asuka toji')),
  );
  add(
    'unit',
    'fleet',
    2,
    1,
    t('naval'),
    people('shinji asuka rei misato'),
    t('qz.q3.why'),
    'episodes',
    multiple(2),
  );
  add(
    'unit',
    'double',
    3,
    6,
    t('dual') + ' · ' + name('unit13'),
    people('shinji kaworu rei mari'),
    t('r2.b2'),
    'rebuild',
    multiple(2),
  );
  add(
    'unit',
    'new',
    4,
    7,
    t('later'),
    units('unit08 unit13 unit04 mp'),
    meta('unit08') + ' · ' + meta('unit13'),
    'codex',
    multiple(2),
  );
  for (const [id, stage] of [
    ['mp', 3],
    ['unit13', 7],
    ['mark06', 5],
  ] as const) {
    const pool = ['unit01', 'unit02', 'unit04'];
    const hints: Record<string, string[]> = {
      mp: [t('film'), 'SEELE · S²', t('drone')],
      unit13: [movie('q'), person('shinji'), t('dual')],
      mark06: [movie('ha'), person('kaworu'), t('moon')],
    };
    add(
      'unit',
      'hint' + id,
      3,
      stage,
      t('identify'),
      [id, ...pool].map(name),
      meta(id),
      'codex/' + id,
      clues(...hints[id]),
    );
  }

  add('unit', 'blue', 2, 5, t('blue'), yesNo, description('unit00'), 'codex/unit00', check(true));
  add('unit', 'horn', 3, 7, t('horn'), yesNo, description('unit01'), 'codex/unit01', check(false));
  add(
    'unit',
    'shared',
    2,
    5,
    t('shared'),
    yesNo,
    description('unit02'),
    'codex/unit02',
    check(true),
  );
  add(
    'unit',
    'testUS',
    4,
    2,
    t('testUS'),
    yesNo,
    t('cx.unit04.spoil'),
    'codex/unit04',
    check(false),
  );

  const orgs = group('nerv seele gehirn wille');
  const meanings = facts('nerve soul brain will');
  const heads = group('gendo keel misato');
  for (const [i, id] of orgs.entries()) {
    const ref = 'codex/org-' + id;
    const other = orgs.filter((x) => x !== id);
    const options = [id, ...other].map(name);
    add(
      'org',
      'word' + id,
      i + 1,
      6,
      name(id) + ' · ' + t('german'),
      [meanings[i], ...meanings.filter((x) => x !== meanings[i])],
      t('sy.german.o'),
      'symbols',
    );
    add('org', 'role' + id, 2, 6, t('role') + ' · ' + meta(id), options, overview(id), ref);
    const hint = ['base', 'committee', 'pre', 'bridge'][i];
    add(
      'org',
      'image' + id,
      i === 2 ? 4 : 2,
      6,
      t('role'),
      options,
      meta(id),
      ref,
      picture(covers.get(id), t(hint)),
    );
  }
  for (const [i, id] of group('nerv seele wille').entries()) {
    const ref = 'codex/org-' + id;
    const choices = [heads[i], ...heads.filter((x) => x !== heads[i]), 'fuyutsuki'];
    add(
      'org',
      'head' + id,
      1,
      6,
      name(id) + ' · ' + t('leader'),
      choices.map(person),
      meta(id),
      ref,
    );
  }
  add('org', 'fig', 1, 6, t('fig'), yesNo, t('sy.figleaf.e'), 'symbols', check(true));
  add(
    'org',
    'magiOrg',
    3,
    2,
    t('magiOrg'),
    yesNo,
    overview('gehirn'),
    'codex/org-gehirn',
    check(false),
  );
  add('org', 'ship', 2, 6, t('ship'), yesNo, overview('wille'), 'codex/org-wille', check(false));
  add(
    'org',
    'bridge',
    4,
    6,
    t('bridge'),
    people('sumire midori gendo fuyutsuki'),
    ['sumire', 'midori'].map((id) => person(id) + ' · ' + t('pp.' + id + '.role')).join(' / '),
    'people',
    multiple(2),
  );
  add(
    'org',
    'seele',
    3,
    6,
    t('identify'),
    units('seele gehirn nerv wille'),
    description('seele'),
    'codex/org-seele',
    clues(t('committee'), t('soul'), person('keel')),
  );

  const places = group('tokyo3 geofront apartment terminal lcl village');
  for (const [i, id] of places.entries()) {
    const pool = places.slice(0, Math.max(i + 1, 4)).filter((x) => x !== id);
    add(
      'world',
      id,
      (i % 3) + 1,
      [2, 2, 2, 2, 4, 7][i],
      t('location'),
      [id, ...pool.slice(-3)].map(name),
      name(id) + ' · ' + meta(id),
      'codex/place-' + id,
      picture(covers.get(id), meta(id)),
    );
  }
  const symbols = group(
    'scrolls tree eden gospel lilith adam angels magi lance cross figleaf moons hedgehog atfield complement german',
  );
  const keywords = [
    'Qumran',
    'Sefirot',
    'Genesis 2–3',
    'euangelion',
    'Ben Sira',
    t('earth'),
    'Sachiel / Ramiel',
    'Matthew 2',
    t('stab'),
    'Crux',
    'Genesis 3:7',
    t('egg'),
    'Schopenhauer',
    t('individual'),
    t('merge'),
    'Gehirn / Wille',
  ];
  for (const [i, id] of symbols.entries()) {
    const key = 'sy.' + id;
    const pool = symbols.filter((x) => x !== id);
    const options = [id, pool[i % 15], pool[(i + 4) % 15], pool[(i + 10) % 15]].map((x) =>
      t('sy.' + x + '.t'),
    );
    add(
      'world',
      'symbol' + id,
      [4, 3, 4, 3, 4, 1, 2, 1, 2, 3, 4, 2, 3, 1, 1, 2][i],
      7,
      t('subject') + ' · ' + keywords[i],
      options,
      t(key + '.o') + ' ' + t(key + '.e'),
      'symbols',
    );
  }
  const magi = group('MELCHIOR BALTHASAR CASPER');
  for (const [i, facet] of facts('scientist mother woman').entries()) {
    add(
      'world',
      'magi' + i,
      3,
      3,
      'MAGI · ' + t('personas') + ' · ' + facet,
      [magi[i], ...magi.filter((x) => x !== magi[i])],
      t('sy.magi.e'),
      'symbols',
    );
  }
  add(
    'world',
    'computers',
    2,
    3,
    t('magiPart'),
    [...magi, 'GEHIRN'],
    t('sy.magi.e'),
    'symbols',
    multiple(3),
  );
  add('world', 'impact', 1, 2, t('impact'), group('2000 1999 2004 2015'), description('second'), 'timeline');
  add(
    'world',
    'timeline',
    3,
    3,
    t('h.timeline') + ' · TV',
    [1, 6, 8, 24].map(title),
    [1, 6, 8, 24].map((n) => episode(n) + ' · ' + title(n)).join(' → '),
    'timeline',
    sequence(),
  );
  add(
    'world',
    'field',
    3,
    2,
    'AT · Absolute Terror',
    yesNo,
    t('sy.atfield.o'),
    'symbols',
    check(true),
  );
  add(
    'world',
    'residents',
    2,
    2,
    name('apartment') + ' · ' + t('people'),
    people('misato shinji asuka gendo'),
    description('apartment'),
    'codex/place-apartment',
    multiple(3),
  );

  const speakers: Record<number, string> = {
    0: 'gendo',
    1: 'shinji',
    4: 'rei',
    5: 'shinji',
    6: 'misato',
    7: 'asuka',
    10: 'asuka',
    11: 'misato',
    12: 'gendo',
    13: 'ritsuko',
    14: 'rei',
    15: 'shinji',
    16: 'asuka',
    19: 'gendo',
    21: 'yui',
    23: 'kaji',
    25: 'rei',
    26: 'ritsuko',
    27: 'kaworu',
    31: 'shinji',
    33: 'asuka',
    34: 'misato',
    35: 'rei',
    36: 'shinji',
    37: 'asuka',
    39: 'kaworu',
    40: 'asuka',
    41: 'mari',
    42: 'shinji',
    43: 'kaworu',
    44: 'misato',
    45: 'kaworu',
    46: 'rei',
    47: 'shinji',
  };
  for (const [key, id] of Object.entries(speakers)) {
    const i = Number(key);
    const cat = i < 33 ? 'quote' : i < 38 ? 'film' : 'rebuild';
    const stage = [1, 42, 43].includes(i)
      ? 7
      : i <= 5
        ? 0
        : i <= 13 && i !== 7
          ? 1
          : i === 21
            ? 3
            : i < 33
              ? 2
              : i < 38
                ? 3
                : i <= 43
                  ? 5
                  : i <= 45
                    ? 6
                    : 7;
    const options = [
      id,
      ...group('misato rei shinji gendo')
        .filter((x) => x !== id)
        .slice(0, 3),
    ];
    add(
      cat,
      'line' + i,
      [7, 25, 27, 37, 42].includes(i) ? 1 : [10, 14, 15, 21, 26, 36, 39, 45].includes(i) ? 4 : 2,
      stage,
      t('speaker') + ' “' + sceneText(i, 'zh') + '”',
      options.map(person),
      sceneText(i, 'ctx'),
      sceneRef(i),
      { kind: 'line', source: sceneText(i, 'src') },
    );
  }

  const eoe = (n: number) => t('eoe.b' + n);
  for (const [key, ids, n, lv] of [
    ['lake', 'asuka rei kaworu shinji', 1, 1],
    ['cross', 'misato ritsuko rei asuka', 3, 1],
    ['veto', 'ritsuko misato gendo fuyutsuki', 4, 3],
    ['return', 'rei shinji yui misato', 4, 2],
  ] as const) {
    add('film', key, lv, 3, t(key), people(ids), eoe(n), 'story', { source: t('eoe.t') });
  }
  add(
    'film',
    'attack',
    1,
    3,
    t('attack'),
    units('unit02 unit00 unit01 unit04'),
    eoe(2),
    'codex/unit02',
  );
  add('film', 'count', 2, 3, t('countMP'), group('9 7 11 13'), eoe(2), 'codex/mp');
  add('film', 'computer', 4, 3, t('stop'), magi.slice().reverse(), eoe(4), 'story');
  add('film', 'space', 3, 3, t('space'), units('unit01 unit02 mp unit04'), eoe(8), 'codex/unit01');
  add(
    'film',
    'shore',
    1,
    3,
    t('sea'),
    people('shinji asuka rei kaworu'),
    eoe(7),
    'story',
    multiple(2),
  );
  add(
    'film',
    'year',
    2,
    3,
    t('year') + ' · ' + t('eoe.t'),
    group('1997 1995 1998 1999'),
    '1997.03 · DEATH AND REBIRTH / 1997.07 · THE END OF EVANGELION',
    'behind',
  );
  add(
    'film',
    'death',
    3,
    3,
    t('recap'),
    group('DEATH REBIRTH Air REVIVAL'),
    bh(98),
    'behind',
    multiple(2),
  );
  add(
    'film',
    'true',
    4,
    3,
    t('edition'),
    ['DEATH (TRUE)²', 'DEATH (TRUE)', 'DEATH', 'REBIRTH'],
    bh(98),
    'behind',
  );
  add(
    'film',
    'quartet',
    4,
    6,
    t('quartet'),
    people('shinji asuka kaworu kaji'),
    t('mu.t10.where'),
    'music',
    multiple(3),
  );
  add(
    'film',
    'half',
    2,
    3,
    t('firstPart'),
    ['Air', 'REBIRTH', 'DEATH', 'DEATH (TRUE)'],
    t('eoe.airLabel'),
    'story',
  );
  add('film', 'credit', 3, 3, 'Air · 1997 / 03', yesNo, '1997.03 · DEATH AND REBIRTH / 1997.07 · THE END OF EVANGELION', 'behind', check(false));

  const films = group('jo ha q thrice');

  const years = group('2007 2009 2012 2021');
  const lengths = group('101 112 96 155');
  for (const [i, id] of films.entries()) {
    const why = [movie(id), years[i], lengths[i] + ' min'].join(' · ');
    for (const [k, values] of [years, lengths].entries()) {
      add(
        'rebuild',
        id + k,
        k ? 4 : 2,
        i + 4,
        movie(id) + ' · ' + t(k ? 'duration' : 'year'),
        [values[i], ...values.filter((x) => x !== values[i])],
        why,
        'rebuild',
      );
    }
  }
  for (const [i, index] of [40, 41, 43, 44, 45, 46, 50].entries()) {
    const film = films[[1, 1, 1, 2, 2, 3, 3][i]];
    add(
      'rebuild',
      'frame' + index,
      (i % 3) + 1,
      7,
      t('version'),
      [film, ...films.filter((x) => x !== film)].map(movie),
      sceneText(index, 'ctx'),
      sceneRef(index),
      { ...picture(scenes[index].img, sceneText(index, 'zh')), source: sceneText(index, 'src') },
    );
  }
  for (const [work, key, ids, source, lv] of [
    ['jo', 'guide', 'misato kaji ritsuko gendo', 'rb.jo.s2', 2],
    ['jo', 'awakens', 'kaworu shinji rei asuka', 'rb.jo.s4', 1],
    ['ha', 'cook', 'rei asuka mari misato', 'rb.ha.s2', 2],
    ['ha', 'unit03', 'asuka toji rei mari', 'rb.ha.s3', 1],
    ['ha', 'unit05', 'mari asuka rei kaworu', 'rb.ha.s1', 3],
    ['thrice', 'paris', 'mari asuka rei shinji', 'r3.b6', 2],
    ['thrice', 'doctor', 'toji kensuke kaji aoba', 'rb.thrice.s2', 2],
  ] as const) {
    const prompt =
      key === 'unit03'
        ? name(key) + ' · ' + t('pilot')
        : key === 'unit05'
          ? 'EVA-05 · ' + t('pilot')
          : t(key);
    add(
      'rebuild',
      key,
      lv,
      key === 'unit05' ? 7 : films.indexOf(work) + 4,
      movie(work) + ' · ' + prompt,
      people(ids),
      t(source),
      'rebuild',
    );
  }
  add(
    'rebuild',
    'shield',
    1,
    4,
    movie('jo') + ' · ' + t('shield'),
    units(tvUnits),
    t('rb.jo.s3'),
    'rebuild',
  );
  add(
    'rebuild',
    'years',
    1,
    6,
    movie('q') + ' · ' + t('years'),
    group('14 10 12 16'),
    t('r2.b1'),
    'rebuild',
  );
  add(
    'rebuild',
    'piano',
    1,
    6,
    movie('q') + ' · ' + t('piano'),
    people('kaworu shinji rei asuka'),
    t('r2.b3'),
    'rebuild',
    multiple(2),
  );
  add(
    'rebuild',
    'station',
    2,
    7,
    t('station'),
    people('shinji mari asuka rei'),
    t('r3.b5'),
    'rebuild',
    multiple(2),
  );

  const songs = music.songs;
  const tracks = [0, 1, 3, 5, 6, 12, 13, 15, 16, 18, 27, 29];
  for (const [i, n] of tracks.entries()) {
    const song = songs[n];
    const others = tracks.filter((x) => x !== n);
    const options = [n, others[i % 11], others[(i + 4) % 11], others[(i + 7) % 11]].map(
      (j) => songs[j].title,
    );
    const where = t(song.whereKey);
    const why =
      i < 9 ? t('mu.t' + (i + 1) + '.where') : song.title + ' · ' + song.artist + ' · ' + where;
    add(
      'music',
      song.id,
      [1, 1, 2, 2, 3, 2, 3, 1, 1, 4, 2, 3][i],
      7,
      t('song') + ' · ' + where,
      options,
      why,
      'music',
    );
  }
  for (const n of [0, 3, 5, 6, 13, 16]) {
    const song = songs[n];
    const pool = [
      'ARIANNE',
      'Yoko Takahashi',
      'Hikaru Utada',
      'Megumi Hayashibara',
      'LOREN & MASH',
    ];
    add(
      'music',
      'vocal' + n,
      n === 6 ? 4 : 2,
      7,
      t('singer') + ' · ' + song.title,
      [song.artist, ...pool.filter((x) => x !== song.artist).slice(0, 3)],
      song.artist + ' · ' + t(song.whereKey),
      'music',
    );
  }
  const classics = [
    'Beethoven · Ode to Joy',
    'Bach · BWV 1007',
    'Pachelbel · Canon',
    'Handel · Hallelujah',
  ];
  const melodies = [
    [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62],
    [43, 50, 59, 57, 59, 50, 59, 50, 43, 50, 59, 57, 59, 50, 59, 50],
  ];
  for (const [i, melody] of melodies.entries()) {
    add('music', 'tune' + i, i ? 4 : 2, 6, t('audio'), classics, t('mu.t10.where'), 'music', {
      kind: 'audio',
      melody,
      correct: [i],
      fallback: episode(i ? 15 : 24),
    });
  }

  for (let i = 0; i < 16; i++) {
    const id = 28 + 4 * i;
    const start = i < 8 ? 28 : 60;
    // Honda, Maeda and Tsurumaki have overlapping director credits.
    const pool = Array.from({ length: 8 }, (_, j) => start + 4 * j).filter(
      (n) => n !== id && !(id === 76 && n === 80),
    );
    const role = bh(id + 1);
    add(
      'staff',
      'credit' + id,
      [1, 2, 1, 2, 1, 3, 2, 3, 1, 1, 1, 4, 4, 3, 4, 4][i],
      7,
      t(i < 8 ? 'voice' : 'staffRole') + ' · ' + role,
      [id, pool[i % pool.length], pool[(i + 2) % pool.length], pool[(i + 4) % pool.length]].map(bh),
      bh(id) + ' · ' + role,
      'behind',
    );
  }
  add(
    'staff',
    'gainax',
    3,
    2,
    'GAINAX · ' + t('founded'),
    group('1984 1987 1990 1995'),
    bh(6),
    'behind',
  );
  add(
    'staff',
    'khara',
    2,
    4,
    'khara · ' + t('founded'),
    group('2006 2007 2005 2009'),
    bh(6),
    'behind',
  );
  add(
    'staff',
    'directors',
    4,
    7,
    movie('thrice') + ' · Director',
    [76, 80, 64, 88].map(bh),
    [bh(76), bh(80), 'Katsuichi Nakayama'].join(' / '),
    'behind',
    multiple(2),
  );
  const voices = [28, 36, 40, 44];
  add(
    'staff',
    'pair',
    3,
    2,
    t('voice'),
    voices.map(bh),
    voices.map((n) => bh(n + 1) + ' · ' + bh(n)).join(' / '),
    'behind',
    sequence(voices.map((n) => bh(n + 1))),
  );

  const books = [mg(15), 'EVANGELION ANIMA', mg(38), mg(42), mg(45)];
  const volumes = group('14 5 18 6 4');
  const paragraphs = [3, 35, 39, 43, 46];
  for (const [i, book] of books.entries()) {
    add(
      'manga',
      'vol' + i,
      i === 0 ? 1 : 3,
      8,
      book + ' · ' + t('volumes'),
      [volumes[i], ...volumes.filter((x) => x !== volumes[i]).slice(0, 3)],
      mg(paragraphs[i]),
      'manga',
    );
  }
  add('manga', 'author', 1, 8, t('author'), [64, 60, 72, 80].map(bh), mg(3), 'manga');
  add(
    'manga',
    'end',
    3,
    8,
    mg(15) + ' · ' + t('serialized'),
    group('2013 2014 2015 2012'),
    mg(3),
    'manga',
  );
  add('manga', 'anime', 2, 8, mg(19) + ' · ' + mg(20), [mg(14), mg(15)], mg(7), 'manga');
  add('manga', 'rescue', 2, 8, t('rescued'), people('asuka rei misato kaworu'), mg(11), 'manga');
  add(
    'manga',
    'train',
    3,
    8,
    t('snow'),
    people('shinji kensuke asuka gendo'),
    mg(12),
    'manga',
    multiple(3),
  );
  add(
    'manga',
    'prequel',
    2,
    8,
    t('prequel'),
    people('asuka mari rei misato'),
    mg(53),
    'manga',
    multiple(2),
  );
  add(
    'manga',
    'bonus',
    4,
    8,
    'EVA-EXTRA-EXTRA · 2021',
    ['3.0(-120min.)', ...books.slice(1, 4)],
    mg(52),
    'manga',
  );
  add(
    'manga',
    'anima',
    3,
    8,
    t('version'),
    books.slice(1),
    mg(36),
    'manga',
    clues('Armaros', 'Quatre / Cinq / Six', 'Super Eva'),
  );
  add(
    'manga',
    'pair',
    4,
    8,
    t('volume'),
    volumes.slice(1),
    books
      .slice(1)
      .map((b, i) => b + ' · ' + volumes[i + 1])
      .join(' / '),
    'manga',
    sequence(books.slice(1)),
  );
  add(
    'manga',
    'netflix',
    2,
    8,
    bh(100) + ' · ' + t('released'),
    group('2019 2017 2018 2020'),
    bh(101),
    'behind',
  );
  add(
    'manga',
    'renewal',
    4,
    8,
    'EVANGELION:3.0+1.11 · Blu-ray · ' + t('released'),
    group('2023 2021 2022 2024'),
    bh(107),
    'behind',
  );
  add(
    'manga',
    'dc',
    2,
    8,
    'TV · Director’s Cut',
    ['21–24', '19–22', '23–26', '17–20'],
    bh(95),
    'behind',
  );
  add(
    'manga',
    'pen',
    4,
    8,
    '3.0(-120min.) · ' + t('artist'),
    [76, 68, 88, 72].map(bh),
    mg(52),
    'manga',
  );
  add(
    'manga',
    'pilot',
    2,
    8,
    'TV → ' + movie('ha') + ' · ' + name('unit03') + ' · ' + t('pilot'),
    ['toji asuka', 'asuka toji', 'toji rei', 'rei asuka'].map((ids) => people(ids).join(' → ')),
    t('rb.ha.s3'),
    'manga',
  );
  add(
    'manga',
    'series',
    3,
    8,
    books[2] + ' · ' + t('serialized'),
    group('2016 2010 2013 2007'),
    mg(39),
    'manga',
  );

  const counts = [30, 30, 30, 25, 20, 30, 20, 35, 20, 20, 20, 20];
  for (const [i, cat] of categories.entries()) {
    const count = questions.filter((q) => q.cat === cat).length;
    if (count !== counts[i]) throw Error(cat + ' questions: ' + count);
  }
  const ids = new Set<string>();
  for (const q of questions) {
    if (
      ids.has(q.id) ||
      !q.prompt ||
      !q.source ||
      !q.why ||
      !views[q.stage] ||
      !(q.level >= 1 && q.level <= 4) ||
      !q.correct.length ||
      (q.kind === 'image' && !q.fallback) ||
      (q.kind === 'pair' && q.pairs?.length !== q.options.length) ||
      (q.kind === 'clue' && q.clues?.length !== 3) ||
      new Set(q.options).size !== q.options.length ||
      q.correct.some((index) => !q.options[index]) ||
      q.options.some((option) => !option)
    ) {
      throw Error('Invalid quiz item ' + lang + ' ' + q.id);
    }
    ids.add(q.id);
  }
  const controls: Record<string, string> = {};
  for (const [key, values] of Object.entries(ui)) controls[key] = pickLang(values, lang);
  controls.r0 = people('rei shinji asuka').join('／');
  controls.r1 = units('unit00 unit01 unit02').join('／');
  controls.r5 = 'SEELE／NERV／WILLE';
  const formats = new Set(questions.map((q) => q.kind));
  for (const key of [...categories, ...views, ...formats]) controls[key] = t(key);
  return { questions, labels: controls };
}
