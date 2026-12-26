'use strict';
/* ═══ Партия ═══ */
const G = {
  active: false, finalized: false, token: 0,
  n: 4, mode: 'classic', slot: '4c', target: 11, seed: 0,
  cells: [], ids: [], score: 0, moves: 0, merges: 0, combo: 0,
  won: false, keep: false, over: false, reason: '',
  undoLeft: UNDO_FREE, undoUsed: 0, practice: false, hist: [],
  timeLeft: TIMED_MS, timerOn: false, playMs: 0, started: 0,
  bestAtStart: 0, bestShown: 0, toastBest: false, lastSec: 0
};
let tileId = 0;
const newId = () => ++tileId;
const canPlay = () => G.active && screen === 'game' && !anyOverlay() && !G.over && !(G.won && !G.keep);

// сводка партии для статистики и истории (подходит и для G, и для прочитанного сохранения)
const summaryOf = (s, reason) => ({ n: s.n, mode: s.mode, score: s.score, maxE: E2048.maxExp(s.cells), moves: s.moves,
  playMs: s.mode === 'timed' ? Math.max(0, TIMED_MS - s.timeLeft) : s.playMs,          // «На время» — сколько прошло по часам
  won: s.won, practice: s.practice, undoUsed: s.undoUsed, merges: s.merges, reason });

function recordGame(sm) {
  if (!sm || sm.moves <= 0) return;
  historyData.unshift({ d: Date.now(), n: sm.n, m: sm.mode, s: sm.score, e: sm.maxE, mv: sm.moves, t: Math.round(sm.playMs), r: sm.reason, w: !!sm.won, p: !!sm.practice, u: nn(sm.undoUsed) });
  if (historyData.length > HISTORY_MAX) historyData.length = HISTORY_MAX;
  store.set(KEY.hist, historyData);
  if (sm.practice) return;                      // тренировка — только в историю
  const r = rec(slotOf(sm.n, sm.mode)), T = stats.total;
  r.g++; if (sm.won) r.w++;
  r.sum += sm.score; r.moves += sm.moves; r.time += Math.round(sm.playMs);
  r.dist[sm.maxE] = (r.dist[sm.maxE] || 0) + 1;
  r.best = Math.max(r.best, sm.score); r.tile = Math.max(r.tile, sm.maxE);
  T.g++; T.moves += sm.moves; T.time += Math.round(sm.playMs); T.merges += nn(sm.merges); T.tile = Math.max(T.tile, sm.maxE);
  saveStats();
  if (sm.reason === 'over' || sm.reason === 'time') award('first_game');
  if (T.g >= 25) award('games25');
  if (sizesWith128() >= 4) award('all_sizes');
}

// Закрыть текущую партию: статистика, история, сохранение удаляется (один раз)
function finalizeCurrent(reason) {
  if (!G.active || G.finalized) return;
  G.finalized = true;
  recordGame(summaryOf(G, reason));
  // цель собрана — победа, даже если дальше ушли; без неё считаем только доигранную партию
  if (G.moves >= 10 && (G.won || reason !== 'quit')) KuArcade.finish(G.won && !G.practice ? 'win' : 'done', G.practice ? {} : { score: G.score, mode: G.slot });
  store.del(KEY.save(G.slot));
}

function startGame(n, mode) {
  const slot = slotOf(n, mode), seed = E2048.randomSeed(), cells = E2048.newBoard(n, seed);
  Object.assign(G, {
    active: true, finalized: false, n, mode, slot, target: settings.targets[n], seed, cells, ids: cells.map(e => (e ? newId() : 0)),
    score: 0, moves: 0, merges: 0, combo: 0, won: false, keep: false, over: false, reason: '',
    undoLeft: UNDO_FREE, undoUsed: 0, practice: false, hist: [],
    timeLeft: TIMED_MS, timerOn: false, playMs: 0, started: Date.now(), bestAtStart: rec(slot).best, toastBest: false, lastSec: 0
  });
  G.token++; idleQ.length = 0;
  closeAll(); showScreen('game');
  Vis.reset(G.cells, G.ids, true);
  syncHud(); saveNow();
}

