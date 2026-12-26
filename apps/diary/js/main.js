'use strict';
/* Запуск, нажатия, «Назад» и обновление: Claude мог дополнить дневник, пока приложение открыто. */
Object.assign(Acts, {
  shut, find: () => { graphOn = false; if (tab.family !== 'list') tab.family = 'list'; q = q === null ? '' : null; view('list'); $('#q')?.focus(); },
  month: d => { const [y, m] = month.split('-').map(Number); month = iso(new Date(y, m - 1 + +d.n, 1)).slice(0, 7); draw(); },
  pull: async () => { await Store.pull(); draw(); if (Store.state === 'ok') toast('Обновлено'); },
  login: () => { try { window.parent.PlatformAPI.ui.openLogin(); } catch { location.href = '../../'; } }
});
function go(id) {
  const p = Store.get(id); if (!p) return; shut(); graphOn = false; tab.family = 'list'; cur = p.id; const feed = sec === 'day' && tab.day === 'time' && q === null; if (!feed && (q === null || !wide.matches)) { sec = p.section; q = null; if (p.day) month = p.day.slice(0, 7); }
  const at = $('#list').scrollTop; if (!feed) Line.at = 0; else if (document.body.dataset.view !== 'read' || wide.matches) Line.at = at; document.body.dataset.view = 'read'; draw();   // спрятанный список прокрутку не помнит $('#list').scrollTop = at; $('#read').scrollTop = 0;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go],[data-sec],[data-act]'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.go) go(d.go); else if (d.sec) { graphOn = false; sec = d.sec; q = null; if (wide.matches) cur = Store.of(sec)[0]?.id || 0; view('list'); } else Acts[d.act]?.(d, b);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !document.querySelector('.ku-overlay.open')) { if (!shut() && q !== null) { q = null; draw(); } }
  if (e.key === 'Enter' && e.target.matches('a[data-go]')) e.target.click();
  if (e.key === 'Tab' && sheetEl) { const l = [...sheetEl.querySelectorAll('button:not(:disabled),input,textarea,select,a')], a = l[0], z = l.at(-1); if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
});
wide.onchange = () => draw();
$('#find').innerHTML = ic('search'); $('#menu').innerHTML = ic('more'); $('#net').innerHTML = ic('graph'); $('#fab').innerHTML = ic('plus') + '<span>Запись</span>';
/* «Назад»: окно → список → «Дни» → выход */
window.kuBack = () => {
  if (KuLock.on) return false; if (KuLock.back() || shut()) return true;
  if (boardBack()) return true;
  if (document.body.dataset.view === 'read' && !wide.matches) { document.body.dataset.view = 'list'; draw(); if (Line.at) { $('#list').scrollTop = Line.at; Line.at = 0; } return true; }
  if (sec === 'day' && tab.day === 'time' && q === null) return lineBack();
  if (q !== null || sec !== 'day') { q = null; sec = 'day'; view('list'); return true; }
  return false;
};
let first = true;
addEventListener('diary', () => {
  if (first && Store.state === 'ok') { first = false; const l = Store.days(); if (l.length && !l.some(p => p.day.startsWith(month))) month = l[0].day.slice(0, 7); if (wide.matches && !cur) cur = l[0]?.id || 0; }
  draw();
});
let looked = Date.now(); const look = () => { if (document.hidden || KuLock.on || Date.now() - looked < 4000) return; looked = Date.now(); Store.pull(); };
addEventListener('focus', look); addEventListener('online', look); addEventListener('ku-unlock', look); document.addEventListener('visibilitychange', look); setInterval(look, 60000);
const off = KuCloud.onUser(u => { if ((u?.playerId || '') !== Store.pid) { shut(); cur = 0; first = true; lineReset(); document.body.dataset.view = 'list'; Store.open(); } }); addEventListener('pagehide', off);
draw(); Store.open();
