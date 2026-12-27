'use strict';
/* Флаппи мячик: рисунок и управление. Правила и физика — logic.js (объект Flap). Мир: 1 единица = U пикселей, y — вверх от земли GY. */
let S = null, wait = true, ease = 1, acc = 0, cam = 0, U = 5, GY = 0, BX = 0, A = null, fx = [], nets = new Map(), wing = 9, last = 0, shake = 0;
const LEAD = 17;                                                       // мяч держится в 17 единицах от левого края: столько же видно позади
const LOOK = {
  day: { sky: ['#fff3d3', '#f8d999'], sun: '#fffaf0', cloud: '#fffaf0', far: '#f3cf90', mid: '#eebb75', near: '#e2a159', ground: '#d98f48', stone: '#c67b38', ink: '#33170c', net: '#fffaf0', ring: '#ea5b52', ringD: '#b93a3a', ok: '#5fbf7a', ball: '#f58a34', ballD: '#d4661c', wing: '#ffffff', wingD: '#e6ddd2', text: '#7a3a12' },
  night: { sky: ['#2b2146', '#8a5560'], sun: '#ffe9c4', cloud: '#6d4c6c', far: '#5d4057', mid: '#4d3450', near: '#3e2a45', ground: '#33223b', stone: '#4c3450', ink: '#170d18', net: '#ffeeda', ring: '#ff6a5e', ringD: '#b8403f', ok: '#6fdc92', ball: '#ff9640', ballD: '#d96a20', wing: '#fff8ee', wingD: '#d9c9cf', text: '#ffe2b8' },
  neon: { sky: ['#07061a', '#1b0d38'], sun: '#ff4fa0', cloud: '#2a1a5a', far: '#1a1040', mid: '#150c36', near: '#100829', ground: '#0c0620', stone: '#3a1f70', ink: '#07061a', net: '#bfeaff', ring: '#ff4f7b', ringD: '#8f1d4b', ok: '#5dffa8', ball: '#ff9a3c', ballD: '#8a3a10', wing: '#bfeaff', wingD: '#4aa8e0', text: '#ffd9a0' }
};
const look = () => K.neon ? LOOK.neon : K.dark ? LOOK.night : LOOK.day;
const X = x => BX + (x - cam) * U, Y = y => GY - y * U;