function loadGame(s) {
  Object.assign(G, s, { active: true, finalized: false, ids: s.cells.map(e => (e ? newId() : 0)), toastBest: s.bestAtStart > 0 && s.score > s.bestAtStart, lastSec: 0 });
  G.token++; idleQ.length = 0;
  closeAll(); showScreen('game');
  Vis.reset(G.cells, G.ids, true);
  syncHud();
  if (G.won && !G.keep && G.mode !== 'timed') showWin(true);
  else if (G.mode === 'timed' && G.timerOn) { $('#pause-info').textContent = pauseInfo(); openOv('ov-pause'); }   // время пойдёт после «Продолжить»
}

// Ход: логика сразу, анимация — в очередь
function doMove(dir) {
  if (!canPlay()) return false;
  const r = E2048.move(G.cells, G.n, dir);
  if (!r.moved) { nudge(dir); return false; }
  if (G.mode === 'classic') { G.hist.push({ c: G.cells.slice(), s: G.score, mv: G.moves, w: G.won, k: G.keep, mg: G.merges, cb: G.combo }); if (G.hist.length > UNDO_DEPTH) G.hist.shift(); }
  const N = G.n * G.n, ids = new Array(N).fill(0);
  const step = { slides: [], gone: [], born: [], spawn: null, gained: r.gained, score: 0, moves: 0, won: false, maxE: 0 };
  for (const p of r.paths) { const id = G.ids[p.from]; step.slides.push({ id, to: p.to }); if (p.merge) step.gone.push(id); else ids[p.to] = id; }
  for (const b of r.born) { const id = newId(); ids[b.at] = id; step.born.push({ id, at: b.at, e: b.e }); }
  G.moves++; G.score += r.gained; G.merges += r.merges; if (r.merges > G.combo) G.combo = r.merges;
  const sp = E2048.spawn(r.cells, G.seed, G.moves);      // новая плитка — только после хода, который что-то сдвинул
  if (sp) { r.cells[sp.at] = sp.e; const id = newId(); ids[sp.at] = id; step.spawn = { id, at: sp.at, e: sp.e }; }
  G.cells = r.cells; G.ids = ids;
  if (G.mode === 'timed' && !G.timerOn) G.timerOn = true;   // время пошло с первого хода
  const topE = r.born.reduce((m, b) => Math.max(m, b.e), 0);
  const justWon = G.mode !== 'timed' && !G.won && topE >= G.target;
  if (justWon) G.won = true;
  step.score = G.score; step.moves = G.moves; step.won = G.won; step.maxE = E2048.maxExp(G.cells);
  Vis.push(step);
  progress(r);
  if (!E2048.canMove(G.cells, G.n)) endGame('over');
  else if (justWon) { const tok = G.token; whenIdle(() => { if (G.token === tok && G.won && !G.keep && !G.over) showWin(); }, 260); }
  updateUndo();
  saveSoon();
  return true;
}

// Рекорды (сразу, вне тренировки) и достижения
let statsDirty = false;
function progress(r) {
  if (G.practice) return;
  const mx = E2048.maxExp(G.cells), rr = rec(G.slot);
  if (G.score > rr.best) {
    rr.best = G.score; statsDirty = true;
    if (!G.toastBest && G.bestAtStart > 0) { G.toastBest = true; sfx.record(); toast('🏆 Новый рекорд!', 'gold'); }
  }
  if (mx > rr.tile) { rr.tile = mx; statsDirty = true; }
  if (mx > stats.total.tile) { stats.total.tile = mx; statsDirty = true; }
  for (const [e, id] of [[8, 't256'], [9, 't512'], [10, 't1024'], [11, 't2048'], [12, 't4096'], [13, 't8192']]) if (mx >= e) award(id);
  if (G.n === 3 && mx >= 8) award('small256');
  if (G.mode === 'hard' && G.n === 4 && mx >= 11) award('hard2048');
  if (G.mode === 'timed') { if (mx >= 9) award('timed512'); if (G.score >= 3000) award('timed3000'); }
  if (r.merges >= 5) award('combo5');
  if (G.moves >= 1000) award('marathon');
  if (mx >= 7 && sizesWith128() >= 4) award('all_sizes');
}

function endGame(reason) {
  if (G.over) return;
  G.over = true; G.reason = reason;
  const tok = ++G.token;
  if (G.mode !== 'classic') finalizeCurrent(reason);   // без отмены партия закрыта сразу; в классике — когда игрок уйдёт с итогов
  saveNow();
  updateUndo();
  whenIdle(() => {
    if (G.token !== tok || !G.over) return;
    if (reason === 'time') sfx.timeUp(); else sfx.over();
    vib([60, 40, 60]);
    if (screen === 'game' && !anyOverlay()) { fillOver(); openOv('ov-over'); }
  }, reason === 'time' ? 300 : 650);
}

