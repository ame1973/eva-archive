import { categories, modes, stages, type Mode, type Question } from './types';

export interface Settings {
  stage: number;
  category: string;
  level: number;
  kind: string;
  count: number;
  shuffle: boolean;
}
export interface Answer {
  id: string;
  choice: number[];
  right: boolean;
  points: number;
}
export interface Session {
  mode: Mode;
  stage: number;
  ids: string[];
  answers: Answer[];
  order: number[];
  selected: number[];
  hints: number;
  feedback: boolean;
  start: number;
  elapsed: number;
  date: string;
  seed: number;
  shuffle: boolean;
}
export interface RecordCard {
  date: string;
  mode: Mode;
  right: number;
  total: number;
  points: number;
  seconds: number;
  streak: number;
  stage: number;
}
export interface Profile {
  settings: Settings;
  history: RecordCard[];
  runs: Record<string, Session>;
  total: number;
  best: number;
  streak: number;
  completed: number;
  missed: string[];
  mastered: string[];
  badges: number[];
  dailyDates: string[];
}
export function slot(mode: Mode, stage: number) {
  return mode + '-' + stage;
}
export const storageKey = 'eva-magi-v1';

export function newProfile(stage: number): Profile {
  return {
    settings: { stage, category: 'mix', kind: 'any', level: 0, count: 10, shuffle: true },
    history: [],
    runs: {},
    total: 0,
    best: 0,
    streak: 0,
    completed: 0,
    missed: [],
    mastered: [],
    badges: [],
    dailyDates: [],
  };
}

export function readProfile(bank: Map<string, Question>, stage: number): Profile {
  const fresh = newProfile(stage);
  try {
    const data: Profile = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (
      !data ||
      !stages[data.settings.stage] ||
      !data.runs ||
      ![data.mastered, data.missed, data.history, data.dailyDates, data.badges].every(Array.isArray)
    )
      return fresh;
    for (const [key, run] of Object.entries(data.runs)) {
      const valid =
        modes.includes(run.mode) &&
        key === slot(run.mode, run.stage) &&
        run.ids.length &&
        run.ids.every((id) => (bank.get(id)?.stage ?? Infinity) <= run.stage) &&
        run.answers.every((a, i) => a.id === run.ids[i]) &&
        run.answers.length < run.ids.length + Number(run.feedback) &&
        Array.isArray(run.order) &&
        Array.isArray(run.selected);
      if (!valid) delete data.runs[key];
    }
    return data;
  } catch {
    return fresh;
  }
}

// UTC defines one shared daily draw across time zones and page languages.
export const today = () => new Date().toISOString().slice(0, 10);

export function shuffled<T>(items: T[], seed: number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 4294967296) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pool(mode: Mode, bank: Question[], profile: Profile) {
  const s = profile.settings;
  const visible = bank.filter((q) => q.stage <= s.stage);
  switch (mode) {
    case 'practice':
      return visible.filter(
        (q) =>
          (s.category === 'mix' || q.cat === s.category) &&
          (s.level === 0 || q.level === s.level) &&
          (s.kind === 'any' || q.kind === s.kind),
      );
    case 'battle':
      return visible
        .filter((q) => q.angel)
        .sort((a, b) => a.angel! - b.angel! || a.level - b.level);
    case 'secret':
      return visible.filter((q) => q.level >= 3);
    case 'review':
      return visible.filter((q) => profile.missed.includes(q.id));
    default:
      return visible;
  }
}

export function start(mode: Mode, bank: Question[], profile: Profile): Session {
  const { stage, count, shuffle } = profile.settings;
  const date = today();
  const seed =
    mode === 'daily' ? Number(date.replaceAll('-', '')) : Math.floor(Math.random() * 4294967296);
  const poolIds = pool(mode, bank, profile).map((q) => q.id);
  const random = mode === 'practice' ? shuffle : mode !== 'full' && mode !== 'battle';
  const sizes: Partial<Record<Mode, number>> = { practice: count, daily: 10, exam: 30 };
  const ids = (random ? shuffled(poolIds, seed) : poolIds).slice(0, sizes[mode] || poolIds.length);
  return {
    mode,
    stage,
    ids,
    answers: [],
    order: [],
    selected: [],
    hints: 0,
    feedback: false,
    start: Date.now(),
    elapsed: 0,
    date,
    seed,
    shuffle: random,
  };
}

