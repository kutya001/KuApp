'use strict';
/* Деревянные блоки без холста: доска 9×9, фигуры, раздача, очки. Клетка доски: 0 — пусто, 1…4 — порода дерева.
 * Раздача зависит только от зерна, её номера и доски: в гонке у обоих одни и те же фигуры, пока они помещаются. */
const Wood = (() => {
  const N = 9, RAW = ['1', '11', '1/1', '111', '1/1/1', '1111', '1/1/1/1', '11111', '1/1/1/1/1', '11/11', '10/11', '01/11', '11/10', '11/01', '100/111', '001/111', '111/100', '111/001', '10/10/11', '01/01/11', '11/10/10', '11/01/01',
    '110/011', '011/110', '10/11/01', '01/11/10', '010/111', '111/010', '10/11/10', '01/11/01', '100/100/111', '001/001/111', '111/100/100', '111/001/001', '010/111/010', '101/111', '111/101', '11/10/11', '11/01/11', '10/01', '01/10', '111/010/010', '010/010/111', '11/11/11', '111/111', '111/111/111'];
  const SHAPES = RAW.map((s, id) => { const c = s.split('/').flatMap((r, y) => [...r].flatMap((q, x) => q === '1' ? [[x, y]] : [])); return { id, c, w: s.indexOf('/') < 0 ? s.length : s.indexOf('/'), h: s.split('/').length, n: c.length }; });
  const UNITS = []; for (let i = 0; i < N; i++) { UNITS.push(Array.from({ length: N }, (_, k) => i * N + k), Array.from({ length: N }, (_, k) => k * N + i), Array.from({ length: N }, (_, k) => ((i / 3 | 0) * 3 + (k / 3 | 0)) * N + i % 3 * 3 + k % 3)); }
  const fits = (b, s, x, y) => x >= 0 && y >= 0 && x + s.w <= N && y + s.h <= N && s.c.every(([a, d]) => !b[(y + d) * N + x + a]);
  const anywhere = (b, s) => { for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (fits(b, s, x, y)) return [x, y]; return null; };
  const full = b => UNITS.filter(u => u.every(i => b[i]));
  function put(b, s, x, y, k) { const r = b.slice(); for (const [a, d] of s.c) r[(y + d) * N + x + a] = k; const u = full(r), cells = [...new Set(u.flat())]; return { full: r, b: cells.length ? r.map((v, i) => cells.includes(i) ? 0 : v) : r, cells, units: u.length }; }
  /** Можно ли поставить все фигуры по очереди (перебор с пределом — раздача должна быть мгновенной). */
  function solvable(b, l, lim) { if (!l.length) return true; for (let k = 0; k < l.length; k++) { const s = SHAPES[l[k]], rest = l.filter((_, i) => i !== k); for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (fits(b, s, x, y)) { if (--lim.n < 0) return false; if (solvable(put(b, s, x, y, 1).b, rest, lim)) return true; } } return false; }
  /** Вес фигуры: чем дальше партия, тем больше крупных и неудобных, меньше мелочи. */
  const weight = (s, i) => { const t = Math.min(1, i / 45); return s.n === 1 ? .5 : s.n <= 3 ? 1.5 - t * .7 : s.n === 4 ? 1.35 : s.n === 5 ? .55 + t * .5 : s.n === 6 ? .3 + t * .35 : .2 + t * .35; };
  /** Тройка номер i. Пока возможно, все три ставятся по очереди; позже это соблюдается не всегда, но одна фигура помещается непременно. */
  function deal(b, seed, i, rnd) {
    const r = rnd(seed + i * 7919 | 0), W = SHAPES.map(s => weight(s, i)), sum = W.reduce((a, v) => a + v, 0), one = () => { let t = r() * sum, k = 0; while ((t -= W[k]) > 0 && k < W.length - 1) k++; return k; }, kind = r() < Math.max(.35, 1 - i / 60); let some = null;
    for (let n = 0; n < 40; n++) { const l = [one(), one(), one()]; if (!l.some(k => anywhere(b, SHAPES[k]))) continue; if (!kind) return l; some = some || l; if (solvable(b, l, { n: 400 })) return l; }
    if (some) return some; const ok = SHAPES.filter(s => anywhere(b, s)); return ok.length ? [ok[r.int(ok.length)].id, one(), one()] : [0, 0, 0];
  }
  /** Очки за ход: клетка — 1; линии и квадраты: 18 за один, 54 за два, 108 за три…; серия ходов подряд прибавляет по 25 %, не больше чем вдвое; чистая доска — 100. */
  const points = (s, units, streak, clean) => s.n + (units ? Math.round(9 * units * (units + 1) * (1 + .25 * Math.min(4, streak - 1))) : 0) + (clean ? 100 : 0);
  const stuck = (b, tray) => !tray.some(k => k != null && anywhere(b, SHAPES[k]));
  return { N, SHAPES, UNITS, fits, anywhere, put, full, solvable, deal, points, stuck };
})();
