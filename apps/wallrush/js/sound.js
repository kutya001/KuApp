'use strict';
/* ═══════════════════════════════════════════════════════════════
 * AUDIO
 * ═════════════════════════════════════════════════════════════ */
const AudioSys = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  },
  tone(freq, type, dur, vol = .25, slide = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + dur);
  },
  sfx: {
    move:  () => AudioSys.tone(520, 'sine', .09, .2, 120),
    wall:  () => { AudioSys.tone(160, 'square', .12, .18, -60); AudioSys.tone(90, 'sine', .18, .3); },
    arm:   () => AudioSys.tone(700, 'triangle', .06, .12),
    bad:   () => AudioSys.tone(140, 'sawtooth', .14, .12, -40),
    win:   () => [440, 554, 659, 880].forEach((f, i) => setTimeout(() => AudioSys.tone(f, 'square', .16, .2), i * 110)),
    lose:  () => [392, 330, 262].forEach((f, i) => setTimeout(() => AudioSys.tone(f, 'triangle', .22, .22), i * 160)),
  }
};
