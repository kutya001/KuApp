'use strict';
/* ═══ Ввод: клавиатура ═══ */
const DIRKEY = { ArrowUp: 0, KeyW: 0, Numpad8: 0, ArrowRight: 1, KeyD: 1, Numpad6: 1, ArrowDown: 2, KeyS: 2, Numpad2: 2, ArrowLeft: 3, KeyA: 3, Numpad4: 3 };
const DIRCHAR = { w: 0, d: 1, s: 2, a: 3, 'ц': 0, 'в': 1, 'ы': 2, 'ф': 3 };
function onDir(dir) {
  if (screen !== 'game' || !G.active || anyOverlay()) return;
  if (G.over || (G.won && !G.keep)) { nudgeState(); return; }
  doMove(dir);
}
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.ku-dialog')) return;
  const code = e.code || '', key = e.key || '';
  const top = topOverlay();
  if (code === 'Escape' || key === 'Escape') {
    e.preventDefault();
    if (top) { if (top.querySelector('.ku-modal')) closeOv(top.id); else if (top.id === 'ov-pause') resume(); }
    else if (screen === 'game') pause();
    return;
  }
  if (screen !== 'game') return;
  if (code === 'KeyP') { e.preventDefault(); if (!top) pause(); else if (top.id === 'ov-pause') resume(); return; }
  if (top) {
    // Enter / пробел — главная кнопка окна (если фокус не на другой кнопке окна)
    if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('.ku-overlay'))) {
      const b = top.querySelector('.ku-card .ku-btn.primary');
      if (b && !b.hidden) { e.preventDefault(); b.click(); }
    }
    if ((code === 'KeyZ' || code === 'KeyU' || code === 'Backspace') && top.id === 'ov-over') { e.preventDefault(); undo(); }
    return;
  }
  let dir = DIRKEY[code];
  if (dir === undefined) dir = DIRCHAR[key.toLowerCase()];
  if (dir !== undefined) { e.preventDefault(); if (!e.repeat) onDir(dir); return; }   // удержание клавиши не повторяет ход
  if (code === 'KeyZ' || code === 'KeyU' || code === 'Backspace') {
    e.preventDefault();
    if (G.mode === 'classic') undo(); else toast(G.mode === 'timed' ? 'В режиме «На время» отмены нет' : 'В режиме «Без отмены» отмены нет', '', 1600);
    return;
  }
  if (code === 'KeyR') { e.preventDefault(); askNewGame(); }
});

/* ═══ Ввод: свайп по полю (палец, мышь, перо) ═══ */
let ptr = null;
function cancelPointer() { ptr = null; }
const swipeTh = () => clamp(geo.side * 0.06, 18, 34);
const swipeDir = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
zoneEl.addEventListener('pointerdown', e => {
  if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || screen !== 'game' || anyOverlay()) return;
  ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false };
  try { zoneEl.setPointerCapture(e.pointerId); } catch (_) {}
});
zoneEl.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id || ptr.done) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  // ход срабатывает, как только палец прошёл порог, — не дожидаясь отпускания; один свайп = один ход
  if (Math.max(Math.abs(dx), Math.abs(dy)) >= swipeTh()) { ptr.done = true; onDir(swipeDir(dx, dy)); }
});
zoneEl.addEventListener('pointerup', e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  if (!ptr.done) { if (Math.max(Math.abs(dx), Math.abs(dy)) >= 10) onDir(swipeDir(dx, dy)); else nudgeState(); }   // короткий быстрый свайп
  ptr = null;
});
zoneEl.addEventListener('pointercancel', e => { if (ptr && e.pointerId === ptr.id) ptr = null; });
zoneEl.addEventListener('contextmenu', e => e.preventDefault());

/* ═══ Кнопки игры и окон ═══ */
$('#btn-pause').addEventListener('click', () => { sfx.click(); pause(); });
$('#btn-undo').addEventListener('click', () => undo());
$('#p-resume').addEventListener('click', () => { sfx.click(); resume(); });
$('#p-new').addEventListener('click', () => { sfx.click(); askNewGame(); });
$('#p-rules').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openOv('ov-rules'); });
$('#p-settings').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; $('#ov-pause').classList.remove('open'); openSettings(true); });
$('#p-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('#w-continue').addEventListener('click', () => { sfx.click(); continueAfterWin(); });
$('#w-new').addEventListener('click', () => { sfx.click(); finalizeCurrent('quit'); startGame(G.n, G.mode); });
$('#w-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('#o-again').addEventListener('click', () => { sfx.click(); finalizeCurrent(G.reason || 'over'); startGame(G.n, G.mode); });
$('#o-undo').addEventListener('click', () => undo());
$('#o-view').addEventListener('click', () => { sfx.click(); closeOv('ov-over'); toast('Поле после партии · ⏸ или свайп — итоги', '', 1800); });
$('#o-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
