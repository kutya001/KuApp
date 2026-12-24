'use strict';
// === ЗВУК: короткие шумовые импульсы через фильтры — щелчок шаров, борт, губка, луза, кий ===
let audioCtx = null, outBus = null, noiseBuf = null;
try {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  outBus = audioCtx.createDynamicsCompressor();
  outBus.threshold.value = -16; outBus.ratio.value = 6;
  outBus.connect(audioCtx.destination);
} catch (e) { audioCtx = null; }
function resumeAudio() { try { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {} }
function noiseBuffer() {
  if (!noiseBuf) {
    const n = Math.floor(audioCtx.sampleRate * 0.6);
    noiseBuf = audioCtx.createBuffer(1, n, audioCtx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function burst(t, freq, q, gain, dur, type = 'bandpass') {
  const src = audioCtx.createBufferSource(); src.buffer = noiseBuffer();
  const f = audioCtx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(Math.max(0.0001, gain), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(outBus);
  src.start(t, Math.random() * 0.4); src.stop(t + dur + 0.03);
}
function thump(t, f0, f1, gain, dur) {
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(Math.max(0.0001, gain), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(outBus); o.start(t); o.stop(t + dur + 0.03);
}
const lastSound = {};
function playSound(type, speed) {
  if (muted) return;
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') resumeAudio();
  const t = audioCtx.currentTime;
  if (lastSound[type] && t - lastSound[type] < 0.014) return;      // на разбое — не чаще одного щелчка за 14 мс
  lastSound[type] = t;
  const k = Math.min(1, speed / 7000);
  try {
    if (type === 'hit') {                 // шар о шар: сухой звонкий щелчок
      if (speed < 30) return;
      const g = 0.04 + 0.8 * Math.pow(k, 0.7);
      burst(t, 2700 + 1500 * k, 2.6, g, 0.028 + 0.02 * k);
      burst(t, 5600, 1.3, g * 0.3, 0.01);
    } else if (type === 'cushion') {      // борт: глухой удар резины
      if (speed < 60) return;
      const g = 0.05 + 0.6 * Math.pow(k, 0.8);
      burst(t, 420, 0.9, g, 0.08, 'lowpass');
      thump(t, 150, 70, g * 0.55, 0.07);
    } else if (type === 'jaw') {          // губка лузы — звонче борта
      if (speed < 60) return;
      burst(t, 800, 1.5, 0.08 + 0.5 * k, 0.05);
      thump(t, 190, 90, 0.2 * k + 0.05, 0.05);
    } else if (type === 'pocket') {       // шар падает в лузу и катится по сетке
      thump(t, 120, 55, 0.5, 0.15);
      burst(t + 0.01, 950, 1.1, 0.16, 0.045);
      burst(t + 0.05, 480, 0.8, 0.1, 0.28, 'lowpass');
    } else if (type === 'cue') {          // наклейка кия
      const g = 0.1 + 0.55 * k;
      burst(t, 1500, 1.7, g, 0.022);
      thump(t, 230, 120, g * 0.45, 0.04);
    }
  } catch (e) {}
}
