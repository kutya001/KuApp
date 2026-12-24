'use strict';
// === СЕТЕВАЯ ИГРА (KuNet): seat 0 = Игрок 1, seat 1 = Игрок 2 ===
// Каждое действие того, чей ход (удар, снятый шар, выбор после фола), отправляется ходом KuNet: полный снимок
// партии + последний удар (стартовая расстановка, скорость и вращение битка). Соперник проигрывает удар у себя
// (та же детерминированная физика и тот же судья), затем ставит всё по снимку. Удар, пропущенный между опросами,
// проигрывается по номеру shotSeq; решения, которые соперник не застал, показываются из журнала hist.
// Формат партии изменился (разбой с руки, штрафной шар, выбор, московская пирамида), поэтому у новой версии
// свой идентификатор игры и номер протокола: старая версия из кэша не «смешается» с новой молча.
const NET_GAME = 'billiard2', NET_PROTO = 3;
const SHOT_VERSION = 3;     // формат удара: старт, скорость, вращение, условия удара для судьи
let net = null, mySeat = 0, netRound = 0, replaying = false, replayState = null, pendingShot = null, netFinished = false;
let netOut = null, netSending = false, netTries = 0, histSeen = 0, lastShot = null;
const replayQueue = [];
const isNet = () => !!(net && net.room);
// Режим на этом устройстве: null — вдвоём; { mode: 'ai', level } — игрок 1 против компьютера (игрок 2);
// { mode: 'train', shots, pots } — тренировка
let solo = null;
const isAi = () => !!solo && solo.mode === 'ai' && !isNet();
const isTrain = () => !!solo && solo.mode === 'train' && !isNet();
const isVs = () => isNet() || isAi();                    // один соперник «за экраном»: подписи «Вы» / «Соперник»
const mySide = () => isNet() ? mySeat + 1 : 1;
const aiTurn = () => isAi() && gameState.currentPlayer === 2;
// можно ли сейчас действовать с этого устройства (по сети — только в свой ход, когда ничего не проигрывается)
function canControl() {
  if (gameState.stroke || aiTurn()) return false;
  return !isNet() || (net.room.status === 'playing' && net.isMyTurn() && gameState.currentPlayer === mySeat + 1 &&
                      !replaying && !net.busy && !netSending && replayQueue.length === 0);
}
// моё действие по ходу партии (прицел, установка битка, выбор шара, выбор после фола): по сети — мой ход по состоянию
// партии; предыдущее моё действие может ещё отправляться — следующее встанет в очередь. Удар — только canControl().
function myAction() {
  if (gameState.stroke || aiTurn()) return false;
  return !isNet() || (net.room.status === 'playing' && gameState.currentPlayer === mySeat + 1 && !replaying && replayQueue.length === 0);
}
function ballsSnapshot() { return balls.map(b => ({ x: +b.x.toFixed(2), y: +b.y.toFixed(2), a: b.active ? 1 : 0 })); }
function snapshot(shot) {
  const g = gameState;
  return { pv: NET_PROTO, kind: g.kind, balls: ballsSnapshot(), score1: g.score1, score2: g.score2,
           pocketed1: g.pocketed1.slice(), pocketed2: g.pocketed2.slice(),
           currentPlayer: g.currentPlayer, selected: balls.indexOf(g.selectedBall),
           phase: g.phase, hand: g.hand ? Object.assign({}, g.hand) : null, pick: g.pick ? Object.assign({}, g.pick) : null,
           choice: g.choice ? { opts: g.choice.opts.slice(), brk: !!g.choice.brk } : null,
           offender: g.offender, breaker: g.breaker, cueOff: !!g.cueOff,
           verdict: g.verdict, shotSeq: g.shotSeq, seq: g.seq, hist: g.hist.slice(-6), shot: shot || null };
}
function placeBalls(list) {
  list.forEach((o, i) => { const b = balls[i]; if (!b || !o) return; b.x = +o.x || 0; b.y = +o.y || 0; b.active = !!o.a; stopBall(b); });
  falling = []; ballsVersion++;
}
const PHASES = ['place', 'aim', 'pick', 'choose', 'over'], CHOICES = ['shoot', 'pass', 'rerack', 'rerack_pass'];
// Снимок партии (свой или соперника) → состояние игры. Данные из сети проверяются: мусор не должен ломать игру.
function applySnapshot(s) {
  if (!s || !Array.isArray(s.balls)) return;
  const g = gameState;
  placeBalls(s.balls);
  g.kind = s.kind === 'moscow' ? 'moscow' : 'free';
  g.score1 = s.score1 | 0; g.score2 = s.score2 | 0;
  const shelf = a => Array.isArray(a) ? a.slice(0, 20).map(v => String(v).slice(0, 4)) : [];
  g.pocketed1 = shelf(s.pocketed1); g.pocketed2 = shelf(s.pocketed2);
  g.currentPlayer = s.currentPlayer === 2 ? 2 : 1;
  g.phase = PHASES.includes(s.phase) ? s.phase : 'aim';
  const h = s.hand;
  g.hand = h && typeof h === 'object' ? { zone: ZONES[h.zone] ? h.zone : 'house', brk: !!h.brk, rule: h.rule === 'outside' ? 'outside' : null } : null;
  g.pick = s.pick && typeof s.pick === 'object' ? { why: s.pick.why === 'svk' ? 'svk' : 'pen', brk: !!s.pick.brk } : null;
  g.choice = s.choice && Array.isArray(s.choice.opts) ? { opts: s.choice.opts.filter(o => CHOICES.includes(o)), brk: !!s.choice.brk } : null;
  if (g.phase === 'place' && !g.hand) g.phase = 'aim';
  if (g.phase === 'pick' && !g.pick) g.phase = 'aim';
  if (g.phase === 'choose' && !(g.choice && g.choice.opts.length)) g.phase = 'aim';
  if (g.phase !== 'place') g.hand = null;
  g.breakShot = !!(g.hand && g.hand.brk);
  g.offender = s.offender === 1 || s.offender === 2 ? s.offender : 0;
  g.breaker = s.breaker === 2 ? 2 : 1;
  g.cueOff = !!s.cueOff;
  g.verdict = s.verdict && typeof s.verdict === 'object' ? s.verdict : null;
  g.shotSeq = s.shotSeq | 0; g.seq = s.seq | 0;
  g.hist = Array.isArray(s.hist) ? s.hist.filter(e => e && typeof e === 'object').slice(-8) : [];
  g.ballsMoving = false; g.hitOccurred = false;
  lastShot = s.shot && typeof s.shot === 'object' ? s.shot : null;
  const sel = balls[s.selected];
  if (g.kind === 'moscow' || g.hand) g.selectedBall = balls[0].active ? balls[0] : null;
  else g.selectedBall = sel && sel.active ? sel : (balls.find(b => b.active) || null);
  resetHandUI();
  updateHUD(); resetSpin(); netStatus();
}
// после снимка соперника: сообщения о его ударе и решениях, конец партии
function afterApply(s, replayed) {
  if (isNet() && net.room.status === 'finished' && !netFinished) { netShowWinner(); return; }
  if (s) announceRemote(s, replayed);
}
function netName(p) { return isNet() ? (net.room.players[p - 1] || ('Игрок ' + p)) : isAi() ? (p === 1 ? 'Вы' : 'Компьютер') : 'Игрок ' + p; }
function netStatus() {
  if (!isNet()) return;
  if (net.room.status === 'closed') { setStatus('Соперник вышел'); return; }
  if (net.room.status === 'finished' || gameState.phase === 'over') return;
  setStatus(phaseStatus());
}
function netShowWinner() {
  netFinished = true;
  const winner = gameState.score1 >= 8 ? 1 : (gameState.score2 >= 8 ? 2 : (gameState.score1 >= gameState.score2 ? 1 : 2));
  const mine = winner === mySeat + 1;
  net.result(winner - 1);
  gameState.phase = 'over';
  setStatus(mine ? 'Победа!' : 'Поражение');
  showModal(mine ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ', mine ? 'Вы первыми набрали 8 очков!' : 'Соперник (' + netName(winner) + ') первым набрал 8 очков.', netRematch,
            { cls: mine ? 'win' : 'lose', ok: 'Играть снова', menu: true, stats: true });
}
function netRematch() {
  if (!isNet()) { initGame(gameState.kind, 3 - gameState.breaker); return; }
  if (net.room.status === 'closed') { leaveNet(); initGame(gameState.kind, 3 - gameState.breaker); return; }
  setStatus('Новая партия…');
  // в следующей партии разбивает соперник того, кто разбивал (п. 13/14 правил)
  const brk = 3 - gameState.breaker, snap = (() => { initGame(gameState.kind, brk); return snapshot(null); })();
  net.reset(snap, brk - 1).then(r => netApply(r)).catch(e => { setStatus('Нет связи'); toast('Ошибка: ' + e.message, 'bad'); });
}
// Отправить своё действие. Ходы уходят по одному (версия комнаты меняется после каждого); если пока шёл
// запрос появилось новое действие — отправится самое свежее состояние (оно полное). Сбой сети — повтор.
// В каждом состоянии — последний удар: соперник, пропустивший его между опросами, проиграет удар по shotSeq.
function netCommit(shot) {
  if (!isNet()) return;
  if (shot) lastShot = shot;
  netOut = { st: snapshot(lastShot), turn: gameState.currentPlayer - 1, fin: gameState.phase === 'over' };
  netTries = 0;
  netFlush();
}
function netFlush() {
  if (netSending || !netOut || !isNet()) return;
  const m = netOut; netOut = null; netSending = true;
  net.move(m.st, m.turn, null, m.fin).then(() => {
    netSending = false; netTries = 0;
    if (netOut) netFlush(); else netStatus();
  }).catch(e => {
    netSending = false;
    if (!isNet() || net.room.status === 'closed') return;
    const msg = (e && e.message) || '';
    if (/устарело/.test(msg) && !(net.room.lastMove && net.room.lastMove.by === mySeat)) { setStatus('Синхронизация…'); return; }
    // прошлый ход дошёл, а ответ потерялся (версия устарела), или нет связи — отправляем текущее состояние ещё раз
    if (!netOut) netOut = m;
    if (++netTries > 6) { setStatus('Нет связи'); toast('Нет связи: ' + msg, 'bad'); netTries = 0; return; }
    setStatus('Нет связи — повтор…');
    setTimeout(netFlush, /устарело/.test(msg) ? 200 : 1500 * netTries);
  });
}
function startReplay(s) {
  const sh = s.shot;
  if (!sh || sh.v !== SHOT_VERSION || !sh.vel || !sh.w || !Array.isArray(sh.start)) { applySnapshot(s); afterApply(s, false); return nextReplay(); }
  placeBalls(sh.start);
  const b = balls[sh.idx];
  if (!b || !b.active) { applySnapshot(s); afterApply(s, false); return nextReplay(); }
  replayState = s; replaying = true;
  const g = gameState;
  g.phase = 'aim'; g.hand = null; g.pick = g.choice = null; resetHandUI();
  g.selectedBall = b; g.hitOccurred = false;
  if (s.kind === 'moscow' || s.kind === 'free') g.kind = s.kind;
  // тот же судья, что у ударившего: итог сверяется со снимком (для проверки детерминизма)
  const r = sh.ref || {};
  referee = new Referee(balls, sh.idx, { brk: !!r.brk, zone: r.zone });
  const speed = Math.sqrt(sh.vel.x * sh.vel.x + sh.vel.y * sh.vel.y);
  g.aimAngle = Math.atan2(sh.vel.y, sh.vel.x);
  setStatus('Удар соперника…');
  // кий соперника: короткий замах и удар, затем шар получает ровно присланные скорость и вращение
  beginStroke(b, g.aimAngle, Math.min(1, +sh.p || speed / V_MAX), () => {
    b.vx = +sh.vel.x; b.vy = +sh.vel.y; b.wx = +sh.w.x; b.wy = +sh.w.y; b.wz = +sh.w.z; b.sleep = false;
    g.ballsMoving = true;
    playSound('cue', speed);
  }, +sh.el || 0);
}
function nextReplay() {
  if (replaying) return;
  const s = replayQueue.shift();
  if (!s) { updateHUD(); return; }
  if (s.shot && (s.shotSeq | 0) > gameState.shotSeq && (s.shot.seq | 0) === (s.shotSeq | 0)) startReplay(s); else { applySnapshot(s); afterApply(s, false); nextReplay(); }
}
// состояние от сервера: своё (уже применено) — пропускаем; чужое — в очередь на проигрывание
function netApply(room) {
  if (!isNet() || !room || !room.state) return;
  if (room.round !== netRound) {
    netRound = room.round; replayQueue.length = 0; replaying = false; replayState = null; referee = null; gameState.stroke = null;
    netFinished = false; netOut = null; closeModalSilent(); closeChoice();
    initGame(room.state && room.state.kind, room.state && room.state.breaker);
  }
  if (room.lastMove && room.lastMove.by === mySeat) { netStatus(); return; }   // это моё же состояние
  const s = room.state;
  if (s.pv !== NET_PROTO) { netIncompatible(false); return; }
  replayQueue.push(room.lastMove ? s : Object.assign({}, s, { shot: null }));
  nextReplay();
}
// У соперника другая версия игры (старая из кэша или новее): играть нельзя — сообщаем и выходим из комнаты
function netIncompatible(atJoin) {
  replayQueue.length = 0; replaying = false; replayState = null; referee = null; netOut = null; gameState.stroke = null;
  closeOverlays(); closeChoice();
  leaveNet();
  initGame(menuKind, 1);
  setStatus('Разные версии игры');
  showModal('РАЗНЫЕ ВЕРСИИ', (atJoin ? 'Эта комната создана в другой версии игры.' : 'Соперник играет в другой (старой) версии игры — партия остановлена.') +
            ' Обновите игру у обоих (закройте и откройте её заново) и создайте новую комнату.',
            () => toMenu(), { ok: 'В меню' });
}
function startNet(sess) {
  net = sess; mySeat = sess.seat; netRound = sess.room.round; netFinished = false; pendingShot = null; netOut = null; netSending = false;
  replayQueue.length = 0; replaying = false; replayState = null; histSeen = 0;
  const st = sess.room.state;
  if (sess.room.game !== NET_GAME || !st || st.pv !== NET_PROTO) { netIncompatible(true); return; }
  initGame(st.kind, st.breaker);
  applySnapshot(st);
  histSeen = gameState.seq;
  if (mySeat === 1) toast('Пирамида: ' + KINDS[gameState.kind] + ' (выбрал создатель комнаты)');
  sess.onUpdate = room => netApply(room);
  sess.onClosed = () => {
    // удар соперника недоигран / мой ещё катится — итог уже не важен: кий убираем, ход не засчитываем
    replayQueue.length = 0; replaying = false; replayState = null; pendingShot = null; netOut = null; referee = null; gameState.stroke = null;
    updateHUD(); setStatus('Соперник вышел');
    closeOverlays(); closeChoice();   // пауза/правила/настройки не должны оставаться под окном (и после него — поверх новой партии)
    showModal('СОПЕРНИК ВЫШЕЛ', 'Комната закрыта. Можно сыграть вдвоём на этом устройстве.', () => { const k = gameState.kind; leaveNet(); initGame(k, 1); },
              { ok: 'Играть вдвоём', menu: true });
  };
  sess.onError = () => { if (!gameState.ballsMoving) setStatus('Нет связи…'); };
  updateTitle(); updateHUD();
  netStatus();
  sess.startPolling();
}
function leaveNet() {
  if (net) { net.onUpdate = net.onClosed = net.onError = null; net.leave(); }
  net = null; replaying = false; replayQueue.length = 0; replayState = null; pendingShot = null; netFinished = false; netOut = null; netSending = false;
  updateTitle();
}
function openNetLobby() {
  resumeAudio();
  if (isNet()) leaveNet();
  solo = null;
  const kind = menuKind;
  KuNet.openLobby({
    game: NET_GAME, title: 'БИЛЬЯРД · ' + KINDS[kind].toUpperCase(),
    meta: { proto: NET_PROTO, kind, label: KINDS[kind] + ' пирамида' },
    initialState: () => { initGame(kind, 1); return snapshot(null); },
    onStart: sess => { showScreen('game'); startNet(sess); }
  });
}
window.addEventListener('pagehide', () => { if (net) net.leaveBeacon(); else if (gameScreen.classList.contains('active')) saveGame(true); });
