'use strict';
/* Прыгучий мячик: рисунок и управление. Правила — logic.js (объект Helix). Проекция: камера в D единицах перед башней, выше текущей площадки на CAM.
 * Порядок рисования: снизу вверх — площадка, шипы сзади, кусок столба над ней, шипы спереди; мячик — последним. */
const { N, U, GAP, TH, RC, RO, RM, RB } = Helix, D = 11, CAM = 4.3, HUES = [194, 262, 162, 222, 288, 140];
let S = null, A = null, F = 600, CX = 0, CY = 0, camY = CAM, look = 0, gone = [], fx = [], last = 0, ease = 1, acc = 0, moved = false, keys = 0, kv = 0, shake = 0, squash = 0, over = 0, finger = null, hue = 194, roof = null;

const px = (x, y, z) => { const s = F / (D - z); return [CX + s * x, CY + s * (camY - y), s]; }, at = (th, r, y) => px(Math.sin(th) * r, y, Math.cos(th) * r);
function layout(a) { A = a; const u = Math.min(a.w * .84 / (2 * RO) * .93, a.h / 9.4); F = u * D; CX = a.x + a.w / 2; CY = a.y + a.h * (a.m === 'l' ? .56 : .5) - F / (D - RM) * CAM; }
/* ── Цвета ── */
const C = (h, s, l, a) => a === undefined ? `hsl(${h} ${s}% ${l}%)` : `hsla(${h},${s}%,${l}%,${a})`;
/** Три оттенка куска: верх, бок, край. k — насколько площадка глубоко (дальше — бледнее). */
function tone(kind, k) {
  if (K.neon) { const h = kind === 2 ? 350 : kind === 3 ? 50 : hue; return { top: C(h, 90, 15 - k * 1.6), side: C(h, 90, 9), lite: C(h, 95, 20), end: C(h, 90, 12), line: C(h, 100, kind === 2 ? 62 : 60, 1 - k * .11) }; }
  const h = kind === 2 ? 352 : kind === 3 ? 44 : hue, s = (kind === 2 ? 82 : kind === 3 ? 92 : K.dark ? 58 : 62) - k * 4, l = (kind === 2 ? 56 : K.dark ? 56 : 64) + (K.dark ? -k * 4.2 : k * 2.4); return { top: C(h, s, l), side: C(h, s, l - 25), lite: C(h, s, l - 7), end: C(h, s, l - 17), line: '' };
}
function back(g, W, H) {
  const gr = g.createLinearGradient(0, 0, 0, H), h = hue + 24; if (K.neon) { gr.addColorStop(0, C(h, 70, 4)); gr.addColorStop(1, C(h + 30, 70, 11)); } else if (K.dark) { gr.addColorStop(0, C(h, 42, 13)); gr.addColorStop(1, C(h + 20, 44, 27)); } else { gr.addColorStop(0, C(h, 78, 88)); gr.addColorStop(1, C(h + 26, 80, 95)); } g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) { const r = (i * 37 % 19 + 6) * Math.min(W, H) / 420, x = (i * 73.7 + 9) % 100 / 100 * W, y = ((i * 41.3) % 100 / 100 * (H + 120) - look * (6 + i % 4 * 5)) % (H + 120); g.beginPath(); g.arc(x, (y + H + 120) % (H + 120) - 60, r, 0, 7); if (K.neon) { g.strokeStyle = C(h + 60, 100, 65, .16); g.lineWidth = 1.5; g.stroke(); } else { g.fillStyle = K.dark ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.4)'; g.fill(); } }
}
/* ── Площадка ── */
/** Куски подряд одного вида: [вид, начало, конец] в углах площадки. */
function runs(s) { let o = 0; while (o < N && s[o] === s[(o + N - 1) % N]) o++; if (o === N) return s[0] ? [[s[0], 0, N * U, true]] : []; const l = []; for (let i = 0; i < N;) { const k = s[(o + i) % N]; let j = i; while (j < N && s[(o + j) % N] === k) j++; if (k) l.push([k, (o + i) * U, (o + j) * U]); i = j; } return l; }
function arc(g, a, b, r, y, move, dx) { const n = Math.max(1, Math.ceil(Math.abs(b - a) / .09)); for (let i = 0; i <= n; i++) { const p = at2(a + (b - a) * i / n, r, y, dx); i || !move ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } }
const at2 = (th, r, y, d) => px(Math.sin(th) * r + (d ? d[0] : 0), y, Math.cos(th) * r + (d ? d[1] : 0));
function topPath(g, q, y, rot, d) { const a = q[1] + rot, b = q[2] + rot; arc(g, a, b, RO, y, true, d); if (q[3]) g.closePath(); arc(g, b, a, RC * .96, y, q[3], d); g.closePath(); }
/** Одна группа кусков: торцы у просветов, бок, верх. fly — улетающая после пролёта. */
function piece(g, q, y, rot, k, fly) {
  const c = tone(q[0], k), a = q[1] + rot, b = q[2] + rot, d = fly, w = K.neon ? Math.max(1.2, F * .0032) : 0; if (!q[3]) for (const [e, s] of [[a, 1], [b, -1]]) if (Math.sin(e) * s > 0) { const p = [at2(e, RC, y, d), at2(e, RO, y, d), at2(e, RO, y - TH, d), at2(e, RC, y - TH, d)]; g.beginPath(); p.forEach((v, i) => i ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1])); g.closePath(); g.fillStyle = c.end; g.fill(); if (w) { g.strokeStyle = c.line; g.lineWidth = w; g.stroke(); } }
  const n = Math.max(1, Math.ceil((b - a) / .09)), side = []; let cur = null; for (let i = 0; i <= n; i++) { const e = a + (b - a) * i / n; if (Math.cos(e) > RO / D) { if (!cur) side.push(cur = []); cur.push(e); } else cur = null; }
  const R = F * RO / D, gr = g.createLinearGradient(CX - R, 0, CX + R, 0); gr.addColorStop(0, c.side); gr.addColorStop(.36, c.lite); gr.addColorStop(.6, c.lite); gr.addColorStop(1, c.side);
  for (const l of side) if (l.length > 1) { g.beginPath(); l.forEach((e, i) => { const p = at2(e, RO, y, d); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); for (let i = l.length - 1; i >= 0; i--) { const p = at2(l[i], RO, y - TH, d); g.lineTo(p[0], p[1]); } g.closePath(); g.fillStyle = gr; g.fill(); if (w) { g.strokeStyle = c.line; g.lineWidth = w; g.stroke(); } }
  g.beginPath(); topPath(g, q, y, rot, d); g.fillStyle = c.top; g.fill('evenodd'); if (w) { g.strokeStyle = c.line; g.lineWidth = w * 3.4; g.globalAlpha *= .22; g.stroke(); g.globalAlpha /= .22; g.lineWidth = w; g.stroke(); } else { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.stroke(); }
}
function finish(g, y) { for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) { const r0 = 1.05 + j * .52, r1 = r0 + .52; g.beginPath(); arc(g, i * U + S.a, (i + 1) * U + S.a, r1, y, true); arc(g, (i + 1) * U + S.a, i * U + S.a, r0, y); g.closePath(); g.fillStyle = K.neon ? C(50, 100, 60, .55) : 'rgba(255,255,255,.75)'; g.fill(); } }
function spikes(g, f, y, rot, front, k) {
  const l = []; for (let i = 0; i < N; i++) if (f.s[i] === 2) for (const [q, r] of [[.28, 1.45], [.74, 1.95], [.28, 2.4]]) { const e = (i + q) * U + rot, z = Math.cos(e) * r; if ((z > 0) === front) l.push([z, e, r]); } if (!l.length) return; l.sort((a, b) => a[0] - b[0]);
  const c = K.neon ? [C(350, 90, 22), C(350, 100, 72)] : [C(352, 84, 70 - k), C(352, 80, 42)]; for (const [, e, r] of l) { const b = at(e, r, y), t = at(e, r, y + .3), w = b[2] * .125, h = w * (camY - y) / D; g.beginPath(); g.moveTo(b[0] - w, b[1]); g.lineTo(t[0], t[1]); g.lineTo(b[0] + w, b[1]); g.ellipse(b[0], b[1], w, h, 0, 0, Math.PI); g.closePath(); g.fillStyle = c[0]; g.fill(); if (K.neon) { g.strokeStyle = c[1]; g.lineWidth = 1.2; g.stroke(); } else { g.beginPath(); g.moveTo(t[0], t[1]); g.lineTo(b[0] + w, b[1]); g.ellipse(b[0], b[1], w, h, 0, 0, Math.PI * .6); g.closePath(); g.fillStyle = c[1]; g.fill(); } }
}
function column(g, y0, y1) {
  const cap = roof !== null && y1 >= roof; if (cap) { if (y0 >= roof) return; y1 = roof; }
  const s = F / (D - RC * RC / D), r = s * RC * Math.sqrt(1 - (RC / D) ** 2), b = CY + s * (camY - y0), t = CY + s * (camY - y1), gr = g.createLinearGradient(CX - r, 0, CX + r, 0), h = hue; if (K.neon) { gr.addColorStop(0, C(h + 40, 90, 14)); gr.addColorStop(.4, C(h + 40, 90, 7)); gr.addColorStop(1, C(h + 40, 90, 16)); } else { const l = K.dark ? 34 : 93, q = K.dark ? 30 : 46; gr.addColorStop(0, C(h, q, l - 17)); gr.addColorStop(.38, C(h, q, l + 3)); gr.addColorStop(1, C(h, q, l - 21)); }
  g.beginPath(); g.moveTo(CX - r, t); g.lineTo(CX - r, b); arc(g, -Math.PI / 2 + .09, Math.PI / 2 - .09, RC, y0); g.lineTo(CX + r, t); g.closePath(); g.fillStyle = gr; g.fill(); if (K.neon) { g.beginPath(); g.moveTo(CX - r, t); g.lineTo(CX - r, b); g.moveTo(CX + r, t); g.lineTo(CX + r, b); g.strokeStyle = C(h + 40, 100, 65, .8); g.lineWidth = 1.5; g.stroke(); }
  g.beginPath(); for (let i = 0; i < 6; i++) { const e = i * Math.PI / 3 + S.a, c = Math.cos(e); if (c < .15) continue; const p = at(e, RC, y0), q = at(e, RC, y1); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = K.neon ? C(h + 40, 100, 65, .3) : K.dark ? 'rgba(255,255,255,.1)' : C(h, 45, 60, .3); g.lineWidth = Math.max(1, F * .006); g.stroke();
  if (cap) { g.beginPath(); g.ellipse(CX, t, r, Math.max(2, r * (camY - y1) / D), 0, 0, 7); g.fillStyle = K.neon ? C(h + 40, 90, 12) : C(h, K.dark ? 30 : 46, K.dark ? 44 : 97); g.fill(); if (K.neon) { g.strokeStyle = C(h + 40, 100, 65); g.lineWidth = 1.5; g.stroke(); } }      // верх столба — только в меню
}
function stains(g, f, y, rot) {
  if (!f.st || !f.st.length) return; g.save(); g.beginPath(); for (const q of runs(f.s)) topPath(g, q, y, rot); g.clip('evenodd'); const k = (camY - y) / D; g.fillStyle = BALL()[0];
  for (const p of f.st) for (let i = 0; i < 9; i++) { const v = (p.n * 13 + i * 29) % 17 / 17, e = p.th + rot + (i ? Math.cos(i * .785 + p.n) * (.1 + v * .1) : 0), r = RM + (i ? Math.sin(i * .785 + p.n) * (.2 + v * .22) : 0), c = at(e, r, y), w = c[2] * (i ? .05 + v * .075 : .27); g.globalAlpha = .82; g.beginPath(); g.ellipse(c[0], c[1], w, w * k, 0, 0, 7); g.fill(); } g.restore();
}
const BALL = () => K.neon ? ['#ffd23c', '#ffef9e'] : S.combo >= 3 ? ['#ff6a2a', '#ffc37a'] : ['#ffae1f', '#ffe08a'];
function drawBall(g, y, sq) {
  const p = px(0, y + RB, RM), r = p[2] * RB, c = BALL(), sx = 1 + sq * .3, sy = 1 - sq * .34; g.save(); g.translate(p[0], p[1] + r * (1 - sy)); if (K.neon) { const h = g.createRadialGradient(0, 0, r * .7, 0, 0, r * 2); h.addColorStop(0, 'rgba(255,205,60,.5)'); h.addColorStop(1, 'rgba(255,205,60,0)'); g.fillStyle = h; g.fillRect(-2 * r, -2 * r, 4 * r, 4 * r); }
  g.scale(sx, sy); const q = g.createRadialGradient(-r * .32, -r * .4, r * .08, 0, 0, r); q.addColorStop(0, '#fff6d8'); q.addColorStop(.3, c[1]); q.addColorStop(.62, c[0]); q.addColorStop(1, K.neon ? '#c07800' : S.combo >= 3 ? '#c8340a' : '#d97a00'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
}
/** Башня вместе с мячиком. */
function tower(g) {
  const n0 = S.i, n1 = Math.min(S.fl.length - 1, n0 + 8), T = S.t; column(g, camY - 40, -n1 * GAP);
  for (let i = n1; i >= n0; i--) {
    const f = S.fl[i], y = -i * GAP, rot = S.a + f.sp * T, k = Math.min(6, Math.max(0, i + look / GAP)), l = runs(f.s).sort((a, b) => Math.cos((a[1] + a[2]) / 2 + rot) - Math.cos((b[1] + b[2]) / 2 + rot)); for (const q of l) piece(g, q, y, rot, k); if (f.s[0] === 3) finish(g, y); stains(g, f, y, rot);
    if (i === n0 && !S.dead && S.y > y) { const a = at(0, RM, y), h = Math.max(.25, 1 - (S.y - y) * .3), v = Helix.under(S, f); if (v) { g.fillStyle = `rgba(0,0,30,${.3 * h})`; g.beginPath(); g.ellipse(a[0], a[1], a[2] * RB * h, a[2] * RB * h * (camY - y) / D, 0, 0, 7); g.fill(); } }
    spikes(g, f, y, rot, false, k); const up = i > n0 ? y + GAP : camY + 6; if (i === n0) for (const e of gone) shards(g, e, false); column(g, y, up); spikes(g, f, y, rot, true, k);
  }
  for (const e of gone) shards(g, e, true);
}
/** Пройденная площадка: куски разлетаются. */
function shards(g, e, front) { const t = e.t / e.T, q = t * (e.smash ? 3.4 : 2.1); g.save(); g.globalAlpha = Math.max(0, 1 - t * t); for (const r of e.runs) { const m = (r[1] + r[2]) / 2 + e.rot; if (Math.cos(m) > 0 !== front) continue; piece(g, r, e.y + (e.smash ? 1 : .3) * t - 3.6 * t * t, e.rot + t * .3, 0, [Math.sin(m) * q, Math.min(2.2, Math.cos(m) * q)]); } g.restore(); }
function hud(g) {
  if (!S.lvl || !A) return; const n = Helix.total(S.lvl), k = Math.min(1, S.i / n), w = Math.min(280, A.W * .56), x = CX - w / 2, y = A.y + 16, c = K.neon ? C(hue, 100, 62) : C(hue, 66, K.dark ? 58 : 40), t = K.dark || K.neon ? '#fff' : '#17324a'; K.round(g, x, y - 4, w, 8, 4); g.fillStyle = K.dark || K.neon ? 'rgba(255,255,255,.18)' : 'rgba(20,40,80,.16)'; g.fill(); K.round(g, x, y - 4, Math.max(8, w * k), 8, 4); g.fillStyle = c; g.fill();
  for (const [q, s, on] of [[x - 4, S.lvl, true], [x + w + 4, S.lvl + 1, S.won]]) { g.beginPath(); g.arc(q, y, 14, 0, 7); g.fillStyle = on ? c : K.neon || K.dark ? '#2a3550' : '#fff'; g.fill(); if (!on) { g.strokeStyle = c; g.lineWidth = 2; g.stroke(); } K.text(g, String(s), q, y + .5, 13, on ? K.neon || K.dark ? '#081420' : '#fff' : t, 'center', 700); }
}
/* ── Ход партии ── */
const drop = (v, r) => { const e = Math.random() * 6.28, q = v * (.4 + Math.random() * .6); fx.push({ x: Math.sin(e) * .1, y: S.y + .08, z: RM, vx: Math.sin(e) * q, vz: Math.cos(e) * q * .6, vy: 1.5 + Math.random() * v, r: r * (.5 + Math.random() * .6), t: 0, T: .35 + Math.random() * .25, c: BALL()[0] }); };
function events() {
  for (const e of S.ev) {
    if (e.k === 'hit') { const f = S.fl[e.i]; f.st = f.st || []; if (f.st.length > 5) f.st.shift(); f.st.push({ th: e.th, n: Math.random() * 99 | 0 }); squash = 1; K.tone(250, .09, 'sine', .13, 170); K.noise(.05, 700, .1); if (moved) K.buzz(4); for (let i = 0; i < 6; i++) drop(2.4, .07); }
    else if (e.k === 'pass' || e.k === 'smash') {
      const f = S.fl[e.i], sm = e.k === 'smash'; gone.push({ runs: runs(f.s), y: -e.i * GAP, rot: S.a + f.sp * S.t, t: 0, T: sm ? .65 : .45, smash: sm }); show();
      if (sm) { squash = 1; shake = .22; K.noise(.3, 900, .34); K.tone(190, .25, 'square', .06, 80); K.buzz([12, 20, 26]); for (let i = 0; i < 16; i++) drop(5, .1); K.tip('Площадка разбита', 700); } else { K.tone(380 * 2 ** (Math.min(e.n, 14) * 1.5 / 12), .13, 'triangle', .15); K.buzz(6); fx.push({ s: `+${S.lvl ? e.n * 2 : e.n}`, x: .9, y: S.y + .5, z: RM, vx: 0, vy: 2.2, vz: 0, r: 0, t: 0, T: .7, c: K.neon || K.dark ? '#fff' : '#17324a', still: true }); if (e.n === 3) K.tone(700, .2, 'triangle', .12, 1000); }
    } else if (e.k === 'dead') { shake = .3; squash = 1; over = 0; K.noise(.25, 500, .3); K.tone(230, .35, 'sawtooth', .08, 80); K.buzz(70); for (let i = 0; i < 22; i++) drop(4.5, .11); const n = S.lvl && Helix.total(S.lvl), st = [['этажей', S.i], ['подряд', S.best]]; S.lvl ? K.finish({ win: false, title: 'Мячик на шипах', big: Math.floor(S.i / n * 100) + '%', sub: `уровень ${S.lvl}`, mode: 'level', stats: st, delay: 850 }) : K.finish({ score: S.score, win: null, title: 'Мячик на шипах', mode: 'endless', label: 'Бесконечно', stats: st, delay: 850 }); }
    else if (e.k === 'win') { squash = 1; over = 0; const f = S.fl[S.i]; f.st = [{ th: e.th, n: 3 }]; for (let i = 0; i < 24; i++) drop(6, .1); K.buzz([20, 40, 20, 40, 60]); const v = S.t / Helix.total(S.lvl); K.levelDone({ stars: v < 1.3 ? 3 : v < 2.2 ? 2 : 1, stats: [['время', K.fmt(S.t)], ['касаний', S.hits], ['подряд', S.best]], delay: 1000 }); }
  }
  S.ev.length = 0;
}
const show = () => K.score(S.score, S.lvl ? 'уровень ' + S.lvl : undefined);
function step(dt) {
  if (!S) return; ease = Math.min(1, ease + dt / .7); acc += ease; if (acc < 1) return; acc -= 1; if (keys) { kv = Math.min(4.2, kv + 26 * dt); S.a += keys * kv * dt; } else kv = 0; Helix.step(S, dt); if (!moved) { S.t = 0; S.hits = 0; } events();
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - last)); last = t; if (K.on && K.paused()) { ease = 0; finger = null; } if (S.won) { over += dt; S.vy -= Helix.G * dt; S.y = Math.max(-S.i * GAP, S.y + S.vy * dt); if (S.y <= -S.i * GAP && S.vy < 0) { S.vy = Helix.V * .8; squash = 1; } S.a += dt * .6; }
  const h = HUES[S.lvl ? (S.lvl - 1) % HUES.length : Math.floor(S.i / 40) % HUES.length], dh = ((h - hue + 540) % 360) - 180; hue = (hue + dh * Math.min(1, dt * 2) + 360) % 360; look += (-S.i * GAP - look) * (1 - Math.exp(-dt * 7.5)); camY = look + CAM; squash = Math.max(0, squash - dt * 7); shake = Math.max(0, shake - dt);
  for (const e of gone) e.t += dt; gone = gone.filter(e => e.t < e.T); for (const e of fx) { e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; if (!e.still) e.vy -= 13 * dt; } fx = fx.filter(e => e.t < e.T);
  if (S.combo >= 3 && !S.dead) for (let i = 0; i < 2; i++) fx.push({ x: (Math.random() - .5) * .3, y: S.y + .4 + Math.random() * .3, z: RM - .1, vx: 0, vy: 3 + Math.random() * 3, vz: 0, r: .2 + Math.random() * .1, t: 0, T: .3, c: Math.random() < .5 ? '#ff7a2a' : '#ffd23c', still: true });
  back(g, A.W, A.H); g.save(); if (shake && !K.calm) g.translate(Math.sin(shake * 85) * shake * 20, 0); tower(g); const sp = !S.dead && S.vy < -9 ? -.45 * Math.min(1, (-S.vy - 9) / 8) : 0;
  if (sp && !K.calm) { const a = px(0, S.y + RB, RM), b = px(0, S.y + RB + 1.6, RM), w = a[2] * RB * .85, gr = g.createLinearGradient(0, a[1], 0, b[1]); gr.addColorStop(0, S.combo >= 3 ? 'rgba(255,110,40,.6)' : 'rgba(255,190,60,.45)'); gr.addColorStop(1, 'rgba(255,190,60,0)'); g.beginPath(); g.moveTo(a[0] - w, a[1]); g.lineTo(b[0], b[1]); g.lineTo(a[0] + w, a[1]); g.fillStyle = gr; g.fill(); }
  for (const e of fx) if (!e.s) dot(g, e); drawBall(g, S.y, S.dead ? 1.6 : squash > 0 ? squash : sp); for (const e of fx) if (e.s) { const p = px(e.x, e.y, e.z); g.globalAlpha = Math.min(1, (1 - e.t / e.T) * 2); K.text(g, e.s, p[0], p[1], Math.max(15, p[2] * .42), e.c, 'left', 800); g.globalAlpha = 1; } g.restore(); hud(g);
}
function dot(g, e) { const p = px(e.x, e.y, Math.min(3.5, e.z)), k = 1 - e.t / e.T; g.globalAlpha = Math.min(1, k * 1.5); g.fillStyle = e.c; g.beginPath(); g.arc(p[0], p[1], p[2] * e.r * (.4 + .6 * k), 0, 7); g.fill(); g.globalAlpha = 1; }
const turn = da => { if (!S || S.dead) return; if (!moved) { moved = true; K.tip(''); } S.a += da; };

