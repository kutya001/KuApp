'use strict';
/* Тогуз коргоол: партия с компьютером, вдвоём на одном телефоне и по сети.
 * Партия целиком — это запись ходов (rules.js): из неё берутся позиция, отмена, сохранение и состояние комнаты { v: 1, m: '538…' }. P.me: 0 | 1 — за кого играем, −1 — вдвоём. */
const LVL = { easy: 'Легко', mid: 'Средне', hard: 'Трудно', master: 'Мастер' }, SPEED = { slow: .34, mid: .19, fast: .08 };
let G = Toguz.game(), P = null, N = null, A = null, lastT = 0, job = 0, worker = null, main = null;
const el = id => document.getElementById(id), cap1 = s => s[0].toUpperCase() + s.slice(1), turn = () => Toguz.turn(G.a), home = () => turn() * 9, num = i => i % 9 + 1, stones = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'коргоол' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'коргоола' : 'коргоолов');

/* ── Компьютер: в фоновом потоке, а если его нет — коротко на месте ── */
function brain(lvl, ms, then) {
  const id = ++job, a = Array.from(G.a), here = () => { main = main || makeToguzAI(Toguz); setTimeout(() => { if (id === job) then(main.think(a, lvl, null, 120).m); }, 60); };
  if (worker === null) try { worker = new Worker(URL.createObjectURL(new Blob([`const A=(${makeToguzAI})((${makeToguz})());onmessage=e=>postMessage([e.data[0],A.think(e.data[1],e.data[2],null,e.data[3]).m])`], { type: 'text/javascript' }))); } catch (e) { worker = false; }
  if (!worker) return here(); worker.onmessage = e => { if (e.data[0] === job && P) then(e.data[1]); }; worker.onerror = () => { worker = false; if (id === job) here(); }; worker.postMessage([id, a, lvl, ms]);
}
function ask() { P.reply = -1; P.wait = .5; brain(P.lvl, 0, m => { P.reply = m; }); }

