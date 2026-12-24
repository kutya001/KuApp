'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Игра: режимы, игровой цикл, ввод, HUD, окна, хранилище, статистика, достижения, история.
 * ═════════════════════════════════════════════════════════════ */

const P = BB.P, LV = BBLevels, LEVELS = LV.LEVELS;
const $ = id => document.getElementById(id);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const plural = (n, f) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? f[2] : b === 1 ? f[0] : b >= 2 && b <= 4 ? f[1] : f[2]; };
const fmt1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const pct = (a, b) => b > 0 ? Math.round(a / b * 100) : 0;
const num = (v, d) => { const n = +v; return Number.isFinite(n) ? n : d; };

/* ═══ ХРАНИЛИЩЕ ═══
 * localStorage может быть недоступен или испорчен — всё в try/catch с проверкой типов.
 * Ключи прежней версии сохранены: bball_mute, bball_skin, bball_survival, bball_completed,
 * bball_bestScores (звёзды уровней), bball_unlocked. Новые: bball_settings, bball_stats, bball_ach, bball_history. */
const K = { mute: 'bball_mute', skin: 'bball_skin', survival: 'bball_survival', completed: 'bball_completed', stars: 'bball_bestScores',
            unlocked: 'bball_unlocked', settings: 'bball_settings', stats: 'bball_stats', ach: 'bball_ach', hist: 'bball_history' };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { /* нет места/запрещено */ } },
  json(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
};
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

/* ── Настройки ── */
const HINTS = ['off', 'short', 'full'];
const settings = (() => {
  const s = store.json(K.settings, {}), o = isObj(s) ? s : {};
  const money = Math.floor(num(o.money, 4));
  return {
    hint: HINTS.includes(o.hint) ? o.hint : 'full',
    vibro: o.vibro !== false,
    ctl: o.ctl === 'push' ? 'push' : 'pull',
    money: money >= 0 && money <= 4 ? money : 4          // «денежная» стойка конкурса
  };
})();
const saveSettings = () => store.set(K.settings, settings);
let skinId = Math.max(0, Math.min(5, Math.floor(num(store.get(K.skin, 0), 0)) || 0));

/* ── Прогресс кампании (совместим с прежней версией) ── */
let legacyUnlocked = Math.max(1, Math.min(LEVELS.length, Math.floor(num(store.get(K.unlocked, 1), 1)) || 1));
let completed = (() => { const v = store.json(K.completed, {}); const o = {}; if (isObj(v)) for (const k in v) if (v[k] === true && /^\d+$/.test(k)) o[k] = true; return o; })();
let starMap = (() => { const v = store.json(K.stars, {}); const o = {}; if (isObj(v)) for (const k in v) { const n = Math.floor(num(v[k], 0)); if (/^\d+$/.test(k) && n > 0) o[k] = Math.min(3, n); } return o; })();
const starsOf = id => starMap[id] || 0;
const isBeaten = id => starsOf(id) > 0 || id < legacyUnlocked;
const isUnlocked = id => id === 1 || id <= legacyUnlocked || completed[id] === true || isBeaten(id - 1);
const beatenCount = () => LEVELS.filter(l => isBeaten(l.id)).length;
const starsTotal = () => LEVELS.reduce((a, l) => a + starsOf(l.id), 0);
function nextLevelIdx() {
  let last = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const id = LEVELS[i].id;
    if (!isUnlocked(id)) break;
    last = i;
    if (!isBeaten(id)) return i;
  }
  return last;
}

/* ── Статистика ── */
const MODES = ['campaign', 'survival', 'timed', 'three'];
const MODE_NAME = { campaign: 'Кампания', survival: 'Выживание', timed: 'На время', three: 'Трёхочковые' };
const MODE_ICON = { campaign: '🏀', survival: '♾', timed: '⏱', three: '💰' };
const blankMode = () => ({ runs: 0, shots: 0, hits: 0, clean: 0, bank: 0, bestStreak: 0, best: 0, wins: 0, time: 0 });
const stats = (() => {
  const v = store.json(K.stats, {}), o = { modes: {}, noHintHits: 0, longHits: 0, racksFull: 0 };
  for (const m of MODES) {
    const src = isObj(v) && isObj(v.modes) && isObj(v.modes[m]) ? v.modes[m] : {}, d = blankMode();
    for (const k in d) d[k] = Math.max(0, num(src[k], 0));
    o.modes[m] = d;
  }
  if (isObj(v)) for (const k of ['noHintHits', 'longHits', 'racksFull']) o[k] = Math.max(0, num(v[k], 0));
  // рекорд выживания прежней версии
  o.modes.survival.best = Math.max(o.modes.survival.best, Math.max(0, Math.floor(num(store.get(K.survival, 0), 0))));
  return o;
})();
const saveStats = () => store.set(K.stats, stats);
const tot = k => MODES.reduce((a, m) => a + stats.modes[m][k], 0);

/* ── История ── */
let history = (() => { const v = store.json(K.hist, []); return Array.isArray(v) ? v.filter(isObj).slice(0, 60) : []; })();

