'use strict';
/* Многоцветное заполнение: соединить пары точек, занять всё поле. Уровни — levels.js, проверки — logic.js.
 * G: { n — уровень, F — поле, L — линия каждого цвета, cur — какую ведём, base — линии до начала движения, at — когда закрашена клетка, hist, hints, k — решено в гонке, set, cx — клетка клавиатуры }. */
const COL = ['#e8514f', '#3d8bf2', '#f3c433', '#2fb574', '#9a63e6', '#f2893a', '#38c6d9', '#ef7fbd', '#a9825f'];
let G = null, A = null, S = 40, X = 0, Y = 0, now = 0, last = null;

const copy = L => L.map(l => l.slice());
function open(n) { const s = LEVELS[n - 1]; if (!s) throw new Error('Нет такого уровня'); G.n = n; G.F = Flow.parse(s); G.L = G.F.sol.map(() => []); G.at = {}; G.hist = []; G.won = 0; G.cur = -1; G.base = null; G.cx = -1; G.join = {}; pill(); }
const joined = () => G.L.filter((l, i) => Flow.whole(G.F, l, i)).length;
function pill() { if (!K.race) K.pill(Math.round(Flow.filled(G.F, G.L) / G.F.N ** 2 * 100) + '%', `ур. ${G.n} · пар ${joined()} из ${G.F.k}`); }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const note = L => { const u = G.hist[G.hist.length - 1]; if (!u || !same(u, L)) G.hist.push(copy(L)); if (G.hist.length > 60) G.hist.shift(); };
const owner = c => G.L.findIndex(l => l.includes(c));

