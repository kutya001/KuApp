'use strict';
/* Тогуз коргоол: правила. Работает на странице, в фоновом потоке компьютера и в «Школе логики», поэтому всё — внутри одной функции.
 *
 * Как играем (так решено):
 * — у каждого 9 лунок и казан, в лунках по 9 коргоолов, всего 162. Ходят по очереди.
 * — Ход: взять все коргоолы из своей лунки и раскладывать по одному против часовой стрелки; первый — в ту же лунку. Если в лунке был один, он переходит в следующую.
 * — Последний упал в лунку соперника и там стало чётное число — все они в казан ходившего.
 * — Там стало ровно три — лунка становится тузом ходившего, эти три уходят в его казан. Туз один за партию; нельзя в девятой лунке соперника и под тем же номером, что туз соперника:
 *   тогда просто ничего не происходит. Всё, что дальше падает в туз, сразу уходит в казан его хозяина, поэтому туз всегда пуст и ходить из него нельзя.
 * — Больше половины (82) — победа, 81 : 81 — ничья. Ходить нечем — оставшиеся коргоолы достаются тому, на чьей стороне лежат, партия кончается.
 * — Защита от бесконечной партии: одна и та же позиция в третий раз — тоже конец, остаток делится так же.
 *
 * Позиция — один массив чисел: лунки 0…n−1 — первого, n…2n−1 — второго (по ходу раскладки), дальше казаны K0 и K1, тузы T0 и T1 (номер лунки, −1 — ещё нет, −2 — играем без туза) и чей ход.
 * Размер доски любой: на маленьких досках учится «Школа логики». Ход m — номер своей лунки с нуля; запись хода — цифра с единицы. */
const makeToguz = function () {
  const size = a => a.length - 5 >> 1, turn = a => a[a.length - 1], kaz = (a, s) => a[a.length - 5 + s], tuz = (a, s) => a[a.length - 3 + s], copy = a => a.slice();
  /** Начало: n лунок по k коргоолов. tuz = false — без туза. */
  const start = (n = 9, k = 9, tuz = true) => { const a = new Int16Array(2 * n + 5); a.fill(k, 0, 2 * n); a[2 * n + 2] = a[2 * n + 3] = tuz ? -1 : -2; return a; };
  /** Своя позиция: лунки первого и второго (каждый считает свои слева направо), казаны, тузы (номер лунки на стороне соперника с нуля), чей ход. */
  const make = (me, foe, o = {}) => { const n = me.length, t = o.tuz || [-1, -1]; return Int16Array.from([...me, ...foe, ...(o.kaz || [0, 0]), t[0] < 0 ? t[0] : n + t[0], t[1], o.s || 0]); };
  const total = a => { let v = 0; for (let i = 0; i < a.length - 3; i++) v += a[i]; return v; }, side = (a, s) => { const n = size(a); let v = 0; for (let i = s * n; i < s * n + n; i++) v += a[i]; return v; };
  const legal = a => { const n = size(a), o = turn(a) * n, l = []; for (let i = 0; i < n; i++) if (a[o + i]) l.push(i); return l; };
  /** Сделать ход прямо в массиве. Возвращает, сколько ушло в казан ходившего в конце хода (взятие или туз). */
  function step(a, m) {
    const n = a.length - 5 >> 1, N = 2 * n, S = N + 4, s = a[S]; let i = s * n + m, c = a[i], got = 0; const t0 = a[N + 2], t1 = a[N + 3]; a[i] = 0; if (c === 1) i = i + 1 === N ? 0 : i + 1;
    for (; ;) { if (i === t0) a[N]++; else if (i === t1) a[N + 1]++; else a[i]++; if (!--c) break; if (++i === N) i = 0; }
    if ((i >= n) === (s === 0) && i !== t0 && i !== t1) {
      const v = a[i]; if (!(v & 1)) got = v; else if (v === 3 && a[N + 2 + s] === -1 && i % n !== n - 1 && !(a[N + 3 - s] >= 0 && a[N + 3 - s] % n === i % n)) { got = 3; a[N + 2 + s] = i; }
      if (got) { a[i] = 0; a[N + s] += got; }
    }
    a[S] = 1 - s; return got;
  }
  const after = (a, m) => { const b = copy(a); step(b, m); return b; };
  /** Ход по шагам, для показа: way — куда падает каждый коргоол, last — куда упал последний, take — сколько взято, tuz — лунка стала тузом. */
  function look(a, m) {
    const n = size(a), from = turn(a) * n + m, c = a[from], way = []; for (let k = 0, i = c === 1 ? from + 1 : from; k < c; k++, i++) way.push(i % (2 * n));
    const b = copy(a), take = step(b, m), s = turn(a); return { from, way, last: way[way.length - 1], take, tuz: take > 0 && tuz(b, s) !== tuz(a, s), b };
  }
  /** Кончилась ли партия: null или { win: 0 | 1 | −1, k: [казаны с остатком], why }. force — закончить сейчас, разделив остаток. */
  function over(a, force) {
    const half = total(a) / 2, k = [kaz(a, 0), kaz(a, 1)], end = why => ({ win: k[0] > k[1] ? 0 : k[1] > k[0] ? 1 : -1, k, why });
    if (k[0] > half || k[1] > half) return end('большинство'); if (k[0] === half && k[1] === half) return end('поровну'); if (!force && legal(a).length) return null;
    k[0] += side(a, 0); k[1] += side(a, 1); return end(force ? 'повтор' : 'нет ходов');
  }

  /* ── Партия: { a — позиция, m: [записи ходов], over, win, why, legal, seen }. Вся партия — это запись ходов ── */
  const key = a => a.join(), game = (n, k, t) => { const a = start(n, k, t); return { a, m: [], seen: { [key(a)]: 1 }, over: false, win: -1, why: '', legal: legal(a) }; };
  function play(g, m) {
    step(g.a, m); g.m.push(String(m + 1)); g.legal = legal(g.a); const k = key(g.a), e = over(g.a, (g.seen[k] = (g.seen[k] || 0) + 1) > 2); if (!e) return;
    const n = size(g.a); if (e.why === 'нет ходов' || e.why === 'повтор') { g.a.fill(0, 0, 2 * n); g.a[2 * n] = e.k[0]; g.a[2 * n + 1] = e.k[1]; } g.over = true; g.win = e.win; g.why = e.why; g.legal = [];
  }
  /** Сдаётся тот, чей ход. */
  const resign = g => { g.m.push('-'); g.over = true; g.win = 1 - turn(g.a); g.why = 'сдача'; g.legal = []; };
  /** Партия по записи «5382…»; невозможный ход → null. */
  function replay(list, n, k, t) { if (typeof list !== 'string' || list.length > 3000) return null; const g = game(n, k, t); for (const c of list) { if (g.over) return null; if (c === '-') resign(g); else { const m = c.charCodeAt(0) - 49; if (!g.legal.includes(m)) return null; play(g, m); } } return g; }
  return { size, turn, kaz, tuz, copy, start, make, total, side, legal, step, after, look, over, key, game, play, resign, replay };
};
const Toguz = makeToguz();
if (typeof module !== 'undefined') module.exports = { makeToguz };
