'use strict';
/* Побег: машины ездят только вдоль себя, красный грузовик надо вывести через выезд справа. Правила и решатель — logic.js, стоянки — levels.js.
 * S: { cars, pos — места по клеткам, vis — где машина нарисована, vel, log: [[машина, откуда, куда]] — ходы, min, used — брали подсказку, row — ряд выезда }. */
const { N, OUT } = Park, TOTAL = LEVELS.length;
const PAINT = ['#f3b63c', '#4aa3df', '#57b894', '#e9e4d8', '#9a7bd1', '#f08a4b', '#7f94a8', '#58c4d6', '#d98cb3', '#a9c25d', '#c9a27a', '#6f86e0'], RED = '#e8443a';
let S = null, A = null, B = { x: 0, y: 0, c: 50 }, drag = null, sel = -1, gate = 0, last = 0, smoke = [], cache = new Map(), look = '', at = 0;

/* ── Машины: вид сверху, нос вправо; рисуются один раз на размер и цвет ── */
function sprite(kind, col, c) {
  const r = Math.min(2, devicePixelRatio || 1), l = kind[0] === '3' ? 3 : 2, key = [kind, col, c.toFixed(1), K.neon].join(); let q = cache.get(key); if (q) return q; if (cache.size > 90) cache.clear();
  q = document.createElement('canvas'); q.width = Math.ceil((l + .3) * c * r); q.height = Math.ceil(1.3 * c * r); const g = q.getContext('2d'); g.scale(r * c, r * c); g.translate((l + .3) / 2, .65); q.l = l + .3; cache.set(key, q);
  const L = l - .16, W = .74, x0 = -L / 2, x1 = L / 2, neon = K.neon, k = kind.slice(1), line = neon ? K.mix(col, .15) : K.mix(col, -.5), lw = neon ? .035 : .028, glass = neon ? K.mix(col, -.55) : '#27364a';
  const box = (x, y, w, h, rad, f, st) => { K.round(g, x, y, w, h, rad); if (f) { g.fillStyle = f; g.fill(); } if (st) { g.strokeStyle = st; g.lineWidth = lw; g.stroke(); } };
  const body = (x, y, w, h, rad, c0) => { if (neon) { g.shadowColor = c0; g.shadowBlur = c * r * .22; box(x, y, w, h, rad, K.mix(c0, -.82), K.mix(c0, .15)); g.shadowBlur = 0; return; } const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, K.mix(c0, .26)); gr.addColorStop(.45, c0); gr.addColorStop(1, K.mix(c0, -.2)); box(x, y, w, h, rad, gr, K.mix(c0, -.5)); };
  const quad = (a, f) => { g.beginPath(); a.forEach(p => g.lineTo(...p)); g.closePath(); g.fillStyle = f; g.fill(); if (neon) { g.strokeStyle = line; g.lineWidth = lw * .7; g.stroke(); } };
  const shine = (x, w, y) => { if (!neon) { g.fillStyle = 'rgba(255,255,255,.3)'; K.round(g, x, y, w, .05, .03); g.fill(); } };
  for (const x of [x0 + L * .2, x1 - L * .2]) for (const y of [-1, 1]) box(x - .13, y * (W / 2 + .005) - .045, .26, .09, .03, neon ? line : '#1d2027');          // колёса
  const lights = (X, h) => { for (const y of [-1, 1]) { box(X - .06, y * h - .065, .07, .13, .03, neon ? '#fff7c2' : '#fff3b0'); box(x0 - .005, y * h - .06, .05, .12, .02, neon ? '#ff5a5a' : '#c4262a'); } };
  const wind = (x, w, h, cut) => { quad([[x, -h / 2 + cut], [x + w, -h / 2], [x + w, h / 2], [x, h / 2 - cut]], glass); if (!neon) quad([[x + w * .15, -h / 2 + cut + .05], [x + w * .8, -h / 2 + .05], [x + w * .8, -h / 2 + .16], [x + w * .15, -h / 2 + cut + .13]], 'rgba(190,220,245,.45)'); }, mirrors = x => { for (const y of [-1, 1]) box(x, y * (W / 2 + .03) - .035, .09, .07, .03, neon ? line : K.mix(col, -.3)); };
  if (k === 'lorry' || k === 'box') {                                                                          // грузовик: кузов и кабина
    const cab = k === 'lorry' ? .56 : .5, b = k === 'lorry' ? col : '#e8e3d6', bw = L - cab - .05; box(x0 + bw - .05, -.09, .2, .18, .02, neon ? line : '#2a2d35'); body(x1 - cab, -W / 2 + .03, cab, W - .06, .13, col); mirrors(x1 - .3); wind(x1 - .34, .16, W - .16, .05); lights(x1, .24); body(x0, -W / 2 - .01, bw, W + .02, .06, neon ? col : b);
    g.lineWidth = .022; g.strokeStyle = neon ? line : 'rgba(0,0,0,.14)'; if (k === 'box') for (let x = x0 + .2; x < x0 + bw - .1; x += .24) { g.beginPath(); g.moveTo(x, -W / 2 + .06); g.lineTo(x, W / 2 - .06); g.stroke(); }
    else { g.lineCap = g.lineJoin = 'round'; g.lineWidth = .085; g.strokeStyle = neon ? '#fff' : '#ffe9dc'; for (const x of [0, .24, .48]) { g.globalAlpha = .5 + x; g.beginPath(); g.moveTo(x0 + .27 + x, -.17); g.lineTo(x0 + .41 + x, 0); g.lineTo(x0 + .27 + x, .17); g.stroke(); } g.globalAlpha = 1; } shine(x0 + .08, bw - .16, -W / 2 + .06);
  } else if (k === 'bus') {
    body(x0, -W / 2, L, W, .14, col); mirrors(x1 - .16); wind(x1 - .22, .16, W - .1, .02); for (let x = x0 + .16; x < x1 - .45; x += .33) for (const y of [-1, 1]) box(x, y * (W / 2 - .075) - .035, .25, .07, .02, glass); box(x0 + .1, -.2, L - .5, .4, .06, neon ? null : K.mix(col, .24), neon ? line : null); for (const x of [-.6, .28]) box(x, -.12, .36, .24, .05, neon ? null : K.mix(col, .55), line); lights(x1, .25);
  } else if (k === 'van') {
    body(x0, -W / 2, L, W, .15, col); mirrors(x1 - .5); wind(x1 - .52, .2, W - .1, .06); box(x0 + .1, -W / 2 + .07, L - .72, W - .14, .06, neon ? null : K.mix(col, .2), neon ? line : null); g.strokeStyle = neon ? line : 'rgba(0,0,0,.16)'; g.lineWidth = .02; for (let x = x0 + .3; x < x1 - .7; x += .24) { g.beginPath(); g.moveTo(x, -.22); g.lineTo(x, .22); g.stroke(); } shine(x1 - .28, .2, -.25); lights(x1, .25);
  } else if (k === 'pickup') {
    body(x0, -W / 2, L, W, .15, col); mirrors(x1 - .62); box(x0 + .08, -W / 2 + .09, L * .4, W - .18, .05, neon ? '#0a0c18' : K.mix(col, -.55), line); g.strokeStyle = neon ? line : 'rgba(255,255,255,.14)'; g.lineWidth = .02; for (const y of [-.14, 0, .14]) { g.beginPath(); g.moveTo(x0 + .13, y); g.lineTo(x0 + .02 + L * .4, y); g.stroke(); } wind(x1 - .66, .2, W - .1, .07); box(x0 + .1 + L * .4, -W / 2 + .1, .3, W - .2, .06, neon ? null : K.mix(col, .2), neon ? line : null); shine(x1 - .38, .28, -.26); lights(x1, .25);
  } else {                                                                                                     // легковая: капот, стёкла, крыша; у такси — шашечки
    body(x0, -W / 2, L, W, .22, col); mirrors(x1 - .68); wind(x1 - .72, .22, W - .12, .08); quad([[x0 + .24, -W / 2 + .07], [x0 + .4, -W / 2 + .13], [x0 + .4, W / 2 - .13], [x0 + .24, W / 2 - .07]], glass); const rx = x0 + .42, rw = L - 1.16; for (const y of [-1, 1]) box(rx + .02, y * (W / 2 - .07) - .03, rw - .04, .06, .02, glass); box(rx, -W / 2 + .12, rw, W - .24, .08, neon ? null : K.mix(col, .22), neon ? line : null);
    if (k === 'taxi') for (let i = 0; i < 6; i++) box(rx + rw / 2 - .08 + (i % 2) * .08, -.12 + i * .04 - (i % 2) * .0, .08, .04, 0, i % 4 === 0 || i % 4 === 3 ? '#20242c' : '#fff'); g.strokeStyle = neon ? line : 'rgba(0,0,0,.14)'; g.lineWidth = .02; g.beginPath(); g.moveTo(x1 - .4, -.2); g.lineTo(x1 - .1, -.16); g.moveTo(x1 - .4, .2); g.lineTo(x1 - .1, .16); g.stroke(); shine(x1 - .4, .28, -.28); lights(x1, .24);
  }
  return q;
}
const kindOf = (c, i) => !i ? '2lorry' : c.l === 3 ? ['3box', '3bus', '3box'][i % 3] : ['2car', '2van', '2pickup', '2car', '2taxi'][i % 5];
/** Машина на стоянке с углом (x, y) и клеткой c; a — прозрачность. */
function car(g, q, i, p, x, y, c, a, glow) {
  const kind = kindOf(q, i), s = sprite(kind, !i ? RED : kind === '2taxi' ? '#f6c230' : PAINT[(i * 5 + q.k * 3) % 12], c), mx = x + (q.v ? q.k + .5 : p + q.l / 2) * c, my = y + (q.v ? p + q.l / 2 : q.k + .5) * c, back = i && (i * 7 + q.k) % 2; g.save();
  if (a == null && !K.neon) { const w = (q.v ? .74 : q.l - .16) * c, h = (q.v ? q.l - .16 : .74) * c; g.fillStyle = 'rgba(0,0,0,.3)'; K.round(g, mx - w / 2 + c * .05, my - h / 2 + c * .09, w, h, c * .16); g.fill(); }
  if (glow) { const w = (q.v ? .9 : q.l) * c, h = (q.v ? q.l : .9) * c; K.round(g, mx - w / 2, my - h / 2, w, h, c * .22); g.strokeStyle = glow; g.lineWidth = 3; g.stroke(); }
  g.globalAlpha = a == null ? 1 : a; g.translate(mx, my); g.rotate(q.v ? back ? Math.PI / 2 : -Math.PI / 2 : back ? Math.PI : 0); g.drawImage(s, -s.l * c / 2, -.65 * c, s.l * c, 1.3 * c); g.restore();
}
/** Стоянка: асфальт, разметка, бордюр с выездом в ряду row; open — насколько поднят шлагбаум; road — длина дороги справа. */
function lot(g, x, y, c, row, open, road, t) {
  const w = N * c, b = c * .16, n = K.neon, kerb = n ? '#12172c' : '#c9beb0', tar = n ? '#0a0d1e' : '#4b505e', ey = y + row * c; g.save(); if (!n) { g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = c * .3; g.shadowOffsetY = c * .1; } else { g.shadowColor = '#ff6a5c'; g.shadowBlur = c * .3; }
  K.round(g, x - b, y - b, w + 2 * b, w + 2 * b, c * .26); g.fillStyle = kerb; g.fill(); g.restore(); if (n) { g.strokeStyle = '#ff6a5c'; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = tar; K.round(g, x - 2, y - 2, w + 4, w + 4, c * .14); g.fill(); const gr = g.createLinearGradient(x + w, 0, x + w + road, 0); gr.addColorStop(0, tar); gr.addColorStop(.6, tar); gr.addColorStop(1, tar + '00'); g.fillStyle = gr; g.fillRect(x + w - 1, ey, road, c);
  if (!n) { g.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 160; i++) g.fillRect(x + (i * 73.7 % 100) / 100 * w, y + (i * 41.3 % 100) / 100 * w, 1.5, 1.5); }
  g.strokeStyle = n ? 'rgba(120,140,255,.22)' : 'rgba(255,255,255,.2)'; g.lineWidth = Math.max(1.2, c * .03); g.lineCap = 'round'; const m = c * .13; g.beginPath(); for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) { const X = x + i * c, Y = y + j * c; g.moveTo(X - m, Y); g.lineTo(X + m, Y); g.moveTo(X, Y - m); g.lineTo(X, Y + m); } g.stroke();
  g.lineWidth = c * .07; g.lineJoin = 'round'; for (let i = 0; i < 3; i++) { const X = x + w + c * .24 + i * c * .24 + (K.calm ? 0 : (t * .5 % 1) * c * .24), q = K.calm ? .6 : .25 + .5 * Math.max(0, Math.sin((t * .5 % 1 + i) / 3 * Math.PI)); g.strokeStyle = n ? `rgba(255,120,100,${q})` : `rgba(255,214,90,${q})`; g.beginPath(); g.moveTo(X, ey + c * .34); g.lineTo(X + c * .14, ey + c * .5); g.lineTo(X, ey + c * .66); g.stroke(); }
}
function barrier(g, x, y, c, row, open) {
  const X = x + N * c + c * .09, Y = y + row * c, l = c * .98; for (const q of [Y - c * .02, Y + c * 1.02]) { g.beginPath(); g.arc(X, q, c * .11, 0, 7); g.fillStyle = K.neon ? '#ff6a5c' : '#5a3a34'; g.fill(); }
  g.save(); g.translate(X, Y - c * .02); g.rotate(-open * 1.45); g.lineCap = 'butt'; g.lineWidth = c * .11; g.strokeStyle = K.neon ? '#2b1020' : '#fff5ea'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, l); g.stroke(); g.setLineDash([c * .16, c * .16]); g.strokeStyle = K.neon ? '#ff6a5c' : '#e8443a'; g.stroke(); g.restore();
}

