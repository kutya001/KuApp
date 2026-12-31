'use strict';
/* ═══ ДУЭЛЬ: по очереди в общее поле (вдвоём или по сети через KuNet) ═══ */
const isDuelNet = () => !!(G && G.duel && G.duel.net && G.duel.net.room);
function duelCanMove() {
  const D = G && G.duel;
  if (!D || G.over) return false;
  if (!D.net) return true;
  return !D.busy && !!D.net.room && D.net.room.status === 'playing' && D.net.room.turn === D.me;
}
// сколько областей (строк, столбцов, блоков, …) заполнила цифра в клетке i
function unitsDone(board, i) {
  const geo = G.P.geo; let k = 0;
  for (const u of geo.cellUnits[i]) if (geo.kinds[u] !== 'cage' && Array.from(geo.units[u]).every(j => board[j])) k++;
  return k;
}
function duelName(seat) {
  const D = G.duel;
  return D.names[seat] + (D.net && seat === D.me ? ' (вы)' : '');
}
function updateDuelHud() {
  const D = G.duel;
  $('hud-n1').textContent = duelName(0); $('hud-n2').textContent = duelName(1);
  $('hud-n1').title = duelName(0); $('hud-n2').title = duelName(1);
  $('hud-s1').textContent = D.sc[0]; $('hud-s2').textContent = D.sc[1];
  $('hud-p1').classList.toggle('on', !G.over && D.turn === 0);
  $('hud-p2').classList.toggle('on', !G.over && D.turn === 1);
  const nm = s => `<b${s === 1 ? ' class="p2"' : ''}>${esc(D.names[s])}</b>`;
  let t;
  if (G.over) t = 'Партия окончена';
  else if (D.net && D.net.room && D.net.room.status === 'closed') t = 'Соперник вышел';
  else if (D.net) t = D.busy ? 'Отправка хода…' : D.turn === D.me ? `<b${D.me === 1 ? ' class="p2"' : ''}>Ваш ход</b> — выберите клетку и цифру` : `Ход: ${nm(D.turn)}…`;
  else t = `Ход: ${nm(D.turn)} — выберите клетку и цифру`;
  $('turn-line').innerHTML = t;
}
function duelMove(i, d) {
  const D = G.duel;
  if (!duelCanMove()) { if (D.net) toast(D.busy ? 'Ход отправляется…' : 'Сейчас ход соперника'); return; }
  if (G.board[i]) { toast('Клетка уже занята'); return; }
  if (d < 1 || d > G.n) return;
  const seat = D.turn, ok = d === G.P.sol[i];
  let pts = -5, units = 0;
  if (ok) {
    G.board[i] = d; D.own[i] = seat + 1;
    units = unitsDone(G.board, i); pts = 10 + 5 * units;
    sfx.place(); fx(i, 'pop'); waveUnits(i);
  } else {
    sfx.error(); buzz(60); fx(i, 'bad');
    G.flash = { i, d }; setTimeout(() => { if (G && G.flash && G.flash.i === i) { G.flash = null; render(); } }, 700);
  }
  D.sc[seat] += pts;
  D.last = { i, d, ok, by: seat, pts };
  D.turn = 1 - seat;
  // ход сделан — выбор снимается (повторный тап не уйдёт следующему игроку); вдвоём — короткая пауза от двойного тапа
  G.sel = -1; G.lock = 0;
  if (!D.net) D.cool = performance.now() + 400;
  toast(ok ? `${D.names[seat]}: +${pts}${units ? ` · заполнено областей: ${units}` : ''}` : `${D.names[seat]}: мимо, −5`, ok ? 'good' : 'bad', 1600);
  const finished = G.board.every(v => v);
  popStat(seat ? 'hud-s2' : 'hud-s1');
  if (D.net) { sendDuel(finished); return; }
  afterChange(true);
  if (finished) duelEnd();
}
function duelInit(vid, diff, names, net) {
  return { names, sc: [0, 0], turn: 0, own: null, net: net || null, me: net ? net.seat : -1, busy: false, round: net ? net.room.round : 1,
           last: null, vid, diff, conf: null, cool: 0, seenVer: -1 };
}
async function startDuelLocal(vid, diff) {
  leaveDuel();
  const D = duelInit(vid, diff, ['Игрок 1', 'Игрок 2'], null);
  const ok = await launch({ mode: 'duel', vid, diff, duel: D }, () => Gen.make(vid, diff, randSeed(), 'fg'));
  if (ok) toast('Первым ходит Игрок 1', 'good');
}
async function duelAgain() {
  if (!G || !G.duel) return;
  const D = G.duel;
  if (!D.net) { startDuelLocal(D.vid, D.diff); return; }
  if (!D.net.room || D.net.room.status === 'closed') { toMenu(); return; }
  const round0 = D.round, tok = ++startToken;
  closeAll();
  launchFrom = 'ov-dend';                                     // «Отмена» вернёт к итогу партии, комната остаётся
  $('gen-sub').textContent = 'Подбираем новую головоломку';
  open('ov-gen');
  try {
    const p = await Gen.make(D.vid, D.diff, randSeed(), 'fg');
    if (tok !== startToken) return;
    close('ov-gen'); launchFrom = null;
    // пока готовили, соперник мог начать новый раунд — тогда он уже на экране
    if (!isDuelNet() || G.duel !== D || D.net.room.round !== round0) return;
    const r = await D.net.reset(duelStateFor(p, null, [0, 0], null), round0 % 2, round0);
    if (isDuelNet() && G.duel === D) applyRoom(r);
  } catch (e) {
    if (tok !== startToken) return;
    close('ov-gen'); launchFrom = null;
    if (isDuelNet() && G.duel === D && G.over) open('ov-dend');
    if (isDuelNet()) toast('Не удалось начать: ' + (e && e.message || e), 'bad');
  }
}
function duelStateFor(p, board, sc, last, own) {
  const N2 = p.n * p.n;
  return { v: 1, p, b: board || p.puz, o: own || '0'.repeat(N2), sc, last };
}
function startDuelNet(vid, diff) {
  if (!window.KuNet) { toast('Сетевая игра недоступна', 'bad'); return; }
  leaveDuel();
  // лобби — сразу; головоломку готовит только создатель комнаты (вошедшему она приходит вместе с комнатой)
  KuNet.openLobby({
    game: 'sudoku', title: 'СУДОКУ · ДУЭЛЬ', meta: { label: labelOf(vid, diff) },
    initialState: () => Gen.make(vid, diff, randSeed(), 'fg').then(p => duelStateFor(p, null, [0, 0], null)),
    onStart: sess => beginNetDuel(sess),
    onClose: () => syncClock()
  });
  syncClock();
}

