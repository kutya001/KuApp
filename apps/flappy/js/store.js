'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Интерфейс: экраны, ввод, режимы, сохранение, статистика, достижения, история.
 * ═════════════════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const fmt = n => Number(n || 0).toLocaleString('ru-RU');
const KEYS = { best: 'flappy_best', stats: 'flappy_stats', ach: 'flappy_ach', hist: 'flappy_hist', daily: 'flappy_daily', settings: 'flappy_settings' };
const store = {
  raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  get(k) { const s = store.raw(k); if (s == null) return null; try { return JSON.parse(s); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {} }
};
// данные из хранилища могут быть испорчены — берём только конечные неотрицательные числа
const num = (v, max) => (typeof v === 'number' && isFinite(v) && v > 0) ? Math.min(Math.floor(v), max || 1e9) : 0;
const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MODE_IDS = ['classic', 'hard', 'daily', 'train'];
const MODE_NAME = { classic: 'Классика', hard: 'Хардкор', daily: 'Испытание дня', train: 'Тренировка' };
const MODE_ICON = { classic: '🐦', hard: '🔥', daily: '📅', train: '🎯' };
const PRESET_NAME = { easy: 'Спокойно', classic: 'Классика', hard: 'Хардкор' };
const MEDAL_ICON = { bronze: '🥉', silver: '🥈', gold: '🥇', platinum: '💎' };
const DAILY_TRIES = 3;
const CD_STEP = 600, CD_MS = 3 * CD_STEP;      // отсчёт 3-2-1 после паузы
const LOCK_MS = 400;                           // защита от случайного касания: окно итогов отвечает через 0,4 с

/* ═══ Настройки ═══ */
const settings = (() => {
  const o = obj(store.get(KEYS.settings));
  let calm = false;
  try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  return {
    sound: o.sound !== false, vibro: o.vibro !== false,
    calm: typeof o.calm === 'boolean' ? o.calm : calm,
    skin: typeof o.skin === 'string' ? o.skin : 'neon',
    preset: Object.prototype.hasOwnProperty.call(FE.MODES, o.preset) ? o.preset : 'classic'
  };
})();
const saveSettings = () => store.set(KEYS.settings, settings);

/* ═══ Статистика ═══ */
const blankMode = () => ({ games: 0, best: 0, sum: 0, passes: 0, flaps: 0, time: 0, clean: 0, hits: 0, bestStreak: 0 });
function loadStats() {
  const o = obj(store.get(KEYS.stats)), s = { modes: {}, medals: { bronze: 0, silver: 0, gold: 0, platinum: 0 } };
  for (const m of MODE_IDS) {
    const src = obj(obj(o.modes)[m]), d = blankMode();
    for (const k in d) d[k] = num(src[k]);
    s.modes[m] = d;
  }
  for (const k in s.medals) s.medals[k] = num(obj(o.medals)[k]);
  // рекорд прежней версии (ключ flappy_best) — это рекорд Классики; ключ и дальше обновляется
  const legacy = parseInt(store.raw(KEYS.best), 10);
  if (legacy > 0 && legacy < 1e6) s.modes.classic.best = Math.max(s.modes.classic.best, legacy);
  return s;
}
const stats = loadStats();
function saveStats() { store.set(KEYS.stats, stats); store.set(KEYS.best, String(stats.modes.classic.best)); }
const totalOf = k => MODE_IDS.reduce((s, m) => s + stats.modes[m][k], 0);

/* ═══ Достижения ═══ */
const ACH = [
  { id: 'first', icon: '🐣', name: 'Первый пролёт', desc: 'Пролетите первую трубу' },
  { id: 'bronze', icon: '🥉', name: 'Бронза', desc: '10 очков за игру (Классика, Хардкор или Испытание)' },
  { id: 'silver', icon: '🥈', name: 'Серебро', desc: '20 очков за игру' },
  { id: 'gold', icon: '🥇', name: 'Золото', desc: '30 очков за игру' },
  { id: 'platinum', icon: '💎', name: 'Платина', desc: '40 очков за игру' },
  { id: 'hard10', icon: '🔥', name: 'Хардкорщик', desc: '10 очков в Хардкоре' },
  { id: 'hard25', icon: '☠️', name: 'Железные нервы', desc: '25 очков в Хардкоре' },
  { id: 'daily1', icon: '📅', name: 'Вызов принят', desc: 'Сыграйте Испытание дня' },
  { id: 'daily5', icon: '🗓️', name: 'Пять дней', desc: 'Испытание дня в 5 разных дней' },
  { id: 'clean25', icon: '🎯', name: 'Снайпер', desc: '25 чистых пролётов подряд в Тренировке' },
  { id: 'clean50', icon: '🤖', name: 'Автопилот', desc: '50 чистых пролётов подряд в Тренировке' },
  { id: 'pipes500', icon: '🏁', name: 'Марафонец', desc: 'Всего 500 пролётов' },
  { id: 'games50', icon: '🎮', name: 'Завсегдатай', desc: 'Сыграйте 50 игр' },
  { id: 'oops', icon: '🙈', name: 'Бывает', desc: 'Закончите игру с нулём очков' },
  { id: 'flock', icon: '🐦', name: 'Стая', desc: 'Откройте 5 птиц' }
];
const unlocked = (() => {
  const o = obj(store.get(KEYS.ach)), r = {};
  for (const a of ACH) { const v = num(o[a.id], 1e15); if (v) r[a.id] = v; }
  return r;
})();
const saveAch = () => store.set(KEYS.ach, unlocked);
const skinOpen = s => !s.ach || !!unlocked[s.ach];
const currentSkin = () => { const s = skinById(settings.skin); return skinOpen(s) ? s : SKINS[0]; };

/* ═══ История (последние 30 игр) ═══ */
const history = (() => {
  const a = store.get(KEYS.hist);
  if (!Array.isArray(a)) return [];
  return a.filter(e => e && typeof e === 'object' && MODE_IDS.includes(e.m) && num(e.t, 1e15) > 0 && typeof e.s === 'number' && isFinite(e.s)).slice(0, 30);
})();

/* ═══ Испытание дня: days[дата] = { b: рекорд дня, a: использовано попыток, s: очки попыток } ═══ */
const daily = (() => {
  const o = obj(store.get(KEYS.daily));
  const d = { days: {}, last: DAY_RE.test(o.last) ? o.last : '', streak: num(o.streak), bestStreak: num(o.bestStreak) };
  for (const [k, v0] of Object.entries(obj(o.days))) {
    if (!DAY_RE.test(k)) continue;
    const v = obj(v0), rec = { b: num(v.b), a: Math.min(num(v.a), DAILY_TRIES), s: Array.isArray(v.s) ? v.s.slice(0, DAILY_TRIES).map(x => num(x)) : [] };
    if (rec.a || rec.b) d.days[k] = rec;          // пустые и испорченные записи не нужны
  }
  return d;
})();
function saveDaily() {
  const keys = Object.keys(daily.days).sort();
  while (keys.length > 120) delete daily.days[keys.shift()];
  store.set(KEYS.daily, daily);
}
const dayPeek = k => daily.days[k] || { b: 0, a: 0, s: [] };
const dayRec = k => daily.days[k] || (daily.days[k] = { b: 0, a: 0, s: [] });
const dayNum = k => { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const today = () => FE.dateKey(new Date());
const dailyStreak = () => (daily.last && dayNum(today()) - dayNum(daily.last) <= 1) ? daily.streak : 0;
const daysPlayed = () => Object.values(daily.days).filter(d => d.a > 0).length;
const dayLabel = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };
