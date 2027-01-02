'use strict';
/* «Школа логики» без экрана: правила маленьких заданий, решатели и соперники, которые поддаются.
 * Правила шахмат и шашек — из соседних приложений: makeKid(makeChess(), makeCheckers()). Проверяет tests/kidschool.test.mjs.
 * Клетка маленькой доски — ряд * n + столбец, ряды снизу вверх: a1 = 0. */
const makeKid = function (C, D) {
  /* ── Крестики-нолики: доска — строка из девяти знаков X, O и точки ── */
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]], other = s => s === 'X' ? 'O' : 'X', put = (b, i, s) => b.slice(0, i) + s + b.slice(i + 1), free = b => [...b].flatMap((v, i) => v === '.' ? [i] : []);
  const line = b => LINES.find(l => b[l[0]] !== '.' && l.every(i => b[i] === b[l[0]])) || null, over3 = b => line(b) ? b[line(b)[0]] : b.includes('.') ? '' : '=';
  const wins = (b, s) => free(b).filter(i => over3(put(b, i, s)) === s), forks = (b, s) => free(b).filter(i => { const c = put(b, i, s); return wins(c, s).length > 1 && !wins(c, other(s)).length; });
  const tttOk = (b, s, goal) => goal === 'win' ? wins(b, s) : goal === 'block' ? wins(b, other(s)) : goal === 'fork' ? forks(b, s) : free(b);
  /** Чем кончится игра при лучших ходах: 1 — победит тот, чей ход, 0 — ничья, −1 — проиграет. */
  const memo = {}; function best(b, s) { const w = over3(b); if (w) return w === '=' ? 0 : w === s ? 1 : -1; const k = b + s; return k in memo ? memo[k] : memo[k] = Math.max(...free(b).map(i => -best(put(b, i, s), other(s)))); }
  const any = (l, r) => l[Math.floor(r() * l.length)];
  /** Ход соперника. 0 — сам в ряд не встаёт и не мешает, 1 — замечает не всё, 2 — старается, но иногда зевает. */
  function tttMove(b, s, lvl, r = Math.random) {
    const f = free(b), w = wins(b, s), d = wins(b, other(s));
    if (lvl === 0) { const calm = f.filter(i => !w.includes(i) && !d.includes(i)); return any(calm.length ? calm : f, r); }
    if (lvl === 1) return w.length && r() < .6 ? w[0] : d.length && r() < .6 ? d[0] : any(f, r);
    if (lvl === 2 && r() < .14) return any(f, r); const v = f.map(i => -best(put(b, i, s), other(s))), m = Math.max(...v); return any(f.filter((_, i) => v[i] === m), r);
  }

  /* ── Одна фигура собирает звёздочки или съедает чужие фигуры; соперник не ходит ── */
  const STEP = { N: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], B: [[1, 1], [1, -1], [-1, -1], [-1, 1]], R: [[1, 0], [0, 1], [-1, 0], [0, -1]] }; STEP.Q = STEP.K = [...STEP.R, ...STEP.B];
  const cell = (q, n) => (q.charCodeAt(1) - 49) * n + q.charCodeAt(0) - 97, cells = (l, n) => (l || '').split(' ').filter(Boolean).map(q => cell(q, n)), name = (i, n) => 'abcdefgh'[i % n] + (Math.floor(i / n) + 1);
  /** Куда пойдёт фигура p с клетки i. walls — кусты, foes — чужие фигуры: их бьют, сквозь них не ходят. */
  function reach(p, i, n, walls, foes) {
    const out = [], x = i % n, y = Math.floor(i / n), at = (a, b) => a < 0 || b < 0 || a >= n || b >= n ? -1 : b * n + a;
    if (p === 'P') { const a = at(x, y + 1); if (a >= 0 && !walls.has(a) && !foes.has(a)) { out.push(a); const b = at(x, y + 2); if (y === 1 && b >= 0 && !walls.has(b) && !foes.has(b)) out.push(b); } for (const d of [-1, 1]) { const c = at(x + d, y + 1); if (c >= 0 && foes.has(c)) out.push(c); } return out; }
    for (const [dx, dy] of STEP[p]) for (let k = 1; k < n; k++) { const j = at(x + dx * k, y + dy * k); if (j < 0 || walls.has(j)) break; out.push(j); if (foes.has(j) || p === 'N' || p === 'K') break; }
    return out;
  }
  const hunt = q => ({ n: q.n || 5, p: q.p, at: cell(q.at, q.n || 5), walls: new Set(cells(q.walls, q.n || 5)), stars: new Set(cells(q.stars, q.n || 5)), foes: new Set(cells(q.foes, q.n || 5)) });
  /** Самый короткий путь через все цели — список клеток; пути нет — null. */
  function huntPath(H) {
    const goals = [...H.stars, ...H.foes], full = (1 << goals.length) - 1, seen = new Set([H.at + ':0']); let q = [[H.at, 0, []]]; if (!full) return [];
    while (q.length) { const next = []; for (const [i, m, way] of q) { const foes = new Set([...H.foes].filter(f => !(m >> goals.indexOf(f) & 1))); for (const j of reach(H.p, i, H.n, H.walls, foes)) { const g = goals.indexOf(j), k = g < 0 ? m : m | 1 << g, w = [...way, j]; if (k === full) return w; const id = j + ':' + k; if (!seen.has(id)) { seen.add(id); next.push([j, k, w]); } } } q = next; }
    return null;
  }

  /* ── Шахматы и шашки: какие ходы подходят к заданию ── */
  function chessOk(fen, goal) {
    const S = C.load(fen), [g, to] = goal.split(':'), hit = m => !!S.b[C.to(m)] || C.kind(m) === 1, after = (m, f) => { C.make(S, m); const r = f(); C.undo(S); return r; };
    return C.moves(S).filter(m => g === 'mate' ? after(m, () => C.check(S) && !C.any(S)) : g === 'check' ? after(m, () => C.check(S)) : g === 'free' ? hit(m) && after(m, () => !C.moves(S).some(x => C.to(x) === C.to(m))) : g === 'take' ? hit(m) : g === 'queen' ? C.promo(m) === C.Q : g === 'to' ? C.name(C.to(m)) === to : true);
  }
  /** Доска шашек из записи «w:c3,a1k;b:d4»: k — дамка. */
  function men(text) { const b = new Int8Array(32); for (const part of text.split(';')) { const [side, list] = part.split(':'), s = side === 'w' ? 1 : -1; for (const q of list.split(',').filter(Boolean)) b[D.at(8 - +q[1], q.charCodeAt(0) - 97)] = q[2] ? 2 * s : s; } return b; }
  function menOk(b, goal) {
    const [g, to] = goal.split(':'), after = (m, f) => { D.make(b, m); const r = f(); D.undo(b, m); return r; };
    return D.moves(b, 1).filter(m => g === 'take' ? m.c.length >= (+to || 1) : g === 'king' ? m.k : g === 'to' ? D.name(m.t) === to : g === 'safe' ? after(m, () => !D.captures(b, -1).length) : g === 'win' ? after(m, () => !b.some(v => v < 0)) : true);
  }

  /* ── Пешечный бой: только пешки, кто первым дошёл до края — победил ── */
  const pawnStart = () => { const b = new Int8Array(64); for (let x = 0; x < 8; x++) { b[8 + x] = 1; b[48 + x] = -1; } return b; };
  function pawnMoves(b, s) { const out = []; for (let i = 0; i < 64; i++) { if (b[i] !== s) continue; const x = i % 8, f = i + 8 * s; if (f < 0 || f > 63) continue; if (!b[f]) { out.push([i, f]); if ((i >> 3) === (s > 0 ? 1 : 6) && !b[f + 8 * s]) out.push([i, f + 8 * s]); } if (x && b[f - 1] === -s) out.push([i, f - 1]); if (x < 7 && b[f + 1] === -s) out.push([i, f + 1]); } return out; }
  /** Итог после хода стороны s: 1 — она победила, 0 — ничья (сопернику нечем ходить), null — играем дальше. */
  const pawnOver = (b, s) => { for (let x = 0; x < 8; x++) if (b[(s > 0 ? 56 : 0) + x] === s) return 1; return !b.some(v => v === -s) ? 1 : pawnMoves(b, -s).length ? null : 0; };
  const pawnGo = (b, [f, t]) => { const c = Int8Array.from(b); c[t] = c[f]; c[f] = 0; return c; };
  function pawnRate(b, s) { let v = 0; for (let i = 0; i < 64; i++) if (b[i]) { const p = b[i], r = p > 0 ? i >> 3 : 7 - (i >> 3); let open = true; for (let j = i + 8 * p; j >= 0 && j < 64; j += 8 * p) if (b[j] || (j % 8 && b[j - 1] === -p) || (j % 8 < 7 && b[j + 1] === -p)) { open = false; break; } v += p * s * (100 + r * r * 3 + (open ? r * r * 14 : 0)); } return v; }
  function pawnSeek(b, s, d, al, be) { if (!d) return pawnRate(b, s); for (const m of pawnMoves(b, s)) { const c = pawnGo(b, m), o = pawnOver(c, s), v = o === 1 ? 9000 + d : o === 0 ? 0 : -pawnSeek(c, -s, d - 1, -be, -al); if (v > al) al = v; if (al >= be) break; } return al; }
  function pawnMove(b, s, lvl, r = Math.random) {
    const l = pawnMoves(b, s), v = l.map(m => { const c = pawnGo(b, m), o = pawnOver(c, s); return (o === 1 ? 9000 : o === 0 ? 0 : -pawnSeek(c, -s, [0, 1, 4, 6][lvl], -1e6, 1e6)) + (r() - .5) * [700, 160, 12, 2][lvl]; });
    if (lvl === 0) { const calm = l.filter(m => !b[m[1]]); if (calm.length && r() < .6) return any(calm, r); } return l[v.indexOf(Math.max(...v))];
  }

  /* ── Судоку 4×4: строка из 16 цифр, 0 — пусто ── */
  const clash = (g, i, v) => { const out = [], r = i >> 2, c = i & 3; for (let j = 0; j < 16; j++) if (j !== i && +g[j] === v && ((j >> 2) === r || (j & 3) === c || (j >> 3) === (i >> 3) && (j & 2) === (i & 2))) out.push(j); return out; };
  /** Все решения (не больше двух): единственное решение — массив из одного. */
  function sudoku(g, out = []) { const i = g.indexOf('0'); if (i < 0) { out.push(g); return out; } for (let v = 1; v < 5 && out.length < 2; v++) if (!clash(g, i, v).length) sudoku(put(g, i, String(v)), out); return out; }
  /** Клетка, которую легче всего найти: для неё подходит только одна картинка. */
  const sudokuEasy = g => { for (let i = 0; i < 16; i++) if (g[i] === '0' && [1, 2, 3, 4].filter(v => !clash(g, i, v).length).length === 1) return i; return -1; };

  /* ── Картинки в рядах: «имя.цвет*сколько^поворот» и размер + или − в конце имени ── */
  const CAT = { apple: 'еда', pear: 'еда', carrot: 'еда', cheese: 'еда', fish: 'звери', cat: 'звери', bird: 'звери', snail: 'звери', butterfly: 'звери', car: 'ездит', boat: 'ездит', rocket: 'ездит', sun: 'небо', moon: 'небо', cloud: 'небо', house: 'вещи', key: 'вещи', cup: 'вещи', umbrella: 'вещи', tree: 'растёт', flower: 'растёт', leaf: 'растёт' };
  const item = q => { const m = /^([a-z]+)([+-]?)(?:\.([a-z]))?(?:\*(\d))?(?:\^(\d+))?$/.exec(q); return { kind: m[1], size: m[2] || '=', color: m[3] || '', count: +(m[4] || 1), turn: +(m[5] || 0), cat: CAT[m[1]] || 'фигуры' }; };
  /** Лишний по признаку: у всех, кроме одного, он одинаковый. Нет такого — −1. */
  const oddBy = (l, by) => { const v = l.map(q => item(q)[by]), i = v.findIndex(x => v.filter(y => y === x).length === 1); return i >= 0 && new Set(v.filter((_, j) => j !== i)).size === 1 ? i : -1; };
  /** Что стоит на месте «?». rule: cycle:3 — кусочек из трёх повторяется, count:1 и turn:90 — каждый раз прибавляется. */
  function nextOf(l, rule) {
    const [k, a] = rule.split(':'), n = +a, i = l.indexOf('?'); if (k === 'cycle') return l.find((q, j) => j !== i && j % n === i % n && q !== '?');
    const j = i ? i - 1 : 1, v = item(l[j]), x = v[k] + (i - j) * n; return k === 'count' ? l[j].replace(/\*\d|$/, '*' + x).replace(/(\*\d).*/, '$1') : l[j].replace(/\^\d+$/, '') + '^' + (x % 360 + 360) % 360;
  }

  /* ── Дорожки: карта строками сверху вниз, H — герой, * — звёздочка, F — домик, # — куст. Программа — [[направление, шагов]…] ── */
  const DIR = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
  function road(map) { const rows = map.split('/'), R = { w: rows[0].length, h: rows.length, walls: new Set(), stars: [], at: 0, end: 0 }; [...rows.join('')].forEach((c, i) => { if (c === '#') R.walls.add(i); if (c === '*') R.stars.push(i); if (c === 'H') R.at = i; if (c === 'F') R.end = i; }); return R; }
  /** Прогон программы: way — [клетка, номер карточки], bump — уткнулись, ok — все звёздочки собраны и герой дома. */
  function run(R, prog, rep = 1) {
    let i = R.at; const way = [], got = new Set();
    for (let k = 0; k < rep; k++) for (let n = 0; n < prog.length; n++) { const [d, c] = prog[n]; for (let q = 0; q < (c || 1); q++) { const x = i % R.w + DIR[d][0], y = Math.floor(i / R.w) + DIR[d][1], j = y * R.w + x; if (x < 0 || y < 0 || x >= R.w || y >= R.h || R.walls.has(j)) return { way, bump: n, ok: false, got, at: i, dir: d }; i = j; way.push([i, n]); if (R.stars.includes(i)) got.add(i); } }
    return { way, bump: -1, ok: i === R.end && got.size === R.stars.length, got, at: i };
  }
  /** Самая короткая программа не длиннее q.max карточек. q.many — на карточке можно поставить число шагов до четырёх, q.rep — вся программа повторяется. */
  function solve(q) {
    const R = road(q.map), cards = 'urdl'.split('').flatMap(d => (q.many ? [1, 2, 3, 4] : [1]).map(k => [d, k]));
    if (q.rep) { let l = [[]]; for (let n = 0; n < q.max; n++) { l = l.flatMap(p => cards.map(c => [...p, c])); const ok = l.find(p => run(R, p, q.rep).ok); if (ok) return ok; } return null; }
    const seen = new Set([R.at + ':']); let l = [[R.at, new Set(), []]];
    for (let n = 0; n < q.max; n++) { const next = []; for (const [i, got, p] of l) for (const c of cards) { const r = run({ ...R, at: i }, [c]); if (r.bump >= 0) continue; const g = new Set([...got, ...r.got]), way = [...p, c]; if (r.at === R.end && g.size === R.stars.length) return way; const k = r.at + ':' + [...g].sort(); if (!seen.has(k)) { seen.add(k); next.push([r.at, g, way]); } } l = next; }
    return null;
  }
  return { LINES, other, put, free, line, over3, wins, forks, tttOk, tttMove, best, cell, cells, name, reach, hunt, huntPath, chessOk, men, menOk, pawnStart, pawnMoves, pawnOver, pawnGo, pawnMove, clash, sudoku, sudokuEasy, CAT, item, oddBy, nextOf, road, run, solve };
};
if (typeof module !== 'undefined') module.exports = { makeKid };
