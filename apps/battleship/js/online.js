'use strict';
/* Игра по сети. Партию ведёт сервер (supabase/migrations/*_battleship.sql): он хранит расстановки, проверяет выстрелы и время, считает итог.
 * Комната, лобби и доставка ходов — общие, KuNet. Чужой флот сюда не приходит: известны отметки и уже потопленные корабли.
 * NET: { sess, seat, round, ver, fleet — мой флот, m — отметки прошлого показа, off — на сколько часы сервера впереди моих }. */
let NET = null;
const roomRpc = (fn, args) => KuCloud.rpc(fn, { p_id: NET.sess.room.id, p_token: NET.sess.token, ...args });
/** Запрос, меняющий комнату: пока он идёт, KuNet придерживает то, что пришло по каналу. */
const change = (fn, args) => { const n = NET; return n.sess._change(roomRpc(fn, args).then(room => { if (NET === n) n.sess._apply(room); return room; })); };
const foeName = () => String(NET.sess.opponentName() || 'Соперник').slice(0, 32);

function openLobby() { KuNet.openLobby({ game: 'battleship', title: 'МОРСКОЙ БОЙ', initialState: () => ({}), onStart: startNet, onClose: () => {} }); }
function startNet(sess) {
  if (!sess.room || sess.room.game !== 'battleship') { sess.leave(); toast('Это комната другой игры', 'bad'); return; }
  leaveNet(); stopAll(); PL = G = null; $('btn-resume-net').hidden = true; const n = NET = { sess, seat: sess.seat, round: 0, ver: 0, fleet: null, m: null, off: 0, sent: false, claimed: 0, xp: null };
  KuCloud.rpc('current_profile').then(p => { n.xp = p; }, () => {});
  sess.onUpdate = sess.onClosed = room => netApply(room);
  sess.onError = () => { if (NET === n && G && !G.over) say('Нет связи', 'Ждём, когда она вернётся'); };
  netApply(sess.room); if (NET === n) sess.startPolling();
}
/** Пришла комната: из ответа, по каналу или опросом. */
function netApply(room) {
  if (!NET || !NET.sess.room || room.id !== NET.sess.room.id || room.ver < NET.ver) return;
  const s = room.state, me = NET.seat; NET.ver = room.ver; NET.off = room.now - Date.now();
  if (room.round !== NET.round) { NET.round = room.round; NET.fleet = NET.m = null; NET.sent = false; PL = G = null; }
  if (room.fleet) NET.fleet = room.fleet;
  if (room.status === 'closed' && s.ph !== 'over') return gone();
  if (s.ph === 'place') {
    if (s.ready[me]) waitFor(`${foeName()} ещё расставляет корабли`, 'Бой начнётся, как только соперник будет готов');
    else if (!PL && !NET.sent) { startPlace('net', foeName()); netTick(); }
    return;
  }
  if (!NET.fleet && s.fleets) NET.fleet = s.fleets[me];
  if (!NET.fleet) { const n = NET; roomRpc('battle_state').then(r => { if (NET === n && r.fleet) { n.fleet = r.fleet; netApply(n.sess.room); } }, () => {}); return; }       // время вышло: флот расставил сервер
  showNet(room, s, me);
}
function showNet(room, s, me) {
  const was = NET.m, now = [s.m[me], s.m[1 - me]], old = G, lm = room.lastMove, mv = lm && lm.move; NET.m = now;
  const p = [restoreSide(NET.fleet, now[0], 'Вы'), restoreSide(s.fleets ? s.fleets[1 - me] : s.sunk[1 - me], now[1], foeName())];
  p[0].shots = s.shots[me]; p[0].good = s.good[me];
  if (!old) { G = { mode: 'net', p, view: 0, turn: 0, busy: false, over: false, sec: 0, lvl: '' }; PL = null; cur = null; dcv.style.display = 'none'; names(); show('battle'); }
  else { p.forEach((b, i) => { b.fx = old.p[i].fx; b.last = old.p[i].last; }); G.p = p; }
  G.turn = room.turn === me ? 0 : 1; G.busy = false;
  // соперник мог выстрелить несколько раз подряд — показать все
  if (was) now.forEach((m, i) => { for (let k = 0; k < 100; k++) if (was[i][k] !== m[k] && (m[k] === '1' || m[k] === '2')) { const x = k % 10, y = k / 10 | 0, ship = Sea.at(p[i].ships, x, y); boom(p[i], m[k] === '1' ? 'miss' : ship && Sea.sunk(ship) ? 'sunk' : 'hit', x, y); } });
  const mine = lm && lm.by === me;
  if (mv && 'x' in mv) p[mine ? 1 : 0].last = [mv.x, mv.y];
  if (s.ph === 'over') return netOver(room, s);
  fleets();
  if (!mv) say(G.turn ? 'Ходит соперник' : 'Ваш ход', G.turn ? foeName() : 'Нажмите на клетку соперника', G.turn ? '' : 'me');
  else if (mv.skip) { const k = s.skip[lm.by]; if (mine) say('Время вышло', `Ходит ${foeName()}. Пропуск ${k} из 3`); else say('Ваш ход', `${foeName()} не успевает: пропуск ${k} из 3`, 'me'); }
  else { const ship = Sea.at(p[mine ? 1 : 0].ships, mv.x, mv.y); tell(mine, mv.r, mv.x, mv.y, ship && ship.l, foeName()); }
}
function shootNet(x, y) {
  const n = NET, ver = n.sess.room.ver, t = Date.now(), wait = shell(foeB(), x, y); G.busy = true;
  change('battle_shoot', { p_ver: ver, p_x: x, p_y: y }).then(room => setTimeout(() => { if (NET === n) netApply(room); }, Math.max(0, wait - (Date.now() - t))),
    e => { if (NET !== n || !G || G.over) return; G.busy = false; say('Выстрел не дошёл', e.message || 'Попробуйте ещё раз'); n.sess.refresh(); });
}
function sendFleet(ships) {
  const n = NET; if (!n || n.sent) return; n.sent = true; const f = ships.map(s => ({ x: s.x, y: s.y, l: s.l, v: s.v })); waitFor('Отправляем расстановку', 'Секунду');
  change('battle_place', { p_round: n.round, p_fleet: f }).then(room => { if (NET === n) netApply(room); },
    e => { if (NET !== n || G) return; n.sent = false; if (PL) show('place'); toast(e.message || 'Нет связи', 'bad'); });
}
/** Часы: сколько осталось по времени сервера. Вышло — просит сервер проверить; просить может любой из двоих. */
function netTick() {
  const s = NET && NET.sess.room && NET.sess.room.status === 'playing' && NET.sess.room.state, tm = $('tm');
  if (!s || !s.dl) { tm.hidden = true; return; }
  const left = (s.dl - Date.now() - NET.off) / 1000, sec = Math.max(0, Math.ceil(left));
  if (s.ph === 'place' && PL && !NET.sent) {
    PL.left = sec; placeText();
    if (left <= 1) { if (PL.dock.length) { randomPlace(); toast('Время вышло: корабли расставлены случайно'); } sendFleet(PL.ships); }
  }
  tm.hidden = s.ph !== 'play' || !G || G.over; if (!tm.hidden) { tm.textContent = fmtT(Math.min(30, sec)); tm.classList.toggle('low', sec <= 8); }
  if (left < -1.2 && Date.now() - NET.claimed > 3000 && !NET.sess.busy) { NET.claimed = Date.now(); const n = NET; change('battle_claim').then(room => { if (NET === n) netApply(room); }, () => {}); }
}
setInterval(() => { try { netTick(); } catch (e) { console.error(e); } }, 300);

