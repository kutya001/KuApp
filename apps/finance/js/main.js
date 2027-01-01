'use strict';
/* Запуск: меню, перерисовка при повороте, смене темы и изменении данных в другой вкладке. */
setupFab();
document.querySelectorAll('[data-ic]').forEach(el => el.insertAdjacentHTML('afterbegin', ic(el.dataset.ic)));
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && Desk.on && !sheets.length && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); return Undo.last(); }
  if (e.key === 'Insert' && Desk.on && !sheets.length && Grid.first && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); return Grid.first.add(); }
  if (!sheets.length && !e.ctrlKey && !e.metaKey && !e.altKey && /^(\+|n|т)$/i.test(e.key) && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); Acts.addTx({}); } });
let sizeT = 0, lastW = innerWidth;
addEventListener('resize', () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (innerWidth !== lastW) { lastW = innerWidth; if (Desk.on || page === 'reports' || sheets.some(s => s.draw)) refresh(); } }, 150); });
let outside = 0;
addEventListener('storage', e => { if (e.key === null || Store.own(e.key)) { clearTimeout(outside); outside = setTimeout(() => { if (Store.fresh) return; Store.load(); refresh(); if (sheets.length) toast('Записи обновились в другой вкладке'); }, 200); } });
/* Платформа забрала из облака правки с другого устройства или из Claude: показать сразу, пока никто не записал поверх */
window.kuSaves = () => { if (Store.fresh) return; Store.load(); refresh(); toast('Записи обновились'); };
/* Кнопка «Назад» телефона: один шаг за нажатие — окно или меню, потом раздел выше, потом «Обзор». На «Обзоре» шагать некуда */
window.kuBack = () => {
  if (KuLock.on) return false; if (KuLock.back()) return true;
  const s = sheets.at(-1);
  if (s) {
    if (s.back?.()) return true;
    if (s.asked && s.drop) s.drop(); else { s.asked = true; s.el.addEventListener('pointerdown', () => { s.asked = false; }, { once: true }); s.ask(); }      // вопрос уже задавали и закрыли «назад»: второй раз не спрашиваем
    return true;
  }
  if (CrossBack) { Acts.crossBack(); return true; }
  const at = pageNow(); if (at === Pages.home) return false;
  go(at.up && !(Desk.on && at.up === 'more') ? at.up : 'home'); return true;
};
render();