/* Состояние комнаты приходит от другого клиента — проверяется целиком: головоломка (E.load), исходные цифры на месте,
 * поставленные цифры верны и у каждой есть хозяин, счёт — целые числа. Внутри раунда принимается только ход соперника
 * по правилам: прежнее поле не тронуто, новых цифр не больше одной (его), очки — +10 и +5 за область или −5, ход — наш. */
function parseDuelState(st) {
  if (!st || typeof st !== 'object' || st.v !== 1) return null;
  let P;
  try { P = E.load(st.p); } catch (e) { return null; }
  const N2 = P.N2;
  if (typeof st.b !== 'string' || st.b.length !== N2 || !/^[0-9]+$/.test(st.b)) return null;
  if (typeof st.o !== 'string' || st.o.length !== N2 || !/^[0-2]+$/.test(st.o)) return null;
  if (!Array.isArray(st.sc) || st.sc.length !== 2 || !st.sc.every(x => Number.isInteger(x) && Math.abs(x) < 1e5)) return null;
  const b = Uint8Array.from(st.b, Number), o = Uint8Array.from(st.o, Number);
  for (let i = 0; i < N2; i++) {
    if (P.puz[i]) { if (b[i] !== P.puz[i] || o[i]) return null; }
    else if (b[i] ? b[i] !== P.sol[i] || !o[i] : o[i]) return null;
  }
  return { P, b, o, sc: st.sc.slice() };
}
const puzKey = p => [p.vid, p.puz, p.sol, p.reg || '', JSON.stringify(p.cages || null)].join('|');
function duelAccept(S) {
  const D = G.duel;
  G.board.set(S.b); D.own.set(S.o); D.sc = S.sc.slice();
  D.conf = { b: Uint8Array.from(S.b), o: Uint8Array.from(S.o), sc: S.sc.slice() };
}
const sameAsConf = S => { const C = G.duel.conf; return S.sc[0] === C.sc[0] && S.sc[1] === C.sc[1] && S.b.every((v, i) => v === C.b[i]) && S.o.every((v, i) => v === C.o[i]); };
// ход mover по правилам относительно подтверждённого состояния; → клетка хода (−1 — промах) или null
function duelMoveOf(S, mover) {
  const C = G.duel.conf;
  let added = -1;
  for (let i = 0; i < G.N2; i++) {
    if (C.b[i]) { if (S.b[i] !== C.b[i] || S.o[i] !== C.o[i]) return null; continue; }
    if (S.b[i]) { if (added >= 0 || S.o[i] !== mover + 1) return null; added = i; }
  }
  if (S.sc[1 - mover] !== C.sc[1 - mover]) return null;
  const exp = added >= 0 ? 10 + 5 * unitsDone(S.b, added) : -5;
  return S.sc[mover] === C.sc[mover] + exp ? added : null;
}
let errAt = 0;
function beginNetDuel(sess) {
  try {
    const S = parseDuelState(sess.room && sess.room.state);
    if (!S) throw new Error('комната с неизвестной или испорченной головоломкой');
    closeAll();
    const D = duelInit(S.P.vid, S.P.diff, sess.room.players.slice(0, 2), sess);
    setupGame({ mode: 'duel', vid: S.P.vid, diff: S.P.diff, duel: D }, sess.room.state.p, null);
    duelAccept(S);
    D.turn = sess.room.turn === 1 ? 1 : 0; D.seenVer = sess.room.ver;
    sess.onUpdate = room => applyRoom(room);
    sess.onClosed = () => onDuelClosed();
    sess.onError = () => { if (Date.now() - errAt > 8000) { errAt = Date.now(); toast('Нет связи с сервером…', 'bad'); } };
    showScreen('game');
    sess.startPolling();
    toast(D.turn === D.me ? 'Вы ходите первым' : 'Первым ходит соперник', 'good');
  } catch (e) {
    sess.onUpdate = sess.onClosed = sess.onError = null;
    try { sess.leave(); } catch (x) {}
    if (G && G.duel && G.duel.net === sess) G.duel.net = null;
    toMenu();
    toast('Не удалось начать дуэль: ' + (e && e.message || e), 'bad', 3500);
  }
}
// новое состояние комнаты → поле
function applyRoom(room) {
  if (!isDuelNet() || !room) return;
  if (room.status === 'closed') { onDuelClosed(); return; }
  const D = G.duel, S = parseDuelState(room.state);
  if (!S) { duelBroken(); return; }
  if (room.round !== D.round || puzKey(S.P.p) !== puzKey(G.packed)) {
    // новый раунд: своя проверка хода не нужна (могли войти, когда соперник уже сходил)
    clearTimeout(endTimer); closeAll();
    const nd = duelInit(S.P.vid, S.P.diff, room.players.slice(0, 2), D.net);
    setupGame({ mode: 'duel', vid: S.P.vid, diff: S.P.diff, duel: nd }, room.state.p, null);
    layout();
    duelAccept(S);
    nd.turn = room.turn === 1 ? 1 : 0; nd.round = room.round; nd.seenVer = room.ver;
    afterChange(true); syncClock();
    toast(nd.turn === nd.me ? 'Новая партия — ваш ход' : 'Новая партия — первым ходит соперник', 'good');
    if ((room.status === 'finished' || G.board.every(v => v)) && !G.over) duelEnd();
    return;
  }
  const mover = 1 - D.me;
  if (D.sent && !sameAsConf(S)) {
    // мой ход сервер принял, а ответ до нас не дошёл: в комнате этот ход, а может, уже и ответный
    const was = D.conf; D.conf = D.sent;
    if (!sameAsConf(S) && duelMoveOf(S, mover) === null) D.conf = was; else D.sent = null;
  }
  const C = D.conf;
  if (!sameAsConf(S)) {
    const lm = room.state.last, at = duelMoveOf(S, mover);
    if (at === null || !(room.lastMove && room.lastMove.by === mover) || (room.status === 'playing' && room.turn !== D.me)) { duelBroken(); return; }
    const pts = S.sc[mover] - C.sc[mover];
    duelAccept(S);
    if (at >= 0) { fx(at, 'pop'); sfx.place(); }
    else {
      sfx.error();
      const wi = lm && Number.isInteger(lm.i) && lm.i >= 0 && lm.i < G.N2 && !G.board[lm.i] ? lm.i : -1, wd = lm && Number.isInteger(lm.d) && lm.d >= 1 && lm.d <= G.n ? lm.d : 0;
      if (wi >= 0 && wd) { fx(wi, 'bad'); G.flash = { i: wi, d: wd }; setTimeout(() => { if (G && G.flash && G.flash.i === wi) { G.flash = null; render(); } }, 900); }
    }
    toast(at >= 0 ? `Соперник: +${pts}` : 'Соперник ошибся: −5', at >= 0 ? '' : 'good', 1500);
    popStat(mover ? 'hud-s2' : 'hud-s1');
  } else duelAccept(S);                                       // то же, что подтверждено (откат своего неотправленного хода)
  D.turn = room.turn === 1 ? 1 : 0;
  D.round = room.round; D.busy = false; D.seenVer = room.ver;
  afterChange(true);
  if ((room.status === 'finished' || G.board.every(v => v)) && !G.over) duelEnd();
}
function sendDuel(finished) {
  const D = G.duel;
  D.busy = true;
  D.sent = { b: Uint8Array.from(G.board), o: Uint8Array.from(D.own), sc: D.sc.slice() };      // ответ может потеряться, а ход — дойти
  afterChange(true);
  const st = duelStateFor(G.packed, Array.from(G.board).join(''), D.sc.slice(), D.last, Array.from(D.own).join(''));
  D.net.move(st, D.turn, D.last, finished)
    .then(room => {
      if (!isDuelNet() || G.duel !== D) return;
      D.busy = false; D.seenVer = room.ver; D.sent = null;
      D.conf = { b: Uint8Array.from(G.board), o: Uint8Array.from(D.own), sc: D.sc.slice() };
      afterChange(true);
      if (finished && !G.over) duelEnd();
    })
    .catch(e => {
      if (!isDuelNet() || G.duel !== D) return;
      D.busy = false;
      if (/устарело/.test(e.message)) { toast('Синхронизация…'); return; }   // свежее состояние уже применено
      toast('Ход не отправлен: ' + e.message, 'bad');
      applyRoom(D.net.room);                                // откат к подтверждённому состоянию — ход можно повторить
    });
}
const duelScoreHTML = () => `<span class="a">${G.duel.sc[0]}<small>${esc(duelName(0))}</small></span><i>:</i><span class="b">${G.duel.sc[1]}<small>${esc(duelName(1))}</small></span>`;
function duelEnd() {
  if (!G || !G.duel) return;
  G.over = true;
  syncClock();
  const D = G.duel, [a, b] = D.sc;
  if (D.net) D.net.result(a === b ? -1 : a > b ? 0 : 1);
  let title, sub = '', good;
  if (a === b) { title = 'НИЧЬЯ'; good = true; }
  else {
    const w = a > b ? 0 : 1;
    if (D.net) { good = w === D.me; title = good ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ'; }
    else { good = true; title = 'ПОБЕДИЛ ' + D.names[w].toUpperCase(); }
    sub = `Разница — ${Math.abs(a - b)} очк.`;
  }
  (good ? sfx.win : sfx.lose)();
  afterChange(true);
  clearTimeout(endTimer);
  endTimer = setTimeout(() => {
    $('dend-title').textContent = title;
    $('dend-title').className = good ? 'win' : 'lose';
    $('dend-score').innerHTML = duelScoreHTML();
    $('dend-sub').textContent = sub + (D.net ? ' Новая партия — с новой головоломкой той же версии.' : '');
    $('dend-again').hidden = false;
    open('ov-dend');
  }, 900);
}
function onDuelClosed() {
  if (!isDuelNet()) return;
  clearTimeout(endTimer);
  G.over = true;
  closeAll();
  afterChange(true);
  $('dend-title').textContent = 'СОПЕРНИК ВЫШЕЛ'; $('dend-title').className = '';
  $('dend-score').innerHTML = duelScoreHTML();
  $('dend-sub').textContent = 'Партия прервана';
  $('dend-again').hidden = true;
  open('ov-dend');
}
// состояние комнаты не прошло проверку — дальше партию не ведём
function duelBroken() {
  if (!isDuelNet() || G.over) return;
  clearTimeout(endTimer);
  G.over = true;
  closeAll();
  afterChange(true);
  $('dend-title').textContent = 'ОШИБКА СИНХРОНИЗАЦИИ'; $('dend-title').className = 'lose';
  $('dend-score').innerHTML = duelScoreHTML();
  $('dend-sub').textContent = 'Состояние комнаты не прошло проверку — партия остановлена.';
  $('dend-again').hidden = true;
  open('ov-dend');
}
function leaveDuel() {
  if (G && G.duel && G.duel.net) {
    const s = G.duel.net;
    s.onUpdate = s.onClosed = s.onError = null;
    s.leave();
    G.duel.net = null;
  }
}
window.addEventListener('pagehide', () => { if (isDuelNet()) G.duel.net.leaveBeacon(); });
$('dend-again').onclick = () => duelAgain();
$('dend-menu').onclick = () => toMenu();

/* ── Кнопки меню и инструментов ── */
$('btn-continue').onclick = () => continueGame();
$('btn-daily').onclick = () => { AudioSys.init(); startDaily(true); };
$('btn-new').onclick = () => { AudioSys.init(); openPicker('new'); };
$('btn-camp').onclick = () => { AudioSys.init(); openCamp(); };
$('btn-duel').onclick = () => { AudioSys.init(); openPicker('duel'); };
$('btn-stats').onclick = () => { renderStats(); open('ov-stats'); };
$('btn-settings').onclick = () => openSettings(null);
$('btn-rules').onclick = () => openRules(null);
$('btn-undo').onclick = () => undo();
$('btn-redo').onclick = () => redo();
$('btn-erase').onclick = () => erase();
$('btn-notes').onclick = () => toggleNotes();
$('btn-auto').onclick = () => autoNotes();
$('btn-hint').onclick = () => showHint();

/* ── Клавиатура ── */
document.addEventListener('keydown', e => {
  const k = e.key, code = e.code;
  if (document.querySelector('.ku-dialog') || document.querySelector('.kn-ov')) return;
  if (k === 'Tab') {                                          // Tab не уходит под открытое окно
    const ov = OVERLAYS.map(id => $(id)).filter(o => o.classList.contains('open')).pop();
    if (!ov) return;
    const f = focusables(ov), at = f.indexOf(document.activeElement);
    if (!f.length) { e.preventDefault(); return; }
    if (e.shiftKey ? at <= 0 : at < 0 || at === f.length - 1) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    return;
  }
  if (e.repeat && !/^Arrow/.test(k)) return;                 // зажатая клавиша не ставит цифру снова и снова
  if (k === 'Escape') {
    if (isOpen('ov-rules')) closeRules();
    else if (isOpen('ov-settings')) $('settings-ok').click();
    else if (isOpen('ov-new')) close('ov-new');
    else if (isOpen('ov-camp')) close('ov-camp');
    else if (isOpen('ov-stats')) close('ov-stats');
    else if (isOpen('ov-pause')) resume();
    else if (G && G.hint) closeHint();
    else if (screen === 'game' && !anyOverlay()) openPause();
    return;
  }
  if (screen !== 'game' || !G) return;
  if (code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey) { if (isOpen('ov-pause')) resume(); else openPause(); return; }
  if (anyOverlay() || G.over || G.paused) return;
  if (G.hint && (k === 'Enter' || code === 'NumpadEnter')) { e.preventDefault(); applyHint(); return; }
  if ((e.ctrlKey || e.metaKey) && code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if ((e.ctrlKey || e.metaKey) && code === 'KeyY') { e.preventDefault(); redo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  let d = -1;
  if (/^(Digit|Numpad)[1-9]$/.test(code)) d = +code.slice(-1);
  else if (/^[1-9]$/.test(k)) d = +k;
  if (d > 0) { e.preventDefault(); if (d <= G.n) { if (G.hint) closeHint(); if (e.shiftKey && !G.duel) place(d, true); else place(d); } return; }
  if (k === 'Backspace' || k === 'Delete' || code === 'Digit0' || code === 'Numpad0') { e.preventDefault(); erase(); return; }
  if (code === 'KeyN') { toggleNotes(); return; }
  if (code === 'KeyA') { autoNotes(); return; }
  if (code === 'KeyU' || code === 'KeyZ') { undo(); return; }
  if (code === 'KeyY') { redo(); return; }
  if (code === 'KeyH') { showHint(); return; }
  const dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  if (dir) {
    e.preventDefault();
    const n = G.n;
    if (G.sel < 0) { select(((n / 2) | 0) * n + ((n / 2) | 0)); return; }
    const r = Math.min(n - 1, Math.max(0, ((G.sel / n) | 0) + dir[0])), c = Math.min(n - 1, Math.max(0, G.sel % n + dir[1]));
    select(r * n + c);
  }
});

/* ── Фон и сворачивание: пауза и сохранение ── */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (G && !G.duel) openPause(); saveNow(); }
  syncClock();
});
window.addEventListener('pagehide', saveNow);

