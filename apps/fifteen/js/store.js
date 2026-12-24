'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Пятнашки — интерфейс: меню, партия, ввод (тап со сдвигом нескольких плиток, свайп, клавиши),
 * анимации, режимы «Числа», «Картинка», «Пятнашки дня», подсказки и показ решения (решатель —
 * в фоновом потоке), рекорды по ходам и по времени для каждого поля и режима, статистика,
 * достижения, история, сохранение незаконченной партии.
 *
 * Ход применяется к состоянию сразу (ввод не ждёт анимацию и не теряется), а поле на экране
 * проигрывает очередь ходов; если ходы копятся, анимация ускоряется и догоняет.
 * ═════════════════════════════════════════════════════════════ */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const now = () => performance.now();
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const nn = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);      // неотрицательное целое из хранилища
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const movesWord = n => plural(n, 'ход', 'хода', 'ходов');
const fmtN = n => Math.round(n || 0).toLocaleString('ru-RU');
const pad = v => String(v).padStart(2, '0');
// часы на поле — m:ss; результаты и рекорды — m:ss,д (десятые)
const fmtClock = ms => { const s = Math.floor(Math.max(0, ms) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); };
const fmtTime = ms => { const d = Math.floor(Math.max(0, ms) / 100), s = Math.floor(d / 10), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60) + ',' + (d % 10); };
const fmtDur = ms => { const s = Math.floor(Math.max(0, ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };
const DIR_WORD = ['вверх', 'вправо', 'вниз', 'влево'], DIR_ARROW = ['↑', '→', '↓', '←'];
let screen = 'menu';
// тост: в игре в альбомной ориентации — сверху (снизу поле), иначе — снизу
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
  set: 'fifteen_settings', stats: 'fifteen_stats', ach: 'fifteen_ach', hist: 'fifteen_history', save: slot => 'fifteen_save_' + slot,
  // ключи прежней версии (4×4): рекорд ходов и { solved, bestTime (с) } — переносятся и дальше обновляются
  oldBest: '15best', oldStats: '15stats'
};
const MODES = {
  num: { name: 'Числа', short: 'ЧИСЛА', icon: '🔢', ch: 'n' },
  pic: { name: 'Картинка', short: 'КАРТИНКА', icon: '🖼', ch: 'p' },
  daily: { name: 'Пятнашки дня', short: 'ПЯТНАШКИ ДНЯ', icon: '📅', ch: 'd' }
};
const slotOf = (n, m) => (m === 'daily' ? 'daily' : n + MODES[m].ch);       // '4n' — 4×4 числа, '5p' — 5×5 картинка
const ALL_SLOTS = [];
for (const n of F15.SIZES) for (const m of ['num', 'pic']) ALL_SLOTS.push(slotOf(n, m));
ALL_SLOTS.push('daily');
const SLOT_RE = /^([3-6][np]|daily)$/;
const HISTORY_MAX = 60, DAILY_N = 4;
// бюджеты решателя (мс): в фоновом потоке и запасной — в основном (если поток не запустился)
const BUDGET = {
  hint: { 4: { optMs: 1200, fastMs: 400 }, 5: { fastMs: 400 }, 6: { fastMs: 400 } },
  solve: { 4: { optMs: 2500, fastMs: 600 }, 5: { fastMs: 600 }, 6: { fastMs: 600 } },
  local: { 4: { optMs: 100, fastMs: 80 }, 5: { fastMs: 60 }, 6: { fastMs: 60 } }
};

/* ── Дата для «Пятнашек дня»: местная, раскладка — от зерна даты (одинаковая у всех) ── */
const dateKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayKey = () => dateKey(new Date());
const prevKey = k => { const [y, m, d] = k.split('-').map(Number), t = new Date(y, m - 1, d); t.setDate(t.getDate() - 1); return dateKey(t); };
const dailySeed = k => F15.hash('fifteen-daily-v1-' + k);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const fmtDate = k => { const [y, m, d] = k.split('-'); return `${d}.${m}.${y}`; };

/* ── Настройки ── */
const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
const ART_IDS = Art.LIST.map(a => a.id);
const settings = (() => {
  const o = asObj(store.get(KEY.set, null));
  const s = { sound: true, vibration: true, anim: reducedMotion ? 'off' : 'smooth', nums: false, n: 4, mode: 'num', art: 'random', lastArt: '' };
  for (const k of ['sound', 'vibration', 'nums']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (['smooth', 'fast', 'off'].includes(o.anim)) s.anim = o.anim;
  if (F15.SIZES.includes(o.n)) s.n = o.n;
  if (o.mode === 'num' || o.mode === 'pic') s.mode = o.mode;
  if (o.art === 'random' || ART_IDS.includes(o.art)) s.art = o.art;
  if (ART_IDS.includes(o.lastArt)) s.lastArt = o.lastArt;
  return s;
})();
const saveSettings = () => store.set(KEY.set, settings);

/* ── Статистика и рекорды по слоту «поле + режим» ──
 * g — партий (собранных и брошенных), w — собрано игроком, wh — из них с подсказками, sh — решение показано,
 * cw — чистых сборок (без подсказок), bm — рекорд ходов, bt — лучшее время (мс): только чистые сборки;
 * an, sm, st — число, сумма ходов и времени чистых сборок (для средних), top — 5 лучших времён */
const blankRec = () => ({ g: 0, w: 0, wh: 0, sh: 0, cw: 0, bm: 0, bt: 0, an: 0, sm: 0, st: 0, top: [] });
const stats = (() => {
  const o = asObj(store.get(KEY.stats, null));
  const st = { by: {}, total: { g: 0, w: 0, moves: 0, time: 0, hints: 0, shown: 0 }, daily: { last: '', streak: 0, best: 0, days: 0, res: {} }, mig: o.mig === 1 ? 1 : 0 };
  const t = asObj(o.total);
  for (const k in st.total) st.total[k] = nn(t[k]);
  const by = asObj(o.by);
  for (const k in by) {
    if (!SLOT_RE.test(k)) continue;
    const r = asObj(by[k]), x = blankRec();
    for (const f of ['g', 'w', 'wh', 'sh', 'cw', 'bm', 'bt', 'an', 'sm', 'st']) x[f] = nn(r[f]);
    x.w = Math.min(x.w, x.g); x.wh = Math.min(x.wh, x.w); x.cw = Math.min(x.cw, x.w); x.an = Math.min(x.an, x.cw);
    x.top = (Array.isArray(r.top) ? r.top : []).filter(e => e && nn(e.t) > 0 && nn(e.mv) > 0)
      .map(e => ({ t: nn(e.t), mv: nn(e.mv), d: nn(e.d) })).sort((a, b) => a.t - b.t).slice(0, 5);
    st.by[k] = x;
  }
  const d = asObj(o.daily);
  if (typeof d.last === 'string' && DATE_RE.test(d.last)) st.daily.last = d.last;
  st.daily.streak = nn(d.streak); st.daily.best = Math.max(nn(d.best), st.daily.streak); st.daily.days = nn(d.days);
  const res = asObj(d.res);
  for (const k in res) if (DATE_RE.test(k)) { const e = asObj(res[k]); st.daily.res[k] = { mv: nn(e.mv), t: nn(e.t), h: nn(e.h) }; }
  return st;
})();
const rec = slot => stats.by[slot] || (stats.by[slot] = blankRec());
// перенос рекордов прежней версии (4×4, только числа) — один раз
(() => {
  if (stats.mig) return;
  const r = rec('4n');
  const best = parseInt(store.raw(KEY.oldBest), 10);
  if (Number.isFinite(best) && best > 0 && best < 1e7 && (!r.bm || best < r.bm)) r.bm = best;
  const os = asObj(store.get(KEY.oldStats, null)), solved = Math.min(nn(os.solved), 1e6), bt = nn(os.bestTime);
  if (solved > r.w) { const add = solved - r.w; r.w += add; r.cw += add; r.g += add; stats.total.w += add; stats.total.g += add; }
  if (bt > 0 && bt < 1e6 && (!r.bt || bt * 1000 < r.bt)) r.bt = bt * 1000;
  stats.mig = 1;
})();
function saveStats() {
  store.set(KEY.stats, stats);
  const r = stats.by['4n'];            // прежние ключи — для совместимости
  if (r && r.bm > 0) store.setRaw(KEY.oldBest, r.bm);
  if (r && r.w > 0) store.set(KEY.oldStats, { solved: r.w, bestTime: r.bt ? Math.floor(r.bt / 1000) : 0 });
}
const curStreak = () => { const D = stats.daily, t = todayKey(); return D.last === t || D.last === prevKey(t) ? D.streak : 0; };
const sizesSolved = () => F15.SIZES.filter(n => ['num', 'pic'].some(m => (stats.by[slotOf(n, m)] || {}).w > 0) || (n === DAILY_N && (stats.by.daily || {}).w > 0)).length;

/* ═══ Достижения ═══ */
const ACH = [
  { id: 'first', icon: '🧩', title: 'Первая сборка', desc: 'Соберите любую головоломку' },
  { id: 's3', icon: '🐣', title: 'Разминка', desc: 'Соберите 3×3 без подсказок' },
  { id: 's4', icon: '🔢', title: 'Классика', desc: 'Соберите 4×4 без подсказок' },
  { id: 's5', icon: '🧠', title: 'Большое поле', desc: 'Соберите 5×5 без подсказок' },
  { id: 's6', icon: '🏔️', title: 'Гигант', desc: 'Соберите 6×6 без подсказок' },
  { id: 'fast3', icon: '⚡', title: 'Молния', desc: 'Соберите 3×3 быстрее 20 секунд без подсказок' },
  { id: 'fast4', icon: '⏱️', title: 'Скорость', desc: 'Соберите 4×4 быстрее 1:30 без подсказок' },
  { id: 'eco4', icon: '🎯', title: 'Экономно', desc: 'Соберите 4×4 не больше чем за 150 ходов без подсказок' },
  { id: 'perfect3', icon: '💎', title: 'Идеально', desc: 'Соберите 3×3 за кратчайшее возможное число ходов без подсказок' },
  { id: 'picture', icon: '🎨', title: 'Художник', desc: 'Соберите картинку' },
  { id: 'nonum', icon: '🖼️', title: 'Чистое искусство', desc: 'Соберите картинку 4×4 или больше без номеров и подсказок' },
  { id: 'daily', icon: '📅', title: 'Пятнашки дня', desc: 'Соберите головоломку дня' },
  { id: 'streak7', icon: '🔥', title: 'Неделя подряд', desc: 'Собирайте пятнашки дня 7 дней подряд', prog: () => [Math.min(7, Math.max(curStreak(), stats.daily.best)), 7] },
  { id: 'allsizes', icon: '🧭', title: 'Все поля', desc: 'Соберите каждое поле: 3×3, 4×4, 5×5 и 6×6', prog: () => [sizesSolved(), 4] },
  { id: 'vet25', icon: '🎖️', title: 'Ветеран', desc: 'Соберите 25 головоломок', prog: () => [Math.min(25, stats.total.w), 25] }
];
let unlocked = (() => { const o = asObj(store.get(KEY.ach, null)), u = {}; for (const a of ACH) if (Number.isFinite(o[a.id]) && o[a.id] > 0) u[a.id] = o[a.id]; return u; })();
const achQueue = []; let achTimer = 0;
function nextAchToast() { const m = achQueue.shift(); if (!m) { achTimer = 0; return; } toast(m, 'gold', 2400); achTimer = setTimeout(nextAchToast, 2600); }
// Открыть достижение. В конце партии новые достижения показываются значками в окне итогов (list),
// иначе — тостом
function award(id, list) {
  if (unlocked[id]) return;
  unlocked[id] = Date.now(); store.set(KEY.ach, unlocked);
  const a = ACH.find(x => x.id === id);
  if (!a) return;
  if (list) { list.push(a); return; }               // звук — один на всю сборку (в win)
  sfx.ach();
  achQueue.push(`🏅 Достижение: ${a.title}`); if (!achTimer) achTimer = setTimeout(nextAchToast, 900);
}

/* ── История партий ── */
let historyData = (() => { const h = store.get(KEY.hist, []); return Array.isArray(h) ? h.filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(0, HISTORY_MAX) : []; })();
