'use strict';
/* ═══ Старт ═══ */
applyReduce();
refreshMenu();
requestAnimationFrame(loop);
// для тестов и отладки
window.__dino = { get G() { return G; }, get phase() { return phase; }, get deathAt() { return deathAt; }, get run() { return run; }, get stats() { return stats; }, get daily() { return daily; },
  get settings() { return settings; }, get unlocked() { return unlocked; }, history, drv, finishRun, startGame, layout, ACH, SKIN_NEED, skinOpen };
