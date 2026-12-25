'use strict';
// === УПРАВЛЕНИЕ (pointer-события: мышь, тач и перо) ===
function capture(el, e) { try { el.setPointerCapture(e.pointerId); } catch (err) {} }

// === ВИНТ И НАКЛОН КИЯ ===
// spin.x — вправо, spin.y — вниз (оттяжка), в долях от 0.5R (дальше — кикс), шаг 1 %; elev — наклон кия 0…75°
const spinCtrl = $('spin-control'), spinDot = $('spin-dot'), bigBall = $('big-ball'), bigDot = $('big-dot');
const ELEV_MAX = 75;
function spinChanged() {
  const s = gameState.spin, deg = Math.round(gameState.elev * 180 / Math.PI);
  const place = (dot, box) => { const r = box.clientWidth / 2; dot.style.transform = `translate(calc(-50% + ${s.x * r}px), calc(-50% + ${s.y * r}px))`; };
  place(spinDot, spinCtrl); place(bigDot, bigBall);
  const v = Math.round(-s.y * 100), h = Math.round(s.x * 100);
  $('spin-read-v').textContent = v > 0 ? 'Накат ' + v + '\u00a0%' : v < 0 ? 'Оттяжка ' + (-v) + '\u00a0%' : 'По центру';
  $('spin-read-h').textContent = h > 0 ? 'Вправо ' + h + '\u00a0%' : h < 0 ? 'Влево ' + (-h) + '\u00a0%' : 'Без бокового';
  $('elev-range').value = deg;
  $('elev-read').textContent = deg === 0 ? '0° — кий горизонтально' : deg + '°';
  const a = deg * Math.PI / 180, cx = 170, cy = 70, rr = 22;   // кий касается шара слева и уходит вверх под углом
  const tx = cx - rr * Math.cos(a) - 2, ty = cy - rr * Math.sin(a);
  const cue = $('elev-cue'); cue.setAttribute('x1', tx); cue.setAttribute('y1', ty);
  cue.setAttribute('x2', tx - 150 * Math.cos(a)); cue.setAttribute('y2', ty - 150 * Math.sin(a));
  const badge = $('elev-badge'); badge.hidden = deg === 0; badge.textContent = deg + '°';
}
function setSpin(x, y) {
  x = Math.round(x * 100) / 100; y = Math.round(y * 100) / 100;
  const d = Math.sqrt(x * x + y * y); if (d > 1) { x = Math.round(x / d * 100) / 100; y = Math.round(y / d * 100) / 100; }
  gameState.spin = new Vec2(x, y); spinChanged();
}
function setElev(deg) { gameState.elev = Math.max(0, Math.min(ELEV_MAX, Math.round(deg))) * Math.PI / 180; spinChanged(); }
function resetSpin() { gameState.spin = new Vec2(0, 0); gameState.elev = 0; spinChanged(); }
function spinFromPointer(box, e) {
  const r = box.getBoundingClientRect(), rad = r.width / 2;
  setSpin((e.clientX - r.left - rad) / rad, (e.clientY - r.top - rad) / rad);
}
const canSpin = () => myAction() && !gameState.ballsMoving;
// маленький шар: протянуть — сразу поменять точку удара, тап — открыть точную настройку
let spinPointer = null, spinX0 = 0, spinY0 = 0, spinDrag = false;
spinCtrl.addEventListener('pointerdown', e => {
  if (!canSpin()) return;
  e.preventDefault(); spinPointer = e.pointerId; capture(spinCtrl, e); spinX0 = e.clientX; spinY0 = e.clientY; spinDrag = false;
});
spinCtrl.addEventListener('pointermove', e => {
  if (e.pointerId !== spinPointer) return;
  if (!spinDrag && Math.abs(e.clientX - spinX0) + Math.abs(e.clientY - spinY0) > 5) spinDrag = true;
  if (spinDrag) spinFromPointer(spinCtrl, e);
});
spinCtrl.addEventListener('pointerup', e => {
  if (e.pointerId !== spinPointer) return;
  spinPointer = null;
  if (!spinDrag) openSpinPanel();
});
spinCtrl.addEventListener('pointercancel', e => { if (e.pointerId === spinPointer) spinPointer = null; });
spinCtrl.addEventListener('keydown', e => {
  if (e.code !== 'Enter' && e.code !== 'Space') return;
  e.preventDefault(); e.stopPropagation(); openSpinPanel();
});
$('btn-spin-reset').onclick = e => { e.currentTarget.blur(); if (canSpin()) resetSpin(); };
let spinFocusBack = null;
function openSpinPanel() {
  if (anyOverlay() || !canSpin()) return;
  spinFocusBack = document.activeElement;
  $('menu-spin').classList.add('open'); spinChanged();
  bigBall.focus({ preventScroll: true });                    // клавиатура: стрелки сразу двигают точку удара
}
function closeSpinPanel() {
  const was = $('menu-spin').classList.contains('open');
  $('menu-spin').classList.remove('open');
  if (was && $('menu-spin').contains(document.activeElement)) {   // фокус — туда, откуда открыли (клавиатурой — на шар винта)
    if (spinFocusBack === spinCtrl) spinCtrl.focus({ preventScroll: true }); else document.activeElement.blur();
  }
  spinFocusBack = null;
}
$('btn-spinp-x').onclick = $('btn-spinp-done').onclick = closeSpinPanel;
$('btn-spinp-reset').onclick = () => resetSpin();
$('btn-spin-center').onclick = () => setSpin(0, 0);
let bigPointer = null;
bigBall.addEventListener('pointerdown', e => { e.preventDefault(); bigPointer = e.pointerId; capture(bigBall, e); spinFromPointer(bigBall, e); });
bigBall.addEventListener('pointermove', e => { if (e.pointerId === bigPointer) spinFromPointer(bigBall, e); });
bigBall.addEventListener('pointerup', e => { if (e.pointerId === bigPointer) bigPointer = null; });
bigBall.addEventListener('pointercancel', e => { if (e.pointerId === bigPointer) bigPointer = null; });
bigBall.addEventListener('keydown', e => {                   // стрелки — ±1 % (с Shift — 5 %), Home — центр
  const k = e.shiftKey ? 0.05 : 0.01, s = gameState.spin;
  const d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[e.code];
  if (d) setSpin(s.x + d[0], s.y + d[1]); else if (e.code === 'Home') setSpin(0, 0); else return;
  e.preventDefault(); e.stopPropagation();
});
// кнопка с автоповтором при удержании (шаг 1 % / 1°)
function holdRepeat(btn, fn) {
  let t1 = null, t2 = null;
  const stop = () => { clearTimeout(t1); clearInterval(t2); t1 = t2 = null; };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); stop(); fn(); t1 = setTimeout(() => { t2 = setInterval(fn, 55); }, 380); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => btn.addEventListener(ev, stop));
  btn.addEventListener('click', e => { if (e.detail === 0) fn(); });   // Enter/пробел на кнопке
}
document.querySelectorAll('[data-nudge]').forEach(b => {
  const [nx, ny] = b.dataset.nudge.split(',').map(Number);
  holdRepeat(b, () => setSpin(gameState.spin.x + nx * 0.01, gameState.spin.y + ny * 0.01));
});
holdRepeat($('elev-minus'), () => setElev(gameState.elev * 180 / Math.PI - 1));
holdRepeat($('elev-plus'), () => setElev(gameState.elev * 180 / Math.PI + 1));
$('elev-range').addEventListener('input', e => setElev(+e.target.value));

