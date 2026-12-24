'use strict';
/* ═══ Ввод ═══ */
// метка времени события (та же шкала, что у rAF); если браузер дал странную — «сейчас»
function evTs(e) {
  const now = performance.now(), t = e && e.timeStamp;
  return (typeof t === 'number' && t > 0 && t <= now + 5 && now - t < 1000) ? t : now;
}
$('screen-game').addEventListener('pointerdown', e => {
  Sound.unlock();
  if (e.target.closest('button')) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (G.state === 'ready' || G.state === 'play' || G.state === 'countdown') { e.preventDefault(); onTap(evTs(e)); }
});
// iOS: двойное касание не масштабирует страницу, долгое — не выделяет текст
$('screen-game').addEventListener('touchstart', e => { if (!e.target.closest('button') && e.cancelable) e.preventDefault(); }, { passive: false });
// итоги: «ещё раз» — касание в любом месте: вокруг окна — сразу, на самом окне — коротким касанием мимо кнопок
$('ov-over').addEventListener('pointerdown', e => {
  if (e.target !== $('ov-over') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault(); if (!G.locked) again();
});
$('ov-over').querySelector('.ku-card').addEventListener('click', e => { if (!e.target.closest('button') && G.state === 'over' && !G.locked) again(); });
// графика «Оригинальная / Неон»: другие картинки, раскладка и подписи
window.addEventListener('ku-art', () => { ORIG = KuTheme.art() === 'original'; View.cache.clear(); boardSize = ''; paintMenuBg(); refreshMenu(); if (G.run) { hud(false); layout(); } });
window.addEventListener('ku-theme', paintMenuBg);
$('screen-game').addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerdown', () => Sound.unlock(), true);
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.code || e.key;
  const flapKey = k === 'Space' || k === 'ArrowUp' || k === 'KeyW' || e.key === ' ' || e.key === 'ArrowUp';
  const onCtl = e.target && e.target.closest && e.target.closest('button, input, label, a');
  const modal = topModal();
  if (modal) { if (k === 'Escape') { e.preventDefault(); closeModal(modal); } return; }
  if (flapKey || k === 'Enter') Sound.unlock();
  if (flapKey) {
    if (G.state === 'ready' || G.state === 'play' || G.state === 'countdown') { e.preventDefault(); if (!e.repeat) onTap(evTs(e)); }
    else if (G.state === 'dying') e.preventDefault();
    else if (G.state === 'over' && !onCtl) { e.preventDefault(); if (!e.repeat && !G.locked) again(); }
    return;
  }
  if (k === 'Escape' || k === 'KeyP') {
    if (G.state === 'ready' || G.state === 'play' || G.state === 'countdown') { e.preventDefault(); pause(); }
    else if (G.state === 'paused') { e.preventDefault(); resume(); }
    else if (G.state === 'over' && k === 'Escape' && !G.locked) { e.preventDefault(); toMenu(); }
    return;
  }
  if ((k === 'Enter' || k === 'NumpadEnter') && G.state === 'over' && !onCtl && !e.repeat && !G.locked) { e.preventDefault(); again(); }
});
// ушли со вкладки / свернули — пауза
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('pagehide', () => pause());
let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  // поворот экрана или заметное изменение окна в полёте — пауза
  if (G.state === 'play' && layout()) pause();
  resizeT = setTimeout(() => { layout(); paintMenuBg(); }, 80);
});
