// app.js — screens and game flow. Logic lives in game.js, data access in firebase.js.
import { pickCharts, createGame, validateNickname, ROUNDS, MIN_ROUND_MS, ROUND_TIME_LIMIT_MS } from './game.js';
import { loadPool } from './charts.js';
import { createGameChart } from './chart.js';
import { unlockAudio, sfx, isMuted, setMuted } from './sound.js';
import * as fb from './firebase.js';

const NICK_KEY = 'updown.nickname';
const AUTO_NEXT_MS = 2000;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (id) => document.getElementById(id);
const el = {
  muteBtn: $('muteBtn'),
  nickForm: $('nickForm'), nickInput: $('nickInput'), nickNote: $('nickNote'), nickError: $('nickError'),
  startBtn: $('startBtn'), onlineStatus: $('onlineStatus'),
  hudRound: $('hudRound'), hudScore: $('hudScore'), hudStreak: $('hudStreak'), hudTimer: $('hudTimer'),
  chart: $('chart'), chartWrap: document.querySelector('.chart-wrap'), flash: $('flash'), floatScore: $('floatScore'),
  upBtn: $('upBtn'), downBtn: $('downBtn'), nextBtn: $('nextBtn'),
  finalScore: $('finalScore'), finalCorrect: $('finalCorrect'), finalStreak: $('finalStreak'), saveStatus: $('saveStatus'),
  againBtn: $('againBtn'),
  lbList: $('lbList'), lbStatus: $('lbStatus'),
  confetti: $('confetti'),
};

// ---------- app state ----------
const app = {
  pool: null,
  chart: null,
  game: null,
  myBest: null,          // { nickname, score } from Firestore, or null
  nicknameLocked: false,
  runStartedAt: null,
  roundStartedAt: 0,
  phase: 'idle',         // 'idle' | 'guessing' | 'revealing' | 'result'
  timerId: null,
  autoNextId: null,
};

// ---------- screens ----------
function show(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  if (name === 'leaderboard') renderLeaderboard();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('[data-goto]').forEach((b) =>
  b.addEventListener('click', () => { sfx.click(); show(b.dataset.goto); }));

// ---------- mute ----------
function renderMute() {
  el.muteBtn.textContent = isMuted() ? '🔇' : '🔊';
  el.muteBtn.setAttribute('aria-pressed', String(isMuted()));
}
el.muteBtn.addEventListener('click', () => { setMuted(!isMuted()); renderMute(); });
renderMute();

// ---------- boot ----------
async function boot() {
  el.nickInput.value = localStorage.getItem(NICK_KEY) ?? '';
  el.startBtn.disabled = true;
  el.onlineStatus.textContent = 'טוען…';

  const [poolResult, uid] = await Promise.all([
    loadPool().then((p) => ({ ok: true, p }), (e) => ({ ok: false, e })),
    fb.init(),
  ]);

  if (!poolResult.ok) {
    console.error('[app] chart pool failed', poolResult.e);
    el.onlineStatus.textContent = 'שגיאה בטעינת הגרפים. רעננו את העמוד.';
    return;
  }
  app.pool = poolResult.p;
  el.startBtn.disabled = false;

  if (!uid) {
    el.onlineStatus.textContent = fb.isConfigured()
      ? 'אין חיבור לשרת. אפשר לשחק, אבל התוצאה לא תישמר.'
      : 'מצב לא מקוון (Firebase לא הוגדר). אפשר לשחק, בלי לוח מובילים.';
    return;
  }
  try {
    app.myBest = await fb.getMyScore();
  } catch (e) {
    console.warn('[app] could not read my score', e);
  }
  if (app.myBest) {
    app.nicknameLocked = true;
    el.nickInput.value = app.myBest.nickname;
    el.nickInput.readOnly = true;
    el.nickNote.textContent = `הכינוי שלך נעול. השיא שלך: ${app.myBest.score}`;
  }
  el.onlineStatus.textContent = 'מחובר ✓';
}

// ---------- start ----------
el.nickForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const v = validateNickname(el.nickInput.value);
  if (!v.ok) { el.nickError.textContent = v.error; el.nickInput.focus(); return; }
  el.nickError.textContent = '';
  localStorage.setItem(NICK_KEY, v.value);
  unlockAudio();          // user gesture → allowed to create AudioContext
  sfx.click();
  await startGame();
});
el.againBtn.addEventListener('click', () => { unlockAudio(); sfx.click(); startGame(); });

