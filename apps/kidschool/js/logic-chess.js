'use strict';
/* Шахматные курсы «Школы логики» без экрана: решатели мини-игр, приёмов, матов и окончаний. Проверяет tests/kidchess.test.mjs.
 * Две записи доски. Маленькая (n × n, n от 3 до 8): «Qd1 Pa2 pc6» — большая буква белая фигура, маленькая чёрная; клетка = ряд * n + столбец, a1 = 0. Полная — FEN, правила — C (makeChess()).
 * Цена фигур — школьная: пешка 1, конь и слон 3, ладья 5, ферзь 9. Ученик всегда белые. */
const makeKidChess = function (C) {
  const LET = ' PNBRQK', VAL = [0, 1, 3, 3, 5, 9, 0], DIR = { 2: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], 3: [[1, 1], [1, -1], [-1, -1], [-1, 1]], 4: [[1, 0], [0, 1], [-1, 0], [0, -1]] }; DIR[5] = DIR[6] = [...DIR[4], ...DIR[3]];
  const at = (q, n = 8) => (q.charCodeAt(1) - 49) * n + q.charCodeAt(0) - 97, name = (i, n = 8) => 'abcdefgh'[i % n] + (Math.floor(i / n) + 1), list = t => (t || '').split(' ').filter(Boolean), cells = (t, n = 8) => list(t).map(q => at(q, n)), NONE = new Set();
  /** Маленькая доска из записи. */
  function set(t, n = 8) { const b = new Int8Array(n * n); for (const x of list(t)) { const v = LET.indexOf(x[0].toUpperCase()); b[at(x.slice(1), n)] = x[0] === LET[v] ? v : -v; } return b; }
  /** Доска шага: FEN или короткая запись. */
  function board(t, n = 8) { if (!t.includes('/')) return set(t, n); const S = C.load(t), b = new Int8Array(64); for (let i = 0; i < 64; i++) b[i] = S.b[(i >> 3) * 16 + (i & 7)]; return b; }
  /** Какие клетки бьёт фигура с клетки i: вместе с занятыми своими — их она защищает. */
  function hits(b, n, i, walls = NONE) {
    const v = Math.abs(b[i]), x = i % n, y = Math.floor(i / n), out = [], s = b[i] > 0 ? 1 : -1, cell = (a, c) => a < 0 || c < 0 || a >= n || c >= n ? -1 : c * n + a;
    if (v === 1) { for (const d of [-1, 1]) { const j = cell(x + d, y + s); if (j >= 0 && !walls.has(j)) out.push(j); } return out; }
    for (const [dx, dy] of DIR[v]) for (let k = 1; k < n; k++) { const j = cell(x + dx * k, y + dy * k); if (j < 0 || walls.has(j)) break; out.push(j); if (b[j] || v === 2 || v === 6) break; }
    return out;
  }
  /** Куда фигура может пойти. Пешка с исходного ряда шагает и на две клетки, если доска 8 × 8. */
  function go(b, n, i, walls = NONE) {
    const s = b[i] > 0 ? 1 : -1; if (Math.abs(b[i]) !== 1) return hits(b, n, i, walls).filter(j => b[j] * s <= 0);
    const out = hits(b, n, i, walls).filter(j => b[j] * s < 0), f = i + n * s; if (f >= 0 && f < n * n && !b[f] && !walls.has(f)) { out.push(f); const g = f + n * s; if (n === 8 && (i >> 3) === (s > 0 ? 1 : 6) && !b[g] && !walls.has(g)) out.push(g); } return out;
  }
  /** Всё, что бьёт сторона s. */
  const zone = (b, n, s, walls) => { const z = new Set(); for (let i = 0; i < n * n; i++) if (b[i] * s > 0) for (const j of hits(b, n, i, walls)) z.add(j); return z; };

  /* ── Дорога через поле: фигура собирает звёздочки, на битые клетки вставать нельзя, стража без защиты можно съесть ── */
  function run(q) { const n = q.n || 5, b = set(q.foes, n), [p, a] = [LET.indexOf(q.at[0]), at(q.at.slice(1), n)]; return { n, p, at: a, b, walls: new Set(cells(q.walls, n)), stars: new Set(cells(q.stars, n)), max: q.max || 0 }; }
  const runZone = R => zone(R.b, R.n, -1, R.walls);
  function runStep(R, j) { const b = Int8Array.from(R.b), stars = new Set(R.stars); b[j] = 0; stars.delete(j); return { ...R, b, stars, at: j }; }
  /** Ходы фигуры: { to, bad } — bad, если на клетке съедят. */
  function runMoves(R) { const b = Int8Array.from(R.b); b[R.at] = R.p; return go(b, R.n, R.at, R.walls).map(to => { const c = Int8Array.from(R.b); c[to] = 0; c[R.at] = 0; const d = Int8Array.from(c); d[to] = R.p; return { to, bad: zone(d, R.n, -1, R.walls).has(to) }; }); }
  function runPath(R) {
    if (!R.stars.size) return []; const key = r => r.at + ':' + [...r.stars].join() + ':' + r.b.join(''), seen = new Set([key(R)]); let l = [[R, []]];
    while (l.length) { const next = []; for (const [r, w] of l) for (const m of runMoves(r)) { if (m.bad) continue; const o = runStep(r, m.to), way = [...w, m.to]; if (!o.stars.size) return way; const k = key(o); if (!seen.has(k)) { seen.add(k); next.push([o, way]); } } l = next; } return null;
  }

  /* ── Съешь всех: каждый ход — взятие своей же фигуры, в конце остаётся одна ── */
  const soloMoves = (b, n) => { const out = []; for (let i = 0; i < n * n; i++) if (b[i]) for (const j of hits(b, n, i)) if (b[j]) out.push([i, j]); return out; }, soloGo = (b, [f, t]) => { const c = Int8Array.from(b); c[t] = c[f]; c[f] = 0; return c; }, left = b => b.reduce((a, v) => a + (v ? 1 : 0), 0);
  function solo(b, n, dead = new Set()) { if (left(b) === 1) return []; const k = b.join(''); if (dead.has(k)) return null; for (const m of soloMoves(b, n)) { const r = solo(soloGo(b, m), n, dead); if (r) return [m, ...r]; } dead.add(k); return null; }

  /* ── Расставь фигуры: peace — никто никого не бьёт, cover — под боем или занята каждая клетка ── */
  const put = q => { const n = q.n, b = set(q.b, n); return { n, p: LET.indexOf(q.piece), k: q.k, cover: q.goal === 'cover', fix: b, walls: new Set(cells(q.walls, n)) }; };
  const full = (P, on) => { const b = Int8Array.from(P.fix); for (const i of on) b[i] = P.p; return b; };
  /** Кто под боем (для peace) или что ещё не закрыто (для cover). */
  function putBad(P, on) { const b = full(P, on), bad = new Set(); if (P.cover) { const z = zone(b, P.n, 1, P.walls); for (let i = 0; i < b.length; i++) if (!b[i] && !z.has(i) && !P.walls.has(i)) bad.add(i); return bad; } for (let i = 0; i < b.length; i++) if (b[i]) for (const j of hits(b, P.n, i, P.walls)) if (b[j]) { bad.add(i); bad.add(j); } return bad; }
  const putOk = (P, on) => on.length === P.k && !putBad(P, on).size;
  /** Решения, где уже стоят on; не больше max. */
  function putAll(P, on = [], max = 1) { const out = [], n2 = P.n * P.n; (function add(l, from) { if (out.length >= max) return; if (!P.cover && putBad(P, l).size) return; if (l.length === P.k) { if (putOk(P, l)) out.push(l); return; } for (let i = from; i < n2; i++) if (!P.fix[i] && !P.walls.has(i) && !l.includes(i)) add([...l, i], i + 1); })([...on], 0); return out; }

  /* ── Покажи на доске и сосчитай ── */
  const kingAt = (b, s) => b.indexOf(6 * s);
  function pick(q) {
    const n = q.n || 8, b = board(q.b, n), walls = new Set(cells(q.walls, n)), [g, a] = q.goal.split(':'), all = f => [...b.keys()].filter(f), z = s => zone(b, n, s, walls);
    if (g === 'hits') return hits(b, n, at(a, n), walls); if (g === 'go') return go(b, n, at(a, n), walls); if (g === 'checker') return all(i => b[i] < 0 && hits(b, n, i, walls).includes(kingAt(b, 1)));
    if (g === 'loose') { const d = z(-1); return all(i => b[i] < 0 && b[i] > -6 && !d.has(i)); } if (g === 'free') { const d = z(-1), w = z(1); return all(i => b[i] < 0 && b[i] > -6 && !d.has(i) && w.has(i)); }
    if (g === 'pin') return all(i => { if (b[i] >= 0 || b[i] === -6) return false; const c = Int8Array.from(b); c[i] = 0; const k = kingAt(b, -1); return !z(1).has(k) && zone(c, n, 1, walls).has(k); });
    if (g === 'attack') return all(i => b[i] > 0 && hits(b, n, i, walls).includes(at(a, n))); if (g === 'checks') { const k = kingAt(b, -1), v = Math.abs(b[at(a, n)]), from = at(a, n); return go(b, n, from, walls).filter(j => { const c = Int8Array.from(b); c[j] = v; c[from] = 0; return hits(c, n, j, walls).includes(k); }); } return [];
  }
  /** Сколько прыжков или ходов до клетки. */
  function dist(b, n, f, t, walls) { const v = b[f]; let l = [f], k = 0; const seen = new Set(l); while (l.length) { if (l.includes(t)) return k; const next = []; for (const i of l) { const c = Int8Array.from(b); c[f] = 0; c[i] = v; for (const j of go(c, n, i, walls)) if (!seen.has(j)) { seen.add(j); next.push(j); } } l = next; k++; } return -1; }
  /** Выгода белых в очках, если начать размен на клетке: бьёт всегда самая дешёвая фигура, остановиться можно в любой миг. */
  function swap(b, n, t) { const c = Int8Array.from(b), turn = s => { let f = -1; for (let i = 0; i < c.length; i++) if (c[i] * s > 0 && hits(c, n, i).includes(t) && (f < 0 || (VAL[Math.abs(c[i])] || 99) < (VAL[Math.abs(c[f])] || 99))) f = i; if (f < 0) return null; const won = VAL[Math.abs(c[t])]; c[t] = c[f]; c[f] = 0; const r = turn(-s); return won - Math.max(0, r ?? 0); }; return Math.max(0, turn(1) ?? 0); }
  function num(q) {
    const n = q.n || 8, b = board(q.b, n), [g, a] = q.goal.split(':'), sum = s => b.reduce((r, v) => r + (v * s > 0 ? VAL[Math.abs(v)] : 0), 0);
    return g === 'sum' ? sum(a === 'b' ? -1 : 1) : g === 'diff' ? Math.abs(sum(1) - sum(-1)) : g === 'dist' ? dist(b, n, at(a.slice(0, 2), n), at(a.slice(2), n), new Set(cells(q.walls, n))) : g === 'swap' ? swap(b, n, at(a, n)) : pick(q).length;
  }

  /* ── Короткая игра против пешек: белым — съесть всех или провести свою, чёрным — дойти до первого ряда. Чёрные каждый ход шагают вперёд, поэтому игра всегда кончается ── */
  const gMoves = (b, n, s) => { const out = []; for (let i = 0; i < n * n; i++) if (b[i] * s > 0) for (const j of go(b, n, i)) out.push([i, j]); return out; };
  /** Итог после хода стороны s: 1 — победа белых, −1 — чёрных, 0 — играем дальше. */
  function gOver(b, n, s) { for (let x = 0; x < n; x++) { if (b[x] === -1) return -1; if (b[n * (n - 1) + x] === 1) return 1; } if (!b.some(v => v < 0)) return 1; if (!b.some(v => v > 0)) return -1; for (let i = 0; i < n * n; i++) if (b[i] * s < 0 && go(b, n, i).length) return 0; return s; }
  /** Ключ положения: клетка и фигура каждой, коротким числом. */
  const gKey = (b, s) => { let k = s > 0 ? 1 : 2, c = 0; for (let i = 0; i < b.length; i++) if (b[i]) { k = k * 800 + i * 12 + b[i] + 6; if (++c > 4) return s + b.join(''); } return k; };
  /** За сколько ходов белые победят при лучшей игре; 0 — не победят. s — чей ход. */
  function gWin(b, n, s, memo) { const k = gKey(b, s); if (memo.has(k)) return memo.get(k); let r = 0; if (s > 0) { r = 99; for (const m of gMoves(b, n, 1)) { const c = soloGo(b, m), o = gOver(c, n, 1), v = o > 0 ? 1 : o < 0 ? 0 : gWin(c, n, -1, memo); if (v && o <= 0 && v + 1 < r) r = v + 1; else if (v && o > 0) r = 1; if (r === 1) break; } if (r === 99) r = 0; } else for (const m of gMoves(b, n, -1)) { const c = soloGo(b, m), o = gOver(c, n, -1), v = o < 0 ? 0 : o > 0 ? 1 : gWin(c, n, 1, memo); if (!v) { r = 0; break; } if (v > r) r = v; } memo.set(k, r); return r; }
  const gGood = (b, n, memo) => gMoves(b, n, 1).map(m => { const c = soloGo(b, m), o = gOver(c, n, 1); return { m, v: o > 0 ? 1 : o < 0 ? 0 : gWin(c, n, -1, memo) }; }).filter(x => x.v).sort((x, y) => x.v - y.v).map(x => x.m);
  /** Ход чёрных: тот, после которого белым победить труднее всего. */
  function gReply(b, n, memo) { const l = gMoves(b, n, -1).map(m => { const c = soloGo(b, m), o = gOver(c, n, -1); return { m, v: o < 0 ? 999 : o > 0 ? 0 : gWin(c, n, 1, memo) || 500 + (n - Math.floor(m[1] / n)) }; }); return l.reduce((a, x) => x.v > a.v ? x : a).m; }

  /* ── Настоящие шахматы: счёт фигур и перебор до конца размена ── */
  const mate = 1000, sum = S => { let v = 0; for (let i = 0; i < 120; i++) if (!(i & 0x88) && S.b[i]) v += S.b[i] > 0 ? VAL[S.b[i]] : -VAL[-S.b[i]]; return v * S.s; };
  function calmDown(S, al, be, ply) {
    const chk = C.check(S); let best = -mate + ply; if (!chk) { best = sum(S); if (best >= be) return best; if (best > al) al = best; }
    for (const m of chk ? C.pseudo(S) : C.pseudo(S, true)) { C.make(S, m); if (C.attacked(S, S.k[S.s > 0 ? 1 : 0], S.s)) { C.undo(S); continue; } const v = -calmDown(S, -be, -al, ply + 1); C.undo(S); if (v > best) { best = v; if (v > al) al = v; if (al >= be) break; } } return best;
  }
  /** Что будет со счётом при лучшей игре обеих сторон: d полуходов всеми ходами, дальше — только взятия. */
  function seek(S, d, al = -1e6, be = 1e6, ply = 0) {
    if (!d) return calmDown(S, al, be, ply); let best = -1e6; const l = C.pseudo(S).sort((a, b) => VAL[Math.abs(S.b[C.to(b)])] - VAL[Math.abs(S.b[C.to(a)])]);
    for (const m of l) { C.make(S, m); if (C.attacked(S, S.k[S.s > 0 ? 1 : 0], S.s)) { C.undo(S); continue; } const v = -seek(S, d - 1, -be, -al, ply + 1); C.undo(S); if (v > best) { best = v; if (v > al) al = v; if (al >= be) break; } } return best > -1e6 ? best : C.check(S) ? -mate + ply : 0;
  }
  const after = (S, m, f) => { C.make(S, m); const r = f(); C.undo(S); return r; }, isMate = S => C.check(S) && !C.any(S), isStale = S => !C.check(S) && !C.any(S);
  /** Сторона, чей ход, ставит мат не позже чем в n ходов. */
  function mates(S, n) { const l = C.moves(S), ch = [], q = []; for (const m of l) { C.make(S, m); const c = C.check(S), e = c && !C.any(S); C.undo(S); if (e) return true; (c ? ch : q).push(m); } return n > 1 && [...ch, ...q].some(m => after(S, m, () => holds(S, n - 1))); }
  /** Ход соперника, но мата в n ходов ему не избежать. */
  function holds(S, n) { const l = C.moves(S); if (!l.length) return C.check(S); return n > 0 && l.every(m => after(S, m, () => mates(S, n))); }

  /* ── Задание из нескольких ходов. goal: mate:N — мат не позже N ходов, win:V:N — выиграть не меньше V очков за N ходов ── */
  function line(q) { const [g, a, c] = q.goal.split(':'), S = C.load(q.b); return { S, mate: g === 'mate', v: g === 'win' ? +a : 0, n: +(g === 'mate' ? a : c || 1), all: +(g === 'mate' ? a : c || 1), base: sum(S) }; }
  const lineFits = (L, m) => after(L.S, m, () => L.mate ? holds(L.S, L.n - 1) : -seek(L.S, L.n * 2 - 2, -1e6, 1e6) >= L.base + L.v);
  const lineOk = L => C.moves(L.S).filter(m => lineFits(L, m));
  /** Один верный ход для подсказки: сначала смотрим шахи и взятия, выигрыш сразу — раньше подготовки. */
  function lineHint(L) { const S = L.S, l = C.moves(S).map(m => [m, after(S, m, () => lineDone(L) ? 100 : C.check(S) ? 50 : 0) + VAL[Math.abs(S.b[C.to(m)])] + C.promo(m)]).sort((a, b) => b[1] - a[1]); return l.find(x => lineFits(L, x[0]))?.[0] || 0; }
  /** После хода белых: выигранное уже на руках, и побившую фигуру не отобьют. */
  const lineDone = L => { const S = L.S; if (isMate(S)) return true; if (L.mate) return false; const l = C.moves(S), to = C.to(S.u[S.u.length - 1][0]); return l.length > 0 && -sum(S) >= L.base + L.v && l.every(m => C.to(m) !== to || after(S, m, () => sum(S) >= L.base + L.v)) && -seek(S, 1) >= L.base + L.v; };
  /** Самый упорный ответ соперника. */
  function lineReply(L) { const S = L.S, l = C.moves(S); if (L.mate) { const len = m => after(S, m, () => { let k = 1; while (k < L.n && !mates(S, k)) k++; return k; }); return l.map(m => [m, len(m) * 10 + (S.b[C.to(m)] ? 1 : 0)]).reduce((a, x) => x[1] > a[1] ? x : a)[0]; } return l.map(m => [m, after(S, m, () => -seek(S, 1)) * 10 + (S.b[C.to(m)] ? 1 : 0)]).reduce((a, x) => x[1] > a[1] ? x : a)[0]; }

  /* ── Один ход с особой целью ── */
  /** castle (castle:k, castle:q), ep, check, open — шах открывает другая фигура, stale — пат, guard — после хода ничего не потеряешь. Мат и выигрыш — через line. */
  function moveOk(fen, goal) {
    const S = C.load(fen), [g, a] = goal.split(':'), base = sum(S);
    return C.moves(S).filter(m => g === 'castle' ? C.kind(m) === 2 && (!a || (a === 'k') === (C.to(m) > C.from(m))) : g === 'ep' ? C.kind(m) === 1 : after(S, m, () => g === 'check' ? C.check(S) : g === 'stale' ? isStale(S) : g === 'open' ? C.check(S) && !hits(small(S), 8, (C.to(m) >> 4) * 8 + (C.to(m) & 7)).includes(kingAt(small(S), -1)) : g === 'guard' ? !isStale(S) && -seek(S, 2) >= base : false));
  }
  const small = S => { const b = new Int8Array(64); for (let i = 0; i < 64; i++) b[i] = S.b[(i >> 3) * 16 + (i & 7)]; return b; };

  /* ── Выбор из нескольких ходов: bad — найти ошибку, good — лучший, open — ход по правилам начала партии ── */
  /** Польза хода в начале партии: центр, новые фигуры, рокировка; минус — ферзь рано, одной фигурой дважды, крайние пешки. */
  function opening(S, m) { const v = Math.abs(S.b[C.from(m)]), x = C.to(m) & 7, y = C.to(m) >> 4, home = C.from(m) >> 4 === 0; if (C.kind(m) === 2) return 5; if (v === 1) return x > 2 && x < 5 && y === 3 ? 4 : x > 1 && x < 6 ? 1 : -2; if (v === 2) return (home ? 3 : -1) - (x === 0 || x === 7 ? 3 : 0); if (v === 3) return home ? 3 : -1; return v === 5 ? -2 : -3; }
  const voteRate = (q, u) => { const S = C.load(q.b), m = C.byUci(S, u); return q.goal === 'open' ? opening(S, m) : after(S, m, () => isMate(S) ? mate : -seek(S, q.deep || 2)) - sum(S); };
  function vote(q) { const v = q.o.map(u => voteRate(q, u)), best = q.goal === 'bad' ? Math.min(...v) : Math.max(...v); return v.indexOf(best); }

  /* ── Окончания: точные таблицы. Король и ладья или ферзь против короля — мат, король и пешка — превращение ── */
  const KM = Array.from({ length: 64 }, (_, i) => { const b = new Int8Array(64); b[i] = 6; return hits(b, 8, i); }), TURN = [i => i, i => i ^ 7, i => i ^ 56, i => i ^ 63].flatMap(f => [f, i => { const j = f(i); return (j & 7) * 8 + (j >> 3); }]), TRI = [0, 1, 2, 3, 9, 10, 11, 18, 19, 27], tab = {};
  const near = (a, b) => a === b || KM[a].includes(b), ray = (v, x, wk) => { const b = new Int8Array(64); b[x] = v; if (wk !== x) b[wk] = 1; return hits(b, 8, x).filter(j => j !== wk); };
  /** Таблица мата: { w, b } — сколько ходов до мата при ходе белых и чёрных, 0 — мата нет, w считает ход белых. */
  function table(v) {
    if (tab[v]) return tab[v]; const turn = new Int8Array(64); for (let i = 0; i < 64; i++) turn[i] = TURN.findIndex(f => TRI.includes(f(i))); const idx = (wk, x, bk) => { const f = TURN[turn[bk]]; return (TRI.indexOf(f(bk)) << 12) | f(wk) << 6 | f(x); };
    const w = new Uint8Array(40960), b = new Uint8Array(40960), rays = []; for (let x = 0; x < 64; x++) for (let wk = 0; wk < 64; wk++) rays[x << 6 | wk] = x === wk ? [] : ray(v, x, wk);
    const TI = new Int32Array(64 * 64 * 64); for (let bk = 0; bk < 64; bk++) for (let wk = 0; wk < 64; wk++) for (let x = 0; x < 64; x++) TI[bk << 12 | wk << 6 | x] = idx(wk, x, bk);
    for (let d = 1; d < 40; d++) { let hot = false;
      for (let t = 0; t < 10; t++) { const bk = TRI[t]; for (let wk = 0; wk < 64; wk++) { if (near(wk, bk)) continue; for (let x = 0; x < 64; x++) { const i = t << 12 | wk << 6 | x; if (b[i] || x === wk || x === bk) continue; const a = rays[x << 6 | wk]; let free = 0, lost = true;
        for (const k of KM[bk]) { if (near(k, wk)) continue; if (k === x) { lost = false; break; } if (!seen(v, x, wk, k)) { free++; const r = w[TI[k << 12 | wk << 6 | x]]; if (!r || r >= d) { lost = false; break; } } } if (!lost || !free && !a.includes(bk)) continue; b[i] = d; hot = true; } } }
      for (let t = 0; t < 10; t++) { const bk = TRI[t]; for (let wk = 0; wk < 64; wk++) { if (near(wk, bk)) continue; for (let x = 0; x < 64; x++) { const i = t << 12 | wk << 6 | x; if (w[i] || x === wk || x === bk) continue; const a = rays[x << 6 | wk]; if (a.includes(bk)) continue; let ok = false;
        for (const y of a) if (b[t << 12 | wk << 6 | y] === d) { ok = true; break; } if (!ok) for (const k of KM[wk]) if (k !== x && !near(k, bk) && b[t << 12 | k << 6 | x] === d) { ok = true; break; } if (ok) { w[i] = d; hot = true; } } } } if (!hot) break; }
    return tab[v] = { w: (wk, x, bk) => w[TI[bk << 12 | wk << 6 | x]], b: (wk, x, bk) => b[TI[bk << 12 | wk << 6 | x]] };
  }
  /** Бьёт ли фигура v с клетки x клетку k, если чёрный король оттуда ушёл, а белый стоит на wk. */
  const LINE = {}; function seen(v, x, wk, k) { const dx = (k & 7) - (x & 7), dy = (k >> 3) - (x >> 3); if (dx && dy && (v === 4 || Math.abs(dx) !== Math.abs(dy))) return false; const n = Math.max(Math.abs(dx), Math.abs(dy)), s = Math.sign(dx) + Math.sign(dy) * 8; for (let j = 1; j < n; j++) if (x + s * j === wk) return false; return n > 0; }
  /** Таблица пешки на вертикали x: за сколько ходов белые проведут ферзя, 0 — ничья. Клетка пешки p = ряд * 8 + x. */
  function pawn(x) {
    if (tab['p' + x]) return tab['p' + x]; const w = new Uint8Array(6 << 12), b = new Uint8Array(6 << 12), id = (wk, p, bk) => (p >> 3) - 1 << 12 | wk << 6 | bk, hit = (p, k) => (k >> 3) === (p >> 3) + 1 && Math.abs((k & 7) - (p & 7)) === 1;
    const good = (wk, p, bk) => { const q = p + 8; return !near(bk, q) || near(wk, q) ? q !== wk && q !== bk && (() => { const c = new Int8Array(64); c[q] = 5; c[wk] = 6; const z = new Set(hits(c, 8, q)); return KM[bk].some(k => !near(k, wk) && k !== q && !seen(5, q, wk, k)) || z.has(bk); })() : false; };
    for (let d = 1; d < 40; d++) { let hot = false;
      for (let r = 6; r > 0; r--) { const p = r * 8 + x; for (let wk = 0; wk < 64; wk++) { if (wk === p) continue; for (let bk = 0; bk < 64; bk++) { if (bk === p || near(wk, bk) || w[id(wk, p, bk)] || hit(p, bk)) continue; let ok = false; const f = p + 8;
        if (r === 6) ok = d === 1 && good(wk, p, bk); else if (f !== wk && f !== bk) { ok = d > 1 && b[id(wk, f, bk)] === d - 1; if (!ok && r === 1 && f + 8 !== wk && f + 8 !== bk) ok = d > 1 && b[id(wk, f + 8, bk)] === d - 1; }
        if (!ok && d > 1) for (const k of KM[wk]) if (k !== p && !near(k, bk) && b[id(k, p, bk)] === d - 1) { ok = true; break; } if (ok) { w[id(wk, p, bk)] = d; hot = true; } } } }
      for (let r = 6; r > 0; r--) { const p = r * 8 + x; for (let wk = 0; wk < 64; wk++) { if (wk === p) continue; for (let bk = 0; bk < 64; bk++) { const i = id(wk, p, bk); if (bk === p || near(wk, bk) || b[i]) continue; let free = 0, lost = true;
        for (const k of KM[bk]) { if (near(k, wk) || hit(p, k)) continue; if (k === p) { lost = false; break; } free++; const v = w[id(wk, p, k)]; if (!v || v > d) { lost = false; break; } } if (!lost || !free) continue; b[i] = d; hot = true; } } }
      if (!hot && d > 2) break; }
    return tab['p' + x] = { w: (wk, p, bk) => w[id(wk, p, bk)], b: (wk, p, bk) => b[id(wk, p, bk)] };
  }
  /** Сколько ходов осталось до цели в окончании: королю с фигурой — до мата, с пешкой — до ферзя. 0 — выигрыша нет. */
  function rest(S) {
    const b = small(S), i = b.findIndex(v => v && Math.abs(v) !== 6); if (i < 0) return 0; const s = b[i] > 0 ? 1 : -1, v = Math.abs(b[i]), flip = j => s > 0 ? j : j ^ 56, wk = flip(b.indexOf(6 * s)), bk = flip(b.indexOf(-6 * s)), T = v === 1 ? pawn(i & 7) : table(v); return S.s === s ? T.w(wk, flip(i), bk) : T.b(wk, flip(i), bk);
  }
  const queened = (S, m) => C.promo(m) === 5 && !C.moves(S).some(x => C.to(x) === C.to(m)) && !isStale(S);
  /** Ходы белых в окончании, лучшие первыми. goal: mate, queen или hold — не проиграть одним королём. */
  function endOk(S, goal) { const v = m => after(S, m, () => goal === 'hold' ? rest(S) ? 0 : 1 : goal === 'mate' && isMate(S) ? 1 : goal === 'queen' && C.promo(m) ? queened(S, m) ? 1 : 0 : isStale(S) ? 0 : rest(S) ? rest(S) + 1 : 0); return C.moves(S).filter(m => !C.promo(m) || C.promo(m) === 5).map(m => [m, v(m)]).filter(x => x[1]).sort((a, c) => a[1] - c[1]).map(x => x[0]); }
  /** Ответ соперника: держится как можно дольше, а в hold — ставит самую трудную задачу. */
  function endReply(S, goal) { const l = C.moves(S), v = m => after(S, m, () => goal === 'hold' ? C.any(S) ? 90 - endOk(S, goal).length * 3 + (Math.abs(S.b[C.to(m)]) === 1 ? 1 : 0) : 0 : rest(S) || 99); return l.filter(m => !C.promo(m) || C.promo(m) === 5).map(m => [m, v(m)]).reduce((a, x) => x[1] > a[1] ? x : a)[0]; }
  /** Чем кончилось окончание после любого хода: win, lose или ''. m — последний ход. */
  function endOver(S, goal, m) { if (goal === 'mate') return isMate(S) ? 'win' : !C.any(S) || C.dry(S) ? 'lose' : ''; if (goal === 'queen') return C.promo(m) ? queened(S, m) ? 'win' : 'lose' : !C.any(S) || C.dry(S) ? 'lose' : ''; return C.dry(S) || isStale(S) ? 'win' : C.promo(m) && !C.moves(S).some(x => C.to(x) === C.to(m)) || isMate(S) ? 'lose' : ''; }

  return { VAL, LET, at, name, cells, set, board, hits, go, zone, run, runZone, runMoves, runStep, runPath, solo, soloMoves, soloGo, left, put, full, putBad, putOk, putAll, pick, num, gMoves, gGo: soloGo, gOver, gWin, gGood, gReply, sum, seek, mates, holds, isMate, isStale, line, lineFits, lineOk, lineHint, lineDone, lineReply, moveOk, small, vote, voteRate, opening, table, pawn, rest, endOk, endReply, endOver };
};
if (typeof module !== 'undefined') module.exports = { makeKidChess };