const K = KuGame({
  id: 'helix', title: 'Прыгучий мячик', sub: 'Крутите башню и ведите мячик вниз через просветы', color: '#35b6d9', heroText: '#fff',
  rules: '<p>Мячик прыгает сам, а вы крутите башню: ведите пальцем влево и вправо. Подставьте просвет — мячик провалится ниже.</p><ul><li>Красные куски с шипами заканчивают игру.</li><li>Пролетите три этажа и больше без касания — мячик загорится и разобьёт следующую площадку, даже с шипами.</li><li>Дальше просветы уже, а некоторые площадки крутятся сами.</li></ul><p>За каждый этаж подряд очков больше: 1, 2, 3 и так далее. На уровнях нужно дойти до клетчатого финиша, звёзды — за скорость.</p>', keys: 'С клавиатуры: ← и → или A и D крутят башню, P — пауза.',
  modes: [{ v: 'next', title: 'Играть', sub: K => 'уровень ' + Math.min(60, K.data.lvl + 1) }, { v: 'endless', title: 'Бесконечно', half: true, sub: K => K.best('endless') ? 'рекорд: ' + K.best('endless') : 'на рекорд' }, { v: 'levels', title: 'Уровни', half: true, sub: K => `${Math.min(60, K.data.lvl)} из 60` }],
  levels: { total: 60, group: n => ['Разминка', 'Уже просветы', 'Крутящиеся площадки', 'Мастерам'][n <= 12 ? 0 : n <= 26 ? 1 : n <= 43 ? 2 : 3] }, duel: { secs: 90, retry: true },
  start(mode, o) {
    if (mode === 'next') return K.play('level', { n: Math.min(60, K.data.lvl + 1) }); const n = mode === 'level' ? Math.max(1, Math.min(60, o.n | 0)) : 0; S = o.load ? Helix.load(o.load, n, K.rnd) : Helix.make(o.seed || K.seed(), n, K.rnd); hue = HUES[n ? (n - 1) % HUES.length : Math.floor(S.i / 40) % HUES.length];
    look = -S.i * GAP; camY = look + CAM; gone = []; fx = []; ease = 1; acc = 0; moved = !!o.load; keys = kv = shake = squash = over = 0; finger = null; show(); if (!o.again && (n < 4 || o.load)) K.tip(o.load ? 'Продолжаем с того же этажа' : n < 2 ? 'Ведите пальцем влево или вправо — башня крутится' : 'Три этажа без касания — и мячик разобьёт площадку', 4000);
  },
  save: () => S && !S.dead && !S.won && S.i ? Helix.pack(S) : null, step, draw, layout,
  down(x, y, id) { if (!finger) finger = { id, x }; }, move(x, y, id) { if (!finger) { finger = { id, x }; return; } if (finger.id !== id) return; turn((x - finger.x) * 4 / Math.min(480, A.W)); finger.x = x; }, up(x, y, id) { if (finger && finger.id === id) finger = null; },
  key(c) { const d = c === 'ArrowLeft' || c === 'KeyA' ? -1 : c === 'ArrowRight' || c === 'KeyD' ? 1 : 0; if (!d) return false; if (keys !== d) kv = 1.5; keys = d; turn(0); return true; }, keyup(c) { if ((c === 'ArrowLeft' || c === 'KeyA') && keys < 0 || (c === 'ArrowRight' || c === 'KeyD') && keys > 0) keys = 0; },
  hero(g, w, h, t, Z) {
    const keep = [S, A, F, CX, CY, camY, look, gone, hue]; if (!heroTower) { heroTower = Helix.make(3, 9, K.rnd); heroTower.fl.forEach((f, i) => { f.sp = 0; if (!i) f.s = heroTower.fl[4].s; }); } hue = 194; const T = 2 * Helix.V / Helix.G, q = t % T; S = heroTower; S.i = 0; S.y = Helix.V * q - Helix.G * q * q / 2; S.vy = Helix.V - Helix.G * q; S.t = 0; S.a = t * .45; S.combo = 0; gone = []; look = 0; camY = CAM;
    A = { W: w, H: h }; const u = Math.min(Z.w / 6.2, Math.max(Z.h, 110) / 4.4, 105); F = u * D; CX = Z.x + Z.w / 2; CY = Z.y + Math.max(Z.h, 60) * .56 - F / (D - RM) * CAM; back(g, w, h); if (!K.neon && !K.dark) { const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, '#1b7fa6'); v.addColorStop(1, '#9fe0f2'); g.fillStyle = v; g.fillRect(0, 0, w, h); }
    roof = Math.min(4.1, camY - (Z.y + 24 - CY) / (F / D)); tower(g); drawBall(g, S.y, q < .08 ? 1 - q / .08 : 0); roof = null; [S, A, F, CX, CY, camY, look, gone, hue] = keep;
  }
});
let heroTower = null;
K.ready();
