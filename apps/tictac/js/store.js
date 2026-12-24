'use strict';
/* ═══ Крестики-нолики: интерфейс, партии, ИИ в фоновом потоке, сеть, статистика ═══ */
const TT = TicTacEngine();
const { X, O, DRAW } = TT;
const $ = id => document.getElementById(id);
const isOpen = id => $(id).classList.contains('open');
const showOv = id => $(id).classList.add('open');
const hideOv = id => $(id).classList.remove('open');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (s, n = 12) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const SYM = p => (p === X ? '✕' : '○');
const cls = p => (p === X ? 'x' : 'o');
const symAtPly = j => (j % 2 === 0 ? X : O);          // ✕ ходит первым: чётные ходы — ✕
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const marksOf = (G, p) => { let k = 0; for (let i = 0; i < G.n; i++) if (G.cells[i] === p) k++; return k; };
// «настоящая» партия: игрок уже сходил и соперник ответил — бросить её против ИИ значит проиграть
const realGame = (G, a) => G.moves.length >= 2 && G.moves.some((m, j) => symAtPly(j) === a);

const VAR_NAMES = { c3: '3×3', c4: '4×4', c5: '5×5', g15: 'Гомоку', u9: 'Ультимативные' };
const VAR_TITLE = { c3: 'КЛАССИКА 3×3', c4: 'ПОЛЕ 4×4', c5: 'ПОЛЕ 5×5', g15: 'ГОМОКУ 15×15', u9: 'УЛЬТИМАТИВНЫЕ' };
const VAR_DESC = {
  c3: 'Классика: три в ряд на поле 3×3.',
  c4: 'Поле 4×4: четыре в ряд — целиком строка, столбец или диагональ.',
  c5: 'Поле 5×5: четыре в ряд. Больше места — больше ловушек и «вилок».',
  g15: 'Гомоку 15×15: пять в ряд (шесть и больше — тоже победа). Закрывайте открытые тройки!',
  u9: '9 малых полей: ваш ход отправляет соперника в поле с тем же номером. Победа — три поля в ряд.'
};
const ROW_WORD = { c3: 'три', c4: 'четыре', c5: 'четыре', g15: 'пять', u9: 'три поля' };
const LVL_NAMES = { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный' };
const LVL_ICON = { easy: '🌱', medium: '⚔️', hard: '🔥' };
const BOARD_ARROW = ['↖', '↑', '↗', '←', '•', '→', '↙', '↓', '↘'];
const MIN_THINK = 380;          // мс: ИИ не отвечает мгновенно — ход успевают заметить
const MIN_CELL = 22;            // px: минимальный размер клетки гомоку на экране (меньше — зум и прокрутка)
const NET_IDLE_MS = 50000;      // в новых вариантах по сети: соперник столько молчит с начала партии — подсказка про старую версию

/* ═══ Хранилище (ключи tictac_*; прежняя версия ничего не сохраняла) ═══ */
const store = {
  get(k) { try { const v = localStorage.getItem(k); return v === null ? null : JSON.parse(v); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const KEY = { settings: 'tictac_settings', stats: 'tictac_stats', ach: 'tictac_ach', history: 'tictac_history', save: 'tictac_save' };
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const nn = x => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);

const DEF_SETTINGS = { sound: true, vib: true, last: true, first: 'alt', confirm: 'auto', v: 'c3', lvl: 'hard', zoom: 0 };
function loadSettings() {
  const s = store.get(KEY.settings), o = Object.assign({}, DEF_SETTINGS);
  if (isObj(s)) {
    for (const k of ['sound', 'vib', 'last']) if (typeof s[k] === 'boolean') o[k] = s[k];
    if (['me', 'opp', 'alt'].includes(s.first)) o.first = s.first;
    if (['auto', 'on', 'off'].includes(s.confirm)) o.confirm = s.confirm;
    if (TT.VARIANTS[s.v]) o.v = s.v;
    if (LVL_NAMES[s.lvl]) o.lvl = s.lvl;
    if (s.zoom === 0 || s.zoom === 1 || s.zoom === 2) o.zoom = s.zoom;
  }
  return o;
}
let settings = loadSettings();
const saveSettings = () => store.set(KEY.settings, settings);

/* ── Статистика: корзины «вариант|соперник» ──
 * g — партий, w/d/l — победы/ничьи/поражения, aw — победы «с помощью» (отмена/подсказка), cs/bs — серия побед и лучшая,
 * cu/bu — серия без поражений и лучшая, fw — самая быстрая победа (своих ходов), xw/ow — победы ✕/○, rs — сдачи. */
const OPPS = ['easy', 'medium', 'hard', '2p', 'net'];
const SF = ['g', 'w', 'd', 'l', 'aw', 'cs', 'bs', 'cu', 'bu', 'fw', 'xw', 'ow', 'rs'];
function loadStats() {
  const s = store.get(KEY.stats), out = { b: {} };
  if (isObj(s) && isObj(s.b)) {
    for (const k of Object.keys(s.b)) {
      const [v, opp] = k.split('|');
      if (!TT.VARIANTS[v] || !OPPS.includes(opp) || !isObj(s.b[k])) continue;
      const b = {};
      for (const f of SF) b[f] = nn(s.b[k][f]);
      out.b[k] = b;
    }
  }
  return out;
}
let stats = loadStats();
const saveStats = () => store.set(KEY.stats, stats);
function bucket(v, opp) {
  const k = v + '|' + opp;
  if (!stats.b[k]) { stats.b[k] = {}; for (const f of SF) stats.b[k][f] = 0; }
  return stats.b[k];
}
function peek(v, opp) { return stats.b[v + '|' + opp] || null; }
function totals() {
  const t = { g: 0, w: 0, d: 0, l: 0, aiG: 0, aiW: 0 };
  for (const k of Object.keys(stats.b)) {
    const b = stats.b[k], opp = k.split('|')[1];
    t.g += b.g;
    if (opp !== '2p') { t.w += b.w; t.d += b.d; t.l += b.l; }
    else t.d += b.d;
    if (['easy', 'medium', 'hard'].includes(opp)) { t.aiG += b.g; t.aiW += b.w; }
  }
  return t;
}

/* ── Достижения ── */
const ACH = [
  { id: 'first', icon: '🎉', name: 'Первая победа', desc: 'Победите ИИ в любом варианте.' },
  { id: 'wall', icon: '🛡️', name: 'Стена', desc: 'Сыграйте вничью со сложным ИИ на поле 3×3.' },
  { id: 'iron', icon: '🧱', name: 'Железная оборона', desc: '5 партий подряд без поражений против сложного ИИ на 3×3.' },
  { id: 'fork', icon: '🍴', name: 'Вилка', desc: 'Победите средний или сложный ИИ «вилкой» — двумя угрозами сразу (варианты «в ряд»).' },
  { id: 'blitz', icon: '⚡', name: 'Блиц', desc: 'Победите ИИ за наименьшее возможное число ходов: 3×3 — 3, 4×4 и 5×5 — 4, гомоку — 5.' },
  { id: 'bigboard', icon: '🔲', name: 'Простор', desc: 'Победите средний или сложный ИИ на поле 4×4 или 5×5.' },
  { id: 'gomoku', icon: '⚫', name: 'Пятёрка', desc: 'Победите ИИ в гомоку.' },
  { id: 'gomoku_hard', icon: '🥋', name: 'Мастер гомоку', desc: 'Победите сложный ИИ в гомоку.' },
  { id: 'ult', icon: '🌌', name: 'Ультиматум', desc: 'Победите ИИ в ультимативных крестиках-ноликах.' },
  { id: 'ult_hard', icon: '👑', name: 'Стратег', desc: 'Победите сложный ИИ в ультимативных.' },
  { id: 'streak', icon: '🔥', name: 'Серия', desc: '5 побед подряд над средним или сложным ИИ в одном варианте.' },
  { id: 'explorer', icon: '🗺️', name: 'Путешественник', desc: 'Доиграйте партию в каждом из 5 вариантов.' },
  { id: 'friends', icon: '👥', name: 'Дружеский матч', desc: 'Доиграйте партию вдвоём на одном устройстве.' },
  { id: 'net', icon: '🌐', name: 'Сетевой игрок', desc: 'Победите в партии по сети.' },
  { id: 'veteran', icon: '💯', name: 'Ветеран', desc: 'Доиграйте 50 партий.' }
];
function loadAch() {
  const a = store.get(KEY.ach), out = {};
  if (isObj(a)) for (const x of ACH) if (typeof a[x.id] === 'number' && a[x.id] > 0) out[x.id] = a[x.id];
  return out;
}
let ach = loadAch();
function unlock(id, list) {
  if (ach[id]) return;
  ach[id] = Date.now();
  store.set(KEY.ach, ach);
  const a = ACH.find(x => x.id === id);
  if (a) list.push(a);
}

/* ── История партий (последние 60) ── */
function validHist(e) {
  return isObj(e) && TT.VARIANTS[e.v] && ['ai', '2p', 'net'].includes(e.m) && Array.isArray(e.mv) && e.mv.length <= 225 &&
    e.mv.every(x => Number.isInteger(x) && x >= 0 && x < 225) && ['w', 'd', 'l', 'x', 'o'].includes(e.r) && typeof e.t === 'number';
}
function loadHistory() { const h = store.get(KEY.history); return Array.isArray(h) ? h.filter(validHist).slice(0, 60) : []; }
let history = loadHistory();
function pushHistory(e) { history.unshift(e); history = history.slice(0, 60); store.set(KEY.history, history); }
