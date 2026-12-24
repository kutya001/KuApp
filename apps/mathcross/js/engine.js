'use strict';
const $ = id => document.getElementById(id);

/* ═══ Логика (без DOM) — проверяется в tests/games.test.mjs ═══
 * Числа стоят в клетках с чётными x и y, знаки — между ними. Пример — 5 клеток подряд: a знак b = c.
 * Кроссворд полностью определяется сложностью и зерном: правка этого блока изменит начатые партии,
 * поэтому тогда поднимайте GEN — старые сохранения будут отброшены. */
const GEN = 1;
const DIFFS = [
  { name: 'Лёгкий', w: 9, h: 9, eqs: 7, max: 20, ops: '+−', blank: .42, per: 2 },
  { name: 'Средний', w: 9, h: 11, eqs: 11, max: 50, ops: '+−×', blank: .5, per: 2 },
  { name: 'Сложный', w: 11, h: 11, eqs: 15, max: 100, ops: '+−×÷', blank: .58, per: 2 },
  { name: 'Эксперт', w: 11, h: 13, eqs: 20, max: 150, ops: '+−×÷', blank: .68, per: 3 },
];
function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0; }
function mkRnd(a) { return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const holds = (a, o, b, c) => o === '+' ? a + b === c : o === '−' ? a - b === c : o === '×' ? a * b === c : b !== 0 && b * c === a;
/** Дополнить пример: v — [a, b, c], неизвестные null. → [a, b, c] или null */
function complete(v, o, max, R) {
  for (let t = 0; t < 24; t++) {
    const q = v.slice(), un = [0, 1, 2].filter(i => q[i] === null);
    const mul = o === '×' ? [0, 1] : o === '÷' ? [1, 2] : [];
    while (un.length > 1) { const i = un.splice(Math.floor(R() * un.length), 1)[0]; q[i] = mul.includes(i) ? 2 + Math.floor(R() * 11) : mul.length ? (2 + Math.floor(R() * 11)) * (2 + Math.floor(R() * 11)) : 1 + Math.floor(R() * max); }
    if (un.length) {
      const i = un[0], [a, b, c] = q;
      q[i] = o === '+' ? (i === 2 ? a + b : i === 0 ? c - b : c - a) : o === '−' ? (i === 2 ? a - b : i === 0 ? c + b : a - c)
        : o === '×' ? (i === 2 ? a * b : i === 0 ? c / b : c / a) : (i === 0 ? b * c : i === 1 ? a / c : a / b);
    }
    if (q.every(n => Number.isInteger(n) && n >= 1 && n <= max) && mul.every(i => q[i] >= 2 && q[i] <= 25) && holds(q[0], o, q[1], q[2])) return q;
  }
  return null;
}
/** Поиск решений: fill — известные числа, pool — свободные. Возвращает до limit решений; cap — превышен предел перебора. */
function solve(P, limit, budget) {
  const val = P.sol.map((v, i) => P.blank[i] ? null : v), pool = new Map(), out = [];
  P.cells.forEach(i => { if (P.blank[i]) pool.set(P.sol[i], (pool.get(P.sol[i]) || 0) + 1); });
  const keys = [...pool.keys()], at = {};
  P.eqs.forEach(e => [0, 2, 4].forEach(k => (at[e.c[k]] = at[e.c[k]] || []).push(e)));
  const three = e => [val[e.c[0]], val[e.c[2]], val[e.c[4]]];
  const okEq = e => {                                           // 0 неизвестных — сходится; 1 — нужное число есть в запасе
    const v = three(e), n = v.filter(x => x === null).length;
    if (!n) return holds(v[0], e.o, v[1], v[2]);
    if (n > 1) return true;
    return keys.some(k => { if (!pool.get(k)) return false; const q = v.map(x => x === null ? k : x); return holds(q[0], e.o, q[1], q[2]); });
  };
  let cap = false;
  (function rec() {
    if (out.length >= limit || cap) return;
    if (--budget < 0) { cap = true; return; }
    let best = null, bn = 9;
    for (const e of P.eqs) { const n = three(e).filter(x => x === null).length; if (n && n < bn) { bn = n; best = e; if (n === 1) break; } }
    if (!best) { out.push(val.slice()); return; }
    const i = [0, 2, 4].map(k => best.c[k]).filter(k => val[k] === null).sort((a, b) => at[b].length - at[a].length)[0];
    for (const k of keys) {
      if (!pool.get(k)) continue;
      val[i] = k; pool.set(k, pool.get(k) - 1);
      if (at[i].every(okEq)) rec();
      pool.set(k, pool.get(k) + 1); val[i] = null;
      if (out.length >= limit || cap) return;
    }
  })();
  return { out, cap };
}
/** Построить кроссворд. → { W, H, cells, ops: {клетка: знак}, eqs: [{c: 5 клеток, o}], sol, blank } */
function generate(diff, seed) {
  const D = DIFFS[diff], R = mkRnd(seed), W = D.w, H = D.h;
  let best = null;
  for (let att = 0; att < 12 && !(best && best.eqs.length >= D.eqs); att++) {
    const num = new Map(), ops = {}, eqs = [], used = new Map(), count = {};
    const add = (x, y, d, need) => {
      const c = [0, 1, 2, 3, 4].map(k => (y + (d ? k : 0)) * W + x + (d ? 0 : k));
      if (x < 0 || y < 0 || (d ? y : x) + 5 > (d ? H : W)) return false;
      if (ops[c[1]] || ops[c[3]]) return false;
      const nums = [c[0], c[2], c[4]];
      if (nums.some(i => used.get(i) && used.get(i)[d])) return false;
      const v = nums.map(i => num.has(i) ? num.get(i) : null);
      if (v.filter(n => n !== null).length < need) return false;
      const order = [...D.ops].sort((a, b) => (count[a] || 0) + R() * 2 - (count[b] || 0) - R() * 2);
      for (const o of order) {
        const q = complete(v, o, D.max, R); if (!q) continue;
        nums.forEach((i, k) => { num.set(i, q[k]); const u = used.get(i) || [false, false]; u[d] = true; used.set(i, u); });
        ops[c[1]] = o; ops[c[3]] = '='; eqs.push({ c, o }); count[o] = (count[o] || 0) + 1; return true;
      }
      return false;
    };
    add(2 * Math.floor(R() * ((W - 5) / 2 + 1)), 2 * Math.floor(R() * ((H + 1) / 2)), 0, 0);
    for (let t = 0; t < 900 && eqs.length < D.eqs; t++) {
      const ks = [...num.keys()], i = ks[Math.floor(R() * ks.length)], u = used.get(i), d = u[0] ? 1 : 0;
      if (u[d]) continue;
      const k = 2 * Math.floor(R() * 3), x = i % W - (d ? 0 : k), y = Math.floor(i / W) - (d ? k : 0);
      add(x, y, d, t % 3 ? 2 : 1);                              // чаще — примеры, замыкающие петлю
    }
    if (!best || eqs.length > best.eqs.length) best = { num, ops, eqs };
  }
  // обрезать пустые края
  const all = [...best.num.keys()], xs = all.map(i => i % W), ys = all.map(i => Math.floor(i / W));
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1, mv = i => (Math.floor(i / W) - y0) * w + i % W - x0;
  const P = { W: w, H: h, cells: all.map(mv).sort((a, b) => a - b), ops: {}, eqs: best.eqs.map(e => ({ c: e.c.map(mv), o: e.o })), sol: Array(w * h).fill(null), blank: Array(w * h).fill(false) };
  best.num.forEach((v, i) => { P.sol[mv(i)] = v; });
  for (const i in best.ops) P.ops[mv(+i)] = best.ops[i];
  // убрать числа
  const sh = P.cells.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
  let left = Math.round(sh.length * D.blank);
  const nb = e => [0, 2, 4].filter(k => P.blank[e.c[k]]).length;
  for (const i of sh) {
    if (!left) break;
    if (P.eqs.some(e => e.c.includes(i) && nb(e) >= D.per)) continue;
    P.blank[i] = true; left--;
  }
  // решение должно быть единственным: открываем клетки, в которых решения расходятся
  for (;;) {
    const r = solve(P, 2, 4000);
    if (!r.cap && r.out.length === 1) break;
    const alt = r.out.find(s => P.cells.some(i => s[i] !== P.sol[i])), diffs = P.cells.filter(i => P.blank[i] && (!alt || alt[i] !== P.sol[i]));
    P.blank[diffs[Math.floor(R() * diffs.length)]] = false;
  }
  return P;
}
/* ═══ Конец логики ═══ */
