'use strict';
/* ═══ Управление ═══ */
function pos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function lift(d, x, y) {                        // на касании фигура выше пальца, чтобы её было видно
  const s = SHAPES[S.p[d.i].s]; d.px = x - s.w * G.c / 2;
  d.py = d.touch ? y - s.h * G.c - G.c * (G.land ? .15 : 1.1) : y - s.h * G.c / 2;
}
cv.addEventListener('pointerdown', e => {
  if (phase !== 'play' || drag || overlay() || (e.button && e.pointerType === 'mouse')) return;
  const [x, y] = pos(e), i = G.slots.findIndex(q => x >= q.x && x < q.x + q.w && y >= q.y - 4 && y < q.y + q.h + 12);
  if (i < 0 || !S.p[i]) return;
  e.preventDefault(); back = null; kb = null; drag = { i, id: e.pointerId, touch: e.pointerType !== 'mouse' };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  cv.classList.add('drag'); lift(drag, x, y); [drag.vx, drag.vy] = slotPos(i); drag.vc = G.pc; SFX.pick(); kick();
});
cv.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; lift(drag, ...pos(e)); kick(); });
function endDrag(e, cancel) {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  const d = drag; cv.classList.remove('drag');
  const t = cancel || phase !== 'play' ? null : target(d); drag = null;
  if (!t || !drop(d.i, t.x, t.y, d)) { if (S.p[d.i]) { back = { i: d.i, x: d.vx, y: d.vy, c: d.vc, t: now() }; SFX.back(); } }
  kick();
}
cv.addEventListener('pointerup', e => endDrag(e)); cv.addEventListener('pointercancel', e => endDrag(e, true)); cv.addEventListener('lostpointercapture', e => endDrag(e, true));

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const ov = overlay();
  if (e.key === 'Escape' || e.code === 'KeyP') {
    if (ov) { if (ov.id === 'ov-pause') resume(); else if (ov.querySelector('[data-close]')) closeOverlay(ov.id); } else if (screen === 'game' && phase === 'play') pause();
    return;
  }
  if (ov || screen !== 'game' || phase !== 'play' || drag || (e.target.closest && e.target.closest('button'))) return;
  const D = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] }[e.code];
  const n = '123'.indexOf(e.key), pick = i => {
    const s = SHAPES[S.p[i].s]; kb = { i, x: kb ? Math.min(kb.x, N - s.w) : (N - s.w) >> 1, y: kb ? Math.min(kb.y, N - s.h) : (N - s.h) >> 1 }; SFX.pick();
  };
  if (n >= 0 && e.key) { if (S.p[n]) pick(n); }
  else if (D) { if (!kb) pick(S.p.findIndex(Boolean)); else { const s = SHAPES[S.p[kb.i].s]; kb.x = Math.max(0, Math.min(N - s.w, kb.x + D[0])); kb.y = Math.max(0, Math.min(N - s.h, kb.y + D[1])); } }
  else if ((e.key === 'Enter' || e.key === ' ') && kb) { const k = kb; if (drop(k.i, k.x, k.y)) { const j = S.p.findIndex(Boolean); kb = null; if (phase === 'play' && j >= 0) { kb = k; pick(j); } } else SFX.back(); }
  else return;
  e.preventDefault(); kick();
});
