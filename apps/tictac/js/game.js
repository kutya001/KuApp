'use strict';
/* ═══ Состояние партии ═══ */
const S = {
  v: 'c3', mode: 'ai', lvl: 'hard',
  G: TT.newGame('c3'),
  aSym: X,                 // символ игрока A: человек (ИИ), Игрок 1 (вдвоём), «я» (сеть)
  series: { a: 0, d: 0, b: 0 }, round: 1,
  undos: 0, hints: 0,
  over: false, recorded: false, resultPending: false, endTimer: 0,
  aiToken: 0, aiBusy: false, aiHeld: null, hintBusy: false,
  pend: -1, hint: -1,
  activeMs: 0, activeFrom: 0
};
let screen = 'menu', paused = false, net = null;
const board = new BoardView($('board'), onCell);

const humanTurn = () => !S.over && (S.mode === '2p' || (S.mode === 'ai' && !S.aiBusy && S.G.turn === S.aSym) ||
  (S.mode === 'net' && net && net.sess.room && net.sess.room.status === 'playing' && net.sess.room.turn === net.seat && S.G.turn === S.aSym && !net.sending));
const modalOpen = () => ['ov-rules', 'ov-stats', 'ov-ach', 'ov-history', 'ov-replay', 'ov-settings'].some(isOpen) || !!document.querySelector('.ku-dialog');

function startActive() { if (!S.activeFrom) S.activeFrom = performance.now(); }
function stopActive() { if (S.activeFrom) { S.activeMs += performance.now() - S.activeFrom; S.activeFrom = 0; } }
const activeNow = () => S.activeMs + (S.activeFrom ? performance.now() - S.activeFrom : 0);

function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');      // фон не двигается за полем
  if (name === 'menu') updateMenu();
}