/* ── Ход ── */
const mine = () => K.on && !G.over && !P.anim && (P.me < 0 || turn() === P.me), who = s => P.me < 0 ? s ? 'Второй' : 'Первый' : s === P.me ? 'Вы' : K.net ? K.foeName() : 'Компьютер';
function commit(m) {
  const L = Toguz.look(G.a, m), s = turn(), D = Array.from(G.a); D[L.from] = 0; P.pre = P.cur = P.hint = -1; P.fly = []; Toguz.play(G, m); P.last = [L.from, L.last];
  P.anim = { L, s, k: 0, t: 0, ph: 'sow', quick: 1, gap: Math.min(SPEED[K.opt.speed] || .19, 3.4 / L.way.length) }; P.show = D; P.take = Math.max(P.take, s === P.me ? L.take : 0);
  K.tip(''); K.say(`${who(s)}: лунка ${m + 1}${L.tuz ? ', туз' : L.take ? ', в казан ' + stones(L.take) : ''}. Казаны: ${G.a[18]} и ${G.a[19]}`); K.keep(); if (K.calm) settle();
  if (K.net) send(); else if (P.me >= 0 && !G.over && turn() !== P.me) ask();
}
/** Показать сразу итог хода: без движения или когда пришёл следующий. */
function settle() { P.anim = null; P.fly = []; P.show = null; }
function pick(i) {
  if (P.anim) { P.anim.quick = 5; return; } if (!mine()) return; if (i < 0) return; if (Math.floor(i / 9) !== turn()) { K.tip('Ходят из своих лунок — они с зелёным краем'); K.tone('bad'); return; }
  if (!G.a[i]) { K.tip(G.a[21 - turn()] === i ? 'Это туз соперника: из него не ходят' : 'Лунка пустая, выберите другую'); K.tone('bad'); return; } P.pre = i; K.tone('tap'); K.buzz(6);
}
const knock = () => { K.noise(.05, 780 + Math.random() * 500, .26); K.tone(230 + Math.random() * 50, .05, 'triangle', .1); };
function back() {
  if (K.net) return; if (P.anim) settle(); const n = P.me < 0 || turn() !== P.me ? 1 : 2; if (G.m.length < n) return K.tip('Отменять пока нечего'); job++; P.reply = -1; G = Toguz.replay(G.m.slice(0, -n).join('')); P.last = null; P.pre = P.hint = -1; K.tone('tap'); K.keep(); if (P.me >= 0 && turn() !== P.me) ask();
}
function advise() { if (K.net || !mine()) return; K.tip('Думаю…', 1500); brain('master', 700, m => { if (!mine()) return; P.hint = home() + m; const L = Toguz.look(G.a, m); K.tip(`Лунка ${m + 1}: ${L.tuz ? 'будет туз' : L.take ? 'возьмёте ' + stones(L.take) : 'так лучше всего сейчас'}`, 4500); }); }
async function giveUp() {
  if (!mine()) return K.tip('Сдаться можно в свой ход'); const g = G, n = G.m.length; if (!await KuArcade.confirm('Партия закончится поражением.', { title: 'Сдаться?', ok: 'Сдаться', cancel: 'Играть дальше', danger: true })) return;
  if (g !== G || G.over || G.m.length !== n) return; Toguz.resign(G); if (K.net) send();
}
function done() {
  if (K.ended) return; const k = [G.a[18], G.a[19]], lead = Math.max(P.me, 0), base = { view: true, big: `${k[lead]} : ${k[1 - lead]}`, sub: G.why === 'нет ходов' ? 'Ходить нечем: остаток — тому, на чьей стороне лежит' : G.why === 'повтор' ? 'Позиция повторилась трижды, остаток разделён' : '', stats: [['ходов', Math.ceil(G.m.length / 2)]] };
  if (K.net) return K.finish({ ...base, net: G.win < 0 ? -1 : seat(G.win), sub: G.why === 'сдача' ? G.win === P.me ? 'Соперник сдался' : 'Вы сдались' : base.sub });
  if (P.me < 0) return K.finish({ ...base, quiet: true, title: G.win < 0 ? 'Ничья' : G.win ? 'Победил второй' : 'Победил первый' });
  const all = K.data.stat = { ...K.data.stat }, w = all[P.lvl] = { w: 0, l: 0, d: 0, ...all[P.lvl] }; w[G.win < 0 ? 'd' : G.win === P.me ? 'w' : 'l']++; all.take = Math.max(all.take | 0, P.take); if (G.win === P.me) all.top = Math.max(all.top | 0, k[P.me]);
  K.finish({ ...base, win: G.win < 0 ? null : G.win === P.me, draw: G.win < 0, title: G.win < 0 ? 'Ничья' : G.win === P.me ? '' : 'Поражение', mode: P.lvl, stats: [...base.stats, ['лучшее взятие', P.take], ['побед: ' + LVL[P.lvl].toLowerCase(), w.w]] });
}

/* ── По сети. Начинает создатель, дальше по очереди: место первого — (раунд − 1) % 2 ── */
const seat = s => s ? 1 - N.w : N.w, pack = () => ({ v: 1, m: G.m.join('') });
/** Отправить свои ходы. Связь оборвалась — повторяем, пока сервер не ответит: ход остаётся на доске. */
function send() {
  const n = K.net, q = N, len = G.m.length; if (!n || q.busy || len <= q.sent) return; q.busy = true; clearTimeout(q.t);
  n.sess.move(pack(), G.over ? n.seat : seat(turn()), G.m[len - 1], G.over).then(() => { q.busy = false; q.bad = 0; q.sent = Math.max(q.sent, len); }, e => {
    q.busy = false; if (K.net !== n || N !== q) return; if (/не найдена|не участник/i.test(e.message)) return stop('Комната закрылась', 'Партия не засчитана.'); q.bad++;
    n.sess.refresh().then(() => { if (K.net === n && N === q) q.t = setTimeout(send, 1500); });
  });
}
function stop(title, text) { K.menu(); KuArcade.alert(text, { title, ok: 'Понятно' }); }
/** Пришло состояние комнаты. Верим только записи, которая продолжает нашу ходами соперника по правилам. */
function apply(st, room) {
  const list = st && st.v === 1 && typeof st.m === 'string' ? st.m : null, R = list !== null && Toguz.replay(list), open = room.status !== 'closed', n = list ? list.length : 0, mineNow = G.m.join('');
  let ok = !!R && (!open || R.over === (room.status === 'finished') && (R.over || room.turn === seat(Toguz.turn(R.a)))); if (ok) ok = n <= mineNow.length ? mineNow.startsWith(list) : list.startsWith(mineNow);
  for (let i = G.m.length; ok && i < n; i++) ok = i % 2 !== P.me; if (!ok) return stop('Партия остановлена', 'Соперник прислал ход не по правилам. Партия не засчитана.');
  N.sent = Math.max(N.sent, n); N.bad = 0; for (const c of list.slice(G.m.length)) { P.idle = 0; if (c === '-') { Toguz.resign(G); break; } commit(+c - 1); }
  if (G.over && N.sent >= G.m.length && (document.hidden || !open)) { settle(); done(); } else if (open) send();
}

