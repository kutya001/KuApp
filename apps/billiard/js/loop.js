'use strict';
// === ЦИКЛ: физика фиксированными шагами по времени ===
let lastTs = 0, physAcc = 0;
function physicsPaused() {
  return $('menu-pause').classList.contains('open') || $('menu-rules').classList.contains('open') || $('menu-settings').classList.contains('open');
}
function loop(ts) {
  requestAnimationFrame(loop);
  let dt = lastTs ? (ts - lastTs) / 1000 : 1 / 60;
  lastTs = ts;
  if (!(dt > 0) || dt > 0.25) dt = 1 / 60;                 // вкладка была скрыта
  if (!gameScreen.classList.contains('active')) return;
  if (!physicsPaused()) {
    updateStroke(dt);
    physAcc = Math.min(physAcc + dt, 0.1);
    while (physAcc >= SUBSTEP) { stepPhysics(SUBSTEP); physAcc -= SUBSTEP; }
    updateFalling(dt);
    const moving = balls.some(b => b.active && !b.sleep);
    if (gameState.ballsMoving && !moving && falling.length === 0) { gameState.ballsMoving = false; ballsVersion++; onTurnEnd(); }
    else if (moving && !replaying) setStatus('Шары катятся…');
  }
  aiTick(); updateShootBtn(); updateChip(); maybeTip();
  if (view3d) { loupeOn = false; V3.render(dt); } else render();
}
