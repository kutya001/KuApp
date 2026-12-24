'use strict';
/* ═══ Звук и вибрация ═══ */
let actx = null;
function tone(f, d, type, v, delay, f2) {
  if (!settings.sound) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime + (delay || 0), o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v || 0.05, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + d + 0.03);
  } catch (e) {}
}
const sfx = {
  put: () => tone(320, 0.09, 'triangle', 0.09, 0, 150),
  flips: (cnt, k) => { const s = Math.max(k, 0.3); for (let j = 0; j < Math.min(cnt, 8); j++) tone(880 + j * 55, 0.035, 'sine', 0.022, (0.12 + j * 0.07) * s); },
  pass: () => { tone(440, 0.12, 'sine', 0.05); tone(330, 0.16, 'sine', 0.05, 0.12); },
  nope: () => tone(150, 0.09, 'square', 0.025),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.15, 'triangle', 0.06, i * 0.1)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.2, 'triangle', 0.05, i * 0.14)),
  draw: () => [494, 494].forEach((f, i) => tone(f, 0.15, 'triangle', 0.05, i * 0.17)),
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, i * 0.09)),
  hint: () => [784, 988].forEach((f, i) => tone(f, 0.1, 'sine', 0.04, i * 0.07)),
  click: () => tone(620, 0.03, 'sine', 0.018)
};
const vib = p => { if (settings.vib && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
const toast = (m, k, ms) => { if (window.KuArcade) KuArcade.toast(m, ((k || '') + (typeof screen === 'string' && screen === 'game' ? ' top' : '')).trim(), ms); };   // в партии — сверху: внизу кнопки
