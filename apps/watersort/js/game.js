'use strict';
/* ═══ Фоновые вычисления кусками (решатель, генератор) — интерфейс не подвисает ═══ */
const jobs = {};
function runJob(slot, it, done) {
  cancelJob(slot);
  const job = { timer: 0 };
  jobs[slot] = job;
  const tick = () => {
    if (jobs[slot] !== job) return;
    const t0 = performance.now();
    try {
      for (;;) {
        const x = it.next();
        if (x.done) { delete jobs[slot]; done(x.value); return; }
        if (performance.now() - t0 > 8) break;
      }
    } catch (e) { delete jobs[slot]; console.warn('ws job', slot, e); done(null); return; }
    job.timer = setTimeout(tick, 0);
  };
  tick();
}
function cancelJob(slot) { if (jobs[slot]) { clearTimeout(jobs[slot].timer); delete jobs[slot]; } }
const SOLVE_O = { limit: 40000, wlimit: 40000, slice: 100 };

/* ═══ Партия ═══ */
const G = {
  mode: 'level', id: 1, lv: null, P: null, start: null, hist: [], sec: 0,
  hintsLeft: 3, hintsUsed: 0, undos: 0, extra: false, over: true, busy: false,
  sel: null, cursor: -1, per: 1, ver: 0,
  plan: null,       // { at: ходов сделано, path: [[f, t], …] } — решение из текущей позиции
  solv: [],         // solv[i]: решаема ли позиция после i ходов (true / false / не знаем)
  dead: false, hint: null, hintWait: false, fresh: -1
};
const HINTS = 3;
let lastTap = { i: -1, t: 0 }, suppressClickUntil = 0;     // двойной тап; подавление «клика» после удержания
const achQueue = []; let achTimer = 0, achCollect = null;   // тосты достижений; achCollect — собираем для окна победы
const modeTitle = () => G.mode === 'level' ? 'УРОВЕНЬ ' + G.id : G.mode === 'daily' ? 'ГОЛОВОЛОМКА ДНЯ' : 'СВОБОДНАЯ ИГРА';
const specText = lv => `${lv.colors} ${plural(lv.colors, 'цвет', 'цвета', 'цветов')}, ${lv.empty === 1 ? '1 пустая' : '2 пустые'}, ${lv.cap} ${plural(lv.cap, 'слой', 'слоя', 'слоёв')}` +
  (lv.hidden === 2 ? ', всё под «?»' : lv.hidden === 1 ? ', часть под «?»' : '');

function setBusy(on, text) {
  G.busy = on;
  $('gen').hidden = !on;
  if (text) $('gen-text').textContent = text;
  if (on) { G.P = null; render(); stickyMsg(''); }
  updateHUD();
}

