'use strict';
/* ═══ Старт ═══ */
applyReduce();
applyArt();
requestAnimationFrame(loop);
// для тестов и отладки
window.__dino = { get G() { return G; }, get phase() { return phase; }, get deathAt() { return deathAt; }, get run() { return run; }, get stats() { return stats; }, get daily() { return daily; },
  get settings() { return settings; }, get unlocked() { return unlocked; }, history, drv, finishRun, startGame, layout, ACH, SKIN_NEED, skinOpen };

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const modal = [...$$('.ku-overlay.open')].find(o => o.querySelector('.ku-modal'));
  if (modal) closeModal(modal);
  else if (screen !== 'game') return false;
  else if (['ready', 'run', 'countdown'].includes(phase)) pauseGame();
  else toMenu();                                            // пауза или итог; в зачётной попытке дня — с вопросом
  return true;
};
