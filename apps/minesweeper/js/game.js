'use strict';
/* ═══ Партия ═══ */
const LONG_MS = 330, REVEAL_MS = 170;
const G = {
  lv: 'easy', ng: false, daily: '', sprint: false, key: 'easy', name: '',
  w: 9, h: 9, n: 10, B: null, open: null, mark: null, revT: null,
  state: 'idle',              // idle — мин ещё нет · gen — создаётся поле · play · paused · clear (забег: поле пройдено) · over · won
  pausedFrom: 'idle', startTs: 0, elapsed: 0, opened: 0, flags: 0,
  clicks: 0, chords: 0, hints: 0, practice: false, replay: false, ngFailed: false, usedFlags: false,
  first: -1, startCell: -1, boom: -1, bbbv: 0,
  sprintCount: 0, sprintAcc: 0, sprintBbbv: 0, sprintClicks: 0,
  undo: null, hint: null, cursor: -1, kbd: false,
  particles: [], flashT: 0, genCell: -1
};
let lastBoard = null;             // для «Это поле ещё раз»
const customKey = (w, h, n) => `custom:${Math.max(w, h)}x${Math.min(w, h)}x${n}`;
const keyOf = (lv, ng, d) => lv === 'daily' ? 'daily' : (lv === 'custom' ? customKey((d || G).w, (d || G).h, (d || G).n) : lv) + (ng ? '_ng' : '');
const levelName = lv => lv === 'custom' ? 'Своё поле' : lv === 'daily' ? 'Сапёр дня' : lv === 'sprint' ? 'Забег' : LV[lv].name;
const density = (w, h, n) => n / (w * h);
const ngLimit = (w, h) => w * h <= 600 ? 0.25 : w * h <= 1000 ? 0.23 : 0.22;
const ngAllowed = (w, h, n) => density(w, h, n) <= ngLimit(w, h) + 1e-9;

// размеры поля уровня
function dimsOf(lv) {
  if (lv === 'custom') return Object.assign({}, settings.custom);
  if (lv === 'sprint') return { w: 9, h: 9, n: 10 };
  if (lv === 'daily') return { w: 16, h: 16, n: 40 };
  return { w: LV[lv].w, h: LV[lv].h, n: LV[lv].n };
}

// партия в процессе (её прерывание засчитывается как поражение)
const inProgress = () => (G.state === 'play' || (G.state === 'paused' && G.pausedFrom === 'play') || (G.sprint && G.sprintCount > 0 && (G.state === 'idle' || G.state === 'clear'))) && !G.practice && !G.replay;

async function confirmAbandon() {
  if (!inProgress()) return true;
  if (!G.sprint && !G.hints && elapsedNow() < 10000) { countLoss(true); return true; }   // едва начатая — без вопроса, как в оригинале
  // пока открыт вопрос — время стоит
  const wasPlay = G.state === 'play';
  if (wasPlay) { G.elapsed = now() - G.startTs; G.state = 'paused'; G.pausedFrom = 'play'; }
  const ok = window.KuArcade && KuArcade.confirm ? await KuArcade.confirm('Текущая партия будет засчитана как поражение.', { title: 'НОВОЕ ПОЛЕ?', ok: 'Новое поле', cancel: 'Отмена', danger: true }) : true;
  if (wasPlay && G.state === 'paused' && !isOpen('ov-pause')) { G.state = 'play'; G.startTs = now() - G.elapsed; }
  if (ok) countLoss(true);
  return ok;
}