/* ── Кадр ── */
/** Раскладка: рука идёт над лунками и роняет по одному; потом взятые летят в казан. */
function tick(dt) {
  for (const f of P.fly) if ((f.t += dt / .42) >= 1 && !f.end) { f.end = true; P.show[f.to]++; } P.fly = P.fly.filter(f => !f.end); const a = P.anim;
  if (a) {
    dt *= a.quick; const L = a.L, D = P.show, toss = (i, n, to) => { for (let k = 0; k < n; k++) { const [x, y] = Board.slot(i, k); P.fly.push({ x, y, to, k, t: -Math.min(k * .05, .7) }); } D[i] = 0; };
    if (a.ph === 'sow') { a.t += dt / a.gap; while (a.t >= 1 && a.ph === 'sow') { a.t -= 1; const i = L.way[a.k]; if (i === D[20] || i === D[21]) { D[i] = 1; toss(i, 1, i === D[20] ? 18 : 19); } else D[i]++; knock(); if (++a.k === L.way.length) { a.ph = L.take ? 'take' : 'rest'; a.t = 0; } } }
    else if (a.ph === 'take') { a.t += dt / .38; if (a.t >= 1) { toss(L.last, L.take, 18 + a.s); if (L.tuz) D[20 + a.s] = L.last; K.tone(L.tuz ? 'win' : 'good'); K.buzz(18); a.ph = 'rest'; a.t = 0; } }
    else if (a.ph === 'rest') { if (!P.fly.length) { if (G.over && G.why !== 'сдача' && !a.swept && D.slice(0, 18).some(v => v)) { a.swept = true; for (let i = 0; i < 18; i++) if (D[i]) toss(i, D[i], 18 + (i > 8 ? 1 : 0)); } else settle(); } }
  }
  if (G.over && !P.anim && !K.ended && (!K.net || N.sent >= G.m.length)) done();
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - lastT)); lastT = t; g.fillStyle = K.pal.bg; g.fillRect(0, 0, A.W, A.H); tick(dt); const my = mine(), a = P.show || G.a, V = Board.V;
  Board.draw(g, a, { names: [who(0), who(1)], turn: G.over ? -1 : turn(), t, last: P.anim ? null : P.last, can: my ? G.legal.map(m => home() + m) : null });
  if (my && P.hint >= 0) Board.ring(g, P.hint, K.neon ? '#ffe066' : '#ffd45e', 5); if (my && P.cur >= 0) Board.ring(g, P.cur, '#fff', 4);
  const pre = my ? P.pre >= 0 ? P.pre : P.cur >= 0 && G.a[P.cur] ? P.cur : -1 : -1;
  if (pre >= 0) { const L = Toguz.look(G.a, pre % 9); Board.ring(g, pre, '#fff', 4); Board.ring(g, L.last, L.take ? '#58c46f' : '#fff', 4); if (L.last !== pre || L.take) Board.badge(g, L.last, L.tuz ? 'туз' : L.take ? '+' + L.take : 'сюда', L.take ? '#2f7d43' : '#4a4038'); }
  const an = P.anim;
  if (an && an.ph === 'sow') {
    const L = an.L, p = Board.hole(an.k ? L.way[an.k - 1] : L.from), q = Board.hole(L.way[an.k]), e = an.t * an.t * (3 - 2 * an.t), x = p.x + (q.x - p.x) * e, y = p.y + (q.y - p.y) * e - Math.sin(Math.PI * e) * V.d * .8 - V.d * .5, n = L.way.length - an.k;
    g.globalAlpha = .3; g.beginPath(); g.ellipse(x, y + V.d * 1.1, V.d * 1.1, V.d * .6, 0, 0, 7); g.fillStyle = '#000'; g.fill(); g.globalAlpha = 1; for (let k = Math.min(n, 7) - 1; k >= 0; k--) { const r = k ? V.d * .72 : 0, w = k * 1.047; Board.pebble(g, x + Math.cos(w) * r, y + Math.sin(w) * r, k, false, 1.1); }
    const by = y - V.d * 1.6; g.beginPath(); g.arc(x, by, 13, 0, 7); g.fillStyle = K.neon ? '#ffb454' : '#fff6e2'; g.fill(); K.text(g, n, x, by + 1, 15, '#3a2110', 'center', 700);
  }
  if (an && an.ph === 'take') { Board.ring(g, an.L.last, '#58c46f', 4); Board.badge(g, an.L.last, an.L.tuz ? 'туз' : '+' + an.L.take, '#2f7d43'); }
  for (const f of P.fly) { const k = Math.max(0, f.t), e = k * k * (3 - 2 * k), [x, y] = Board.slot(f.to, Math.min(P.show[f.to] + f.k % 5, 200)); Board.pebble(g, f.x + (x - f.x) * e, f.y + (y - f.y) * e - Math.sin(Math.PI * e) * 26, f.k); }
}
function status() {
  const me = P.me, my = !G.over && (me < 0 || turn() === me), off = K.net && (N.bad || K.net.sess.lastError), b = G.over ? 'Конец партии' : me < 0 ? turn() ? 'Ход второго' : 'Ход первого' : my ? 'Ваш ход' : K.net ? 'Ход соперника' : 'Думает…', s = off ? 'нет связи, повторяем…' : K.net ? 'по сети' : me >= 0 ? 'компьютер: ' + LVL[P.lvl].toLowerCase() : 'вдвоём'; if (b + s !== P.st) { P.st = b + s; K.pill(b, s); }
}

