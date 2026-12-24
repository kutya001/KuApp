'use strict';
/* ═══════════════════════════════════════════════════════════════
 * INPUT — ход: щелчок / тап по подсвеченной клетке; стена — без кнопки, по пазу между клетками:
 *   мышь:    наведение на паз → призрак стены, щелчок → стена; R / ПКМ / колесо — повернуть призрак;
 *   касание: тап по пазу → призрак, ещё тап по нему или ✓ → стена; ⟳ — повернуть; ведение пальцем
 *            двигает призрак по пазам; тап по пустой клетке — убрать призрак (ход фишкой — один тап);
 *   прежний способ (armed): кнопка стен → провести по доске → отпустить, ориентация — по направлению.
 * Координаты (x, y) ниже — в системе поля: без отступа pad, с учётом поворота доски по сети.
 * ═════════════════════════════════════════════════════════════ */
let hover = null;     // мышь: {t:'m', r, c} — клетка хода под курсором | {t:'w', o, r, c} — паз под курсором
let pend = null;      // касание: выбранная, ещё не поставленная стена {o, r, c}
let rotLock = null;   // повёрнутый игроком призрак {r, c, o} — держится, пока призрак у того же пересечения пазов
let mouseXY = null;   // последняя позиция мыши над полем: по ней призрак пересчитывается каждый кадр
let tp = null;        // текущее касание поля: {id, x0, y0, moved, onG, mv}
let press = null;     // клетка хода под пальцем (подсветка нажатия)
let mdown = false, lastPtr = 'mouse', dragStart = null, dragGhost = null, hoverKey = '';

function clearInput() {
  armed = false; ghost = null; dragging = false; dragStart = null; dragGhost = null;
  hover = null; pend = null; rotLock = null; tp = null; press = null; mdown = false; hoverKey = '';
  cv.style.cursor = '';
}

function localXYc(cx, cy) {
  const rc = cv.getBoundingClientRect();
  let x = cx - rc.left, y = cy - rc.top;
  if (boardFlipped()) { x = G.w - x; y = G.h - y; }   // доска повёрнута на 180°
  return [x - G.pad, y - G.pad];
}
const localXY = e => localXYc(e.clientX, e.clientY);
// Прежний способ: ориентация — по направлению движения пальца, пока он не сдвинулся — по ближайшему пазу.
function wallAt(x, y, forced) {
  const fx = (x + G.gp / 2) / G.P, fy = (y + G.gp / 2) / G.P;
  const dx = Math.abs(fx - Math.round(fx)), dy = Math.abs(fy - Math.round(fy));
  const clampI = (v, n) => Math.min(n - 1, Math.max(1, Math.round(v)));
  const o = forced || (dy <= dx ? 'h' : 'v');
  return { o, r: clampI(fy, ROWS) - 1, c: clampI(fx, COLS) - 1 };
}
function cellAt(x, y) {
  const c = Math.floor((x + G.gp / 2) / G.P), r = Math.floor((y + G.gp / 2) / G.P);
  return (r >= 0 && r < ROWS && c >= 0 && c < COLS) ? [r, c] : null;
}
function setGhost(e) {
  const [x, y] = localXY(e);
  let forced = null;
  if (dragStart) {
    const mx = x - dragStart[0], my = y - dragStart[1];
    if (Math.hypot(mx, my) > G.cs * .35) forced = Math.abs(mx) >= Math.abs(my) ? 'h' : 'v';
  }
  dragGhost = wallAt(x, y, forced);
}

