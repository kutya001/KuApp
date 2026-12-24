'use strict';
/* ═════ Ввод ═════ */
let locked = false, noLock = false, expectUnlock = false, lastUnlock = 0, holdBtn = -1, nextRep = 0, drag = null;
let lastSpace = 0, lastW = 0, wheelT = 0, lastUpTap = 0;
const touches = new Map();
function updHint() { $('lockHint').hidden = !(mode === 'game' && running && !touchUI && !locked && !noLock); }
function requestLock() {
  if (locked || noLock) return;
  try { const r = cv.requestPointerLock(); if (r && typeof r.catch === 'function') r.catch(lockFail); } catch (e) { lockFail(); }
}
function lockFail() {
  if (performance.now() - lastUnlock < 1600) { updHint(); return; }   // браузер не даёт сразу после Esc — щелчок позже
  if (noLock) return;
  noLock = true; updHint();
  KuArcade.toast('Захват мыши недоступен — вращайте камеру, зажав кнопку мыши', 'top', 3500);
}
function exitLock() { if (document.pointerLockElement) { expectUnlock = true; try { document.exitPointerLock(); } catch (e) {} } }
document.addEventListener('pointerlockchange', () => {
  const was = locked; locked = document.pointerLockElement === cv;
  if (was && !locked) { lastUnlock = performance.now(); if (!expectUnlock && mode === 'game' && running) openPause(); }
  expectUnlock = false; updHint();
});
document.addEventListener('pointerlockerror', lockFail);
function look(dx, dy, k) {
  P.yaw -= dx * .0023 * S.sens * k;
  P.pitch = clamp(P.pitch - dy * .0023 * S.sens * k * (S.invY ? -1 : 1), -1.55, 1.55);
  if (Math.abs(P.yaw) > Math.PI * 4) P.yaw %= Math.PI * 2;
}
function mouseAct(btn) {
  if (btn === 1) { doPick(); return; }
  if (tool === 1) { setCorner(btn === 2 ? 1 : 0); return; }
  if (btn === 0) doBreak(); else if (btn === 2) doPlace();
}
function tapAct(long) {
  if (tool === 1) { if (!long) setCorner(-1); return; }
  if (long ? !breakMode : breakMode) doBreak(); else doPlace();
}
// мышь
cv.addEventListener('mousedown', e => {
  if (mode !== 'game' || !running || performance.now() - lastTouch < 800) return;   // после касания браузер шлёт и мышиные события
  if (S.touch === 0 && touchUI) setTouchUI(false);
  e.preventDefault();
  if (!locked && !noLock) { requestLock(); return; }                // первый щелчок только захватывает мышь
  if (locked) { mouseAct(e.button); holdBtn = (tool === 1 || e.button === 1) ? -1 : e.button; nextRep = performance.now() + 300; }
  else drag = { x: e.clientX, y: e.clientY, b: e.button, moved: false };
});
window.addEventListener('mouseup', () => { if (drag && !drag.moved && running) mouseAct(drag.b); drag = null; holdBtn = -1; });
window.addEventListener('mousemove', e => {
  if (!running) return;
  if (locked) look(e.movementX || 0, e.movementY || 0, 1);
  else if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (drag.moved) look(e.movementX || 0, e.movementY || 0, 1);
  }
});
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  if (!running) return;
  e.preventDefault();
  const t = performance.now(); if (!e.deltaY || t - wheelT < 60) return; wheelT = t;
  selectSlot(slot + (e.deltaY > 0 ? 1 : -1));
}, { passive: false });
// касания: ведение — обзор, касание — действие, долгое нажатие — обратное действие
cv.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  lastTouch = performance.now();
  if (S.touch === 0 && !touchUI) setTouchUI(true);
  if (mode !== 'game' || !running) return;
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, long: false, next: 0 });
});
cv.addEventListener('pointermove', e => {
  const t = touches.get(e.pointerId); if (!t) return;
  const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
  if (!t.moved && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) > 10) t.moved = true;
  if (t.moved && running) look(dx, dy, 2.2);
});
function touchEnd(e) {
  const t = touches.get(e.pointerId); if (!t) return;
  touches.delete(e.pointerId);
  if (e.type === 'pointerup' && running && !t.moved && !t.long && performance.now() - t.t < 400) tapAct(false);
}
cv.addEventListener('pointerup', touchEnd); cv.addEventListener('pointercancel', touchEnd);
// джойстик
const stick = $('stick'), knob = $('knob');
function joyMove(e) {
  const R = 46; let dx = e.clientX - JOY.cx, dy = e.clientY - JOY.cy;
  const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
  const ax = dx / R, ay = dy / R, dead = Math.hypot(ax, ay) < .12;
  JOY.x = dead ? 0 : ax; JOY.y = dead ? 0 : ay;
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}
stick.addEventListener('pointerdown', e => {
  e.preventDefault(); lastTouch = performance.now();
  try { stick.setPointerCapture(e.pointerId); } catch (_) {}
  const r = stick.getBoundingClientRect(); JOY.id = e.pointerId; JOY.cx = r.left + r.width / 2; JOY.cy = r.top + r.height / 2;
  joyMove(e);
});
stick.addEventListener('pointermove', e => { if (e.pointerId === JOY.id) joyMove(e); });
function joyEnd(e) { if (e.pointerId !== JOY.id) return; JOY.id = null; JOY.x = JOY.y = 0; knob.style.transform = ''; }
stick.addEventListener('pointerup', joyEnd); stick.addEventListener('pointercancel', joyEnd);
function holdKey(el, key) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); lastTouch = performance.now();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    TB[key] = true; el.classList.add('pressed');
    if (key === 'up') { const t = performance.now(); if (t - lastUpTap < 300) { if (running) toggleFly(); lastUpTap = 0; } else lastUpTap = t; }
  });
  const off = () => { TB[key] = false; el.classList.remove('pressed'); };
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
}
holdKey($('tJump'), 'up'); holdKey($('tDown'), 'down');
$('tFly').addEventListener('click', () => { if (running) toggleFly(); });
$('tMode').addEventListener('click', () => {
  breakMode = !breakMode; $('tMode').innerHTML = ico(breakMode ? 'pick' : 'brick');
  KuArcade.toast(breakMode ? 'Касание — сломать, долгое — поставить' : 'Касание — поставить, долгое — сломать', 'top', 1600);
});
// клавиатура (по физическим клавишам — работает и в русской раскладке)
window.addEventListener('keydown', e => {
  if (ovOpen('ovLoad')) return;
  const c = e.code, inInput = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
  const top = STACK.find(ovOpen);
  if (top) {
    if (c === 'Escape') { e.preventDefault(); if (top === 'ovInv' || top === 'ovPause') resume(); else closeOv(top); }
    else if (top === 'ovInv' && !inInput && c === 'KeyE') { e.preventDefault(); resume(); }
    else if (top === 'ovInv' && !inInput && /^Digit[1-9]$/.test(c)) selectSlot(+c.slice(5) - 1);
    else if (top === 'ovNew' && c === 'Enter') { e.preventDefault(); createWorld(); }
    return;
  }
  if (mode !== 'game' || !running || inInput) return;
  if (e.ctrlKey || e.metaKey) {
    if (c === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (c === 'KeyY') { e.preventDefault(); redo(); }
    return;
  }
  if (c === 'Space' || c === 'Tab' || c.startsWith('Arrow')) e.preventDefault();
  keys[c] = true;
  if (e.repeat) return;
  const t = performance.now();
  switch (c) {
    case 'Space': if (t - lastSpace < 300) { toggleFly(); lastSpace = 0; } else lastSpace = t; break;
    case 'KeyW': if (t - lastW < 300) sprintLatch = true; lastW = t; break;
    case 'KeyE': openInv(); break;
    case 'KeyB': setTool(tool ? 0 : 1); break;
    case 'KeyF': toggleFly(); break;
    case 'KeyP': shot(); break;
    case 'Escape': openPause(); break;
    default: if (/^Digit[1-9]$/.test(c)) selectSlot(+c.slice(5) - 1);
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyW') sprintLatch = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; sprintLatch = false; });

/* ── Кнопки ── */
$('btnNew').onclick = () => {
  if (!gl) { KuArcade.alert('Браузер не поддерживает WebGL — КуКрафт не запустится.'); return; }
  $('nwName').value = 'Мир ' + (worlds.length + 1); $('nwSeed').value = '';
  nwG = normGen({}, segVal('nwType'), segVal('nwH')); updSizeUI();
  openOv('ovNew');
  if (!isCoarse) setTimeout(() => { try { $('nwName').focus({ preventScroll: true }); $('nwName').select(); } catch (e) {} }, 60);
};
document.querySelectorAll('#nwType,#nwSize,#nwH').forEach(g => g.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  g.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
  if (g.id === 'nwType') nwG = normGen({}, +b.dataset.v, segVal('nwH'));   // у равнины свои значения по умолчанию
  updSizeUI();
}));
/* ── Настройки генерации нового мира ── */
let nwG = normGen({}, 0, 128);
const NW_SEG = [['relief', 'Холмистость', ['Ровно', 'Мягко', 'Обычно', 'Круто']], ['mount', 'Горы', ['Нет', 'Низкие', 'Обычные', 'Высокие']],
  ['scale', 'Размах рельефа', ['Мелкий', 'Обычный', 'Крупный']], ['trees', 'Деревья', LV4], ['plants', 'Трава и цветы', LV4],
  ['ores', 'Руды', LV4], ['caves', 'Пещеры', LV4], ['animals', 'Животные', LV4]];
function updSizeUI() {
  const s = segVal('nwSize'), hb = $('nwH').querySelectorAll('button');
  hb.forEach(x => { x.disabled = !volOK(s, +x.dataset.v); });
  if (!volOK(s, segVal('nwH'))) hb.forEach(x => x.classList.toggle('active', +x.dataset.v === 128));   // высокий мир — только до 512
  const h = segVal('nwH'), mb = memMB(s, h), el = $('nwMem');
  nwG = normGen(nwG, segVal('nwType'), h);                  // уровень моря и высота равнины — в пределах высоты
  el.textContent = 'Около ' + mb + ' МБ памяти' + (mb > 100 ? ' · большой мир дольше создаётся и сохраняется' : '') +
    (s > 512 ? ' · высота 256 — для миров до 512' : '');
  el.classList.toggle('warn', mb > 100);
  renderAdv();
}
function renderAdv() {
  const t = segVal('nwType'), h = segVal('nwH'), flat = t === 1;
  const rg = (k, label, min, max) => '<span class="ku-label">' + label + '</span><div class="nw-rg"><input type="range" min="' + min + '" max="' + max +
    '" step="1" data-g="' + k + '" value="' + nwG[k] + '" aria-label="' + label + '"><b id="nwv_' + k + '">' + nwG[k] + '</b></div>';
  let s = flat ? rg('flat', 'Высота поверхности', 1, h - 40) : rg('sea', 'Уровень моря', 4, h - 40);
  for (const [k, label, opts] of NW_SEG) {
    if (flat && (k === 'relief' || k === 'mount' || k === 'scale')) continue;
    s += '<span class="ku-label">' + label + '</span><div class="ku-seg" data-g="' + k + '">' +
      opts.map((o, i) => '<button type="button" data-v="' + i + '"' + (i === nwG[k] ? ' class="active"' : '') + '>' + o + '</button>').join('') + '</div>';
  }
  $('nwAdv').innerHTML = s;
}
$('nwAdv').addEventListener('click', e => {
  const b = e.target.closest('[data-g] button'); if (!b) return;
  const g = b.parentNode; nwG[g.dataset.g] = +b.dataset.v;
  g.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
});
$('nwAdv').addEventListener('input', e => {
  const r = e.target.closest('input[data-g]'); if (!r) return;
  nwG[r.dataset.g] = +r.value; $('nwv_' + r.dataset.g).textContent = r.value;
});
$('nwMoreBtn').onclick = () => {
  const on = $('nwAdv').hidden; $('nwAdv').hidden = !on; $('nwMoreBtn').setAttribute('aria-expanded', String(on));
};
$('nwOk').onclick = createWorld;
$('nwCancel').onclick = () => closeOv('ovNew');
$('btnImport').onclick = () => $('fileIn').click();
$('fileIn').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
$('btnSet').onclick = () => { renderSet(); openOv('ovSet'); };
$('btnHelp').onclick = () => openOv('ovHelp');
$('pResume').onclick = resume;
$('pSet').onclick = () => { renderSet(); openOv('ovSet'); };
$('pHelp').onclick = () => openOv('ovHelp');
$('pShot').onclick = shot;
$('pExport').onclick = () => { if (cur) exportWorld(cur); };
$('pExit').onclick = exitWorld;
$('setClose').onclick = () => closeOv('ovSet');
$('helpClose').onclick = () => closeOv('ovHelp');
$('invClose').onclick = resume;
$('invSearch').addEventListener('input', () => { if ($('invSearch').value.trim()) invCat = -1; renderInv(); });   // поиск — по всем разделам
$('invTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-c]'); if (!t) return;
  invCat = +t.dataset.c; renderInv(); $('invBody').scrollTop = 0;
});
// мышь над блоком — его название внизу окна
$('invBody').addEventListener('mouseover', e => { const it = e.target.closest('[data-b]'); if (it) $('invCur').innerHTML = '<b>' + B[+it.dataset.b].name + '</b>'; });
$('invBody').addEventListener('mouseleave', showInvCur);
$('selClose').onclick = () => setTool(0);
$('invBody').addEventListener('click', e => {
  const it = e.target.closest('[data-b]'); if (!it) return;
  const b = +it.dataset.b; hot[slot] = b; renderHot(); renderInv(); sfx('place');
  KuArcade.toast(B[b].name + ' → ячейка ' + (slot + 1), 'top', 1000);
});
['hotbar', 'invHot'].forEach(id => $(id).addEventListener('click', e => { const s = e.target.closest('.slot'); if (s) selectSlot(+s.dataset.k); }));
$('bUndo').onclick = () => { if (mode === 'game') undo(); };
$('bRedo').onclick = () => { if (mode === 'game') redo(); };
$('bTool').onclick = () => { if (running) setTool(tool ? 0 : 1); };
$('bInv').onclick = openInv;
$('bPause').onclick = openPause;
$('selPanel').addEventListener('click', e => { const b = e.target.closest('[data-op]'); if (b && running) areaOp(b.dataset.op); });
// щелчок по подложке закрывает окно
['ovNew', 'ovSet', 'ovHelp', 'ovInv'].forEach(id => $(id).addEventListener('click', e => {
  if (e.target !== $(id)) return;
  if (id === 'ovInv') resume(); else closeOv(id);
}));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'game') { if (running) openPause(); else saveWorld(); }
});
window.addEventListener('pagehide', () => { if (mode === 'game') saveWorld(); });
// платформа ждёт этот Promise, прежде чем выгрузить игру (index.html → retireFrame)
window.kuBeforeClose = () => {
  if (mode !== 'game' || !storeOK) return saving || syncing;
  pauseGame(); exitLock();
  return saveWorld().then(() => { cur = null; return syncWorlds(); });
};
window.addEventListener('resize', () => { needDraw = true; });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ctxLost = true; });
cv.addEventListener('webglcontextrestored', () => {
  ctxLost = false; initGL();
  for (const s of secs) { s.vo = s.io = s.vt = s.it = null; s.no = s.nt = 0; s.dirty = true; }
  needDraw = true;
});
