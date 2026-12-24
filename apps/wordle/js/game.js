'use strict';
/* ═══ Партия ═══ */
const timers = new Set();
function later(fn, ms) { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; }
function clearTimers() { timers.forEach(clearTimeout); timers.clear(); }

// время партии идёт, пока открыт игровой экран без окон и вкладка видна (с первой буквы)
let clockOn = false, clockSince = 0;
function clockStart() { if (!G || G.over || clockOn) return; clockOn = true; clockSince = performance.now(); }
function clockStop() { if (!clockOn) return; G.t += performance.now() - clockSince; clockOn = false; }
const elapsed = () => G ? G.t + (clockOn ? performance.now() - clockSince : 0) : 0;
function resumeClock() { if (screen === 'game' && G && !G.over && G.started && !ovStack.length && !paused && !document.hidden) clockStart(); }

const answersOf = L => WORDS.get(L).answers;
const dailyWord = (L, date) => { const A = answersOf(L); return A[WE.dailyIndex(date, L, A.length)]; };
function blankGame(mode, L, target, extra) {
  return Object.assign({ mode, L, target, date: '', num: 0, guesses: [], results: [], cur: '', hard: settings.hard,
    over: false, win: false, gaveUp: false, t: 0, keys: {}, started: false }, extra || {});
}
// восстановить сохранённые попытки (цвета — заново по загаданному слову)
function fillGame(g, rec) {
  g.guesses = rec.g.slice(); g.results = g.guesses.map(w => WE.score(w, g.target));
  g.keys = {}; g.guesses.forEach((w, i) => WE.mergeKeys(g.keys, w, g.results[i]));
  g.cur = rec.c || ''; g.hard = !!rec.h; g.t = rec.t || 0; g.gaveUp = !!rec.gu;
  g.started = g.guesses.length > 0 || g.cur.length > 0;
  return g;
}
const isSolved = g => g.guesses.length > 0 && g.guesses[g.guesses.length - 1] === g.target;
const isDone = g => isSolved(g) || g.guesses.length >= TRIES;

function pickWord(L) {
  const A = answersOf(L), recent = new Set(stats.recent[L]), td = dailyWord(L, today());
  let pool = A.filter(w => !recent.has(w) && w !== td);          // недавние и сегодняшнее слово дня — не загадываем
  if (!pool.length) { stats.recent[L] = []; pool = A.filter(w => w !== td); }
  const w = pool[Math.floor(Math.random() * pool.length)];
  stats.recent[L].push(w);
  const cap = Math.min(200, Math.floor(A.length / 2));
  if (stats.recent[L].length > cap) stats.recent[L].splice(0, stats.recent[L].length - cap);
  saveStats();
  return w;
}

function startDaily(L) {
  const date = today(), g = blankGame('daily', L, dailyWord(L, date), { date, num: WE.dailyNumber(date) });
  const rec = daily[L][date];
  if (rec) {
    fillGame(g, rec);
    if (rec.r !== undefined) { g.over = true; g.win = rec.r > 0; }
    else if (!g.guesses.length) g.hard = settings.hard;
  }
  beginGame(g);
  if (g.over) later(() => showOver(null), 280);          // слово дня уже сыграно — сразу итоги (переиграть нельзя)
}
function startFree(L, fresh) {
  const s = saves[L];
  if (s && !fresh) {
    const g = fillGame(blankGame('free', L, s.w), s);
    if (!g.guesses.length) g.hard = settings.hard;          // до первой попытки — по текущей настройке
    beginGame(g); return;
  }
  const g = blankGame('free', L, pickWord(L));
  saves[L] = { w: g.target, g: [], c: '', h: g.hard, t: 0 }; saveSaves();
  beginGame(g);
}
function beginGame(g) {
  clearTimers(); clockStop(); closeAll();
  busy = false; G = g;
  buildBoard(); renderBoard(); paintKeys(); updateHeader();
  showScreen('game');
  resumeClock();                                         // восстановленная начатая партия — время идёт дальше
  say((g.mode === 'daily' ? 'Слово дня номер ' + g.num : 'Свободная игра') + ', ' + WE.lettersWord(g.L) + ', ' +
    (g.over ? 'партия окончена.' : 'попытка ' + Math.min(g.guesses.length + 1, TRIES) + ' из ' + TRIES + '.'));
}

// сохранить партию (после каждой попытки; набранные буквы — с задержкой)
let persistT = 0;
function persist() {
  clearTimeout(persistT);
  if (!G) return;
  const rec = { g: G.guesses.slice(), c: G.cur, h: G.hard, t: Math.round(elapsed()) };
  if (G.mode === 'daily') {
    const old = daily[G.L][G.date];
    if (!old && !G.guesses.length) return;          // запись дня появляется с первой попытки
    if (old && old.r !== undefined && !G.over) return;
    if (G.over) { rec.r = G.win ? G.guesses.length : 0; if (G.gaveUp) rec.gu = true; }
    daily[G.L][G.date] = rec; saveDaily();
  } else {
    if (G.over) { delete saves[G.L]; saveSaves(); return; }
    rec.w = G.target; saves[G.L] = rec; saveSaves();
  }
}
const persistSoon = () => { clearTimeout(persistT); persistT = setTimeout(persist, 400); };

/* ═══ Поле ═══ */
function buildBoard() {
  const b = $('#board');
  b.textContent = '';
  b.style.setProperty('--L', G.L);
  for (let r = 0; r < TRIES; r++) {
    const row = document.createElement('div');
    row.className = 'wrow'; row.id = 'row-' + r; row.setAttribute('role', 'group');
    for (let c = 0; c < G.L; c++) {
      const t = document.createElement('div');
      t.className = 'tile'; t.setAttribute('aria-hidden', 'true');
      row.appendChild(t);
    }
    b.appendChild(row);
  }
}
const tileAt = (r, c) => $('#row-' + r).children[c];
function rowLabel(r) {
  const n = 'Попытка ' + (r + 1) + ': ';
  if (r < G.guesses.length) return n + G.guesses[r] + ' — ' + [...G.guesses[r]].map((ch, i) => ch + ' ' + STATUS_SAY[G.results[r][i]]).join(', ');
  if (r === G.guesses.length && !G.over) return n + (G.cur ? 'набрано ' + G.cur : 'пусто');
  return n + 'пусто';
}
function renderBoard() { for (let r = 0; r < TRIES; r++) renderRow(r); }
function renderRow(r) {
  if (r === undefined) r = G.guesses.length;
  if (r >= TRIES) return;
  const row = $('#row-' + r);
  for (let c = 0; c < G.L; c++) {
    const t = row.children[c];
    if (r < G.guesses.length) { t.textContent = G.guesses[r][c]; t.className = 'tile ' + G.results[r][c]; }
    else if (r === G.guesses.length && !G.over) {
      const ch = G.cur[c] || '';
      t.textContent = ch;
      t.className = 'tile' + (ch ? ' filled' : (c === G.cur.length ? ' caret' : ''));
    } else { t.textContent = ''; t.className = 'tile'; }
  }
  row.setAttribute('aria-label', rowLabel(r));
}
