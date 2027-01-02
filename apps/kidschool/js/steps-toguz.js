'use strict';
/* Тогуз коргоол: доска с лунками и казанами, раскладка «рукой», виды шагов tgfind, tglast, tgmove, tgcount, tgplan, tgduo и партия с Кнопиком.
 * Что верно, решает logic-toguz.js. Свои лунки — снизу слева направо, соперника — сверху справа налево: коргоолы идут по кругу против часовой стрелки. */
const TgBoard = (() => {
  const word = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'коргоол' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'коргоола' : 'коргоолов'), TINT = ['ta', 'tb', 'tc', 'ta', 'td'];
  /** c коргоолов в поле w×h: ряды по cols штук, последний ряд по середине. */
  function heap(c, w, h, max, cls = '') {
    let cols = 1, best = 0; for (let k = 1; k <= Math.max(1, c); k++) { const r = Math.min(w / k, h / Math.ceil(c / k), max * 2); if (r > best + .01) { best = r; cols = k; } } if (c > 2 && c < 5 && w / 2 >= best && h / 2 >= best) cols = 2; const rows = Math.ceil(c / cols), d = best; let s = '';
    for (let i = 0; i < c; i++) { const r = Math.floor(i / cols), m = r === rows - 1 ? c - r * cols : cols; const x = w / 2 + (i % cols - (m - 1) / 2) * d, y = h / 2 + (r - (rows - 1) / 2) * d; s += `<circle class="${TINT[i % 5]}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(d * .44).toFixed(1)}"/>` + (d > 7 ? `<circle class="hi" cx="${(x - d * .13).toFixed(1)}" cy="${(y - d * .15).toFixed(1)}" r="${(d * .13).toFixed(1)}"/>` : ''); }
    return `<svg viewBox="0 0 ${w} ${h}" class="${cls}" aria-hidden="true">${s}</svg>`;
  }
  /** st: { a — позиция, star — лунка со звёздочкой, key — что светится (номера, 'k0', 'k1'), from — отмеченная, last, tap(номер | 'k0' | 'k1') }. */
  function make(host, st, tap, names = ['Твой казан', 'Казан соперника']) {
    const n = Toguz.size(st.a), el = document.createElement('div'), B = {}, narrow = n > 6; el.className = 'grid tgb' + (narrow ? ' nar' : ''); el.style.setProperty('--w', n); el.style.setProperty('--h', 4); el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Доска тогуз коргоола');
    const add = (i, cls, html) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.className = cls; b.innerHTML = html; b.onclick = () => tap(i); el.append(b); B[i] = b; }, pit = i => add(i, 'c', i < n ? '<span class="pit"></span><b></b>' : '<b></b><span class="pit"></span>'), kaz = s => add('k' + s, 'kz', `<small>${names[s]}</small><span class="heap"></span><b></b>`);
    for (let i = 2 * n - 1; i >= n; i--) pit(i); kaz(1); kaz(0); for (let i = 0; i < n; i++) pit(i); const hand = document.createElement('div'); hand.className = 'hand'; hand.hidden = true; el.append(hand); host.append(el);
    const put = (e, h) => { if (e._h !== h) { e.innerHTML = h; e._h = h; } };
    function paint() {
      const a = st.a; for (let i = 0; i < 2 * n; i++) {
        const b = B[i], own = Toguz.tuz(a, 0) === i ? 0 : Toguz.tuz(a, 1) === i ? 1 : -1, c = a[i]; b.className = 'c' + (own >= 0 ? ' tuz' + (own ? ' his' : '') : '') + (st.key?.has(i) ? ' key' : '') + (st.from === i ? ' from' : '') + (st.sel === i ? ' sel' : '') + (st.last?.includes(i) ? ' last' : '') + (st.got === i ? ' got' : '');
        put(b.querySelector('.pit'), (own >= 0 ? '<svg viewBox="0 0 40 30" class="horn" aria-hidden="true"><path d="M20 27C20 12 15 4 8 6 1 8 3 19 9 17c4-1 3-6 0-5M20 27C20 12 25 4 32 6c7 2 5 13-1 11-4-1-3-6 0-5"/></svg>' : heap(c, narrow ? 44 : 64, narrow ? 100 : 76, 10)) + (st.star === i ? `<span class="tstar">${starPic()}</span>` : '')); put(b.querySelector('b'), own >= 0 ? 'туз' : String(c));
        b.setAttribute('aria-label', `${i < n ? 'твоя' : 'чужая'} лунка ${i % n + 1}: ${own >= 0 ? own ? 'туз соперника' : 'твой туз' : word(c)}${st.star === i ? ', звёздочка' : ''}${st.from === i ? ', отмечена' : ''}`);
      }
      for (const s of [0, 1]) { const b = B['k' + s], c = Toguz.kaz(a, s); b.className = 'kz' + (st.key?.has('k' + s) ? ' key' : '') + (st.turn === s ? ' on' : ''); put(b.querySelector('.heap'), heap(c, narrow ? 200 : 130, 26, 6)); put(b.querySelector('b'), String(c)); b.setAttribute('aria-label', `${names[s]}: ${word(c)}`); }
    }
    const shake = i => { if (!calm() && B[i]) B[i].animate([{ transform: 'none' }, { transform: 'translateX(-5%)' }, { transform: 'translateX(5%)' }, { transform: 'none' }], { duration: 240 }); };
    /** Ход на доске: рука идёт над лунками и кладёт по одному; потом взятие. then(что получилось) — когда всё легло. */
    function run(m, T, then) {
      const L = Toguz.look(st.a, m), s = Toguz.turn(st.a), end = () => { hand.hidden = true; st.a = L.b; st.got = -1; st.last = [L.from, L.last]; paint(); then(L); }; st.key = null; st.from = st.sel = -1; st.star = undefined; st.last = null; if (calm()) return end();
      const D = Toguz.copy(st.a), ms = Math.max(110, Math.min(S.age ? 300 : 430, 3200 / L.way.length)), at = i => { const p = B[i].querySelector('.pit'), q = B[i]; hand.style.transform = `translate(${q.offsetLeft + p.offsetLeft + p.offsetWidth / 2}px,${q.offsetTop + p.offsetTop + p.offsetHeight / 2}px) translate(-50%,-62%)`; };
      D[L.from] = 0; st.a = D; paint(); hand.style.transitionDuration = '0ms'; hand.innerHTML = heap(Math.min(L.way.length, 9), 60, 60, 11) + `<b>${L.way.length}</b>`; hand.hidden = false; at(L.from); void hand.offsetWidth; hand.style.transitionDuration = ms * .7 + 'ms';
      L.way.forEach((i, k) => { T.after(ms * (k + .25), () => at(i)); T.after(ms * (k + 1), () => { const t = i === Toguz.tuz(D, 0) ? 0 : i === Toguz.tuz(D, 1) ? 1 : -1, left = L.way.length - k - 1; if (t >= 0) D[2 * n + t]++; else D[i]++; hand.hidden = !left; if (left) hand.innerHTML = heap(Math.min(left, 9), 60, 60, 11) + `<b>${left}</b>`; Tone('step'); paint(); if (!left) { if (L.take) { st.got = L.last; paint(); Tone('good'); } T.after(L.take ? 620 : 200, end); } }); });
    }
    paint(); return { el, paint, shake, run, n };
  }
  return { make, word, heap };
})();

