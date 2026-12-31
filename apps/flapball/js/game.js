'use strict';
/* Флаппи мячик: рисунок и управление. Правила и физика — logic.js (объект Flap). Мир: 1 единица = U пикселей, y — вверх от земли GY. */
let S = null, wait = true, ease = 1, acc = 0, cam = 0, U = 5, GY = 0, BX = 0, A = null, fx = [], wing = 9, last = 0, shake = 0;
const LEAD = 11;                                                       // мяч держится у левого края: впереди видно следующее кольцо целиком
const LOOK = {
  day: { wall: '#dfcbaa', brick: '#d9c39f', seam: '#a8906a', band: '#8b8b8b', ink: '#0c0806', ring: '#f5140f', ringD: '#8e0704', ok: '#3fb95f', ball: '#fa8b2a', ballD: '#dd6a14', wing: '#ffffff', wingD: '#ebe6de', text: '#5a3312' },
  night: { wall: '#3a3040', brick: '#42374a', seam: '#6b5b70', band: '#1f1a26', ink: '#0b070d', ring: '#ff3b30', ringD: '#8a1512', ok: '#5fd483', ball: '#ff9640', ballD: '#d96a20', wing: '#fff8ee', wingD: '#d9c9cf', text: '#ffe2b8' },
  neon: { wall: '#0b0820', brick: '#110c2e', seam: '#4a2f9a', band: '#060412', ink: '#07061a', ring: '#ff4f7b', ringD: '#8f1d4b', ok: '#5dffa8', ball: '#ff9a3c', ballD: '#8a3a10', wing: '#bfeaff', wingD: '#4aa8e0', text: '#ffd9a0' }
};
const look = () => K.neon ? LOOK.neon : K.dark ? LOOK.night : LOOK.day;
const X = x => BX + (x - cam) * U, Y = y => GY - y * U;

function layout(a) { A = a; U = Math.min((a.h - 12) / (Flap.H + 3), a.w / 71); GY = a.y + a.h - Math.max(8, (a.h - Flap.H * U) * .5); BX = a.x + Math.max(LEAD * U, a.m === 'p' ? 0 : a.w * .24); }
function flap() { if (!S || S.dead) return; if (wait) { wait = false; ease = 1; K.tip(''); } Flap.flap(S); }
/** События правил → звук, искры, надписи. */
function events() {
  for (const e of S.ev) {
    if (e.k === 'flap') { wing = 0; K.noise(.09, 900, .16); K.tone(300, .08, 'sine', .07, 430); for (let i = 0; i < 3; i++) fx.push({ k: 'puff', x: S.x - 3, y: S.y - 3, vx: -8 - Math.random() * 10, vy: -12 - Math.random() * 10, t: 0, T: .4, r: 1.1 }); }
    else if (e.k === 'rim') { const v = Math.min(1, e.v / 70); if (v > .08) { K.tone(230 + v * 90, .16, 'triangle', .08 + v * .16, 170); K.noise(.05, 2500, v * .16); K.buzz(6 + v * 14 | 0); for (let i = 0; i < 5 * v + 1; i++) fx.push(spark(e.x, e.y, '#fff', 26)); } }
    else if (e.k === 'pass') {
      const [cx, cy] = Flap.at(e.q, S.t), P = look(); K.score(S.score); fx.push({ k: 'ring', q: e.q, t: 0, T: .9 }, { k: 'text', x: cx, y: cy + 9, s: e.clean ? `+${e.n}` : '+1', c: e.clean && e.n > 2 ? P.ring : P.text, big: e.clean ? 1 : .7, t: 0, T: .9 });
      if (e.clean) { K.tone(440 * 2 ** (Math.min(e.n, 10) * 2 / 12), .16, 'triangle', .2); K.tone(660 * 2 ** (Math.min(e.n, 10) * 2 / 12), .22, 'triangle', .14, 0, .06); K.buzz([8, 18, 8]); for (let i = 0; i < 10; i++) fx.push(spark(cx, cy, i % 2 ? P.ok : '#ffd76a', 40)); if (e.n === 2) K.tip('Чисто: серия ×2', 900); else if (e.n === 3) K.tip('Мяч загорелся: ×3', 1000); } else K.tone(520, .12, 'triangle', .16);
    } else if (e.k === 'dead') { shake = .3; K.noise(.3, S.dead === 'ground' ? 320 : 700, .3); K.tone(210, .3, 'sawtooth', .07, 90); K.buzz(60); finish(); }
  }
  S.ev.length = 0;
}
const spark = (x, y, c, v) => { const a = Math.random() * 6.28, q = v * (.4 + Math.random() * .6); return { k: 'dot', x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q + 8, c, t: 0, T: .45 + Math.random() * .3, r: .5 + Math.random() * .5, g: 170 }; };
function finish() { K.finish({ score: S.score, win: null, title: S.dead === 'miss' ? 'Кольцо позади' : 'Мяч на земле', mode: 'play', label: 'Флаппи мячик', stats: [['колец', S.got], ['чистых', S.clean]], delay: 950 }); }