// новая партия: lv — уровень; opts.replay — то же поле; opts.keepSprint — следующее поле забега
function startGame(lv, opts) {
  opts = opts || {};
  const keepPractice = opts.keepSprint ? G.practice : false;
  clearTimers(); cancelInput(); hideHint();
  OVERLAYS.forEach(id => $('#' + id).classList.remove('open')); returnTo = null;
  if (screen !== 'game') showScreen('game');
  const d = opts.replay ? { w: opts.replay.w, h: opts.replay.h, n: opts.replay.n } : dimsOf(lv);
  G.lv = lv; G.sprint = lv === 'sprint'; G.daily = lv === 'daily' ? dateKey(new Date()) : '';
  G.ng = lv === 'daily' ? true : (settings.noGuess && ngAllowed(d.w, d.h, d.n));
  if (opts.replay) G.ng = opts.replay.ng;
  G.key = keyOf(lv, G.ng, d);
  if (!opts.keepSprint) { G.sprintCount = 0; G.sprintAcc = 0; G.sprintBbbv = 0; G.sprintClicks = 0; }
  G.replay = !!opts.replay; G.practice = !!opts.replay || keepPractice; G.ngFailed = false;
  // ориентация: если поле «лёжа» на высоком экране (или наоборот) — повернуть, клетки крупнее
  let w = d.w, h = d.h;
  if (!opts.replay && lv !== 'daily' && w !== h) {
    const a = areaSize();
    if (a) { const f1 = Math.min(a.w / w, a.h / h), f2 = Math.min(a.w / h, a.h / w); if (f2 > f1 * 1.1) { const t = w; w = h; h = t; } }
  }
  G.w = w; G.h = h; G.n = d.n;
  const N = w * h;
  G.open = new Uint8Array(N); G.mark = new Uint8Array(N); G.revT = new Float64Array(N);
  G.B = null; G.state = 'idle'; G.startTs = 0; G.elapsed = 0; G.opened = 0; G.flags = 0;
  G.clicks = 0; G.chords = 0; if (!opts.keepSprint) G.hints = 0; G.usedFlags = false; G.first = -1; G.startCell = -1; G.boom = -1; G.bbbv = 0;
  G.undo = null; G.particles = []; G.flashT = 0; G.genCell = -1; G.cursor = -1; genId++;
  if (opts.replay) { G.B = opts.replay.B; G.startCell = opts.replay.first; }
  else if (lv === 'daily') {
    // поле дня — по зерну даты, одинаковое у всех; начало — отмеченная клетка у центра
    const r = MSE.rng(MSE.hashStr('ms-daily-v1-' + G.daily));
    const sc = Math.floor(h / 2) * w + Math.floor(w / 2) - 1 - Math.floor(r() * 2) * w;
    const gen = MSE.noGuess(w, h, G.n, r, sc, { noDeadline: true });
    let res; do { res = gen.next(1500); } while (!res.done);
    G.B = res.board; G.startCell = sc;
  }
  $('#gen').hidden = true;
  layout(true);
  if (G.startCell >= 0) centerOn(G.startCell);
  updateHud(true);
  setSmiley('😄');
  $('#game-hint').textContent = hintLine();
  dirty = true;
  if (G.sprint && G.sprintCount > 0) saveNow();
}

function areaSize() {
  const a = $('#board-area');
  arrange();
  if (!a || !a.clientWidth || !a.clientHeight) return null;
  const k = chromeBox();
  return { w: a.clientWidth - k.l - k.r, h: a.clientHeight - k.t - k.b };
}

/* ── Ходы ── */
const playable = () => G.state === 'idle' || G.state === 'play';
function snapshot() { G.undo = { open: G.open.slice(), mark: G.mark.slice(), opened: G.opened, flags: G.flags, clicks: G.clicks, chords: G.chords }; }

// первый щелчок: расставить мины (классика — сразу, без угадывания — подбор поля по кускам)
function firstMove(i) {
  if (G.startCell >= 0) {
    if (i !== G.startCell) { sfx.nope(); toast('Начните с отмеченной клетки ✦', '', 1600); centerOn(G.startCell); dirty = true; return; }
    begin(i); return;
  }
  if (G.ng) { startGen(i); return; }
  G.B = MSE.generate(G.w, G.h, G.n, Math.random, i, settings.firstMove);
  begin(i);
}
let genId = 0;
function startGen(i) {
  G.state = 'gen'; G.genCell = i; G.first = i;
  const id = ++genId, gen = MSE.noGuess(G.w, G.h, G.n, Math.random, i), t0 = now();
  const step = () => {
    if (G.state !== 'gen' || G.genCell !== i || id !== genId) return;
    const r = gen.next(12);
    if (r.done) { $('#gen').hidden = true; G.B = r.board; begin(i); return; }
    if (now() - t0 > 160) $('#gen').hidden = false;
    if (now() - t0 > 6000) {
      $('#gen').hidden = true; G.ng = false; G.ngFailed = true; G.key = keyOf(G.lv, false);
      G.B = MSE.generate(G.w, G.h, G.n, Math.random, i, 'open');
      toast('Поле без угадывания не нашлось быстро — играем обычное', 'bad', 2800);
      begin(i); return;
    }
    setTimeout(step, 0);
  };
  step();
}
function begin(i) {
  G.first = i; G.bbbv = MSE.bbbv(G.B);
  if (G.lv === 'daily' && !G.replay) {
    if (daily.att === G.daily) { G.practice = true; toast('Сапёр дня уже начат сегодня — это тренировка', '', 2200); }
    else { daily.att = G.daily; saveDaily(); }
  }
  G.state = 'play'; G.startTs = now() - G.elapsed;
  openCell(i, true);
  updateHud(true);
}

