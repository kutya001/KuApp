'use strict';
/* Игра по сети. Партию ведёт сервер (supabase/migrations/*_durak.sql): он сдаёт карты, проверяет ходы и время, ходит за компьютер и за отошедших.
 * Чужих карт сюда не приходит: известны стол, козырь и сколько карт у кого. Свою руку сервер отдаёт только мне.
 * NET: { sess, ver, round, hand, hv — версия моей руки, off — на сколько часы сервера впереди, sent: кого позвали, xp }. */
let NET = null;
const rpc = (fn, args) => KuCloud.rpc(fn, { p_id: NET.sess.room.id, p_token: NET.sess.token, ...args });
/** Запрос, меняющий комнату: пока он идёт, KuNet придерживает то, что пришло по каналу. */
const change = (fn, args) => { const n = NET; return n.sess._change(rpc(fn, args).then(room => { if (NET === n) { n.sess._apply(room); if (Array.isArray(room.hand)) takeHand(room); } return room; })); };
function takeHand(room) { const s = room.state; NET.hand = room.hand; NET.hv = s.hv ? s.hv[room.seat] : -1; NET.hround = room.round; }
const netMeta = () => ({ label: `${settings.n} ${plural(settings.n, 'игрок', 'игрока', 'игроков')}, ${settings.tr ? 'переводной' : 'подкидной'}`, size: settings.n, tr: settings.tr, bots: settings.bots });

