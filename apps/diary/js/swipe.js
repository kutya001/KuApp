'use strict';
/* Жесты пальцем. Вбок — соседняя вкладка, а в открытом дне — соседний день; окно закрывается движением вниз.
 * От самого края экрана не начинаем: там системный «назад». На древе и графе палец двигает поле, поэтому там жестов нет. */
{
  const still = matchMedia('(prefers-reduced-motion:reduce)'), touch = 24;
  const inTabs = (list, on, set) => dir => { const x = list[list.indexOf(on) + dir]; return x === undefined ? null : () => set(x); };
  /** Куда ведёт движение в этой колонке: dir 1 — палец влево, -1 — вправо. null — некуда. */
  function way(pane, target) {
    if (q !== null || !$('#board').hidden || document.body.classList.contains('blanked')) return () => null;
    if (target.closest('.cal') && (monthOpen || is('trio') || pane.id === 'side')) return dir => () => Acts.month({ n: dir });
    if (target.closest('.hg')) return dir => () => Acts.homeMonth({ n: dir });
    if (pane.id === 'read') {
      const p = Store.get(cur); if (sec === 'task') return () => null; if (!p) return () => null;
      if (p.day) return dir => { const x = around(p)[dir > 0 ? 1 : 0]; return x ? () => go(x.id) : null; };
      return p.section === 'work' && !p.own && !is('roomy') ? inTabs(['notes', 'tasks'], Work.part, t => Acts.jobPart({ t })) : () => null;
    }
    if (pane.id !== 'list') return () => null;
    if (sec === 'task') return duo() || /imp|done/.test(Work.when) ? () => null : inTabs(Work.cols(), Work.showCol().k, t => Acts.taskCol({ t }));
    const T = { day: ['cal', 'time'], people: ['people', 'places'], places: ['people', 'places'], family: ['list', 'tree', 'ata'], notes: ['all', 'plain', 'tags'] }[sec];
    return T ? inTabs(T, tab[sec] || sec, t => sec === 'day' ? Acts.dayTab({ t }) : Acts.tab({ t })) : () => null;
  }
  const box = $('#cols'); let s = null, quiet = -1e4; const move = x => { s.pane.style.transform = x ? `translateX(${x}px)` : ''; };
  box.addEventListener('pointerdown', e => {
    if (s) { move(0); s = null; return; }                                             // второй палец — это уже не свайп
    if (!e.isPrimary || e.pointerType !== 'touch' || sheetEl || e.clientX < touch || e.clientX > innerWidth - touch || e.target.closest('input,select,textarea,.flt,.brd,.net,.md pre,.tbl')) return;
    const pane = e.target.closest('.scroll'); if (pane) s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false, pane, to: way(pane, e.target) };
  });
  box.addEventListener('pointermove', e => {
    if (e.pointerId !== s?.id) return; const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) s = null; else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) s.on = true; }
    if (s?.on) move(Math.round(s.to(dx < 0 ? 1 : -1) ? dx * .6 : dx / 6));
  });
  const end = e => {
    if (e.pointerId !== s?.id) return; const g = s, dx = e.clientX - g.x, to = g.to(dx < 0 ? 1 : -1); move(0); s = null;
    if (!g.on || e.type !== 'pointerup') return; quiet = e.timeStamp;
    if (!to || Math.abs(dx) < (e.timeStamp - g.t < 300 ? 40 : 80)) return; const n = Motion.n; Motion.pull = Math.round(dx * .6); to(); Motion.pull = 0; g.pane.scrollTop = 0;
    if (Motion.n === n && !still.matches) g.pane.animate([{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  };
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, end);
  addEventListener('click', e => { if (e.isTrusted && e.timeStamp - quiet < 60) { e.preventDefault(); e.stopPropagation(); } }, true);      // нажатие в конце свайпа ничего не открывает

  /* Окно: тянем вниз за шапку или за сам текст, когда он прокручен в начало. Набранное остаётся черновиком. */
  let d = null; const sheetOf = e => e.target.closest?.('.sheet');
  document.addEventListener('touchstart', e => {
    const w = sheetOf(e); d = null; if (!w || e.touches.length > 1 || wide.matches || w.matches('.page') || e.target.closest('textarea,select,.flt')) return;
    d = { w, x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp, head: !!e.target.closest('.sheet>header'), on: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!d) return; const x = e.touches[0].clientX - d.x, y = e.touches[0].clientY - d.y;
    if (!d.on) { if (Math.abs(x) > 10 && Math.abs(x) > Math.abs(y) || y < -6 || !d.head && d.w.scrollTop > 0) { d = null; return; } if (y < 8) return; d.on = true; d.y += 8; document.activeElement?.blur?.(); }
    if (e.cancelable) e.preventDefault(); d.dy = Math.max(0, e.touches[0].clientY - d.y); d.w.style.transform = `translateY(${d.dy}px)`;
  }, { passive: false });
  const drop = e => {
    const g = d; d = null; if (!g?.on) return; const out = e.type === 'touchend' && (g.dy > 110 || g.dy > 36 && g.dy / (e.timeStamp - g.t) > .5);
    if (!out) { g.w.style.transform = ''; if (!still.matches) g.w.animate([{ transform: `translateY(${g.dy}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' }); return; }
    if (still.matches) return shut(); const el = sheetEl; g.w.animate([{ transform: `translateY(${g.dy}px)` }, { transform: 'translateY(100%)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).onfinish = () => { if (sheetEl === el) shut(); };
  };
  document.addEventListener('touchend', drop); document.addEventListener('touchcancel', drop);
}