/* ── Подписи, счёт, статус ── */
function names() {
  if (S.mode === 'net') return ['Вы', net ? short(net.sess.opponentName() || 'Соперник') : 'Соперник'];
  if (S.mode === '2p') return ['Игрок 1', 'Игрок 2'];
  return ['Вы', 'ИИ'];
}
function updateHUD(pop) {
  const [na, nb] = names(), bSym = 3 - S.aSym;
  $('lbl-a').textContent = na + ' ' + SYM(S.aSym);
  $('lbl-b').textContent = nb + ' ' + SYM(bSym);
  $('st-a').className = 'ku-stat ' + (S.aSym === X ? 'sx' : 'so');
  $('st-b').className = 'ku-stat ' + (bSym === X ? 'sx' : 'so');
  const turn = !S.over ? S.G.turn : 0;
  $('st-a').classList.toggle('turn', turn === S.aSym);
  $('st-b').classList.toggle('turn', turn === bSym);
  [['sc-a', S.series.a], ['sc-d', S.series.d], ['sc-b', S.series.b]].forEach(([id, v]) => {
    const el = $(id);
    if (el.textContent !== String(v)) {
      el.textContent = v;
      if (pop && v) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    }
  });
}
function setStatus(text, c) { const s = $('status'); s.textContent = text; s.className = c || ''; }
function whereText(G) {
  if (G.v !== 'u9') return '';
  return G.forced >= 0 ? ' · поле ' + BOARD_ARROW[G.forced] : ' · любое поле';
}
function setTurnStatus() {
  const G = S.G;
  if (S.over) return;
  const sym = SYM(G.turn), c = cls(G.turn);
  if (S.pend >= 0 && humanTurn()) { setStatus('Ещё раз по клетке — поставить ' + sym, 'gold'); return; }
  if (S.mode === 'ai') {
    if (S.aiBusy || G.turn !== S.aSym) setStatus('ИИ думает', c + ' wait');
    else setStatus('Ваш ход ' + sym + whereText(G), c);
  } else if (S.mode === '2p') {
    setStatus((G.turn === S.aSym ? 'Игрок 1' : 'Игрок 2') + ': ход ' + sym + whereText(G), c);
  } else if (net) {
    const room = net.sess.room;
    if (!room || room.status === 'closed') setStatus('Соперник вышел', 'bad');
    else if (net.sending) setStatus('Отправка хода', c + ' wait');
    else if (G.turn === S.aSym && room.turn === net.seat) setStatus('Ваш ход ' + sym + whereText(G), c);
    else setStatus('Ход соперника', c + ' wait');
  }
}
function updateTitle() {
  $('g-title').textContent = VAR_TITLE[S.v];
  const mode = S.mode === 'ai' ? 'ИИ · ' + LVL_NAMES[S.lvl].toUpperCase() : S.mode === '2p' ? 'ВДВОЁМ'
    : 'СЕТЬ' + (net && net.sess.room ? ' · ' + net.sess.room.id : '');
  $('g-sub').textContent = mode + ' · №' + S.round;
}
function needConfirm(ev) {
  if (ev && ev.detail === 0) return false;           // с клавиатуры — без подтверждения
  if (settings.confirm === 'off') return false;
  if (settings.confirm === 'on') return true;
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  return S.v === 'g15' && coarse;
}
function updateControls() {
  const G = S.G, local = S.mode !== 'net';
  const canUndo = local && !S.over && (S.mode === '2p' ? G.moves.length > 0 : G.moves.some((m, j) => symAtPly(j) === S.aSym));
  $('btn-undo').hidden = !local;
  $('btn-undo').disabled = !canUndo;
  $('btn-hint').hidden = !local || S.over;
  $('btn-hint').disabled = !humanTurn() || S.hintBusy;
  $('btn-next').hidden = !S.over || (S.mode === 'net' && (!net || !net.sess.room || net.sess.room.status === 'closed'));
  $('btn-results').hidden = !S.over || isOpen('ov-end');
  const big = S.v === 'g15';
  $('zoom').hidden = $('zoom2').hidden = !big || board.fit >= 34;
  $('z-out').disabled = settings.zoom === 0; $('z-in').disabled = settings.zoom === 2;
  $('game-hint').textContent = S.v === 'u9' ? 'Ход отправляет соперника в поле с тем же положением, что и клетка'
    : S.v === 'g15' ? (needConfirm({ detail: 1 }) ? 'Тап — отметка, второй тап — ход · поле прокручивается пальцем' : 'Пять в ряд — победа (шесть и больше — тоже)')
      : 'Ряд по горизонтали, вертикали или диагонали';
}
function renderBoard(anim) {
  const ex = {
    last: S.G.last, showLast: settings.last, pend: S.pend, hint: S.hint, anim,
    locked: !humanTurn() || paused, cross: S.v === 'g15', turn: S.G.turn
  };
  board.render(S.G, ex);
  $('board-wrap').classList.toggle('c2', S.v !== 'g15' && !S.over && S.G.turn === O);  // свечение поля — цвета того, чей ход (большое поле не перекрашиваем)
  updateHUD(false);
  updateControls();
}
// Поле — по свободному месту; затем (телефон стоя) высота области = высоте поля, и вся колонка
// «счёт · статус · поле · кнопки» центрируется по вертикали (без пустоты между статусом и полем)
function layoutBoard() {
  if (screen !== 'game') return;
  const area = $('board-area'), row = getComputedStyle($('screen-game')).flexDirection === 'row';
  $('screen-game').classList.toggle('wideboard', S.v === 'g15');
  area.style.flex = ''; area.style.height = '';
  const r = area.getBoundingClientRect();
  board.layout(r.width, r.height, settings.zoom);
  const wb = $('board-wrap').getBoundingClientRect();
  $('board-scroll').classList.toggle('scroll', wb.width > r.width + 1 || wb.height > r.height + 1);
  if (!row) {
    const need = Math.ceil($('board-wrap').getBoundingClientRect().height) + 2;
    if (need < r.height) { area.style.flex = '0 0 auto'; area.style.height = need + 'px'; }
  }
  board.drawLine(S.G, false);
  alignPaper();
  updateControls();
}
// Оригинальная графика: клетки тетрадного листа — вровень с линиями поля
function alignPaper() {
  const scr = $('screen-game'), a = scr.getBoundingClientRect(), b = board.el.getBoundingClientRect(), p = board.pitch;
  if (!p) return;
  scr.style.setProperty('--gp', p + 'px');
  scr.style.setProperty('--gx', ((b.left - a.left + board.line0) % p - 0.5).toFixed(2) + 'px');
  scr.style.setProperty('--gy', ((b.top - a.top + board.line0) % p - 0.5).toFixed(2) + 'px');
}
window.addEventListener('resize', () => { clearTimeout(layoutBoard.t); layoutBoard.t = setTimeout(layoutBoard, 60); });