/* ── Фон: стена с редкими кирпичами, потолок и пол ── */
function brick(g, x, y, w, h, i) {                                    // контур чуть неровный, будто от руки
  const r = h * .2, j = n => Math.sin(i * 12.9 + n * 7.3) * h * .025; g.beginPath(); g.moveTo(x + r, y + j(1)); g.quadraticCurveTo(x + w * .5, y + j(2), x + w - r, y + j(3)); g.quadraticCurveTo(x + w, y, x + w + j(4), y + r); g.quadraticCurveTo(x + w + j(5), y + h * .5, x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h + j(6)); g.quadraticCurveTo(x + w * .5, y + h + j(7), x + r, y + h + j(8)); g.quadraticCurveTo(x, y + h, x + j(9), y + h - r); g.quadraticCurveTo(x + j(10), y + h * .5, x, y + r); g.quadraticCurveTo(x, y, x + r, y + j(1)); g.closePath(); g.fill(); g.stroke();
}
function scene(g, W, H, sx, P, u, menu) {
  g.fillStyle = P.wall; g.fillRect(0, 0, W, H); g.fillStyle = P.brick; g.strokeStyle = P.seam; g.lineWidth = Math.max(1, u * .16); g.globalAlpha = menu ? .5 : .8;
  const cw = 27 * u, ch = 12 * u, top = menu ? 0 : GY - Flap.H * u, rows = Math.ceil(((menu ? H : GY) - top) / ch), at = sx * .6;
  for (let r = 0; r < rows; r++) for (let c = Math.floor(at / cw) - 1; c * cw < at + W; c++) { const q = ((c * 7 + r * 5) % 13 + 13) % 13; if (q % 4 !== 1) continue; brick(g, c * cw + (r % 2) * cw * .45 + q * u * .8 - at, top + r * ch + 3 * u, (q > 6 ? 15.6 : 14) * u, 5.9 * u, c * 3 + r); }
  g.globalAlpha = 1; if (menu) return;
  const w = Math.max(3, u * 1.4); g.fillStyle = P.band; g.fillRect(0, 0, W, top); g.fillRect(0, GY, W, H - GY); g.fillStyle = K.neon ? P.ring : P.ink; g.fillRect(0, top - w, W, w); g.fillRect(0, GY, W, w);
}
/* ── Кольцо — бублик почти с ребра. Сначала дальняя половина, потом мяч, потом ближняя. ── */
function rim(g, q, near, P, alpha, dy) {
  const [cx, cy] = q.pos || Flap.at(q, S.t), a = q.a * U, b = a * .17, w = Flap.TUBE * 2 * U, line = Math.max(1.5, U * .32); g.save(); g.globalAlpha = alpha; g.translate(X(cx), Y(cy) + (dy || 0)); g.rotate(q.pos ? -q.th : -Flap.tilt(q)); g.lineCap = 'butt';
  const col = q.done ? P.ok : q.bad ? '#8d8d95' : P.ring, dark = q.done || q.bad ? K.mix(col, -.45) : P.ringD, arc = d => { g.beginPath(); g.ellipse(0, d || 0, a, b, 0, near ? 0 : Math.PI, near ? Math.PI : Math.PI * 2); };
  if (K.neon) { g.shadowColor = col; g.shadowBlur = 12; arc(); g.strokeStyle = col; g.lineWidth = w * .6; g.stroke(); g.shadowBlur = 0; g.strokeStyle = '#fff'; g.globalAlpha = alpha * .8; g.lineWidth = w * .15; g.stroke(); }
  else {
    arc(); g.strokeStyle = P.ink; g.lineWidth = w + line * 2; g.stroke(); const c = g.createLinearGradient(-a, 0, a, 0); for (const [k, v] of near ? [[0, col], [1, col]] : [[0, col], [.16, dark], [.38, col], [.62, col], [.84, dark], [1, col]]) c.addColorStop(k, v);
    g.strokeStyle = c; g.lineWidth = w; g.stroke(); if (near) { g.lineCap = 'round'; g.beginPath(); g.ellipse(0, -w * .16, a, b, 0, .9, 2.24); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = w * .13; g.stroke(); }
  }
  g.restore();
}
/** Крыло: три пера; f — взмах 0…1. */
function drawWing(g, r, f, P, back) {
  g.save(); g.translate(-r * .42, -r * .34); g.rotate((back ? .5 : .12) + (-.75 + f * 1.45) * (back ? .8 : 1)); g.scale(back ? .8 : 1, 1); g.beginPath(); g.moveTo(r * .22, -r * .05); g.bezierCurveTo(0, -r * .62, -r * .85, -r * .62, -r * 1.2, -r * .34); g.bezierCurveTo(-r * 1.42, -r * .12, -r * 1.12, r * .06, -r * .98, r * .02); g.bezierCurveTo(-r * 1.12, r * .26, -r * .78, r * .36, -r * .66, r * .26); g.bezierCurveTo(-r * .72, r * .52, -r * .2, r * .56, r * .1, r * .34); g.bezierCurveTo(r * .34, r * .2, r * .32, 0, r * .22, -r * .05); g.closePath();
  if (K.neon) { g.fillStyle = 'rgba(80,180,240,.28)'; g.fill(); g.strokeStyle = P.wing; g.lineWidth = Math.max(1.5, r * .08); g.stroke(); } else { g.fillStyle = back ? P.wingD : P.wing; g.fill(); g.strokeStyle = P.ink; g.lineWidth = Math.max(1.5, r * .12); g.lineJoin = 'round'; g.stroke(); }
  g.restore();
}
/** Корона: появляется, когда партия обошла рекорд. */
function crown(g, r, P) {
  g.save(); g.rotate(-.16); g.translate(0, -r * .78); g.beginPath(); g.moveTo(-r * .66, r * .12); g.lineTo(-r * .8, -r * .62); g.lineTo(-r * .36, -r * .36); g.lineTo(0, -r * .86); g.lineTo(r * .36, -r * .36); g.lineTo(r * .8, -r * .62); g.lineTo(r * .66, r * .12); g.quadraticCurveTo(0, r * -.1, -r * .66, r * .12); g.closePath(); g.lineJoin = 'round';
  g.fillStyle = K.neon ? '#3a2a08' : '#ffc21f'; g.fill(); g.strokeStyle = K.neon ? '#ffd24a' : P.ink; g.lineWidth = r * .13; g.stroke(); g.restore();
}
function drawBall(g, x, y, r, a, f, tilt, P, hot, king) {
  g.save(); g.translate(x, y); g.rotate(tilt); drawWing(g, r, f, P, true); g.save(); g.rotate(a); const c = hot ? '#ff6a2a' : P.ball; g.beginPath(); g.arc(0, 0, r, 0, 7);
  if (K.neon) { g.fillStyle = '#2a1206'; g.fill(); g.shadowColor = P.ball; g.shadowBlur = 14; g.strokeStyle = P.ball; g.lineWidth = r * .12; g.stroke(); g.shadowBlur = 0; } else { g.fillStyle = P.ballD; g.fill(); g.save(); g.clip(); g.rotate(-a); g.beginPath(); g.arc(-r * .14, -r * .16, r * .96, 0, 7); g.fillStyle = c; g.fill(); g.beginPath(); g.ellipse(-r * .3, -r * .55, r * .34, r * .16, -.5, 0, 7); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill(); g.restore(); }
  g.save(); g.beginPath(); g.arc(0, 0, r, 0, 7); g.clip(); g.strokeStyle = K.neon ? P.ball : P.ink; g.lineWidth = r * (K.neon ? .07 : .105); g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r * .24, 0, 0, r); g.moveTo(-r, r * .1); g.quadraticCurveTo(0, -r * .2, r, r * .1); g.stroke(); g.beginPath(); g.arc(-r * 1.12, -r * .2, r * .72, -1.2, 1.4); g.stroke(); g.beginPath(); g.arc(r * 1.12, r * .2, r * .72, 1.9, 4.6); g.stroke(); g.restore();
  if (!K.neon) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = P.ink; g.lineWidth = r * .13; g.stroke(); } g.restore(); if (king) crown(g, r, P); drawWing(g, r, f, P, false); g.restore();
}
const wingAt = t => t < .09 ? t / .09 : Math.max(0, 1 - (t - .09) / .2);                       // резко вниз, мягко вверх