/* ── Попадание: паз (стена) и клетка хода ── */
// Номер ближайшей линии паза по оси (k — паз между клетками k-1 и k) и расстояние до его середины, px
function axisInfo(v) {
  const f = (v + G.gp / 2) / G.P, k = Math.round(f);
  return { k, d: Math.abs(f - k) * G.P };
}
// Стена у паза под точкой или null. band — полуширина полосы паза (паз + запас в соседние клетки), px.
// Центр стены — ближайшее пересечение пазов вдоль паза (у края поля — сдвиг внутрь); рамка поля — не паз.
// На пересечении пазов — ближний паз, но прежняя ориентация (prev у того же пересечения) сохраняется, пока
// перпендикулярный паз не ближе на 12 % клетки (пришли по горизонтальному пазу — стена остаётся горизонтальной
// и не мигает на самом пересечении). ho, hr, hc — паз и пересечение под указателем (до поворота и сдвига):
// повёрнутый игроком призрак (rotLock) держится, пока указатель у того же пересечения.
function grooveAt(x, y, band, prev) {
  const lim = G.gp / 2;
  if (x < -lim || y < -lim || x > COLS * G.P - lim || y > ROWS * G.P - lim) return null;
  const X = axisInfo(x), Y = axisInfo(y);
  const hOk = Y.k >= 1 && Y.k <= AR && Y.d <= band, vOk = X.k >= 1 && X.k <= AC && X.d <= band;
  if (!hOk && !vOk) return null;
  let o = hOk ? 'h' : 'v';
  if (hOk && vOk) {
    const r = Y.k - 1, c = X.k - 1, m = G.cs * .12;
    if (prev && prev.hr === r && prev.hc === c) o = prev.ho === 'h' ? (X.d + m < Y.d ? 'v' : 'h') : (Y.d + m < X.d ? 'h' : 'v');
    else o = Y.d <= X.d ? 'h' : 'v';
  }
  const w = o === 'h' ? { o, r: Y.k - 1, c: Math.min(AC, Math.max(1, X.k)) - 1 }
                      : { o, r: Math.min(AR, Math.max(1, Y.k)) - 1, c: X.k - 1 };
  w.ho = w.o; w.hr = w.r; w.hc = w.c;
  if (rotLock) {
    if (rotLock.hr === w.hr && rotLock.hc === w.hc) return { o: rotLock.o, r: rotLock.r, c: rotLock.c, ho: w.ho, hr: w.hr, hc: w.hc };
    rotLock = null;
  }
  return w;
}
// Стена под указателем с учётом правил: если ближайшая не встаёт, а другая стена через тот же участок паза
// (сдвинутая на клетку вдоль паза) встаёт — берём её (удобно ставить стену встык к уже стоящей).
// Повёрнутый игроком призрак не сдвигаем.
function pickWall(x, y, band, prev) {
  const w = grooveAt(x, y, band, prev);
  if (!w || rotLock || wallCheck(w.o, w.r, w.c).ok) return w;
  const k = w.o === 'h' ? w.c : w.r;                                  // стена занимает клетки k и k+1 вдоль паза
  const f = ((w.o === 'h' ? x : y) + G.gp / 2) / G.P;                 // указатель над клеткой k (f < k+1) или k+1
  const k2 = f < k + 1 ? k - 1 : k + 1;
  if (k2 < 0 || k2 >= (w.o === 'h' ? AC : AR)) return w;
  const a = w.o === 'h' ? { o: 'h', r: w.r, c: k2 } : { o: 'v', r: k2, c: w.c };
  if (!wallCheck(a.o, a.r, a.c).ok) return w;
  a.ho = w.ho; a.hr = w.hr; a.hc = w.hc;
  return a;
}
// Полоса паза: мышь — паз + 20 % клетки с каждой стороны; палец — паз + 30 % (на 360×640 это ≈ 24 px)
const bandOf = touch => G.gp / 2 + G.cs * (touch ? .3 : .2);
// Клетка хода под точкой — вся клетка (и её края, куда заходит полоса паза: здесь ход важнее стены).
// Сам паз между клетками всегда за стеной: спорный тап по пазу даёт лишь призрак, который надо подтвердить,
// а не необратимый (по сети) ход фишкой.
function moveAt(x, y) {
  for (const [r, c] of legalMoves(S, S.turn)) {
    const x0 = c * G.P, y0 = r * G.P;   // кромка клетки — уже паз
    if (x > x0 && x < x0 + G.cs && y > y0 && y < y0 + G.cs) return [r, c];
  }
  return null;
}
// Тап по выбранной стене: вся её длина, поперёк — паз и ~28 % соседних клеток
function onGhost(x, y, g) {
  const q = wallRect(g.o, g.r, g.c), X = x + G.pad, Y = y + G.pad;
  const m = Math.max(G.gp / 2, G.cs * .28), a = G.gp / 2;
  return g.o === 'h' ? X >= q.x - a && X <= q.x + q.w + a && Y >= q.y - m && Y <= q.y + q.h + m
                     : X >= q.x - m && X <= q.x + q.w + m && Y >= q.y - a && Y <= q.y + q.h + a;
}
const sameWall = (a, b) => !!a && !!b && a.o === b.o && a.r === b.r && a.c === b.c;
// Стены кончились — призраков не показываем (не мешают ходить фишкой), на щелчок по пазу — сообщение
const hasWalls = () => S.walls[S.turn] > 0;
function noWallsHint() { AudioSys.sfx.bad(); toast(WHY.none[1]); }