/* ── Выбор клетки ── */
function setPend(i) { S.pend = i; sfx.soft(); vib(5); renderBoard(false); setTurnStatus(); }
function clearPend() { if (S.pend >= 0) { S.pend = -1; } }
function clearHint() { if (S.hint >= 0) { S.hint = -1; } }
function badMove() {
  sfx.bad(); vib(25);
  const w = $('board-wrap'); w.classList.remove('ku-shake-x'); void w.offsetWidth; w.classList.add('ku-shake-x');
  if (S.v === 'u9') KuArcade.toast(S.G.forced >= 0 ? 'Ходите в подсвеченное поле ' + BOARD_ARROW[S.G.forced] : 'Это поле уже закрыто', 'bad top');
}
function onCell(i, ev) {
  if (screen !== 'game' || paused || modalOpen() || isOpen('ov-end')) return;
  AudioSys.init();
  if (board.cells[board.focusI]) board.cells[board.focusI].tabIndex = -1;
  board.focusI = i; board.cells[i].tabIndex = 0;
  if (S.mode === 'net') { netCell(i, ev); return; }
  if (!humanTurn()) return;
  if (!TT.isLegal(S.G, i)) { if (!S.G.cells[i]) badMove(); return; }
  if (needConfirm(ev) && S.pend !== i) { setPend(i); return; }
  clearPend(); clearHint();
  TT.play(S.G, i);
  sfx.place(S.G.cells[i]); vib(8);
  afterMove();
}
function afterMove() {
  renderBoard(true);
  if (S.G.over) { finish(); return; }
  saveGame();
  if (S.mode === 'ai' && S.G.turn !== S.aSym) scheduleAI();
  else setTurnStatus();
}

/* ── Ход ИИ ── */
function scheduleAI() {
  const tok = ++S.aiToken;
  S.aiBusy = true;
  setTurnStatus(); renderBoard(false);
  const t0 = performance.now();
  AI.run({ v: S.v, moves: S.G.moves.slice(), level: S.lvl }).then(res => {
    if (tok !== S.aiToken) return;
    const wait = Math.max(0, MIN_THINK - (performance.now() - t0));
    setTimeout(() => { if (tok === S.aiToken) aiReady(res); }, wait);
  });
}
function aiReady(res) {
  if (paused) { S.aiHeld = res || { move: -1 }; return; }     // пауза: ход ИИ покажем после «Продолжить»
  S.aiBusy = false; S.aiHeld = null;
  let m = res ? res.move : -1;
  if (!TT.isLegal(S.G, m)) { const lm = TT.legalMoves(S.G); m = lm[(Math.random() * lm.length) | 0]; }
  if (m === undefined) return;
  TT.play(S.G, m);
  sfx.place(S.G.cells[m]);
  afterMove();
  if (!S.over && S.v === 'g15') ensureVisible(m);
}
function cancelAI() { S.aiToken++; S.aiBusy = false; S.aiHeld = null; S.hintBusy = false; AI.cancel(); }
// гомоку с прокруткой: показать клетку хода ИИ, если она за краем экрана
function ensureVisible(i) {
  const sc = $('board-scroll'), c = board.cells[i];
  if (!c || sc.scrollWidth <= sc.clientWidth + 2 && sc.scrollHeight <= sc.clientHeight + 2) return;
  const r = c.getBoundingClientRect(), a = sc.getBoundingClientRect();
  if (r.left < a.left || r.right > a.right || r.top < a.top || r.bottom > a.bottom) c.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
}