async function startGame() {
  el.startBtn.disabled = true;
  el.againBtn.disabled = true;
  try {
    app.runStartedAt = null;
    if (fb.ready()) {
      try {
        app.runStartedAt = await fb.startRun();
      } catch (e) {
        console.warn('[app] startRun failed; this game will not be saved', e);
      }
    }
    app.game = createGame(pickCharts(app.pool.charts, ROUNDS));
    show('game');
    if (!app.chart) app.chart = createGameChart(el.chart);
    startRound();
  } finally {
    el.startBtn.disabled = false;
    el.againBtn.disabled = false;
  }
}

// ---------- rounds ----------
function renderHud() {
  const s = app.game.state;
  el.hudRound.textContent = String(Math.min(s.round + 1, ROUNDS));
  el.hudScore.textContent = String(s.score);
  el.hudStreak.textContent = String(s.streak);
}

function setGuessEnabled(on) {
  el.upBtn.disabled = !on;
  el.downBtn.disabled = !on;
}

function startRound() {
  clearTimeout(app.autoNextId);
  el.nextBtn.hidden = true;
  el.upBtn.hidden = false;
  el.downBtn.hidden = false;
  el.floatScore.className = 'float-score';
  el.floatScore.textContent = '';
  renderHud();
  app.chart.show(app.game.current, app.pool);
  app.phase = 'guessing';
  app.roundStartedAt = performance.now();
  setGuessEnabled(true);
  startTimer();
}

function startTimer() {
  clearInterval(app.timerId);
  const deadline = performance.now() + ROUND_TIME_LIMIT_MS;
  const tick = () => {
    const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    el.hudTimer.textContent = String(left);
    el.hudTimer.parentElement.classList.toggle('low', left <= 5);
    if (left <= 0) { clearInterval(app.timerId); onGuess(null); }
  };
  tick();
  app.timerId = setInterval(tick, 250);
}

async function onGuess(guess) {
  if (app.phase !== 'guessing') return;
  app.phase = 'revealing';
  clearInterval(app.timerId);
  setGuessEnabled(false);

  const chart = app.game.current;
  const correct = app.game.answer(guess);

  await app.chart.reveal(chart.future, {
    stepMs: reducedMotion ? 40 : 110,
    onTick: (_, isUp) => sfx.tick(isUp),
  });

  // feedback
  renderHud();
  el.flash.className = 'flash';
  void el.flash.offsetWidth;                // restart CSS animation
  el.flash.className = `flash ${correct ? 'win' : 'lose'}`;
  el.floatScore.textContent = correct ? '+100' : guess === null ? 'נגמר הזמן' : '✗';
  el.floatScore.style.color = correct ? 'var(--up)' : 'var(--down)';
  el.floatScore.className = 'float-score';
  void el.floatScore.offsetWidth;
  el.floatScore.className = 'float-score show';
  if (correct) {
    sfx.win();
    if (app.game.state.streak >= 3) confetti();
  } else {
    sfx.lose();
    if (!reducedMotion) {
      el.chartWrap.classList.remove('shake');
      void el.chartWrap.offsetWidth;
      el.chartWrap.classList.add('shake');
    }
  }

  // Never finish a round faster than the rules allow (MIN_ROUND_MS per round).
  const elapsed = performance.now() - app.roundStartedAt;
  const wait = Math.max(0, MIN_ROUND_MS + 200 - elapsed);
  setTimeout(() => {
    app.phase = 'result';
    el.upBtn.hidden = true;
    el.downBtn.hidden = true;
    el.nextBtn.hidden = false;
    el.nextBtn.textContent = app.game.state.round + 1 >= ROUNDS ? 'לתוצאות' : 'סבב הבא';
    el.nextBtn.focus({ preventScroll: true });
    app.autoNextId = setTimeout(nextRound, AUTO_NEXT_MS);
  }, wait);
}

