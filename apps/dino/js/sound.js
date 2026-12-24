'use strict';
/* ═══ Звук и вибрация ═══ */
const AudioSys = {
  ctx: null,
  init() {
    if (!settings.sound) return;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  },
  tone(freq, type, dur, vol, slide, delay) {
    if (!settings.sound || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.connect(g); g.connect(this.ctx.destination);
      const t0 = this.ctx.currentTime + (delay || 0);
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }
};
const sfx = {
  jump: () => AudioSys.tone(420, 'sine', 0.09, 0.18, 620),
  drop: () => AudioSys.tone(300, 'triangle', 0.07, 0.12, 160),
  point: () => { AudioSys.tone(820, 'square', 0.07, 0.08); AudioSys.tone(1230, 'square', 0.1, 0.07, null, 0.08); },
  die: () => { AudioSys.tone(170, 'sawtooth', 0.38, 0.22, 45); AudioSys.tone(90, 'square', 0.25, 0.12, 40, 0.05); },
  hit: () => AudioSys.tone(140, 'square', 0.12, 0.12, 90),
  night: () => { AudioSys.tone(520, 'sine', 0.3, 0.12, 260); AudioSys.tone(390, 'sine', 0.4, 0.1, 200, 0.15); },
  dawn: () => { AudioSys.tone(500, 'sine', 0.14, 0.14, 900); AudioSys.tone(750, 'sine', 0.18, 0.12, null, 0.1); },
  ach: () => { AudioSys.tone(660, 'triangle', 0.12, 0.14); AudioSys.tone(990, 'triangle', 0.18, 0.12, null, 0.11); },
  go: () => AudioSys.tone(880, 'sine', 0.12, 0.12)
};
const vib = p => { if (settings.vibration) try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