/** Чужие линии укорачиваются там, где через них прошли; пока палец не отпущен, можно вернуться — они восстановятся. */
function cut() {
  const mine = new Set(G.L[G.cur]); G.L = G.base.map((l, i) => { if (i === G.cur) return G.L[i]; const hit = l.findIndex(c => mine.has(c)); if (hit < 0) return l.slice(); let end = l.length; while (!mine.has(l[end - 1])) end--; const a = l.slice(0, hit), b = Flow.whole(G.F, l, i) ? l.slice(end).reverse() : []; const r = b.length > a.length ? b : a; return r.length > 1 ? r : []; });
}
/** Взяться за клетку: точка начинает линию заново, середина линии — продолжает с этого места. */
function grab(c) {
  const d = G.F.dot[c], i = d >= 0 ? d : owner(c); if (i < 0) return false; G.base = copy(G.L); G.cur = i; const l = G.L[i], j = l.indexOf(c);
  G.L[i] = d >= 0 ? [c] : l.slice(0, j + 1);
  G.at[c] = now; K.tone(330 + i * 30, .06, 'sine', .12); K.buzz(6); cut(); pill(); return true;
}
function can(l, c) { const d = G.F.dot[c], h = l[l.length - 1]; return Flow.near(G.F.N, h, c) && !(l.length > 1 && G.F.dot[h] >= 0) && (d < 0 || d === G.cur && c !== l[0]); }
function add(c) { const l = G.L[G.cur]; l.push(c); G.at[c] = now; cut(); if (G.F.dot[c] >= 0) { G.join[G.cur] = now; K.tone('ok'); K.buzz([8, 20, 8]); } else K.tone(300 + l.length * 22, .05, 'triangle', .09); pill(); }
/** Палец пришёл в клетку. */
function reach(c) {
  if (G.won || G.cur < 0 || c < 0) return; const l = G.L[G.cur], h = l[l.length - 1], j = l.indexOf(c); if (c === h) return;
  if (j >= 0) { l.length = j + 1; cut(); pill(); return; } if (can(l, c)) return add(c);
  // палец срезал угол: проходим через соседнюю клетку, лучше пустую
  const N = G.F.N, m = [h + 1, h - 1, h + N, h - N].filter(q => q >= 0 && q < N * N && Flow.near(N, q, c) && !l.includes(q) && G.F.dot[q] < 0 && can(l, q)).sort((a, b) => (owner(a) >= 0) - (owner(b) >= 0))[0]; if (m !== undefined && (G.F.dot[c] < 0 || G.F.dot[c] === G.cur)) { add(m); if (can(l, c)) add(c); }
}
function drop() {
  if (G.cur < 0) return; if (G.L[G.cur].length < 2) G.L[G.cur] = []; if (!same(G.base, G.L)) note(G.base); G.cur = -1; G.base = null; pill(); if (Flow.won(G.F, G.L)) return win();
  if (joined() === G.F.k) K.tip('Все пары соединены, но остались пустые клетки — займите и их');
}
function win() {
  G.won = 1e-6; G.wonAt = now; K.tip(''); K.tone('good'); K.buzz([10, 30, 20]); if (!K.race) return K.levelDone({ stars: 3 - G.hints, stats: [['пар', G.F.k], ['подсказок', G.hints]], delay: 1100 }); K.score(++G.k); if (G.k >= G.set.length) K.finish({});
}
const cell = (x, y) => { const a = Math.floor((x - X) / S), b = Math.floor((y - Y) / S), N = G.F.N; return a < 0 || b < 0 || a >= N || b >= N ? -1 : b * N + a; };
function down(x, y) { if (G.won || last) return; if (G.cur >= 0) drop(); G.cx = -1; const c = cell(x, y); if (c >= 0 && !G.won && grab(c)) last = [x, y]; }
function move(x, y) { if (!last) return; const [a, b] = last, n = Math.ceil(Math.hypot(x - a, y - b) / (S * .3)) || 1; for (let i = 1; i <= n; i++) reach(cell(a + (x - a) * i / n, b + (y - b) * i / n)); last = [x, y]; }
function up() { if (last) { last = null; drop(); } }
function key(code) {
  const N = G.F.N, d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: N, ArrowUp: -N }[code];
  if (d) { if (G.won) return true; if (G.cx < 0) { G.cx = G.F.sol[0][0]; return true; } const c = G.cx + d; if (c < 0 || c >= N * N || !Flow.near(N, c, G.cx)) return true; if (G.cur >= 0) { reach(c); const l = G.L[G.cur]; if (l[l.length - 1] === c) G.cx = c; } else G.cx = c; return true; }
  if (code === 'Space' || code === 'Enter') { if (G.won) return true; if (G.cx < 0) G.cx = G.F.sol[0][0]; else if (G.cur >= 0) drop(); else grab(G.cx); return true; } const t = { KeyZ: undo, Backspace: undo, KeyR: again, KeyH: hint }[code]; if (t) t(); return !!t;
}
function free() { if (G.cur >= 0) { last = null; drop(); } return !G.won; }
function undo() { if (!free()) return; const u = G.hist.pop(); if (!u) return; G.L = u; K.tone('tap'); pill(); }
function again() { if (!free() || !G.L.some(l => l.length)) return; note(G.L); G.L = G.F.sol.map(() => []); K.tone('tap'); pill(); }
/** Подсказка: верно проводит одну линию целиком. Решение у уровня одно, поэтому она точно пригодится. */
function hint() {
  if (!free()) return; if (K.race) return K.toast('В гонке подсказок нет'); const right = i => { const a = G.L[i], b = G.F.sol[i]; return same(a, b) || same(a.slice().reverse(), b); }, bad = G.F.sol.map((l, i) => i).filter(i => !right(i)); if (!bad.length) return;
  note(G.L); const i = bad.find(q => G.L[q].length) ?? bad[0]; G.base = copy(G.L); G.cur = i; G.L[i] = G.F.sol[i].slice(); cut(); G.L[i].forEach((c, j) => { G.at[c] = now + j * .045; }); G.join[i] = now + G.L[i].length * .045; G.cur = -1; G.base = null; G.hints++; K.tone('ok'); K.tip('Эта линия проведена верно', 1400); pill(); if (Flow.won(G.F, G.L)) win();
}