Object.assign(Steps, (() => {
  const { div } = Steps.kit, word = TgBoard.word, set = (...l) => new Set(l);
  /** Покажи место на доске: want — 'k0' (свой казан), 'm3' — своя лунка, 'f1' — чужая. */
  function tgfind(q, T, host) {
    const a = TgKid.pos(q), n = Toguz.size(a), to = q.want[0] === 'k' ? q.want : (q.want[0] === 'f' ? n : 0) + +q.want[1] - 1, st = { a }, B = TgBoard.make(host, st, i => { if (T.done()) return; if (i !== to) { B.shake(i); return T.miss(q.no); } st.key = set(to); B.paint(); T.ok(); }); return { hint: () => { st.key = set(to); B.paint(); } };
  }
  /** Куда упадёт последний коргоол из отмеченной лунки from. */
  function tglast(q, T, host) {
    let busy = false; const a = TgKid.pos(q), m = q.from - 1, to = Toguz.look(a, m).last, st = { a, from: m }, B = TgBoard.make(host, st, i => {
      if (busy || T.done() || String(i)[0] === 'k') return; if (i !== to) { B.shake(i); return T.miss(a[m] === 1 ? 'Один коргоол просто шагает в соседнюю лунку.' : 'Не сюда. Считай по одному, начиная с отмеченной лунки.'); } busy = true; B.run(m, T, () => T.ok());
    }); return { hint: () => { const w = Toguz.look(a, m).way, k = T.hints() > 1 ? w.length : Math.ceil(w.length / 2); st.key = set(...w.slice(0, k)); B.paint(); } };
  }
  /** Почему ход не тот: говорим, что из него выйдет. */
  function why(q, a, m) {
    const g = q.goal.split(':')[0], L = Toguz.look(a, m), v = TgKid.sum(a, m), n = Toguz.size(a), own = L.last < n, t = Toguz.tuz(a, 1); if (g === 'safe') return `Соперник ответит и возьмёт ${TgKid.risk(L.b)}. Поищи ход спокойнее.`; if (g === 'land') return 'Последний упадёт в другую лунку. Посчитай ещё раз.'; if (g === 'most' && L.take) return `Так возьмёшь ${L.take}. Можно больше.`;
    if (own) return 'Последний упадёт на твоей стороне. Там не берут.'; if (g === 'tuz') return v === 3 && L.last === 2 * n - 1 ? 'Последняя лунка соперника тузом не бывает.' : v === 3 && t === L.last - n ? 'У соперника туз под тем же номером. Здесь нельзя.' : v % 2 ? `Там станет ${v}, а для туза нужно ровно три.` : `Так получится взятие, станет ${v}. А нужен туз, ровно три.`; return L.tuz ? 'Так получится туз. А нужно взятие.' : `Там станет ${v}. Это нечётное число, взять нельзя.`;
  }
  const wrong = (i, a, T, B) => { if (String(i)[0] === 'k' || i >= B.n) { B.shake(i); T.tip('Ходят из своих лунок. Они внизу.'); return true; } if (!a[i]) { B.shake(i); T.tip(Toguz.tuz(a, 1) === i ? 'Это туз соперника. Из него не ходят.' : 'Здесь пусто. Выбери другую лунку.'); return true; } return false; };
  /** Один ход к цели goal (см. TgKid.good). */
  function tgmove(q, T, host) {
    let busy = false; const a = TgKid.pos(q), n = Toguz.size(a), ok = TgKid.good(q), [g, to] = q.goal.split(':'), st = { a, star: g === 'land' ? (to[0] === 'f' ? n : 0) + +to[1] - 1 : undefined }, B = TgBoard.make(host, st, i => { if (busy || T.done() || wrong(i, a, T, B)) return; if (!ok.includes(i)) { B.shake(i); return T.miss(why(q, a, i)); } busy = true; B.run(i, T, () => T.ok()); });
    return { hint: () => { if (busy) return; st.key = T.hints() > 1 || g === 'safe' ? set(ok[0], Toguz.look(a, ok[0]).last) : set(Toguz.look(a, ok[0]).last); B.paint(); } };
  }
  /** Ответ числом: o — варианты, сам ответ считает TgKid.count. */
  function tgcount(q, T, host) {
    let busy = false; const a = TgKid.pos(q), v = TgKid.count(q), m = q.from ? q.from - 1 : -1, st = { a, from: m, star: q.ask === 'last' ? Toguz.look(a, m).last : undefined, key: q.ask === 'need' ? set('k0') : null }, B = TgBoard.make(host, st, () => T.quiet('Ответ выбери под доской.')), d = div(host, 'opts tgo');
    for (const x of q.o) { const b = document.createElement('button'); b.type = 'button'; b.className = 'opt'; b.dataset.q = x; b.textContent = x; d.append(b); b.onclick = () => { if (busy || T.done()) return; if (x !== v) { b.classList.add('off'); return T.miss(q.ask === 'need' ? 'Не столько. Вычти из нужного то, что уже в казане.' : 'Не столько. Разложи мысленно по одному.'); } busy = true; b.classList.add('yes'); if (m < 0) T.ok(); else B.run(m, T, () => T.ok()); }; }
    return { hint: () => { if (busy) return; if (m >= 0) { st.key = set(...Toguz.look(a, m).way); B.paint(); } if (T.hints() > 1) d.querySelector(`[data-q="${v}"]`).classList.add('glow'); } };
  }
  /** Несколько своих ходов подряд: за k ходов набрать get. Не вышло — сначала. */
  function tgplan(q, T, host) {
    let busy = false, k = 0; const a = TgKid.pos(q), st = { a }, info = div(host, 'tgi'), show = () => { info.innerHTML = `<b>Ход ${Math.min(k + 1, q.k)} из ${q.k}</b><b>Нужно ${q.get}</b>`; }, again = () => { k = 0; st.a = a; st.key = st.last = null; busy = false; show(); B.paint(); };
    const B = TgBoard.make(host, st, i => { if (busy || T.done() || wrong(i, st.a, T, B)) return; busy = true; B.run(i, T, () => { k++; st.a = TgKid.again(st.a); if (Toguz.kaz(st.a, 0) >= q.get) { B.paint(); return T.ok(); } show(); busy = false; if (k === q.k || !TgKid.solo(st.a, q.k - k, q.get)) { busy = true; T.miss(k === q.k ? 'Ходы кончились, а в казане мало. Ещё раз!' : 'Отсюда уже не набрать. Попробуй другой ход.'); T.after(calm() ? 300 : 1500, again); } }); });
    show(); return { again: () => { if (!busy) again(); }, hint: () => { if (busy) return; const w = TgKid.solo(st.a, q.k - k, q.get); if (w) { st.key = set(w[0]); B.paint(); } } };
  }
  /** Тактика: первый ход, лучший ответ соперника, второй ход — и в казане не меньше get. */
  function tgduo(q, T, host) {
    let busy = false, k = 0; const a = TgKid.pos(q), ok = TgKid.firsts(a, q.get), st = { a }, info = div(host, 'tgi'), show = () => { info.innerHTML = `<b>${k ? 'Второй ход' : 'Первый ход'}</b><b>Нужно ${q.get}</b>`; }, fine = m => k ? Toguz.kaz(Toguz.after(st.a, m), 0) >= q.get : ok.includes(m);
    const B = TgBoard.make(host, st, i => {
      if (busy || T.done() || wrong(i, st.a, T, B)) return; if (!fine(i)) { B.shake(i); return T.miss(k ? `Так в казане станет ${Toguz.kaz(Toguz.after(st.a, i), 0)}. Этого мало.` : 'Соперник ответит так, что набрать не получится. Ищи другой первый ход.'); }
      busy = true; B.run(i, T, () => { if (k) return T.ok(); T.quiet('Соперник отвечает…'); T.after(calm() ? 60 : 500, () => B.run(TgKid.reply(st.a), T, () => { k = 1; busy = false; show(); T.tip('Теперь второй ход: набери нужное.'); })); });
    });
    show(); return { again: () => { if (busy) return; k = 0; st.a = a; st.key = st.last = null; show(); B.paint(); }, hint: () => { if (busy) return; const m = k ? Toguz.legal(st.a).find(fine) : ok[0]; st.key = set(m); B.paint(); } };
  }
  return { tgfind, tglast, tgmove, tgcount, tgplan, tgduo };
})());