// Если партия окончена или ждёт ответа «цель собрана», а окно закрыто — открыть его снова
function nudgeState() {
  if (screen !== 'game' || !G.active || anyOverlay()) return;
  if (G.over) { fillOver(); openOv('ov-over'); }
  else if (G.won && !G.keep && G.mode !== 'timed') showWin(true);
}

function showWin(quiet) {
  $('#win-sub').textContent = `Плитка ${V(G.target)} собрана за ${fmt(G.moves)} ${plural(G.moves, 'ход', 'хода', 'ходов')}`;
  $('#win-score').textContent = fmt(G.score);
  if (!quiet) { sfx.win(); vib([40, 40, 40, 120]); burst(); }
  if (screen === 'game' && !anyOverlay()) openOv('ov-win');
}
function continueAfterWin() {
  G.keep = true;
  closeOv('ov-win');
  syncHud(); saveSoon();
  if (!E2048.canMove(G.cells, G.n)) endGame('over');
}

async function undo() {
  if (!G.active || G.mode !== 'classic' || screen !== 'game') return;
  const fromOver = G.over && isOpen('ov-over');
  if (!fromOver && anyOverlay()) return;
  if (!G.hist.length) { sfx.bump(); return; }
  if (!G.practice && G.undoLeft <= 0) {
    const ok = await confirmDlg(`Бесплатные отмены закончились — ${UNDO_FREE} за партию. Отменить ход всё равно? Партия станет тренировкой: без рекордов, статистики и достижений.`, 'ТРЕНИРОВКА?', '↶ Отменить ход');
    if (!ok || !G.active || !G.hist.length) return;
    G.practice = true;
    toast('🎓 Тренировка: отмены без ограничений, без рекордов', '', 2400);
  }
  const h = G.hist.pop();
  if (!G.practice) G.undoLeft--;
  G.undoUsed++;
  Object.assign(G, { cells: h.c.slice(), score: h.s, moves: h.mv, won: h.w, keep: h.k, merges: h.mg, combo: h.cb, over: false, reason: '' });
  G.ids = G.cells.map(e => (e ? newId() : 0));
  G.token++; idleQ.length = 0;
  closeOv('ov-over'); closeOv('ov-win');
  Vis.reset(G.cells, G.ids, false);
  syncHud(); saveSoon(); sfx.undo();
}

async function askNewGame() {
  if (!G.active || screen !== 'game') return;
  if (!G.over && G.moves > 0) {
    const wasPause = isOpen('ov-pause');
    if (wasPause) closeOv('ov-pause');
    const ok = await confirmDlg('Текущая партия будет завершена и попадёт в статистику.', 'НОВАЯ ИГРА?', 'Начать заново', true);
    if (!ok) { if (wasPause && screen === 'game' && G.active) openOv('ov-pause'); return; }
  }
  finalizeCurrent(G.over ? G.reason : 'quit');
  startGame(G.n, G.mode);
}

function toMenu() {
  if (G.active) { if (G.over) finalizeCurrent(G.reason); else saveNow(); }
  G.active = false; G.token++; idleQ.length = 0;
  Vis.clear();
  showScreen('menu');
}

/* ── Пауза ── */
function pauseInfo() {
  const parts = [`${MODES[G.mode].name} · ${G.n}×${G.n}`, `счёт ${fmt(G.score)}`];
  if (G.mode === 'timed') parts.push(G.timerOn ? `осталось ${fmtClock(G.timeLeft)}` : 'время ещё не пошло');
  if (G.practice) parts.push('тренировка');
  return parts.join(' · ');
}
function pause() {
  if (screen !== 'game' || !G.active || anyOverlay()) return;
  if (G.over || (G.won && !G.keep && G.mode !== 'timed')) { nudgeState(); return; }
  $('#pause-info').textContent = pauseInfo();
  openOv('ov-pause');
  saveNow();
}
function resume() { closeOv('ov-pause'); nudgeState(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'game' && G.active && !G.over) pause(); saveNow(); } });
window.addEventListener('pagehide', () => saveNow());