/* ── Можно ли поставить стену и почему нет ── */
const WHY = {   // [коротко — в подписи панели, полностью — в сообщении]
  none:   ['Стены закончились', 'Стены закончились'],
  busy:   ['Тут уже стена', 'Здесь уже стоит стена'],
  cross:  ['Пересекает стену', 'Стены нельзя пересекать'],
  over:   ['Налезает на стену', 'Стена налезает на другую стену'],
  self:   ['Отрежет вас от цели', 'Нельзя отрезать себя от цели'],
  opp:    ['Замурует соперника', 'Нельзя полностью отрезать соперника от цели'],
  both:   ['Перекроет путь к цели', 'Нельзя перекрыть путь к цели'],
  center: ['Замурует центр', 'Нельзя замуровать центр'],
};
function wallWhy(s, o, r, c, p) {
  if (s.walls[p] <= 0) return 'none';
  const i = r * AC + c;
  if ((o === 'h' ? s.h : s.v)[i]) return 'busy';
  if ((o === 'h' ? s.v : s.h)[i]) return 'cross';
  if (o === 'h' ? (H(s, r, c - 1) || H(s, r, c + 1)) : (V(s, r - 1, c) || V(s, r + 1, c))) return 'over';
  const n = clone(s); (o === 'h' ? n.h : n.v)[i] = p + 1;
  const cut0 = bfs(n, 0) >= 999, cut1 = bfs(n, 1) >= 999;
  if (cut0 && cut1) return GM === 'center' ? 'center' : 'both';
  if (cut0 || cut1) return (cut0 ? 0 : 1) === p ? 'self' : 'opp';
  return '';
}
const WC = { s: null, m: new Map() };   // кэш проверок стен для текущей позиции S (сбрасывается с новой позицией)
function wallCheck(o, r, c) {
  if (WC.s !== S) { WC.s = S; WC.m.clear(); }
  const k = o + r + ',' + c;
  let v = WC.m.get(k);
  if (!v) {
    const why = (r < 0 || r >= AR || c < 0 || c >= AC) ? 'busy' : wallWhy(S, o, r, c, S.turn);
    v = { ok: !why, why };
    WC.m.set(k, v);
  }
  return v;
}

