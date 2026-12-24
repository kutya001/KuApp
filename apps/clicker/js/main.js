'use strict';
/* ═══ Клавиатура ═══ */
document.addEventListener('keydown', e => {
  if (document.querySelector('.ku-dialog')) return;
  const tag = (e.target && e.target.tagName) || '';
  if (e.code === 'Escape') {
    const top = OVERLAYS.filter(isOpen).pop();
    if (top) {
      if (top === 'ov-cpause') { $('cp-resume').click(); return; }
      if (['ov-offline', 'ov-rank', 'ov-result'].includes(top)) return;   // в этих окнах — явная кнопка
      closeOv(top); return;
    }
    if (screen === 'game') pause(); else if (screen === 'comp') pauseComp(false);
    return;
  }
  if (anyOverlay()) return;
  const isTapKey = e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter';
  if (screen === 'game') {
    if (isTapKey) {
      if (tag === 'BUTTON' || tag === 'INPUT') return;          // у кнопок — своё действие
      e.preventDefault();
      if (!e.repeat) tapCenter();
      return;
    }
    if (e.repeat) return;
    const d = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code];
    if (d !== undefined) { setBranch(CE.BRANCHES[d].id); return; }
    if (e.code === 'KeyB') { cycleBuyMode(); return; }
    if (e.code === 'KeyT') { openComps(); return; }
    if (e.code === 'KeyP') { pause(); return; }
  } else if (screen === 'comp') {
    if (isTapKey) { if (tag === 'BUTTON' && e.target !== $('ctap')) return; e.preventDefault(); if (!e.repeat) ctapCenter(); return; }
    if (e.code === 'KeyP') pauseComp(false);
  }
});

/* ═══ Старт ═══ */
function renderAll(force) {
  refresh();
  renderTop();
  renderShop(force);
  if (screen === 'menu') renderMenu();
}
applyCalm();
if (mqCalm.addEventListener) mqCalm.addEventListener('change', applyCalm);
buildShop();
showScreen('menu');
{
  const issues = loadInfo.issues || [];
  if (loadInfo.from === 'v1') queueToast('Прогресс перенесён в новую версию: очки, улучшения и энергия на месте 💪', 'good', 3600);
  else if (loadInfo.from === 'bak') queueToast('Сохранение было повреждено — восстановлено из резервной копии', 'bad', 3600);
  else if (loadInfo.from === 'repaired' || loadInfo.from === 'bak-repaired') queueToast('Сохранение было повреждено — исправлено (' + issues.slice(0, 2).join(', ') + ')', 'bad', 3600);
  else if (loadInfo.from === 'reset') queueToast('Сохранение не читается — начинаем заново', 'bad', 3600);
  // офлайн-доход за время, пока игра была закрыта
  refresh();
  const r = CE.offline(S, D, Date.now());
  afterGain();
  if (r.back > 60) queueToast('⏰ Часы устройства переведены назад — офлайн-доход не начислен', 'bad', 3600);
  else if (r.gain > 0 && r.sec >= CE.OFF_SHOW) showOffline(r);
  saveNow(true);
  checkAch();
}
requestAnimationFrame(frame);
