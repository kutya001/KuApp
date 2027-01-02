'use strict';
/* Пять курсов про алгоритмы без экрана: ханойская башня, переправа, взломщик кода, ним и спички, программист. Проверяет tests/kidcode.test.mjs.
 * Верные ответы находит поиск; записан только образец программы (way) — его тоже проверяет тест. */
const KidCode = (() => {
  /** Самый дешёвый путь: next(состояние) → [[ход, состояние, цена]], состояние — строка. Возвращает список ходов или null. */
  function search(start, next, done) {
    const best = new Map([[start, 0]]), from = new Map(), q = [[0, start]], closed = new Set();
    while (q.length) {
      const [c, s] = q.shift(); if (closed.has(s)) continue; closed.add(s);
      if (done(s)) { const l = []; for (let x = s; from.has(x); x = from.get(x)[1]) l.unshift(from.get(x)[0]); return Object.assign(l, { cost: c }); }
      for (const [m, t, p = 1] of next(s)) { const n = c + p; if (best.has(t) && best.get(t) <= n) continue; best.set(t, n); from.set(t, [m, s]); let i = q.length; while (i && q[i - 1][0] > n) i--; q.splice(i, 0, [n, t]); }
    }
    return null;
  }
  /** Все наборы по k из списка. */
  const combos = (l, k) => k ? l.flatMap((x, i) => combos(l.slice(i + 1), k - 1).map(r => [x, ...r])) : [[]];

  /* ── Ханойская башня: b и g — строки, знак i — столбик диска i (0 — самый маленький). pegs — сколько столбиков,
   * rule: near — только на соседний столбик, ring — только на следующий по кругу ── */
  const hTop = (pos, p) => pos.indexOf(p), hPegs = q => q.pegs || 3;
  /** Почему так положить нельзя: '', 'rule' или 'big'. */
  function hNo(q, pos, a, b) { const n = hPegs(q); if (q.rule === 'near' && Math.abs(a - b) !== 1 || q.rule === 'ring' && (a + 1) % n !== b) return 'rule'; const x = hTop(pos, a), y = hTop(pos, b); return y >= 0 && y < x ? 'big' : ''; }
  const hGo = (pos, a, b) => { const i = hTop(pos, a); return pos.slice(0, i) + b + pos.slice(i + 1); };
  function hMoves(q, pos) { const l = [], n = hPegs(q); for (let a = 0; a < n; a++) if (hTop(pos, a) >= 0) for (let b = 0; b < n; b++) if (a !== b && !hNo(q, pos, a, b)) l.push([a, b]); return l; }
  const hWay = (q, pos = q.b) => search(pos, s => hMoves(q, s).map(m => [m, hGo(s, ...m)]), s => s === q.g);

  /* ── Переправа: who — кто идёт (цифра в конце — номер), cap — мест, row — кто умеет грести (по умолчанию все), w и maxw — вес, time и limit — минуты на мосту, max — переправ не больше.
   * rules: { no: [а, б], if: в, t } — а и б нельзя оставить без в; { own: [а, б], t } — б пугается чужих а без своего; { more: [а, б], t } — а не должно стать больше, чем б ── */
  const base = id => id.replace(/\d+$/, ''), num = id => id.match(/\d*$/)[0], who = q => q.who.split(' ');
  function rvBad(q, l) {
    const is = (id, x) => x === '*' || base(id) === x;
    for (const r of q.rules || []) {
      if (r.no) { const a = l.filter(x => is(x, r.no[0])), b = l.filter(x => !a.includes(x) && is(x, r.no[1]) && !is(x, r.if)); if (a.length && b.length && !l.some(x => is(x, r.if))) return r.t; }
      if (r.own) { const [a, b] = r.own; if (l.some(x => is(x, b) && !l.includes(a + num(x)) && l.some(y => is(y, a)))) return r.t; }
      if (r.more) { const [a, b] = r.more.map(k => l.filter(x => is(x, k)).length); if (b && a > b) return r.t; }
    }
    return '';
  }
  const rvStart = q => '0'.repeat(who(q).length + 1), rvAt = (q, s, side) => who(q).filter((_, i) => s[i] === String(side)), rvSide = s => +s.at(-1), rvDone = s => !s.includes('0', 0) || !s.slice(0, -1).includes('0');
  const rvWeight = (q, g) => g.reduce((a, x) => a + (q.w?.[base(x)] || 0), 0);
  /** Почему лодка не отплывёт: '', 'empty', 'cap', 'row', 'weight'. */
  function rvSeat(q, g) { return !g.length ? 'empty' : g.length > q.cap ? 'cap' : q.row && !g.some(x => q.row.split(' ').includes(base(x))) ? 'row' : q.maxw && rvWeight(q, g) > q.maxw ? 'weight' : ''; }
  /** Переправа: { s — новое состояние, bad — что случилось, l — где: оставшиеся, сидящие в лодке или все на том берегу }. */
  function rvGo(q, s, g) {
    const a = rvSide(s), s2 = who(q).map((x, i) => g.includes(x) ? 1 - a : s[i]).join('') + (1 - a);
    for (const l of [rvAt(q, s2, a), g, rvAt(q, s2, 1 - a)]) { const bad = rvBad(q, l); if (bad) return { s: s2, bad, l }; }
    return { s: s2, bad: '', l: [] };
  }
  const rvCost = (q, g) => q.time ? Math.max(...g.map(x => q.time[x])) : 1;
  const rvNext = (q, s) => { const here = rvAt(q, s, rvSide(s)), l = []; for (let k = 1; k <= q.cap; k++) for (const g of combos(here, k)) if (!rvSeat(q, g)) { const r = rvGo(q, s, g); if (!r.bad) l.push([g, r.s, rvCost(q, g)]); } return l; };
  const rvWay = (q, s = rvStart(q)) => search(s, x => rvNext(q, x), rvDone);

  /* ── Взломщик кода: of — знаки (картинки списком или цифры строкой), n — длина, rep — знаки могут повторяться, spot — подсказка под каждым знаком.
   * Код — строка: цифры как есть, картинки — буквами a, b, c… Подсказка: ['abc', 'x.o'] при spot, иначе ['abc', на месте, не на месте] ── */
  const ckKeys = q => typeof q.of === 'string' ? [...q.of] : q.of.map((_, i) => 'abcdefgh'[i]), ckMemo = new Map();
  function ckAll(q) { const id = [q.of, q.n, q.rep].join('|'); if (!ckMemo.has(id)) { let l = ['']; for (let i = 0; i < q.n; i++) l = l.flatMap(s => ckKeys(q).filter(k => q.rep || !s.includes(k)).map(k => s + k)); ckMemo.set(id, l); } return ckMemo.get(id); }
  /** Подсказка под каждым знаком: x — на месте, o — есть, но не здесь, точка — нет. */
  function ckSpot(code, g) { const left = [...code].filter((c, i) => c !== g[i]); return [...g].map((c, i) => c === code[i] ? 'x' : left.includes(c) ? (left.splice(left.indexOf(c), 1), 'o') : '.').join(''); }
  function ckMarks(code, g) { let x = 0, all = 0; for (let i = 0; i < g.length; i++) if (g[i] === code[i]) x++; const c = [...code]; for (const k of g) { const i = c.indexOf(k); if (i >= 0) { c.splice(i, 1); all++; } } return [x, all - x]; }
  const ckClue = (q, code, g) => q.spot ? [g, ckSpot(code, g)] : [g, ...ckMarks(code, g)];
  const ckFits = (q, code, c) => ckClue(q, code, c[0]).join() === c.join(), ckLeft = (q, clues, l = ckAll(q)) => l.filter(x => clues.every(c => ckFits(q, x, c)));
  /** Хорошая попытка: из подходящих кодов тот, после которого в худшем случае останется меньше всего. */
  function ckBest(q, l) {
    if (l.length < 3) return l[0]; if (l.length === ckAll(q).length && !q.rep) return l[0]; let best = l[0], low = Infinity;
    for (const g of l.length > 400 ? l.slice(0, 60) : l) { const n = {}; let top = 0; for (const c of l) { const k = ckClue(q, c, g).join(); top = Math.max(top, n[k] = (n[k] || 0) + 1); if (top >= low) break; } if (top < low) { low = top; best = g; } }
    return best;
  }
  const ckNext = (q, clues) => ckBest(q, ckLeft(q, clues));
  /** Сколько попыток нужно хорошему игроку в самом неудачном случае. */
  function ckWorst(q, l = ckAll(q)) { if (l.length < 2) return l.length; const g = ckBest(q, l), by = new Map(); for (const c of l) { if (c === g) continue; const k = ckClue(q, c, g).join(); by.has(k) ? by.get(k).push(c) : by.set(k, [c]); } return 1 + Math.max(...[...by.values()].map(x => ckWorst(q, x))); }

  /* ── Ним: heaps — кучки, take — сколько можно взять: число (от одного до), список или 0 — сколько хочешь; lose — взявший последним проигрывает ── */
  const nmMoves = (q, h) => h.flatMap((n, i) => Array.from({ length: n }, (_, k) => k + 1).filter(k => !q.take || (Array.isArray(q.take) ? q.take.includes(k) : k <= q.take)).map(k => [i, k])), nmGo = (h, [i, k]) => h.map((n, j) => j === i ? n - k : n), nmMemo = new Map();
  /** Победит ли тот, чей сейчас ход, если играть без ошибок. */
  function nmWin(q, h) { const id = [q.take, q.lose].join() + '|' + h.slice().sort().join(); if (!nmMemo.has(id)) { const l = nmMoves(q, h); nmMemo.set(id, l.length ? l.some(m => !nmWin(q, nmGo(h, m))) : !!q.lose); } return nmMemo.get(id); }
  const nmGood = (q, h) => nmMoves(q, h).filter(m => !nmWin(q, nmGo(h, m)));
  /** Ход соперника: 0 — поддаётся, 1 — внимателен только в конце, 2 — без ошибок. */
  function nmBot(q, h, lvl) {
    const l = nmMoves(q, h), good = nmGood(q, h), soft = l.filter(m => nmWin(q, nmGo(h, m))), left = h.reduce((a, n) => a + n, 0), max = h.indexOf(Math.max(...h));
    if (good.length && (lvl === 2 || lvl === 1 && left < 6)) return good[0]; return (soft.length ? soft : l).find(m => m[0] === max) || (soft.length ? soft : l)[0];
  }

  /* ── Спички. eq — равенство из спичек, sq: [ширина, высота] — сетка квадратов, off — каких спичек сначала нет. do: take, add, move — убрать, добавить, переложить n спичек;
   * left — сколько квадратов любого размера должно остаться, лишних спичек при этом быть не должно ── */
  const SEG = { a: [.5, 0, 0], b: [1, .5, 1], c: [1, 1.5, 1], d: [.5, 2, 0], e: [0, 1.5, 1], f: [0, .5, 1], g: [.5, 1, 0] }, DIG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'], sort = s => [...s].sort().join('');
  /** Разложить задание: slots — места [x, y, стоит ли], bits — где спичка есть, fixed — спички, которые не трогают. */
  function stMake(q) {
    const slots = [], fixed = [], bits = []; let W, H;
    if (q.eq) { let x = 0; H = 2; for (const c of q.eq) { if (/\d/.test(c)) { for (const k of 'abcdefg') { slots.push([x + SEG[k][0], SEG[k][1], SEG[k][2]]); bits.push(DIG[c].includes(k) ? 1 : 0); } } else if (c === '=') fixed.push([x + .5, .78, 0], [x + .5, 1.22, 0]); else { slots.push([x + .5, 1, 0], [x + .5, 1, 1]); bits.push(1, c === '+' ? 1 : 0); } x += 1.5; } W = x - .5; }
    else { [W, H] = q.sq; for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) slots.push([x + .5, y, 0]); for (let y = 0; y < H; y++) for (let x = 0; x <= W; x++) slots.push([x, y + .5, 1]); const off = new Set(q.off || []); slots.forEach((_, i) => bits.push(off.has(i) ? 0 : 1)); }
    return { slots, fixed, bits: bits.join(''), W, H };
  }
  /** Прочитать равенство: строка или '', если это не цифра. */
  function eqRead(q, bits) { let s = '', i = 0; for (const c of q.eq) { if (/\d/.test(c)) { const k = [...'abcdefg'].filter((_, j) => bits[i + j] === '1').join(''), n = DIG.findIndex(d => sort(d) === k); if (n < 0) return ''; s += n; i += 7; } else if (c === '=') s += '='; else { const k = bits.slice(i, i + 2); if (k[0] !== '1') return ''; s += k[1] === '1' ? '+' : '-'; i += 2; } } return s; }
  function eqTrue(s) { const m = s.match(/^(.+)=(\d+)$/); if (!m || /(^|\D)0\d/.test(s)) return false; return m[1].match(/[+-]?\d+/g).reduce((a, x) => a + +x, 0) === +m[2]; }
  /** Все квадраты сетки, у которых каждая сторона выложена: списки мест. */
  function squares([W, H], bits) { const l = [], hz = (x, y) => y * W + x, vt = (x, y) => (H + 1) * W + y * (W + 1) + x; for (let k = 1; k <= Math.min(W, H); k++) for (let y = 0; y + k <= H; y++) for (let x = 0; x + k <= W; x++) { const s = []; for (let i = 0; i < k; i++) s.push(hz(x + i, y), hz(x + i, y + k), vt(x, y + i), vt(x + k, y + i)); if (s.every(i => bits[i] === '1')) l.push(s); } return l; }
  function stOk(q, bits) { if (q.eq) return eqTrue(eqRead(q, bits)); const l = squares(q.sq, bits), used = new Set(l.flat()); return l.length === q.left && [...bits].every((b, i) => b === '0' || used.has(i)); }
  const stSet = (bits, off, on) => [...bits].map((b, i) => off.includes(i) ? '0' : on.includes(i) ? '1' : b).join('');
  /** Все решения: [какие спички убрать, куда положить]. */
  function stSolve(q) { const { bits } = stMake(q), on = [...bits].flatMap((b, i) => b === '1' ? [i] : []), no = [...bits].flatMap((b, i) => b === '0' ? [i] : []), A = q.do === 'add' ? [[]] : combos(on, q.n), B = q.do === 'take' ? [[]] : combos(no, q.n); return A.flatMap(a => B.filter(b => stOk(q, stSet(bits, a, b))).map(b => [a, b])); }

  /* ── Программист. Поле: > v < ^ — робот (e s w n — он же на клетке для краски), # — стена, * — кристалл, o — клетка для краски, F — финиш. Программа строкой: f вперёд, l и r повороты, t взять, p покрасить,
   * 3[…] повторить, ?w[…] если, *c[…] пока (w — впереди стена, c — впереди свободно, g — здесь кристалл, h — ещё не финиш), A — процедура (её команды — после |), K — вперёд n раз, + — прибавить к n один ── */
  const STEPS = 400, DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function pgMap(s) { const rows = s.split('/'), w = rows[0].length, h = rows.length, M = { w, h, at: -1, d: 0, end: -1, walls: new Set(), gems: [], spots: [] }; [...rows.join('')].forEach((c, i) => { if ('^>v<'.includes(c)) { M.at = i; M.d = '^>v<'.indexOf(c); } if ('nesw'.includes(c)) { M.at = i; M.d = 'nesw'.indexOf(c); M.spots.push(i); } if (c === 'F') M.end = i; if (c === '#') M.walls.add(i); if (c === '*') M.gems.push(i); if (c === 'o') M.spots.push(i); }); return M; }
  function pgParse(text) { const s = text.replace(/\s/g, ''); let i = 0; function seq() { const l = []; while (i < s.length && s[i] !== ']' && s[i] !== '|') { const c = s[i]; if (/\d/.test(c)) { const n = +s[i]; i += 2; l.push({ c: 'x', n, b: seq() }); i++; } else if (c === '?' || c === '*') { const k = s[i + 1]; i += 3; l.push({ c, k, b: seq() }); i++; } else { l.push({ c }); i++; } } return l; } const main = seq(); i++; return { main, a: seq() }; }
  const pgText = P => { const seq = l => l.map(x => x.b ? (x.c === 'x' ? x.n : x.c + x.k) + '[' + seq(x.b) + ']' : x.c).join(' '); return seq(P.main) + (P.a.length ? ' | ' + seq(P.a) : ''); };
  /** Плашки по порядку чтения: сначала программа, потом процедура. */
  const pgFlat = P => { const seq = l => l.flatMap(x => x.b ? [x, ...seq(x.b)] : [x]); return [...seq(P.main), ...seq(P.a)]; }, pgSize = P => pgFlat(P).length;
  const pgFront = (M, i, d) => { const x = i % M.w + DIRS[d][0], y = Math.floor(i / M.w) + DIRS[d][1], j = y * M.w + x; return x < 0 || y < 0 || x >= M.w || y >= M.h || M.walls.has(j) ? -1 : j; };
  /** Выполнить: log — шаги { x — плашка, i, d, n, got, paint }, why — '' (всё сделано), bump, empty, loop, gems, paint или end. */
  function pgRun(M, P) {
    let i = M.at, d = M.d, n = 1, deep = 0; const got = new Set(), paint = new Set(), log = [], STOP = {}; let why = '';
    const note = x => { log.push({ x, i, d, n, got: [...got], paint: [...paint] }); if (log.length > STEPS) halt('loop'); }, halt = w => { why = w; throw STOP; }, go = () => { const j = pgFront(M, i, d); if (j < 0) halt('bump'); i = j; };
    const is = k => k === 'w' ? pgFront(M, i, d) < 0 : k === 'c' ? pgFront(M, i, d) >= 0 : k === 'g' ? M.gems.includes(i) && !got.has(i) : i !== M.end;
    function run(l) {
      for (const x of l) {
        if (x.c === 'x') { note(x); for (let k = 0; k < x.n; k++) { if (k) note(x); run(x.b); } continue; } if (x.c === '?') { note(x); if (is(x.k)) run(x.b); continue; } if (x.c === '*') { note(x); while (is(x.k)) { run(x.b); note(x); } continue; }
        if (x.c === 'A') { note(x); if (++deep > 40) halt('loop'); run(P.a); deep--; continue; }
        const at = log.length; log.push({ x, i, d, n, got: [...got], paint: [...paint] });
        if (x.c === 'f') go(); if (x.c === 'K') for (let k = 0; k < n; k++) { go(); if (k < n - 1) note(x); } if (x.c === '+') n++; if (x.c === 'l') d = (d + 3) % 4; if (x.c === 'r') d = (d + 1) % 4; if (x.c === 't') { if (!M.gems.includes(i) || got.has(i)) halt('empty'); got.add(i); } if (x.c === 'p') paint.add(i);
        log.splice(at, 1); note(x);
      }
    }
    try { run(P.main); } catch (e) { if (e !== STOP) throw e; }
    if (!why) why = got.size < M.gems.length ? 'gems' : paint.size !== M.spots.length || M.spots.some(s => !paint.has(s)) ? 'paint' : M.end >= 0 && i !== M.end ? 'end' : ''; return { log, why, i, d, n, got, paint };
  }
  const pgMaps = q => (q.maps || [q.map]).map(pgMap), pgOk = (q, P, maps = pgMaps(q)) => maps.every(M => !pgRun(M, P).why);
  /** Самая короткая программа без повторов и условий: сколько плашек. */
  function pgPlain(M) {
    const next = s => { const [i, d, g, p] = s.split(',').map(Number), l = [['l', [i, (d + 3) % 4, g, p].join()], ['r', [i, (d + 1) % 4, g, p].join()]], j = pgFront(M, i, d), a = M.gems.indexOf(i), b = M.spots.indexOf(i); if (j >= 0) l.push(['f', [j, d, g, p].join()]); if (a >= 0 && !(g >> a & 1)) l.push(['t', [i, d, g | 1 << a, p].join()]); if (b >= 0 && !(p >> b & 1)) l.push(['p', [i, d, g, p | 1 << b].join()]); return l; };
    const way = search([M.at, M.d, 0, 0].join(), next, s => { const [i, , g, p] = s.split(',').map(Number); return g === (1 << M.gems.length) - 1 && p === (1 << M.spots.length) - 1 && (M.end < 0 || i === M.end); }); return way ? way.length : Infinity;
  }
  /** Все программы из size плашек без процедур: use — строка плашек задания, x — «повторить» (top — до скольких). */
  function pgEvery(use, size, top = 6) {
    const one = [...use.replace(/[?*]./g, '')].filter(c => !'xA'.includes(c)), heads = [...(use.match(/[?*]./g) || []).map(h => ({ c: h[0], k: h[1] })), ...(use.includes('x') ? Array.from({ length: top - 1 }, (_, i) => ({ c: 'x', n: i + 2 })) : [])], memo = [[[]]];
    for (let s = 1; s <= size; s++) { const l = []; for (let j = 1; j <= s; j++) { const first = j === 1 ? one.map(c => ({ c })) : heads.flatMap(h => memo[j - 1].map(b => ({ ...h, b }))); for (const x of first) for (const r of memo[s - j]) l.push([x, ...r]); } memo.push(l); } return memo[size];
  }
  /** Короче образца решения нет: перебор программ меньшего размера. */
  const pgShort = (q, size) => { const maps = pgMaps(q); for (let s = 1; s < size; s++) { const p = pgEvery(q.use, s).find(main => pgOk(q, { main, a: [] }, maps)); if (p) return { main: p, a: [] }; } return null; };
  /** Какую одну плашку заменить, чтобы программа заработала: [номер плашки, чем]. */
  function pgBugs(q) { const P = pgParse(q.from), l = pgFlat(P), maps = pgMaps(q), out = []; l.forEach((x, i) => { const was = { ...x }; if (x.c === 'x') { for (let n = 2; n < 10; n++) if (n !== was.n) { x.n = n; if (pgOk(q, P, maps)) out.push([i, String(n)]); } } else if (!x.b) for (const c of 'flrtp') if (c !== was.c && q.use.includes(c)) { x.c = c; if (pgOk(q, P, maps)) out.push([i, c]); } Object.assign(x, was); }); return out; }

  /** Ответ на вопрос с числом: сколько ходов у башни, сколько кодов ещё подходит, сколько клеток покрасит программа. */
  function answer(q) { return q.hanoi ? hWay(q.hanoi).length : q.crack ? ckLeft(q.crack, q.crack.clues).length : q.nim ? nmGood(q.nim, q.nim.heaps)[0][1] : (r => q.ask === 'n' ? r.n : r.paint.size)(pgRun(pgMap(q.map), pgParse(q.from))); }
  return { search, combos, hTop, hPegs, hNo, hGo, hMoves, hWay, base, who, rvBad, rvStart, rvAt, rvSide, rvDone, rvWeight, rvSeat, rvGo, rvCost, rvNext, rvWay, ckKeys, ckAll, ckSpot, ckMarks, ckClue, ckFits, ckLeft, ckNext, ckWorst, nmMoves, nmGo, nmWin, nmGood, nmBot, stMake, eqRead, eqTrue, squares, stOk, stSet, stSolve, pgMap, pgParse, pgText, pgFlat, pgSize, pgFront, pgRun, pgMaps, pgOk, pgPlain, pgEvery, pgShort, pgBugs, answer };
})();
