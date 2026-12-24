'use strict';
// === БИТОК С РУКИ (2D и 3D) ===
// Режим 'place' — касания по зоне двигают биток; 'aim' — биток ещё в руке, но касания уже целятся (переставить —
// кнопкой «✋ Переставить» или потянув сам биток). Переход к прицелу — кнопка «Готово», Enter или первый жест
// прицела вне зоны. Прицел держится на точке, куда целились: двигаем биток — линия остаётся на той же цели.
let handMode = 'place', handDrag = null, handGhost = null, aimPt = null, pickSel = null;
function resetHandUI() { handMode = 'place'; handDrag = null; handGhost = null; aimPt = null; pickSel = null; }
function handPlacing() { return gameState.phase === 'place' && !!gameState.hand && handMode === 'place' && myAction() && !gameState.ballsMoving; }
// этим шаром можно бить: свободная пирамида, не разбой
function canChooseCue(b) { return gameState.kind === 'free' && gameState.phase === 'aim' && !gameState.breakShot && !!b && b.active; }
function aimAtPoint(x, y) {
  const cb = gameState.selectedBall; if (!cb) return;
  if (Math.hypot(x - cb.x, y - cb.y) < 1) return;
  gameState.aimAngle = Math.atan2(y - cb.y, x - cb.x);
  aimPt = gameState.phase === 'place' ? { x, y } : null;
}
// прицел повернули (протяжкой, микро-прицелом, клавишами): точка прицела — по новому направлению, на прежнем расстоянии
function aimChanged() {
  if (gameState.phase !== 'place' || !aimPt || !gameState.selectedBall) return;
  const cb = gameState.selectedBall, d = Math.max(4 * R, Math.hypot(aimPt.x - cb.x, aimPt.y - cb.y));
  aimPt = { x: cb.x + Math.cos(gameState.aimAngle) * d, y: cb.y + Math.sin(gameState.aimAngle) * d };
}
// прицел по умолчанию при ударе с руки: на разбое — в вершину пирамиды, иначе — в ближайший шар, по которому можно бить
function aimAtTarget() {
  const g = gameState, cb = g.selectedBall, h = g.hand, z = h && ZONES[h.zone];
  if (!cb) return;
  let best = null, bd = Infinity;
  for (const b of balls) {
    if (!b.active || b === cb || (h && h.rule && inZone(z, b.x))) continue;
    const d = h && h.brk ? Math.hypot(b.x - BACK_SPOT_X, b.y - TABLE_H / 2) : Math.hypot(b.x - cb.x, b.y - cb.y);
    if (d < bd) { bd = d; best = b; }
  }
  if (best) aimAtPoint(best.x, best.y);
}
function setCue(x, y) {
  const cb = balls[0]; if (cb.x === x && cb.y === y) return;
  cb.x = x; cb.y = y; ballsVersion++;
  if (aimPt && Math.hypot(aimPt.x - x, aimPt.y - y) > 2 * R) gameState.aimAngle = Math.atan2(aimPt.y - y, aimPt.x - x);
}
// поставить биток в точку; туда нельзя — встаёт в ближайшую допустимую, а «призрак» показывает, почему
function moveCue(x, y) {
  const g = gameState; if (g.phase !== 'place' || !g.hand) return null;
  const cb = balls[0], zone = g.hand.zone, why = handWhy(x, y, zone, cb);
  if (!why) { setCue(x, y); handGhost = null; return null; }
  handGhost = { x, y, why };
  const f = handFit(x, y, zone, cb);
  if (f) setCue(f.x, f.y);
  return why;
}
function handStart(t, onCue) {
  const g = gameState, cb = balls[0], z = ZONES[g.hand.zone];
  if (onCue) { handMode = 'place'; handDrag = { dx: cb.x - t.x, dy: cb.y - t.y }; return true; }
  if (handMode === 'place' && (inZone(z, t.x) || Math.abs(t.x - z.x) < 1.5 * R)) { handDrag = { dx: 0, dy: 0 }; handMove(t); return true; }
  if (handMode === 'place') handMode = 'aim';               // жест вне зоны — переходим к прицелу
  return false;
}
function handMove(t) { if (handDrag) moveCue(t.x + handDrag.dx, t.y + handDrag.dy); }
function handEnd() {
  handDrag = null;
  if (handGhost && gameState.hand) { flashHint(handHint(handGhost.why, gameState.hand.zone)); handGhost = null; }
}
function handDone() { if (gameState.phase === 'place') { handMode = 'aim'; handGhost = null; } }
// сдвиг битка клавишами: направление — как на экране (стол может быть повёрнут, в 3D — по камере)
function handNudge(sx, sy, step) {
  let d;
  if (view3d) { const a = V3.screenAxes(); d = [a.r[0] * sx - a.u[0] * sy, a.r[1] * sx - a.u[1] * sy]; }
  else d = vertical ? [-sy, sx] : [sx, sy];
  const cb = balls[0];
  if (moveCue(cb.x + d[0] * step, cb.y + d[1] * step)) flashHint(handHint(handGhost.why, gameState.hand.zone));
  handGhost = null;
}

// === ВЫБОР ШАРА НА ПОЛКУ: штрафной (за фол соперника) или за свояк (московская) ===
function pickTap(b) {
  if (!canPickBall(b) || !myAction()) return;
  if (pickSel === b) pickConfirm(); else pickSel = b;        // второй тап по тому же шару — снять
}
function pickConfirm() {
  const b = pickSel;
  if (!b || !myAction() || gameState.phase !== 'pick') return;
  pickSel = null;
  if (applyPick(b)) afterDecision();
}
function pickCycle(d) {                                     // клавиатура: следующий / предыдущий шар по номеру
  const list = balls.filter(canPickBall).sort((a, b) => a.number - b.number);
  if (!list.length) return;
  const i = list.indexOf(pickSel), n = list.length;
  pickSel = list[i < 0 ? (d > 0 ? 0 : n - 1) : (i + d + n) % n];
}
// после решения (снят шар / выбор): счёт, сеть, следующее окно
function afterDecision() {
  updateHUD(); resetSpin(); netCommit(null); saveGame();
  setStatus(phaseStatus());
  showPhaseUI();
}
function showPhaseUI() {
  const g = gameState;
  if (g.phase === 'over') { showWin(); return; }
  if (g.phase === 'choose' && myAction()) openChoice();
}
