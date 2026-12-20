import { escHtml as esc, eva, t } from './eva';
import { localizedPath, type Lang } from './locale';
import { fetchDataJson } from './data-base';
import { downloadShare, openShare, type ShareData } from './share';
import { categories, modes, stages, type Mode, type Question, type QuizData } from './quiz/types';
import {
  advance,
  answer,
  current,
  ended,
  finish,
  pool,
  readProfile,
  shuffled,
  start,
  slot,
  storageKey,
  summarize,
  sync,
  today,
  type Profile,
  type RecordCard,
  type Session,
} from './quiz/session';
import { playMelody } from './quiz/media';
import '../src/styles/quiz.css';

const clock = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
const grades = ['SSS', 'SS', 'S', 'A', 'B', 'C', 'D', 'E'];
const thresholds = [100, 95, 90, 80, 70, 60, 40, 0];

function button(action: string, label: string, style = '', disabled = false) {
  return `<button type="button" data-action="${esc(action)}" class="${style}" ${disabled ? 'disabled' : ''}>${label}</button>`;
}
function metric(name: string, value: string | number) {
  return `<div><small>${name}</small><strong>${value}</strong></div>`;
}

export function initQuiz(): () => void {
  const root = document.querySelector<HTMLElement>('#quizbody')!;
  const abort = new AbortController();
  const events = { signal: abort.signal };
  let data: QuizData;
  let bank: Map<string, Question>;
  let profile: Profile;
  let language: Lang;
  let request = 0;
  let volatile = false;
  let run: Session | undefined;
  let result: RecordCard | undefined;
  let awards: number[] = [];
  let page = 'dashboard';
  let personality = 0;
  let traits: number[] = [];
  let sound: AudioContext | undefined;
  let shareData: ShareData | undefined;
  const label = (key: string) => esc(data.labels[key]);
  const back = () => button('home', '‹ ' + label('back'), 'q-back');
  const rank = (card: RecordCard) => thresholds.findIndex((min) => sync(card) >= min);
  const quantity = (count: number) => label('quantity').replace('{n}', String(count));
  const visibleStage = () => (eva.showSpoilers ? profile.settings.stage : 0);

  function makeShare(title: string, quote: string, caption: string, invite: string): ShareData {
    return {
      section: 'quiz',
      title,
      quote,
      excerpt: invite,
      caption: caption + '\n\n' + invite,
      image: null,
      url: 'https://eva.huanxiang.io' + localizedPath('/quiz/', language),
    };
  }

  function scoreShare(card: RecordCard, grade: string) {
    const pct = sync(card);
    const { labels } = data;
    const score = card.right + '/' + card.total;
    const mode = labels[card.mode];
    const time = clock(card.seconds);
    let invite = labels.inviteTry;
    if (card.mode === 'daily') invite = labels.inviteDaily;
    else if (pct === 100) invite = labels.invitePerfect;
    else if (pct >= 80) invite = labels.inviteHigh;
    else if (pct < 60) invite = labels.inviteTrain;
    const caption = labels.copyScore
      .replace('{mode}', mode)
      .replace('{score}', score)
      .replace('{sync}', pct + '%')
      .replace('{time}', time);
    return makeShare(
      `EVA · ${mode} / ${labels.hits} ${score} · ${time}`,
      `${labels.sync} ${pct}%\n${grade}`,
      caption,
      invite,
    );
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(profile));
      volatile = false;
    } catch {
      volatile = true;
    }
  }
  function suspend() {
    if (run && !result && run.mode !== 'timed') {
      run.elapsed += Date.now() - run.start;
      run.start = Date.now();
    }
    save();
  }

  function select(
    field: string,
    caption: string,
    keys: readonly string[],
    value: string | number,
    optionText = label,
    numeric = false,
  ) {
    return `<label class="q-field">${label(caption)}
      <select data-field="${field}">${keys
        .map((k, i) => {
          const v = String(numeric ? i : k);
          return `<option value="${esc(v)}" ${String(value) === v ? 'selected' : ''}>${optionText(k)}</option>`;
        })
        .join('')}</select></label>`;
  }
  function available(mode: Mode) {
    return pool(mode, data.questions, profile);
  }
  function pending(mode: Mode) {
    const item = profile.runs[slot(mode, visibleStage())];
    if (!item || (mode === 'daily' && item.date !== today())) return;
    return item;
  }
  function dashboard() {
    const s = profile.settings;
    const kinds = ['any', ...new Set(data.questions.map((q) => q.kind))];
    const count = available('practice').length;
    const amount = Math.min(s.count || count, count);
    const daily = profile.history.find(
      (c) => c.mode === 'daily' && c.date === today() && c.stage === s.stage,
    );
    const resume = (mode: Mode) => {
      const item = pending(mode);
      return item ? label('resume') + ' · ' + item.answers.length + ' / ' + item.ids.length : '';
    };
    const tiles = modes
      .slice(2)
      .map((mode) => {
        const n = available(mode).length;
        const size = mode === 'exam' ? Math.min(30, n) : n;
        const note = resume(mode) || label(mode + 'Info');
        const action = pending(mode) ? 'resume:' : 'mode:';
        const badge = mode === 'survival' ? '∞' : mode === 'timed' ? '03:00' : String(size);
        return button(
          action + mode,
          `<span>${label(mode)}<small>${note}</small></span><b>${badge}</b>`,
          'q-tile',
          !n && !pending(mode),
        );
      })
      .join('');
    const paused = pending('practice')
      ? button('resume:practice', resume('practice'), 'q-resume')
      : '';
    return `<div class="q-top">
        ${select('stage', 'stage', eva.showSpoilers ? stages : stages.slice(0, 1), s.stage, label, true)}
        <div class="q-stats">${metric(label('best'), profile.best + '%')}${metric(label('total'), profile.total)}
          ${metric(label('streak'), profile.streak)}${metric(label('badges'), profile.badges.length + ' / 12')}</div>
      </div>
      <section class="q-daily">
        <small>${today()} UTC · ${quantity(10)}</small>
        <h3>${label('daily')}${daily ? ' · ' + sync(daily) + '%' : ''}</h3>
        <p>${label('dailyInfo')}</p>
        ${button('mode:daily', (resume('daily') || label(daily ? 'retry' : 'go')) + ' ›', 'q-primary')}
      </section>
      <div class="q-grid">
        <section class="q-practice">
          <h3>${label('practice')} <small>${quantity(count)}</small></h3>
          ${select('category', 'topic', ['mix', ...categories], s.category, (k) => label(k) + ' (' + data.questions.filter((q) => q.stage <= s.stage && (k === 'mix' || k === q.cat)).length + ')')}
          <div class="q-fields">
            ${select('level', 'level', ['any', 'lv1', 'lv2', 'lv3', 'lv4'], s.level, label, true)}
            ${select('count', 'size', ['10', '20', '30', '0'], s.count, (k) => (k === '0' ? label('allCount') : k))}
          </div>
          ${select('kind', 'kind', kinds, s.kind)}
          <label class="q-check"><input type="checkbox" data-field="shuffle" ${s.shuffle ? 'checked' : ''}> ${label('shuffle')}</label>
          ${paused}
          ${button('start:practice', count ? label('go') + ' · ' + quantity(amount) + ' ›' : label('none'), 'q-primary', !count)}
        </section>
        <section><h3>${label('mode')}</h3><div class="q-tiles">${tiles}</div></section>
      </div>
      <div class="q-actions">
        ${button('badges', label('badges') + ' · ' + profile.badges.length + '/12')}
        ${button('history', label('history'))}
        ${button('fun', label('fun') + ' ›')}
      </div>`;
  }

  function resource(q: Question) {
    if (visibleStage() < stages.length - 1) return '';
    return `<a class="q-link" href="${esc(localizedPath(q.path, language))}" target="_blank" rel="noopener">${label('related')} · ${label(q.cat)} ↗</a>`;
  }
  const choiceText = (q: Question, indices: number[]) =>
    indices
      .map((n, i) => (q.pairs ? esc(q.pairs[i]) + ' → ' : '') + esc(q.options[n]))
      .join(q.kind === 'order' ? ' → ' : ' / ');

  function issue(index: number, kind: string) {
    return `<div class="q-issue"><b>${String(index).padStart(2, '0')}</b>
      <div><span lang="en">QUESTION</span><strong>${kind}</strong></div></div>`;
  }

  function monitor(session: Session, score: RecordCard, q: Question, index: number) {
    const { answers, mode } = session;
    const chain = answers.length - 1 - answers.findLastIndex((answer) => !answer.right);
    const pct = sync(score);
    let heading = label('monitor');
    let detail = '';
    switch (mode) {
      case 'daily':
        heading = label('dailyBrief');
        detail = esc(session.date) + ' UTC';
        break;
      case 'exam':
        heading = label('assessment');
        detail = label(stages[session.stage]);
        break;
      case 'timed':
        heading = label('battery');
        detail = '<strong id="q-time" role="timer"></strong>';
        break;
      case 'survival':
        heading = label('signal');
        detail = `<span class="q-signal" aria-hidden="true"></span>${label('streak')} · ${score.streak}`;
        break;
      case 'battle':
        heading = label('target');
        detail = `<strong class="q-target">#${String(q.angel).padStart(2, '0')}</strong>`;
        break;
      case 'secret':
        heading = label('classified');
        detail = label('lv' + q.level);
        break;
      case 'review':
        heading = label('repaired');
        detail = score.right + ' / ' + session.ids.length;
        break;
      case 'full':
        heading = label('phase');
        detail = Math.ceil(index / 10) + ' / ' + Math.ceil(session.ids.length / 10);
        break;
    }
    const status = session.feedback ? (answers.at(-1)!.right ? 'q-hit' : 'q-miss') : '';
    return `<aside class="q-monitor ${status}">
      <div class="q-monitor-head"><b>MAGI</b><span>${heading}</span></div>
      ${detail ? `<div class="q-detail"><span class="q-compact-label">${heading}</span>${detail}</div>` : ''}
      <div class="q-dial" style="--rate:${pct}%">
        <div class="q-meter"><small>${label('sync')}</small>
          <strong>${score.total ? pct + '<em>%</em>' : '—'}</strong></div>
      </div>
      <div class="q-stats">${metric(label('hits'), score.total ? score.right + '/' + score.total : '0')}
        ${metric(label('chain'), chain)}${metric(label('points'), score.points)}</div>
    </aside>`;
  }

  function answerLog(session: Session, index: number, open: boolean) {
    const { answers, ids } = session;
    const offset = Math.floor((index - 1) / 10) * 10;
    const length = open ? 10 : Math.min(10, ids.length - offset);
    const cells = Array.from({ length }, (_, i) => {
      const n = offset + i;
      const answer = answers[n];
      const active = n + 1 === index;
      let state = active ? 'current' : '';
      if (answer) state = answer.right ? 'hit' : 'miss';
      const mark = answer ? (answer.right ? '✓' : '×') : '';
      return `<li class="${state}"${active ? ' aria-current="step"' : ''}>
        <span>${String(n + 1).padStart(2, '0')}</span>${mark}</li>`;
    });
    return `<div class="q-log">
      <div>${label('record')} <span>${label('answered')} ${answers.length}${open ? '' : ' / ' + ids.length}</span></div>
      ${!open && ids.length > 10 ? `<progress aria-label="${label('answered')}" value="${answers.length}" max="${ids.length}"></progress>` : ''}
      <ol>${cells.join('')}</ol></div>`;
  }

  function questionView(session: Session) {
    const q = current(session, bank);
    const { mode, feedback, answers, selected, hints } = session;
    const score = summarize(session);
    const open = mode === 'survival' || mode === 'timed';
    const chooseMany = ['order', 'pair', 'multi'].includes(q.kind);
    const index = answers.length + (feedback ? 0 : 1);
    const needed = q.kind === 'multi' ? 1 : q.correct.length;
    const hint = q.clues
      ?.slice(0, hints + 1)
      .map((c) => '<li>' + esc(c) + '</li>')
      .join('');
    const media = q.image
      ? `<div class="q-screen"><img class="q-photo" src="${esc(q.image)}" alt="${label('image')}"></div>`
      : q.melody
        ? `<div class="q-audio">${button('play', '▶ ' + label('play'))}
            <span aria-hidden="true">${q.melody.map((note) => `<i style="height:${Math.max(8, note - 32)}px"></i>`).join('')}</span></div>`
        : '';
    const options = session.order
      .map((n, i) => {
        const position = selected.indexOf(n);
        const state = feedback
          ? q.correct.includes(n)
            ? 'right'
            : position >= 0
              ? 'wrong'
              : ''
          : '';
        const prefix = position >= 0 && chooseMany ? position + 1 : 'ABCD'[i];
        return `<button data-opt="${n}" aria-pressed="${position >= 0}" class="${state}" ${feedback ? 'disabled' : ''}>
        <b>${prefix}</b><span>${esc(q.options[n])}</span></button>`;
      })
      .join('');
    let footer = '';
    if (feedback) {
      const { right, points } = answers.at(-1)!;
      footer = `<div class="quizfeed ${right ? 'q-hit' : 'q-miss'}" id="quizfeed" tabindex="-1">
        <p class="verdict-line ${right ? 'ok' : 'ng'}">${right ? esc(t('ui.quizRight')) + ' +' + points : label('correct') + ' · ' + choiceText(q, q.correct)}</p>
        <p>${esc(q.why)}</p><small>${esc(t('ui.quizSrc'))} ${esc(q.source)}</small>
        <div>${resource(q)}</div>
        ${button('next', esc(t(ended(session) ? 'ui.quizResultBtn' : 'ui.quizNext')), 'q-primary')}
      </div>`;
    } else if (chooseMany) {
      footer = `<div class="q-actions">${button('clear', label('undo'), '', !selected.length)}
        ${button('submit', label('send'), 'q-primary', selected.length < needed)}</div>`;
    }
    return `<div class="q-actions">${back()}${open ? button('finish', label('endRun')) : ''}</div>
      <div class="quizbox q-run" data-mode="${mode}">
        <div class="quizmeta"><strong>${label(mode)}</strong><span>${label(q.cat)} · ${label('lv' + q.level)}</span>
          ${open ? '' : `<span class="q-index">${index} / ${session.ids.length}</span>`}</div>
        <div class="q-console"><div class="q-task">
        ${issue(index, label(q.kind))}
        <h3 class="quizq">${esc(q.prompt)}</h3>
        ${media}
        ${q.fallback ? '<details class="q-fallback"><summary>' + label('textHint') + '</summary>' + esc(q.fallback) + '</details>' : ''}
        ${q.pairs ? '<ol class="q-pairs">' + q.pairs.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ol>' : ''}
        ${hint ? '<ol class="q-clues">' + hint + '</ol>' + (!feedback && hints < 2 ? button('hint', label('hint') + ' (−1)') : '') : ''}
        <div class="quizopts">${options}</div>${footer}
        </div>${monitor(session, score, q, index)}</div>
        ${answerLog(session, index, open)}
      </div>`;
  }

  function badgeNames() {
    return [
      label('goal0'),
      label('goal1'),
      label('sync') + ' ≥ 80%',
      '100% · ≥ ' + quantity(10),
      label('angel') + ' 30 / 30',
      label('exam') + ' ≥ 90%',
      label('streak') + ' ≥ 20',
      '30 × ' + label('report'),
      label('goal8'),
      '300 / 300',
      label('goal10'),
      label('secret') + ' · 100%',
    ];
  }
  function badges() {
    const goals = badgeNames();
    return (
      '<div class="q-medals">' +
      goals
        .map(
          (goal, i) => `<div class="${profile.badges.includes(i) ? 'earned' : ''}">
      <b>${profile.badges.includes(i) ? '✓' : '◇'} ${label('a' + i)}</b><small>${goal}</small></div>`,
        )
        .join('') +
      '</div>'
    );
  }
  function history() {
    return (
      profile.history
        .map(
          (card) => `<div class="q-row"><span>${esc(card.date)} · ${label(card.mode)}</span>
      <strong>${card.right}/${card.total} · ${sync(card)}% · ${clock(card.seconds)}</strong></div>`,
        )
        .join('') || label('empty')
    );
  }
  function report(card: RecordCard, session: Session) {
    const pct = sync(card);
    const grade = grades[rank(card)] + ' · ' + data.labels['rank' + rank(card)];
    const stats = categories
      .map((cat) => {
        const list = session.answers.filter((a) => bank.get(a.id)?.cat === cat);
        const right = list.filter((a) => a.right).length;
        if (!list.length) return '';
        return `<div class="q-breakdown"><span>${label(cat)}</span><progress aria-label="${label(cat)}" value="${right}" max="${list.length}"></progress><b>${right}/${list.length}</b></div>`;
      })
      .join('');
    const misses = session.answers.filter((a) => !a.right);
    const reading = new Map<string, Question>();
    for (const miss of misses) {
      const q = bank.get(miss.id)!;
      if (!reading.has(q.cat)) reading.set(q.cat, q);
    }
    const recommendations = [...reading.values()].map(resource).filter(Boolean);
    const review = misses
      .map((a) => {
        const q = bank.get(a.id)!;
        return `<article><h4>${esc(q.prompt)}</h4><p>${label('yours')} · ${choiceText(q, a.choice)}</p>
        <p><b>${label('correct')} · ${choiceText(q, q.correct)}</b></p><p>${esc(q.why)}</p>${resource(q)}</article>`;
      })
      .join('');
    const votes = ['MELCHIOR', 'BALTHASAR', 'CASPER']
      .map((name, i) => {
        const pass = pct >= [50, 60, 80][i];
        const verdict = pass ? '✓ ' + label('yes') : '× ' + label('no');
        return `<div>${name} <b class="${pass ? 'ok' : 'ng'}">${verdict}</b></div>`;
      })
      .join('');
    shareData = scoreShare(card, grade);
    return `${back()}<section class="quizbox quizresult">
      <div class="quizmeta"><strong>${label(card.mode)}</strong>${label('report')}</div>
      <div class="q-report">
      <div class="q-results">
        <div><small>${label('sync')}</small><div class="big-score">${pct}%</div><h3>${esc(grade)}</h3></div>
        <div class="q-stats">${metric(label('hits'), card.right + '/' + card.total)}${metric(label('time'), clock(card.seconds))}
        ${metric(label('streak'), card.streak)}${metric(label('points'), card.points)}${metric(label('best'), profile.best + '%')}</div>
      </div>
      <div class="q-analysis">
        <div><h3>${label('performance')}</h3>${stats || label('empty')}</div>
        <div class="q-votes"><h3>${label('decision')}</h3>${votes}
          <strong>${label(pct >= 60 ? 'deploy' : 'train')}</strong>
          ${awards.map((i) => '<span class="q-award">✦ ' + label('a' + i) + '</span>').join('')}
        </div>
      </div>
      ${review ? '<details class="q-review"><summary>' + label('wrong') + ' · ' + misses.length + '</summary>' + review + '</details>' : ''}
      ${recommendations.length ? '<div class="q-reading">' + recommendations.join('') + '</div>' : ''}
      <div class="q-actions">${button('start:' + card.mode, label('retry'), 'q-primary', !available(card.mode).length)}
        ${misses.length ? button('start:review', label('review')) : ''}${sharing()}</div></div></section>`;
  }
  function sharing() {
    return button('download', label('download')) + button('share', label('share') + ' ↗');
  }
  function fun() {
    const availableTests = visibleStage() >= 6 ? 6 : visibleStage() >= 3 ? 5 : 4;
    return (
      '<div class="q-tiles">' +
      Array.from({ length: availableTests }, (_, i) =>
        button('test:' + i, label('p' + i) + ' ›', 'q-tile'),
      ).join('') +
      '</div>'
    );
  }
  function scenario() {
    const title = label('p' + personality);
    if (traits.length === 5) {
      const counts = [0, 1, 2].map((i) => traits.filter((x) => x === i).length);
      const winner = traits.find((n) => counts[n] === Math.max(...counts))!;
      const value = data.labels['r' + personality].split('／')[winner];
      const test = data.labels['p' + personality];
      const caption = data.labels.copyTrait.replace('{test}', test).replace('{result}', value);
      shareData = makeShare(test, value, caption, data.labels.inviteTrait);
      return `${back()}<div class="quizbox quizresult q-trait"><small>${title}</small><h3>${esc(value)}</h3>
        <p>${label('trait' + winner)}</p><div class="q-actions">${button('fun', label('fun'))}${sharing()}</div></div>`;
    }
    const i = (traits.length + personality + 7) % 8;
    const prompt = traits.length === 0 ? 'self' + personality : 's' + i;
    const options = data.labels[traits.length === 0 ? 'prefs' + personality : 'o' + i].split('／');
    return `${back()}<div class="quizbox q-trait">
      ${issue(traits.length + 1, title + ' · ' + (traits.length + 1) + ' / 5')}
      <h3 class="quizq">${label(prompt)}</h3><div class="quizopts">${shuffled([0, 1, 2], i + 40)
        .map((n, index) => button('trait:' + n, `<b>${'ABC'[index]}</b><span>${esc(options[n])}</span>`))
        .join('')}</div></div>`;
  }

  function render(focus = true) {
    const focused = document.activeElement as HTMLElement | null;
    const field = focused?.dataset.field;
    const opt = focused?.dataset.opt;
    const panels: Record<string, () => string> = { history, badges, fun };
    shareData = undefined;
    let html: string;
    if (page === 'question' && run) html = questionView(run);
    else if (result && run) html = report(result, run);
    else if (page === 'scenario') html = scenario();
    else if (panels[page]) html = back() + '<h3>' + label(page) + '</h3>' + panels[page]();
    else html = dashboard();
    root.innerHTML = (volatile ? '<p role="status">' + label('volatile') + '</p>' : '') + html;
    root.setAttribute('aria-busy', 'false');
    const img = root.querySelector<HTMLImageElement>('.q-photo');
    if (img) {
      const fallback = root.querySelector<HTMLDetailsElement>('.q-fallback');
      img.onerror = () => {
        img.closest('.q-screen')?.remove();
        if (fallback) fallback.open = true;
      };
    }
    if (focus) {
      const target = root.querySelector<HTMLElement>('#quizfeed') || root;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: target === root ? 'start' : 'nearest', behavior: 'instant' });
    } else if (field || opt) {
      root
        .querySelector<HTMLElement>(
          field ? '[data-field="' + field + '"]' : '[data-opt="' + opt + '"]',
        )
        ?.focus({ preventScroll: true });
    }
    tick();
  }

  function complete() {
    if (!run || result) return;
    void sound?.close();
    sound = undefined;
    const previous = profile.badges.slice();
    result = finish(profile, run, data.questions);
    awards = profile.badges.filter((i) => !previous.includes(i));
    page = 'result';
    save();
    render();
  }
  function tick() {
    if (page !== 'question' || run?.mode !== 'timed') return;
    const left = Math.ceil((run.start + 180000 - Date.now()) / 1000);
    if (left <= 0) return complete();
    const timer = root.querySelector('#q-time');
    if (timer) {
      timer.textContent = clock(left);
      timer.closest('.q-monitor')?.classList.toggle('q-low', left <= 30);
    }
  }
  function home() {
    if (run && !result) suspend();
    void sound?.close();
    sound = undefined;
    run = undefined;
    result = undefined;
    page = 'dashboard';
    render();
  }
  function launch(mode: Mode, resume: boolean) {
    const previous = resume ? pending(mode) : undefined;
    if (!previous && !available(mode).length) return;
    run = previous || start(mode, data.questions, profile);
    if (mode !== 'timed') run.start = Date.now();
    profile.runs[slot(mode, run.stage)] = run;
    page = 'question';
    result = undefined;
    save();
    render();
  }
  function interact(action: string, option?: string) {
    if (!run || result) return;
    if (run.mode === 'timed' && Date.now() >= run.start + 180000) return complete();
    const q = current(run, bank);
    const needsSubmit = ['order', 'multi', 'pair'].includes(q.kind);
    let focus = true;
    if (action === 'play' && q.melody) {
      try {
        void sound?.close();
        sound = playMelody(q.melody);
      } catch {
        root.querySelector('details')?.setAttribute('open', '');
      }
      return;
    }
    if (action === 'finish') return complete();
    if (action === 'next' && run.feedback) {
      void sound?.close();
      sound = undefined;
      if (ended(run)) return complete();
      advance(run);
    } else if (!run.feedback) {
      if (action === 'hint' && run.hints < 2) run.hints++;
      if (action === 'clear') run.selected = [];
      if (option !== undefined) {
        const n = Number(option);
        if (run.selected.includes(n)) run.selected = run.selected.filter((x) => x !== n);
        else run.selected.push(n);
        focus = !needsSubmit;
      }
      if (action === 'submit' || (option !== undefined && !needsSubmit)) {
        answer(run, q, profile);
      }
    }
    save();
    render(focus);
  }
  root.addEventListener(
    'click',
    async (event) => {
      const btn = (event.target as Element).closest('button');
      if (!btn || btn.disabled) return;
      const [action, param] = (btn.dataset.action || '').split(':');
      if (action === 'load') {
        void loadBank();
        return;
      }
      if (!data) return;
      switch (action) {
        case 'home':
          return home();
        case 'history':
        case 'badges':
        case 'fun':
          page = action;
          render();
          return;
        case 'mode':
        case 'resume':
        case 'start':
          return launch(param as Mode, action !== 'start');
        case 'test':
          personality = Number(param);
          traits = [];
          page = 'scenario';
          render();
          return;
        case 'trait':
          traits.push(Number(param));
          render();
          return;
        case 'download':
          if (!shareData) return;
          btn.disabled = true;
          try {
            const saved = await downloadShare(shareData);
            if (!saved && btn.isConnected) await openShare(shareData);
          } finally {
            btn.disabled = false;
          }
          return;
        case 'share':
          if (shareData) void openShare(shareData);
          return;
        default:
          interact(action, btn.dataset.opt);
      }
    },
    events,
  );
  root.addEventListener(
    'change',
    (event) => {
      const input = event.target as HTMLInputElement;
      const key = input.dataset.field;
      if (!key) return;
      const s = profile.settings;
      if (key === 'stage' || key === 'count' || key === 'level') s[key] = Number(input.value);
      if (key === 'category' || key === 'kind') s[key] = input.value;
      if (key === 'shuffle') s.shuffle = input.checked;
      save();
      render(false);
    },
    events,
  );
  document.getElementById('spoilToggle')?.addEventListener(
    'click',
    () => {
      if (!profile) return;
      if (!eva.showSpoilers) {
        profile.settings.stage = 0;
        home();
      } else render(false);
    },
    events,
  );

  async function loadBank() {
    const lang = eva.lang;
    const id = ++request;
    if (
      lang === language &&
      data &&
      root.querySelector('[data-action]:not([data-action="load"])')
    ) {
      root.setAttribute('aria-busy', 'false');
      return;
    }
    root.setAttribute('aria-busy', 'true');
    try {
      const next = await fetchDataJson<QuizData>('quiz/' + lang + '.json', 'quiz');
      if (id !== request || abort.signal.aborted) return;
      language = lang;
      data = next;
      bank = new Map(data.questions.map((q) => [q.id, q]));
      profile ??= readProfile(bank, stages.length - 1);
      if (!eva.showSpoilers) profile.settings.stage = 0;
      render(false);
    } catch (error) {
      if (abort.signal.aborted || id !== request) return;
      console.error(error);
      root.innerHTML = button('load', esc(t('ui.quizRestart')));
      root.setAttribute('aria-busy', 'false');
    }
  }
  void loadBank();
  eva.onLangCallbacks.add(loadBank);
  const timer = window.setInterval(tick, 500);
  window.addEventListener(
    'pagehide',
    () => {
      if (run && !result) suspend();
    },
    events,
  );
  return () => {
    if (run && !result) suspend();
    abort.abort();
    window.clearInterval(timer);
    void sound?.close();
    eva.onLangCallbacks.delete(loadBank);
  };
}
