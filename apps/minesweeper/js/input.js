'use strict';
/* ═══ Ввод ═══ */
const ptrs = new Map();
let press = null, pinch = null, pan = null, fling = null, longTimer = 0, lastPinchEnd = 0;
let lastNum = { i: -1, t: 0 };                    // двойной щелчок по числу
// после броска пальцем увеличенное поле докатывается само
function flingStep(dt) {
  view.ox += fling.vx * dt; view.oy += fling.vy * dt; clampView(); dirty = true;
  const k = Math.exp(-dt / 180); fling.vx *= k; fling.vy *= k;
  if (Math.hypot(fling.vx, fling.vy) < .03) fling = null;
}
function cancelInput() {
  clearTimeout(longTimer); longTimer = 0;
  press = null; pinch = null; pan = null; fling = null; ptrs.clear();
  paintFace();
  if (pressCells) { pressCells = null; dirty = true; }
}
function cellAt(clientX, clientY) {
  const rect = cv.getBoundingClientRect();
  const x = (clientX - rect.left) * (view.cw / rect.width) - view.ox, y = (clientY - rect.top) * (view.ch / rect.height) - view.oy;
  const cx = Math.floor(x / view.cs), cy = Math.floor(y / view.cs);
  return cx >= 0 && cy >= 0 && cx < G.w && cy < G.h ? cy * G.w + cx : -1;
}
// какие клетки нарисовать нажатыми: закрытая клетка или закрытые соседи числа
function pressSet(i, chordOnly) {
  if (i < 0 || !playable()) return null;
  if (G.open[i]) {
    if (!G.B || G.B.num[i] <= 0 || !settings.chordPreview) return null;
    const out = []; for (const j of G.B.nb[i]) if (!G.open[j] && G.mark[j] !== 1) out.push(j);
    return out;
  }
  if (chordOnly) { const out = G.mark[i] !== 1 ? [i] : []; for (const j of MSE.nbs(G.w, G.h)[i]) if (!G.open[j] && G.mark[j] !== 1) out.push(j); return out; }
  return [i];
}
function setPress(list) { pressCells = list; dirty = true; paintFace(); }

// действие по клетке: open — тап/левая кнопка, flag — удержание/правая, chord — средняя/обе кнопки
function act(kind, i) {
  if (i < 0 || !playable()) return;
  if (G.state === 'idle') {
    if (kind === 'flag') { cycleMark(i); return; }
    if (kind === 'chord') return;
    if (G.mark[i] === 1) return;
    firstMove(i); return;
  }
  if (G.open[i]) {
    if (kind === 'open' && !settings.chordClick) { if (lastNum.i === i && now() - lastNum.t < 400) { lastNum.i = -1; chord(i); } else lastNum = { i, t: now() }; return; }
    if (kind === 'chord' || (kind === 'open' && settings.chordClick) || kind === 'longnum') { if (!chord(i) && kind !== 'longnum') { /* число без нужного числа флагов — ничего */ } }
    return;
  }
  if (kind === 'flag') { cycleMark(i); return; }
  if (kind === 'open') { if (G.mark[i] === 1) { sfx.nope(); return; } openCell(i); }
}
function tapKind() { return inputMode === 'flag' ? 'flag' : 'open'; }
function longKind() { return inputMode === 'flag' ? 'open' : 'flag'; }

