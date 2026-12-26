'use strict';
/* Стоянка 6×6: разбор уровня, свободный ход, решатель. Без холста — этим же кодом пользуется проверка.
 * Уровень — 36 букв построчно: «.» — пусто, A — красный грузовик, остальные буквы — машины. Машина: { l — длина, v — стоит вдоль столбца, k — номер ряда, p — место вдоль ряда }. */
const Park = (() => {
  const N = 6, OUT = N - 2;
  function parse(s) {
    if (typeof s !== 'string' || !/^[.A-Z]{36}$/.test(s)) throw new Error('Не уровень'); const cars = [];
    for (const c of [...new Set(s)].filter(c => c !== '.').sort()) {
      const at = [...s].flatMap((q, i) => q === c ? [i] : []), l = at.length, d = at[1] - at[0], v = d === N, k = v ? at[0] % N : at[0] / N | 0;
      if (l < 2 || l > 3 || !(v || d === 1) || at.some((q, i) => q !== at[0] + i * d) || !v && (at[l - 1] / N | 0) !== k) throw new Error('Машина стоит криво');
      cars.push({ l, v, k, p: v ? at[0] / N | 0 : at[0] % N });
    }
    if (!cars.length || !s.includes('A') || cars[0].v || cars[0].l !== 2) throw new Error('Нет красного грузовика'); return cars;
  }
  const fill = (cars, pos, g) => { g.fill(-1); for (let i = 0; i < cars.length; i++) { const c = cars[i], d = c.v ? N : 1; let q = c.v ? pos[i] * N + c.k : c.k * N + pos[i]; for (let j = 0; j < c.l; j++, q += d) g[q] = i; } return g; };
  /** Поставлены ли машины без наложений и внутри стоянки. */
  const valid = (cars, pos) => { const g = new Set(); return cars.length === pos.length && cars.every((c, i) => { if (!Number.isInteger(pos[i]) || pos[i] < 0 || pos[i] > N - c.l) return false; for (let j = 0; j < c.l; j++) { const q = c.v ? (pos[i] + j) * N + c.k : c.k * N + pos[i] + j; if (g.has(q)) return false; g.add(q); } return true; }); };
  /** Докуда машина i может доехать: [меньшее, большее место]. */
  function range(cars, pos, i) { const g = fill(cars, pos, new Int8Array(36)), c = cars[i], at = q => g[c.v ? q * N + c.k : c.k * N + q]; let a = pos[i], b = pos[i]; while (a > 0 && at(a - 1) < 0) a--; while (b + c.l < N && at(b + c.l) < 0) b++; return [a, b]; }
  /** Кратчайшее решение: список ходов [машина, новое место]; null — решения нет. Любой проезд одной машины — один ход. */
  function solve(cars, pos) {
    const n = cars.length, W = cars.map((_, i) => 5 ** i), key = p => { let s = 0; for (let i = 0; i < n; i++) s += p[i] * W[i]; return s; }, g = new Int8Array(36), p = pos.slice(), s0 = key(p), seen = new Map([[s0, null]]); let q = [s0]; if (pos[0] === OUT) return [];
    while (q.length) {
      const nx = [];
      for (const s of q) {
        for (let i = 0, r = s; i < n; i++) { p[i] = r % 5; r = (r - p[i]) / 5; } fill(cars, p, g);
        for (let i = 0; i < n; i++) {
          const c = cars[i], d = c.v ? N : 1, b = c.v ? c.k : c.k * N;
          for (const e of [-1, 1]) for (let a = p[i] + e; a >= 0 && a + c.l <= N && g[b + (e < 0 ? a : a + c.l - 1) * d] < 0; a += e) {
            const t = s + (a - p[i]) * W[i]; if (seen.has(t)) continue; seen.set(t, [s, i, a]);
            if (!i && a === OUT) { const out = []; for (let u = t, m; (m = seen.get(u)); u = m[0]) out.push([m[1], m[2]]); return out.reverse(); } nx.push(t);
          }
        }
      }
      q = nx;
    }
    return null;
  }
  /** Тот же уровень вверх ногами: в гонке знакомая стоянка выглядит иначе. */
  const flip = s => { let r = ''; for (let y = N - 1; y >= 0; y--) r += s.slice(y * N, y * N + N); return r; };
  const stars = (moves, min) => moves <= min ? 3 : moves <= Math.ceil(min * 1.5) ? 2 : 1;
  return { N, OUT, parse, valid, range, solve, flip, stars };
})();
