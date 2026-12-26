'use strict';
/* Правила «Морского боя»: поле 10×10, корабли, расстановка и выстрел. Без экрана — этим же пользуются проверки. */
const Sea = (() => {
  const N = 10, FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
  const LET = 'АБВГДЕЖЗИК', NAME = { 4: 'четырёхпалубный', 3: 'трёхпалубный', 2: 'двухпалубный', 1: 'однопалубный' };
  const rnd = n => Math.floor(Math.random() * n), on = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  /* Корабль: { x, y, l, v } — левая верхняя клетка, длина, стоит ли он вертикально */
  const cells = s => Array.from({ length: s.l }, (_, i) => [s.x + (s.v ? 0 : i), s.y + (s.v ? i : 0)]);
  const box = s => [s.x, s.y, s.x + (s.v ? 0 : s.l - 1), s.y + (s.v ? s.l - 1 : 0)];
  const at = (list, x, y) => list.find(s => cells(s).some(c => c[0] === x && c[1] === y));
  /** Можно ли поставить: на поле и не касается других даже углом. except — корабль, который двигают. */
  function canPlace(list, s, except) {
    const [a, b, c, d] = box(s);
    if (!on(a, b) || !on(c, d)) return false;
    return list.every(o => { if (o === except) return true; const [e, f, g, h] = box(o); return c < e - 1 || a > g + 1 || d < f - 1 || b > h + 1; });
  }
  function spots(list, l) {
    const out = [];
    for (const v of l > 1 ? [false, true] : [false]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = { x, y, l, v }; if (canPlace(list, s)) out.push(s); }
    return out;
  }
  function random() {
    for (;;) {
      const list = [];
      for (const l of FLEET) { const s = spots(list, l); if (!s.length) break; list.push(s[rnd(s.length)]); }
      if (list.length === FLEET.length) return list;
    }
  }
  const valid = list => Array.isArray(list) && list.length === FLEET.length && list.every(s => s && [s.x, s.y, s.l].every(Number.isInteger) && typeof s.v === 'boolean')
    && list.map(s => s.l).sort().join() === [...FLEET].sort().join() && list.every(s => canPlace(list, s, s));
  /* Сторона: её корабли и отметки выстрелов по ней. m: 0 — нет, 1 — мимо, 2 — попал, 3 — пусто вокруг потопленного */
  const side = (ships, name = '') => ({ name, ships: ships.map(s => ({ x: s.x, y: s.y, l: s.l, v: s.v, hits: 0 })), m: Array(N * N).fill(0), last: null, shots: 0, good: 0 });
  const sunk = s => s.hits === s.l;
  function around(s, fn) { for (const [cx, cy] of cells(s)) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if (on(cx + dx, cy + dy)) fn((cy + dy) * N + cx + dx); }
  /** Выстрел по стороне b: { r: miss | hit | sunk, s: корабль, win } или null — сюда уже стреляли. */
  function fire(b, x, y) {
    const i = y * N + x;
    if (!on(x, y) || b.m[i]) return null;
    const s = at(b.ships, x, y); b.last = [x, y];
    if (!s) { b.m[i] = 1; return { r: 'miss' }; }
    b.m[i] = 2; s.hits++;
    if (!sunk(s)) return { r: 'hit', s };
    around(s, k => { if (!b.m[k]) b.m[k] = 3; });
    return { r: 'sunk', s, win: b.ships.every(sunk) };
  }
  /** Что видно сопернику: отметки (4 — клетка потопленного корабля) и длины ещё целых кораблей. Больше компьютер ничего не получает. */
  function view(b) {
    const m = b.m.slice();
    for (const s of b.ships) if (sunk(s)) cells(s).forEach(([x, y]) => { m[y * N + x] = 4; });
    return { m, left: b.ships.filter(s => !sunk(s)).map(s => s.l).sort((p, q) => q - p) };
  }
  return { N, FLEET, NAME, rnd, on, cells, box, at, canPlace, spots, random, valid, side, sunk, fire, view, cell: (x, y) => LET[x] + '-' + (y + 1), LET };
})();