// Сила: тянуть вниз (кий отходит назад), отпустить — удар
// Сила: тянуть вниз (в компактном портретном режиме — вправо), отпустить — удар.
// Касание без протяжки удар не делает: случайный тап по шкале не должен бить.
const powerSlider = $('power-slider'); const powerFill = $('power-fill'); const powerHandle = $('power-handle');
let powerPointer = null, powerX0 = 0, powerY0 = 0, powerMoved = false;
const powerVal = $('power-val'), shootBtn = $('btn-shoot'), shootSub = $('shoot-sub');
const POWER_END = 36;          // px: зоны «−» и «+» на концах шкалы (телефон, удар кнопкой)
const powerEnds = () => powerSlider.classList.contains('ends');
function setPowerUI(percent) {
  const v = (percent * 100) + '%';
  if (powerHoriz) { powerFill.style.width = v; powerFill.style.height = ''; powerHandle.style.left = v; powerHandle.style.top = ''; }
  else { powerFill.style.height = v; powerFill.style.width = ''; powerHandle.style.top = v; powerHandle.style.left = ''; }
  powerVal.textContent = Math.round(percent * 100) + '%';
  powerSlider.setAttribute('aria-valuenow', Math.round(percent * 100));
  updateShootBtn();
}
let shootSubText = '';
function updateShootBtn() {
  const off = !(gameState.aimPower >= minPower()) || gameState.ballsMoving || !gameState.selectedBall || !canControl() || !aimPhase();
  if (shootBtn.disabled !== off) shootBtn.disabled = off;
  // под словом «Ударить» — с какой силой будет удар (или что силу ещё не задали)
  const sub = gameState.aimPower >= minPower() ? 'сила ' + Math.round(gameState.aimPower * 100) + '%' : 'задайте силу';
  if (sub !== shootSubText) { shootSubText = sub; shootSub.textContent = sub; }
}
function adjustPower(d) {
  if (gameState.ballsMoving || !myAction() || !aimPhase()) return;
  gameState.aimPower = Math.max(0, Math.min(1, Math.round((gameState.aimPower + d) * 100) / 100));
  setPowerUI(gameState.aimPower);
}
holdRepeat($('power-minus'), () => adjustPower(-0.01));
holdRepeat($('power-plus'), () => adjustPower(0.01));
shootBtn.onclick = () => { resumeAudio(); releaseShot(); };
// зона шкалы под пальцем: −1 — «−», +1 — «+», 0 — сама шкала
function powerZoneAt(e) {
  if (!powerEnds()) return 0;
  const rect = powerSlider.getBoundingClientRect();
  const pos = powerHoriz ? e.clientX - rect.left : e.clientY - rect.top, len = powerHoriz ? rect.width : rect.height;
  return pos < POWER_END ? -1 : pos > len - POWER_END ? 1 : 0;
}
function updatePowerFromSlider(e) {
  const rect = powerSlider.getBoundingClientRect(), z = powerEnds() ? POWER_END : 0;
  const f = powerHoriz ? (e.clientX - rect.left - z) / Math.max(1, rect.width - 2 * z) : (e.clientY - rect.top - z) / Math.max(1, rect.height - 2 * z);
  gameState.aimPower = Math.max(0, Math.min(100, Math.round(f * 100))) / 100;   // шаг 1 %: сила на экране = сила удара
  setPowerUI(gameState.aimPower);
}
// Отпустили ползунок: кий разгоняется к шару; в момент касания шар получает скорость и вращение
// В режиме «кнопкой» сила после удара остаётся — следующий удар можно сделать с той же силой.
function releaseShot() {
  const p = gameState.aimPower, b = gameState.selectedBall;
  if (!shootByButton) { gameState.aimPower = 0; setPowerUI(0); }
  if (p < minPower() || gameState.ballsMoving || !b || !b.active || !canControl() || !aimPhase()) return;
  const ang = gameState.aimAngle, spin = new Vec2(gameState.spin.x, gameState.spin.y), elev = gameState.elev;
  beginStroke(b, ang, p, () => fireShot(b, ang, p, spin, elev), elev, spin);
  updateShootBtn();
}
// Кий коснулся шара: биток «в игре» (с руки — больше не переставить), судья следит за ударом
function fireShot(b, ang, p, spin, elev) {
  if (!b.active) return;
  if (isTrain()) trainMark(ang, p);
  const g = gameState, h = g.phase === 'place' ? g.hand : null;
  const ref = { brk: !!g.breakShot, zone: h && h.rule ? h.zone : null };
  g.hitOccurred = false; g.selectedBall = b; g.shotSeq++;
  g.phase = 'aim'; g.hand = null; resetHandUI();
  referee = new Referee(balls, balls.indexOf(b), ref);
  const dx = Math.cos(ang), dy = Math.sin(ang), v0 = shotSpeed(p);
  // старт удара — с полной точностью: разбой хаотичен, округление дало бы у соперника другой разлёт
  const start = isNet() ? balls.map(o => ({ x: o.x, y: o.y, a: o.active ? 1 : 0 })) : null;
  applyCue(b, dx, dy, v0, spin, elev);
  b.sleep = false;
  if (start) pendingShot = { v: SHOT_VERSION, seq: g.shotSeq, idx: balls.indexOf(b), start, vel: { x: b.vx, y: b.vy }, w: { x: b.wx, y: b.wy, z: b.wz },
                             el: elev || 0, p, ref };
  g.ballsMoving = true;
  playSound('cue', v0);
}
// «−» / «+» на концах шкалы: нажали — 1 %, держим — повтор; повели палец — обычная протяжка шкалы
let powerZone = 0, powerHoldT = 0, powerRepT = 0;
function powerZoneStop() {
  clearTimeout(powerHoldT); clearInterval(powerRepT); powerHoldT = powerRepT = 0;
  if (powerZone) powerSlider.querySelector(powerZone < 0 ? '.power-end.m' : '.power-end.p').classList.remove('hit');
  powerZone = 0;
}
powerSlider.addEventListener('pointerdown', e => {
  resumeAudio();
  if (gameState.ballsMoving || !gameState.selectedBall || !myAction() || !aimPhase()) return;
  e.preventDefault(); powerPointer = e.pointerId; capture(powerSlider, e);
  powerX0 = e.clientX; powerY0 = e.clientY; powerMoved = false;
  powerZoneStop();
  const z = powerZoneAt(e);
  if (z) {
    powerZone = z; powerSlider.querySelector(z < 0 ? '.power-end.m' : '.power-end.p').classList.add('hit');
    adjustPower(z * 0.01);
    powerHoldT = setTimeout(() => { powerRepT = setInterval(() => adjustPower(z * 0.01), 55); }, 380);
  } else updatePowerFromSlider(e);
});
powerSlider.addEventListener('pointermove', e => {
  if (e.pointerId !== powerPointer) return;
  if (Math.abs(e.clientX - powerX0) + Math.abs(e.clientY - powerY0) > (powerZone ? 8 : 4)) powerMoved = true;
  if (powerZone) { if (!powerMoved) return; powerZoneStop(); }
  updatePowerFromSlider(e);
});
powerSlider.addEventListener('pointerup', e => {
  if (e.pointerId !== powerPointer) return;
  powerPointer = null; powerZoneStop();
  if (shootByButton) return;                              // сила выставлена — удар кнопкой «Ударить»
  if (powerMoved) releaseShot(); else { gameState.aimPower = 0; setPowerUI(0); }
});
powerSlider.addEventListener('pointercancel', e => {
  if (e.pointerId !== powerPointer) return;
  powerPointer = null; powerZoneStop();
  if (!shootByButton) { gameState.aimPower = 0; setPowerUI(0); }
});

