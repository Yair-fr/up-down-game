// game.js — pure game logic (no DOM, no Firebase). Must match the scoring contract in firestore.rules.
export const ROUNDS = 10;
export const POINTS_PER_CORRECT = 100;
export const MIN_ROUND_MS = 2500;   // rules: >= 2.5s of server time per correct guess
export const ROUND_TIME_LIMIT_MS = 15000;

/** Picks `n` distinct charts from the pool (Fisher–Yates on indices). */
export function pickCharts(pool, n = ROUNDS, rng = Math.random) {
  if (!Array.isArray(pool) || pool.length < n) {
    throw new Error(`chart pool too small: need ${n}, have ${pool?.length ?? 0}`);
  }
  const idx = pool.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, n).map((i) => pool[i]);
}

/** Game state machine: one instance per game. */
export function createGame(charts) {
  const state = {
    charts,
    round: 0,          // 0-based index of the current round
    score: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    answers: [],       // {chartId, guess, answer, correct}
  };

  return {
    get state() { return state; },
    get current() { return state.charts[state.round]; },
    get isOver() { return state.round >= state.charts.length; },

    /** guess: 'up' | 'down' | null (timeout = wrong). Returns true if correct. */
    answer(guess) {
      if (state.round >= state.charts.length) throw new Error('game over');
      const chart = state.charts[state.round];
      const correct = guess !== null && guess === chart.answer;
      if (correct) {
        state.score += POINTS_PER_CORRECT;
        state.correct += 1;
        state.streak += 1;
        state.bestStreak = Math.max(state.bestStreak, state.streak);
      } else {
        state.streak = 0;
      }
      state.answers.push({ chartId: chart.id, guess, answer: chart.answer, correct });
      return correct;
    },

    next() { state.round += 1; },
  };
}

/** Same nickname rule as firestore.rules validNickname(). */
export function validateNickname(raw) {
  const n = (raw ?? '').trim();
  const len = [...n].length;
  if (len < 2 || len > 16) return { ok: false, value: n, error: 'כינוי באורך 2 עד 16 תווים' };
  if (!/^[\p{L}\p{N} _-]+$/u.test(n)) return { ok: false, value: n, error: 'רק אותיות, ספרות, רווח, _ ו־-' };
  return { ok: true, value: n };
}