/* ── Отмена хода и подсказка ── */
function undo() {
  if (screen !== 'game' || paused || S.mode === 'net' || S.over || modalOpen()) return;
  const mv = S.G.moves;
  let target = -1;
  if (S.mode === '2p') target = mv.length - 1;
  else { for (let j = mv.length - 1; j >= 0; j--) if (symAtPly(j) === S.aSym) { target = j; break; } }
  if (target < 0) return;
  cancelAI(); clearPend(); clearHint();
  S.G = TT.fromMoves(S.v, mv.slice(0, target));
  if (S.mode === 'ai') S.undos++;
  sfx.soft(); vib(10);
  renderBoard(false); saveGame(); setTurnStatus();
  if (S.mode === 'ai' && S.G.turn !== S.aSym) scheduleAI();   // (не бывает: до хода человека ходил человек)
}
function hint() {
  if (screen !== 'game' || paused || S.mode === 'net' || S.over || S.hintBusy || !humanTurn() || modalOpen()) return;
  const tok = S.aiToken, n = S.G.moves.length;
  S.hintBusy = true; updateControls();
  setStatus('Ищу хороший ход', 'gold wait');
  AI.run({ v: S.v, moves: S.G.moves.slice(), level: 'hard', hint: true, budget: S.v === 'c3' ? 0 : Math.min(600, TT.BUDGET.hard[S.v]) }).then(res => {
    if (tok !== S.aiToken || S.G.moves.length !== n || S.over) { S.hintBusy = false; return; }
    S.hintBusy = false;
    if (!res || !TT.isLegal(S.G, res.move)) { setTurnStatus(); updateControls(); return; }
    if (S.mode === 'ai') S.hints++;
    S.hint = res.move; S.pend = -1;
    sfx.soft();
    renderBoard(false); saveGame();
    setStatus('💡 Подсказка: отмеченная клетка', 'gold');
    if (S.v === 'g15') ensureVisible(res.move);
  });
}

/* ═══ Партия: начало, конец, следующая ═══ */
function aSymForRound(r) { return settings.first === 'me' ? X : settings.first === 'opp' ? O : (r % 2 ? X : O); }
function resetRoundState() {
  clearTimeout(S.endTimer);
  S.undos = 0; S.hints = 0; S.over = false; S.recorded = false; S.resultPending = false;
  S.pend = -1; S.hint = -1; S.activeMs = 0; S.activeFrom = 0;
  hideOv('ov-end');
}
function beginRound(first) {
  cancelAI();
  if (!first) S.round++;
  resetRoundState();
  S.aSym = aSymForRound(S.round);
  S.G = TT.newGame(S.v);
  startActive();
  updateTitle(); renderBoard(false); layoutBoard();
  $('board-scroll').scrollTo(($('board-scroll').scrollWidth - $('board-scroll').clientWidth) / 2, ($('board-scroll').scrollHeight - $('board-scroll').clientHeight) / 2);
  saveGame();
  if (S.mode === 'ai' && S.G.turn !== S.aSym) scheduleAI(); else setTurnStatus();
}
function enterGame(v, mode, lvl) {
  leaveNet(); cancelAI();
  S.v = v; S.mode = mode; S.lvl = lvl || settings.lvl;
  S.series = { a: 0, d: 0, b: 0 }; S.round = 1;
  paused = false;
  ['ov-pause', 'ov-end'].forEach(hideOv);
  board.build(v);
  showScreen('game');
  AudioSys.init();
  beginRound(true);
}
// Незаконченная сохранённая партия мешает начать новую: против ИИ — засчитать поражение (с подтверждением)
async function dropSave() {
  const sv = loadSave();
  if (!sv) { store.del(KEY.save); return true; }
  const name = VAR_NAMES[sv.v];
  if (sv.mode === 'ai' && realGame(sv.G, sv.a)) {
    const ok = await KuArcade.confirm(`Незаконченная партия (${name}, против ИИ) будет засчитана поражением.`, { title: 'НОВАЯ ПАРТИЯ?', ok: 'Начать новую', cancel: 'Отмена', danger: true });
    if (!ok) return false;
    recordResign(sv);
  } else if (sv.G.moves.length >= 2) {
    const ok = await KuArcade.confirm(`Незаконченная партия (${name}, вдвоём) будет удалена.`, { title: 'НОВАЯ ПАРТИЯ?', ok: 'Начать новую', cancel: 'Отмена', danger: true });
    if (!ok) return false;
  }
  store.del(KEY.save);
  return true;
}
async function startNew(mode) {
  AudioSys.init();
  if (!await dropSave()) return;
  enterGame(settings.v, mode, settings.lvl);
}
function continueSaved() {
  const sv = loadSave();
  if (!sv) { store.del(KEY.save); updateMenu(); return; }
  leaveNet(); cancelAI();
  S.v = sv.v; S.mode = sv.mode; S.lvl = sv.lvl; S.series = sv.series; S.round = sv.round;
  paused = false;
  ['ov-pause', 'ov-end'].forEach(hideOv);
  board.build(S.v);
  showScreen('game');
  AudioSys.init();
  resetRoundState();
  S.aSym = sv.a; S.G = sv.G; S.undos = sv.undos; S.hints = sv.hints; S.activeMs = sv.ms;
  startActive();
  updateTitle(); renderBoard(false); layoutBoard();
  if (S.G.last >= 0 && S.v === 'g15') setTimeout(() => ensureVisible(S.G.last), 50);
  if (S.mode === 'ai' && S.G.turn !== S.aSym) scheduleAI(); else setTurnStatus();
}

