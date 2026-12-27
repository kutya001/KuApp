'use strict';
/* Экраны, меню, нажатия, клавиатура, «Назад» и запуск. */
let scr = 'menu', backTo = null;
const toast = (t, kind) => KuArcade.toast(t, ((kind || '') + ' top').trim()), tellReader = t => { $('live').textContent = t; };
function openOv(id) { backTo = document.activeElement; $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary, .ku-btn'); if (b) b.focus({ preventScroll: true }); }
function closeOv(id) { $(id).classList.remove('open'); if (backTo && backTo.isConnected && !OVERLAYS.some(isOpen)) backTo.focus({ preventScroll: true }); }
const closeAll = () => OVERLAYS.forEach(id => $(id).classList.remove('open'));
function show(s) { scr = s; document.querySelectorAll('.s').forEach(e => e.classList.toggle('on', e.dataset.s === s)); closeAll(); relayout(); }
function relayout() {
  document.documentElement.classList.toggle('calm', calm()); L = measure(); if (!L) return; const a = $('acts'); a.style.top = L.m === 'p' ? L.act + 'px' : ''; if (scr === 'menu') hero();
  if (V && scr === 'game') { const r = V.ready; paint({ ...V, mv: null, by: undefined }); V.ready = r; mark(); }
}
/** Меню: веер карт в свободном месте над кнопками (лёжа — слева). */
function hero() {
  const h = $('hero'), m = document.querySelector('.m-head').getBoundingClientRect(), c = document.querySelector('.m-card').getBoundingClientRect(), o = root.getBoundingClientRect(); h.innerHTML = '';
  const p = L.m === 'p', y1 = p ? m.top : L.H, cx = p ? L.W / 2 : L.m === 'l' ? (72 + c.left) / 2 : L.W / 2, room = p ? y1 - 66 : L.m === 'l' ? L.H - m.bottom - 6 : m.top - 30; if (room < 60) return;
  const w = Math.min(L.m === 'd' ? 130 : 112, room / 1.65, (p ? L.W - 16 : L.m === 'l' ? c.left - 80 : L.W) / 3.7), cards = [35, 16, 24, 7, 33], cy = p ? 62 + room * .52 : L.m === 'l' ? m.bottom + room * .55 : 30 + room * .5;
  cards.forEach((k, i) => { const e = document.createElement('div'), t = i - 2; e.className = 'card'; e.innerHTML = Card.face(k); h.append(e); put(e, { x: cx + t * w * .56, y: cy + t * t * w * .055 - o.top, r: t * 11, z: i + 1 }, w); });
}

function menuState() {
  const seg = (id, v) => document.querySelectorAll(`#${id} button`).forEach(b => { const on = b.dataset.v === String(v); b.classList.toggle('active', on); b.setAttribute('aria-checked', on); }); seg('seg-n', settings.n); seg('seg-tr', settings.tr ? 1 : 0); seg('seg-lvl', settings.lvl);
  const s = Save.get(); $('btn-continue').hidden = !s; $('btn-ai').classList.toggle('primary', !s); if (s) $('continue-sub').textContent = `${LEVELS[s.lvl]} уровень, у вас ${s.F.hands[0].length} ${plural(s.F.hands[0].length, 'карта', 'карты', 'карт')}`;
  findNet(); relayout();
}
function toMenu() { leaveNet(); stopAll(); G = null; clearTable(); show('menu'); menuState(); }
const SEG = { 'seg-n': v => { settings.n = +v; }, 'seg-tr': v => { settings.tr = v === '1'; }, 'seg-lvl': v => { settings.lvl = v; } };
for (const id in SEG) $(id).onclick = e => { const b = e.target.closest('button'); if (b) { SEG[id](b.dataset.v); saveSettings(); menuState(); } };
$('btn-ai').onclick = () => startAI(); $('btn-continue').onclick = () => { const s = Save.get(); if (s) startAI(s); else menuState(); }; $('btn-net').onclick = openLobby; $('btn-resume-net').onclick = resumeNet;
function openPause() { if (!G) return; if (G.over) return openOv('ov-over'); const net = G.mode === 'net'; $('pause-p').textContent = net ? 'Время хода идёт: партию ведёт сервер' : 'Партия сохраняется сама'; $('btn-giveup').hidden = !net; openOv('ov-pause'); }
$('btn-pause').onclick = openPause; $('btn-giveup').onclick = giveUp; $('btn-quit').onclick = quit; $('btn-over-menu').onclick = toMenu; $('btn-again').onclick = () => G && G.mode === 'net' ? againNet() : startAI();
function quit() { const net = G && G.mode === 'net' && !G.over; toMenu(); if (net) toast('Партия идёт: пока вас нет, ходит компьютер'); }
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), c = e.target.closest('[data-close]'); if (o) openOv(o.dataset.open); else if (c) closeOv(c.closest('.ku-overlay').id); else if (e.target.classList.contains('ku-overlay') && OVERLAYS.includes(e.target.id) && e.target.id !== 'ov-over') closeOv(e.target.id);
});
for (const k of ['snd', 'vib', 'calm']) { $('s-' + k).checked = settings[k]; $('s-' + k).onchange = e => { settings[k] = e.target.checked; saveSettings(); relayout(); }; }