cv.addEventListener('pointerdown', e => {
  if (screen !== 'game' || anyOverlay()) return;
  e.preventDefault();
  try { window.focus(); cv.focus({ preventScroll: true }); } catch (_) {}
  G.kbd = false;
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'touch' && ptrs.size === 2) {
    // щипок: отменить начатое нажатие
    clearTimeout(longTimer); longTimer = 0; press = null; setPress(null);
    if (view.zoomable) { const [a, b] = [...ptrs.values()]; const [mx, my] = areaPt((a.x + b.x) / 2, (a.y + b.y) / 2); pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, cs0: view.cs, mx, my }; }
    return;
  }
  if (ptrs.size > 1 && e.pointerType === 'touch') return;
  const stop = !!fling; fling = null;                  // касание останавливает прокрутку и ничего не открывает
  const i = cellAt(e.clientX, e.clientY);
  if (e.pointerType === 'mouse') {
    if (e.button === 2) {                               // правая: флаг сразу; с зажатой левой — «обе кнопки»
      if (press && press.btn === 0) { press.both = true; setPress(pressSet(press.i, true)); return; }
      act('flag', i); return;
    }
    if (e.button === 1) { press = { id: e.pointerId, i, btn: 1, x0: e.clientX, y0: e.clientY, both: true }; setPress(pressSet(i, true)); return; }
    if (e.button !== 0) return;
    press = { id: e.pointerId, i, btn: 0, x0: e.clientX, y0: e.clientY, both: (e.buttons & 2) === 2 };
    setPress(pressSet(i, press.both));
    return;
  }
  // палец (или перо): тап — действие режима, удержание — обратное
  press = { id: e.pointerId, i, btn: 0, x0: e.clientX, y0: e.clientY, touch: true, long: false, moved: stop };
  if (stop) return;
  setPress(pressSet(i));
  clearTimeout(longTimer);
  longTimer = setTimeout(() => {
    longTimer = 0;
    if (!press || press.id !== e.pointerId || press.moved) return;
    press.long = true; setPress(null);
    if (press.i >= 0) { vib(25); act(G.open[press.i] ? 'longnum' : longKind(), press.i); }
  }, LONG_MS);
});
cv.addEventListener('pointermove', e => {
  if (screen !== 'game') return;
  const p = ptrs.get(e.pointerId);
  if (p) { p.x = e.clientX; p.y = e.clientY; }
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, [mx, my] = areaPt((a.x + b.x) / 2, (a.y + b.y) / 2);
    setZoom(pinch.cs0 * d / pinch.d0, mx, my);
    view.ox += mx - pinch.mx; view.oy += my - pinch.my; clampView();
    pinch.mx = mx; pinch.my = my; pinch.cs0 = view.cs; pinch.d0 = d;
    return;
  }
  if (pan && pan.id === e.pointerId) {
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y, tt = now(), q = Math.max(1, tt - pan.t);
    pan.vx = pan.vx * .6 + dx / q * .4; pan.vy = pan.vy * .6 + dy / q * .4; pan.t = tt;
    view.ox += dx; view.oy += dy; pan.x = e.clientX; pan.y = e.clientY;
    clampView(); dirty = true; return;
  }
  if (e.pointerType === 'mouse' && (e.buttons & 3) === 3) {
    if (press && press.id === e.pointerId) { if (!press.both) { press.both = true; setPress(pressSet(press.i, true)); } }
    else if (!press && !pan && !anyOverlay()) { const i = cellAt(e.clientX, e.clientY); press = { id: e.pointerId, i, btn: 0, x0: e.clientX, y0: e.clientY, both: true }; setPress(pressSet(i, true)); }
  }
  if (press && press.id === e.pointerId) {
    const moved = Math.hypot(e.clientX - press.x0, e.clientY - press.y0) > 9;
    if (moved && !press.long && view.zoomable && view.cs > view.fit + 0.5 && !press.both) {
      // перетаскивание — прокрутка увеличенного поля
      clearTimeout(longTimer); longTimer = 0;
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: 0, vy: 0, t: now() }; press = null; setPress(null); return;
    }
    if (press.touch) { if (moved && !press.long) { press.moved = true; clearTimeout(longTimer); longTimer = 0; setPress(null); } return; }
    // мышь: нажатая клетка следует за курсором (как в классике)
    const i = cellAt(e.clientX, e.clientY);
    if (i !== press.i) { press.i = i; setPress(pressSet(i, press.both)); }
    return;
  }
  if (e.pointerType === 'mouse' && !e.buttons) { const i = cellAt(e.clientX, e.clientY); if (i !== hover) { hover = i; dirty = true; } }
});
function endPointer(e, cancelled) {
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size < 2) { pinch = null; lastPinchEnd = now(); } press = null; setPress(null); return; }
  if (pan && pan.id === e.pointerId) {
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!cancelled && !calm && now() - pan.t < 60 && Math.hypot(pan.vx, pan.vy) > .15) fling = { vx: pan.vx, vy: pan.vy };
    pan = null; return;
  }
  if (!press || press.id !== e.pointerId) return;
  const p = press; press = null; setPress(null);
  clearTimeout(longTimer); longTimer = 0;
  if (cancelled || p.long || p.moved || now() - lastPinchEnd < 250) return;
  if (p.touch) { act(G.open[p.i] ? 'open' : tapKind(), p.i); return; }
  const i = cellAt(e.clientX, e.clientY);
  if (p.both || p.btn === 1) { if (i >= 0 && G.open[i]) act('chord', i); return; }
  act('open', i);
}
cv.addEventListener('pointerup', e => endPointer(e, false));
cv.addEventListener('pointercancel', e => endPointer(e, true));
cv.addEventListener('lostpointercapture', e => { if (ptrs.has(e.pointerId)) endPointer(e, true); });
cv.addEventListener('pointerleave', () => { if (hover !== -1) { hover = -1; dirty = true; } });
cv.addEventListener('wheel', e => {
  if (!view.zoomable) return;
  e.preventDefault();
  const [x, y] = areaPt(e.clientX, e.clientY);
  setZoom(view.cs * Math.pow(1.0015, -e.deltaY), x, y);
}, { passive: false });
$('#screen-game').addEventListener('contextmenu', e => e.preventDefault());
$('#screen-game').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTimeout(() => { if (document.activeElement === b) b.blur(); }, 0); });

