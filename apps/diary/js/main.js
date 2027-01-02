'use strict';
/* Запуск, нажатия, «Назад» и обновление: Claude мог дополнить дневник, пока приложение открыто. */
Object.assign(Acts, {
  shut, find: () => { graphOn = false; tab.family = 'list'; if (is('slim')) peek = true; q ??= ''; view('list'); $('#q').focus(); }, unfind: () => { q = null; peek = false; view('list'); },
  part: d => { hub0 = true; tab.family = 'list'; tab.day = 'cal'; sec = d.t; if (sec === 'work') Work.enter(); else if (duo()) cur = Store.of(sec)[0]?.id || 0; view('list'); },
  mini: () => { const r = $('#rail'), a = r.offsetWidth; peek = false; slim = !is('slim'); try { localStorage.setItem('kuapp_device_side', slim ? 'mini' : 'full'); } catch {} boardKey = ''; draw(); Motion.rail(r, a); }, calOpen: () => { monthOpen = !monthOpen; month = today().slice(0, 7); draw(); }, older: () => { feed += 120; draw(); },
  month: d => { const [y, m] = month.split('-').map(Number); month = iso(new Date(y, m - 1 + +d.n, 1)).slice(0, 7); monthOpen = true; draw(); },
  pull: async () => { await Store.pull(); draw(); if (Store.state === 'ok') toast('Обновлено'); },
  login: () => { try { window.parent.PlatformAPI.ui.openLogin(); } catch { location.href = '../../'; } }
});
let hub0 = false;                                          // раздел открыт плиткой «Заметок»: «Назад» вернёт туда
function go(id) {
  const p = Store.get(id); if (!p) return; shut(); hush(); if (sec === 'main' && !graphOn && q === null) Home.top = $('#list').scrollTop; graphOn = false; tab.family = 'list'; cur = p.id; if (p.section === 'work') Work.job = p.own || p.id; const feed = q === null && (sec === 'day' && tab.day === 'time' || sec === 'notes' && (tab.notes === 'all' && !p.day || tab.notes === 'tags')); if (!feed && (q === null || !duo())) { sec = p.section; q = null; peek = false; if (p.day) month = p.day.slice(0, 7); }
  const at = $('#list').scrollTop; if (!feed) Line.at = 0; else if (document.body.dataset.view !== 'read' || duo()) Line.at = at; document.body.dataset.view = 'read'; draw();   // спрятанный список прокрутку не помнит
  $('#list').scrollTop = at; $('#read').scrollTop = 0;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go],[data-sec],[data-act]'); if (!b || b.disabled) return; const d = b.dataset, leafy = graphOn && !!b.closest('#board'); inLeaf = leafy;
  if (d.go) leafy ? choose(+d.go, { step: true }) : go(d.go); else if (d.sec) { shut(); hush(); graphOn = peek = false; hub0 = false; sec = d.sec; q = null; if (sec === 'work') Work.enter(); else if (sec === 'task') Work.start(); else if (duo()) cur = Store.of(sec)[0]?.id || 0; view('list'); } else Acts[d.act]?.(d, b);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.ku-overlay.open')) { if (!sheetEl?.ed?.back() && !shut()) { if (graphOn) boardBack(); else if (q !== null) Acts.unfind(); } }
  if (e.key === 'Enter' && e.target.matches('a[data-go]')) e.target.click();
  if (e.key === 'Tab' && !e.defaultPrevented && sheetEl && !sheetEl.matches('.slot')) { const l = [...sheetEl.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea,select,a')].filter(x => x.checkVisibility()), a = l[0], z = l.at(-1); if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
});
wide.onchange = () => { boardKey = ''; draw(); };
$('#q').oninput = e => { const was = q; q = e.target.value; if (!q && wide.matches) { q = null; return view('list'); } if (was === null) { graphOn = false; tab.family = 'list'; view('list'); } else $('#hits').innerHTML = results(); };
$('#find').innerHTML = ic('search'); $('#sbox').insertAdjacentHTML('afterbegin', ic('search')); $('#sbox button').innerHTML = ic('close'); $('#thin').innerHTML = ic('panel'); $('#fab').innerHTML = ic('plus') + '<span>Добавить</span>';
/* «Назад»: окно → запись по работе → её работа → список → «Главное» → выход; со страницы, открытой с «Главного», — сразу туда */
window.kuBack = () => { Motion.back = true; try { return stepBack(); } finally { Motion.back = false; } };
function stepBack() {
  if (KuLock.on) return false; if (KuLock.back() || KuVoice.back() || sheetEl?.ed?.back() || shut()) return true;
  if (boardBack()) return true;
  if (Home.back && document.body.dataset.view === 'read' && !duo()) { home(); return true; }
  if (Work.back()) return true;
  if (document.body.dataset.view === 'read' && !duo()) { document.body.dataset.view = 'list'; draw(); if (Line.at) { $('#list').scrollTop = Line.at; Line.at = 0; } return true; }
  if (sec === 'day' && tab.day === 'time' && q === null) return lineBack(); if (Tags.back()) return true;
  if (q !== null) { Acts.unfind(); return true; }
  if (hub0) { hub0 = false; sec = 'notes'; tab.notes = 'all'; tab.family = 'list'; view('list'); return true; }
  if (sec !== 'main') { home(); return true; }
  return false;
}
function home() { const y = Home.top; sec = 'main'; q = null; view('list'); $('#list').scrollTop = y; Home.top = 0; }
let first = true;
addEventListener('diary', () => {
  if (first && Store.state === 'ok') { first = false; const l = Store.days(); fit(); if (duo() && !cur && sec !== 'main') cur = l[0]?.id || 0; Work.wake().then(async () => { Object.assign(Net.F, await Store.draft.get('graph')); draw(); }); }
  draw();
});
let looked = Date.now(), date = today(); const look = () => { if (date !== today()) { date = today(); draw(); }      // наступил новый день: «сегодня» и просроченное меняются сами
  if (document.hidden || KuLock.on || Date.now() - looked < 4000) return; looked = Date.now(); Store.pull(); };
addEventListener('focus', look); addEventListener('online', look); addEventListener('ku-unlock', look); document.addEventListener('visibilitychange', look); setInterval(look, 60000);
const off = KuCloud.onUser(u => { if ((u?.playerId || '') !== Store.pid) { shut(); hush(); cur = 0; first = true; q = null; Work.reset(); Home.reset(); sec = 'main'; lineReset(); document.body.dataset.view = 'list'; Store.open(); } }); addEventListener('pagehide', off);
draw(); Store.open();
