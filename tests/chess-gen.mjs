/* Задачи для шахмат (apps/chess/js/puzzles.js): компьютер играет сам с собой, из партий берутся позиции с одним верным решением. Чужих баз нет.
 *   node tests/chess-gen.mjs mine <зерно> <секунд> <файл.jsonl> [mates]  — искать, дописывая находки в файл (можно в два потока с разными зёрнами); mates — только маты в 2 и 3 хода, tricks — только приёмы и спасения, one — маты в один ход
 *   node tests/chess-gen.mjs sift <часть> <частей> <файл.jsonl>… — оставить выигрыши и спасения, которые верны и на глубине 10, и на 11
 *   node tests/chess-gen.mjs pick <файл.jsonl>… > apps/chess/js/puzzles.js  — отобрать разные, расставить по сложности
 *   node tests/chess-gen.mjs check [часть] [частей]  — полная проверка готового файла движком (выигрыши и спасения — на глубине от 10) */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url), C = require('../apps/chess/js/rules.js').makeChess(), E = require('../apps/chess/js/engine.js').makeEngine(C);
const MATE = E.MATE, VAL = E.VAL, HOW = { m1: 50, m2: 50, m3: 25, win: 55, save: 20 }, deep = (fen, n, d = 10, ms = 9000) => E.look({ fen }, { n, d, ms });

/* ── Мат полным перебором ── */
const after = (S, m, f) => { C.make(S, m); const v = f(); C.undo(S); return v; }, mates = S => C.moves(S).filter(m => after(S, m, () => C.check(S) && !C.any(S)));
/** Мат не позже чем в n ходов есть при любом ответе? */
const forced = (S, n) => { const l = C.moves(S), w = l.map(m => after(S, m, () => (C.check(S) ? 1000 : 0) - C.moves(S).length)); return l.map((m, i) => [w[i], m]).sort((a, b) => b[0] - a[0]).some(([, m]) => leads(S, m, n)); };
const leads = (S, m, n) => after(S, m, () => { const r = C.moves(S); if (!r.length) return C.check(S); return n > 1 && r.every(x => after(S, x, () => forced(S, n - 1))); });
export const keysOf = (S, n) => C.moves(S).filter(m => leads(S, m, n));
/** Самое долгое сопротивление: ответ, после которого мат ещё ровно в n ходов; из равных — тот, где решение одно. */
const resist = (S, n) => { const l = C.moves(S).filter(m => after(S, m, () => n === 1 || !forced(S, n - 1))); return l.find(m => after(S, m, () => keysOf(S, n).length === 1)) || 0; };
function mateLine(S, n) { const k = keysOf(S, n); if (k.length !== 1 || n > 1 && forced(S, n - 1)) return null; const line = [C.uci(k[0])]; if (n === 1) return line; return after(S, k[0], () => { const r = resist(S, n - 1); if (!r) return null; return after(S, r, () => { const t = mateLine(S, n - 1); return t && [...line, C.uci(r), ...t]; }); }); }

