'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ИГРА: общие данные, хранилище, звук, фоновая генерация
 * ═════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
// в игре тост — сверху, чтобы не закрывать цифры внизу
const toast = (msg, kind, ms) => { if (window.KuArcade) KuArcade.toast(msg, ((kind || '') + (typeof screen === 'string' && screen === 'game' ? ' top' : '')).trim(), ms); };
const E = SudokuEngine();

/* ── Версии, сложности, очки ── */
const VARS = [
  { id: 'classic', name: 'Классика', desc: 'поле 9×9, блоки 3×3', mult: 1 },
  { id: 'mini',    name: 'Мини 6×6', desc: 'цифры 1–6, быстрая партия', mult: 0.5, maxDiff: 2 },
  { id: 'diag',    name: 'Диагональ', desc: '+ обе диагонали', mult: 1.2 },
  { id: 'hyper',   name: 'Гипер', desc: '+ четыре окна 3×3', mult: 1.2 },
  { id: 'jigsaw',  name: 'Пазл', desc: 'фигурные блоки', mult: 1.3 },
  { id: 'killer',  name: 'Киллер', desc: 'суммы в клетках', mult: 1.5 }
];
const VMAP = Object.fromEntries(VARS.map(v => [v.id, v]));
const DIFFS = ['Лёгкий', 'Средний', 'Сложный', 'Эксперт'];
const DIFF_TECH = ['Хватает одиночек: в клетку подходит одна цифра или у цифры одно место.',
  'Понадобятся указывающие группы.', 'Понадобятся пары, иногда — приём посложнее.',
  'Понадобятся тройки, X-Wing, Y-Wing или рыба-меч.'];
const MINI_TECH = ['16 открытых цифр, хватает одиночек.', 'Около 12 открытых цифр.', 'Минимум открытых цифр.'];
const KILLER_TECH = ['Мелкие клетки-суммы и 14 открытых цифр — хватает одиночек и сумм.',
  'Клетки-суммы до 4 клеток и около 5 открытых цифр: комбинации сумм и правило 45.',
  'Клетки-суммы до 5 клеток, почти без открытых цифр: правило 45 для полос, пары.',
  'Большие клетки-суммы и считаные открытые цифры: нужны полосы, пары и длинные цепочки сумм.'];
const BASE = [100, 200, 350, 500];
const PAR = { classic: [300, 540, 900, 1500], mini: [100, 160, 240, 240], diag: [330, 600, 1000, 1650],
              hyper: [330, 600, 1000, 1650], jigsaw: [350, 620, 1050, 1700], killer: [600, 900, 1500, 2400] };
const maxDiff = vid => VMAP[vid].maxDiff !== undefined ? VMAP[vid].maxDiff : 3;
const clampDiff = (vid, d) => Math.max(0, Math.min(maxDiff(vid), d | 0));
const parOf = (vid, diff) => PAR[vid][clampDiff(vid, diff)];
const labelOf = (vid, diff) => `${VMAP[vid].name} · ${DIFFS[diff]}`;

// Судоку дня: версия и сложность по дню недели (0 — воскресенье)
const DAILY = [['classic', 3], ['classic', 0], ['classic', 1], ['diag', 1], ['jigsaw', 1], ['killer', 1], ['hyper', 2]];
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
// Кампания: 6 глав по 8 уровней (сложность уровней)
const CHAPTERS = [
  { vid: 'mini',    diffs: [0, 0, 1, 1, 1, 2, 2, 2] },
  { vid: 'classic', diffs: [0, 0, 1, 1, 2, 2, 3, 3] },
  { vid: 'diag',    diffs: [0, 1, 1, 2, 2, 2, 3, 3] },
  { vid: 'hyper',   diffs: [0, 1, 1, 2, 2, 2, 3, 3] },
  { vid: 'jigsaw',  diffs: [0, 1, 1, 2, 2, 2, 3, 3] },
  { vid: 'killer',  diffs: [0, 0, 1, 1, 2, 2, 3, 3] }
];
const CHAPTER_OPEN = 3;                 // столько уровней главы, чтобы открылась следующая

function dateKey(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function dayFromKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function prevKey(k) { const d = dayFromKey(k); d.setDate(d.getDate() - 1); return dateKey(d); }
function dailyOf(key) { const [vid, diff] = DAILY[dayFromKey(key).getDay()]; return { vid, diff, seed: E.hash('daily-v1-' + key) }; }

const fmt = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); };
const starsText = n => '★'.repeat(n) + '<s>' + '★'.repeat(3 - n) + '</s>';
const rowsHTML = list => list.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── Хранилище ── */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); if (v === null) return d; const o = JSON.parse(v); return o === null ? d : o; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const asObj = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
const KEYS = { settings: 'sudoku2_settings', stats: 'sudoku2_stats', camp: 'sudoku2_camp', save: 'sudoku2_save', pool: 'sudoku2_pool', cache: 'sudoku2_cache', sent: 'sudoku2_sent' };

const DEF = { check: 'instant', limit: 3, conflicts: true, peersHL: true, sameHL: true, input: 'cell', autoClear: true,
              hideDone: true, timer: true, sound: true, pen: 'pen', vid: 'classic', diff: 1, dvid: 'classic', ddiff: 1, migrated: false };
const settings = (() => {
  const o = asObj(store.get(KEYS.settings, {})), s = Object.assign({}, DEF);
  for (const k of ['conflicts', 'peersHL', 'sameHL', 'autoClear', 'hideDone', 'timer', 'sound', 'migrated']) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (o.check === 'instant' || o.check === 'off') s.check = o.check;
  if ([0, 3, 5].includes(o.limit)) s.limit = o.limit;
  if (o.pen === 'pen' || o.pen === 'pencil') s.pen = o.pen;
  if (o.input === 'cell' || o.input === 'digit') s.input = o.input;
  if (VMAP[o.vid]) { s.vid = o.vid; s.diff = clampDiff(o.vid, o.diff); }
  if (VMAP[o.dvid]) { s.dvid = o.dvid; s.ddiff = clampDiff(o.dvid, o.ddiff); }
  return s;
})();
const saveSettings = () => store.set(KEYS.settings, settings);