// Точный прицел (линейка): ведём — доводка (медленно — тоньше, быстро — крупнее);
// тап по левой / правой половине — один шаг, удержание — повтор
const microAimArea = $('micro-aim-area'); const microAimRuler = $('micro-aim-ruler');
let microPointer = null, lastMicroAimX = 0, lastMicroT = 0, rulerOffset = 0;
const AIM_STEP = 0.0002;       // рад: один шаг — 0,4 мм на двух метрах
function nudgeAim(delta, px) {
  gameState.aimAngle += delta; aimChanged(); aimTouched();
  rulerOffset += px;
  if (rulerOffset > 40) rulerOffset -= 40; if (rulerOffset < -40) rulerOffset += 40;
  microAimRuler.style.transform = `translateX(${rulerOffset}px)`;
}
const canAim = () => !gameState.ballsMoving && !!gameState.selectedBall && myAction() && aimPhase();
let microX0 = 0, microMoved = false, microDir = 0, microHoldT = 0, microRepT = 0, microRepeated = false;
function microStop() {
  clearTimeout(microHoldT); clearInterval(microRepT); microHoldT = microRepT = 0;
  microAimArea.classList.remove('step-l', 'step-r');
}
microAimArea.addEventListener('pointerdown', e => {
  if (!canAim()) return;
  e.preventDefault(); microPointer = e.pointerId; capture(microAimArea, e); lastMicroAimX = e.clientX; lastMicroT = e.timeStamp || performance.now();
  const rect = microAimArea.getBoundingClientRect();
  microX0 = e.clientX; microMoved = false; microRepeated = false; microDir = e.clientX < rect.left + rect.width / 2 ? -1 : 1;
  microStop();
  microAimArea.classList.add(microDir < 0 ? 'step-l' : 'step-r');
  microHoldT = setTimeout(() => {
    microRepeated = true;
    microRepT = setInterval(() => { if (canAim()) nudgeAim(microDir * AIM_STEP, microDir * 3); }, 60);
  }, 380);
});
microAimArea.addEventListener('pointermove', e => {
  if (e.pointerId !== microPointer) return;
  if (!microMoved) {
    if (Math.abs(e.clientX - microX0) < 5) return;
    microMoved = true; microStop(); lastMicroAimX = e.clientX; lastMicroT = e.timeStamp || performance.now();   // без рывка на первом шаге
    return;
  }
  if (!canAim()) return;
  const deltaX = e.clientX - lastMicroAimX, now = e.timeStamp || performance.now();
  const speed = Math.abs(deltaX) / Math.max(1, now - lastMicroT);              // px/мс
  // медленно — тонкая доводка (0,00008 рад/px: лузы всего на 5 мм шире шара), быстро — крупнее (до 0,002 рад/px)
  const k = 0.00008 + 0.0019 * Math.min(1, Math.max(0, (speed - 0.15) / 1.5));
  nudgeAim(deltaX * k, deltaX);
  lastMicroAimX = e.clientX; lastMicroT = now;
});
microAimArea.addEventListener('pointerup', e => {
  if (e.pointerId !== microPointer) return;
  microPointer = null;
  if (!microMoved && !microRepeated && canAim()) nudgeAim(microDir * AIM_STEP, microDir * 3);    // тап — один шаг
  microStop();
});
microAimArea.addEventListener('pointercancel', e => { if (e.pointerId === microPointer) { microPointer = null; microStop(); } });

