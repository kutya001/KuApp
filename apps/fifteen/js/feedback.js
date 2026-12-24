'use strict';
/* ═══ Звук и вибрация ═══ */
let audioCtx = null;
const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;   // до первого касания звук всё равно не разрешён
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
  move: k => { tone(250, 0.05, 'triangle', 0.035, 0, 190); for (let i = 1; i < Math.min(k, 4); i++) tone(250 + i * 30, 0.04, 'triangle', 0.025, i * 0.03, 200); },
  bump: () => tone(110, 0.07, 'sine', 0.035),
  hint: () => tone(740, 0.14, 'sine', 0.04, 0, 990),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.15, 'square', 0.04, i * 0.09)),
  shown: () => [440, 554, 659].forEach((f, i) => tone(f, 0.14, 'triangle', 0.04, i * 0.1)),
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, 0.3 + i * 0.09)),
  record: () => [784, 988, 1318, 1568].forEach((f, i) => tone(f, 0.1, 'sine', 0.045, 0.5 + i * 0.07))
};
const vib = p => { if (settings.vibration && navigator.vibrate && activated()) try { navigator.vibrate(p); } catch (e) {} };

/* ═══ Экраны и окна ═══ */
const OVERLAYS = ['ov-pause', 'ov-win', 'ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-settings'];
const isOpen = id => $('#' + id).classList.contains('open');
const anyOverlay = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog');
const topOverlay = () => { const id = OVERLAYS.find(isOpen); return id ? $('#' + id) : null; };
let returnTo = null;           // окна, открытые из паузы, возвращают в неё
function openOv(id) { $('#' + id).classList.add('open'); cancelPointer(); peek(false); clockSync(); }
function closeOv(id) {
  $('#' + id).classList.remove('open');
  if (returnTo && id !== returnTo && !OVERLAYS.some(o => o !== id && isOpen(o))) { const r = returnTo; returnTo = null; if (screen === 'game' && G.active) openOv(r); }
  clockSync();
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