/* ── Действия ── */
function pawnTo(r, c) { commit(doMove(S, r, c, S.turn), { t: 'm', r, c }); }
function placeWall(g) {
  if (!g || !canAct()) return false;
  const n = tryWall(S, g.o, g.r, g.c, S.turn);
  if (n) { commit(n, { t: 'w', o: g.o, r: g.r, c: g.c }); return true; }
  AudioSys.sfx.bad();
  toast(WHY[wallCheck(g.o, g.r, g.c).why || 'busy'][1]);
  return false;
}
// Повернуть призрак вокруг его середины (пересечения пазов); поворот держится, пока указатель у того же пересечения
function rotateGhost() {
  if (!canAct() || armed) return false;
  const g = pend || (hover && hover.t === 'w' ? hover : null);
  if (!g) return false;
  const o = g.o === 'h' ? 'v' : 'h', hr = g.hr != null ? g.hr : g.r, hc = g.hc != null ? g.hc : g.c, ho = g.ho || g.o;
  rotLock = { hr, hc, o, r: g.r, c: g.c };
  if (pend) pend = { o, r: g.r, c: g.c, ho, hr, hc };
  else hover = { t: 'w', o, r: g.r, c: g.c, ho, hr, hc };
  AudioSys.sfx.arm(); onHoverChange();
  return true;
}
// Призрак, который сейчас виден (и который поставит щелчок / Enter)
function currentGhost() {
  if (!canAct()) return null;
  if (armed && dragging) return dragGhost;
  if (pend) return pend;
  return hover && hover.t === 'w' ? hover : null;
}

/* ── Мышь: призрак и подсветка хода пересчитываются каждый кадр (ИИ мог сходить, пока курсор стоит) ── */
function updateHover() {
  let h = null;
  if (mouseXY && !pend && !(armed && dragging) && canAct()) {
    const [x, y] = localXYc(mouseXY.x, mouseXY.y);
    const mv = armed ? null : moveAt(x, y);
    if (mv) h = { t: 'm', r: mv[0], c: mv[1] };
    else if (hasWalls()) { const w = pickWall(x, y, bandOf(false), hover && hover.t === 'w' ? hover : null); if (w) h = Object.assign({ t: 'w' }, w); }
  }
  hover = h;
  const k = h ? h.t + (h.o || '') + h.r + ',' + h.c : '';
  if (k !== hoverKey) { hoverKey = k; onHoverChange(); }
}
function onHoverChange() {
  const g = hover && hover.t === 'w' ? hover : null;
  cv.style.cursor = !hover ? '' : g && !wallCheck(g.o, g.r, g.c).ok ? 'not-allowed' : 'pointer';
  updateHUD();
}
function mouseClick(e) {
  mouseXY = { x: e.clientX, y: e.clientY };
  updateHover();
  if (!canAct()) return;
  if (hover && hover.t === 'm') return pawnTo(hover.r, hover.c);
  if (hover && hover.t === 'w') return placeWall(hover);
  const [x, y] = localXY(e), cell = cellAt(x, y), me = S.pos[S.turn];
  if (!hasWalls() && grooveAt(x, y, bandOf(false), null)) return noWallsHint();
  if (cell && !(cell[0] === me[0] && cell[1] === me[1])) AudioSys.sfx.bad();
}

/* ── Касание: тап по пазу выбирает стену, второй тап по ней (или ✓) ставит ── */
function selectPend(w) {
  pend = { o: w.o, r: w.r, c: w.c, ho: w.ho || w.o, hr: w.hr != null ? w.hr : w.r, hc: w.hc != null ? w.hc : w.c };
  if (wallCheck(pend.o, pend.r, pend.c).ok) AudioSys.sfx.arm(); else AudioSys.sfx.bad();
  updateHUD();
}
function touchDown(e) {
  const [x, y] = localXY(e);
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  const onG = !!pend && onGhost(x, y, pend);
  const mv = onG ? null : moveAt(x, y);
  tp = { id: e.pointerId, x0: x, y0: y, moved: false, onG, mv };
  press = mv ? { r: mv[0], c: mv[1] } : null;
}
function touchMove(e) {
  if (!tp || e.pointerId !== tp.id) return;
  if (!canAct()) { tp = null; press = null; return; }
  const [x, y] = localXY(e);
  if (!tp.moved) {
    if (Math.hypot(x - tp.x0, y - tp.y0) < Math.max(10, G.cs * .35)) return;   // дрожание пальца — ещё тап
    if (tp.mv) { const m = moveAt(x, y); if (m && m[0] === tp.mv[0] && m[1] === tp.mv[1]) return; }
    tp.moved = true; press = null;
  }
  // ведение пальцем: призрак едет по пазам; над серединой клетки остаётся на прежнем месте
  const w = hasWalls() ? pickWall(x, y, bandOf(true), pend) : null;
  if (w && !sameWall(w, pend)) { pend = w; updateHUD(); }
}
function touchUp(e) {
  if (!tp || e.pointerId !== tp.id) return;
  const t = tp; tp = null; press = null;
  if (!canAct()) return;
  if (t.moved) { if (pend) selectPend(pend); return; }   // после ведения призрак ждёт подтверждения
  if (t.onG && pend) { placeWall(pend); return; }       // второй тап по выбранной стене
  if (t.mv) { pawnTo(t.mv[0], t.mv[1]); return; }        // ход — в один тап
  const w = pickWall(t.x0, t.y0, bandOf(true), pend);
  if (w) { if (hasWalls()) selectPend(w); else noWallsHint(); return; }
  if (pend) { pend = null; rotLock = null; updateHUD(); return; }   // тап мимо — убрать призрак
  const cell = cellAt(t.x0, t.y0), me = S.pos[S.turn];
  if (cell && !(cell[0] === me[0] && cell[1] === me[1])) AudioSys.sfx.bad();
}