/* ── Перенос данных прежней версии игры (рекорды свободной игры и незаконченная партия) ── */
function migrateOld() {
  if (settings.migrated) return;
  settings.migrated = true;
  try {
    const fr = asObj(store.get('sudoku_free', {}));
    [0, 1, 2].forEach(d => {
      const b = Array.isArray(fr.best) ? fr.best[d] : 0, w = Array.isArray(fr.solved) ? fr.solved[d] : 0;
      if (!(b > 0) && !(w > 0)) return;
      const st = statOf('classic', d);
      if (b > 0) st.b = st.b ? Math.min(st.b, Math.floor(b)) : Math.floor(b);
      if (w > 0) { st.w += Math.floor(w); st.p += Math.floor(w); st.t += Math.floor(w) * (b > 0 ? Math.floor(b) : 0); }
    });
    const os = store.get('sudoku_save', null);
    if (os && os.v === 1 && !store.get(KEYS.save, null)) {
      const OLD_DIFF = [0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2];
      const diff = os.mode === 'CAMPAIGN' ? OLD_DIFF[os.lvl] : os.d;
      if ([0, 1, 2].includes(diff) && typeof os.p === 'string') {
        const p = { gv: E.GEN_VERSION, vid: 'classic', diff, n: 9, puz: os.p, sol: os.s, reg: null, cages: null, tier: diff + 1, clues: (os.p.match(/[1-9]/g) || []).length };
        E.load(p);
        store.set(KEYS.save, { v: 2, mode: 'normal', date: null, p, b: os.b, n: os.n, h: os.h, m: os.m | 0, hc: Math.max(0, 3 - (os.hl | 0)), c: 0, t: os.t | 0 });
        if (!loadSave()) store.del(KEYS.save);
      }
    }
  } catch (e) {}
  saveStats(); saveSettings();
}

