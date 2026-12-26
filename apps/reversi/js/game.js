'use strict';
/* ═══ Партия ═══ */
let G = null, gameSeq = 0, endTimer = 0, aiTimer = 0, animUntil = 0, net = null, errAt = 0;
function newG(mode, n, o) {
  return {
    id: ++gameSeq, mode, n, level: o.level || 0, my: o.my || 0, base: null, moves: [], board: E.initialBoard(n), turn: 1,
    over: false, legal: [], last: -1, assisted: !!o.assisted, undos: o.undos || 0, hints: o.hints || 0, t0: Date.now() - (o.el || 0),
    thinking: false, held: -1, sug: -1, sel: -1, cur: -1, kbd: false, recorded: false,
    // сеть: раунд, подтверждённая сервером позиция и число подтверждённых ходов
    round: 0, conf: null, confLen: 0, sending: false, oppLeft: false, broken: false, noticeVer: -1
  };
}
// запись → позиция (с кэшем: одна и та же запись не проигрывается заново при каждом обновлении экрана)
function pos() {
  const key = G.moves.join(',') + '|' + (G.base ? G.base.board.join('') + G.base.turn : '');
  if (G.rpKey !== key) { G.rp = E.replay(G.n, G.moves, G.base); G.rpKey = key; }
  return G.rp;
}
// Позиция из записи ходов
function syncFromMoves() {
  const r = pos();
  G.board = r.board; G.turn = r.over ? 0 : r.turn; G.over = r.over;
  G.last = G.moves.length ? G.moves[G.moves.length - 1] : -1;
  G.legal = G.over ? [] : E.legalMoves(G.board, G.n, G.turn);
  return r;
}
const myMovesCount = () => { if (!G || G.mode === 'hot') return 0; const r = pos(); return r.steps.filter(s => s.by === G.my).length; };

// Может ли человек сейчас ходить с этого устройства
function canAct() {
  if (!G || G.over || screen !== 'game' || anyOpen()) return false;
  if (G.mode === 'ai') return G.turn === G.my && !G.thinking;
  if (G.mode === 'hot') return true;
  if (G.mode === 'net') return !!net && !!net.room && net.room.status === 'playing' && G.turn === G.my && !G.sending && !net.busy && !G.broken;
  return false;
}

function startLocal(mode, o) {
  AI.cancel(); clearTimeout(endTimer); clearTimeout(aiTimer);
  leaveNet();
  closeAll();
  const n = o.n || settings.n;
  let my = 0;
  if (mode === 'ai') my = o.my || (settings.color === 0 ? (Math.random() < 0.5 ? 1 : 2) : settings.color);
  G = newG(mode, n, { level: o.level || settings.level, my, assisted: o.assisted, undos: o.undos, hints: o.hints, el: o.el });
  if (o.moves) G.moves = o.moves.slice();
  view.build(n);
  applyBoardClasses();
  syncFromMoves();
  view.paint(G.board, null);
  showScreen('game');
  updateAll();
  if (mode === 'ai' && !o.moves) toast(my === 1 ? 'Вы играете чёрными — ваш ход первый' : 'Вы играете белыми — первым ходит ИИ', 'good');
  if (o.moves) toast('Партия продолжается', 'good');
  saveGame();
  if (mode === 'ai' && G.turn !== G.my && !G.over) maybeAI();
}

/* ── Ход (против ИИ и вдвоём) ── */
function commitMove(i) {
  const by = G.turn, r = E.play(G.board, G.n, i, by);
  if (!r) return false;
  G.moves.push(i);
  const a = E.after(r.board, G.n, by);
  G.board = r.board; G.turn = a.over ? 0 : a.turn; G.over = a.over; G.last = i;
  G.legal = G.over ? [] : E.legalMoves(G.board, G.n, G.turn);
  G.sug = -1; G.sel = -1;
  const dur = view.paint(G.board, { at: i, lines: r.lines });
  animUntil = nowMs() + dur;
  sfx.put(); sfx.flips(r.flipped, animK()); vib(10);
  if (a.pass) announcePass(3 - by);
  updateAll();
  if (G.over) { recordResult(); scheduleEnd(); return true; }
  saveGame();
  if (G.mode === 'ai' && G.turn !== G.my) maybeAI();
  return true;
}
function announcePass(who) {
  let m;
  if (G.mode === 'ai') m = who === G.my ? 'У вас нет ходов — пас, ходит ИИ' : 'У ИИ нет ходов — пас, снова ваш ход';
  else if (G.mode === 'net') m = who === G.my ? 'У вас нет ходов — пас' : 'У соперника нет ходов — пас, снова ваш ход';
  else m = `${who === 1 ? '⚫ У чёрных' : '⚪ У белых'} нет ходов — пас`;
  toast(m, 'gold', 2600); sfx.pass(); vib([20, 60, 20]);
}