/* ── Нажатия на карты: пока палец на экране, карту можно сменить; отпустили — ходим ── */
const under = e => { const t = document.elementFromPoint(e.clientX, e.clientY), c = t && t.closest('.card.hand'); return c ? +c.dataset.c : null; };
let pid = null;
layer.addEventListener('pointerdown', e => {
  if (!V || !V.ready || pid !== null) return; const c = under(e); if (c !== null) { pid = e.pointerId; held = c; try { layer.setPointerCapture(pid); } catch (x) {} mark(); return; }
  const t = e.target.closest('.card.tb'); if (sel !== null && t && Durak.canBeat(V.F, G.me, sel, +t.dataset.i)) act({ a: 'beat', c: sel, i: +t.dataset.i }); else if (sel !== null) { sel = null; mark(); controls(); }
});
layer.addEventListener('pointermove', e => { if (e.pointerId !== pid || held === null) return; const c = under(e); if (c !== held && e.clientY > root.getBoundingClientRect().top + L.hy - L.rowUp - 20) { if (c !== null) { held = c; mark(); } } });
layer.addEventListener('pointerup', e => { if (e.pointerId !== pid) return; pid = null; const c = held; held = null; mark(); if (c !== null) choose(c); });
layer.addEventListener('pointercancel', e => { if (e.pointerId === pid) { pid = null; held = null; mark(); } });
$('a-take').onclick = () => act({ a: 'take' }); $('a-pass').onclick = () => act({ a: 'pass' }); $('a-move').onclick = () => sel !== null && act({ a: 'move', c: sel });
$('a-beat').onclick = () => { if (sel === null) return; const m = Durak.legal(V.F, G.me).find(q => q.a === 'beat' && q.c === sel); if (m) act(m); };

addEventListener('keydown', e => {
  if (document.querySelector(DLG)) return; const top = OVERLAYS.filter(isOpen).pop(), at = e.target, d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (top) { if (e.key === 'Escape' && top !== 'ov-over') { e.preventDefault(); closeOv(top); } return; }
  const sg = at.closest && at.closest('.ku-seg'); if (sg && d) { const all = [...sg.children], i = all.findIndex(b => b.classList.contains('active')) + d; if (all[i]) { e.preventDefault(); all[i].click(); sg.querySelector('.active').focus(); } return; }
  if (scr !== 'game' || !G) return; if (e.key === 'Escape' || e.code === 'KeyP') { e.preventDefault(); return openPause(); } if (!V || !V.ready) return;
  const can = [...layer.querySelectorAll('.card.hand.yes')].sort((a, b) => a._n - b._n), card = at.closest && at.closest('.card.hand');
  if (d && can.length) { e.preventDefault(); const i = can.indexOf(card); can[i < 0 ? 0 : (i + d + can.length) % can.length].focus(); }
  else if (e.key === 'Enter' && card) { e.preventDefault(); choose(+card.dataset.c); }
  else if (e.key === ' ' && !(at.closest && at.closest('button'))) { e.preventDefault(); if (Durak.canTake(V.F, G.me)) act({ a: 'take' }); else if (Durak.canPass(V.F, G.me)) act({ a: 'pass' }); }
});
/** «Назад» платформы: один шаг. */
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop(), top = OVERLAYS.filter(isOpen).pop();
  if (lobby) lobby.click(); else if (top === 'ov-rules' || top === 'ov-set') closeOv(top); else if (scr === 'menu') return false; else if (top === 'ov-pause') quit(); else if (scr === 'game' && G && !G.over) openPause(); else toMenu();
  return true;
};
setInterval(() => { if (G && G.mode === 'ai' && !G.over && !paused()) { G.sec++; } }, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && NET && NET.sess.room) NET.sess.refresh(); });
addEventListener('resize', relayout); for (const ev of ['ku-theme', 'ku-art']) addEventListener(ev, relayout);
show('menu'); menuState(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
KuNet.entry({ open: openLobby, start: startNet, joinFn: 'durak_join', table: true });
