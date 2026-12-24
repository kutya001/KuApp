'use strict';
/* ═══ Пауза при скрытии вкладки ═══ */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (G && G.mode !== 'net') saveGame();
  if (screen === 'game' && G && !G.over && G.mode !== 'net' && !anyOpen()) openPause();
});

/* ═══ Старт ═══ */
refreshMenu();

stopRecPlay();
if (window.KuNet) KuNet.entry({ open: openLobby, start: startNet });