function openLobby() { KuNet.openLobby({ game: 'durak', title: 'ДУРАК', table: true, joinFn: 'durak_join', quickFn: 'durak_quick', initialState: () => ({}), meta: netMeta, onStart: startNet, onClose: () => {} }); }
function startNet(sess, o) {
  if (!sess.room || sess.room.game !== 'durak') { sess.leave(); toast('Это комната другой игры', 'bad'); return; }
  leaveNet(); stopAll(); clearTable(); G = null; $('btn-resume-net').hidden = true; const n = NET = { sess, ver: 0, round: 0, hand: null, hv: -1, off: 0, sent: {}, xp: null, claimed: 0 };
  if (Array.isArray(sess.room.hand)) takeHand(sess.room); KuCloud.rpc('current_profile').then(p => { n.xp = p; }, () => {});
  sess.onUpdate = sess.onClosed = room => netApply(room); sess.onError = () => { if (NET === n && G && !G.over) $('st-s').textContent = 'Нет связи. Ждём, когда она вернётся'; };
  netApply(sess.room); if (NET !== n) return; sess.startPolling(); if (o && o.invite) invite(o.invite);
}
/** Пришла комната: из ответа, по каналу или опросом. Рука приходит отдельно: просим её, только если она изменилась. */
function netApply(room) {
  if (!NET || !NET.sess.room || room.id !== NET.sess.room.id || room.ver < NET.ver) return; const n = NET, s = room.state; n.off = room.now - Date.now();
  if (room.status === 'closed') { n.ver = room.ver; return s.ph === 'over' && G ? again(room) : gone(); }
  const seat = n.sess.seat, stale = s.ph === 'wait' ? room.seat < 0 : !n.hand || n.hround !== room.round || n.hv !== s.hv[seat];
  if (stale) return fetchState(); n.ver = room.ver; if (s.ph === 'wait') return drawRoom(room); netShow(room, s, n.sess.seat);
}
function fetchState() {
  const n = NET; if (n.asking) { n.more = true; return; } n.asking = true;
  rpc('durak_state').then(room => { n.asking = false; if (NET !== n) return; n.sess._apply(room); if (Array.isArray(room.hand)) takeHand(room); if (n.more) { n.more = false; if (n.sess.room.ver > room.ver) return fetchState(); } netApply(room); },
    e => { n.asking = false; if (NET !== n) return; if (/участник|не найдена/.test(e.message || '')) gone(); else setTimeout(() => { if (NET === n) fetchState(); }, 1500); });
}
function netShow(room, s, me) {
  const n = NET, lm = room.lastMove, mv = lm && lm.move, F = { n: s.n, tr: s.tr, trump: s.trump, stock: Array(s.deck).fill(-1), hands: s.cnt.map((k, i) => i === me ? n.hand.slice() : s.hands ? s.hands[i] : Array(k).fill(-1)), tbl: s.tbl, att: s.att, def: s.def, turn: room.turn, max: s.max, lim: s.lim, take: s.take, pass: s.pass, out: s.out, fool: s.fool, ph: s.ph, bout: s.bout, disc: s.disc };
  const fresh = !G || n.round !== room.round, off = s.names.map((_, i) => !s.bot[i] && (s.left[i] || s.away[i]));
  if (fresh) { stopAll(); clearTable(); n.round = room.round; G = { mode: 'net', me, names: s.names, bot: s.bot, off, over: false, sec: 0, end: () => netOver() }; if (scr !== 'game') show('game'); else closeAll(); }
  G.off = off; G.bot = s.bot; G.names = s.names; G.wait = false; G.state = s; G.room = room; const old = n.last; n.last = F; const b = { me, names: G.names, bot: G.bot, off };
  if (off[me] && s.ph === 'play' && !n.back) { n.back = true; change('durak_back').then(r => { n.back = false; if (NET === n) netApply(r); }, () => { n.back = false; }); }
  if (fresh || !old) push({ ...b, F }, 500); else if (n.mine) { n.mine = false; if (F.tbl.length || !old.tbl.length) push({ ...b, F }, 200); else push({ ...b, F, done: 'x', sound: old.take ? 'take' : 'bin' }, 480); } else steps(old, F, lm ? lm.by : undefined, mv, b);
  netTick();
}
function sendMove(m) {
  const n = NET, F = V.F; G.wait = true; if (m.c !== undefined) { const P = Durak.copy(F); P.hands[G.me].splice(P.hands[G.me].indexOf(m.c), 1); if (m.a === 'beat') P.tbl[m.i][1] = m.c; else P.tbl.push([m.c, null]); n.mine = true; push({ ...base(), F: P, by: G.me, mv: m, sound: 'card' }, 420); }      // карту кладём сразу, не дожидаясь ответа
  change('durak_move', { p_ver: n.sess.room.ver, p_a: m.a, p_c: m.c === undefined ? null : m.c, p_i: m.i === undefined ? null : m.i }).then(room => { if (NET !== n) return; if (room.stale) n.mine = false; netApply(room); },
    e => { if (NET !== n || !G || G.over) return; n.mine = false; G.wait = false; toast(e.message || 'Нет связи', 'bad'); if (n.last) push({ ...base(), F: n.last }, 200); n.sess.refresh(); });
}
/** Часы хода по времени сервера. Вышло — любой из сидящих просит сервер сходить за молчащего; по очереди, чтобы не звать всем сразу. */
function netTick() {
  const room = NET && NET.sess.room, s = room && room.status === 'playing' && room.state, tm = $('tm'); if (!s || !s.dl || s.ph !== 'play') { tm.hidden = true; return; }
  const left = s.dl - Date.now() - NET.off, t = room.turn, robot = s.bot[t] || s.left[t] || s.away[t]; tm.hidden = robot || !G || G.over; const sec = Math.max(0, Math.ceil(left / 1000)); if (!tm.hidden) { tm.textContent = Math.min(30, sec); tm.classList.toggle('low', sec <= 8 && t === G.me); }
  if (left < -(robot ? 60 : 1100) - NET.sess.seat * 260 && Date.now() - NET.claimed > 1500 && !NET.sess.busy && !document.hidden) { NET.claimed = Date.now(); const n = NET; change('durak_tick').then(r => { if (NET === n) { n.claimed = 0; netApply(r); } }, () => {}); }
}
setInterval(() => { try { netTick(); } catch (e) { console.error(e); } }, 200);

