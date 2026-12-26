'use strict';
/* ═══ Партия ═══ */
const G = {
  active: false, finalized: false, token: 0,
  n: 4, mode: 'num', slot: '4n', daily: '', practice: false,
  cells: [], start: [], moves: 0, ms: 0, clockAt: 0,
  hints: 0, shown: false, demo: false, won: false, winShown: false,
  art: null, numsUsed: false, opt: 0, started: 0
};
let plan = null;              // план решения для подсказок и показа (F15.makePlan) — продвигается ходами игрока
let hintKey = '';             // позиция, для которой сейчас горит подсказка
const playMs = () => G.ms + (G.clockAt ? now() - G.clockAt : 0);
const ranked = () => !G.practice && !G.shown;
// Время идёт с первого хода, пока партия на экране, не собрана, решение не показано и нет окон
function clockSync() {
  const want = G.active && screen === 'game' && !G.won && !G.shown && G.moves > 0 && !anyOverlay() && !document.hidden;
  if (want && !G.clockAt) G.clockAt = now();
  else if (!want && G.clockAt) { G.ms += now() - G.clockAt; G.clockAt = 0; }
}
const canAct = () => G.active && screen === 'game' && !anyOverlay() && !G.won;

function pickArt() {
  if (settings.art !== 'random') return settings.art;
  const pool = ART_IDS.filter(id => id !== settings.lastArt);
  return pool[Math.floor(Math.random() * pool.length)];
}

function startGame(n, mode, opt) {
  opt = opt || {};
  let cells, daily = '', art = null;
  if (mode === 'daily') { daily = opt.date || todayKey(); n = DAILY_N; cells = F15.scramble(n, dailySeed(daily)); }
  else cells = F15.scramble(n, F15.randomSeed());
  if (mode === 'pic') { art = { id: pickArt(), seed: F15.randomSeed() }; settings.lastArt = art.id; saveSettings(); }
  Object.assign(G, {
    active: true, finalized: false, n, mode, slot: slotOf(n, mode), daily, practice: !!opt.practice,
    cells, start: cells.slice(), moves: 0, ms: 0, clockAt: 0, hints: 0, shown: false, demo: false, won: false,
    art, numsUsed: mode === 'pic' && settings.nums, opt: n === 3 ? F15.ida(cells, 3).path.length : 0, started: Date.now()
  });
  afterLoad();
  saveNow();
}
function loadGame(s) {
  Object.assign(G, s, { active: true, finalized: false, clockAt: 0, demo: false, won: false });
  afterLoad();
}
function afterLoad() {
  G.token++; plan = null; hintKey = ''; idleQ.length = 0; G.winShown = false;
  Solver.cancel(); setBusy(false);
  Vis.clear();                                         // плитки прошлой партии (другой размер или режим) — убрать до раскладки экрана
  closeAll(); showScreen('game');
  boardEl.classList.remove('solved');
  Vis.reset();
  syncHud();
}

// Ход игрока или показа решения: seq — клетки, куда по очереди уходит пустая (одна или несколько плиток)
function doMoves(seq, demo) {
  if (!seq || !seq.length) return false;
  if (busy && !demo) Solver.cancel();                  // позиция меняется — начатый расчёт подсказки уже не нужен
  const step = [];
  for (const p of seq) {
    const before = G.cells, z = before.indexOf(0), v = before[p], after = before.slice();
    after[z] = v; after[p] = 0;
    F15.planAdvance(plan, before, p, after);          // ход по плану — план продвигается
    G.cells = after;
    step.push({ v, to: z });
  }
  G.moves += seq.length;
  clearHint();
  Vis.push(step);
  if (!demo || G.moves % 3 === 0) sfx.move(seq.length);
  clockSync();                                         // время пошло с первого хода
  syncMoves();
  if (F15.isSolved(G.cells)) win();
  else saveSoon();
  return true;
}

// Ввод игрока разрешён? Во время показа решения ход игрока останавливает показ
function inputOk() {
  if (screen !== 'game' || !G.active || anyOverlay()) return false;
  if (G.won) { nudgeState(); return false; }
  if (G.demo) stopDemo(true);
  return true;
}
function tapCell(idx) {
  if (!inputOk()) return;
  const seq = F15.lineMoves(G.cells, G.n, idx);
  if (!seq) { if (idx !== G.cells.indexOf(0)) bump(idx); return; }
  doMoves(seq);
}
function onDir(dir) {
  if (!inputOk()) return;
  const p = F15.dirMove(G.cells, G.n, dir);
  if (p < 0) { nudge(dir); return; }
  doMoves([p]);
}

