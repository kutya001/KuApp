'use strict';
/* ═══ Ввод ═══ */
function cellFromEvent(e) { const c = e.target.closest && e.target.closest('#grid .cell'); return c ? +c.dataset.i : -1; }
$('grid').addEventListener('click', e => {
  const i = cellFromEvent(e);
  if (i < 0 || !G) return;
  G.kbd = false;
  tryMove(i, e.pointerType === 'mouse' || e.detail === 0 ? 'mouse' : 'tap');
});
$('grid').addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !settings.preview || !G) return;
  const i = cellFromEvent(e);
  const p = i >= 0 && canAct() && G.legal.includes(i) ? i : -1;
  if (p !== previewAt) { previewAt = p; paintMarks(); }
});
$('grid').addEventListener('pointerleave', () => { if (previewAt >= 0) { previewAt = -1; paintMarks(); } });
let lastPtr = 'mouse';
$('grid').addEventListener('pointerdown', e => { lastPtr = e.pointerType || 'mouse'; });
function tryMove(i, how) {
  if (!G || screen !== 'game') return;
  if (!canAct()) {
    if (G.mode === 'net' && !G.over && G.turn !== G.my) toast('Сейчас ход соперника');
    return;
  }
  if (!G.legal.includes(i)) {
    if (G.board[i] === 0) { sfx.nope(); const c = view.cells[i]; c.classList.remove('ku-shake-x'); void c.offsetWidth; c.classList.add('ku-shake-x'); }
    if (G.sel >= 0) { G.sel = -1; paintMarks(); }
    return;
  }
  // подтверждение вторым касанием (настройка): первое касание показывает, что перевернётся
  if (settings.confirm && how !== 'key' && lastPtr !== 'mouse' && G.sel !== i) { G.sel = i; sfx.click(); paintMarks(); return; }
  G.sel = -1; previewAt = -1;
  if (G.mode === 'net') netMove(i); else commitMove(i);
}
$('btn-undo').addEventListener('click', () => undo());
$('btn-hint').addEventListener('click', () => hint());
$('moves').addEventListener('click', () => { if (G) openRecordFromGame(); });
$('moves').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && G) { e.preventDefault(); openRecordFromGame(); } });

document.addEventListener('keydown', e => {
  if (document.querySelector('.ku-dialog') || document.querySelector('.kn-ov')) return;
  const k = e.key;
  // окна: Esc закрывает верхнее
  const top = OVERLAYS.filter(isOpen);
  if (top.length) {
    if (top.includes('ov-record')) {
      if (k === 'ArrowLeft') { e.preventDefault(); recStep(REC.k - 1); return; }
      if (k === 'ArrowRight') { e.preventDefault(); recStep(REC.k + 1); return; }
      if (k === 'Home') { e.preventDefault(); recStep(0); return; }
      if (k === 'End') { e.preventDefault(); recStep(REC.steps.length - 1); return; }
    }
    if (k === 'Escape' || ((k === 'p' || k === 'P' || k === 'з' || k === 'З') && top.includes('ov-pause'))) {
      e.preventDefault();
      const id = top[top.length - 1];
      if (id === 'ov-end') return;
      closeOv(id);
    }
    return;
  }
  if (screen !== 'game' || !G) return;
  if (k === 'Escape' || k === 'p' || k === 'P' || k === 'з' || k === 'З') { e.preventDefault(); openPause(); return; }
  if (e.ctrlKey && (k === 'z' || k === 'Z' || k === 'я')) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'u' || k === 'U' || k === 'г' || k === 'Г' || k === 'Backspace') { e.preventDefault(); undo(); return; }
  if (k === 'h' || k === 'H' || k === 'р' || k === 'Р') { e.preventDefault(); hint(); return; }
  const n = G.n;
  const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1], 'ц': [-1, 0], 'ы': [1, 0], 'ф': [0, -1], 'в': [0, 1] };
  if (dirs[k]) {
    e.preventDefault();
    if (!G.kbd || G.cur < 0) { G.kbd = true; G.cur = G.legal.length ? G.legal[0] : (n / 2 - 1) * n + n / 2 - 1; paintMarks(); return; }
    const [dr, dc] = dirs[k];
    const r = Math.max(0, Math.min(n - 1, ((G.cur / n) | 0) + dr)), c = Math.max(0, Math.min(n - 1, (G.cur % n) + dc));
    G.cur = r * n + c; paintMarks();
    return;
  }
  if (k === 'Enter' || k === ' ') {
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('button, [role=button]') && !G.kbd) return;
    e.preventDefault();
    if (!G.kbd || G.cur < 0) { G.kbd = true; G.cur = G.legal.length ? G.legal[0] : 0; paintMarks(); return; }
    tryMove(G.cur, 'key');
  }
});
