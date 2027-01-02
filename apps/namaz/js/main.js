'use strict';
/* Нажатия, «Назад» и запуск. */
document.addEventListener('click', e => {
  if (e.target.id === 'sheet') { Sheet.close(); return; }
  const b = e.target.closest('[data-a]'); if (b && !b.disabled) ACT[b.dataset.a]?.(b);
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('select,input')) return;
  if (e.key === 'Escape') { if (window.kuBack()) e.preventDefault(); return; }
  if (!Train.on || !$('sheet').hidden) return;
  const a = { ArrowRight: 'next', ArrowLeft: 'prev', ' ': 'pause', PageDown: 'next', PageUp: 'prev' }[e.key];      // пульт-кликер для показов тоже подходит
  if (a && !(e.key === ' ' && e.target.matches?.('button'))) { e.preventDefault(); ACT[a](); }
});
window.kuBack = () => {
  if (Sheet.close()) return true;
  if (Train.on) { Train.exit(); return true; }
  return Nav.back();
};
Nav.draw();
