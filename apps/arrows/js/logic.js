'use strict';
/* Поле «Указателей» без рисования. Уровень — «ширинаxвысота:старт и ходы,…»: стрелка идёт от хвоста, смотрит туда, куда сделан последний ход. */
const Arr = {
  parse(s) {
    const [wh, l] = s.split(':'), [w, h] = wh.split('x').map(Number), step = { R: 1, L: -1, D: w, U: -w };
    return Arr.board(w, h, l.split(',').map(q => { const c = [parseInt(q, 10)], m = q.replace(/^\d+/, ''); for (const d of m) c.push(c[c.length - 1] + step[d]); return Arr.arrow(w, h, c, m[m.length - 1]); }));
  },
  arrow: (w, h, c, d) => ({ c, d, ray: Arr.ray(w, h, c[c.length - 1], d) }),
  ray(w, h, c, d) { const x = c % w, y = c / w | 0, n = { R: w - 1 - x, L: x, D: h - 1 - y, U: y }[d], s = { R: 1, L: -1, D: w, U: -w }[d]; return Array.from({ length: n }, (q, i) => c + s * (i + 1)); },
  board(w, h, list) { const occ = new Int16Array(w * h).fill(-1); list.forEach((a, i) => { for (const c of a.c) occ[c] = i; }); return { w, h, list, occ, left: list.length }; },
  /** Сколько клеток до препятствия; −1 — путь свободен. */
  block: (B, i) => B.list[i].ray.findIndex(c => B.occ[c] >= 0),
  remove(B, i) { for (const c of B.list[i].c) B.occ[c] = -1; B.left--; },
  free: B => B.list.map((a, i) => i).filter(i => B.occ[B.list[i].c[0]] === i && Arr.block(B, i) < 0),
  /** Порядок, в котором поле убирается до конца, или null. Уход стрелки другим не мешает, поэтому перебор не нужен. */
  order(B) { const Q = { ...B, occ: B.occ.slice() }, out = []; for (;;) { const f = Arr.free(Q); if (!f.length) return Q.left ? null : out; out.push(f); for (const i of f) Arr.remove(Q, i); } }
};