/* ── Сборка ── */
function win() {
  G.won = true; G.demo = false; clockSync();
  const tok = ++G.token;
  Solver.cancel(); setBusy(false); syncTools(); updateHint();
  const res = recordWin();
  if (!G.shown) KuArcade.finish(G.practice ? 'done' : 'win', res.clean ? { score: res.t, lower: true, mode: G.slot } : {});      // решение показали — не партия
  G.finalized = true;
  store.del(KEY.save(G.slot));
  fillWin(res);                                        // окно итогов заполнено сразу, откроется после салюта
  whenIdle(() => {
    if (G.token !== tok) return;
    boardEl.classList.add('solved');
    if (Vis.last) Vis.last.classList.add('show');
    if (G.shown) sfx.shown(); else { sfx.win(); vib([40, 40, 40, 120]); burst(); }
    if (res.newM || res.newT) sfx.record();
    if (res.ach.length) sfx.ach();
  }, 60);
  // у картинки окно итогов — чуть позже: собранный рисунок с последним кусочком успевает показаться
  whenIdle(() => { if (G.token === tok && G.won) { G.winShown = true; if (screen === 'game' && !anyOverlay()) openOv('ov-win'); } }, G.mode === 'pic' && !G.shown ? 2000 : 1100);
}

// Итог партии → история, статистика, рекорды, достижения
function recordWin() {
  const t = Math.round(playMs()), mv = G.moves, clean = !G.hints && !G.shown && !G.practice;
  const r = rec(G.slot), out = { t, mv, clean, newM: false, newT: false, perfect: false, streak: 0, firstDaily: false, ach: [] };
  if (G.practice) { pushHistory(G.shown ? 'shown' : 'win', t); return out; }
  r.g++; stats.total.g++; stats.total.moves += mv; stats.total.time += t;
  if (G.shown) { r.sh++; stats.total.shown++; saveStats(); pushHistory('shown', t); return out; }
  r.w++; stats.total.w++; stats.total.hints += G.hints;
  if (G.hints) r.wh++;
  else {
    r.cw++; r.an++; r.sm += mv; r.st += t;
    if (!r.bm || mv < r.bm) { out.newM = r.bm > 0; r.bm = mv; }
    if (!r.bt || t < r.bt) { out.newT = r.bt > 0; r.bt = t; }
    r.top.push({ t, mv, d: Date.now() }); r.top.sort((a, b) => a.t - b.t); r.top.length = Math.min(r.top.length, 5);
  }
  if (G.mode === 'daily') {
    const D = stats.daily;
    if (!D.res[G.daily]) {
      D.res[G.daily] = { mv, t, h: G.hints }; D.days++; out.firstDaily = true;
      D.streak = D.last === prevKey(G.daily) ? D.streak + 1 : (D.last === G.daily ? D.streak : 1);
      D.last = G.daily; D.best = Math.max(D.best, D.streak);
      const keys = Object.keys(D.res).sort();
      while (keys.length > 60) delete D.res[keys.shift()];
    }
    out.streak = curStreak();
  }
  out.perfect = G.n === 3 && G.opt > 0 && mv === G.opt;
  saveStats();
  pushHistory('win', t, out);
  // достижения
  const A = id => award(id, out.ach);
  A('first');
  if (G.mode === 'pic') A('picture');
  if (G.mode === 'daily') A('daily');
  if (clean) {
    A('s' + G.n);
    if (G.n === 3 && t < 20000) A('fast3');
    if (G.n === 4 && t < 90000) A('fast4');
    if (G.n === 4 && mv <= 150) A('eco4');
    if (out.perfect) A('perfect3');
    if (G.mode === 'pic' && G.n >= 4 && !G.numsUsed) A('nonum');
  }
  if (curStreak() >= 7 || stats.daily.best >= 7) A('streak7');
  if (sizesSolved() >= 4) A('allsizes');
  if (stats.total.w >= 25) A('vet25');
  return out;
}
function pushHistory(r, t, out) {
  historyData.unshift({ d: Date.now(), n: G.n, m: G.mode, r, mv: G.moves, t: Math.round(t), h: G.hints, p: G.practice ? 1 : 0,
    dt: G.daily || undefined, art: G.art ? G.art.id : undefined, bm: out && out.newM ? 1 : 0, bt: out && out.newT ? 1 : 0, opt: G.opt || 0 });
  if (historyData.length > HISTORY_MAX) historyData.length = HISTORY_MAX;
  store.set(KEY.hist, historyData);
}
// Брошенная партия (новая раскладка поверх, устаревшие пятнашки дня) → история и счётчик партий
function recordQuit(s) {
  if (!s || s.moves <= 0) return;
  const t = Math.round(s.ms || 0);
  historyData.unshift({ d: Date.now(), n: s.n, m: s.mode, r: 'quit', mv: s.moves, t, h: s.hints, p: s.practice ? 1 : 0, dt: s.daily || undefined, art: s.art ? s.art.id : undefined, opt: s.opt || 0 });
  if (historyData.length > HISTORY_MAX) historyData.length = HISTORY_MAX;
  store.set(KEY.hist, historyData);
  if (s.practice) return;
  const r = rec(s.slot);
  r.g++; stats.total.g++; stats.total.moves += s.moves; stats.total.time += t;
  if (s.shown) { r.sh++; stats.total.shown++; }
  stats.total.hints += s.hints;
  saveStats();
}
function finalizeCurrent() {
  if (!G.active || G.finalized || G.won) return;
  G.finalized = true; clockSync();
  recordQuit({ n: G.n, mode: G.mode, slot: G.slot, moves: G.moves, ms: playMs(), hints: G.hints, shown: G.shown, practice: G.practice, daily: G.daily, art: G.art, opt: G.opt });
  store.del(KEY.save(G.slot));
}