// Стол (2D): выбор битка, прицел, установка битка с руки, выбор шара на полку.
// Мышь: нажали — прицел в точку, ведём — прицел за курсором; колесо — точная доводка.
// Палец / перо: тап — прицел в точку; протяжка — поворот прицела БЕЗ скачка: прицел поворачивается на тот же
// угол, на который палец обошёл биток, — палец не закрывает цель, а случайное касание не сбивает прицел.
// Чем дальше палец от битка и чем медленнее ведём — тем точнее.
function getMousePosInMM(e) {
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left, py = e.clientY - rect.top;
  const X = vertical ? FULL_W - py / scale : px / scale;     // обратное преобразование к tableTransform()
  const Y = vertical ? px / scale : py / scale;
  return new Vec2(X - RAIL_W, Y - RAIL_W);
}
let canvasPointer = null, aimDrag = null, aimGest = null, aimPtr = null;
const AIM_SLOP = 7;            // CSS px: сдвиг меньше — это тап
function aimRelMove(t, e) {
  const sb = gameState.selectedBall, a = aimGest, px = e.clientX, py = e.clientY, now = e.timeStamp || performance.now();
  if (!a.moved) {
    if (Math.hypot(px - a.x0, py - a.y0) < AIM_SLOP) return;
    a.moved = true; a.lx = t.x; a.ly = t.y; a.lpx = px; a.lpy = py; a.lt = now;   // поворот — от этого места, без рывка
    aimTouched();
    return;
  }
  const ax = a.lx - sb.x, ay = a.ly - sb.y, bx = t.x - sb.x, by = t.y - sb.y;
  const ra = Math.hypot(ax, ay), rb = Math.hypot(bx, by);
  if (ra > 1 && rb > 1) {
    let d = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);                    // на какой угол палец обошёл биток
    d *= Math.min(1, Math.min(ra, rb) / (60 / scale));                            // вплотную к битку — не дёргать
    const speed = Math.hypot(px - a.lpx, py - a.lpy) / Math.max(1, now - a.lt);   // px/мс
    // обычное ведение — прицел идёт за пальцем один к одному; нарочно медленное (до ~40 px/с) — втрое тоньше
    d *= 0.35 + 0.65 * Math.min(1, Math.max(0, (speed - 0.04) / 0.21));
    gameState.aimAngle += d; aimChanged(); aimTouched();
  }
  a.lx = t.x; a.ly = t.y; a.lpx = px; a.lpy = py; a.lt = now;
}
function handleCanvasStart(e) {
  resumeAudio();
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (gameState.ballsMoving || !myAction()) return;
  const g = gameState;
  e.preventDefault(); canvasPointer = e.pointerId; capture(canvas, e);
  tipHurry();
  const t = getMousePosInMM(e);
  // на тач-экране шар мелкий — допуск не меньше ~14 CSS px, выбирается ближайший шар
  const tol = e.pointerType === 'mouse' ? R * 2 : Math.max(R * 2, 14 / scale);
  const nearest = ok => {
    let best = null, bd = Infinity;
    for (const b of balls) {
      if (!b.active || (ok && !ok(b))) continue;
      const d = Math.sqrt((t.x - b.x) * (t.x - b.x) + (t.y - b.y) * (t.y - b.y));
      if (d < tol && d < bd) { bd = d; best = b; }
    }
    return best;
  };
  aimDrag = null; aimGest = null;
  if (g.phase === 'pick') { const b = nearest(canPickBall); if (b) pickTap(b); return; }
  if (!aimPhase()) return;
  const sb = g.selectedBall;
  // биток с руки: от шара — перетаскиваем, тап/протяжка по зоне — ставим туда; вне зоны — это прицел
  if (g.phase === 'place' && sb && handStart(t, Math.hypot(t.x - sb.x, t.y - sb.y) < tol)) return;
  const clicked = nearest();
  if (clicked && clicked !== sb && canChooseCue(clicked)) {
    g.selectedBall = clicked; setStatus('Цельтесь');
    aimDrag = 'pending'; g.aimTol = tol;                     // потянули от шара — прицел за пальцем
  } else if (clicked && clicked === sb) {
    aimDrag = 'pending'; g.aimTol = tol;
  } else if (sb) {
    const tx = clicked ? clicked.x : t.x, ty = clicked ? clicked.y : t.y;   // тап по шару, которым бить нельзя, — целимся в него
    if (e.pointerType === 'mouse') { aimAtPoint(tx, ty); aimDrag = true; aimTouched(); }
    else aimGest = { x0: e.clientX, y0: e.clientY, tx, ty, moved: false };
  }
}
function handleCanvasMove(e) {
  if (e.pointerId !== canvasPointer) return;
  const t = getMousePosInMM(e), sb = gameState.selectedBall;
  if (handDrag) { handMove(t); return; }
  if ((!aimDrag && !aimGest) || !sb || gameState.ballsMoving || !myAction() || !aimPhase()) return;
  const rect = canvas.getBoundingClientRect();
  aimPtr = [e.clientX - rect.left, e.clientY - rect.top];      // лупа не встаёт под палец
  if (aimGest) { aimRelMove(t, e); return; }
  const dx = t.x - sb.x, dy = t.y - sb.y;
  if (aimDrag === 'pending') { if (Math.sqrt(dx * dx + dy * dy) < gameState.aimTol) return; aimDrag = true; }
  aimAtPoint(t.x, t.y); aimTouched();
}
function handleCanvasEnd(e) {
  if (e.pointerId !== canvasPointer) return;
  canvasPointer = null;
  if (handDrag) handEnd();
  // палец убрали, не сдвинув, — это тап: прицел в точку касания
  if (aimGest && !aimGest.moved && e.type === 'pointerup' && gameState.selectedBall && !gameState.ballsMoving && myAction() && aimPhase()) {
    aimAtPoint(aimGest.tx, aimGest.ty);
  }
  aimDrag = null; aimGest = null; aimPtr = null;
}
canvas.addEventListener('pointerdown', handleCanvasStart);
canvas.addEventListener('pointermove', handleCanvasMove);
canvas.addEventListener('pointerup', handleCanvasEnd);
canvas.addEventListener('pointercancel', handleCanvasEnd);
canvas.addEventListener('contextmenu', e => e.preventDefault());
// колесо мыши над столом — точная доводка прицела (с Shift — крупнее)
canvas.addEventListener('wheel', e => {
  if (!canAim() || anyOverlay()) return;
  e.preventDefault();
  const dir = Math.sign(e.deltaY || e.deltaX); if (!dir) return;
  nudgeAim(dir * AIM_STEP * (e.shiftKey ? 10 : 2), dir * 4);
}, { passive: false });

// Клавиатура: ← → — точный прицел (Shift — крупнее), P / Esc — пауза; биток с руки — стрелки двигают шар,
// Enter / пробел — «Готово», H — переставить снова; выбор шара на полку — стрелки и Enter
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !gameScreen.classList.contains('active')) return;
  if (e.code === 'Escape' && $('menu-spin').classList.contains('open')) { e.preventDefault(); closeSpinPanel(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if ($('menu-pause').classList.contains('open')) { e.preventDefault(); $('menu-pause').classList.remove('open'); }
    else if (e.code === 'Escape' && pickSel && !anyOverlay()) { e.preventDefault(); pickSel = null; }
    else if (!anyOverlay()) { e.preventDefault(); openPause(); }
    return;
  }
  if (e.code === 'KeyZ' && isTrain() && !anyOverlay()) { e.preventDefault(); trainUndo(); return; }
  const g = gameState, free = !anyOverlay() && myAction() && !g.ballsMoving;
  const onCtl = e.target && e.target.closest && e.target.closest('button,input,[tabindex]');
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
  if (free && g.phase === 'pick') {
    if (arrow) { e.preventDefault(); pickCycle(arrow[0] + arrow[1] > 0 ? 1 : -1); }
    else if ((e.code === 'Enter' || e.code === 'Space') && !onCtl) { e.preventDefault(); pickConfirm(); }
    return;
  }
  if (free && g.phase === 'place' && handMode === 'place') {
    if (arrow) { e.preventDefault(); handNudge(arrow[0], arrow[1], e.shiftKey ? 20 : 2); return; }
    if ((e.code === 'Enter' || e.code === 'Space') && !onCtl) { e.preventDefault(); handDone(); return; }
  }
  if (free && g.phase === 'place' && handMode === 'aim' && e.code === 'KeyH') { e.preventDefault(); handMode = 'place'; return; }
  if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && !anyOverlay() && shootByButton) {
    e.preventDefault();
    adjustPower((e.code === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 0.05 : 0.01));
    return;
  }
  if ((e.code === 'Space' || e.code === 'Enter') && !anyOverlay() && shootByButton && !(e.target && e.target.closest && e.target.closest('button,input,[tabindex]'))) {
    e.preventDefault(); resumeAudio(); releaseShot();
    return;
  }
  if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !anyOverlay()) {
    if (gameState.ballsMoving || !gameState.selectedBall || !myAction() || !aimPhase()) return;
    e.preventDefault();
    const s = (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1);
    nudgeAim(e.shiftKey ? s * 0.002 : s * AIM_STEP, s * 2);   // 0,0002 рад за нажатие, с Shift — 0,01 (s уже ×5)
  }
});

