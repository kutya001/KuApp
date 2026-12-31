'use strict';
/* ═══ Сеть (KuNet) ═══
 * 3×3 — идентификатор 'tictac' и прежний формат {board, current}: в одной комнате может оказаться старая версия игры
 * (✕ — у создателя комнаты). Остальные варианты — свои идентификаторы (tictac_4, tictac_5, tictac_g15, tictac_u) и
 * формат v2 с местом ✕ — стороны меняются каждую партию; старые клиенты такие комнаты не видят. */
function openNetLobby() {
  AudioSys.init();
  const v = settings.v;
  KuNet.openLobby({
    game: TT.NET_IDS[v],
    title: v === 'c3' ? 'КРЕСТИКИ-НОЛИКИ · ПО СЕТИ' : (v === 'u9' ? 'УЛЬТИМАТИВНЫЕ' : v === 'g15' ? 'ГОМОКУ 15×15' : VAR_NAMES[v]) + ' · ПО СЕТИ',
    initialState: () => TT.netInitial(v, 0),
    meta: v === 'c3' ? null : { label: VAR_NAMES[v] },
    onStart: startNet
  });
}
function startNet(sess) {
  const v = TT.netVariant(sess.room && sess.room.game);
  if (!v) { sess.leave(); KuArcade.toast('Это комната другой игры', 'bad'); return; }
  cancelAI(); leaveNet();
  net = { sess, v, seat: sess.seat, xSeat: 0, round: sess.room.round, moves: [], sending: false, idle: 0, oppEver: false, warned: false };
  S.v = v; S.mode = 'net'; S.series = { a: 0, d: 0, b: 0 }; S.round = 1;
  paused = false;
  ['ov-pause', 'ov-end', 'ov-rules', 'ov-settings'].forEach(hideOv);
  resetRoundState();
  S.G = TT.newGame(v); S.aSym = sess.seat === 0 ? X : O;
  board.build(v);
  showScreen('game');
  AudioSys.init();
  sess.onUpdate = room => netApply(room);
  sess.onClosed = () => netClosed();
  sess.onError = () => { if (!S.over && net && !net.sending) setStatus('Нет связи…', 'bad'); };
  updateTitle(); layoutBoard();
  netApply(sess.room);
  sess.startPolling();
}
function netApply(room) {
  if (!net || S.mode !== 'net' || !room) return;
  if (room.status === 'closed') { netClosed(); return; }
  if (room.round !== net.round) {                      // новая партия в комнате (начал соперник или мы)
    net.round = room.round; S.round++;
    resetRoundState();
    net.moves = []; S.G = TT.newGame(net.v);
    updateTitle();
  }
  const d = TT.netDecode(net.v, room.state);
  if (!d) { setStatus('Неизвестный формат партии — обновите игру', 'bad'); return; }
  const prev = S.G, G = d.G;
  net.xSeat = d.xSeat;
  S.aSym = net.xSeat === net.seat ? X : O;
  // новые знаки: порядок ходов (история), подсветка последнего хода, звук
  const added = [];
  let broken = false;
  for (let i = 0; i < G.n; i++) {
    if (G.cells[i] === prev.cells[i]) continue;
    if (!prev.cells[i]) added.push(i); else broken = true;
  }
  // пришло сразу два знака (ответ на мой ход потерялся, соперник уже ответил): первым был знак того, чья очередь
  added.sort((i, j) => (G.cells[j] === prev.turn) - (G.cells[i] === prev.turn));
  if (broken) { net.moves = []; for (let i = 0; i < G.n; i++) if (G.cells[i]) net.moves.push(i); }
  else added.forEach(i => net.moves.push(i));
  if (G.last < 0) G.last = added.length === 1 ? added[0] : (prev.last >= 0 && G.cells[prev.last] === prev.cells[prev.last] ? prev.last : -1);
  G.moves = net.moves.slice();
  const oppMoved = added.some(i => G.cells[i] !== S.aSym);
  S.G = G;
  if (oppMoved) { net.oppEver = true; sfx.place(3 - S.aSym); vib(10); clearPend(); }
  renderBoard(oppMoved);
  updateTitle();
  if (oppMoved && net.v === 'g15' && G.last >= 0) ensureVisible(G.last);
  if (G.over) { if (!S.over) finish(); return; }
  setTurnStatus();
  netIdleWatch(room);
}
// Подсказка, если в новом варианте соперник долго не ходит: возможно, у него старая версия игры
function netIdleWatch(room) {
  clearTimeout(net.idle);
  if (net.v === 'c3' || net.oppEver || net.warned || room.status !== 'playing' || room.turn === net.seat) return;
  const sess = net.sess;
  net.idle = setTimeout(() => {
    if (!net || net.sess !== sess || net.oppEver || S.over) return;
    net.warned = true;
    KuArcade.toast('Соперник не отвечает. Если у него старая версия игры — пусть обновит страницу', 'bad', 6000);
  }, window.__ttIdleMs || NET_IDLE_MS);
}
function netCell(i, ev) {
  const sess = net && net.sess, room = sess && sess.room;
  if (!room || room.status !== 'playing' || sess.busy || net.sending || room.turn !== net.seat || S.G.turn !== S.aSym || S.over) return;
  if (!TT.isLegal(S.G, i)) { if (!S.G.cells[i]) badMove(); return; }
  if (needConfirm(ev) && S.pend !== i) { setPend(i); return; }
  clearPend();
  const H = TT.clone(S.G);
  TT.play(H, i);
  net.moves.push(i); H.moves = net.moves.slice();
  S.G = H;
  sfx.place(H.cells[i]); vib(8);
  // как прежняя версия: после последнего хода очередь остаётся у ходившего
  const next = H.over ? net.seat : (H.turn === X ? net.xSeat : 1 - net.xSeat);
  net.sending = true;
  renderBoard(true); setTurnStatus();
  sess.move(TT.netEncode(H, net.xSeat), next, i, H.over).then(() => {
    if (!net || net.sess !== sess) return;
    net.sending = false;
    if (H.over && S.G === H) finish(); else { renderBoard(false); setTurnStatus(); netIdleWatch(sess.room); }
  }).catch(e => {
    if (!net || net.sess !== sess) return;
    net.sending = false;
    const msg = String(e && e.message || e);
    if (msg.includes('устарело')) { renderBoard(false); setTurnStatus(); return; }   // состояние уже обновлено с сервера
    // ход не принят — возвращаем позицию сервера
    KuArcade.toast('Ход не отправлен: ' + msg, 'bad');
    net.moves.pop();
    S.G = prevOf(H);
    netApply(sess.room);
    renderBoard(false); setTurnStatus();
  });
}
// позиция до моего (не принятого сервером) хода — основа для сравнения с состоянием комнаты
function prevOf(H) { const P = TT.clone(H); const i = H.moves[H.moves.length - 1]; P.cells[i] = 0; P.count--; P.turn = 3 - H.turn; P.over = false; P.winner = 0; P.line = null; return P; }
function netAgain() {
  const sess = net && net.sess;
  if (!sess || !sess.room || sess.room.status === 'closed') { toMenu(); return; }
  hideOv('ov-end'); updateControls();
  setStatus('Новая партия', 'wait');
  const v = net.v, nx = v === 'c3' ? 0 : 1 - net.xSeat;
  sess.reset(TT.netInitial(v, nx), nx, net.round).then(room => { if (net && net.sess === sess) netApply(room); }).catch(e => {
    if (!net || net.sess !== sess) return;
    KuArcade.toast('Нет связи: ' + (e && e.message || e), 'bad');
    showOv('ov-end'); updateControls();
  });
}
function netClosed() {
  if (!net) return;
  net.sess.stopPolling();
  clearTimeout(net.idle);
  const wasOver = S.over;
  S.over = true; clearTimeout(S.endTimer); S.resultPending = false; paused = false;
  ['ov-pause', 'ov-rules', 'ov-settings'].forEach(hideOv);
  setStatus('Соперник вышел', 'bad');
  KuArcade.toast('Соперник вышел из игры', 'bad');
  $('end-title').textContent = 'СОПЕРНИК ВЫШЕЛ'; $('end-title').className = 'lose';
  $('end-sub').textContent = wasOver ? 'Реванша не будет' : 'Партию продолжить нельзя';
  $('end-badge').hidden = true; $('end-ach').hidden = true;
  $('end-stats').innerHTML = `<div>Счёт серии<b>${S.series.a} : ${S.series.b}</b></div>`;
  $('btn-again').hidden = true;
  renderBoard(false);
  showOv('ov-end'); updateControls();
}
function leaveNet() {
  if (!net) return;
  clearTimeout(net.idle);
  const sess = net.sess;
  sess.onUpdate = sess.onClosed = sess.onError = null;
  sess.leave();
  net = null;
}
window.addEventListener('pagehide', () => { if (net) net.sess.leaveBeacon(); });