/* ── Ход ИИ: считаем сразу (пока идёт анимация хода игрока), применяем не раньше конца анимации ── */
const MIN_THINK = 450;
function maybeAI() {
  if (!G || G.mode !== 'ai' || G.over || G.turn === G.my || G.thinking) return;
  G.thinking = true; G.held = -1;
  const gid = G.id, ply = G.moves.length, t0 = nowMs();
  updateHUD();
  AI.ask({ board: G.board.slice(), n: G.n, color: G.turn, level: G.level, seed: (Math.random() * 2147483647) | 0 })
    .then(res => {
      if (!G || G.id !== gid || G.moves.length !== ply) return;
      const wait = Math.max(MIN_THINK - (nowMs() - t0), animUntil - nowMs() + 120, 0);
      clearTimeout(aiTimer);
      aiTimer = setTimeout(() => {
        if (!G || G.id !== gid || G.moves.length !== ply) return;
        G.thinking = false;
        if (anyOpen() || screen !== 'game') { G.held = res.move; updateHUD(); return; }    // пауза — ход ждёт
        commitAI(res.move);
      }, wait);
    })
    .catch(err => {
      if (err === 'cancel' || !G || G.id !== gid || G.moves.length !== ply) return;
      // сбой расчёта — случайный законный ход, партия не зависает
      const ms = E.legalMoves(G.board, G.n, G.turn);
      G.thinking = false;
      if (ms.length) commitAI(ms[(Math.random() * ms.length) | 0]);
    });
}
function commitAI(i) {
  if (!G || G.over || G.mode !== 'ai' || G.turn === G.my) return;
  if (!commitMove(i)) { const ms = E.legalMoves(G.board, G.n, G.turn); if (ms.length) commitMove(ms[0]); }
}
// После закрытия окон: ход ИИ, отложенный паузой
function onResume() {
  if (!G || screen !== 'game') return;
  if (G.mode === 'ai' && G.held >= 0 && !G.over && G.turn !== G.my) {
    const m = G.held, gid = G.id;
    clearTimeout(aiTimer);
    aiTimer = setTimeout(() => {
      if (!G || G.id !== gid) return;
      if (anyOpen() || screen !== 'game') { updateHUD(); return; }     // снова пауза — ход ИИ ещё подождёт
      G.held = -1; commitAI(m);
    }, 250);
  }
  else if (G.mode === 'ai' && !G.over && G.turn !== G.my && !G.thinking && !AI.busy()) maybeAI();
  paintMarks();
}

