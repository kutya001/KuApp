'use strict';
/* Шахматы по сети, без экрана. Партию ведёт сервер (supabase/migrations/*_chess.sql): проверяет ходы, держит часы, объявляет мат и ничьи.
 * Комната, код, приглашения, канал и опрос — общие (shared/js/kunet.js); здесь — партия для экрана.
 *   ChessNet.lobby({ meta, onStart, onClose }), entry({ open, onStart }) — общее окно «Игра по сети» и вход по приглашению; либо самому create / quick / join / resume.
 *   ChessNet.move(ход), resign(), draw(да), takeback(да), rematch(), claim(), leave(); mine(), rating().
 *   ChessNet.on(событие, fn) → отписка. События: state (вид партии), clock ({ w, b, run }), end (итог), peer ({ type }), error ({ message, type }). Последний вид — ChessNet.state. */
const ChessNet = (() => {
  const C = makeChess(), subs = {}, on = (e, f) => { (subs[e] = subs[e] || new Set()).add(f); return () => subs[e].delete(f); }, emit = (e, x) => { for (const f of [...subs[e] || []]) try { f(x); } catch (err) { console.error(err); } };
  let N = null, view = null;      // N: { sess, ver, round, S — позиция, ms — ходы числами, us — они же записью, off — на сколько часы сервера впереди, send — ход в пути, ended, claimed, dead }
  const say = (message, type) => emit('error', { message: message || 'Нет связи', type: type || 'net' }), net = e => !e || !e.code && !e.hint && /fetch|network|связ|timeout|load failed/i.test(e.message || '');
  /** Сдвиг часов: сообщение всегда приходит с опозданием, поэтому верен самый большой из увиденных. Резкий скачок — переставили часы устройства. */
  const sync = room => { if (!room.now) return; const v = room.now - Date.now(); if (N.off === null || v > N.off || v < N.off - 10000) N.off = v; }, now = () => Date.now() + (N && N.off || 0);
  const rpc = (fn, args) => KuCloud.rpc(fn, { p_id: N.sess.room.id, p_token: N.sess.token, p_round: N.round, ...args });

  function begin(sess) {
    if (!sess.room || sess.room.game !== 'chess') { sess.leave(); throw new Error('Это комната другой игры'); } if (N && N.sess !== sess) leave();
    N = { sess, ver: -1, round: -1, S: null, ms: [], us: [], off: null, send: null, ended: 0, claimed: 0, dead: false, was: null }; sess.onUpdate = sess.onClosed = take; sess.onError = e => { if (N && N.sess === sess) say(e && e.message, 'net'); };
    take(sess.room); if (N && N.sess === sess) sess.startPolling(); return view;
  }
  /** Собрать позицию по списку ходов: общее начало не трогаем. Ход, которого нет в правилах, — партия остановлена. */
  function replay(us) {
    let k = 0; while (k < us.length && k < N.us.length && us[k] === N.us[k]) k++; while (N.us.length > k) { C.undo(N.S); N.us.pop(); N.ms.pop(); }
    for (; k < us.length; k++) { const m = C.byUci(N.S, us[k]); if (!m) { N.dead = true; say(`Ход ${us[k]} не по правилам. Обновите страницу`, 'rules'); return false; } C.make(N.S, m); N.us.push(us[k]); N.ms.push(m); } return true;
  }
  /** Пришла комната: ответом, по каналу или опросом. */
  function take(room) {
    if (!N || !N.sess.room || room.id !== N.sess.room.id || !room.state) return; sync(room); if (room.ver < N.ver || N.dead) return; const old = N.was, s = room.state, me = N.sess.seat, fresh = room.ver !== N.ver; N.ver = room.ver;
    if (s.ph === 'wait') { N.was = { room, s }; return room.status === 'closed' ? gone('closed') : show(room, s); }
    if (N.round !== room.round) { N.round = room.round; N.S = C.load(); N.us = []; N.ms = []; N.send = null; N.claimed = 0; }
    if (N.send && s.ph === 'play' && s.moves.length === N.send.ply && old && old.room.round === room.round) { if (s.draw === old.s.draw && s.back === old.s.back) { N.was = { room, s }; return; } }      // мой ход ещё в пути: доску назад не дёргаем
    else N.send = null; if (!N.send && !replay(s.moves)) return; N.was = { room, s };
    if (fresh) { const o = old && old.s, foe = 1 - me, same = old && old.room.round === room.round; if (o && o.ph === 'wait' || same === false) emit('peer', { type: o && o.ph === 'wait' ? 'join' : 'start' });
      if (same && o.ph !== 'wait') { const play = s.ph === 'play'; for (const [k, type] of [['draw', 'draw'], ['back', 'back']]) { if (o[k] === s[k]) continue; if (s[k] === foe) emit('peer', { type }); else if (o[k] === me && s[k] === null && play) emit('peer', { type: s.moves.length < o.moves.length ? 'backed' : 'no' + type }); }
        if (s.left[foe] && !o.left[foe]) emit('peer', { type: 'leave' }); else if (room.status === 'closed' && old.room.status !== 'closed' && room.leftBy === foe && !s.left[foe]) emit('peer', { type: 'leave' }); if (s.again[foe] && !o.again[foe]) emit('peer', { type: 'again' }); } }
    show(room, s); if (s.ph === 'over' && N && N.ended !== room.round) { N.ended = room.round; emit('end', view.end); }
  }
  function gone(type) { const n = N; stop(); view = null; emit('peer', { type, id: n.sess.room && n.sess.room.id }); }
  function show(room, s) {
    const me = N.sess.seat, foe = 1 - me, who = v => v === null || v === undefined ? null : v === me ? 'me' : 'foe', wait = s.ph === 'wait';
    const base = { id: room.id, round: room.round, phase: s.ph, base: s.base, inc: s.inc, label: room.meta && room.meta.label || '', name: room.players[me], foe: room.players[foe] || '' };
    if (wait) view = { ...base, color: s.color }; else {
      const w = me === s.white, over = s.ph === 'over', closed = room.status === 'closed', elo = [s.elo[me], s.elo[foe]], gain = s.gain ? [s.gain[me], s.gain[foe]] : null;
      view = { ...base, me: w ? 1 : -1, S: N.S, fen: C.save(N.S), moves: N.ms.slice(), last: N.ms.length ? N.ms[N.ms.length - 1] : 0, by: N.ms.length ? (N.ms.length % 2 ? 1 : -1) : 0, turn: N.S.s, mine: !over && !N.send && N.S.s === (w ? 1 : -1), pending: !!N.send,
        draw: who(s.draw), back: who(s.back), canDraw: !over && s.moves.length > 1 && s.draw !== me && (s.draw === foe || s.moves.length >= s.dply[me] + 5), canBack: !over && s.base === 0 && s.back !== me && s.moves.length >= (room.turn === me ? 2 : 1),
        elo: { me: elo[0], foe: elo[1] }, again: { me: s.again[me], foe: s.again[foe] }, left: s.left[foe] || closed, end: over ? { win: s.win === null ? 'abort' : s.win === -1 ? 'draw' : s.win === me ? 'win' : 'loss', why: s.why, res: s.win === null ? '*' : s.win === -1 ? '1/2-1/2' : s.win === s.white ? '1-0' : '0-1', elo: gain ? elo[0] + gain[0] : elo[0], gain: gain ? gain[0] : 0, foeElo: gain ? elo[1] + gain[1] : elo[1] } : null };
    }
    emit('state', view); tick(true);
  }
  /** Часы: остаток обоих в мс, run — чьи идут (1, −1 или 0). На первые ходы даётся минута (first), часы ещё стоят. Без часов w и b — null, до какого времени ждём хода — dl. */
  function clock() {
    if (!N || !N.was || N.was.s.ph === 'wait') return null; const s = N.was.s, n = s.moves.length, over = s.ph === 'over', run = over ? 0 : n % 2 ? -1 : 1, left = over ? 0 : Math.max(0, s.dl - now()), c = { w: s.base ? s.clk[0] : null, b: s.base ? s.clk[1] : null, run, first: !over && s.base > 0 && n < 2 ? left : null, left: over ? null : left, dl: s.dl };
    if (s.base && !over && n > 1) c[run > 0 ? 'w' : 'b'] = N.send ? Math.max(0, s.dl - N.send.at) : left; return c;
  }
  function tick(force) {
    const c = clock(); if (!c) return; if (force || c.run) emit('clock', c);
    if (c.run && !N.send && c.left <= 0 && now() > N.was.s.dl + (N.was.room.turn === N.sess.seat ? 900 : 150) && Date.now() - N.claimed > 2500 && !N.sess.busy) { N.claimed = Date.now(); act('claim', true); }
  }
  let timer = null; const run = () => { if (!timer) timer = setInterval(() => { if (N && N.was) tick(); }, 200); }, stop = () => { clearInterval(timer); timer = null; if (N) { N.sess.onUpdate = N.sess.onClosed = N.sess.onError = null; N.sess.stopPolling(); N.sess._unlisten(); } N = null; };

  const change = p => { const n = N; return n.sess._change(p.then(room => { if (N === n) { n.sess._apply(room); take(room); } return room; })); };
  function act(p_act, quiet) { const n = N; if (!n || !n.was || n.was.s.ph === 'wait') return Promise.resolve(false); return change(rpc('chess_act', { p_act })).then(() => true, e => { if (N === n && !quiet) say(e.message, net(e) ? 'net' : 'refused'); return false; }); }
  /** Мой ход: число или запись e2e4. На доске он сразу, сервер подтверждает следом; ответ потерялся — повторяем тот же ход, второй раз он не сделается. */
  function move(m) {
    const n = N; if (!n || !view || view.phase !== 'play' || !view.mine) return Promise.resolve(false); const u = typeof m === 'string' ? m : C.uci(m), x = C.byUci(n.S, u); if (!x) return Promise.resolve(false);
    const ply = n.us.length, send = n.send = { ply, at: now() }; C.make(n.S, x); n.us.push(u); n.ms.push(x); show(n.was.room, n.was.s);
    const call = () => rpc('chess_move', { p_ply: ply, p_move: u }), back = () => { if (N !== n || n.send !== send) return false; n.send = null; replay(n.was.s.moves); show(n.was.room, n.was.s); return true; }, again = (k, e) => { if (N !== n || !net(e) || !k) throw e; return new Promise(r => setTimeout(r, 1200)).then(() => call().catch(e2 => again(k - 1, e2))); };
    return change(call().catch(e => again(4, e))).then(room => { if (N === n && n.send === send) back(); if (N !== n) return false; if (room.late) say('Время вышло', 'late'); else if (room.stale) say('Партия уже изменилась', 'stale'); return !room.late && !room.stale; }, e => { if (N === n) { back(); say(e.message, net(e) ? 'net' : 'refused'); n.sess.refresh(); } return false; });
  }

  const meta = o => { o = o || {}; return { color: o.color === 'w' || o.color === 'b' ? o.color : 'r', base: +o.base || 0, inc: +o.inc || 0 }; }, start = sess => { const v = begin(sess); run(); return v; }, session = () => KuNet.session('chess');
  /** Отойти. Начатая партия остаётся: в неё можно вернуться (mine, resume), сдача — отдельно. Ожидание и конец — комната закрывается. */
  function leave() { const n = N; if (!n) return Promise.resolve(); const r = n.sess.room, live = r && r.status === 'playing'; stop(); view = null; return live ? Promise.resolve() : n.sess.leave(); }
  function resume(id) { return KuNet.call('roomBack', { id }).then(room => { if (!room || room.game !== 'chess') throw new Error('Эта партия уже закончилась'); const s = session(); s._apply(room); return start(s); }); }
  addEventListener('pagehide', () => { const r = N && N.sess.room; if (r && r.status !== 'playing') N.sess.leaveBeacon(); });
  return {
    on, meta, start, resume, move, leave, clock, get state() { return view; },
    create(o) { const s = session(); return s.create({}, meta(o), !o || o.open !== false).then(() => start(s)); }, join(id) { const s = session(); return s.join(id).then(() => start(s)); },
    quick(o) { const s = session(); return s.quick().then(r => r || s.quick({}, meta(o))).then(() => start(s)); },
    lobby(o) { return KuNet.openLobby({ game: 'chess', title: 'ШАХМАТЫ', initialState: () => ({}), meta: () => meta(typeof o.meta === 'function' ? o.meta() : o.meta), onStart: s => { const v = start(s); if (o.onStart) o.onStart(v); }, onClose: o.onClose || (() => {}) }); },
    entry(o) { KuNet.entry({ open: o.open, start: s => { const v = start(s); if (o.onStart) o.onStart(v); } }); },
    resign: () => act('resign'), draw: yes => act(yes === false ? 'nodraw' : 'draw'), takeback: yes => act(yes === false ? 'noback' : 'back'), rematch: () => act('again'), claim: () => act('claim'),
    invite: to => KuCloud.rpc('invite_send', { p_to: to, p_room: N.sess.room.id }), mine: () => KuCloud.rpc('chess_mine'), rating: () => KuCloud.rpc('chess_rating')
  };
})();
