'use strict';
/* Поле «Заполнять блоки» без рисования: разбор уровня и поиск пути. Уровень — «ширинаxвысота:старт:ходы», клетки вне пути — дырки. */
const Fill = {
  parse(s) {
    const [wh, st, dirs] = s.split(':'), [w, h] = wh.split('x').map(Number), path = [+st], on = new Uint8Array(w * h);
    for (const c of dirs) path.push(path[path.length - 1] + { R: 1, L: -1, D: w, U: -w }[c]); for (const c of path) on[c] = 1;
    return Fill.board(w, h, on, path);
  },
  board(w, h, on, path) {
    const nb = []; for (let c = 0; c < w * h; c++) { const x = c % w, l = []; if (on[c]) { if (x + 1 < w && on[c + 1]) l.push(c + 1); if (c + w < w * h && on[c + w]) l.push(c + w); if (x && on[c - 1]) l.push(c - 1); if (c >= w && on[c - w]) l.push(c - w); } nb.push(l); }
    return { w, h, on, nb, path, start: path[0], n: on.reduce((a, v) => a + v, 0) };
  },
  /** Верна ли линия: от старта, по соседним клеткам, без повторов. */
  ok: (B, p) => Array.isArray(p) && p[0] === B.start && new Set(p).size === p.length && p.every((c, i) => !i || !!B.nb[p[i - 1]] && B.nb[p[i - 1]].includes(c)),
  /** Продолжить линию до полного заполнения: весь путь или null; cap — сколько вариантов посмотреть, r — случайность для генератора. */
  solve(B, from, cap = 12000, r = null) {
    const used = new Uint8Array(B.w * B.h), p = from.slice(), mark = new Int32Array(B.w * B.h), st = []; let left = cap, id = 0; for (const c of p) used[c] = 1;
    /* Остаток обязан быть одним куском, а тупиков (кроме соседней с головой клетки) — не больше одного: в нём линия закончится. */
    const alive = head => {
      const rest = B.n - p.length; if (!rest) return true; let ends = 0, seen = 0; id++; st.length = 0; for (const q of B.nb[head]) if (!used[q]) { st.push(q); mark[q] = id; break; } if (!st.length) return false;
      while (st.length) { const c = st.pop(); let k = 0, near = false; seen++; for (const q of B.nb[c]) { if (q === head) near = true; if (used[q]) continue; k++; if (mark[q] !== id) { mark[q] = id; st.push(q); } } if (k < 2 && !near && ++ends > 1 || !k && !near) return false; }
      return seen === rest;
    };
    const go = () => {
      if (p.length === B.n) return true; if (--left < 0) return false; const head = p[p.length - 1]; if (!alive(head)) return false;
      const l = B.nb[head].filter(c => !used[c]).map(c => [c, B.nb[c].reduce((a, q) => a + !used[q], 0) + (r ? r() * 1.4 : 0)]).sort((a, b) => a[1] - b[1]);
      for (const [c] of l) { used[c] = 1; p.push(c); if (go()) return true; p.pop(); used[c] = 0; if (left < 0) return false; } return false;
    };
    return go() ? p : null;
  }
};
