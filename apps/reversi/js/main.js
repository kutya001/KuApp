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

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop();      // окно игры по сети: «Отменить» или «Назад»
  const top = OVERLAYS.filter(isOpen).pop();
  if (lobby) lobby.click();
  else if (top && top !== 'ov-pause' && top !== 'ov-end') closeOv(top);
  else if (screen !== 'game') return false;
  else if (top) toMenu();                                   // пауза или итог; из партии по сети — с вопросом
  else { openPause(); if (!isOpen('ov-pause')) toMenu(); }
  return true;
};
