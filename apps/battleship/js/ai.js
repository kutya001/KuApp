'use strict';
/* Компьютер. Получает только Sea.view(): отметки и длины целых кораблей, — подглядеть ему нечего.
 *   лёгкий  — стреляет наугад и часто бросает раненый корабль;
 *   обычный — ищет наугад, раненого добивает;
 *   сложный — считает, сколькими способами в каждую клетку могли бы встать оставшиеся корабли, и бьёт в самую вероятную;
 *             свой флот прячет: большие корабли теснит, чтобы одиночным осталось больше открытой воды. */
const SeaAI = (() => {
  const N = 10;
  function aim(v, lvl, rand = Math.random) {
    const { m, left } = v, any = a => a[Math.floor(rand() * a.length)], open = [], free = [], shut = new Set();
    m.forEach((c, i) => { if (!c) free.push(i); else if (c === 2) open.push(i); });
    for (const i of open) for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = i % N + dx, y = (i / N | 0) + dy; if (x >= 0 && y >= 0 && x < N && y < N) shut.add(y * N + x); }   // углом корабли не касаются
    const ok = free.filter(i => !shut.has(i)), can = i => (m[i] === 0 && !shut.has(i)) || m[i] === 2;
    if (open.length && !(lvl === 'easy' && rand() < .6)) {
      if (lvl === 'hard') return best(chances(can, left, open), ok, any);
      const step = open.length > 1 ? [open[1] - open[0]] : [1, N], next = [];
      for (const d of step) for (const [from, k] of [[open[0], -d], [open[open.length - 1], d]]) {
        const j = from + k, row = d === 1 ? (j / N | 0) === (from / N | 0) : true;
        if (row && j >= 0 && j < N * N && !m[j]) next.push(j);
      }
      return any(next.length ? next : ok);
    }
    if (lvl === 'hard') return best(chances(can, left, null), ok, any);
    return any(lvl === 'easy' || !ok.length ? free : ok);
  }
  /** Вес клетки — число положений оставшихся кораблей, которые её занимают. open — раненые клетки: тогда годятся только положения, где они все. */
  function chances(can, left, open) {
    const w = Array(N * N).fill(0), n = {};
    for (const l of left) n[l] = (n[l] || 0) + 1;
    for (const l in n) for (const d of l > 1 ? [1, N] : [1]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if ((d === 1 ? x : y) + +l > N) continue;
      const c = Array.from({ length: +l }, (_, k) => y * N + x + k * d);
      if (!c.every(can) || open && !(+l > open.length && open.every(i => c.includes(i)))) continue;
      // раненый добиваем только с соседней клетки: через пробел может стоять уже другой корабль
      c.forEach((i, k) => { if (!open || m1(open, c[k - 1]) || m1(open, c[k + 1])) w[i] += n[l]; });
    }
    return w;
  }
  const m1 = (open, i) => i !== undefined && open.includes(i);
  function best(w, ok, any) { const top = Math.max(...ok.map(i => w[i])); return any(ok.filter(i => w[i] === top)); }
  /** Расстановка компьютера. Сложный из сорока случайных берёт ту, где после больших кораблей остаётся больше всего свободной воды. */
  function fleet(lvl) {
    if (lvl !== 'hard') return Sea.random();
    const water = f => { const b = Sea.side(f); for (const s of b.ships) if (s.l > 1) Sea.cells(s).forEach(([x, y]) => Sea.fire(b, x, y)); return b.m.filter(c => !c).length; };
    let top = null, most = -1;
    for (let k = 0; k < 40; k++) { const f = Sea.random(), n = water(f); if (n > most) { most = n; top = f; } }
    return top;
  }
  return { aim, fleet };
})();