/* ── Достижения ── */
let unlocked = (() => { const v = store.json(K.ach, {}); const o = {}; if (isObj(v)) for (const k in v) if (num(v[k], 0) > 0) o[k] = num(v[k], 0); return o; })();
const maxStreak = () => Math.max(...MODES.map(m => stats.modes[m].bestStreak));
const ACH = [
  { id: 'first', icon: '🏀', title: 'Первый мяч', desc: 'Забей первый мяч', val: () => tot('hits'), need: 1 },
  { id: 'swish', icon: '✨', title: 'Только сетка', desc: 'Забей чистым — не задев ни дужку, ни щит', val: () => tot('clean'), need: 1 },
  { id: 'bank', icon: '🪞', title: 'Через стекло', desc: 'Забей от щита', val: () => tot('bank'), need: 1 },
  { id: 'streak5', icon: '🔥', title: 'В ударе', desc: '5 попаданий подряд в одной игре', val: maxStreak, need: 5 },
  { id: 'streak10', icon: '☄️', title: 'Горячая рука', desc: '10 попаданий подряд в одной игре', val: maxStreak, need: 10 },
  { id: 'long', icon: '🎯', title: 'Из-за дуги', desc: 'Забей трёхочковый — с 6,6 м (угол) и дальше', val: () => stats.longHits, need: 1 },
  { id: 'clean50', icon: '💎', title: 'Ювелир', desc: '50 чистых бросков', val: () => tot('clean'), need: 50 },
  { id: 'camp10', icon: '🗺', title: 'Новичок лиги', desc: 'Пройди 10 уровней кампании', val: beatenCount, need: 10 },
  { id: 'camp30', icon: '🏆', title: 'Чемпион', desc: 'Пройди все 30 уровней кампании', val: beatenCount, need: 30 },
  { id: 'stars90', icon: '⭐', title: 'Идеальный сезон', desc: 'Собери все 90 звёзд кампании', val: starsTotal, need: 90 },
  { id: 'surv25', icon: '♾', title: 'Выживший', desc: '25 очков в «Выживании»', val: () => stats.modes.survival.best, need: 25 },
  { id: 'timed40', icon: '⏱', title: 'Блицкриг', desc: '40 очков в режиме «На время»', val: () => stats.modes.timed.best, need: 40 },
  { id: 'rack', icon: '💰', title: 'Денежная стойка', desc: 'Забей все 5 мячей одной стойки в конкурсе трёхочковых', val: () => stats.racksFull, need: 1 },
  { id: 'three20', icon: '👑', title: 'Король дуги', desc: '20 очков в конкурсе трёхочковых', val: () => stats.modes.three.best, need: 20 },
  { id: 'blind', icon: '🙈', title: 'Глаз-алмаз', desc: '25 попаданий с выключенной подсказкой траектории', val: () => stats.noHintHits, need: 25 }
];
const achQueue = [];
let achTimer = 0;
function checkAch(silent) {
  const fresh = [];
  for (const a of ACH) {
    if (unlocked[a.id] || a.val() < a.need) continue;
    unlocked[a.id] = Date.now(); fresh.push(a);
  }
  if (!fresh.length) return;
  store.set(K.ach, unlocked);
  if (!silent) { snd('ach'); vib([30, 40, 60]); }
  if (G && state !== 'menu') {
    // во время партии — не тостом (он закрывал бы шапку и заголовок окна итогов):
    // надпись на поле, а в окне итогов — значки под результатом
    G.newAch.push(...fresh);
    // внизу поля — выше надпись закрывала бы очки за бросок у кольца
    if (state === 'play') fresh.forEach((a, i) => floatAt(R.W / 2, R.H - 28 - (fresh.length - 1 - i) * 26, `🏅 ${a.title}`, R.PAL.yellow, 'sm'));
    renderNewAch();
    return;
  }
  for (const a of fresh) achQueue.push(`🏅 Достижение: ${a.title}`);
  if (!achTimer) nextAch();
}
function renderNewAch() {
  const el = $('rs-ach'), list = G ? G.newAch : [];
  el.hidden = !list.length;
  // не больше трёх значков — остальные «+N» (полный список — в «Достижениях»)
  const shown = list.slice(0, 3).map(a => `<span>🏅 ${a.title}</span>`);
  if (list.length > 3) shown.push(`<span title="${list.slice(3).map(a => a.title).join(', ')}">+${list.length - 3}</span>`);
  el.innerHTML = shown.join('');
}
// тосты достижений показываются только в меню: партия или открытое окно их убирают (иначе тост лёг бы на заголовок)
function clearAchToasts() {
  achQueue.length = 0;
  if (achTimer) { clearTimeout(achTimer); achTimer = 0; }
  const t = document.querySelector('.ku-toast');
  if (t && t.classList.contains('gold')) t.classList.remove('show');
}
function nextAch() {
  const m = achQueue.shift();
  if (!m) { achTimer = 0; return; }
  KuArcade.toast(m, 'gold top', 2400);
  achTimer = setTimeout(nextAch, 2600);
}
