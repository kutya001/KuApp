'use strict';
/* Точки и коробочки: поле, линия под пальцем, компьютер, двое на одном телефоне и по сети.
 * Партия — запись линий (rules.js): из неё берутся поле, счёт, отмена, сохранение и состояние комнаты { v: 1, n, m }. Красный — игрок 0, синий — 1. */
const LVL = { easy: 'Легко', mid: 'Средне', hard: 'Трудно' }, SIZES = [4, 5, 6];
let G = Dots.game(5), P = null, N = null, A = null, V = null, now = 0, job = 0, worker = null, main = null;
const el = id => document.getElementById(id), col = s => K.neon ? s ? '#4db8ff' : '#ff5c7a' : s ? '#3b8fd6' : '#e0564c';
const plural = n => n % 10 === 1 && n % 100 !== 11 ? 'коробочка' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'коробочки' : 'коробочек';

/* ── Компьютер: в фоновом потоке, а если его нет — коротко на месте ── */
function ask() {
  const id = ++job, a = [G.n, G.m.slice(), P.lvl]; P.queue = []; P.wait = .4;
  const here = () => { main = main || makeDotsAI(Dots); setTimeout(() => { if (id === job) P.queue = main.think(...a, null, 90); }, 60); };
  if (worker === null) try { worker = new Worker(URL.createObjectURL(new Blob([`const A=(${makeDotsAI})((${makeDots})());onmessage=e=>postMessage([e.data[0],A.think(...e.data[1])])`], { type: 'text/javascript' }))); } catch (e) { worker = false; }
  if (!worker) return here(); worker.onmessage = e => { if (e.data[0] === job && P) P.queue = e.data[1]; }; worker.onerror = () => { worker = false; if (id === job) here(); }; worker.postMessage([id, a]);
}

/* ── Ход ── */
const mine = () => K.on && !G.over && now >= P.hold && (P.me < 0 || G.s === P.me);
/** Провести линию и показать её. later — через сколько секунд: у соперника по сети сразу несколько линий идут одна за другой. */
function draw1(e, later = 0) {
  const s = G.s, got = Dots.play(G, e); if (!got) return false; P.born[e] = now + later; P.who[e] = s; for (const b of got) P.fill[b] = now + later + .16; P.last = e; P.hov = P.cur = -1;
  K.noise(.05, 1500, .16); K.tone(s ? 330 : 392, .07, 'triangle', .14, 0, later); got.forEach((b, i) => K.tone(523 * 2 ** (Math.min(12, G.sc[s]) / 24), .16, 'triangle', .18, 0, later + .12 + i * .09)); K.buzz(got.length ? [8, 30, 14] : 8);
  P.hold = now + later + (got.length ? .22 : .12); K.tip(''); if (got.length) K.say(`${name(s)}: ${G.sc[s]} ${plural(G.sc[s])}`); score(); return true;
}
function place(e) { if (e < 0 || !mine() || !draw1(e)) return; K.keep(); if (K.net) send(); else if (P.me >= 0 && !G.over && G.s !== P.me) ask(); }
function reset(g) { G = g; P.born = {}; P.who = who(g); P.fill = {}; P.last = g.m.length ? g.m[g.m.length - 1] : -1; P.hov = -1; P.hold = 0; score(); }
/** Кто провёл каждую линию: нужно для цвета. */
function who(g) { const q = Dots.game(g.n, g.first), w = {}; for (const e of g.m) { if (e < 0) break; w[e] = q.s; Dots.play(q, e); } return w; }
const begin = (n, first, list) => { const g = Dots.replay(n, first, list || []); if (g) g.first = first; return g; };
function back() {
  if (K.net || now < P.hold) return; let n = G.m.length; if (P.me < 0) n--; else while (n > 0 && P.who[G.m[--n]] !== P.me); if (n < 0 || !G.m.length || P.me >= 0 && P.who[G.m[n]] !== P.me) return K.tip('Отменять пока нечего');
  job++; P.queue = []; reset(begin(G.n, G.first, G.m.slice(0, n))); K.tone('tap'); K.keep();
}
async function giveUp() {
  if (!mine()) return K.tip('Сдаться можно в свой ход'); const g = G, n = G.m.length; if (!await KuArcade.confirm('Партия закончится поражением.', { title: 'Сдаться?', ok: 'Сдаться', cancel: 'Играть дальше', danger: true })) return; if (g !== G || G.over || G.m.length !== n) return; Dots.resign(G); if (K.net) send();
}
function done() {
  if (K.ended) return; const me = Math.max(0, P.me), big = `${G.sc[me]} : ${G.sc[1 - me]}`; if (K.net) return K.finish({ net: G.win, big, sub: G.gave ? G.win === P.me ? 'Соперник сдался' : 'Вы сдались' : '', view: true });
  const f = K.data.first = { ...K.data.first }; f[K.mode] = 1 - G.first; if (P.me < 0) return K.finish({ quiet: true, title: G.win < 0 ? 'Ничья' : G.win ? 'Победили синие' : 'Победили красные', big, view: true });
  const w = K.data.wins = { ...K.data.wins }; if (G.win === P.me) w[P.lvl] = (w[P.lvl] | 0) + 1; K.finish({ win: G.win < 0 ? null : G.win === P.me, draw: G.win < 0, title: G.win < 0 ? 'Ничья' : '', big, view: true, mode: `${LVL[P.lvl]} ${G.n}×${G.n}`, stats: [['побед: ' + LVL[P.lvl].toLowerCase(), w[P.lvl] | 0]] });
}

