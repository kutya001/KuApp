'use strict';
/* Шашки: доска, ход пальцем и с клавиатуры, компьютер, двое на одном телефоне и по сети.
 * Партия целиком — это запись ходов (rules.js): из неё берутся позиция, ничьи, отмена, сохранение и состояние комнаты { v: 1, m: 'kg,8d,…' }. */
const C = Checkers, LVL = { easy: 'Легко', mid: 'Средне', hard: 'Трудно', master: 'Мастер' };
let G = C.game(), P = null, N = null, A = null, V = null, lastT = 0, job = 0, worker = null, main = null;
const el = id => document.getElementById(id), cap1 = s => s[0].toUpperCase() + s.slice(1);

/* ── Компьютер: в фоновом потоке, а если его нет — коротко на месте ── */
function ask() {
  const id = ++job, old = [], g = C.game(); for (const c of G.m) { old.push([Array.from(g.b), g.s]); C.play(g, g.legal.find(m => C.code(m) === c)); }
  const p = { b: Array.from(G.b), s: G.s, calm: G.calm, old: old.slice(-G.calm - 1) }; P.reply = null; P.wait = .45;
  const here = () => { worker = null; main = main || makeCheckersAI(C); setTimeout(() => { if (id === job) P.reply = main.think(p, P.lvl, null, 120).c; }, 60); };
  if (worker === null) try { worker = new Worker(URL.createObjectURL(new Blob([`const A=(${makeCheckersAI})((${makeCheckers})());onmessage=e=>postMessage([e.data[0],A.think(e.data[1],e.data[2]).c])`], { type: 'text/javascript' }))); } catch (e) { worker = false; }
  if (!worker) return here(); worker.onmessage = e => { if (e.data[0] === job && P) P.reply = e.data[1]; }; worker.onerror = () => { worker = false; if (id === job) here(); }; worker.postMessage([id, p, P.lvl]);
}

