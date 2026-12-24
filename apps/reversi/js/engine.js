'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ДВИЖОК РЕВЕРСИ (Отелло) — одна функция-фабрика без внешних зависимостей:
 * та же функция работает в основном потоке, в фоновом Web Worker (через toString) и в Node (тесты).
 *
 *  • Поля 6×6, 8×8, 10×10. Доска — массив n·n: 0 — пусто, 1 — чёрная, 2 — белая;
 *    индекс = строка·n + столбец, строка 0 — верхняя («a1» — левый верхний угол, как в нотации Отелло).
 *  • Правила: ход обязан перевернуть хотя бы одну фишку соперника; переворачиваются все линии хода;
 *    нет хода — пас; ходов нет у обоих — конец партии. В итоговом счёте пустые клетки отдаются
 *    победителю (правила WOF), при ничьей — делятся поровну.
 *  • ИИ — 5 уровней. Сильные: альфа-бета (PVS) с итеративным углублением, таблицей позиций и
 *    упорядочиванием ходов; оценка — подвижность, потенциальная подвижность, углы, X/C-клетки,
 *    стабильные фишки, чётность; в конце партии — точный перебор до конца в пределах бюджета.
 * ═════════════════════════════════════════════════════════════ */
function ReversiEngine() {
  'use strict';
  const SIZES = [6, 8, 10];
  const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();

  /* ═══ 1. Простые правила на плоском массиве (для интерфейса, записи партии и проверок) ═══ */
  const DR = [-1, -1, -1, 0, 0, 1, 1, 1], DC = [-1, 0, 1, -1, 1, -1, 0, 1];

  function initialBoard(n) {
    const b = new Array(n * n).fill(0), h = n / 2;
    // как в Отелло: белые d4 и e5, чёрные e4 и d5 (для 8×8)
    b[(h - 1) * n + h - 1] = 2; b[(h - 1) * n + h] = 1; b[h * n + h - 1] = 1; b[h * n + h] = 2;
    return b;
  }

  // Линии переворота для хода в клетку i: массив линий (каждая — от поставленной фишки наружу) или null
  function flipLines(board, n, i, me) {
    if (board[i] !== 0) return null;
    const opp = 3 - me, r0 = (i / n) | 0, c0 = i % n;
    let lines = null;
    for (let k = 0; k < 8; k++) {
      let r = r0 + DR[k], c = c0 + DC[k], line = null;
      while (r >= 0 && r < n && c >= 0 && c < n && board[r * n + c] === opp) {
        (line || (line = [])).push(r * n + c); r += DR[k]; c += DC[k];
      }
      if (line && r >= 0 && r < n && c >= 0 && c < n && board[r * n + c] === me) (lines || (lines = [])).push(line);
    }
    return lines;
  }
  function legalMoves(board, n, me) {
    const out = [];
    for (let i = 0; i < n * n; i++) if (board[i] === 0 && flipLines(board, n, i, me)) out.push(i);
    return out;
  }
  function hasMove(board, n, me) {
    for (let i = 0; i < n * n; i++) if (board[i] === 0 && flipLines(board, n, i, me)) return true;
    return false;
  }
  // Сделать ход: { board, lines, flipped } или null, если ход невозможен
  function play(board, n, i, me) {
    const lines = flipLines(board, n, i, me);
    if (!lines) return null;
    const nb = board.slice();
    nb[i] = me;
    let flipped = 0;
    for (const L of lines) for (const j of L) { nb[j] = me; flipped++; }
    return { board: nb, lines, flipped };
  }
  // Кто ходит после хода игрока who: { turn, pass, over } (pass — у соперника нет хода, ход снова у who)
  function after(board, n, who) {
    const o = 3 - who;
    if (hasMove(board, n, o)) return { turn: o, pass: false, over: false };
    if (hasMove(board, n, who)) return { turn: who, pass: true, over: false };
    return { turn: 0, pass: false, over: true };
  }
  function counts(board) {
    let b = 0, w = 0, e = 0;
    for (const v of board) { if (v === 1) b++; else if (v === 2) w++; else e++; }
    return { b, w, e };
  }
  // Итоговый счёт: пустые клетки — победителю (поровну при ничьей)
  function finalScore(board) {
    const c = counts(board);
    let fb = c.b, fw = c.w;
    if (c.b > c.w) fb += c.e; else if (c.w > c.b) fw += c.e; else { fb += c.e / 2; fw += c.e / 2; }
    return { b: c.b, w: c.w, e: c.e, fb, fw, winner: c.b > c.w ? 1 : c.w > c.b ? 2 : 0 };
  }

  /* ── Нотация: столбцы a…h (a…j), строки 1…n сверху вниз ── */
  const LET = 'abcdefghij';
  function sqName(n, i) { return i < 0 ? '—' : LET[i % n] + (((i / n) | 0) + 1); }
  function parseSq(n, s) {
    const m = /^([a-j])(\d{1,2})$/.exec(String(s || '').trim().toLowerCase());
    if (!m) return -1;
    const c = LET.indexOf(m[1]), r = +m[2] - 1;
    return c >= 0 && c < n && r >= 0 && r < n ? r * n + c : -1;
  }

  /* ── Проиграть запись партии (список клеток) с начальной позиции ──
   * Пасы в записи не хранятся: если у стороны нет хода, пас вставляется автоматически.
   * → { ok, steps: [{ board, turn, move, by, lines, pass }], board, turn, over, bad }
   *   steps[0] — начальная позиция; pass — после этого хода у соперника нет хода (пас, ходит тот же игрок). */
  function replay(n, moves, start) {
    let board = start ? start.board.slice() : initialBoard(n), turn = start ? start.turn : 1;
    const steps = [{ board, turn, move: -1, by: 0, lines: null, pass: false }];
    let over = false;
    for (let k = 0; k < moves.length; k++) {
      const i = moves[k];
      if (over || !Number.isInteger(i) || i < 0 || i >= n * n) return { ok: false, steps, board, turn, over, bad: k };
      const r = play(board, n, i, turn);
      if (!r) return { ok: false, steps, board, turn, over, bad: k };
      const a = after(r.board, n, turn);
      const by = turn;
      board = r.board; over = a.over;
      steps.push({ board, turn: a.turn, move: i, by, lines: r.lines, pass: a.pass });
      turn = a.turn;
    }
    return { ok: true, steps, board, turn, over, bad: -1 };
  }

  // Проверка доски: массив нужной длины из 0/1/2
  function validBoard(b, n) {
    if (!Array.isArray(b) || b.length !== n * n) return false;
    for (const v of b) if (v !== 0 && v !== 1 && v !== 2) return false;
    return true;
  }

  // Восстановить ходы между двумя позициями (сетевая партия: опрос мог пропустить промежуточное состояние).
  // Ищет последовательность ходов из (board, turn), дающую доску target (новые фишки — кандидаты).
  // → массив клеток или null
  function diffMoves(n, board, turn, target, maxLen) {
    const fresh = [];
    for (let i = 0; i < n * n; i++) {
      if (board[i] !== 0 && target[i] === 0) return null;          // фишки не исчезают
      if (board[i] === 0 && target[i] !== 0) fresh.push(i);
    }
    if (!fresh.length || fresh.length > (maxLen || 6)) return null;
    const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    const used = new Array(fresh.length).fill(false), seq = [];
    function dfs(bd, t) {
      if (seq.length === fresh.length) return same(bd, target);
      if (!t) return false;
      for (let k = 0; k < fresh.length; k++) {
        if (used[k]) continue;
        const i = fresh[k];
        const r = play(bd, n, i, t);
        if (!r) continue;
        const a = after(r.board, n, t);
        used[k] = true; seq.push(i);
        if (dfs(r.board, a.over ? 0 : a.turn)) return true;
        used[k] = false; seq.pop();
      }
      return false;
    }
    return dfs(board, turn) ? seq.slice() : null;
  }

  /* ═══ 2. Геометрия для поиска: доска с рамкой (n+2)², рамка = 3 — без проверок границ ═══ */
  const GEO = {};
  function geo(n) {
    if (GEO[n]) return GEO[n];
    if (SIZES.indexOf(n) < 0) throw new Error('Размер поля: ' + n);
    const W = n + 2, NSQ = W * W, m = n - 1;
    const P = (r, c) => (r + 1) * W + c + 1;
    const pad = new Int16Array(n * n), flat = new Int16Array(NSQ).fill(-1);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { pad[r * n + c] = P(r, c); flat[P(r, c)] = r * n + c; }
    const dirs = new Int32Array([-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]);
    // углы и их опасные соседи: X — по диагонали, C — по краю
    const cs = [[0, 0, 1, 1], [0, m, 1, -1], [m, 0, -1, 1], [m, m, -1, -1]];
    const cSq = new Int32Array(4), xSq = new Int32Array(4), c1Sq = new Int32Array(4), c2Sq = new Int32Array(4);
    cs.forEach(([r, c, dr, dc], k) => { cSq[k] = P(r, c); xSq[k] = P(r + dr, c + dc); c1Sq[k] = P(r, c + dc); c2Sq[k] = P(r + dr, c); });
    // четыре края (для стабильности)
    const edges = [[], [], [], []];
    for (let k = 0; k < n; k++) { edges[0].push(P(0, k)); edges[1].push(P(m, k)); edges[2].push(P(k, 0)); edges[3].push(P(k, m)); }
    // позиционная таблица (классическая для 8×8, обобщённая на n×n) и приоритет клеток для порядка ходов
    const sqw = new Int16Array(NSQ), prio = new Int8Array(NSQ);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const dr = Math.min(r, m - r), dc = Math.min(c, m - c);
      let w, p;
      if (dr === 0 && dc === 0) { w = 100; p = 9; }                              // угол
      else if (dr === 1 && dc === 1) { w = -50; p = 0; }                         // X-клетка
      else if ((dr === 0 && dc === 1) || (dr === 1 && dc === 0)) { w = -20; p = 1; }   // C-клетка
      else if (dr === 0 || dc === 0) { const a = Math.max(dr, dc) === 2; w = a ? 10 : 5; p = a ? 7 : 6; }   // край: A / B
      else if (dr === 1 || dc === 1) { w = -2; p = 3; }                          // второе кольцо
      else { w = -1; p = 5; }                                                    // центр
      sqw[P(r, c)] = w; prio[P(r, c)] = p;
    }
    const order = Array.from(pad).sort((a, b) => prio[b] - prio[a] || a - b);
    return (GEO[n] = { n, W, NSQ, cells: n * n, pad, flat, dirs, cSq, xSq, c1Sq, c2Sq, edges, sqw, prio, order: Int32Array.from(order) });
  }

  // Детерминированный ГПСЧ (mulberry32)
  function rng32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ═══ 3. Поисковик для поля n×n (замыкания над типизированными массивами — быстро в V8) ═══ */
  const SEARCHERS = {};
  function searcher(n) { return SEARCHERS[n] || (SEARCHERS[n] = makeSearcher(n)); }

  function makeSearcher(n) {
    const G = geo(n), W = G.W, NSQ = G.NSQ, CELLS = G.cells;
    const D = G.dirs, SQW = G.sqw, PRIO = G.prio;
    const CSQ = G.cSq, XSQ = G.xSq, C1 = G.c1Sq, C2 = G.c2Sq, EDGES = G.edges.map(e => Int32Array.from(e));
    const b = new Int8Array(NSQ);
    // пустые клетки — двусвязный список в порядке приоритета (удаление/возврат «танцующими ссылками»)
    const HEAD = NSQ, nxt = new Int32Array(NSQ + 1), prv = new Int32Array(NSQ + 1);
    let empties = 0;
    const discs = new Int32Array(3);
    const stk = new Int32Array(16384); let sp = 0;            // стек перевёрнутых фишек для отмены
    // ключи Зобриста: две 32-битные половины (индекс таблицы и проверка)
    const R = rng32(0x5EED + n);
    const rnd = () => (R() * 4294967296) | 0;
    const zA = [null, new Int32Array(NSQ), new Int32Array(NSQ)], zB = [null, new Int32Array(NSQ), new Int32Array(NSQ)];
    const zFA = new Int32Array(NSQ), zFB = new Int32Array(NSQ);
    for (let p = 0; p < NSQ; p++) {
      zA[1][p] = rnd(); zA[2][p] = rnd(); zB[1][p] = rnd(); zB[2][p] = rnd();
      zFA[p] = zA[1][p] ^ zA[2][p]; zFB[p] = zB[1][p] ^ zB[2][p];
    }
    const SIDE_A = rnd(), SIDE_B = rnd() | 1;
    let hA = 0, hB = 0;
    // таблица позиций
    const TT_BITS = 17, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
    const ttKey = new Int32Array(TT_SIZE), ttVal = new Int32Array(TT_SIZE), ttMv = new Int16Array(TT_SIZE);
    const ttDep = new Int8Array(TT_SIZE), ttFlag = new Int8Array(TT_SIZE);
    const F_LOW = 1, F_UP = 2, F_EXACT = 3, F_END = 4;     // F_END — запись точного эндшпиля (счёт в фишках)
    const hist = new Int32Array(NSQ);
    // буферы ходов по глубине
    const MAXPLY = CELLS + 16;
    const mvBuf = new Int32Array(MAXPLY * CELLS), mvSc = new Int32Array(MAXPLY * CELLS);
    const mark = new Int32Array(NSQ); let stamp = 0;
    // счётчики и ограничения
    let nodes = 0, deadline = Infinity, nodeLimit = Infinity, aborted = false;
    let evalKind = 0;   // 0 — полная оценка, 1 — простая (таблица клеток) для слабого уровня

    function load(board, toMove) {
      b.fill(3);
      discs[0] = discs[1] = discs[2] = 0;
      hA = hB = 0;
      for (let i = 0; i < CELLS; i++) {
        const p = G.pad[i], v = board[i] | 0;
        b[p] = v;
        if (v) { discs[v]++; hA ^= zA[v][p]; hB ^= zB[v][p]; }
      }
      // список пустых в порядке приоритета клеток
      let last = HEAD; empties = 0;
      for (let k = 0; k < G.order.length; k++) {
        const p = G.order[k];
        if (b[p] !== 0) continue;
        nxt[last] = p; prv[p] = last; last = p; empties++;
      }
      nxt[last] = HEAD; prv[HEAD] = last;
      sp = 0;
    }
    function toFlat() { const out = new Array(CELLS); for (let i = 0; i < CELLS; i++) out[i] = b[G.pad[i]]; return out; }

    // Сделать ход: число перевёрнутых фишек (0 — ход невозможен, доска не меняется)
    function doMove(sq, me) {
      const opp = 3 - me, sp0 = sp;
      for (let k = 0; k < 8; k++) {
        const d = D[k];
        let p = sq + d;
        if (b[p] !== opp) continue;
        p += d;
        while (b[p] === opp) p += d;
        if (b[p] !== me) continue;
        p -= d;
        while (p !== sq) { b[p] = me; stk[sp++] = p; hA ^= zFA[p]; hB ^= zFB[p]; p -= d; }
      }
      const c = sp - sp0;
      if (c) {
        b[sq] = me; hA ^= zA[me][sq]; hB ^= zB[me][sq];
        const pv = prv[sq], nx = nxt[sq]; nxt[pv] = nx; prv[nx] = pv; empties--;
        discs[me] += c + 1; discs[opp] -= c;
      }
      return c;
    }
    function undoMove(sq, me, c) {
      const opp = 3 - me;
      for (let i = 0; i < c; i++) { const p = stk[--sp]; b[p] = opp; hA ^= zFA[p]; hB ^= zFB[p]; }
      b[sq] = 0; hA ^= zA[me][sq]; hB ^= zB[me][sq];
      nxt[prv[sq]] = sq; prv[nxt[sq]] = sq; empties++;
      discs[me] -= c + 1; discs[opp] += c;
    }
    function legalAt(sq, me, opp) {
      for (let k = 0; k < 8; k++) {
        const d = D[k];
        let p = sq + d;
        if (b[p] !== opp) continue;
        p += d;
        while (b[p] === opp) p += d;
        if (b[p] === me) return true;
      }
      return false;
    }
    function countFlips(sq, me) {
      const opp = 3 - me;
      let t = 0;
      for (let k = 0; k < 8; k++) {
        const d = D[k];
        let p = sq + d, c = 0;
        while (b[p] === opp) { p += d; c++; }
        if (c && b[p] === me) t += c;
      }
      return t;
    }
    function mobility(me) {
      const opp = 3 - me;
      let c = 0;
      for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) if (legalAt(sq, me, opp)) c++;
      return c;
    }
    function anyMove(me) {
      const opp = 3 - me;
      for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) if (legalAt(sq, me, opp)) return true;
      return false;
    }
    function legalList(me) {
      const opp = 3 - me, out = [];
      for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) if (legalAt(sq, me, opp)) out.push(sq);
      return out;
    }

    /* ── Оценка позиции для стороны me (≈ десятые доли фишки итогового перевеса) ── */
    const WIN = 20000;
    function stableEdges(me) {
      // стабильные фишки на краях: сплошной ряд своего цвета от угла и полностью заполненные края
      stamp++;
      let sMe = 0, sOp = 0;
      for (let e = 0; e < 4; e++) {
        const E = EDGES[e], L = E.length;
        let full = true;
        for (let k = 0; k < L; k++) if (b[E[k]] === 0) { full = false; break; }
        if (full) {
          for (let k = 0; k < L; k++) { const p = E[k]; if (mark[p] !== stamp) { mark[p] = stamp; if (b[p] === me) sMe++; else sOp++; } }
          continue;
        }
        let v = b[E[0]];
        if (v) for (let k = 0; k < L && b[E[k]] === v; k++) { const p = E[k]; if (mark[p] !== stamp) { mark[p] = stamp; if (v === me) sMe++; else sOp++; } }
        v = b[E[L - 1]];
        if (v) for (let k = L - 1; k >= 0 && b[E[k]] === v; k--) { const p = E[k]; if (mark[p] !== stamp) { mark[p] = stamp; if (v === me) sMe++; else sOp++; } }
      }
      return sMe - sOp;
    }
    function evalSimple(me) {
      // таблица клеток; рядом со своим углом X/C перестают быть плохими
      const opp = 3 - me;
      let s = 0;
      for (let i = 0; i < CELLS; i++) {
        const p = G.pad[i], v = b[p];
        if (v === me) s += SQW[p]; else if (v === opp) s -= SQW[p];
      }
      for (let k = 0; k < 4; k++) {
        if (!b[CSQ[k]]) continue;
        // угол занят — соседние X/C-клетки уже не опасны: их вес становится +5
        let v = b[XSQ[k]]; if (v) s += (v === me ? 1 : -1) * (5 - SQW[XSQ[k]]);
        v = b[C1[k]]; if (v) s += (v === me ? 1 : -1) * (5 - SQW[C1[k]]);
        v = b[C2[k]]; if (v) s += (v === me ? 1 : -1) * (5 - SQW[C2[k]]);
      }
      return s * 3;
    }
    function evaluate(me) {
      if (evalKind === 1) return evalSimple(me);
      const opp = 3 - me;
      let mobMe = 0, mobOp = 0, potMe = 0, potOp = 0;
      for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) {
        let aMe = 0, aOp = 0;
        for (let k = 0; k < 8; k++) { const v = b[sq + D[k]]; if (v === me) aMe++; else if (v === opp) aOp++; }
        if (aOp) { potMe += aOp; if (legalAt(sq, me, opp)) mobMe++; }
        if (aMe) { potOp += aMe; if (legalAt(sq, opp, me)) mobOp++; }
      }
      // ходов нет у обоих — партия окончена
      if (!mobMe && !mobOp) return terminal(me);
      const t = 1 - empties / CELLS;                // 0 — начало, 1 — конец
      // углы и опасные клетки рядом с пустыми углами
      let cor = 0, xc = 0;
      for (let k = 0; k < 4; k++) {
        const c = b[CSQ[k]];
        if (c === me) cor++;
        else if (c === opp) cor--;
        else {
          let v = b[XSQ[k]]; if (v === me) xc -= 3; else if (v === opp) xc += 3;
          v = b[C1[k]]; if (v === me) xc -= 1; else if (v === opp) xc += 1;
          v = b[C2[k]]; if (v === me) xc -= 1; else if (v === opp) xc += 1;
        }
      }
      const stab = (cor || t > 0.55) ? stableEdges(me) : 0;
      const mob = (100 * (mobMe - mobOp)) / (mobMe + mobOp + 2);
      const pot = (100 * (potMe - potOp)) / (potMe + potOp + 2);
      const dd = discs[me] - discs[opp];
      let s = 320 * cor + 38 * xc
        + (2.3 - 0.9 * t) * mob
        + (1.0 - 0.5 * t) * pot
        + 22 * stab
        + (t < 0.45 ? -1.5 * dd : t > 0.75 ? 4 * dd : 0)
        + (t > 0.6 ? ((empties & 1) ? 25 : -25) : 0);
      s = Math.round(s);
      return s > 9000 ? 9000 : s < -9000 ? -9000 : s;
    }
    function endDiff(me) {
      const d = discs[me] - discs[3 - me];
      return d > 0 ? d + empties : d < 0 ? d - empties : 0;
    }
    function terminal(me) {
      const d = endDiff(me);
      return d > 0 ? WIN + d * 10 : d < 0 ? -WIN + d * 10 : 0;
    }
    function checkStop() {
      if (nodes >= nodeLimit || now() >= deadline) aborted = true;
      return aborted;
    }

    /* ── Поиск в середине партии: negamax + PVS + таблица позиций + история ── */
    function search(me, depth, alpha, beta, ply, passed) {
      if ((++nodes & 1023) === 0 && checkStop()) return 0;
      if (aborted) return 0;
      if (depth <= 0) return evaluate(me);
      const opp = 3 - me;
      const kA = me === 2 ? hA ^ SIDE_A : hA, kB = me === 2 ? hB ^ SIDE_B : hB;
      const ti = kA & TT_MASK;
      let ttMove = -1;
      if (ttKey[ti] === kB && ttFlag[ti]) {
        ttMove = ttMv[ti];
        const f = ttFlag[ti];
        if (!(f & F_END) && ttDep[ti] >= depth) {
          const v = ttVal[ti], fl = f & 3;
          if (fl === F_EXACT) return v;
          if (fl === F_LOW && v >= beta) return v;
          if (fl === F_UP && v <= alpha) return v;
        }
      }
      const base = ply * CELLS;
      let cnt = 0;
      for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) {
        if (!legalAt(sq, me, opp)) continue;
        mvBuf[base + cnt] = sq;
        mvSc[base + cnt] = sq === ttMove ? 1 << 30 : PRIO[sq] * 4096 + hist[sq];
        cnt++;
      }
      if (!cnt) {
        if (passed) return terminal(me);
        return -search(opp, depth, -beta, -alpha, ply + 1, true);
      }
      const a0 = alpha;
      let best = -1e9, bestMv = -1;
      for (let i = 0; i < cnt; i++) {
        // выбор лучшего из оставшихся (сортировка выбором — ходов немного)
        let bi = i;
        for (let j = i + 1; j < cnt; j++) if (mvSc[base + j] > mvSc[base + bi]) bi = j;
        const sq = mvBuf[base + bi];
        if (bi !== i) { mvBuf[base + bi] = mvBuf[base + i]; mvSc[base + bi] = mvSc[base + i]; mvBuf[base + i] = sq; }
        const c = doMove(sq, me);
        let v;
        if (i === 0) v = -search(opp, depth - 1, -beta, -alpha, ply + 1, false);
        else {
          v = -search(opp, depth - 1, -alpha - 1, -alpha, ply + 1, false);
          if (v > alpha && v < beta && !aborted) v = -search(opp, depth - 1, -beta, -alpha, ply + 1, false);
        }
        undoMove(sq, me, c);
        if (aborted) return 0;
        if (v > best) {
          best = v; bestMv = sq;
          if (v > alpha) { alpha = v; if (v >= beta) { hist[sq] += depth * depth; break; } }
        }
      }
      ttKey[ti] = kB; ttVal[ti] = best; ttMv[ti] = bestMv; ttDep[ti] = depth;
      ttFlag[ti] = best <= a0 ? F_UP : best >= beta ? F_LOW : F_EXACT;
      return best;
    }

    /* ── Точный эндшпиль: перевес в фишках при лучшей игре обеих сторон ── */
    const FF_MIN = 7;       // от стольких пустых — порядок «сначала ходы, оставляющие сопернику меньше ходов»
    const TT_END_MIN = 9;   // от стольких пустых — таблица позиций
    function solve1(me) {
      const sq = nxt[HEAD], opp = 3 - me;
      let f = countFlips(sq, me);
      if (f) return discs[me] + f + 1 - (discs[opp] - f);
      f = countFlips(sq, opp);
      if (f) return discs[me] - f - (discs[opp] + f + 1);
      const d = discs[me] - discs[opp];
      return d > 0 ? d + 1 : d < 0 ? d - 1 : 0;
    }
    function solve(me, alpha, beta, ply, passed) {
      if ((++nodes & 1023) === 0 && checkStop()) return 0;
      if (aborted) return 0;
      if (empties === 0) return discs[me] - discs[3 - me];
      if (empties === 1) return solve1(me);
      const opp = 3 - me;
      let ti = -1, kB = 0, ttMove = -1;
      if (empties >= TT_END_MIN) {
        const kA = me === 2 ? hA ^ SIDE_A : hA;
        kB = me === 2 ? hB ^ SIDE_B : hB;
        ti = kA & TT_MASK;
        if (ttKey[ti] === kB && ttFlag[ti]) {
          ttMove = ttMv[ti];
          const f = ttFlag[ti];
          if (f & F_END) {
            const v = ttVal[ti], fl = f & 3;
            if (fl === F_EXACT) return v;
            if (fl === F_LOW && v >= beta) return v;
            if (fl === F_UP && v <= alpha) return v;
          }
        }
      }
      const a0 = alpha;
      let best = -1000, bestMv = -1, any = false;
      if (empties >= FF_MIN) {
        const base = ply * CELLS;
        let cnt = 0;
        for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) {
          const c = doMove(sq, me);
          if (!c) continue;
          // меньше ходов у соперника — раньше; углы — раньше; ход из таблицы — первым
          mvSc[base + cnt] = sq === ttMove ? -1 << 20 : mobility(opp) * 16 - PRIO[sq];
          mvBuf[base + cnt] = sq;
          cnt++;
          undoMove(sq, me, c);
        }
        if (cnt) any = true;
        for (let i = 0; i < cnt; i++) {
          let bi = i;
          for (let j = i + 1; j < cnt; j++) if (mvSc[base + j] < mvSc[base + bi]) bi = j;
          const sq = mvBuf[base + bi];
          if (bi !== i) { mvBuf[base + bi] = mvBuf[base + i]; mvSc[base + bi] = mvSc[base + i]; mvBuf[base + i] = sq; }
          const c = doMove(sq, me);
          let v;
          if (i === 0) v = -solve(opp, -beta, -alpha, ply + 1, false);
          else {
            v = -solve(opp, -alpha - 1, -alpha, ply + 1, false);
            if (v > alpha && v < beta && !aborted) v = -solve(opp, -beta, -alpha, ply + 1, false);
          }
          undoMove(sq, me, c);
          if (aborted) return 0;
          if (v > best) { best = v; bestMv = sq; if (v > alpha) { alpha = v; if (v >= beta) break; } }
        }
      } else {
        for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) {
          const c = doMove(sq, me);
          if (!c) continue;
          any = true;
          const v = -solve(opp, -beta, -alpha, ply + 1, false);
          undoMove(sq, me, c);
          if (aborted) return 0;
          if (v > best) { best = v; bestMv = sq; if (v > alpha) { alpha = v; if (v >= beta) break; } }
        }
      }
      if (!any) {
        if (passed) return endDiff(me);
        return -solve(opp, -beta, -alpha, ply + 1, true);
      }
      if (ti >= 0) {
        ttKey[ti] = kB; ttVal[ti] = best; ttMv[ti] = bestMv; ttDep[ti] = empties;
        ttFlag[ti] = F_END | (best <= a0 ? F_UP : best >= beta ? F_LOW : F_EXACT);
      }
      return best;
    }

    /* ── Корень: перебор ходов с полным окном для первого и нулевым для остальных ── */
    function rootSearch(me, moves, depth, exact) {
      const opp = 3 - me;
      let alpha = exact ? -1000 : -1e9;
      const beta = exact ? 1000 : 1e9;
      let best = -1, bestV = -1e9;
      const scores = [];
      for (let i = 0; i < moves.length; i++) {
        const sq = moves[i];
        const c = doMove(sq, me);
        let v;
        if (exact) {
          if (i === 0) v = -solve(opp, -beta, -alpha, 1, false);
          else { v = -solve(opp, -alpha - 1, -alpha, 1, false); if (v > alpha && !aborted) v = -solve(opp, -beta, -alpha, 1, false); }
        } else {
          if (i === 0) v = -search(opp, depth - 1, -beta, -alpha, 1, false);
          else { v = -search(opp, depth - 1, -alpha - 1, -alpha, 1, false); if (v > alpha && !aborted) v = -search(opp, depth - 1, -beta, -alpha, 1, false); }
        }
        undoMove(sq, me, c);
        if (aborted) break;
        scores.push([sq, v]);
        if (v > bestV) { bestV = v; best = sq; if (v > alpha) alpha = v; }
      }
      return { move: best, score: bestV, scores, complete: !aborted, searched: scores.length };
    }
    // Оценка всех ходов корня с полным окном (для слабых уровней с «шумом» и для подсказки)
    function rootAll(me, moves, depth) {
      const opp = 3 - me, out = [];
      for (const sq of moves) {
        const c = doMove(sq, me);
        const v = -search(opp, depth - 1, -1e9, 1e9, 1, false);
        undoMove(sq, me, c);
        if (aborted) return null;
        out.push([sq, v]);
      }
      return out;
    }

    function setLimits(timeMs, nodeMax) {
      nodes = 0; aborted = false;
      deadline = timeMs > 0 && isFinite(timeMs) ? now() + timeMs : Infinity;
      nodeLimit = nodeMax > 0 && isFinite(nodeMax) ? nodeMax : Infinity;
    }
    function clearTT() { ttFlag.fill(0); hist.fill(0); }

    // perft: число вариантов на глубину d (пас — тоже полуход, позиция после конца партии — лист без продолжений)
    function perft(me, d, passed) {
      if (d === 0) return 1;
      const opp = 3 - me;
      let total = 0, any = false;
      for (let sq = nxt[HEAD]; sq !== HEAD; sq = nxt[sq]) {
        const c = doMove(sq, me);
        if (!c) continue;
        any = true;
        total += d === 1 ? 1 : perft(opp, d - 1, false);
        undoMove(sq, me, c);
      }
      if (!any) {
        if (passed) return 0;                        // конец партии: продолжений нет
        if (!anyMove(opp)) return 0;
        return perft(opp, d - 1, true);
      }
      return total;
    }

    return {
      n, G, load, toFlat, doMove, undoMove, legalAt, legalList, mobility, anyMove, evaluate, evalSimple,
      search, solve, rootSearch, rootAll, setLimits, clearTT, perft, terminal, endDiff,
      get nodes() { return nodes; }, get aborted() { return aborted; }, get empties() { return empties; },
      get discs() { return [discs[0], discs[1], discs[2]]; },
      set evalKind(v) { evalKind = v; }, get evalKind() { return evalKind; }
    };
  }

  /* ═══ 4. Уровни ИИ ═══
   * time — предел времени на ход (мс, в фоновом потоке), nodes — предел узлов: на быстром устройстве
   * сила одинакова (упирается в узлы), на медленном ход всё равно не дольше time.
   * exact — с какого числа пустых клеток (на поле 8×8) включается точный перебор до конца. */
  const LEVELS = [
    { id: 1, name: 'Новичок', icon: '🌱', desc: 'Ходит почти наугад и любит переворачивать побольше фишек' },
    { id: 2, name: 'Любитель', icon: '🙂', desc: 'Смотрит на ход вперёд и ценит углы и края, но ошибается', depth: 2, simple: true, noise: 90, blunder: 0.12 },
    { id: 3, name: 'Опытный', icon: '🧠', desc: 'Считает на 4 хода, следит за подвижностью и углами; точно доигрывает последние 8 клеток', depth: 4, exact: 8, noise: 12, time: 700 },
    { id: 4, name: 'Мастер', icon: '🔥', desc: 'Считает на 6 ходов; точно доигрывает последние 12 клеток', depth: 6, exact: 12, nodes: 250000, time: 800 },
    { id: 5, name: 'Чемпион', icon: '👑', desc: 'Углубляет расчёт, пока есть время; точный перебор последних 16 клеток', depth: 40, exact: 16, nodes: 1500000, time: 1000 }
  ];
  // поправка точного эндшпиля на размер поля: на 10×10 перебор дороже (больше ходов в каждой позиции);
  // на 6×6 те же пороги, что на 8×8 (замер: 16 пустых ≈ 0,15 с, 18 — уже ≈ 1 с)
  const exactFor = (lv, n) => !lv.exact ? 0 : n === 10 ? lv.exact - 2 : lv.exact;

  /* ── Главная функция ИИ ──
   * req: { board (n·n), n, color, level, seed?, time?, nodes?, depth?, exact?, hint? }
   * → { move (индекс n·n или -1), score, depth, exact, nodes, ms, scores? } */
  function think(req) {
    const t0 = now(), n = req.n, me = req.color;
    const S = searcher(n);
    S.load(req.board, me);
    const lv = Object.assign({}, LEVELS[Math.max(0, Math.min(4, (req.level | 0) - 1))]);
    for (const k of ['time', 'nodes', 'depth', 'exact', 'noise', 'blunder']) if (req[k] !== undefined) lv[k] = req[k];
    const rnd = rng32((req.seed >>> 0) || 12345);
    const flatOf = sq => S.G.flat[sq];
    const moves = S.legalList(me).sort((a, c) => S.G.prio[c] - S.G.prio[a]);
    const res = { move: -1, score: 0, depth: 0, exact: false, nodes: 0, ms: 0 };
    if (!moves.length) return res;
    const fin = r => { r.ms = Math.round(now() - t0); return r; };
    if (moves.length === 1 && !req.hint) { res.move = flatOf(moves[0]); res.forced = true; return fin(res); }

    // Уровень 1: наугад или жадно (больше всего переворотов)
    if (lv.id === 1 && !req.hint) {
      let pick;
      if (rnd() < 0.45) pick = moves[(rnd() * moves.length) | 0];
      else {
        let bestF = -1, cand = [];
        for (const sq of moves) {
          const c = S.doMove(sq, me); S.undoMove(sq, me, c);
          if (c > bestF) { bestF = c; cand = [sq]; } else if (c === bestF) cand.push(sq);
        }
        pick = cand[(rnd() * cand.length) | 0];
      }
      res.move = flatOf(pick);
      return fin(res);
    }

    S.clearTT();
    S.setLimits(lv.time || 0, lv.nodes || 0);
    const ex = exactFor(lv, n);

    // Уровень 2: таблица клеток на 2 полухода, случайный разброс и редкие «зевки»
    if (lv.simple && !req.hint) {
      S.evalKind = 1;
      const all = S.rootAll(me, moves, lv.depth) || moves.map(sq => [sq, 0]);
      S.evalKind = 0;
      let pick;
      const nonCorner = all.filter(([sq]) => S.G.prio[sq] < 9);
      if (rnd() < lv.blunder && nonCorner.length) pick = nonCorner[(rnd() * nonCorner.length) | 0][0];
      else {
        let bv = -1e9;
        for (const [sq, v] of all) { const s = v + rnd() * lv.noise; if (s > bv) { bv = s; pick = sq; } }
      }
      res.move = flatOf(pick); res.depth = lv.depth; res.nodes = S.nodes;
      return fin(res);
    }

    // Уровни 3–5 (и подсказка): итеративное углубление
    S.evalKind = 0;
    const empt = S.empties;
    let order = moves.slice(), best = moves[0], bestScore = 0, done = 0;
    const maxD = Math.min(lv.depth, empt);
    const useExact = ex > 0 && empt <= ex;
    const noisy = lv.noise > 0 && !req.hint && !useExact;
    // Перед точным перебором — обычный поиск (порядок ходов и запасной ход, если перебор не успеет):
    // при немногих пустых — короткий, на границе (их почти exact) — до 30 % времени.
    const midCap = useExact ? Math.min(maxD, empt <= ex - 4 ? 4 : 10) : noisy ? maxD - 1 : maxD;
    for (let d = 1; d <= midCap; d++) {
      const r = S.rootSearch(me, order, d, false);
      if (!r.complete) {
        // прерванная итерация: её ход годится, если прежний лучший (первый) досчитан и другой ход его побил
        if (r.searched >= 2 && r.move >= 0 && r.move !== order[0]) { best = r.move; bestScore = r.score; }
        break;
      }
      best = r.move; bestScore = r.score; done = d;
      order = r.scores.slice().sort((a, c) => c[1] - a[1]).map(x => x[0]);
      if (Math.abs(r.score) >= 19000) break;                       // исход партии уже просчитан до конца
      if (lv.time && now() - t0 > lv.time * (useExact ? 0.3 : 0.45)) break;   // следующая итерация не успеет
    }
    res.depth = done;
    res.score = bestScore;
    if (useExact && !S.aborted) {
      const r = S.rootSearch(me, order, 0, true);
      if (r.complete) { best = r.move; res.score = r.score; res.exact = true; res.depth = empt; }
    }
    // уровень 3: случайный выбор среди почти равных ходов (оценки всех ходов — с полным окном)
    if (noisy && !S.aborted && maxD >= 1) {
      const all = S.rootAll(me, order, maxD);
      if (all) {
        const top = all.reduce((m, x) => Math.max(m, x[1]), -1e9);
        const near = all.filter(x => x[1] >= top - lv.noise && Math.abs(x[1]) < 19000);
        best = near.length ? near[(rnd() * near.length) | 0][0] : all.find(x => x[1] === top)[0];
        res.score = top; res.depth = maxD;
      }
    }
    res.move = flatOf(best);
    res.nodes = S.nodes;
    return fin(res);
  }

  // Точный перебор позиции (для тестов и подсказки в эндшпиле): { move, score } или null при превышении лимита
  function solveExact(board, n, color, timeMs, nodeMax) {
    const S = searcher(n);
    S.load(board, color);
    S.clearTT();
    S.setLimits(timeMs || 0, nodeMax || 0);
    const moves = S.legalList(color);
    if (!moves.length) return { move: -1, score: null };
    const r = S.rootSearch(color, moves, 0, true);
    return r.complete ? { move: S.G.flat[r.move], score: r.score, nodes: S.nodes } : null;
  }

  function perft(n, depth, board, color) {
    const S = searcher(n);
    S.load(board || initialBoard(n), color || 1);
    return S.perft(color || 1, depth, false);
  }

  return {
    SIZES, LEVELS, initialBoard, flipLines, legalMoves, hasMove, play, after, counts, finalScore,
    sqName, parseSq, replay, validBoard, diffMoves, think, solveExact, perft, exactFor,
    _searcher: searcher, _geo: geo, _rng: rng32
  };
}
