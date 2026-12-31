'use strict';
/* Компьютер в шахматах: перебор с отсечением и углублением, таблица позиций, тихий поиск взятий. Работает в фоновом потоке, экран не замирает.
 * think({ fen, old, ms — не дольше }, уровень 1…8) → { m — ход, v — оценка для ходящего в сотых пешки, d — глубина }
 * look({ fen, old }, { ms, n, d }) → { d, l: [{ m, v, pv }] } — n лучших ходов точно, для подсказки, тренера и разбора.
 * Оценка мата: MATE − полуходы. Уровни ниже пятого ошибаются по-человечески: смотрят недалеко, не всегда видят угрозу, выбирают из похожих ходов. */
const makeEngine = function (C) {
  const MATE = 30000, { P, N, B, R, Q, K } = C, VAL = [0, 100, 325, 335, 500, 975, 0], EVAL = [0, 126, 300, 325, 540, 980, 0], PH = [0, 0, 1, 1, 2, 4, 0];
  /* d — глубина, ms — время, near — в пределах скольки сотых ход ещё годится, blind — как часто не проверяет ответ соперника, wild — как часто ходит наугад. */
  const LEVELS = [null, { d: 1, ms: 200, near: 170, blind: .55, wild: .16 }, { d: 1, ms: 200, near: 110, blind: .32, wild: .07 }, { d: 2, ms: 300, near: 80, blind: .16, wild: .02 }, { d: 3, ms: 400, near: 50, blind: .06, wild: 0 }, { d: 4, ms: 600, near: 28, blind: 0, wild: 0 }, { d: 6, ms: 900, near: 12, blind: 0, wild: 0 }, { d: 9, ms: 1500, near: 0, blind: 0, wild: 0 }, { d: 60, ms: 3200, near: 0, blind: 0, wild: 0 }];
  /* Где фигуре хорошо: ряды от восьмого к первому глазами белых, вертикали a…d, правая половина — зеркало. Первая таблица — пока фигур много, вторая — под конец. */
  const H = {
    [P]: ['0 0 0 0 50 60 70 80 12 22 32 42 4 8 14 28 0 2 8 22 4 -2 -6 2 6 10 8 -18 0 0 0 0', '0 0 0 0 130 125 115 105 75 70 60 52 38 32 24 18 20 16 10 8 10 10 6 8 12 10 10 10 0 0 0 0'],
    [N]: ['-60 -30 -20 -15 -30 -12 14 10 -10 14 26 34 -4 10 24 32 -8 6 18 24 -18 4 14 16 -28 -16 0 6 -52 -20 -22 -14', '-50 -34 -18 -14 -28 -12 0 4 -14 0 14 18 -8 6 18 24 -8 6 16 22 -16 -2 8 14 -30 -16 -6 0 -46 -32 -18 -12'],
    [B]: ['-20 -10 -12 -12 -12 4 0 0 -4 10 14 12 -2 8 14 24 0 10 12 22 4 14 14 10 6 18 10 4 -18 -6 -12 -8', '-14 -10 -8 -6 -8 -2 2 2 -2 2 6 6 0 6 10 12 -2 4 10 12 -6 0 6 8 -10 -8 0 2 -16 -8 -10 -4'],
    [R]: ['10 12 14 18 16 20 26 30 -2 8 10 12 -8 0 4 8 -14 -6 -2 2 -16 -6 0 2 -18 -8 0 4 -6 -2 8 16', '10 10 12 12 10 12 12 10 6 6 6 6 4 4 6 4 2 2 2 2 -2 0 0 0 -4 -4 0 2 -4 0 2 2'],
    [Q]: ['-14 0 8 12 -14 -26 0 4 -6 -4 6 12 -10 -8 0 4 -6 -4 0 0 -6 4 2 2 -14 -2 8 6 -10 -14 -6 6', '-8 10 14 20 -10 14 22 30 -8 8 18 30 0 16 22 34 -6 14 18 28 -12 -4 10 12 -18 -18 -10 -6 -24 -22 -18 -12'],
    [K]: ['-40 -30 -40 -50 -30 -30 -40 -50 -30 -35 -45 -55 -30 -40 -50 -60 -25 -30 -45 -55 -12 -18 -28 -36 8 6 -14 -26 20 34 12 -6', '-50 -28 -18 -12 -18 8 14 14 0 20 24 22 -6 18 26 30 -14 6 20 28 -18 0 12 20 -26 -8 4 12 -48 -30 -20 -18']
  };
  const MG = [], EG = []; for (let v = 1; v < 7; v++) { MG[v] = new Int16Array(128); EG[v] = new Int16Array(128); const a = H[v][0].split(' '), b = H[v][1].split(' '); for (let r = 0; r < 8; r++) for (let x = 0; x < 8; x++) { const i = (7 - r) * 4 + Math.min(x, 7 - x), k = r * 16 + x; MG[v][k] = VAL[v] + +a[i]; EG[v][k] = EVAL[v] + +b[i]; } }
  /* На рокировку в длинную сторону король идёт реже: b1 хуже g1. */ MG[K][1] = 22; MG[K][2] = 14; MG[K][3] = -8; MG[K][5] = -4;
  const SIZE = 1 << 19, K2 = new Int32Array(SIZE), TV = new Int16Array(SIZE), TM = new Int32Array(SIZE), TD = new Int16Array(SIZE);     // TD: глубина * 4 + вид оценки
  const hist = new Int32Array(13 * 128), kill = new Int32Array(256), pw = new Int8Array(10), pb = new Int8Array(10), lw = new Int8Array(10), lb = new Int8Array(10), PASSED = [0, 6, 10, 18, 34, 60, 95, 0];
  let S = null, nodes = 0, until = 0, stop = false, path = [], ban = null, old = null;

  /** Оценка для ходящего: материал и места, пешки, пара слонов, ладьи на открытых линиях, подвижность, укрытие короля. */
  function rate() {
    const b = S.b; let mg = 0, eg = 0, ph = 0, wb = 0, bb = 0, mat = 0; pw.fill(0); pb.fill(0); lw.fill(9); lb.fill(-1);      // lw — самая отсталая белая пешка вертикали, lb — чёрная
    for (let i = 0; i < 120; i++) { if (i & 8) { i += 7; continue; } const v = b[i]; if (v === P) { const x = (i & 7) + 1, r = i >> 4; pw[x]++; if (r < lw[x]) lw[x] = r; } else if (v === -P) { const x = (i & 7) + 1, r = i >> 4; pb[x]++; if (r > lb[x]) lb[x] = r; } }
    for (let i = 0; i < 120; i++) {
      if (i & 8) { i += 7; continue; } const v = b[i]; if (!v) continue; const s = v > 0 ? 1 : -1, p = v * s, k = s > 0 ? i : i ^ 112, x = (i & 7) + 1, r = k >> 4; let m = MG[p][k], e = EG[p][k]; ph += PH[p]; mat += s * VAL[p];
      if (p === P) {
        const my = s > 0 ? pw : pb; if (my[x] > 1) { m -= 7; e -= 14; } if (!my[x - 1] && !my[x + 1]) { m -= 12; e -= 14; }
        const y = i >> 4, free = s > 0 ? lb[x] <= y && lb[x - 1] <= y && lb[x + 1] <= y : (lw[x] >= y || lw[x] === 9) && lw[x - 1] >= y && lw[x + 1] >= y;
        if (free) { const f = i + 16 * s, ok = S.k[s > 0 ? 0 : 1], no = S.k[s > 0 ? 1 : 0]; m += PASSED[r] >> 1; e += PASSED[r] + (b[f] ? 0 : PASSED[r] >> 2) + (dist(no, f) * 5 - dist(ok, f) * 3) * (r > 2 ? 1 : 0); if (b[i - 17 * s] === s && !(i - 17 * s & 0x88) || b[i - 15 * s] === s && !(i - 15 * s & 0x88)) { m += 8; e += 14; } }
      } else if (p === N) { if (r > 2 && r < 6 && (b[i - 17 * s] === s && !(i - 17 * s & 0x88) || b[i - 15 * s] === s && !(i - 15 * s & 0x88))) { m += 14; e += 8; } }
      else if (p === K) {
        if (r < 2) { const y = i + 16 * s; for (let d = -1; d < 2; d++) { const a = y + d; if (a & 0x88) continue; if (b[a] === s) m += 11; else if (!(a + 16 * s & 0x88) && b[a + 16 * s] === s) m += 5; else if (!(s > 0 ? pw : pb)[(a & 7) + 1]) m -= 14; } }
      } else {
        if (p === B) { if (s > 0) wb++; else bb++; } else if (p === R) { if (!(s > 0 ? pw : pb)[x]) { const o = !(s > 0 ? pb : pw)[x]; m += o ? 26 : 13; e += o ? 14 : 9; } if (r === 6) { m += 12; e += 20; } }
        const D = C.DIR[p]; let n = 0, hit = 0; const ek = S.k[s > 0 ? 1 : 0]; for (let d = 0; d < D.length; d++) { let j = i + D[d]; while (!(j & 0x88)) { n++; if (dist(j, ek) < 2) hit++; if (b[j]) break; j += D[d]; } } if (p === B) { m += n * 4 - 20; e += n * 5 - 25; } else if (p === R) { m += n * 2 - 14; e += n * 4 - 26; } else { m += n - 13; e += n * 2 - 26; } if (hit) m += hit * (p === Q ? 7 : 5);
      }
      mg += s * m; eg += s * e;
    }
    if (wb > 1) { mg += 26; eg += 44; } if (bb > 1) { mg -= 26; eg -= 44; } if (ph > 24) ph = 24;
    /* Под конец с большим перевесом — оттеснять короля к краю и подводить своего: иначе мат ладьёй не найти. */
    if (ph < 9 && Math.abs(mat) > 350) { const s = mat > 0 ? 1 : -1, a = S.k[s > 0 ? 1 : 0], x = a & 7, y = a >> 4; eg += s * ((Math.max(3 - x, x - 4) + Math.max(3 - y, y - 4)) * 16 + (14 - Math.abs((S.k[0] & 7) - (S.k[1] & 7)) - Math.abs((S.k[0] >> 4) - (S.k[1] >> 4))) * 6); }
    let v = (mg * ph + eg * (24 - ph)) / 24; if (mat > 0 ? !can(1) : mat < 0 && !can(-1)) v /= 12; if (S.h > 60) v = v * (110 - S.h) / 50; return (S.s > 0 ? v : -v) + 9 | 0;
  }
  const dist = (a, b) => { const x = (a & 7) - (b & 7), y = (a >> 4) - (b >> 4), p = x < 0 ? -x : x, q = y < 0 ? -y : y; return p > q ? p : q; };
  /** Может ли сторона вообще выиграть: без пешек одной лёгкой фигуры или двух коней мало. */
  function can(s) { if ((s > 0 ? pw : pb).some(Boolean)) return true; let n = 0, b = 0; for (let i = 0; i < 120; i++) { if (i & 8) { i += 7; continue; } const v = S.b[i] * s; if (v === R || v === Q) return true; if (v === N) n++; else if (v === B) b++; } return b > 1 || b && n || n > 2; }

  const score = (m, tt, ply) => { if (m === tt) return 1 << 28; const x = Math.abs(S.b[m >> 7 & 127]), v = Math.abs(S.b[m & 127]), pr = m >> 14 & 7; if (x) return (1 << 24) + x * 4096 - v * 16 + pr; if (pr === Q) return (1 << 24) + 8000; if (m >> 17 === 1) return (1 << 24) + 4096; if (m === kill[ply * 2]) return (1 << 22) + 1; if (m === kill[ply * 2 + 1]) return 1 << 22; return hist[(S.b[m & 127] + 6) * 128 + (m >> 7 & 127)]; };
  const pick = (l, w, n) => { let j = n; for (let i = n + 1; i < l.length; i++) if (w[i] > w[j]) j = i; if (j !== n) { let t = l[n]; l[n] = l[j]; l[j] = t; t = w[n]; w[n] = w[j]; w[j] = t; } return l[n]; };
  const left = () => C.attacked(S, S.k[S.s > 0 ? 1 : 0], S.s);                                               // только что ходивший оставил короля под боем
  /** Выгодность размена на клетке: кто кого съест, если бить младшими. */
  function swap(m) { const t = m >> 7 & 127, b = S.b, g = [Math.abs(b[t]) ? VAL[Math.abs(b[t])] : m >> 17 === 1 ? 100 : 0], was = []; let f = m & 127, s = S.s, d = 0, v = VAL[Math.abs(b[f])] || 2000; do { was.push(f, b[f]); b[f] = 0; s = -s; f = least(t, s); if (f < 0) break; d++; g[d] = v - g[d - 1]; v = VAL[Math.abs(b[f])] || 2000; } while (d < 30); while (d) { g[d - 1] = -Math.max(-g[d - 1], g[d]); d--; } for (let i = was.length - 2; i >= 0; i -= 2) b[was[i]] = was[i + 1]; return g[0]; }
  function least(t, s) {
    const b = S.b; let j = t - 17 * s; if (!(j & 0x88) && b[j] === s) return j; j = t - 15 * s; if (!(j & 0x88) && b[j] === s) return j; for (const d of C.DIR[N]) { j = t + d; if (!(j & 0x88) && b[j] === s * N) return j; }
    let best = 9, at = -1; for (let d = 0; d < 8; d++) { const g = C.DIR[Q][d]; j = t + g; let n = 1; while (!(j & 0x88) && !b[j]) { j += g; n++; } if (j & 0x88) continue; const v = b[j] * s; if ((v === Q || v === (d < 4 ? B : R) || v === K && n === 1) && v < best) { best = v; at = j; } } return at;
  }
  /** Досчитать взятия до тихой позиции; под шахом — все ответы. */
  function calm(al, be, ply, deep) {
    if ((++nodes & 1023) === 0 && Date.now() > until) stop = true; if (stop) return 0; const chk = deep < 6 && C.check(S); let best = -MATE + ply;
    if (!chk) { best = rate(); if (best >= be || ply > 100) return best; if (best > al) al = best; } const l = C.pseudo(S, !chk), w = l.map(m => score(m, 0, ply)), st = best;
    for (let n = 0; n < l.length; n++) { const m = pick(l, w, n); if (!chk) { const x = Math.abs(S.b[m >> 7 & 127]); if (st + VAL[x || P] + (m >> 14 & 7 ? 900 : 0) + 160 < al) continue; if (x < Math.abs(S.b[m & 127]) && swap(m) < 0) continue; } C.make(S, m); if (left()) { C.undo(S); continue; } const v = -calm(-be, -al, ply + 1, deep + 1); C.undo(S); if (stop) return 0; if (v > best) { best = v; if (v > al) { al = v; if (v >= be) break; } } }
    return best;
  }
  function seek(d, al, be, ply, nul) {
    const chk = C.check(S); if (chk) d++; if (d <= 0) return calm(al, be, ply, 0); if ((++nodes & 1023) === 0 && Date.now() > until) stop = true; if (stop) return 0;
    if (ply) { if (S.h >= 100 || C.dry(S)) return 0; const z = S.z1 + S.z2 * 4294967296; for (let i = path.length - 2, e = Math.max(0, path.length - S.h); i >= e; i -= 2) if (path[i] === z) return 0; if (S.h > 3 && old.has(z)) return 0; al = Math.max(al, ply - MATE); be = Math.min(be, MATE - ply - 1); if (al >= be) return al; if (ply > 120) return rate(); }
    const t = S.z1 & SIZE - 1, pv = be - al > 1; let tt = 0; if (K2[t] === S.z2 && TD[t]) { tt = TM[t]; if (ply && !pv && TD[t] >> 2 >= d) { let v = TV[t]; const k = TD[t] & 3; if (v > MATE - 300) v -= ply; else if (v < 300 - MATE) v += ply; if (k === 1 || k === 2 && v >= be || k === 3 && v <= al) return v; } }
    let st = 0; if (!pv && !chk && Math.abs(be) < MATE - 300) { st = rate(); if (d < 4 && st - 110 * d >= be) return st; if (nul && d > 2 && st >= be && heavy()) { C.pass(S); path.push(0); const v = -seek(d - 3 - (d > 6 ? 1 : 0), -be, 1 - be, ply + 1, false); path.pop(); C.unpass(S); if (stop) return 0; if (v >= be) return v > MATE - 300 ? be : v; } }
    const l = C.pseudo(S), w = l.map(m => score(m, tt, ply)), a0 = al; let best = -1e9, bm = 0, c = 0; path.push(S.z1 + S.z2 * 4294967296);
    for (let n = 0; n < l.length; n++) {
      const m = pick(l, w, n); if (!ply && ban && ban.has(m)) continue; const quiet = w[n] < 1 << 22; if (quiet && !chk && !pv && d < 4 && c > 3 + d * d * 3 && best > 300 - MATE) continue;
      C.make(S, m); if (left()) { C.undo(S); continue; } c++; let v;
      if (c === 1) v = -seek(d - 1, -be, -al, ply + 1, true); else { const cut = quiet && !chk && d > 2 && c > 3 ? Math.min(d - 2, 1 + (c > 10 ? 1 : 0) + (d > 6 && !pv ? 1 : 0)) : 0; v = -seek(d - 1 - cut, -al - 1, -al, ply + 1, true); if (v > al && cut) v = -seek(d - 1, -al - 1, -al, ply + 1, true); if (v > al && v < be) v = -seek(d - 1, -be, -al, ply + 1, true); }
      C.undo(S); if (stop) { path.pop(); return 0; } if (v > best) { best = v; bm = m; if (v > al) { al = v; if (v >= be) { if (quiet || w[n] < 1 << 23) { if (kill[ply * 2] !== m) { kill[ply * 2 + 1] = kill[ply * 2]; kill[ply * 2] = m; } const h = (S.b[m & 127] + 6) * 128 + (m >> 7 & 127); hist[h] += d * d; if (hist[h] > 1 << 20) for (let i = 0; i < hist.length; i++) hist[i] >>= 1; } break; } } }
    }
    path.pop(); if (!c) return ply || !ban ? chk ? ply - MATE : 0 : -1e9; let v = best; if (v > MATE - 300) v += ply; else if (v < 300 - MATE) v -= ply; if (ply || !ban || !ban.size) { K2[t] = S.z2; TV[t] = v; TM[t] = bm; TD[t] = Math.min(d, 120) * 4 + (best <= a0 ? 3 : best >= be ? 2 : 1); } return best;
  }
  const heavy = () => { for (let i = 0; i < 120; i++) { if (i & 8) { i += 7; continue; } const v = S.b[i] * S.s; if (v > P && v < K) return true; } return false; };
  /** Цепочка лучших ходов из таблицы позиций. */
  function line(m, n) { const out = [m]; C.make(S, m); let k = 1; while (k < n) { const t = S.z1 & SIZE - 1; if (K2[t] !== S.z2 || !TM[t]) break; const x = C.moves(S).find(y => y === TM[t]); if (!x) break; out.push(x); C.make(S, x); k++; } while (k--) C.undo(S); return out; }
  function begin(p, ms) { S = C.load(p.fen); if (!S) return false; old = new Set((p.old || []).map(f => { const o = C.load(f); return o ? o.z1 + o.z2 * 4294967296 : 0; })); old.delete(S.z1 + S.z2 * 4294967296); nodes = 0; stop = false; path = []; kill.fill(0); for (let i = 0; i < hist.length; i++) hist[i] >>= 3; until = Date.now() + ms; return true; }
  const wipe = () => { TD.fill(0); hist.fill(0); };

  function look(p, o = {}) {
    const ms = o.ms || 600, t0 = Date.now(); if (!begin(p, ms)) return null; const all = C.moves(S), n = Math.min(o.n || 1, all.length); if (!n) return { d: 0, l: [] }; let res = { d: 0, l: [] };
    for (let d = 1; d <= (o.d || 60); d++) { const l = []; ban = new Set(); for (let k = 0; k < n; k++) { const v = top(d); if (stop) break; l.push(v); ban.add(v.m); } ban = null; if (stop && res.d) break; if (l.length === n) { l.sort((a, b) => b.v - a.v); res = { d, l }; } if (stop) break; if (Math.abs(l[0].v) > MATE - 300 && d >= MATE - Math.abs(l[0].v) && n === 1 || Date.now() - t0 > ms * .6) break; }
    if (!res.d) res = { d: 0, l: all.slice(0, n).map(m => ({ m, v: 0, pv: [m] })) }; res.nodes = nodes; return res;
  }
  /** Лучший ход, кроме уже названных. */
  function top(d) { let best = -1e9, bm = 0; path = [S.z1 + S.z2 * 4294967296]; const t = S.z1 & SIZE - 1, tt = K2[t] === S.z2 ? TM[t] : 0, l = C.moves(S).filter(m => !ban.has(m)), w = l.map(m => score(m, tt, 0)); for (let n = 0; n < l.length; n++) { const m = pick(l, w, n); C.make(S, m); let v; if (!n) v = -seek(d - 1, -1e9, 1e9, 1, true); else { v = -seek(d - 1, -best - 1, -best, 1, true); if (v > best && !stop) v = -seek(d - 1, -1e9, -best, 1, true); } C.undo(S); if (stop) return { m: bm, v: best, pv: [bm] }; if (v > best) { best = v; bm = m; } } if (!ban.size) { K2[t] = S.z2; TV[t] = Math.max(-32000, Math.min(32000, best)); TM[t] = bm; TD[t] = d * 4 + 1; } return { m: bm, v: best, pv: line(bm, Math.min(d, 12)) }; }
  function think(p, lvl, rnd) {
    const L = LEVELS[lvl] || LEVELS[4], r = rnd || Math.random; if (!L.near) { const x = look(p, { ms: Math.min(L.ms, p.ms || 1e9), d: L.d }); return x && x.l[0] ? { m: x.l[0].m, v: x.l[0].v, d: x.d } : null; }
    if (!begin(p, Math.min(L.ms, p.ms || 1e9))) return null; const all = C.moves(S); if (!all.length) return null; if (all.length === 1) return { m: all[0], v: 0, d: 0 };
    if (r() < L.wild) { const m = all[r() * all.length | 0]; return { m, v: 0, d: 0 }; } const blind = r() < L.blind; let l = all.map(m => ({ m, v: 0 })), done = 0;
    for (let d = blind ? 0 : 1; d <= (blind ? 0 : L.d); d++) { const o = []; path = [S.z1 + S.z2 * 4294967296]; for (const { m } of l) { C.make(S, m); const v = blind ? C.any(S) ? -rate() : C.check(S) ? MATE - 1 : 0 : -seek(d - 1, -1e9, 1e9, 1, true); C.undo(S); if (stop) break; o.push({ m, v }); } if (stop) break; l = o.sort((a, b) => b.v - a.v); done = d; }
    const best = l[0].v; if (Math.abs(best) > MATE - 300) return { ...l[0], d: done }; const ok = l.filter(x => x.v >= best - L.near), w = ok.map(x => 1 + (x.v - best) / (L.near * 1.150)); let s = r() * w.reduce((a, b) => a + b, 0), i = 0; while (i < ok.length - 1 && (s -= w[i]) > 0) i++; return { ...ok[i], d: done };
  }
  return { think, look, wipe, rate: f => { S = C.load(f); return rate(); }, swap: (f, m) => { S = C.load(f); return swap(m); }, LEVELS, MATE, VAL };
};
if (typeof module !== 'undefined') module.exports = { makeEngine };