function outcomeFor(G) { return G.winner === DRAW ? 'd' : G.winner === S.aSym ? 'w' : 'l'; }
function finish() {
  if (S.over) return;
  S.over = true;
  cancelAI(); clearPend(); clearHint(); stopActive();
  const G = S.G, out = outcomeFor(G);
  if (out === 'w') S.series.a++; else if (out === 'l') S.series.b++; else S.series.d++;
  const res = record(out);
  if (S.mode === 'ai') KuArcade.finish(out === 'w' ? (S.undos + S.hints ? 'done' : 'win') : out === 'l' ? 'loss' : 'draw');
  if (S.mode === 'net' && net) net.sess.result(out === 'd' ? -1 : out === 'w' ? net.seat : 1 - net.seat);
  if (S.mode !== 'net') store.del(KEY.save);        // сетевая партия не трогает сохранённую одиночную
  // звук: в одиночной игре и по сети — с точки зрения игрока, вдвоём — победная мелодия
  if (out === 'd') sfx.draw(); else if (out === 'w' || S.mode === '2p') sfx.win(); else sfx.lose();
  vib(out === 'w' ? [30, 40, 60] : out === 'l' ? [80, 50, 80] : 40);
  renderBoard(true);
  updateHUD(true);
  setEndStatus(out);
  fillEnd(out, res);
  updateControls();
  S.endTimer = setTimeout(showEndSoon, 1100);
}
function showEndSoon() {
  if (!S.over || screen !== 'game') return;
  if (paused || modalOpen()) { S.resultPending = true; return; }
  $('toast').classList.remove('show');
  showOv('ov-end'); updateControls();
}
function setEndStatus(out) {
  const G = S.G, w = G.winner;
  if (w === DRAW) { setStatus('🤝 Ничья', ''); return; }
  const c = cls(w);
  if (S.mode === 'ai') setStatus(out === 'w' ? '🎉 Вы победили!' : '🤖 ИИ победил', c);
  else if (S.mode === '2p') setStatus('🎉 ' + (w === S.aSym ? 'Игрок 1' : 'Игрок 2') + ' победил (' + SYM(w) + ')', c);
  else setStatus(out === 'w' ? '🎉 Вы победили!' : '😔 Победил соперник', c);
}
function winWhat(G) {
  if (G.v === 'u9') return 'три малых поля в ряд';
  const n = G.line ? G.line.length : G.K;
  const words = { 3: 'три', 4: 'четыре', 5: 'пять', 6: 'шесть', 7: 'семь', 8: 'восемь', 9: 'девять' };
  return (words[n] || n) + ' в ряд';
}
function fillEnd(out, res) {
  const G = S.G, w = G.winner, [na, nb] = names(), mine = marksOf(G, S.aSym);
  let title = 'НИЧЬЯ', c = '', sub = G.v === 'u9' ? 'Все поля закрыты — трёх в ряд нет' : 'Все клетки заняты — ряда нет';
  if (w !== DRAW) {
    if (S.mode === '2p') { title = (w === S.aSym ? 'ИГРОК 1' : 'ИГРОК 2') + ' ПОБЕДИЛ!'; c = 'win'; sub = SYM(w) + ' — ' + winWhat(G); }
    else if (out === 'w') { title = 'ПОБЕДА!'; c = 'win'; sub = winWhat(G)[0].toUpperCase() + winWhat(G).slice(1) + ' за ' + mine + ' ' + plural(mine, 'ход', 'хода', 'ходов'); }
    else { title = 'ПОРАЖЕНИЕ'; c = 'lose'; sub = (S.mode === 'ai' ? 'ИИ' : nb) + ': ' + winWhat(G); }
  }
  $('end-title').textContent = title; $('end-title').className = c;
  $('end-sub').textContent = sub;
  const badge = $('end-badge');
  badge.hidden = true;
  if (res && res.badge) { badge.textContent = res.badge; badge.hidden = false; }
  const sa = SYM(S.aSym), sb = SYM(3 - S.aSym);
  let rows = `<div>${esc(na)} ${sa}<b>${S.series.a}</b></div><div>Ничьи<b>${S.series.d}</b></div><div>${esc(nb)} ${sb}<b>${S.series.b}</b></div>` +
    `<div>Ходов в партии<b>${G.count}</b></div>`;
  if (res && res.note) rows += `<div>${esc(res.note)}</div>`;
  $('end-stats').innerHTML = rows;
  const ea = $('end-ach');
  ea.hidden = !(res && res.ach && res.ach.length);
  ea.innerHTML = res && res.ach ? res.ach.map(a => `<div>🏅 ${esc(a.icon + ' ' + a.name)}</div>`).join('') : '';
  // кнопка «Играть снова» подсказывает сторону в следующей партии
  let again = 'Играть снова';
  if (S.mode === 'ai' || S.mode === '2p') {
    const nx = aSymForRound(S.round + 1);
    again += S.mode === 'ai' ? ` · вы ${SYM(nx)}` : ` · Игрок 1 ${SYM(nx)}`;
  } else if (S.mode === 'net' && net && net.v !== 'c3') again += ` · вы ${SYM(3 - S.aSym)}`;
  $('btn-again').textContent = again;
  $('btn-again').hidden = false;
}
function plural(n, a, b, c) { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; }
function again() {
  if (!S.over) return;
  if (S.mode === 'net') { netAgain(); return; }
  hideOv('ov-end');
  beginRound(false);
}