/* ── Ход партии ── */
/** Пояснение: стоя — под полем, иначе — слева от поля, чтобы не закрывать машины. */
const note = (t, ms) => { if (A.m === 'p') K.tip(t, ms); else { K.tip(''); S.note = t; S.noteT = t ? ms / 1000 : 0; } };
function open(map, min) { const cars = Park.parse(map), pos = cars.map(c => c.p); Object.assign(S, { map, min, cars, pos, vis: pos.slice(), vel: pos.map(() => 0), log: [], hint: null, used: false, away: 0, row: cars[0].k }); drag = null; sel = -1; gate = 0; smoke = []; at = 0; }
const pill = () => { if (S && !S.list && K.mode !== 'duel') K.pill(S.log.length, `ходов, минимум ${S.min}`); };
/** Машина встала на место to. Подряд той же машиной — всё ещё один ход. */
function commit(i, to) {
  const from = S.pos[i]; if (from === to) return; S.pos[i] = to; S.hint = null; const l = S.log[S.log.length - 1]; if (l && l[0] === i) { l[2] = to; if (l[1] === to) S.log.pop(); } else S.log.push([i, from, to]); K.noise(.09, 420, .16); K.tone(150 + i * 7, .06, 'triangle', .08, 120); pill(); note('');
  if (!i && to === OUT) leave();
}
function leave() { S.away = .001; drag = null; sel = -1; S.vel[0] = Math.max(2, S.vel[0]); K.tone(196, .5, 'sawtooth', .05, 392); K.tone('ok'); K.buzz([15, 40, 25]); }
function solved() {
  if (S.list) { K.score(++S.done); K.tone('good'); if (S.done >= S.list.length) return K.finish({}); const q = S.list[S.done]; open(q.flip ? Park.flip(q.map) : q.map, q.min); return; }
  const n = S.log.length, st = S.used ? Math.min(2, Park.stars(n, S.min)) : Park.stars(n, S.min); K.levelDone({ stars: st, stats: [['ходов', n], ['минимум', S.min]], sub: n <= S.min ? S.used ? 'С подсказкой — две звезды' : 'Короче не бывает' : '', delay: 250 });
}
function undo() { if (S.away) return; const l = S.log.pop(); if (!l) return K.toast('Отменять пока нечего'); S.pos[l[0]] = l[1]; S.hint = null; drag = null; K.tone(260, .08, 'triangle', .12, 330); pill(); }
function reset() { if (S.away || !S.log.length) return; S.cars.forEach((c, i) => { S.pos[i] = c.p; }); S.log = []; S.hint = null; drag = null; K.noise(.2, 600, .15); pill(); }
function hint() {
  if (S.away) return; if (S.list) return K.toast('В гонке подсказок нет'); if (S.hint) return; const r = Park.solve(S.cars, S.pos); if (!r || !r.length) return; S.hint = { i: r[0][0], to: r[0][1] }; sel = -1; K.tone('tap');
  note(S.used ? `До выезда ${r.length} ${r.length % 10 === 1 && r.length % 100 !== 11 ? 'ход' : r.length % 10 > 1 && r.length % 10 < 5 && (r.length % 100 < 11 || r.length % 100 > 14) ? 'хода' : 'ходов'}` : 'Передвиньте машину по стрелке. С подсказкой — не больше двух звёзд', 3500); S.used = true;
}

/* ── Палец ── */
const axis = (x, y, c) => c.v ? (y - B.y) / B.c : (x - B.x) / B.c;
function down(x, y, id) {
  if (drag || S.away) return; const cx = (x - B.x) / B.c, cy = (y - B.y) / B.c; let i = S.cars.findIndex((c, i) => { const a = c.v ? cy : cx, b = c.v ? cx : cy; return b >= c.k && b < c.k + 1 && a >= S.vis[i] && a < S.vis[i] + c.l; }); if (i < 0) return;
  const [lo, hi] = Park.range(S.cars, S.pos, i), a = axis(x, y, S.cars[i]); sel = -1; drag = { id, i, lo, hi: !i && hi === OUT ? OUT + 1.2 : hi, off: a - S.vis[i], to: S.vis[i], v: 0, t: performance.now(), bump: 0 }; K.buzz(6);
}
function move(x, y, id) {
  const d = drag; if (!d || d.id !== id) return; const w = axis(x, y, S.cars[d.i]) - d.off, over = w < d.lo ? w - d.lo : w > d.hi ? w - d.hi : 0, to = over ? (over < 0 ? d.lo : d.hi) + .09 * Math.tanh(over * 2) : w, now = performance.now(), dt = Math.max(8, now - d.t) / 1000; d.v = d.v * .5 + (to - d.to) / dt * .5; d.t = now;
  const b = Math.abs(over) > .06 ? Math.sign(over) : 0; if (b && b !== d.bump) { K.noise(.06, 300, .3); K.buzz(9); } d.bump = b; d.to = to; if (!d.i && to > OUT + .7) drop();
}
/** Отпустили: ближайшая клетка, а быстрый взмах проносит машину чуть дальше. */
function drop() { const d = drag; drag = null; if (!d) return; const v = performance.now() - d.t > 90 ? 0 : d.v, hi = Math.min(d.hi, N - S.cars[d.i].l); S.vel[d.i] = Math.max(-14, Math.min(14, v)); const to = Math.max(d.lo, Math.min(hi, Math.round(d.to + Math.max(-1.5, Math.min(1.5, v * .07))))); if (!d.i && d.hi > OUT && to >= OUT) return S.pos[0] === OUT ? leave() : commit(0, OUT); commit(d.i, to); }

function step(dt) {
  if (S.away) { S.away += dt; S.vel[0] += 26 * dt; S.vis[0] += S.vel[0] * dt; if (S.away > .85) { S.away = 0; return solved(); } }
  for (let i = S.away ? 1 : 0; i < S.cars.length; i++) { if (drag && drag.i === i) { S.vis[i] += (drag.to - S.vis[i]) * Math.min(1, dt * 60); S.vel[i] = 0; continue; } const e = S.pos[i] - S.vis[i]; if (Math.abs(e) + Math.abs(S.vel[i]) < .002) { S.vis[i] = S.pos[i]; S.vel[i] = 0; continue; } S.vel[i] += (e * 620 - S.vel[i] * 36) * dt; S.vis[i] += S.vel[i] * dt; const c = Math.max(-.09, Math.min(N - S.cars[i].l + .09, S.vis[i])); if (c !== S.vis[i]) { S.vis[i] = c; S.vel[i] *= -.3; } }
}

function layout(a) {
  A = a; const m = a.m === 'p', c = Math.min((a.w - (m ? 42 : 150)) / (N + .3), (a.h - (m ? 40 : 14)) / (N + .34)); B.c = c; B.x = m ? Math.max(10, (a.w - 26 - N * c) / 2) : a.x + (a.w - N * c) / 2; B.y = a.y + (a.h - N * c) / 2 + (m ? 12 : 0); pill();
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - (last || t))); last = t; at += dt; const { x, y, c } = B; g.fillStyle = K.pal.bg; g.fillRect(0, 0, A.W, A.H); if (!K.neon) { const gr = g.createRadialGradient(A.W / 2, A.H / 2, 60, A.W / 2, A.H / 2, Math.max(A.W, A.H) * .7); gr.addColorStop(0, K.dark ? '#7a94b82e' : '#8fa9c466'); gr.addColorStop(1, '#8fa9c40c'); g.fillStyle = gr; g.fillRect(0, 0, A.W, A.H); }
  const name = S.list ? `Стоянка ${Math.min(S.done + 1, S.list.length)} из ${S.list.length}` : 'Уровень ' + K.args.n; if (A.m === 'p') { if (y - A.y > 34) K.text(g, name, x + N * c / 2, y - c * .16 - 18, 17, K.pal.text); } else K.text(g, name, Math.max(16, x - c * .5 - (A.m === 'd' ? 130 : 90)), y + 14, A.m === 'd' ? 20 : 15, K.pal.text, 'left');
  if (S.noteT > 0 && A.m !== 'p') { S.noteT -= dt; const z = A.m === 'd' ? 16 : 14, x0 = 16, wide = x - c * .16 - 14 - x0; g.font = `500 ${z}px Rubik,system-ui,sans-serif`; let l = '', Y = y + 44; for (const q of S.note.split(' ').concat('')) { if (l && (!q || g.measureText(l + ' ' + q).width > wide)) { K.text(g, l, x0, Y, z, K.pal.text, 'left', 500); Y += z * 1.4; l = q; } else l = l ? l + ' ' + q : q; } }
  const free = S.away || Park.range(S.cars, S.pos, 0)[1] === OUT; gate += ((free ? 1 : 0) - gate) * Math.min(1, dt * 7); lot(g, x, y, c, S.row, gate, A.W - x - N * c, t);
  const h = S.hint, pulse = K.calm ? 1 : .6 + .4 * Math.sin(t * 5); for (let i = S.cars.length - 1; i >= 0; i--) { const e = K.calm ? 1 : Math.min(1, Math.max(0, at * 4 - i * .12)), q = 1 - (1 - e) ** 3; if (q < 1) { g.save(); g.globalAlpha = q; g.translate(0, (1 - q) * -20); } car(g, S.cars[i], i, S.vis[i], x, y, c, null, h && h.i === i ? `rgba(255,220,90,${pulse})` : sel === i ? '#fff' : drag && drag.i === i ? 'rgba(255,255,255,.55)' : null); if (q < 1) g.restore(); }
  if (h) { const q = S.cars[h.i], a = S.pos[h.i], d = Math.sign(h.to - a), s = (a + h.to + q.l) / 2, mid = (q.k + .5) * c; car(g, q, h.i, h.to, x, y, c, .35 * pulse); const p0 = (d > 0 ? a + q.l - .3 : a + .3) * c, p1 = (d > 0 ? h.to + q.l - .3 : h.to + .3) * c, L = (u, v) => q.v ? [x + mid + v, y + u] : [x + u, y + mid + v]; g.lineCap = g.lineJoin = 'round'; for (const [col, w] of [['rgba(20,20,40,.7)', .17], ['#ffdc5a', .1]]) { g.strokeStyle = col; g.lineWidth = c * w; g.beginPath(); g.moveTo(...L(p0, 0)); g.lineTo(...L(p1, 0)); g.moveTo(...L(p1 - d * c * .2, -c * .2)); g.lineTo(...L(p1, 0)); g.lineTo(...L(p1 - d * c * .2, c * .2)); g.stroke(); } }
  if (S.away && !K.calm && Math.random() < .6) smoke.push({ x: x + S.vis[0] * c, y: y + (S.row + .5 + (Math.random() - .5) * .3) * c, a: 0 }); for (const q of smoke) { q.a += dt; g.globalAlpha = Math.max(0, .35 * (1 - q.a / .6)); g.fillStyle = K.neon ? '#ff8a7a' : '#dfe3ea'; g.beginPath(); g.arc(q.x - q.a * 20, q.y, c * (.08 + q.a * .3), 0, 7); g.fill(); } g.globalAlpha = 1; smoke = smoke.filter(q => q.a < .6); barrier(g, x, y, c, S.row, gate);
}

function key(code) {
  if (S.away) return true; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[code]; if (code === 'KeyU' || code === 'Backspace') { undo(); return true; } if (code === 'KeyH') { hint(); return true; } if (code === 'KeyR') { reset(); return true; }
  if (code === 'Tab' || code === 'Space' || code === 'Enter') { sel = (sel + 1) % S.cars.length; K.tone('tap'); return true; } if (!d) return false; if (sel < 0) { sel = 0; return true; }
  const c = S.cars[sel], s = c.v ? d[1] : d[0]; if (s) { const [lo, hi] = Park.range(S.cars, S.pos, sel), to = S.pos[sel] + s; if (to < lo || to > hi) { S.vel[sel] = s * 2.4; K.noise(.06, 300, .3); return true; } commit(sel, to); return true; }
  // поперёк машины — перейти к ближайшей соседней в ту сторону
  const mid = (q, i) => q.v ? [q.k + .5, S.pos[i] + q.l / 2] : [S.pos[i] + q.l / 2, q.k + .5], me = mid(c, sel); let best = -1, bd = 99; S.cars.forEach((q, i) => { if (i === sel) return; const p = mid(q, i), a = (p[0] - me[0]) * d[0] + (p[1] - me[1]) * d[1], b = Math.abs((p[0] - me[0]) * d[1]) + Math.abs((p[1] - me[1]) * d[0]); if (a > .2 && a + b * 1.5 < bd) { bd = a + b * 1.5; best = i; } }); if (best >= 0) { sel = best; K.tone('tap'); } return true;
}

