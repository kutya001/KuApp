'use strict';
/* ═══ Сохранение партии: отдельный слот на каждое поле и режим ═══ */
let saveT = 0;
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); };
function saveNow() {
  clearTimeout(saveT);
  if (statsDirty) { statsDirty = false; saveStats(); }
  if (!G.active || G.finalized) return;
  store.set(KEY.save(G.slot), {
    v: 1, n: G.n, m: G.mode, c: G.cells, s: G.score, mv: G.moves, seed: G.seed, tg: G.target,
    won: G.won, keep: G.keep, over: G.over, rs: G.reason, u: G.undoLeft, uu: G.undoUsed, p: G.practice, h: G.hist.slice(-20),
    tl: Math.round(G.timeLeft), to: G.timerOn, pm: Math.round(G.playMs), mg: G.merges, cb: G.combo, b0: G.bestAtStart, st: G.started, at: Date.now()
  });
}
// Прочитать и проверить сохранение слота; испорченное — null
function readSave(slot) {
  const o = asObj(store.get(KEY.save(slot), null));
  const n = +slot[0], mode = modeOfCh(slot[1]);
  if (o.v !== 1 || o.n !== n || o.m !== mode || !E2048.validCells(o.c, n)) return null;
  const s = {
    n, mode, slot, cells: o.c.slice(), score: nn(o.s), moves: nn(o.mv),
    seed: Number.isInteger(o.seed) ? o.seed >>> 0 : E2048.randomSeed(),
    target: E2048.TARGETS[n].includes(o.tg) ? o.tg : settings.targets[n],
    won: !!o.won, keep: !!o.keep, over: !!o.over, reason: o.rs === 'time' ? 'time' : (o.over ? 'over' : ''),
    undoLeft: Number.isInteger(o.u) ? clamp(o.u, 0, UNDO_FREE) : UNDO_FREE, undoUsed: nn(o.uu), practice: !!o.p,
    hist: (Array.isArray(o.h) ? o.h : []).filter(x => x && E2048.validCells(x.c, n))
      .map(x => ({ c: x.c.slice(), s: nn(x.s), mv: nn(x.mv), w: !!x.w, k: !!x.k, mg: nn(x.mg), cb: nn(x.cb) })).slice(-UNDO_DEPTH),
    timeLeft: Number.isFinite(o.tl) ? clamp(o.tl, 0, TIMED_MS) : TIMED_MS, timerOn: !!o.to,
    playMs: nn(o.pm), merges: nn(o.mg), combo: nn(o.cb), bestAtStart: nn(o.b0), started: nn(o.st) || Date.now()
  };
  if (mode !== 'classic') { s.hist = []; s.practice = false; }
  if (mode === 'timed') { s.won = false; s.keep = false; if (s.timerOn && s.timeLeft <= 0) { s.over = true; s.reason = 'time'; } }
  else s.timeLeft = TIMED_MS;
  if (!s.over && !E2048.canMove(s.cells, n)) { s.over = true; s.reason = 'over'; }
  return s;
}
const savedGame = slot => { const s = readSave(slot); return s && !s.over && s.moves > 0 ? s : null; };

// Перенос партии прежней версии (gameState2048, поле 4×4 из объектов {value}) в слот «4×4 · Классика»
function migrateOldSave() {
  const raw = store.raw(KEY.oldSave);
  if (raw !== null) {
    try {
      const st = JSON.parse(raw);
      if (store.raw(KEY.save('4c')) === null && st && Array.isArray(st.board) && st.board.length === 4 && !st.gameOver) {
        const cells = [];
        let good = true;
        for (const row of st.board) {
          if (!Array.isArray(row) || row.length !== 4) { good = false; break; }
          for (const d of row) {
            if (d === null) cells.push(0);
            else if (d && Number.isInteger(d.value) && d.value >= 2 && d.value <= 2 ** 30 && (d.value & (d.value - 1)) === 0) cells.push(Math.round(Math.log2(d.value)));
            else good = false;
          }
        }
        const moves = nn(parseInt(st.moves, 10)), score = nn(parseInt(st.score, 10));
        if (good && E2048.validCells(cells, 4) && (moves > 0 || score > 0 || cells.filter(Boolean).length > 2)) {
          const tg = [512, 1024, 2048, 4096, 8192].includes(st.targetValue) ? Math.round(Math.log2(st.targetValue)) : settings.targets[4];
          store.set(KEY.save('4c'), { v: 1, n: 4, m: 'classic', c: cells, s: score, mv: Math.max(1, moves), seed: E2048.randomSeed(), tg,
            won: !!st.gameWon, keep: !!st.keepPlaying, over: false, u: UNDO_FREE, uu: 0, p: false, h: [], pm: 0, mg: 0, cb: 0,
            b0: Number.isFinite(st.bestAtStart) ? nn(st.bestAtStart) : rec('4c').best, st: Date.now(), at: Date.now() });
          const mx = E2048.maxExp(cells);
          if (mx > rec('4c').tile) rec('4c').tile = mx;
          if (mx > stats.total.tile) stats.total.tile = mx;
        }
      }
    } catch (e) {}
  }
  store.del(KEY.oldSave); store.del(KEY.oldIds);
}
// Партии, закончившиеся без итогов (закрыли игру на экране «Игра окончена»), — в статистику; испорченные — убрать
function finalizeStaleSaves() {
  for (const slot of ALL_SLOTS) {
    if (store.raw(KEY.save(slot)) === null) continue;
    const s = readSave(slot);
    if (!s) { store.del(KEY.save(slot)); continue; }
    if (s.over) {
      recordGame(summaryOf(s, s.reason || 'over'));
      if (s.moves >= 10) KuArcade.finish(s.won && !s.practice ? 'win' : 'done', s.practice ? {} : { score: s.score, mode: slot });      // как в finalizeCurrent
      store.del(KEY.save(slot));
    }
  }
}
