'use strict';
/* Экраны, меню, окна, клавиатура, «Назад» и запуск. */
document.body.insertAdjacentHTML('beforeend', Pieces.defs); const OVERLAYS = ['ov-new', 'ov-pause', 'ov-over', 'ov-rules', 'ov-set', 'ov-promo', 'ov-pgn'], DLG = '.ku-dialog.open, .kn-ov, .ku-th.open';
let scr = 'menu', backTo = null, mode = 'ai'; const isOpen = id => $(id).classList.contains('open'), toast = (t, kind) => KuArcade.toast(t, ((kind || '') + ' top').trim()), tellReader = t => { $('live').textContent = t; };
function openOv(id) { backTo = document.activeElement; $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary, .ku-btn'); if (b) b.focus({ preventScroll: true }); if (id === 'ov-set') syncSet(); }
function closeOv(id) { $(id).classList.remove('open'); if (id === 'ov-promo' && promoOk) promoOk(0); if (backTo && backTo.isConnected && !OVERLAYS.some(isOpen)) backTo.focus({ preventScroll: true }); } const closeAll = () => OVERLAYS.forEach(id => { if (isOpen(id)) closeOv(id); });
/** Размер доски и раскладка: p — телефон стоя, l — лёжа, d — большой экран. Сколько места нужно под доской, зависит от экрана. */
function measure() {
  const W = root.clientWidth, H = root.clientHeight, m = H < 500 && W > H ? 'l' : W >= 820 ? 'd' : 'p', fr = m === 'd' ? 12 : m === 'l' ? 6 : 7, need = { game: 62 + 42 * 2 + 44 + 54 + 6 * 5 + 10, lesson: 62 + 200, review: 62 + 58 + 84 + 44 + 48 + 6 * 4 + 10 }[scr] || 300, s = m === 'p' ? Math.min(W - 16, H - need, 620) : m === 'l' ? H - 16 : Math.min(H - (scr === 'lesson' ? 90 : 40), W - 466, 860), bs = Math.max(160, Math.floor((s - fr * 2) / 8) * 8);
  root.className = m + (m === 'p' && H - need - bs - fr * 2 > 46 ? ' tall' : ''); document.documentElement.classList.toggle('calm', calm()); for (const [k, v] of [['--bs', bs], ['--fr', fr], ['--fw', bs + fr * 2]]) root.style.setProperty(k, v + 'px'); const b = { game: B, lesson: T, review: A }[scr]; if (b) b.wood();
}
function show(s) { scr = s; document.querySelectorAll('.s').forEach(e => e.classList.toggle('on', e.dataset.s === s)); closeAll(); measure(); }
$('hero').innerHTML = [[4, 12, .62], [3, 27, .74], [5, 41, .88], [6, 57, 1], [2, 74, .78], [1, 89, .52]].map(([v, x, h]) => Pieces.svg(v).replace('class="pc w"', `class="pc w" style="--x:${x}%;--h:calc(var(--hh,190px)*${h})"`)).join('');
function toMenu() { ChessNet.leave(); stopGame(); Q = null; R = null; show('menu'); menuState(); }
function menuState() {
  const s = Save.get(), l = nextLesson(); $('btn-continue').hidden = !s; $('btn-ai').classList.toggle('primary', !s); if (s) $('continue-sub').textContent = `${s.mode === 'two' ? 'вдвоём' : `уровень ${s.lvl}, «${LEVELS[s.lvl]}»`}, ход ${(s.ms.length >> 1) + 1}`;
  $('ai-sub').textContent = `уровень ${settings.lvl} из 8, «${LEVELS[settings.lvl]}»`; $('learn-sub').textContent = l ? `урок ${FLAT.indexOf(FLAT.find(x => x.id === l.id)) + 1}: ${l.name[0].toLowerCase()}${l.name.slice(1)}` : 'все уроки пройдены'; findMine();
}

/* ── Окно «Новая партия»: с компьютером, вдвоём и по сети ── */
const seg = (id, l) => { $(id).innerHTML = l.map(([v, t, n]) => `<button role="radio" data-v="${v}"${n ? ` aria-label="${n}"` : ''}>${t}</button>`).join(''); }; seg('n-lvl', [1, 2, 3, 4, 5, 6, 7, 8].map(v => [v, v, `Уровень ${v}, ${LEVELS[v]}`])); seg('n-color', [['w', 'Белые'], ['r', 'Случайно'], ['b', 'Чёрные']]); seg('n-base', BASES.map(v => [v, v ? v / 60 : 'Нет', v ? `${v / 60} минут` : 'Без часов'])); seg('n-inc', INCS.map(v => [v, v ? '+' + v : '0', `Прибавка ${v} секунд`]));
const field = k => mode === 'net' && k !== 'lvl' ? 'n' + k : k;
function setup(m) { mode = m; const net = m === 'net'; $('new-h').textContent = { ai: 'Играть с компьютером', two: 'Играть вдвоём', net: 'Играть по сети' }[m]; $('f-lvl').hidden = $('f-coach').hidden = m !== 'ai'; $('f-color').hidden = m === 'two'; $('n-mine').hidden = true; $('btn-start').textContent = net ? 'Найти соперника' : 'Начать'; syncNew(); openOv('ov-new'); }
function syncNew() {
  for (const k of ['lvl', 'color', 'base', 'inc']) document.querySelectorAll(`#n-${k} button`).forEach(b => { const on = b.dataset.v === String(settings[field(k)]); b.classList.toggle('active', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); $('n-coach').checked = settings.coach; const v = settings.lvl; $('lvl-n').textContent = `«${LEVELS[v]}», сила около ${STRONG[v]}`; $('f-inc').hidden = !settings[field('base')];
  $('new-p').textContent = mode === 'ai' ? `Ваш рейтинг с компьютером — ${Prog.cr}${settings.coach ? '. С тренером партия в рейтинг не идёт' : ''}.` : mode === 'two' ? 'Играете на одном экране по очереди.' : 'Часы ведёт сервер. Без часов на каждый ход даются сутки.';
}
for (const k of ['lvl', 'color', 'base', 'inc']) $('n-' + k).onclick = e => { const b = e.target.closest('button'); if (!b) return; settings[field(k)] = k === 'color' ? b.dataset.v : +b.dataset.v; saveSettings(); syncNew(); }; $('n-coach').onchange = e => { settings.coach = e.target.checked; saveSettings(); syncNew(); };
$('btn-start').onclick = async () => { if (mode === 'net') return openLobby(); const s = Save.get(); if (s && s.ms.length > 3 && !await KuArcade.confirm('Незаконченная партия пропадёт.', { title: 'Начать новую партию?', ok: 'Начать новую', cancel: 'Не надо' })) return; begin(mode); };
$('btn-ai').onclick = () => setup('ai'); $('btn-two').onclick = () => setup('two'); $('btn-net').onclick = openNet; $('btn-learn').onclick = () => openLearn('les'); $('btn-tasks').onclick = openTasks; $('btn-past').onclick = openPast; $('btn-continue').onclick = () => { const s = Save.get(); if (s) begin(s.mode, s); else menuState(); };

function openPause() { if (!G) return; if (G.over) return openOv('ov-over'); $('pause-p').textContent = G.mode === 'net' ? G.base ? 'Часы идут: партию ведёт сервер' : 'Партия хранится на сервере, вернуться можно позже' : 'Партия сохраняется сама'; $('btn-pdraw').hidden = G.mode !== 'ai'; openOv('ov-pause'); }
$('btn-pause').onclick = openPause; $('btn-quit').onclick = quit; $('btn-over-menu').onclick = toMenu; $('btn-review').onclick = () => G && openReview(G.id, 'menu'); $('btn-pdraw').onclick = () => { closeOv('ov-pause'); offerDraw(); }; $('btn-again').onclick = () => { if (!G) return; if (G.mode === 'net') againNet(); else begin(G.mode); };
function quit() { const net = G && G.mode === 'net' && !G.over; toMenu(); if (net) toast('Партия не закончена: вернуться можно через «По сети»'); }
document.addEventListener('click', e => { const o = e.target.closest('[data-open]'), c = e.target.closest('[data-close]'); if (o) openOv(o.dataset.open); else if (c) closeOv(c.closest('.ku-overlay').id); else if (e.target.classList.contains('ku-overlay') && OVERLAYS.includes(e.target.id)) closeOv(e.target.id); });
const SW = ['snd', 'vib', 'calm', 'dots', 'spin'], syncSet = () => SW.forEach(k => { $('s-' + k).checked = settings[k]; }); for (const k of SW) $('s-' + k).onchange = e => { settings[k] = e.target.checked; saveSettings(); relayout(); };

addEventListener('keydown', e => {
  if (document.querySelector(DLG)) return; const top = OVERLAYS.filter(isOpen).pop(), d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], sg = e.target.closest && e.target.closest('.ku-seg');
  if (sg && d) { const all = [...sg.children], b = all[all.findIndex(x => x.classList.contains('active')) + d]; if (b) { e.preventDefault(); b.click(); const a = sg.querySelector('.active'); if (a) a.focus(); } return; } if (e.target.matches && e.target.matches('textarea')) { if (e.key === 'Escape') closeOv('ov-pgn'); return; }
  if (top) { if (e.key === 'Escape') { e.preventDefault(); closeOv(top); } return; } if (e.key === 'Escape') { e.preventDefault(); if (scr === 'game') openPause(); else window.kuBack(); return; }
  if (d && scr === 'review' && R) { e.preventDefault(); at(R.k + d); } else if (d && scr === 'game' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); look(d); } else if (scr === 'game' && G && !e.ctrlKey && !e.metaKey) { if (e.code === 'KeyP') openPause(); else if (e.code === 'KeyZ' && !G.over) undo(); else if (e.code === 'KeyF') { B.turn(!B.flip); paint(); } }
});
/** «Назад» платформы: один шаг. */
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop(), top = OVERLAYS.filter(isOpen).pop(); if (lobby) lobby.click(); else if (top === 'ov-pause') quit(); else if (top === 'ov-over') toMenu(); else if (top) closeOv(top); else if (scr === 'menu') return false;
  else if (scr === 'game') { if (G && G.see !== null) live(); else if (G && !G.over) openPause(); else toMenu(); } else if (scr === 'lesson') { const k = Q && Q.kind; if (k === 'pz') openTasks(); else openLearn(k === 'op' ? 'op' : 'les'); } else if (scr === 'review' && R && R.back === 'past') { Brain.drop(); openPast(); } else toMenu(); return true;
};
function relayout() { measure(); if (scr === 'game') paint(); else if (scr === 'review') drawReview(); }
addEventListener('resize', relayout); document.addEventListener('visibilitychange', tickClock); show('menu'); menuState();
ChessNet.entry({ open: openNet, onStart: netStart });