/* Заставка: маленькая стоянка сама себя решает. */
let demo = null;
function hero(g, w, h, t, Z) {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.neon ? '#0a0d20' : '#3f5f86'); gr.addColorStop(1, K.neon ? '#1d0f22' : '#1f2c46'); g.fillStyle = gr; g.fillRect(0, 0, w, h); if (Z.h < 50) return;
  if (!demo) { const cars = Park.parse(LEVELS[Math.min(15, TOTAL - 1)].map), pos = cars.map(c => c.p); demo = { cars, pos, run: Park.solve(cars, pos) }; }
  const c = Math.min(Z.w / 7.4, Z.h / 6.8), T = .75, n = demo.run.length, all = (n + 3) * T, q = K.calm ? T * 1.2 : t % all, k = Math.min(n, q / T | 0), pos = demo.pos.slice(); for (let i = 0; i < k; i++) pos[demo.run[i][0]] = demo.run[i][1]; if (k < n) { const m = demo.run[k], u = Math.min(1, (q - k * T) / (T * .6)), e = u * u * (3 - 2 * u); pos[m[0]] += (m[1] - pos[m[0]]) * e; } const go = Math.max(0, q - n * T); if (go) pos[0] += go * go * 9;
  const x = -c * 3.2, y = -c * 3, a = go > 1.9 ? Math.max(0, 1 - (go - 1.9) * 4) : Math.min(1, K.calm ? 1 : q * 4); g.save(); g.translate(Z.x + Z.w / 2, Z.y + Z.h / 2); g.rotate(-.05); lot(g, x, y, c, demo.cars[0].k, 1, c * 4, t); g.globalAlpha = a; demo.cars.forEach((r, i) => car(g, r, i, pos[i], x, y, c)); g.globalAlpha = 1; barrier(g, x, y, c, demo.cars[0].k, k >= n - 1 ? Math.min(1, (q - (n - 1) * T) * 3) : 0); g.restore();
}