// статистика: by['classic-1'] = { p: начато, w: решено, b: лучшее время, t: сумма времени, s: серия, bs: лучшая серия }
const stats = (() => {
  const o = asObj(store.get(KEYS.stats, {}));
  const by = {}, src = asObj(o.by);
  for (const k in src) {
    if (!/^[a-z]+-[0-3]$/.test(k) || !VMAP[k.split('-')[0]]) continue;
    const r = asObj(src[k]), num = x => Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0;
    by[k] = { p: num(r.p), w: num(r.w), b: num(r.b), t: num(r.t), s: num(r.s), bs: num(r.bs) };
  }
  const d = asObj(o.daily), days = {}, sd = asObj(d.days);
  for (const k in sd) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) { const x = asObj(sd[k]); days[k] = { t: x.t | 0, m: x.m | 0, h: x.h | 0, sc: x.sc | 0 }; }
  return { by, daily: { days, best: Number.isFinite(d.best) ? d.best | 0 : 0 }, score: Number.isFinite(o.score) ? Math.max(0, o.score | 0) : 0 };
})();
const saveStats = () => {
  const keys = Object.keys(stats.daily.days).sort();
  if (keys.length > 120) {
    // хранятся 120 последних дней, а текущая серия — целиком (иначе счёт серии упрётся в 120)
    const keep = new Set(keys.slice(-120));
    let k = dateKey();
    if (!stats.daily.days[k]) k = prevKey(k);
    while (stats.daily.days[k]) { keep.add(k); k = prevKey(k); }
    for (const x of keys) if (!keep.has(x)) delete stats.daily.days[x];
  }
  store.set(KEYS.stats, stats);
};
const statOf = (vid, diff) => stats.by[vid + '-' + diff] || (stats.by[vid + '-' + diff] = { p: 0, w: 0, b: 0, t: 0, s: 0, bs: 0 });
function dailyStreak() {                 // подряд решённые дни, заканчивая сегодня или вчера
  let k = dateKey(), n = 0;
  if (!stats.daily.days[k]) k = prevKey(k);
  while (stats.daily.days[k]) { n++; k = prevKey(k); }
  return n;
}

// кампания: camp['глава-уровень'] = { s: звёзды, t: лучшее время, sc: лучшие начисленные очки (повтор даёт только прирост) }
const camp = (() => {
  const o = asObj(store.get(KEYS.camp, {})), out = {};
  for (const k in o) if (/^[0-5]-[0-7]$/.test(k)) { const r = asObj(o[k]); out[k] = { s: Math.max(1, Math.min(3, r.s | 0)), t: Math.max(0, r.t | 0), sc: Math.max(0, r.sc | 0) }; }
  return out;
})();
const saveCamp = () => store.set(KEYS.camp, camp);
// что уже отправлено на платформу: максимум по уровню кампании и решённые дни. «Сбросить статистику» это не трогает —
// иначе после сброса известные головоломки кампании и дня давали бы очки снова
const sent = (() => {
  const o = asObj(store.get(KEYS.sent, null)), c = asObj(o.camp), d = asObj(o.daily), out = { camp: {}, daily: {} };
  for (const k in c) if (/^[0-5]-[0-7]$/.test(k) && Number.isFinite(c[k]) && c[k] > 0) out.camp[k] = Math.floor(c[k]);
  for (const k in d) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && d[k] === 1) out.daily[k] = 1;
  return out;
})();
const saveSent = () => {
  const days = Object.keys(sent.daily).sort();
  while (days.length > 400) delete sent.daily[days.shift()];
  store.set(KEYS.sent, sent);
};
const campDone = ch => CHAPTERS[ch].diffs.filter((_, l) => camp[ch + '-' + l]).length;
const chapterOpen = ch => ch <= 1 || campDone(ch - 1) >= CHAPTER_OPEN;
const levelOpen = (ch, lv) => chapterOpen(ch) && (lv === 0 || !!camp[ch + '-' + (lv - 1)] || !!camp[ch + '-' + lv]);

/* ── Звук ── */
const AudioSys = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  },
  tone(f, t, d, v = .5, s = null) {
    if (!this.ctx || !settings.sound) return;
    try {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = t; o.connect(g); g.connect(this.ctx.destination);
      const n = this.ctx.currentTime;
      o.frequency.setValueAtTime(f, n);
      if (s) o.frequency.exponentialRampToValueAtTime(s, n + d);
      g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.01, n + d);
      o.start(n); o.stop(n + d);
    } catch (e) {}
  }
};
const sfx = {
  place: () => AudioSys.tone(500, 'sine', .06, .15),
  error: () => AudioSys.tone(180, 'square', .15, .15),
  erase: () => AudioSys.tone(300, 'triangle', .06, .1),
  select: () => AudioSys.tone(400, 'sine', .04, .06),
  note: () => AudioSys.tone(620, 'triangle', .05, .08),
  unit: () => { [660, 880].forEach((f, i) => setTimeout(() => AudioSys.tone(f, 'sine', .09, .12), i * 70)); },
  hint: () => AudioSys.tone(740, 'sine', .12, .12, 990),
  win: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => AudioSys.tone(f, 'square', .15, .2), i * 100)); },
  lose: () => AudioSys.tone(200, 'sawtooth', .3, .2, 80)
};
const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };
