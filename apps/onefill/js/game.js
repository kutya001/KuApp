'use strict';
/* Заполнять блоки: одной линией пройти все клетки. Уровни — levels.js, проверки и поиск пути — logic.js.
 * G: { n — уровень, B — поле, p — линия от старта, at — когда закрашена клетка, hist — линии до каждого действия, hints, k — решено в гонке, set — уровни гонки }. */
const TINT = [['#f7b84b', '#c97a12'], ['#7fd069', '#3b8f3a'], ['#6bb8f5', '#2467b5'], ['#f58aa6', '#bf3a62'], ['#b79bf5', '#6a45c2'], ['#5fd3c4', '#1c8579']];
let G = null, A = null, S = 40, X = 0, Y = 0, now = 0, drag = false, last = null, told = false;

const head = () => G.p[G.p.length - 1], tint = n => TINT[((n - 1) / 10 | 0) % TINT.length];
function open(n) { const s = LEVELS[n - 1]; if (!s) throw new Error('Нет такого уровня'); G.n = n; G.B = Fill.parse(s); G.p = [G.B.start]; G.at = {}; G.hist = []; G.won = 0; G.bad = 0; G.glow = {}; drag = false; pill(); }
function pill() { if (!K.race) K.pill(`${G.p.length} из ${G.B.n}`, 'уровень ' + G.n); }
const note = () => { const u = G.hist[G.hist.length - 1]; if (!u || u.join() !== G.p.join()) G.hist.push(G.p.slice()); if (G.hist.length > 60) G.hist.shift(); };

function push(c) {
  G.p.push(c); G.at[c] = now; const k = G.p.length / G.B.n, sc = [0, 2, 4, 7, 9]; const i = Math.round(k * 14); K.tone(262 * 2 ** ((sc[i % 5] + 12 * (i / 5 | 0)) / 12), .12, 'triangle', .13); K.buzz(6); pill();
  if (G.p.length === G.B.n) return win(); if (!G.B.nb[c].some(q => !G.p.includes(q))) { G.bad = now; K.tone('bad'); K.buzz(30); if (!told) { told = true; K.tip('Дальше хода нет. Ведите назад — линия укоротится'); } }
}
function win() {
  G.won = 1e-6; G.wonAt = now; drag = false; K.tip(''); K.tone('good'); K.buzz([10, 30, 20]); if (!K.race) return K.levelDone({ stars: 3 - G.hints, stats: [['клеток', G.B.n], ['подсказок', G.hints]], delay: 1100 });
  K.score(++G.k); if (G.k >= G.set.length) K.finish({});
}
/** Палец пришёл в клетку: продлить линию, укоротить или ничего. */
function reach(c) {
  if (G.won || c < 0 || c === head()) return; const i = G.p.lastIndexOf(c), n = G.p.length;
  if (i >= 0) { if (i >= n - 4) { G.p.length = i + 1; K.tone(240, .05, 'sine', .08); pill(); } return; }
  const nb = G.B.nb; if (nb[head()].includes(c)) return push(c); if (!G.B.on[c]) return; const m = nb[head()].find(q => nb[q].includes(c) && !G.p.includes(q)); if (m !== undefined) { push(m); if (!G.won) push(c); }
}
const cell = (x, y) => { const a = Math.floor((x - X) / S), b = Math.floor((y - Y) / S); return a < 0 || b < 0 || a >= G.B.w || b >= G.B.h || !G.B.on[b * G.B.w + a] ? -1 : b * G.B.w + a; };
function down(x, y) { if (G.won) return; const c = cell(x, y), i = G.p.indexOf(c); note(); drag = true; last = [x, y]; if (i >= 0) { if (i < G.p.length - 1) { G.p.length = i + 1; K.tone(240, .07, 'sine', .1); pill(); } } else if (c >= 0) reach(c); }
function move(x, y) { if (!drag || !last) return; const [a, b] = last, n = Math.ceil(Math.hypot(x - a, y - b) / (S * .3)) || 1; for (let i = 1; i <= n && drag; i++) reach(cell(a + (x - a) * i / n, b + (y - b) * i / n)); last = [x, y]; }
function key(code) {
  const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: G.B.w, ArrowUp: -G.B.w }[code]; if (d) { const c = head() + d; if (!G.won && G.B.nb[head()].includes(c)) { note(); const i = G.p.indexOf(c); if (i < 0) push(c); else if (i === G.p.length - 2) reach(c); } return true; }
  const t = { KeyZ: undo, Backspace: undo, KeyR: again, KeyH: hint }[code]; if (t) t(); return !!t;
}
function undo() { if (G.won) return; let u = G.hist.pop(); while (u && u.join() === G.p.join()) u = G.hist.pop(); if (u) G.p = u; else if (G.p.length > 1) G.p.pop(); K.tone('tap'); pill(); }
function again() { if (G.won || G.p.length < 2) return; note(); G.p = [G.B.start]; K.tone('tap'); pill(); }
/** Подсказка: если отсюда пройти ещё можно — продолжаем линию, если нет — сначала возвращаемся до верного места. */
function hint() {
  if (G.won) return; if (K.race) return K.toast('В гонке подсказок нет'); note(); let way = Fill.solve(G.B, G.p); const was = G.p.length;
  if (!way) { way = G.B.path; let i = 0; while (i < G.p.length && G.p[i] === way[i]) i++; G.p.length = Math.max(1, i); }
  const cut = was - G.p.length, more = Math.max(3, Math.round(G.B.n / 9)), from = G.p.length, to = Math.min(way.length, from + more); G.hints++; K.tip(cut ? 'Отсюда было не пройти: вернули линию и показали верный путь' : 'Верное продолжение линии', cut ? 2600 : 1400);
  for (let i = from; i < to; i++) { G.glow[way[i]] = now; push(way[i]); G.at[way[i]] = now + (i - from) * .06; } }

/* ── Рисование ── */
function layout(a) { A = a; if (!G || !G.B) return; const B = G.B; S = Math.min((a.w - 24) / B.w, (a.h - 14) / B.h, 104); X = a.x + (a.w - S * B.w) / 2; Y = a.y + (a.h - S * B.h) / 2; }
function back(g, W, H, n) { const c = tint(n)[0], gr = g.createLinearGradient(0, 0, 0, H); if (K.neon) { gr.addColorStop(0, '#0a0d1c'); gr.addColorStop(1, '#14122a'); } else if (K.dark) { gr.addColorStop(0, '#2b333c'); gr.addColorStop(1, K.mix(c, -.82)); } else { gr.addColorStop(0, '#fffaf0'); gr.addColorStop(1, K.mix(c, .7)); } g.fillStyle = gr; g.fillRect(0, 0, W, H); }
const mid = (c, B, s, x, y) => [x + (c % B.w + .5) * s, y + ((c / B.w | 0) + .5) * s];
function board(g, B, p, at, t, s, x, y, n, o = {}) {
  const [fill, line] = tint(n), set = new Map(p.map((c, i) => [c, i])), wave = o.wave || 0;
  for (let c = 0; c < B.w * B.h; c++) {
    if (!B.on[c]) continue; const [cx, cy] = mid(c, B, s, x, y), i = set.get(c), on = i !== undefined, a = on ? Math.min(1, Math.max(0, (t - (at[c] || 0)) / .18)) : 0; let k = .44; if (on && !K.calm) k += Math.sin(a * Math.PI) * .05; if (wave && !K.calm) k += Math.max(0, Math.sin(Math.min(1, Math.max(0, (t - wave) * 2.6 - i / B.n)) * Math.PI)) * .06; const r = s * k;
    K.round(g, cx - r, cy - r, r * 2, r * 2, s * .17);
    if (K.neon) { g.fillStyle = on ? fill + '2e' : '#ffffff0a'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = on ? fill : '#4b5478'; g.stroke(); }
    else { g.fillStyle = K.dark ? '#1b2026' : '#00000022'; g.save(); g.translate(0, s * .045); g.fill(); g.restore(); g.fillStyle = K.dark ? '#59626d' : '#cfc7b6'; g.fill(); if (a) { g.globalAlpha = a; g.fillStyle = fill; g.fill(); g.globalAlpha = 1; } }
    if (o.glow && t - o.glow[c] < 1.6 && t >= o.glow[c]) { g.globalAlpha = 1 - (t - o.glow[c]) / 1.6; g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1; }
  }
  // последний отрезок дотягивается к новой клетке плавно
  const h = p[p.length - 1], q = p[p.length - 2]; let e = mid(h, B, s, x, y); if (q !== undefined && !K.calm) { const a = Math.min(1, Math.max(0, (t - (at[h] || 0)) / .09)), m = mid(q, B, s, x, y); e = [m[0] + (e[0] - m[0]) * a, m[1] + (e[1] - m[1]) * a]; }
  const path = () => { g.beginPath(); g.moveTo(...mid(p[0], B, s, x, y)); for (let i = 1; i < p.length - 1; i++) g.lineTo(...mid(p[i], B, s, x, y)); g.lineTo(e[0], e[1] + .01); }; g.lineCap = g.lineJoin = 'round';
  if (K.neon) { path(); g.strokeStyle = fill + '55'; g.lineWidth = s * .42; g.stroke(); g.strokeStyle = fill; g.lineWidth = s * .2; g.stroke(); g.strokeStyle = '#ffffffcc'; g.lineWidth = s * .05; g.stroke(); } else { path(); g.strokeStyle = line; g.lineWidth = s * .4; g.stroke(); }
  const dot = (q, r, c) => { g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fillStyle = c; g.fill(); }, bad = o.bad && t - o.bad < .5 && !K.calm ? Math.sin((t - o.bad) * 60) * s * .05 : 0, st = mid(p[0], B, s, x, y); dot(st, s * .3, K.neon ? fill : line); dot(st, s * .14, K.neon ? '#0a0d1c' : K.mix(line, -.4));
  e = [e[0] + bad, e[1]]; const beat = K.calm || wave ? 1 : 1 + Math.sin(t * 4) * .05; dot(e, s * .31 * beat, o.bad && t - o.bad < .5 ? '#e5484d' : K.neon ? '#fff' : line); dot(e, s * .2 * beat, K.neon ? fill : '#fff');
}
const K = KuGame({
  id: 'onefill', title: 'Заполнять блоки', sub: 'Пройдите одной линией через все клетки', color: '#f3bb45', heroText: '#ffe3a6',
  rules: '<p>Ведите пальцем от кружка по соседним клеткам. Линия должна пройти через каждую клетку ровно один раз.</p><p>Ошиблись — ведите назад, линия укоротится. Можно и просто нажать на любое место линии: всё, что после него, сотрётся.</p><p>Подсказка продолжает линию верным путём, но за каждую подсказку на одну звезду меньше.</p>', keys: 'С клавиатуры: стрелки ведут линию, Z — отмена, R — заново, H — подсказка, P — пауза.',
  modes: [{ v: 'next', title: 'Играть', sub: K => K.data.lvl >= LEVELS.length ? 'все уровни пройдены' : 'уровень ' + (K.data.lvl + 1) }, { v: 'levels', title: 'Уровни', sub: K => `пройдено ${Math.min(K.data.lvl, LEVELS.length)} из ${LEVELS.length}` }],
  levels: { total: LEVELS.length, group: n => n < 9 ? 'Разминка' : n < 31 ? 'Просто' : n < 71 ? 'Средне' : n < 111 ? 'Сложно' : 'Очень сложно' },
  duel: { secs: 180, goal: 3 },
  tools: [{ id: 'undo', icon: 'undo', title: 'Отмена', on: () => undo() }, { id: 'again', icon: 'again', title: 'Заново', on: () => again() }, { id: 'hint', icon: 'hint', title: 'Подсказка', on: () => hint() }],
  start(mode, o) {
    if (mode === 'next') return K.play('level', { n: Math.min(LEVELS.length, K.data.lvl + 1) });
    G = { hints: 0, k: 0 }; if (mode === 'duel') { const r = K.rnd(o.seed); G.set = [31 + r.int(10), 41 + r.int(10), 51 + r.int(14)]; open(G.set[0]); K.tip('Кто первым заполнит три поля'); return; }
    open(o.n); if (o.load) { const s = o.load; if (!Fill.ok(G.B, s.p) || s.p.length >= G.B.n) throw new Error('Испорченная линия'); G.p = s.p.slice(); G.hints = Math.max(0, s.hints | 0); pill(); } else if (o.n < 3) K.tip('Ведите пальцем от кружка через все клетки');
  },
  save: () => G && !G.won && (G.p.length > 1 || G.hints) ? { p: G.p, hints: G.hints } : null,
  step(dt) { if (G.won && K.race && (G.won += dt) > .8) { open(G.set[G.k]); layout(K.A); } },
  layout, down, move, up() { drag = false; }, key,
  draw(g, t) { now = t; back(g, A.W, A.H, G.n); board(g, G.B, G.p, G.at, t, S, X, Y, G.n, { wave: G.wonAt && G.won ? G.wonAt : 0, glow: G.glow, bad: G.bad }); },
  hero(g, w, h, t, Z) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.neon ? '#0a0d1c' : '#39434e'); gr.addColorStop(1, K.neon ? '#1a1330' : '#5b4a2a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); if (Z.h < 40) return;
    const B = HERO[Z.w > Z.h * 1.5 ? 1 : 0], s = Math.min(Z.w / B.w, Z.h / B.h, 96), k = K.calm ? B.n * .7 : t * 5 % (B.n + 9), p = B.path.slice(0, Math.max(1, Math.min(B.n, Math.ceil(k)))), at = {}; p.forEach((c, i) => { at[c] = t - (k - i) / 5; });
    const d = K.dark; K.dark = true; board(g, B, p, at, t, s, Z.x + (Z.w - s * B.w) / 2, Z.y + (Z.h - s * B.h) / 2, 1, {}); K.dark = d;
  }
});
const HERO = [Fill.parse('4x5:4:DDDRRRUULLUURRD'), Fill.parse('7x3:7:DRUURDDRURDRUURD')];
K.ready();