/* ── Старт ── */
migrateOld();
showScreen('menu');
// запас для последней выбранной версии — пока игрок в меню
setTimeout(() => refillPool(settings.vid, settings.diff), 2500);
if (window.KuNet) KuNet.entry({ open: () => startDuelNet(settings.dvid, settings.ddiff), start: beginNetDuel });

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
async function askLeaveDuel() {
  if (await KuArcade.confirm('Соперник увидит, что вы вышли, дуэль прервётся.', { title: 'ВЫЙТИ ИЗ ДУЭЛИ?', ok: 'Выйти', cancel: 'Остаться', danger: true }) && screen === 'game') $('btn-quit').click();
}
window.kuBack = () => {
  const lobby = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop();      // окно игры по сети: «Отменить» или «Назад»
  if (lobby) lobby.click();
  else if (genBusy || isOpen('ov-gen')) $('gen-cancel').click();
  else if (isOpen('ov-rules')) closeRules();
  else if (isOpen('ov-settings')) $('settings-ok').click();
  else if (isOpen('ov-new')) close('ov-new');
  else if (isOpen('ov-camp')) close('ov-camp');
  else if (isOpen('ov-stats')) close('ov-stats');
  else if (screen !== 'game') return false;
  else if (isOpen('ov-pause')) {
    if (isDuelNet() && !G.over) askLeaveDuel(); else $('btn-quit').click();
  } else if (anyOverlay()) toMenu();                        // итог
  else if (G && G.hint) closeHint();
  else { openPause(); if (!isOpen('ov-pause')) toMenu(); }
  return true;
};
