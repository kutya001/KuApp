'use strict';
/* Свайп по ленте операций, общий для «Моего учёта» и «Учёта компаний»: влево — следующая вкладка, вправо — предыдущая. Лента идёт за пальцем; у крайней вкладки упирается.
   От самого края экрана не начинаем: там системный жест «назад». Вбок листает только он: .ops — touch-action: pan-y
   tabs — вкладки по порядку, now() — открытая, on() — этот экран, pick(вкладка) — открыть. */
function tabSwipe({ tabs, now, on, pick }) {
  const main = $('main'), next = dx => tabs[tabs.indexOf(now()) + (dx < 0 ? 1 : -1)];
  let s = null; const shift = x => { const l = $('ops-list'); if (l) l.style.transform = x ? `translateX(${x}px)` : ''; };
  main.addEventListener('pointerdown', e => {
    if (s || !e.isPrimary) { if (s) { s = null; shift(0); } return; }                  // второй палец — это уже не свайп
    if (e.pointerType !== 'touch' || Desk.on || !on() || sheets.length || e.clientX < 24 || e.clientX > innerWidth - 24 || e.target.closest('input,select')) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false };
  });
  main.addEventListener('pointermove', e => {
    if (e.pointerId !== s?.id) return; const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) s = null; else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) s.on = true; }
    if (s?.on) shift(Math.round(next(dx) === undefined ? dx / 6 : dx * .6));
  });
  const end = e => {
    if (e.pointerId !== s?.id) return; const g = s, dx = e.clientX - g.x, to = next(dx); s = null; shift(0);
    if (!g.on || e.type !== 'pointerup' || to === undefined || Math.abs(dx) < (e.timeStamp - g.t < 300 ? 40 : 80)) return;
    pick(to); main.scrollTop = 0;
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) $('ops-list')?.animate([{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  };
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, end);
}
