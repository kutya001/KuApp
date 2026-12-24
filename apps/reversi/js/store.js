'use strict';
/* ═══════════════════════════════════════════════════════════════
 * РЕВЕРСИ — интерфейс: меню, партия (против ИИ / вдвоём / по сети), анимация переворотов,
 * запись и просмотр партии, статистика, достижения, история, сохранение, настройки.
 * ИИ считает в фоновом потоке (Web Worker из той же функции движка).
 * ═════════════════════════════════════════════════════════════ */
const E = ReversiEngine();
const $ = id => document.getElementById(id);
const qa = s => Array.from(document.querySelectorAll(s));
const nowMs = () => performance.now();
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLOR_INS = { 1: 'чёрными', 2: 'белыми' };
const COLOR_PL = { 1: 'Чёрные', 2: 'Белые' };
// идентификаторы KuNet: 8×8 — 'reversi', как в прежней версии (старый клиент из кэша может оказаться в той же комнате);
// 6×6 и 10×10 — отдельные id, чтобы старые клиенты их не видели
const NET_IDS = { 6: 'reversi_6', 8: 'reversi', 10: 'reversi_10' };
const sizeOfGame = id => id === 'reversi' ? 8 : id === 'reversi_6' ? 6 : id === 'reversi_10' ? 10 : 0;
const LV = E.LEVELS;
const lvName = l => (LV[l - 1] || LV[0]).name;
// родительный падеж для подписей «Вы обыграли …»
const LV_GEN = { 1: 'Новичка', 2: 'Любителя', 3: 'Опытного', 4: 'Мастера', 5: 'Чемпиона' };