export function current(run: Session, bank: Map<string, Question>) {
  const index = run.answers.length - Number(run.feedback);
  const q = bank.get(run.ids[index])!;
  if (!run.order.length) {
    const order = q.options.map((_, i) => i);
    run.order = run.shuffle && q.kind !== 'boolean' ? shuffled(order, run.seed + index + 1) : order;
  }
  return q;
}

export function answer(run: Session, q: Question, profile: Profile) {
  if (run.feedback) return;
  const choice = run.selected.slice();
  const right =
    choice.length === q.correct.length &&
    q.correct.every((n, i) => (q.kind === 'multi' ? choice.includes(n) : choice[i] === n));
  run.answers.push({ id: q.id, choice, right, points: right ? 3 - run.hints : 0 });
  run.feedback = true;
  profile.total++;
  if (right) {
    if (!profile.mastered.includes(q.id)) profile.mastered.push(q.id);
    profile.missed = profile.missed.filter((id) => id !== q.id);
  } else if (!profile.missed.includes(q.id)) profile.missed.push(q.id);
}

export function ended(run: Session) {
  if (run.mode === 'survival' && run.answers.at(-1)?.right === false) return true;
  return run.answers.length === run.ids.length && run.mode !== 'survival' && run.mode !== 'timed';
}

export function advance(run: Session) {
  if (run.answers.length === run.ids.length) {
    run.ids.push(...shuffled(run.ids.slice(0, new Set(run.ids).size), run.seed + run.ids.length));
  }
  run.order = [];
  run.selected = [];
  run.hints = 0;
  run.feedback = false;
}

export function summarize(run: Session): RecordCard {
  let streak = 0,
    row = 0,
    right = 0,
    points = 0;
  for (const item of run.answers) {
    row = item.right ? row + 1 : 0;
    streak = Math.max(streak, row);
    if (item.right) right++;
    points += item.points;
  }
  const elapsed = run.elapsed + Math.max(0, Date.now() - run.start);
  const seconds = Math.floor((run.mode === 'timed' ? Math.min(180000, elapsed) : elapsed) / 1000);
  return {
    mode: run.mode,
    stage: run.stage,
    date: run.date,
    total: run.answers.length,
    right,
    points,
    seconds,
    streak,
  };
}

export function sync(card: RecordCard) {
  return card.total ? Math.floor((card.right * 1000) / card.total) / 10 : 0;
}
export function finish(profile: Profile, run: Session, questions: Question[]) {
  const card = summarize(run);
  delete profile.runs[slot(run.mode, run.stage)];
  if (!card.total) return card;
  const pct = sync(card);
  profile.history = [card, ...profile.history].slice(0, 50);
  profile.best = Math.max(profile.best, pct);
  profile.streak = Math.max(profile.streak, card.streak);
  profile.completed++;
  if (card.mode === 'daily' && !profile.dailyDates.includes(card.date)) {
    profile.dailyDates = [...profile.dailyDates, card.date].sort().slice(-7);
  }
  const daily = profile.dailyDates;
  const seen = new Set([...profile.mastered, ...profile.missed]);
  const topics = new Set(questions.filter((q) => seen.has(q.id)).map((q) => q.cat));
  const mastered = new Set(profile.mastered);
  const conditions = [
    true,
    card.right < card.total,
    pct >= 80,
    pct === 100 && card.total >= 10,
    questions.filter((q) => q.cat === 'angel').every((q) => mastered.has(q.id)),
    card.mode === 'exam' && pct >= 90,
    card.streak >= 20,
    profile.completed >= 30,
    topics.size === categories.length,
    questions.every((q) => mastered.has(q.id)),
    daily.length === 7 && Date.parse(daily[6]) - Date.parse(daily[0]) === 6 * 86400000,
    pct === 100 &&
      (card.mode === 'secret' ||
        run.answers.every((a) => questions.find((q) => q.id === a.id)?.level === 4)),
  ];
  conditions.forEach((earned, i) => {
    if (earned && !profile.badges.includes(i)) profile.badges.push(i);
  });
  return card;
}
