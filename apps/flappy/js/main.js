'use strict';
/* ═══ Кнопки ═══ */
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.closest('.ku-overlay').id)));
document.querySelectorAll('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeModal(o.id); }));
$('btn-classic').addEventListener('click', () => startRun('classic'));
$('btn-hard').addEventListener('click', () => startRun('hard'));
$('btn-daily').addEventListener('click', () => startRun('daily'));
$('btn-train').addEventListener('click', () => { syncTrain(); openModal('ov-train'); });
$('btn-skins').addEventListener('click', openSkins);
$('menu-bird').addEventListener('click', openSkins);
$('btn-stats').addEventListener('click', () => { renderStats(); openModal('ov-stats'); });
$('btn-ach').addEventListener('click', () => { renderAch(); openModal('ov-ach'); });
$('btn-hist').addEventListener('click', () => { renderHist(); openModal('ov-hist'); });
$('btn-rules').addEventListener('click', () => openModal('ov-rules'));
$('btn-settings').addEventListener('click', () => openSettings());
$('btn-pause').addEventListener('click', () => pause());
$('btn-resume').addEventListener('click', resume);
$('btn-p-restart').addEventListener('click', restart);
$('btn-p-finish').addEventListener('click', finishTraining);
$('btn-p-rules').addEventListener('click', () => openModal('ov-rules', 'ov-pause'));
$('btn-p-settings').addEventListener('click', () => openSettings('ov-pause'));
$('btn-p-menu').addEventListener('click', toMenu);
$('btn-again').addEventListener('click', again);
$('btn-o-menu').addEventListener('click', () => { if (!G.locked) toMenu(); });

/* ═══ Запуск ═══ */
viewSetup($('cv'));
applyCalm();
paintMenuBg();
refreshMenu();
requestAnimationFrame(frame);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layout(); });

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const modal = topModal();
  if (modal) closeModal(modal);
  else if (screen !== 'game') return false;
  else if (G.state === 'ready' || G.state === 'play' || G.state === 'countdown') pause();
  else toMenu();                                            // пауза или итог
  return true;
};
