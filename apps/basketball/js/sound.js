'use strict';
/* ═══ ЗВУК (WebAudio, синтез) ═══ */
const Snd = {
  ctx: null, master: null, muted: store.get(K.mute, 'false') === 'true', last: {},
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.32; this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },
  setMuted(m) { this.muted = !!m; store.set(K.mute, String(this.muted)); },
  ok(key, ms) { const t = performance.now(); if (t - (this.last[key] || -1e9) < ms) return false; this.last[key] = t; return true; },
  tone(f, type, dur, vol, slide, delay) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + (delay || 0);
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, freq, q) {
    if (!this.ctx || this.muted) return;
    const n = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), t = this.ctx.currentTime;
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq || 1200; f.Q.value = q || 0.8;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
  }
};
function snd(name, v) {
  const S = Snd;
  if (!S.ctx || S.muted) return;
  const k = Math.max(0.15, Math.min(1, (v || 3) / 6));
  switch (name) {
    case 'launch': S.noise(0.18, 0.12, 900, 0.7); S.tone(240, 'sine', 0.08, 0.12, 320); break;
    case 'rim': if (S.ok('rim', 60)) { S.tone(920, 'triangle', 0.16, 0.22 * k); S.tone(1390, 'square', 0.07, 0.05 * k); S.noise(0.05, 0.08 * k, 3000, 2); } break;
    case 'board': if (S.ok('board', 70)) { S.tone(150, 'sine', 0.16, 0.35 * k, 110); S.noise(0.07, 0.12 * k, 700, 1); } break;
    case 'floor': if (S.ok('floor', 70)) S.tone(105, 'sine', 0.13, 0.3 * k, 62); break;
    case 'obs': if (S.ok('obs', 70)) { S.tone(210, 'triangle', 0.1, 0.22 * k, 150); } break;
    case 'net': if (S.ok('net', 120)) S.noise(0.16, 0.08, 2600, 1.2); break;
    case 'swish': S.noise(0.32, 0.26, 2400, 0.9); break;
    case 'score': S.tone(660, 'sine', 0.1, 0.25); S.tone(880, 'sine', 0.18, 0.22, null, 0.08); break;
    case 'clean': [784, 988, 1319].forEach((f, i) => S.tone(f, 'sine', 0.16, 0.22, null, i * 0.08)); break;
    case 'money': S.tone(1568, 'square', 0.08, 0.08); S.tone(2093, 'square', 0.22, 0.08, null, 0.07); break;
    case 'miss': S.tone(240, 'sine', 0.25, 0.12, 150); break;
    case 'tick': S.tone(1000, 'square', 0.05, 0.05); break;
    case 'buzzer': S.tone(196, 'sawtooth', 0.9, 0.18); S.tone(201, 'sawtooth', 0.9, 0.12); break;
    case 'win': [523, 659, 784, 1047].forEach((f, i) => S.tone(f, 'square', 0.18, 0.09, null, i * 0.11)); break;
    case 'lose': S.tone(330, 'sawtooth', 0.35, 0.1, 160); break;
    case 'ach': [659, 784, 1047].forEach((f, i) => S.tone(f, 'sine', 0.14, 0.2, null, i * 0.09)); break;
    case 'click': S.tone(520, 'sine', 0.04, 0.08); break;
  }
}
// вибрация — только после касания игрока (иначе браузер блокирует вызов и пишет ошибку в консоль)
function vib(p) {
  if (!settings.vibro) return;
  try {
    const ua = navigator.userActivation;
    if (navigator.vibrate && (!ua || ua.hasBeenActive)) navigator.vibrate(p);
  } catch (e) { /* нет вибрации */ }
}
