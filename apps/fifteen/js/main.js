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

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const top = topOverlay();
  if (top && top.querySelector('.ku-modal')) closeOv(top.id);
  else if (top) toMenu();                                   // пауза или итог
  else if (screen !== 'game') return false;
  else { pause(); if (!topOverlay()) toMenu(); }
  return true;
};