function openCell(i, isFirst) {
  if (G.open[i] || G.mark[i] === 1) return false;
  if (!isFirst) snapshot();
  G.clicks++;
  const t = now(), list = MSE.reveal(G.B, G.open, G.mark, i);
  revealAt = t;
  for (const j of list) { if (G.mark[j]) { if (G.mark[j] === 1) G.flags--; G.mark[j] = 0; } G.revT[j] = t; }
  if (G.B.mine[i]) { lose(i); return true; }
  G.opened += list.length;
  sfx.reveal(list.length); vib(8);
  afterMove();
  return true;
}
// открыть соседей числа, если флагов рядом ровно столько, сколько число
function chord(i) {
  if (!G.open[i] || G.B.num[i] <= 0) return false;
  let f = 0; const rest = [];
  for (const j of G.B.nb[i]) { if (G.mark[j] === 1) f++; else if (!G.open[j]) rest.push(j); }
  if (f !== G.B.num[i] || !rest.length) return false;
  snapshot();
  G.clicks++; G.chords++;
  const t = now(); let boom = -1, n = 0;
  revealAt = t;
  for (const j of rest) {
    if (G.open[j]) continue;
    const list = MSE.reveal(G.B, G.open, G.mark, j);
    for (const q of list) { if (G.mark[q]) { if (G.mark[q] === 1) G.flags--; G.mark[q] = 0; } G.revT[q] = t; }
    if (G.B.mine[j]) { if (boom < 0) boom = j; } else n += list.length;
  }
  if (boom >= 0) { lose(boom); return true; }
  G.opened += n;
  sfx.chord(); vib(12);
  if (G.chords >= 10 && !G.practice) award('chord_pro');
  afterMove();
  return true;
}
// флаг: пусто → 🚩 → (?) → пусто
function cycleMark(i) {
  if (G.open[i]) return false;
  if (G.state === 'play') G.clicks++;
  const m = G.mark[i];
  G.mark[i] = m === 0 ? 1 : m === 1 ? (settings.marks ? 2 : 0) : 0;
  if (G.mark[i] === 1) { G.flags++; G.usedFlags = G.usedFlags || G.state === 'play'; sfx.flag(); vib(15); if (G.flags >= 50 && !G.practice && G.state === 'play') award('flag_master'); }
  else { if (m === 1) G.flags--; sfx.unflag(); }
  if (G.hint) hideHint();
  updateHud(); saveSoon(); dirty = true;
  return true;
}
function afterMove() {
  dirty = true;
  if (G.hint) hideHint();
  if (G.opened === G.w * G.h - G.n) { win(); return; }
  updateHud(); saveSoon();
}

/* ── Конец партии ── */
let overTimer = 0, sprintTimer = 0;
function clearTimers() { clearTimeout(overTimer); clearTimeout(sprintTimer); overTimer = sprintTimer = 0; }
function elapsedNow() { return G.state === 'play' ? now() - G.startTs : G.elapsed; }

// прерванная партия — поражение для статистики (без истории)
function countLoss(abandon) {
  const r = rec(G.key);
  r.g++; r.cur = 0;
  stats.total.games++;
  if (!abandon) stats.total.played++;
  stats.total.playTime += Math.round((elapsedNow() + G.sprintAcc) / 1000);
  saveStats();
  if (abandon) store.del(KEYS.save);
}

function lose(i) {
  G.elapsed = now() - G.startTs; G.state = 'over'; G.boom = i;
  cancelInput(); hideHint();
  sfx.explode(); vib([80, 60, 80]); G.flashT = 1;
  setSmiley('😵');
  let defused = 0;
  for (let k = 0; k < G.w * G.h; k++) if (G.mark[k] === 1 && G.B.mine[k]) defused++;
  if (!G.practice && !G.replay) {
    countLoss(false);
    stats.total.defused += defused; saveStats();
    addHistory(false, G.elapsed + G.sprintAcc);
    if (G.elapsed + G.sprintAcc > 5000) KuArcade.finish('loss');                 // мина на первых секундах — не партия
    if (stats.total.defused >= 100) award('mines100');
    checkGamesAch();
  }
  lastBoard = { B: G.B, w: G.w, h: G.h, n: G.n, ng: G.ng, first: G.first };
  store.del(KEYS.save);
  fillOver(false, G.elapsed + G.sprintAcc, false, 0);
  dirty = true; updateHud();
  overTimer = setTimeout(() => { overTimer = 0; if (screen === 'game' && G.state === 'over') openOv('ov-over'); }, 1100);
}