/* ── Запись результата: статистика, история, достижения ── */
// перед записью перечитываем хранилище: игра может быть открыта в двух вкладках — не затираем чужие результаты
function reloadStore() { stats = loadStats(); ach = loadAch(); history = loadHistory(); }
function record(out) {
  if (S.recorded) return null;
  S.recorded = true;
  reloadStore();
  const G = S.G, list = [], res = { ach: list, badge: '', note: '' };
  const mine = marksOf(G, S.aSym);
  const entry = { t: Date.now(), v: S.v, m: S.mode, lv: S.mode === 'ai' ? S.lvl : '', a: S.aSym === X ? 'X' : 'O', r: out, n: G.count, mv: G.moves.slice(), d: Math.round(activeNow() / 1000) };
  if (S.mode === 'ai') {
    const b = bucket(S.v, S.lvl), helped = S.undos + S.hints > 0;
    b.g++;
    if (out === 'w') {
      if (helped) { b.aw++; res.note = '↶ С отменой/подсказкой — победа не в зачёт'; }
      else {
        b.w++; b.cs++; b.bs = Math.max(b.bs, b.cs); b.cu++; b.bu = Math.max(b.bu, b.cu);
        if (!b.fw || mine < b.fw) b.fw = mine;
        if (S.aSym === X) b.xw++; else b.ow++;
      }
    } else if (out === 'd') { b.d++; b.cs = 0; b.cu++; b.bu = Math.max(b.bu, b.cu); }
    else { b.l++; b.cs = 0; b.cu = 0; }
    if (out === 'w' && !helped && b.cs >= 2) res.badge = '🔥 Серия побед: ' + b.cs;
    else if (out === 'd' && S.v === 'c3' && S.lvl === 'hard' && b.cu >= 2) res.badge = '🛡️ Без поражений: ' + b.cu;
    if (helped) entry.h = 1;
    if (!helped) achAI(out, b, mine, list);
  } else if (S.mode === '2p') {
    const b = bucket(S.v, '2p');
    b.g++;
    if (G.winner === X) b.xw++; else if (G.winner === O) b.ow++; else b.d++;
    entry.r = G.winner === DRAW ? 'd' : G.winner === X ? 'x' : 'o';
    unlock('friends', list);
  } else {
    const b = bucket(S.v, 'net');
    b.g++;
    if (out === 'w') { b.w++; b.cs++; b.bs = Math.max(b.bs, b.cs); unlock('net', list); }
    else if (out === 'd') { b.d++; b.cs = 0; } else { b.l++; b.cs = 0; }
    entry.opp = net ? String(net.sess.opponentName() || '').slice(0, 32) : '';
  }
  // общие достижения
  if (['c3', 'c4', 'c5', 'g15', 'u9'].every(v => OPPS.some(o => (peek(v, o) || {}).g > 0))) unlock('explorer', list);
  if (totals().g >= 50) unlock('veteran', list);
  saveStats(); pushHistory(entry);
  // сверху, чтобы не закрывать «Ещё партия»; в окне итогов достижения перечислены — поверх него тост не нужен
  list.forEach((a, k) => setTimeout(() => { if (!isOpen('ov-end')) KuArcade.toast('🏅 Достижение: ' + a.name, 'gold top', 2600); }, 300 + k * 2700));
  return res;
}
function achAI(out, b, mine, list) {
  const v = S.v, lv = S.lvl, strong = lv !== 'easy';
  if (out === 'd' && v === 'c3' && lv === 'hard') unlock('wall', list);
  if (v === 'c3' && lv === 'hard' && b.cu >= 5) unlock('iron', list);
  if (out !== 'w') return;
  unlock('first', list);
  if (strong && b.cs >= 5) unlock('streak', list);
  if ((v === 'c4' || v === 'c5') && strong) unlock('bigboard', list);
  if (v === 'g15') { unlock('gomoku', list); if (lv === 'hard') unlock('gomoku_hard', list); }
  if (v === 'u9') { unlock('ult', list); if (lv === 'hard') unlock('ult_hard', list); }
  if (v !== 'u9' && mine === TT.VARIANTS[v].K) unlock('blitz', list);
  // «вилка»: перед победным ходом у игрока было две разные клетки-выигрыша
  if (v !== 'u9' && strong) {
    const before = TT.fromMoves(v, S.G.moves.slice(0, -1));
    if (before && TT.winCells(before, S.aSym).length >= 2) unlock('fork', list);
  }
}
// Брошенная/сданная партия против ИИ — поражение
function recordResign(sv) {
  reloadStore();
  const b = bucket(sv.v, sv.lvl);
  b.g++; b.l++; b.rs++; b.cs = 0; b.cu = 0;
  saveStats();
  pushHistory({ t: Date.now(), v: sv.v, m: 'ai', lv: sv.lvl, a: sv.a === X ? 'X' : 'O', r: 'l', n: sv.G.count, mv: sv.G.moves.slice(), d: Math.round(sv.ms / 1000), s: 1 });
}

