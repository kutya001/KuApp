'use strict';
/* Запуск, «Назад», обновление, когда данные поменял кто-то другой. */
document.querySelectorAll('[data-ic]').forEach(el => el.insertAdjacentHTML('afterbegin', ic(el.dataset.ic)));
addEventListener('company', () => { if (page !== 'load' || !Load || Store.state === 'ok') refresh(); });
addEventListener('keydown', e => { if (!sheets.length && Store.edit && !e.ctrlKey && !e.metaKey && !e.altKey && /^(\+|n|т)$/i.test(e.key) && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); Acts.newOp({}); } });
let sizeT = 0, lastW = innerWidth;
addEventListener('resize', () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (innerWidth !== lastW) { lastW = innerWidth; refresh(); } }, 150); });
/* Учёт ведут несколько человек: раз в минуту и при возвращении на экран забираем чужие правки. Открытое окно это не трогает: устаревшую правку не примет сервер */
const look = () => { if (document.visibilityState === 'visible' && Store.id && !KuLock.on) Store.pull(); };
setInterval(look, 60000); document.addEventListener('visibilitychange', look); addEventListener('online', look);
KuCloud.onUser(u => { if ((u ? u.playerId : '') !== Store.pid) { for (const s of [...sheets]) s.close(); Load = null; Ops.f = {}; CrossBack = null; Per.reset(); Store.start(); } });
window.kuBack = () => {
  if (KuLock.on) return false; if (KuLock.back()) return true;
  const s = sheets.at(-1); if (s) { s.ask(); return true; }
  if (CrossBack) { Acts.crossBack(); return true; }
  const p = pageNow(); if (p === Pages.home || p === Pages.start) return false;
  if (page === 'load' && Load) { Acts.loadStop(); return true; }
  go(p.up && !(Desk.on && p.up === 'more') ? p.up : 'home'); return true;
};
render(); Store.start();
