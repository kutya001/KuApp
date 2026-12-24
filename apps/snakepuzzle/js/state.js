'use strict';
/* ═══ Состояние игры ═══ */
const cv = $('cv'), ctx = cv.getContext('2d');
let screen = 'menu', li = 0, lv = null, state = null, path = [], hist = [], phase = 'menu';
let shown = null, anim = null, queue = [], buffered = null;
let CS = 32, DPR = 1, bgCanvas = null;
const CALM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches);   // меньше движения: без частиц, тряски и пружин
let hintDir = null, hintUntil = 0, solver = null, deathAt = 0;

const skinOpen = s => s.need < 0 || data.done[LEVELS[s.need].id] != null;
function skin() { const s = SKINS.find(z => z.id === data.skin); return s && skinOpen(s) ? s : SKINS[0]; }
function unlocked(i) { return i === 0 || data.done[LEVELS[i - 1].id] != null || data.done[LEVELS[i].id] != null; }
function curIndex() {
  const i = levelIdx(data.cur);
  if (i >= 0 && unlocked(i)) return i;
  const f = LEVELS.findIndex(L => data.done[L.id] == null);
  return f >= 0 ? f : 0;
}

/* ═══ Звук и вибрация ═══ */
let actx = null;
function tone(f, d, type, v, f2, delay) {
  const t = actx.currentTime + (delay || 0), o = actx.createOscillator(), gn = actx.createGain();
  o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  gn.gain.setValueAtTime(v || 0.05, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(gn).connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
}
const SFX = {
  move: () => tone(520, 0.05, 'triangle', 0.035, 430),
  eat: () => { tone(600, 0.09, 'square', 0.045, 900); tone(900, 0.1, 'square', 0.035, 1300, 0.07); },
  push: () => tone(150, 0.1, 'sawtooth', 0.05, 90),
  land: () => tone(170, 0.09, 'sine', 0.09, 70),
  bump: () => tone(120, 0.07, 'square', 0.035, 90),
  undo: () => tone(380, 0.06, 'triangle', 0.04, 300),
  die: () => tone(320, 0.4, 'sawtooth', 0.06, 60),
  portal: () => tone(300, 0.35, 'sine', 0.06, 900),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.06, 0, i * 0.09)),
};
function sfx(name) {
  if (!settings.sound) return;
  try {
    if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; actx = new AC(); }
    if (actx.state === 'suspended') actx.resume();
    SFX[name] && SFX[name]();
  } catch (e) {}
}
function buzz(p) { if (settings.vibro && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }
