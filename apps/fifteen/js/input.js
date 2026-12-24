'use strict';
/* ═══ Ввод: клавиатура ═══ */
const DIRKEY = { ArrowUp: 0, KeyW: 0, Numpad8: 0, ArrowRight: 1, KeyD: 1, Numpad6: 1, ArrowDown: 2, KeyS: 2, Numpad2: 2, ArrowLeft: 3, KeyA: 3, Numpad4: 3 };
const DIRCHAR = { w: 0, d: 1, s: 2, a: 3, 'ц': 0, 'в': 1, 'ы': 2, 'ф': 3 };
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.ku-dialog')) return;
  const code = e.code || '', key = (e.key || '').toLowerCase();
  const top = topOverlay();
  if (code === 'Escape' || e.key === 'Escape') {
    e.preventDefault();
    if (top) { if (top.querySelector('.ku-modal')) closeOv(top.id); else if (top.id === 'ov-pause') resume(); }
    else if (screen === 'game') pause();
    return;
  }
  if (screen !== 'game') return;
  if (code === 'KeyP' || key === 'з') { e.preventDefault(); if (!top) pause(); else if (top.id === 'ov-pause') resume(); return; }
  if (top) {
    // Enter / пробел — главная кнопка окна (если фокус не на другой кнопке окна)
    if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('.ku-overlay'))) {
      const b = top.querySelector('.ku-card .ku-btn.primary');
      if (b && !b.hidden) { e.preventDefault(); b.click(); }
    }
    return;
  }
  let dir = DIRKEY[code];
  if (dir === undefined) dir = DIRCHAR[key];
  if (dir !== undefined) { e.preventDefault(); if (!e.repeat) onDir(dir); return; }   // удержание клавиши не повторяет ход
  if (e.repeat) return;
  if (code === 'KeyH' || key === 'р') { e.preventDefault(); hint(); return; }
  if (code === 'KeyV' || key === 'м') { e.preventDefault(); peek(true); return; }
  if ((code === 'KeyN' || key === 'т') && G.mode === 'pic') { e.preventDefault(); setNums(!settings.nums); return; }
  if (code === 'KeyR' || key === 'к') { e.preventDefault(); askNewGame(); }
});
document.addEventListener('keyup', e => { if (e.code === 'KeyV' || (e.key || '').toLowerCase() === 'м') peek(false); });
window.addEventListener('blur', () => peek(false));

/* ═══ Ввод: тап по плитке и свайп по полю (палец, мышь, перо) ═══ */
let ptr = null;
function cancelPointer() { ptr = null; }
const swipeTh = () => clamp(geo.cs * 0.32, 16, 40);
const swipeDir = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
// клетка под точкой (координаты окна) или −1 (мимо поля)
function cellAt(cx, cy) {
  const rc = tilesEl.getBoundingClientRect(), x = cx - rc.left - geo.gap / 2, y = cy - rc.top - geo.gap / 2, step = geo.cs + geo.gap;
  if (x < -geo.gap || y < -geo.gap || x > geo.n * step + geo.gap || y > geo.n * step + geo.gap) return -1;
  return clamp(Math.floor(y / step), 0, geo.n - 1) * geo.n + clamp(Math.floor(x / step), 0, geo.n - 1);
}
zoneEl.addEventListener('pointerdown', e => {
  if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || screen !== 'game' || anyOverlay() || e.target.closest('button')) return;
  if (peeking) { peek(false); return; }
  ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, cell: cellAt(e.clientX, e.clientY), done: false };
  try { zoneEl.setPointerCapture(e.pointerId); } catch (_) {}
});
zoneEl.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id || ptr.done) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  // свайп срабатывает, как только палец прошёл порог, — не дожидаясь отпускания; один свайп = один ход
  if (Math.max(Math.abs(dx), Math.abs(dy)) >= swipeTh()) { ptr.done = true; onDir(swipeDir(dx, dy)); }
});
zoneEl.addEventListener('pointerup', e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const p = ptr; ptr = null;
  if (p.done) return;
  if (G.won) { nudgeState(); return; }
  if (p.cell >= 0) tapCell(p.cell);
});
zoneEl.addEventListener('pointercancel', e => { if (ptr && e.pointerId === ptr.id) ptr = null; });
zoneEl.addEventListener('contextmenu', e => e.preventDefault());

/* ═══ Кнопки игры и окон ═══ */
$('#btn-pause').addEventListener('click', () => { sfx.click(); pause(); });
$('#btn-new2').addEventListener('click', () => { sfx.click(); askNewGame(); });
$('#t-hint').addEventListener('click', () => hint());
$('#t-solve').addEventListener('click', () => { sfx.click(); solveToggle(); });
{
  // 👁: пока держишь — образец; короткое нажатие — показать до следующего касания
  const b = $('#t-peek');
  let downAt = 0;
  b.addEventListener('pointerdown', e => { e.preventDefault(); if (peeking) { peek(false); downAt = -1; return; } downAt = now(); peek(true); });
  const up = () => { if (downAt > 0 && now() - downAt > 300) peek(false); downAt = 0; };
  b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
  b.addEventListener('click', e => e.preventDefault());
}
// кнопки игры после нажатия мышью или пальцем отдают фокус: пробел и Enter не нажмут их повторно, клавиши идут в игру
$$('#tools .ku-btn, .ku-top-actions .ku-btn').forEach(b => b.addEventListener('click', e => { if (e.detail > 0) b.blur(); }));
$('#t-nums').addEventListener('click', () => { sfx.click(); setNums(!settings.nums); toast(settings.nums ? 'Номера включены' : 'Номера выключены', '', 1200); });
$('#p-resume').addEventListener('click', () => { sfx.click(); resume(); });
$('#p-new').addEventListener('click', () => { sfx.click(); askNewGame(); });
$('#p-rules').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openOv('ov-rules'); });
$('#p-settings').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openSettings(true); });
$('#p-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('#w-again').addEventListener('click', () => { sfx.click(); playAgain(); });
$('#w-view').addEventListener('click', () => { sfx.click(); closeOv('ov-win'); toast('Собранное поле · тап по полю — итоги', '', 1800); });
$('#w-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
