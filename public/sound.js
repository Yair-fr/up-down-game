// sound.js — tiny Web Audio synth. No audio files, so no licensing questions.
const MUTE_KEY = 'updown.muted';
let ctx = null;
let muted = localStorage.getItem(MUTE_KEY) === '1';

/** Must be called from a user gesture (mobile browsers block autoplay). */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) {
    console.warn('[sound] Web Audio unavailable', e);
    ctx = null;
  }
}

export const isMuted = () => muted;
export function setMuted(v) {
  muted = !!v;
  localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
}

function tone(freq, startOffset, duration, { type = 'sine', gain = 0.08, slideTo = null } = {}) {
  if (muted || !ctx) return;
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const sfx = {
  tick(up) { tone(up ? 880 : 660, 0, 0.04, { type: 'square', gain: 0.025 }); },
  win() { [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.16, { type: 'triangle' })); },
  lose() { tone(330, 0, 0.35, { type: 'sawtooth', gain: 0.05, slideTo: 140 }); },
  click() { tone(440, 0, 0.05, { type: 'triangle', gain: 0.04 }); },
};