/** Рисунок для правил: лунки с коргоолами. on — обведённая, go — стрелка раскладки от и до. */
function example(l, on, go) {
  const w = 40, x = i => 8 + i * w, W = l.length * w + 16; return `<svg class="tg-ex" viewBox="0 0 ${W} 112" role="img" aria-label="Лунки: ${l.join(', ')}"><rect class="w" width="${W}" height="112" rx="14"/>${l.map((n, i) => `<rect class="h" x="${x(i) + 3}" y="24" width="34" height="62" rx="15"/>${Array.from({ length: n }, (_, k) => `<circle class="s" cx="${x(i) + 12.5 + k % 2 * 15}" cy="${77 - (k >> 1) * 12}" r="6"/>`).join('')}<text x="${x(i) + 20}" y="103">${n}</text>`).join('')}${on === undefined ? '' : `<rect class="on" x="${x(on) + 3}" y="24" width="34" height="62" rx="15"/>`}${go ? `<path class="go" d="M${x(go[0]) + 20} 18Q${(x(go[0]) + x(go[1])) / 2 + 20} 2 ${x(go[1]) + 20} 17m-9-5 9 5-3-10"/>` : ''}</svg>`;
}
const K = KuGame({
  id: 'toguz', title: 'Тогуз коргоол', sub: 'Кыргызская народная игра', color: '#b5562e', heroText: '#fff3de',
  rules: `<p>У каждого девять лунок и казан. В начале в каждой лунке по девять коргоолов. Ваши лунки — нижние.</p>
<p><b>Ход.</b> Возьмите все коргоолы из своей лунки и раскладывайте по одному против часовой стрелки: первый — в ту же лунку, остальные — дальше.</p>${example([5, 1, 2, 3, 0], 0, [0, 4])}${example([1, 2, 3, 4, 1], 4)}
<p>Если коргоол в лунке один, он просто переходит в следующую.</p>
<p><b>Взятие.</b> Последний упал в лунку соперника и там стало чётное число — все они ваши. Было пять, стало шесть — в казан шесть.</p>${example([4, 5, 9], 1)}${example([4, 6, 9], 1)}
<p><b>Туз.</b> Последний упал в лунку соперника и там стало ровно три — лунка становится вашим тузом, а эти три уходят в казан. Дальше всё, что падает в туз, сразу ваше, и ходить из него нельзя.</p>${example([8, 3, 1], 1)}
<p>Туз у каждого один за партию. Его нельзя поставить в девятой лунке соперника и под тем же номером, что у соперника: тогда просто ничего не происходит.</p>
<p><b>Конец.</b> Больше половины, то есть 82 коргоола, — победа. Поровну, по 81, — ничья. Если ходить нечем, оставшиеся коргоолы достаются тому, на чьей стороне они лежат. Если одна и та же позиция повторилась трижды, остаток делят так же.</p>
<p>Нажмите на лунку и отпустите — это ход. Если придержать палец, видно, куда упадёт последний коргоол; уведите палец в сторону — ход отменится. По сети первый ход меняется каждую партию.</p>`, keys: 'С клавиатуры: цифры 1–9 или стрелки и Enter — ход из лунки, H — подсказка, U — отменить, P — пауза.',
  segs: [{ key: 'lvl', label: '', items: Object.entries(LVL), def: 'easy' }, { key: 'side', label: '', items: [['a', 'Первым'], ['b', 'Вторым'], ['r', 'Случайно']], def: 'a' }],
  modes: [{ v: 'ai', title: 'С компьютером', sub: K => { const s = (K.data.stat || {})[K.opt.lvl]; return s && s.w ? `побед на этом уровне: ${s.w}` : ''; } }, { v: 'duo', title: 'Вдвоём', sub: 'на одном телефоне', half: true }],
  tools: [{ id: 'undo', icon: 'undo', title: 'Отменить', on: back }, { id: 'hint', icon: 'hint', title: 'Подсказка', on: advise }, { id: 'flag', icon: 'flag', title: 'Сдаться', on: giveUp }],
  net: { game: () => 'toguz', label: () => '', initial: () => ({ v: 1, m: '' }), turn: r => r % 2, apply },
  start(mode, o) {
    job++; const s = o.load; let g = Toguz.game(), me = -1, lvl = K.opt.lvl;
    if (mode === 'net') { const same = N && N.sess === K.net.sess; if (N) clearTimeout(N.t); N = { sess: K.net.sess, w: (o.round - 1) % 2, sent: 0, bad: 0, busy: false }; me = o.seat === N.w ? 0 : 1; if (!same && o.state && typeof o.state.m === 'string' && o.state.m) g = Toguz.replay(o.state.m) || g; }      // вернулись в идущую партию
    else if (mode === 'ai') me = K.opt.side === 'a' ? 0 : K.opt.side === 'b' ? 1 : Math.random() < .5 ? 0 : 1;
    if (s) { g = Toguz.replay(s.m); if (!g || g.over || mode === 'ai' && (!LVL[s.lvl] || s.me !== 0 && s.me !== 1)) throw new Error('Испорченная партия'); if (mode === 'ai') { me = s.me; lvl = s.lvl; } }
    G = g; P = { me, lvl, pre: -1, cur: -1, hint: -1, last: null, anim: null, show: null, fly: [], reply: -1, wait: 0, st: '', idle: 0, take: s ? s.take | 0 : 0 }; Board.flip = me === 1 ? 1 : 0;
    el('tool-undo').hidden = el('tool-hint').hidden = mode === 'net'; el('tool-flag').hidden = mode === 'duo'; status(); if (mode === 'net') K.tip(me ? 'Первым ходит соперник' : 'Ваш ход первый'); else if (!G.m.length) K.tip(me > 0 ? 'Ваши лунки — нижние. Первым ходит компьютер' : 'Нажмите на свою лунку снизу', 5000);
    if (mode === 'ai' && turn() !== me) ask();
  },
  save: () => G.m.length && !G.over ? { m: G.m.join(''), me: P.me, lvl: P.lvl, take: P.take } : null,
  step(dt) {
    status(); if (P.anim || G.over) return; if (P.reply >= 0 && (P.wait -= dt) <= 0) { const m = P.reply; P.reply = -1; if (P.me >= 0 && turn() !== P.me && G.legal.includes(m)) commit(m); }
    if (K.net && turn() !== P.me && (P.idle += dt) > 90) { P.idle = -1e9; K.tip('Соперник давно не ходит. Можно подождать или выйти: партия не засчитается', 7000); }
  },
  layout(a) { A = a; Board.layout(a); }, draw,
  down(x, y) { P.cur = -1; P.grab = !P.anim; pick(Board.at(x, y)); },
  move(x, y) { if (!P.grab || !mine()) return; const i = Board.at(x, y); P.pre = i >= 0 && Math.floor(i / 9) === turn() && G.a[i] ? i : -1; },
  hover(x, y) { if (!mine()) return; const i = Board.at(x, y); P.pre = i >= 0 && Math.floor(i / 9) === turn() && G.a[i] ? i : -1; },
  up(x, y, id, off) { const i = P.pre, go = P.grab && !off && i >= 0 && Board.at(x, y) === i; P.grab = false; P.pre = -1; if (go && mine()) commit(i % 9); },
  key(code) {
    if (code === 'KeyU' || code === 'Backspace') { back(); return true; } if (code === 'KeyH') { advise(); return true; } const n = /^(?:Digit|Numpad)([1-9])$/.exec(code); if (n || /^Arrow|^Enter$|^Space$/.test(code)) { if (!mine()) { if (P.anim) P.anim.quick = 5; return true; } } else return false;
    if (n) { pick(home() + +n[1] - 1); if (P.pre >= 0) commit(P.pre % 9); return true; } if (code === 'Enter' || code === 'Space') { if (P.cur >= 0) { pick(P.cur); if (P.pre >= 0) commit(P.pre % 9); } return true; }
    const d = (code === 'ArrowLeft' || code === 'ArrowDown' ? -1 : 1) * (Board.flip === turn() ? 1 : -1); P.pre = -1; P.cur = home() + (P.cur < 0 ? G.legal[0] : (P.cur % 9 + d + 9) % 9); const L = G.a[P.cur] ? Toguz.look(G.a, P.cur % 9) : null; K.say(`Лунка ${num(P.cur)}, ${stones(G.a[P.cur])}${L && L.take ? L.tuz ? ', будет туз' : ', возьмёте ' + L.take : ''}`); return true;
  },
  hero(g, w, h, t, Z) {
    const bg = g.createLinearGradient(0, 0, 0, h); (K.neon ? ['#0b0f26', '#241338'] : K.dark ? ['#4d2a19', '#20110a'] : ['#c27a48', '#7c4124']).forEach((c, i) => bg.addColorStop(i, c)); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = K.neon ? 'rgba(255,180,84,.12)' : 'rgba(255,226,180,.1)'; g.lineWidth = 3; g.lineCap = 'round'; const s = Math.min(w, h) * .2; for (let y = s * .6, r = 0; y < h + s; y += s * 1.15, r++) for (let x = (r % 2 ? .1 : .75) * s; x < w + s; x += s * 1.35) Board.horn(g, x, y, s * .5, r % 2 ? -1 : 1);
    if (Z.h < 44 || Z.w < 120) return;                                 // пять лунок: коргоолы раскладываются слева направо, потом всё сначала
    const n = 5, c = Math.min(Z.w / n, Z.h / 1.5, 92), H = Math.min(c * 1.9, Z.h - 16), x0 = Z.x + (Z.w - n * c) / 2, y0 = Z.y + (Z.h - H) / 2, d = Math.min(c * .36, H * .2), put = (i, k) => [x0 + (i + .5) * c + (k % 2 - .5) * d * 1.04, y0 + H / 2 + ((k >> 1) - 1) * d * 1.02];
    K.round(g, x0 - 8, y0 - 8, n * c + 16, H + 16, 18); g.fillStyle = K.neon ? '#151b40' : '#8c5630'; g.fill(); g.strokeStyle = K.neon ? '#ffb454' : 'rgba(255,218,165,.5)'; g.lineWidth = 2; g.stroke(); for (let i = 0; i < n; i++) Board.pit(g, x0 + i * c + c * .07, y0, c * .86, H, c * .36);
    const u = t % 5, k = Math.min(5, Math.max(0, (u - .8) / .5)), sown = Math.floor(k), at = [1, 3, 2, 4, 3], im = heroStone(d); for (let i = 0; i < n; i++) { const q = i ? at[i] + (sown > i ? 1 : 0) : u < .8 ? 5 : sown > 0 ? 1 : 0; for (let j = 0; j < q; j++) { const [x, y] = put(i, j); g.drawImage(im, x - d * .65, y - d * .65, d * 1.3, d * 1.3); } }
    if (u >= .8 && sown < 5) { const f = k - sown, e = f * f * (3 - 2 * f), x = x0 + (Math.max(0, sown - 1) + (sown ? e : 0) + .5) * c, y = y0 + H * .2 - Math.sin(Math.PI * e) * d * .6; for (let j = 0; j < 5 - sown; j++) g.drawImage(im, x - d * .65 + Math.cos(j * 1.5) * d * .5, y - d * .65 + Math.sin(j * 1.5) * d * .4, d * 1.3, d * 1.3); }
  }
});
let hs = null; function heroStone(d) { const k = d.toFixed(1) + K.neon; if (!hs || hs.k !== k) { hs = Board.canvas(d * 1.3, d * 1.3, g => Board.stone(g, d * .65, d * .62, d * .47, '#f1e4cb')); hs.k = k; } return hs; }