/* ── Темы ── */
const mat = S => { let v = 0; for (let i = 0; i < 120; i++) if (!(i & 0x88) && S.b[i]) v += Math.sign(S.b[i]) * VAL[Math.abs(S.b[i])]; return v; };
const hits = (S, i) => { const s = S.s, out = []; S.s = Math.sign(S.b[i]); for (const m of C.pseudo(S)) if (C.from(m) === i && S.b[C.to(m)]) out.push(C.to(m)); S.s = s; return out; };
/** Что за фигурой соперника на той же линии: связка или сквозной удар. */
const behind = (S, i) => { const v = S.b[i], p = Math.abs(v), s = Math.sign(v); if (p < 3 || p > 5) return []; const out = []; for (const d of C.DIR[p]) { let j = i + d; while (!(j & 0x88) && !S.b[j]) j += d; if (j & 0x88 || S.b[j] * s > 0) continue; const a = j; j += d; while (!(j & 0x88) && !S.b[j]) j += d; if (!(j & 0x88) && S.b[j] * s < 0) out.push([Math.abs(S.b[a]), Math.abs(S.b[j])]); } return out; };
export function theme(fen, line, k) {
  const S = C.load(fen), me = S.s, first = C.byUci(S, line[0]), v0 = mat(S) * me, p = Math.abs(S.b[C.from(first)]), t = C.to(first), was = Math.abs(S.b[t]), free = was && !C.attacked(S, t, -me); let promo = false, low = v0, end = 0;
  C.make(S, first); const chk = C.check(S), direct = chk && hits(S, t).includes(S.k[me > 0 ? 1 : 0]), ks = [...new Set(hits(S, t))].filter(i => { const w = Math.abs(S.b[i]); return w === C.K || w > 1 && (VAL[w] > VAL[Math.abs(S.b[t])] || !C.attacked(S, i, -me)); }), row = behind(S, t), sac = C.attacked(S, t, -me) && VAL[p] > VAL[was] + 50; C.undo(S);
  line.forEach((u, i) => { const m = C.byUci(S, u); if (!(i & 1) && C.promo(m)) promo = true; C.make(S, m); if (i & 1) low = Math.min(low, mat(S) * me); end = m; });
  if (k[0] === 'm') { const e = S.k[S.s > 0 ? 0 : 1], q = Math.abs(S.b[C.to(end)]), home = S.s > 0 ? 0 : 7; if (q === C.N && C.DIR[C.Q].every(d => (e + d & 0x88) || S.b[e + d] * S.s > 0)) return 'спёртый мат'; if (e >> 4 === home && (q === C.R || q === C.Q) && C.to(end) >> 4 === home && [15, 16, 17].every(d => (e + d * S.s & 0x88) || S.b[e + d * S.s] * S.s > 0)) return 'последний ряд'; if (promo) return 'превращение'; if (low <= v0 - 250) return 'жертва'; if (chk && !direct) return 'вскрытый шах'; return ['', 'мат пешкой', 'мат конём', 'мат слоном', 'мат ладьёй', 'мат ферзём', 'вскрытый шах'][q]; }
  if (k === 'save') { if (!C.any(S)) return 'пат'; return chk && line.length > 2 ? 'вечный шах' : 'защита'; }
  if (promo) return 'превращение'; if (chk && !direct) return 'вскрытый шах'; if (free && line.length === 1) return 'фигура без защиты'; if (ks.length > 1) return p === C.Q ? 'двойной удар' : 'вилка'; if (row.some(([a, b]) => b === C.K && a > 1 && a < C.K)) return 'связка'; if (row.some(([a, b]) => VAL[a] > VAL[b] && b > 1 || a === C.K && b > 1)) return 'сквозной удар'; if (sac) return 'жертва'; return was ? 'размен с выигрышем' : 'нападение';
}
/** Сложность: вид задачи, число фигур и ходов, на какой глубине решение видно, тихий ли первый ход и жертва ли. */
function rank(fen, line, k) {
  const S = C.load(fen), m = C.byUci(S, line[0]), n = C.moves(S).length, quiet = !S.b[C.to(m)] && !after(S, m, () => C.check(S)); let see = 1; while (see < 7) { const r = E.look({ fen }, { d: see, ms: 1500 }); if (C.uci(r.l[0].m) === line[0]) break; see++; }
  const th = theme(fen, line, k), r = { m1: 480, m2: 920, m3: 1300, win: 700, save: 1000 }[k] + n * 3.500 + (see - 1) * (k === 'm1' ? 0 : 60) + (quiet && k !== 'm1' ? 130 : 0) + (th === 'жертва' ? 120 : th === 'фигура без защиты' ? -120 : 0) + (k === 'win' || k === 'save' ? (line.length - 1) * 70 : 0) + (k === 'm1' && [C.N, C.B, C.P].includes(Math.abs(S.b[C.from(m)])) ? 90 : 0); return Math.max(500, Math.min(1900, Math.round(r / 10) * 10));
}

/* ── Проверка движком ── */
/** Выигрыш: первый ход один такой, дальше — пока решение единственное; в конце материал взят. */
function winLine(fen, d = 10) {
  const S = C.load(fen), me = S.s, v0 = mat(S) * me, line = [];
  for (let i = 0; i < 4; i++) {
    const r = deep(C.save(S), 2, d); if (!r || r.d < d || r.l.length < 2) return null; const [a, b] = r.l; if (a.v < 200 || a.v > MATE - 300 || a.v - b.v < (i ? 100 : 200) || !i && b.v >= 150) return null;
    line.push(C.uci(a.m)); C.make(S, a.m); if (mat(S) * me >= v0 + 200) { const q = E.look({ fen: C.save(S) }, { d: 8, ms: 4000 }); if (!q.l.length) return null; const T = C.load(C.save(S)); C.make(T, q.l[0].m); if (mat(T) * me >= v0 + 180) return line; }
    const q = deep(C.save(S), 1, d); if (!q || !q.l.length) return null; line.push(C.uci(q.l[0].m)); C.make(S, q.l[0].m);
  } return null;
}
function saveLine(fen, d = 10) {
  const S = C.load(fen), line = [];
  for (let i = 0; i < 3; i++) { const r = deep(C.save(S), 2, d); if (!r || r.d < d || r.l.length < 2) break; const [a, b] = r.l; if (a.v < -50 || a.v > 120 || b.v > -250) break; if (i) line.push(line.next); delete line.next; line.push(C.uci(a.m)); C.make(S, a.m); if (!C.any(S)) break; const q = deep(C.save(S), 1, d); if (!q || !q.l.length) break; line.next = C.uci(q.l[0].m); C.make(S, q.l[0].m); }
  delete line.next; return line.length ? [...line] : null;
}

