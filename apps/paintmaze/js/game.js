'use strict';
/* Закрась лабиринт: шарик катится до стены и красит дорожку. Уровни с кратчайшим решением — levels.js, правила и поиск — logic.js.
 * G: { n — уровень, M — поле, way — сделанные ходы, pos — клетка шарика, at — когда закрашена клетка, run — текущий прокат, next — ходы вперёд, guide — подсказанные ходы, hints, k — решено в гонке, set, fx — брызги }. */
const PAINT = ['#ee3a68', '#f28a1e', '#8a5cf0', '#17a889', '#2f86ee', '#d944b6'], SPEED = 27;
let G = null, A = null, S = 40, X = 0, Y = 0, now = 0, was = 0;

const hue = n => PAINT[((n - 1) / 10 | 0) % PAINT.length];
function open(n) { const s = LEVELS[n - 1]; if (!s) throw new Error('Нет такого уровня'); G.n = n; G.M = Maze.parse(s); G.hitAt = -9; G.fx = []; G.won = 0; G.guide = ''; replay(''); }
/** Поставить поле в положение после ходов way. */
function replay(way) {
  const M = G.M, old = G.at || {}; G.pos = M.start; G.at = { [M.start]: 0 }; G.run = null; G.next = []; for (const d of way) { const l = Maze.D[d] ? Maze.slide(M, G.pos, d) : []; if (!l.length) throw new Error('Испорченный ход'); for (const c of l) G.at[c] = old[c] || 0; G.pos = l[l.length - 1]; } G.way = way; pill();
}
const done = () => Object.keys(G.at).length, par = () => G.M.sol.length;
function pill() { if (!K.race) K.pill(`${G.way.length} ходов`.replace(/^(\d*)(\d) ходов$/, (s, a, b) => +a % 10 !== 1 && b === '1' ? `${a}${b} ход` : +a % 10 !== 1 && b > 1 && b < 5 ? `${a}${b} хода` : s), `уровень ${G.n} · лучшее ${par()}`); }
function go(d) {
  if (G.won) return; if (G.run) { if (G.next.length < 2) G.next.push(d); return; } const l = Maze.slide(G.M, G.pos, d); if (!l.length) { G.hitAt = now; G.hitD = Maze.D[d]; K.tone(150, .06, 'sine', .1); return; }
  G.run = { d, l, x: 0, i: 0, from: G.pos }; G.way += d; if (G.guide) G.guide = G.guide[0] === d ? G.guide.slice(1) : ''; K.noise(.05 + l.length * .03, 900, .07); pill();
}
function spray(c, n, dir) { if (K.calm) return; const x = c % G.M.w + .5, y = (c / G.M.w | 0) + .5; for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 1 + Math.random() * 3; G.fx.push({ x, y, vx: Math.cos(a) * v - (dir ? dir[0] * 2 : 0), vy: Math.sin(a) * v - (dir ? dir[1] * 2 : 0), t: 0, r: .05 + Math.random() * .09, star: Math.random() < .35 }); } if (G.fx.length > 120) G.fx.splice(0, G.fx.length - 120); }
function step(dt) {
  if (G.won) { if (K.race && (G.won += dt) > .8) { open(G.set[G.k]); layout(K.A); } return; } const q = G.run; if (!q) return; q.x = Math.min(q.l.length, q.x + SPEED * dt);
  while (q.i < q.l.length && q.x >= q.i + .5) { const c = q.l[q.i++]; if (G.at[c] === undefined) { G.at[c] = now; spray(c, 2, Maze.D[q.d]); if (q.i % 2) K.tone(380 + 420 * done() / G.M.n, .05, 'triangle', .07); } }
  if (q.x < q.l.length) return; G.pos = q.l[q.l.length - 1]; G.run = null; G.hitAt = now; G.hitD = Maze.D[q.d]; spray(G.pos, 7, G.hitD); K.tone(190, .07, 'sine', .16, 110); K.buzz(9);
  if (done() === G.M.n) return win(); if (G.next.length) go(G.next.shift());
}
function win() {
  G.won = 1e-6; G.wonAt = now; G.next = []; K.tip(''); K.tone('good'); K.buzz([10, 30, 20]); const n = G.way.length, p = par(), st = n <= p + Math.floor(p * .15) ? 3 : n <= Math.ceil(p * 1.6) + 1 ? 2 : 1;
  if (!K.race) return K.levelDone({ stars: st - G.hints, stats: [['ходов', n], ['лучшее', p], ['подсказок', G.hints]], delay: 1100 }); K.score(++G.k); if (G.k >= G.set.length) K.finish({});
}
function undo() { if (G.won || !G.way) return; G.guide = ''; replay(G.way.slice(0, -1)); K.tone('tap'); }
function again() { if (G.won || !G.way) return; G.guide = ''; replay(''); K.tone('tap'); }
/** Подсказка: три следующих хода кратчайшего решения из этого положения; если поле велико для точного поиска — путь к незакрашенному. */
function hint() {
  if (G.won || G.run) return; if (K.race) return K.toast('В гонке подсказок нет'); if (G.guide) return K.tip('Катите по стрелке', 1400); const M = G.M, s = M.at.get(G.pos), p = M.bit(Object.keys(G.at).map(Number));
  G.guide = ((M.sol.startsWith(G.way) ? M.sol.slice(G.way.length) : Maze.solve(M, s, p, 12000)) || Maze.near(M, s, p)).slice(0, 3); G.hints++; K.tone('ok'); K.tip('Стрелка показывает, куда катить', 1400);
}

