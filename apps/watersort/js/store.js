'use strict';
/* ═══════════════════════════════════════════════════════════════
 * СОРТИРОВКА ЦВЕТОВ — интерфейс: меню, партия, ввод (тач, мышь, клавиатура), анимация
 * переливания, подсказки и поиск тупиков (решатель кусками по ~8 мс), сохранение партии,
 * прогресс кампании, головоломка дня, статистика, достижения, настройки.
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const $$ = s => document.querySelectorAll(s);
const fmt = n => (n || 0).toLocaleString('ru-RU');
const fmtTime = s => { s = Math.max(0, s | 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const movesWord = n => n + ' ' + plural(n, 'ход', 'хода', 'ходов');
const dateKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = () => dateKey(new Date());
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
const posInt = v => Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
const NLV = WSE.LEVELS.length, PER = WSE.PER_CHAPTER;
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// Палитра: первые 8 — неоновые цвета набора (тот же порядок, что в прежней версии), дальше — для 9–12 цветов
// (original — настоящие краски и сиропы). COLORS и DARK меняются на месте: на них ссылается отрисовка
const PALETTES = {
  neon: ['#5b8cff', '#51f58b', '#ff9f43', '#ff5d7d', '#ffd60a', '#c77dff', '#00e5ff', '#ff4dd2', '#f2f4ff', '#a8703f', '#7d859e', '#a3123a'],
  original: ['#1b57c9', '#2a9a4a', '#f2831a', '#d61f2c', '#f9d51c', '#7a38b8', '#58c8ec', '#f48fbd', '#f6f1e4', '#7b4a20', '#868d94', '#651030']
};
const COLORS = PALETTES[KuTheme.art()].slice();
const COLOR_NAMES = ['синий', 'зелёный', 'оранжевый', 'красный', 'жёлтый', 'фиолетовый', 'голубой', 'розовый', 'белый', 'коричневый', 'серый', 'бордовый'];
const SYMBOLS = ['●', '▲', '■', '◆', '★', '♥', '✚', '✖', '☾', '✿', '♣', '♠'];
const DARKS = { neon: [9, 10, 11], original: [0, 1, 3, 5, 9, 10, 11] };          // на этих цветах значок светлый
const DARK = COLORS.map((c, i) => DARKS[KuTheme.art()].includes(i));

/* ═══ Хранилище ═══ (доступ может быть запрещён, данные — испорчены: всё проверяем) */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const KEYS = {
  prog: 'watersort2', stats: 'watersort2_stats', ach: 'watersort2_ach', daily: 'watersort2_daily',
  set: 'watersort2_settings', save: 'watersort2_save',
  oldDone: 'watersort_completed', oldBest: 'watersort_best'     // прежняя версия (12 уровней) — только читаем
};

/* ── Прогресс кампании: lv[n] = { s: звёзды 1–3, m: лучший результат ходов, t: лучшее время } ──
 * При первом запуске новой версии переносим 12 уровней прежней: пройденный уровень N остаётся
 * пройденным (звёзды — по прежним правилам; ходы прежних случайных раскладок не переносим). */
const OLD_PAR = [12, 15, 20, 22, 28, 30, 35, 38, 45, 48, 55, 60];
const progress = (() => {
  const raw = store.get(KEYS.prog, null), o = asObj(raw), pr = { v: 1, lv: {} };
  const lv = asObj(o.lv);
  for (const k in lv) {
    const n = +k, r = asObj(lv[k]);
    if (!Number.isInteger(n) || n < 1 || n > NLV || !Number.isInteger(r.s) || r.s < 1 || r.s > 3) continue;
    pr.lv[n] = { s: r.s, m: posInt(r.m), t: posInt(r.t) };
  }
  if (raw === null || typeof raw !== 'object') {
    const done = asObj(store.get(KEYS.oldDone, null)), best = asObj(store.get(KEYS.oldBest, null));
    for (let id = 1; id <= 12; id++) {
      const b = best[id];
      if (done[id] && Number.isFinite(b) && b > 0) pr.lv[id] = { s: b <= OLD_PAR[id - 1] ? 3 : b <= OLD_PAR[id - 1] * 1.5 ? 2 : 1, m: 0, t: 0 };
    }
    pr.migrated = Object.keys(pr.lv).length;
    store.set(KEYS.prog, pr);
  }
  return pr;
})();
const saveProgress = () => store.set(KEYS.prog, progress);
const isDone = n => !!progress.lv[n];
const isUnlocked = n => n === 1 || isDone(n - 1) || isDone(n) || (saves.level && saves.level.id === n);
const doneCount = () => Object.keys(progress.lv).length;
const starsTotal = () => Object.values(progress.lv).reduce((s, r) => s + r.s, 0);
const nextLevel = () => { for (let n = 1; n <= NLV; n++) if (!isDone(n)) return n; return 0; };
const chapterOf = n => Math.floor((n - 1) / PER);

