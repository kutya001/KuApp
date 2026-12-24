'use strict';
/* ═══════════════════════════════════════════════════════════════
 * НАЙДИ ПАРУ — интерфейс: меню, партия, ввод (тач, мышь, клавиатура),
 * раскладка поля под экран, пауза, сохранение, статистика, достижения, история.
 * ═════════════════════════════════════════════════════════════ */
const E = MemEngine;
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmtT = ms => { const s = Math.floor(Math.max(0, ms || 0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtLeft = ms => fmtT(Math.ceil(Math.max(0, ms) / 1000) * 1000);       // обратный отсчёт: «0:01» до самого конца
const fmtLong = ms => ms >= 36e5 ? Math.floor(ms / 36e5) + ' ч ' + Math.floor(ms % 36e5 / 6e4) + ' мин' : fmtT(ms);   // время в игре
const plural = (n, a, b, c) => { const m = Math.abs(n) % 10, h = Math.abs(n) % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const movesW = n => n + ' ' + plural(n, 'ход', 'хода', 'ходов');
const pairsW = n => n + ' ' + plural(n, 'пара', 'пары', 'пар');
const dateKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const today = () => dateKey(new Date());
const fmtDay = k => k.slice(8, 10) + '.' + k.slice(5, 7);
const sizeName = E.sizeName;
const nonNeg = v => Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), 1e9) : 0;
const MODE_NAME = { classic: 'Классика', timed: 'На время', limited: 'Лимит ходов', duo: 'Вдвоём', daily: 'Испытание дня' };
const MODE_ICON = { classic: '🎮', timed: '⏱', limited: '🧮', duo: '👥', daily: '📅' };
const PLAYER = ['Игрок 1', 'Игрок 2'];
const HINTS = { classic: 'Открой две карты: совпали — остаются открытыми', timed: 'Найди все пары до конца отсчёта',
  limited: 'Найди все пары, пока не кончились ходы', duo: 'Нашёл пару — ходи ещё раз. У кого больше пар — тот победил',
  daily: 'Одна раскладка на день — одинаковая у всех' };

/* ═══ Хранилище ═══ */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
// memory_best и memory_size — ключи прежней версии (рекорды по полю и выбранный размер), формат сохранён
const KEYS = { best: 'memory_best', size: 'memory_size', settings: 'memory_settings', stats: 'memory_stats', ach: 'memory_ach',
  hist: 'memory_history', save: 'memory_save', daily: 'memory_daily' };

/* Флаги-эмодзи на части систем (Windows) рисуются двумя буквами — тогда набор «Флаги» не показываем */
const FLAGS_OK = (() => {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return true;
    x.textBaseline = 'top'; x.font = '26px sans-serif'; x.fillStyle = '#000';
    x.fillText('🇰🇬', 0, 2);
    const d = x.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < d.length; i += 4)
      if (d[i + 3] > 60 && (Math.abs(d[i] - d[i + 1]) > 50 || Math.abs(d[i + 1] - d[i + 2]) > 50)) return true;   // цветной пиксель — флаг есть
    return false;
  } catch (e) { return true; }
})();
const setAvailable = id => E.SET_IDS.indexOf(id) >= 0 && (id !== 'flags' || FLAGS_OK);
const SETS_SHOWN = E.SET_IDS.filter(setAvailable);

/* ── Настройки ── */
const DELAYS = { fast: 600, normal: 900, slow: 1400 };
const settings = (() => {
  const o = asObj(store.get(KEYS.settings, null)), s = { set: 'sport', delay: 'normal', sound: true, vibro: true };
  if (typeof o.set === 'string' && setAvailable(o.set)) s.set = o.set;
  if (typeof o.delay === 'string' && Object.prototype.hasOwnProperty.call(DELAYS, o.delay)) s.delay = o.delay;
  for (const k of ['sound', 'vibro']) if (typeof o[k] === 'boolean') s[k] = o[k];
  return s;
})();
const saveSettings = () => store.set(KEYS.settings, settings);
let pairsSel = (() => { const p = store.get(KEYS.size, 8); return typeof p === 'number' && E.SIZES[p] ? p : 8; })();

/* ── Рекорды по полю (memory_best): { "8": { tries, time, wins } } ── */
let best = E.cleanBest(store.get(KEYS.best, null));
const saveBest = () => store.set(KEYS.best, best);

