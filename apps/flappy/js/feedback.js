'use strict';
/* ═══ Звук и вибрация ═══ */
const Sound = {
  ctx: null,
  unlock() {
    if (!settings.sound) return;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { this.ctx = null; }            // без Web Audio игра работает молча
  },
  tone(f, type, dur, vol, slide, delay) {
    if (!settings.sound || !this.ctx) return;
    try {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + (delay || 0);
      o.type = type; o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }
};
const sfx = {
  flap: () => Sound.tone(350, 'sine', 0.08, 0.16, 560),
  score: () => Sound.tone(660, 'sine', 0.09, 0.22, 990),
  hit: () => Sound.tone(240, 'square', 0.12, 0.1, 110),
  die: () => Sound.tone(160, 'sawtooth', 0.35, 0.2, 45),
  land: () => Sound.tone(95, 'sine', 0.16, 0.22, 45),
  theme: () => { Sound.tone(500, 'sine', 0.15, 0.18, 1000); Sound.tone(750, 'sine', 0.2, 0.16, null, 0.12); },
  medal: () => [523, 659, 784, 1046].forEach((f, i) => Sound.tone(f, 'sine', 0.14, 0.15, null, i * 0.09)),
  ach: () => [659, 784, 1046].forEach((f, i) => Sound.tone(f, 'triangle', 0.12, 0.13, null, i * 0.08)),
  tick: () => Sound.tone(520, 'sine', 0.07, 0.14),
  go: () => Sound.tone(880, 'sine', 0.12, 0.16)
};
const vib = p => { if (settings.vibro) try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };

const toastQ = [];
let toastBusy = false;
function queueToast(msg, kind) { toastQ.push([msg, kind]); if (!toastBusy) nextToast(); }
function nextToast() {
  const m = toastQ.shift();
  if (!m) { toastBusy = false; return; }
  toastBusy = true; KuArcade.toast(m[0], m[1], 2500);
  setTimeout(nextToast, 2700);
}

/* ═══ Состояние партии ═══ */
// state: menu → ready (ждём первый взмах) → play → dying (падение) → over; play ⇄ paused → countdown → play
const G = {
  state: 'menu', mode: 'classic', preset: 'classic',
  run: null, clock: null, started: false, recorded: false,
  now: 0, pausedAt: 0, pauseAlpha: 1, resumeTo: 'play', cdStart: 0, cdTick: 0, dieTs: 0, locked: false, lockTimer: 0,
  dayKey: '', counted: false, attempt: 0, bestAtStart: 0,
  theme: 0, prevTheme: 0, themeFade: 1, banner: null,
  parts: [], floats: [], shake: 0, flash: 0, ring: null,
  visRot: null, stretch: 0, scorePop: 0, passFx: null, landed: false, recShown: false,   // только показ
  time: 0, wingPh: 0, wingBoost: 0, bob: 0, bobT: 0, readyScroll: 0, windShow: 0, windDir: 0, readyLines: [], menuT: 0
};

/* ═══ Экраны и окна ═══ */
let screen = 'menu';
function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');   // полноэкранный канвас — фон набора не анимируем
}
const MODALS = ['ov-train', 'ov-skins', 'ov-stats', 'ov-ach', 'ov-hist', 'ov-rules', 'ov-settings'];
const isOpen = id => $(id).classList.contains('open');
const topModal = () => MODALS.find(isOpen) || null;
let returnTo = null, lastFocus = null;
function openModal(id, from) {
  returnTo = from || null;
  if (from) $(from).classList.remove('open');
  lastFocus = document.activeElement;
  $(id).classList.add('open');
  const x = $(id).querySelector('header [data-close]');
  if (x) setTimeout(() => { try { x.focus({ preventScroll: true }); } catch (e) {} }, 0);
}
function closeModal(id) {
  $(id).classList.remove('open');
  if (returnTo && !topModal()) {
    const r = returnTo; returnTo = null;
    if (G.state === 'paused') $(r).classList.add('open');
  } else {
    try { if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }
}
function closeAll() { document.querySelectorAll('.ku-overlay.open:not(.ku-dialog)').forEach(o => o.classList.remove('open')); returnTo = null; }
function blurActive() { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); }
