'use strict';
/* ═══ Оригинальная графика: экран аркадного автомата 80-х ═══
 * Всё рисуется «точками» экрана 8 на клетку: стены — ровные линии в одну точку без свечения, герои — плоские
 * картинки 14–16 точек, вычисленные здесь же (не копии спрайтов оригинала). Картинки кэшируются. */
const Pixel = (() => {
  const on = () => !window.KuTheme || KuTheme.art() !== 'neon';
  const FONT = 'KuPixel, "Russo One", monospace';
  const WALL = { classic: '#2a2af0', grid: '#d048d0', stairs: '#18b848', draft: '#e07818' };
  const C = { pac: '#ffe000', dot: '#ffb8a0', door: '#ffb8e0', cyan: '#00e0e0', red: '#ff2020', white: '#e8e8f8',
    fright: '#2424e8', frightFace: '#ffc8a0', flash: '#e8e8f8', flashFace: '#ff2020' };
  const GHOSTS = ['#ff1414', '#ffb8ff', '#00e8e8', '#ffb050'];
  const N = 16;                                   // картинка героя — 16×16 точек
  let up = 4;                                     // точек холста на точку экрана (целое, с запасом: потом плавное уменьшение)
  const cache = new Map();
  function scale(cellPx) { const u = Math.max(2, Math.ceil(cellPx / 8)); if (u !== up) { up = u; cache.clear(); } }
  // f(x, y) → цвет точки или null
  function make(key, n, f) {
    let c = cache.get(key);
    if (c) return c;
    if (cache.size > 220) cache.clear();
    c = document.createElement('canvas'); c.width = c.height = n * up;
    const g = c.getContext('2d');
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const col = f(x, y);
      if (col) { g.fillStyle = col; g.fillRect(x * up, y * up, up, up); }
    }
    cache.set(key, c);
    return c;
  }

  /* Pac-Man: круг 13 точек с вырезом; q — четверть поворота (0 вправо, 1 вниз, 2 влево, 3 вверх) */
  function pac(ang, mouth) {
    const q = ((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4, m = Math.round(mouth * 8) / 8;
    return make('p' + q + ':' + m, N, (x, y) => {
      let dx = x - 7.5 + 0.5, dy = y - 7.5 + 0.5;
      if (dx * dx + dy * dy > 6.6 * 6.6) return null;
      for (let i = 0; i < q; i++) [dx, dy] = [dy, -dx];
      dx += 1.6;                                  // угол рта — чуть позади центра
      return m > 0.1 && dx > 0 && Math.abs(Math.atan2(dy, dx)) < m ? null : C.pac;
    });
  }
  /* Привидение: купол, прямые бока и «юбка» из трёх язычков, два кадра; глаза смотрят по ходу */
  function ghost(color, dx, dy, look, step) {
    const s = step & 1;
    return make('g' + color + dx + dy + look + (look === 'eyes' ? 0 : s), N, (x, y) => {
      const X = x - 1, Y = y - 1;                 // тело 14×14
      const body = X >= 0 && X < 14 && Y >= 0 && Y < 14 && (Y < 7 ? Math.hypot(X - 6.5, Y - 6.5) < 7.1 : Y < 12 || ((X + (s ? 2 : 0)) % 5 !== 4 && !(Y === 13 && (X + (s ? 2 : 0)) % 5 === 3)));
      if (look === 'fright' || look === 'flash') {
        const face = look === 'flash' ? C.flashFace : C.frightFace;
        if (Y >= 4 && Y < 6 && ((X >= 4 && X < 6) || (X >= 8 && X < 10))) return face;
        if (X >= 1 && X < 13 && (Y === 9 || Y === 10) && (Math.floor(X / 2) % 2 === 0) === (Y === 10)) return face;
        return body ? (look === 'flash' ? C.flash : C.fright) : null;
      }
      for (const e of [3, 9]) {
        const ex = X - (e + dx), ey = Y - (5 + dy * 1.5);
        const px = X - (e + dx * 2), py = Y - (5 + dy * 3);
        if (px >= -0.5 && px < 1.5 && py >= -0.5 && py < 1.5) return '#2424d8';
        if (Math.abs(ex - 0.5) < 2 && Math.abs(ey) < 2.6 && Math.abs(ex - 0.5) + Math.abs(ey) < 3.4) return '#f4f4ff';
      }
      return body && look !== 'eyes' ? color : null;
    });
  }
  /* Любой векторный рисунок «на точках»: рисуем крупно и берём цвет в середине каждой точки */
  function pixelate(key, n, paint) {
    const k = 'v' + key;
    if (cache.has(k)) return cache.get(k);
    const Z = 6, t = document.createElement('canvas'); t.width = t.height = n * Z;
    const g = t.getContext('2d', { willReadFrequently: true });
    g.setTransform(n * Z, 0, 0, n * Z, 0, 0); paint(g);
    const d = g.getImageData(0, 0, n * Z, n * Z).data;
    return make(k, n, (x, y) => {
      const i = ((y * Z + Z / 2) * n * Z + x * Z + Z / 2) * 4;
      return d[i + 3] > 110 ? `rgb(${d[i] & 248},${d[i + 1] & 248},${d[i + 2] & 248})` : null;
    });
  }
  const power = () => make('power', 8, (x, y) => Math.hypot(x - 3.5, y - 3.5) < 4.1 ? C.dot : null);

  /* Лабиринт: контур вокруг стен толщиной ровно в одну точку; двойная линия у тонких стен получается сама */
  function maze(layer, m, cellPx, white) {
    const COLS = PM.COLS, ROWS = PM.ROWS, W = COLS * 8, H = ROWS * 8, T = 0.31, u = Math.max(2, Math.ceil(cellPx / 8));
    const isW = (c, r) => r >= 0 && r < ROWS && c >= 0 && c < COLS && m.grid[r][c] === PM.T_WALL;
    const seg = (x, y, ax, ay, bx, by) => {
      const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy, t = l ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l)) : 0;
      return Math.hypot(x - ax - vx * t, y - ay - vy * t);
    };
    const inside = new Uint8Array(W * H);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / 8, y = (py + 0.5) / 8, c = Math.floor(x - 0.5), r = Math.floor(y - 0.5);
      const a = isW(c, r), b = isW(c + 1, r), d = isW(c, r + 1), e = isW(c + 1, r + 1), X = c + 0.5, Y = r + 0.5;
      const n = a + b + d + e;
      let q = n === 4 ? 0 : 9;
      if (n === 3) {                              // внешний угол блока срезан дугой, как на экране автомата
        const ix = !a || !d ? X : X + 1, iy = !a || !b ? Y : Y + 1;       // пустая клетка
        q = Math.hypot(x - ix, y - iy) >= 1 - T + 0.02 && (Math.abs(x - ix) > 1 - T || Math.abs(y - iy) > 1 - T || Math.hypot(x - ix, y - iy) > 0.82) ? 0 : 9;
      } else if (n === 1) {                       // угол стены наружу — со скруглением
        const nx = a || d ? X : X + 1, ny = a || b ? Y : Y + 1, ex = Math.abs(x - nx), ey = Math.abs(y - ny);
        q = Math.max(ex, ey, Math.hypot(ex + 0.2, ey + 0.2) - 0.22);
      } else {
        if (a) q = Math.min(q, seg(x, y, X, Y, X, Y)); if (b) q = Math.min(q, seg(x, y, X + 1, Y, X + 1, Y));
        if (d) q = Math.min(q, seg(x, y, X, Y + 1, X, Y + 1)); if (e) q = Math.min(q, seg(x, y, X + 1, Y + 1, X + 1, Y + 1));
        if (a && b) q = Math.min(q, seg(x, y, X, Y, X + 1, Y)); if (d && e) q = Math.min(q, seg(x, y, X, Y + 1, X + 1, Y + 1));
        if (a && d) q = Math.min(q, seg(x, y, X, Y, X, Y + 1)); if (b && e) q = Math.min(q, seg(x, y, X + 1, Y, X + 1, Y + 1));
      }
      if (q <= T) inside[py * W + px] = 1;
    }
    const t = document.createElement('canvas'); t.width = W * u; t.height = H * u;
    const g = t.getContext('2d'), at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && inside[y * W + x];
    g.fillStyle = white ? C.white : WALL[m.id] || m.wall;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (at(x, y) && !(at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1))) g.fillRect(x * u, y * u, u, u);
    g.fillStyle = C.door;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (m.grid[r][c] === PM.T_DOOR) g.fillRect(c * 8 * u, (r * 8 + 4) * u, 8 * u, 2 * u);
    const l = layer.getContext('2d');
    l.setTransform(1, 0, 0, 1, 0, 0); l.clearRect(0, 0, layer.width, layer.height);
    l.drawImage(t, cellPx, cellPx, COLS * cellPx, ROWS * cellPx);
  }
  return { on, scale, pac, ghost, pixelate, power, maze, C, GHOSTS, FONT };
})();