const K = KuGame({
  id: 'escape', title: 'Побег', sub: 'Освободите дорогу красному грузовику', color: '#e05c50',
  rules: '<p>Машины ездят только вперёд и назад, вбок не могут и друг друга не объезжают. Раздвиньте их так, чтобы красный грузовик выехал со стоянки справа.</p><p>Проезд одной машины на любое расстояние — один ход. Если двигать её ещё раз подряд, ход остаётся тем же.</p><p>Уложились в наименьшее число ходов — три звезды, до полутора раз больше — две. С подсказкой — не больше двух.</p>', keys: 'С клавиатуры: Tab — выбрать машину, стрелки — двигать её вдоль, поперёк — перейти к соседней. U — отменить, R — заново, H — подсказка, P — пауза.',
  modes: [{ v: 'level', title: 'Играть', sub: K => `уровень ${Math.min(TOTAL, K.data.lvl + 1)} из ${TOTAL}` }, { v: 'levels', title: 'Все уровни' }],
  levels: { total: TOTAL, group: n => ['Разминка', 'Легко', 'Средне', 'Непросто', 'Трудно', 'Для упорных'][Math.min(5, (n - 1) / 20 | 0)] },
  duel: { secs: 180, goal: 3, sub: 'три стоянки, кто быстрее' },
  tools: [{ id: 'undo', icon: 'undo', title: 'Отменить', on: undo }, { id: 'hint', icon: 'hint', title: 'Подсказка', on: hint }, { id: 'again', icon: 'again', title: 'Заново', on: reset }],
  start(mode, o) {
    S = {}; if (mode === 'duel') { const r = K.rnd(o.seed), pool = LEVELS.filter(q => q.min >= 7 && q.min <= 12); S.list = r.mix(pool).slice(0, 3).map(q => ({ ...q, flip: r() < .5 })).sort((a, b) => a.min - b.min); S.done = 0; const q = S.list[0]; open(q.flip ? Park.flip(q.map) : q.map, q.min); return K.score(0); }
    if (!o.n) o.n = Math.min(TOTAL, K.data.lvl + 1); const q = LEVELS[o.n - 1]; if (!q) throw new Error('Нет такого уровня'); open(q.map, q.min);
    if (o.load) { const l = o.load.log; if (!Array.isArray(l) || l.length > 5000) throw new Error('Испорченные ходы'); for (const m of l) { if (!Array.isArray(m) || !S.cars[m[0]] || S.pos[m[0]] !== m[1] || !Number.isInteger(m[2])) throw new Error('Испорченные ходы'); const [a, b] = Park.range(S.cars, S.pos, m[0]); if (m[2] < a || m[2] > b) throw new Error('Испорченные ходы'); S.pos[m[0]] = m[2]; S.log.push([m[0], m[1], m[2]]); } S.used = o.load.used === true; S.vis = S.pos.slice(); if (S.pos[0] === OUT) leave(); }
    else if (o.n === 1) note('Двигайте машины пальцем. Красный грузовик должен выехать справа', 6000); pill();
  },
  save: () => S && !S.list && S.log.length ? { log: S.log, used: S.used } : null,
  step, layout, draw, hero, key, down, move,
  up(x, y, id) { if (drag && drag.id === id) drop(); }
});
K.ready();