/* ── Скорость раскладки — в настройках, статистика — рядом с «Вдвоём» ── */
K.o.segs.push({ key: 'speed', items: [['slow', 'Медленно'], ['mid', 'Обычно'], ['fast', 'Быстро']], def: 'mid' }); if (!SPEED[K.opt.speed]) K.opt.speed = 'mid';
document.querySelector('#ov-set .ku-body').insertAdjacentHTML('afterbegin', `<div class="tg-sp"><span>Раскладка коргоолов</span><div class="ku-seg kg-seg" data-seg="speed" role="radiogroup" aria-label="Раскладка коргоолов">${K.o.segs[2].items.map(i => `<button role="radio" data-v="${i[0]}">${i[1]}</button>`).join('')}</div></div>`);
document.querySelector('.m-duo').insertAdjacentHTML('beforeend', '<button class="ku-btn big" id="btn-stat"><span>Статистика</span><small>победы и рекорды</small></button>');
el('btn-stat').onclick = () => { const s = K.data.stat || {}, n = v => Number.isFinite(v) ? v : 0, rows = Object.entries(LVL).map(([k, t]) => { const q = s[k] || {}; return `${t}: побед ${n(q.w)}, поражений ${n(q.l)}, ничьих ${n(q.d)}`; }); KuArcade.alert([...rows, `Самое большое взятие: ${n(s.take)}`, `Лучший казан в победе: ${n(s.top)}`].join('\n'), { title: 'Статистика', ok: 'Понятно' }); };
document.querySelector('[data-seg=lvl]').setAttribute('aria-label', 'Уровень компьютера'); document.querySelector('[data-seg=side]').setAttribute('aria-label', 'Кто ходит первым');
K.ready();