function win() {
  G.elapsed = now() - G.startTs;
  for (let k = 0; k < G.w * G.h; k++) if (G.B.mine[k] && G.mark[k] !== 1) { G.mark[k] = 1; G.flags++; }
  cancelInput(); hideHint();
  if (G.sprint && G.sprintCount + 1 < 3) {
    G.sprintCount++; G.sprintAcc += G.elapsed; G.elapsed = 0; G.sprintBbbv += G.bbbv; G.sprintClicks += G.clicks;
    G.state = 'clear';
    sfx.chord(); vib([30, 30, 30]);
    toast(`Поле ${G.sprintCount} из 3 пройдено!`, 'good', 1500);
    store.del(KEYS.save);
    updateHud(); dirty = true;
    sprintTimer = setTimeout(() => { sprintTimer = 0; if (screen === 'game' && G.state === 'clear') startGame('sprint', { keepSprint: true }); }, 900);
    return;
  }
  G.state = 'won';
  setSmiley('😎');
  sfx.win(); vib([40, 40, 40, 100]);
  const COLORS = ['#00e5ff', '#51f58b', '#ffd60a', '#ff4dd2', '#c77dff'];
  if (!isOrig()) for (let k = 0; k < 46; k++) G.particles.push({ x: view.cw / 2, y: view.ch / 2, vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 9, life: 1, color: COLORS[k % COLORS.length], s: 3 + Math.random() * 4 });
  const total = G.elapsed + G.sprintAcc, bbbv = G.bbbv + G.sprintBbbv, clicks = G.clicks + G.sprintClicks;
  let isBest = false, score = 0;
  const counted = !G.practice && !G.replay;
  if (counted) {
    const r = rec(G.key);
    r.g++; r.w++; r.cur++; r.best = Math.max(r.best, r.cur); r.sumT += Math.round(total);
    if (!G.hints) {
      const prev = r.times[0] ? r.times[0].t : 0;
      r.times.push({ t: Math.round(total), d: Date.now(), b: bbbv });
      r.times.sort((a, b) => a.t - b.t); r.times = r.times.slice(0, 5);
      isBest = !prev || total < prev;
    }
    stats.total.games++; stats.total.wins++; stats.total.played++; stats.total.defused += G.n * (G.sprint ? 3 : 1);
    stats.total.playTime += Math.round(total / 1000);
    // очки: база уровня × скорость относительно норматива поля, подсказки −30 % каждая
    const base = G.sprint ? 180 : G.lv === 'daily' ? 250 : G.lv === 'custom' ? Math.min(Math.round(G.n * 6 * Math.sqrt(Math.min(density(G.w, G.h, G.n), 0.35) / 0.15)), bbbv * 4) : { easy: 60, medium: 250, hard: 700 }[G.lv];
    const par = (bbbv * 1.6 + 10 * (G.sprint ? 3 : 1)) * 1000;
    score = Math.max(1, Math.round(base * clamp(par / total, 0.4, 2) * Math.pow(0.7, G.hints)));
    let dailyFirst = false;
    if (G.lv === 'daily') {
      dailyFirst = !daily.done[G.daily];
      if (dailyFirst) {
        daily.done[G.daily] = Math.round(total);
        const yesterday = daily.last && dayNum(G.daily) - dayNum(daily.last) === 1;
        daily.streak = yesterday ? daily.streak + 1 : (daily.last === G.daily ? daily.streak : 1);
        daily.best = Math.max(daily.best, daily.streak); daily.last = G.daily; saveDaily();
        score = Math.round(score * 1.5);
        if (daily.streak >= 7) award('daily_7');
      } else score = 0;
    }
    if (score > 0) {
      stats.total.score += score;
    }
    // рекорд платформы — время; с подсказками — победа без рекорда
    KuArcade.finish('win', G.hints ? {} : { score: Math.round(total), lower: true, mode: G.key });
    saveStats();
    addHistory(true, total);
    // достижения (кроме первой победы — без подсказок)
    award('first_win');
    const big = G.lv === 'medium' || G.lv === 'hard';
    if (!G.hints) {
      if (G.lv === 'easy') { award('master_easy'); if (total < 30000) award('fast_click'); }
      if (G.lv === 'medium') award('master_medium');
      if (G.lv === 'hard') { award('master_hard'); if (total < 200000) award('hard_200'); }
      if (G.sprint) award('sprint_master');
      if (G.ng && big) award('ng_win');
      if (big && !G.usedFlags) award('nf_win');
      if (big && clicks > 0 && bbbv / clicks >= 1) award('eff_100');
      if (big && bbbv / (total / 1000) >= 2) award('rate_2');
      if (G.lv === 'custom' && G.n >= 50 && density(G.w, G.h, G.n) >= 0.2 && bbbv >= 50) award('custom_dense');
    }
    if (stats.total.defused >= 100) award('mines100');
    checkGamesAch();
  }
  lastBoard = { B: G.B, w: G.w, h: G.h, n: G.n, ng: G.ng, first: G.first };
  store.del(KEYS.save);
  fillOver(true, total, isBest, score, { bbbv, clicks, counted });
  updateHud(); dirty = true;
  overTimer = setTimeout(() => { overTimer = 0; if (screen === 'game' && G.state === 'won') openOv('ov-over'); }, 950);
}
function checkGamesAch() { if (stats.total.played >= 10) award('games10'); if (stats.total.played >= 50) award('games50'); }