function netOver(room, s) {
  const win = s.win === NET.seat, n = NET, first = !G.over, name = foeName();
  if (first) {
    finish(win ? 0 : 1, { leave: win ? `${name} вышел из боя` : 'Вы вышли из боя', skip: win ? `${name}: три пропуска хода подряд` : 'Три пропуска хода подряд' }[s.why] || (win ? `Весь флот потоплен. Соперник: ${name}` : `${name}: ваш флот потоплен`));
    showXp(n);
  }
  const foe = s.again[1 - n.seat], me = s.again[n.seat], closed = room.status === 'closed'; $('o-n').hidden = !(closed && s.why !== 'leave' || foe);
  $('o-n').textContent = closed ? `${name} больше не играет` : `${name} хочет ещё партию`; againButton(closed ? 'Другой соперник' : me ? 'Ждём соперника…' : '', me && !closed);
}
/** Сколько опыта дал сервер на самом деле: сравниваем профиль до боя и после. */
function showXp(n) {
  const old = n.xp; if (!old) return;
  KuCloud.rpc('current_profile').then(p => {
    if (NET !== n || !G || !G.over || !p) return; n.xp = p; $('o-xp').textContent = '';
    for (const [k, label, cls] of [['total_xp', 'Опыт', ''], ['rated_xp', 'Рейтинговый опыт', 'rt']]) { const d = document.createElement('div'), b = document.createElement('b'), a = document.createElement('span'); d.className = cls; a.textContent = label; b.textContent = '+' + Math.max(0, p[k] - old[k]); d.append(a, b); $('o-xp').append(d); }
  }, () => {});
}
function againNet() {
  const n = NET, room = n && n.sess.room; if (!room || room.status === 'closed') { toMenu(); openLobby(); return; }
  againButton('Ждём соперника…', true);
  change('battle_again', { p_round: n.round }).then(r => { if (NET === n) netApply(r); }, e => { if (NET === n) { againButton(); toast(e.message || 'Нет связи', 'bad'); n.sess.refresh(); } });
}
async function giveUp() {
  if (!await KuArcade.confirm('Партия засчитается как поражение.', { title: 'Сдаться?', ok: 'Сдаться', cancel: 'Играть дальше', danger: true })) return;
  const n = NET; if (!n || !G || G.over) return; closeOv('ov-pause'); n.sess.onUpdate = n.sess.onClosed = null; finish(1, 'Вы сдались'); againButton('Другой соперник'); await n.sess.leave(); showXp(n);
}
function gone() { const name = foeName(); leaveNet(); toMenu(); KuArcade.alert(`${name} вышел до начала боя. Партия не засчитана.`, { title: 'Соперник вышел', ok: 'Понятно' }); }
/** Уйти из комнаты. Начатый бой не бросаем: он продолжается на сервере, и в него можно вернуться из меню. */
function leaveNet() {
  if (!NET) return; const n = NET, s = n.sess.room && n.sess.room.state; NET = null; n.sess.onUpdate = n.sess.onClosed = n.sess.onError = null; $('tm').hidden = true;
  if (s && s.ph === 'play' && n.sess.room.status === 'playing') { n.sess.stopPolling(); n.sess._unlisten(); } else n.sess.leave();
}
/** Есть ли незаконченный бой: после обрыва связи, закрытой вкладки или выхода в меню. */
function findNet() {
  const b = $('btn-resume-net'); b.hidden = true; if (!KuNet.isLoggedIn()) return Promise.resolve(null);
  return KuCloud.rpc('battle_state', {}).then(room => { if (!NET && scr === 'menu') b.hidden = !room; return room; }, () => null);
}
async function resumeNet() {
  const room = await findNet(); if (!room) { toast('Эта партия уже закончилась'); return; }
  const sess = KuNet.session('battleship'); sess._apply(room); startNet(sess);
}
addEventListener('pagehide', () => { const r = NET && NET.sess.room; if (r && r.state.ph !== 'play') NET.sess.leaveBeacon(); });
