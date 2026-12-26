'use strict';
/* Компьютер в «Точках и коробочках»: think(n, проведённые линии, уровень) → [линии подряд, пока ход его].
 * Лёгкий часто не замечает лишнего; средний берёт всё и не подставляется; сильный считает цепочки: решает, забрать всю цепочку
 * или оставить в конце две коробочки (в кольце — четыре), чтобы сопернику пришлось открыть следующую. */
const makeDotsAI = function (D) {
  let T, e, c, h1, h2, tt, until, stop, nodes, R = Math.random; const Z = []; let q = 362436069; const r32 = () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return q; }; for (let i = 0; i < 84; i++) Z.push([r32(), r32()]);
  const put = x => { e[x] = 1; h1 ^= Z[x][0]; h2 ^= Z[x][1]; let n = 0; for (const b of T.eb[x]) if (++c[b] === 4) n++; return n; };
  const off = x => { e[x] = 0; h1 ^= Z[x][0]; h2 ^= Z[x][1]; for (const b of T.eb[x]) c[b]--; };
  const across = (x, b) => { const l = T.eb[x]; return l.length < 2 ? -1 : l[0] === b ? l[1] : l[0]; }, free = (b, not) => { for (const x of T.be[b]) if (!e[x] && x !== not) return x; return -1; };
  const safeAt = x => { for (const b of T.eb[x]) if (c[b] > 1) return false; return true; };
  /** Цепочки, которые можно брать прямо сейчас: { k — коробочек, x: [линии по порядку], ring — открыта с двух концов }. */
  function open() {
    const out = [], seen = new Set();
    for (let b = 0; b < c.length; b++) { if (c[b] !== 3 || seen.has(b)) continue; seen.add(b); const x = [free(b, -1)]; let k = 1, p = b, ring = false; for (;;) { const y = x[x.length - 1], w = across(y, p); if (w < 0 || c[w] < 2 || seen.has(w)) break; seen.add(w); k++; if (c[w] === 3) { ring = true; break; } p = w; x.push(free(w, y)); } out.push({ k, x, ring }); }
    return out;
  }
  /** Нетронутые цепочки (по две стороны у каждой коробочки): { k, x — чем открыть, ring }. */
  function parts() {
    const out = [], seen = new Set();
    for (let b = 0; b < c.length; b++) {
      if (c[b] !== 2 || seen.has(b)) continue; seen.add(b); const s = free(b, -1), t = free(b, s); let k = 1, ring = false; const run = (from, y) => { const l = [y]; for (;;) { const w = across(y, from); if (w === b) { ring = true; return l; } if (w < 0 || c[w] !== 2 || seen.has(w)) return l; seen.add(w); k++; from = w; y = free(w, y); l.push(y); } };
      const l = run(b, s); if (!ring) run(b, t); out.push({ k, ring, x: !ring && k === 2 ? l.length > 1 ? s : t : ring ? s : l[l.length - 1] });       // двойку открываем посередине: её нельзя вернуть
    }
    return out.sort((a, b) => a.k + (a.ring ? 1.5 : 0) - b.k - (b.ring ? 1.5 : 0));
  }
  function takeAll(seq) { let n = 0; for (;;) { let go = false; for (let b = 0; b < c.length; b++) if (c[b] === 3) { const x = free(b, -1); seq.push(x); n += put(x); go = true; } if (!go) return n; } }
  /** Забрать всё, кроме последних двух (в кольце — четырёх), и отдать ход. Не выходит — −1. */
  function deal(seq) {
    let n = 0;
    for (;;) {
      const l = open(), keep = l.find(o => !o.ring && o.k > 1) || l.find(o => o.ring && o.k > 3); if (!keep) return -1; const other = l.find(o => o !== keep); let x;
      if (other) x = other.x[0]; else if (!keep.ring) { if (keep.k === 2) { seq.push(keep.x[1]); return n + put(keep.x[1]); } x = keep.x[0]; } else { if (keep.k === 4) { seq.push(keep.x[1]); return n + put(keep.x[1]); } x = keep.x[0]; } seq.push(x); n += put(x);
    }
  }
  const rewind = (seq, to = 0) => { while (seq.length > to) off(seq.pop()); };
  /** Чем кончится, когда безопасных линий нет: открываем по порядку самые короткие, цепочки считаем с конца. */
  function tail() {
    const seq = [], l = []; let got = takeAll(seq), v = 0; for (;;) { const p = parts()[0]; if (!p) break; seq.push(p.x); put(p.x); l.push([takeAll(seq), p.ring]); }
    for (let i = l.length - 1; i >= 0; i--) { const [k, ring] = l[i], all = k + v; v = -Math.max(all, i === l.length - 1 ? all : ring ? k > 3 ? k - 8 - v : all : k > 2 ? k - 4 - v : all); } rewind(seq); return got + v;
  }
  /** Случайно доставить безопасные линии и посчитать конец. */
  function guess(times) {
    let sum = 0; const seq = [], got = takeAll(seq), base = seq.length, list = []; for (let x = 0; x < T.E; x++) if (!e[x] && safeAt(x)) list.push(x); if (!list.length) times = 1;
    for (let t = 0; t < times; t++) { for (let i = list.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0, y = list[i]; list[i] = list[j]; list[j] = y; } let s = 1; for (const x of list) if (safeAt(x)) { put(x); seq.push(x); s = -s; } sum += s * tail(); rewind(seq, base); } rewind(seq); return got + sum / times;
  }
  /** Перебор: сколько коробочек ходящий выиграет сверх соперника. line — сюда пишется лучший ход (только в корне). */
  function seek(d, al, be, line) {
    if ((++nodes & 63) === 0 && Date.now() > until) stop = true; if (stop) return 0; const key = (h1 >>> 0) * 2097152 + (h2 >>> 11), old = tt.get(key); if (old && !line && old[0] >= d) { if (old[2] === 0 || old[2] === 1 && old[1] >= be || old[2] === 2 && old[1] <= al) return old[1]; }
    const seq = [], a0 = al; let best = -99; const done = () => { tt.set(key, [d, best, best >= be ? 1 : best <= a0 ? 2 : 0]); return best; }, keep = (v, s) => { if (v > best) { best = v; if (line && !stop) { line.length = 0; line.push(...s); } } if (v > al) al = v; return al >= be; };
    let hot = false; for (let b = 0; b < c.length; b++) if (c[b] === 3) { hot = true; break; }
    if (hot) { const n = deal(seq); let cut = false; if (n >= 0) cut = keep(n - seek(d, n - be, n - al), seq); rewind(seq); if (!cut && !stop) { const m = takeAll(seq); keep(m + seek(d, al - m, be - m), seq); rewind(seq); } return stop ? 0 : done(); }
    const safe = []; for (let x = 0; x < T.E; x++) if (!e[x] && safeAt(x)) safe.push(x); const p = parts(); if (!safe.length && !p.length) return 0; if (d <= 0) return guess(3);
    const l = safe.length ? [...safe, ...p.filter(o => o.k < 3).slice(0, 3).map(o => o.x)] : pickParts(p);
    for (const x of l) { put(x); const v = -seek(d - 1, -be, -al); off(x); if (stop) return 0; if (keep(v, [x])) break; } return done();
  }
  const pickParts = p => { const l = []; let a = 0, b = 0, was = ''; for (const o of p) { const k = o.k + (o.ring ? 'r' : ''); if (k === was) continue; was = k; if (o.ring ? b++ < 2 : a++ < 4) l.push(o.x); } return l; };
  const rand = l => l[R() * l.length | 0];
  function load(n, list) { T = D.table(n); e = new Uint8Array(T.E); c = new Uint8Array(n * n); h1 = h2 = 0; for (const x of list) put(x); }
  function think(n, list, lvl, rnd, ms) {
    R = rnd || Math.random; load(n, list); const all = [], safe = [], take = []; for (let x = 0; x < T.E; x++) if (!e[x]) { all.push(x); if (safeAt(x)) safe.push(x); if (T.eb[x].some(b => c[b] === 3)) take.push(x); } if (!all.length) return [];
    if (lvl === 'easy') return [take.length && R() < .8 ? rand(take) : safe.length && R() < .65 ? rand(safe) : rand(all)];
    if (lvl === 'mid') return [take.length ? rand(take) : safe.length ? rand(safe) : parts()[0].x];
    const line = []; nodes = 0; stop = false; tt = new Map(); const from = Date.now(), lim = ms || 700; until = from + lim;
    if (safe.length > 15 && !take.length) {                              // начало: какие безопасные линии чаще дают выгодный счёт цепочек
      const s = safe.map(x => ({ x, v: 0, n: 0 })); let pool = s; for (let i = 0; pool.length && Date.now() < until; i++) { for (const o of pool) { put(o.x); o.v -= guess(2); o.n++; off(o.x); } if (i % 8 === 7 && pool.length > 4) pool = pool.slice().sort((a, b) => b.v / b.n - a.v / a.n).slice(0, Math.ceil(pool.length * .7)); } return [pool.sort((a, b) => b.v / b.n - a.v / a.n)[0].x];
    }
    if (safe.length > 15) { takeAll(line); const l = line.slice(); return l; }
    let best = []; for (let d = 1; d <= all.length; d++) { const l = []; seek(d, -99, 99, l); if (stop) { if (!best.length) best = l; break; } best = l; if (Date.now() - from > lim * .5) break; think.depth = d; }
    return best.length ? best : [take[0] !== undefined ? take[0] : safe.length ? rand(safe) : parts()[0].x];
  }
  return { think, open: (n, l) => (load(n, l), open()), parts: (n, l) => (load(n, l), parts()) };
};