/* ── Рисование ── */
function layout(a) { A = a; if (!G || !G.F) return; const N = G.F.N; S = Math.min((a.w - 20) / N, (a.h - 14) / N, 96); X = a.x + (a.w - S * N) / 2; Y = a.y + (a.h - S * N) / 2; }
function back(g, W, H) { const gr = g.createLinearGradient(0, 0, 0, H), c = K.neon ? ['#070d18', '#0c1f24'] : K.dark ? ['#29323a', '#16302b'] : ['#f3fbf8', '#cdeee3']; gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
/** Значок в точке: помогает тем, кто плохо различает цвета. */
function sign(g, i, x, y, r) {
  g.beginPath(); const poly = (n, a, r2) => { for (let j = 0; j < n; j++) { const q = r2 && j % 2 ? r2 : r, z = a + j * Math.PI * 2 / n; g.lineTo(x + Math.cos(z) * q, y + Math.sin(z) * q); } g.closePath(); }, P = Math.PI;
  if (i === 0) g.arc(x, y, r * .8, 0, 7); else if (i === 1) poly(4, P / 4); else if (i === 2) poly(3, -P / 2); else if (i === 3) poly(4, 0); else if (i === 4) poly(10, -P / 2, r * .45); else if (i === 5) { g.rect(x - r, y - r * .3, r * 2, r * .6); g.rect(x - r * .3, y - r, r * .6, r * 2); } else if (i === 6) poly(3, P / 2); else if (i === 7) g.rect(x - r, y - r * .35, r * 2, r * .7); else { g.arc(x, y, r * .9, 0, 7); g.moveTo(x + r * .4, y); g.arc(x, y, r * .4, 0, 7, true); } g.fill();
}
function board(g, F, L, at, t, s, x, y, o = {}) {
  const N = F.N, own = new Map(), mid = c => [x + (c % N + .5) * s, y + ((c / N | 0) + .5) * s]; L.forEach((l, i) => { if (l.length > 1 || o.cur === i) l.forEach((c, j) => own.set(c, [i, j])); });
  for (let c = 0; c < N * N; c++) {
    const [cx, cy] = mid(c), w = own.get(c), a = w ? Math.min(1, Math.max(0, (t - (at[c] || 0)) / .16)) : 0; let r = s * .455; if (a && !K.calm) { r += Math.sin(a * Math.PI) * s * .035; if (o.wave) r += Math.max(0, Math.sin(Math.min(1, Math.max(0, (t - o.wave) * 2.4 - (c % N + (c / N | 0)) / N / 2)) * Math.PI)) * s * .06; }
    K.round(g, cx - r, cy - r, r * 2, r * 2, s * .16); if (K.neon) { g.fillStyle = a ? COL[w[0]] + '30' : '#ffffff08'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = a ? COL[w[0]] + 'aa' : '#3b4a63'; g.stroke(); }
    else { g.fillStyle = K.dark ? '#4a545f' : '#c3d3cd'; g.fill(); if (a) { g.globalAlpha = a; g.fillStyle = COL[w[0]]; g.fill(); g.globalAlpha = 1; } }
  }
  g.lineCap = g.lineJoin = 'round';
  L.forEach((l, i) => {
    let n = l.length; while (n > 1 && (at[l[n - 1]] || 0) > t) n--; if (n < 2) return; const e = mid(l[n - 1]), q = mid(l[n - 2]), a = K.calm ? 1 : Math.min(1, Math.max(0, (t - (at[l[n - 1]] || 0)) / .08)), path = () => { g.beginPath(); for (let j = 0; j < n - 1; j++) g.lineTo(...mid(l[j])); g.lineTo(q[0] + (e[0] - q[0]) * a, q[1] + (e[1] - q[1]) * a); };
    if (K.neon) { for (const [c, w] of [[COL[i] + '50', .42], [COL[i], .2], ['#ffffffd0', .05]]) { path(); g.strokeStyle = c; g.lineWidth = s * w; g.stroke(); } } else { path(); g.strokeStyle = K.mix(COL[i], -.32); g.lineWidth = s * .36; g.stroke(); }
    if (o.cur === i) { g.beginPath(); g.arc(q[0] + (e[0] - q[0]) * a, q[1] + (e[1] - q[1]) * a, s * .27, 0, 7); g.fillStyle = K.neon ? '#fff' : K.mix(COL[i], -.32); g.fill(); }
  });
  for (let c = 0; c < N * N; c++) {
    const i = F.dot[c]; if (i < 0) continue; const [cx, cy] = mid(c), on = own.has(c), z = o.join && o.join[i] ? t - o.join[i] : 9, r = s * (.33 + (z > 0 && z < .35 && !K.calm ? Math.sin(z / .35 * Math.PI) * .07 : 0)), d = K.mix(COL[i], -.32);
    if (z > 0 && z < .5 && !K.calm) { g.globalAlpha = 1 - z / .5; g.beginPath(); g.arc(cx, cy, s * (.35 + z * .9), 0, 7); g.strokeStyle = COL[i]; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1; }
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = K.neon ? '#0a1220' : on ? d : COL[i]; g.fill(); if (K.neon) { g.strokeStyle = COL[i]; g.lineWidth = s * .08; g.stroke(); } g.fillStyle = K.neon ? COL[i] : on ? COL[i] : K.mix(COL[i], -.45); sign(g, i, cx, cy, s * .13);
  }
  if (o.cx >= 0) { const [cx, cy] = mid(o.cx); K.round(g, cx - s * .47, cy - s * .47, s * .94, s * .94, s * .17); g.strokeStyle = K.dark || K.neon ? '#fff' : '#1d2b28'; g.lineWidth = 3; g.stroke(); }
}
const K = KuGame({
  id: 'colorfill', title: 'Многоцветное заполнение', sub: 'Соедините точки одного цвета и займите всё поле', color: '#3fc7a0', heroText: '#d5fff0',
  rules: '<p>Ведите пальцем от точки к точке того же цвета. Линии не пересекаются, и на поле не должно остаться пустых клеток.</p><p>Если провести линию через чужую, чужая обрежется. Передумали, пока палец на экране, — ведите назад, и она восстановится. Нажатие на точку стирает линию этого цвета.</p><p>Решение у каждого уровня одно. Подсказка проводит одну линию верно, но за каждую — на одну звезду меньше.</p>', keys: 'С клавиатуры: стрелки двигают рамку, пробел берёт и отпускает линию, Z — отмена, R — заново, H — подсказка, P — пауза.',
  modes: [{ v: 'next', title: 'Играть', sub: K => K.data.lvl >= LEVELS.length ? 'все уровни пройдены' : 'уровень ' + (K.data.lvl + 1) }, { v: 'levels', title: 'Уровни', sub: K => `пройдено ${Math.min(K.data.lvl, LEVELS.length)} из ${LEVELS.length}` }],
  levels: { total: LEVELS.length, group: n => { const s = LEVELS[n - 1][0]; return `Поле ${s}×${s}`; } },
  duel: { secs: 180, goal: 3 },
  tools: [{ id: 'undo', icon: 'undo', title: 'Отмена', on: () => undo() }, { id: 'again', icon: 'again', title: 'Заново', on: () => again() }, { id: 'hint', icon: 'hint', title: 'Подсказка', on: () => hint() }],
  start(mode, o) {
    if (mode === 'next') return K.play('level', { n: Math.min(LEVELS.length, K.data.lvl + 1) });
    G = { hints: 0, k: 0 }; last = null; if (mode === 'duel') { const r = K.rnd(o.seed); G.set = [12 + r.int(14), 30 + r.int(16), 56 + r.int(14)]; open(G.set[0]); K.tip('Кто первым заполнит три поля'); return; }
    open(o.n); if (o.load) { const s = o.load; if (!Flow.ok(G.F, s.L) || Flow.won(G.F, s.L)) throw new Error('Испорченные линии'); G.L = copy(s.L); G.hints = Math.max(0, s.hints | 0); pill(); } else if (o.n < 3) K.tip('Соедините точки одного цвета. Займите все клетки');
  },
  save: () => G && !G.won && (G.hints || G.L.some(l => l.length > 1)) ? { L: G.L.map(l => l.length > 1 ? l : []), hints: G.hints } : null,
  step(dt) { if (G.won && K.race && (G.won += dt) > .8) { open(G.set[G.k]); layout(K.A); } },
  layout, down, move, up, key,
  draw(g, t) { now = t; back(g, A.W, A.H); board(g, G.F, G.L, G.at, t, S, X, Y, { cur: G.cur, join: G.join, cx: G.cx, wave: G.won ? G.wonAt : 0 }); },
  hero(g, w, h, t, Z) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.neon ? '#070d18' : '#2c3a44'); gr.addColorStop(1, K.neon ? '#0c2a2a' : '#1f6b58'); g.fillStyle = gr; g.fillRect(0, 0, w, h); if (Z.h < 40) return;
    const F = HERO, N = F.N, s = Math.min(Z.w, Z.h, 480) / N, total = N * N, k = K.calm ? total * .6 : t * 5 % (total + 10), at = {}; let n = 0; const L = F.sol.map(l => { const m = Math.max(0, Math.min(l.length, Math.ceil(k - n))); for (let j = 0; j < m; j++) at[l[j]] = t - (k - n - j) / 5; n += l.length; return l.slice(0, m); });
    const d = K.dark; K.dark = true; board(g, F, L, at, t, s, Z.x + (Z.w - s * N) / 2, Z.y + (Z.h - s * N) / 2); K.dark = d;
  }
});
const HERO = Flow.parse(LEVELS[14]);
K.ready();