function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - last)), P = look(); last = t; if (K.on && K.paused()) ease = 0; wing += dt; shake = Math.max(0, shake - dt);
  if (S.dead && dt) Flap.rest(S, dt);
  const tx = S.x; cam += (tx - cam) * (Math.abs(tx - cam) > 60 ? 1 : 1 - Math.exp(-dt * 9)); g.save(); if (shake && !K.calm) g.translate(Math.sin(shake * 80) * shake * 16, 0); scene(g, A.W, A.H, cam * U, P, U);
  for (const e of fx) { e.t += dt; if (e.vx !== undefined) { e.x += e.vx * dt; e.y += e.vy * dt; if (e.g) e.vy -= e.g * dt; } } fx = fx.filter(e => e.t < e.T);
  const vis = S.rings.filter(q => !q.done && X(q.x) < A.W + q.a * U * 1.6 && X(q.x) > -q.a * U * 2), drop = fx.filter(e => e.k === 'ring'), all = [...drop.map(e => [e.q, Math.min(1, 1.35 * (1 - e.t / e.T)), K.calm ? 0 : e.t * e.t * 40]), ...vis.map(q => [q, 1, 0])]; if (S.dead === 'miss') { const q = vis[0]; if (q) q.bad = true; }
  for (const a of all) rim(g, a[0], false, P, a[1], a[2]);
  const hot = S.mult >= 3 && !S.dead; if (hot && !K.calm || hot && Math.random() < .3) for (let i = 0; i < 2; i++) fx.push({ k: 'fire', x: S.x - 1 + Math.random() * 2, y: S.y - 1.5 + Math.random() * 3, vx: -6, vy: 5 + Math.random() * 8, t: 0, T: .3 + Math.min(.35, S.mult * .04), r: 2.4 + Math.min(1.6, S.mult * .2) });
  for (const e of fx) { const k = 1 - e.t / e.T; if (e.k === 'fire') { g.globalAlpha = k * .75; g.fillStyle = k > .7 ? '#ffe27a' : k > .4 ? '#ff9a2e' : '#f2503a'; g.beginPath(); g.arc(X(e.x), Y(e.y), e.r * k * U, 0, 7); g.fill(); } else if (e.k === 'puff') { g.globalAlpha = k * .5; g.fillStyle = K.neon ? '#7fd4ff' : '#fff'; g.beginPath(); g.arc(X(e.x), Y(e.y), e.r * (1.6 - k) * U, 0, 7); g.fill(); } } g.globalAlpha = 1;
  const y = S.y + (wait && !K.calm ? Math.sin(t * 3.2) * 1.6 : 0), f = wait ? .5 + .5 * Math.sin(t * 9) : wingAt(wing); drawBall(g, X(S.x), Y(y), Flap.R * U, -S.ang, f, Math.max(-.42, Math.min(.42, -S.vy / 300 - S.w * .012)), P, hot, S.score > (K.best('play') || 0));
  for (const a of all) rim(g, a[0], true, P, a[1], a[2]);
  for (const e of fx) { const k = 1 - e.t / e.T; if (e.k === 'dot') { g.globalAlpha = k; g.fillStyle = e.c; g.beginPath(); g.arc(X(e.x), Y(e.y), e.r * U * (.4 + k * .6), 0, 7); g.fill(); } else if (e.k === 'text') { g.globalAlpha = Math.min(1, k * 2); K.text(g, e.s, X(e.x), Y(e.y + (1 - k) * 8), U * 6.4 * e.big, e.c, 'center', 800); } } g.globalAlpha = 1;
  if (S.mult > 1 && !S.dead && !fx.some(e => e.k === 'text')) K.text(g, `серия ×${S.mult}`, X(S.x), Y(Math.min(y + 11, Flap.H - 5)), Math.max(13, U * 2.4), P.text, 'center', 700); g.restore();
}