/* ── Отмена хода и подсказка ── */
async function assistOK() {
  if (!G || G.mode !== 'ai' || G.assisted) return true;
  if (!settings.warned) {
    const ok = await KuArcade.confirm('Отмена хода и подсказка делают партию тренировочной: она сохранится в истории, но не войдёт в победы и поражения, серию и достижения.', { title: 'ТРЕНИРОВКА?', ok: 'Понятно, дальше', cancel: 'Отмена' });
    if (!ok) return false;
    settings.warned = true; saveSettings();
  }
  return true;
}
function markAssisted() {
  if (G.mode === 'ai' && !G.assisted) { G.assisted = true; toast('Тренировочная партия — без учёта в статистике', 'gold'); }
}
async function undo() {
  if (!G || G.over || !G.moves.length || G.mode === 'net' || screen !== 'game') return;
  if (G.mode === 'ai') {
    const r = pos();
    let j = -1;
    for (let t = r.steps.length - 1; t >= 1; t--) if (r.steps[t].by === G.my) { j = t - 1; break; }   // индекс последнего своего хода
    if (j < 0) { toast('Нечего отменять'); return; }
    if (!(await assistOK())) return;
    if (!G || G.over) return;
    AI.cancel(); clearTimeout(aiTimer); G.thinking = false; G.held = -1;
    markAssisted(); G.undos++;
    G.moves.length = j;
  } else {
    G.moves.pop();
  }
  G.sug = -1; G.sel = -1;
  syncFromMoves();
  view.paint(G.board, null);
  animUntil = nowMs();
  sfx.click();
  updateAll(); saveGame();
  if (G.mode === 'ai' && G.turn !== G.my && !G.over) maybeAI();
}
async function hint() {
  if (!canAct() || G.mode === 'net') return;
  if (!(await assistOK())) return;
  if (!canAct()) return;
  markAssisted(); G.hints++;
  const gid = G.id, ply = G.moves.length;
  $('btn-hint').disabled = true;
  $('g-sub').textContent = 'ИЩУ ЛУЧШИЙ ХОД…';
  AI.ask({ board: G.board.slice(), n: G.n, color: G.turn, level: 5, hint: true, time: 800, nodes: 600000, seed: 1 })
    .then(res => {
      if (!G || G.id !== gid || G.moves.length !== ply || res.move < 0) return;
      G.sug = res.move;
      let m = `💡 Лучший ход: ${E.sqName(G.n, res.move)}`;
      if (res.exact) m += res.score > 0 ? ` — точный расчёт: победа (+${res.score})` : res.score < 0 ? ` — точный расчёт: поражение (${res.score})` : ' — точный расчёт: ничья';
      toast(m, 'gold', 3200); sfx.hint();
      paintMarks(); saveGame();
    })
    .catch(() => {})
    .then(() => { $('btn-hint').disabled = false; updateHUD(); });
}

