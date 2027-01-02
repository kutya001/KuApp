'use strict';
/* Партии с Кнопиком: крестики-нолики, шашки, пешечный бой, шахматы. Ребёнок всегда начинает. Партия — список ходов: из него позиция, отмена и сохранение.
 * Party.start(поле, { g, lvl }, T, ходы) → { hint, undo }. T.end('win' | 'loss' | 'draw') зовётся один раз. */
const Party = (() => {
  let engine = null, menAI = null; const any = l => l[Math.floor(Math.random() * l.length)];
  /* Правила каждой игры одним видом: go(ход) — сделать, over() — '' или итог для ребёнка, list — ходы строками. */
  const RULES = {
    ttt() { let b = '.........', n = 0; return { get b() { return b; }, me: () => n % 2 === 0, legal: () => Kid.free(b).map(String), go(m) { b = Kid.put(b, +m, n++ % 2 ? 'O' : 'X'); }, over() { const w = Kid.over3(b); return w === 'X' ? 'win' : w === 'O' ? 'loss' : w ? 'draw' : ''; }, think: lvl => String(Kid.tttMove(b, n % 2 ? 'O' : 'X', lvl)) }; },
    pawns() { let b = Kid.pawnStart(), s = 1, o = null; return { get b() { return b; }, me: () => s > 0, legal: () => Kid.pawnMoves(b, s).map(m => m.join('-')), go(m) { b = Kid.pawnGo(b, m.split('-').map(Number)); o = Kid.pawnOver(b, s); s = -s; }, over: () => o === null ? '' : o === 0 ? 'draw' : s < 0 ? 'win' : 'loss', think: lvl => Kid.pawnMove(b, s, lvl).join('-') }; },
    men() {
      const g = Checkers.game(); return { g, get b() { return g.b; }, me: () => g.s > 0, legal: () => g.legal.map(Checkers.code), go(m) { Checkers.play(g, g.legal.find(x => Checkers.code(x) === m)); }, over: () => !g.over ? '' : g.win ? g.win > 0 ? 'win' : 'loss' : 'draw',
        think(lvl) { if (!lvl) return Checkers.code(any(g.legal)); menAI ||= makeCheckersAI(Checkers); return menAI.think({ b: Array.from(g.b), s: g.s, calm: g.calm, old: [] }, ['easy', 'easy', 'mid', 'hard'][lvl], null, lvl > 2 ? 400 : 150).c; } };
    },
    chess() {
      const P = Chess.load(Chess.START), keys = [Chess.key(P)]; return { P, get b() { return P.b; }, me: () => P.s > 0, legal: () => Chess.moves(P).map(Chess.uci), go(m) { Chess.make(P, Chess.byUci(P, m)); keys.push(Chess.key(P)); }, over() { const o = Chess.over(P, keys); return !o ? '' : o === 'mate' ? P.s < 0 ? 'win' : 'loss' : 'draw'; },
        think(lvl) { if (!lvl && Math.random() < .55) { const l = Chess.moves(P), q = l.filter(m => !P.b[Chess.to(m)]); return Chess.uci(any(q.length ? q : l)); } engine ||= makeEngine(Chess); return Chess.uci(engine.think({ fen: Chess.save(P), old: [], ms: lvl > 2 ? 500 : 220 }, [1, 1, 3, 5][lvl]).m); } };
    }
  };
  /** Сыграть записанные ходы; невозможный — null. */
  function replay(g, list) { const R = RULES[g](); for (const m of list) { if (R.over() || !R.legal().includes(m)) return null; R.go(m); } return R; }
  const OWN = {};                                                                // игры со своим полем: add(имя, { start, valid }) — те же вход и выход, что у start ниже
  const valid = p => !!p && OWN[p.g] ? [0, 1, 2, 3].includes(p.lvl) && Array.isArray(p.m) && p.m.length > 0 && p.m.length < 600 && OWN[p.g].valid(p) : !!p && GAMES.some(g => g.id === p.g) && [0, 1, 2, 3].includes(p.lvl) && Array.isArray(p.m) && p.m.length > 0 && p.m.length < 600 && (R => !!R && !R.over())(replay(p.g, p.m));

  function start(host, o, T, saved) {
    if (OWN[o.g]) return OWN[o.g].start(host, o, T, saved);
    let list = saved ? saved.slice() : [], R = replay(o.g, list), ended = false, wait = false, B; const st = { sel: -1, key: null, last: null, dots: null }, keep = () => Store.keep(list.length && !ended ? { g: o.g, lvl: o.lvl, m: list, c: o.c || '', s: o.s || '' } : null);
    const ends = m => { if (o.g === 'ttt') return [+m, +m]; if (o.g === 'pawns') return m.split('-').map(Number); if (o.g === 'chess') { const q = Chess.sq(m.slice(0, 2)), t = Chess.sq(m.slice(2, 4)); return [Steps.to8(q), Steps.to8(t)]; } const l = [...m].map(c => parseInt(c, 32)); return [l[0], l[l.length - 1]]; };
    function show() { if (o.g === 'ttt') { st.b = R.b; st.key = Kid.line(R.b) || []; } if (o.g === 'men') st.b = Int8Array.from(R.b); B.paint(); }
    function go(m) {
      const [a, b] = ends(m), hop = o.g === 'men' && m.length > 2 && R.me() ? parseInt(m[m.length - 2], 32) : a; R.go(m); list.push(m); st.sel = -1; st.dots = st.key = st.gone = null; st.last = [a, b]; show(); if (o.g === 'men') B.move(menKey(hop), menKey(b)); else if (o.g !== 'ttt') B.move(a, b); Tone('step'); keep();
      const w = R.over(); if (w) { ended = true; keep(); return T.after(o.g === 'ttt' ? 700 : 500, () => T.end(w)); }
      if (!R.me()) reply(); else if (o.g === 'chess' && Chess.check(R.P)) T.tip('Шах! Спасай короля.'); else T.quiet('Твой ход!');
    }
    function reply() { wait = true; T.quiet('Я думаю…'); T.after(650, () => { wait = false; go(R.think(o.lvl)); }); }
    const mine = () => !ended && !wait && R.me(), pts = m => o.g === 'chess' ? ends(m) : m.split('-').map(Number);
    let I = null; const men = () => I ||= Steps.menInput(st, () => R.g.legal, m => { st.b = Int8Array.from(R.b); go(Checkers.code(m)); }, T);
    function tap(i) {
      if (!mine()) return; if (o.g === 'ttt') { if (R.b[i] !== '.') return B.shake(i); return go(String(i)); } if (o.g === 'men') return men().tap(i, B);
      const v = o.g === 'chess' ? R.P.b[Steps.at88(i)] : R.b[i], all = o.g === 'chess' ? Chess.pseudo(R.P).map(Chess.uci) : R.legal();
      if (v > 0) { st.sel = i; st.key = null; st.dots = new Set(all.filter(m => pts(m)[0] === i).map(m => pts(m)[1])); Tone('tap'); B.paint(); if (!st.dots.size) T.quiet('Этой фигуре пока некуда идти.'); return; }
      if (st.sel < 0) return T.quiet('Сначала нажми на белую фигуру.'); if (!st.dots.has(i)) return B.shake(i); const m = R.legal().find(x => pts(x)[0] === st.sel && pts(x)[1] === i && (x.length < 5 || o.g !== 'chess' || x[4] === 'q')); if (!m) { B.shake(st.sel); return T.tip('Так короля съедят! Выбери другой ход.'); } go(m);
    }
    if (o.g === 'ttt') { st.b = R.b; B = tttBoard(host, st, tap); } else if (o.g === 'men') { st.b = Int8Array.from(R.b); B = menBoard(host, st, tap); } else { st.at = i => o.g === 'chess' ? R.P.b[Steps.at88(i)] : R.b[i]; B = chessBoard(host, st, tap); }
    if (!R.me()) reply();
    return {
      hint() { if (!mine()) return; const [a, b] = ends(R.think(o.g === 'men' ? 2 : o.g === 'chess' ? 3 : 2)); if (o.g === 'men') { men().base(); st.b = Int8Array.from(R.b); st.sel = -1; st.dots = null; } st.key = o.g === 'ttt' ? [a] : new Set([a, b]); B.paint(); },
      undo() { if (!mine() || !list.length) return T.quiet(list.length ? 'Подожди, я хожу.' : 'Возвращать пока нечего.'); if (o.g === 'men') men().base(); list = list.slice(0, -2); R = replay(o.g, list); st.sel = -1; st.dots = st.key = st.last = st.gone = null; keep(); show(); T.quiet('Ход вернулся. Попробуй иначе!'); },
      get moves() { return list; }, win: w => { if (ended) return; ended = true; keep(); T.end(w); }
    };
  }
  return { start, valid, replay, add: (id, f) => { OWN[id] = f; } };
})();