/* ── Рисование ── */
function layout(a) { A = a; if (!G || !G.M) return; const M = G.M; S = Math.min((a.w - 12) / (M.w + .8), (a.h - 10) / (M.h + .9), 88); X = a.x + (a.w - S * M.w) / 2; Y = a.y + (a.h - S * M.h) / 2; }
function back(g, W, H) { const gr = g.createLinearGradient(0, 0, 0, H), c = K.neon ? ['#0d0716', '#190d28'] : K.dark ? ['#2a2f3c', '#1c2029'] : ['#eef1f8', '#d6dcea']; gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
/** Поле: дорожки утоплены, у стен сверху и слева видна боковая грань. ball — { x, y, sx, sy } в клетках. */
function board(g, M, at, t, s, x, y, col, ball, o = {}) {
  const top = K.neon ? '#150d24' : '#39404f', side = K.neon ? '#0b0614' : '#1f242e', edge = K.neon ? col : '#4b5466', floor = K.neon ? '#231a38' : '#8d9abb', deep = s * .24, on = c => M.id[c] >= 0;
  K.round(g, x - s * .4, y - s * .4 + s * .1, s * (M.w + .8), s * (M.h + .8), s * .34); g.fillStyle = side; g.fill(); K.round(g, x - s * .4, y - s * .4, s * (M.w + .8), s * (M.h + .8), s * .34); g.fillStyle = top; g.fill(); if (K.neon) { g.strokeStyle = col + '66'; g.lineWidth = 1.5; g.stroke(); }
  for (const c of M.cells) {
    const cx = x + c % M.w * s, cy = y + (c / M.w | 0) * s, z = at[c], a = z === undefined ? 0 : K.calm ? 1 : Math.min(1, Math.max(0, (t - z) / .2)); g.fillStyle = floor; g.fillRect(cx - .4, cy - .4, s + .8, s + .8);
    if (a) { let f = col; if (o.wave) { const q = Math.min(1, Math.max(0, (t - o.wave) * 2.2 - (c % M.w + (c / M.w | 0)) / (M.w + M.h))); if (!K.calm && q > 0 && q < 1) f = K.mix(col, Math.sin(q * Math.PI) * .55); } g.fillStyle = K.neon ? f + 'd8' : f; if (a >= 1) g.fillRect(cx - .4, cy - .4, s + .8, s + .8); else { const r = s * (.3 + .7 * a) / 2; K.round(g, cx + s / 2 - r, cy + s / 2 - r, r * 2, r * 2, s * .4 * (1 - a)); g.fill(); } }
    g.strokeStyle = '#00000018'; g.lineWidth = 1; g.strokeRect(cx + .5, cy + .5, s - 1, s - 1);
  }
  for (const c of M.cells) {                                       // грани стен и тень от них — поверх краски
    const cx = x + c % M.w * s, cy = y + (c / M.w | 0) * s, up = c < M.w || !on(c - M.w), lf = !(c % M.w) || !on(c - 1), rt = c % M.w === M.w - 1 || !on(c + 1), dn = c >= M.w * (M.h - 1) || !on(c + M.w);
    if (lf) { g.fillStyle = '#00000030'; g.fillRect(cx - .5, cy, s * .1, s + .5); } if (up) { g.fillStyle = side; g.fillRect(cx - .5, cy - .5, s + 1, deep); g.fillStyle = '#00000026'; g.fillRect(cx - .5, cy + deep - .5, s + 1, s * .08); }
    g.strokeStyle = edge; g.lineWidth = K.neon ? 2 : Math.max(1, s * .035); g.beginPath(); if (up) { g.moveTo(cx, cy); g.lineTo(cx + s, cy); } if (dn) { g.moveTo(cx, cy + s); g.lineTo(cx + s, cy + s); } if (lf) { g.moveTo(cx, cy); g.lineTo(cx, cy + s); } if (rt) { g.moveTo(cx + s, cy); g.lineTo(cx + s, cy + s); } g.stroke();
  }
  if (o.trail) { const q = o.trail, gr = g.createLinearGradient(x + q[0] * s, y + q[1] * s, x + ball.x * s, y + ball.y * s + .1); gr.addColorStop(0, '#ffd24a00'); gr.addColorStop(1, '#ffd24ad0'); g.strokeStyle = gr; g.lineWidth = s * .46; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + q[0] * s, y + q[1] * s); g.lineTo(x + ball.x * s, y + ball.y * s + .1); g.stroke(); }
  for (const q of o.fx || []) { const r = q.r * s * (1 - q.t / .55); if (r <= 0) continue; g.fillStyle = q.star ? '#fff3c4' : K.mix(col, .25); g.beginPath(); if (q.star) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, z = i % 2 ? r * .5 : r * 1.9; g.lineTo(x + q.x * s + Math.cos(a) * z, y + q.y * s + Math.sin(a) * z); } else g.arc(x + q.x * s, y + q.y * s, r, 0, 7); g.fill(); }
  const bx = x + ball.x * s, by = y + ball.y * s + s * .04, r = s * .37; g.save(); g.translate(bx, by); g.fillStyle = '#00000045'; g.beginPath(); g.ellipse(s * .05, s * .13, r * ball.sx, r * ball.sy, 0, 0, 7); g.fill(); g.scale(ball.sx, ball.sy); const gr = g.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r); gr.addColorStop(0, '#ffffff'); gr.addColorStop(.6, '#eef0f6'); gr.addColorStop(1, K.neon ? '#ffc4d8' : '#b4bccd'); g.fillStyle = gr; if (K.neon) { g.shadowColor = '#fff'; g.shadowBlur = s * .3; } g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
}
/** Где шарик сейчас: в пути вытянут, у стены на миг сплющен. */
function ballAt(M, pos, run, t, hitAt, hitD) {
  const w = M.w; if (run) { const n = Math.floor(run.x), a = n ? run.l[n - 1] : run.from, d = Maze.D[run.d], f = run.x - n, h = d[0] !== 0; return { x: a % w + .5 + d[0] * f, y: (a / w | 0) + .5 + d[1] * f, sx: K.calm ? 1 : h ? 1.14 : .9, sy: K.calm ? 1 : h ? .9 : 1.14 }; }
  const q = t - hitAt, z = q < .22 && hitD && !K.calm ? Math.sin(q / .22 * Math.PI) * .18 : 0, h = hitD && hitD[0]; return { x: pos % w + .5 + (z ? hitD[0] * z * .5 : 0), y: (pos / w | 0) + .5 + (z ? hitD[1] * z * .5 : 0), sx: h ? 1 - z : 1 + z * .6, sy: h ? 1 + z * .6 : 1 - z };
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - was)); was = now = t; for (const q of G.fx) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 4 * dt; } G.fx = G.fx.filter(q => q.t < .55); const M = G.M, b = ballAt(M, G.pos, G.run, t, G.hitAt, G.hitD), q = G.run; back(g, A.W, A.H);
  let trail = null; if (q && !K.calm) { const d = Maze.D[q.d], n = Math.min(q.x, 3.2); trail = [b.x - d[0] * n, b.y - d[1] * n]; } board(g, M, G.at, t, S, X, Y, hue(G.n), b, { trail, fx: G.fx, wave: G.won ? G.wonAt : 0 });
  if (G.guide && !q) { const d = Maze.D[G.guide[0]], k = K.calm ? .5 : t * 1.4 % 1, l = Maze.slide(M, G.pos, G.guide[0]); g.strokeStyle = '#ffd24a'; g.lineWidth = S * .13; g.lineCap = g.lineJoin = 'round'; for (let i = 0; i < l.length; i++) { const x = X + (l[i] % M.w + .5) * S, y = Y + ((l[i] / M.w | 0) + .5) * S; g.globalAlpha = .45 + .55 * Math.max(0, 1 - Math.abs(k * (l.length + 1) - i - .5)); g.beginPath(); g.moveTo(x - d[0] * S * .1 - d[1] * S * .2, y - d[1] * S * .1 - d[0] * S * .2); g.lineTo(x + d[0] * S * .14, y + d[1] * S * .14); g.lineTo(x - d[0] * S * .1 + d[1] * S * .2, y - d[1] * S * .1 + d[0] * S * .2); g.stroke(); } g.globalAlpha = 1; }
}
const K = KuGame({
  id: 'paintmaze', title: 'Закрась лабиринт', sub: 'Катите шарик и закрасьте все дорожки', color: '#ee3a68', heroText: '#ff7d9f',
  rules: '<p>Проведите пальцем в любую сторону — шарик покатится до стены и закрасит дорожку за собой.</p><p>Закрасьте весь лабиринт. Застрять нельзя: из любого места можно докатиться до любого другого.</p><p>Чем меньше ходов, тем больше звёзд. «Лучшее» — самое короткое решение. За каждую подсказку — на одну звезду меньше.</p>', keys: 'С клавиатуры: стрелки катят шарик, Z — отмена, R — заново, H — подсказка, P — пауза.',
  modes: [{ v: 'next', title: 'Играть', sub: K => K.data.lvl >= LEVELS.length ? 'все уровни пройдены' : 'уровень ' + (K.data.lvl + 1) }, { v: 'levels', title: 'Уровни', sub: K => `пройдено ${Math.min(K.data.lvl, LEVELS.length)} из ${LEVELS.length}` }],
  levels: { total: LEVELS.length, group: n => n < 9 ? 'Разминка' : n < 41 ? 'Просто' : n < 81 ? 'Средне' : 'Сложно' },
  duel: { secs: 180, goal: 3 },
  tools: [{ id: 'undo', icon: 'undo', title: 'Отмена', on: () => undo() }, { id: 'again', icon: 'again', title: 'Заново', on: () => again() }, { id: 'hint', icon: 'hint', title: 'Подсказка', on: () => hint() }],
  start(mode, o) {
    if (mode === 'next') return K.play('level', { n: Math.min(LEVELS.length, K.data.lvl + 1) });
    G = { hints: 0, k: 0 }; if (mode === 'duel') { const r = K.rnd(o.seed); G.set = [32 + r.int(14), 52 + r.int(16), 74 + r.int(16)]; open(G.set[0]); K.tip('Кто первым закрасит три лабиринта'); return; }
    open(o.n); if (o.load) { const s = o.load; if (typeof s.way !== 'string' || s.way.length > 5000) throw new Error('Испорченная партия'); replay(s.way); if (done() === G.M.n) throw new Error('Уровень уже закрашен'); G.hints = Math.max(0, s.hints | 0); } else if (o.n < 3) K.tip('Проведите пальцем в сторону — шарик покатится до стены');
  },
  // последний прокат ещё идёт — сохраняем без него, если он закрашивает поле до конца: победа засчитается при продолжении
  save: () => { if (!G || G.won || !G.way && !G.hints) return null; const last = G.run && new Set([...Object.keys(G.at).map(Number), ...G.run.l]).size === G.M.n; return { way: last ? G.way.slice(0, -1) : G.way, hints: G.hints }; },
  step, layout, draw, swipe: (x, y) => go(x ? x > 0 ? 'R' : 'L' : y > 0 ? 'D' : 'U'), swipeMore: true,
  key(code) { const d = { ArrowRight: 'R', ArrowLeft: 'L', ArrowDown: 'D', ArrowUp: 'U', KeyD: 'R', KeyA: 'L', KeyS: 'D', KeyW: 'U' }[code]; if (d) { go(d); return true; } const t = { KeyZ: undo, Backspace: undo, KeyR: again, KeyH: hint }[code]; if (t) t(); return !!t; },
  hero(g, w, h, t, Z) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.neon ? '#0d0716' : '#23262f'); gr.addColorStop(1, K.neon ? '#2a0f2a' : '#4a2536'); g.fillStyle = gr; g.fillRect(0, 0, w, h); if (Z.h < 40) return;
    const M = Z.w > Z.h * 1.5 ? HERO[1] : HERO[0], s = Math.min(Z.w / (M.w + .8), Z.h / (M.h + 1), 92), at = { [M.start]: 0 }; let left = K.calm ? 9 : t * 7 % (M.path + 12), pos = M.start, run = null; for (const d of M.sol) { const l = Maze.slide(M, pos, d); for (let i = 0; i < l.length && i + .5 < left; i++) if (at[l[i]] === undefined) at[l[i]] = t - (left - i - .5) / 7; if (left < l.length) { run = { d, l, x: Math.max(0, left), from: pos }; break; } left -= l.length; pos = l[l.length - 1]; }
    const b = ballAt(M, pos, run, t, -9), d = run && Maze.D[run.d], n = run ? Math.min(run.x, 2.4) : 0; board(g, M, at, t, s, Z.x + (Z.w - s * M.w) / 2, Z.y + (Z.h - s * M.h) / 2, PAINT[0], b, { trail: n ? [b.x - d[0] * n, b.y - d[1] * n] : null });
  }
});
const HERO = [LEVELS[18], LEVELS[18]].map((s, i) => { const [sol, q] = s.split(':'); let r = q.split('/'); if (i) r = Array.from(r[0], (_, x) => r.map(l => l[x]).join('')); const M = Maze.parse((i ? sol.replace(/./g, c => ({ R: 'D', D: 'R', L: 'U', U: 'L' })[c]) : sol) + ':' + r.join('/')); let p = M.start; M.path = 0; for (const d of M.sol) { const l = Maze.slide(M, p, d); M.path += l.length; p = l[l.length - 1]; } return M; });
K.ready();