/* ── Партия. Первая запись — размер доски «5x3» (своя для каждой ступени), дальше ходы цифрами ── */
Party.add('toguz', (() => {
  let ai = null; const SIZE = ['5x3', '6x5', '9x9', '9x9'], LV = ['easy', 'easy', 'mid', 'master'], parse = s => { const m = /^([3-9])x([1-9])$/.exec(s); return m && [+m[1], +m[2], +m[1] > 5]; };
  const replay = l => { const q = parse(l[0]); return q && l.slice(1).every(c => /^[1-9]$/.test(c)) ? Toguz.replay(l.slice(1).join(''), ...q) : null; };
  function start(host, o, T, saved) {
    const head = saved ? saved[0] : SIZE[S.age]; let G = saved ? replay(saved) : Toguz.game(...parse(head)), ended = false, wait = false; const st = { a: Toguz.copy(G.a), turn: Toguz.turn(G.a) }, me = () => Toguz.turn(G.a) === 0, list = () => [head, ...G.m], keep = () => Store.keep(G.m.length && !ended && !G.over ? { g: o.g, lvl: o.lvl, m: list(), c: o.c || '', s: o.s || '' } : null);
    const B = TgBoard.make(host, st, i => { if (ended || wait || !me()) return; if (String(i)[0] === 'k' || i >= B.n) { B.shake(i); return T.quiet('Ходи из своих лунок. Они внизу.'); } if (!G.a[i]) { B.shake(i); return T.quiet('Здесь пусто. Выбери другую лунку.'); } go(i); }, ['Твой казан', S.age === 3 ? 'Казан соперника' : 'Казан Кнопика']);
    const think = lvl => { ai ||= makeToguzAI(Toguz); if (!lvl) { const l = G.legal, calmOnes = l.filter(m => !TgKid.gain(G.a, m)); if (calmOnes.length && Math.random() < .6) return calmOnes[Math.floor(Math.random() * calmOnes.length)]; } return ai.think(G.a, LV[lvl], null, lvl > 2 ? 500 : 150).m; };
    function go(m) {
      const mine = me(); wait = true; st.turn = -1; if (mine) T.quiet('Раскладываем…'); Toguz.play(G, m); keep();
      B.run(m, T, L => {
        wait = false; st.turn = G.over ? -1 : Toguz.turn(G.a); st.a = Toguz.copy(G.a); B.paint(); if (G.over) { ended = true; return T.after(700, () => T.end(G.win < 0 ? 'draw' : G.win ? 'loss' : 'win')); }
        const t = L.tuz ? mine ? 'Это твой туз! ' : 'Теперь у меня туз. ' : L.take ? mine ? `Взято ${L.take}! ` : `Я беру ${L.take}. ` : ''; if (!me()) reply(t); else if (t) T.tip(t + 'Твой ход.'); else T.quiet('Твой ход!');
      });
    }
    function reply(t = '') { wait = true; T.quiet(t + 'Я думаю…'); T.after(t && !calm() ? 1100 : 450, () => { wait = false; go(think(o.lvl)); }); }
    if (!me()) reply();
    return {
      hint() { if (ended || wait || !me()) return; ai ||= makeToguzAI(Toguz); const m = ai.think(G.a, 'hard', null, 300).m; st.key = new Set([m, Toguz.look(G.a, m).last]); B.paint(); T.quiet('Попробуй эту лунку.'); },
      undo() { if (ended) return; if (wait || !me()) return T.quiet('Подожди, я хожу.'); if (!G.m.length) return T.quiet('Возвращать пока нечего.'); G = replay(list().slice(0, -2)); st.a = Toguz.copy(G.a); st.key = st.last = null; st.turn = 0; keep(); B.paint(); T.quiet('Ход вернулся. Попробуй иначе!'); },
      get moves() { return G.m; }, get game() { return G; }, win(w) { if (ended) return; ended = true; keep(); T.end(w); }
    };
  }
  return { start, valid: p => p.m.length > 1 && p.m.every(x => typeof x === 'string') && (G => !!G && !G.over)(replay(p.m)) };
})());

