'use strict';
/* Настройки, незаконченная партия, прогресс обучения, рейтинг, прошлые партии, звук и вибрация. */
const $ = id => document.getElementById(id), root = $('chess'), C = makeChess(), Talk = makeTalk(C);
const SET_KEY = 'chess_settings', SAVE_KEY = 'chess_save', PROG_KEY = 'chess_progress', PAST_KEY = 'chess_games', PAST_MAX = 60, OWN_MAX = 60;
const LEVELS = ['', 'Новичок', 'Ученик', 'Любитель', 'Игрок', 'Крепкий игрок', 'Мастер двора', 'Мастер', 'Гроссмейстер'], STRONG = [0, 600, 800, 1000, 1200, 1450, 1700, 1950, 2200], BASES = [0, 180, 300, 600, 900, 1800], INCS = [0, 2, 3, 5, 10], MODES = ['ai', 'two', 'net', 'pgn'];
const readJson = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, writeJson = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const isInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, inList = (v, l, d) => l.includes(v) ? v : d, plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c, day = t => new Date(t).toLocaleDateString('ru', { day: 'numeric', month: 'long' });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const settings = (() => { const s = obj(readJson(SET_KEY)), on = (v, d) => typeof v === 'boolean' ? v : d; return { lvl: isInt(s.lvl, 1, 8) ? s.lvl : 1, color: inList(s.color, ['w', 'b', 'r'], 'w'), base: inList(s.base, BASES, 0), inc: inList(s.inc, INCS, 0), coach: on(s.coach, true), nbase: inList(s.nbase, BASES, 600), ninc: inList(s.ninc, INCS, 0), ncolor: inList(s.ncolor, ['w', 'b', 'r'], 'r'), snd: on(s.snd, true), vib: on(s.vib, true), calm: on(s.calm, false), dots: on(s.dots, true), spin: on(s.spin, false) }; })();
const saveSettings = () => writeJson(SET_KEY, settings), media = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => settings.calm || media.matches;

/* Прогресс: les — пройденные уроки, at — шаг незаконченного урока, pz — задачи (1 решена сразу, 2 с ошибкой), op — дебюты (1 показан, 2 сыгран по памяти), own — задачи из своих ошибок. */
const Prog = (() => {
  const p = obj(readJson(PROG_KEY)), nums = (o, b) => Object.fromEntries(Object.entries(obj(o)).filter(([, v]) => isInt(v, 0, b))), elo = v => isInt(v, 100, 3500) ? v : 800;
  const own = (Array.isArray(p.own) ? p.own : []).filter(q => { const S = q && typeof q.id === 'string' && typeof q.fen === 'string' && C.load(q.fen); return S && Array.isArray(q.line) && q.line.length === 1 && C.byUci(S, q.line[0]); }).slice(-OWN_MAX);
  return { les: nums(p.les, 1), at: nums(p.at, 40), pz: nums(p.pz, 2), op: nums(p.op, 2), pr: elo(p.pr), pn: isInt(p.pn, 0, 1e6) ? p.pn : 0, cr: elo(p.cr), cn: isInt(p.cn, 0, 1e6) ? p.cn : 0, own };
})(), saveProg = () => writeJson(PROG_KEY, { v: 1, ...Prog });
/** Рейтинг Эло: got — 1, ½ или 0 против силы r. Первые двадцать встреч меняют его быстрее. */
function rate(k, n, r, got) { const was = Prog[k]; Prog[k] = Math.max(100, Math.round(was + (Prog[n] < 20 ? 40 : 20) * (got - 1 / (1 + 10 ** ((r - was) / 400))))); Prog[n]++; saveProg(); return Prog[k] - was; }