/* ── Настройки ── */
const settings = (() => {
  const o = asObj(store.get(KEYS.set, null));
  const s = { sound: true, vibration: true, symbols: false, autopour: true, numbers: true, anim: 'normal', free: '8/4/2' };
  for (const k of ['sound', 'vibration', 'symbols', 'autopour', 'numbers']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (['normal', 'fast', 'off'].includes(o.anim)) s.anim = o.anim;
  if (WSE.parseSpec(o.free)) s.free = o.free;
  return s;
})();
const saveSettings = () => store.set(KEYS.set, settings);
const animMode = () => REDUCED ? 'off' : settings.anim;

/* ── Статистика ── */
const STAT_KEYS = ['solved', 'solvedLv', 'solvedDaily', 'solvedFree', 'pours', 'time', 'hints', 'undos', 'tubes', 'perfect', 'optimal', 'noHelp', 'restarts'];
const stats = (() => {
  const o = asObj(store.get(KEYS.stats, null)), s = {};
  for (const k of STAT_KEYS) s[k] = posInt(o[k]);
  return s;
})();
const saveStats = () => store.set(KEYS.stats, stats);

/* ── Головоломка дня: done[дата] = { m, t, s }, серия дней ── */
const daily = (() => {
  const o = asObj(store.get(KEYS.daily, null)), d = { done: {}, last: '', streak: 0, best: 0 };
  const done = asObj(o.done);
  for (const k in done) {
    const r = asObj(done[k]);
    if (/^\d{4}-\d\d-\d\d$/.test(k) && posInt(r.m)) d.done[k] = { m: posInt(r.m), t: posInt(r.t), s: Math.min(3, Math.max(1, posInt(r.s) || 1)) };
  }
  if (typeof o.last === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.last)) d.last = o.last;
  d.streak = posInt(o.streak); d.best = Math.max(posInt(o.best), d.streak);
  return d;
})();
const saveDaily = () => {
  const ks = Object.keys(daily.done).sort();
  while (ks.length > 400) delete daily.done[ks.shift()];
  store.set(KEYS.daily, daily);
};
const dailyStreak = () => daily.last && dayNum(today()) - dayNum(daily.last) <= 1 ? daily.streak : 0;

let unlocked = asObj(store.get(KEYS.ach, null));

/* ── Сохранённые партии: по одной на режим — { id, spec?, mv: [[откуда, куда], …], x, sec, h, u, hu } ── */
const saves = (() => {
  const o = asObj(store.get(KEYS.save, null)), s = {};
  for (const mode of ['level', 'daily', 'free']) {
    const r = asObj(o[mode]);
    if (!Array.isArray(r.mv) || !r.mv.every(m => Array.isArray(m) && m.length === 2 && m.every(x => Number.isInteger(x) && x >= 0 && x < 16))) continue;
    if (mode === 'level' && !(Number.isInteger(r.id) && r.id >= 1 && r.id <= NLV)) continue;
    if (mode === 'daily' && !(typeof r.id === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.id))) continue;
    if (mode === 'free' && !(typeof r.id === 'string' && r.id.length < 80 && WSE.parseSpec(r.spec))) continue;
    s[mode] = { id: r.id, spec: r.spec, mv: r.mv.slice(0, 2000), x: !!r.x, sec: posInt(r.sec), h: Math.min(3, posInt(r.h)), u: posInt(r.u), hu: posInt(r.hu) };
  }
  return s;
})();
const writeSaves = () => store.set(KEYS.save, saves);