function layout(a) { A = a; U = Math.min((a.h - 26) / 98, a.w / 56); GY = a.y + a.h - Math.max(26, (a.h - 98 * U) * .75); BX = a.x + Math.max(LEAD * U, a.m === 'p' ? 0 : a.w * .24); }
function flap() { if (!S || S.dead) return; if (wait) { wait = false; ease = 1; K.tip(''); } Flap.flap(S); }
/** События правил → звук, искры, надписи. */
function events() {
  for (const e of S.ev) {
    if (e.k === 'flap') { wing = 0; K.noise(.09, 900, .16); K.tone(300, .08, 'sine', .07, 430); for (let i = 0; i < 3; i++) fx.push({ k: 'puff', x: S.x - 3, y: S.y - 3, vx: -8 - Math.random() * 10, vy: -12 - Math.random() * 10, t: 0, T: .4, r: 1.1 }); }
    else if (e.k === 'rim') { const v = Math.min(1, e.v / 70), n = net(e.q); n.v += e.q.ux * 2 + S.vx * .3; n.u += v * 14; if (v > .08) { K.tone(230 + v * 90, .16, 'triangle', .08 + v * .16, 170); K.noise(.05, 2500, v * .16); K.buzz(6 + v * 14 | 0); for (let i = 0; i < 5 * v + 1; i++) fx.push(spark(e.x, e.y, '#fff', 26)); } }
    else if (e.k === 'pass') {
      const [cx, cy] = Flap.at(e.q, S.t), P = look(), n = net(e.q); n.v += S.vx * .8; n.u += Math.max(0, -S.vy) * .3; K.score(S.score); fx.push({ k: 'ring', q: e.q, t: 0, T: .9 }, { k: 'text', x: cx, y: cy + 9, s: e.clean ? `+${e.n}` : '+1', c: e.clean && e.n > 2 ? P.ring : P.text, big: e.clean ? 1 : .7, t: 0, T: .9 });
      if (e.clean) { K.tone(440 * 2 ** (Math.min(e.n, 10) * 2 / 12), .16, 'triangle', .2); K.tone(660 * 2 ** (Math.min(e.n, 10) * 2 / 12), .22, 'triangle', .14, 0, .06); K.buzz([8, 18, 8]); for (let i = 0; i < 10; i++) fx.push(spark(cx, cy, i % 2 ? P.ok : '#ffd76a', 40)); if (e.n === 2) K.tip('Чисто: серия ×2', 900); else if (e.n === 3) K.tip('Мяч загорелся: ×3', 1000); } else K.tone(520, .12, 'triangle', .16);
    } else if (e.k === 'dead') { shake = .3; K.noise(.3, S.dead === 'ground' ? 320 : 700, .3); K.tone(210, .3, 'sawtooth', .07, 90); K.buzz(60); finish(); }
  }
  S.ev.length = 0;
}
const spark = (x, y, c, v) => { const a = Math.random() * 6.28, q = v * (.4 + Math.random() * .6); return { k: 'dot', x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q + 8, c, t: 0, T: .45 + Math.random() * .3, r: .5 + Math.random() * .5, g: 170 }; };
function finish() { K.finish({ score: S.score, win: null, title: S.dead === 'miss' ? 'Кольцо позади' : 'Мяч на земле', mode: 'play', label: 'Флаппи мячик', stats: [['колец', S.got], ['чистых', S.clean]], delay: 950 }); }

