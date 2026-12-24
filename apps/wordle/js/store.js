'use strict';
/* ═══════════════════════════════════════════════════════════════
 * СЛОВО — интерфейс: меню (длина слова, «Слово дня», свободная игра), партия,
 * ввод (экранная и обычная клавиатура), анимации, окна (итоги, статистика,
 * достижения, история, правила, настройки), сохранение, «Поделиться», звук.
 * ═════════════════════════════════════════════════════════════ */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const TRIES = WE.TRIES, LENS = WE.LENS;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = n => (n || 0).toLocaleString('ru-RU');
const plural = WE.plural;
const today = () => WE.dateKey(new Date());
const MODE_NAME = { daily: 'Слово дня', free: 'Свободная игра' };
const STATUS_SAY = { hit: 'на месте', near: 'есть, не на месте', miss: 'нет' };
const toast = (m, k, d) => { if (window.KuArcade) KuArcade.toast(m, ((k || '') + (screen === 'game' ? ' top' : '')).trim(), d); };

/* ═══ Хранилище ═══
 * wordle_stats  — статистика прежней версии (только читается при первом запуске — перенос)
 * wordle_stats2 — статистика по режиму и длине + недавние слова свободной игры
 * wordle_daily  — «Слово дня»: попытки по датам (одна партия на день), итог
 * wordle_save   — незаконченная свободная игра (по длине слова)
 * wordle_settings, wordle_ach, wordle_history */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const KEYS = { old: 'wordle_stats', stats: 'wordle_stats2', set: 'wordle_settings', save: 'wordle_save', daily: 'wordle_daily', ach: 'wordle_ach', hist: 'wordle_history' };

/* ── Настройки ── */
const settings = (() => {
  const o = asObj(store.get(KEYS.set, null));
  const s = { sound: true, vib: true, hard: false, contrast: false, anim: true, len: 5 };
  for (const k of ['sound', 'vib', 'hard', 'contrast', 'anim']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (LENS.includes(o.len)) s.len = o.len;
  return s;
})();
const saveSettings = () => store.set(KEYS.set, settings);
const sysReduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const animOn = () => settings.anim && !(sysReduce && sysReduce.matches);
function applyLook() {
  document.body.classList.toggle('hc', settings.contrast);
  document.body.classList.toggle('noanim', !animOn());
}

/* ── Статистика: by['free5' | 'daily7' …] — см. WE.blankRec; recent[L] — недавние слова свободной игры ── */
const BUCKET_RE = /^(free|daily)[4-7]$/;
function loadStats() {
  const raw = store.get(KEYS.stats, null), o = asObj(raw);
  const st = { v: 2, by: {}, recent: {} };
  const by = asObj(o.by), rc = asObj(o.recent);
  for (const k in by) if (BUCKET_RE.test(k)) st.by[k] = WE.cleanRec(by[k]);
  for (const L of LENS) {
    const a = rc[L];
    st.recent[L] = Array.isArray(a) ? [...new Set(a.map(WE.norm).filter(w => WE.isWord(w, L)))].slice(-200) : [];
  }
  if (o.v !== 2) {
    // новой статистики нет (первый запуск) или она испорчена — перенос `wordle_stats` прежней версии
    const m = WE.migrateV1(store.get(KEYS.old, null));
    if (m) { st.by.free5 = m.rec; st.recent[5] = m.recent; }
    store.set(KEYS.stats, st);
  }
  return st;
}
let stats = loadStats();
const saveStats = () => store.set(KEYS.stats, stats);
const recOf = (mode, L) => stats.by[mode + L] || (stats.by[mode + L] = WE.blankRec());

/* ── Партии: { g: попытки, c: набранные буквы, h: сложный режим, t: мс в игре,
 *   r: итог «Слова дня» (число попыток, 0 — поражение; нет поля — не закончено), gu: сдался,
 *   w: загаданное (только свободная игра) } ── */
function cleanGame(o, L, isDaily) {
  o = asObj(o);
  if (!Array.isArray(o.g)) return null;
  const g = o.g.map(WE.norm);
  if (g.length > TRIES || !g.every(w => WE.isWord(w, L))) return null;
  const c = WE.norm(o.c);
  const r = { g, c: c.length <= L && [...c].every(ch => WE.ALPHABET.indexOf(ch) >= 0) ? c : '', h: o.h === true,
    t: Number.isFinite(o.t) && o.t > 0 ? Math.min(Math.round(o.t), 864e5) : 0 };
  if (o.gu === true) r.gu = true;
  if (isDaily) { if (Number.isInteger(o.r) && o.r >= 0 && o.r <= TRIES) r.r = o.r; }
  else {
    const w = WE.norm(o.w);
    if (WORDS.get(L).answers.indexOf(w) < 0) return null;
    r.w = w;
  }
  return r;
}
let daily = (() => {
  const o = asObj(store.get(KEYS.daily, null)), d = {};
  for (const L of LENS) {
    d[L] = {};
    const m = asObj(o[L]);
    for (const k in m) if (WE.DATE_RE.test(k)) { const r = cleanGame(m[k], L, true); if (r) d[L][k] = r; }
  }
  return d;
})();
function saveDaily() {
  for (const L of LENS) {                          // хранится последние 60 дней (итоги — в статистике и истории)
    const ks = Object.keys(daily[L]).sort();
    while (ks.length > 60) delete daily[L][ks.shift()];
  }
  store.set(KEYS.daily, daily);
}
let saves = (() => {
  const o = asObj(store.get(KEYS.save, null)), s = {};
  for (const L of LENS) if (o[L]) { const r = cleanGame(o[L], L, false); if (r) s[L] = r; }
  return s;
})();
const saveSaves = () => store.set(KEYS.save, saves);

/* ── История (последние 100 партий) ── */
function validHist(x) {
  return x && typeof x === 'object' && LENS.includes(x.L) && WE.isWord(x.w, x.L) && (x.m === 'free' || x.m === 'daily') &&
    Number.isInteger(x.n) && x.n >= 0 && x.n <= TRIES && typeof x.r === 'string' && /^[012.]*$/.test(x.r) && Number.isFinite(x.t);
}
let hist = (() => { const h = store.get(KEYS.hist, []); return Array.isArray(h) ? h.filter(validHist).slice(0, 100) : []; })();
const saveHist = () => store.set(KEYS.hist, hist.slice(0, 100));
