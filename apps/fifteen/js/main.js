'use strict';
/* ═══ Главный цикл: анимация поля, часы, показ решения, отложенные окна ═══ */
let lastT = now();
function loop() {
  requestAnimationFrame(loop);
  const t = now(), dt = Math.min(250, Math.max(0, t - lastT));
  lastT = t;
  Vis.frame(dt);
  if (screen === 'game' && G.active) {
    clockSync();
    drawClock();
    boardEl.classList.toggle('veil', !G.won && anyOverlay());     // пауза и окна поверх партии — поле скрыто
    demoTick(t);
  }
  runIdle(t);
}

/* ═══ Запуск ═══ */
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => layout()).catch(() => {});
cleanSaves();
saveStats();
buildArtPicker();
applyView();
showScreen('menu');
requestAnimationFrame(loop);
