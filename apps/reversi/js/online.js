'use strict';
/* ═══ Сеть (KuNet) ═══
 * Формат состояния — как в прежней версии: { board: [n·n], turn: 1|2 }, ход { i }, seat 0 — чёрные.
 * Сервер не проверяет правила, поэтому позиция соперника проверяется: доска нужного размера, ходы
 * восстанавливаются по разнице с последней подтверждённой позицией (опрос мог пропустить ход при пасе). */
function openLobby() {
  if (!window.KuNet) { toast('Сетевой модуль не загрузился', 'bad'); return; }
  const n = settings.n;
  KuNet.openLobby({
    game: NET_IDS[n], title: `РЕВЕРСИ ${n}×${n} · ПО СЕТИ`,
    initialState: () => ({ board: E.initialBoard(n), turn: 1 }),
    meta: { label: `${n}×${n}` },
    onStart: sess => startNet(sess)
  });
}
function startNet(sess) {
  const room = sess && sess.room;
  const n = sizeOfGame(room && room.game);
  if (!n) { toast('Это комната другой игры', 'bad'); try { sess.leave(); } catch (e) {} return; }
  AI.cancel(); clearTimeout(aiTimer); clearTimeout(endTimer);
  leaveNet();
  closeAll();
  net = sess;
  G = newG('net', n, { my: sess.seat === 1 ? 2 : 1 });
  G.round = room.round; G.conf = { board: E.initialBoard(n), turn: 1 }; G.confLen = 0;
  view.build(n); applyBoardClasses(); view.paint(G.board, null);
  sess.onUpdate = rm => netApply(rm);
  sess.onClosed = rm => onNetClosed(rm);
  sess.onError = () => { if (Date.now() - errAt > 8000) { errAt = Date.now(); toast('Нет связи с сервером…', 'bad'); } };
  showScreen('game');
  netApply(room);
  sess.startPolling();
  toast(G.my === 1 ? 'Вы играете чёрными — ваш ход первый' : 'Вы играете белыми — первым ходит соперник', 'good');
}
function netBroken(msg) {
  if (!G || G.mode !== 'net') return;
  G.broken = true; G.over = true;
  sfx.lose();
  updateAll();
  $('end-title').textContent = 'ПАРТИЯ ПРЕРВАНА'; $('end-title').className = 'lose';
  $('end-sub').textContent = msg;
  $('end-score').innerHTML = ''; $('end-note').textContent = ''; $('end-stats').innerHTML = '';
  $('btn-again').hidden = true; $('btn-swap').hidden = true; $('btn-review').hidden = !G.moves.length;
  closeAll(); openOv('ov-end');
  const s = net; net = null;
  if (s) { s.onUpdate = s.onClosed = s.onError = null; try { s.leave(); } catch (e) {} }
}
function netApply(room) {
  if (!G || G.mode !== 'net' || !net || !room) return;
  if (room.status === 'closed') { onNetClosed(room); return; }
  const st = room.state;
  if (!st || typeof st !== 'object') return;
  if (room.round !== G.round) {
    // соперник начал новую партию в комнате
    G.round = room.round; G.moves = []; G.base = null; G.over = false; G.recorded = false; G.t0 = Date.now();
    G.conf = { board: E.initialBoard(G.n), turn: 1 }; G.confLen = 0; G.sending = false;
    clearTimeout(endTimer); closeAll();
    view.reset();
    toast('Новая партия!', 'good');
  }
  if (!E.validBoard(st.board, G.n) || (st.turn !== 1 && st.turn !== 2)) {
    netBroken(st.board && Array.isArray(st.board) && st.board.length !== G.n * G.n
      ? `Соперник играет на другом поле — вероятно, у него старая версия игры (только 8×8). Партия прервана.`
      : 'Соперник прислал повреждённую позицию. Партия прервана.');
    return;
  }
  const tgt = st.board.slice();
  const confB = G.conf.board;
  let anim = null;
  const same = tgt.every((v, i) => v === confB[i]);
  G.moves.length = G.confLen;                       // неподтверждённый свой ход отбрасываем — сервер главнее
  if (!same) {
    const seq = E.diffMoves(G.n, confB, G.conf.turn, tgt, 8);
    if (seq) {
      // анимируем последний ход (если доска на экране отличается)
      const prev = seq.length > 1 ? E.replay(G.n, seq.slice(0, -1), { board: confB, turn: G.conf.turn }) : null;
      const before = prev ? prev.board : confB, by = prev ? prev.turn : G.conf.turn;
      const last = seq[seq.length - 1];
      const r = E.play(before, G.n, last, by);
      if (r) anim = { at: last, lines: r.lines, by };
      G.moves.push(...seq);
    } else {
      // запись не восстановить (например, соперник пропустил много ходов) — продолжаем с позиции сервера
      G.base = { board: tgt.slice(), turn: st.turn }; G.moves = [];
      toast('Позиция синхронизирована с сервером', 'gold');
    }
  }
  G.confLen = G.moves.length;
  G.conf = { board: tgt.slice(), turn: st.turn };
  G.board = tgt; G.turn = st.turn; G.last = G.moves.length ? G.moves[G.moves.length - 1] : (room.lastMove && room.lastMove.move && Number.isInteger(room.lastMove.move.i) ? room.lastMove.move.i : -1);
  G.sending = false;
  const over = room.status === 'finished' || (!E.hasMove(tgt, G.n, 1) && !E.hasMove(tgt, G.n, 2));
  G.over = over;
  G.legal = over ? [] : E.legalMoves(tgt, G.n, G.turn);
  const shownSame = tgt.every((v, i) => v === view.shown[i]);
  if (!shownSame) {
    // анимация хода — только если на экране отличаются ровно клетки этого хода
    let ok = !!anim;
    if (ok) { const cells = new Set([anim.at]); anim.lines.forEach(L => L.forEach(j => cells.add(j))); ok = view.shown.every((v, i) => cells.has(i) || v === tgt[i]); }
    const dur = view.paint(tgt, ok ? anim : null);
    animUntil = nowMs() + dur;
    if (anim) { sfx.put(); vib(10); }
  }
  // соперник сходил, а очередь снова у него — у нас нет ходов (пас)
  const lm = room.lastMove;
  if (!over && room.status === 'playing' && lm && lm.by !== G.my - 1 && G.turn !== G.my && room.ver !== G.noticeVer) {
    G.noticeVer = room.ver; announcePass(G.my);
  }
  updateAll();
  if (over && !G.recorded) { recordResult(); scheduleEnd(); }
}
function netMove(i) {
  if (!canAct()) return;
  const by = G.my, r = E.play(G.board, G.n, i, by);
  if (!r) return;
  const a = E.after(r.board, G.n, by);
  // как в прежней версии: после последнего хода очередь остаётся у сходившего
  const turn = a.over ? by : a.turn, finished = a.over;
  G.moves.push(i); G.board = r.board; G.turn = turn; G.last = i; G.sending = true; G.sel = -1;
  G.legal = [];
  const dur = view.paint(G.board, { at: i, lines: r.lines });
  animUntil = nowMs() + dur;
  sfx.put(); sfx.flips(r.flipped, animK()); vib(10);
  if (a.pass && !finished) announcePass(3 - by);
  updateAll();
  const gid = G.id, round = G.round, s = net;
  s.move({ board: r.board.slice(), turn }, turn - 1, { i }, finished)
    .then(() => {
      if (!G || G.id !== gid || G.round !== round || net !== s) return;
      G.sending = false;
      G.confLen = G.moves.length; G.conf = { board: r.board.slice(), turn };
      G.legal = E.legalMoves(G.board, G.n, G.turn);
      if (finished) { G.over = true; G.legal = []; recordResult(); scheduleEnd(); }
      updateAll();
    })
    .catch(e => {
      if (!G || G.id !== gid || net !== s) return;
      G.sending = false;
      const msg = (e && e.message) || String(e);
      if (/устарело/.test(msg)) { toast('Синхронизация…'); updateAll(); return; }     // состояние сервера уже применено
      toast('Ход не отправлен: ' + msg, 'bad');
      // откат к подтверждённой позиции — ход можно повторить
      G.moves.length = G.confLen; G.board = G.conf.board.slice(); G.turn = G.conf.turn;
      G.last = G.moves.length ? G.moves[G.moves.length - 1] : -1;
      G.legal = E.legalMoves(G.board, G.n, G.turn);
      view.paint(G.board, null);
      updateAll();
    });
}
function netReset() {
  if (!net || !G || G.mode !== 'net') return;
  if (G.oppLeft) { toMenu(); return; }
  $('g-sub').textContent = 'НОВАЯ ПАРТИЯ…';
  const s = net;
  s.reset({ board: E.initialBoard(G.n), turn: 1 }, 0, G.round).then(room => { if (net === s) netApply(room); })
    .catch(e => { if (net === s) toast('Не удалось начать: ' + ((e && e.message) || e), 'bad'); });
  closeAll();
}
function onNetClosed() {
  if (!G || G.mode !== 'net') return;
  const wasOver = G.over;
  G.oppLeft = true;
  const s = net; net = null;
  if (s) { s.onUpdate = s.onClosed = s.onError = null; s.stopPolling(); }
  clearTimeout(endTimer);
  updateAll();
  if (wasOver && G.recorded) { toast('Соперник вышел из комнаты', 'bad'); $('btn-again').hidden = true; $('btn-restart').hidden = true; return; }
  G.over = true;
  closeAll();
  const c = E.counts(G.board);
  $('end-title').textContent = 'СОПЕРНИК ВЫШЕЛ'; $('end-title').className = '';
  $('end-sub').textContent = 'Партия прервана и не засчитана';
  $('end-score').innerHTML = `<i class="dot b"></i>${c.b} : ${c.w}<i class="dot w"></i>`;
  $('end-note').textContent = ''; $('end-stats').innerHTML = '';
  $('btn-again').hidden = true; $('btn-swap').hidden = true; $('btn-review').hidden = !G.moves.length;
  openOv('ov-end');
  sfx.lose();
}
function leaveNet() {
  const s = net;
  net = null;
  if (s) { s.onUpdate = s.onClosed = s.onError = null; try { s.leave(); } catch (e) {} }
}
window.addEventListener('pagehide', () => { if (net) { try { net.leaveBeacon(); } catch (e) {} } if (G && G.mode !== 'net') saveGame(); });