function nextRound() {
  if (app.phase !== 'result') return;
  clearTimeout(app.autoNextId);
  app.phase = 'idle';
  app.game.next();
  if (app.game.isOver) endGame();
  else startRound();
}

el.upBtn.addEventListener('click', () => onGuess('up'));
el.downBtn.addEventListener('click', () => onGuess('down'));
el.nextBtn.addEventListener('click', nextRound);

document.addEventListener('keydown', (e) => {
  if (!$('screen-game').classList.contains('active')) return;
  const k = e.key.toLowerCase();
  if (app.phase === 'guessing') {
    if (k === 'arrowup' || k === 'w') { e.preventDefault(); onGuess('up'); }
    if (k === 'arrowdown' || k === 's') { e.preventDefault(); onGuess('down'); }
  } else if (app.phase === 'result' && (k === 'enter' || k === ' ')) {
    e.preventDefault(); nextRound();
  }
});

// ---------- end ----------
async function endGame() {
  const s = app.game.state;
  el.finalScore.textContent = String(s.score);
  el.finalCorrect.textContent = String(s.correct);
  el.finalStreak.textContent = String(s.bestStreak);
  show('over');

  if (!fb.ready() || !app.runStartedAt) {
    el.saveStatus.textContent = 'התוצאה לא נשמרה (אין חיבור לשרת).';
    return;
  }
  el.saveStatus.textContent = 'שומר…';
  const nickname = app.nicknameLocked ? app.myBest.nickname : validateNickname(el.nickInput.value).value;
  const previousBest = app.myBest?.score ?? null;
  const result = await fb.submitScore({ nickname, score: s.score, runStartedAt: app.runStartedAt, previousBest });

  switch (result) {
    case 'saved':
      el.saveStatus.textContent = previousBest == null ? 'התוצאה נשמרה בלוח המובילים ✓' : `שיא חדש! (קודם: ${previousBest}) ✓`;
      app.myBest = { nickname, score: s.score };
      app.nicknameLocked = true;
      el.nickInput.value = nickname;
      el.nickInput.readOnly = true;
      el.nickNote.textContent = `הכינוי שלך נעול. השיא שלך: ${s.score}`;
      if (previousBest != null) confetti();
      break;
    case 'not-better':
      el.saveStatus.textContent = `השיא שלך נשאר ${previousBest}.`;
      break;
    case 'rejected':
      el.saveStatus.textContent = 'השרת דחה את התוצאה.';
      break;
    default:
      el.saveStatus.textContent = 'השמירה נכשלה (בעיית רשת).';
  }
}

// ---------- leaderboard ----------
async function renderLeaderboard() {
  el.lbList.replaceChildren();
  if (!fb.isConfigured()) { el.lbStatus.textContent = 'לוח המובילים לא זמין: Firebase לא הוגדר.'; return; }
  el.lbStatus.textContent = 'טוען…';
  try {
    const rows = await fb.getLeaderboard();
    if (!rows) { el.lbStatus.textContent = 'אין חיבור לשרת.'; return; }
    el.lbStatus.textContent = rows.length ? '' : 'עוד אין תוצאות. היו הראשונים!';
    const me = fb.uid();
    for (const r of rows) {
      const li = document.createElement('li');
      if (r.uid === me) li.classList.add('me');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = r.nickname;            // textContent: no HTML injection
      const score = document.createElement('span');
      score.className = 'score';
      score.textContent = String(r.score);
      li.append(name, score);
      el.lbList.append(li);
    }
  } catch (e) {
    console.error('[app] leaderboard failed', e);
    el.lbStatus.textContent = 'טעינת הלוח נכשלה.';
  }
}

// ---------- effects ----------
function confetti() {
  if (reducedMotion) return;
  const colors = ['#26a69a', '#2962ff', '#f7c948', '#ef5350', '#ffffff'];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}vw`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.3}s`;
    p.style.animationDuration = `${1.2 + Math.random() * 0.8}s`;
    el.confetti.append(p);
    setTimeout(() => p.remove(), 2500);
  }
}

boot();