/* ── Фон ── */
function hills(g, W, sx, base, amp, len, seed, color, line) {
  g.beginPath(); g.moveTo(-4, GY + 4); for (let x = -4; x <= W + 14; x += 10) { const q = (x + sx) / len + seed; g.lineTo(x, base - amp * (.62 * Math.sin(q) + .38 * Math.sin(q * 2.3 + seed) + .5)); } g.lineTo(W + 14, GY + 4); g.closePath(); g.fillStyle = color; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = 1.5; g.stroke(); }
}
function cloud(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.arc(x + r * 1.1, y - r * .5, r * 1.25, 0, 7); g.arc(x + r * 2.4, y, r * .95, 0, 7); g.rect(x, y, r * 2.4, r * .97); g.fill(); }
function palm(g, x, y, h, c) { g.strokeStyle = g.fillStyle = c; g.lineWidth = h * .07; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + h * .02, y - h * .5, x + h * .14, y - h); g.stroke(); for (const a of [-2.9, -2.3, -1.3, -.5, .1]) { const cx = x + h * .14, cy = y - h, ex = cx + Math.cos(a) * h * .5, ey = cy + Math.sin(a) * h * .32 + h * .12; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo((cx + ex) / 2, cy + Math.sin(a) * h * .5 - h * .08, ex, ey); g.quadraticCurveTo((cx + ex) / 2, cy + Math.sin(a) * h * .3, cx, cy); g.fill(); } }
function scene(g, W, H, sx, P, t, k, menu) {
  const n = K.neon, gr = g.createLinearGradient(0, 0, 0, GY); gr.addColorStop(0, P.sky[0]); gr.addColorStop(1, P.sky[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H); const m = Math.min(W, H), sun = m * .13, x0 = W * .74 - sx * .02 % (W * .2), y0 = GY - (GY * .62);
  if (K.dark || n) { g.fillStyle = '#fff'; for (let i = 0; i < 46; i++) { g.globalAlpha = .25 + .45 * Math.abs(Math.sin(t * .9 + i * 2.1)); g.fillRect((i * 97.7 + 31) % 100 / 100 * W, (i * 53.9 + 7) % 100 / 100 * GY * .7, 1 + i % 2, 1 + i % 2); } g.globalAlpha = 1; }
  if (!menu) { g.fillStyle = P.sun; g.globalAlpha = .28; g.beginPath(); g.arc(x0, y0, sun * 1.45, 0, 7); g.fill(); g.globalAlpha = 1; g.beginPath(); g.arc(x0, y0, sun, 0, 7); if (n) { g.strokeStyle = P.sun; g.lineWidth = 2.5; g.stroke(); } else g.fill(); }
  const span = W + 260; for (let i = 0; i < 5; i++) { const r = 11 + (i * 7) % 15, x = ((i * span / 5 + i * 37 - sx * .14 * (1 + i % 3 * .25)) % span + span) % span - 130; g.globalAlpha = menu ? .14 : n ? .6 : .75; cloud(g, x, GY * (.14 + (i * 29 % 41) / 100), r * k, P.cloud); } g.globalAlpha = 1;
  const h = GY, sp = 330 * k; hills(g, W, sx * .22, h - h * .13, h * .1, 150 * k, 1, P.far, n && '#5b2fb0');
  for (let i = Math.floor((sx * .22 - 100) / sp); i * sp < sx * .22 + W + 100; i++) { const x = i * sp + 120 * k - sx * .22, q = 60 * k + (i & 3) * 14 * k, y = h - h * .1; g.beginPath(); g.moveTo(x - q, y); g.lineTo(x, y - q * 1.05); g.lineTo(x + q, y); g.closePath(); g.fillStyle = n ? P.far : K.mix(P.far, K.dark ? .1 : .28); g.fill(); if (n) { g.strokeStyle = '#5b2fb0'; g.stroke(); } else { g.beginPath(); g.moveTo(x, y - q * 1.05); g.lineTo(x + q, y); g.lineTo(x + q * .2, y); g.closePath(); g.fillStyle = P.mid; g.globalAlpha = .6; g.fill(); g.globalAlpha = 1; } }
  hills(g, W, sx * .42, h - h * .05, h * .08, 120 * k, 4, P.mid, n && '#7a3fd0'); const s2 = 260 * k; for (let i = Math.floor((sx * .62 - 60) / s2); i * s2 < sx * .62 + W + 60; i++) if ((i * 7 & 3) !== 1) palm(g, i * s2 + (i * 53 & 63) * k - sx * .62, h - h * .02, (52 + (i * 31 & 31)) * k, n ? '#8a4be0' : P.near);
  hills(g, W, sx * .62, h - h * .005, h * .045, 90 * k, 2, P.near, n && '#a24bf0');
  g.fillStyle = P.ground; g.fillRect(0, GY, W, H - GY); g.fillStyle = n ? '#ff9a3c' : P.stone; g.fillRect(0, GY, W, n ? 2 : 4 * k); g.fillStyle = P.stone; for (let i = Math.floor(sx / 46); i * 46 < sx + W + 20; i++) { const x = i * 46 + (i * 29 & 31) - sx, y = GY + 12 + (i * 17 & 15) + (i & 1) * Math.max(0, (H - GY - 40) * .5); g.beginPath(); g.ellipse(x, y, 5 + (i & 3) * 2, 2.2, 0, 0, 7); g.fill(); }
}
/* ── Сетка: x — отклонение низа вбок, s — растяжение вниз; обе — затухающие пружины. Только рисунок, на полёт не влияет. ── */
const HANG = 9.5, net = q => nets.get(q.k) || (nets.set(q.k, { x: 0, v: 0, s: 0, u: 0 }), nets.get(q.k));
function netStep(q, dt) {
  const n = net(q), [cx, cy] = Flap.at(q, S.t), dy = cy - S.y; if (K.calm) { n.x = n.v = n.s = n.u = 0; return; }
  if (!S.dead && dy > 0 && dy < HANG + 3 && Math.abs(S.x - cx - n.x * .6) < q.a * .75 + Flap.R) { n.v += (S.vx - n.v) * Math.min(1, dt * 7); if (Math.abs(S.x - cx) < q.a * .7) n.u += (Math.max(-25, Math.min(25, -S.vy)) - n.u) * Math.min(1, dt * 6); }      // мяч идёт сквозь сетку и тянет её за собой
  n.v += (-130 * n.x - 4.2 * n.v - q.ux * 5) * dt; n.u += (-190 * n.s - 5.5 * n.u) * dt; n.x = Math.max(-6, Math.min(6, n.x + n.v * dt)); n.s = Math.max(-4, Math.min(5, n.s + n.u * dt));
}
/** Половина сетки: ромбы между ободом (он наклонён) и низом (он висит ровно). */
function mesh(g, q, near, P, alpha, dy) {
  const [cx, cy] = q.pos || Flap.at(q, S.t), n = q.pos ? { x: 0, s: 0 } : net(q), a = q.a * U, th = q.pos ? q.th : Flap.tilt(q), N = 6, L = 3, len = (HANG + n.s) * U, x0 = X(cx), y0 = Y(cy) + dy; g.save(); g.globalAlpha = alpha * (near ? 1 : .55); g.lineCap = g.lineJoin = 'round'; g.beginPath();
  const at = (i, j) => { const f = j / L, k = (i / N + (near ? 0 : 1)) * Math.PI, r = a * (1 - .42 * f), px = Math.cos(k) * r, py = Math.sin(k) * r * .34, h = th * (1 - f); return [x0 + px * Math.cos(h) + py * Math.sin(h) + n.x * U * f ** 1.4, y0 - px * Math.sin(h) + py * Math.cos(h) + len * f]; };
  for (let i = 0; i <= N; i++) for (const d of [-1, 1]) { let k = i; g.moveTo(...at(i, 0)); for (let j = 1; j <= L; j++) { k += d; if (k < 0 || k > N) break; g.lineTo(...at(k, j)); } } for (const [i, d] of [[0, 1], [N, -1]]) { g.moveTo(...at(i, 1)); g.lineTo(...at(i + d, 2)); g.lineTo(...at(i, 3)); g.moveTo(...at(i, 0)); for (let j = 1; j <= L; j++) g.lineTo(...at(i, j)); } g.moveTo(...at(0, L)); for (let i = 1; i <= N; i++) g.lineTo(...at(i, L));
  if (K.neon) { g.strokeStyle = P.net; g.lineWidth = Math.max(1, U * .2); g.globalAlpha *= .75; g.stroke(); } else { g.strokeStyle = P.ink; g.globalAlpha *= .5; g.lineWidth = U * .75; g.stroke(); g.globalAlpha /= .5; g.strokeStyle = P.net; g.lineWidth = U * .38; g.stroke(); } g.restore();
}
/* ── Кольцо: овал в наклоне. Сначала дальняя половина обода, потом мяч, потом ближняя. ── */
function rim(g, q, near, P, alpha, scale, dy) {
  mesh(g, q, near, P, alpha, dy || 0);
  const [cx, cy] = q.pos || Flap.at(q, S.t), a = q.a * U * (scale || 1), b = a * .34, w = Flap.TUBE * 2 * U; g.save(); g.globalAlpha = alpha; g.translate(X(cx), Y(cy) + (dy || 0)); g.rotate(q.pos ? -q.th : -Flap.tilt(q)); g.lineCap = 'round';
  const col = q.done ? P.ok : q.bad ? '#8d8d95' : P.ring, arc = () => { g.beginPath(); g.ellipse(0, 0, a, b, 0, near ? 0 : Math.PI, near ? Math.PI : Math.PI * 2); };
  if (K.neon) { g.shadowColor = col; g.shadowBlur = 12; arc(); g.strokeStyle = col; g.lineWidth = w * .62; g.stroke(); g.shadowBlur = 0; g.strokeStyle = '#fff'; g.globalAlpha = alpha * .8; g.lineWidth = w * .16; g.stroke(); }
  else { arc(); g.strokeStyle = P.ink; g.lineWidth = w + U * 1.1; g.stroke(); g.strokeStyle = near ? col : K.mix(col, -.22); g.lineWidth = w; g.stroke(); if (near) { g.beginPath(); g.ellipse(0, -w * .22, a, b, 0, .5, 2.3); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = w * .2; g.stroke(); } }
  g.restore();
}
/** Крыло: три пера; f — взмах 0…1. */
function drawWing(g, r, f, P, back) {
  g.save(); g.translate(-r * .42, -r * .34); g.rotate((back ? .5 : .12) + (-.75 + f * 1.45) * (back ? .8 : 1)); g.scale(back ? .8 : 1, 1); g.beginPath(); g.moveTo(r * .22, -r * .05); g.bezierCurveTo(0, -r * .62, -r * .85, -r * .62, -r * 1.2, -r * .34); g.bezierCurveTo(-r * 1.42, -r * .12, -r * 1.12, r * .06, -r * .98, r * .02); g.bezierCurveTo(-r * 1.12, r * .26, -r * .78, r * .36, -r * .66, r * .26); g.bezierCurveTo(-r * .72, r * .52, -r * .2, r * .56, r * .1, r * .34); g.bezierCurveTo(r * .34, r * .2, r * .32, 0, r * .22, -r * .05); g.closePath();
  if (K.neon) { g.fillStyle = 'rgba(80,180,240,.28)'; g.fill(); g.strokeStyle = P.wing; g.lineWidth = Math.max(1.5, r * .08); g.stroke(); } else { g.fillStyle = back ? P.wingD : P.wing; g.fill(); g.strokeStyle = P.ink; g.lineWidth = Math.max(1.5, r * .12); g.lineJoin = 'round'; g.stroke(); }
  g.restore();
}
function drawBall(g, x, y, r, a, f, tilt, P, hot) {
  g.save(); g.translate(x, y); g.rotate(tilt); drawWing(g, r, f, P, true); g.save(); g.rotate(a); const c = hot ? '#ff6a2a' : P.ball; g.beginPath(); g.arc(0, 0, r, 0, 7);
  if (K.neon) { g.fillStyle = '#2a1206'; g.fill(); g.shadowColor = P.ball; g.shadowBlur = 14; g.strokeStyle = P.ball; g.lineWidth = r * .12; g.stroke(); g.shadowBlur = 0; } else { g.fillStyle = P.ballD; g.fill(); g.save(); g.clip(); g.rotate(-a); g.beginPath(); g.arc(-r * .14, -r * .16, r * .96, 0, 7); g.fillStyle = c; g.fill(); g.beginPath(); g.ellipse(-r * .3, -r * .55, r * .34, r * .16, -.5, 0, 7); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill(); g.restore(); }
  g.save(); g.beginPath(); g.arc(0, 0, r, 0, 7); g.clip(); g.strokeStyle = K.neon ? P.ball : P.ink; g.lineWidth = r * (K.neon ? .07 : .105); g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r * .24, 0, 0, r); g.moveTo(-r, r * .1); g.quadraticCurveTo(0, -r * .2, r, r * .1); g.stroke(); g.beginPath(); g.arc(-r * 1.12, -r * .2, r * .72, -1.2, 1.4); g.stroke(); g.beginPath(); g.arc(r * 1.12, r * .2, r * .72, 1.9, 4.6); g.stroke(); g.restore();
  if (!K.neon) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = P.ink; g.lineWidth = r * .13; g.stroke(); } g.restore(); drawWing(g, r, f, P, false); g.restore();
}
const wingAt = t => t < .09 ? t / .09 : Math.max(0, 1 - (t - .09) / .2);                       // резко вниз, мягко вверх

