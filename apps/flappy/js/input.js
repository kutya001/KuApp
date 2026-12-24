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
  if (G.state === 'ready' || G.state === 'play') { e.preventDefault(); onTap(evTs(e)); }
});
$('screen-game').addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerdown', () => Sound.unlock(), true);
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.code || e.key;
  const flapKey = k === 'Space' || k === 'ArrowUp' || e.key === ' ' || e.key === 'ArrowUp';
  const onCtl = e.target && e.target.closest && e.target.closest('button, input, label, a');
  const modal = topModal();
  if (modal) { if (k === 'Escape') { e.preventDefault(); closeModal(modal); } return; }
  if (flapKey || k === 'Enter') Sound.unlock();
  if (flapKey) {
    if (G.state === 'ready' || G.state === 'play') { e.preventDefault(); if (!e.repeat) onTap(evTs(e)); }
    else if (G.state === 'countdown' || G.state === 'dying') e.preventDefault();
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
  resizeT = setTimeout(layout, 80);
});
