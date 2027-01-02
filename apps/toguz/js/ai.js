'use strict';
/* Компьютер в тогуз коргооле: перебор с отсечением, углублением и таблицей позиций. В игре считает в фоновом потоке, экран не замирает.
 * think(позиция, уровень, случайность, мс) → { m — ход, val — оценка в коргоолах, depth, nodes }. */
const makeToguzAI = function (T) {
  const LV = { easy: { d: 1, noise: 9, slip: .3, ms: 100 }, mid: { d: 2, noise: 3, slip: .05, ms: 200 }, hard: { d: 5, noise: .8, slip: 0, ms: 500 }, master: { d: 40, noise: 0, slip: 0, ms: 1300 } };
  const WIN = 100000, SIZE = 1 << 17, K1 = new Int32Array(SIZE), TV = new Int32Array(SIZE), TM = new Int32Array(SIZE);      // TM: глубина | вид оценки | ход + 1
  let nodes = 0, until = 0, stop = false, half = 81, N = 18, n = 9, k2 = 0;
  function hash(a) { let h = 17, q = 91; for (let i = 0; i <= N + 4; i++) { h = Math.imul(h ^ a[i] + 3, 0x01000193) ^ h >>> 15; q = Math.imul(q + a[i], 0x5bd1e995) ^ q >>> 13; } k2 = q || 1; return h & SIZE - 1; }
  /** Оценка для того, чей ход: казан — главное, туз тем дороже, чем больше ещё на доске, свои коргоолы на доске — запас. Один коргоол — 100. */
  function rate(a) {
    const s = a[N + 4], left = 2 * half - a[N] - a[N + 1]; let v = (a[N] - a[N + 1]) * 100, me = 0, foe = 0; for (let i = 0; i < n; i++) { me += a[i]; foe += a[n + i]; } v += (me - foe) * 12;
    const t = 250 + left * 9; if (a[N + 2] >= 0) v += t + (a[N + 2] - n < n - 3 ? 60 : 0); if (a[N + 3] >= 0) v -= t + (a[N + 3] < n - 3 ? 60 : 0); return s ? -v : v;
  }
  function seek(a, d, al, be, ply) {
    if ((++nodes & 255) === 0 && Date.now() > until) stop = true; if (stop) return 0; const s = a[N + 4], mine = a[N + s], his = a[N + 1 - s];
    if (mine > half) return WIN - ply; if (his > half) return ply - WIN; if (mine === half && his === half) return 0;
    let any = false; for (let i = s * n, e = i + n; i < e; i++) if (a[i]) { any = true; break; }
    if (!any) { const v = mine - his - T.side(a, 1 - s); return v > 0 ? WIN - ply : v < 0 ? ply - WIN : 0; }
    if (d <= 0 || ply > 50) return rate(a); const h = hash(a), key = k2; let tm = -1; if (K1[h] === key) { const q = TM[h], v = TV[h], k = q >> 5 & 3; tm = (q & 31) - 1; if (q >> 7 >= d && Math.abs(v) < WIN - 100 && (k === 1 || k === 2 && v >= be || k === 3 && v <= al)) return v; }
    // сначала ходы, которые больше приносят
    const l = [], sc = [], kid = []; for (let m = 0; m < n; m++) if (a[s * n + m]) { const b = a.slice(), got = T.step(b, m); l.push(m); kid.push(b); sc.push(m === tm ? 1e6 : (b[N + s] - mine) * 10 - (b[N + 1 - s] - his) * 10 + got * 5 + m * .1); }
    let best = -1e9, bm = 0; const a0 = al;
    for (let c = 0; c < l.length; c++) {
      let j = 0; for (let i = 1; i < l.length; i++) if (sc[i] > sc[j]) j = i; sc[j] = -1e9; let v; if (c) { v = -seek(kid[j], d - 1, -al - 1, -al, ply + 1); if (v > al && v < be) v = -seek(kid[j], d - 1, -be, -al, ply + 1); } else v = -seek(kid[j], d - 1, -be, -al, ply + 1);
      if (stop) return 0; if (v > best) { best = v; bm = l[j]; } if (v > al) al = v; if (al >= be) break;
    }
    K1[h] = key; TV[h] = best; TM[h] = d << 7 | (best <= a0 ? 3 : best >= be ? 2 : 1) << 5 | bm + 1; return best;
  }
  function think(pos, lvl, rnd, ms) {
    const L = LV[lvl] || LV.mid, R = rnd || Math.random, a = Int16Array.from(pos), all = T.legal(a); if (!all.length) return null; n = T.size(a); N = 2 * n; half = T.total(a) / 2; if (all.length === 1) return { m: all[0], val: 0, depth: 0, nodes: 0 };
    if (R() < L.slip) return { m: all[R() * all.length | 0], val: 0, depth: 0, nodes: 0 }; const from = Date.now(), lim = ms || L.ms; until = from + lim; nodes = 0; stop = false; TM.fill(0); K1.fill(0);
    const noise = all.map(() => (R() - .5) * 200 * L.noise); let order = all.map(m => ({ m, v: 0 })), depth = 0;
    for (let d = 1; d <= L.d; d++) {
      const out = []; let al = -1e9;
      for (const o of order) { const b = T.after(a, o.m); let v; if (L.noise || !out.length) v = -seek(b, d - 1, -1e9, 1e9, 1); else { v = -seek(b, d - 1, -al - 1, -al, 1); if (v > al) v = -seek(b, d - 1, -1e9, -al, 1); } if (stop) break; out.push({ m: o.m, v }); if (v > al) al = v; }
      if (stop) { if (!L.noise && out.length) { out.sort((x, y) => y.v - x.v); order = [...out, ...order.filter(o => !out.some(q => q.m === o.m))]; } break; }
      order = out.sort((x, y) => y.v - x.v); depth = d; if (Math.abs(order[0].v) > WIN - 100 || Date.now() - from > lim * .5) break;
    }
    if (L.noise && Math.abs(order[0].v) < WIN - 100) order.sort((x, y) => y.v + noise[all.indexOf(y.m)] - x.v - noise[all.indexOf(x.m)]); return { m: order[0].m, val: order[0].v / 100, depth, nodes };
  }
  return { think, rate, LV };
};
if (typeof module !== 'undefined') module.exports = { makeToguzAI };
