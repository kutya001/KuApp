'use strict';
/* ═══ Интерфейс: экраны, ввод, звук, статистика, достижения, история ═══ */
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('ru-RU');
const fmtT = sec => { sec = Math.max(0, Math.round(sec)); const m = Math.floor(sec / 60), s = sec % 60; return m + ':' + String(s).padStart(2, '0'); };
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

/* ── Хранилище (ошибки и испорченные данные не ломают игру) ── */
const KEYS = { stats: 'pacman_stats', settings: 'pacman_settings', ach: 'pacman_ach', history: 'pacman_history' };
const store = {
  get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
// состояние: экран, пауза, текущая партия (движок) и её учёт
let screen = 'menu', paused = false;
let game = null, session = null;
let lastT = 0, dirty = true;            // время прошлого кадра; нужно ли перерисовать поле
const num = (v, min) => { min = min || 0; v = +v; return Number.isFinite(v) && v >= min ? Math.floor(v) : min; };
const MODES = ['classic', 'mazes'];
const MODE_NAME = { classic: 'Классика', mazes: 'Лабиринты' };
const TOTAL_KEYS = ['dots', 'energizers', 'ghosts', 'ghostPts', 'fruits', 'fruitPts', 'combo4', 'deaths', 'levels', 'extraLives', 'timeSec', 'all16'];

function loadStats() {
  const raw = store.get(KEYS.stats, {});
  const src = isObj(raw) ? raw : {};
  const mode = m => {
    const x = isObj(src.modes) && isObj(src.modes[m]) ? src.modes[m] : {};
    return { games: num(x.games), best: num(x.best), maxLevel: Math.max(1, num(x.maxLevel, 1)), totalScore: num(x.totalScore), levels: num(x.levels), timeSec: num(x.timeSec) };
  };
  const st = { v: 2, modes: { classic: mode('classic'), mazes: mode('mazes') }, totals: {}, mazesCleared: {} };
  const t = isObj(src.totals) ? src.totals : {};
  for (const k of TOTAL_KEYS) st.totals[k] = num(t[k]);
  if (isObj(src.mazesCleared)) for (const k in src.mazesCleared) if (/^[a-z]+$/.test(k)) st.mazesCleared[k] = num(src.mazesCleared[k]);
  // прежняя версия хранила { best, games, maxLevel } — это рекорды классики
  if (!src.v) {
    const c = st.modes.classic;
    c.best = Math.max(c.best, num(src.best));
    c.games = Math.max(c.games, num(src.games));
    c.maxLevel = Math.max(c.maxLevel, num(src.maxLevel, 1));
  }
  return st;
}
let stats = loadStats();
function saveStats() {
  const m = stats.modes;
  // совместимость со старой версией: best / games / maxLevel — по всем режимам
  stats.best = Math.max(m.classic.best, m.mazes.best);
  stats.games = m.classic.games + m.mazes.games;
  stats.maxLevel = Math.max(m.classic.maxLevel, m.mazes.maxLevel);
  store.set(KEYS.stats, stats);
}

function loadSettings() {
  const o = store.get(KEYS.settings, {});
  const s = { sound: true, vibration: true, swipe: true, pad: 'auto' };
  if (isObj(o)) {
    for (const k of ['sound', 'vibration', 'swipe']) if (typeof o[k] === 'boolean') s[k] = o[k];
    if (['auto', 'on', 'off'].includes(o.pad)) s.pad = o.pad;
  }
  return s;
}
let settings = loadSettings();
const saveSettings = () => store.set(KEYS.settings, settings);

function loadHistory() {
  const a = store.get(KEYS.history, []);
  if (!Array.isArray(a)) return [];
  return a.filter(isObj).map(h => ({ t: num(h.t), m: MODES.includes(h.m) ? h.m : 'classic', s: num(h.s), l: Math.max(1, num(h.l, 1)),
    g: num(h.g), f: num(h.f), d: num(h.d), q: !!h.q })).slice(0, 30);
}
let history = loadHistory();

/* ── Звук и вибрация ── */
const Snd = {
  ctx: null, out: null,
  init() {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.out = this.ctx.createGain(); this.out.gain.value = 0.55; this.out.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) { this.ctx = null; }
  },
  tone(f, type, dur, vol, f2, delay) {
    if (!settings.sound || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const c = this.ctx, t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  }
};
let waka = false;
const sfx = {
  dot() { waka = !waka; Snd.tone(waka ? 520 : 330, 'triangle', 0.07, 0.11, waka ? 330 : 520); },
  power() { Snd.tone(180, 'square', 0.28, 0.05, 760); },
  ghost() { Snd.tone(260, 'square', 0.32, 0.05, 1500); Snd.tone(520, 'triangle', 0.3, 0.05, 2400, 0.04); },
  fruit() { [784, 1047, 1319].forEach((f, i) => Snd.tone(f, 'triangle', 0.09, 0.1, 0, i * 0.06)); },
  life() { [659, 784, 988, 1319, 988, 1319].forEach((f, i) => Snd.tone(f, 'square', 0.09, 0.045, 0, i * 0.08)); },
  death() { Snd.tone(760, 'square', 1.25, 0.05, 80); Snd.tone(380, 'triangle', 1.25, 0.05, 40, 0.05); },
  start() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => Snd.tone(f, 'square', 0.13, 0.04, 0, i * 0.11)); },
  clear() { [523, 659, 784, 1047, 1319].forEach((f, i) => Snd.tone(f, 'triangle', 0.14, 0.08, 0, i * 0.08)); },
  ach() { [784, 988, 1319].forEach((f, i) => Snd.tone(f, 'sine', 0.13, 0.08, 0, i * 0.09)); },
  click() { Snd.tone(600, 'sine', 0.05, 0.05); }
};
const vib = p => { if (settings.vibration && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

/* ── Достижения ── */
const ACH = [
  { id: 'ghost', icon: '👻', name: 'Первое привидение', desc: 'Съешьте испуганное привидение' },
  { id: 'combo', icon: '💥', name: '1600!', desc: 'Съешьте всех четырёх привидений за один энерджайзер' },
  { id: 'all16', icon: '🏆', name: 'Гроза привидений', desc: 'Съешьте все 16 привидений за один уровень' },
  { id: 'fruit', icon: '🍒', name: 'Витамины', desc: 'Съешьте бонусный фрукт' },
  { id: 'twofruits', icon: '🍓', name: 'Фруктовый сад', desc: 'Съешьте оба фрукта одного уровня' },
  { id: 'key', icon: '🔑', name: 'Ключник', desc: 'Съешьте ключ — 5000 очков (с 13 уровня)' },
  { id: 'clear1', icon: '🧹', name: 'Чистый лабиринт', desc: 'Пройдите уровень' },
  { id: 'nodeath', icon: '😇', name: 'Без единой царапины', desc: 'Пройдите уровень, не потеряв ни одной жизни' },
  { id: 'fast', icon: '⏱', name: 'Спринтер', desc: 'Пройдите уровень быстрее 90 секунд' },
  { id: 'level5', icon: '🍎', name: 'Яблочко', desc: 'Дойдите до 5 уровня' },
  { id: 'level10', icon: '🚀', name: 'Галаксиан', desc: 'Дойдите до 10 уровня' },
  { id: 'level17', icon: '😈', name: 'Без страха', desc: 'Дойдите до 17 уровня — там привидения уже не синеют' },
  { id: 'extra', icon: '❤️', name: 'Ещё жизнь', desc: 'Наберите 10 000 очков — дополнительная жизнь' },
  { id: 'score30', icon: '💯', name: '30 000', desc: 'Наберите 30 000 очков за одну партию' },
  { id: 'mazes', icon: '🌀', name: 'Путешественник', desc: 'Пройдите по уровню в каждом из трёх новых лабиринтов' }
];
let achDone = (() => {
  const o = store.get(KEYS.ach, {}), out = {};
  if (isObj(o)) for (const a of ACH) if (num(o[a.id]) > 0) out[a.id] = num(o[a.id]);
  return out;
})();
function unlock(id) {
  if (achDone[id]) return;
  const a = ACH.find(x => x.id === id);
  if (!a) return;
  achDone[id] = Date.now();
  store.set(KEYS.ach, achDone);
  if (session) session.newAch.push(a);
  sfx.ach();
  KuArcade.toast('🏅 ' + a.name, 'gold top', 2400)   /* сверху: внизу крестовина */;
}

/* ── Экраны и окна ── */
// заставка в меню (рисует drawHero ниже): привидения гонятся за Pac-Man
const hero = { cv: $('hero'), ctx: $('hero').getContext('2d'), w: 0, h: 0, dpr: 1 };
const OVERLAYS = ['pause', 'over', 'rules', 'stats', 'ach', 'history', 'settings'];
const isOpen = id => $(id).classList.contains('open');
const anyOverlay = () => document.querySelector('.ku-overlay.open') !== null;
let modalReturn = null;
let keyboardUser = false;    // фокус на главной кнопке окна — только при игре с клавиатуры (Enter/пробел)
function show(id) {
  $(id).classList.add('open');
  const btn = $(id).querySelector('.ku-btn.primary');
  if (btn && keyboardUser) setTimeout(() => { try { btn.focus({ preventScroll: true }); } catch (e) {} }, 30);
}
const hide = id => $(id).classList.remove('open');
function openModal(id, from) {
  modalReturn = from || null;
  if (from) hide(from);
  if (id === 'rules') fillRules();
  if (id === 'stats') fillStats();
  if (id === 'ach') fillAch();
  if (id === 'history') fillHistory();
  if (id === 'settings') fillSettings();
  show(id);
}
function closeModal(id) {
  hide(id);
  if (modalReturn) { const r = modalReturn; modalReturn = null; show(r); }
}
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.closest('.ku-overlay').id)));
// тап по подложке окна закрывает его (кроме паузы и конца игры)
['rules', 'stats', 'ach', 'history', 'settings'].forEach(id => $(id).addEventListener('pointerdown', e => { if (e.target === $(id)) closeModal(id); }));