/** Просто забрать фигуру — не приём: таких задач берём мало, а в спасениях — совсем нет. */
const plain = (S, m) => S.b[C.to(m)] !== 0 && E.swap(C.save(S), m) >= 200;

/* ── Поиск ── */
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const BOOK = ['e4 e5 Nf3 Nc6', 'e4 c5 Nf3 d6', 'e4 e6 d4 d5', 'e4 c6 d4 d5', 'd4 d5 c4 e6', 'd4 Nf6 c4 g6', 'd4 d5 Nf3 Nf6', 'c4 e5 Nc3 Nf6', 'e4 d5 exd5 Qxd5', 'e4 e5 Bc4 Nf6', 'e4 e5 f4 exf4', 'd4 f5 g3 Nf6', 'Nf3 d5 g3 Nf6', 'e4 g6 d4 Bg7', 'd4 Nf6 Bg5 e6', 'e4 e5 d4 exd4', 'e4 Nc6 d4 d5', 'd4 e6 e4 b6'];
const tidy = S => { let w = 0, b = 0; for (const v of S.b) { if (v === C.Q) w++; if (v === -C.Q) b++; } return w < 2 && b < 2; };
function mine(seed, secs, out, only) {
  const r = rng(seed), stop = Date.now() + secs * 1000, got = {}, add = o => { fs.appendFileSync(out, JSON.stringify(o) + '\n'); got[o.k] = (got[o.k] || 0) + 1; }; let games = 0;
  while (Date.now() < stop) {
    const S = C.load(), low = only === 'tricks' ? 2 : 3, lv = [low + (r() * 3 | 0), low + (r() * 3 | 0)], keys = [C.key(S)], used = {}, id = seed + '-' + games++; let last = 0; E.wipe(); for (const w of BOOK[r() * BOOK.length | 0].split(' ')) C.make(S, C.parse(S, w));
    while (!C.over(S, keys) && S.n < 70 && Date.now() < stop) {
      const fen = C.save(S), n = C.moves(S).length;
      if (S.n > 5 && n > 3 && tidy(S)) {
        const q = E.look({ fen }, { n: only === 'mates' ? 1 : 2, d: only === 'one' ? 2 : 6, ms: 220 }), a = q.l[0], b = q.l[1] || a, left = MATE - a.v, take = last && C.to(a.m) === C.to(last), lead = mat(S) * S.s; let k = '', line = null; if (only === 'tricks' && Math.abs(a.v) > 700 && Math.abs(lead) > 600) break;
        if (left > 0 && left < 7) { const x = left + 1 >> 1; k = 'm' + x; if (!used[k] && lead < (x > 1 ? 1000 : 700) && !(only === 'mates' && x < 2) && only !== 'tricks') line = mateLine(S, x); }
        else if (only === 'mates' || only === 'one' || plain(S, a.m) && only) line = null; else if (a.v > 180 && a.v < 1400 && b.v < 170 && a.v - b.v > 170 && !take && lead < 150) { k = 'win'; if (!used[k]) line = winLine(fen); }
        else if (a.v > -80 && a.v < 100 && b.v < -230 && !take) { k = 'save'; if (!used[k] && !plain(S, a.m)) line = saveLine(fen); }
        if (line) { used[k] = 1; add({ k, fen, line, g: id }); }
      }
      const m = E.think({ fen }, r() < .1 ? 2 : lv[S.s > 0 ? 0 : 1], r).m; last = S.b[C.to(m)] ? m : 0; C.make(S, m); keys.push(C.key(S));
    }
  }
  console.error(`партий ${games}, найдено ${JSON.stringify(got)}`);
}

