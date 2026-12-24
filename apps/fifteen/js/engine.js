'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Пятнашки — движок: раскладки (решаемость, перемешивание, зерно), ходы (в т. ч. сдвиг нескольких
 * плиток), эвристика «манхэттен + linear conflict» и решатели:
 *   • IDA* — оптимальный (3×3 — всегда, 4×4 — с ограничением по времени);
 *   • взвешенный IDA* (f = g + w·h) — быстрый запасной для 4×4, решение длиннее оптимального;
 *   • послойный — любой размер: ряд, столбец, ряд… (поиск в ширину по плитке или паре плиток,
 *     собранные клетки не трогаются), остаток 3×3 — оптимально. Решение находится всегда.
 * Без DOM: тот же код работает в Node (тесты), в основном потоке и в Web Worker (решатель).
 * Ход везде — индекс клетки, куда уходит пустая клетка (плитка оттуда едет на место пустой).
 * ═════════════════════════════════════════════════════════════ */
function FifteenEngine() {
  'use strict';
  const SIZES = [3, 4, 5, 6];
  const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();

  /* ── Случайность: зерно → mulberry32 (одинаково на всех устройствах) ── */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {                       // FNV-1a
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function randomSeed() {
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; } catch (e) { return (Math.random() * 4294967296) >>> 0; }
  }

  /* ── Таблицы поля n×n: ряд/столбец клетки, соседи, ряд/столбец цели плитки ── */
  const TBL = {};
  function tables(n) {
    if (TBL[n]) return TBL[n];
    const N = n * n, row = new Int8Array(N), col = new Int8Array(N), nb = new Array(N), gr = new Int8Array(N), gc = new Int8Array(N);
    for (let i = 0; i < N; i++) { row[i] = (i / n) | 0; col[i] = i % n; }
    for (let i = 0; i < N; i++) {
      const a = [];
      if (row[i] > 0) a.push(i - n);
      if (col[i] < n - 1) a.push(i + 1);
      if (row[i] < n - 1) a.push(i + n);
      if (col[i] > 0) a.push(i - 1);
      nb[i] = a;
    }
    for (let v = 1; v < N; v++) { gr[v] = row[v - 1]; gc[v] = col[v - 1]; }   // плитка v стоит на месте v − 1
    const dist = new Int8Array(N * N);            // dist[v·N + i] — манхэттен плитки v в клетке i
    for (let v = 1; v < N; v++) for (let i = 0; i < N; i++) dist[v * N + i] = Math.abs(gr[v] - row[i]) + Math.abs(gc[v] - col[i]);
    return (TBL[n] = { n, N, row, col, nb, gr, gc, dist });
  }

  /* ── Поле ── */
  function goal(n) { const N = n * n, a = new Array(N); for (let i = 0; i < N - 1; i++) a[i] = i + 1; a[N - 1] = 0; return a; }
  function isSolved(c) { const L = c.length; for (let i = 0; i < L - 1; i++) if (c[i] !== i + 1) return false; return c[L - 1] === 0; }
  function validCells(c, n) {
    if (!Array.isArray(c) || !SIZES.includes(n) || c.length !== n * n) return false;
    const seen = new Uint8Array(n * n);
    for (const v of c) { if (!Number.isInteger(v) || v < 0 || v >= n * n || seen[v]) return false; seen[v] = 1; }
    return true;
  }
  function inversions(c) {
    let inv = 0;
    for (let i = 0; i < c.length; i++) { const a = c[i]; if (a) for (let j = i + 1; j < c.length; j++) if (c[j] && c[j] < a) inv++; }
    return inv;
  }
  // Решаемость: нечётная ширина — число инверсий чётное; чётная — чётна сумма инверсий и номера ряда
  // пустой клетки, считая снизу с нуля (пустая в нижнем ряду — инверсий должно быть чётное число).
  function isSolvable(c, n) {
    const inv = inversions(c);
    if (n % 2) return inv % 2 === 0;
    return (inv + n - 1 - Math.floor(c.indexOf(0) / n)) % 2 === 0;
  }
  function inPlaceCount(c) { let k = 0; for (let i = 0; i < c.length - 1; i++) if (c[i] === i + 1) k++; return k; }

  /* ── Эвристика: манхэттен + linear conflict ──
   * Плитки ряда, чья цель в этом же ряду, должны прийти к цели в нужном порядке; если порядок нарушен,
   * кому-то придётся выйти из ряда и вернуться (+2 хода). Минимум «выходящих» = k − длина наибольшей
   * возрастающей подпоследовательности их целевых столбцов. Так же для столбцов. Оценка не завышает. */
  const SEQ = new Int8Array(8), LIS = new Int8Array(8);
  function lineConflict(k) {
    let best = 0;
    for (let i = 0; i < k; i++) {
      let l = 1; const s = SEQ[i];
      for (let j = 0; j < i; j++) if (SEQ[j] < s && LIS[j] >= l) l = LIS[j] + 1;
      LIS[i] = l; if (l > best) best = l;
    }
    return 2 * (k - best);
  }
  function rowLC(b, n, r, gr, gc) {
    let k = 0; const base = r * n;
    for (let c = 0; c < n; c++) { const t = b[base + c]; if (t && gr[t] === r) SEQ[k++] = gc[t]; }
    return k > 1 ? lineConflict(k) : 0;
  }
  function colLC(b, n, c, gr, gc) {
    let k = 0;
    for (let r = 0; r < n; r++) { const t = b[r * n + c]; if (t && gc[t] === c) SEQ[k++] = gr[t]; }
    return k > 1 ? lineConflict(k) : 0;
  }
  function manhattan(c, n) {
    const { row, col, gr, gc } = tables(n);
    let s = 0;
    for (let i = 0; i < c.length; i++) { const t = c[i]; if (t) s += Math.abs(gr[t] - row[i]) + Math.abs(gc[t] - col[i]); }
    return s;
  }
  function linearConflict(c, n) {
    const { gr, gc } = tables(n);
    let s = 0;
    for (let i = 0; i < n; i++) s += rowLC(c, n, i, gr, gc) + colLC(c, n, i, gr, gc);
    return s;
  }
  const heuristic = (c, n) => manhattan(c, n) + linearConflict(c, n);

  /* ── Перемешивание: равномерно по решаемым раскладкам, затем отбор «хорошо перемешанных» ──
   * Случайная перестановка; если нерешаема — меняем местами две плитки (это делает её решаемой и
   * сохраняет равномерность). Отбрасываем почти собранные: мало плиток не на месте или малая оценка. */
  const MIX = { 3: { h: 12, keep: 2, opt: 16 }, 4: { h: 33, keep: 3 }, 5: { h: 69, keep: 3 }, 6: { h: 125, keep: 3 } };
  function scramble(n, seed) {
    const R = rng(seed), N = n * n;
    let a = null;
    for (let attempt = 0; attempt < 500; attempt++) {
      a = goal(n);
      for (let i = N - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
      if (!isSolvable(a, n)) {
        let i = 0; while (!a[i]) i++;
        let j = i + 1; while (!a[j]) j++;
        const t = a[i]; a[i] = a[j]; a[j] = t;
      }
      const m = MIX[n];
      if (!isSolved(a) && inPlaceCount(a) <= m.keep && heuristic(a, n) >= m.h && (!m.opt || ida(a, n).path.length >= m.opt)) return a;
    }
    return a;
  }

  /* ── Ходы ── */
  const neighbors = n => tables(n).nb;
  // Тап по клетке idx: если она в одном ряду или столбце с пустой, все плитки между ними едут на шаг к
  // пустой. Возвращает последовательность одиночных ходов (позиции пустой клетки) или null.
  function lineMoves(c, n, idx) {
    const z = c.indexOf(0);
    if (idx === z || idx < 0 || idx >= n * n) return null;
    let step;
    if (Math.floor(idx / n) === Math.floor(z / n)) step = idx > z ? 1 : -1;
    else if (idx % n === z % n) step = idx > z ? n : -n;
    else return null;
    const out = [];
    for (let p = z + step; ; p += step) { out.push(p); if (p === idx) break; }
    return out;
  }
  // Направление, куда едет плитка: 0 — вверх, 1 — вправо, 2 — вниз, 3 — влево.
  // Едет плитка, соседняя с пустой с противоположной стороны; ход — её клетка, иначе −1.
  function dirMove(c, n, dir) {
    const z = c.indexOf(0), r = Math.floor(z / n), k = z % n;
    if (dir === 0) return r < n - 1 ? z + n : -1;
    if (dir === 1) return k > 0 ? z - 1 : -1;
    if (dir === 2) return r > 0 ? z - n : -1;
    if (dir === 3) return k < n - 1 ? z + 1 : -1;
    return -1;
  }
  // Куда поедет плитка из клетки p в пустую z (0 вверх, 1 вправо, 2 вниз, 3 влево)
  function moveDir(n, z, p) { return p === z + n ? 0 : p === z - 1 ? 1 : p === z - n ? 2 : 3; }
  const adjacent = (n, a, b) => (Math.abs(a - b) === n) || (Math.abs(a - b) === 1 && Math.floor(a / n) === Math.floor(b / n));
  // Применить ходы к копии поля; неверный ход (не сосед пустой) — null
  function applyMoves(c, n, moves) {
    const b = c.slice(); let z = b.indexOf(0);
    for (const p of moves) {
      if (!Number.isInteger(p) || p < 0 || p >= b.length || !adjacent(n, z, p)) return null;
      b[z] = b[p]; b[p] = 0; z = p;
    }
    return b;
  }

  // Таблицы конфликтов для 4×4: линия из 4 клеток по 4 бита → готовое значение (строится один раз, ~0,5 МБ)
  let LC4 = null;
  function lc4Tables() {
    if (LC4) return LC4;
    const { gr, gc } = tables(4), R = new Uint8Array(4 << 16), C = new Uint8Array(4 << 16);
    for (let line = 0; line < 4; line++) for (let key = 0; key < 65536; key++) {
      let k = 0, m = 0;
      for (let i = 0; i < 4; i++) { const t = (key >> (12 - 4 * i)) & 15; if (t && gr[t] === line) SEQ[k++] = gc[t]; }
      R[(line << 16) | key] = k > 1 ? lineConflict(k) : 0;
      for (let i = 0; i < 4; i++) { const t = (key >> (12 - 4 * i)) & 15; if (t && gc[t] === line) SEQ[m++] = gr[t]; }
      C[(line << 16) | key] = m > 1 ? lineConflict(m) : 0;
    }
    return (LC4 = { R, C });
  }

  // сумма конфликтов 4×4 по таблицам (для проверки таблиц в тестах)
  function lcTable4(c) {
    const { R, C } = lc4Tables();
    let s = 0;
    for (let i = 0; i < 4; i++) {
      s += R[(i << 16) | (c[i * 4] << 12) | (c[i * 4 + 1] << 8) | (c[i * 4 + 2] << 4) | c[i * 4 + 3]];
      s += C[(i << 16) | (c[i] << 12) | (c[i + 4] << 8) | (c[i + 8] << 4) | c[i + 12]];
    }
    return s;
  }

  /* ── IDA* по манхэттену + linear conflict ──
   * weight = 1 — оптимальное решение; weight > 1 — взвешенный поиск (f = g + w·h): во много раз быстрее,
   * решение длиннее. Ограничения: deadline (момент now()) и maxNodes. Прервано — null. */
  function ida(cells, n, opts) {
    opts = opts || {};
    const { N, nb, row, col, gr, gc, dist } = tables(n);
    const w = opts.weight || 1, deadline = opts.deadline || Infinity, maxNodes = opts.maxNodes || Infinity;
    const b = Uint8Array.from(cells), lr = new Int8Array(n), lcol = new Int8Array(n), path = [];
    // конфликты линии: для 4×4 — из таблицы по 4 плиткам линии (ключ 16 бит), иначе — подсчётом
    const T4 = n === 4 ? lc4Tables() : null, TR = T4 && T4.R, TC = T4 && T4.C;
    const colL = T4 ? a => TC[(a << 16) | (b[a] << 12) | (b[a + 4] << 8) | (b[a + 8] << 4) | b[a + 12]] : a => colLC(b, n, a, gr, gc);
    const rowL = T4 ? a => { const s = a << 2; return TR[(a << 16) | (b[s] << 12) | (b[s + 1] << 8) | (b[s + 2] << 4) | b[s + 3]]; } : a => rowLC(b, n, a, gr, gc);
    let z = b.indexOf(0), md = manhattan(b, n), lc = 0, nodes = 0, stop = false;
    for (let i = 0; i < n; i++) { lr[i] = rowL(i); lcol[i] = colL(i); lc += lr[i] + lcol[i]; }
    function dfs(g, bound, prev) {
      const h = md + lc, f = g + w * h;
      if (f > bound) return f;
      if (h === 0) return -1;
      if ((++nodes & 2047) === 0 && (nodes > maxNodes || now() > deadline)) { stop = true; return Infinity; }
      let min = Infinity;
      const ns = nb[z];
      for (let k = 0; k < ns.length; k++) {
        const p = ns[k];
        if (p === prev) continue;
        const t = b[p], oz = z, horiz = row[p] === row[oz], lc0 = lc;
        const d = dist[t * N + oz] - dist[t * N + p];
        let a1, a2, o1, o2;
        b[oz] = t; b[p] = 0; z = p;
        if (horiz) {          // плитка сменила столбец: пересчитать конфликты двух столбцов
          a1 = col[p]; a2 = col[oz]; o1 = lcol[a1]; o2 = lcol[a2];
          const v1 = colL(a1), v2 = colL(a2);
          lcol[a1] = v1; lcol[a2] = v2; lc += v1 + v2 - o1 - o2;
        } else {              // сменила ряд — двух рядов
          a1 = row[p]; a2 = row[oz]; o1 = lr[a1]; o2 = lr[a2];
          const v1 = rowL(a1), v2 = rowL(a2);
          lr[a1] = v1; lr[a2] = v2; lc += v1 + v2 - o1 - o2;
        }
        md += d;
        path.push(p);
        const r = dfs(g + 1, bound, oz);
        if (r === -1) return -1;
        path.pop();
        md -= d; lc = lc0;
        if (horiz) { lcol[a1] = o1; lcol[a2] = o2; } else { lr[a1] = o1; lr[a2] = o2; }
        b[p] = t; b[oz] = 0; z = oz;
        if (stop) return Infinity;
        if (r < min) min = r;
      }
      return min;
    }
    let bound = w * (md + lc);
    for (;;) {
      const r = dfs(0, bound, -1);
      if (r === -1) return { path: path.slice(), nodes, optimal: w === 1 };
      if (stop || r === Infinity) return null;
      bound = r;
    }
  }

  /* ── Послойный решатель ── */
  // Поиск в ширину: довести плитку v до клетки target, не заходя пустой клеткой в locked.
  // Состояние — (клетка плитки, клетка пустой). Возвращает ходы или null.
  function bfsTile(b, n, v, target, locked) {
    const { N, nb } = tables(n);
    const start = b.indexOf(v) * N + b.indexOf(0);
    if (((start / N) | 0) === target) return [];
    const prev = new Int32Array(N * N).fill(-1), q = new Int32Array(N * N);
    let qh = 0, qt = 0;
    prev[start] = start; q[qt++] = start;
    while (qh < qt) {
      const s = q[qh++], t = (s / N) | 0, z = s % N, ns = nb[z];
      for (let k = 0; k < ns.length; k++) {
        const p = ns[k];
        if (locked[p]) continue;
        const t2 = p === t ? z : t, s2 = t2 * N + p;
        if (prev[s2] !== -1) continue;
        prev[s2] = s;
        if (t2 === target) return backtrack(prev, s2, start, N);
        q[qt++] = s2;
      }
    }
    return null;
  }
  // То же для пары плиток (a → ta, c → tc): последние две клетки ряда или столбца ставятся вместе
  function bfsPair(b, n, a, ta, c, tc, locked) {
    const { N, nb } = tables(n);
    const NN = N * N, start = (b.indexOf(a) * N + b.indexOf(c)) * N + b.indexOf(0);
    if (b[ta] === a && b[tc] === c) return [];
    const prev = new Int32Array(NN * N).fill(-1), q = new Int32Array(NN * N);
    let qh = 0, qt = 0;
    prev[start] = start; q[qt++] = start;
    while (qh < qt) {
      const s = q[qh++], pa = (s / NN) | 0, pc = ((s / N) | 0) % N, z = s % N, ns = nb[z];
      for (let k = 0; k < ns.length; k++) {
        const p = ns[k];
        if (locked[p]) continue;
        const pa2 = p === pa ? z : pa, pc2 = p === pc ? z : pc, s2 = (pa2 * N + pc2) * N + p;
        if (prev[s2] !== -1) continue;
        prev[s2] = s;
        if (pa2 === ta && pc2 === tc) return backtrack(prev, s2, start, N);
        q[qt++] = s2;
      }
    }
    return null;
  }
  // ходы из цепочки состояний: позиция пустой клетки — остаток от деления на N
  function backtrack(prev, s, start, N) {
    const out = [];
    while (s !== start) { out.push(s % N); s = prev[s]; }
    return out.reverse();
  }

  // Ряд r0 (столбцы c0…) и столбец c0 (ряды r0…) по очереди, пока не останется квадрат stopAt×stopAt;
  // его решает small(sub, k) — по умолчанию IDA* (для 3×3 оптимально и мгновенно). colFirst — у квадрата
  // сначала столбец. В ряду первые плитки ставятся по одной, последние две — парой. Возвращает ходы.
  function solveLayered(cells, n, opts) {
    opts = opts || {};
    const N = n * n, b = cells.slice(), locked = new Uint8Array(N), moves = [];
    const stopAt = Math.max(3, Math.min(n, opts.stopAt || 3));
    let z = b.indexOf(0);
    const apply = path => { for (const p of path) { b[z] = b[p]; b[p] = 0; z = p; moves.push(p); } };
    const placeLine = targets => {
      for (let i = 0; i < targets.length - 2; i++) {
        const tg = targets[i], path = bfsTile(b, n, tg + 1, tg, locked);
        if (!path) throw new Error('layered: tile ' + (tg + 1));
        apply(path); locked[tg] = 1;
      }
      const ta = targets[targets.length - 2], tc = targets[targets.length - 1];
      const path = bfsPair(b, n, ta + 1, ta, tc + 1, tc, locked);
      if (!path) throw new Error('layered: pair ' + (ta + 1) + ',' + (tc + 1));
      apply(path); locked[ta] = locked[tc] = 1;
    };
    let r0 = 0, c0 = 0;
    while (n - r0 > stopAt || n - c0 > stopAt) {
      const tg = [];
      const h = n - r0, w = n - c0;
      if (h > w || (h === w && !opts.colFirst)) { for (let c = c0; c < n; c++) tg.push(r0 * n + c); placeLine(tg); r0++; }
      else { for (let r = r0; r < n; r++) tg.push(r * n + c0); placeLine(tg); c0++; }
    }
    // остаток — квадрат k×k в правом нижнем углу: перенумеровать плитки и решить как отдельную головоломку
    const k = n - r0, sub = new Array(k * k);
    for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) {
      const v = b[(r0 + r) * n + c0 + c];
      sub[r * k + c] = v ? (Math.floor((v - 1) / n) - r0) * k + ((v - 1) % n - c0) + 1 : 0;
    }
    const small = opts.small || ((s, kk) => ida(s, kk).path);
    apply(small(sub, k).map(p => (r0 + Math.floor(p / k)) * n + c0 + p % k));
    return shorten(cells, moves);
  }

  // Убрать петли: если позиция повторилась, ходы между двумя её появлениями лишние
  function shorten(cells, path) {
    const b = cells.slice(), key = () => String.fromCharCode.apply(null, b);
    let z = b.indexOf(0);
    const out = [], keys = [key()], seen = new Map([[keys[0], 0]]);
    for (const p of path) {
      b[z] = b[p]; b[p] = 0; z = p;
      const kk = key(), at = seen.get(kk);
      if (at !== undefined) {
        while (out.length > at) { out.pop(); seen.delete(keys.pop()); }
      } else { out.push(p); keys.push(kk); seen.set(kk, out.length); }
    }
    return out;
  }

  /* ── Решение из позиции: { path, optimal, method } ──
   * 3×3 — IDA*: оптимально и мгновенно. 4×4 — IDA* (оптимум) в пределах optMs; не успел — быстрый поиск
   * quick4. 5×5, 6×6 — послойный в четырёх вариантах (ряд или столбец первым; остаток 3×3 оптимально
   * или 4×4 быстрым поиском), берётся кратчайшее. Позиция должна быть решаемой. */
  function solve(cells, n, opts) {
    opts = opts || {};
    if (isSolved(cells)) return { path: [], optimal: true, method: 'solved' };
    if (n === 3) return { path: ida(cells, 3).path, optimal: true, method: 'ida' };
    const fastMs = opts.fastMs === undefined ? 400 : opts.fastMs;
    if (n === 4) {
      const optMs = opts.optMs === undefined ? 1500 : opts.optMs;
      if (optMs > 0) { const r = ida(cells, 4, { deadline: now() + optMs }); if (r) return { path: r.path, optimal: true, method: 'ida' }; }
      return quick4(cells, fastMs);
    }
    let best = null;
    for (const stopAt of [3, 4]) for (const colFirst of [false, true]) {
      if (stopAt === 4 && !(fastMs > 0)) continue;
      const small = stopAt === 4 ? (s, k) => quick4(s, fastMs / 4).path : null;
      const p = solveLayered(cells, n, { colFirst, stopAt, small });
      if (!best || p.length < best.path.length) best = { path: p, optimal: false, method: 'layered' };
    }
    return best;
  }
  // 4×4 без гарантии оптимума: послойный (два порядка) и взвешенный IDA* (w = 1,5, не успел — w = 2)
  // в пределах ms — берётся кратчайшее. w = 1,5 в среднем на ~13 % длиннее оптимума.
  function quick4(cells, ms) {
    let best = null;
    for (const colFirst of [false, true]) {
      const p = solveLayered(cells, 4, { colFirst });
      if (!best || p.length < best.path.length) best = { path: p, optimal: false, method: 'layered' };
    }
    if (ms > 0) {
      const t0 = now();
      const r = ida(cells, 4, { weight: 1.5, deadline: t0 + ms * 0.7 }) || ida(cells, 4, { weight: 2, deadline: t0 + ms });
      if (r) { const p = shorten(cells, r.path); if (p.length < best.path.length) best = { path: p, optimal: false, method: 'wida' }; }
    }
    return best;
  }

  /* ── План подсказок ──
   * Решение кэшируется: пока игрок ходит по плану, следующая подсказка — следующий ход плана (мгновенно);
   * каждый ход по подсказке сокращает остаток плана, поэтому «подсказка за подсказкой» всегда доводит до
   * сборки. Свернул с плана — план не подходит к позиции и считается заново. */
  const keyOf = c => c.join(',');
  function makePlan(cells, res) { return { key: keyOf(cells), moves: res.path.slice(), i: 0, optimal: !!res.optimal, method: res.method || '' }; }
  function planNext(plan, cells) { return plan && plan.i < plan.moves.length && plan.key === keyOf(cells) ? plan.moves[plan.i] : -1; }
  function planAdvance(plan, before, p, after) {
    if (planNext(plan, before) !== p) return false;
    plan.i++; plan.key = keyOf(after);
    return true;
  }
  const planLeft = plan => (plan ? plan.moves.length - plan.i : 0);

  return {
    SIZES, rng, hash, randomSeed, tables, goal, isSolved, validCells, inversions, isSolvable, inPlaceCount,
    manhattan, linearConflict, heuristic, scramble, MIX, neighbors, lineMoves, dirMove, moveDir, adjacent, applyMoves,
    lcTable4, ida, bfsTile, bfsPair, solveLayered, shorten, solve, quick4, keyOf, makePlan, planNext, planAdvance, planLeft
  };
}
const F15 = FifteenEngine();
