'use strict';
/* ═══ Поделиться ═══ */
function shareResult() {
  if (!G || !G.over) return;
  copyText(WE.shareText({ daily: G.mode === 'daily', num: G.num, L: G.L, results: G.results, win: G.win, hard: G.hard, contrast: settings.contrast }));
}
// буфер обмена: Clipboard API → запасной способ (execCommand) → окно с текстом для ручного копирования
function copyText(text) {
  const done = () => { toast('Результат скопирован — вставьте в чат', 'good', 2200); say('Результат скопирован'); };
  const fallback = () => {
    let ok = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (ok) done(); else showShareText(text);
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  } catch (e) { fallback(); }
}
function showShareText(text) {
  $('#share-text').value = text;
  openOv('ov-share', '#share-text');
  setTimeout(() => { try { $('#share-text').select(); } catch (e) {} }, 60);
}

/* ═══ Настройки ═══ */
function openSettings(fromGame) {
  $$('[data-opt]').forEach(i => { i.checked = !!settings[i.dataset.opt]; });
  $('#set-motion').hidden = !(sysReduce && sysReduce.matches);
  $('#set-data').hidden = !!fromGame;          // сброс — только из меню
  openOv('ov-settings', '[data-close]');
}
$$('[data-opt]').forEach(i => i.addEventListener('change', () => {
  const k = i.dataset.opt;
  settings[k] = i.checked; saveSettings();
  if (i.checked) sfx.click();
  applyLook();
  if (k === 'hard' && G && !G.over) {
    if (!G.guesses.length) { G.hard = settings.hard; persist(); updateHeader(); }
    else toast('Сложный режим ' + (settings.hard ? 'включится' : 'выключится') + ' со следующего слова', '', 2400);
  }
  if (k === 'contrast') { paintKeys(); }
  refreshMenu();
}));
$('#btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Статистика, серии, слова дня, история, достижения и незаконченные партии будут удалены. Настройки останутся.',
    { title: 'СБРОСИТЬ СТАТИСТИКУ?', ok: 'Сбросить', cancel: 'Отмена', danger: true });
  if (!ok) return;
  [KEYS.old, KEYS.daily, KEYS.save, KEYS.ach, KEYS.hist].forEach(store.del);
  stats = { v: 2, by: {}, recent: { 4: [], 5: [], 6: [], 7: [] } }; saveStats();
  daily = { 4: {}, 5: {}, 6: {}, 7: {} }; saves = {}; unlocked = {}; hist = []; G = null;
  closeOv('ov-settings'); refreshMenu();
  toast('Статистика сброшена', 'good');
});
