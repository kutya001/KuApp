'use strict';
/* ═════ Звук: короткий шум через WebAudio ═════ */
let AC = null, NOISE = null;
function audio() {
  if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function sfx(kind) {
  if (!S.sound) return;
  try {
    if (!audio()) return;
    if (!NOISE) {
      NOISE = AC.createBuffer(1, AC.sampleRate * .12 | 0, AC.sampleRate);
      const d = NOISE.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), br = kind === 'break', hit = kind === 'hit';
    s.buffer = NOISE; s.playbackRate.value = hit ? 1.7 : br ? .8 : 1.25;
    f.type = 'lowpass'; f.frequency.value = hit ? 1100 : br ? 700 : 1500; g.gain.value = hit ? .45 : br ? .5 : .35;
    s.connect(f); f.connect(g); g.connect(AC.destination); s.start();
  } catch (e) {}
}
// голос животного: короткий тон с понижением/повышением; тише с расстоянием.
// ambient — случайный звук рядом: звук не включается сам, пока игрок не сделал ни одного действия
function mobVoice(m, d, ambient) {
  if (!S.sound || (ambient && !AC)) return;
  try {
    const ac = audio(); if (!ac) return;
    const V = MOB[m.k].v, vol = V[5] * Math.max(0, 1 - d / 16);
    if (vol < .004) return;
    for (let r = 0; r < V[4]; r++) {
      const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + r * V[3] * 1.2;
      o.type = V[0]; o.frequency.setValueAtTime(V[1], t0); o.frequency.exponentialRampToValueAtTime(V[2], t0 + V[3]);
      g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(.04, V[3] / 3));
      g.gain.exponentialRampToValueAtTime(.0001, t0 + V[3]);
      o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + V[3] + .05);
    }
  } catch (e) {}
}