/** Ходы записью uci через пробел → числа; null, если хоть один не по правилам. */
function replay(text, start) { const S = C.load(start), l = []; if (!S || typeof text !== 'string') return null; for (const u of text.split(' ')) { if (!u) continue; const m = C.byUci(S, u); if (!m) return null; l.push(m); C.make(S, m); } return l; }
const uciLine = l => l.map(C.uci).join(' ');
const Save = {
  put(g) { writeJson(SAVE_KEY, { v: 1, id: g.id, mode: g.mode, lvl: g.lvl, me: g.me, base: g.base, inc: g.inc, clk: g.base ? g.clk.map(Math.round) : null, coach: g.coach, help: g.help, moves: uciLine(g.ms) }); }, drop() { writeJson(SAVE_KEY, null); },
  /** Незаконченная партия или null: испорченное сохранение не открывается. */
  get() {
    const s = readJson(SAVE_KEY); if (!s || s.v !== 1 || typeof s.id !== 'string' || !['ai', 'two'].includes(s.mode) || !isInt(s.lvl, 1, 8) || Math.abs(s.me) !== 1 || !BASES.includes(s.base) || !INCS.includes(s.inc)) return null;
    if (s.base && !(Array.isArray(s.clk) && s.clk.length === 2 && s.clk.every(v => Number.isFinite(v) && v > 0))) return null; const ms = replay(s.moves); if (!ms) return null; const S = C.load(); for (const m of ms) C.make(S, m); return C.any(S) ? { ...s, coach: s.coach === true, help: s.help === true, ms } : null;
  }
};
/* Прошлые партии: последние шестьдесят. an — оценки и лучшие ходы после разбора. */
const Past = {
  all() { const l = readJson(PAST_KEY); return (Array.isArray(l) ? l : []).filter(g => g && typeof g.id === 'string' && MODES.includes(g.mode) && typeof g.moves === 'string' && Number.isFinite(g.d)); }, save(l) { writeJson(PAST_KEY, l.slice(0, PAST_MAX)); },
  add(g) { this.save([g, ...this.all().filter(x => x.id !== g.id)]); }, get(id) { return this.all().find(g => g.id === id) || null; }, set(id, o) { this.save(this.all().map(g => g.id === id ? { ...g, ...o } : g)); }, del(id) { this.save(this.all().filter(g => g.id !== id)); }
};
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* Счёт в фоновом потоке: ask('think' | 'look', позиция, условия) → Promise. drop() бросает начатое: ответы придут null. */
const Brain = (() => {
  let w = null, id = 0, E = null; const wait = new Map();
  function start() { try { w = new Worker(URL.createObjectURL(new Blob([`const C=(${makeChess})(),E=(${makeEngine})(C);onmessage=e=>{const[i,k,p,o]=e.data;let r=null;try{r=E[k](p,o)}catch(x){}postMessage([i,r])}`], { type: 'text/javascript' }))); w.onmessage = e => { const f = wait.get(e.data[0]); wait.delete(e.data[0]); if (f) f(e.data[1]); }; w.onerror = e => { e.preventDefault(); w = false; for (const f of wait.values()) f(null); wait.clear(); }; } catch (e) { w = false; } }
  return {
    ask(k, p, o) { if (w === null) start(); return new Promise(ok => { if (!w) { setTimeout(() => { E = E || makeEngine(C); ok(E[k](p, o)); }, 30); return; } wait.set(++id, ok); w.postMessage([id, k, p, o]); }); },
    drop() { if (!wait.size) return; w.terminate(); w = null; const l = [...wait.values()]; wait.clear(); for (const f of l) f(null); }
  };
})();

let actx = null;
/** move — ход, hit — взятие, check — шах, good, bad, win, lose. */
function beep(k) {
  if (!settings.snd) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); const t = actx.currentTime, tone = (f, a, d, v, type) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f, a); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + .006); g.gain.exponentialRampToValueAtTime(.001, a + d); o.connect(g).connect(actx.destination); o.start(a); o.stop(a + d + .02); };
    const wood = (a, f, v) => { tone(f, a, .07, v, 'sine'); tone(f * 2.700, a, .03, v * .5, 'triangle'); }, notes = { check: [740, 740], good: [660, 880], bad: [260, 220], win: [523, 659, 784, 1047], lose: [392, 330, 262] }[k];
    if (k === 'move') wood(t, 210, .4); else if (k === 'hit') { wood(t, 170, .45); wood(t + .055, 240, .35); } else { if (k === 'check') wood(t, 210, .4); notes.forEach((f, i) => tone(f, t + .04 + i * .1, .2, k === 'win' || k === 'lose' ? .1 : .06, 'triangle')); }
  } catch (e) {}
}
function buzz(v) { if (settings.vib && navigator.vibrate) try { navigator.vibrate(v); } catch (e) {} }
const icon = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, IC = { undo: 'M8 4 4 8l4 4M4.500 8H14a6 6 0 0 1 0 12H8', hint: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.7.600 1 1.300 1 2.100h5c0-.8.300-1.500 1-2.100A6 6 0 0 0 12 3z', turn: 'M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4', flag: 'M6 21V4M6 5h11l-2.500 4L17 13H6', hand: 'M4 12h6M14 12h6M10 8l4 8M7 6h10M7 18h10', first: 'M7 5v14M18 5l-8 7 8 7z', prev: 'M15 5l-8 7 8 7z', next: 'M9 5l8 7-8 7z', last: 'M17 5v14M6 5l8 7-8 7z', more: 'M5 12h.01M12 12h.01M19 12h.01' };
