'use strict';
/* ═══ Экраны и окна ═══ */
let screen = 'menu';
const OVERLAYS = ['ov-pause', 'ov-offline', 'ov-rank', 'ov-result', 'ov-cpause', 'ov-comps', 'ov-season', 'ov-stats', 'ov-ach', 'ov-rules', 'ov-settings'];
const isOpen = id => $(id).classList.contains('open');
const anyOverlay = () => OVERLAYS.some(isOpen) || !!document.querySelector('.ku-dialog');
const openedAt = {};
let returnTo = null;              // окно, открытое из паузы, по закрытии возвращает в паузу
function openOv(id) {
  $(id).classList.add('open');
  openedAt[id] = nowMs();
  placeToast();
  const f = $(id).querySelector('.ku-btn.primary, .ku-btn');
  if (f) setTimeout(() => { try { f.focus({ preventScroll: true }); } catch (e) {} }, 30);
}
function closeOv(id) {
  if (!isOpen(id)) return;
  // фокус не должен остаться на скрытой кнопке окна — иначе пробел/Enter не дойдут до тапа
  const ae = document.activeElement;
  if (ae && ae !== document.body && $(id).contains(ae)) ae.blur();
  $(id).classList.remove('open');
  placeToast();
  if (returnTo && id !== returnTo && !OVERLAYS.some(isOpen)) {
    const r = returnTo; returnTo = null;
    if (r === 'ov-pause' && screen === 'game') openOv(r);
  } else if (id === returnTo) returnTo = null;
  if (!anyOverlay()) setTimeout(flushPending, 60);
}
// защита от случайного нажатия: окно, открывшееся посреди быстрых тапов, первые 450 мс не реагирует
const fresh = id => nowMs() - (openedAt[id] || 0) < 450;
function showScreen(name) {
  screen = name;
  const ae = document.activeElement;
  if (ae && ae !== document.body && !$('screen-' + name).contains(ae)) ae.blur();
  ['menu', 'game', 'comp'].forEach(n => $('screen-' + n).classList.toggle('active', n === name));
  if (name === 'menu') { OVERLAYS.forEach(id => $(id).classList.remove('open')); returnTo = null; renderMenu(); }
  if (name === 'game') { renderAll(true); setTimeout(flushPending, 80); }
  removeBubble(false);
  placeToast();
}
$$('[data-close]').forEach(b => b.addEventListener('click', () => { sfx.click(); closeOv(b.closest('.ku-overlay').id); }));
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeOv(o.id); }));

// отложенные окна (звание, итоги) — показываются на экране тренировки, когда других окон нет
const pending = [];
function flushPending() {
  if (screen !== 'game' || anyOverlay() || document.hidden) return;
  const f = pending.shift();
  if (f) f();
}
