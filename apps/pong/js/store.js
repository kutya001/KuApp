'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ПИНГ-ПОНГ · экраны, ввод, цикл игры, статистика, достижения, звук.
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const { FW, FL } = PC;
const STEP_MS = 1000 / 120;                   // шаг физики (PC.DT) в мс
const LEVEL_SKILL = [0, 1 / 3, 2 / 3, 1];
const LEVEL_NAMES = PC.LEVELS.map(l => l.name);
const AI_CHARS = ['even', 'wall', 'attacker', 'spinner'];
const CHAR_NOTES = {
  even: 'Играет без затей: куда придётся, иногда с закруткой.',
  wall: 'Отбивает почти всё, но в центр. Ищите острые углы.',
  attacker: 'Бьёт углами подальше от вас и рискует — чаще ошибается.',
  spinner: 'Закручивает почти каждый мяч: траектория гнётся дугой.'
};
const KMH = 0.1;                              // условный масштаб: 1 ед/с поля = 0,1 км/ч
const kmh = v => Math.round(v * KMH);
const clamp = PC.clamp;
Render.init($('cv'));
const coarse = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
/* ── Состояние (партия, ввод, цикл) ── */
let S = null;                // текущая партия: {cfg, mode, world, …}
let paused = false;
const keys = new Set();      // зажатые клавиши (event.code)
const touches = new Map();   // касание → {side, x, y, t, moved}
let last = 0, acc = 0;       // время прошлого кадра и накопитель для шагов физики, мс
let hintKey = '';            // что сейчас написано в подсказке под полем
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, a, b, c) => { const m = Math.abs(n) % 100, d = m % 10; return m > 10 && m < 20 ? c : d === 1 ? a : d >= 2 && d <= 4 ? b : c; };

/* ═══ Хранилище (всё в try/catch, данные проверяются) ═══
 * pong_stats — статистика и рекорды (поля прежней версии: played, wins, campaign, endless, freeW, freeL);
 * pong_settings — настройки; pong_history — последние матчи; pong_ach — достижения; pong_tour — турнир. */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const KEYS = { stats: 'pong_stats', set: 'pong_settings', hist: 'pong_history', ach: 'pong_ach', tour: 'pong_tour' };
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : (d || 0);
const nat = v => Math.max(0, Math.floor(num(v)));

const DEF_SET = { sound: true, vibro: true, shake: true, sens: 1, orient: 'auto', points: 11, winBy2: true, games: 1, aiLevel: 1, aiChar: 'even', assist: true, tourKind: 'tennis', duoKind: 'plain', vs: 'ai' };
function loadSettings() {
  const o = asObj(store.get(KEYS.set, {})), s = Object.assign({}, DEF_SET);
  for (const k of ['sound', 'vibro', 'shake', 'winBy2', 'assist']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (typeof o.sens === 'number' && isFinite(o.sens)) s.sens = clamp(Math.round(o.sens * 10) / 10, 0.5, 2);
  if (['auto', 'v', 'h'].includes(o.orient)) s.orient = o.orient;
  if ([5, 11, 21].includes(o.points)) s.points = o.points;
  if ([1, 2, 3].includes(o.games)) s.games = o.games;
  if ([0, 1, 2, 3].includes(o.aiLevel)) s.aiLevel = o.aiLevel;
  if (AI_CHARS.includes(o.aiChar)) s.aiChar = o.aiChar;
  if (['tennis', 'top'].includes(o.tourKind)) s.tourKind = o.tourKind;
  if (['plain', 'arcade', 'retro'].includes(o.duoKind)) s.duoKind = o.duoKind;
  if (['ai', 'duo'].includes(o.vs)) s.vs = o.vs;               // главный экран: против компьютера или вдвоём
  return s;
}
const settings = loadSettings();
const saveSettings = () => store.set(KEYS.set, settings);

const STAT_KEYS = ['played', 'wins', 'campaign', 'endless', 'freeW', 'freeL', 'duo', 'tourMatches', 'tourWins', 'titles',
  'gamesW', 'gamesL', 'ptsW', 'ptsL', 'aces', 'longest', 'fastest', 'curveWins', 'bricks', 'time', 'streak', 'bestStreak',
  'hits', 'survRuns', 'campPlayed',
  'wallBest', 'wallRuns', 'targBest', 'targRuns', 'ttFast', 'items', 'arcadeW', 'arcadeL', 'retroW', 'retroL'];
function loadStats() {
  const o = asObj(store.get(KEYS.stats, {})), s = {};
  for (const k of STAT_KEYS) s[k] = nat(o[k]);
  s.campaign = Math.min(PC.CAMPAIGN.length, s.campaign);
  const arr4 = a => [0, 1, 2, 3].map(i => Array.isArray(a) ? nat(a[i]) : 0);
  s.aiW = arr4(o.aiW); s.aiL = arr4(o.aiL);
  s.ttW = arr4(o.ttW); s.ttL = arr4(o.ttL);            // настольный теннис по уровням ИИ
  s.d3W = arr4(o.d3W); s.d3L = arr4(o.d3L);            // «3D» по уровням ИИ
  return s;
}
let stats = loadStats();
const saveStats = () => store.set(KEYS.stats, stats);

function loadTour() {
  const o = asObj(store.get(KEYS.tour, {}));
  return { stage: Math.min(PC.TOUR.length - 1, nat(o.stage)), best: Math.min(PC.TOUR.length, nat(o.best)) };
}
let tour = loadTour();
const saveTour = () => store.set(KEYS.tour, tour);

const MODES = ['match', 'table', 'tour', 'campaign', 'survival', 'duo', 'tennis', 'wall', 'targets', 'arcade', 'retro'];
function loadHistory() {
  const a = store.get(KEYS.hist, []);
  if (!Array.isArray(a)) return [];
  return a.filter(h => h && typeof h === 'object' && MODES.includes(h.mode)).slice(0, 40).map(h => ({
    t: num(h.t), mode: h.mode, opp: typeof h.opp === 'string' ? h.opp.slice(0, 60) : '',
    res: ['W', 'L', 'P1', 'P2'].includes(h.res) ? h.res : 'L',
    games: Array.isArray(h.games) ? h.games.slice(0, 2).map(nat) : [0, 0],
    scores: Array.isArray(h.scores) ? h.scores.slice(0, 5).filter(Array.isArray).map(x => x.slice(0, 2).map(nat)) : [],
    dur: nat(h.dur), goals: nat(h.goals)
  }));
}
let matchLog = loadHistory();
const saveHistory = () => store.set(KEYS.hist, matchLog);