// Окно итогов закрыто «Посмотреть поле» — тап по полю или пауза открывают его снова
function nudgeState() {
  if (screen !== 'game' || !G.active || anyOverlay() || !G.won || !G.winShown) return;   // во время салюта — не перебивать
  openOv('ov-win');
}

async function askNewGame() {
  if (!G.active || screen !== 'game' || G.mode === 'daily') return;
  if (!G.won && G.moves > 0) {
    const wasPause = isOpen('ov-pause');
    if (wasPause) closeOv('ov-pause');
    const ok = await confirmDlg('Текущая раскладка будет потеряна — партия попадёт в историю как брошенная.', 'НОВАЯ РАСКЛАДКА?', 'Перемешать', true);
    if (!ok) { if (wasPause && screen === 'game' && G.active) openOv('ov-pause'); return; }
  }
  finalizeCurrent();
  startGame(G.n, G.mode);
}
function playAgain() {
  if (G.mode === 'daily') { startGame(settings.n, settings.mode); return; }
  startGame(G.n, G.mode);
}
function toMenu() {
  if (G.active && !G.won) saveNow();
  G.active = false; G.demo = false; G.token++; idleQ.length = 0;
  Solver.cancel(); setBusy(false); clearHint(); peek(false);
  clockSync();
  Vis.clear();
  showScreen('menu');
}

/* ── Пауза ── */
function pauseInfo() {
  const parts = [`${MODES[G.mode].name} · ${G.n}×${G.n}`, `${fmtN(G.moves)} ${movesWord(G.moves)}`, fmtClock(playMs())];
  if (G.hints) parts.push(`💡 ${G.hints}`);
  if (G.shown) parts.push('решение показано');
  if (G.practice) parts.push('тренировка');
  return parts.join(' · ');
}
function pause() {
  if (screen !== 'game' || !G.active || anyOverlay()) return;
  if (G.won) { nudgeState(); return; }
  $('#pause-info').textContent = pauseInfo();          // показ решения на паузе стоит и продолжится после
  $('#p-new').hidden = G.mode === 'daily';
  openOv('ov-pause');
  saveNow();
}
function resume() { closeOv('ov-pause'); nudgeState(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'game' && G.active && !G.won) pause(); clockSync(); saveNow(); } else clockSync(); });
window.addEventListener('pagehide', () => saveNow());
