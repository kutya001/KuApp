'use strict';
/* Виды шагов. Каждый получает шаг q и помощников T: T.ok() — сделано, T.miss(текст) — мягкая подсказка, T.tip(текст) — сказать, T.after(мс, что) — потом, если шаг ещё открыт.
 * Возвращает { hint() — показать подсказку на поле, again() — начать шаг сначала }. */
const Steps = (() => {
  const div = (host, cls) => { const d = document.createElement('div'); d.className = cls; host.append(d); return d; }, shuffle = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const to8 = m => (m >> 4) * 8 + (m & 7), at88 = i => (i >> 3) * 16 + (i & 7);
  /** Ряд больших кнопок с картинками. */
  function choices(host, list, tap, cls = '') { const d = div(host, 'opts ' + cls); d.style.setProperty('--n', list.length); return list.map((q, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'opt'; b.innerHTML = Art.pic(q); b.setAttribute('aria-label', Art.word(q)); b.dataset.q = q; b.onclick = () => tap(q, b, i); d.append(b); return b; }); }

  function say(q, T, host) {
    const b = q.b; if (b.g === 'ttt') tttBoard(host, b); else if (b.g === 'men') menBoard(host, { b: Kid.men(b.b) }); else if (b.g === 'sud') sudBoard(host, b); else if (b.g === 'chess') { const P = Chess.load(b.b); chessBoard(host, { at: i => P.b[at88(i)] }); } else huntBoard(host, { H: Kid.hunt({ p: b.piece, at: b.at, walls: b.walls }), key: new Set(Kid.cells(b.key, 5)) });
    T.ok(true); return {};
  }
  function ttt(q, T, host) {
    const st = { b: q.b, key: [] }, ok = Kid.tttOk(q.b, 'X', q.goal); let done = false;
    const B = tttBoard(host, st, i => { if (done || st.b[i] !== '.') return; if (!ok.includes(i)) { B.shake(i); return T.miss(q.goal === 'fork' ? 'Здесь получится меньше двух угроз. Поищи ещё.' : q.goal === 'block' ? 'Так нолики победят. Закрой их ряд!' : 'Почти! Здесь ряда из трёх не будет.'); } done = true; st.b = Kid.put(st.b, i, 'X'); st.key = q.goal === 'win' ? Kid.line(st.b) : q.goal === 'fork' ? Kid.wins(st.b, 'X') : [i]; B.paint(); T.ok(); });
    return { hint: () => { st.key = ok.slice(0, 1); B.paint(); } };
  }
  function hunt(q, T, host) {
    const look = {}, n = q.n || 5; (q.foes || '').split(' ').filter(Boolean).forEach(f => { look[Kid.cell(f, n)] = f[2].toUpperCase(); }); const make = () => Kid.hunt({ ...q, p: q.piece, foes: (q.foes || '').replace(/([a-h]\d)[a-z]/g, '$1') }), st = { H: make(), look };
    const aim = () => { st.dots = new Set(Kid.reach(st.H.p, st.H.at, n, st.H.walls, st.H.foes)); }; aim();
    const B = huntBoard(host, st, i => {
      const H = st.H; if (!st.dots.size || i === H.at || T.done()) return; if (!st.dots.has(i)) { B.shake(i); return T.miss(H.walls.has(i) ? 'Там куст. Туда нельзя.' : `Так ${Pieces.NAMES[{ P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6 }[H.p]]} не ходит. Смотри на точки.`, true); }
      const from = H.at; H.at = i; const got = H.stars.delete(i) || H.foes.delete(i); st.key = null; aim(); B.paint(); B.move(from, i); Tone(got ? 'good' : 'step'); if (!H.stars.size && !H.foes.size) { st.dots = new Set(); T.after(250, () => { B.paint(); T.ok(); }); } else if (!Kid.huntPath(H)) T.after(400, () => { T.miss('Отсюда до цели уже не дойти. Попробуем ещё раз!'); again(); });
    });
    const again = () => { st.H = make(); st.key = null; aim(); B.paint(); };
    return { hint: () => { const way = Kid.huntPath(st.H); if (way?.length) { st.key = new Set([way[0]]); B.paint(); } }, again };
  }
  function chess(q, T, host) {
    const P = Chess.load(q.b), ok = Kid.chessOk(q.b, q.goal), st = { at: i => P.b[at88(i)], sel: -1, dots: null, key: null }; let done = false;
    const NO = { free: 'Эту фигуру съедят в ответ, или на клетке никого нет. Поищи другой ход.', check: 'Король пока в безопасности. Нападай на него!', save: 'Короля всё ещё бьют. Попробуй иначе.', mate: 'Король сумеет спастись. Ищи ход сильнее!', queen: 'Веди пешку вперёд, до самого края.' };
    const B = chessBoard(host, st, i => {
      if (done) return; const v = st.at(i); if (v > 0 && !(st.dots?.has(i))) { st.sel = i; st.dots = new Set(Chess.pseudo(P).filter(m => Chess.from(m) === at88(i)).map(m => to8(Chess.to(m)))); st.key = null; Tone('tap'); return B.paint(); }
      if (st.sel < 0) return T.tip('Сначала нажми на белую фигуру.'); if (!st.dots.has(i)) { B.shake(i); return T.tip('Смотри на точки: туда можно пойти.'); }
      const m = ok.find(x => Chess.from(x) === at88(st.sel) && Chess.to(x) === at88(i)); if (!m) { B.shake(st.sel); return T.miss(NO[q.goal]); }
      const from = st.sel; done = true; Chess.make(P, m); st.sel = -1; st.dots = null; st.last = [from, i]; B.paint(); B.move(from, i); T.ok();
    });
    return { hint: () => { const m = ok[0]; st.key = new Set([to8(Chess.from(m)), to8(Chess.to(m))]); B.paint(); } };
  }
  /** Ход шашкой на настоящей доске: серию взятий ведём по одному прыжку. on(m) — ход целиком. Подходит и шагам, и партии. */
  function menInput(st, get, on, T) {
    let pfx = []; const fits = () => get().filter(m => m.f === st.sel && pfx.every((x, k) => m.p[k] === x)), aim = () => { st.dots = st.sel < 0 ? null : new Set(fits().map(m => m.p[pfx.length])); };
    return {
      tap(i, B) {
        if (!pfx.length && st.b[i] > 0) { if (!get().some(m => m.f === i)) { B.shake(menKey(i)); return T.tip(get()[0]?.c.length ? 'Сейчас нужно есть! Найди шашку, которая может прыгнуть.' : 'Этой шашке пока некуда идти.'); } st.sel = i; st.key = null; aim(); Tone('tap'); return B.paint(); }
        if (st.sel < 0) return T.tip('Сначала нажми на белую шашку.'); let l = fits().filter(m => m.p[pfx.length] === i); if (!l.length) l = fits().filter(m => m.t === i).slice(0, 1); if (!l.length) { B.shake(menKey(i)); return T.tip('Смотри на точки: туда можно пойти.'); }
        const last = l.find(m => m.p.length === pfx.length + 1) || (l[0].p[pfx.length] !== i ? l[0] : null); if (last) { pfx = []; st.sel = -1; st.dots = null; st.gone = null; return on(last); }
        const from = pfx.length ? pfx[pfx.length - 1] : st.sel; pfx.push(i); st.gone = new Set(l[0].c.slice(0, pfx.length)); const v = st.b[from]; st.b[from] = 0; st.b[i] = v; aim(); B.paint(); B.move(menKey(from), menKey(i)); Tone('step');
      },
      /** Забыть начатую серию: доску после этого рисуют заново. */
      base() { pfx = []; st.gone = null; }
    };
  }
  function men(q, T, host) {
    const [g, to] = q.goal.split(':'), far = g === 'far', start = Kid.men(q.b), st = { b: start, sel: -1, star: new Set((q.star || []).map(x => Checkers.at(8 - +x[1], x.charCodeAt(0) - 97))) }; let real = Int8Array.from(start), done = false;
    const legal = () => Checkers.distinct(Checkers.moves(real, 1)), NO = { take: +to > 1 ? 'Можно съесть больше. Попробуй другую дорогу!' : 'Кого-то можно съесть. Поищи!', safe: 'Ой, здесь тебя съедят. Вернёмся и подумаем ещё.', to: 'Звёздочка в другой стороне.', king: 'Иди к последнему ряду.' };
    const all = () => Checkers.moves(real, 1), I = menInput(st, all, m => {
      const good = far ? true : Kid.menOk(Int8Array.from(real), q.goal).some(x => Checkers.code(x) === Checkers.code(m)); if (!good) { st.b = Int8Array.from(real); B.paint(); return T.miss(NO[g]); }
      const f = m.p.length > 1 ? m.p[m.p.length - 2] : m.f; Checkers.make(real, m); st.b = Int8Array.from(real); st.last = [m.f, m.t]; B.paint(); B.move(menKey(f), menKey(m.t)); Tone(m.c.length ? 'good' : 'step');
      if (far && Checkers.name(m.t) !== to) { if (!way()) T.after(400, () => { T.miss('Мимо звёздочки! Начнём сначала.'); again(); }); return; } done = true; T.ok();
    }, T);
    /** Первый ход к звёздочке для шага в несколько ходов. */
    function way(b = real, d = 4) { for (const m of Checkers.moves(b, 1)) { if (Checkers.name(m.t) === to) return m; if (d > 1) { const c = Int8Array.from(b); Checkers.make(c, m); if (way(c, d - 1)) return m; } } return null; }
    const B = menBoard(host, st, i => { if (!done) I.tap(i, B); });
    function again() { real = Int8Array.from(start); st.b = Int8Array.from(start); st.sel = -1; st.dots = st.key = st.gone = null; st.last = null; done = false; I.base(); B.paint(); }
    return { hint: () => { I.base(); st.b = Int8Array.from(real); st.sel = -1; st.dots = null; const m = far ? way() : Kid.menOk(Int8Array.from(real), q.goal)[0]; if (m) { st.key = new Set([m.f, ...m.p]); B.paint(); } }, again };
  }
  function sud(q, T, host) {
    const st = { b: q.b, set: q.set, sel: Kid.sudokuEasy(q.b), key: null }, full = Kid.sudoku(q.b)[0], B = sudBoard(host, st, i => { if (T.done()) return; if (st.b[i] !== '0') return T.tip('Здесь уже есть картинка. Выбери пустую клетку.'); st.sel = i; st.key = st.bad = null; Tone('tap'); B.paint(); }), pad = div(host, 'pad');
    [1, 2, 3, 4].forEach(v => { const b = document.createElement('button'); b.type = 'button'; b.className = 'opt'; b.innerHTML = symbol(q.set, v); b.dataset.v = v; b.setAttribute('aria-label', SETS[q.set] ? Art.word(SETS[q.set][v - 1]) : 'цифра ' + v); pad.append(b); b.onclick = () => {
      if (T.done()) return; if (st.sel < 0 || st.b[st.sel] !== '0') return T.tip('Сначала нажми на пустую клетку.'); if (+full[st.sel] !== v) { st.bad = Kid.clash(st.b, st.sel, v); B.paint(); B.shake(st.sel); return T.miss(st.bad.length ? 'Такая уже есть рядом. Смотри, где она светится.' : 'Пока не подходит. Проверь ряд, столбик и квадрат.'); }
      st.b = Kid.put(st.b, st.sel, String(v)); st.bad = st.key = null; if (!st.b.includes('0')) { st.sel = -1; B.paint(); return T.ok(); } st.sel = -1; Tone('good'); B.paint(); }; });
    return { hint: () => { st.sel = Kid.sudokuEasy(st.b); st.key = new Set([st.sel]); st.bad = null; B.paint(); const b = pad.children[+full[st.sel] - 1]; if (T.hints() > 1) b.classList.add('glow'); T.after(2500, () => b.classList.remove('glow')); }, again: () => { st.b = q.b; st.bad = st.key = null; st.sel = Kid.sudokuEasy(q.b); B.paint(); } };
  }
  function next(q, T, host) {
    const ok = Kid.nextOf(q.q, q.rule), row = div(host, 'line'); row.style.setProperty('--n', q.q.length); row.innerHTML = q.q.map(x => x === '?' ? '<i class="ask">?</i>' : `<i>${Art.pic(x)}</i>`).join('');
    const bs = choices(host, shuffle(q.o), (x, b) => { if (T.done()) return; if (x !== ok) { b.classList.add('off'); return T.miss('Почти! ' + q.h); } const a = row.querySelector('.ask'); a.className = 'got'; a.innerHTML = Art.pic(ok); b.classList.add('yes'); T.ok(); });
    return { hint: () => bs.find(b => b.dataset.q !== ok && !b.classList.contains('off'))?.classList.add('off') };
  }
  function odd(q, T, host) {
    const ok = Kid.oddBy(q.q, q.by), bs = choices(host, q.q, (x, b, i) => { if (T.done()) return; if (i !== ok) { b.classList.add('off'); return T.miss('Эта картинка похожа на другие. ' + q.h); } b.classList.add('yes'); T.ok(); }, 'two');
    return { hint: () => bs.find((b, i) => i !== ok && !b.classList.contains('off'))?.classList.add('off') };
  }
  function pairs(q, T, host) {
    let deck, open, busy, bs; const box = div(host, 'cards2');
    function again() {
      deck = shuffle([...q.q, ...q.q]); open = []; busy = false; box.style.setProperty('--n', deck.length === 6 ? 3 : 4 - (deck.length < 5) * 2); box.style.setProperty('--r', Math.ceil(deck.length / (deck.length === 6 ? 3 : deck.length < 5 ? 2 : 4))); box.innerHTML = deck.map((_, i) => `<button type="button" class="card" data-i="${i}" aria-label="Карточка ${i + 1}"><span class="bk">?</span><span class="fr"></span></button>`).join(''); bs = [...box.children];
      bs.forEach((b, i) => { b.onclick = () => {
        if (busy || b.classList.contains('up') || T.done()) return; b.querySelector('.fr').innerHTML = Art.pic(deck[i]); b.classList.add('up'); b.setAttribute('aria-label', Art.word(deck[i])); open.push(i); Tone('tap'); if (open.length < 2) return; const [x, y] = open; open = [];
        if (deck[x] === deck[y]) { bs[x].classList.add('yes'); bs[y].classList.add('yes'); Tone('good'); if (bs.every(c => c.classList.contains('yes'))) T.ok(); return; }
        busy = true; T.after([1300, 1000, 800, 700][S.age], () => { for (const k of [x, y]) { bs[k].classList.remove('up'); bs[k].setAttribute('aria-label', 'Карточка ' + (k + 1)); } busy = false; }); }; });
    }
    again(); return { hint: () => { if (busy) return; const l = bs.filter(b => !b.classList.contains('yes') && !b.classList.contains('up')); busy = true; l.forEach(b => { b.querySelector('.fr').innerHTML = Art.pic(deck[b.dataset.i]); b.classList.add('up'); }); T.after(1600, () => { l.forEach(b => b.classList.remove('up')); busy = false; }); }, again };
  }
  /** Показать картинки, а потом спросить. Время показа зависит от возраста. */
  const look = () => [1700, 1300, 1000, 800][S.age];
  function order(q, T, host) {
    const show = div(host, 'line'), box = div(host, 'under'); let n = 0, on = false, run = 0; show.style.setProperty('--n', q.q.length);
    const cells = () => { show.innerHTML = q.q.map((x, i) => i < n ? `<i class="got">${Art.pic(x)}</i>` : '<i class="ask">?</i>').join(''); };
    function play() { const id = ++run; on = false; n = 0; cells(); box.classList.add('wait'); q.q.forEach((x, i) => { T.after(400 + i * look(), () => { if (id !== run) return; cells(); const c = show.children[i]; c.className = 'now'; c.innerHTML = Art.pic(x); Tone('tap'); }); }); T.after(400 + q.q.length * look(), () => { if (id !== run) return; cells(); on = true; box.classList.remove('wait'); T.tip('Теперь ты! Нажимай картинки по порядку.'); }); }
    choices(box, q.o, x => { if (!on || T.done()) return; if (x !== q.q[n]) { T.miss('Не совсем. Давай посмотрим ещё раз!'); on = false; return T.after(1500, play); } n++; cells(); Tone('good'); if (n === q.q.length) { on = false; T.ok(); } }); cells(); box.classList.add('wait'); T.after(900, play);
    return { hint: play, again: play };
  }
  function gone(q, T, host) {
    const show = div(host, 'line big'), box = div(host, 'under'); show.style.setProperty('--n', q.q.length); let on = false, run = 0; const cells = f => { show.innerHTML = q.q.map(x => f && x === q.miss ? '<i class="ask">?</i>' : `<i>${Art.pic(x)}</i>`).join(''); };
    function play() { const id = ++run; on = false; cells(false); box.classList.add('wait'); T.after(look() * (q.q.length + 1), () => { if (id !== run) return; cells(true); on = true; box.classList.remove('wait'); T.tip('Одна спряталась! Какая?'); }); }
    choices(box, shuffle(q.o), (x, b) => { if (!on || T.done()) return; if (x !== q.miss) { b.classList.add('off'); return T.miss('Не эта. ' + q.h); } on = false; cells(false); b.classList.add('yes'); T.ok(); }); play(); return { hint: play, again: play };
  }
  function road(q, T, host) {
    const R = Kid.road(q.map), st = { at: R.at, got: new Set(), trail: new Set() }; let prog = [], busy = false, now = -1;
    const B = makeBoard(host, { w: R.w, h: R.h, kind: 'road', label: 'Дорожка', cell: i => ({ h: i === st.at ? Art.hero('ok') : R.walls.has(i) ? Art.bush : i === R.end ? Art.pic('house') : R.stars.includes(i) && !st.got.has(i) ? starPic() : '', k: ((i % R.w + Math.floor(i / R.w)) % 2 ? 'g1' : 'g2') + (st.trail.has(i) ? ' trail' : '') + (i === R.end ? ' home' : '') }) });
    const desk = div(host, 'desk'), slots = div(desk, 'slots'), keys = div(desk, 'keys'), DEG = { u: 0, r: 90, d: 180, l: 270 }, WORD = { u: 'вверх', r: 'вправо', d: 'вниз', l: 'влево' }, arrow = d => `<svg viewBox="0 0 24 24" class="ic" style="rotate:${DEG[d]}deg" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`;
    function paint() {
      slots.style.setProperty('--n', Math.max(4, Math.min(q.max, 7))); slots.innerHTML = Array.from({ length: q.max }, (_, i) => prog[i] ? `<button type="button" class="slot full${now === i ? ' now' : ''}" data-s="${i}" aria-label="${WORD[prog[i][0]]}, шагов: ${prog[i][1]}">${arrow(prog[i][0])}${q.many ? `<b>${prog[i][1]}</b>` : ''}</button>` : '<span class="slot"></span>').join('') + (q.rep > 1 ? `<span class="rep">повторить ${q.rep} раза</span>` : '');
      slots.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => { if (busy || T.done()) return; const i = +b.dataset.s; if (q.many) prog[i][1] = prog[i][1] % 4 + 1; else prog.splice(i, 1); Tone('tap'); home(); }; });
    }
    const home = () => { st.at = R.at; st.got = new Set(); st.trail = new Set(); now = -1; B.paint(); paint(); };
    for (const d of 'lurd') { const b = document.createElement('button'); b.type = 'button'; b.className = 'ku-btn key'; b.dataset.d = d; b.innerHTML = arrow(d); b.setAttribute('aria-label', 'Шаг ' + WORD[d]); b.onclick = () => { if (busy || T.done()) return; if (prog.length >= q.max) return T.tip(q.many ? 'Карточки кончились. Нажми на карточку, чтобы прибавить шаги.' : 'Карточки кончились. Нажми на карточку, чтобы убрать её.'); prog.push([d, 1]); Tone('tap'); home(); }; keys.append(b); }
    const act = (cls, html, name, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ku-btn key ' + cls; b.innerHTML = html; b.setAttribute('aria-label', name); b.onclick = f; keys.append(b); };
    act('rub', Art.icon('del'), 'Убрать последнюю', () => { if (busy || T.done()) return; prog.pop(); home(); }); act('go', Art.icon('go') + '<span>Пуск</span>', 'Пуск', start);
    function start() {
      if (busy || T.done()) return; if (!prog.length) return T.tip('Сначала положи стрелки.'); home(); busy = true; const r = Kid.run(R, prog, q.rep || 1), ms = calm() ? 60 : 330;
      r.way.forEach(([i, n], k) => T.after(ms * (k + 1), () => { const from = st.at; st.trail.add(from); st.at = i; if (R.stars.includes(i) && !st.got.has(i)) { st.got.add(i); Tone('good'); } else Tone('step'); now = n; B.paint(); B.move(from, i, ms); paint(); }));
      T.after(ms * (r.way.length + 1) + 60, () => { busy = false; if (r.ok) return T.ok(); if (r.bump >= 0) { now = r.bump; paint(); B.shake(st.at); } T.miss(r.bump >= 0 ? 'Ой, дальше дороги нет! Проверь отмеченную карточку.' : r.got.size < R.stars.length ? 'Звёздочка осталась на дорожке. Добавь шаги!' : 'Я ещё не дома. Поправь программу и попробуй снова.'); });
    }
    paint(); return { hint: () => { if (busy) return; const s = Kid.solve(q), k = T.hints(); prog = s.slice(0, Math.min(s.length, k)).map(c => c.slice()); home(); T.tip(q.h + (k > 1 ? '' : ' Первую карточку я положил.')); }, again: () => { if (busy) return; prog = []; home(); } };
  }
  return { say, ttt, hunt, chess, men, sud, next, odd, pairs, order, gone, road, menInput, to8, at88, kit: { div, shuffle, choices, look } };
})();
