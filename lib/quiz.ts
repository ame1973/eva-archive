/**
 * EVA quiz — port of the quiz section of the original js/app.js.
 * Question index: data/quiz.json (from data/quiz.js); question text
 * lives in the i18n dictionaries. State is module-level so progress
 * survives route changes, as it did across view switches originally.
 */
import quizData from '../data/quiz.json';
import quizDict from '../data/i18n-quiz.json';
import { esc, eva, t } from './eva';
import { registerExtraDict, type Dict } from './i18n';

/* qz strings ship with this chunk only (see lib/i18n.ts). */
registerExtraDict(quizDict as unknown as Dict);
import { openShare } from './share';
import { EXT_ARROW_SVG } from './icons';
import { localizedPath } from './locale';

interface QuizQuestion {
  cat: string;
  k: string;
  a: number;
  lv: number;
}
interface QuizItem {
  cat: string;
  k: string;
  lv: number;
  opts: number[];
  ans: number;
}

const QUIZ = quizData as QuizQuestion[];
const QUIZCATS: Record<string, string> = {
  mix: 'ui.quizCatMix',
  ep: 'ui.quizCatEp',
  people: 'ui.quizCatPeople',
  angel: 'ui.quizCatAngel',
};

let quizCat = 'mix';
let quizLv = 0;
let quizShuffle = false;
let quizList: QuizItem[] = [];
let quizIdx = 0;
let quizScore = 0;
let quizAnswered = false;
let quizLastAnswer = -1;
let quizFinished = false;
let started = false;

function quizPool(): QuizQuestion[] {
  return QUIZ.filter(
    (q) => (quizCat === 'mix' || q.cat === quizCat) && (quizLv === 0 || q.lv === quizLv),
  );
}

