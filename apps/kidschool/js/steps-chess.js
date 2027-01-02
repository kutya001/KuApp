'use strict';
/* Виды шагов шахматных курсов (правила и решатели — logic-chess.js). Каждый, кроме chsay, отдаёт next() — что нажать дальше: этим пользуются подсказка и проверка tests/kidsolve/chess.js. */
const KidChess = makeKidChess(Chess);
Object.assign(Steps, (() => {
  const K = KidChess, C = Chess, { div } = Steps.kit, pause = ms => calm() ? 40 : ms, to8 = m => (m >> 4) * 8 + (m & 7), at88 = i => (i >> 3) * 16 + (i & 7), num = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c}`, left = n => `Осталось: <b>${num(n, 'ход', 'хода', 'ходов')}</b>`;
  /** Поле n × n. st: { n, b — фигуры, walls, stars, zone — битые клетки, sel, dots, key — подсказка, good, bad, last, arr: [[откуда, куда, номер]] }. Стрелки рисуются поверх. */
  function field(host, st, tap) {
    const n = st.n, V = i => st.b[i], B = makeBoard(host, { w: n, h: n, up: true, kind: 'chk chx', label: 'Доска', tap, cell: i => { const v = V(i), h = (s, c) => s?.has(i) ? ' ' + c : ''; return { h: v ? Pieces.svg(v) : st.walls?.has(i) ? Art.bush : st.stars?.has(i) ? starPic() : '', k: ((i % n + Math.floor(i / n)) % 2 ? 'l' : 'd') + h(st.zone, 'zn') + h(st.dots, v || st.stars?.has(i) ? 'hit' : 'dot') + h(st.good, 'gd') + h(st.bad, 'bd2') + (st.last?.includes(i) ? ' last' : '') + h(st.key, 'key') + (st.sel === i ? ' sel' : ''), l: `${K.name(i, n)}: ${v ? Pieces.name(v) : st.walls?.has(i) ? 'куст' : st.stars?.has(i) ? 'звёздочка' : 'пусто'}${st.zone?.has(i) ? ', под боем' : ''}` }; } });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `0 0 ${n * 100} ${n * 100}`); svg.setAttribute('class', 'charr'); svg.setAttribute('aria-hidden', 'true'); B.el.append(svg);
    const xy = i => [i % n * 100 + 50, (n - 1 - Math.floor(i / n)) * 100 + 50];
    function arrows() { svg.innerHTML = (st.arr || []).map(([a, b, k]) => { const up = k === '^' ? 36 : 0, [x, y] = xy(a).map((c, j) => c - j * up), [u, v] = xy(b).map((c, j) => c - j * up), d = Math.hypot(u - x, v - y), ux = (u - x) / d, uy = (v - y) / d, e = d - 26, p = (l, w) => `${(x + ux * l - uy * w).toFixed(1)} ${(y + uy * l + ux * w).toFixed(1)}`; return `<g class="a${+k || 0}"><path d="M${p(30, 9)}L${p(e - 34, 9)}L${p(e - 34, 26)}L${p(e, 0)}L${p(e - 34, -26)}L${p(e - 34, -9)}L${p(30, -9)}z"/>${+k ? `<circle cx="${u}" cy="${v}" r="27"/><text x="${u}" y="${v + 15}" text-anchor="middle">${k}</text>` : ''}</g>`; }).join(''); }
    arrows(); return { ...B, go(a, b) { B.paint(); arrows(); B.move(a, b); }, paint() { B.paint(); arrows(); } };
  }
  /** Полоска под доской (в ряду на широком экране). */
  const side = (host, cls = '') => { const s = div(host, 'chside ' + cls); return { el: s, bar: t => { const b = s.querySelector('.chbar') || div(s, 'chbar'); b.innerHTML = t; } }; };
  const clear = st => { st.sel = -1; st.dots = st.key = st.bad = null; }, pair = u => [K.at(u.slice(0, 2)), K.at(u.slice(2, 4))];
  /** Выбрать белую фигуру, потом клетку. o: { free() — можно ходить, to(i) — куда пойдёт, go(a, b), none — если ходов нет }. */
  const mover = (st, get, T, o) => i => {
    const B = get(); if (T.done() || !o.free()) return; const targets = st.dots?.has(i);
    if (!targets && st.b[i] > 0) { const l = o.to(i); if (!l.length) { B.shake(i); return T.tip(o.none || 'Этой фигуре сейчас некуда идти.'); } const off = st.sel === i; clear(st); if (!off) { st.sel = i; st.dots = new Set(l); } Tone('tap'); return B.paint(); }
    if (st.sel < 0) return T.tip('Сначала нажми на белую фигуру.'); if (!targets) { B.shake(i); return T.tip('Туда этот ход не ведёт. Смотри на точки.'); } const a = st.sel; o.go(a, i);
  };
  const show = (st, B, next) => () => { const l = next(); if (l.length) { clear(st); st.key = new Set(l); B().paint(); } };
  /** Настоящая позиция: ходы по правилам, превращение всегда в ферзя. */
  const real = S => ({ to: i => [...new Set(C.moves(S).filter(m => C.from(m) === at88(i)).map(m => to8(C.to(m))))], find: (a, b) => { const l = C.moves(S).filter(m => C.from(m) === at88(a) && C.to(m) === at88(b)); return l.find(m => C.promo(m) === C.Q) || l[0]; } });
  function play(st, S, m, B) { const a = to8(C.from(m)), b = to8(C.to(m)), rook = C.kind(m) === 2; C.make(S, m); st.b = K.small(S); clear(st); st.arr = null; st.last = [a, b]; B.go(a, b); if (rook) B.move(b > a ? a + 3 : a - 4, (a + b) / 2); }
  const lastMove = q => q.last ? { last: pair(q.last), arr: [pair(q.last)] } : {}, cellsOf = m => m ? [to8(C.from(m)), to8(C.to(m))] : [];

  /* ── Рассказ ── */
  function chsay(q, T, host) { const n = q.n || 8; field(host, { n, b: K.board(q.b, n), key: new Set(K.cells(q.key, n)), walls: new Set(K.cells(q.walls, n)), arr: (q.arr || '').split(' ').filter(Boolean).map(u => [...pair(u), u[4]]) }); T.ok(true); return {}; }

  /* ── Дорога через поле ── */
  function chrun(q, T, host) {
    let R = K.run(q), n = 0, busy = false; const st = { n: R.n, walls: R.walls, sel: -1 }, look = () => { st.b = Int8Array.from(R.b); st.b[R.at] = R.p; st.stars = R.stars; clear(st); st.sel = R.at; st.zone = q.see ? K.runZone(R) : null; st.dots = new Set(R.stars.size ? K.runMoves(R).map(m => m.to) : []); S.bar(left(R.max - n)); };
    const S = { bar() {} }; look();
    const B = field(host, st, i => {
      if (busy || T.done() || i === R.at) return; const m = K.runMoves(R).find(x => x.to === i); if (!m) { B.shake(i); return T.miss(R.walls.has(i) ? 'Там куст. Туда нельзя.' : `Так ${Pieces.NAMES[R.p]} не ходит. Смотри на точки.`, true); }
      if (m.bad) { B.shake(R.at); const c = Int8Array.from(R.b); c[i] = R.p; st.bad = new Set([...c.keys()].filter(j => c[j] < 0 && K.hits(c, R.n, j, R.walls).includes(i))); B.paint(); return T.miss('Эту клетку бьют, фигуру съедят. Выбери другую.'); }
      const a = R.at, got = R.stars.has(i) || R.b[i]; R = K.runStep(R, i); n++; look(); B.go(a, i); Tone(got ? 'good' : 'step'); if (!R.stars.size) { st.sel = -1; return T.after(pause(260), () => { B.paint(); T.ok(); }); }
      if (n >= R.max) { busy = true; T.after(pause(500), () => { T.miss('Ходы кончились, а дорога есть короче. Попробуй ещё раз.'); again(); }); }
    });
    Object.assign(S, side(host)); look(); const again = () => { R = K.run(q); n = 0; busy = false; look(); B.paint(); }, next = () => { const w = busy ? null : K.runPath(R); return w ? w.slice(0, 1) : []; };
    return { next: () => next().map(i => B.btn[i]), again, auto: true, hint: () => { const w = K.runPath(R); if (!w || w.length > R.max - n) { again(); } st.key = new Set(next()); B.paint(); } };
  }

  /* ── Съешь всех ── */
  function chsolo(q, T, host) {
    const st = { n: q.n, b: K.set(q.b, q.n), sel: -1 }; let busy = false; const S = side(host), count = () => S.bar(`На доске: <b>${num(K.left(st.b), 'фигура', 'фигуры', 'фигур')}</b>`);
    const B = field(host, st, mover(st, () => B, T, { free: () => !busy, none: 'Эта фигура никого не достаёт. Выбери другую.', to: i => K.soloMoves(st.b, q.n).filter(m => m[0] === i).map(m => m[1]), go: eat }));
    host.append(S.el); count();
    /* Своя фигура под выбранной — не новая фигура, а добыча: mover сначала смотрит на точки. */
    function eat(a, b) { st.b = K.soloGo(st.b, [a, b]); clear(st); st.last = [a, b]; B.go(a, b); Tone('step'); count(); if (K.left(st.b) === 1) return T.ok(); if (!K.soloMoves(st.b, q.n).length) { busy = true; T.after(pause(700), () => { T.miss('Больше никто никого не достаёт. Начнём сначала, порядок важен.'); again(); }); } }
    const again = () => { st.b = K.set(q.b, q.n); st.last = null; busy = false; clear(st); B.paint(); count(); }, next = () => busy ? [] : (K.solo(st.b, q.n) || [[]])[0] || [];
    return { next: () => next().map(i => B.btn[i]), again, auto: true, hint: () => { if (!next().length) { again(); T.quiet('Так уже не получится. Начни сначала, вот первый ход.'); } show(st, () => B, next)(); } };
  }

  /* ── Расставь фигуры ── */
  function chput(q, T, host) {
    const P = K.put(q), st = { n: q.n, b: K.full(P, []), walls: P.walls, sel: -1 }; let on = []; const S = side(host), tray = () => { const r = P.k - on.length; S.bar(r ? `<span class="tray">${Pieces.svg(P.p).repeat(r)}</span>` : 'Все фигуры на доске'); };
    const B = field(host, st, i => {
      if (T.done() || P.fix[i] || P.walls.has(i)) return; if (on.includes(i)) on = on.filter(x => x !== i); else if (on.length === P.k) { B.shake(i); return T.tip('Все фигуры уже стоят. Нажми на фигуру, чтобы убрать её.'); } else on.push(i);
      st.b = K.full(P, on); clear(st); st.good = null; const bad = K.putBad(P, on), full = on.length === P.k; if (!P.cover || full) st.bad = bad; Tone('tap'); tray(); B.paint(); if (!full) return; if (!bad.size) { st.good = new Set(on); B.paint(); return T.ok(); } T.miss(P.cover ? 'Есть свободные клетки, они отмечены. Переставь фигуру.' : 'Отмеченные фигуры бьют друг друга. Убери одну и переставь.');
    });
    host.append(S.el); tray(); const again = () => { on = []; st.b = K.full(P, []); clear(st); tray(); B.paint(); };
    const next = () => { const all = K.putAll(P, on)[0]; if (all) return all.filter(i => !on.includes(i)).slice(0, 1); return on.filter((x, j) => K.putAll(P, on.filter((_, k) => k !== j)).length).slice(0, 1).concat(on.slice(-1)).slice(0, 1); };
    return { next: () => next().map(i => B.btn[i]), again, auto: true, hint: show(st, () => B, next) };
  }

  /* ── Покажи на доске ── */
  const WHY = { go: 'Туда эта фигура одним ходом не попадёт.', checker: 'Эта фигура до короля не достаёт.', free: 'Её кто-то защищает, или на неё никто не нападает.', loose: 'Эту фигуру защищают.', pin: 'Эта фигура может уйти: за ней на линии нет короля.', checks: 'С этой клетки короля не достать.' };
  function chpick(q, T, host) {
    const n = q.n || 8, all = K.pick(q), g = q.goal.split(':'), st = { n, b: K.board(q.b, n), walls: new Set(K.cells(q.walls, n)), good: new Set(), sel: g[1] ? K.at(g[1], n) : -1 }, S = side(host), rest = () => all.filter(i => !st.good.has(i)), count = () => S.bar(`Найдено: <b>${st.good.size} из ${all.length}</b>`);
    const B = field(host, st, i => { if (T.done() || i === st.sel || st.good.has(i)) return; st.key = null; if (!all.includes(i)) { B.shake(i); B.paint(); return T.miss(WHY[g[0]]); } st.good.add(i); Tone('tap'); count(); B.paint(); if (!rest().length) { if (g[0] === 'checker') { st.arr = all.map(j => [j, st.b.indexOf(6)]); B.paint(); } T.ok(); } });
    host.append(S.el); count(); const next = () => rest().slice(0, 1); return { next: () => next().map(i => B.btn[i]), auto: true, hint: () => { st.key = new Set(next()); B.paint(); } };
  }

  /* ── Сосчитай; шах, мат или пат; выбери ход: доска и большие кнопки ── */
  function answers(host, list, tap) { const d = div(div(host, 'chside wide'), 'chans'); return list.map(([h, l], i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cha'; b.innerHTML = h; b.setAttribute('aria-label', l); b.onclick = () => tap(i, b); d.append(b); return b; }); }
  const wrong = b => { b.classList.add('off'); if (!calm()) b.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 220 }); };
  function chnum(q, T, host) {
    const n = q.n || 8, ok = q.o.indexOf(K.num(q)), [g, a] = q.goal.split(':'), st = { n, b: K.board(q.b, n), walls: new Set(K.cells(q.walls, n)), sel: -1 }; if (g === 'dist') st.stars = new Set([K.at(a.slice(2), n)]); if (g === 'swap') st.last = [K.at(a, n)];
    const B = field(host, st), L = answers(host, q.o.map(x => [String(x), 'Ответ ' + x]), (i, b) => { if (T.done()) return; if (i !== ok) { wrong(b); return T.miss('Не сходится. Посчитай ещё раз, не спеши.'); } b.classList.add('yes'); if (g === 'go') st.good = new Set(K.pick(q)); B.paint(); T.ok(); });
    return { next: () => [L[ok]], auto: true, hint: () => { if (g === 'go') { st.key = new Set(K.pick(q)); B.paint(); } else L.forEach((b, i) => { if (i !== ok && Math.abs(i - ok) > 1) b.classList.add('off'); }); } };
  }
  const STATE = ['Шах', 'Мат', 'Пат', 'Играем дальше'], STWHY = ['Короля бьют, но спастись можно. Поищи, как.', 'Короля бьют, и спасения нет. Проверь все клетки.', 'Короля не бьют, но ходить некуда никому.', 'Посмотри внимательно: ход ещё есть.'];
  function chstate(q, T, host) {
    const P = C.load(q.b), ok = K.isMate(P) ? 1 : K.isStale(P) ? 2 : C.check(P) ? 0 : 3, st = { n: 8, b: K.small(P), sel: -1 }, B = field(host, st), k = st.b.indexOf(6 * P.s), who = () => [...st.b.keys()].filter(i => st.b[i] * P.s < 0 && K.hits(st.b, 8, i).includes(k)).map(i => [i, k]);
    const L = answers(host, STATE.map(x => [x, x]), (i, b) => { if (T.done()) return; if (i !== ok) { wrong(b); return T.miss(STWHY[ok]); } b.classList.add('yes'); st.arr = who(); st.key = new Set([k]); B.paint(); T.ok(); });
    return { next: () => [L[ok]], auto: true, hint: () => { st.key = new Set([k]); st.arr = who(); B.paint(); } };
  }
  function chvote(q, T, host) {
    const P = C.load(q.b), ok = K.vote(q), st = { n: 8, b: K.small(P), sel: -1, arr: q.o.map((u, i) => [...pair(u), i + 1]) }, B = field(host, st), bad = q.goal === 'bad';
    const L = answers(host, q.o.map((u, i) => { const v = st.b[pair(u)[0]]; return [`<i class="a${i + 1}">${i + 1}</i>${Pieces.svg(v)}`, `Ход ${i + 1}: ${Pieces.name(v)}, ${u.slice(0, 2)} ${u.slice(2, 4)}`]; }), (i, b) => {
      if (T.done()) return; if (i !== ok) { wrong(b); return T.miss(bad ? 'Этот ход ничего не теряет. Ищи другой.' : q.goal === 'open' ? 'Этот ход мало помогает фигурам. Есть полезнее.' : 'Есть ход сильнее.'); }
      b.classList.add('yes'); play(st, P, C.byUci(P, q.o[i]), B); if (!bad) return T.ok(); const r = K.lineReply({ S: P, mate: false }); T.after(pause(600), () => { play(st, P, r, B); T.ok(); });
    });
    return { next: () => T.done() || L[ok].classList.contains('yes') ? [] : [L[ok]], auto: true, hint: () => { L.find((b, i) => i !== ok && !b.classList.contains('off'))?.classList.add('off'); } };
  }

  /* ── Бой с пешками ── */
  function chgame(q, T, host) {
    const n = q.n, memo = new Map(), st = { n, b: K.set(q.b, n), sel: -1 }; let busy = false; const lost = t => { busy = true; T.after(pause(800), () => { T.miss(t); again(); }); };
    const B = field(host, st, mover(st, () => B, T, { free: () => !busy, to: i => K.go(st.b, n, i), go(a, b) {
      const hit = st.b[b]; st.b = K.gGo(st.b, [a, b]); clear(st); st.last = [a, b]; B.go(a, b); Tone(hit ? 'good' : 'step'); const o = K.gOver(st.b, n, 1); if (o > 0) return T.ok(); if (o < 0) return lost('Фигур не осталось. Попробуй ещё раз.'); busy = true;
      T.after(pause(520), () => { const m = K.gReply(st.b, n, memo), ate = st.b[m[1]]; st.b = K.gGo(st.b, m); st.last = m; B.go(...m); const e = K.gOver(st.b, n, -1); if (e < 0) return lost(ate && !st.b.some(v => v > 0) ? 'Твою фигуру съели. Попробуй ещё раз.' : 'Пешка прошла! Попробуй остановить её раньше.'); busy = false; if (e > 0) T.ok(); });
    } }));
    const again = () => { st.b = K.set(q.b, n); st.last = null; busy = false; clear(st); B.paint(); }, next = () => busy ? [] : K.gGood(st.b, n, memo)[0] || [];
    return { next: () => next().map(i => B.btn[i]), again, auto: true, hint: () => { if (busy) return; if (!next().length) { again(); T.quiet('Отсюда уже не успеть. Начнём сначала, вот хороший ход.'); } show(st, () => B, next)(); } };
  }

  /* ── Один ход с целью ── */
  const NO = { castle: 'Это не рокировка. Король идёт через клетку в сторону ладьи.', ep: 'Это не взятие на проходе. Шагни пешкой за спину чёрной.', stale: 'Король сможет ходить или пешка пройдёт. Нужен пат.', guard: 'Так соперник что-нибудь выиграет. Проверь его ответ.', check: 'Шаха здесь нет.', open: 'Это не открытый шах.' };
  function chmove(q, T, host) {
    const P = C.load(q.b), ok = K.moveOk(q.b, q.goal), g = q.goal.split(':')[0], M = real(P), st = { n: 8, b: K.small(P), sel: -1, ...lastMove(q) }; let end = false;
    const B = field(host, st, mover(st, () => B, T, { free: () => !end, to: M.to, go(a, b) { const m = M.find(a, b); if (!ok.includes(m)) { B.shake(a); clear(st); B.paint(); return T.miss(NO[g]); } end = true; play(st, P, m, B); Tone('step'); T.after(pause(300), () => T.ok()); } }));
    const next = () => end ? [] : cellsOf(ok[0]); return { next: () => next().map(i => B.btn[i]), auto: true, hint: show(st, () => B, next) };
  }

  /* ── Мат и выигрыш за несколько ходов: соперник отвечает сам ── */
  function chline(q, T, host) {
    let L = K.line(q), busy = false; const st = { n: 8, b: K.small(L.S), sel: -1, ...lastMove(q) }, many = L.mate && L.all > 1, S = many ? side(host) : null, count = () => { if (S) S.bar(`До мата: <b>${num(L.n, 'ход', 'хода', 'ходов')}</b>`); };
    const why = m => { C.make(L.S, m); const r = K.isStale(L.S) ? 'Это пат, а не мат: король не под шахом, и ходить ему некуда.' : !L.mate ? 'Соперник ответит, и выигрыша не будет. Ищи сильнее.' : L.n > 1 ? 'Так соперник продержится дольше. Ищи ход точнее.' : C.check(L.S) ? 'Шах есть, но король спасётся.' : 'Король пока в безопасности.'; C.undo(L.S); return r; };
    const B = field(host, st, mover(st, () => B, T, { free: () => !busy, to: i => real(L.S).to(i), go(a, b) {
      const m = real(L.S).find(a, b); if (!K.lineFits(L, m)) { const t = why(m); B.shake(a); clear(st); B.paint(); return T.miss(t); } busy = true; play(st, L.S, m, B); Tone('step'); if (K.lineDone(L)) return T.after(pause(300), () => T.ok());
      T.after(pause(620), () => { play(st, L.S, K.lineReply(L), B); L.n = Math.max(1, L.n - 1); count(); busy = false; T.quiet(L.mate ? 'Верно. Соперник ответил, продолжай.' : 'Верно. Теперь забери выигрыш.'); });
    } }));
    if (S) host.append(S.el); count(); const again = () => { L = K.line(q); busy = false; st.b = K.small(L.S); clear(st); Object.assign(st, { last: null, arr: null }, lastMove(q)); count(); B.paint(); }, next = () => busy ? [] : cellsOf(K.lineHint(L));
    return { next: () => next().map(i => B.btn[i]), auto: true, hint: show(st, () => B, next), ...(L.all > 1 ? { again } : {}) };
  }

  /* ── Окончание до результата ── */
  const LOSE = { mate: 'Так король съест фигуру, и мата не будет.', queen: 'Так пешку не провести: чужой король успеет. Ищи другой ход.', hold: 'Так пешка пройдёт в ферзи. Ищи другой ход.' };
  function chend(q, T, host) {
    let P = C.load(q.b), n = 0, busy = false; const g = q.goal, st = { n: 8, b: K.small(P), sel: -1 }, S = side(host), count = () => S.bar(g === 'hold' ? `Продержись: <b>${num(q.max - n, 'ход', 'хода', 'ходов')}</b>` : left(q.max - n));
    const B = field(host, st, mover(st, () => B, T, { free: () => !busy, to: i => real(P).to(i), go(a, b) {
      const m = real(P).find(a, b); C.make(P, m); const e = K.endOver(P, g, m), stale = K.isStale(P), bad = e === 'lose' || !e && !K.rest(P) === (g !== 'hold'); C.undo(P); if (bad) { B.shake(a); clear(st); B.paint(); return T.miss(stale ? 'Это пат, ничья. Оставь королю клетку для хода.' : LOSE[g]); }
      play(st, P, m, B); Tone('step'); n++; count(); busy = true; if (e) return T.after(pause(300), () => T.ok());
      T.after(pause(520), () => { const r = K.endReply(P, g); play(st, P, r, B); const x = K.endOver(P, g, r); if (x === 'win' || n >= q.max && g === 'hold') return T.ok(); if (n >= q.max) return T.after(pause(500), () => { T.miss('Ходы кончились. Попробуй быстрее: каждый ход должен теснить короля.'); again(); }); busy = false; });
    } }));
    host.append(S.el); count(); T.after(400, () => K.rest(P)); const again = () => { P = C.load(q.b); n = 0; busy = false; st.b = K.small(P); st.last = null; clear(st); count(); B.paint(); }, next = () => busy ? [] : cellsOf(K.endOk(P, g)[0]);
    return { next: () => next().map(i => B.btn[i]), again, auto: true, hint: show(st, () => B, next) };
  }
  return { chsay, chrun, chsolo, chput, chpick, chnum, chstate, chvote, chgame, chmove, chline, chend };
})());

/* ── Наклейки и вещицы Кнопика для шахматных курсов ── */
(() => {
  const I = Art.INK, s = (w = 3) => `stroke="${I}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`, N = `fill="none" ${s()}`, h = 'stroke="#3b4252" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
  Art.add({
    chesshorseshoe: ['подкова', `<path d="M18 30Q14 88 50 90T82 30L64 24Q72 68 50 69T36 24z" fill="#9fb0c6" ${s()}/><path d="M15 31 35 22l2 12-19 7zM85 31 65 22l-2 12 19 7z" fill="#7c8ea8" ${s()}/><g fill="${I}"><circle cx="28" cy="52" r="3"/><circle cx="33" cy="68" r="3"/><circle cx="50" cy="79" r="3"/><circle cx="67" cy="68" r="3"/><circle cx="72" cy="52" r="3"/></g><path d="M50 8l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#f2c94f" ${s(2.4)}/>`],
    chesslantern: ['фонарик', `<path d="M36 24q0-16 14-16t14 16" ${N} stroke-width="4"/><path d="M28 34 36 22h28l8 12z" fill="#c2703d" ${s()}/><path d="M31 34h38l5 44H26z" fill="#ffe9a8" ${s()}/><path d="M50 46q14 14 6 25-6 6-12 0-8-11 6-25z" fill="#f0913f" ${s(2.4)}/><path d="M50 58q6 7 2 12h-4q-4-5 2-12z" fill="#ffe07a"/><path d="M41 34l-4 44M59 34l4 44" ${N} stroke-width="2.400"/><path d="M20 78h60l-5 12H25z" fill="#c2703d" ${s()}/>`],
    chesstower: ['башня', `<path d="M26 44h48l6 44H20z" fill="#d9c3a0" ${s()}/><path d="M18 16h14v9h11v-9h14v9h11v-9h14v20l-8 10H26l-8-10z" fill="#e8d6b6" ${s()}/><path d="M42 88V70q0-10 8-10t8 10v18z" fill="#8a5a3a" ${s()}/><path d="M30 56h9M62 54h9M28 68h8M65 68h9M27 79h8" ${N} stroke-width="2.200"/><path d="M50 16V2l16 5-16 5" fill="#e0635f" ${s(2.4)}/>`],
    chessfork: ['вилка', `<path d="M30 8v24q0 15 13 18v34q0 8 7 8t7-8V50q13-3 13-18V8q0-4-4-4t-4 4v22h-8V8q0-4-4-4t-4 4v22h-8V8q0-4-4-4t-4 4z" fill="#b9c6d8" ${s()}/><path d="M50 56v26" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" opacity=".8"/>`],
    chessmagnet: ['магнит', `<path d="M14 14h22v38q0 14 14 14t14-14V14h22v38q0 38-36 38T14 52z" fill="#e0635f" ${s()}/><path d="M14 14h22v16H14zM64 14h22v16H64z" fill="#eef1f6" ${s()}/><path d="M25 48q1 26 20 30" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/><path d="M50 20v8M50 36v6M44 28l-3-5M56 28l3-5" fill="none" stroke="#e9a92e" stroke-width="4" stroke-linecap="round"/>`],
    chessshield: ['щит', `<path d="M50 8q16 11 34 11 3 50-34 73Q13 69 16 19 34 19 50 8z" fill="#5b7fd1" ${s()}/><path d="M50 8q16 11 34 11 2 17-3 31H50z" fill="#8eb0ee"/><path d="M50 50V92Q24 76 18 50z" fill="#8eb0ee"/><path d="M50 8v84M18 50h64" ${N} stroke-width="2.400"/><path d="M50 8q16 11 34 11 3 50-34 73Q13 69 16 19 34 19 50 8z" ${N}/><circle cx="50" cy="50" r="12" fill="#f2c94f" ${s()}/>`],
    chesscup: ['кубок', `<path d="M28 20Q8 18 12 36q4 14 22 14M72 20q20-2 16 16-4 14-22 14" ${N} stroke-width="6"/><path d="M26 10h48v22q0 28-24 30-24-2-24-30z" fill="#f2c94f" ${s()}/><path d="M35 18v14q0 12 7 18" fill="none" stroke="#fff6cf" stroke-width="5" stroke-linecap="round"/><path d="M45 62h10v12H45z" fill="#e0a92e" ${s()}/><path d="M28 74h44l5 16H23z" fill="#8a5a3a" ${s()}/><path d="M52 20l3.500 7 7.500 1-5.500 5 1.500 8-7-4-7 4 1.500-8-5.500-5 7.500-1z" fill="#fff6cf" ${s(2)}/>`],
    chessclock: ['шахматные часы', `<path d="M10 34h80v48H10z" fill="#a8744b" ${s()}/><path d="M6 82h88v8H6z" fill="#7d5234" ${s()}/><path d="M24 22h14v12H24zM62 27h14v7H62z" fill="#e0635f" ${s()}/><circle cx="31" cy="58" r="17" fill="#fffdf4" ${s()}/><circle cx="69" cy="58" r="17" fill="#fffdf4" ${s()}/><path d="M31 47v11l8 4M69 47v11l-7-6" ${N}/><path d="M31 44v1M31 71v1M69 44v1M69 71v1" ${N}/>`],
    chessscroll: ['свиток', `<path d="M24 16h56v62q0 10-10 10H28z" fill="#fbeed0" ${s()}/><path d="M24 16q-12 0-12 9t12 7h4V20q0-4-4-4z" fill="#e5c98f" ${s()}/><path d="M28 88q-9 0-9-8t9-6h42q-4 14 4 14z" fill="#e5c98f" ${s()}/><path d="M38 32h32M38 43h32M38 54h18" ${N} stroke-width="2.800"/><path d="M62 72q-3-8 2-14l-5-3q8-9 15 0 5 8 1 17z" fill="${I}"/>`]
  }, {
    chplay: `<path d="M34 21Q24 8 12 14q8 2 10 10zM66 21Q76 8 88 14q-8 2-10 10z" fill="#e0635f" ${h}/><path d="M34 21Q40 2 50 1t16 20z" fill="#f2c94f" ${h}/><circle cx="12" cy="14" r="4" fill="#4f8fdc" ${h}/><circle cx="88" cy="14" r="4" fill="#4f8fdc" ${h}/><circle cx="50" cy="2" r="4" fill="#4fa873" ${h}/>`,
    chtac: `<path d="M34 19Q34 3 50 3t16 16z" fill="#8a6a3f" ${h}/><path d="M22 21q28-9 56 0-28 6-56 0z" fill="#a98450" ${h}/><path d="M35 15q15-5 30 0" fill="none" stroke="#e0635f" stroke-width="4"/>`,
    chpro: `<path d="M50 20Q32 22 28 4q5 1 8 5M50 20q18 2 22-16-5 1-8 5" fill="none" stroke="#3f8f5b" stroke-width="3.400" stroke-linecap="round"/><g fill="#6cb56f" stroke="#3b4252" stroke-width="1.800"><ellipse cx="29" cy="9" rx="6" ry="3.600" transform="rotate(70 29 9)"/><ellipse cx="34" cy="16" rx="6" ry="3.600" transform="rotate(40 34 16)"/><ellipse cx="43" cy="20" rx="6" ry="3.400" transform="rotate(12 43 20)"/><ellipse cx="71" cy="9" rx="6" ry="3.600" transform="rotate(-70 71 9)"/><ellipse cx="66" cy="16" rx="6" ry="3.600" transform="rotate(-40 66 16)"/><ellipse cx="57" cy="20" rx="6" ry="3.400" transform="rotate(-12 57 20)"/></g><circle cx="50" cy="19" r="4" fill="#f2c94f" ${h}/>`
  });
})();