/* ── Сохранение незаконченной партии (против ИИ и вдвоём) ── */
function saveGame() {
  if (S.mode === 'net' || S.over || screen !== 'game') return;
  store.set(KEY.save, {
    ver: 1, v: S.v, mode: S.mode, lvl: S.lvl, a: S.aSym, mv: S.G.moves.slice(), se: S.series, rd: S.round,
    u: S.undos, h: S.hints, ms: Math.round(activeNow()), ts: Date.now()
  });
}
function loadSave() {
  const s = store.get(KEY.save);
  if (!isObj(s) || s.ver !== 1 || !TT.VARIANTS[s.v] || !['ai', '2p'].includes(s.mode) || (s.a !== X && s.a !== O) || !Array.isArray(s.mv)) return null;
  if (s.mode === 'ai' && !LVL_NAMES[s.lvl]) return null;
  const G = TT.fromMoves(s.v, s.mv);
  if (!G || G.over) return null;
  const se = isObj(s.se) ? { a: nn(s.se.a), d: nn(s.se.d), b: nn(s.se.b) } : { a: 0, d: 0, b: 0 };
  return { v: s.v, mode: s.mode, lvl: s.mode === 'ai' ? s.lvl : settings.lvl, a: s.a, G, series: se, round: Math.max(1, nn(s.rd)), undos: nn(s.u), hints: nn(s.h), ms: nn(s.ms), ts: nn(s.ts) };
}
