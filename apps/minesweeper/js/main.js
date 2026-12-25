'use strict';
/* ═══ Главный цикл: поле перерисовывается при изменениях и анимациях ═══ */
let lastT = now();
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(50, Math.max(0, t - lastT)); lastT = t;
  if (screen !== 'game') return;
  if (G.state === 'play') updateHud();
  const tt = now();
  if (fling) flingStep(dt);
  let anim = G.particles.length > 0 || G.flashT > 0;
  if (tt - revealAt < REVEAL_MS + 30 && !isOrig()) anim = true;          // клетки «тают» при открытии
  if (dirty || anim) { dirty = false; render(t / 1000, dt); }
}

if (document.fonts && document.fonts.load) document.fonts.load("16px 'Russo One'").then(() => { dirty = true; }).catch(() => {});
applyTheme(settings.theme);
setInputMode('dig');
$('#theme-box').hidden = isOrig();
showScreen('menu');
requestAnimationFrame(loop);

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const top = OVERLAYS.filter(isOpen).pop();
  if (top && top !== 'ov-pause' && top !== 'ov-over') closeOv(top);
  else if (screen !== 'game') return false;
  else {
    if (!top) pause();
    if (top || !anyOverlay()) { saveNow(); toMenu(); }      // пауза или итог
  }
  return true;
};