/* ── Клавиатура ── */
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('.ku-dialog')) return;
  const top = OVERLAYS.filter(isOpen).pop();
  if (top) {
    if (e.key === 'Escape') { e.preventDefault(); if (top === 'ov-pause') resume(); else if (top !== 'ov-over') closeOv(top); }
    if (e.code === 'F2' && screen === 'game' && (top === 'ov-over' || top === 'ov-pause')) { e.preventDefault(); $(top === 'ov-over' ? '#o-again' : '#p-new').click(); }
    return;
  }
  if (screen !== 'game') return;
  const k = e.code;
  if (k === 'KeyP' || k === 'Escape') { e.preventDefault(); pause(); return; }
  if (k === 'KeyR' || k === 'F2') { e.preventDefault(); newBoardBtn(); return; }
  if (k === 'KeyH') { e.preventDefault(); showHintInfo(); return; }
  if (k === 'Equal' || k === 'NumpadAdd') { setZoom(view.cs * 1.25); return; }
  if (k === 'Minus' || k === 'NumpadSubtract') { setZoom(view.cs / 1.25); return; }
  if (k === 'Digit0' || k === 'Numpad0') { setZoom(view.fit); return; }
  if (!playable()) return;
  const mv = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] }[k];
  if (mv) {
    e.preventDefault();
    if (!G.kbd || G.cursor < 0) { G.kbd = true; G.cursor = G.cursor >= 0 ? G.cursor : (G.startCell >= 0 ? G.startCell : Math.floor(G.h / 2) * G.w + Math.floor(G.w / 2)); }
    else { const x = clamp(G.cursor % G.w + mv[0], 0, G.w - 1), y = clamp(Math.floor(G.cursor / G.w) + mv[1], 0, G.h - 1); G.cursor = y * G.w + x; }
    ensureVisible([G.cursor]); dirty = true; return;
  }
  if (G.cursor < 0) return;
  if (k === 'Space' || k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); G.kbd = true; act('open', G.cursor); }
  else if (k === 'KeyF' || k === 'KeyX') { e.preventDefault(); G.kbd = true; act('flag', G.cursor); }
  else if (k === 'KeyC') { G.kbd = true; act('chord', G.cursor); }
});
// режим касания: F без курсора на поле
document.addEventListener('keydown', e => { if (screen === 'game' && !anyOverlay() && e.code === 'KeyM') { setInputMode(inputMode === 'dig' ? 'flag' : 'dig'); $('#game-hint').textContent = hintLine(); } });
