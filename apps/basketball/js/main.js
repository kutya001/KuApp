'use strict';
/* ═══ КНОПКИ ═══ */
$('btn-campaign').onclick = openLevels;
$('btn-continue').onclick = () => startCampaign(nextLevelIdx() >= 0 ? nextLevelIdx() : 0);
$('btn-survival').onclick = () => startSurvival();
$('btn-timed').onclick = () => startTimed();
$('btn-three').onclick = () => { Snd.init(); buildCourt(); openModal('md-three'); };
$('btn-three-go').onclick = () => startThree();
$('btn-rules').onclick = () => openModal('md-rules');
$('btn-settings').onclick = () => { buildSettings(); openModal('md-settings'); };
$('btn-stats').onclick = () => { renderStats(); openModal('md-stats'); };
$('btn-ach').onclick = () => { renderAch(); openModal('md-ach'); };
$('btn-history').onclick = () => { renderHistory(); openModal('md-history'); };
$('btn-pause').onclick = () => { Snd.init(); pause(); };
$('btn-resume').onclick = resume;
$('btn-restart').onclick = restartRun;
$('btn-p-rules').onclick = () => openModal('md-rules', 'ov-pause');
$('btn-p-settings').onclick = () => { buildSettings(); openModal('md-settings', 'ov-pause'); };
$('btn-p-menu').onclick = toMenu;
$('rs-again').onclick = restartRun;
$('rs-levels').onclick = openLevels;
$('rs-menu').onclick = toMenu;
$$('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.closest('.ku-overlay').id)));
// тап по подложке окна (не карточки паузы/итога) закрывает его
$$('.ku-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.querySelector('.ku-modal')) closeModal(o.id); }));

refreshMenu();
checkAch(true);          // прогресс прежней версии может сразу открыть достижения — без звука и вибрации

// для автотестов и отладки
const Game = {
  get state() { return state; }, get G() { return G; }, get aim() { return aim; }, R, settings, stats, LEVELS,
  startCampaign, startSurvival, startTimed, startThree, pause, resume, toMenu, restartRun, render,
  shoot: (ang, power) => { if (G) G.queued = { ang, power }; },
  starsOf, isUnlocked, isBeaten, unlocked: () => unlocked, history: () => history,
  setMoneyRack: i => { settings.money = Math.max(0, Math.min(4, i | 0)); saveSettings(); },
  keys: K, _ui: { updateWindChip: () => updateWindChip(), updateLive: () => updateLive() }
};

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const modal = document.querySelector('.ku-overlay.open .ku-modal');
  if (modal) closeModal(modal.parentElement.id);
  else if (state === 'play') pause();
  else if (state === 'menu') return false;
  else toMenu();                                            // пауза или итог
  return true;
};
