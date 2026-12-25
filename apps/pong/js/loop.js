'use strict';
/* ═══ Цикл: фиксированный шаг физики, отрисовка с интерполяцией ═══ */
function frame(now) {
  requestAnimationFrame(frame);
  const dt = last ? Math.min(250, now - last) : STEP_MS;
  last = now;
  if (curScreen !== 'game' || !S) return;
  const W = S.world;
  if (!paused) {
    if (!S.ended) S.playT += dt / 1000;
    if (S.hold > 0) S.hold -= dt / 1000;                       // после паузы — миг, чтобы вернуть палец на место
    else acc += dt;
    let n = 0;
    while (acc >= STEP_MS - 1e-6 && n < 12) {
      applyKeys();
      W.step();
      handleEvents(W.drain());
      acc -= STEP_MS; n++;
      if (!S) return;          // из обработчика могли выйти в меню
    }
    if (n >= 12) acc = 0;      // после долгой задержки не догоняем
    Render.update(dt / 1000);
    if (S.cfg.view3d) stepTable(dt / 1000);
  }
  serveHint();
  if (S.cfg.tt) {
    TR.update(paused ? 0 : dt / 1000);
    TR.draw(W, paused ? 1 : Math.min(1, acc / STEP_MS), { shakeOn: settings.shake && !reduceMotion(), serveLabel: serveLabel() });
    return;
  }
  if (S.cfg.view3d) {
    T3.draw(W, paused ? 1 : Math.min(1, acc / STEP_MS), { shakeOn: settings.shake && !reduceMotion(), assist: settings.assist, scores: W.score.pts });
    return;
  }
  const sc = W.score;
  Render.draw(W, paused ? 1 : Math.min(1, acc / STEP_MS), {
    scores: S.mode === 'survival' ? [sc.pts[0], ''] : sc.pts, duo: S.mode === 'duo', shakeOn: settings.shake && !reduceMotion(),
    serveLabel: serveLabel()
  });
}
requestAnimationFrame(frame);
