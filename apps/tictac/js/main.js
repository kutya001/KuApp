'use strict';
/* ═══ Кнопки игрового экрана ═══ */
$('btn-pause').onclick = openPause;
$('p-resume').onclick = resume;
$('p-restart').onclick = restartFromPause;
// «Сбросить счёт серии» (как в прежней версии): обнуляет счёт побед/ничьих текущей серии, партия продолжается
$('p-reset').onclick = () => {
  S.series = { a: 0, d: 0, b: 0 };
  updateHUD(false); saveGame();
  KuArcade.toast('Счёт серии обнулён', 'good');
  resume();
};
$('p-menu').onclick = toMenu;
$('btn-undo').onclick = undo;
$('btn-hint').onclick = hint;
$('btn-again').onclick = again;
$('btn-next').onclick = again;
$('btn-end-menu').onclick = toMenu;
$('btn-view').onclick = () => { hideOv('ov-end'); updateControls(); };
$('btn-results').onclick = () => { if (S.over) { showOv('ov-end'); updateControls(); } };
function zoomBy(d) {
  if (S.v !== 'g15' || screen !== 'game') return;
  const z = clamp(settings.zoom + d, 0, 2);
  if (z === settings.zoom) return;
  const sc = $('board-scroll'), cx = (sc.scrollLeft + sc.clientWidth / 2) / Math.max(1, sc.scrollWidth), cy = (sc.scrollTop + sc.clientHeight / 2) / Math.max(1, sc.scrollHeight);
  settings.zoom = z; saveSettings();
  layoutBoard();
  sc.scrollLeft = cx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = cy * sc.scrollHeight - sc.clientHeight / 2;
}
$('z-in').onclick = () => zoomBy(1);
$('z-out').onclick = () => zoomBy(-1);

/* ═══ Клавиатура, скрытие вкладки ═══ */
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || document.querySelector('.ku-dialog') || document.querySelector('.kn-ov')) return;
  const code = e.code, key = e.key;
  if (key === 'Escape') {
    const top = modalStack.length ? modalStack[modalStack.length - 1].id : null;
    if (top && isOpen(top)) { e.preventDefault(); closeModal(top); return; }
  }
  if (screen !== 'game') return;
  if (key === 'Escape' || code === 'KeyP') {
    if (modalOpen()) return;
    e.preventDefault();
    if (paused) resume(); else if (isOpen('ov-end')) { hideOv('ov-end'); updateControls(); } else openPause();
    return;
  }
  if (paused || modalOpen()) return;
  if (code === 'KeyU' || code === 'Backspace' || (code === 'KeyZ' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); undo(); }
  else if (code === 'KeyH') hint();
  else if (code === 'KeyN' && S.over) again();
  else if (key === '+' || key === '=' || code === 'NumpadAdd') zoomBy(1);
  else if (key === '-' || code === 'NumpadSubtract') zoomBy(-1);
  else if (/^Arrow/.test(key) && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('.tt-board'))) {
    e.preventDefault(); board.focusCell(board.focusI, true);
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  saveGame();
  if (screen === 'game' && S.mode !== 'net' && !S.over && !paused && !modalOpen() && !isOpen('ov-end')) openPause();
});

/* ═══ Запуск ═══ */
(function boot() {
  // испорченное сохранение — удалить
  if (store.get(KEY.save) !== null && !loadSave()) store.del(KEY.save);
  board.build(S.v);
  syncSettingsUI();
  updateMenu();
  KuNet.entry({ open: openNetLobby, start: startNet });
})();

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
async function askLeaveNet() {
  if (await KuArcade.confirm('Соперник увидит, что вы вышли, партия прервётся.', { title: 'ВЫЙТИ ИЗ ПАРТИИ?', ok: 'Выйти', cancel: 'Остаться', danger: true }) && screen === 'game') toMenu();
}
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop();      // окно игры по сети: «Отменить» или «Назад»
  const top = modalStack.length ? modalStack[modalStack.length - 1].id : null;
  if (lobby) lobby.click();
  else if (top && isOpen(top)) closeModal(top);
  else if (screen !== 'game') return false;
  else if (isOpen('ov-pause') && S.mode === 'net' && net && !S.over) askLeaveNet();
  else if (isOpen('ov-pause') || isOpen('ov-end')) toMenu();
  else { openPause(); if (!isOpen('ov-pause')) toMenu(); }
  return true;
};
