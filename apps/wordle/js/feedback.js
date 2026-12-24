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
  key: () => tone(620, 0.035, 'sine', 0.025),
  del: () => tone(420, 0.035, 'sine', 0.02),
  click: () => tone(520, 0.04, 'sine', 0.03),
  flip: s => tone(s === 'hit' ? 880 : s === 'near' ? 660 : 300, 0.07, 'triangle', 0.035),
  bad: () => tone(150, 0.14, 'square', 0.035),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, 'triangle', 0.05, i * 0.09)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.2, 'triangle', 0.045, i * 0.12)),
  ach: () => [659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, i * 0.09))
};
const vib = p => { if (settings.vib && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

// голос экранного диктора (aria-live)
let sayTimer = 0;
function say(msg) {
  const el = $('#live');
  el.textContent = '';
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { el.textContent = msg; }, 40);
}

/* ═══ Состояние ═══ */
let screen = 'menu';
let G = null;            // партия: { mode, L, target, date, num, guesses, results, cur, hard, over, win, gaveUp, t, keys, started }
let paused = false;
let busy = false;        // идёт открытие строки — ввод и пауза заблокированы

/* ═══ Экраны и окна ═══ */
const OVERLAYS = ['ov-pause', 'ov-over', 'ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-settings', 'ov-share'];
const isOpen = id => $('#' + id).classList.contains('open');
const ovStack = [];                  // открытые окна по порядку (верхнее — последнее)
let returnTo = null;                 // окно паузы, куда вернуться после правил/настроек
const dialogOpen = () => !!document.querySelector('.ku-dialog');
function openOv(id, focusSel) {
  const el = $('#' + id);
  if (!el.classList.contains('open')) { el.classList.add('open'); ovStack.push({ id, opener: document.activeElement }); }
  clockStop();
  setTimeout(() => {
    if (!el.classList.contains('open')) return;
    const f = el.querySelector(focusSel || '.ku-btn.primary') || el.querySelector('[data-close]');
    try { if (f) f.focus({ preventScroll: true }); } catch (e) {}
  }, 30);
}
function closeOv(id) {
  const el = $('#' + id);
  if (!el.classList.contains('open')) return;
  el.classList.remove('open');
  const i = ovStack.findIndex(x => x.id === id), entry = i >= 0 ? ovStack.splice(i, 1)[0] : null;
  // фокус — обратно на кнопку меню, открывшую окно; на игровом экране — никуда (Enter должен проверять слово)
  const op = entry && entry.opener;
  if (op && op !== document.body && document.contains(op) && op.offsetParent !== null && !op.closest('#screen-game')) {
    try { op.focus({ preventScroll: true }); } catch (e) {}
  } else if (document.activeElement && document.activeElement !== document.body && !ovStack.length) document.activeElement.blur();
  if (returnTo && !ovStack.length) { const r = returnTo; returnTo = null; if (screen === 'game' && G && !G.over && paused) { openOv(r); return; } }
  if (!ovStack.length && id === 'ov-pause') paused = false;
  resumeClock();
}
function hideOv(id) {               // убрать окно без возврата фокуса (переход «пауза → правила»)
  $('#' + id).classList.remove('open');
  const i = ovStack.findIndex(x => x.id === id);
  if (i >= 0) ovStack.splice(i, 1);
}
function closeAll() { OVERLAYS.forEach(id => $('#' + id).classList.remove('open')); ovStack.length = 0; returnTo = null; paused = false; }
function showScreen(name) {
  screen = name;
  $('#screen-menu').classList.toggle('active', name === 'menu');
  $('#screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') {
    if (settleStaleDaily()) toast(LOST_MSG, 'bad', 3000);
    refreshMenu();
  } else requestAnimationFrame(layout);
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));
