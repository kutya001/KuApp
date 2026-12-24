'use strict';
/* ═══ Звук и вибрация ═══ */
let audioCtx = null;
function tone(f, d, type, v, delay) {
  if (!settings.sound) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const c = audioCtx, o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + (delay || 0);
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(v || 0.04, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + d + 0.02);
  } catch (e) {}
}
const sfx = {
  click: () => tone(520, 0.04, 'sine', 0.03),
  flip: () => tone(700, 0.045, 'triangle', 0.035),
  match: () => [784, 1175].forEach((f, i) => tone(f, 0.11, 'sine', 0.05, i * 0.07)),
  miss: () => tone(185, 0.13, 'square', 0.03),
  turn: () => tone(990, 0.07, 'sine', 0.035, 0.18),
  tick: () => tone(1250, 0.035, 'square', 0.022),
  win: () => [523, 659, 784, 1046, 1319].forEach((f, i) => tone(f, 0.14, 'square', 0.04, i * 0.085)),
  lose: () => [392, 311, 247].forEach((f, i) => tone(f, 0.2, 'sawtooth', 0.035, i * 0.13)),
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, i * 0.09))
};
const vib = p => { if (settings.vibro && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
const toast = (m, k, d) => { if (window.KuArcade) KuArcade.toast(m, ((k || '') + (screen === 'game' ? ' top' : '')).trim(), d); };

/* ═══ Экраны и окна ═══ */
let screen = 'menu';
const OVERLAYS = ['ov-pause', 'ov-over', 'ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-settings'];
const MODALS = ['ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-settings'];
const isOpen = id => $('#' + id).classList.contains('open');
const dialogOpen = () => !!document.querySelector('.ku-dialog');
const anyOverlay = () => OVERLAYS.some(isOpen) || dialogOpen();
function focusFirst(root) {
  const b = root.querySelector('.ku-btn.primary') || root.querySelector('button');
  if (b) setTimeout(() => { try { b.focus({ preventScroll: true }); } catch (e) {} }, 0);
}
const opener = {};
function openOv(id) {
  const a = document.activeElement;
  if (a && a !== document.body && !a.closest('.ku-overlay')) opener[id] = a;
  $('#' + id).classList.add('open'); focusFirst($('#' + id));
}
// окна, открытые из паузы, возвращают в неё
let returnTo = null;
function closeOv(id) {
  $('#' + id).classList.remove('open');
  if (returnTo && id !== returnTo && !OVERLAYS.some(o => o !== id && isOpen(o))) {
    const r = returnTo; returnTo = null;
    if (screen === 'game' && paused) { openOv(r); return; }
  }
  const o = opener[id]; opener[id] = null;
  if (o && o.offsetParent !== null && !anyOverlay()) try { o.focus({ preventScroll: true }); } catch (e) {}
}
function showScreen(name) {
  screen = name;
  $('#screen-menu').classList.toggle('active', name === 'menu');
  $('#screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') { OVERLAYS.forEach(id => $('#' + id).classList.remove('open')); returnTo = null; refreshMenu(); }
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));
