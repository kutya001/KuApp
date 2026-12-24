'use strict';
/* ═══════════════════════════════════════════════════════════════
 * САПЁР — интерфейс: меню, партия, ввод (мышь, тач, клавиатура), масштаб,
 * подсказки, статистика и рекорды, сохранение партии, достижения.
 * ═════════════════════════════════════════════════════════════ */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = n => (n || 0).toLocaleString('ru-RU');
const fmtT = ms => { ms = Math.max(0, ms | 0); const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000); return m + ':' + String(s).padStart(2, '0'); };
const fmtT1 = ms => { ms = Math.max(0, ms | 0); return fmtT(ms) + '.' + Math.floor((ms % 1000) / 100); };
const toast = (m, k, d) => { if (window.KuArcade) KuArcade.toast(m, ((k || '') + (screen === 'game' ? ' top' : '')).trim(), d); };
const now = () => performance.now();
const dateKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const LV = MSE.LEVELS;

/* ═══ Хранилище ═══ */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const KEYS = { set: 'm_settings', stats: 'm_stats2', ach: 'm_ach', hist: 'm_history', save: 'm_save', daily: 'm_daily', oldBest: 'm_best', oldStats: 'm_stats' };
const PROGRESS_KEYS = [KEYS.stats, KEYS.ach, KEYS.hist, KEYS.save, KEYS.daily, KEYS.oldBest, KEYS.oldStats];

/* ── Настройки (перенос старых: safeFirst=false → первый ход «только не мина») ── */
const settings = (() => {
  const o = asObj(store.get(KEYS.set, null));
  const s = { theme: 'neon', sound: true, sfxVol: 0.8, vibration: true, firstMove: 'open', marks: false, chordClick: true, chordPreview: true, noGuess: false, custom: { w: 20, h: 12, n: 40 } };
  for (const k of ['sound', 'vibration', 'marks', 'chordClick', 'chordPreview', 'noGuess']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (typeof o.theme === 'string') s.theme = o.theme;
  if (o.firstMove === 'open' || o.firstMove === 'cell') s.firstMove = o.firstMove; else if (o.safeFirst === false) s.firstMove = 'cell';
  if (typeof o.sfxVol === 'number' && o.sfxVol >= 0 && o.sfxVol <= 1) s.sfxVol = o.sfxVol;
  const c = asObj(o.custom), L = MSE.LIMITS;
  if ([c.w, c.h, c.n].every(Number.isInteger)) {
    s.custom.w = clamp(c.w, L.wMin, L.wMax); s.custom.h = clamp(c.h, L.hMin, L.hMax);
    s.custom.n = clamp(c.n, 1, MSE.maxMines(s.custom.w, s.custom.h));
  }
  return s;
})();
const saveSettings = () => store.set(KEYS.set, settings);

/* ── Статистика: по ключу (уровень + режим): игры, победы, серии, 5 лучших времён ──
 * ключи: easy, medium, hard, custom, sprint (+ _ng — без угадывания), daily */
const KEY_RE = /^(easy|medium|hard|sprint)(_ng)?$|^daily$|^custom:\d{1,2}x\d{1,2}x\d{1,4}(_ng)?$/;
const blankRec = () => ({ g: 0, w: 0, cur: 0, best: 0, sumT: 0, times: [] });
const stats = (() => {
  const raw = store.get(KEYS.stats, null), o = asObj(raw);
  const st = { total: { games: 0, wins: 0, defused: 0, playTime: 0, score: 0, played: 0 }, by: {} };
  const t = asObj(o.total);
  for (const k in st.total) if (Number.isFinite(t[k]) && t[k] >= 0) st.total[k] = Math.floor(t[k]);
  if (!Number.isFinite(t.played)) st.total.played = st.total.games;
  st.total.wins = Math.min(st.total.wins, st.total.games);
  const by = asObj(o.by);
  for (const k in by) {
    if (!KEY_RE.test(k)) continue;
    const r = asObj(by[k]), rec = blankRec();
    for (const f of ['g', 'w', 'cur', 'best', 'sumT']) if (Number.isFinite(r[f]) && r[f] >= 0) rec[f] = Math.floor(r[f]);
    rec.w = Math.min(rec.w, rec.g); rec.cur = Math.min(rec.cur, rec.w); rec.best = Math.max(rec.best, rec.cur);
    if (Array.isArray(r.times)) rec.times = r.times.filter(x => x && Number.isFinite(x.t) && x.t > 0).map(x => ({ t: Math.round(x.t), d: Number.isFinite(x.d) ? x.d : 0, b: Number.isFinite(x.b) ? x.b : 0 })).sort((a, b) => a.t - b.t).slice(0, 5);
    st.by[k] = rec;
  }
  if (raw === null) {             // перенос рекордов и итогов прежней версии
    const ob = asObj(store.get(KEYS.oldBest, null)), os = asObj(store.get(KEYS.oldStats, null));
    for (const k of ['easy', 'medium', 'hard', 'sprint']) if (Number.isFinite(ob[k]) && ob[k] > 0) { st.by[k] = st.by[k] || blankRec(); st.by[k].times.push({ t: Math.round(ob[k]), d: 0, b: 0 }); }
    if (Number.isFinite(ob.hardM) && ob.hardM > 0) { const k = 'custom:22x12x55'; st.by[k] = st.by[k] || blankRec(); st.by[k].times.push({ t: Math.round(ob.hardM), d: 0, b: 0 }); }
    const map = { games: 'games', wins: 'wins', minesDefused: 'defused', playTime: 'playTime', totalScore: 'score' };
    for (const k in map) if (Number.isFinite(os[k]) && os[k] >= 0) st.total[map[k]] = Math.floor(os[k]);
    st.total.wins = Math.min(st.total.wins, st.total.games); st.total.played = st.total.games;
  }
  return st;
})();
const saveStats = () => store.set(KEYS.stats, stats);
const rec = k => stats.by[k] || (stats.by[k] = blankRec());
const bestOf = k => (stats.by[k] && stats.by[k].times[0]) ? stats.by[k].times[0].t : 0;

let unlocked = asObj(store.get(KEYS.ach, null));
let historyData = (() => { const h = store.get(KEYS.hist, []); return Array.isArray(h) ? h.filter(x => x && typeof x === 'object').slice(0, 100) : []; })();
const daily = (() => {
  const o = asObj(store.get(KEYS.daily, null)), d = { done: {}, last: '', streak: 0, best: 0, att: '' };
  const done = asObj(o.done);
  for (const k in done) if (/^\d{4}-\d\d-\d\d$/.test(k) && Number.isFinite(done[k]) && done[k] > 0) d.done[k] = Math.round(done[k]);
  if (typeof o.last === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.last)) d.last = o.last;
  if (typeof o.att === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.att)) d.att = o.att;
  for (const f of ['streak', 'best']) if (Number.isFinite(o[f]) && o[f] >= 0) d[f] = Math.floor(o[f]);
  return d;
})();
// текущая серия дней (если день пропущен — 0)
const dailyStreak = () => { const td = dateKey(new Date()); return daily.last && dayNum(td) - dayNum(daily.last) <= 1 ? daily.streak : 0; };
const saveDaily = () => {
  const keys = Object.keys(daily.done).sort();
  while (keys.length > 120) delete daily.done[keys.shift()];
  store.set(KEYS.daily, daily);
};