/* ── По сети. Комната: dots — 5×5, dots_4, dots_6. Первым ходит создатель, дальше по очереди: место (раунд − 1) % 2 ── */
const roomSize = id => ({ dots: 5, dots_4: 4, dots_6: 6 }[id] || 0), netSize = () => K.net ? roomSize(K.net.sess.room.game) : K.opt.size, state = () => ({ v: 1, n: G.n, m: Dots.pack(G.m) });
/** Отправить свои линии. Связь оборвалась — повторяем, пока сервер не ответит; за время ответа могли появиться новые. */
function send() {
  const n = K.net, q = N, len = G.m.length; if (!n || q.busy || len <= q.sent) return; q.busy = true; clearTimeout(q.t);
  n.sess.move(state(), G.over ? n.seat : G.s, G.m[len - 1], G.over).then(() => { q.busy = false; q.bad = 0; q.sent = Math.max(q.sent, len); if (K.net === n && N === q) send(); }, e => {
    q.busy = false; if (K.net !== n || N !== q) return; if (/не найдена|не участник/i.test(e.message)) return stop('Комната закрылась', 'Партия не засчитана.'); q.bad++;
    n.sess.refresh().then(() => { if (K.net === n && N === q) q.t = setTimeout(send, 1500); });
  });
}
function stop(title, text) { K.menu(); KuArcade.alert(text, { title, ok: 'Понятно' }); }
/** Пришло состояние комнаты. Верим только записи, которая продолжает нашу линиями соперника по правилам. */
function apply(st, room) {
  const list = st && st.v === 1 && st.n === G.n ? Dots.unpack(st.m) : null, R = list && begin(G.n, G.first, list), open = room.status !== 'closed', n = list ? list.length : 0;
  let ok = !!R && (!open || R.over === (room.status === 'finished') && (R.over || room.turn === R.s)); for (let i = 0; ok && i < Math.min(n, G.m.length); i++) ok = list[i] === G.m[i];
  if (ok && n > G.m.length) { const q = begin(G.n, G.first, G.m); for (const e of list.slice(G.m.length)) { ok = ok && q.s !== P.me; e < 0 ? Dots.resign(q) : Dots.play(q, e); } }
  if (!ok) return stop('Партия остановлена', 'Соперник прислал ход не по правилам. Партия не засчитана.');
  N.sent = Math.max(N.sent, n); N.bad = 0; list.slice(G.m.length).forEach((e, i) => { P.idle = 0; e < 0 ? Dots.resign(G) : draw1(e, i * .3); });
  if (G.over && N.sent >= G.m.length && (document.hidden || !open)) done(); else if (open) send();
}

