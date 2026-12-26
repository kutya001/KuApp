'use strict';
/* Компьютер в шашках: перебор с отсечением, углублением и таблицей позиций; считает в фоновом потоке, экран не замирает.
 * think({ b, s, seen, calm }, уровень) → { c — запись хода, depth, nodes, val }. Обязательные взятия всегда досчитываются до тихой позиции. */
const makeCheckersAI = function (C) {
  const LV = { easy: { d: 1, noise: 90, slip: .25, ms: 100 }, mid: { d: 4, noise: 24, slip: .04, ms: 250 }, hard: { d: 8, noise: 5, slip: 0, ms: 600 }, master: { d: 40, noise: 0, slip: 0, ms: 1600 } };
  const WIN = 30000, SIZE = 1 << 18, Z = [], K1 = new Int32Array(SIZE), TV = new Int32Array(SIZE), TM = new Int32Array(SIZE);      // TM: глубина | вид оценки | ход
  let q = 987654321; const r32 = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return q; }; for (let i = 0; i < 32 * 5 + 1; i++) Z.push([r32(), r32()]); const S = Z[160];
  let h1 = 0, h2 = 0, nodes = 0, until = 0, stop = false, hist = null, path = [], killer = [];
  const flip = (i, v) => { const z = Z[i * 5 + v + 2]; h1 ^= z[0]; h2 ^= z[1]; };
  function go(b, m) { const v = b[m.f]; flip(m.f, v); for (const i of m.c) flip(i, b[i]); C.make(b, m); flip(m.t, b[m.t]); h1 ^= S[0]; h2 ^= S[1]; }
  function back(b, m) { flip(m.t, b[m.t]); C.undo(b, m); flip(m.f, b[m.f]); for (const i of m.c) flip(i, b[i]); h1 ^= S[0]; h2 ^= S[1]; }

  /* Оценка для белых: шашка — 100, дамка — 290; дальше — продвижение, центр, дамочный ряд, подпёртые шашки, большая дорога. */
  const ADV = [0, 34, 20, 12, 8, 5, 2, 0], CEN = new Int8Array(32), ROAD = [28, 24, 21, 17, 14, 10, 7, 3];
  for (let i = 0; i < 32; i++) { const r = C.row(i), c = C.col(i); CEN[i] = c > 1 && c < 6 && r > 1 && r < 6 ? 6 : c === 0 || c === 7 ? -3 : 0; }
  function rate(b) {
    let v = 0, wm = 0, bm = 0, wk = 0, bk = 0;
    for (let i = 0; i < 32; i++) {
      const p = b[i]; if (!p) continue;
      if (p === 1) { wm++; v += ADV[i >> 2] + CEN[i]; if (i > 27) v += 5; const l = C.RAY[i * 4 + 2], r = C.RAY[i * 4 + 3]; if (l.length && b[l[0]] === 1) v += 3; if (r.length && b[r[0]] === 1) v += 3; }
      else if (p === -1) { bm++; v -= ADV[7 - (i >> 2)] + CEN[i]; if (i < 4) v -= 5; const l = C.RAY[i * 4], r = C.RAY[i * 4 + 1]; if (l.length && b[l[0]] === -1) v -= 3; if (r.length && b[r[0]] === -1) v -= 3; }
      else if (p === 2) { wk++; v += CEN[i]; } else { bk++; v -= CEN[i]; }
    }
    const w = wm * 100 + wk * 290, d = bm * 100 + bk * 290; v += w - d;
    if (w !== d) v += (w > d ? 1 : -1) * Math.round(Math.abs(w - d) * 60 / (w + d));                          // при перевесе выгодно меняться
    if (wk === 1 && !wm && bk) { if (ROAD.some(i => b[i] === 2)) v += 120; } else if (bk === 1 && !bm && wk) { if (ROAD.some(i => b[i] === -2)) v -= 120; }
    return v;
  }
  function seek(b, s, d, al, be, ply, calm) {
    if ((++nodes & 511) === 0 && Date.now() > until) stop = true; if (stop) return 0;
    if (ply) { if (calm >= 30) return 0; for (let i = path.length - 2; i >= 0 && i >= path.length - calm - 1; i -= 2) if (path[i] === h1) return 0; if (hist.has(h1)) return 0; }
    const t = h1 & SIZE - 1; let best = 0, tm = -1;
    if (K1[t] === h2 && TM[t]) { const m = TM[t]; tm = m & 255; const v = TV[t], k = m >> 8 & 3; if (ply && (m >> 10) >= d && Math.abs(v) < WIN - 200 && (k === 1 || k === 2 && v >= be || k === 3 && v <= al)) return v; }
    let l = C.captures(b, s); const force = l.length > 0;
    if (!force) { if (d <= 0) { if (ply > 60 || !C.quiet(b, s).length) return ply > 60 ? s * rate(b) : ply - WIN; return s * rate(b); } l = C.quiet(b, s); } else { l = C.distinct(l); if (ply > 70) return s * rate(b); }
    if (!l.length) return ply - WIN; if (l.length === 1 && d > 0 && ply < 40 && force) d++;                     // вынужденный размен не съедает глубину
    const k = killer[ply] || 0, sc = l.map((m, i) => i === tm ? 1e6 : (m.f << 5 | m.t) === k ? 5e5 : m.c.length * 100 + (m.k ? 300 : 0) + CEN[m.t] - CEN[m.f] + (i === 0 ? .5 : 0)), a0 = al; best = -1e9; let bi = 0;
    path.push(h1);
    for (let n = 0; n < l.length; n++) {
      let j = 0; for (let i = 1; i < l.length; i++) if (sc[i] > sc[j]) j = i; const m = l[j]; sc[j] = -1e9;
      const c = m.c.length || Math.abs(b[m.f]) === 1 ? 0 : calm + 1; go(b, m); let v;
      if (n) { const cut = d > 3 && n > 3 && !force && !m.k ? 1 : 0; v = -seek(b, -s, d - 1 - cut, -al - 1, -al, ply + 1, c); if (v > al && (cut || v < be)) v = -seek(b, -s, d - 1, -be, -al, ply + 1, c); } else v = -seek(b, -s, d - 1, -be, -al, ply + 1, c);
      back(b, m); if (stop) { path.pop(); return 0; } if (v > best) { best = v; bi = j; } if (v > al) al = v; if (al >= be) { if (!force) killer[ply] = m.f << 5 | m.t; break; }
    }
    path.pop(); K1[t] = h2; TV[t] = best; TM[t] = Math.min(255, Math.max(0, d)) << 10 | (best <= a0 ? 3 : best >= be ? 2 : 1) << 8 | bi & 255; return best;
  }
  const hashOf = (b, s) => { h1 = h2 = 0; for (let i = 0; i < 32; i++) if (b[i]) flip(i, b[i]); if (s < 0) { h1 ^= S[0]; h2 ^= S[1]; } return h1; };
  function think(p, lvl, rnd, ms) {
    const L = LV[lvl] || LV.mid, R = rnd || Math.random, b = Int8Array.from(p.b), s = p.s, all = C.distinct(C.moves(b, s)); if (!all.length) return null; if (all.length === 1) return { c: C.code(all[0]), depth: 0, nodes: 0, val: 0 };
    if (R() < L.slip) return { c: C.code(all[R() * all.length | 0]), depth: 0, nodes: 0, val: 0 };
    hist = new Set((p.old || []).map(([q, t]) => hashOf(q, t))); hashOf(b, s); TM.fill(0); killer = []; path = []; nodes = 0; stop = false; const from = Date.now(); until = from + (ms || L.ms);
    let order = all.map(m => ({ m, v: 0 })), depth = 0; const noise = all.map(() => (R() - .5) * 2 * L.noise);
    for (let d = 1; d <= L.d; d++) {
      const out = []; let al = -1e9; path = [h1];
      for (const o of order) { const m = o.m, c = m.c.length || Math.abs(b[m.f]) === 1 ? 0 : p.calm + 1; go(b, m); let v; if (L.noise || !out.length) v = -seek(b, -s, d - 1, -1e9, 1e9, 1, c); else { v = -seek(b, -s, d - 1, -al - 1, -al, 1, c); if (v > al) v = -seek(b, -s, d - 1, -1e9, -al, 1, c); } back(b, m); if (stop) break; out.push({ m, v }); if (v > al) al = v; }
      if (stop && out.length < order.length) { if (out.length > 1 && !L.noise) { out.sort((x, y) => y.v - x.v); order = [...out, ...order.filter(o => !out.some(q => q.m === o.m))]; } break; }
      order = out.sort((x, y) => y.v - x.v); depth = d; if (Math.abs(order[0].v) > WIN - 200 || Date.now() - from > (ms || L.ms) * .55) break;
    }
    if (L.noise && Math.abs(order[0].v) < WIN - 200) order.sort((x, y) => y.v + noise[all.indexOf(y.m)] - x.v - noise[all.indexOf(x.m)]);
    return { c: C.code(order[0].m), depth, nodes, val: order[0].v };
  }
  return { think, rate, LV };
};