function showScreen(name) {
  screen = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-game').classList.toggle('active', name === 'game');
  document.body.classList.toggle('ku-calm', name === 'game');
  if (name === 'menu') { refreshMenu(); hero.w = 0; }
}

function refreshMenu() {
  const c = stats.modes.classic, m = stats.modes.mazes;
  $('best-classic').textContent = 'Рекорд: ' + fmt(c.best) + (c.maxLevel > 1 ? ' · ур. ' + c.maxLevel : '');
  $('best-mazes').textContent = m.games ? 'Рекорд: ' + fmt(m.best) + (m.maxLevel > 1 ? ' · ур. ' + m.maxLevel : '') : '«Сетка», «Лесенка», «Сквозняк»';
  const games = c.games + m.games;
  $('menu-stats').textContent = 'Сыграно игр: ' + games + ' • Лучший уровень: ' + Math.max(c.maxLevel, m.maxLevel) +
    ' • Достижения: ' + Object.keys(achDone).length + '/' + ACH.length;
}

/* ── Партия ── */
const clock = PM.makeClock();
const hud = { score: -1, best: -1, level: -1, sub: '' };

function startGame(mode) {
  if (session && !session.done) finishGame(true);
  OVERLAYS.forEach(hide);
  modalReturn = null;
  paused = false;
  Snd.init();
  game = PM.newGame({ mode });
  session = { mode, done: false, newAch: [], prevBest: stats.modes[mode].best, bestToast: false };
  hud.score = hud.best = hud.level = -1; hud.sub = '';
  showScreen('game');
  clock.reset(); lastT = 0;
  layout();
  updateHUD();
}