const K = KuGame({
  id: 'flapball', title: 'Флаппи мячик', sub: 'Взмахивайте крыльями и ведите мяч через кольца', color: '#f29a3f', heroText: '#fff7e6',
  rules: '<p>Нажатие — взмах крыльев: мяч каждый раз подпрыгивает одинаково. Проведите его через каждое кольцо <b>сверху вниз</b>.</p><p>От обода мяч отскакивает, следующий взмах возвращает его на курс. Прошли, не задев обод, — серия растёт: ×2, ×3 и так до ×10, а мяч загорается. Задели — серия начинается сначала.</p><p>Игра заканчивается, если мяч упал на землю или кольцо осталось позади. Первые десять колец широкие, дальше они становятся уже, наклоняются и начинают двигаться.</p>', keys: 'С клавиатуры: пробел или ↑ — взмах, P — пауза.',
  modes: [{ v: 'play', title: 'Играть', sub: K => K.best('play') ? `рекорд: ${K.best('play')}` : 'сколько колец получится?' }],
  duel: { secs: 90, retry: true },
  start(mode, o) {
    S = o.load ? Flap.load(o.load, K.rnd) : Flap.make(o.seed || K.seed(), K.rnd); wait = true; ease = 1; acc = 0; cam = S.x; fx = []; wing = 9; shake = 0; K.score(S.score); if (!o.again) K.tip(o.load ? 'Нажмите, чтобы лететь дальше' : 'Нажимайте, чтобы взмахивать крыльями. Кольцо проходим сверху вниз', 5000);
  },
  save() { if (!S || S.dead || !S.got) return null; const { ev, last: l, ...s } = S; return { ...s, last: l }; },
  step(dt) { if (wait || !S) return; ease = Math.min(1, ease + dt / .8); acc += ease; if (acc < 1) return; acc -= 1; Flap.step(S, dt, K.rnd); events(); },          // после паузы время разгоняется плавно
  layout, down: flap, key: (c, e) => c === 'Space' || c === 'ArrowUp' || c === 'Enter' || c === 'KeyW' ? (e.repeat || flap(), true) : false, draw,
  hero(g, w, h, t, Z) {
    const keep = [U, GY, BX, cam], P = look(), hd = document.querySelector('.m-head'); if (hd && hd.dataset.c !== P.text) { hd.dataset.c = P.text; hd.style.setProperty('--h-text', P.text); hd.querySelectorAll('h1, p').forEach(e => { e.style.textShadow = 'none'; }); }
    const k = Math.max(.55, Math.min(2.1, Math.min(Z.w / 330, Z.h / 230))); GY = Math.min(h, Z.y + Z.h * (Z.h > 200 ? .98 : 1) + 20); scene(g, w, h, t * 40, P, 5 * k, true);
    const ph = t * .55 % 1, y = Math.sin(ph * Math.PI) * 34 - ph * 46 + 20, cx = Z.x + Z.w / 2; U = 5.4 * k; cam = 0; BX = cx + 22 * k; GY = Z.y + Z.h * .5 + 50 * k; const q = { a: 12.5, th: .16, pos: [0, 4] }; rim(g, q, false, P, 1); drawBall(g, cx - 18 * k + ph * 0, Z.y + Z.h * .5 - (y * .5 + 22) * k, 33 * k, t * .5, wingAt(t * 1.1 % 1 * .9), -.08, P, false); rim(g, q, true, P, 1); [U, GY, BX, cam] = keep;
  }
});
K.ready();