/* ── Вид ── */
function layout(a) { A = a; if (P) fitBoard(); }
function fitBoard() { const top = 34, S = Math.min(A.w - 16, A.h - top - 10, 700), c = S / (G.n + .9), H = S + top; V = { S, c, x: A.x + (A.w - S) / 2, y: A.y + (A.h - H) / 2 + top }; V.ox = V.x + .45 * c; V.oy = V.y + .45 * c; }
const name = s => P.me < 0 ? s ? 'Синие' : 'Красные' : s === P.me ? 'Вы' : K.net ? K.foeName() : 'Компьютер';
function score() {
  const a = Math.max(0, P.me), b = 1 - a; K.pill(String(G.sc[a]), name(a)); el('p-foe').classList.remove('off'); el('f-s').textContent = name(b); el('f-b').textContent = G.sc[b];
  for (const [id, s] of [['p-main', a], ['p-foe', b]]) el(id).style.boxShadow = `inset 0 0 0 ${!G.over && G.s === s ? 3 : 1}px ${col(s)}`;
}
/** Линия под пальцем: ближайшая свободная; рядом с занятой — только если палец действительно у свободной. */
function near(x, y) {
  const u = (x - V.ox) / V.c, v = (y - V.oy) / V.c; let best = -1, bd = 9, any = 9;
  for (let e = 0; e < G.T.E; e++) { const [r, q, r2, q2] = Dots.ends(G.T, e), t = Math.max(0, Math.min(1, (u - q) * (q2 - q) + (v - r) * (r2 - r))), d = Math.hypot(u - q - (q2 - q) * t, v - r - (r2 - r) * t); any = Math.min(any, d); if (!G.e[e] && d < bd) { bd = d; best = e; } }
  return bd > .62 || bd > any + .001 && bd > .32 ? -1 : best;
}
function sheet(g, x, y, S, c, n) {
  K.round(g, x, y, S, S, c * .28); g.fillStyle = K.neon ? '#0d1030' : K.dark ? '#cfc8f0' : '#e2dcfb'; g.fill(); if (K.neon) { g.strokeStyle = 'rgba(150,140,255,.5)'; g.lineWidth = 1.5; g.stroke(); }
}
const track = () => K.neon ? 'rgba(140,150,255,.17)' : 'rgba(255,255,255,.72)', dot = () => K.neon ? '#eef0ff' : '#14121f';
function line(g, x1, y1, x2, y2, w, color) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineWidth = w; g.lineCap = 'round'; g.strokeStyle = color; g.stroke(); }
function draw(g, t) {
  now = t; g.fillStyle = K.pal.bg; g.fillRect(0, 0, A.W, A.H); const { c, ox, oy } = V, n = G.n, X = q => ox + q * c, Y = r => oy + r * c, w = c * .13, ease = k => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;
  if (G.over && now >= P.hold && !K.ended && (!K.net || N.sent >= G.m.length)) done();
  const my = P.me < 0 || G.s === P.me, off = K.net && (N.bad || K.net.sess.lastError), s = off ? 'Нет связи, повторяем…' : G.over ? 'Конец партии' : P.me < 0 ? G.s ? 'Ходят синие' : 'Ходят красные' : my ? P.last >= 0 && P.who[P.last] === P.me ? 'Коробочка ваша — ходите ещё' : 'Ваш ход' : K.net ? 'Ходит соперник' : 'Думает компьютер';
  g.beginPath(); g.font = '600 17px Rubik,system-ui,sans-serif'; const tw = g.measureText(s).width; K.text(g, s, V.x + V.S / 2 + 10, V.y - 18, 17, K.pal.text); if (!G.over && !off) { g.beginPath(); g.arc(V.x + V.S / 2 - tw / 2 - 5, V.y - 19, 6, 0, 7); g.fillStyle = col(G.s); g.fill(); }
  sheet(g, V.x, V.y, V.S, c, n);
  for (let b = 0; b < n * n; b++) { if (G.own[b] < 0) continue; const k = P.fill[b] === undefined ? 1 : ease((t - P.fill[b]) / .28); if (k <= 0) continue; const h = c * .5 * (K.calm ? 1 : k), x = X(b % n + .5), y = Y((b / n | 0) + .5); g.globalAlpha = k * (K.neon ? .34 : .62); g.fillStyle = col(G.own[b]); g.fillRect(x - h, y - h, 2 * h, 2 * h); g.globalAlpha = 1; mark(g, x, y, c * .15 * k, G.own[b]); }
  for (let e = 0; e < G.T.E; e++) { const [r, q, r2, q2] = Dots.ends(G.T, e); if (!G.e[e] || P.born[e] > t) line(g, X(q), Y(r), X(q2), Y(r2), w * .8, track()); }
  for (const e of G.m) { if (e < 0 || P.born[e] > t) continue; const [r, q, r2, q2] = Dots.ends(G.T, e), k = P.born[e] === undefined ? 1 : ease((t - P.born[e]) / .16), cl = col(P.who[e]); if (K.neon) { g.shadowColor = cl; g.shadowBlur = c * .16; } line(g, X(q), Y(r), X(q + (q2 - q) * k), Y(r + (r2 - r) * k), e === P.last ? w * 1.25 : w, cl); g.shadowBlur = 0; if (e === P.last) line(g, X(q), Y(r), X(q + (q2 - q) * k), Y(r + (r2 - r) * k), w * .3, 'rgba(255,255,255,.85)'); }
  const h = P.hov >= 0 ? P.hov : P.cur; if (h >= 0 && mine() && !G.e[h]) { const [r, q, r2, q2] = Dots.ends(G.T, h); g.globalAlpha = .55; line(g, X(q), Y(r), X(q2), Y(r2), w * 1.5, col(G.s)); g.globalAlpha = 1; }
  for (let r = 0; r <= n; r++) for (let q = 0; q <= n; q++) { g.beginPath(); g.arc(X(q), Y(r), c * .115, 0, 7); g.fillStyle = dot(); g.fill(); }
}
/** Знак на своей коробочке: крестик у красных, кольцо у синих — чтобы различать не только по цвету. */
function mark(g, x, y, r, s) { g.strokeStyle = K.neon ? col(s) : 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(2, r * .42); g.lineCap = 'round'; g.beginPath(); if (s) g.arc(x, y, Math.max(0, r * .95), 0, 7); else { g.moveTo(x - r * .8, y - r * .8); g.lineTo(x + r * .8, y + r * .8); g.moveTo(x + r * .8, y - r * .8); g.lineTo(x - r * .8, y + r * .8); } g.stroke(); }