/* ── Статистика ── */
const SOLO_MODES = ['classic', 'timed', 'limited', 'daily'];
const blankStats = () => ({ games: 0, wins: 0, losses: 0, quits: 0, pairs: 0, moves: 0, time: 0, bestCombo: 0, slips: 0,
  modes: { classic: { g: 0, w: 0 }, timed: { g: 0, w: 0 }, limited: { g: 0, w: 0 }, daily: { g: 0, w: 0 }, duo: { g: 0, p1: 0, p2: 0, d: 0 } },
  sets: {} });
let stats = (() => {
  const raw = store.get(KEYS.stats, null), o = asObj(raw), s = blankStats();
  for (const k of ['games', 'wins', 'losses', 'quits', 'pairs', 'moves', 'time', 'bestCombo', 'slips']) s[k] = nonNeg(o[k]);
  const m = asObj(o.modes);
  for (const k of SOLO_MODES) { const r = asObj(m[k]); s.modes[k].g = nonNeg(r.g); s.modes[k].w = Math.min(nonNeg(r.w), s.modes[k].g); }
  const d = asObj(m.duo); s.modes.duo = { g: nonNeg(d.g), p1: nonNeg(d.p1), p2: nonNeg(d.p2), d: nonNeg(d.d) };
  const st = asObj(o.sets);
  for (const k of E.SET_IDS) if (nonNeg(st[k])) s.sets[k] = nonNeg(st[k]);
  if (raw === null) {
    // первая версия хранила только победы по полям (спорт-эмодзи, классика) — переносим в статистику
    const w = E.SIZE_LIST.reduce((a, p) => a + (best[p] ? best[p].wins : 0), 0);
    if (w) { s.games = s.wins = s.modes.classic.g = s.modes.classic.w = w; s.sets.sport = w; }
  }
  s.wins = Math.min(s.wins, s.games);
  return s;
})();
const saveStats = () => store.set(KEYS.stats, stats);

/* ── Достижения ── */
let unlocked = (() => {
  const o = asObj(store.get(KEYS.ach, null)), u = {};
  for (const a of E.ACH) if (Number.isFinite(o[a.id]) && o[a.id] > 0) u[a.id] = o[a.id];
  return u;
})();

/* ── История (последние 50 партий) ── */
const HIST_MAX = 50, RESULTS = ['win', 'lose', 'quit', 'p1', 'p2', 'draw'];
let hist = (() => {
  const h = store.get(KEYS.hist, []);
  if (!Array.isArray(h)) return [];
  return h.filter(x => x && typeof x === 'object' && E.MODES.indexOf(x.m) >= 0 && E.SIZES[x.p] && E.SET_IDS.indexOf(x.s) >= 0 &&
      RESULTS.indexOf(x.r) >= 0 && Number.isFinite(x.t))
    .slice(0, HIST_MAX)
    .map(x => ({ t: x.t, m: x.m, p: x.p, s: x.s, r: x.r, mv: nonNeg(x.mv), ms: nonNeg(x.ms), f: nonNeg(x.f), pr: x.pr === 1 ? 1 : 0,
      sc: Array.isArray(x.sc) && x.sc.length === 2 ? x.sc.map(nonNeg) : null }));
})();

/* ── Испытание дня: попытки (att), результаты первых попыток (res), серия дней ── */
const daily = (() => {
  const o = asObj(store.get(KEYS.daily, null)), d = { att: {}, res: {}, streak: 0, best: 0, last: '' };
  const att = asObj(o.att), res = asObj(o.res);
  for (const k in att) if (E.DATE_RE.test(k) && att[k] === 1) d.att[k] = 1;
  for (const k in res) {
    const r = asObj(res[k]);
    if (E.DATE_RE.test(k) && Number.isInteger(r.mv) && r.mv > 0 && Number.isFinite(r.ms) && r.ms > 0) d.res[k] = { mv: r.mv, ms: Math.round(r.ms) };
  }
  if (typeof o.last === 'string' && E.DATE_RE.test(o.last)) d.last = o.last;
  for (const f of ['streak', 'best']) if (Number.isInteger(o[f]) && o[f] >= 0 && o[f] < 1e5) d[f] = o[f];
  d.best = Math.max(d.best, d.streak);
  return d;
})();
// текущая серия: последний пройденный день — сегодня или вчера
const dailyStreak = () => daily.last && dayNum(today()) - dayNum(daily.last) <= 1 ? daily.streak : 0;
function saveDaily() {
  for (const f of ['att', 'res']) { const ks = Object.keys(daily[f]).sort(); while (ks.length > 120) delete daily[f][ks.shift()]; }
  store.set(KEYS.daily, daily);
}