/* ── Ход ── */
const mine = () => K.on && !G.over && !P.anim && (P.me === 0 || G.s === P.me);
const fits = () => G.legal.filter(m => m.f === P.sel && P.pfx.every((q, i) => m.p[i] === q));
const kind = m => m.f + '>' + m.t + ':' + m.c.slice().sort((a, b) => a - b);
function commit(m) {
  const pts = [m.f, ...m.p], b = Array.from(G.b), from = P.pfx.length; P.anim = { pts, c: m.c, val: m.c.map(i => b[i]), v: b[m.f], i: from, k: 0, end: 0 }; P.seen = b; P.sel = -1; P.pfx = []; P.drag = null;
  C.play(G, m); P.last = pts; K.tip(''); K.say(`${G.s > 0 ? 'Чёрные' : 'Белые'}: ${C.name(m.f)}${m.c.length ? ' бьёт до ' : ' — '}${C.name(m.t)}`); K.keep();
  if (K.net) send(); else if (P.me && !G.over && G.s !== P.me) ask();
}
function step1(q) {                                                    // шаг игрока на поле q: часть серии взятий или весь ход
  const l = fits(), n = P.pfx.length; let next = l.filter(m => m.p[n] === q);
  if (!next.length) { next = l.filter(m => m.t === q); if (!next.length || new Set(next.map(kind)).size > 1) return false; }      // нажали сразу на последнее поле серии
  if (new Set(next.map(kind)).size === 1) { commit(next[0]); return true; }
  const m = next[0], v = P.pfx.length && C.row(P.pfx[n - 1]) === (G.s > 0 ? 0 : 7) ? 2 * G.s : G.b[P.sel]; P.pfx.push(q); P.hop = { a: n ? P.pfx[n - 1] : P.sel, b: q, v, k: 0 }; P.gone = m.c.slice(0, n + 1); knock(true); return true;
}
function pick(q, quiet) {
  if (!mine()) return false; const own = q >= 0 && G.b[q] * G.s > 0;
  if (P.pfx.length) { if (!step1(q) && !quiet) { K.tip('Серию нужно закончить: нажмите на подсвеченное поле'); K.tone('bad'); } return true; }
  if (P.sel >= 0 && q !== P.sel && q >= 0 && !own && step1(q)) return true;
  if (own && G.legal.some(m => m.f === q)) { P.sel = q; K.tone('tap'); K.buzz(6); return true; }
  if (own && !quiet) { K.tip(G.legal[0].c.length ? 'Бить обязательно: ходите одной из подсвеченных шашек' : 'Этой шашке ходить некуда'); K.tone('bad'); } if (!own || !quiet) P.sel = -1; return false;
}
const knock = hit => { K.noise(.07, hit ? 900 : 620, .32); K.tone(hit ? 170 : 210, .07, 'triangle', .16); K.buzz(hit ? 18 : 8); };
function back() {
  if (P.pfx.length) { P.pfx = []; P.gone = []; P.hop = null; P.sel = -1; return; } if (P.anim || K.net) return;
  const n = P.me ? G.s === P.me ? 2 : 1 : 1; if (G.m.length < n) return K.tip('Отменять пока нечего'); job++; P.reply = null; G = C.replay(G.m.slice(0, -n)); const m = G.m[G.m.length - 1]; P.last = m ? [...m].map(c => parseInt(c, 32)) : []; P.sel = -1; K.tone('tap'); K.keep(); if (P.me && G.s !== P.me) ask();
}
async function giveUp() {
  if (!mine()) return K.tip('Сдаться можно в свой ход'); const g = G, n = G.m.length; if (!await KuArcade.confirm('Партия закончится поражением.', { title: 'Сдаться?', ok: 'Сдаться', cancel: 'Играть дальше', danger: true })) return;
  if (g !== G || G.over || G.m.length !== n) return; P.pfx = []; P.sel = -1; C.resign(G); if (K.net) send();
}
function done() {
  if (K.ended) return; const n = Math.ceil(G.m.length / 2), why = cap1(G.why), base = { sub: G.why === 'сдача' ? '' : why, view: true, stats: [['ходов', n]] };
  if (K.net) return K.finish({ ...base, net: G.win ? seat(G.win) : -1, sub: G.why === 'сдача' ? G.win === P.me ? 'Соперник сдался' : 'Вы сдались' : why });
  if (!P.me) return K.finish({ ...base, quiet: true, title: G.win ? G.win > 0 ? 'Победили белые' : 'Победили чёрные' : 'Ничья' });
  const w = K.data.wins = { ...K.data.wins }; if (G.win === P.me) w[P.lvl] = (w[P.lvl] | 0) + 1; K.finish({ ...base, win: G.win ? G.win === P.me : null, draw: !G.win, title: G.win ? '' : 'Ничья', mode: P.lvl, stats: [...base.stats, ['побед: ' + LVL[P.lvl].toLowerCase(), w[P.lvl] | 0]] });
}

/* ── По сети. Белыми начинает создатель, дальше стороны меняются: место белых — (раунд − 1) % 2 ── */
const seat = s => s > 0 ? N.w : 1 - N.w, pack = () => ({ v: 1, m: G.m.join(',') });
/** Отправить свои ходы. Связь оборвалась — повторяем, пока сервер не ответит: ход остаётся на доске. */
function send() {
  const n = K.net, q = N, len = G.m.length; if (!n || q.busy || len <= q.sent) return; q.busy = true; clearTimeout(q.t);
  n.sess.move(pack(), G.over ? n.seat : seat(G.s), G.m[len - 1], G.over).then(() => { q.busy = false; q.bad = 0; q.sent = Math.max(q.sent, len); }, e => {
    q.busy = false; if (K.net !== n || N !== q) return; if (/не найдена|не участник/i.test(e.message)) return stop('Комната закрылась', 'Партия не засчитана.'); q.bad++;
    n.sess.refresh().then(() => { if (K.net === n && N === q) q.t = setTimeout(send, 1500); });
  });
}
function stop(title, text) { K.menu(); KuArcade.alert(text, { title, ok: 'Понятно' }); }
/** Пришло состояние комнаты. Верим только записи, которая продолжает нашу ходами соперника по правилам. */
function apply(st, room) {
  const list = st && st.v === 1 && typeof st.m === 'string' && st.m.length < 12000 ? st.m ? st.m.split(',') : [] : null, R = list && C.replay(list), open = room.status !== 'closed', n = list ? list.length : 0;
  let ok = !!R && (!open || R.over === (room.status === 'finished') && (R.over || room.turn === seat(R.s))); for (let i = 0; ok && i < Math.min(n, G.m.length); i++) ok = list[i] === G.m[i];
  for (let i = G.m.length; ok && i < n; i++) ok = (i % 2 ? -1 : 1) !== P.me; if (!ok) return stop('Партия остановлена', 'Соперник прислал ход не по правилам. Партия не засчитана.');
  N.sent = Math.max(N.sent, n); N.bad = 0; for (const c of list.slice(G.m.length)) { P.idle = 0; if (c === '-') { C.resign(G); break; } commit(G.legal.find(m => C.code(m) === c)); }
  if (G.over && N.sent >= G.m.length && (document.hidden || !open)) { P.anim = null; done(); } else if (open) send();
}

