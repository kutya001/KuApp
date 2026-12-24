'use strict';
/* ═══════════════════════════════════════════════════════════════
 * 2048 — интерфейс: меню, партия, ввод (клавиши, свайпы, мышь), анимации, режимы,
 * рекорды и статистика по полю и режиму, достижения, история, сохранение партий.
 *
 * Ход применяется к состоянию сразу (ввод не ждёт анимацию и не теряется), а поле
 * на экране проигрывает очередь ходов; если ходы копятся, анимация ускоряется и догоняет.
 * ═════════════════════════════════════════════════════════════ */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = n => Math.round(n || 0).toLocaleString('ru-RU');
const now = () => performance.now();
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const nn = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);   // неотрицательное целое из хранилища
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
// часы обратного отсчёта: целые секунды вверх (3:00 … 0:01)
const fmtClock = ms => { const s = Math.ceil(Math.max(0, ms) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtDur = ms => {
  const s = Math.floor(Math.max(0, ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
const V = E2048.value;
const tileCls = e => 'v' + (e <= 13 ? V(e) : 'super');
let screen = 'menu';
// тост: в игре в альбомной ориентации — сверху (снизу поле), иначе — снизу, где свободно
const toast = (m, k, d) => { if (window.KuArcade) KuArcade.toast(m, ((k || '') + (screen === 'game' && document.body.classList.contains('land') ? ' top' : '')).trim(), d); };
const confirmDlg = (msg, title, ok, danger) => (window.KuArcade && KuArcade.confirm)
  ? KuArcade.confirm(msg, { title, ok, cancel: 'Отмена', danger: !!danger }) : Promise.resolve(true);

/* ═══ Хранилище ═══ */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  setRaw(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const KEY = {
  set: 'g2048_settings', stats: 'g2048_stats', ach: 'g2048_ach', hist: 'g2048_history', save: slot => 'g2048_save_' + slot,
  // ключи прежней версии: рекорд 4×4, палитра и цель 4×4 поддерживаются и дальше; партия переносится в новый слот
  oldBest: 'bestScore2048', oldSave: 'gameState2048', oldTheme: 'theme2048', oldTarget: 'targetValue2048', oldIds: 'tileIdCounter2048'
};
const MODES = {
  classic: { name: 'Классика', short: 'КЛАССИКА', icon: '🧩', ch: 'c' },
  timed: { name: 'На время', short: 'НА ВРЕМЯ', icon: '⏱', ch: 't' },
  hard: { name: 'Без отмены', short: 'БЕЗ ОТМЕНЫ', icon: '🔥', ch: 'h' }
};
const MODE_KEYS = Object.keys(MODES);
const modeOfCh = ch => MODE_KEYS.find(k => MODES[k].ch === ch);
const slotOf = (n, m) => n + MODES[m].ch;              // '4c' — 4×4 классика, '5t' — 5×5 на время…
const ALL_SLOTS = [];
for (const n of E2048.SIZES) for (const m of MODE_KEYS) ALL_SLOTS.push(slotOf(n, m));
const UNDO_FREE = 3;       // бесплатных отмен в классике за партию
const UNDO_DEPTH = 40;     // глубина истории для отмены (тренировка)
const TIMED_MS = 180000;   // «На время» — 3 минуты
const HISTORY_MAX = 60;    // партий в истории

/* ── Настройки (перенос палитры и цели 4×4 из прежних ключей) ── */
const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
const settings = (() => {
  const o = asObj(store.get(KEY.set, null));
  const s = { sound: true, vibration: true, anim: reducedMotion ? 'off' : 'smooth', tiles: 'neon', n: 4, mode: 'classic', targets: Object.assign({}, E2048.DEF_TARGET) };
  if (typeof o.sound === 'boolean') s.sound = o.sound;
  if (typeof o.vibration === 'boolean') s.vibration = o.vibration;
  if (['smooth', 'fast', 'off'].includes(o.anim)) s.anim = o.anim;
  s.tiles = (o.tiles === 'classic' || o.tiles === 'neon') ? o.tiles : (store.raw(KEY.oldTheme) === 'classic' ? 'classic' : 'neon');
  if (E2048.SIZES.includes(o.n)) s.n = o.n;
  if (typeof o.mode === 'string' && has(MODES, o.mode)) s.mode = o.mode;
  const t = asObj(o.targets);
  for (const n of E2048.SIZES) if (E2048.TARGETS[n].includes(t[n])) s.targets[n] = t[n];
  if (!E2048.TARGETS[4].includes(t[4])) {
    const old = parseInt(store.raw(KEY.oldTarget), 10);
    if ([512, 1024, 2048, 4096, 8192].includes(old)) s.targets[4] = Math.round(Math.log2(old));
  }
  return s;
})();
function saveSettings() {
  store.set(KEY.set, settings);
  store.setRaw(KEY.oldTheme, settings.tiles);
  store.setRaw(KEY.oldTarget, V(settings.targets[4]));
}

/* ── Статистика и рекорды: по слоту «поле + режим» ──
 * g — партий, w — собрана цель, best — лучший счёт, tile — лучшая плитка (степень), sum — сумма очков,
 * moves — ходов, time — мс в игре, dist — сколько партий закончились с такой лучшей плиткой */
const SLOT_RE = /^[3-6][cth]$/;
const blankRec = () => ({ g: 0, w: 0, best: 0, tile: 0, sum: 0, moves: 0, time: 0, dist: {} });
const stats = (() => {
  const o = asObj(store.get(KEY.stats, null));
  const st = { by: {}, total: { g: 0, moves: 0, time: 0, merges: 0, tile: 0 } };
  const t = asObj(o.total);
  for (const k in st.total) st.total[k] = nn(t[k]);
  st.total.tile = Math.min(st.total.tile, 40);
  const by = asObj(o.by);
  for (const k in by) {
    if (!SLOT_RE.test(k)) continue;
    const r = asObj(by[k]), x = blankRec();
    for (const f of ['g', 'w', 'best', 'tile', 'sum', 'moves', 'time']) x[f] = nn(r[f]);
    x.w = Math.min(x.w, x.g); x.tile = Math.min(x.tile, 40);
    const d = asObj(r.dist);
    for (const e in d) if (/^\d{1,2}$/.test(e) && +e >= 1 && +e <= 40 && nn(d[e]) > 0) x.dist[e] = nn(d[e]);
    st.by[k] = x;
  }
  return st;
})();
const rec = slot => stats.by[slot] || (stats.by[slot] = blankRec());
// рекорд прежней версии (4×4) переносится в «4×4 · Классика» и дальше пишется и в старый ключ
(() => { const old = parseInt(store.raw(KEY.oldBest), 10); if (Number.isFinite(old) && old > 0 && old < 1e13 && old > rec('4c').best) rec('4c').best = old; })();
function saveStats() {
  store.set(KEY.stats, stats);
  if (stats.by['4c'] && stats.by['4c'].best > 0) store.setRaw(KEY.oldBest, stats.by['4c'].best);
}
const sizesWith128 = () => E2048.SIZES.filter(n => MODE_KEYS.some(m => (stats.by[slotOf(n, m)] || {}).tile >= 7)).length;

/* ═══ Достижения ═══ */
const ACH = [
  { id: 'first_game', icon: '🎮', title: 'Первая партия', desc: 'Доиграйте партию до конца: ходов нет или время вышло' },
  { id: 't256', icon: '🟣', title: '256', desc: 'Соберите плитку 256' },
  { id: 't512', icon: '🔶', title: '512', desc: 'Соберите плитку 512' },
  { id: 't1024', icon: '💠', title: '1024', desc: 'Соберите плитку 1024' },
  { id: 't2048', icon: '🏆', title: '2048!', desc: 'Соберите плитку 2048' },
  { id: 't4096', icon: '👑', title: '4096', desc: 'Соберите плитку 4096' },
  { id: 't8192', icon: '🌟', title: '8192', desc: 'Соберите плитку 8192' },
  { id: 'small256', icon: '🔬', title: 'В тесноте', desc: 'Соберите 256 на поле 3×3' },
  { id: 'hard2048', icon: '🔥', title: 'Без страховки', desc: 'Соберите 2048 на поле 4×4 в режиме «Без отмены»' },
  { id: 'timed3000', icon: '⏱️', title: 'Блиц', desc: 'Наберите 3 000 очков в режиме «На время»' },
  { id: 'timed512', icon: '⚡', title: 'Скорострел', desc: 'Соберите 512 в режиме «На время»' },
  { id: 'combo5', icon: '💥', title: 'Цепная реакция', desc: 'Сделайте 5 слияний одним ходом' },
  { id: 'marathon', icon: '🏃', title: 'Марафон', desc: 'Сделайте 1 000 ходов в одной партии' },
  { id: 'all_sizes', icon: '🧭', title: 'Все поля', desc: 'Соберите 128 на каждом поле: 3×3, 4×4, 5×5 и 6×6', prog: () => [sizesWith128(), 4] },
  { id: 'games25', icon: '🎖️', title: 'Ветеран', desc: 'Сыграйте 25 партий', prog: () => [Math.min(25, stats.total.g), 25] }
];
let unlocked = (() => { const o = asObj(store.get(KEY.ach, null)), u = {}; for (const a of ACH) if (Number.isFinite(o[a.id]) && o[a.id] > 0) u[a.id] = o[a.id]; return u; })();
const achQueue = []; let achTimer = 0;
function nextAchToast() { const m = achQueue.shift(); if (!m) { achTimer = 0; return; } toast(m, 'gold', 2400); achTimer = setTimeout(nextAchToast, 2600); }
function award(id) {
  if (unlocked[id]) return;
  unlocked[id] = Date.now(); store.set(KEY.ach, unlocked);
  const a = ACH.find(x => x.id === id);
  if (a) { sfx.ach(); vib([40, 40, 90]); achQueue.push(`🏅 Достижение: ${a.title}`); if (!achTimer) nextAchToast(); }
}

/* ── История партий ── */
let historyData = (() => { const h = store.get(KEY.hist, []); return Array.isArray(h) ? h.filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(0, HISTORY_MAX) : []; })();