/* ── Конец партии: учёт, история, достижения ── */
function margins(f, me) {
  const my = me === 1 ? f.fb : f.fw, op = me === 1 ? f.fw : f.fb;
  return { my, op, res: my > op ? 'w' : my < op ? 'l' : 'd' };
}
function recordResult(abandoned) {
  if (!G || G.recorded) return;
  G.recorded = true;
  const n = G.n, f = E.finalScore(G.board);
  const dur = Math.round((Date.now() - G.t0) / 1000);
  let res = 'd';
  const corners = [0, n - 1, n * n - n, n * n - 1];
  if (G.mode === 'ai') {
    const m = margins(f, G.my);
    res = abandoned ? 'l' : m.res;
    const k = `ai:${n}:${G.level}`, r = stats.by[k] || (stats.by[k] = blankAI());
    if (G.assisted) r.a++;
    else {
      r.g++; r[res]++;
      if (res === 'w') { r.cur++; r.best = Math.max(r.best, r.cur); r.top = Math.max(r.top, m.my - m.op); } else r.cur = 0;
      if (res === 'w') { stats.total.streak++; stats.total.bestStreak = Math.max(stats.total.bestStreak, stats.total.streak); } else stats.total.streak = 0;
      bumpLegacy(res);
    }
  } else if (G.mode === 'hot') {
    const k = `hot:${n}`, r = stats.by[k] || (stats.by[k] = blankHot());
    r.g++; r[f.winner === 1 ? 'b' : f.winner === 2 ? 'w' : 'd']++;
    res = f.winner === 1 ? 'w' : f.winner === 2 ? 'l' : 'd';            // для вдвоём: w — победили чёрные
  } else if (G.mode === 'net') {
    const m = margins(f, G.my);
    res = m.res;
    if (net && !abandoned) net.result(res === 'd' ? -1 : res === 'w' ? G.my - 1 : 2 - G.my);
    const k = `net:${n}`, r = stats.by[k] || (stats.by[k] = blankNet());
    r.g++; r[res]++;
  }
  stats.total.games++;
  if (!abandoned) stats.sizes[n] = 1;
  saveStats();
  const opp = G.mode === 'net' && net && net.room ? String(net.room.players[2 - G.my] || '') : '';
  // у брошенной партии — фактический счёт на поле (пустые клетки никому не отдаются)
  addHistory({ t: Date.now(), m: G.mode, n, lv: G.level, me: G.my, b: f.b, w: f.w, fb: abandoned ? f.b : f.fb, fw: abandoned ? f.w : f.fw, res, a: G.assisted ? 1 : 0,
    ab: abandoned ? 1 : 0, mv: G.broken ? null : G.moves.slice(), bs: G.base ? G.base.board.slice() : undefined, bt: G.base ? G.base.turn : undefined,
    opp: opp.slice(0, 32), dur });
  clearSave();
  if (abandoned) return;
  if (G.mode === 'ai') KuArcade.finish(G.assisted ? 'done' : { w: 'win', l: 'loss', d: 'draw' }[res]);
  // достижения
  const clean = G.mode === 'ai' && !G.assisted;
  const mine = G.mode === 'net' || clean;
  if (clean && res === 'w') {
    award('first_win');
    if (G.level >= 2) award('beat_' + G.level);
    if (G.my === 2 && G.level >= 3) award('white');
  }
  if (mine && corners.every(c => G.board[c] === G.my)) award('corners');
  if (mine && res === 'w' && (G.my === 1 ? f.w : f.b) === 0) award('wipeout');
  if (stats.total.streak >= 5) award('streak5');
  if (mine && res === 'd') award('draw');
  if (G.mode === 'hot') award('hot');
  if (G.mode === 'net') { award('net'); if (res === 'w') award('net_win'); }
  if (E.SIZES.every(s => stats.sizes[s])) award('sizes');
  if (stats.total.games >= 50) award('games50');
}
function scheduleEnd() {
  clearTimeout(endTimer);
  const wait = Math.max(animUntil - nowMs(), 0) + 650;
  endTimer = setTimeout(showEnd, wait);
}
function showEnd() {
  if (!G || screen !== 'game') return;
  const f = E.finalScore(G.board), n = G.n;
  const title = $('end-title');
  let t = 'НИЧЬЯ', cls = '', sub = '', snd = 'draw';
  if (G.mode === 'ai') {
    const m = margins(f, G.my);
    if (m.res === 'w') { t = 'ПОБЕДА!'; cls = 'win'; sub = `Вы обыграли ${LV_GEN[G.level]} (${n}×${n})`; snd = 'win'; }
    else if (m.res === 'l') { t = 'ПОРАЖЕНИЕ'; cls = 'lose'; sub = `${lvName(G.level)} оказался сильнее`; snd = 'lose'; }
    else sub = 'Поровну фишек';
    if (G.assisted) sub += ' · тренировочная партия';
  } else if (G.mode === 'hot') {
    if (f.winner) { t = f.winner === 1 ? 'ПОБЕДА ЧЁРНЫХ' : 'ПОБЕДА БЕЛЫХ'; cls = 'win'; snd = 'win'; }
    sub = f.winner ? 'Вдвоём на одном экране' : 'Поровну фишек';
  } else {
    const m = margins(f, G.my);
    const oppName = net && net.room ? (net.room.players[2 - G.my] || 'Соперник') : 'Соперник';
    if (m.res === 'w') { t = 'ПОБЕДА!'; cls = 'win'; sub = `Вы обыграли: ${oppName}`; snd = 'win'; }
    else if (m.res === 'l') { t = 'ПОРАЖЕНИЕ'; cls = 'lose'; sub = `Победил ${oppName}`; snd = 'lose'; }
    else sub = 'Поровну фишек';
  }
  title.textContent = t; title.className = cls;
  $('end-sub').textContent = sub;
  $('end-score').innerHTML = `<i class="dot b"></i>${fmtScore(f.fb)} : ${fmtScore(f.fw)}<i class="dot w"></i>`;
  $('end-note').textContent = f.e ? `Пустых клеток: ${f.e} — ${f.winner ? 'отданы победителю' : 'поделены поровну'} (на поле ${f.b} : ${f.w})` : '';
  const pr = pos();
  const passes = pr.steps.filter(s => s.pass).length;
  const corners = [0, n - 1, n * n - n, n * n - 1];
  const myC = G.mode === 'hot' ? null : corners.filter(c => G.board[c] === G.my).length;
  let rows = `<div>Ходов<b>${G.moves.length}</b></div>`;
  if (myC !== null) rows += `<div>Ваших углов<b>${myC} из 4</b></div>`;
  if (passes) rows += `<div>Пасов<b>${passes}</b></div>`;
  if (G.mode === 'ai' && !G.assisted) {
    const r = aiRec(n, G.level);
    rows += `<div>${lvName(G.level)} · ${n}×${n}<b>${r.w}–${r.l}${r.d ? '–' + r.d : ''}</b></div>`;
    if (r.cur >= 2) rows += `<div>Серия побед<b>${r.cur}</b></div>`;
  }
  $('end-stats').innerHTML = rows;
  $('btn-again').hidden = G.mode === 'net' && (G.oppLeft || !net);
  $('btn-again').textContent = G.mode === 'net' ? 'Новая партия для обоих' : 'Играть снова';
  $('btn-swap').hidden = G.mode !== 'ai';
  $('btn-review').hidden = G.broken && !G.moves.length;
  closeAll();
  openOv('ov-end');
  sfx[snd](); vib(snd === 'win' ? [30, 50, 30, 50, 80] : 60);
}
const fmtScore = v => Number.isInteger(v) ? String(v) : String(v).replace('.', ',');

