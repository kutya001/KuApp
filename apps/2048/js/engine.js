'use strict';
/* ═══════════════════════════════════════════════════════════════
 * 2048 — движок без DOM (проверяется в Node: tests/test_engine.js).
 * Поле n×n — одномерный массив степеней двойки: 0 — пусто, 1 — «2», 2 — «4», … 11 — «2048».
 * Направления (как в прежней версии): 0 — вверх, 1 — вправо, 2 — вниз, 3 — влево.
 * ═════════════════════════════════════════════════════════════ */
const E2048 = (() => {
  const SIZES = [3, 4, 5, 6];
  // цели по размеру поля (степени двойки): на 3×3 больше 1024 собрать нельзя в принципе
  const TARGETS = { 3: [7, 8, 9, 10], 4: [9, 10, 11, 12, 13], 5: [10, 11, 12, 13, 14], 6: [11, 12, 13, 14, 15] };
  const DEF_TARGET = { 3: 8, 4: 11, 5: 11, 6: 11 };
  const value = e => (e > 0 ? 2 ** e : 0);

  // Линии поля для хода: индексы клеток, первая — у стены, к которой едут плитки
  const lineCache = {};
  function lines(n, dir) {
    const key = n * 4 + dir;
    if (lineCache[key]) return lineCache[key];
    const res = [];
    for (let a = 0; a < n; a++) {
      const line = [];
      for (let b = 0; b < n; b++) {
        let r, c;
        if (dir === 0) { r = b; c = a; }               // вверх: столбец a от верхней стены
        else if (dir === 2) { r = n - 1 - b; c = a; }  // вниз: от нижней стены
        else if (dir === 3) { r = a; c = b; }          // влево: строка a от левой стены
        else { r = a; c = n - 1 - b; }                 // вправо: от правой стены
        line.push(r * n + c);
      }
      res.push(line);
    }
    return (lineCache[key] = res);
  }

  // Сдвиг одной линии по правилам оригинала (индекс 0 — стена, к которой едут плитки):
  // плитки едут до упора, одинаковые пары сливаются в порядке от стены, плитка, полученная
  // слиянием, в этом ходу больше не сливается ([2,2,2,2] → [4,4], а не [8]).
  // Возвращает новую линию, очки (сумма новых плиток), куда уехала каждая плитка и позиции слияний.
  function slideLine(src) {
    const len = src.length, out = new Array(len).fill(0), to = new Array(len).fill(-1), merged = [];
    let k = -1, open = false, gained = 0;   // open — плитка out[k] ещё может принять пару
    for (let i = 0; i < len; i++) {
      const e = src[i];
      if (!e) continue;
      if (open && out[k] === e) { out[k] = e + 1; gained += value(e + 1); merged.push(k); open = false; }
      else { out[++k] = e; open = true; }
      to[i] = k;
    }
    return { out, to, merged, gained };
  }

  // Ход целиком. Исходное поле не меняется. paths — пути плиток для анимации
  // (merge: плитка участвовала в слиянии и исчезает), born — плитки, рождённые слиянием.
  function move(cells, n, dir) {
    const res = { cells: cells.slice(), moved: false, gained: 0, merges: 0, paths: [], born: [] };
    for (const line of lines(n, dir)) {
      const src = line.map(i => cells[i]);
      const s = slideLine(src);
      for (let b = 0; b < n; b++) {
        res.cells[line[b]] = s.out[b];
        if (!src[b]) continue;
        const to = line[s.to[b]];
        if (to !== line[b]) res.moved = true;
        res.paths.push({ from: line[b], to, merge: s.merged.includes(s.to[b]) });
      }
      if (s.merged.length) res.moved = true;
      for (const k of s.merged) res.born.push({ at: line[k], e: s.out[k] });
      res.merges += s.merged.length;
      res.gained += s.gained;
    }
    return res;
  }

  // Есть ли ход: пустая клетка или две одинаковые соседние плитки
  function canMove(cells, n) {
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const e = cells[r * n + c];
      if (!e) return true;
      if (c + 1 < n && cells[r * n + c + 1] === e) return true;
      if (r + 1 < n && cells[(r + 1) * n + c] === e) return true;
    }
    return false;
  }

  /* ── Случайность ──
   * Новая плитка зависит от зерна партии, номера хода и поля после сдвига (MurmurHash3 → mulberry32).
   * Поэтому «отменить и повторить тот же ход» даёт ту же плитку — отмена не перебрасывает удачу,
   * а другой ход даёт независимый случай. */
  const rotl = (x, r) => (x << r) | (x >>> (32 - r));
  function fmix(h) {
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16; return h >>> 0;
  }
  function hashState(seed, salt, cells) {
    let h = seed >>> 0, len = 0;
    const word = w => {
      let k = Math.imul(w | 0, 0xcc9e2d51); k = rotl(k, 15); k = Math.imul(k, 0x1b873593);
      h ^= k; h = rotl(h, 13); h = (Math.imul(h, 5) + 0xe6546b64) | 0; len++;
    };
    word(salt); word(cells.length);
    for (let i = 0; i < cells.length; i++) word(cells[i]);
    return fmix(h ^ len);
  }
  function rng(a) {
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Новая плитка: случайная пустая клетка, «2» с вероятностью 90 %, «4» — 10 %
  function spawn(cells, seed, salt) {
    const empty = [];
    for (let i = 0; i < cells.length; i++) if (!cells[i]) empty.push(i);
    if (!empty.length) return null;
    const r = rng(hashState(seed, salt, cells));
    const at = empty[Math.floor(r() * empty.length)];
    return { at, e: r() < 0.9 ? 1 : 2 };
  }
  // Начальное поле: две случайные плитки
  function newBoard(n, seed) {
    const cells = new Array(n * n).fill(0);
    for (let k = 0; k < 2; k++) { const s = spawn(cells, seed, 0); cells[s.at] = s.e; }
    return cells;
  }
  const maxExp = cells => cells.reduce((m, e) => (e > m ? e : m), 0);
  const randomSeed = () => {
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] >>> 0; } catch (e) { return (Math.random() * 4294967296) >>> 0; }
  };
  // Проверка поля из хранилища: n×n целых степеней 0…40, хотя бы одна плитка
  function validCells(c, n) {
    return Array.isArray(c) && c.length === n * n && c.every(e => Number.isInteger(e) && e >= 0 && e <= 40) && c.some(e => e > 0);
  }

  return { SIZES, TARGETS, DEF_TARGET, value, lines, slideLine, move, canMove, hashState, rng, spawn, newBoard, maxExp, randomSeed, validCells };
})();
