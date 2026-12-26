/* Составитель уровней четырёх головоломок: onefill, colorfill, arrows, paintmaze. Готовые наборы лежат в apps/<id>/js/levels.js.
 *   node tests/kitpuzzle-gen.mjs onefill     — пересчитать набор (одно и то же зерно — те же уровни)
 * Отсюда же kitpuzzle.test.mjs берёт загрузку игры и независимый счётчик решений. */
import fs from 'node:fs';
import vm from 'node:vm';

export function load(id, obj, levels = true) {
  const ctx = vm.createContext({ console }), src = (levels ? ['levels', 'logic'] : ['logic']).map((f) => fs.readFileSync(new URL(`../apps/${id}/js/${f}.js`, import.meta.url), 'utf8')).join('\n');
  vm.runInContext(`${src}\nObject.assign(globalThis, { ${obj}${levels ? ', LEVELS' : ''} });`, ctx); return ctx;
}
export function rnd(s) { let a = s >>> 0; const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; r.int = (n) => r() * n | 0; r.pick = (l) => l[r.int(l.length)]; r.mix = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = r.int(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }; return r; }
const dirs = (p, w) => p.slice(1).map((c, i) => ({ [1]: 'R', [-1]: 'L', [w]: 'D', [-w]: 'U' })[c - p[i]]).join('');
/** Взять из запаса count штук: от простых к сложным, без повторов. */
const spread = (pool, count) => { pool.sort((a, b) => a.k - b.k); return Array.from({ length: count }, (_, i) => pool[Math.round(i * (pool.length - 1) / Math.max(1, count - 1))].s); };
const write = (id, list, note) => fs.writeFileSync(new URL(`../apps/${id}/js/levels.js`, import.meta.url), `'use strict';\n/* ${note} Составлено tests/kitpuzzle-gen.mjs — руками не править. */\nconst LEVELS = [\n${list.map((s) => `  '${s}'`).join(',\n')}\n];\n`);

/* ── Сколько решений у «Многоцветного заполнения»: проход по клеткам с памятью о границе ──
 * В граничной строке у каждой линии, выходящей вниз или вправо, метка: буква цвета или номер пока безымянного куска. */
export function countFlow(N, dot, cap = 1e9) {
  let map = new Map([['.'.repeat(N + 1), 1]]);
  const norm = (a) => { const m = {}; let n = 0; return a.map((c) => (c >= '0' && c <= '9') || c > 'z' ? m[c] ??= String(n++) : c).join(''); };
  for (let c = 0; c < N * N; c++) {
    const x = c % N, y = c / N | 0, t = dot[c] < 0 ? '' : String.fromCharCode(97 + dot[c]), next = new Map(), right = x + 1 < N, down = y + 1 < N;
    const put = (a, n) => { const k = norm(a); next.set(k, Math.min(cap, (next.get(k) || 0) + n)); };
    for (const [s, n] of map) {
      const a = [...s], U = a[x], L = a[N]; a[x] = '.'; a[N] = '.'; const isNum = (q) => q >= '0' && q <= '9', set = (from, to) => a.map((q) => (q === from ? to : q));
      const go = (lab) => { if (right) { const b = a.slice(); b[N] = lab; put(b, n); } if (down) { const b = a.slice(); b[x] = lab; put(b, n); } };
      if (t) { if (U !== '.' && L !== '.') continue; const q = U !== '.' ? U : L; if (q === '.') go(t); else if (isNum(q)) put(set(q, t), n); else if (q === t) put(a, n); continue; }
      if (U !== '.' && L !== '.') { if (U === L) { if (!isNum(U)) put(a, n); } else if (isNum(U)) put(set(U, L), n); else if (isNum(L)) put(set(L, U), n); continue; }
      if (U !== '.' || L !== '.') { go(U !== '.' ? U : L); continue; }
      if (right && down) { a[N] = a[x] = '~'; put(a, n); }
    }
    map = next; if (!map.size) return 0;
  }
  return map.get('.'.repeat(N + 1)) || 0;
}

