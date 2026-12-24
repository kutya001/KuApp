'use strict';
/* ═══ Звук и вибрация ═══ */
const AudioSys = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  },
  tone(freq, type, dur, vol = 0.25, delay = 0) {
    if (!settings.sound || !this.ctx) return;
    try {
      const t = this.ctx.currentTime + delay, osc = this.ctx.createOscillator(), g = this.ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, t);
      osc.connect(g); g.connect(this.ctx.destination);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.01, t + dur);
      osc.start(t); osc.stop(t + dur);
    } catch (e) {}
  }
};
const sfx = {
  place: p => (p === X ? AudioSys.tone(600, 'square', 0.1, 0.18) : AudioSys.tone(400, 'sine', 0.12, 0.22)),
  win: () => [400, 500, 600, 800].forEach((f, i) => AudioSys.tone(f, 'square', 0.15, 0.25, i * 0.1)),
  lose: () => [420, 330, 250].forEach((f, i) => AudioSys.tone(f, 'triangle', 0.22, 0.25, i * 0.13)),
  draw: () => AudioSys.tone(300, 'triangle', 0.3, 0.25),
  soft: () => AudioSys.tone(520, 'sine', 0.08, 0.14),
  bad: () => AudioSys.tone(160, 'sawtooth', 0.12, 0.12)
};
function vib(p) { if (settings.vib && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
