'use strict';
/* ═══ Настройки ═══ */
function openSettings() {
  $$('[data-opt]').forEach(i => { i.checked = !!settings[i.dataset.opt]; });
  $$('#set-fmt button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.fmt));
  $$('#set-fx button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.fx));
  openOv('ov-settings');
}
$$('[data-opt]').forEach(i => i.addEventListener('change', () => { settings[i.dataset.opt] = i.checked; saveSettings(); sfx.click(); if (i.dataset.opt === 'vib' && i.checked) vib(30); }));
$$('#set-fmt button').forEach(b => b.addEventListener('click', () => {
  settings.fmt = b.dataset.v; saveSettings(); sfx.click();
  $$('#set-fmt button').forEach(x => x.classList.toggle('active', x === b));
  for (const k in shown) delete shown[k];
  for (const id in cards) cards[id].c = {};
  renderAll(true);
}));
$$('#set-fx button').forEach(b => b.addEventListener('click', () => {
  settings.fx = b.dataset.v; saveSettings(); sfx.click(); applyCalm();
  $$('#set-fx button').forEach(x => x.classList.toggle('active', x === b));
}));
$('btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Очки, улучшения, медали, Зал славы, достижения и статистика будут удалены. Отменить нельзя.',
    { title: 'СБРОСИТЬ ВСЁ?', ok: '↻ Сбросить прогресс', cancel: 'Отмена', danger: true });
  if (!ok) return;
  S = CE.newState(); refresh();
  store.del(KEY.v1);
  C = null; rankQueue.length = 0; pending.length = 0;
  removeBubble(false);
  for (const id in cards) cards[id].c = {};
  saveNow(true);
  OVERLAYS.forEach(id => $(id).classList.remove('open'));
  showScreen('menu');
  toast('Прогресс сброшен — начинаем с нуля!', 'gold');
});