const MAKE = {
  onefill() {
    const { Fill } = load('onefill', 'Fill', false), r = rnd(71), out = [];
    const tiers = [[8, 3, 3, 0], [8, 4, 4, 1], [14, 4, 5, 2], [20, 5, 6, 4], [20, 6, 6, 5], [20, 6, 7, 6], [20, 7, 8, 8], [20, 7, 9, 10], [20, 8, 10, 13]];
    for (const [count, w, h, holes] of tiers) {
      const pool = [], seen = new Set();
      for (let guard = 0; pool.length < count * 4 && guard < 30000; guard++) {
        const on = new Uint8Array(w * h).fill(1), sym = r.int(3); let k = Math.max(0, holes + r.int(5) - 2); if (w === 3) k = r.int(3);
        while (k > 0) { const x = r.int(w), y = r.int(h), l = [y * w + x]; if (sym === 0) l.push(y * w + w - 1 - x); if (sym === 1) l.push((h - 1 - y) * w + w - 1 - x); for (const c of l) if (on[c]) { on[c] = 0; k--; } }
        const cells = [...on.keys()].filter((c) => on[c]), st = r.pick(cells), B = Fill.board(w, h, on, [st]); if (cells.some((c) => !B.nb[c].length)) continue;
        if ([...Array(w).keys()].some((x) => !cells.some((c) => c % w === x)) || [...Array(h).keys()].some((y) => !cells.some((c) => (c / w | 0) === y))) continue;
        const p = Fill.solve(B, [st], 4000, r); if (!p) continue; const s = `${w}x${h}:${st}:${dirs(p, w)}`, id = [...on].join('') + st; if (seen.has(id)) continue; seen.add(id);
        // сложность — как часто наугад, но с оглядкой на тупики, дойти не получается
        let win = 0; for (let i = 0; i < 160; i++) { const u = new Uint8Array(w * h); let c = st, n = 1; u[c] = 1; for (;;) { const l = B.nb[c].filter((q) => !u[q]).map((q) => [q, B.nb[q].filter((z) => !u[z]).length + r() * 2]); if (!l.length) break; c = l.sort((a, b) => a[1] - b[1])[0][0]; u[c] = 1; n++; } win += n === B.n; }
        pool.push({ s, k: -win });
      }
      // самые трудные три четверти запаса: лёгкие больших размеров скучны
      pool.sort((a, b) => a.k - b.k); console.log(w, h, pool.length, pool[0].k, pool.at(-1).k); out.push(...spread(w < 5 ? pool : pool.slice(pool.length >> 2), count));
    }
    write('onefill', out, 'Уровни «Заполнять блоки»: размер, старт и одно из решений.');
  },
  colorfill() {
    const r = rnd(5 + (+process.argv[3] || 0)), out = {}, tiers = [[25, 5, [4, 5]], [30, 6, [5, 6]], [35, 7, [6, 7]], [30, 8, [7, 8, 8]], [30, 9, [8, 9, 9]]], only = +process.argv[3];
    const file = new URL('../apps/colorfill/js/', import.meta.url);
    for (const [count, N, ks] of tiers) {
      if (only && N !== only) continue; const near = (c) => { const x = c % N, l = []; if (x) l.push(c - 1); if (x + 1 < N) l.push(c + 1); if (c >= N) l.push(c - N); if (c + N < N * N) l.push(c + N); return l; }, NB = Array.from({ length: N * N }, (_, c) => near(c)), pool = [], seen = new Set(), t0 = Date.now();
      while (pool.length < count * (N < 8 ? 3 : 1.6)) {
        let p = Array.from({ length: N * N }, (_, i) => { const y = i / N | 0; return y * N + (y % 2 ? N - 1 - i % N : i % N); });
        for (let i = 0; i < N * N * 12; i++) { if (r() < .5) p.reverse(); const q = r.pick(NB[p[0]].filter((c) => c !== p[1])), j = p.indexOf(q); p = p.slice(0, j).reverse().concat(p.slice(j)); }   // «перехват» конца: новый случайный путь по всему полю
        const k = r.pick(ks), cut = new Set(); for (let g = 0; cut.size < k - 1 && g < 999; g++) { const c = 3 + r.int(N * N - 5); if (![...cut].some((q) => Math.abs(q - c) < 3)) cut.add(c); } const e = [0, ...[...cut].sort((a, b) => a - b), N * N]; if (e.length !== k + 1) continue;
        let P = e.slice(1).map((q, i) => p.slice(e[i], q));
        const cost = (P) => { const d = new Int8Array(N * N).fill(-1); P.forEach((l, i) => { d[l[0]] = d[l.at(-1)] = i; }); return countFlow(N, d) + P.reduce((a, l) => a + (NB[l[0]].includes(l.at(-1)) ? 3 : 0), 0); };
        let best = cost(P); if (N > 7 && best > 4000) continue;
        for (let i = 0, lim = N < 8 ? 160 : 700; i < lim && best > 1; i++) {    // меняем границы линий, пока решение не станет единственным; изредка миримся с шагом назад
          const Q = P.map((l) => l.slice()), a = r.int(k); if (r() < .5) Q[a].reverse();
          if (N > 7 && r() < .5) {                                      // конец линии подхватывает хвост соседней
            const e = Q[a].at(-1), x = r.pick(NB[e]), b = Q.findIndex((l) => l.includes(x)); if (b === a) continue; if (r() < .5) Q[b].reverse(); const j = Q[b].indexOf(x); if (j < 3) continue; Q[a].push(...Q[b].splice(j)); if (Q[a].length > N * N * .4) continue;
          } else {                                                      // конец линии переходит к соседней
            if (Q[a].length < 4) continue; const x = Q[a].pop(), b = r.mix([...Q.keys()].filter((j) => j !== a && (NB[x].includes(Q[j][0]) || NB[x].includes(Q[j].at(-1)))))[0]; if (b === undefined) continue; if (NB[x].includes(Q[b].at(-1))) Q[b].push(x); else Q[b].unshift(x);
          }
          const v = cost(Q); if (v && (v <= best || N > 7 && r() < .06 && v < best * 1.6 + 2)) { best = v; P = Q; }
        }
        if (best !== 1) continue; const lens = P.map((l) => l.length); if (Math.max(...lens) > N * N * .45) continue;
        const s = `${N}:` + P.map((l) => l[0] + dirs(l, N)).join(','); if (seen.has(s)) continue; seen.add(s);
        // сложность — насколько линии длиннее прямого пути между точками и сколько в них поворотов
        const k2 = P.reduce((a, l) => { const [u, v] = [l[0], l.at(-1)], d = dirs(l, N); return a + l.length - 1 - Math.abs(u % N - v % N) - Math.abs((u / N | 0) - (v / N | 0)) + [...d].filter((c, i) => i && c !== d[i - 1]).length * .5; }, 0) / k; pool.push({ s, k: k2 });
      }
      console.log(N, pool.length, Date.now() - t0); out[N] = spread(pool, count); if (only) fs.writeFileSync(new URL(`part${N}.tmp`, file), JSON.stringify(out[N]));
    }
    if (only) return; write('colorfill', Object.values(out).flat(), 'Уровни «Многоцветного заполнения»: сторона поля и линии единственного решения.');
  },
  /** Склеить уровни, посчитанные по размерам в разных процессах (node … colorfill 5, … 9). */
  colorjoin() { const l = [5, 6, 7, 8, 9].map((n) => new URL(`../apps/colorfill/js/part${n}.tmp`, import.meta.url)); write('colorfill', l.flatMap((f) => JSON.parse(fs.readFileSync(f))), 'Уровни «Многоцветного заполнения»: сторона поля и линии единственного решения.'); l.forEach((f) => fs.unlinkSync(f)); },
  arrows() {
    const { Arr } = load('arrows', 'Arr', false), r = rnd(19), out = [];
    const shape = { full: () => 1, circle: (x, y) => x * x + y * y <= 1.02, diamond: (x, y) => Math.abs(x) + Math.abs(y) <= 1.08, ring: (x, y) => { const d = x * x + y * y; return d <= 1.04 && d > .1; }, plus: (x, y) => Math.abs(x) < .45 || Math.abs(y) < .45,
      heart: (x, y) => { const X = x * 1.18, Y = -y * 1.15 + .13; return (X * X + Y * Y - 1) ** 3 - X * X * Y ** 3 <= .02; }, star: (x, y) => { const a = Math.atan2(x, -y - .06), d = Math.hypot(x, y + .06), q = Math.abs(((a / (Math.PI * 2) * 5 % 1) + 1.5) % 1 - .5) * 2; return d <= 1.12 - .56 * (1 - q) ** .8; }, house: (x, y) => y > -.25 ? Math.abs(x) < .8 : Math.abs(x) <= (y + 1.05) * 1.3, moon: (x, y) => x * x + y * y <= 1.02 && (x - .5) ** 2 + (y + .15) ** 2 > .52 };
    const names = ['full', 'circle', 'heart', 'diamond', 'star', 'plus', 'house', 'ring', 'moon'];
    for (let n = 1; n <= 120; n++) {
      const t = (n - 1) / 119, w = Math.round(4 + 11 * t ** .72), h = Math.round(w * (1.05 + .17 * t)), nm = n < 9 || n % 5 === 1 && n < 60 ? 'full' : names[n % names.length], big = nm !== 'full' && w < 8 ? 2 : 0, W = w + big + (nm === 'full' ? 0 : W15(w)), H = nm === 'full' ? h : nm === 'house' || nm === 'heart' ? W : W, on = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) on.push(+!!shape[nm]((x + .5) / W * 2 - 1, (y + .5) / H * 2 - 1));
      const cells = [...on.keys()].filter((c) => on[c]), maxLen = Math.round(4 + 5 * t ** .8), nb = (c) => { const x = c % W, l = []; if (x) l.push(c - 1); if (x + 1 < W) l.push(c + 1); if (c >= W) l.push(c - W); if (c + W < W * H) l.push(c + W); return l.filter((q) => on[q]); }; let best = null;
      for (let go = 0; go < 24; go++) {
        const list = [], occ = new Int16Array(W * H).fill(-1), test = () => Arr.order({ w: W, h: H, list, occ, left: list.length });
        /* Стрелка из пустых клеток: от наконечника назад к хвосту; на собственный путь выхода не ложится. */
        const add = (head, d, len) => {
          const st = { R: 1, L: -1, D: W, U: -W }[d], ray = Arr.ray(W, H, head, d), b = [head], prev = head - st; if (!nb(head).includes(prev) || occ[prev] >= 0) return null; b.push(prev); const no = new Set(ray);
          while (b.length < len) { const l = nb(b.at(-1)).filter((q) => occ[q] < 0 && !b.includes(q) && !no.has(q)); if (!l.length) break; const straight = b.at(-1) * 2 - b.at(-2); b.push(l.includes(straight) && r() < .45 ? straight : r.pick(l)); } b.reverse(); return Arr.arrow(W, H, b, d);
        };
        for (let miss = 0; miss < 260;) {
          const e = cells.filter((c) => occ[c] < 0); if (e.length < 2) break; const lone = e.filter((c) => nb(c).filter((q) => occ[q] < 0).length === 1), head = lone.length && r() < .5 ? r.pick(lone) : r.pick(e), a = add(head, r.pick(['R', 'L', 'U', 'D']), 2 + r.int(maxLen - 1)); if (!a) { miss++; continue; }
          for (const c of a.c) occ[c] = list.length; list.push(a); if (test()) miss = 0; else { list.pop(); for (const c of a.c) occ[c] = -1; miss++; }
        }
        // пустые клетки по возможности достаются хвостам соседних стрелок
        for (let pass = 0; pass < 3; pass++) for (const c of r.mix(cells.filter((q) => occ[q] < 0))) for (const q of r.mix(nb(c))) { const i = occ[q]; if (i < 0 || list[i].c[0] !== q || list[i].ray.includes(c) || list[i].c.length > maxLen + 3) continue; list[i].c.unshift(c); occ[c] = i; if (test()) break; list[i].c.shift(); occ[c] = -1; }
        const o = test(), hole = cells.filter((c) => occ[c] < 0).length / cells.length, open = o.reduce((a, f) => a + f.length, 0) / o.length / list.length, k = hole * 5 + open * (1 + t); if (!best || k < best.k) best = { k, hole, waves: o.length, list, s: `${W}x${H}:` + list.map((a) => a.c[0] + dirs(a.c, W)).join(',') };
      }
      if (n % 10 === 0) console.log(n, nm, W, H, best.list.length, 'пусто', best.hole.toFixed(2), 'волн', best.waves); out.push(best.s);
    }
    write('arrows', out, 'Уровни «Указателей»: размер поля и стрелки от хвоста к наконечнику.');
  },
  paintmaze() {
    const { Maze } = load('paintmaze', 'Maze', false), r = rnd(33), out = [];
    const tiers = [[8, 4, 5, 3, 5], [12, 5, 6, 5, 9], [20, 6, 7, 7, 12], [20, 7, 8, 9, 15], [20, 8, 9, 11, 18], [20, 9, 11, 12, 21], [20, 10, 12, 14, 26]];
    for (const [count, w, h, lo, hi] of tiers) {
      const pool = [], seen = new Set(), t0 = Date.now();
      while (pool.length < count * 3 && Date.now() - t0 < 150000) {
        const v = new Int8Array(w * h), fresh = r.int(w * h); let c = fresh; v[c] = 1;     // 1 — пол, −1 — стена, нужная прежнему ходу
        for (let i = 0, last = '', N = lo + r.int(hi); i < N * 2; i++) {
          const d = r.pick('RLDU'.replace(last, '').split('')), [dx, dy] = Maze.D[d], can = []; let x = c % w, y = c / w | 0;
          for (;;) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h || v[Y * w + X] < 0) break; x = X; y = Y; const X2 = x + dx, Y2 = y + dy, q = X2 < 0 || Y2 < 0 || X2 >= w || Y2 >= h ? -1 : v[Y2 * w + X2]; if (q <= 0) can.push([y * w + x, X2, Y2]); }
          if (!can.length) continue; const [e, X, Y] = r.pick(can), st = dx + dy * w; for (let q = c; q !== e; ) { q += st; v[q] = 1; } if (X >= 0 && Y >= 0 && X < w && Y < h) v[Y * w + X] = -1; c = e; last = d;
        }
        const rows = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (y * w + x === fresh ? '@' : v[y * w + x] === 1 ? '.' : '#')).join('')), id = rows.join('/'); if (seen.has(id)) continue; seen.add(id);
        if (rows.some((q) => !/[.@]/.test(q)) || [...Array(w).keys()].some((x) => rows.every((q) => q[x] === '#'))) continue; const M = Maze.parse(':' + id); if (M.n > 94 || M.n < w * h * .42 || M.n > w * h * .82 || !Maze.safe(M)) continue;
        const sol = Maze.solve(M, 0, M.bit([M.start]), 150000); if (sol === null || sol.length < lo || sol.length > hi) continue; pool.push({ s: `${sol}:${id}`, k: sol.length + M.stops.length * .15 });
      }
      console.log(w, h, pool.length, Date.now() - t0); out.push(...spread(pool, count));
    }
    write('paintmaze', out, 'Уровни «Закрась лабиринт»: кратчайшее решение и поле.');
  }
};
const W15 = (w) => (w > 13 ? 0 : 1);
if (process.argv[1]?.endsWith('kitpuzzle-gen.mjs')) MAKE[process.argv[2]]?.();
