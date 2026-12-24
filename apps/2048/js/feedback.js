'use strict';
/* ═══ Звук и вибрация ═══ */
let audioCtx = null;
// до первого касания/клика браузер всё равно не даст звук и вибрацию (и пишет предупреждения)
const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
function tone(f, d, type, v, delay, f2) {
  if (!settings.sound || !activated()) return;
  try {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; audioCtx = new AC(); }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const c = audioCtx, o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + (delay || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
    g.gain.setValueAtTime(v || 0.04, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + d + 0.02);
  } catch (e) {}
}
const sfx = {
  click: () => tone(520, 0.04, 'sine', 0.03),
  move: () => tone(200, 0.05, 'sine', 0.028, 0, 150),
  // слияние: чем больше плитка, тем выше тон; от 512 — с отзвуком
  merge: e => { const f = 240 * Math.pow(1.12, Math.min(e, 18)); tone(f, 0.09, 'triangle', 0.05); if (e >= 9) tone(f * 1.5, 0.14, 'sine', 0.035, 0.06); },
  bump: () => tone(105, 0.06, 'sine', 0.03),
  undo: () => tone(620, 0.1, 'sine', 0.035, 0, 330),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.15, 'square', 0.04, i * 0.09)),
  over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.17, 'triangle', 0.05, i * 0.12)),
  tick: () => tone(880, 0.05, 'square', 0.025),
  timeUp: () => { tone(220, 0.35, 'sawtooth', 0.045); tone(165, 0.45, 'square', 0.035, 0.08); },
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, i * 0.09)),
  record: () => [784, 988, 1318].forEach((f, i) => tone(f, 0.1, 'sine', 0.04, i * 0.07))
};
const vib = p => { if (settings.vibration && navigator.vibrate && activated()) try { navigator.vibrate(p); } catch (e) {} };

/* ═══ Экраны и окна ═══ */
const OVERLAYS = ['ov-pause', 'ov-win', 'ov-over', 'ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-settings'];
const isOpen = id => $('#' + id).classList.contains('open');
const anyOverlay = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog');
const topOverlay = () => { const id = OVERLAYS.find(isOpen); return id ? $('#' + id) : null; };
let returnTo = null;           // окна, открытые из паузы, возвращают в неё
function openOv(id) { $('#' + id).classList.add('open'); cancelPointer(); }
function closeOv(id) {
  $('#' + id).classList.remove('open');
  if (returnTo && id !== returnTo && !OVERLAYS.some(o => o !== id && isOpen(o))) { const r = returnTo; returnTo = null; if (screen === 'game' && G.active) openOv(r); }
}
function closeAll() { OVERLAYS.forEach(id => $('#' + id).classList.remove('open')); returnTo = null; }
function showScreen(name) {
  screen = name;
  $('#screen-menu').classList.toggle('active', name === 'menu');
  $('#screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') { closeAll(); refreshMenu(); } else layout();
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));