/* ── Картинки: юрта, комуз, казан, туз; шляпа курса — ак калпак ── */
Art.add({
  bozuy: ['юрта', `<path d="M14 54q36-50 72 0v4H14z" fill="#f4ead6" stroke="#3b4252" stroke-width="3" stroke-linejoin="round"/><path d="M14 56h72l-4 32H18z" fill="#fbf4e4" stroke="#3b4252" stroke-width="3" stroke-linejoin="round"/><path d="M38 24q12-12 24 0l-3 6H41z" fill="#a8452f" stroke="#3b4252" stroke-width="3" stroke-linejoin="round"/><path d="M15 56h70v8H16z" fill="#c9503a" stroke="#3b4252" stroke-width="2.600"/><path d="M22 60h3M32 60h3M65 60h3M75 60h3" stroke="#f4d58a" stroke-width="4" stroke-linecap="round"/><path d="M41 88V66q9-7 18 0v22z" fill="#9c5a33" stroke="#3b4252" stroke-width="3"/><path d="M50 64v24M41 76h18" stroke="#3b4252" stroke-width="2.200"/><path d="M28 50 42 31M72 50 58 31" stroke="#c9b48a" stroke-width="3" stroke-linecap="round"/>`],
  komuz: ['комуз', `<g transform="rotate(32 50 50)"><path d="M46 6h8v46h-8z" fill="#8c5630" stroke="#3b4252" stroke-width="3" stroke-linejoin="round"/><path d="M50 42c9 0 10 9 15 18 7 14 1 32-15 32S28 74 35 60c5-9 6-18 15-18z" fill="#d9924e" stroke="#3b4252" stroke-width="3"/><circle cx="50" cy="68" r="5" fill="#5f371c"/><path d="M40 80h20" stroke="#3b4252" stroke-width="3.500" stroke-linecap="round"/><path d="M47.500 10v70M50 10v70M52.500 10v70" stroke="#fdf3dc" stroke-width="1"/><path d="M40 10h6M40 17h6M54 13h6" stroke="#3b4252" stroke-width="4" stroke-linecap="round"/></g>`],
  kazan: ['казан с коргоолами', `<g fill="#f3e6c9" stroke="#8a6a42" stroke-width="2.200"><circle cx="34" cy="38" r="10"/><circle cx="66" cy="38" r="10"/><circle cx="50" cy="32" r="10"/><circle cx="42" cy="44" r="10"/><circle cx="59" cy="45" r="10"/></g><path d="M12 46h76q-2 40-38 40T12 46z" fill="#8c5630" stroke="#3b4252" stroke-width="3" stroke-linejoin="round"/><path d="M8 46h84" stroke="#3b4252" stroke-width="6" stroke-linecap="round"/><path d="M50 78c0-10-4-16-10-14s-3 10 1 8M50 78c0-10 4-16 10-14s3 10-1 8" fill="none" stroke="#f0c477" stroke-width="3" stroke-linecap="round"/>`],
  tuz: ['золотой туз', `<path d="M32 62 24 94l14-6 8 9 6-28zM68 62l8 32-14-6-8 9-6-28z" fill="#c9503a" stroke="#3b4252" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="42" r="32" fill="#f0c04a" stroke="#3b4252" stroke-width="3"/><circle cx="50" cy="42" r="25" fill="none" stroke="#b27b16" stroke-width="2.500"/><path d="M50 58C50 42 45 30 36 32s-6 17 2 15c5-1 4-8 0-7M50 58c0-16 5-28 14-26s6 17-2 15c-5-1-4-8 0-7" fill="none" stroke="#7c4b10" stroke-width="4" stroke-linecap="round"/>`]
}, { toguz: '<path d="M33 18 50-2l17 20z" fill="#fdf8ec" stroke="#3b4252" stroke-width="2.600" stroke-linejoin="round"/><path d="M50 0v17M43 9l-4 7M57 9l4 7" stroke="#3b4252" stroke-width="1.800" stroke-linecap="round"/><path d="M27 21q2-6 8-5h30q6-1 8 5-8-3-23-3t-23 3z" fill="#2f3544" stroke="#3b4252" stroke-width="2" stroke-linejoin="round"/>' });
