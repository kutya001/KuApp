'use strict';
/* Точки и коробочки: правила. Работает и на странице, и в фоновом потоке компьютера, поэтому всё — внутри одной функции.
 * Поле n×n коробочек. Линии по номерам: сначала лежачие (ряд r = 0…n, место q = 0…n−1 → r·n + q), потом стоячие (n(n+1) + r·(n+1) + q).
 * Партия: { n, T, e — проведённые линии, c — сторон у коробочки, own — чья (−1 — ничья), s — кто ходит, sc — счёт, m: [номера линий], over, win: 0 | 1 | −1 }. */
const makeDots = function () {
  const TB = {};
  function table(n) {
    if (TB[n]) return TB[n]; const H = n * (n + 1), E = 2 * H, eb = Array.from({ length: E }, () => []), be = [];
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) { const l = [r * n + q, H + r * (n + 1) + q + 1, (r + 1) * n + q, H + r * (n + 1) + q]; be.push(l); for (const e of l) eb[e].push(r * n + q); }
    return TB[n] = { n, H, E, eb, be };
  }
  /** Концы линии в точках: [ряд, столбец, ряд, столбец]. */
  const ends = (T, e) => { if (e < T.H) { const r = e / T.n | 0, q = e % T.n; return [r, q, r, q + 1]; } const k = e - T.H, r = k / (T.n + 1) | 0, q = k % (T.n + 1); return [r, q, r + 1, q]; };
  const game = (n, first = 0) => { const T = table(n); return { n, T, e: new Uint8Array(T.E), c: new Uint8Array(n * n), own: new Int8Array(n * n).fill(-1), s: first, sc: [0, 0], m: [], over: false, win: -1 }; };
  /** Провести линию: список замкнутых коробочек или null, если нельзя. */
  function play(g, e) {
    if (g.over || !Number.isInteger(e) || e < 0 || e >= g.T.E || g.e[e]) return null; g.e[e] = 1; g.m.push(e); const got = g.T.eb[e].filter(b => ++g.c[b] === 4); for (const b of got) { g.own[b] = g.s; g.sc[g.s]++; }
    if (g.m.length === g.T.E) { g.over = true; g.win = g.sc[0] === g.sc[1] ? -1 : g.sc[0] > g.sc[1] ? 0 : 1; } else if (!got.length) g.s = 1 - g.s; return got;
  }
  /** Сдаётся тот, чей ход; запись — −1. */
  const resign = g => { g.m.push(-1); g.over = true; g.gave = true; g.win = 1 - g.s; };
  function replay(n, first, list) { if (![4, 5, 6].includes(n) || first !== 0 && first !== 1 || !Array.isArray(list)) return null; const g = game(n, first); for (const e of list) { if (e === -1) { if (g.over) return null; resign(g); } else if (!play(g, e)) return null; } return g; }
  /* Запись партии: по два знака на линию, «--» — сдача. */
  const pack = m => m.map(e => e < 0 ? '--' : e.toString(36).padStart(2, '0')).join('');
  const unpack = s => { if (typeof s !== 'string' || s.length > 400 || s.length % 2) return null; const l = []; for (let i = 0; i < s.length; i += 2) { const q = s.slice(i, i + 2); if (q === '--') l.push(-1); else if (/^[0-9a-z]{2}$/.test(q)) l.push(parseInt(q, 36)); else return null; } return l; };
  return { table, ends, game, play, resign, replay, pack, unpack };
};
const Dots = makeDots();
