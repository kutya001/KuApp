'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Дино — интерфейс: меню, режимы, ввод (клавиши, мышь, касания, свайпы), игровой цикл,
 * пауза, конец забега, статистика, достижения, скины, история, настройки, хранилище.
 * ═════════════════════════════════════════════════════════════════════════ */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const E = DinoEngine, R = DinoRender, TH = DinoTheme;
const fmt = n => Math.floor(n || 0).toLocaleString('ru-RU');
const now = () => performance.now();
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const nn = v => (Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), 1e12) : 0);      // неотрицательное целое из хранилища
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const fmtDur = ms => {
  const s = Math.floor(Math.max(0, ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
const dateKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ruDate = k => k.slice(8, 10) + '.' + k.slice(5, 7);
const toast = (m, k, d) => { if (window.KuArcade) KuArcade.toast(m, ((k || '') + (screen === 'game' ? ' top' : '')).trim(), d); };

/* ═══ Хранилище ═══ */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
};
// dino_best — рекорд прежней версии (другие очки): не трогаем, переносим в «Классику» пересчётом
const KEY = { oldBest: 'dino_best', stats: 'dino_stats', set: 'dino_settings', hist: 'dino_history', ach: 'dino_ach', daily: 'dino_daily' };
const MODES = {
  classic: { name: 'Классика', short: 'КЛАССИКА', icon: '🦖' },
  daily: { name: 'Испытание дня', short: 'ИСПЫТАНИЕ ДНЯ', icon: '📅' },
  hardcore: { name: 'Хардкор', short: 'ХАРДКОР', icon: '🔥' },
  practice: { name: 'Тренировка', short: 'ТРЕНИРОВКА', icon: '🎯' }
};
const COUNTED = ['classic', 'daily', 'hardcore'];
const MEDALS = [{ t: 100, icon: '🥉', name: 'Бронза' }, { t: 300, icon: '🥈', name: 'Серебро' }, { t: 700, icon: '🥇', name: 'Золото' }, { t: 1500, icon: '💎', name: 'Платина' }];
const medalOf = s => MEDALS.reduce((m, x, i) => s >= x.t ? i + 1 : m, 0);
const HISTORY_MAX = 40;
const RESTART_LOCK = 700;        // мс после проигрыша, когда «Играть снова» не срабатывает (защита от случайного касания)
const OVER_DELAY = 400;          // окно итогов — после короткой паузы на месте аварии
const COUNTDOWN = 1200;          // отсчёт после паузы

/* ── Настройки ── */
const reducedPref = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
const PR_SPEEDS = [6, 8.5, 10, 13, 15];
const settings = (() => {
  const o = asObj(store.get(KEY.set, null));
  const s = { sound: true, vibration: true, reduce: reducedPref, zones: true, skin: 'neon', theme: 0, ctl: 'two', swap: false, seen: 0, pr: { speed: 6, types: 'all', boxes: false } };
  for (const k of ['sound', 'vibration', 'reduce', 'zones']) if (typeof o[k] === 'boolean') s[k] = o[k];
  // управление касаниями: two — две кнопки, swipe — жесты, low — присед полосой внизу.
  // Прежний переключатель zones (присед ниже середины) остаётся в сохранении: выключен — значит, жесты.
  if (['two', 'swipe', 'low'].includes(o.ctl)) s.ctl = o.ctl; else if (o.zones === false) s.ctl = 'swipe';
  if (typeof o.swap === 'boolean') s.swap = o.swap;
  s.seen = Math.min(9, nn(o.seen));
  if (typeof o.skin === 'string' && R.SKINS.some(x => x.id === o.skin)) s.skin = o.skin;
  if (Number.isInteger(o.theme) && o.theme >= 0 && o.theme <= 3) s.theme = o.theme;
  const p = asObj(o.pr);
  if (PR_SPEEDS.includes(p.speed)) s.pr.speed = p.speed;
  if (['all', 'cactus', 'ptero'].includes(p.types)) s.pr.types = p.types;
  if (typeof p.boxes === 'boolean') s.pr.boxes = p.boxes;
  return s;
})();
const saveSettings = () => store.set(KEY.set, settings);

/* ── Статистика ──
 * by[mode]: runs — забеги, best — рекорд (в «Испытании дня» — лучшая зачётная попытка), sum — сумма очков,
 * time — мс, jumps, medals — сколько раз получена каждая медаль. total — по всем режимам, кроме тренировки. */
const blankMode = () => ({ runs: 0, best: 0, sum: 0, time: 0, jumps: 0, medals: [0, 0, 0, 0] });
const TOTAL_KEYS = ['runs', 'score', 'jumps', 'drops', 'ducked', 'birds', 'cacti', 'time', 'dCactus', 'dBird', 'maxMedal', 'best'];
function loadStats() {
  const o = asObj(store.get(KEY.stats, null));
  const st = { by: {}, total: {}, practice: { runs: 0, time: 0, hits: 0 }, legacy: null };
  const by = asObj(o.by);
  for (const m of COUNTED) {
    const r = asObj(by[m]), x = blankMode();
    for (const f of ['runs', 'best', 'sum', 'time', 'jumps']) x[f] = nn(r[f]);
    if (Array.isArray(r.medals)) for (let i = 0; i < 4; i++) x.medals[i] = nn(r.medals[i]);
    st.by[m] = x;
  }
  const t = asObj(o.total);
  for (const k of TOTAL_KEYS) st.total[k] = nn(t[k]);
  st.total.maxMedal = Math.min(4, st.total.maxMedal);
  const p = asObj(o.practice);
  for (const k of ['runs', 'time', 'hits']) st.practice[k] = nn(p[k]);
  const lg = asObj(o.legacy);
  if (nn(lg.old) > 0) st.legacy = { old: nn(lg.old), conv: nn(lg.conv) };
  return st;
}
let stats = loadStats();
// перенос рекорда прежней версии (один раз): старые очки шли быстрее — пересчёт по времени забега
(() => {
  if (stats.legacy) return;
  const old = parseInt(store.raw(KEY.oldBest), 10);
  if (!(Number.isFinite(old) && old > 0 && old < 1e9)) return;
  const conv = E.legacyConvert(old);
  stats.legacy = { old, conv };
  if (conv > stats.by.classic.best) stats.by.classic.best = conv;
  stats.total.best = Math.max(stats.total.best, conv);
  stats.total.maxMedal = Math.max(stats.total.maxMedal, medalOf(conv));
  store.set(KEY.stats, stats);
})();
const saveStats = () => store.set(KEY.stats, stats);

/* ── Испытание дня ── done: { 'ГГГГ-ММ-ДД': очки зачётной попытки }, att — день, в который попытка начата,
 * cur — прогресс идущей зачётной попытки (если вкладку закрыли посреди забега — засчитывается он) */
function loadDaily() {
  const o = asObj(store.get(KEY.daily, null));
  const d = { done: {}, att: '', cur: null, streak: 0, bestStreak: 0, last: '' };
  const done = asObj(o.done);
  for (const k in done) if (DATE_RE.test(k)) d.done[k] = nn(done[k]);
  if (typeof o.att === 'string' && DATE_RE.test(o.att)) d.att = o.att;
  if (typeof o.last === 'string' && DATE_RE.test(o.last)) d.last = o.last;
  d.streak = nn(o.streak); d.bestStreak = Math.max(nn(o.bestStreak), d.streak);
  const c = asObj(o.cur);
  if (typeof c.d === 'string' && DATE_RE.test(c.d)) d.cur = { d: c.d, score: nn(c.score) };
  return d;
}
let daily = loadDaily();
function saveDaily() {
  const keys = Object.keys(daily.done).sort();
  while (keys.length > 120) delete daily.done[keys.shift()];
  store.set(KEY.daily, daily);
}
function recordDaily(day, score) {
  if (daily.done[day] != null) return;
  daily.done[day] = score;
  const gap = daily.last ? dayNum(day) - dayNum(daily.last) : 99;
  daily.streak = gap === 1 ? daily.streak + 1 : gap === 0 ? daily.streak : 1;
  daily.last = day;
  daily.bestStreak = Math.max(daily.bestStreak, daily.streak);
  daily.cur = null;
  saveDaily();
}
const dailyStreak = () => { const td = dateKey(new Date()); return daily.last && dayNum(td) - dayNum(daily.last) <= 1 ? daily.streak : 0; };
// зачётная попытка прервана (вкладку закрыли посреди забега) — засчитываем сохранённый прогресс
let recoveredDaily = false;
if (daily.cur && daily.done[daily.cur.d] == null) {
  const c = daily.cur;
  recoveredDaily = true;
  recordDaily(c.d, c.score);
  if (c.score > stats.by.daily.best) { stats.by.daily.best = c.score; stats.total.best = Math.max(stats.total.best, c.score); saveStats(); }
}

/* ── История ── */
const history = (() => {
  const a = store.get(KEY.hist, []);
  if (!Array.isArray(a)) return [];
  return a.filter(h => h && typeof h === 'object' && MODES[h.m] && Number.isFinite(h.t)).slice(0, HISTORY_MAX).map(h => ({
    t: h.t, m: h.m, s: nn(h.s), med: Math.min(4, nn(h.med)), c: ['cactus', 'ptero', 'quit'].includes(h.c) ? h.c : 'quit',
    nb: !!h.nb, dz: [0, 1, 2].includes(h.dz) ? h.dz : 0, j: nn(h.j), ms: nn(h.ms)
  }));
})();
const saveHistory = () => store.set(KEY.hist, history.slice(0, HISTORY_MAX));

/* ═══ Достижения ═══ */
const ACH = [
  { id: 'first', icon: '🦕', title: 'Первый забег', desc: 'Завершите забег в любом режиме, кроме тренировки' },
  { id: 'night', icon: '🌙', title: 'Ночной бегун', desc: 'Доберитесь до ночи — 700 очков за забег' },
  { id: 's1000', icon: '💯', title: 'Тысяча', desc: 'Наберите 1 000 очков за забег' },
  { id: 'maxspeed', icon: '⚡', title: 'Предельная скорость', desc: 'Разгонитесь до максимума в «Классике» (≈ 1 660 очков)' },
  { id: 'themes', icon: '🎨', title: 'Все краски', desc: 'Увидьте все 4 темы за один забег (≈ 2 100 очков)' },
  { id: 's5000', icon: '🌟', title: 'Пять тысяч', desc: 'Наберите 5 000 очков за забег' },
  { id: 's10000', icon: '👑', title: 'Десять тысяч', desc: 'Наберите 10 000 очков за забег' },
  { id: 'ducker', icon: '🦅', title: 'Ниже травы', desc: 'Пригнитесь под 25 птеродактилями (всего)', prog: () => [stats.total.ducked, 25] },
  { id: 'triple', icon: '🌵', title: 'Через тройку', desc: 'Перепрыгните группу из трёх больших кактусов' },
  { id: 'dropper', icon: '🪂', title: 'Камнем вниз', desc: 'Сделайте 50 быстрых падений (↓ в прыжке), всего', prog: () => [stats.total.drops, 50] },
  { id: 'hard1000', icon: '🔥', title: 'Хардкорщик', desc: 'Наберите 1 000 очков в «Хардкоре»' },
  { id: 'daily1', icon: '📅', title: 'Испытатель', desc: 'Пройдите испытание дня (зачётная попытка)' },
  { id: 'daily7', icon: '🗓️', title: 'Неделя испытаний', desc: 'Испытание дня 7 дней подряд', prog: () => [daily.bestStreak, 7] },
  { id: 'marathon', icon: '🏃', title: 'Марафонец', desc: 'Пробегите всего 50 000 очков', prog: () => [stats.total.score, 50000] },
  { id: 'jumper', icon: '🦘', title: 'Попрыгунчик', desc: 'Сделайте 1 000 прыжков', prog: () => [stats.total.jumps, 1000] }
];
let unlocked = (() => { const o = asObj(store.get(KEY.ach, null)), u = {}; for (const a of ACH) if (Number.isFinite(o[a.id]) && o[a.id] > 0) u[a.id] = o[a.id]; return u; })();
const saveAch = () => store.set(KEY.ach, unlocked);
if (recoveredDaily && !unlocked.daily1) { unlocked.daily1 = Date.now(); saveAch(); }   // прерванная зачётная попытка — тоже зачёт
function award(id, list) { if (unlocked[id]) return; unlocked[id] = Date.now(); list.push(id); }

/* ═══ Скины: открываются медалями и достижениями ═══ */
const SKIN_NEED = { retro: { medal: 1 }, robo: { medal: 2 }, bones: { medal: 3 }, dragon: { medal: 4 },
  ninja: { ach: 'ducker' }, magma: { ach: 'hard1000' }, galaxy: { ach: 'daily1' }, king: { ach: 's5000' } };
const skinOpen = id => { const n = SKIN_NEED[id]; if (!n) return true; return n.medal ? stats.total.maxMedal >= n.medal : !!unlocked[n.ach]; };
const skinNeedText = id => {
  const n = SKIN_NEED[id];
  if (!n) return R.skinById(id).desc || '';
  if (n.medal) { const m = MEDALS[n.medal - 1]; return `Медаль ${m.icon} — ${fmt(m.t)} очков за забег`; }
  const a = ACH.find(x => x.id === n.ach); return `Достижение «${a.title}»`;
};
if (!skinOpen(settings.skin)) settings.skin = 'neon';
