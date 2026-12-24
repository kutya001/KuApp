'use strict';
/* ═══ Управление ═══ */
/** Ближайшая к точке пустая (или заполняемая) клетка — на мелком поле не нужно попадать точно. */
function cellAt(cx, cy, slack) {
  const r = $('grid').getBoundingClientRect(), gx = (cx - r.left) / cs - .5, gy = (cy - r.top) / cs - .5; let b = -1, bd = slack;
  for (const i of blanks()) { const x = i % P.W, y = Math.floor(i / P.W), d = Math.hypot((flip ? y : x) - gx, (flip ? x : y) - gy); if (d < bd) { bd = d; b = i; } }
  return b;
}
let drag = null;
function down(e, v, from) { if (phase !== 'play' || drag || overlay() || (e.pointerType === 'mouse' && e.button)) return; drag = { id: e.pointerId, v, from, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', el: null, el0: e.target.closest('.mc-t') }; }
$('pool').addEventListener('pointerdown', e => { const b = e.target.closest('.mc-t'); if (b) { if (b.releasePointerCapture) try { b.releasePointerCapture(e.pointerId); } catch (_) {} down(e, +b.dataset.v); } });
$('grid').addEventListener('pointerdown', e => { const i = cellAt(e.clientX, e.clientY, 1.15); if (i >= 0) { const v = value(i); down(e, v !== null && !S.lock.includes(i) ? v : null, i); } });
window.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.el) {
    if (drag.v === null || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.el = document.createElement('div'); drag.el.className = 'mc-ghost'; drag.el.textContent = drag.v; document.body.appendChild(drag.el); if (drag.el0) drag.el0.classList.add('lift'); SFX.tap();
  }
  const y = e.clientY - (drag.touch ? 46 : 0); drag.el.style.transform = `translate(${e.clientX}px,${y}px) translate(-50%,-50%)`;
  const o = cellAt(e.clientX, y, 1.3), t = o >= 0 && !S.lock.includes(o) ? o : -1; if (t !== drag.over) { if (drag.over >= 0) els[drag.over].classList.remove('over'); if (t >= 0) els[t].classList.add('over'); drag.over = t; }
});
function endDrag(e, cancel) {
  if (!drag || (e && e.pointerId !== drag.id)) return; const d = drag; drag = null;
  if (d.el) {
    d.el.remove(); if (d.el0) d.el0.classList.remove('lift'); if (d.over >= 0) els[d.over].classList.remove('over'); if (cancel) return;
    if (d.over >= 0) put(d.over, d.v, d.from); else if (d.from !== undefined) put(d.from, null);
  } else if (!cancel) {
    if (d.from === undefined) { if (sel >= 0 && P.blank[sel] && !S.lock.includes(sel)) put(sel, d.v); else KuArcade.toast('Сначала выберите пустую клетку', 'top', 1600); }
    else if (d.from === sel && d.v !== null) put(sel, null); else { sel = d.from; SFX.tap(); refresh(); }
  }
}
window.addEventListener('pointerup', e => endDrag(e)); window.addEventListener('pointercancel', e => endDrag(e, true));
$('pool').addEventListener('click', e => { if (e.detail === 0) { const b = e.target.closest('.mc-t'); if (b && sel >= 0) put(sel, +b.dataset.v); } });   // Enter / пробел на плитке

document.addEventListener('keydown', e => {
  if (e.altKey || ((e.ctrlKey || e.metaKey) && e.code !== 'KeyZ')) return;
  const ov = overlay();
  if (e.key === 'Escape' || e.code === 'KeyP') { if (ov) { if (ov.id === 'ov-pause') closeOverlay('ov-pause'); else if (ov.querySelector('[data-close]')) closeOverlay(ov.id); } else if (screen === 'game' && phase === 'play') pause(); return; }
  if (ov || screen !== 'game' || phase !== 'play') return;
  const D = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (D) {
    const p = i => flip ? [Math.floor(i / P.W), i % P.W] : [i % P.W, Math.floor(i / P.W)], [sx, sy] = sel >= 0 ? p(sel) : [0, 0]; let b = -1, bd = 1e9;
    for (const i of blanks()) { const [x, y] = p(i), a = (x - sx) * D[0] + (y - sy) * D[1], q = Math.abs((x - sx) * D[1]) + Math.abs((y - sy) * D[0]); if (a > 0 && a + q * 2.2 < bd) { bd = a + q * 2.2; b = i; } }
    if (b >= 0) { sel = b; typed = ''; SFX.tap(); refresh(); }
  } else if (/^\d$/.test(e.key)) {
    if (sel < 0) return; const t = performance.now(); typed = t - typedT < 1200 ? typed + e.key : e.key; typedT = t;
    const have = [...poolCount()].filter(([, n]) => n > 0).map(([v]) => String(v)); let c = have.filter(v => v.startsWith(typed)); if (!c.length) { typed = e.key; c = have.filter(v => v.startsWith(typed)); }
    const go = () => { if (typed && have.includes(typed)) { const v = +typed; typed = ''; put(sel, v); } }; clearTimeout(typeTimer);
    if (c.length === 1 && c[0] === typed) go(); else if (c.length) { const want = typed; typeTimer = setTimeout(() => { if (typed === want) go(); }, 700); }
  } else if (e.key === 'Backspace' || e.key === 'Delete') { if (sel >= 0) put(sel, null); }
  else if (e.code === 'KeyZ') doUndo(); else if (e.code === 'KeyH') hint(); else return;
  e.preventDefault();
});
let typeTimer = 0;