function finishGame(quit) {
  if (!session || session.done) return;
  session.done = true;
  const g = game, mode = g.mode, m = stats.modes[mode], T = stats.totals, s = g.stats;
  // случайный старт без игры не засчитываем
  if (quit && g.score === 0 && s.playTicks < 5 * PM.FPS) return;
  m.games++;
  m.totalScore += g.score;
  if (g.score > m.best) m.best = g.score;
  m.maxLevel = Math.max(m.maxLevel, g.level);
  m.levels += s.levelsCleared;
  m.timeSec += Math.round(s.playTicks / PM.FPS);
  T.dots += s.dots; T.energizers += s.energizers; T.ghosts += s.ghosts; T.ghostPts += s.ghostPts;
  T.fruits += s.fruits; T.fruitPts += s.fruitPts; T.combo4 += s.combo4; T.deaths += s.deaths;
  T.levels += s.levelsCleared; T.extraLives += g.extraGiven ? 1 : 0; T.timeSec += Math.round(s.playTicks / PM.FPS);
  saveStats();
  history.unshift({ t: Date.now(), m: mode, s: g.score, l: g.level, g: s.ghosts, f: s.fruits, d: Math.round(s.playTicks / PM.FPS), q: !!quit });
  history = history.slice(0, 30);
  store.set(KEYS.history, history);
}

