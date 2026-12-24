'use strict';
/* ═══════════════════════════════════════════════════════════════
 * САПЁР — движок: поле, открытие, 3BV, логический решатель
 * (поля «без угадывания» и подсказки с объяснением), зерно для поля дня.
 * Клетки — индексы i = y * w + x.
 * ═════════════════════════════════════════════════════════════ */
const MSE = (function () {
  'use strict';

  const LEVELS = {
    easy:   { name: 'Новичок',  w: 9,  h: 9,  n: 10 },
    medium: { name: 'Любитель', w: 16, h: 16, n: 40 },
    hard:   { name: 'Профи',    w: 30, h: 16, n: 99 }
  };
  const LIMITS = { wMin: 5, wMax: 40, hMin: 5, hMax: 40 };
  const maxMines = (w, h) => Math.max(1, w * h - 10);

  /* ── Случайные числа с зерном (mulberry32) и хеш строки ── */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  /* ── Соседи (кэш по размеру поля) ── */
  const NB = new Map();
  function nbs(w, h) {
    const key = w + 'x' + h;
    let a = NB.get(key);
    if (a) return a;
    a = new Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) l.push(yy * w + xx);
      }
      a[y * w + x] = Int32Array.from(l);
    }
    NB.set(key, a);
    return a;
  }

  /* ── Поле ── */
  function makeBoard(w, h, mine) {
    const N = w * h, nb = nbs(w, h), num = new Int8Array(N);
    let n = 0;
    for (let i = 0; i < N; i++) {
      if (mine[i]) { n++; num[i] = -1; continue; }
      let c = 0;
      for (const j of nb[i]) c += mine[j];
      num[i] = c;
    }
    return { w, h, n, mine, num, nb };
  }
  // мины равномерно среди разрешённых клеток; safe: 'open' — первый ход открывает область (3×3 без мин),
  // 'cell' — только сама клетка, 'none' — без защиты. Если для 'open' мало места — как 'cell'.
  function generate(w, h, n, rnd, first, safe) {
    const N = w * h, nb = nbs(w, h), banned = new Uint8Array(N);
    if (first >= 0 && safe !== 'none') {
      banned[first] = 1;
      if (safe === 'open' && N - 1 - nb[first].length >= n) for (const j of nb[first]) banned[j] = 1;
    }
    const pool = [];
    for (let i = 0; i < N; i++) if (!banned[i]) pool.push(i);
    n = Math.min(n, pool.length);
    const mine = new Uint8Array(N);
    for (let k = 0; k < n; k++) {
      const j = k + Math.floor(rnd() * (pool.length - k));
      const t = pool[k]; pool[k] = pool[j]; pool[j] = t;
      mine[pool[k]] = 1;
    }
    return makeBoard(w, h, mine);
  }

  // 3BV — наименьшее число щелчков, чтобы открыть поле без флагов: области нулей + числа вне их
  function bbbv(B) {
    const N = B.w * B.h, seen = new Uint8Array(N), st = [];
    let v = 0;
    for (let i = 0; i < N; i++) {
      if (B.mine[i] || B.num[i] !== 0 || seen[i]) continue;
      v++; seen[i] = 1; st.push(i);
      while (st.length) {
        const c = st.pop();
        for (const j of B.nb[c]) {
          if (seen[j] || B.mine[j]) continue;
          seen[j] = 1;
          if (B.num[j] === 0) st.push(j);
        }
      }
    }
    for (let i = 0; i < N; i++) if (!B.mine[i] && !seen[i]) v++;
    return v;
  }

  // открыть клетку i (с разливом по нулям). Флаги (mark 1) не открываются разливом. Возвращает открытые индексы.
  function reveal(B, open, mark, i) {
    const out = [];
    if (open[i] || (mark && mark[i] === 1)) return out;
    const st = [i];
    open[i] = 1; out.push(i);
    if (B.mine[i]) return out;
    while (st.length) {
      const c = st.pop();
      if (B.num[c] !== 0) continue;
      for (const j of B.nb[c]) {
        if (open[j] || B.mine[j] || (mark && mark[j] === 1)) continue;
        open[j] = 1; out.push(j);
        if (B.num[j] === 0) st.push(j);
      }
    }
    return out;
  }

  /* ═══ Логический решатель ═══
   * Знание: kn[i] = -1 неизвестно, 0 — безопасна (открыта или выведена), 1 — мина (выведена).
   * Ограничение — открытое число: среди неизвестных соседей ровно (число − известные мины) мин.
   * Приёмы по порядку: «число закрыто» (все мины найдены — остальное безопасно), «все закрытые — мины»,
   * пара чисел (разность множеств), перебор вариантов по связным участкам границы с учётом общего числа мин. */
  function Solver(B, open) {
    const N = B.w * B.h, kn = new Int8Array(N).fill(-1);
    for (let i = 0; i < N; i++) if (open[i]) kn[i] = 0;
    return { B, open, kn, N };
  }
  // неизвестные соседи и остаток мин у открытого числа i
  function cons(S, i) {
    const { B, kn } = S;
    const U = [];
    let m = 0;
    for (const j of B.nb[i]) { if (kn[j] < 0) U.push(j); else if (kn[j] === 1) m++; }
    return { U, v: B.num[i] - m };
  }
  const isCons = (S, i) => S.open[i] && S.B.num[i] > 0;

  // 1) одиночные правила
  function stepSingle(S, cand, safeFirst) {
    if (safeFirst) for (const i of cand) {
      if (!isCons(S, i)) continue;
      const c = cons(S, i);
      if (c.U.length && c.v === 0 && c.U.some(u => !S.open[u])) return { safe: c.U, mine: [], src: [i], rule: 'zero' };
    }
    for (const i of cand) {
      if (!isCons(S, i)) continue;
      const c = cons(S, i);
      if (!c.U.length) continue;
      if (c.v === 0) return { safe: c.U, mine: [], src: [i], rule: 'zero' };
      if (c.v === c.U.length) return { safe: [], mine: c.U, src: [i], rule: 'full' };
    }
    return null;
  }
  // 2) пара чисел: если у A на |A\B| мин больше, чем у B, — A\B мины, B\A безопасны
  function stepPair(S, frontier) {
    const { B } = S, w = B.w, h = B.h;
    for (const i of frontier) {
      const A = cons(S, i);
      if (!A.U.length) continue;
      const xi = i % w, yi = (i / w) | 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const x = xi + dx, y = yi + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const j = y * w + x;
        if (!isCons(S, j)) continue;
        const C = cons(S, j);
        if (!C.U.length) continue;
        const onlyA = A.U.filter(u => !C.U.includes(u)), onlyC = C.U.filter(u => !A.U.includes(u));
        if (onlyA.length + onlyC.length === 0 || onlyA.length === A.U.length) continue;   // нет пересечения — не пара
        if (A.v - C.v === onlyA.length && (onlyA.length || onlyC.length)) return { safe: onlyC, mine: onlyA, src: [i, j], rule: 'pair' };
      }
    }
    return null;
  }
  // 3) перебор: участки границы (неизвестные клетки рядом с числами), связанные общими числами
  function stepEnum(S, frontierCons, opts) {
    const { B, kn, N } = S;
    const LIM = (opts && opts.enumLimit) || 30, NODE = (opts && opts.nodeLimit) || 150000;
    // клетки границы
    const fIdx = new Int32Array(N).fill(-1), F = [];
    for (const i of frontierCons) for (const j of B.nb[i]) if (kn[j] < 0 && fIdx[j] < 0) { fIdx[j] = F.length; F.push(j); }
    if (!F.length) return countOnly(S);
    let known = 0, unknown = 0;
    for (let i = 0; i < N; i++) { if (kn[i] === 1) known++; else if (kn[i] < 0) unknown++; }
    const R = B.n - known, I = unknown - F.length;
    // компоненты (union-find по общим числам)
    const par = F.map((_, k) => k);
    const find = k => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
    for (const i of frontierCons) {
      let first = -1;
      for (const j of B.nb[i]) if (kn[j] < 0) { const k = fIdx[j]; if (first < 0) first = k; else { const a = find(first), b = find(k); if (a !== b) par[a] = b; } }
    }
    const groups = new Map();
    F.forEach((c, k) => { const r = find(k); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c); });
    const comps = [];
    for (const cells of groups.values()) {
      const comp = { cells, ok: false, ks: null, mineAt: null, safeAt: null, src: [] };
      if (cells.length <= LIM) enumComp(S, comp, frontierCons, NODE);
      comps.push(comp);
    }
    // возможные числа мин у каждого участка (неперебранный — любое от 0 до размера)
    const kset = comps.map(c => c.ok ? c.ks : rangeSet(0, c.cells.length));
    // для каждого участка — какие суммы дают остальные (свёртка), и проверка общего числа мин
    const sums = (skip) => {
      let cur = new Uint8Array(R + 1); cur[0] = 1;
      comps.forEach((c, k) => {
        if (k === skip) return;
        const nx = new Uint8Array(R + 1);
        for (let t = 0; t <= R; t++) if (cur[t]) for (const m of kset[k]) if (t + m <= R) nx[t + m] = 1;
        cur = nx;
      });
      return cur;
    };
    const feasibleK = (k, others) => { for (let t = 0; t <= R - k; t++) if (others[t] && R - k - t >= 0 && R - k - t <= I) return true; return false; };
    for (let k = 0; k < comps.length; k++) {
      const c = comps[k];
      if (!c.ok) continue;
      const others = sums(k);
      const feas = c.ks.filter(m => feasibleK(m, others));
      if (!feas.length) continue;                       // противоречие (не бывает при верном знании)
      const safe = [], mine = [];
      c.cells.forEach((cell, q) => {
        let canMine = false, canSafe = false;
        for (const m of feas) { if (c.mineAt[m] && c.mineAt[m][q]) canMine = true; if (c.safeAt[m] && c.safeAt[m][q]) canSafe = true; }
        if (!canMine) safe.push(cell); else if (!canSafe) mine.push(cell);
      });
      const usedCount = feas.length < c.ks.length;
      if (safe.length || mine.length) return { safe, mine, src: c.src, rule: usedCount ? 'count' : 'enum' };
    }
    // внутренние клетки (не рядом с числами): все безопасны или все мины по общему счёту
    if (I > 0) {
      const all = sums(-1);
      let minT = Infinity, maxT = -Infinity;
      for (let t = 0; t <= R; t++) if (all[t] && R - t >= 0 && R - t <= I) { minT = Math.min(minT, t); maxT = Math.max(maxT, t); }
      if (minT <= maxT) {
        const inner = [];
        for (let i = 0; i < N; i++) if (kn[i] < 0 && fIdx[i] < 0) inner.push(i);
        if (R - minT === 0 && R - maxT === 0) return { safe: inner, mine: [], src: [], rule: 'count' };
        if (R - minT === I && R - maxT === I) return { safe: [], mine: inner, src: [], rule: 'count' };
      }
    }
    return null;
  }
  // граница пуста: остались только внутренние клетки — решает счётчик мин
  function countOnly(S) {
    const { B, kn, N } = S;
    let known = 0; const inner = [];
    for (let i = 0; i < N; i++) { if (kn[i] === 1) known++; else if (kn[i] < 0) inner.push(i); }
    const R = B.n - known;
    if (!inner.length) return null;
    if (R === 0) return { safe: inner, mine: [], src: [], rule: 'count' };
    if (R === inner.length) return { safe: [], mine: inner, src: [], rule: 'count' };
    return null;
  }
  function rangeSet(a, b) { const r = []; for (let k = a; k <= b; k++) r.push(k); return r; }
  // перебор вариантов одного участка: для каждого числа мин m — в каких клетках мина бывает / не бывает
  function enumComp(S, comp, frontierCons, NODE) {
    const { B, kn } = S, cells = comp.cells, n = cells.length;
    const pos = new Map(); cells.forEach((c, q) => pos.set(c, q));
    // числа, касающиеся участка
    const cs = [];
    for (const i of frontierCons) {
      const vars = [];
      let m = 0;
      for (const j of B.nb[i]) { if (kn[j] < 0 && pos.has(j)) vars.push(pos.get(j)); else if (kn[j] === 1) m++; }
      if (vars.length) cs.push({ i, vars, need: B.num[i] - m, cur: 0, left: vars.length });
    }
    comp.src = cs.map(c => c.i);
    // порядок клеток: обход в ширину по связям — отсечения раньше
    const adj = cells.map(() => []);
    cs.forEach((c, k) => c.vars.forEach(q => adj[q].push(k)));
    const order = [], seen = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (seen[s]) continue;
      const qu = [s]; seen[s] = 1;
      while (qu.length) {
        const q = qu.shift(); order.push(q);
        for (const k of adj[q]) for (const r of cs[k].vars) if (!seen[r]) { seen[r] = 1; qu.push(r); }
      }
    }
    const val = new Int8Array(n).fill(-1);
    const mineAt = [], safeAt = [], ks = new Set();
    let nodes = 0, aborted = false, mines = 0;
    const rec = (d) => {
      if (aborted) return;
      if (++nodes > NODE) { aborted = true; return; }
      if (d === n) {
        ks.add(mines);
        if (!mineAt[mines]) { mineAt[mines] = new Uint8Array(n); safeAt[mines] = new Uint8Array(n); }
        for (let q = 0; q < n; q++) { if (val[q]) mineAt[mines][q] = 1; else safeAt[mines][q] = 1; }
        return;
      }
      const q = order[d];
      for (let v = 0; v <= 1; v++) {
        let ok = true;
        for (const k of adj[q]) {
          const c = cs[k];
          const cur = c.cur + v, left = c.left - 1;
          if (cur > c.need || cur + left < c.need) { ok = false; break; }
        }
        if (!ok) continue;
        val[q] = v; mines += v;
        for (const k of adj[q]) { cs[k].cur += v; cs[k].left--; }
        rec(d + 1);
        for (const k of adj[q]) { cs[k].cur -= v; cs[k].left++; }
        val[q] = -1; mines -= v;
        if (aborted) return;
      }
    };
    rec(0);
    if (aborted || !ks.size) return;
    comp.ok = true;
    comp.ks = [...ks].sort((a, b) => a - b);
    comp.mineAt = mineAt; comp.safeAt = safeAt;
  }

  // открытые числа с неизвестными соседями
  function frontierOf(S) {
    const { B, kn, open, N } = S, f = [];
    for (let i = 0; i < N; i++) {
      if (!open[i] || B.num[i] <= 0) continue;
      for (const j of B.nb[i]) if (kn[j] < 0) { f.push(i); break; }
    }
    return f;
  }
  // один логический шаг из текущего знания (без открытия клеток)
  function nextStep(S, opts) {
    const f = frontierOf(S);
    return stepSingle(S, f, opts && opts.safeFirst) || stepPair(S, f) || (opts && opts.noEnum ? null : stepEnum(S, f, opts));
  }

  /* ── Проверка «решается без угадывания» (от первого хода, с открытием выведенных клеток) ── */
  function solve(B, first, opts) {
    opts = opts || {};
    const N = B.w * B.h, open = new Uint8Array(N);
    const S = Solver(B, open);
    const openSafe = (i) => { for (const j of reveal(B, open, null, i)) { S.kn[j] = 0; } };
    if (B.mine[first]) return { ok: false, open, steps: 0, hard: 0 };
    openSafe(first);
    const total = N - B.n;
    let opened = () => { let c = 0; for (let i = 0; i < N; i++) if (open[i]) c++; return c; };
    let steps = 0, hard = 0;           // hard: 0 — только одиночные, 1 — пары, 2 — перебор, 3 — счёт мин
    const RANK = { zero: 0, full: 0, pair: 1, enum: 2, count: 3 };
    // быстрый цикл одиночных правил с очередью
    const queue = [];
    const pushAround = (i) => { queue.push(i); for (const j of B.nb[i]) if (open[j]) queue.push(j); };
    for (let i = 0; i < N; i++) if (open[i]) queue.push(i);
    for (;;) {
      while (queue.length) {
        const i = queue.pop();
        if (!isCons(S, i)) continue;
        const c = cons(S, i);
        if (!c.U.length) continue;
        if (c.v === 0) { for (const u of c.U) if (!open[u]) { const was = []; for (const j of reveal(B, open, null, u)) { S.kn[j] = 0; was.push(j); } was.forEach(pushAround); } steps++; }
        else if (c.v === c.U.length) { for (const u of c.U) { S.kn[u] = 1; pushAround(u); } steps++; }
      }
      if (opened() === total) return { ok: true, open, steps, hard };
      if (opts.deadline && Date.now() > opts.deadline) return { ok: false, open, steps, hard, timeout: true };
      const f = frontierOf(S);
      const st = stepPair(S, f) || (opts.maxRank !== undefined && opts.maxRank < 2 ? null : stepEnum(S, f, opts));
      if (!st || (opts.maxRank !== undefined && RANK[st.rule] > opts.maxRank)) return { ok: false, open, steps, hard };
      hard = Math.max(hard, RANK[st.rule]);
      steps++;
      for (const u of st.mine) { S.kn[u] = 1; pushAround(u); }
      for (const u of st.safe) if (!open[u]) { for (const j of reveal(B, open, null, u)) { S.kn[j] = 0; pushAround(j); } }
    }
  }

  /* ── Поле без угадывания: случайные поля, пока решатель не пройдёт от первого хода ──
   * Возвращает объект-генератор: next(budgetMs) — работает не дольше budgetMs, затем { done, board, tries }. */
  function noGuess(w, h, n, rnd, first, opts) {
    opts = opts || {};
    let tries = 0, board = null;
    return {
      get tries() { return tries; },
      next(budgetMs) {
        const t0 = Date.now();
        while (!board && Date.now() - t0 < budgetMs) {
          tries++;
          const B = generate(w, h, n, rnd, first, 'open');
          const r = solve(B, first, { deadline: opts.noDeadline ? 0 : Date.now() + 400, maxRank: opts.maxRank });
          if (r.ok) board = B;
        }
        return { done: !!board, board, tries };
      }
    };
  }

  /* ── Подсказка для игрока: что можно вывести из открытых чисел (флаги игрока не учитываются) ──
   * Возвращает { kind: 'safe' | 'mine' | 'wrongflag', cells, src, rule } — первый шаг, который игрок ещё не сделал,
   * или null, если логикой дальше не пройти. */
  function hint(B, open, mark, opts) {
    const S = Solver(B, open);
    opts = Object.assign({ safeFirst: true }, opts || {});
    for (let guard = 0; guard < 4000; guard++) {
      const st = nextStep(S, opts);
      if (!st) return null;
      // неверный флаг на выведенной безопасной клетке — сначала про него
      const wrong = st.safe.filter(u => mark[u] === 1);
      if (wrong.length) return { kind: 'wrongflag', cells: wrong, src: st.src, rule: st.rule };
      const newSafe = st.safe.filter(u => !open[u]);
      if (newSafe.length) return { kind: 'safe', cells: newSafe, mines: st.mine, src: st.src, rule: st.rule };
      const newMine = st.mine.filter(u => mark[u] !== 1);
      if (newMine.length) return { kind: 'mine', cells: newMine, src: st.src, rule: st.rule };
      // всё это игрок уже знает — запомнить и искать дальше
      for (const u of st.mine) S.kn[u] = 1;
      for (const u of st.safe) S.kn[u] = 0;
    }
    return null;
  }

  // проверка, что из открытого можно вывести (для тестов): не противоречит ли вывод правде
  function checkStep(B, st) {
    for (const u of st.safe || []) if (B.mine[u]) return false;
    for (const u of st.mine || []) if (!B.mine[u]) return false;
    return true;
  }

  // упаковка поля в строку (сохранение партии): мины — битами в base64
  function packBits(arr) {
    let s = '';
    for (let i = 0; i < arr.length; i += 6) { let v = 0; for (let k = 0; k < 6; k++) v |= (arr[i + k] ? 1 : 0) << k; s += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[v]; }
    return s;
  }
  function unpackBits(s, n) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', out = new Uint8Array(n);
    for (let c = 0; c < s.length; c++) { const v = A.indexOf(s[c]); if (v < 0) return null; for (let k = 0; k < 6; k++) { const i = c * 6 + k; if (i < n) out[i] = (v >> k) & 1; } }
    return out;
  }

  return { LEVELS, LIMITS, maxMines, rng, hashStr, nbs, makeBoard, generate, bbbv, reveal, solve, noGuess, hint, Solver, nextStep, checkStep, packBits, unpackBits };
})();