// Запуск: уровень кампании (из таблицы — мгновенно), головоломка дня, свободная игра
function startLevel(n, fresh) {
  if (!isUnlocked(n)) return;
  const sv = !fresh && saves.level && saves.level.id === n ? saves.level : null;
  prepare('level', n);
  setBusy(true, 'Готовлю уровень…');
  runJob('gen', WSE.campaignIter(n, { slice: 100 }), lv => beginGame(lv, sv));
}
function startDaily() {
  const dk = today();
  const sv = saves.daily && saves.daily.id === dk ? saves.daily : null;
  prepare('daily', dk);
  setBusy(true, 'Готовлю головоломку дня…');
  runJob('gen', WSE.dailyIter(dk, { slice: 100 }), lv => beginGame(lv, sv));
}
function startFree(spec, seed, sv) {
  const p = WSE.parseSpec(spec);
  if (!p) return;
  seed = seed || ('ws-free-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36));
  prepare('free', seed);
  G.freeSpec = spec;
  setBusy(true, 'Готовлю головоломку…');
  runJob('gen', WSE.generateIter(p, seed, 3, 50, { slice: 100 }), lv => beginGame(lv, sv || null));
}
function prepare(mode, id) {
  AudioSys.init();
  finishAnim();
  cancelJob('check'); cancelJob('back');
  OVERLAYS.forEach(o => $(o).classList.remove('open'));
  paused = false;
  G.mode = mode; G.id = id; G.lv = null; G.P = null; G.over = true; G.sel = null; G.cursor = -1;
  stickyMsg('');
  showScreen('game');
  $('g-title').textContent = modeTitle();
}

function beginGame(lv, sv) {
  if (!lv) { setBusy(false); stickyMsg('Не удалось подготовить головоломку — попробуйте ещё раз', 'bad'); return; }
  G.lv = lv;
  G.start = { cap: lv.cap, tubes: lv.tubes.map(t => t.slice()), hid: lv.hid.slice() };
  resetAttempt();
  // продолжение сохранённой партии: переигрываем ходы по правилам (испорченное сохранение — отбрасываем)
  if (sv) {
    let okSave = true;
    if (sv.x) { G.extra = true; WSE.addTube(G.P); }
    for (const [f, t] of sv.mv) {
      const hidF = G.P.hid[f] | 0, k = WSE.pour(G.P, f, t);
      if (!k) { okSave = false; break; }
      G.hist.push({ f, t, k, hidF });
    }
    if (okSave && !WSE.isSolved(G.P)) {
      G.sec = sv.sec; G.hintsLeft = Math.min(HINTS, sv.h); G.undos = sv.u; G.hintsUsed = sv.hu;
      G.plan = null; G.solv = [true];
      KuArcade.toast('Продолжаем с того места, где остановились', 'top', 1800);
    } else resetAttempt();
  }
  setBusy(false);
  layoutTubes();
  render();
  updateHUD();
  const intro = introText();
  if (intro) stickyMsg(intro, 'gold');
  scheduleCheck();
  saveGame();
}

// Новая попытка той же головоломки (↻)
function resetAttempt() {
  G.P = WSE.clonePos(G.start);
  G.hist = []; G.sec = 0; G.hintsLeft = HINTS; G.hintsUsed = 0; G.undos = 0; G.extra = false;
  G.over = false; G.sel = null; G.hint = null; G.hintWait = false; G.dead = false; G.fresh = -1;
  markHintWait(false);
  G.plan = G.lv.path ? { at: 0, path: G.lv.path.map(m => m.slice()) } : null;
  G.solv = [true];
  G.ver++;
}

// Подсказка-знакомство с новой механикой
const FIRST = (() => {
  const L = WSE.LEVELS, f = re => L.findIndex(s => re.test(s)) + 1;
  return { one: f(/\/1[sa]?$/), some: f(/s$/), all: f(/a$/), cap5: f(/\/5\//) };
})();
function introText() {
  if (G.mode !== 'level') return G.lv.hidden ? 'Слои «?» откроются, когда окажутся сверху.' : '';
  const n = G.id;
  if (n === 1) return 'Тап по пробирке, затем по другой — жидкость перельётся. Соберите каждый цвет в свою пробирку.';
  if (n === 2) return 'Пустые пробирки — запас для манёвра. Лить можно в пустую или на тот же цвет.';
  if (n === FIRST.one) return 'Всего одна пустая пробирка — продумывайте ходы заранее.';
  if (n === FIRST.some) return 'Новое: слои «?» скрыты — цвет откроется, когда слой окажется сверху.';
  if (n === FIRST.all) return 'Теперь скрыто всё, кроме верхних слоёв.';
  if (n === FIRST.cap5) return 'Новое: в пробирке 5 слоёв.';
  return '';
}

/* ── Ход ── */
const REASONS = {
  empty: 'Пробирка пуста — выберите ту, где есть жидкость',
  full: 'Эта пробирка уже полная',
  color: 'Сверху другой цвет — лить можно только на такой же или в пустую',
  done: 'Пробирка собрана и закрыта ✓'
};
function canAct() { return screen === 'game' && !G.over && !paused && !G.busy && !anyOverlay(); }

function tapTube(i, viaKey) {
  if (!canAct() || !G.P || i < 0 || i >= G.P.tubes.length) return;
  // остальные переливания продолжают течь; в пробирку, куда ещё льётся, можно доливать
  finishAnim(i, G.sel !== null && G.sel !== i);
  if (!viaKey && G.cursor >= 0) { G.cursor = -1; render(); }
  const now = performance.now(), dbl = !viaKey && settings.autopour && lastTap.i === i && now - lastTap.t < 320;
  lastTap = { i, t: now };
  const tube = G.P.tubes[i];
  if (G.sel === null) {
    if (!tube.length) return reject(i, 'empty');
    if (WSE.isComplete(tube, G.P.cap)) return reject(i, 'done', true);
    setSel(i); sfx.select();
    if (viaKey) render();
    return;
  }
  if (G.sel === i) {
    if (dbl) { lastTap = { i: -1, t: 0 }; autoPour(i); return; }
    setSel(null);
    if (viaKey) render();
    return;
  }
  const f = G.sel;
  const why = WSE.pourBlock(G.P, f, i);
  if (why) { setSel(null); reject(i, why); return; }
  doPour(f, i);
}
function reject(i, why, soft) {
  sfx.error(); vib(30);
  msg(REASONS[why] || 'Так перелить нельзя', soft ? 'good' : 'bad', 1900);
  if (G.cursor >= 0) render();
  shake(i);
}

function doPour(f, t) {
  const P = G.P, src = P.tubes[f], color = src[src.length - 1], before = P.tubes[t].length, hidF = P.hid[f] | 0;
  const k = WSE.pour(P, f, t);
  if (!k) return false;
  G.hist.push({ f, t, k, hidF });
  G.ver++;
  G.sel = null; G.hint = null; G.dead = false;
  if (G.hintWait) { G.hintWait = false; markHintWait(false); }
  if (sticky) stickyMsg('');
  // план решателя: ход по плану — сдвигаем, иначе пересчитаем в фоне
  if (G.plan && G.plan.at === G.hist.length - 1 && G.plan.path.length && G.plan.path[0][0] === f && G.plan.path[0][1] === t) {
    G.plan.path.shift(); G.plan.at++;
  } else G.plan = null;
  G.solv.length = G.hist.length;
  G.solv[G.hist.length] = G.plan ? true : undefined;
  stats.pours++;
  sfx.pour(k); vib(12);
  const won = WSE.isSolved(P);
  if (won) G.over = true;                     // ввод блокируется сразу, окно победы — после анимации
  const filled = WSE.isComplete(P.tubes[t], P.cap);
  updateHUD();
  saveGame();
  render([f, t]);                             // снять выбор и подсказку с остальных пробирок
  animatePour(f, t, COLORS[color], k, before, () => {
    const full = filled && WSE.isComplete(P.tubes[t], P.cap);
    if (won) finishAnim();
    if (full) G.fresh = t;
    render();
    if (full) burst(t);
    if (filled && !won) { sfx.complete(); vib(40); }
    if (won) { winWave(); onWin(); }
    else scheduleCheck();
  });
  return true;
}

// Авто-перелив: верхний слой — в лучшую подходящую пробирку (свой цвет и хватает места > свой цвет > пустая)
function autoPour(i) {
  if (!canAct()) return;
  finishAnim(i);
  const P = G.P, t = P.tubes[i];
  if (!t.length) return reject(i, 'empty');
  if (WSE.isComplete(t, P.cap)) return reject(i, 'done', true);
  const run = WSE.runLen(t), uniform = run === t.length;
  let best = -1, bestScore = -1;
  P.tubes.forEach((b, j) => {
    if (j === i || !WSE.pourAmount(P, i, j)) return;
    let s;
    if (!b.length) { if (uniform) return; s = 1; }
    else s = 10 + (P.cap - b.length >= run ? 5 : 0) + b.length;
    if (s > bestScore) { bestScore = s; best = j; }
  });
  G.sel = null;
  if (best < 0) { render(); sfx.error(); msg('Этот слой некуда перелить', 'bad', 1800); shake(i); return; }
  finishAnim(best, true);
  doPour(i, best);
}

function undo(steps) {
  finishAnim();
  if (screen !== 'game' || G.over || G.busy || paused || anyOverlay()) return;
  if (!G.hist.length) { msg('Отменять нечего', '', 1400); return; }
  steps = Math.min(steps || 1, G.hist.length);
  const one = steps === 1 ? G.hist[G.hist.length - 1] : null;
  for (let s = 0; s < steps; s++) {
    const h = G.hist.pop(), a = G.P.tubes[h.t], b = G.P.tubes[h.f];
    for (let i = 0; i < h.k; i++) b.push(a.pop());
    G.P.hid[h.f] = h.hidF;
    G.undos++; stats.undos++;
  }
  G.ver++;
  G.sel = null; G.hint = null; G.plan = null; G.fresh = -1;
  G.dead = G.solv[G.hist.length] === false;
  if (G.hintWait) { G.hintWait = false; markHintWait(false); }
  stickyMsg('');
  sfx.undo();
  render(); if (one) animateUndo(one.f, one.t, one.k); updateHUD(); saveGame(); saveStats();
  scheduleCheck();
}

async function askRestart() {
  finishAnim();
  if (screen !== 'game' || G.busy || !G.lv || paused || anyOverlay()) return;
  if (!G.over && G.hist.length) {
    const ok = await KuArcade.confirm('Начать заново? Ходы этой попытки будут сброшены.', { title: 'ЗАНОВО?', ok: '↻ Заново', cancel: 'Отмена' });
    if (!ok) return;
  }
  restart();
}
function restart() {
  finishAnim();
  if (!G.lv) return;
  OVERLAYS.forEach(o => $(o).classList.remove('open'));
  paused = false;
  resetAttempt();
  stats.restarts++; saveStats();
  stickyMsg('');
  shownStart = null;                          // пробирки появляются заново
  layoutTubes(); render(); updateHUD(); saveGame();
  scheduleCheck();
}

async function addExtraTube() {
  finishAnim();
  if (!canAct()) return;
  if (G.extra) { msg('Пробирку можно добавить только один раз за попытку', 'bad', 2000); return; }
  const ok = await KuArcade.confirm('Добавить пустую пробирку? Решать станет проще, но за эту попытку — не больше ★★.', { title: '＋ ПРОБИРКА', ok: 'Добавить', cancel: 'Отмена' });
  if (!ok || !canAct() || G.extra) return;
  WSE.addTube(G.P);
  G.extra = true; G.ver++;
  G.sel = null; G.hint = null; G.plan = null; G.dead = false;
  // с лишней пробиркой решаемые позиции остаются решаемыми, про остальные — не знаем
  G.solv = G.solv.map(v => v === true ? true : undefined);
  stats.tubes++; saveStats();
  stickyMsg('');
  layoutTubes(); render(); updateHUD(); saveGame();
  scheduleCheck();
}

/* ── Решатель в фоне: после каждого хода проверяем позицию (план для подсказки, поиск тупика) ── */
function scheduleCheck() {
  cancelJob('check');
  if (!G.P || G.over) return;
  const L = G.hist.length, ver = G.ver;
  if (G.plan && G.plan.at === L) { G.solv[L] = true; if (G.hintWait) showHint(); return; }
  const tubes = G.P.tubes.map(t => t.slice());
  runJob('check', WSE.solveIter(tubes, G.P.cap, SOLVE_O), res => {
    if (G.ver !== ver || G.over || !res) { if (G.hintWait && G.ver === ver) hintFallback(); return; }
    if (res.status === 'solved') {
      G.solv[L] = true;
      G.plan = { at: L, path: res.path };
      // уровень из таблицы: решатель в фоне подтверждает минимум
      if (L === 0 && !G.extra && res.optimal && G.lv.opt !== res.path.length) { console.warn('ws: минимум таблицы', G.lv.opt, '≠', res.path.length); G.lv.opt = res.path.length; updateHUD(); }
      if (G.hintWait) showHint();
    } else if (res.status === 'unsolvable') {
      G.solv[L] = false;
      onDeadEnd();
    } else if (G.hintWait) hintFallback();
  });
}

// Тупик: ищем последнюю решаемую позицию назад по истории и предлагаем вернуться к ней
function onDeadEnd() {
  G.dead = true;
  G.hintWait = false; markHintWait(false);
  const L = G.hist.length, ver = G.ver;
  const offer = j => {
    if (G.ver !== ver) return;
    const back = L - j;
    sfx.error(); vib([30, 40, 30]);
    stickyMsg('Тупик: из этой позиции решения нет.', 'bad', { text: '↶ Отменить ' + movesWord(back), fn: () => undo(back) });
  };
  // ближайшая назад позиция, про которую известно, что она решаема (начальная — всегда);
  // позиции, которые не успели проверить (быстрые ходы), проверяем решателем по очереди
  let j = L - 1;
  while (j > 0 && G.solv[j] === false) j--;
  if (j <= 0 || G.solv[j] === true) return offer(Math.max(0, j));
  const hist = G.hist.slice(), extra = G.extra;
  runJob('back', (function* () {
    for (; j > 0; j--) {
      if (G.solv[j] === true) return j;
      if (G.solv[j] === false) continue;
      const p = WSE.clonePos(G.start);
      if (extra) WSE.addTube(p);
      for (let i = 0; i < j; i++) WSE.pour(p, hist[i].f, hist[i].t);
      const r = yield* WSE.solveIter(p.tubes, p.cap, SOLVE_O);
      if (r && r.status === 'solved') { G.solv[j] = true; return j; }
      if (r && r.status === 'unsolvable') G.solv[j] = false;
    }
    return 0;
  })(), jj => offer(jj || 0));
}

/* ── Подсказка: первый ход кратчайшего решения из текущей позиции ── */
function doHint() {
  finishAnim();
  if (!canAct()) return;
  if (G.dead) { sfx.error(); setMsg(sticky ? sticky.text : 'Тупик', 'bad', sticky && sticky.btn); return; }
  if (G.hintsLeft <= 0) { msg('Подсказки на эту попытку закончились. ↻ — новая попытка с тремя подсказками', 'bad', 2600); return; }
  if (G.hint) { msg(`💡 Перелейте из ${G.hint.f + 1} в ${G.hint.t + 1}`, 'gold', 2400); return; }
  const L = G.hist.length;
  if (G.plan && G.plan.at === L && G.plan.path.length) { showHint(); return; }
  G.hintWait = true; markHintWait(true);
  if (!jobs.check) scheduleCheck();
}
function markHintWait(on) { $('btn-hint').classList.toggle('wait', on); }
function showHint() {
  G.hintWait = false; markHintWait(false);
  if (G.over || !G.plan || !G.plan.path.length) return;
  const [f, t] = G.plan.path[0];
  G.hintsLeft--; G.hintsUsed++; stats.hints++; saveStats();
  G.hint = { f, t };
  G.sel = null;
  sfx.hint();
  render(); updateHUD(); saveGame();
  msg(`💡 Перелейте из ${f + 1} в ${t + 1}`, 'gold', 3200);
}
// решатель не уложился в лимит (очень редко) — подсказываем «разумный» ход без гарантии
function hintFallback() {
  G.hintWait = false; markHintWait(false);
  const mv = WSE.strMoves(WSE.tubesToStr(G.P.tubes), G.P.cap).sort((a, b) => b[3] - a[3] || b[2] - a[2])[0];
  if (!mv) { msg('Ходов нет — отмените ход ↶', 'bad', 2400); return; }
  G.plan = { at: G.hist.length, path: [[mv[0], mv[1]]] };
  showHint();
  G.plan = null;
}

/* ── Победа ── */
function onWin() {
  cancelJob('check'); cancelJob('back');
  const lv = G.lv, moves = G.hist.length, stars = WSE.starsFor(lv, moves, G.extra);
  const optimal = moves <= lv.opt && !G.extra, pure = !G.undos && !G.hintsUsed && !G.extra;
  stats.solved++;
  if (G.mode === 'level') stats.solvedLv++; else if (G.mode === 'daily') stats.solvedDaily++; else stats.solvedFree++;
  if (stars === 3) stats.perfect++;
  if (optimal) stats.optimal++;
  if (pure) stats.noHelp++;
  saveStats();
  delete saves[G.mode]; writeSaves();
  let title = 'РЕШЕНО!', note = '', newBest = false, nextLabel = '', prev = null;
  // рекорд — ходы на уровне; повтор уже решённой головоломки — просто партия
  const again = G.mode === 'level' ? progress.lv[G.id] : G.mode === 'daily' ? daily.done[G.id] : null;
  KuArcade.finish(again ? 'done' : 'win', G.mode === 'level' && !G.extra ? { score: moves, lower: true, mode: 'уровень ' + G.id } : {});
  if (G.mode === 'level') {
    const n = G.id;
    prev = progress.lv[n] || null;
    const r = prev ? Object.assign({}, prev) : { s: 0, m: 0, t: 0 };
    newBest = !!(prev && prev.m && moves < prev.m);
    r.s = Math.max(r.s, stars); r.m = r.m ? Math.min(r.m, moves) : moves; r.t = r.t ? Math.min(r.t, G.sec) : G.sec;
    progress.lv[n] = r; saveProgress();
    if (n === NLV && doneCount() === NLV) { title = 'ВСЕ УРОВНИ ПРОЙДЕНЫ!'; note = '👑 Вы — Великий алхимик!'; }
    else if (n % PER === 0 && !prev) {
      title = 'ГЛАВА ПРОЙДЕНА!';
      const ch = WSE.CHAPTERS[n / PER];
      note = ch ? `Открыта глава ${n / PER + 1}: ${ch.icon} ${ch.name}` : '';
    }
    nextLabel = n < NLV ? 'Следующий уровень →' : '';
  } else if (G.mode === 'daily') {
    title = 'ГОЛОВОЛОМКА ДНЯ РЕШЕНА!';
    const dk = G.id, d = daily.done[dk];
    if (!d) {
      daily.done[dk] = { m: moves, t: G.sec, s: stars };
      const yesterday = daily.last && dayNum(dk) - dayNum(daily.last) === 1;
      if (!daily.last || dayNum(dk) > dayNum(daily.last)) { daily.streak = yesterday ? daily.streak + 1 : 1; daily.last = dk; }
      daily.best = Math.max(daily.best, daily.streak);
      note = `🔥 Серия: ${daily.streak} ${plural(daily.streak, 'день', 'дня', 'дней')}. Новая головоломка — завтра.`;
    } else {
      newBest = moves < d.m;
      if (newBest) { d.m = moves; d.s = Math.max(d.s, stars); }
      d.t = Math.min(d.t || G.sec, G.sec);
      note = 'Сегодняшняя головоломка уже решена — это повтор.';
    }
    saveDaily();
    nextLabel = '🎲 Свободная игра';
  } else {
    title = 'РЕШЕНО!';
    nextLabel = '🎲 Новая головоломка';
  }
  achCollect = [];
  checkAch({ stars, pure });
  const newAch = achCollect; achCollect = null;
  $('win-ach').hidden = !newAch.length;
  $('win-ach').textContent = newAch.length ? (newAch.length > 1 ? '🏅 Новые достижения: ' : '🏅 Новое достижение: ') + newAch.join(' · ') : '';
  // окно
  $('win-title').textContent = title;
  $('win-best').hidden = !newBest;
  const rows = [['Ходов', moves], ['Минимум (решатель)', lv.opt + (lv.optimal ? '' : ' ≈')], ['Время', fmtTime(G.sec)]];
  if (G.mode === 'level') rows.push(['Лучший результат', progress.lv[G.id].m]);
  if (G.extra) rows.push(['С лишней пробиркой', 'макс. ★★']);
  $('win-stats').innerHTML = '';
  for (const [a, b] of rows) { const d = document.createElement('div'); d.textContent = a; const x = document.createElement('b'); x.textContent = b; d.appendChild(x); $('win-stats').appendChild(d); }
  if (!note) note = stars === 3 ? (moves <= lv.opt ? 'Идеально — минимум ходов!' : 'Отлично — три звезды!') :
    `До ★★★ — не больше ${movesWord(WSE.targets(lv).t3)}` + (G.extra ? ' и без лишней пробирки' : '') + '.';
  $('win-note').textContent = note;
  $('w-next').hidden = !nextLabel;
  $('w-next').textContent = nextLabel;
  const spans = $('win-stars').children;
  for (const s of spans) s.classList.remove('lit');
  $('win-stars').setAttribute('aria-label', 'Звёзд: ' + stars);
  setTimeout(() => {
    if (!G.over || screen !== 'game') return;
    sfx.win(); vib([60, 40, 120]);
    if (newAch.length) setTimeout(sfx.ach, 900);
    openOv('ov-win');
    [0, 1, 2].forEach(i => setTimeout(() => spans[i].classList.toggle('lit', i < stars), 260 + i * 230));
  }, animMode() === 'off' ? 150 : 800);
  updateHUD();
}

/* ── Достижения ── */
const ACHIEVEMENTS = [
  { id: 'first', icon: '💧', title: 'Первая капля', desc: 'Пройдите первый уровень кампании' },
  { id: 'stars3', icon: '⭐', title: 'Три звезды', desc: 'Получите ★★★ за головоломку' },
  { id: 'optimal10', icon: '🎯', title: 'Точный расчёт', desc: 'Решите 10 головоломок ровно за минимум ходов' },
  { id: 'pure', icon: '🧠', title: 'Сам справлюсь', desc: 'Решите головоломку от 8 цветов без отмен, подсказок и лишней пробирки' },
  { id: 'ch1', icon: '⚗️', title: 'Лаборант', desc: 'Пройдите главу «Первые капли»' },
  { id: 'lv50', icon: '🧪', title: 'Химик', desc: 'Пройдите 50 уровней кампании' },
  { id: 'lv100', icon: '🔬', title: 'Алхимик', desc: 'Пройдите 100 уровней кампании' },
  { id: 'lv200', icon: '👑', title: 'Великий алхимик', desc: 'Пройдите все 200 уровней' },
  { id: 'stars300', icon: '🌟', title: 'Звездочёт', desc: 'Соберите 300 звёзд в кампании' },
  { id: 'hidden', icon: '❓', title: 'Тайное — явное', desc: 'Решите головоломку со скрытыми слоями' },
  { id: 'cap5', icon: '5️⃣', title: 'Пять слоёв', desc: 'Решите головоломку с пробирками на 5 слоёв' },
  { id: 'oneempty', icon: '🫙', title: 'В тесноте', desc: 'Решите головоломку от 5 цветов с одной пустой пробиркой, не добавляя новую' },
  { id: 'daily1', icon: '📅', title: 'Головоломка дня', desc: 'Решите головоломку дня' },
  { id: 'daily7', icon: '🔥', title: 'Неделя опытов', desc: 'Решайте головоломку дня 7 дней подряд' },
  { id: 'speed', icon: '⚡', title: 'Быстрые руки', desc: 'Решите головоломку от 10 цветов быстрее 2 минут' }
];
function nextAchToast() { const m = achQueue.shift(); if (!m) { achTimer = 0; return; } KuArcade.toast(m, 'gold top', 2600); achTimer = setTimeout(nextAchToast, 2800); }
function award(id, silent) {
  if (unlocked[id]) return;
  unlocked[id] = Date.now(); store.set(KEYS.ach, unlocked);
  const a = ACHIEVEMENTS.find(x => x.id === id);
  if (!a || silent) return;
  if (achCollect) { achCollect.push(a.icon + ' ' + a.title); return; }
  sfx.ach(); achQueue.push('🏅 Достижение: ' + a.title); if (!achTimer) achTimer = setTimeout(nextAchToast, 900);
}
function checkProgressAch(silent) {
  const dc = doneCount();
  if (isDone(1)) award('first', silent);
  let ch1 = true; for (let n = 1; n <= PER; n++) if (!isDone(n)) ch1 = false;
  if (ch1) award('ch1', silent);
  if (dc >= 50) award('lv50', silent);
  if (dc >= 100) award('lv100', silent);
  if (dc >= NLV) award('lv200', silent);
  if (starsTotal() >= 300) award('stars300', silent);
  if (stats.optimal >= 10) award('optimal10', silent);
  if (Object.keys(daily.done).length) award('daily1', silent);
  if (daily.best >= 7) award('daily7', silent);
}
function checkAch(c) {
  const lv = G.lv;
  if (c.stars === 3) award('stars3');
  if (c.pure && lv.colors >= 8) award('pure');
  if (lv.hidden) award('hidden');
  if (lv.cap === 5) award('cap5');
  if (lv.empty === 1 && lv.colors >= 5 && !G.extra) award('oneempty');
  if (lv.colors >= 10 && G.sec < 120) award('speed');
  checkProgressAch(false);
}

/* ── Сохранение партии ── */
function saveGame() {
  if (!G.lv || G.over) return;
  saves[G.mode] = { id: G.id, spec: G.mode === 'free' ? G.freeSpec : undefined, mv: G.hist.map(h => [h.f, h.t]), x: G.extra ? 1 : 0, sec: G.sec, h: G.hintsLeft, u: G.undos, hu: G.hintsUsed };
  writeSaves();
}