function showGameOver() {
  const g = game;
  finishGame(false);
  const isBest = g.score > session.prevBest && g.score > 0;
  $('over-best').hidden = !isBest;
  $('over-score').textContent = fmt(g.score);
  $('over-level').textContent = g.level;
  $('over-ghosts').textContent = g.stats.ghosts;
  $('over-fruits').textContent = g.stats.fruits;
  $('over-time').textContent = fmtT(g.stats.playTicks / PM.FPS);
  $('over-record').textContent = fmt(stats.modes[g.mode].best);
  const na = session.newAch;
  $('over-ach').hidden = !na.length;
  $('over-ach').textContent = na.length ? '🏅 ' + na.map(a => a.name).join(' · ') : '';
  show('over');
}

function levelCleared(e) {
  unlock('clear1');
  if (e.deaths === 0) unlock('nodeath');
  if (e.ticks < 90 * PM.FPS) unlock('fast');
  if (game.mode === 'mazes') {
    stats.mazesCleared[e.maze] = (stats.mazesCleared[e.maze] || 0) + 1;
    saveStats();
    if (PM.ALT_ORDER.every(id => stats.mazesCleared[id] > 0)) unlock('mazes');
  }
}

function handleEvents() {
  const g = game;
  for (const e of g.events) {
    switch (e.type) {
      case 'dot': sfx.dot(); break;
      case 'energizer': sfx.power(); break;
      case 'ghost':
        sfx.ghost(); vib(25);
        unlock('ghost');
        if (e.pts === 1600) unlock('combo');
        if (e.all) unlock('all16');
        if (e.all) stats.totals.all16++;
        break;
      case 'fruit':
        sfx.fruit();
        unlock('fruit');
        if (e.both) unlock('twofruits');
        if (e.k === 7) unlock('key');
        break;
      case 'extraLife':
        sfx.life(); vib([30, 40, 30]);
        KuArcade.toast('❤️ Дополнительная жизнь!', 'good top', 2000);
        unlock('extra');
        break;
      case 'death': vib(160); break;
      case 'dieAnim': sfx.death(); break;
      case 'clear': sfx.clear(); levelCleared(e); break;
      case 'level':
        if (e.first) sfx.start();             // мелодия — только в начале партии, как в аркаде
        else if (g.mode === 'mazes' && PM.mazeFor('mazes', e.level - 1).id !== e.maze) KuArcade.toast('🌀 Лабиринт «' + g.maze.name + '»', 'top', 1800);
        if (e.level >= 5) unlock('level5');
        if (e.level >= 10) unlock('level10');
        if (e.level >= 17) unlock('level17');
        break;
    }
  }
  g.events.length = 0;
  if (g.score >= 30000) unlock('score30');
  if (!session.bestToast && session.prevBest > 0 && g.score > session.prevBest) {
    session.bestToast = true;
    KuArcade.toast('🏆 Новый рекорд!', 'gold top', 1800);
  }
}

