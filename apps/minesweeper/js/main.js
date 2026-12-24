'use strict';
/* ═══ Главный цикл: поле перерисовывается при изменениях и анимациях ═══ */
let lastT = now();
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(50, Math.max(0, t - lastT)); lastT = t;
  if (screen !== 'game') return;
  if (G.state === 'play') updateHud();
  const tt = now();
  let anim = G.particles.length > 0 || G.flashT > 0;
  if (tt - revealAt < REVEAL_MS + 30) anim = true;          // клетки «тают» при открытии
  if (dirty || anim) { dirty = false; render(t / 1000, dt); }
}

if (document.fonts && document.fonts.load) document.fonts.load("16px 'Russo One'").then(() => { dirty = true; }).catch(() => {});
applyTheme(settings.theme);
setInputMode('dig');
showScreen('menu');
requestAnimationFrame(loop);
