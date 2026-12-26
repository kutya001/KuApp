'use strict';
/* Лабиринт без рисования. Уровень — «решение:строка/строка/…»: # — стена, @ — шарик; за краем тоже стена. */
const Maze = {
  D: { R: [1, 0], L: [-1, 0], D: [0, 1], U: [0, -1] },
  parse(s) {
    const [sol, q] = s.split(':'), rows = q.split('/'), w = rows[0].length, h = rows.length, all = rows.join(''), id = new Int16Array(w * h).fill(-1), cells = [];
    for (let c = 0; c < w * h; c++) if (all[c] !== '#') { id[c] = cells.length; cells.push(c); } return Maze.link({ w, h, sol, id, cells, start: all.indexOf('@'), n: cells.length });
  },
  /** Куда шарик докатится из клетки: список пройденных клеток. */
  slide(M, c, d) { const [dx, dy] = Maze.D[d], out = []; let x = c % M.w, y = c / M.w | 0; for (;;) { x += dx; y += dy; if (x < 0 || y < 0 || x >= M.w || y >= M.h || M.id[y * M.w + x] < 0) return out; out.push(y * M.w + x); } },
  /** Все остановки и ходы между ними; закрашенное — три числа по 32 клетки. */
  link(M) {
    const bit = l => { const m = [0, 0, 0]; for (const c of l) m[M.id[c] >> 5] |= 1 << (M.id[c] & 31); return m; }, at = M.at = new Map(), q = [M.start]; M.stops = []; M.full = bit(M.cells);
    at.set(M.start, 0); while (q.length) { const c = q.shift(), go = []; for (const d in Maze.D) { const l = Maze.slide(M, c, d); if (!l.length) continue; const e = l[l.length - 1]; if (!at.has(e)) { at.set(e, at.size); q.push(e); } go.push({ d, to: at.get(e), m: bit(l), l }); } M.stops.push({ c, go }); } M.bit = bit; return M;
  },
  /** Из любой остановки можно вернуться в начало и закрасить всё — застрять нельзя. */
  safe(M) {
    const all = [0, 0, 0]; for (const s of M.stops) for (const g of s.go) for (let i = 0; i < 3; i++) all[i] |= g.m[i]; for (let i = 0; i < 3; i++) if (all[i] !== M.full[i]) return false;
    const back = M.stops.map(() => []); M.stops.forEach((s, i) => s.go.forEach(g => back[g.to].push(i))); const seen = new Set([0]), q = [0]; while (q.length) for (const i of back[q.pop()]) if (!seen.has(i)) { seen.add(i); q.push(i); } return seen.size === M.stops.length;
  },
  /** Самое короткое решение из положения: строка ходов; null — не уложились в cap состояний. Поиск в ширину: первое найденное и есть кратчайшее. */
  solve(M, stop, paint, cap) {
    const F = M.full, P = [paint.slice()], S = [stop], from = [-1], by = [''], key = (s, p) => s + ',' + p[0] + ',' + p[1] + ',' + p[2], seen = new Set([key(stop, paint)]); if (paint.every((v, i) => v === F[i])) return '';
    for (let i = 0; i < P.length; i++) for (const g of M.stops[S[i]].go) {
      const a = P[i], p = [a[0] | g.m[0], a[1] | g.m[1], a[2] | g.m[2]], k = key(g.to, p); if (seen.has(k)) continue; seen.add(k); P.push(p); S.push(g.to); from.push(i); by.push(g.d);
      if (p[0] === F[0] && p[1] === F[1] && p[2] === F[2]) { let s = '', j = P.length - 1; while (j > 0) { s = by[j] + s; j = from[j]; } return s; } if (P.length > cap) return null;
    }
    return null;
  },
  /** Ближайший путь к незакрашенной клетке — запасная подсказка, когда точный поиск долог. */
  near(M, stop, paint) { const q = [[stop, '']], seen = new Set([stop]); while (q.length) { const [s, w] = q.shift(); for (const g of M.stops[s].go) { if (g.m.some((v, i) => v & ~paint[i])) return w + g.d; if (!seen.has(g.to)) { seen.add(g.to); q.push([g.to, w + g.d]); } } } return ''; }
};