/* ── События поля ── */
// чем человек пользуется (для текста подсказки): палец/перо или мышь
function notePtr(t) {
  if (ptrSeen && lastPtr === t) return;
  const was = touchUI();
  lastPtr = t; ptrSeen = true;
  if (touchUI() !== was && tipLeft > 0) updateHUD();
}
cv.addEventListener('pointerdown', e => {
  notePtr(e.pointerType);
  if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;   // ПКМ — поворот (contextmenu)
  if (!canAct()) return;
  AudioSys.init();
  if (armed) { dragging = true; cv.setPointerCapture(e.pointerId); dragStart = localXY(e); setGhost(e); return; }
  if (e.pointerType === 'mouse') { mouseXY = { x: e.clientX, y: e.clientY }; mdown = true; return; }   // действие — по отпусканию
  touchDown(e);
});
cv.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    mouseXY = { x: e.clientX, y: e.clientY };
    notePtr('mouse');
    if (pend) { pend = null; rotLock = null; updateHUD(); }   // мышь после пальца (ноутбук с сенсорным экраном)
  }
  if (dragging) { if (armed) setGhost(e); return; }
  if (e.pointerType !== 'mouse') touchMove(e);
});
// курсор ушёл с поля: призрак убрать; щелчок засчитывается, только если и нажали, и отпустили на поле
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !dragging) { mouseXY = null; mdown = false; } });
const endDrag = e => {
  if (!dragging) return;
  dragging = false; dragStart = null;
  const g = dragGhost; dragGhost = null;
  if (!armed || !g || !canAct()) return;
  placeWall(g);   // не вышло — сообщение с причиной, кнопка остаётся нажатой
};
cv.addEventListener('pointerup', e => {
  if (dragging) { endDrag(e); return; }
  if (e.pointerType === 'mouse') { if (mdown && e.button === 0) { mdown = false; mouseClick(e); } return; }
  touchUp(e);
});
cv.addEventListener('pointercancel', () => { dragging = false; dragStart = null; dragGhost = null; tp = null; press = null; mdown = false; });
cv.addEventListener('contextmenu', e => {
  e.preventDefault();                                   // своё меню браузера на поле не нужно (и долгий тап)
  if (lastPtr === 'mouse') rotateGhost();               // ПКМ — повернуть призрак
});
let wheelT = 0;
cv.addEventListener('wheel', e => {
  if (!canAct() || armed || !(pend || (hover && hover.t === 'w'))) return;
  e.preventDefault();
  const now = performance.now();
  if (now - wheelT < 180) return;                       // тачпад шлёт серию событий — один поворот
  wheelT = now; rotateGhost();
}, { passive: false });
// Тап вне поля (по фону экрана) убирает выбранную касанием стену
$('screen-game').addEventListener('pointerdown', e => {
  if (pend && e.target !== cv && !e.target.closest('button')) { pend = null; rotLock = null; updateHUD(); }
});