/* ── Отбор ── */
const near = (a, b) => { let n = 0; for (let i = 0; i < 128; i++) if (a.b[i] !== b.b[i]) n++; return n; };
function pick(files) {
  const all = files.flatMap(f => fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l))), out = [], boards = [];
  for (const k of ['m3', 'm2', 'save', 'win', 'm1']) {
    const pool = all.filter(o => o.k === k).map(o => ({ ...o, S: C.load(o.fen), th: theme(o.fen, o.line, k) })), have = { w: 0, b: 0, th: {}, p: {}, plain: 0 }, mine = []; const games = new Set();
    while (mine.length < HOW[k] && pool.length) {
      let best = -1, bv = 1e9; pool.forEach((o, i) => { const c = o.S.s > 0 ? 'w' : 'b', p = Math.abs(o.S.b[C.sq(o.line[0].slice(0, 2))]), v = Math.max(0, have[c] - HOW[k] / 2 + .5) * 100 + (have.th[o.th] || 0) * 2 + (have.p[p] || 0) + (games.has(o.g) ? 8 : 0); if (v < bv) { bv = v; best = i; } });
      const o = pool.splice(best, 1)[0]; const easy = !+k[1] && (plain(o.S, C.byUci(o.S, o.line[0])) || o.line.length === 1 && o.th === 'превращение'); if (easy && (k === 'save' || ++have.plain > 14)) continue; if (boards.some(b => near(b, o.S) < 9)) continue; boards.push(o.S); games.add(o.g); have[o.S.s > 0 ? 'w' : 'b']++; have.th[o.th] = (have.th[o.th] || 0) + 1; const p = Math.abs(o.S.b[C.sq(o.line[0].slice(0, 2))]); have.p[p] = (have.p[p] || 0) + 1; mine.push({ k, r: rank(o.fen, o.line, k), fen: o.fen, line: o.line, th: o.th });
    }
    mine.sort((a, b) => a.r - b.r).forEach((o, i) => { out.push({ id: `${k}-${String(i + 1).padStart(3, '0')}`, ...o }); }); console.error(k, mine.length, 'белые', have.w, JSON.stringify(have.th), JSON.stringify(have.p));
  }
  const at = Object.keys(HOW); out.sort((a, b) => at.indexOf(a.k) - at.indexOf(b.k));
  console.log(`'use strict';
/* Задачи: позиции из партий компьютера с самим собой, решение у каждой одно. Файл собран программой tests/chess-gen.mjs — руками не править.
 * k — вид: m1, m2, m3 — мат в столько ходов, win — выигрыш фигуры, save — спасение; r — сложность; line — ход решающего, ответ, ход…; th — приём. */
const PUZZLES = [
${out.map(o => `  { id: '${o.id}', k: '${o.k}', r: ${o.r}, fen: '${o.fen}', line: ${JSON.stringify(o.line).replace(/"/g, "'").replace(/,/g, ', ')}, th: '${o.th}' }`).join(',\n')}
];
if (typeof module !== 'undefined') module.exports = { PUZZLES };`);
}
/** Что не так с задачей; '' — всё верно. d — глубина для выигрыша и спасения. */
export function wrong(z, d = 10) {
  const S = C.load(z.fen); if (!S) return 'позиция'; const n = +z.k[1]; if (n) { const l = mateLine(S, n); return !l ? 'мат не единственный' : l.join() !== z.line.join() ? 'линия другая' : ''; }
  const r = deep(z.fen, 2, d); if (r.d < d) return 'не досчитал'; const [a, b] = r.l; if (C.uci(a.m) !== z.line[0]) return 'лучше ' + C.uci(a.m); return z.k === 'win' ? a.v < 200 ? 'перевес ' + a.v : a.v - b.v < 200 ? 'второй ход близко' : b.v >= 150 ? 'и так выиграно' : '' : a.v < -50 ? 'не держится ' + a.v : b.v > -250 ? 'второй тоже держит' : '';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , cmd, ...a] = process.argv; if (cmd === 'mine') mine(+a[0], +a[1], a[2], a[3]); else if (cmd === 'pick') pick(a);
  else if (cmd === 'sift') { const i = +a[0], n = +a[1]; [...new Set(a.slice(2).flatMap(f => fs.readFileSync(f, 'utf8').trim().split('\n')))].forEach((l, j) => { if (j % n !== i) return; const o = JSON.parse(l), S = C.load(o.fen); if (!+o.k[1] && (o.k === 'save' && plain(S, C.byUci(S, o.line[0])) || [10, 11].some(d => { E.wipe(); return wrong(o, d); }))) return; console.log(l); }); }
  else if (cmd === 'check') { const { PUZZLES } = require('../apps/chess/js/puzzles.js'), i = +a[0] || 0, n = +a[1] || 1; let bad = 0, all = 0; PUZZLES.forEach((z, j) => { if (j % n !== i) return; all++; E.wipe(); const w = wrong(z); if (w) { bad++; console.log(z.id, w); } }); console.log(`проверено ${all}, плохих ${bad}`); process.exitCode = bad ? 1 : 0; }
}
