'use strict';
/* ═══ Движок «Крестиков-ноликов»: правила всех вариантов и ИИ ═══
 * Без DOM: одна и та же функция работает в основном потоке, в Web Worker (через toString) и в Node (тесты).
 * Варианты: c3 — 3×3, 3 в ряд; c4 — 4×4, 4 в ряд; c5 — 5×5, 4 в ряд; g15 — гомоку 15×15, 5 и больше в ряд;
 *           u9 — ультимативные: 9 малых полей 3×3.
 * Клетки: 0 — пусто, 1 — ✕, 2 — ○. В u9 индекс клетки = поле*9 + клетка_в_поле (поля и клетки — слева направо, сверху вниз).
 */
function TicTacEngine() {
  'use strict';
  const X = 1, O = 2, DRAW = 3;
  let rnd = Math.random;
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  const VARIANTS = {
    c3:  { id: 'c3',  N: 3,  K: 3 },
    c4:  { id: 'c4',  N: 4,  K: 4 },
    c5:  { id: 'c5',  N: 5,  K: 4 },
    g15: { id: 'g15', N: 15, K: 5 },
    u9:  { id: 'u9',  N: 9,  K: 3, ultimate: true }
  };
  const L3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

  /* ── Координаты на экране: строка/столбец клетки (в u9 — сетка 9×9) ── */
  function gridRC(v, i) {
    if (v === 'u9') { const b = (i / 9) | 0, c = i % 9; return [((b / 3) | 0) * 3 + ((c / 3) | 0), (b % 3) * 3 + (c % 3)]; }
    const N = VARIANTS[v].N; return [(i / N) | 0, i % N];
  }
  function cellAt(v, r, c) {
    if (v === 'u9') return (((r / 3) | 0) * 3 + ((c / 3) | 0)) * 9 + (r % 3) * 3 + (c % 3);
    return r * VARIANTS[v].N + c;
  }

  /* ═══ Правила ═══ */
  function newGame(v) {
    const cfg = VARIANTS[v];
    if (!cfg) return null;
    const n = cfg.N * cfg.N;
    const G = { v, N: cfg.N, K: cfg.K, n, cells: new Int8Array(n), moves: [], count: 0, last: -1, turn: X, over: false, winner: 0, line: null };
    if (cfg.ultimate) { G.sub = new Int8Array(9); G.subLine = new Array(9).fill(null); G.forced = -1; }
    return G;
  }

  // Ряд из ≥K знаков p через клетку i (полный ряд — для подсветки) или null.
  // Направления проверяются по строке/столбцу, поэтому переход через край поля невозможен.
  function findLine(cells, N, K, i, p) {
    const r0 = (i / N) | 0, c0 = i % N;
    for (const [dr, dc] of DIRS) {
      let a = 0, b = 0, r = r0 - dr, c = c0 - dc;
      while (r >= 0 && r < N && c >= 0 && c < N && cells[r * N + c] === p) { a++; r -= dr; c -= dc; }
      r = r0 + dr; c = c0 + dc;
      while (r >= 0 && r < N && c >= 0 && c < N && cells[r * N + c] === p) { b++; r += dr; c += dc; }
      if (a + b + 1 >= K) { const line = []; for (let k = -a; k <= b; k++) line.push((r0 + dr * k) * N + c0 + dc * k); return line; }
    }
    return null;
  }

  function isLegal(G, i) {
    if (!G || G.over || !Number.isInteger(i) || i < 0 || i >= G.n || G.cells[i]) return false;
    if (G.sub) { const b = (i / 9) | 0; if (G.sub[b] || (G.forced >= 0 && b !== G.forced)) return false; }
    return true;
  }

  function legalMoves(G) {
    const out = [];
    if (!G || G.over) return out;
    if (G.sub) {
      for (let b = 0; b < 9; b++) {
        if (G.sub[b] || (G.forced >= 0 && b !== G.forced)) continue;
        for (let c = 0; c < 9; c++) if (!G.cells[b * 9 + c]) out.push(b * 9 + c);
      }
    } else for (let i = 0; i < G.n; i++) if (!G.cells[i]) out.push(i);
    return out;
  }

  function play(G, i) {
    if (!isLegal(G, i)) return false;
    const p = G.turn;
    G.cells[i] = p; G.moves.push(i); G.count++; G.last = i;
    if (G.sub) playU(G, i, p);
    else {
      const line = findLine(G.cells, G.N, G.K, i, p);
      if (line) { G.over = true; G.winner = p; G.line = line; }
      else if (G.count === G.n) { G.over = true; G.winner = DRAW; }
    }
    G.turn = 3 - p;
    return true;
  }

  // Ультимативные: малое поле выиграно/заполнено → закрыто; ход в клетку c отправляет соперника в поле c,
  // а если оно закрыто — соперник выбирает любое открытое поле.
  function playU(G, i, p) {
    const b = (i / 9) | 0, c = i % 9, base = b * 9;
    for (const l of L3) {
      if (G.cells[base + l[0]] === p && G.cells[base + l[1]] === p && G.cells[base + l[2]] === p) {
        G.sub[b] = p; G.subLine[b] = l.map(x => base + x); break;
      }
    }
    if (!G.sub[b]) {
      let full = true;
      for (let k = 0; k < 9; k++) if (!G.cells[base + k]) { full = false; break; }
      if (full) G.sub[b] = DRAW;                       // ничья в малом поле — не засчитывается никому
    }
    if (G.sub[b] === p) {
      for (const l of L3) if (G.sub[l[0]] === p && G.sub[l[1]] === p && G.sub[l[2]] === p) {
        G.over = true; G.winner = p; G.line = l.slice(); G.forced = -1; return;
      }
    }
    let open = 0;
    for (let k = 0; k < 9; k++) if (!G.sub[k]) open++;
    if (!open) { G.over = true; G.winner = DRAW; G.forced = -1; return; }
    G.forced = G.sub[c] ? -1 : c;
  }

  function fromMoves(v, moves) {
    if (!VARIANTS[v] || !Array.isArray(moves)) return null;
    const G = newGame(v);
    for (const m of moves) if (!play(G, m)) return null;
    return G;
  }

  function clone(G) {
    const H = Object.assign({}, G);
    H.cells = Int8Array.from(G.cells); H.moves = G.moves.slice(); H.line = G.line && G.line.slice();
    if (G.sub) { H.sub = Int8Array.from(G.sub); H.subLine = G.subLine.slice(); }
    return H;
  }

  // Позиция по клеткам (сетевая игра: порядок ходов неизвестен). Ход и закрытые поля выводятся из клеток,
  // last — последний ход (в u9 по нему определяется поле, куда отправлен соперник). null — позиция невозможна.
  function fromCells(v, cells, last) {
    const cfg = VARIANTS[v];
    if (!cfg || !cells || cells.length !== cfg.N * cfg.N) return null;
    const G = newGame(v), n = G.n;
    let nx = 0, no = 0;
    for (let i = 0; i < n; i++) {
      const p = cells[i];
      if (p !== 0 && p !== X && p !== O) return null;
      G.cells[i] = p;
      if (p === X) nx++; else if (p === O) no++;
    }
    if (nx !== no && nx !== no + 1) return null;    // ✕ ходит первым, ходы по очереди
    G.count = nx + no;
    G.turn = nx === no ? X : O;
    const mover = 3 - G.turn;
    G.last = G.count && Number.isInteger(last) && last >= 0 && last < n && G.cells[last] === mover ? last : -1;
    if (cfg.ultimate) {
      for (let b = 0; b < 9; b++) {
        const base = b * 9;
        for (const p of [X, O]) for (const l of L3)
          if (G.cells[base + l[0]] === p && G.cells[base + l[1]] === p && G.cells[base + l[2]] === p) {
            if (G.sub[b] && G.sub[b] !== p) return null;
            G.sub[b] = p; G.subLine[b] = l.map(x => base + x);
          }
        if (!G.sub[b]) { let full = true; for (let k = 0; k < 9; k++) if (!G.cells[base + k]) full = false; if (full) G.sub[b] = DRAW; }
      }
      let wx = null, wo = null;
      for (const l of L3) {
        if (G.sub[l[0]] === X && G.sub[l[1]] === X && G.sub[l[2]] === X) wx = wx || l.slice();
        if (G.sub[l[0]] === O && G.sub[l[1]] === O && G.sub[l[2]] === O) wo = wo || l.slice();
      }
      if (wx && wo) return null;
      if (wx || wo) {
        if ((wx ? X : O) !== mover) return null;
        G.over = true; G.winner = mover; G.line = wx || wo; G.forced = -1;
      } else if (G.sub.every(x => x)) { G.over = true; G.winner = DRAW; G.forced = -1; }
      else G.forced = G.last >= 0 && !G.sub[G.last % 9] ? G.last % 9 : -1;
    } else {
      let line = null, who = 0;
      for (let i = 0; i < n && !line; i++) if (G.cells[i]) { const l = findLine(G.cells, G.N, G.K, i, G.cells[i]); if (l) { line = l; who = G.cells[i]; } }
      if (line) {
        if (who !== mover) return null;             // ряд у того, кто сейчас ходит, — партия кончилась бы раньше
        for (let i = 0; i < n; i++) if (G.cells[i] === G.turn && findLine(G.cells, G.N, G.K, i, G.turn)) return null;
        G.over = true; G.winner = who; G.line = line;
      } else if (G.count === n) { G.over = true; G.winner = DRAW; }
    }
    return G;
  }

  /* ═══ Сетевой формат состояния ═══
   * 3×3 ('tictac') — как в прежней версии: { board: [9 × 'X'|'O'|null], current: 'X'|'O' }, ✕ — у создателя комнаты (место 0).
   * Остальные варианты (свои id в KuNet, старые клиенты их не видят):
   *   { v: 2, g: вариант, m: строка клеток '.xo', x: место (0/1), играющее ✕ в этой партии, n: число ходов, l: последний ход } */
  const NET_IDS = { c3: 'tictac', c4: 'tictac_4', c5: 'tictac_5', g15: 'tictac_g15', u9: 'tictac_u' };
  function netVariant(game) { for (const v in NET_IDS) if (NET_IDS[v] === game) return v; return null; }
  function netEncode(G, xSeat) {
    if (G.v === 'c3') {
      // как прежняя версия: после последнего хода current не меняется (ходивший), иначе — следующий
      const cur = G.over ? 3 - G.turn : G.turn;
      return { board: Array.from(G.cells, p => (p === X ? 'X' : p === O ? 'O' : null)), current: cur === X ? 'X' : 'O' };
    }
    return { v: 2, g: G.v, m: Array.from(G.cells, p => (p === X ? 'x' : p === O ? 'o' : '.')).join(''), x: xSeat === 1 ? 1 : 0, n: G.count, l: G.last };
  }
  function netInitial(v, xSeat) { return netEncode(newGame(v), xSeat); }
  // → { G, xSeat } или null (чужой/испорченный формат)
  function netDecode(v, st) {
    if (!st || typeof st !== 'object') return null;
    if (v === 'c3') {
      if (!Array.isArray(st.board) || st.board.length !== 9) return null;
      const cells = st.board.map(x => (x === 'X' ? X : x === 'O' ? O : 0));
      let last = -1;
      const G = fromCells('c3', cells, last);
      return G ? { G, xSeat: 0 } : null;
    }
    if (st.v !== 2 || st.g !== v || typeof st.m !== 'string' || (st.x !== 0 && st.x !== 1)) return null;
    const n = VARIANTS[v].N * VARIANTS[v].N;
    if (st.m.length !== n || !/^[.xo]+$/.test(st.m)) return null;
    const cells = Array.from(st.m, ch => (ch === 'x' ? X : ch === 'o' ? O : 0));
    const G = fromCells(v, cells, st.l);
    if (!G) return null;
    if (v === 'u9' && G.count && G.last < 0 && !G.over) return null;   // без последнего хода не понять, куда ходить
    return { G, xSeat: st.x };
  }

  // Ходы стороны, которая сейчас ходит, сразу выигрывающие партию
  function winningMoves(G) {
    const out = [];
    for (const m of legalMoves(G)) { const H = clone(G); play(H, m); if (H.winner === G.turn) out.push(m); }
    return out;
  }
  // Клетки, где знак p сразу собрал бы ряд (без учёта очереди хода; только для вариантов «в ряд»)
  function winCells(G, p) {
    const out = [];
    if (G.sub) return out;
    for (let i = 0; i < G.n; i++) {
      if (G.cells[i]) continue;
      G.cells[i] = p;
      if (findLine(G.cells, G.N, G.K, i, p)) out.push(i);
      G.cells[i] = 0;
    }
    return out;
  }

  /* ═══ ИИ: общие помощники ═══ */
  const pick = a => a[(rnd() * a.length) | 0];
  function weighted(list) {                       // list: [[ход, вес], …]
    let s = 0; for (const [, w] of list) s += w;
    let r = rnd() * s;
    for (const [m, w] of list) { r -= w; if (r <= 0) return m; }
    return list[list.length - 1][0];
  }

  /* ═══ 3×3: полный перебор (минимакс с памятью) ═══
   * Оценка позиции для того, кто ходит: >0 — выигрыш (больше — быстрее), 0 — ничья, <0 — проигрыш. */
  const V3 = new Int8Array(19683).fill(-128);
  const T3 = [null, new Float32Array(19683).fill(-1), new Float32Array(19683).fill(-1)];
  function idx3(c) { let k = 0; for (let i = 8; i >= 0; i--) k = k * 3 + c[i]; return k; }
  function winner3(c) {
    for (const l of L3) { const a = c[l[0]]; if (a && a === c[l[1]] && a === c[l[2]]) return a; }
    return 0;
  }
  function empties3(c) { let e = 0; for (let i = 0; i < 9; i++) if (!c[i]) e++; return e; }
  function neg3(c, p) {
    const k = idx3(c);
    if (V3[k] !== -128) return V3[k];
    const e = empties3(c);
    let v;
    if (winner3(c)) v = -(1 + e);                 // предыдущий ход собрал ряд — тот, кто ходит, проиграл
    else if (!e) v = 0;
    else {
      v = -100;
      for (let i = 0; i < 9; i++) if (!c[i]) { c[i] = p; const r = -neg3(c, 3 - p); c[i] = 0; if (r > v) v = r; }
    }
    V3[k] = v;
    return v;
  }
  // «Ловушечность»: вероятность выигрыша ИИ (me), если ИИ играет только оптимальные ходы, а соперник —
  // «как человек»: выигрывает, если может, закрывает единственную угрозу, в остальном ходит наугад.
  function trap3(c, toMove, me) {
    const k = idx3(c), memo = T3[me];
    if (memo[k] >= 0) return memo[k];
    let r = 0;
    const w = winner3(c), e = empties3(c);
    if (w) r = w === me ? 1 : 0;
    else if (!e) r = 0;
    else if (toMove === me) {
      const best = neg3(c, me);
      for (let i = 0; i < 9; i++) if (!c[i]) {
        c[i] = me;
        if (-neg3(c, 3 - me) === best) r = Math.max(r, trap3(c, 3 - me, me));
        c[i] = 0;
      }
    } else {
      const opp = toMove, wins = [], blocks = [], all = [];
      for (let i = 0; i < 9; i++) if (!c[i]) {
        all.push(i);
        c[i] = opp; if (winner3(c)) wins.push(i);
        c[i] = me; if (winner3(c)) blocks.push(i);
        c[i] = 0;
      }
      const moves = wins.length ? wins : blocks.length === 1 ? blocks : all;
      let s = 0;
      for (const i of moves) { c[i] = opp; s += trap3(c, me, me); c[i] = 0; }
      r = s / moves.length;
    }
    memo[k] = r;
    return r;
  }
  // Кандидаты сложного ИИ 3×3 с весами: только ходы с лучшим исходом (никогда не проигрывает);
  // среди равноценных — с весом по «ловушечности» (чаще ходы, где сопернику легче ошибиться).
  function candidates3(G) {
    const c = Int8Array.from(G.cells), me = G.turn, moves = legalMoves(G);
    if (!moves.length) return [];
    const val = moves.map(m => { c[m] = me; const v = -neg3(c, 3 - me); c[m] = 0; return v; });
    const best = Math.max(...val);
    const opt = moves.filter((m, j) => val[j] === best);
    if (best > 0) return opt.map(m => [m, 1]);     // выигрыш: самый быстрый (любой из равных)
    const tr = opt.map(m => { c[m] = me; const t = trap3(c, 3 - me, me); c[m] = 0; return t; });
    // вес обратно пропорционален квадрату «шанса соперника не ошибиться»: ход, после которого соперник
    // проигрывает вдвое чаще, выбирается в ~4 раза чаще; ходы без ловушек — редко, но возможны
    return opt.map((m, j) => { const q = 1 - tr[j] + 0.02; return [m, 1 / (q * q)]; });
  }
  function lineThreats3(c, p) {                   // клетки, где p сразу собирает ряд
    const out = [];
    for (let i = 0; i < 9; i++) if (!c[i]) { c[i] = p; if (winner3(c)) out.push(i); c[i] = 0; }
    return out;
  }
  function pick3(G, level, info, hint) {
    const me = G.turn, c = Int8Array.from(G.cells), moves = legalMoves(G);
    if (level === 'hard') {
      const cand = candidates3(G);
      if (hint) { cand.sort((a, b) => b[1] - a[1]); info.reason = 'best'; return cand[0][0]; }
      info.reason = 'minimax'; info.cands = cand.length;
      return weighted(cand);
    }
    const wins = lineThreats3(c, me), blocks = lineThreats3(c, 3 - me);
    if (level === 'medium') {
      if (wins.length) { info.reason = 'win'; return pick(wins); }
      if (blocks.length && rnd() < 0.85) { info.reason = 'block'; return pick(blocks); }
      if (rnd() < 0.25) { info.reason = 'random'; return pick(moves); }
      info.reason = 'shape';
      if (!c[4]) return 4;
      const corners = [0, 2, 6, 8].filter(i => !c[i]);
      return corners.length ? pick(corners) : pick(moves);
    }
    if (wins.length && rnd() < 0.5) { info.reason = 'win'; return pick(wins); }
    if (blocks.length && rnd() < 0.3) { info.reason = 'block'; return pick(blocks); }
    info.reason = 'random';
    return pick(moves);
  }

  /* ═══ «В ряд» на больших полях (4×4, 5×5, гомоку): окна, угрозы, альфа-бета ═══ */
  const GEO = {};
  function geo(v) {
    if (GEO[v]) return GEO[v];
    const { N, K } = VARIANTS[v], n = N * N;
    const wins = [];
    for (const [dr, dc] of DIRS)
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const er = r + dr * (K - 1), ec = c + dc * (K - 1);
        if (er < 0 || er >= N || ec < 0 || ec >= N) continue;
        const w = [];
        for (let k = 0; k < K; k++) w.push((r + dr * k) * N + (c + dc * k));
        wins.push(w);
      }
    const W = wins.length, wc = new Int16Array(W * K);
    wins.forEach((w, j) => w.forEach((x, k) => { wc[j * K + k] = x; }));
    const per = Array.from({ length: n }, () => []);
    wins.forEach((w, j) => w.forEach(x => per[x].push(j)));
    const wOff = new Int32Array(n + 1), wl = [];
    for (let i = 0; i < n; i++) { wOff[i] = wl.length; for (const j of per[i]) wl.push(j); }
    wOff[n] = wl.length;
    const R = N >= 9 ? 2 : N;                     // кандидаты — не дальше R от занятых клеток (малые поля — все)
    const nOff = new Int32Array(n + 1), nl = [];
    for (let i = 0; i < n; i++) {
      nOff[i] = nl.length;
      const r0 = (i / N) | 0, c0 = i % N;
      for (let r = Math.max(0, r0 - R); r <= Math.min(N - 1, r0 + R); r++)
        for (let c = Math.max(0, c0 - R); c <= Math.min(N - 1, c0 + R); c++)
          if (r !== r0 || c !== c0) nl.push(r * N + c);
    }
    nOff[n] = nl.length;
    return (GEO[v] = { N, K, n, W, wc, wOff, wList: Int16Array.from(wl), nOff, nList: Int32Array.from(nl) });
  }

  // Ключи Зобриста (детерминированный генератор — одинаково в потоке и в тестах)
  const ZOB = (() => {
    let s = 0x9e3779b9;
    const nx = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s | 0; };
    return [null, Int32Array.from({ length: 225 }, nx), Int32Array.from({ length: 225 }, nx)];
  })();
  const SIDE_KEY = 0x5bd1e995 | 0;

  const WIN = 1000000, INF = 1e9, ABORT = { abort: true };
  // Ценность окна по числу своих знаков (в окне нет чужих). Последний элемент — собранный ряд (ловится отдельно).
  const WV = { 5: [0, 1, 8, 50, 320, 1500], 4: [0, 1, 14, 130, 600] };

  function Searcher(v) {
    const g = geo(v), { N, K, n, W, wc, wOff, wList, nOff, nList } = g, wv = WV[K];
    const cells = new Int8Array(n), near = new Int16Array(n);
    const cnt = [null, new Int8Array(W), new Int8Array(W)];
    const sc = [0, 0, 0], four = [0, 0, 0], five = [0, 0, 0];
    const stackM = new Int16Array(n + 1), stackP = new Int8Array(n + 1);
    const S = { cells, sc, four, five, stones: 0, hash: 0, sp: 0, nodes: 0, deadline: Infinity, vDeadline: Infinity, g };

    function place(i, p) {
      const o = 3 - p, cp = cnt[p], co = cnt[o];
      cells[i] = p; S.stones++; S.hash ^= ZOB[p][i];
      stackM[S.sp] = i; stackP[S.sp] = p; S.sp++;
      for (let t = wOff[i], e = wOff[i + 1]; t < e; t++) {
        const w = wList[t], a = cp[w], b = co[w];
        if (b === 0) {
          sc[p] += wv[a + 1] - wv[a];
          if (a === K - 2) four[p]++;
          else if (a === K - 1) { four[p]--; five[p]++; }
        } else if (a === 0) {
          sc[o] -= wv[b];
          if (b === K - 1) four[o]--;
        }
        cp[w] = a + 1;
      }
      for (let t = nOff[i], e = nOff[i + 1]; t < e; t++) near[nList[t]]++;
    }
    function remove() {
      S.sp--;
      const i = stackM[S.sp], p = stackP[S.sp], o = 3 - p, cp = cnt[p], co = cnt[o];
      cells[i] = 0; S.stones--; S.hash ^= ZOB[p][i];
      for (let t = wOff[i], e = wOff[i + 1]; t < e; t++) {
        const w = wList[t], a = cp[w] - 1, b = co[w];
        if (b === 0) {
          sc[p] -= wv[a + 1] - wv[a];
          if (a === K - 2) four[p]--;
          else if (a === K - 1) { four[p]++; five[p]--; }
        } else if (a === 0) {
          sc[o] += wv[b];
          if (b === K - 1) four[o]++;
        }
        cp[w] = a;
      }
      for (let t = nOff[i], e = nOff[i + 1]; t < e; t++) near[nList[t]]--;
    }
    function unwindTo(sp) { while (S.sp > sp) remove(); }

    // Пустая клетка окна w (для окон с одной пустой)
    function emptyOf(w) { for (let k = 0; k < K; k++) { const x = wc[w * K + k]; if (!cells[x]) return x; } return -1; }
    // Различные клетки, где p сразу собирает ряд
    function winCellsOf(p, out) {
      out.length = 0;
      if (!four[p]) return out;
      const cp = cnt[p], co = cnt[3 - p];
      for (let w = 0; w < W; w++) if (cp[w] === K - 1 && co[w] === 0) { const x = emptyOf(w); if (out.indexOf(x) < 0) out.push(x); }
      return out;
    }
    // Новые клетки-выигрыши p в окнах через клетку i (после хода в i)
    function winCellsThrough(i, p, out) {
      out.length = 0;
      const cp = cnt[p], co = cnt[3 - p];
      for (let t = wOff[i], e = wOff[i + 1]; t < e; t++) {
        const w = wList[t];
        if (cp[w] === K - 1 && co[w] === 0) { const x = emptyOf(w); if (out.indexOf(x) < 0) out.push(x); }
      }
      return out;
    }
    // Эвристика хода: прирост своих окон (атака) + прирост окон соперника, если бы он сыграл сюда (защита)
    function hScore(i, s) {
      const o = 3 - s, cs = cnt[s], co = cnt[o];
      let atk = 0, def = 0;
      for (let t = wOff[i], e = wOff[i + 1]; t < e; t++) {
        const w = wList[t], a = cs[w], b = co[w];
        if (b === 0) atk += wv[a + 1] - wv[a];
        if (a === 0) def += wv[b + 1] - wv[b];
      }
      return atk + def * 0.9;
    }
    const candM = new Int16Array(n), candH = new Float64Array(n);
    // Кандидаты: пустые клетки рядом с занятыми, лучшие M по эвристике → в буфер out; возвращает их число
    function genMovesInto(s, M, out) {
      let m = 0;
      if (S.stones === 0) {                         // первый ход — в центре (на 5×5 — и вокруг него)
        const c = (N >> 1) * N + (N >> 1);
        const first = N % 2 === 0 ? [c, c - 1, c - N, c - N - 1]
          : N === 5 ? [c, c - 1, c + 1, c - N, c + N, c - N - 1, c - N + 1, c + N - 1, c + N + 1] : [c];
        first.forEach((x, k) => { out[k] = x; });
        return first.length;
      }
      for (let i = 0; i < n; i++) if (!cells[i] && near[i]) { candM[m] = i; candH[m] = hScore(i, s); m++; }
      // частичная сортировка выбором: первые M лучших
      const top = Math.min(M, m);
      for (let a = 0; a < top; a++) {
        let bi = a;
        for (let b = a + 1; b < m; b++) if (candH[b] > candH[bi]) bi = b;
        if (bi !== a) {
          const tm = candM[a]; candM[a] = candM[bi]; candM[bi] = tm;
          const th = candH[a]; candH[a] = candH[bi]; candH[bi] = th;
        }
        out[a] = candM[a];
      }
      return top;
    }
    const genBuf = new Int16Array(n + 1);
    function genMoves(s, M) { const k = genMovesInto(s, M, genBuf); return Array.from(genBuf.subarray(0, k)); }
    function evalS(s) { return sc[s] * 1.15 - sc[3 - s]; }

    // Таблица позиций на типизированных массивах (без мусора для сборщика: поиск не «подвисает» на сборке памяти)
    const TT_SIZE = 1 << 17, TT_MASK = TT_SIZE - 1;
    const ttKey = new Int32Array(TT_SIZE), ttVal = new Float64Array(TT_SIZE), ttDep = new Int8Array(TT_SIZE).fill(-1);
    const ttFlag = new Int8Array(TT_SIZE), ttBest = new Int16Array(TT_SIZE);
    const plyBuf = Array.from({ length: 50 }, () => new Int16Array(n + 1)), tmpW = [];
    let Mhi = N >= 9 ? 10 : 24, Mlo = N >= 9 ? 7 : 24;
    function negamax(s, depth, alpha, beta, ply) {
      if ((++S.nodes & 255) === 0 && now() > S.deadline) throw ABORT;
      const o = 3 - s;
      if (four[s] > 0) return WIN - ply;           // ходящий собирает ряд
      if (S.stones === n) return 0;
      let forced = -1;
      if (four[o] > 0) {
        winCellsOf(o, tmpW);
        if (tmpW.length >= 2) return -(WIN - ply - 1);   // две угрозы — не закрыть
        forced = tmpW[0];
      }
      if (forced < 0 && depth <= 0) return evalS(s);
      if (ply >= 48) return evalS(s);
      const key = s === X ? S.hash : (S.hash ^ SIDE_KEY), slot = key & TT_MASK;
      let ttMove = -1;
      if (forced < 0 && ttDep[slot] >= 0 && ttKey[slot] === key) {
        const d = ttDep[slot], tv = ttVal[slot], f = ttFlag[slot];
        if (d >= depth) {
          if (f === 0) return tv;
          if (f === 1 && tv >= beta) return tv;
          if (f === 2 && tv <= alpha) return tv;
        }
        ttMove = ttBest[slot];
      }
      const buf = plyBuf[ply];
      let m;
      if (forced >= 0) { buf[0] = forced; m = 1; }
      else {
        m = genMovesInto(s, depth >= 2 ? Mhi : Mlo, buf);
        if (ttMove >= 0 && !cells[ttMove]) {           // ход из таблицы — первым
          let j = -1;
          for (let q = 0; q < m; q++) if (buf[q] === ttMove) { j = q; break; }
          if (j < 0) { j = m; m++; }
          for (let q = j; q > 0; q--) buf[q] = buf[q - 1];
          buf[0] = ttMove;
        }
      }
      if (!m) return 0;
      const a0 = alpha;
      let best = -INF, bm = buf[0];
      for (let q = 0; q < m; q++) {
        const mv = buf[q];
        place(mv, s);
        const v = -negamax(o, forced >= 0 ? depth : depth - 1, -beta, -alpha, ply + 1);
        remove();
        if (v > best) { best = v; bm = mv; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      if (forced < 0 && (ttKey[slot] !== key || ttDep[slot] <= depth)) {
        ttKey[slot] = key; ttDep[slot] = depth; ttVal[slot] = best; ttBest[slot] = bm;
        ttFlag[slot] = best <= a0 ? 2 : best >= beta ? 1 : 0;
      }
      return best;
    }

    // Победа сплошными «четвёрками» (каждый ход — угроза собрать ряд, соперник обязан закрывать).
    // Возвращает первый ход такой атаки или -1. Ограничена по числу узлов и по времени.
    let vNodes = 0, vLimit = 0;
    const vTmp = [], mark = new Int32Array(n);
    let epoch = 0;
    function vcfRec(s, depth) {
      if (++vNodes > vLimit || ((vNodes & 63) === 0 && now() > S.vDeadline)) { vNodes = vLimit + 1; return -1; }
      const o = 3 - s;
      if (four[o] > 0 || depth <= 0) return -1;
      const cs = cnt[s], co = cnt[o], list = [];
      epoch++;
      for (let w = 0; w < W; w++) {
        if (cs[w] !== K - 2 || co[w] !== 0) continue;
        for (let k = 0; k < K; k++) { const x = wc[w * K + k]; if (!cells[x] && mark[x] !== epoch) { mark[x] = epoch; list.push(x); } }
      }
      for (const i of list) {
        place(i, s);
        const wcs = winCellsThrough(i, s, []);
        let ok = false;
        if (wcs.length >= 2) ok = true;
        else if (wcs.length === 1) {
          place(wcs[0], o);
          if (four[o] === 0) ok = vcfRec(s, depth - 1) >= 0;
          remove();
        }
        remove();
        if (ok) return i;
        if (vNodes > vLimit) return -1;
      }
      return -1;
    }
    function vcf(s, depth, limit) {
      if (four[s] > 0) return winCellsOf(s, vTmp)[0];
      vNodes = 0; vLimit = limit;
      const sp = S.sp;
      const r = vcfRec(s, depth);
      unwindTo(sp);
      return r;
    }

    // Победа угрозами (VCT, только гомоку): четвёрки и «тройки» — ходы, после которых грозит открытая четвёрка.
    // На тройку защитник отвечает в клетках её окон (концы и дальние концы); его встречная четвёрка — опровержение.
    // Оптимистична для нападающего — поэтому используется для защиты: найти ходы, ломающие такие атаки соперника.
    // Пустые клетки окон через i, где у s K−2 знаков и нет чужих: точки открытой четвёрки и защиты от тройки
    function threeCells(i, s, out) {
      out.length = 0;
      const cs = cnt[s], co = cnt[3 - s];
      for (let t = wOff[i], e = wOff[i + 1]; t < e; t++) {
        const w = wList[t];
        if (cs[w] !== K - 2 || co[w] !== 0) continue;
        for (let k = 0; k < K; k++) { const x = wc[w * K + k]; if (!cells[x] && out.indexOf(x) < 0) out.push(x); }
      }
      return out;
    }
    const tTmp = [];
    function isThree(i, s) {                      // после хода s в i: есть ли ход к двум клеткам-выигрышам?
      const defs = threeCells(i, s, []);
      for (const f of defs) {
        place(f, s);
        const k = winCellsThrough(f, s, tTmp).length;
        remove();
        if (k >= 2) return defs;
      }
      return null;
    }
    let tNodes = 0, tLimit = 0;
    function vctRec(s, depth) {
      if (++tNodes > tLimit || ((tNodes & 63) === 0 && now() > S.vDeadline)) { tNodes = tLimit + 1; return false; }
      const o = 3 - s, cs = cnt[s], co = cnt[o];
      if (four[s] > 0) return true;
      if (four[o] > 0 || depth <= 0) return false;
      const fours = [], threes = [];
      epoch++;
      for (let w = 0; w < W; w++) {
        if (co[w] !== 0) continue;
        const a = cs[w];
        if (a !== K - 2 && a !== K - 3) continue;
        const list = a === K - 2 ? fours : threes;
        for (let k = 0; k < K; k++) { const x = wc[w * K + k]; if (!cells[x] && mark[x] !== epoch) { mark[x] = epoch; list.push(x); } }
      }
      for (const i of fours) {
        place(i, s);
        const wcs = winCellsThrough(i, s, []);
        let ok = wcs.length >= 2;
        if (!ok && wcs.length === 1) { place(wcs[0], o); if (four[o] === 0) ok = vctRec(s, depth - 1); remove(); }
        remove();
        if (ok) return true;
        if (tNodes > tLimit) return false;
      }
      // тройки — сначала самые сильные по эвристике (точки «вилок»), не больше 8 на узел
      if (threes.length > 1) {
        const hs = threes.map(i => hScore(i, s));
        const idx = threes.map((x, k) => k).sort((a, b) => hs[b] - hs[a]).slice(0, depth >= 3 ? 8 : 6);
        const top = idx.map(k => threes[k]);
        threes.length = 0; for (const x of top) threes.push(x);
      }
      for (const i of threes) {
        place(i, s);
        const defs = isThree(i, s);
        let ok = false;
        if (defs && defs.length) {
          ok = true;
          for (const d of defs) {
            place(d, o);
            const r = four[o] === 0 && vctRec(s, depth - 1);
            remove();
            if (!r) { ok = false; break; }
          }
        }
        remove();
        if (ok) return true;
        if (tNodes > tLimit) return false;
      }
      return false;
    }
    // → 1 — атака найдена, 0 — доказано, что её нет (в пределах глубины), -1 — не успели (лимит узлов/времени)
    function vct(s, depth, limit) {
      if (four[s] > 0) return 1;
      tNodes = 0; tLimit = limit;
      const sp = S.sp;
      const r = vctRec(s, depth);
      unwindTo(sp);
      return r ? 1 : tNodes > tLimit ? -1 : 0;
    }

    // Корневой поиск с итеративным углублением. tol — допуск «равноценности» для разнообразия ходов.
    function rootSearch(s, rootMoves, maxDepth, tol, info) {
      const o = 3 - s;
      let order = rootMoves.slice(), bestMove = order[0], cands = [order[0]], reached = 0;
      for (let d = 1; d <= maxDepth; d++) {
        const sp = S.sp, scored = [];
        let best = -INF;
        try {
          for (const m of order) {
            place(m, s);
            const lo = best === -INF ? -INF : best - tol - 1;
            const v = -negamax(o, d - 1, -INF, -lo, 1);
            remove();
            scored.push([m, v]);
            if (v > best) best = v;
          }
        } catch (e) {
          if (e !== ABORT) throw e;
          unwindTo(sp);
          break;
        }
        reached = d;
        scored.sort((a, b) => b[1] - a[1]);
        order = scored.map(x => x[0]);
        bestMove = order[0];
        const t = Math.abs(best) >= WIN / 2 ? 0 : tol;
        cands = scored.filter(x => x[1] >= best - t).map(x => x[0]);
        info.score = best;
        if (Math.abs(best) >= WIN / 2) break;       // найден форсированный выигрыш/проигрыш
        if (S.stones + d >= n) break;              // дальше считать нечего
      }
      info.depth = reached;
      if (cands.length <= 1) return bestMove;
      // среди равноценных по поиску — ходы «естественнее» по эвристике (центр, свои и чужие ряды); разнообразие — из двух лучших
      cands.sort((a, b) => hScore(b, s) - hScore(a, s));
      info.cands = cands.length;
      return tol > 0 ? pick(cands.slice(0, 2)) : cands[0];
    }

    return {
      S, place, remove, unwindTo, genMoves, hScore, winCellsOf, winCellsThrough, vcf, vct, negamax, rootSearch, evalS,
      setWidth(hi, lo) { Mhi = hi; Mlo = lo; }
    };
  }

  function loadSearcher(G) {
    const E = Searcher(G.v);
    let p = X;
    for (const m of G.moves) { E.place(m, p); p = 3 - p; }
    E.S.sp = 0;                                    // позицию партии не откатываем
    return E;
  }

  function pickK(G, level, deadline, info, hint) {
    const E = loadSearcher(G), S = E.S, s = G.turn, o = 3 - s, N = G.N;
    S.deadline = deadline;
    const tmp = [];
    // 1) свой ряд — сразу
    const wins = E.winCellsOf(s, []).slice();
    if (wins.length && (level !== 'easy' || rnd() < 0.7)) { info.reason = 'win'; return pick(wins); }
    // 2) закрыть ряд соперника
    const blocks = E.winCellsOf(o, tmp).slice();
    if (blocks.length) {
      const p = level === 'hard' ? 1 : level === 'medium' ? 0.9 : 0.55;
      if (rnd() < p) {
        info.reason = 'block';
        if (blocks.length === 1) return blocks[0];
        blocks.sort((a, b) => E.hScore(b, s) - E.hScore(a, s));
        return blocks[0];
      }
    }
    if (level === 'easy') {
      info.reason = 'easy';
      const top = E.genMoves(s, 10);
      if (rnd() < 0.5 && S.stones > 0) {
        // любая клетка рядом с занятыми
        const all = [];
        for (let i = 0; i < G.n; i++) if (!S.cells[i] && near1(G, i)) all.push(i);
        if (all.length) return pick(all);
      }
      return pick(top.slice(0, 6));
    }
    if (level === 'medium') {
      info.reason = 'greedy';
      const top = E.genMoves(s, 4);
      if (S.stones === 0) return pick(top);
      return rnd() < 0.6 ? top[0] : pick(top);
    }
    // ── сложный ──
    const big = N >= 9, t0 = now(), span = Math.max(0, deadline - t0);
    // 3) своя победа сплошными четвёрками (на поиск угроз — не больше ~45 % времени хода)
    S.vDeadline = t0 + span * 0.2;
    const myV = E.vcf(s, big ? 12 : 8, big ? 12000 : 6000);
    if (myV >= 0) { info.reason = 'vcf'; return myV; }
    // 4) у соперника есть такая атака → только ходы, которые её ломают
    let rootMoves = null;
    S.vDeadline = now() + span * 0.15;
    const oppV = E.vcf(o, big ? 12 : 8, big ? 12000 : 6000);
    if (oppV >= 0) {
      const cand = E.genMoves(s, big ? 24 : G.n);
      const refute = [], stopAt = t0 + span * 0.5;
      for (const m of cand) {
        E.place(m, s);
        S.vDeadline = stopAt;
        const still = E.vcf(o, big ? 12 : 8, big ? 2500 : 1500) >= 0;
        E.remove();
        if (!still) refute.push(m);
        if (now() > stopAt) break;
      }
      if (refute.length) { rootMoves = refute; info.defend = refute.length; }
    } else if (big) {
      // 4б) у соперника есть атака тройками и четвёрками («вилка» через несколько ходов) → ходы, которые её гасят
      S.vDeadline = now() + span * 0.1;
      if (E.vct(o, 3, 6000) === 1) {
        const cand = E.genMoves(s, 20), refute = [], stopAt = t0 + span * 0.5;
        for (const m of cand) {
          E.place(m, s);
          if (S.four[s] > 0) { E.remove(); continue; }          // своя четвёрка сама по себе атаку не гасит
          S.vDeadline = stopAt;
          const r = E.vct(o, 3, 3000);
          E.remove();
          if (r === 0) refute.push(m);                           // только если доказано, что атаки больше нет
          if (now() > stopAt) break;
        }
        if (refute.length) { rootMoves = refute; info.defend = refute.length; info.threat = 'vct'; }
      }
    }
    if (!rootMoves) rootMoves = E.genMoves(s, big ? 14 : G.n);
    if (rootMoves.length === 1) { info.reason = 'only'; return rootMoves[0]; }
    // 5) альфа-бета с итеративным углублением до дедлайна
    info.reason = 'search';
    const tol = hint ? 0 : (big ? 6 : 4);
    return E.rootSearch(s, rootMoves, big ? 12 : G.n, tol, info);
  }
  function near1(G, i) {
    const N = G.N, r0 = (i / N) | 0, c0 = i % N;
    for (let r = Math.max(0, r0 - 1); r <= Math.min(N - 1, r0 + 1); r++)
      for (let c = Math.max(0, c0 - 1); c <= Math.min(N - 1, c0 + 1); c++) if (G.cells[r * N + c]) return true;
    return false;
  }

  /* ═══ Ультимативные: состояние на битовых масках, поиск Монте-Карло (UCT) ═══
   * st: [0..8] маски ✕ по полям, [9..17] маски ○, 18 выигранные поля ✕, 19 — ○, 20 закрытые поля,
   *     21 поле, куда обязан ходить (-1 — любое), 22 кто ходит, 23 итог (0 — идёт, 1/2 — победа, 3 — ничья) */
  const POP = new Uint8Array(512), NTH = new Int8Array(512 * 9), W3 = new Uint8Array(512);
  (() => {
    const lm = L3.map(l => (1 << l[0]) | (1 << l[1]) | (1 << l[2]));
    for (let m = 0; m < 512; m++) {
      let k = 0;
      for (let b = 0; b < 9; b++) if ((m >> b) & 1) NTH[m * 9 + k++] = b;
      POP[m] = k;
      W3[m] = lm.some(x => (m & x) === x) ? 1 : 0;
    }
  })();
  function uState(G) {
    const st = new Int16Array(24);
    for (let i = 0; i < 81; i++) {
      const p = G.cells[i];
      if (p) st[(p === X ? 0 : 9) + ((i / 9) | 0)] |= 1 << (i % 9);
    }
    for (let b = 0; b < 9; b++) {
      if (G.sub[b] === X) st[18] |= 1 << b;
      if (G.sub[b] === O) st[19] |= 1 << b;
      if (G.sub[b]) st[20] |= 1 << b;
    }
    st[21] = G.forced; st[22] = G.turn; st[23] = G.over ? G.winner : 0;
    return st;
  }
  function uPlay(st, i) {
    const b = (i / 9) | 0, c = i - b * 9, p = st[22], bi = p === X ? 0 : 9, si = p === X ? 18 : 19;
    const m = st[bi + b] | (1 << c);
    st[bi + b] = m;
    if (W3[m]) {
      st[si] |= 1 << b; st[20] |= 1 << b;
      if (W3[st[si]]) st[23] = p;
    } else if ((st[b] | st[9 + b]) === 511) st[20] |= 1 << b;
    if (!st[23] && st[20] === 511) st[23] = DRAW;
    st[21] = (st[20] >> c) & 1 ? -1 : c;
    st[22] = 3 - p;
  }
  function uLegal(st, out) {
    let k = 0;
    if (st[23]) return 0;
    const f = st[21];
    if (f >= 0) {
      const e = ~(st[f] | st[9 + f]) & 511;
      for (let j = 0, q = POP[e]; j < q; j++) out[k++] = f * 9 + NTH[e * 9 + j];
    } else for (let b = 0; b < 9; b++) {
      if ((st[20] >> b) & 1) continue;
      const e = ~(st[b] | st[9 + b]) & 511;
      for (let j = 0, q = POP[e]; j < q; j++) out[k++] = b * 9 + NTH[e * 9 + j];
    }
    return k;
  }
  function uRollout(st) {
    while (!st[23]) {
      const f = st[21];
      let mv;
      if (f >= 0) {
        const e = ~(st[f] | st[9 + f]) & 511;
        mv = f * 9 + NTH[e * 9 + ((rnd() * POP[e]) | 0)];
      } else {
        let tot = 0;
        for (let b = 0; b < 9; b++) if (!((st[20] >> b) & 1)) tot += POP[~(st[b] | st[9 + b]) & 511];
        let r = (rnd() * tot) | 0;
        mv = -1;
        for (let b = 0; b < 9 && mv < 0; b++) {
          if ((st[20] >> b) & 1) continue;
          const e = ~(st[b] | st[9 + b]) & 511, q = POP[e];
          if (r < q) mv = b * 9 + NTH[e * 9 + r]; else r -= q;
        }
      }
      uPlay(st, mv);
    }
    return st[23];
  }
  // Тактика корня: ходы, сразу выигрывающие партию, и ходы, после которых у соперника нет немедленной победы
  function uTactics(st) {
    const me = st[22], buf = new Int16Array(81), buf2 = new Int16Array(81), tmp = new Int16Array(24), t2 = new Int16Array(24);
    const k = uLegal(st, buf), all = Array.from(buf.subarray(0, k)), wins = [], safe = [];
    for (const m of all) {
      tmp.set(st); uPlay(tmp, m);
      if (tmp[23] === me) { wins.push(m); continue; }
      if (tmp[23]) { safe.push(m); continue; }
      const k2 = uLegal(tmp, buf2);
      let bad = false;
      for (let j = 0; j < k2 && !bad; j++) { t2.set(tmp); uPlay(t2, buf2[j]); if (t2[23] === 3 - me) bad = true; }
      if (!bad) safe.push(m);
    }
    return { all, wins, safe };
  }
  // Дерево — в типизированных массивах (узлы и списки неиспробованных ходов): без мусора для сборщика памяти,
  // поэтому ход не «подвисает» на сборке и укладывается в бюджет времени
  function mcts(st, rootMoves, deadline, maxIter, info) {
    const CAP = maxIter + 2, POOL = Math.max(4096, maxIter * 24);
    const nN = new Int32Array(CAP), nW = new Float64Array(CAP), nMv = new Int8Array(CAP), nP = new Int8Array(CAP);
    const nPar = new Int32Array(CAP), nFirst = new Int32Array(CAP), nNext = new Int32Array(CAP);
    const nOff = new Int32Array(CAP), nCnt = new Int16Array(CAP), pool = new Int8Array(POOL + 81);
    let used = 1, poolUsed = 0;
    nMv[0] = -1; nP[0] = 3 - st[22]; nPar[0] = -1; nFirst[0] = -1; nNext[0] = -1;
    for (const m of rootMoves) pool[poolUsed++] = m;
    nOff[0] = 0; nCnt[0] = rootMoves.length;
    const cur = new Int16Array(24), buf = new Int16Array(81), C = 1.25;
    let it = 0;
    while (it < maxIter) {
      if ((it & 63) === 0 && it > 0 && now() > deadline) break;
      it++;
      cur.set(st);
      let node = 0;
      // выбор: по UCT, пока у узла нет неиспробованных ходов
      while (nCnt[node] === 0 && nFirst[node] >= 0 && !cur[23]) {
        const lnN = Math.log(nN[node]);
        let best = -1, bk = -1;
        for (let k = nFirst[node]; k >= 0; k = nNext[k]) {
          const u = nW[k] / nN[k] + C * Math.sqrt(lnN / nN[k]);
          if (u > best) { best = u; bk = k; }
        }
        node = bk; uPlay(cur, nMv[node]);
      }
      // расширение: случайный неиспробованный ход
      if (!cur[23] && nCnt[node] > 0 && used < CAP) {
        const off = nOff[node], cnt = nCnt[node], j = (rnd() * cnt) | 0, mv = pool[off + j];
        pool[off + j] = pool[off + cnt - 1]; nCnt[node] = cnt - 1;
        const p = cur[22];
        uPlay(cur, mv);
        const k = uLegal(cur, buf);
        if (poolUsed + k > POOL) break;
        const ch = used++;
        nMv[ch] = mv; nP[ch] = p; nPar[ch] = node; nFirst[ch] = -1; nN[ch] = 0; nW[ch] = 0;
        nNext[ch] = nFirst[node]; nFirst[node] = ch;
        nOff[ch] = poolUsed; for (let q = 0; q < k; q++) pool[poolUsed++] = buf[q];
        nCnt[ch] = k;
        node = ch;
      }
      // случайная доигровка и обратное распространение (победа — 1, ничья — ½ тому, кто сделал ход в узел)
      const w = cur[23] || uRollout(cur);
      for (let nd = node; nd >= 0; nd = nPar[nd]) { nN[nd]++; if (w === nP[nd]) nW[nd] += 1; else if (w === DRAW) nW[nd] += 0.5; }
    }
    info.iters = it;
    let best = -1;
    for (let k = nFirst[0]; k >= 0; k = nNext[k]) if (best < 0 || nN[k] > nN[best]) best = k;
    if (best >= 0) info.winrate = Math.round(nW[best] / nN[best] * 100) / 100;
    return best >= 0 ? nMv[best] : pick(rootMoves);
  }
  function pickU(G, level, deadline, info, hint) {
    const st = uState(G), tac = uTactics(st);
    if (!tac.all.length) return -1;
    if (tac.wins.length && (level !== 'easy' || rnd() < 0.5)) { info.reason = 'win'; return pick(tac.wins); }
    if (level === 'easy') {
      info.reason = 'easy';
      // иногда берёт малое поле, в остальном — наугад
      if (rnd() < 0.35) {
        const takes = tac.all.filter(m => { const b = (m / 9) | 0, sh = m % 9, mask = st[(st[22] === X ? 0 : 9) + b] | (1 << sh); return W3[mask]; });
        if (takes.length) return pick(takes);
      }
      return pick(tac.all);
    }
    let moves = tac.all;
    if (tac.safe.length && tac.safe.length < tac.all.length && (level === 'hard' || rnd() < 0.7)) { moves = tac.safe; info.safe = moves.length; }
    if (moves.length === 1) { info.reason = 'only'; return moves[0]; }
    info.reason = 'mcts';
    return mcts(st, moves, deadline, level === 'hard' ? 150000 : 700, info);
  }

  /* ═══ Выбор хода ИИ ═══
   * req: { v, moves, level: easy|medium|hard, budget?: мс, hint?: true — подсказка (лучший ход без разнообразия) } */
  const BUDGET = {
    easy:   { c3: 0, c4: 40, c5: 40, g15: 60, u9: 40 },
    medium: { c3: 0, c4: 80, c5: 100, g15: 150, u9: 160 },
    hard:   { c3: 0, c4: 500, c5: 600, g15: 750, u9: 700 }
  };
  function think(req) {
    const t0 = now();
    const G = fromMoves(req.v, req.moves);
    if (!G || G.over) return { move: -1, ms: 0, info: { reason: 'over' } };
    const level = BUDGET[req.level] ? req.level : 'hard';
    const budget = typeof req.budget === 'number' ? req.budget : BUDGET[level][G.v];
    const deadline = t0 + budget, info = {};
    let move;
    if (G.v === 'c3') move = pick3(G, level, info, !!req.hint);
    else if (G.v === 'u9') move = pickU(G, level, deadline, info, !!req.hint);
    else move = pickK(G, level, deadline, info, !!req.hint);
    if (!isLegal(G, move)) { info.fallback = true; move = pick(legalMoves(G)); }
    return { move, ms: Math.round(now() - t0), info };
  }

  return {
    X, O, DRAW, VARIANTS, BUDGET, L3,
    newGame, fromMoves, fromCells, clone, play, isLegal, legalMoves, winningMoves, winCells, findLine, gridRC, cellAt,
    NET_IDS, netVariant, netEncode, netDecode, netInitial,
    think, candidates3,
    setRandom(fn) { rnd = fn || Math.random; },
    _internal: {
      neg3, trap3, geo, Searcher, loadSearcher, uState, uPlay, uLegal, uTactics, mcts,
      // для проверок: есть ли у p атака угрозами (VCT) глубины depth в позиции G (1 — есть, 0 — нет, -1 — не досчитали)
      vctOf(G, p, depth, limit) { const E = loadSearcher(G); E.S.vDeadline = Infinity; return E.vct(p, depth, limit); }
    }
  };
}