const K = KuGame({
  id: 'dots', title: 'Точки и коробочки', sub: 'Соединяйте точки и замыкайте квадраты', color: '#e2685f', heroText: '#fff',
  rules: `<p>Игроки по очереди соединяют две соседние точки линией. Кто провёл четвёртую сторону квадрата, тот забирает его и <b>ходит ещё раз</b>.</p>
<p>Когда все линии проведены, побеждает тот, у кого больше коробочек.</p>
<p>Совет: не проводите третью сторону квадрата — его сразу заберут. Ближе к концу коробочки складываются в цепочки, и важно, кому придётся открыть первую длинную.</p>
<p>Ведите пальцем по полю: линия под ним подсвечивается и встаёт, когда отпустите. Передумали — уведите палец за край поля. Первый ход в следующей партии достаётся другому.</p>`, keys: 'С клавиатуры: стрелки выбирают линию, Enter — провести, U — отменить, P — пауза.',
  segs: [{ key: 'size', label: '', items: SIZES.map(n => [n, `${n}×${n}`]), def: 5 }, { key: 'lvl', label: '', items: Object.entries(LVL), def: 'easy' }],
  modes: [{ v: 'ai', title: 'С компьютером', sub: K => { const n = (K.data.wins || {})[K.opt.lvl] | 0; return n ? `побед на этом уровне: ${n}` : ''; } }, { v: 'duo', title: 'Вдвоём', sub: 'на одном телефоне' }],
  tools: [{ id: 'undo', icon: 'undo', title: 'Отменить', on: back }, { id: 'flag', icon: 'flag', title: 'Сдаться', on: giveUp }],
  net: { game: () => K.opt.size === 5 ? 'dots' : 'dots_' + K.opt.size, fits: id => roomSize(id) > 0, label: () => `${K.opt.size}×${K.opt.size}`, initial: () => ({ v: 1, n: netSize(), m: '' }), turn: r => r % 2, apply },
  start(mode, o) {
    job++; const s = o.load; let first = mode === 'net' ? (o.round - 1) % 2 : (K.data.first || {})[mode] === 1 ? 1 : 0, g = begin(mode === 'net' ? netSize() : K.opt.size, first), lvl = K.opt.lvl;
    if (mode === 'net') { const same = N && N.sess === K.net.sess; if (N) clearTimeout(N.t); N = { sess: K.net.sess, sent: 0, bad: 0, busy: false }; const l = !same && o.state && Dots.unpack(o.state.m); if (l && l.length) g = begin(g.n, first, l) || g; }      // вернулись в идущую партию
    if (s) { const l = Dots.unpack(s.m); g = l && begin(s.n, s.first, l); if (!g || g.over || mode === 'ai' && !LVL[s.lvl]) throw new Error('Испорченная партия'); lvl = s.lvl; }
    P = { me: mode === 'net' ? o.seat : mode === 'ai' ? 0 : -1, lvl, queue: [], wait: 0, cur: -1, hov: -1, hold: 0, idle: 0 }; reset(g); if (A) fitBoard();
    el('tool-undo').hidden = mode === 'net'; el('tool-flag').hidden = mode === 'duo'; if (mode === 'net') K.tip(G.s === P.me ? 'Вы ходите первым' : 'Первым ходит соперник'); else if (!G.m.length) K.tip('Нажмите между двумя точками', 5000); if (mode === 'ai' && G.s !== P.me) ask();
  },
  save: () => G.m.length && !G.over ? { n: G.n, first: G.first, m: Dots.pack(G.m), lvl: P.lvl } : null,
  step(dt) {
    if (G.over) return; if (P.queue.length && now >= P.hold && (P.wait -= dt) <= 0) { const s = G.s; if (!draw1(P.queue.shift())) P.queue = []; P.wait = .3; if (!P.queue.length) { K.keep(); if (!G.over && G.s === s) ask(); } }
    if (K.net && G.s !== P.me && (P.idle += dt) > 90) { P.idle = -1e9; K.tip('Соперник давно не ходит. Можно подождать или выйти: партия не засчитается', 7000); }
  },
  layout, draw, hover: (x, y) => { P.hov = mine() ? near(x, y) : -1; },
  down(x, y) { P.cur = -1; if (mine()) { P.hov = near(x, y); P.held = true; } }, move(x, y) { if (P.held) P.hov = near(x, y); }, up(x, y, id, off) { const e = P.hov, h = P.held; P.hov = -1; P.held = false; if (h && !off) place(e); },
  key(code) {
    if (code === 'KeyU' || code === 'Backspace') { back(); return true; } if (code === 'Enter' || code === 'Space') { place(P.cur); return true; }
    const D = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[code]; if (!D) return false; if (!mine()) return true;
    if (P.cur < 0) P.cur = P.kb >= 0 ? P.kb : G.T.H + (G.n >> 1) * (G.n + 1) + (G.n >> 1); else {      // вверх и вниз — через полклетки, влево и вправо — по своему ряду
      const [r, q, r2, q2] = Dots.ends(G.T, P.cur); let y = r + r2, x = q + q2; if (D[0]) { y += D[0]; x += x === 2 * G.n || y % 2 === 0 && x % 2 ? 0 : 1; if (y % 2 && x % 2) x += x > 2 * G.n - 1 ? -1 : (y & 2 ? 1 : -1); else if (!(y % 2) && !(x % 2)) x--; } else x += 2 * D[1];
      if (y >= 0 && x >= 0 && y <= 2 * G.n && x <= 2 * G.n && (x + y) % 2) P.cur = y % 2 ? G.T.H + (y >> 1) * (G.n + 1) + (x >> 1) : (y >> 1) * G.n + (x >> 1);
    }
    P.kb = P.cur; const [r, q, r2] = Dots.ends(G.T, P.cur); K.say(`${r === r2 ? 'Лежачая' : 'Стоячая'} линия, ряд ${r + 1}, место ${q + 1}, ${G.e[P.cur] ? 'занята' : 'свободна'}`); return true;
  },
  hero(g, w, h, t, Z) {
    const bg = g.createLinearGradient(0, 0, 0, h); (K.neon ? ['#0a0d28', '#28133a'] : K.dark ? ['#5b4b96', '#2a2350'] : ['#8d7fd6', '#6a5cb8']).forEach((c, i) => bg.addColorStop(i, c)); g.fillStyle = bg; g.fillRect(0, 0, w, h); if (Z.h < 44 || Z.w < 120) return;
    // три ряда точек: линии проводятся по одной, квадраты закрашиваются
    const rows = Z.h < 120 ? 1 : 2, c = Math.min(Z.h / (rows + .9), Z.w / 4.9, 110), cols = Math.min(5, Math.floor(Z.w / c - .9)), x0 = Z.x + (Z.w - cols * c) / 2, y0 = Z.y + (Z.h - rows * c) / 2, X = q => x0 + q * c, Y = r => y0 + r * c, u = K.calm ? 6 : t % 9;
    K.round(g, x0 - c * .42, y0 - c * .42, (cols + .84) * c, (rows + .84) * c, c * .3); g.fillStyle = K.neon ? '#0d1030' : K.dark ? '#cfc8f0' : '#e2dcfb'; g.fill(); for (let r = 0; r <= rows; r++) line(g, X(0), Y(r), X(cols), Y(r), c * .1, track()); for (let q = 0; q <= cols; q++) line(g, X(q), Y(0), X(q), Y(rows), c * .1, track());
    const L = [[0, 1, 0, 2, 0], [0, 1, 1, 1, 1], [1, 1, 1, 2, 0], [0, 2, 1, 2, 0], [0, 2, 0, 3, 0], [1, 2, 1, 3, 1], [0, 3, 1, 3, 1], [rows, 0, rows, 1, 0]], F = [[0, 1, 0, 3], [0, 2, 1, 6]], k = i => Math.max(0, Math.min(1, (u - .4 - i * .75) / .25)); g.globalAlpha = u > 8.4 ? (9 - u) / .6 : 1; const al = g.globalAlpha;
    for (const [r, q, s, i] of F) { const z = k(i + .4); if (!z) continue; g.globalAlpha = al * z * (K.neon ? .34 : .62); g.fillStyle = col(s); g.fillRect(X(q), Y(r), c, c); g.globalAlpha = al; mark(g, X(q + .5), Y(r + .5), c * .15 * z, s); }
    L.forEach(([r, q, r2, q2, s], i) => { const z = k(i); if (z) line(g, X(q), Y(r), X(q + (q2 - q) * z), Y(r + (r2 - r) * z), c * .14, col(s)); }); g.globalAlpha = 1; for (let r = 0; r <= rows; r++) for (let q = 0; q <= cols; q++) { g.beginPath(); g.arc(X(q), Y(r), c * .12, 0, 7); g.fillStyle = dot(); g.fill(); }
  }
});
document.querySelector('[data-seg=size]').setAttribute('aria-label', 'Размер поля'); document.querySelector('[data-seg=lvl]').setAttribute('aria-label', 'Уровень компьютера');
K.ready();
