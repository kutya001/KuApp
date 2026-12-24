'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ДВИЖОК СУДОКУ — одна функция-фабрика без внешних зависимостей: та же
 * функция работает и в основном потоке, и в фоновом Web Worker (через toString).
 *  • версии: классика 9×9, мини 6×6, диагональ, гипер, пазл (фигурные блоки), киллер;
 *  • генерация с заданным зерном (судоку дня и уровни кампании одинаковы на всех устройствах);
 *  • единственность решения — перебор с выбором клетки с наименьшим числом вариантов;
 *  • сложность — по приёмам, которые нужны для решения «как человек»
 *    (1 — одиночки, 2 — указывающие группы, 3 — пары, 4 — тройки, X-Wing, Y-Wing, рыба-меч, 5 — сложнее);
 *  • подсказки — тот же логический решатель: следующий шаг с объяснением.
 * ═════════════════════════════════════════════════════════════ */
function SudokuEngine() {
  'use strict';
  const GEN_VERSION = 1;

  /* ── ГСЧ с зерном (mulberry32) и хеш строки ── */
  function rngOf(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261 >>> 0;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  const ri = (rng, n) => Math.floor(rng() * n);
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  const POP = new Uint8Array(1024);
  for (let m = 1; m < 1024; m++) POP[m] = POP[m >> 1] + (m & 1);
  const lowDigit = m => 31 - Math.clz32(m & -m);
  const digitsOf = m => { const r = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) r.push(d); return r; };

  /* ── Версии ── */
  const VARIANTS = {
    classic: { id: 'classic', n: 9, bh: 3, bw: 3 },
    mini:    { id: 'mini',    n: 6, bh: 2, bw: 3 },
    diag:    { id: 'diag',    n: 9, bh: 3, bw: 3, diag: true },
    hyper:   { id: 'hyper',   n: 9, bh: 3, bw: 3, hyper: true },
    jigsaw:  { id: 'jigsaw',  n: 9, jigsaw: true },
    killer:  { id: 'killer',  n: 9, bh: 3, bw: 3, killer: true }
  };
  const HYPER_WINDOWS = [[1, 1], [1, 5], [5, 1], [5, 5]];

  function boxRegions(n, bh, bw) {
    const r = new Int8Array(n * n), per = n / bw;
    for (let i = 0; i < n * n; i++) r[i] = (((i / n) | 0) / bh | 0) * per + ((i % n) / bw | 0);
    return r;
  }
  function nbrs4(i, n) {
    const r = (i / n) | 0, c = i % n, out = [];
    if (r > 0) out.push(i - n); if (r < n - 1) out.push(i + n);
    if (c > 0) out.push(i - 1); if (c < n - 1) out.push(i + 1);
    return out;
  }

  /* Геометрия: области (строки, столбцы, блоки/фигуры, диагонали, окна, клетки-суммы),
   * соседи клетки и пары пересекающихся областей (для «указывающих групп»). */
  function makeGeo(vid, regions, cages) {
    const v = VARIANTS[vid], n = v.n, N2 = n * n;
    if (!regions) regions = boxRegions(n, v.bh, v.bw);
    const units = [], kinds = [], idx = [];
    const add = (cells, kind, k) => { units.push(Int16Array.from(cells)); kinds.push(kind); idx.push(k); };
    const seq = f => Array.from({ length: n }, (_, k) => f(k));
    for (let r = 0; r < n; r++) add(seq(c => r * n + c), 'row', r);
    for (let c = 0; c < n; c++) add(seq(r => r * n + c), 'col', c);
    for (let g = 0; g < n; g++) { const cs = []; for (let i = 0; i < N2; i++) if (regions[i] === g) cs.push(i); add(cs, v.jigsaw ? 'shape' : 'box', g); }
    if (v.diag) { add(seq(k => k * n + k), 'diag', 0); add(seq(k => k * n + n - 1 - k), 'diag', 1); }
    if (v.hyper) HYPER_WINDOWS.forEach(([r0, c0], k) => {
      const cs = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cs.push((r0 + r) * n + c0 + c);
      add(cs, 'win', k);
    });
    const cageOf = new Int16Array(N2).fill(-1), cageList = [];
    if (cages) cages.forEach((cg, k) => {
      const cells = Array.from(cg.cells).sort((a, b) => a - b);
      cells.forEach(i => { cageOf[i] = k; });
      cageList.push({ sum: cg.sum, cells, unit: units.length });
      add(cells, 'cage', k);
    });
    const cellUnits = Array.from({ length: N2 }, () => []);
    units.forEach((u, k) => u.forEach(i => cellUnits[i].push(k)));
    const peers = [];
    for (let i = 0; i < N2; i++) {
      const s = new Set();
      for (const k of cellUnits[i]) for (const j of units[k]) if (j !== i) s.add(j);
      peers.push(Int16Array.from([...s].sort((a, b) => a - b)));
    }
    // пересечения «настоящих» областей (в каждой есть все цифры) из двух и более клеток
    const inter = [];
    for (let a = 0; a < units.length; a++) {
      if (kinds[a] === 'cage') continue;
      for (let b = 0; b < units.length; b++) {
        if (a === b || kinds[b] === 'cage') continue;
        const setB = new Set(units[b]), common = Array.from(units[a]).filter(i => setB.has(i));
        if (common.length >= 2 && common.length < units[a].length) inter.push([a, b, common]);
      }
    }
    // правило 45: строки, столбцы, блоки и полосы из 2–3 соседних строк (столбцов) — сумма каждой известна;
    // клетки-суммы, лежащие внутри целиком, дают известную часть, остальное — «торчащие» клетки внутри и снаружи
    const r45 = [];
    if (cageList.length) {
      const group = (us, label) => {
        const inG = new Uint8Array(N2), seen = new Set(), inn = [], out = [];
        for (const u of us) for (const i of units[u]) inG[i] = 1;
        let inside = 0, outSum = 0;
        for (const u of us) for (const i of units[u]) {
          const c = cageOf[i];
          if (c < 0 || seen.has(c)) continue;
          seen.add(c);
          const cg = cageList[c];
          if (cg.cells.every(j => inG[j])) inside += cg.sum;
          else { outSum += cg.sum; for (const j of cg.cells) (inG[j] ? inn : out).push(j); }
        }
        if (inn.length) r45.push({ units: us, label, total: 45 * us.length, inside, outSum, inn, out });
      };
      for (let u = 0; u < units.length; u++) if (kinds[u] === 'row' || kinds[u] === 'col' || kinds[u] === 'box') group([u], null);
      for (const kind of ['row', 'col']) {
        const base = kinds.indexOf(kind);
        for (let len = 2; len <= 3; len++) for (let a = 0; a + len <= n; a++) {
          const us = []; for (let q = 0; q < len; q++) us.push(base + a + q);
          const span = `${a + 1}–${a + len}`;
          group(us, kind === 'row' ? ['строках ' + span, 'строк ' + span, 'строки ' + span] : ['столбцах ' + span, 'столбцов ' + span, 'столбцы ' + span]);
        }
      }
    }
    return { vid, v, n, N2, ALL: ((1 << n) - 1) << 1, regions, units, kinds, idx,
             cellUnits: cellUnits.map(a => Int16Array.from(a)), peers, inter, cageOf, cages: cageList, r45 };
  }

  /* ── Клетки-суммы: какие цифры возможны, если в k свободных клетках нужно набрать s,
   *    а цифры used уже стоят (таблица заполняется по мере надобности) ── */
  const COMBOS = [];
  for (let m = 2; m < 1024; m += 2) {
    let s = 0; for (let d = 1; d <= 9; d++) if (m & (1 << d)) s += d;
    const k = POP[m]; (COMBOS[k] = COMBOS[k] || [])[s] = (COMBOS[k][s] || []); COMBOS[k][s].push(m);
  }
  const ALLOW = new Uint16Array(10 * 46 * 512).fill(0xFFFF);
  function cageAllow(k, s, used) {
    if (k <= 0 || s <= 0 || s > 45) return 0;
    const key = (k * 46 + s) * 512 + (used >> 1);
    let v = ALLOW[key];
    if (v !== 0xFFFF) return v;
    v = 0;
    const list = COMBOS[k] && COMBOS[k][s];
    if (list) for (const m of list) if (!(m & used)) v |= m;
    ALLOW[key] = v;
    return v;
  }
  const combosFor = (k, s, used) => ((COMBOS[k] && COMBOS[k][s]) || []).filter(m => !(m & used));

  /* ── Перебор: число решений (до limit), случайный порядок цифр для генерации,
   *    предел узлов cap (count = −1 — не досчитали). Решения копируются.
   *    В каждом узле: клетка с наименьшим числом вариантов, а если таких нет —
   *    «скрытая одиночка» в области; цифра, которой некуда встать, — сразу тупик.
   *    allow — необязательные допустимые цифры клеток (например, выводы логического решателя). ── */
  function search(geo, grid, limit, rng, cap, allow) {
    const { N2, ALL, units, kinds, cellUnits, cageOf, cages } = geo;
    const g = Uint8Array.from(grid), um = new Uint16Array(units.length);
    for (let i = 0; i < N2; i++) {
      const d = g[i]; if (!d) continue;
      const b = 1 << d;
      for (const u of cellUnits[i]) { if (um[u] & b) return { count: 0, sols: [], nodes: 0 }; um[u] |= b; }
    }
    const nc = cages.length, cSum = new Int16Array(nc), cLeft = new Int8Array(nc), cU = new Int16Array(nc);
    for (let c = 0; c < nc; c++) {
      cU[c] = cages[c].unit; cSum[c] = cages[c].sum;
      for (const i of cages[c].cells) { if (g[i]) cSum[c] -= g[i]; else cLeft[c]++; }
      if (cLeft[c] === 0 ? cSum[c] !== 0 : cageAllow(cLeft[c], cSum[c], um[cU[c]]) === 0) return { count: 0, sols: [], nodes: 0 };
    }
    const full = [];
    for (let u = 0; u < units.length; u++) if (kinds[u] !== 'cage') full.push(u);
    const cand = new Uint16Array(N2), sols = [];
    let left = 0, count = 0, nodes = 0, capped = false;
    for (let i = 0; i < N2; i++) if (!g[i]) left++;
    function rec() {
      if (left === 0) { count++; sols.push(Uint8Array.from(g)); return count >= limit; }
      if (cap && ++nodes > cap) { capped = true; return true; }
      let cell = -1, bc = 99;
      for (let i = 0; i < N2; i++) {
        if (g[i]) continue;
        const cu = cellUnits[i]; let m = 0;
        for (let k = 0; k < cu.length; k++) m |= um[cu[k]];
        m = ALL & ~m;
        if (allow) m &= allow[i];
        const c = cageOf[i];
        if (c >= 0) m &= cageAllow(cLeft[c], cSum[c], um[cU[c]]);
        cand[i] = m;
        if (!m) return false;
      }
      // клетки-суммы с 2–3 свободными клетками: цифра клетки должна дополняться цифрами соседей по сумме
      for (let c = 0; c < nc; c++) {
        const k = cLeft[c];
        if (k < 2) continue;
        const cs = cages[c].cells, s = cSum[c], e = [];
        for (let q = 0; q < cs.length; q++) if (!g[cs[q]]) e.push(cs[q]);
        if (k > 3) {                                   // большие: комбинации, цифры которых есть где поставить
          let uni = 0;
          for (let q = 0; q < k; q++) uni |= cand[e[q]];
          const list = COMBOS[k] && COMBOS[k][s];
          let ok = 0;
          if (list) for (let q = 0; q < list.length; q++) {
            const m = list[q];
            if ((m & um[cU[c]]) || (m & ~uni)) continue;
            let fit = true;
            for (let z = 0; z < k; z++) if (!(cand[e[z]] & m)) { fit = false; break; }
            if (fit) ok |= m;
          }
          if (!ok) return false;
          for (let q = 0; q < k; q++) { const m = cand[e[q]] & ok; if (!m) return false; cand[e[q]] = m; }
          continue;
        }
        if (k === 2) {
          const x = e[0], y = e[1], mx = cand[x], my = cand[y];
          let nx = 0, ny = 0;
          for (let d = 1; d <= 9; d++) {
            if (!(mx & (1 << d))) continue;
            const o = s - d;
            if (o >= 1 && o <= 9 && o !== d && (my & (1 << o))) { nx |= 1 << d; ny |= 1 << o; }
          }
          if (!nx) return false;
          cand[x] = nx; cand[y] = ny;
        } else {
          const x = e[0], y = e[1], z = e[2], mx = cand[x], my = cand[y], mz = cand[z];
          let nx = 0, ny = 0, nz = 0;
          for (let a = 1; a <= 9; a++) {
            if (!(mx & (1 << a))) continue;
            for (let b = 1; b <= 9; b++) {
              if (b === a || !(my & (1 << b))) continue;
              const o = s - a - b;
              if (o >= 1 && o <= 9 && o !== a && o !== b && (mz & (1 << o))) { nx |= 1 << a; ny |= 1 << b; nz |= 1 << o; }
            }
          }
          if (!nx) return false;
          cand[x] = nx; cand[y] = ny; cand[z] = nz;
        }
      }
      for (let i = 0; i < N2; i++) {
        if (g[i]) continue;
        const pc = POP[cand[i]];
        if (pc < bc) { bc = pc; cell = i; if (pc < 2) break; }
      }
      let mask = cand[cell];
      if (bc > 1) {
        for (let q = 0; q < full.length; q++) {
          const u = full[q], cs = units[u], placed = um[u];
          let once = 0, twice = 0;
          for (let k = 0; k < cs.length; k++) { const i = cs[k]; if (g[i]) continue; const m = cand[i]; twice |= once & m; once |= m; }
          if ((once | placed) !== ALL) return false;
          const hs = once & ~twice & ~placed;
          if (hs) {
            const b = hs & -hs;
            for (let k = 0; k < cs.length; k++) if (!g[cs[k]] && (cand[cs[k]] & b)) { cell = cs[k]; break; }
            mask = b;
            break;
          }
        }
      }
      const list = [];
      for (let d = 1; d <= 9; d++) if (mask & (1 << d)) list.push(d);
      if (rng && list.length > 1) shuffle(list, rng);
      const cu = cellUnits[cell], c = cageOf[cell];
      left--;
      for (const d of list) {
        const b = 1 << d;
        for (let q = 0; q < cu.length; q++) um[cu[q]] |= b;
        if (c >= 0) { cSum[c] -= d; cLeft[c]--; }
        g[cell] = d;
        if (rec()) return true;
        for (let q = 0; q < cu.length; q++) um[cu[q]] ^= b;
        if (c >= 0) { cSum[c] += d; cLeft[c]++; }
      }
      g[cell] = 0;
      left++;
      return false;
    }
    rec();
    return { count: capped ? -1 : count, sols, nodes };
  }

  /* ── Пазл: фигурные блоки — из обычных блоков 3×3 обменами соседних клеток
   *    (фигуры остаются связными и не вытягиваются в «змейку») ── */
  function connected(reg, id, n) {
    let start = -1, total = 0;
    for (let i = 0; i < n * n; i++) if (reg[i] === id) { total++; if (start < 0) start = i; }
    if (start < 0) return false;
    const seen = new Uint8Array(n * n), st = [start]; seen[start] = 1; let cnt = 0;
    while (st.length) {
      const i = st.pop(); cnt++;
      for (const j of nbrs4(i, n)) if (!seen[j] && reg[j] === id) { seen[j] = 1; st.push(j); }
    }
    return cnt === total;
  }
  function perimeter(reg, id, n) {
    let p = 0;
    for (let i = 0; i < n * n; i++) {
      if (reg[i] !== id) continue;
      const r = (i / n) | 0, c = i % n;
      if (r === 0 || reg[i - n] !== id) p++;
      if (r === n - 1 || reg[i + n] !== id) p++;
      if (c === 0 || reg[i - 1] !== id) p++;
      if (c === n - 1 || reg[i + 1] !== id) p++;
    }
    return p;
  }
  function genRegions(rng) {
    const n = 9, reg = boxRegions(9, 3, 3);
    let done = 0;
    for (let t = 0; t < 6000 && done < 140; t++) {
      const a = ri(rng, 81), nb = nbrs4(a, n), b = nb[ri(rng, nb.length)];
      const A = reg[a], B = reg[b];
      if (A === B) continue;
      // обмен: a уходит в фигуру B, а клетка c из B, соседняя с A (не b), — в A
      const cs = [];
      for (let i = 0; i < 81; i++) if (reg[i] === B && i !== b && nbrs4(i, n).some(j => reg[j] === A && j !== a)) cs.push(i);
      if (!cs.length) continue;
      const c = cs[ri(rng, cs.length)];
      reg[a] = B; reg[c] = A;
      if (connected(reg, A, n) && connected(reg, B, n) && perimeter(reg, A, n) <= 18 && perimeter(reg, B, n) <= 18) done++;
      else { reg[a] = A; reg[c] = B; }
    }
    return reg;
  }

  /* ═══ Логический решатель: приёмы с объяснениями ═══ */
  const TECH = {
    nsingle:  { tier: 1, name: 'Последний кандидат' },
    hsingle:  { tier: 1, name: 'Скрытая одиночка' },
    cage:     { tier: 2, name: 'Комбинации суммы' },
    cagelock: { tier: 2, name: 'Обязательная цифра суммы' },
    rule45:   { tier: 2, name: 'Правило 45' },
    pointing: { tier: 2, name: 'Указывающая группа' },
    claiming: { tier: 2, name: 'Блок и линия' },
    rule45m:  { tier: 3, name: 'Правило 45 для полосы' },
    npair:    { tier: 3, name: 'Голая пара' },
    hpair:    { tier: 3, name: 'Скрытая пара' },
    ntriple:  { tier: 4, name: 'Голая тройка' },
    htriple:  { tier: 4, name: 'Скрытая тройка' },
    xwing:    { tier: 4, name: 'X-Wing' },
    ywing:    { tier: 4, name: 'Y-Wing' },
    swordfish:{ tier: 4, name: 'Рыба-меч' }
  };
  const TIER_NAMES = ['', 'лёгкий', 'средний', 'сложный', 'эксперт', 'за гранью'];
  const LINE_KINDS = { row: 1, col: 1 };
  const BLOCK_KINDS = { box: 1, shape: 1, win: 1, diag: 1 };

  // названия областей: предложный и родительный падежи
  function unitName(geo, u, cas) {
    const k = geo.kinds[u], no = geo.idx[u] + 1;
    const dg = no === 1 ? 'главн' : 'втор';
    const T = {     // предложный, родительный, именительный, творительный (с предлогом)
      row:   ['строке ' + no, 'строки ' + no, 'строка ' + no, 'со строкой ' + no],
      col:   ['столбце ' + no, 'столбца ' + no, 'столбец ' + no, 'со столбцом ' + no],
      box:   ['блоке ' + no, 'блока ' + no, 'блок ' + no, 'с блоком ' + no],
      shape: ['этой фигуре', 'этой фигуры', 'фигура', 'с фигурой'],
      diag:  [dg + (no === 1 ? 'ой' : 'ой') + ' диагонали', dg + 'ой диагонали', dg + (no === 1 ? 'ая' : 'ая') + ' диагональ', 'с ' + dg + 'ой диагональю'],
      win:   ['окне ' + no, 'окна ' + no, 'окно ' + no, 'с окном ' + no],
      cage:  ['клетке-сумме', 'клетки-суммы', 'клетка-сумма', 'с клеткой-суммой']
    }[k];
    return T[{ gen: 1, nom: 2, ins: 3 }[cas] || 0];
  }
  const dlist = m => digitsOf(m).join(', ').replace(/, (\d)$/, ' и $1');

  function Logic(geo) {
    this.g = geo;
    this.val = new Uint8Array(geo.N2);
    this.cand = new Uint16Array(geo.N2);
  }
  Logic.prototype.init = function (grid) {
    const g = this.g, val = this.val, cand = this.cand;
    val.set(grid);
    for (let i = 0; i < g.N2; i++) {
      if (val[i]) { cand[i] = 0; continue; }
      let m = 0; const pp = g.peers[i];
      for (let k = 0; k < pp.length; k++) if (val[pp[k]]) m |= 1 << val[pp[k]];
      cand[i] = g.ALL & ~m;
    }
    for (let c = 0; c < g.cages.length; c++) this.cageBasic(c);
    this.ci = null;
  };
  Logic.prototype.cageState = function (c) {
    const cg = this.g.cages[c]; let used = 0, s = cg.sum; const empty = [];
    for (const i of cg.cells) { const v = this.val[i]; if (v) { used |= 1 << v; s -= v; } else empty.push(i); }
    return { used, s, empty };
  };
  Logic.prototype.cageBasic = function (c) {
    const st = this.cageState(c);
    if (!st.empty.length) return;
    const allow = cageAllow(st.empty.length, st.s, st.used);
    for (const i of st.empty) this.cand[i] &= allow;
  };
  Logic.prototype.place = function (i, d) {
    const g = this.g, b = 1 << d;
    this.val[i] = d; this.cand[i] = 0;
    const pp = g.peers[i];
    for (let k = 0; k < pp.length; k++) this.cand[pp[k]] &= ~b;
    const c = g.cageOf[i];
    if (c >= 0) this.cageBasic(c);
    if (this.ci) {                                         // разбор клеток-сумм устарел там, где поменялись кандидаты
      if (c >= 0) this.ci[c] = undefined;
      for (let k = 0; k < pp.length; k++) { const q = g.cageOf[pp[k]]; if (q >= 0) this.ci[q] = undefined; }
    }
  };
  Logic.prototype.apply = function (st) {
    if (st.place) this.place(st.place[0], st.place[1]);
    if (st.elim) for (const [i, m] of st.elim) { this.cand[i] &= ~m; if (this.ci) { const q = this.g.cageOf[i]; if (q >= 0) this.ci[q] = undefined; } }
  };
  Logic.prototype.solved = function () { for (let i = 0; i < this.g.N2; i++) if (!this.val[i]) return false; return true; };
  Logic.prototype.broken = function () { for (let i = 0; i < this.g.N2; i++) if (!this.val[i] && !this.cand[i]) return true; return false; };

  // одиночки: все найденные (для подсказки выбирается самая наглядная)
  Logic.prototype.singles = function (one) {
    const g = this.g, val = this.val, cand = this.cand, out = [];
    // скрытые: в области цифра может стоять только в одной клетке (сначала блоки)
    const order = [];
    g.units.forEach((u, k) => { if (g.kinds[k] !== 'cage') order.push(k); });
    order.sort((a, b) => (BLOCK_KINDS[g.kinds[b]] ? 1 : 0) - (BLOCK_KINDS[g.kinds[a]] ? 1 : 0) || a - b);
    for (const u of order) {
      const cells = g.units[u];
      let placed = 0, filled = 0;
      for (const i of cells) if (val[i]) { placed |= 1 << val[i]; filled++; }
      for (let d = 1; d <= g.n; d++) {
        const b = 1 << d;
        if (placed & b) continue;
        let pos = -1, cnt = 0;
        for (const i of cells) if (cand[i] & b) { cnt++; pos = i; if (cnt > 1) break; }
        if (cnt === 1) {
          out.push({ t: 'hsingle', place: [pos, d], units: [u], cells: [pos], ease: filled + (BLOCK_KINDS[g.kinds[u]] ? 2 : 0),
                     text: `В ${unitName(g, u)} цифра ${d} может стоять только в одной клетке — все остальные клетки ${unitName(g, u, 'gen')} для неё закрыты.` });
          if (one) return out;
        }
      }
    }
    for (let i = 0; i < g.N2; i++) {
      if (val[i] || POP[cand[i]] !== 1) continue;
      let filled = 0; const pp = g.peers[i];
      for (let k = 0; k < pp.length; k++) if (val[pp[k]]) filled++;
      const d = lowDigit(cand[i]);
      const cagePart = g.cageOf[i] >= 0 ? ' и сумма её клетки-суммы' : '';
      out.push({ t: 'nsingle', place: [i, d], units: [], cells: [i], ease: filled - 4,
                 text: `В выделенной клетке возможна только цифра ${d}: остальные исключают её строка, столбец, ${g.v.jigsaw ? 'фигура' : 'блок'}${g.v.diag ? ', диагонали' : ''}${g.v.hyper ? ', окна' : ''}${cagePart}.` });
      if (one) return out;
    }
    return out;
  };

  // видит ли клетка x клетку y (общая область)
  function seesCell(g, x, y) {
    const p = g.peers[x]; let lo = 0, hi = p.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (p[m] === y) return true; if (p[m] < y) lo = m + 1; else hi = m - 1; }
    return false;
  }
  // цифры комбинации m по клеткам E (все разные) с учётом кандидатов: что возможно в каждой клетке; null — никак
  function fitCombo(m, E, cand) {
    const k = E.length, local = new Uint16Array(k), asg = new Uint8Array(k), ds = digitsOf(m), cap = new Uint16Array(k);
    let uni = 0;
    for (let q = 0; q < k; q++) { cap[q] = cand[E[q]] & m; if (!cap[q]) return null; uni |= cap[q]; }
    if (uni !== m) return null;
    let used = 0, any = false, full = false;
    (function rec(p) {
      if (p === k) {
        any = true; full = true;
        for (let q = 0; q < k; q++) { local[q] |= 1 << asg[q]; if (local[q] !== cap[q]) full = false; }
        return;
      }
      for (const d of ds) {
        const b = 1 << d;
        if (!(used & b) && (cap[p] & b)) { used |= b; asg[p] = d; rec(p + 1); used &= ~b; if (full) return; }
      }
    })(0);
    return any ? local : null;
  }
  const comboTxt = list => list.slice(0, 4).map(m => digitsOf(m).join('+')).join(', ') + (list.length > 4 ? '…' : '');
  const cellsWord = k => k === 1 ? 'клетку' : k < 5 ? 'клетки' : 'клеток';
  const NCELLS = ['', 'одна клетка', 'две выделенные клетки', 'три выделенные клетки', 'четыре выделенные клетки', 'пять выделенных клеток'];
  const cageHead = (cg, st, k) => `Клетка-сумма ${cg.sum}` + (st.used ? ` (осталось ${st.s} на ${k} ${cellsWord(k)})` : ` из ${k} клеток`);

  // разбор клетки-суммы: подходящие комбинации, возможные цифры каждой свободной клетки, обязательные цифры
  // (кэш сбрасывается при любом изменении кандидатов)
  Logic.prototype.cageInfo = function (c) {
    if (!this.ci) this.ci = [];
    if (this.ci[c] !== undefined) return this.ci[c];
    const st = this.cageState(c), E = st.empty, k = E.length;
    let res = null;
    if (k) {
      const possible = new Uint16Array(k), okCombos = [];
      let must = this.g.ALL;
      for (const m of combosFor(k, st.s, st.used)) {
        const local = fitCombo(m, E, this.cand);
        if (!local) continue;
        okCombos.push(m); must &= m;
        for (let q = 0; q < k; q++) possible[q] |= local[q];
      }
      if (okCombos.length) res = { st, E, k, possible, okCombos, must };
    }
    this.ci[c] = res;
    return res;
  };

  // клетки-суммы: какие комбинации совместимы с кандидатами клеток
  Logic.prototype.findCage = function () {
    const g = this.g, cand = this.cand;
    for (let c = 0; c < g.cages.length; c++) {
      const I = this.cageInfo(c);
      if (!I) continue;
      const cg = g.cages[c], elim = [];
      I.E.forEach((i, q) => { const x = cand[i] & ~I.possible[q]; if (x) elim.push([i, x]); });
      const head = cageHead(cg, I.st, I.k), ct = comboTxt(I.okCombos);
      if (elim.length) {
        return { t: 'cage', elim, units: [cg.unit], cells: I.E.slice(),
                 text: `${head}: подходят только ${I.okCombos.length === 1 ? 'цифры ' + ct : 'комбинации ' + ct} — лишние кандидаты в её клетках убираем.` };
      }
      // обязательная цифра, которой есть место только в одной клетке
      for (const d of digitsOf(I.must)) {
        const pos = I.E.filter((i, q) => I.possible[q] & (1 << d));
        if (pos.length === 1) {
          return { t: 'cage', place: [pos[0], d], units: [cg.unit], cells: [pos[0]],
                   text: `${head}: цифра ${d} есть в каждой подходящей комбинации (${ct}), а поставить её можно только в одну клетку.` };
        }
      }
    }
    return null;
  };

  // обязательная цифра клетки-суммы, все места которой лежат в одной строке, столбце или блоке:
  // в остальных клетках этой области её нет
  Logic.prototype.findCageLock = function () {
    const g = this.g, cand = this.cand;
    for (let c = 0; c < g.cages.length; c++) {
      const I = this.cageInfo(c);
      if (!I || !I.must) continue;
      const cg = g.cages[c];
      for (const d of digitsOf(I.must)) {
        const bit = 1 << d, P = I.E.filter((i, q) => I.possible[q] & bit);
        if (P.length < 2) continue;
        for (const u of g.cellUnits[P[0]]) {
          if (g.kinds[u] === 'cage' || !P.every(i => g.cellUnits[i].includes(u))) continue;
          const elim = [];
          for (const i of g.units[u]) if (!P.includes(i) && (cand[i] & bit)) elim.push([i, bit]);
          if (!elim.length) continue;
          return { t: 'cagelock', elim, units: [cg.unit, u], cells: P, digit: d,
                   text: `${cageHead(cg, I.st, I.k)}: цифра ${d} есть в каждой подходящей комбинации (${comboTxt(I.okCombos)}), а все её возможные места лежат в ${unitName(g, u)}. Значит, в остальных клетках ${unitName(g, u, 'gen')} цифры ${d} нет.` };
        }
      }
    }
    return null;
  };

  // расстановки цифр с суммой sum по клеткам cells (одинаковые цифры — только в клетках, которые не видят друг друга):
  // какие цифры возможны в каждой клетке; null — расстановок нет, undefined — перебор слишком велик
  Logic.prototype.fitSum = function (cells, sum) {
    const g = this.g, cand = this.cand, k = cells.length;
    let key = sum + '';
    for (let q = 0; q < k; q++) key += ',' + cells[q] + ':' + cand[cells[q]];
    if (!this.fsm) this.fsm = new Map();
    if (this.fsm.has(key)) return this.fsm.get(key);
    const res = this.fitSum0(cells, sum);
    if (this.fsm.size > 4000) this.fsm.clear();
    this.fsm.set(key, res);
    return res;
  };
  Logic.prototype.fitSum0 = function (cells, sum) {
    const g = this.g, cand = this.cand, k = cells.length;
    const local = new Uint16Array(k), asg = new Uint8Array(k), see = [];
    for (let a = 0; a < k; a++) { const s = []; for (let b = 0; b < a; b++) if (seesCell(g, cells[a], cells[b])) s.push(b); see.push(s); }
    let any = false, nodes = 0;
    (function rec(p, left) {
      if (++nodes > 40000) return;
      if (p === k) { if (left === 0) { any = true; for (let q = 0; q < k; q++) local[q] |= 1 << asg[q]; } return; }
      const rest = k - p - 1, m = cand[cells[p]];
      for (let d = 1; d <= 9; d++) {
        if (!(m & (1 << d))) continue;
        const l2 = left - d;
        if (l2 < rest || l2 > rest * 9) continue;
        let clash = false;
        for (const b of see[p]) if (asg[b] === d) { clash = true; break; }
        if (clash) continue;
        asg[p] = d; rec(p + 1, l2);
      }
    })(0, sum);
    if (nodes > 40000) return undefined;
    return any ? local : null;
  };

  // правило 45: сумма строки, столбца, блока (или полосы из 2–3 строк/столбцов) известна; клетки-суммы, лежащие
  // в ней целиком, дают известную часть, остаток приходится на «торчащие» клетки — внутри или снаружи области
  Logic.prototype.findRule45 = function (multi) {
    const g = this.g, val = this.val;
    for (const R of g.r45) {
      if ((R.units.length > 1) !== !!multi) continue;
      let need = R.total - R.inside, pin = false; const e = [];
      for (const i of R.inn) { if (val[i]) { need -= val[i]; pin = true; } else e.push(i); }
      let st = this.r45Step(R, e, need, true, pin);
      if (st) return st;
      let needOut = R.outSum - (R.total - R.inside), pout = false; const eo = [];
      for (const i of R.out) { if (val[i]) { needOut -= val[i]; pout = true; } else eo.push(i); }
      st = this.r45Step(R, eo, needOut, false, pout);
      if (st) return st;
    }
    return null;
  };
  Logic.prototype.r45Step = function (R, e, need, inner, placed) {
    const g = this.g, cand = this.cand, k = e.length;
    if (!k || k > 5) return null;
    const multi = R.units.length > 1, t = multi ? 'rule45m' : 'rule45', u0 = R.units[0];
    const nm = multi ? R.label[0] : unitName(g, u0), nmg = multi ? R.label[1] : unitName(g, u0, 'gen');
    const acc = multi ? R.label[2] : unitName(g, u0, 'nom').replace(/^строка/, 'строку');
    let why;
    if (inner) why = `Правило 45: сумма цифр ${nmg} — ${R.total}. Клетки-суммы, целиком лежащие в ${nm}, дают ${R.inside}` +
                     (placed ? `, вместе с уже стоящими цифрами — ${R.total - need}` : '');
    else why = `Правило 45: клетки-суммы, задевающие ${acc}, в сумме дают ${R.outSum}, а внутри ${nmg} должно быть ${R.total}` +
               (placed ? ' (уже стоящие снаружи цифры тоже вычитаем)' : '');
    if (k === 1) {
      if (need < 1 || need > 9 || !(cand[e[0]] & (1 << need))) return null;
      return { t, place: [e[0], need], units: R.units.slice(), cells: (inner ? R.inn : R.out).slice(),
               text: why + (inner ? `, значит, в последней свободной клетке — ${need}.` : ` — значит, торчащая наружу клетка равна ${need}.`) };
    }
    const fit = this.fitSum(e, need);
    if (!fit) return null;
    const elim = [];
    e.forEach((i, q) => { const x = cand[i] & ~fit[q]; if (x) elim.push([i, x]); });
    if (!elim.length) return null;
    return { t, elim, units: R.units.slice(), cells: e.slice(),
             text: why + `, поэтому ${NCELLS[k]}${inner ? '' : ' снаружи'} вместе дают ${need} — остаются только подходящие цифры.` };
  };

  // указывающие группы и «блок–линия»: цифра области A заперта в пересечении с B
  Logic.prototype.findLocked = function () {
    const g = this.g, cand = this.cand;
    for (const [a, b, common] of g.inter) {
      const A = g.units[a], B = g.units[b];
      const inC = new Set(common);
      for (let d = 1; d <= g.n; d++) {
        const bit = 1 << d;
        let cnt = 0, outside = false;
        for (const i of A) if (cand[i] & bit) { cnt++; if (!inC.has(i)) { outside = true; break; } }
        if (outside || cnt < 2) continue;
        const elim = [];
        for (const i of B) if (!inC.has(i) && (cand[i] & bit)) elim.push([i, bit]);
        if (!elim.length) continue;
        const pointing = !LINE_KINDS[g.kinds[a]];
        return { t: pointing ? 'pointing' : 'claiming', elim, units: [a, b], cells: common.filter(i => cand[i] & bit), digit: d,
                 text: `В ${unitName(g, a)} цифра ${d} может быть только там, где ${unitName(g, a, 'nom')} пересекается ${unitName(g, b, 'ins')} — значит, в остальных клетках ${unitName(g, b, 'gen')} цифры ${d} нет.` };
      }
    }
    return null;
  };

  // голые пары/тройки: k клеток области на k цифр
  Logic.prototype.findNaked = function (k) {
    const g = this.g, cand = this.cand;
    for (let u = 0; u < g.units.length; u++) {
      const cells = Array.from(g.units[u]).filter(i => !this.val[i]);
      if (cells.length <= k) continue;
      const pool = cells.filter(i => POP[cand[i]] >= 2 && POP[cand[i]] <= k);
      const pick = [], self = this;
      const found = (function rec(start, mask) {
        if (pick.length === k) {
          if (POP[mask] !== k) return null;
          const elim = [];
          for (const i of cells) if (!pick.includes(i) && (cand[i] & mask)) elim.push([i, cand[i] & mask]);
          return elim.length ? elim : null;
        }
        for (let q = start; q < pool.length; q++) {
          const m = mask | cand[pool[q]];
          if (POP[m] > k) continue;
          pick.push(pool[q]);
          const r = rec(q + 1, m);
          if (r) return r;
          pick.pop();
        }
        return null;
      })(0, 0);
      if (found) {
        let mask = 0; pick.forEach(i => { mask |= cand[i]; });
        void self;
        return { t: k === 2 ? 'npair' : 'ntriple', elim: found, units: [u], cells: pick.slice(), digits: mask,
                 text: `${k === 2 ? 'Две' : 'Три'} клетки ${unitName(g, u, 'gen')} могут содержать только ${dlist(mask)} — эти цифры займут их, из остальных клеток ${unitName(g, u, 'gen')} их убираем.` };
      }
    }
    return null;
  };

  // скрытые пары/тройки: k цифр области возможны только в k клетках
  Logic.prototype.findHidden = function (k) {
    const g = this.g, cand = this.cand;
    for (let u = 0; u < g.units.length; u++) {
      if (g.kinds[u] === 'cage') continue;
      const cells = g.units[u];
      let placed = 0; for (const i of cells) if (this.val[i]) placed |= 1 << this.val[i];
      const pos = [];
      for (let d = 1; d <= g.n; d++) {
        if (placed & (1 << d)) continue;
        let pm = 0; cells.forEach((i, q) => { if (cand[i] & (1 << d)) pm |= 1 << q; });
        const c = POP[pm & 1023] + POP[pm >> 10];
        if (c >= 2 && c <= k) pos.push([d, pm]);
      }
      if (pos.length < k) continue;
      const pick = [];
      const found = (function rec(start, pm) {
        if (pick.length === k) {
          if (POP[pm & 1023] + POP[pm >> 10] !== k) return null;
          let dm = 0; pick.forEach(p => { dm |= 1 << p[0]; });
          const elim = [];
          cells.forEach((i, q) => { if ((pm >> q) & 1) { const x = cand[i] & ~dm; if (x) elim.push([i, x]); } });
          return elim.length ? { elim, dm, pm } : null;
        }
        for (let q = start; q < pos.length; q++) {
          const m = pm | pos[q][1];
          if (POP[m & 1023] + POP[m >> 10] > k) continue;
          pick.push(pos[q]);
          const r = rec(q + 1, m);
          if (r) return r;
          pick.pop();
        }
        return null;
      })(0, 0);
      if (found) {
        const cs = []; cells.forEach((i, q) => { if ((found.pm >> q) & 1) cs.push(i); });
        return { t: k === 2 ? 'hpair' : 'htriple', elim: found.elim, units: [u], cells: cs, digits: found.dm,
                 text: `В ${unitName(g, u)} цифры ${dlist(found.dm)} возможны только в ${k === 2 ? 'двух' : 'трёх'} клетках — значит, других цифр в этих клетках быть не может.` };
      }
    }
    return null;
  };

  // X-Wing (k = 2) и рыба-меч (k = 3) по строкам и столбцам
  Logic.prototype.findFish = function (k) {
    const g = this.g, n = g.n, cand = this.cand;
    for (const byRow of [true, false]) {
      for (let d = 1; d <= n; d++) {
        const bit = 1 << d, lines = [];
        for (let a = 0; a < n; a++) {
          let pm = 0;
          for (let b = 0; b < n; b++) { const i = byRow ? a * n + b : b * n + a; if (cand[i] & bit) pm |= 1 << b; }
          if (POP[pm] >= 2 && POP[pm] <= k) lines.push([a, pm]);
        }
        if (lines.length < k) continue;
        const pick = [];
        const found = (function rec(start, pm) {
          if (pick.length === k) {
            if (POP[pm] !== k) return null;
            const base = new Set(pick.map(p => p[0])), elim = [];
            for (let b = 0; b < n; b++) {
              if (!((pm >> b) & 1)) continue;
              for (let a = 0; a < n; a++) {
                if (base.has(a)) continue;
                const i = byRow ? a * n + b : b * n + a;
                if (cand[i] & bit) elim.push([i, bit]);
              }
            }
            return elim.length ? { elim, pm } : null;
          }
          for (let q = start; q < lines.length; q++) {
            const m = pm | lines[q][1];
            if (POP[m] > k) continue;
            pick.push(lines[q]);
            const r = rec(q + 1, m);
            if (r) return r;
            pick.pop();
          }
          return null;
        })(0, 0);
        if (found) {
          const base = pick.map(p => p[0]), cover = [];
          for (let b = 0; b < n; b++) if ((found.pm >> b) & 1) cover.push(b);
          const cells = [];
          for (const a of base) for (const b of cover) { const i = byRow ? a * n + b : b * n + a; if (cand[i] & bit) cells.push(i); }
          const L1 = byRow ? 'строках' : 'столбцах', L2 = byRow ? 'столбцах' : 'строках', L3 = byRow ? 'столбцов' : 'строк';
          const units = base.map(a => byRow ? a : n + a);
          return { t: k === 2 ? 'xwing' : 'swordfish', elim: found.elim, units, cells, digit: d,
                   text: `${k === 2 ? 'X-Wing' : 'Рыба-меч'} по цифре ${d}: в ${L1} ${base.map(x => x + 1).join(', ')} она возможна только в ${L2} ${cover.map(x => x + 1).join(', ')} — значит, в других клетках этих ${L3} цифры ${d} нет.` };
        }
      }
    }
    return null;
  };

  // Y-Wing: шарнир {a,b}, клешни {a,c} и {b,c} — c не может стоять там, где видны обе клешни
  Logic.prototype.findYWing = function () {
    const g = this.g, cand = this.cand, N2 = g.N2;
    const sees = (x, y) => seesCell(g, x, y);
    for (let p = 0; p < N2; p++) {
      if (this.val[p] || POP[cand[p]] !== 2) continue;
      const pm = cand[p];
      const wings = Array.from(g.peers[p]).filter(q => !this.val[q] && POP[cand[q]] === 2 && POP[cand[q] & pm] === 1);
      for (let x = 0; x < wings.length; x++) for (let y = x + 1; y < wings.length; y++) {
        const A = wings[x], B = wings[y];
        const ca = cand[A] & ~pm, cb = cand[B] & ~pm;
        if (ca !== cb || (cand[A] & pm) === (cand[B] & pm)) continue;
        const c = ca, elim = [];
        for (let i = 0; i < N2; i++) if (i !== p && i !== A && i !== B && (cand[i] & c) && sees(i, A) && sees(i, B)) elim.push([i, c]);
        if (!elim.length) continue;
        const dc = lowDigit(c);
        return { t: 'ywing', elim, units: [], cells: [p, A, B], digit: dc,
                 text: `Y-Wing: в клетке-шарнире {${digitsOf(pm).join(',')}} стоит одна из двух цифр, и тогда цифра ${dc} обязательно окажется в одной из клешней {${digitsOf(cand[A]).join(',')}} или {${digitsOf(cand[B]).join(',')}}. Из клеток, которые видят обе клешни, ${dc} убираем.` };
      }
    }
    return null;
  };

  // следующее исключение по возрастанию сложности
  Logic.prototype.nextElim = function () {
    const g = this.g, K = g.cages.length > 0;
    return (K && (this.findCage() || this.findCageLock() || this.findRule45(false))) || this.findLocked() ||
           (K && this.findRule45(true)) || this.findNaked(2) || this.findHidden(2) ||
           this.findNaked(3) || this.findHidden(3) || this.findFish(2) || this.findYWing() || this.findFish(3);
  };

  // уровень сложности 1–5 по самому трудному приёму, без которого не решить;
  // один «продвинутый» шаг (тройка, X-Wing, Y-Wing, рыба-меч) — ещё «сложный» (3), два и больше — «эксперт» (4)
  function solveLogic(geo, puz) {
    const L = new Logic(geo);
    L.init(puz);
    let tier = 1, adv = 0;
    for (let guard = 0; guard < 3000; guard++) {
      if (L.solved()) return { tier: tier === 4 && adv < 2 ? 3 : tier, L };
      const s = L.singles(true);
      if (s.length) { L.place(s[0].place[0], s[0].place[1]); continue; }
      const e = L.nextElim();
      if (!e) return { tier: 5, L };
      const t = TECH[e.t].tier;
      if (t === 4) adv++;
      tier = Math.max(tier, t);
      L.apply(e);
    }
    return { tier: 5, L };
  }
  const grade = (geo, puz) => solveLogic(geo, puz).tier;

  /* ═══ Генерация ═══ */
  // по сложности: уровни приёмов [от, до] и желаемое число открытых цифр (не меньше)
  // и наибольшее (m: со слишком большим числом открытых цифр головоломка выглядит не по уровню — ищем другую)
  const SPEC9 = [{ t: [1, 1], c: 36, m: 40 }, { t: [2, 2], c: 30, m: 36 }, { t: [3, 3], c: 26, m: 33 }, { t: [4, 4], c: 0, m: 33 }];
  const SPEC6 = [{ t: [1, 1], c: 16, m: 36 }, { t: [1, 1], c: 12, m: 36 }, { t: [1, 4], c: 0, m: 36 }, { t: [1, 4], c: 0, m: 36 }];
  // клетки-суммы: распределение размеров, сколько цифр открыть (лёгким — больше), предел открытых для уникальности
  // клетки-суммы: распределение размеров, сколько цифр открыть (лёгким — больше), предел открытых для единственности,
  // уровни приёмов [от, до] (если логике не хватает — открываются цифры там, где она встала)
  const KSPEC = [
    { w: [[1, .05], [2, .55], [3, .4]], givens: 14, max: 20, t: [1, 2] },
    { w: [[2, .4], [3, .4], [4, .2]], givens: 5, max: 8, t: [1, 2] },
    { w: [[2, .25], [3, .35], [4, .25], [5, .15]], givens: 0, max: 5, t: [3, 3] },
    { w: [[2, .15], [3, .35], [4, .3], [5, .15], [6, .05]], givens: 0, max: 3, t: [3, 4] }
  ];

  function cellGroups(geo, rng, sym) {
    const N2 = geo.N2, seen = new Uint8Array(N2), groups = [];
    for (let i = 0; i < N2; i++) {
      if (seen[i]) continue;
      const j = N2 - 1 - i;
      if (sym && j !== i) { groups.push([i, j]); seen[j] = 1; } else groups.push([i]);
      seen[i] = 1;
    }
    return shuffle(groups, rng);
  }
  const clueCount = p => { let c = 0; for (let i = 0; i < p.length; i++) if (p[i]) c++; return c; };

  function pack(o) {
    return {
      gv: GEN_VERSION, vid: o.vid, diff: o.diff, n: o.n,
      puz: Array.from(o.puz).join(''), sol: Array.from(o.sol).join(''),
      reg: o.reg ? Array.from(o.reg).join('') : null,
      cages: o.cages ? o.cages.map(c => [c.sum].concat(c.cells)) : null,
      tier: o.tier, clues: clueCount(o.puz)
    };
  }

  // логика встала: свободные клетки по возрастанию числа вариантов (равные — в случайном порядке)
  function stuckCells(L, rng) {
    const opts = [];
    for (let i = 0; i < L.g.N2; i++) if (!L.val[i] && L.cand[i]) opts.push(i);
    shuffle(opts, rng);
    return opts.sort((a, b) => POP[L.cand[a]] - POP[L.cand[b]]);
  }
  const stuckCell = (L, rng) => { const o = stuckCells(L, rng); return o.length ? o[0] : -1; };

  function* genStd(vid, diff, rng) {
    const v = VARIANTS[vid];
    const spec = (v.n === 6 ? SPEC6 : SPEC9)[Math.max(0, Math.min(3, diff))];
    let best = null;
    for (let att = 0; att < 80; att++) {
      const reg = v.jigsaw ? genRegions(rng) : null;
      const geo = makeGeo(vid, reg, null);
      const full = search(geo, new Uint8Array(geo.N2), 1, rng, 250000);
      yield 1;
      if (full.count !== 1) continue;
      const sol = full.sols[0], puz = Uint8Array.from(sol);
      const groups = cellGroups(geo, rng, !v.jigsaw);
      let k = 0;
      for (const gr of groups) {
        for (const i of gr) puz[i] = 0;
        const r = search(geo, puz, 2, null, 80000);
        if (r.count !== 1) for (const i of gr) puz[i] = sol[i];
        if (++k % 4 === 0) yield 1;
      }
      let { tier, L } = solveLogic(geo, puz);
      yield 1;
      // слишком сложно — открыть цифры (вместе с симметричной клеткой), не проскакивая нижнюю границу уровня:
      // сначала там, где логика встала (так открытых цифр нужно меньше), а если это слишком упрощает — наугад
      const groupOf = new Int16Array(geo.N2);
      groups.forEach((gr, k) => { for (const i of gr) groupOf[i] = k; });
      const back = shuffle(groups.filter(gr => !puz[gr[0]]), rng);
      let bi = 0;
      let blind = 0;                                         // открытия наугад, после которых логика всё равно встаёт
      for (let guard = 0; tier > spec.t[1] && guard < 40 && blind < 10; guard++) {
        let moved = false;
        const tryGroup = function* (gr) {
          for (const j of gr) puz[j] = sol[j];
          const r2 = solveLogic(geo, puz);
          yield 1;
          if (r2.tier < spec.t[0]) { for (const j of gr) puz[j] = 0; return false; }
          ({ tier, L } = r2);
          return true;
        };
        const sc = stuckCells(L, rng), opts = sc.length > 6 ? sc.slice(0, 3).concat(sc.slice(-3)) : sc;
        for (const i of opts) if (yield* tryGroup(groups[groupOf[i]])) { moved = true; break; }
        while (!moved && bi < back.length) {
          const gr = back[bi++];
          if (!puz[gr[0]] && (yield* tryGroup(gr))) { moved = true; if (tier > spec.t[1]) blind++; }
        }
        if (!moved) break;
      }
      while (tier >= spec.t[0] && tier <= spec.t[1] && clueCount(puz) < spec.c && bi < back.length) {
        const gr = back[bi++];
        if (puz[gr[0]]) continue;
        for (const i of gr) puz[i] = sol[i];
        const t2 = grade(geo, puz);
        if (t2 < spec.t[0]) { for (const i of gr) puz[i] = 0; break; }
        tier = t2;
        yield 1;
      }
      const res = { vid, diff, n: v.n, puz, sol, reg, cages: null, tier }, cc = clueCount(puz);
      if (tier >= spec.t[0] && tier <= spec.t[1] && cc <= spec.m) return pack(res);
      const dist = 10 * (tier < spec.t[0] ? spec.t[0] - tier : tier - spec.t[1]) + Math.max(0, cc - spec.m);
      if (!best || dist < best.dist) best = { res, dist };
    }
    return pack(best.res);
  }

  function makeCages(sol, rng, weights) {
    const n = 9, cageOf = new Int16Array(81).fill(-1), list = [];
    const pickSize = () => { const r = rng(); let acc = 0; for (const [s, p] of weights) { acc += p; if (r < acc) return s; } return weights[weights.length - 1][0]; };
    for (const s of shuffle(Array.from({ length: 81 }, (_, i) => i), rng)) {
      if (cageOf[s] >= 0) continue;
      const id = list.length, cells = [s];
      let used = 1 << sol[s];
      cageOf[s] = id;
      const target = pickSize();
      while (cells.length < target) {
        const fr = [];
        for (const c of cells) for (const j of nbrs4(c, n)) if (cageOf[j] < 0 && !(used & (1 << sol[j])) && !fr.includes(j)) fr.push(j);
        if (!fr.length) break;
        const j = fr[ri(rng, fr.length)];
        cells.push(j); cageOf[j] = id; used |= 1 << sol[j];
      }
      list.push({ cells, sum: 0 });
    }
    // одиночные клетки (если их не просили) — присоединить к соседней клетке-сумме
    const allowSingle = weights.some(w => w[0] === 1);
    if (!allowSingle) {
      for (let id = 0; id < list.length; id++) {
        const c = list[id];
        if (c.cells.length !== 1) continue;
        const s = c.cells[0], opts = [];
        for (const j of nbrs4(s, n)) {
          const o = list[cageOf[j]];
          if (o === c || o.cells.length >= 6 || o.cells.some(i => sol[i] === sol[s])) continue;
          opts.push(cageOf[j]);
        }
        if (!opts.length) continue;
        opts.sort((a, b) => list[a].cells.length - list[b].cells.length);
        const to = opts[0];
        list[to].cells.push(s); cageOf[s] = to; c.cells = [];
      }
    }
    const out = list.filter(c => c.cells.length);
    for (const c of out) { c.cells.sort((a, b) => a - b); c.sum = c.cells.reduce((s, i) => s + sol[i], 0); }
    return out;
  }

  function* genKiller(diff, rng) {
    const spec = KSPEC[Math.max(0, Math.min(3, diff))];
    let best = null;
    for (let att = 0; att < 40; att++) {
      const base = makeGeo('classic', null, null);
      const full = search(base, new Uint8Array(81), 1, rng, 250000);
      yield 1;
      if (full.count !== 1) continue;
      const sol = full.sols[0];
      const cages = makeCages(sol, rng, spec.w);
      const geo = makeGeo('killer', null, cages);
      const puz = new Uint8Array(81);
      // единственность: если логика решает до конца — решение единственно (перебор не нужен);
      // иначе перебором ищем два решения и открываем клетку, где они расходятся
      let ok = false, opened = 0, tier = 5, L = null;
      for (let k = 0; k < 30 && opened <= spec.max; k++) {
        ({ tier, L } = solveLogic(geo, puz));
        yield 1;
        if (tier <= 4) { ok = true; break; }
        // перебор — от того, что логика уже вывела (её выводы верны для любого решения): так он в разы короче
        const r = search(geo, L.val, 2, null, 120000, L.cand);
        yield 1;
        if (r.count === 1) { ok = true; break; }
        if (r.count === -1) break;                           // слишком долго — другое разбиение
        const a = r.sols[0], b = r.sols[1], dif = [];
        for (let q = 0; q < 81; q++) if (a[q] !== b[q] && !puz[q]) dif.push(q);
        if (!dif.length) break;
        const i = dif[ri(rng, dif.length)];
        puz[i] = sol[i]; opened++;
      }
      if (!ok || opened > spec.max) continue;
      // для лёгких — ещё открытых цифр (вне одиночных клеток-сумм)
      if (clueCount(puz) < spec.givens) {
        const pool = shuffle(Array.from({ length: 81 }, (_, i) => i).filter(i => !puz[i] && geo.cages[geo.cageOf[i]].cells.length > 1), rng);
        while (clueCount(puz) < spec.givens && pool.length) { const i = pool.pop(); puz[i] = sol[i]; }
        ({ tier, L } = solveLogic(geo, puz));
      }
      // решение единственно, но логике не хватает приёмов — открыть цифры там, где она встала
      while (tier > spec.t[1] && clueCount(puz) < Math.max(spec.givens, spec.max) + 6) {
        const i = stuckCell(L, rng);
        if (i < 0) break;
        puz[i] = sol[i];
        ({ tier, L } = solveLogic(geo, puz));
        yield 1;
      }
      // сложным — убрать лишние открытые цифры, пока логика проходит в пределах уровня (решаемость логикой ⇒ решение
      // по-прежнему единственно): цифр меньше, уровень — выше
      if (diff >= 2 && tier <= spec.t[1]) {
        for (const i of shuffle(Array.from({ length: 81 }, (_, q) => q).filter(q => puz[q]), rng)) {
          puz[i] = 0;
          const r2 = solveLogic(geo, puz);
          yield 1;
          if (r2.tier <= spec.t[1]) ({ tier, L } = r2); else puz[i] = sol[i];
        }
      }
      const res = { vid: 'killer', diff, n: 9, puz, sol, reg: null, cages, tier };
      if (tier >= spec.t[0] && tier <= spec.t[1]) return pack(res);
      const dist = tier < spec.t[0] ? spec.t[0] - tier : 2 * (tier - spec.t[1]);
      if (!best || dist < best.dist) best = { res, dist };
      if (att >= (diff >= 3 ? 7 : 3) && best.dist <= 1) break;  // близкий вариант уже есть — не тянуть время
    }
    if (best) return pack(best.res);
    return yield* genStd('classic', diff, rng);              // запасной вариант (не должен понадобиться)
  }

  function* generate(vid, diff, seed) {
    const rng = rngOf(seed >>> 0);
    const p = vid === 'killer' ? yield* genKiller(diff, rng) : yield* genStd(vid, diff, rng);
    p.seed = seed >>> 0;
    return p;
  }
  // синхронно (в фоновом потоке) — тот же результат, что и по кусочкам
  function generateSync(vid, diff, seed) {
    const it = generate(vid, diff, seed);
    for (;;) { const r = it.next(); if (r.done) return r.value; }
  }

  /* ── Загрузка упакованной головоломки (с проверкой) ── */
  function load(p) {
    if (!p || !VARIANTS[p.vid]) throw new Error('bad variant');
    const v = VARIANTS[p.vid], n = v.n, N2 = n * n;
    const dig = s => typeof s === 'string' && s.length === N2 && /^[0-9]+$/.test(s);
    if (!dig(p.puz) || !dig(p.sol)) throw new Error('bad grid');
    const puz = Uint8Array.from(p.puz, Number), sol = Uint8Array.from(p.sol, Number);
    let reg = null, cages = null;
    if (v.jigsaw) {
      if (typeof p.reg !== 'string' || p.reg.length !== N2 || !/^[0-8]+$/.test(p.reg)) throw new Error('bad regions');
      reg = Int8Array.from(p.reg, Number);
      for (let g = 0; g < 9; g++) if (reg.filter(x => x === g).length !== 9 || !connected(reg, g, 9)) throw new Error('bad regions');
    }
    if (v.killer) {
      if (!Array.isArray(p.cages) || !p.cages.length) throw new Error('bad cages');
      const seen = new Uint8Array(N2);
      cages = p.cages.map(a => {
        if (!Array.isArray(a) || a.length < 2) throw new Error('bad cage');
        const cells = a.slice(1);
        cells.forEach(i => { if (!Number.isInteger(i) || i < 0 || i >= N2 || seen[i]) throw new Error('bad cage'); seen[i] = 1; });
        return { sum: a[0], cells };
      });
      if (seen.some(x => !x)) throw new Error('bad cages');
    }
    const geo = makeGeo(p.vid, reg, cages);
    // решение верно и совпадает с открытыми цифрами
    for (let u = 0; u < geo.units.length; u++) {
      let m = 0, s = 0;
      for (const i of geo.units[u]) { if (!sol[i] || sol[i] > n || (m & (1 << sol[i]))) throw new Error('bad solution'); m |= 1 << sol[i]; s += sol[i]; }
      if (geo.kinds[u] === 'cage' && s !== geo.cages[geo.idx[u]].sum) throw new Error('bad cage sum');
    }
    for (let i = 0; i < N2; i++) if (puz[i] && puz[i] !== sol[i]) throw new Error('bad puzzle');
    if (!Number.isInteger(p.diff) || p.diff < 0 || p.diff > 3) throw new Error('bad difficulty');
    return { p, geo, puz, sol, n, N2, vid: p.vid, diff: p.diff };
  }

  /* ── Подсказка: следующий логический шаг от текущей расстановки (только верные цифры) ──
   * → { step, pre } — step: одиночка (что и куда поставить), pre: исключения, без которых её не увидеть;
   *   step = null — логикой дальше не пройти (подсказка откроет клетку). */
  function hint(G, board, sel) {
    const L = new Logic(G.geo);
    L.init(board);
    const pre = [];
    for (let guard = 0; guard < 400; guard++) {
      const all = L.singles(false);
      if (all.length) {
        let best = all.find(s => s.place[0] === sel) || null;
        if (!best) { all.sort((a, b) => b.ease - a.ease); best = all[0]; }
        return finishHint(G, board, best, pre);
      }
      const e = L.nextElim();
      if (!e) break;
      if (e.place) return finishHint(G, board, e, pre);
      L.apply(e); pre.push(e);
    }
    return { step: null, pre, tier: 5 };
  }
  // из исключений, сделанных по порядку, оставить только нужные для этой одиночки (остальные — в другой части поля);
  // текст одиночки после исключений — без «остальные цифры исключают строка, столбец…»
  function finishHint(G, board, step, pre) {
    let keep = pre;
    const single = step.t === 'nsingle' || step.t === 'hsingle';
    if (single && pre.length) {
      const [ti, td] = step.place, bit = 1 << td, u = step.units[0];
      const holds = list => {
        const L = new Logic(G.geo);
        L.init(board);
        for (const e of list) L.apply(e);
        if (!(L.cand[ti] & bit)) return false;
        if (step.t === 'nsingle') return L.cand[ti] === bit;
        for (const j of G.geo.units[u]) if (j !== ti && (L.cand[j] & bit)) return false;
        return true;
      };
      keep = pre.slice();
      for (let k = keep.length - 1; k >= 0; k--) {
        const trial = keep.slice(0, k).concat(keep.slice(k + 1));
        if (holds(trial)) keep = trial;
      }
      if (keep.length) {
        const d = td;
        step = Object.assign({}, step, { text: step.t === 'nsingle'
          ? `После этих исключений в выделенной клетке остаётся только цифра ${d}.`
          : `После этих исключений цифре ${d} в ${unitName(G.geo, u)} остаётся только одна клетка — выделенная.` });
      }
    }
    return { step, pre: keep, tier: Math.max(TECH[step.t].tier, ...keep.map(e => TECH[e.t].tier)) };
  }

  // все кандидаты клеток (для «автозаметок»)
  function candidates(G, board) {
    const L = new Logic(G.geo);
    L.init(board);
    return L.cand;
  }

  return { GEN_VERSION, VARIANTS, TECH, TIER_NAMES, rngOf, hash, makeGeo, search, grade, generate, generateSync, load, hint, candidates, cageAllow, Logic, unitName, nbrs4 };
}