/* ═══ Хранилище ═══ */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null || o === undefined ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const nat = v => (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.floor(v) : 0;
// reversi_stats — ключ прежней версии ({w,l,d} против ИИ), продолжаем вести его как общий счёт против ИИ
const KEYS = { legacy: 'reversi_stats', stats: 'reversi2_stats', set: 'reversi2_settings', ach: 'reversi2_ach', hist: 'reversi2_history', save: 'reversi2_save' };

/* ── Настройки ── */
const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
const settings = (() => {
  const o = asObj(store.get(KEYS.set, null));
  const s = { sound: true, vib: true, moves: true, last: true, coords: true, preview: true, confirm: false,
    anim: reducedMotion ? 'fast' : 'normal', n: 8, level: 2, color: 1, warned: false, stTab: 8 };
  for (const k of ['sound', 'vib', 'moves', 'last', 'coords', 'preview', 'confirm', 'warned']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (['off', 'fast', 'normal', 'slow'].includes(o.anim)) s.anim = o.anim;
  if (E.SIZES.includes(o.n)) s.n = o.n;
  if (E.SIZES.includes(o.stTab)) s.stTab = o.stTab;
  if (Number.isInteger(o.level) && o.level >= 1 && o.level <= 5) s.level = o.level;
  if ([0, 1, 2].includes(o.color)) s.color = o.color;
  return s;
})();
const saveSettings = () => store.set(KEYS.set, settings);
const ANIM_K = { off: 0, fast: 0.55, normal: 1, slow: 1.6 };
const animK = () => ANIM_K[settings.anim];

/* ── Статистика ──
 * by['ai:<n>:<уровень>'] = { g, w, l, d, cur, best, top, a }  (top — лучший перевес в победе, a — тренировочные)
 * by['hot:<n>'] = { g, b, w, d }   (победы чёрных / белых)
 * by['net:<n>'] = { g, w, l, d }
 * legacy — счёт прежней версии (8×8, уровень неизвестен); seen — reversi_stats на момент нашей последней записи. */
const blankAI = () => ({ g: 0, w: 0, l: 0, d: 0, cur: 0, best: 0, top: 0, a: 0 });
const blankHot = () => ({ g: 0, b: 0, w: 0, d: 0 });
const blankNet = () => ({ g: 0, w: 0, l: 0, d: 0 });
const STAT_KEY = /^(ai:(6|8|10):[1-5]|hot:(6|8|10)|net:(6|8|10))$/;
const readLegacy = () => { const o = asObj(store.get(KEYS.legacy, null)); return { w: nat(o.w), l: nat(o.l), d: nat(o.d) }; };
const stats = (() => {
  const o = asObj(store.get(KEYS.stats, null));
  const st = { v: 1, by: {}, legacy: { w: 0, l: 0, d: 0 }, seen: null, total: { games: 0, streak: 0, bestStreak: 0 }, sizes: {} };
  const by = asObj(o.by);
  for (const k in by) {
    if (!STAT_KEY.test(k)) continue;
    const r = asObj(by[k]), rec = k[0] === 'a' ? blankAI() : k[0] === 'h' ? blankHot() : blankNet();
    for (const f in rec) rec[f] = nat(r[f]);
    if (k[0] !== 'h') { const s = rec.w + rec.l + rec.d; if (s > rec.g) rec.g = s; }
    else { const s = rec.b + rec.w + rec.d; if (s > rec.g) rec.g = s; }
    st.by[k] = rec;
  }
  const lg = asObj(o.legacy); st.legacy = { w: nat(lg.w), l: nat(lg.l), d: nat(lg.d) };
  if (o.seen && typeof o.seen === 'object') { const sn = asObj(o.seen); st.seen = { w: nat(sn.w), l: nat(sn.l), d: nat(sn.d) }; }
  const t = asObj(o.total); st.total = { games: nat(t.games), streak: nat(t.streak), bestStreak: nat(t.bestStreak) };
  const sz = asObj(o.sizes); for (const n of E.SIZES) if (sz[n]) st.sizes[n] = 1;
  return st;
})();
const saveStats = () => store.set(KEYS.stats, stats);
// Перенос и сверка счёта прежней версии: если старая версия (из кэша) сыграла ещё партии — добавляем разницу
function syncLegacy() {
  const raw = readLegacy();
  if (!stats.seen) stats.legacy = raw;
  else for (const k of ['w', 'l', 'd']) if (raw[k] > stats.seen[k]) stats.legacy[k] += raw[k] - stats.seen[k];
  stats.seen = raw;
  saveStats();
}
function bumpLegacy(res) {
  const raw = readLegacy();
  raw[res]++;
  store.set(KEYS.legacy, raw);
  stats.seen = raw;
}
syncLegacy();
const aiRec = (n, lv) => stats.by[`ai:${n}:${lv}`] || blankAI();
function aiTotals(n) {
  const t = { g: 0, w: 0, l: 0, d: 0, a: 0 };
  for (const k in stats.by) {
    if (!k.startsWith('ai:') || (n && !k.startsWith(`ai:${n}:`))) continue;
    const r = stats.by[k]; t.g += r.g; t.w += r.w; t.l += r.l; t.d += r.d; t.a += r.a;
  }
  if (!n || n === 8) { const L = stats.legacy; t.g += L.w + L.l + L.d; t.w += L.w; t.l += L.l; t.d += L.d; }
  return t;
}

/* ── Достижения ── */
const ACH = [
  { id: 'first_win', icon: '🏆', title: 'Первая победа', desc: 'Обыграйте ИИ (без отмены ходов и подсказок)' },
  { id: 'beat_2', icon: '🙂', title: 'Любитель повержен', desc: 'Победите ИИ уровня «Любитель»' },
  { id: 'beat_3', icon: '🧠', title: 'Опыт против опыта', desc: 'Победите ИИ уровня «Опытный»' },
  { id: 'beat_4', icon: '🔥', title: 'Мастер-класс', desc: 'Победите ИИ уровня «Мастер»' },
  { id: 'beat_5', icon: '👑', title: 'Чемпион чемпиона', desc: 'Победите ИИ уровня «Чемпион»' },
  { id: 'white', icon: '⚪', title: 'Вторым номером', desc: 'Победите ИИ уровня «Опытный» или выше, играя белыми' },
  { id: 'corners', icon: '🧱', title: 'Четыре угла', desc: 'Закончите партию против ИИ или по сети, владея всеми четырьмя углами' },
  { id: 'wipeout', icon: '💯', title: 'Чистое поле', desc: 'Выиграйте так, чтобы у соперника не осталось ни одной фишки' },
  { id: 'streak5', icon: '🔗', title: 'Пять подряд', desc: 'Выиграйте у ИИ 5 партий подряд' },
  { id: 'draw', icon: '⚖️', title: 'Боевая ничья', desc: 'Сыграйте вничью с ИИ или по сети' },
  { id: 'hot', icon: '👥', title: 'Вдвоём веселее', desc: 'Доиграйте партию вдвоём на одном устройстве' },
  { id: 'net', icon: '🌐', title: 'Сетевой дебют', desc: 'Доиграйте партию по сети' },
  { id: 'net_win', icon: '🏅', title: 'Победа по сети', desc: 'Обыграйте соперника по сети' },
  { id: 'sizes', icon: '🔲', title: 'Все поля', desc: 'Доиграйте партии на полях 6×6, 8×8 и 10×10' },
  { id: 'games50', icon: '🎖️', title: 'Ветеран', desc: 'Сыграйте 50 партий' }
];
const unlocked = (() => { const o = asObj(store.get(KEYS.ach, null)), u = {}; for (const a of ACH) if (nat(o[a.id])) u[a.id] = nat(o[a.id]); return u; })();
const achCount = () => ACH.filter(a => unlocked[a.id]).length;
const achQueue = []; let achTimer = 0;
function nextAchToast() {
  if (document.querySelector('.ku-overlay.open .ku-modal')) { achTimer = setTimeout(nextAchToast, 1000); return; }   // не закрываем ✕ окна — покажем позже
  const m = achQueue.shift(); if (!m) { achTimer = 0; return; } toast(m, 'gold', 2600); achTimer = setTimeout(nextAchToast, 2800);
}
function award(id) {
  if (unlocked[id]) return;
  const a = ACH.find(x => x.id === id);
  if (!a) return;
  unlocked[id] = Date.now(); store.set(KEYS.ach, unlocked);
  sfx.ach(); vib([40, 40, 90]);
  achQueue.push(`🏅 Достижение: ${a.title}`);
  if (!achTimer) achTimer = setTimeout(nextAchToast, 900);
}

/* ── История партий (последние 40) ── */
const HIST_MAX = 40;
function validHistItem(h) {
  if (!h || typeof h !== 'object' || !E.SIZES.includes(h.n) || !['ai', 'hot', 'net'].includes(h.m) || !Number.isFinite(h.t)) return false;
  if (h.mv !== null && !(Array.isArray(h.mv) && h.mv.every(Number.isInteger))) return false;
  return ['w', 'l', 'd'].includes(h.res);
}
let history = (() => { const a = store.get(KEYS.hist, []); return Array.isArray(a) ? a.filter(validHistItem).slice(-HIST_MAX) : []; })();
function addHistory(h) { history.push(h); if (history.length > HIST_MAX) history = history.slice(-HIST_MAX); store.set(KEYS.hist, history); }