function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - last)), P = look(); last = t; if (K.on && K.paused()) ease = 0; wing += dt; shake = Math.max(0, shake - dt);
  if (S.dead && dt) Flap.rest(S, dt);
  const tx = S.x; cam += (tx - cam) * (Math.abs(tx - cam) > 60 ? 1 : 1 - Math.exp(-dt * 9)); g.save(); if (shake && !K.calm) g.translate(Math.sin(shake * 80) * shake * 16, 0); scene(g, A.W, A.H, cam * U, P, t, Math.min(1.5, U / 6));
  for (const e of fx) { e.t += dt; if (e.vx !== undefined) { e.x += e.vx * dt; e.y += e.vy * dt; if (e.g) e.vy -= e.g * dt; } } fx = fx.filter(e => e.t < e.T);
  const vis = S.rings.filter(q => !q.done && X(q.x) < A.W + q.a * U * 1.6 && X(q.x) > -q.a * U * 2), drop = fx.filter(e => e.k === 'ring'), all = [...drop.map(e => [e.q, Math.min(1, 1.35 * (1 - e.t / e.T)), 1, K.calm ? 0 : e.t * e.t * 40]), ...vis.map(q => [q, 1, 1, 0])]; if (S.dead === 'miss') { const q = vis[0]; if (q) q.bad = true; }
  if (!K.on || !K.paused()) for (const a of all) netStep(a[0], dt); if (nets.size > 40) for (const k of nets.keys()) if (k < S.got - 3) nets.delete(k);
  for (const a of all) rim(g, a[0], false, P, a[1], a[2], a[3]);
  const hot = S.mult >= 3 && !S.dead; if (hot && !K.calm || hot && Math.random() < .3) for (let i = 0; i < 2; i++) fx.push({ k: 'fire', x: S.x - 1 + Math.random() * 2, y: S.y - 1.5 + Math.random() * 3, vx: -6, vy: 5 + Math.random() * 8, t: 0, T: .3 + Math.min(.35, S.mult * .04), r: 2.4 + Math.min(1.6, S.mult * .2) });
  for (const e of fx) { const k = 1 - e.t / e.T; if (e.k === 'fire') { g.globalAlpha = k * .75; g.fillStyle = k > .7 ? '#ffe27a' : k > .4 ? '#ff9a2e' : '#f2503a'; g.beginPath(); g.arc(X(e.x), Y(e.y), e.r * k * U, 0, 7); g.fill(); } else if (e.k === 'puff') { g.globalAlpha = k * .5; g.fillStyle = K.neon ? '#7fd4ff' : '#fff'; g.beginPath(); g.arc(X(e.x), Y(e.y), e.r * (1.6 - k) * U, 0, 7); g.fill(); } } g.globalAlpha = 1;
  const hi = Math.max(0, S.y / 96); g.fillStyle = '#000'; g.globalAlpha = .2 * (1 - hi * .7); g.beginPath(); g.ellipse(X(S.x), GY + 7, Flap.R * U * (1.05 - hi * .5), 4, 0, 0, 7); g.fill(); g.globalAlpha = 1;
  const y = S.y + (wait && !K.calm ? Math.sin(t * 3.2) * 1.6 : 0), f = wait ? .5 + .5 * Math.sin(t * 9) : wingAt(wing); drawBall(g, X(S.x), Y(y), Flap.R * U, -S.ang, f, Math.max(-.42, Math.min(.42, -S.vy / 300 - S.w * .012)), P, hot);
  for (const a of all) rim(g, a[0], true, P, a[1], a[2], a[3]);
  for (const e of fx) { const k = 1 - e.t / e.T; if (e.k === 'dot') { g.globalAlpha = k; g.fillStyle = e.c; g.beginPath(); g.arc(X(e.x), Y(e.y), e.r * U * (.4 + k * .6), 0, 7); g.fill(); } else if (e.k === 'text') { g.globalAlpha = Math.min(1, k * 2); K.text(g, e.s, X(e.x), Y(e.y + (1 - k) * 8), U * 6.4 * e.big, e.c, 'center', 800); } } g.globalAlpha = 1;
  if (S.mult > 1 && !S.dead && !fx.some(e => e.k === 'text')) K.text(g, `серия ×${S.mult}`, X(S.x), Y(Math.min(y + 9, 95)), Math.max(13, U * 2.4), P.text, 'center', 700); g.restore();
}