// Разовая подсказка по управлению: когда игрок впервые дошёл до прицела (после обновления управления — ещё раз).
// Показывается на столе под верхней подсказкой, гаснет сама или с первым ударом.
const TIP_VERSION = 2;
let tipTimer = 0, tipEnd = 0;
// игрок уже прицеливается — подсказка не задерживается дольше 4 с
function tipHurry() {
  if (!tipTimer || tipEnd - performance.now() <= 4000) return;
  clearTimeout(tipTimer); tipEnd = performance.now() + 4000; tipTimer = setTimeout(hideTip, 4000);
}
function hideTip() {
  const el = $('aim-tip'); clearTimeout(tipTimer); tipTimer = 0;
  if (el.hidden) return;
  el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 380);
}
function maybeTip() {
  if (tipTimer && (gameState.ballsMoving || gameState.stroke || !gameScreen.classList.contains('active'))) hideTip();
  if (tipShown >= TIP_VERSION) return;
  if (!gameScreen.classList.contains('active') || anyOverlay() || !canAim()) return;
  if (gameState.phase === 'place' && handMode === 'place') return;      // сначала биток ставят с руки
  tipShown = TIP_VERSION; savePrefs();
  let coarse = false;
  try { coarse = window.matchMedia('(pointer:coarse)').matches; } catch (e) {}
  const el = $('aim-tip');
  el.innerHTML = coarse ? '<b>Тап</b> по столу — прицел в точку<br><b>Ведите пальцем</b> — плавный поворот<br>Линейка <b>«Прицел»</b> — точная доводка'
                        : '<b>Клик и ведение</b> — прицел · <b>колесо</b> и ← → — точно<br>↑ ↓ — сила · <b>пробел</b> — удар';
  el.hidden = false; void el.offsetWidth; el.classList.add('show');
  tipEnd = performance.now() + 7500; tipTimer = setTimeout(hideTip, 7500);
}