/* ── Сохранение незаконченной партии (против ИИ и вдвоём) ── */
function saveGame() {
  if (!G || G.mode === 'net' || G.over || G.recorded) return;
  if (!G.moves.length) { clearSave(); return; }               // нечего продолжать (новая партия или всё отменено)
  store.set(KEYS.save, { v: 1, m: G.mode, n: G.n, lv: G.level, me: G.my, mv: G.moves.slice(), a: G.assisted ? 1 : 0, u: G.undos, h: G.hints, el: Date.now() - G.t0, at: Date.now() });
}
function clearSave() { store.del(KEYS.save); }
function loadSave() {
  const s = asObj(store.get(KEYS.save, null));
  if (s.v !== 1 || !['ai', 'hot'].includes(s.m) || !E.SIZES.includes(s.n) || !Array.isArray(s.mv) || !s.mv.every(Number.isInteger)) return null;
  if (s.m === 'ai' && (!(Number.isInteger(s.lv) && s.lv >= 1 && s.lv <= 5) || ![1, 2].includes(s.me))) return null;
  const r = E.replay(s.n, s.mv);
  if (!r.ok || r.over) return null;
  return { m: s.m, n: s.n, lv: s.lv, me: s.me, mv: s.mv, a: !!s.a, u: nat(s.u), h: nat(s.h), el: nat(s.el), board: r.board };
}
function continueSaved() {
  const s = loadSave();
  if (!s) { clearSave(); refreshMenu(); return; }
  startLocal(s.m, { n: s.n, level: s.lv, my: s.me, moves: s.mv, assisted: s.a, undos: s.u, hints: s.h, el: s.el });
}
// Начать новую партию вместо сохранённой: недоигранная честная партия против ИИ (4+ своих хода) — поражение
async function confirmReplace() {
  const s = loadSave();
  const live = G && !G.over && !G.recorded && G.mode !== 'net' && screen === 'game';
  if (live) saveGame();
  const cur = live ? { m: G.mode, a: G.assisted, my: G.my } : s ? { m: s.m, a: s.a, my: s.me } : null;
  if (!cur) return true;
  let myCnt = 0;
  if (cur.m === 'ai') {
    if (live) myCnt = myMovesCount();
    else { const r = E.replay(s.n, s.mv); myCnt = r.steps.filter(x => x.by === s.me).length; }
  }
  const penal = cur.m === 'ai' && !cur.a && myCnt >= 4;
  const msg = penal ? 'Недоигранная партия против ИИ будет засчитана как поражение.' : 'Недоигранная партия будет удалена.';
  const ok = await KuArcade.confirm(msg, { title: 'НОВАЯ ПАРТИЯ?', ok: 'Начать новую', cancel: 'Отмена', danger: penal });
  if (!ok) return false;
  if (penal) {
    if (!live) { G = newG('ai', s.n, { level: s.lv, my: s.me }); G.moves = s.mv.slice(); syncFromMoves(); }
    recordResult(true);
  }
  clearSave();
  return true;
}
