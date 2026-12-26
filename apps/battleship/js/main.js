'use strict';
/* Меню, кнопки, клавиатура, «Назад» и запуск. */
function toMenu() { leaveNet(); stopAll(); G = PL = null; dcv.style.display = 'none'; show('menu'); menuState(); }
function menuState() {
  document.querySelectorAll('#lvl button').forEach(b => { const on = b.dataset.v === settings.lvl; b.classList.toggle('active', on); b.setAttribute('aria-checked', on); });
  const s = Save.get(); $('btn-continue').hidden = !s; $('btn-ai').classList.toggle('primary', !s);
  if (s) $('continue-sub').textContent = `компьютер, ${LEVELS[s.lvl]}: осталось кораблей ${s.p[1].ships.filter(q => !Sea.sunk(q)).length}`;
  findNet();
}
$('lvl').onclick = e => { const b = e.target.closest('button'); if (b) { settings.lvl = b.dataset.v; saveSettings(); menuState(); } };
$('btn-ai').onclick = () => startPlace('ai');
$('btn-hot').onclick = () => startPlace('hot');
$('btn-net').onclick = openLobby;
$('btn-resume-net').onclick = resumeNet;
$('btn-continue').onclick = () => { const s = Save.get(); if (!s) return menuState(); begin('ai', s.p, { lvl: s.lvl, turn: s.turn, sec: s.sec }); show('battle'); };
$('w-off').onclick = toMenu;

function openPause() {
  if (!G) return; if (G.over) return openOv('ov-over'); const net = G.mode === 'net';
  $('pause-p').textContent = net ? 'Время хода идёт: бой ведёт сервер' : G.mode === 'ai' ? 'Партия сохраняется сама' : ''; $('btn-giveup').hidden = !net; openOv('ov-pause');
}
$('btn-pause').onclick = openPause;
$('btn-giveup').onclick = giveUp;
$('btn-quit').onclick = quit; $('btn-over-menu').onclick = toMenu;
function quit() { const net = G && G.mode === 'net' && !G.over; toMenu(); if (net) toast('Бой ещё идёт: вернитесь, пока не вышло время'); }
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), c = e.target.closest('[data-close]');
  if (o) openOv(o.dataset.open); else if (c) closeOv(c.closest('.ku-overlay').id);
  else if (e.target.classList.contains('ku-overlay') && OVERLAYS.includes(e.target.id) && e.target.id !== 'ov-over') closeOv(e.target.id);
});
for (const k of ['snd', 'vib', 'calm']) { $('s-' + k).checked = settings[k]; $('s-' + k).onchange = e => { settings[k] = e.target.checked; saveSettings(); }; }

const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (document.querySelector('.kn-ov, .ku-dialog.open')) return;
  const top = OVERLAYS.filter(isOpen).pop(), button = e.target.closest && e.target.closest('button, input'), d = ARROWS[e.key];
  if (top) { if (e.key === 'Escape') { e.preventDefault(); closeOv(top); } return; }
  if (d && scr === 'menu' && button && button.closest('#lvl')) { const l = Object.keys(LEVELS), i = l.indexOf(settings.lvl) + d[0] + d[1]; if (l[i]) { e.preventDefault(); settings.lvl = l[i]; saveSettings(); menuState(); document.querySelector('#lvl .active').focus(); } }
  if (scr === 'place' && PL) {
    if (d) { e.preventDefault(); nudge(...d); } else if (!button && e.key === ' ') { e.preventDefault(); const s = PL.sel || PL.ships[0]; if (s) { PL.sel = s; rotate(s); } } else if (!button && e.key === 'Enter') { e.preventDefault(); nextShip(); }
  }
  if (scr === 'battle' && G) {
    if (e.key === 'Escape' || e.code === 'KeyP') { e.preventDefault(); openPause(); }
    else if (myTurn() && d) { e.preventDefault(); moveCursor(...d); }
    else if (!button && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (cur) tap(...cur); }
  }
});

/** «Назад» платформы: один шаг. */
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop(), top = OVERLAYS.filter(isOpen).pop();      // окно сети: «Отменить» или «Назад»
  if (lobby) lobby.click();
  else if (top === 'ov-rules' || top === 'ov-set') closeOv(top);
  else if (scr === 'menu') return false;
  else if (top === 'ov-pause') quit();
  else if (scr === 'battle' && !G.over) openPause();
  else toMenu();
  return true;
};

$('r-fl').innerHTML = [[4, 1], [3, 2], [2, 3], [1, 4]].map(([l, n]) => `<span class="fleet">${`<i style="--l:${l}"></i>`.repeat(n)}</span>`).join('');
let last = 0;
function frame(ts) {
  const dt = Math.min(.25, (ts - last) / 1000 || 0); last = ts; clock += dt;
  if (G && !G.over && scr === 'battle' && !paused()) G.sec += dt;
  draw(); requestAnimationFrame(frame);
}
addEventListener('resize', relayout);
for (const ev of ['ku-theme', 'ku-art']) addEventListener(ev, () => { readColors(); relayout(); });
readColors(); show('menu'); menuState(); requestAnimationFrame(frame);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
KuNet.entry({ open: openLobby, start: startNet });