function updateHUD() {
  const g = game;
  if (!g) return;
  if (hud.score !== g.score) {
    const grew = hud.score >= 0 && g.score - hud.score >= 50;
    hud.score = g.score;
    $('score').textContent = fmt(g.score);
    if (grew) { const b = $('score'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  }
  const best = Math.max(stats.modes[g.mode].best, g.score);
  if (hud.best !== best) { hud.best = best; $('best').textContent = fmt(best); }
  if (hud.level !== g.level) { hud.level = g.level; $('level').textContent = g.level; }
  const sub = g.mode === 'classic' ? 'КЛАССИКА' : 'ЛАБИРИНТ «' + g.maze.name.toUpperCase() + '»';
  if (hud.sub !== sub) { hud.sub = sub; $('g-sub').textContent = sub; }
}

function pauseGame() {
  if (screen !== 'game' || paused || !session || session.done || game.phase === 'over' || anyOverlay()) return;
  paused = true;
  const g = game;
  $('pause-info').textContent = `${MODE_NAME[g.mode]} · уровень ${g.level} · ${g.lives} ${plural(g.lives, 'жизнь', 'жизни', 'жизней')} · ${fmt(g.score)} очк.`;
  show('pause');
}
function resumeGame() {
  hide('pause');
  paused = false;
  lastT = 0;            // накопленную долю тика не трогаем: герои продолжат ровно с того места, где стояли
}
function toMenu() {
  if (session && !session.done) finishGame(true);
  OVERLAYS.forEach(hide);
  modalReturn = null;
  paused = false;
  showScreen('menu');
}

/* ── Главный цикл: фиксированный шаг логики (60 тиков/с), отрисовка — каждый кадр ── */
function frame(t) {
  requestAnimationFrame(frame);
  const dt = lastT ? t - lastT : 0;
  lastT = t;
  if (screen === 'game' && game) {
    let n = 0;
    const live = !paused && !anyOverlay();
    if (live) {
      n = clock.advance(dt);
      for (let i = 0; i < n; i++) {
        PM.step(game);
        R.tick(game);
        handleEvents();
        if (game.phase === 'over' && game.phaseT >= 100 && !session.done) { showGameOver(); break; }
      }
    }
    // логика — 60 тиков/с, а герои показаны между тиками: движение ровное и на 90/120/144 Гц.
    // Под окном (пауза, конец игры) поле стоит — рисуем, только если изменился размер
    if (live || dirty) { R.draw(game, t, clock.part()); dirty = false; }
    updateHUD();
  } else if (screen === 'menu') drawHero(t);
}

/* ── Размер поля ── */
function layout() {
  const stage = $('stage');
  if (!stage.clientHeight) return;
  const cs = window.getComputedStyle(stage);
  const gap = parseFloat(cs.gap) || 12, FRAME = 14;
  const pad = $('pad'), padOn = window.getComputedStyle(pad).display !== 'none';
  const row = cs.flexDirection === 'row';
  let w = stage.clientWidth - (parseFloat(cs.paddingLeft) || 0) - FRAME, h = stage.clientHeight - FRAME;
  if (padOn) { if (row) w -= pad.offsetWidth + gap; else h -= pad.offsetHeight + gap; }
  R.resize(w, h);
  dirty = true;
  if (game) R.draw(game, performance.now());
}
let layoutT = 0;
window.addEventListener('resize', () => { clearTimeout(layoutT); layoutT = setTimeout(() => { layout(); hero.w = 0; }, 60); layout(); });

// выбор графики: перерисовать всё сразу, даже под окном
window.addEventListener('ku-art', () => { R.setArt(); hero.w = 0; rulesFilled = false; $('rules-fruits').textContent = $('rules-ghosts').textContent = ''; dirty = true; });

/* ── Заставка в меню ── */
function drawHero(t) {
  if (!hero.w) {
    hero.dpr = Math.min(window.devicePixelRatio || 1, 3);
    hero.w = hero.cv.clientWidth || 300; hero.h = hero.cv.clientHeight || 46;
    hero.cv.width = Math.round(hero.w * hero.dpr); hero.cv.height = Math.round(hero.h * hero.dpr);
  }
  const g = hero.ctx, w = hero.w, h = hero.h, y = h / 2, u = Math.min(26, h * 0.5);   // со свечением — ровно в высоту полосы
  g.setTransform(hero.dpr, 0, 0, hero.dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const px8 = Pixel.on();
  let x = u * 0.95;
  for (let i = 0; i < 4; i++) { R.drawGhost(g, x, y + 1, u * (px8 ? 0.84 : 1), R.GHOST_COLORS[i], PM.RIGHT, 'normal', t / 16, 10 * hero.dpr); x += u * 1.25; }
  x += u * 0.4;
  R.drawPac(g, x, y, u * (px8 ? 0.5 : 0.55), 0, 0.06 + 0.6 * Math.abs(Math.sin(t / 110)), 12 * hero.dpr);
  if (px8) {
    g.fillStyle = Pixel.C.dot;
    for (let px = x + u * 1.2; px < w - u * 0.9; px += u * 0.8) g.fillRect(px - 2, y - 2, 4, 4);
    if (Math.floor(t / 170) % 2 === 0) g.drawImage(Pixel.power(), w - u * 0.5 - 8, y - 8, 16, 16);
    return;
  }
  g.fillStyle = R.DOT_COLOR;
  for (let px = x + u * 1.2; px < w - u * 0.9; px += u * 0.8) { g.beginPath(); g.arc(px, y, 2.6, 0, Math.PI * 2); g.fill(); }
  g.save(); g.fillStyle = R.POWER_COLOR; g.shadowColor = R.POWER_COLOR; g.shadowBlur = 10 * hero.dpr;
  g.beginPath(); g.arc(w - u * 0.5, y, 6 * (0.85 + 0.15 * Math.sin(t / 130)), 0, Math.PI * 2); g.fill(); g.restore();
}

/* ── Окна: правила, статистика, достижения, история, настройки ── */
function iconCanvas(draw) {
  const c = document.createElement('canvas'), dpr = Math.min(window.devicePixelRatio || 1, 3), s = 26;
  c.width = c.height = Math.round(s * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);   // единица — весь значок
  draw(g);
  return c;
}
let rulesFilled = false;
function fillRules() {
  if (rulesFilled) return;
  rulesFilled = true;
  const ft = $('rules-fruits');
  const lv = ['1', '2', '3–4', '5–6', '7–8', '9–10', '11–12', '13+'];
  PM.FRUITS.forEach((f, k) => {
    const d = document.createElement('div');
    d.appendChild(iconCanvas(g => R.drawFruit(g, k, 0.5, 0.5, 0.95, 0)));
    const s = document.createElement('span');
    s.innerHTML = `${f.name} <b>${fmt(f.pts)}</b><br><small class="ku-muted">ур. ${lv[k]}</small>`;
    d.appendChild(s);
    ft.appendChild(d);
  });
  const gl = $('rules-ghosts');
  const info = [
    ['Блинки', 'гонится прямо за вами — к вашей клетке.'],
    ['Пинки', 'заходит спереди: целится на 4 клетки перед Pac-Man.'],
    ['Инки', 'непредсказуем: его цель зависит и от вас, и от Блинки.'],
    ['Клайд', 'гонится, пока далеко, а ближе 8 клеток уходит в свой угол.']
  ];
  info.forEach(([n, t], i) => {
    const d = document.createElement('div');
    d.appendChild(iconCanvas(g => R.drawGhost(g, 0.5, 0.48, 0.86, R.GHOST_COLORS[i], PM.RIGHT, 'normal', 0, 0)));
    const s = document.createElement('span');
    s.innerHTML = `<b style="color:${R.GHOST_COLORS[i]}">${n}</b> ${t}`;
    d.appendChild(s);
    gl.appendChild(d);
  });
}

let statsTab = 'classic';
function fillStats() {
  document.querySelectorAll('#st-tabs button').forEach(b => b.classList.toggle('active', b.dataset.k === statsTab));
  const T = stats.totals, cards = [];
  const card = (v, l, gold) => cards.push(`<div class="st-card${gold ? ' gold' : ''}"><div class="sv">${v}</div><div class="sl">${l}</div></div>`);
  if (statsTab === 'all') {
    const games = stats.modes.classic.games + stats.modes.mazes.games;
    card(games, 'Партий');
    card(fmt(Math.max(stats.modes.classic.best, stats.modes.mazes.best)), 'Рекорд', true);
    card(fmt(T.levels), 'Уровней пройдено');
    card(fmt(T.dots), 'Точек съедено');
    card(fmt(T.energizers), 'Энерджайзеров');
    card(fmt(T.ghosts), 'Привидений');
    card(fmt(T.combo4), 'Серий 1600');
    card(fmt(T.all16), 'Все 16 за уровень');
    card(fmt(T.fruits), 'Фруктов');
    card(fmt(T.fruitPts), 'Очков за фрукты');
    card(fmt(T.extraLives), 'Доп. жизней');
    card(fmt(T.deaths), 'Жизней потеряно');
    card(fmtT(T.timeSec), 'Время в игре');
  } else {
    const m = stats.modes[statsTab];
    card(m.games, 'Партий');
    card(fmt(m.best), 'Рекорд', true);
    card(m.maxLevel, 'Лучший уровень');
    card(m.games ? fmt(m.totalScore / m.games) : '—', 'Средний счёт');
    card(fmt(m.levels), 'Уровней пройдено');
    card(fmtT(m.timeSec), 'Время в игре');
    if (statsTab === 'mazes') for (const id of PM.ALT_ORDER) card(stats.mazesCleared[id] || 0, '«' + PM.MAZES[id].name + '» пройден');
  }
  $('st-grid').innerHTML = cards.join('');
}
document.querySelectorAll('#st-tabs button').forEach(b => b.addEventListener('click', () => { statsTab = b.dataset.k; fillStats(); }));

function fillAch() {
  const done = Object.keys(achDone).length;
  $('ach-count').textContent = done + '/' + ACH.length;
  $('ach-list').innerHTML = ACH.map(a => {
    const t = achDone[a.id];
    const when = t ? ' · ' + new Date(t).toLocaleDateString('ru-RU') : '';
    return `<div class="ach-item${t ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-info"><h4>${a.name}</h4><p>${a.desc}${when}</p></div></div>`;
  }).join('');
}

function fillHistory() {
  if (!history.length) { $('history-list').innerHTML = '<div class="empty">Пока нет сыгранных партий</div>'; return; }
  const best = { classic: stats.modes.classic.best, mazes: stats.modes.mazes.best };
  $('history-list').innerHTML = history.map(h => {
    const d = new Date(h.t);
    const date = h.t ? d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
    return `<div class="hist-item"><div class="hs${h.s > 0 && h.s >= best[h.m] ? ' best' : ''}">${fmt(h.s)}</div>` +
      `<div class="hi"><b>${MODE_NAME[h.m]}</b> · уровень ${h.l} · 👻 ${h.g} · 🍒 ${h.f} · ${fmtT(h.d)}${h.q ? ' · прервана' : ''}<br>${date}</div></div>`;
  }).join('');
}

function applySettings() {
  document.body.classList.toggle('pad-on', settings.pad === 'on');
  document.body.classList.toggle('pad-off', settings.pad === 'off');
  if (screen === 'game') layout();
}
function fillSettings() {
  document.querySelectorAll('#settings [data-opt]').forEach(el => { el.checked = !!settings[el.dataset.opt]; });
  document.querySelectorAll('#set-pad button').forEach(b => b.classList.toggle('active', b.dataset.v === settings.pad));
}
document.querySelectorAll('#settings [data-opt]').forEach(el => el.addEventListener('change', () => {
  settings[el.dataset.opt] = el.checked;
  saveSettings();
  if (el.dataset.opt === 'sound' && el.checked) { Snd.init(); sfx.click(); }
  if (el.dataset.opt === 'vibration' && el.checked) vib(20);
}));
document.querySelectorAll('#set-pad button').forEach(b => b.addEventListener('click', () => {
  settings.pad = b.dataset.v; saveSettings(); fillSettings(); applySettings();
}));
$('btn-reset').addEventListener('click', async () => {
  const ok = await KuArcade.confirm('Сбросить рекорды, статистику, историю и достижения Pac-Man?', { title: 'СБРОС', ok: 'Сбросить', danger: true });
  if (!ok) return;
  store.del(KEYS.stats); store.del(KEYS.history); store.del(KEYS.ach);
  stats = loadStats(); history = []; achDone = {};
  saveStats();
  KuArcade.toast('Статистика сброшена', '', 1600);
  refreshMenu();
});

/* ── Кнопки ── */
$('btn-classic').onclick = () => startGame('classic');
$('btn-mazes').onclick = () => startGame('mazes');
$('btn-again').onclick = () => startGame(game ? game.mode : 'classic');
$('btn-restart').onclick = () => startGame(game ? game.mode : 'classic');
$('btn-pause').onclick = pauseGame;
$('pad-pause').addEventListener('pointerdown', e => { e.preventDefault(); pauseGame(); });
$('btn-resume').onclick = resumeGame;
$('btn-quit').onclick = toMenu;
$('btn-over-menu').onclick = toMenu;
$('btn-rules').onclick = () => openModal('rules');
$('btn-rules2').onclick = () => openModal('rules', 'pause');
$('btn-settings2').onclick = () => openModal('settings', 'pause');
$('btn-stats').onclick = () => openModal('stats');
$('btn-ach').onclick = () => openModal('ach');
$('btn-history').onclick = () => openModal('history');
$('btn-settings').onclick = () => openModal('settings');

// вкладку свернули — пауза; страницу закрывают — партия засчитывается
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
window.addEventListener('pagehide', () => { if (session && !session.done && game) finishGame(game.phase !== 'over'); });

/* ── Управление ── */
function steer(d) {
  if (screen !== 'game' || paused || !game || anyOverlay()) return;
  const ph = game.phase;
  if (ph === 'play' || ph === 'ready' || ph === 'freeze') game.want = d;
}
const KEY_DIR = {
  ArrowUp: 'up', w: 'up', W: 'up', 'ц': 'up', 'Ц': 'up',
  ArrowDown: 'down', s: 'down', S: 'down', 'ы': 'down', 'Ы': 'down',
  ArrowLeft: 'left', a: 'left', A: 'left', 'ф': 'left', 'Ф': 'left',
  ArrowRight: 'right', d: 'right', D: 'right', 'в': 'right', 'В': 'right'
};
document.addEventListener('keydown', e => {
  Snd.init();
  keyboardUser = true;
  const k = e.key;
  if (k === 'm' || k === 'M' || k === 'ь' || k === 'Ь') {
    settings.sound = !settings.sound; saveSettings();
    KuArcade.toast(settings.sound ? '🔊 Звук включён' : '🔇 Звук выключен', 'top', 1200);
    return;
  }
  // открыто окно: Esc закрывает его
  const modal = ['rules', 'stats', 'ach', 'history', 'settings'].find(isOpen);
  if (modal) { if (k === 'Escape') { e.preventDefault(); closeModal(modal); } return; }
  if (screen !== 'game') return;
  if (k === 'p' || k === 'P' || k === 'з' || k === 'З' || k === 'Escape') {
    e.preventDefault();
    if (isOpen('over')) return;
    if (paused) resumeGame(); else pauseGame();
    return;
  }
  const d = KEY_DIR[k];
  if (d) { e.preventDefault(); steer(PM.DIR[d]); }
});

// экранная крестовина: реагирует сразу на касание
document.querySelectorAll('#pad button[data-d]').forEach(b => {
  const d = PM.DIR[b.dataset.d];
  b.addEventListener('pointerdown', e => { e.preventDefault(); Snd.init(); b.classList.add('pressed'); steer(d); });
  const up = () => b.classList.remove('pressed');
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('pointerleave', up);
});

// свайпы по игровому экрану (кроме кнопок): каждые ~18 px движения — новое направление
let swipe = null;
$('screen-game').addEventListener('pointerdown', e => {
  Snd.init();
  if (!settings.swipe || e.target.closest('button')) return;
  swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
$('screen-game').addEventListener('pointermove', e => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
  steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? PM.RIGHT : PM.LEFT) : (dy > 0 ? PM.DOWN : PM.UP));
  swipe.x = e.clientX; swipe.y = e.clientY;
});
const endSwipe = e => { if (swipe && e.pointerId === swipe.id) swipe = null; };
$('screen-game').addEventListener('pointerup', endSwipe);
$('screen-game').addEventListener('pointercancel', endSwipe);
document.addEventListener('pointerdown', () => { Snd.init(); keyboardUser = false; }, { passive: true });

/* ── Запуск ── */
R.init($('gameCanvas'));
applySettings();
saveStats();          // перенос прежнего формата рекордов сразу при первом запуске
refreshMenu();
requestAnimationFrame(frame);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { hero.w = 0; R.freshFonts(); dirty = true; });

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const modal = ['rules', 'stats', 'ach', 'history', 'settings'].find(isOpen);
  if (modal) closeModal(modal);
  else if (screen !== 'game') return false;
  else if (anyOverlay()) toMenu();                          // пауза или итог
  else { pauseGame(); if (!paused) toMenu(); }
  return true;
};