function addHistory(isWin, dur) {
  historyData.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: Date.now(), mode: G.lv, ng: G.ng, size: G.w + '×' + G.h, n: G.n, win: isWin, dur: Math.round(dur), b: G.bbbv + G.sprintBbbv, hints: G.hints });
  if (historyData.length > 100) historyData.length = 100;
  store.set(KEYS.hist, historyData);
}

function fillOver(isWin, total, isBest, score, ex) {
  const h = $('#over-title');
  h.textContent = isWin ? 'ПОБЕДА!' : 'МИНА!';
  h.className = isWin ? 'win' : 'lose';
  $('#over-best').hidden = !isBest;
  $('#over-time').textContent = fmtT1(total);
  let sub;
  if (isWin) sub = G.sprint ? '⚡ Все три поля забега пройдены!' : G.lv === 'daily' ? '📅 Сапёр дня решён!' : '🎉 Минное поле очищено!';
  else sub = G.practice ? '💥 Мина (тренировка)' : '💥 Вы подорвались на мине';
  if (G.practice && isWin) sub += ' Тренировка — без рекорда и очков.';
  else if (isWin && G.hints) sub += ` С подсказками (${G.hints}) — без рекорда.`;
  else if (isWin && G.lv === 'daily' && !score && ex && ex.counted) sub += ' Сегодня уже решён — очки не начисляются.';
  $('#over-sub').textContent = sub;
  const rows = [['Поле', `${levelName(G.lv)}${G.ng ? ' · без угадывания' : ''} · ${G.w}×${G.h} · ${G.n} ${plural(G.n, 'мина', 'мины', 'мин')}`]];
  if (G.sprint) rows.push(['Пройдено полей', `${G.sprintCount + (isWin ? 1 : 0)} из 3`]);
  if (isWin) {
    const s = total / 1000;
    rows.push(['3BV', `${ex.bbbv}`], ['3BV/с', (ex.bbbv / Math.max(0.1, s)).toFixed(2)], ['Щелчки', `${ex.clicks} · эффективность ${Math.round(ex.bbbv / Math.max(1, ex.clicks) * 100)}%`]);
    const b = bestOf(G.key);
    if (b) rows.push(['Рекорд', fmtT1(b)]);
    if (score) rows.push(['Очки', '+' + fmt(score)]);
  } else {
    const safe = G.w * G.h - G.n;
    rows.push(['Открыто', Math.min(100, Math.floor(G.opened / safe * 100)) + '%'], ['3BV поля', `${G.bbbv}`]);
    let right = 0, wrong = 0;
    for (let k = 0; k < G.w * G.h; k++) if (G.mark[k] === 1) { if (G.B.mine[k]) right++; else wrong++; }
    rows.push(['Флаги', `верных ${right}${wrong ? ' · неверных ' + wrong : ''}`]);
  }
  $('#over-stats').innerHTML = rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
  $('#o-undo').hidden = isWin || !G.undo;
  $('#o-replay').hidden = G.sprint;
  $('#o-again').textContent = G.lv === 'daily' ? '🔄 Новое поле (Любитель)' : G.sprint ? '⚡ Новый забег' : '🔄 Новое поле';
}
