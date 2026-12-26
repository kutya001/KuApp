'use strict';
/* Поле «Многоцветного заполнения» без рисования. Уровень — «сторона:старт и ходы,…»: линии решения; их концы и есть точки. */
const Flow = {
  parse(s) {
    const [n, l] = s.split(':'), N = +n, sol = l.split(',').map(q => { const p = [parseInt(q, 10)]; for (const c of q.replace(/^\d+/, '')) p.push(p[p.length - 1] + { R: 1, L: -1, D: N, U: -N }[c]); return p; });
    const dot = new Int8Array(N * N).fill(-1); sol.forEach((p, i) => { dot[p[0]] = dot[p[p.length - 1]] = i; }); return { N, sol, dot, k: sol.length };
  },
  near: (N, a, b) => Math.abs(a - b) === N || Math.abs(a - b) === 1 && (a / N | 0) === (b / N | 0),
  whole: (F, p, i) => p.length > 1 && F.dot[p[0]] === i && F.dot[p[p.length - 1]] === i && p[0] !== p[p.length - 1],
  filled: (F, lines) => lines.reduce((a, p) => a + (p.length > 1 ? p.length : 0), 0),
  /** Решено: каждая пара соединена и пустых клеток нет. Годится любое верное заполнение. */
  won: (F, lines) => lines.every((p, i) => Flow.whole(F, p, i)) && Flow.filled(F, lines) === F.N * F.N,
  /** Проверка сохранённых линий: по соседям, без пересечений, через чужие точки не идут, вторая своя точка — только в конце. */
  ok(F, lines) {
    if (!Array.isArray(lines) || lines.length !== F.k) return false; const used = new Set();
    return lines.every((p, i) => Array.isArray(p) && p.every((c, j) => { const d = F.dot[c], fine = Number.isInteger(c) && c >= 0 && c < F.N * F.N && !used.has(c) && (j ? Flow.near(F.N, p[j - 1], c) && (d < 0 || d === i && j === p.length - 1) : d === i); used.add(c); return fine; }));
  }
};