function shuffledArr<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Initialise the quiz if present on this page. Returns a cleanup fn. */
export function initQuiz(): () => void {
  const quizBody = document.getElementById('quizbody');
  const quizProg = document.getElementById('quizprog');
  const quizScoreEl = document.getElementById('quizscore');
  const quizBar = document.getElementById('quizbarfill');
  const quizCatLabel = document.getElementById('quizcat-label');
  const quizShuffleBtn = document.getElementById('quizShuffleBtn');
  const quizShuffleState = document.getElementById('quizShuffleState');
  const quizPoolInfo = document.getElementById('quizPoolInfo');
  if (!quizBody || !quizProg || !quizScoreEl || !quizBar || !quizCatLabel) {
    return () => {};
  }

  function updateQuizControls(): void {
    document.querySelectorAll('.seg button[data-quizcat]').forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        b.getAttribute('data-quizcat') === quizCat ? 'true' : 'false',
      );
    });
    document.querySelectorAll('.seg button[data-quizlv]').forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        parseInt(b.getAttribute('data-quizlv')!, 10) === quizLv ? 'true' : 'false',
      );
    });
    if (quizShuffleBtn) {
      quizShuffleBtn.setAttribute('aria-pressed', quizShuffle ? 'true' : 'false');
      quizShuffleBtn.textContent = t(quizShuffle ? 'qz.shuffleOff' : 'qz.shuffleOn');
    }
    if (quizShuffleState) {
      quizShuffleState.textContent = t(
        quizShuffle ? 'qz.shuffleStateOn' : 'qz.shuffleStateOff',
      );
    }
    if (quizPoolInfo) {
      quizPoolInfo.textContent = t('qz.poolInfo', { n: quizPool().length });
    }
  }

  function startQuiz(cat?: string): void {
    if (cat) quizCat = cat;
    quizFinished = false;
    quizLastAnswer = -1;
    const pool = quizPool();
    const picked = quizShuffle
      ? shuffledArr(pool).slice(0, Math.min(10, pool.length))
      : pool;
    quizList = picked.map((q) => {
      const opts = quizShuffle ? shuffledArr([0, 1, 2, 3]) : [0, 1, 2, 3];
      return { cat: q.cat, k: q.k, lv: q.lv, opts, ans: opts.indexOf(q.a) };
    });
    quizIdx = 0;
    quizScore = 0;
    started = true;
    updateQuizControls();
    renderQuizQ();
  }

  function quizMetaLabel(): void {
    const lvName = quizLv === 0 ? t('qz.lvAll') : t('qz.lv' + quizLv);
    quizCatLabel!.textContent =
      t('ui.quizSystem') + ' // ' + t(QUIZCATS[quizCat]) + ' // ' +
      t('ui.quizDiff', { lv: lvName });
  }

  function renderQuizQ(): void {
    quizAnswered = false;
    const q = quizList[quizIdx];
    quizMetaLabel();
    quizProg!.textContent = t('ui.quizProgress', { i: quizIdx + 1, n: quizList.length });
    quizScoreEl!.textContent = t('ui.quizScore', { s: quizScore });
    quizBar!.style.width = (quizIdx / quizList.length) * 100 + '%';
    let html = '<p class="quizq">' + esc(t(q.k + '.q')) + '</p><div class="quizopts">';
    q.opts.forEach((oi, i) => {
      html +=
        '<button data-opt="' + i + '">' + 'ABCD'[i] + '. ' +
        esc(t(q.k + '.o' + (oi + 1))) + '</button>';
    });
    html += '</div><div class="quizfeed" id="quizfeed" hidden></div>';
    quizBody!.innerHTML = html;
    quizBody!.querySelectorAll('button[data-opt]').forEach((b) => {
      b.addEventListener('click', () =>
        answerQuiz(parseInt(b.getAttribute('data-opt')!, 10)),
      );
    });
  }

  function answerQuiz(i: number): void {
    if (quizAnswered) return;
    quizAnswered = true;
    quizLastAnswer = i;
    const q = quizList[quizIdx];
    const right = i === q.ans;
    if (right) quizScore++;
    quizScoreEl!.textContent = t('ui.quizScore', { s: quizScore });
    quizBar!.style.width = ((quizIdx + 1) / quizList.length) * 100 + '%';
    quizBody!.querySelectorAll('button[data-opt]').forEach((b) => {
      const oi = parseInt(b.getAttribute('data-opt')!, 10);
      (b as HTMLButtonElement).disabled = true;
      if (oi === q.ans) b.classList.add('right');
      else if (oi === i) b.classList.add('wrong');
    });
    const feed = document.getElementById('quizfeed')!;
    const last = quizIdx === quizList.length - 1;
    feed.innerHTML =
      '<p class="verdict-line ' + (right ? 'ok' : 'ng') + '">' +
      esc(right ? t('ui.quizRight') : t('ui.quizWrong', { a: 'ABCD'[q.ans] })) + '</p>' +
      '<p><b>' + esc(t('ui.quizWhy')) + '</b>' + esc(t(q.k + '.why')) + '</p>' +
      '<p><b>' + esc(t('ui.quizSrc')) + '</b>' + esc(t(q.k + '.src')) + '</p>' +
      '<button class="quiznext" id="quiznext">' +
      esc(last ? t('ui.quizResultBtn') : t('ui.quizNext')) + '</button>';
    feed.hidden = false;
    document.getElementById('quiznext')!.addEventListener('click', () => {
      quizIdx++;
      if (quizIdx >= quizList.length) renderQuizResult();
      else renderQuizQ();
    });
  }

  function renderQuizResult(): void {
    quizFinished = true;
    quizMetaLabel();
    quizProg!.textContent = t('ui.quizDone');
    quizScoreEl!.textContent = t('ui.quizScoreTotal', { s: quizScore, n: quizList.length });
    quizBar!.style.width = '100%';
    const pct = quizList.length ? quizScore / quizList.length : 0;
    let msg: string;
    if (pct === 1) msg = t('qz.resPerfect');
    else if (pct >= 0.75) msg = t('qz.resGood');
    else if (pct >= 0.5) msg = t('qz.resPass');
    else msg = t('qz.resLow');
    quizBody!.innerHTML =
      '<div class="quizresult"><div class="big-score">' + quizScore + ' / ' +
      quizList.length + '</div><p>' + esc(msg) +
      '</p><button class="quiznext" id="quizrestart">' +
      esc(t(quizShuffle ? 'qz.reshuffle' : 'ui.quizRestart')) +
      '</button> <button class="sharebtn" id="quizshare">&gt; ' +
      esc(t('qz.shareResult')) + ' ' + EXT_ARROW_SVG + '</button></div>';
    document
      .getElementById('quizrestart')!
      .addEventListener('click', () => startQuiz());
    document.getElementById('quizshare')!.addEventListener('click', () => {
      const score = quizScore + ' / ' + quizList.length;
      void openShare({
        section: 'quiz',
        title: score,
        excerpt: msg,
        quote: score,
        image: null,
        url: 'https://eva.huanxiang.io' + localizedPath('/quiz/', eva.lang),
      });
    });
  }

  document.querySelectorAll('.seg button[data-quizcat]').forEach((b) => {
    b.addEventListener('click', () => startQuiz(b.getAttribute('data-quizcat')!));
  });
  document.querySelectorAll('.seg button[data-quizlv]').forEach((b) => {
    b.addEventListener('click', () => {
      quizLv = parseInt(b.getAttribute('data-quizlv')!, 10);
      startQuiz();
    });
  });
  if (quizShuffleBtn) {
    quizShuffleBtn.addEventListener('click', () => {
      quizShuffle = !quizShuffle;
      startQuiz();
    });
  }

  const onLang = () => {
    updateQuizControls();
    if (quizFinished) renderQuizResult();
    else if (quizList.length) {
      const wasAnswered = quizAnswered;
      const lastAns = quizLastAnswer;
      if (wasAnswered && lastAns === quizList[quizIdx].ans) quizScore--;
      renderQuizQ();
      if (wasAnswered && lastAns >= 0) answerQuiz(lastAns);
    }
  };
  eva.onLangCallbacks.add(onLang);

  if (!started) startQuiz('mix');
  else {
    updateQuizControls();
    if (quizFinished) renderQuizResult();
    else {
      const wasAnswered = quizAnswered;
      const lastAns = quizLastAnswer;
      if (wasAnswered && lastAns === quizList[quizIdx].ans) quizScore--;
      renderQuizQ();
      if (wasAnswered && lastAns >= 0) answerQuiz(lastAns);
    }
  }

  return () => {
    eva.onLangCallbacks.delete(onLang);
  };
}