/* ── Вид ── */
const DARK = '#3a2519', LIGHT = '#f0dcb8';
function layout(a) {
  A = a; const wide = a.w > a.h * 1.15, S = Math.floor(wide ? Math.min(a.h - 10, a.w - 190, 760) : Math.min(a.w - 8, a.h - 100, 760)), f = Math.max(13, S * .042), side = wide ? Math.min(230, a.w - S - 24) : 0;
  const x = wide ? a.x + (a.w - S - side - 14) / 2 + side + 14 : a.x + (a.w - S) / 2, y = a.y + (a.h - S) / 2;
  V = { S, f, x, y, c: (S - 2 * f) / 8, wide, side, px: wide ? x - side - 14 : x, pw: wide ? side : S, board: canvas(S, S, g => board(g, S, f)) }; V.s = {}; for (const v of [1, 2, -1, -2]) V.s[v] = canvas(V.c * 1.3, V.c * 1.3, g => man(g, V.c * .65, V.c * .65, V.c, v));
}
function canvas(w, h, draw) { const r = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'); c.width = Math.ceil(w * r); c.height = Math.ceil(h * r); const g = c.getContext('2d'); g.scale(r, r); draw(g); c.w = c.width / r; c.h = c.height / r; return c; }
/** Доска: рама, поля с волокнами дерева. Узор от номера поля, чтобы при перерисовке не прыгал. */
function board(g, S, f) {
  const c = (S - 2 * f) / 8, neon = K.neon, gr = g.createLinearGradient(0, 0, S, S); if (neon) { gr.addColorStop(0, '#1a1330'); gr.addColorStop(1, '#0c1026'); } else { gr.addColorStop(0, '#8a5630'); gr.addColorStop(.5, '#6f4224'); gr.addColorStop(1, '#5a341b'); }
  K.round(g, 0, 0, S, S, f * .8); g.fillStyle = gr; g.fill(); g.save(); g.clip(); if (!neon) grain(g, 0, 0, S, S, K.rnd(7), 'rgba(40,18,6,.16)', S / 9); g.restore();
  if (neon) { K.round(g, 1.5, 1.5, S - 3, S - 3, f * .7); g.strokeStyle = '#ffb454'; g.lineWidth = 2; g.stroke(); }
  for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) {
    const dark = r + q & 1, x = f + q * c, y = f + r * c, rnd = K.rnd(r * 8 + q + 31); g.save(); g.beginPath(); g.rect(x, y, c + .5, c + .5); g.clip(); g.fillStyle = neon ? dark ? '#191f45' : '#0d1129' : dark ? K.mix('#94603a', (rnd() - .5) * .12) : K.mix('#ecd2a4', (rnd() - .5) * .07); g.fillRect(x, y, c + 1, c + 1);
    if (!neon) grain(g, x, y, c, c, rnd, dark ? 'rgba(52,24,8,.2)' : 'rgba(140,90,40,.16)', c / 5.5); g.restore();
  }
  g.strokeStyle = neon ? 'rgba(125,249,255,.35)' : 'rgba(35,16,6,.65)'; g.lineWidth = neon ? 1 : 1.5; g.strokeRect(f - .5, f - .5, S - 2 * f + 1, S - 2 * f + 1);
}
function grain(g, x, y, w, h, r, color, gap) { g.strokeStyle = color; for (let i = r() * gap; i < h + gap; i += gap * (.5 + r() * .9)) { const a = r() * 6, k = gap * .2; g.lineWidth = .6 + r() * 1.3; g.beginPath(); for (let j = 0; j <= 6; j++) { const yy = y + i + Math.sin(a + j * .7) * k; j ? g.lineTo(x + w * j / 6, yy) : g.moveTo(x, yy); } g.stroke(); } }
/** Шашка: бортик, верх с кольцами; у дамки — корона. */
function man(g, x, y, c, v) {
  const w = v > 0, king = Math.abs(v) === 2, R = c * .4, h = c * .1, circle = (yy, r, f) => { g.beginPath(); g.arc(x, yy, r, 0, 7); g.fillStyle = f; g.fill(); };
  if (K.neon) { const col = w ? '#7df9ff' : '#ff6ad5'; circle(y, R, w ? '#0f3a4a' : '#43123c'); g.lineWidth = Math.max(2, c * .055); g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = c * .16; g.stroke(); g.shadowBlur = 0; g.lineWidth = Math.max(1, c * .025); g.globalAlpha = .7; g.beginPath(); g.arc(x, y, R * .68, 0, 7); g.stroke(); g.globalAlpha = 1; if (king) crown(g, x, y, R * .56, '#ffd84a'); return; }
  circle(y + h * 1.5, R * 1.03, 'rgba(30,12,4,.35)'); const s = g.createLinearGradient(x - R, 0, x + R, 0), e = w ? ['#c49c67', '#ead2a5', '#a87d4b'] : ['#1a0f0a', '#543627', '#120a06']; e.forEach((q, i) => s.addColorStop(i / 2, q)); circle(y + h * .75, R, s); g.fillRect(x - R, y - h * .4, 2 * R, h * 1.15);
  const t = g.createRadialGradient(x - R * .4, y - h - R * .5, R * .1, x, y - h * .4, R * 1.15); w ? (t.addColorStop(0, '#fffaf0'), t.addColorStop(.6, LIGHT), t.addColorStop(1, '#d9b884')) : (t.addColorStop(0, '#7b5540'), t.addColorStop(.55, DARK), t.addColorStop(1, '#23140c')); circle(y - h * .4, R, t);
  for (const [k, a] of [[.8, .5], [.55, .4]]) { if (king && k < .6) continue; g.beginPath(); g.arc(x, y - h * .4, R * k, 0, 7); g.strokeStyle = w ? `rgba(130,84,36,${a})` : `rgba(226,178,136,${a})`; g.lineWidth = Math.max(1, c * .025); g.stroke(); }
  if (king) crown(g, x, y - h * .4, R * .56, w ? '#b3541e' : '#ffcf5c');
}
function crown(g, x, y, r, col) { g.beginPath(); [[-1, .7], [-1.05, -.45], [-.45, .1], [0, -.85], [.45, .1], [1.05, -.45], [1, .7]].forEach(([a, b], i) => i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r)); g.closePath(); g.fillStyle = col; g.fill(); }
const flip = () => P.me < 0, pos = i => { let r = C.row(i), c = C.col(i); if (flip()) { r = 7 - r; c = 7 - c; } return [V.x + V.f + (c + .5) * V.c, V.y + V.f + (r + .5) * V.c]; };
const square = (x, y) => { let c = Math.floor((x - V.x - V.f) / V.c), r = Math.floor((y - V.y - V.f) / V.c); if (flip()) { r = 7 - r; c = 7 - c; } return C.at(r, c); };
const put = (g, v, x, y, k = 1) => { const s = V.s[v], w = s.w * k; g.drawImage(s, x - w / 2, y - w / 2, w, w); };
function cut(g, s, w, size) { g.font = `600 ${size}px Rubik,system-ui,sans-serif`; if (g.measureText(s).width <= w) return s; while (s && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
/** Плашка игрока: имя и сколько шашек он побил. */
function strip(g, side, y, h) {
  const x = V.px, w = V.pw, on = !G.over && G.s === side, r = 11, n = 12 - (P.seen || G.b).reduce((a, v) => a + (v * side < 0 ? 1 : 0), 0), nm = P.me === 0 ? side > 0 ? 'Белые' : 'Чёрные' : side === P.me ? 'Вы' : K.net ? K.foeName() : 'Компьютер';
  K.round(g, x, y, w, h, 12); g.fillStyle = K.pal.surface; g.fill(); g.lineWidth = on ? 2.5 : 1; g.strokeStyle = on ? K.neon ? '#ffb454' : K.dark ? '#d99a5c' : K.o.color : K.pal.border; g.stroke();
  const s = V.s[side]; g.drawImage(s, x + 8, y + (V.wide ? 6 : h / 2 - 15), 30, 30); const room = V.wide ? w - 52 : w * .5 - 44; K.text(g, cut(g, nm, room, 16), x + 44, y + (V.wide ? 22 : h / 2 + 1), 16, K.pal.text, 'left');
  const x0 = V.wide ? x + 18 : x + w - 16, y0 = V.wide ? y + 52 : y + h / 2, gap = V.wide ? Math.min(15, (w - 36) / 11) : Math.min(13, (w * .5 - 24) / 11); for (let i = 0; i < n; i++) { const m = V.s[-side]; g.drawImage(m, (V.wide ? x0 + i * gap : x0 - i * gap) - r, y0 - r, 2 * r, 2 * r); }
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - lastT)); lastT = t; g.fillStyle = K.pal.bg; g.fillRect(0, 0, A.W, A.H); tick(dt);
  const me = P.me || 1; if (V.wide) { strip(g, -me, V.y, 74); strip(g, me, V.y + V.S - 74, 74); } else { const h = 40; strip(g, -me, V.y - h - 6, h); strip(g, me, V.y + V.S + 6, h); }
  g.drawImage(V.board, V.x, V.y, V.S, V.S); const fs = Math.max(10, V.f * .62), ink = K.neon ? '#ffcf8f' : '#f3dcb6';
  for (let i = 0; i < 8; i++) { const c = 'abcdefgh'[flip() ? 7 - i : i], r = flip() ? i + 1 : 8 - i, p = V.f + (i + .5) * V.c; K.text(g, c, V.x + p, V.y + V.S - V.f / 2 + .5, fs, ink); K.text(g, r, V.x + V.f / 2, V.y + p, fs, ink); }
  const c = V.c, fill = (i, col) => { const [x, y] = pos(i); g.fillStyle = col; g.fillRect(x - c / 2, y - c / 2, c, c); }, my = mine(), a = P.anim, must = my && G.legal[0].c.length > 0, hot = K.neon ? '#ffe066' : '#ffd45e';
  for (const i of P.last) fill(i, K.neon ? 'rgba(255,224,102,.16)' : 'rgba(255,214,80,.3)'); if (my && P.sel >= 0) fill(P.sel, K.neon ? 'rgba(120,255,170,.25)' : 'rgba(120,200,90,.5)');
  const ring = (i, col, w) => { const [x, y] = pos(i); g.beginPath(); g.arc(x, y, c * .46, 0, 7); g.strokeStyle = col; g.lineWidth = w; g.stroke(); };
  if (my && P.sel < 0) for (const i of new Set(G.legal.map(m => m.f))) { g.globalAlpha = must ? .75 + (K.calm ? 0 : .25 * Math.sin(t * 5)) : .5; ring(i, hot, must ? 3.5 : 2); g.globalAlpha = 1; }
  const at = P.pfx.length ? P.pfx[P.pfx.length - 1] : P.sel, skip = a ? a.pts[a.pts.length - 1] : P.sel;
  for (let i = 0; i < 32; i++) { if (!G.b[i] || i === skip && (a || P.sel >= 0)) continue; g.globalAlpha = P.pfx.length && P.gone.includes(i) ? .35 : 1; put(g, G.b[i], ...pos(i)); g.globalAlpha = 1; }
  if (my && P.sel >= 0) for (const i of new Set(fits().map(m => m.p[P.pfx.length]))) { const [x, y] = pos(i); g.beginPath(); g.arc(x, y, c * .17, 0, 7); g.fillStyle = K.neon ? '#7dffaf' : '#7fd35c'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(10,40,10,.55)'; g.stroke(); }
  if (a) {                                                             // побитые стоят до конца серии, потом исчезают
    a.c.forEach((i, n) => { const past = n < a.i || n === a.i && a.k > .5; g.globalAlpha = a.end ? Math.max(0, .5 * (1 - a.end)) : past ? .5 : 1; put(g, a.val[n], ...pos(i), a.end ? 1 - a.end * .4 : 1); g.globalAlpha = 1; });
    const far = G.s > 0 ? 7 : 0, v = Math.abs(a.v) === 1 && a.pts.slice(1, a.i + 1).some(i => C.row(i) === far) ? 2 * a.v : a.v; fly(g, v, a.pts[a.i], a.pts[Math.min(a.i + 1, a.pts.length - 1)], a.k, a.c.length);
  } else if (P.sel >= 0) { const h = P.hop, v = h ? h.v : G.b[P.sel]; if (P.drag) put(g, v, P.drag.x, P.drag.y - c * .15, 1.2); else if (h && h.k < 1) fly(g, v, h.a, h.b, h.k, true); else put(g, h && C.row(at) === (G.s > 0 ? 0 : 7) ? 2 * G.s : v, ...pos(at), 1.08); }
  if (P.cur >= 0 && my) { const [x, y] = pos(P.cur); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(x - c / 2 + 2, y - c / 2 + 2, c - 4, c - 4); }
}
function fly(g, v, from, to, k, hop) { const p = pos(from), q = pos(to), e = k * k * (3 - 2 * k), up = hop && !K.calm ? Math.sin(Math.PI * e) : 0; put(g, v, p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e - up * V.c * .38, 1 + up * .16); }
function tick(dt) {
  const a = P.anim, sp = K.calm ? 9 : 1; if (P.hop) P.hop.k = Math.min(1, P.hop.k + dt / .2 * sp);
  if (a) {
    if (a.i < a.pts.length - 1) { const far = Math.abs(C.row(a.pts[a.i]) - C.row(a.pts[a.i + 1])); a.k += dt / (a.c.length ? .2 + far * .025 : .13 + far * .035) * sp; if (a.k >= 1) { a.k = 0; a.i++; knock(a.c.length); if (a.i === a.pts.length - 1) { if (Math.abs(a.v) === 1 && Math.abs(G.b[a.pts[a.i]]) === 2) K.tone('good'); if (!a.c.length) P.anim = null; } } }
    else { a.end += dt / .18 * sp; if (a.end >= 1) P.anim = null; }
  } if (!P.anim) P.seen = null;
  if (G.over && !P.anim && !K.ended && (!K.net || N.sent >= G.m.length)) done();
}
function status() {
  const me = P.me, my = !G.over && (!me || G.s === me), off = K.net && (N.bad || K.net.sess.lastError); let b = G.over ? 'Конец партии' : !me ? G.s > 0 ? 'Ход белых' : 'Ход чёрных' : my ? 'Ваш ход' : K.net ? 'Ход соперника' : 'Думает…'; if (my && G.legal[0].c.length && !P.anim) b = me ? 'Ваш ход: надо бить' : b + ': бить';
  const s = off ? 'нет связи, повторяем…' : K.net ? 'по сети' : me ? 'компьютер: ' + LVL[P.lvl].toLowerCase() : 'вдвоём'; if (b + s !== P.st) { P.st = b + s; K.pill(b, s); }
}

const K = KuGame({
  id: 'checkers', title: 'Шашки', sub: 'С компьютером, вдвоём и по сети', color: '#a9743f', heroText: '#fff3de',
  rules: `<p>Простая шашка ходит вперёд по диагонали на одно поле, дамка — на любое расстояние. Белые начинают.</p>
<p><b>Бить обязательно.</b> Простая бьёт и вперёд, и назад. Если после взятия можно бить ещё, серию нужно закончить. Когда взятий несколько, выбирайте любое — не обязательно самое большое. Побитые шашки снимаются после хода, дважды через одну прыгать нельзя.</p>
<p>Дошли до последнего ряда — шашка стала дамкой. Если это случилось посреди серии, дальше она бьёт как дамка.</p>
<p><b>Победа</b> — у соперника не осталось шашек или ему некуда ходить.</p>
<p><b>Ничья</b> — одна и та же позиция с тем же ходом повторилась трижды, или каждый сделал по 15 ходов подряд только дамками и никто ничего не побил. Поэтому три дамки против одной на большой дороге — тоже ничья, если за 15 ходов её не поймать.</p>
<p>Нажмите на подсвеченную шашку и на поле с точкой или перетащите её. По сети стороны меняются каждую партию.</p>`, keys: 'С клавиатуры: стрелки выбирают поле, Enter — взять и поставить шашку, U — отменить, P — пауза.',
  segs: [{ key: 'lvl', label: '', items: Object.entries(LVL), def: 'easy' }, { key: 'side', label: '', items: [['w', 'Белые'], ['b', 'Чёрные'], ['r', 'Случайно']], def: 'w' }],
  modes: [{ v: 'ai', title: 'С компьютером', sub: K => { const n = (K.data.wins || {})[K.opt.lvl] | 0; return n ? `побед на этом уровне: ${n}` : ''; } }, { v: 'duo', title: 'Вдвоём', sub: 'на одном телефоне' }],
  tools: [{ id: 'undo', icon: 'undo', title: 'Отменить', on: back }, { id: 'flag', icon: 'flag', title: 'Сдаться', on: giveUp }],
  net: { game: () => 'checkers', label: () => '', initial: () => ({ v: 1, m: '' }), turn: r => r % 2, apply },
  start(mode, o) {
    job++; const s = o.load; let g = C.game(), me = 0, lvl = K.opt.lvl;
    if (mode === 'net') { const same = N && N.sess === K.net.sess; if (N) clearTimeout(N.t); N = { sess: K.net.sess, w: (o.round - 1) % 2, sent: 0, bad: 0, busy: false }; me = o.seat === N.w ? 1 : -1; if (!same && o.state && typeof o.state.m === 'string' && o.state.m) g = C.replay(o.state.m.split(',')) || g; }      // вернулись в идущую партию
    else if (mode === 'ai') me = K.opt.side === 'w' ? 1 : K.opt.side === 'b' ? -1 : Math.random() < .5 ? 1 : -1;
    if (s) { g = typeof s.m === 'string' ? C.replay(s.m.split(',')) : null; if (!g || g.over || mode === 'ai' && (!LVL[s.lvl] || Math.abs(s.me) !== 1)) throw new Error('Испорченная партия'); if (mode === 'ai') { me = s.me; lvl = s.lvl; } }
    const m = g.m[g.m.length - 1]; G = g; P = { me, lvl, sel: -1, pfx: [], gone: [], hop: null, last: m && m !== '-' ? [...m].map(c => parseInt(c, 32)) : [], anim: null, reply: null, wait: 0, cur: -1, drag: null, st: '', idle: 0, seen: null };
    el('tool-undo').hidden = mode === 'net'; el('tool-flag').hidden = mode === 'duo'; status(); if (mode === 'net') K.tip(me > 0 ? 'Вы играете белыми и начинаете' : 'Вы играете чёрными'); else if (!G.m.length) K.tip('Нажмите на шашку, потом на поле с точкой', 5000);
    if (mode === 'ai' && G.s !== me) ask();
  },
  save: () => G.m.length && !G.over ? { m: G.m.join(','), me: P.me, lvl: P.lvl } : null,
  step(dt) {
    status(); if (P.anim || G.over) return; if (P.reply && (P.wait -= dt) <= 0) { const m = G.legal.find(q => C.code(q) === P.reply); P.reply = null; if (m) commit(m); }
    if (K.net && G.s !== P.me && (P.idle += dt) > 90) { P.idle = -1e9; K.tip('Соперник давно не ходит. Можно подождать или выйти: партия не засчитается', 7000); }
  },
  layout, draw,
  down(x, y) { P.cur = -1; const q = square(x, y), sel = P.sel, had = P.pfx.length; P.tap = { x, y, q }; pick(q); if (P.sel >= 0 && !P.pfx.length && P.sel === q) { P.tap.grab = true; P.tap.again = sel === q; } else if (had) P.tap = null; },
  move(x, y) { const p = P.tap; if (!p || !p.grab || !mine()) return; if (!P.drag && Math.hypot(x - p.x, y - p.y) < 9) return; P.drag = { x, y }; },
  up(x, y, id, off) { const p = P.tap, d = P.drag; P.tap = P.drag = null; if (!p || !p.grab || !mine()) return; if (d) { const q = square(x, y); if (!off && q >= 0 && q !== P.sel) pick(q, true); } else if (p.again) P.sel = -1; },
  key(code) {
    const D = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[code]; if (code === 'KeyU' || code === 'Backspace') { if (!K.net) back(); return true; }
    if (D) { if (!mine()) return true; if (P.cur < 0) P.cur = G.legal[0].f; else { const s = flip() ? -1 : 1; let r = C.row(P.cur) + D[0] * s, c = C.col(P.cur) + D[1] * 2 * s; if (D[0]) c += c % 2 && c > 0 || c > 6 ? -1 : 1; const q = C.at(r, c); if (q >= 0) P.cur = q; } const v = G.b[P.cur]; K.say(C.name(P.cur) + ', ' + (v ? (Math.abs(v) === 2 ? 'дамка ' : 'шашка ') + (v > 0 ? 'белая' : 'чёрная') : 'пусто')); return true; }
    if (code === 'Enter' || code === 'Space') { if (P.cur >= 0) P.cur === P.sel && !P.pfx.length ? P.sel = -1 : pick(P.cur); return true; } return false;
  },
  hero(g, w, h, t, Z) {
    const bg = g.createLinearGradient(0, 0, 0, h); (K.neon ? ['#0b0f26', '#241338'] : K.dark ? ['#4a2f1d', '#1f130b'] : ['#b98250', '#6d4325']).forEach((c, i) => bg.addColorStop(i, c)); g.fillStyle = bg; g.fillRect(0, 0, w, h); if (Z.h < 44 || Z.w < 120) return;
    // кусок доски: белая бьёт чёрную, та появляется снова
    const rows = Z.h < 110 ? 3 : Z.h < 230 ? 4 : 5, c = Math.min(Z.h / rows, Z.w / 5, 92), cols = Math.min(8, Math.floor(Z.w / c)), x0 = Z.x + (Z.w - cols * c) / 2, y0 = Z.y + (Z.h - rows * c) / 2, XY = (r, q) => [x0 + (q + .5) * c, y0 + (r + .5) * c];
    g.save(); K.round(g, x0, y0, cols * c, rows * c, c * .16); g.clip(); for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const d = r + q & 1, rnd = K.rnd(r * 9 + q + 5), x = x0 + q * c, y = y0 + r * c; g.save(); g.beginPath(); g.rect(x, y, c + .6, c + .6); g.clip(); g.fillStyle = K.neon ? d ? '#1c2350' : '#0e1230' : d ? '#94603a' : '#ecd2a4'; g.fillRect(x, y, c + 1, c + 1); if (!K.neon) grain(g, x, y, c, c, rnd, d ? 'rgba(52,24,8,.2)' : 'rgba(140,90,40,.16)', c / 5); g.restore(); } g.restore();
    const u = t % 3.6, k = Math.max(0, Math.min(1, (u - 1) / .55)), e = k * k * (3 - 2 * k), q0 = rows % 2 ? 1 : 0, R0 = rows - 1, qa = (R0 + q0) & 1 ? q0 : q0 + 1, a = XY(R0, qa), b = XY(R0 - 2, qa + 2), m = XY(R0 - 1, qa + 1), up = Math.sin(Math.PI * e);
    for (let q = cols - 1, n = 0; q > qa + 2; q--) if ((R0 - 2 + q) % 2 && R0 >= 2) man(g, ...XY(R0 - 2, q), c, n++ % 2 ? -2 : -1); for (let q = cols - 1; q > qa + 1; q--) if ((R0 + q) % 2) man(g, ...XY(R0, q), c, q === cols - 1 || q === cols - 2 ? 2 : 1);
    g.globalAlpha = k < .5 ? Math.min(1, u * 2.5) : Math.max(0, 1 - (k - .5) * 2); if (g.globalAlpha) man(g, ...m, c, -1); g.globalAlpha = u > 3.2 ? (3.6 - u) / .4 : Math.min(1, u * 2.5); man(g, a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e - up * c * .3, c * (1 + up * .12), 1); g.globalAlpha = 1;
  }
});
document.querySelector('[data-seg=lvl]').setAttribute('aria-label', 'Уровень компьютера'); document.querySelector('[data-seg=side]').setAttribute('aria-label', 'Ваш цвет');
K.ready();