const K = KuGame({
  id: 'flapball', title: 'Флаппи мячик', sub: 'Взмахивайте крыльями и ведите мяч через кольца', color: '#f29a3f', heroText: '#fff7e6',
  rules: '<p>Нажатие — взмах крыльев: он толкает мяч вверх и вперёд. Падающему мячу взмах помогает сильнее, частые взмахи — слабее. Проведите его через каждое кольцо <b>сверху вниз</b>.</p><p>От обода мяч отскакивает и закручивается, а кольцо качается — подождите, пока успокоится, или ловите момент. Прошли, не задев обод, — серия растёт: ×2, ×3 и так до ×10, а мяч загорается. Задели — серия начинается сначала.</p><p>Игра заканчивается, если мяч упал на землю или кольцо осталось позади. Первые десять колец широкие, дальше они становятся уже, наклоняются и начинают двигаться.</p>', keys: 'С клавиатуры: пробел или ↑ — взмах, P — пауза.',
  modes: [{ v: 'play', title: 'Играть', sub: K => K.best('play') ? `рекорд: ${K.best('play')}` : 'сколько колец получится?' }],
  duel: { secs: 90, retry: true },
  start(mode, o) {
    S = o.load ? Flap.load(o.load, K.rnd) : Flap.make(o.seed || K.seed(), K.rnd); wait = true; ease = 1; acc = 0; cam = S.x; fx = []; nets.clear(); wing = 9; shake = 0; K.score(S.score); if (!o.again) K.tip(o.load ? 'Нажмите, чтобы лететь дальше' : 'Нажимайте, чтобы взмахивать крыльями. Кольцо проходим сверху вниз', 5000);
  },
  save() { if (!S || S.dead || !S.got) return null; const { ev, last: l, ...s } = S; return { ...s, last: l }; },
  step(dt) { if (wait || !S) return; ease = Math.min(1, ease + dt / .8); acc += ease; if (acc < 1) return; acc -= 1; Flap.step(S, dt, K.rnd); events(); },          // после паузы время разгоняется плавно
  layout, down: flap, key: c => c === 'Space' || c === 'ArrowUp' || c === 'Enter' || c === 'KeyW' ? (flap(), true) : false, draw,
  hero(g, w, h, t, Z) {
    const keep = [U, GY, BX, cam], P = K.neon ? LOOK.neon : K.dark ? LOOK.night : { ...LOOK.day, sky: ['#d98a3c', '#f6cf8c'] }, k = Math.max(.55, Math.min(2.1, Math.min(Z.w / 330, Z.h / 230))); GY = Math.min(h, Z.y + Z.h * (Z.h > 200 ? .98 : 1) + 20); scene(g, w, h, t * 40, P, t, k, true);
    const ph = t * .55 % 1, y = Math.sin(ph * Math.PI) * 34 - ph * 46 + 20, cx = Z.x + Z.w / 2; U = 5.4 * k; cam = 0; BX = cx + 22 * k; GY = Z.y + Z.h * .5 + 50 * k; const q = { a: 12.5, th: .16, pos: [0, 4] }; rim(g, q, false, P, 1); drawBall(g, cx - 18 * k + ph * 0, Z.y + Z.h * .5 - (y * .5 + 22) * k, 33 * k, t * .5, wingAt(t * 1.1 % 1 * .9), -.08, P, false); rim(g, q, true, P, 1); [U, GY, BX, cam] = keep;
  }
});
K.ready();