for (const p of [0, 1]) {
  // Кнопка стен — счётчик; тап по ней включает прежний способ «провести по доске»
  $('wbtn-' + p).addEventListener('click', () => {
    AudioSys.init();
    if (!canAct() || S.turn !== p) return;
    if (S.walls[p] === 0) { AudioSys.sfx.bad(); toast('Стены закончились'); return; }
    const on = !armed;
    clearInput(); armed = on;
    AudioSys.sfx.arm(); updateHUD();
  });
  $('rot-' + p).addEventListener('click', () => { if (S.turn === p && pend) rotateGhost(); });
  $('put-' + p).addEventListener('click', () => { if (S.turn === p && pend) placeWall(pend); });
}

/* ── Клавиатура ── */
function keyStep(d) {
  if (boardFlipped()) d ^= 1;                           // доска повёрнута: «вверх» на экране — вниз по полю
  const p = S.turn, [r, c] = S.pos[p], mv = legalMoves(S, p);
  for (const k of [1, 2]) {                             // шаг или прыжок через соседа по прямой
    const t = mv.find(([mr, mc]) => mr === r + DR[d] * k && mc === c + DC[d] * k);
    if (t) return pawnTo(t[0], t[1]);
  }
  AudioSys.sfx.bad();
  const o = S.pos[1 - p];
  if (o[0] === r + DR[d] && o[1] === c + DC[d] && !blocked(S, r, c, d)) toast('Обход соперника по диагонали — щелчком по клетке');
}
document.addEventListener('keydown', e => {
  if (e.altKey || ((e.ctrlKey || e.metaKey) && e.code !== 'KeyZ')) return;
  if (!$('screen-game').classList.contains('active') || document.querySelector('.kn-ov, .ku-dialog')) return;
  const key = e.key, code = e.code;
  if ($('menu-rules').classList.contains('open')) {
    if (key === 'Escape') { e.preventDefault(); $('btn-rules-close').click(); }
    return;
  }
  if ($('menu-pause').classList.contains('open')) {
    if (key === 'Escape' || code === 'KeyP') { e.preventDefault(); $('btn-resume').click(); }
    return;
  }
  if (anyMenu()) return;                                 // окно итогов
  if (code === 'KeyP' || (key === 'Escape' && !pend && !armed)) { e.preventDefault(); openPause(); return; }
  if (key === 'Escape') { e.preventDefault(); clearInput(); updateHUD(); return; }
  if (code === 'KeyU' || key === 'Backspace' || (code === 'KeyZ' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); if (!$('btn-undo').disabled) undo(); return; }
  if (!canAct()) return;
  if (code === 'KeyR') { e.preventDefault(); rotateGhost(); return; }
  if (key === 'Enter' || key === ' ') { const g = currentGhost(); if (g) { e.preventDefault(); placeWall(g); } return; }
  const d = { ArrowUp: 0, ArrowDown: 1, ArrowLeft: 2, ArrowRight: 3 }[key];
  if (d !== undefined) { e.preventDefault(); clearInput(); keyStep(d); }
});

// Подсказка «как поставить стену» — в строке статуса своей панели (часть раскладки, ничего не перекрывает):
// первые 3 своих хода за сессию или до первой поставленной стены. Текст — по устройству ввода: пока не было
// ни касания, ни мыши — по медиазапросам; потом — по тому, чем человек реально пользуется.
let tipLeft = 3, ptrSeen = false;
function touchUI() {
  if (ptrSeen) return lastPtr !== 'mouse';
  return matchMedia('(pointer:coarse)').matches ||
    (navigator.maxTouchPoints > 0 && !matchMedia('(hover:hover) and (pointer:fine)').matches);
}
const tipText = () => touchUI() ? 'стена — тап по пазу' : 'стена — щелчок по пазу';
