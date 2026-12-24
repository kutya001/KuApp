'use strict';
/* ═══ Главный цикл: анимация поля, часы «На время», отложенные окна ═══ */
let lastT = now();
function loop() {
  requestAnimationFrame(loop);
  const t = now(), raw = Math.max(0, t - lastT), dt = Math.min(250, raw);
  lastT = t;
  Vis.frame(Math.min(raw, 1000));
  if (screen === 'game' && G.active) {
    const running = !G.over && !anyOverlay() && !document.hidden;
    if (running) G.playMs += dt;
    if (G.mode === 'timed') {
      if (running && G.timerOn) { G.timeLeft -= dt; if (G.timeLeft <= 0) { G.timeLeft = 0; endGame('time'); } }
      drawClock();
      boardEl.classList.toggle('veil', G.timerOn && !G.over && anyOverlay());   // на паузе поле скрыто — думать «бесплатно» нельзя
    } else boardEl.classList.remove('veil');
  }
  runIdle(t);
}

/* ═══ Запуск ═══ */
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => layout()).catch(() => {});
migrateOldSave();
finalizeStaleSaves();
saveStats();
applyView();
showScreen('menu');
requestAnimationFrame(loop);