window.addEventListener('resize', resize);

buildTable();
initGame(menuKind, 1);
if (view3d) setView3d(true);
renderSettings(); renderKind(); renderMenu();
requestAnimationFrame(loop);
KuNet.entry({ open: openNetLobby, start: sess => { showScreen('game'); startNet(sess); } });

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
async function askLeaveNet() {
  if (await KuArcade.confirm('Соперник увидит, что вы вышли, партия прервётся.', { title: 'ВЫЙТИ ИЗ ПАРТИИ?', ok: 'Выйти', cancel: 'Остаться', danger: true }) && gameScreen.classList.contains('active')) toMenu();
}
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop();      // окно игры по сети: «Отменить» или «Назад»
  const open = id => $(id).classList.contains('open');
  if (lobby) lobby.click();
  else if (open('menu-spin')) closeSpinPanel();
  else if (open('menu-rules')) closeSub('menu-rules');
  else if (open('menu-settings')) closeSub('menu-settings');
  else if (!gameScreen.classList.contains('active')) return false;
  else if (open('modal-message')) { if ($('modal-menu').style.display === 'none') closeModal(); else $('modal-menu').click(); }      // сообщение — дальше, итог — в меню
  else if (open('menu-pause') || open('modal-choice')) {    // выбор после фола закрыть нельзя: партия сохранится вместе с ним
    if (isNet() && !netFinished && gameState.phase !== 'over') askLeaveNet(); else toMenu();
  } else openPause();
  return true;
};