/* ── Стол, пока ждём ── */
function drawRoom(room) {
  const s = room.state, me = NET.sess.seat, host = me === 0, names = room.players; G = null; stopAll(); const sit = names.join('|'); if (scr !== 'room') { clearTable(); show('room'); NET.sit = null; } if (NET.sit !== sit) { NET.sit = sit; players(); }
  $('r-code').textContent = room.id; $('r-rule').textContent = `${s.size} ${plural(s.size, 'место', 'места', 'мест')}, ${s.tr ? 'переводной' : 'подкидной'}`; $('r-note').textContent = host ? 'Назовите код друзьям или позовите тех, кто на сайте' : `Начнёт ${names[0]}`;
  const ul = $('r-seats'); ul.innerHTML = ''; for (let i = 0; i < s.size; i++) { const li = document.createElement('li'), a = document.createElement('span'), t = document.createElement('span'), m = document.createElement('small'), on = i < names.length; a.className = 'av'; a.textContent = on ? names[i].trim().slice(0, 1).toUpperCase() : ''; t.textContent = on ? names[i] : $('s-bots').checked && host ? 'Свободно, сядет компьютер' : 'Свободно'; m.textContent = i === me ? 'вы' : i === 0 ? 'хозяин стола' : ''; if (!on) li.className = 'free'; li.append(a, t, m); ul.append(li); }
  $('r-bots').hidden = !host || names.length >= s.size; $('r-go').hidden = !host; $('r-go').disabled = names.length < 2; $('r-err').textContent = names.length < 2 ? 'Ждём хотя бы одного игрока' : host ? '' : 'Ждём, когда хозяин начнёт'; document.querySelector('.r-side h2').hidden = $('r-list').hidden = !host;
}
let listTimer = null;
function players() {
  clearTimeout(listTimer); const n = NET; if (!n || scr !== 'room') return; if (n.sess.seat !== 0) { listTimer = setTimeout(players, 4000); return; }
  KuCloud.rpc('online_players').then(rows => {
    if (NET !== n || scr !== 'room') return; const box = $('r-list'), sit = n.sess.room.players; box.innerHTML = ''; rows = rows.filter(p => !sit.includes(p.name)); if (!rows.length) { const p = document.createElement('p'); p.textContent = 'Других игроков сейчас нет. Отправьте код другу'; box.append(p); }
    rows.forEach(p => { const d = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button'), was = n.sent[p.id] && Date.now() - n.sent[p.id] < 30000; t.textContent = p.name; b.className = 'ku-btn'; b.textContent = was ? 'Позвали' : 'Позвать'; b.disabled = !!was; b.onclick = () => { b.disabled = true; invite(p).then(ok => { b.textContent = ok ? 'Позвали' : 'Позвать'; b.disabled = ok; }); }; d.append(t, b); box.append(d); });
  }, () => {}).then(() => { if (NET === n) listTimer = setTimeout(players, 12000); });
}
function invite(p) {
  const n = NET; return KuCloud.rpc('invite_send', { p_to: p.id, p_room: n.sess.room.id }).then(r => { n.sent[p.id] = Date.now(); if (NET === n && scr === 'room') $('r-err').textContent = r && r.via === 'telegram' ? `${p.name}: не в сети. Приглашение отправили в Telegram, стол ждёт 10 минут` : `${p.name}: позвали`; return true; },
    e => { if (NET === n) $('r-err').textContent = `${p.name}: ${e.message || e}`; return false; });
}
$('s-bots').checked = settings.bots; $('s-bots').onchange = e => { settings.bots = e.target.checked; saveSettings(); if (NET && scr === 'room') drawRoom(NET.sess.room); };
$('r-go').onclick = () => { const n = NET; $('r-go').disabled = true; change('durak_start', { p_bots: $('s-bots').checked }).then(r => { if (NET === n) netApply(r); }, e => { if (NET === n) { drawRoom(n.sess.room); $('r-err').textContent = e.message || 'Нет связи'; } }); };
$('r-out').onclick = () => toMenu();

/* ── Конец ── */
function netOver() {
  const n = NET, room = n.sess.room, s = G.state, F = V.F; if (!G.over) { G.over = true; const r = s.left[G.me] ? 'loss' : F.fool < 0 ? 'draw' : F.fool === G.me ? 'loss' : 'win'; final(r, F, s.why === 'leave' && r === 'win' ? 'Остальные вышли из-за стола' : ''); if (s.why === 'leave') $('o-st').innerHTML = ''; showXp(n); } again(room);
}
function again(room) {
  if (!G) return gone(); const s = room.state, me = G.me, live = s.names.map((_, i) => i).filter(i => !s.bot[i] && !s.left[i]), others = live.filter(i => i !== me), yes = others.filter(i => s.again && s.again[i]), closed = room.status === 'closed' || !others.length, b = $('btn-again'), mine = !!(s.again && s.again[me]);
  b.textContent = closed ? 'Другой стол' : mine ? 'Ждём остальных…' : 'Ещё партию'; b.disabled = mine && !closed; $('o-n').hidden = !(closed || yes.length); $('o-n').textContent = closed ? 'За столом никого не осталось' : `${yes.map(i => s.names[i]).join(', ')}: ещё партию`;
  if (mine && !closed && yes.length === others.length && !NET.sess.busy) askAgain();                        // последний несогласный вышел — остальные уже ждут
}
/** Сколько опыта дал сервер на самом деле: сравниваем профиль до партии и после. */
function showXp(n) {
  const old = n.xp; if (!old) return;
  KuCloud.rpc('current_profile').then(p => {
    if (NET !== n || !G || !G.over || !p) return; n.xp = p; $('o-xp').textContent = '';
    for (const [k, label] of [['total_xp', 'Опыт'], ['rated_xp', 'Рейтинговый опыт']]) if (p[k] > old[k]) { const d = document.createElement('div'), b = document.createElement('b'), a = document.createElement('span'); a.textContent = label; b.textContent = '+' + (p[k] - old[k]); d.append(a, b); $('o-xp').append(d); }
  }, () => {});
}
function askAgain() { const n = NET; change('durak_again', { p_round: n.round }).then(r => { if (NET === n) netApply(r); }, e => { if (NET === n) { toast(e.message || 'Нет связи', 'bad'); n.sess.refresh(); } }); }
function againNet() { const n = NET, room = n && n.sess.room; if (!room || $('btn-again').textContent === 'Другой стол') { toMenu(); openLobby(); return; } $('btn-again').disabled = true; $('btn-again').textContent = 'Ждём остальных…'; askAgain(); }
async function giveUp() {
  if (!await KuArcade.confirm('Партия засчитается как поражение, за вас доиграет компьютер.', { title: 'Сдаться?', ok: 'Сдаться', cancel: 'Играть дальше', danger: true })) return;
  const n = NET; if (!n || !G || G.over) return; await n.sess.leave(); NET = null; toMenu(); toast('Вы вышли из партии');
}
function gone() { leaveNet(); toMenu(); KuArcade.alert('Стол закрыт: за ним никого не осталось или хозяин его закрыл.', { title: 'Стол закрыт', ok: 'Понятно' }); }
/** Уйти от стола. Начатую партию не бросаем: пока нас нет, ходит компьютер, и в неё можно вернуться из меню. */
function leaveNet() {
  if (!NET) return; const n = NET, r = n.sess.room; NET = null; clearTimeout(listTimer); n.sess.onUpdate = n.sess.onClosed = n.sess.onError = null; $('tm').hidden = true;
  if (r && r.status === 'playing') { n.sess.stopPolling(); n.sess._unlisten(); } else n.sess.leave();
}
function findNet() { const b = $('btn-resume-net'); b.hidden = true; if (!KuNet.isLoggedIn()) return Promise.resolve(null); return KuCloud.rpc('durak_state', {}).then(room => { if (!NET && scr === 'menu') { b.hidden = !room; relayout(); } return room; }, () => null); }
async function resumeNet() { const room = await findNet(); if (!room) { toast('Эта партия уже закончилась'); return; } const sess = KuNet.session('durak'); sess._apply(room); startNet(sess); }
addEventListener('pagehide', () => { const r = NET && NET.sess.room; if (r && r.status !== 'playing') NET.sess.leaveBeacon(); });
