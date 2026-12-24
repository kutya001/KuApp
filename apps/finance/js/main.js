'use strict';
/* Запуск: меню, перерисовка при повороте, смене темы и изменении данных в другой вкладке. */
setupFab();
document.querySelectorAll('[data-ic]').forEach(el => el.insertAdjacentHTML('afterbegin', ic(el.dataset.ic)));
addEventListener('keydown', e => { if (!sheets.length && !e.ctrlKey && !e.metaKey && !e.altKey && /^(\+|n|т)$/i.test(e.key) && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); Acts.addTx({}); } });
let sizeT = 0, lastW = innerWidth;
addEventListener('resize', () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (innerWidth !== lastW) { lastW = innerWidth; if (page === 'rep' || sheets.some(s => s.draw)) refresh(); } }, 150); });
let outside = 0;
addEventListener('storage', e => { if (e.key === null || Store.own(e.key)) { clearTimeout(outside); outside = setTimeout(() => { Store.load(); refresh(); if (sheets.length) toast('Записи обновились в другой вкладке'); }, 200); } });
render();
