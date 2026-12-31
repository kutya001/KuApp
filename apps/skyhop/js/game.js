'use strict';
/* Выше облаков: рисунок, звук и управление. Правила и физика — logic.js (объект Sky). U — пикселей в единице, X0 — левый край полосы, Y0 — где на экране нижний край видимого. */
let S = null, A = null, U = 4, X0 = 0, Y0 = 0, cam = 0, last = 0, squash = 0, fx = [], keys = { l: false, r: false }, pad = null, taps = new Map(), tilt = { on: false, zero: null, c: 0, seen: 0 }, zoneWas = 0, shake = 0, spun = 0, asleep = false;
const VIEW = 150;                                                      // столько единиц высоты видно всегда; на высоком экране — больше
/* Небо сверху и снизу, дальние и ближние горы — по зонам. */
const SKY = [['#8fd0ee', '#e4f3d6', '#8fb7a4', '#6d9b6b'], ['#7cc0e6', '#cfeadb', '#6f9f97', '#3f7458'], ['#6aa9de', '#e9e4d6', '#8d94ad', '#6d6a80'], ['#5b98d8', '#e6f4fb', '#a9c6e0', '#7fa3c8'], ['#4a78c4', '#f6d9c4', '#d9cfe4', '#b7b3d6'], ['#0d1233', '#3a2f6e', '#2a2c5e', '#1b1c44']];
const NIGHT = [['#1b2b4a', '#3c5a5e', '#2c4650', '#1e3a36'], ['#17263f', '#2f5050', '#223e44', '#152e2a'], ['#141f3c', '#454560', '#34385a', '#262740'], ['#122044', '#3f5f86', '#33507a', '#233a60'], ['#101a40', '#5a4a72', '#3c3866', '#2a2850'], ['#060818', '#241d4c', '#181a40', '#0f102c']];
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), blend = (a, b, k) => { a = rgb(a); b = rgb(b); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
const X = x => X0 + x * U, Y = y => Y0 - (y - cam) * U, today = () => { const d = new Date(); return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate(); };

function layout(a) { A = a; U = Math.min(a.w / Sky.W, a.h / VIEW); X0 = a.x + (a.w - Sky.W * U) / 2; Y0 = a.y + a.h; }

/* ── Управление: палец или мышь ведут вбок, короткое нажатие — порыв; клавиши; наклон ── */
function steer() {
  if (keys.l !== keys.r) return keys.l ? -1 : 1; if (pad) { const c = (pad.x - pad.ax) / pad.k; return Math.abs(c) < .12 ? 0 : c; }
  return K.opt.ctl === 'tilt' && tilt.on ? tilt.c : 0;
}
const letGo = () => { keys.l = keys.r = false; pad = null; taps.clear(); tilt.zero = null; tilt.c = 0; };
function onTilt(e) {
  if (e.gamma == null && e.beta == null) return; const a = (screen.orientation && screen.orientation.angle || window.orientation || 0) % 360, v = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : a === 180 ? -e.gamma : e.gamma; tilt.seen = performance.now(); if (!Number.isFinite(v)) return;
  if (tilt.zero === null) { tilt.zero = Math.max(-35, Math.min(35, v)); return; }                          // как держат телефон сейчас, так и «прямо»
  const d = v - tilt.zero, c = Math.abs(d) < 1.5 ? 0 : (d - Math.sign(d) * 1.5) / 16; tilt.c += (Math.max(-1, Math.min(1, c)) - tilt.c) * .45;
}
/** Наклон: на iPhone разрешение можно спросить только из нажатия. Не дали или датчика нет — остаётся палец. */
async function askTilt() {
  const no = t => { K.opt.ctl = 'touch'; K.put(); K.tip(t, 4500); }; if (!window.DeviceOrientationEvent) return no('Датчика наклона нет: ведите пальцем');
  try { if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return no('Наклон не разрешён: ведите пальцем'); } catch (e) { return no('Наклон не разрешён: ведите пальцем'); }
  if (!tilt.on) { tilt.on = true; addEventListener('deviceorientation', onTilt); } tilt.zero = null; const t = performance.now(); setTimeout(() => { if (tilt.seen < t && K.scr === 'game' && K.opt.ctl === 'tilt') no('Датчик наклона молчит: ведите пальцем'); }, 1800);
}
function gust() { if (!S || S.dead) return; if (!Sky.gust(S) && !S.gust && !K.race) K.tip('Порывов нет: за 5 эдельвейсов дают новый', 1400); }

/* ── События правил → звук, искры, надписи ── */
const PLUCK = [0, 2, 4, 7, 9, 12, 14, 16], pluck = (n, v) => { const f = 294 * 2 ** (PLUCK[n % 8] / 12); K.tone(f, .22, 'triangle', v || .13); K.tone(f * 2.01, .07, 'sine', (v || .13) * .5); };
const puff = (x, y, n, c, v, up) => { for (let i = 0; i < (K.calm ? Math.min(3, n) : n); i++) fx.push({ k: 'dot', x, y, vx: (Math.random() - .5) * v, vy: Math.random() * v * .5 + (up || 0), c, t: 0, T: .4 + Math.random() * .4, r: .5 + Math.random() * .9 }); };
function events() {
  for (const e of S.ev) {
    if (e.k === 'hop') { squash = 1; const t = e.p.t; if (t === 'felt') { K.tone(190, .3, 'sine', .22, 520); K.noise(.08, 400, .14); K.buzz(16); puff(S.x, S.y, 8, '#f3e4c4', 60, 10); } else if (t === 'crumb') { K.noise(.25, 700, .24); K.buzz(10); puff(S.x, S.y, 9, '#b9a588', 50, -20); } else if (t === 'ice') { K.tone(1250, .12, 'sine', .08, 900); K.noise(.1, 4200, .1); puff(S.x, S.y, 6, '#dff6ff', 45); } else { pluck(S.hops * 3 % 8); puff(S.x, S.y, 4, '#ffffff', 34); } }
    else if (e.k === 'gust') { K.noise(.35, 1500, .22); K.tone(330, .25, 'sine', .1, 760); K.buzz(12); for (let i = 0; i < 8; i++) fx.push({ k: 'wind', x: S.x + (Math.random() - .5) * 16, y: S.y - Math.random() * 6, vx: 0, vy: -50 - Math.random() * 60, t: 0, T: .35 + Math.random() * .2 }); }
    else if (e.k === 'take') { const q = e.q; if (q.t === 'flower') { const full = S.flowers % Sky.NEED === 0; pluck(S.flowers % Sky.NEED + 3, .15); if (full) { K.tone('good'); word('+ порыв', q.x, q.y); } puff(q.x, q.y, 5, '#fff3b0', 40, 10); } else if (q.t === 'kite') { K.tone(392, .5, 'triangle', .16, 1175); K.noise(.7, 1800, .14); K.buzz([10, 30, 10]); word('Змей!', q.x, q.y); } else { K.tone('ok'); K.buzz(14); word('Тумар бережёт', q.x, q.y); } }
    else if (e.k === 'whirl') { spun = 1; K.noise(.4, 2300, .22); K.tone(520, .3, 'sine', .1, 200); K.buzz(30); word('Вихрь!', S.x, S.y + 14); } else if (e.k === 'zap') { shake = .35; K.noise(.5, 1100, .36); K.tone(110, .4, 'sawtooth', .1, 50); K.buzz([30, 30, 50]); }
    else if (e.k === 'saved') { K.tone('good'); K.buzz([20, 40, 20]); word('Тумар спас!', S.x, Math.max(S.y, S.cam) + 24); puff(S.x, Math.max(S.y, S.cam + 4), 14, '#ffd45e', 90, 40); } else if (e.k === 'dead') { K.tone(420, .6, 'triangle', .14, 90); K.buzz(60); finish(); }
  }
  S.ev.length = 0; const m = Sky.metres(S); if (m !== K.pts) K.score(m, K.race ? undefined : 'метров'); const z = Sky.zone(m); if (z > zoneWas) { zoneWas = z; K.tip(Sky.ZONES[z][1], 1800); K.tone('good'); }
}
const word = (s, x, y) => fx.push({ k: 'text', s, x, y, vx: 0, vy: 16, t: 0, T: 1.1 });
function finish() {
  const m = Sky.metres(S), day = K.mode === 'daily'; if (day) { const d = K.data.day && K.data.day.d === K.args.d ? K.data.day : { d: K.args.d, s: 0 }; d.s = Math.max(d.s, m); K.data.day = d; }
  K.finish({ score: m, win: null, title: S.dead === 'storm' ? 'Попал в грозу' : 'Улак сорвался', big: m + ' м', sub: Sky.ZONES[Sky.zone(m)][1] + (day ? `, сегодня лучшее: ${K.data.day.s} м` : ''), mode: K.mode, label: day ? 'Тропа дня' : 'Выше облаков', stats: [['прыжков', S.hops], ['эдельвейсов', S.flowers]], delay: 800 });
}

/* ── Рисунок ── */
const ink = () => K.neon ? '#8fe3ff' : '#2b2433', glow = (g, c, b) => { if (K.neon) { g.shadowColor = c; g.shadowBlur = b; } }, plainG = g => { g.shadowBlur = 0; };
/** Горный хребет: ломаная линия с постоянным рисунком, sx — сдвиг. */
function ridge(g, w, h, base, amp, step, seed, col, snow) {
  g.beginPath(); g.moveTo(0, h); const pts = []; for (let x = -step, i = 0; x < w + step * 2; x += step, i++) { const y = base - amp * (.35 + .65 * Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * .63 + seed * 2))); pts.push([x, y]); g.lineTo(x, y); } g.lineTo(w, h); g.closePath();
  if (K.neon) { g.fillStyle = col + '55'; g.fill(); g.strokeStyle = col; g.lineWidth = 1.5; g.stroke(); return; } g.fillStyle = col; g.fill(); if (!snow) return; g.save(); g.clip();
  g.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i]; if (y > pts[i - 1][1] || y > pts[i + 1][1]) continue; const d = amp * .2, l = (pts[i - 1][1] - y) / step, r = (pts[i + 1][1] - y) / step; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.min(step, d / Math.max(.2, l)), y + d); g.lineTo(x - step * .08, y + d * .7); g.lineTo(x + step * .06, y + d * 1.1); g.lineTo(x + Math.min(step, d / Math.max(.2, r)), y + d); g.closePath(); g.fill(); } g.restore();
}
function cloud(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x - r * .8, y, r * .55, 0, 7); g.arc(x, y - r * .25, r * .8, 0, 7); g.arc(x + r * .85, y, r * .6, 0, 7); g.rect(x - r * .9, y, r * 1.8, r * .5); g.fill(); }
function backdrop(g, w, h, m, t) {
  let i = Sky.zone(m); const next = Sky.ZONES[i + 1], k = next ? Math.max(0, (m - next[0] + 60) / 60) : 0, T = K.neon || K.dark ? NIGHT : SKY, a = T[i], b = T[Math.min(5, i + 1)], c = a.map((q, j) => blend(q, b[j], Math.min(1, k)));
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.neon ? '#070a20' : c[0]); gr.addColorStop(1, K.neon ? blend(c[1], '#0a0c26', .6) : c[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const stars = Math.max(K.dark || K.neon ? .55 : 0, Math.min(1, (m - 1050) / 250)); if (stars > 0) { g.fillStyle = '#fff'; for (let n = 0; n < 70; n++) { g.globalAlpha = stars * (.35 + .5 * Math.abs(Math.sin(n * 3.7 + (K.calm ? 0 : t * .8)))); const s = n % 9 ? 1.6 : 2.8; g.fillRect((n * 137.5) % w, ((n * 89.3) % h + m * .25) % h, s, s); } g.globalAlpha = 1; }
  const low = Math.min(1, m / 1350); ridge(g, w, h, h * (.62 + low * .5), h * .26, Math.max(46, w / 9), 1.3, c[2], !K.neon && i < 5); ridge(g, w, h, h * (.82 + low * .6), h * .2, Math.max(34, w / 12), 4.1, c[3], false);
  if (m > 780) { g.globalAlpha = Math.min(.55, (m - 780) / 300); for (let n = 0; n < 6; n++) cloud(g, ((n * 211 + (K.calm ? 0 : t * (5 + n))) % (w + 160)) - 80, ((n * 173 + m * 1.6) % (h + 120)) - 60, 26 + n * 6, K.neon ? '#26346e' : K.dark ? '#5a648c' : '#ffffff'); g.globalAlpha = 1; }
}
/** Опора: x, y — середина верхнего края, w — ширина в пикселях. */
function ledge(g, p, x, y, w, u) {
  const t = p.t, h = 5 * u, s = p.k * 1.7; g.save(); g.translate(x, y); g.lineJoin = 'round';
  if (t === 'felt') {                                                        // войлочная крыша юрты
    g.beginPath(); g.moveTo(-w / 2, h * 1.1); g.quadraticCurveTo(-w * .42, -h * .1, 0, 0); g.quadraticCurveTo(w * .42, -h * .1, w / 2, h * 1.1); g.closePath(); glow(g, '#ffcf8a', 10); g.fillStyle = K.neon ? '#33230f' : '#f2e6cd'; g.fill(); g.strokeStyle = K.neon ? '#ffcf8a' : '#7a5a3a'; g.lineWidth = Math.max(1, u * .35); g.stroke(); plainG(g);
    g.strokeStyle = K.neon ? '#ff7f6e' : '#c0392f'; g.lineWidth = u * .8; g.beginPath(); g.moveTo(-w * .4, h * .72); g.quadraticCurveTo(0, h * .45, w * .4, h * .72); g.stroke(); g.restore(); return;
  }
  const C = { rock: ['#8c8278', '#7fae5a'], crumb: ['#b79a76', '#d8bf98'], move: ['#9a7650', '#d9a05b'], ice: ['#9fd4ee', '#eafaff'] }[t], edge = { rock: '#7dffb0', crumb: '#ffb86e', move: '#ffe06e', ice: '#7fe6ff' }[t]; let top = C[1]; if (t === 'rock') top = p.y > 3000 ? '#f4f9ff' : p.y > 1750 ? '#b9b3a4' : C[1];
  g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); g.lineTo(w * (.44 + .04 * Math.sin(s)), h * .55); g.lineTo(w * .2, h * (.95 + .15 * Math.sin(s * 2))); g.lineTo(-w * .12, h * (.8 + .2 * Math.cos(s))); g.lineTo(-w * (.42 + .05 * Math.cos(s * 3)), h * .6); g.closePath();
  if (K.neon) { glow(g, edge, 10); g.fillStyle = '#0c1230'; g.fill(); g.strokeStyle = edge; g.lineWidth = Math.max(1.4, u * .4); g.stroke(); plainG(g); } else { g.fillStyle = C[0]; g.fill(); g.strokeStyle = 'rgba(30,22,34,.55)'; g.lineWidth = Math.max(1, u * .28); g.stroke(); g.fillStyle = top; K.round(g, -w / 2, -u * .5, w, u * 1.7, u * .8); g.fill(); }
  g.strokeStyle = K.neon ? edge : t === 'ice' ? 'rgba(255,255,255,.9)' : 'rgba(40,28,20,.6)'; g.lineWidth = Math.max(1, u * .3);
  if (t === 'crumb') { g.beginPath(); for (const q of [-.28, .02, .27]) { g.moveTo(w * q, -u * .4); g.lineTo(w * (q + .05), h * .3); g.lineTo(w * (q - .02), h * .62); } g.stroke(); } else if (t === 'ice') { g.beginPath(); g.moveTo(-w * .3, u * 1.8); g.lineTo(-w * .16, u * 3.4); g.moveTo(w * .12, u * 1.6); g.lineTo(w * .24, u * 3); g.stroke(); }
  else if (t === 'move') { g.beginPath(); for (const q of [-1, 1]) { g.moveTo(q * w * .26, h * .16); g.lineTo(q * w * .36, h * .34); g.lineTo(q * w * .26, h * .52); } g.stroke(); } g.restore();
}
function item(g, q, x, y, u, t) {
  g.save(); g.translate(x, y + (K.calm ? 0 : Math.sin(t * 3 + q.x) * u * .6)); if (q.t === 'flower') { glow(g, '#fff3b0', 8); g.fillStyle = K.neon ? '#dff3ff' : '#ffffff'; g.strokeStyle = K.neon ? '#8fd0ff' : '#8d99b5'; g.lineWidth = Math.max(.8, u * .2); for (let i = 0; i < 7; i++) { g.save(); g.rotate(i * 6.2832 / 7); g.beginPath(); g.ellipse(0, -u * 1.9, u * .7, u * 1.5, 0, 0, 7); g.fill(); g.stroke(); g.restore(); } g.beginPath(); g.arc(0, 0, u * .95, 0, 7); g.fillStyle = '#f5c838'; g.fill(); }
  else if (q.t === 'kite') { kite(g, u, t); } else { g.rotate(K.calm ? 0 : Math.sin(t * 2) * .12); glow(g, '#ffd45e', 10); g.beginPath(); g.moveTo(-u * 3, -u * 2); g.lineTo(u * 3, -u * 2); g.lineTo(0, u * 3); g.closePath(); g.fillStyle = K.neon ? '#3a1a10' : '#b8372f'; g.fill(); g.strokeStyle = '#ffd45e'; g.lineWidth = u * .6; g.lineJoin = 'round'; g.stroke(); g.beginPath(); g.arc(0, -u * .5, u * .8, 0, 7); g.fillStyle = '#ffd45e'; g.fill(); } g.restore();
}
function kite(g, u, t) { glow(g, '#ff9a5e', 10); g.beginPath(); g.moveTo(0, -u * 4.6); g.lineTo(u * 3.6, 0); g.lineTo(0, u * 4.2); g.lineTo(-u * 3.6, 0); g.closePath(); g.fillStyle = K.neon ? '#3b1c12' : '#f0793a'; g.fill(); g.strokeStyle = K.neon ? '#ff9a5e' : '#6b2c14'; g.lineWidth = u * .35; g.stroke(); g.beginPath(); g.moveTo(0, -u * 4.6); g.lineTo(0, u * 4.2); g.moveTo(-u * 3.6, 0); g.lineTo(u * 3.6, 0); g.stroke(); g.beginPath(); g.moveTo(0, u * 4.2); for (let i = 1; i < 6; i++) g.lineTo(Math.sin(i * 1.6 + (K.calm ? 0 : t * 6)) * u, u * (4.2 + i * 1.1)); g.stroke(); plainG(g); }
function foe(g, f, x, y, u, t, on) {
  g.save(); g.translate(x, y); if (f.t === 'storm') {
    const c = K.neon ? on ? '#5a2a86' : '#232a56' : on ? '#4a4468' : '#77809a', near = (S.t + f.ph) % Sky.CYCLE > Sky.CYCLE - Sky.LIT - .7; glow(g, on ? '#ffe45e' : '#7b86d8', on ? 18 : 6); cloud(g, 0, 0, u * 6.4, c); plainG(g); if (near && !on) { g.globalAlpha = .5 + .5 * Math.sin(t * 24); g.fillStyle = '#ffe45e'; g.beginPath(); g.arc(0, u * 1.2, u * 1.1, 0, 7); g.fill(); g.globalAlpha = 1; }
    if (on) { g.fillStyle = '#ffe45e'; for (const q of [-3, 2.4]) { g.beginPath(); g.moveTo(q * u, u * 2); g.lineTo((q - 1.4) * u, u * 5.6); g.lineTo((q + .1) * u, u * 5.2); g.lineTo((q - .9) * u, u * 8.6); g.lineTo((q + 1.9) * u, u * 4.2); g.lineTo((q + .5) * u, u * 4.4); g.lineTo((q + 1.5) * u, u * 2); g.closePath(); g.fill(); } }
  } else { g.strokeStyle = K.neon ? '#9fe8ff' : K.dark ? '#d8ecff' : '#5f86b4'; g.lineCap = 'round'; g.lineWidth = u * .8; glow(g, '#9fe8ff', 8); for (let i = 0; i < 4; i++) { const r = u * (5 - i * 1.1), a = (K.calm ? 0 : t * 9) + i; g.beginPath(); g.ellipse(Math.sin(a) * u * .5, u * (i * 2.4 - 4), r, r * .32, 0, a, a + 4.6); g.stroke(); } } g.restore();
}
/** Козлёнок-улак: x, y — копыта; pose — 1 в толчке, 0 в полёте; dir — куда смотрит. */
function kid(g, x, y, u, o) {
  const N = K.neon, fur = N ? '#10183a' : '#fbf4e6', dark = N ? '#2a1c44' : '#a8693c', line = N ? '#ffd9a0' : '#3a2a26', up = Math.max(-1, Math.min(1, o.vy / 130)); g.save(); g.translate(x, y); g.scale(o.dir, 1); if (o.spin) { g.translate(0, -5 * u); g.rotate(o.spin); g.translate(0, 5 * u); } g.scale(1 + o.sq * .2, 1 - o.sq * .24); g.rotate(-up * .16);
  g.lineCap = g.lineJoin = 'round'; glow(g, '#ffb95e', 9); const leg = (hx, a, back) => { g.beginPath(); g.moveTo(hx * u, -3.4 * u); g.lineTo((hx + a * 1.2) * u, -1.8 * u); g.lineTo((hx + a * 2) * u, -.3 * u); g.strokeStyle = line; g.lineWidth = 1.9 * u; g.stroke(); g.strokeStyle = back ? dark : fur; g.lineWidth = 1.15 * u; g.stroke(); g.beginPath(); g.moveTo((hx + a * 1.9) * u, -.5 * u); g.lineTo((hx + a * 2) * u, -.25 * u); g.strokeStyle = line; g.lineWidth = 1.5 * u; g.stroke(); }, ex = Math.max(-.2, up);
  leg(-2.6, -ex - .1, true); leg(1.5, ex + .2, true); const blob = (cx, cy, rx, ry, a, c) => { g.beginPath(); g.ellipse(cx * u, cy * u, rx * u, ry * u, a, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = line; g.lineWidth = .45 * u; g.stroke(); };
  g.beginPath(); g.moveTo(-3.8 * u, -5.6 * u); g.lineTo(-5.1 * u, -7.2 * u); g.strokeStyle = line; g.lineWidth = 1.6 * u; g.stroke(); g.strokeStyle = fur; g.lineWidth = .9 * u; g.stroke(); blob(-.4, -4.9, 3.9, 2.5, -.12, fur); if (!N) { g.beginPath(); g.ellipse(-1.7 * u, -5.6 * u, 1.5 * u, 1.1 * u, .3, 0, 7); g.fillStyle = dark; g.fill(); } leg(-1.9, -ex, false); leg(2.2, ex + .3, false);
  for (const q of [0, 1]) { g.beginPath(); g.moveTo((2.7 + q) * u, -9.6 * u); g.quadraticCurveTo((2.2 + q) * u, -12 * u, (.7 + q) * u, -12.3 * u); g.strokeStyle = line; g.lineWidth = 1.15 * u; g.stroke(); g.strokeStyle = N ? '#ffe9b0' : '#cbb08a'; g.lineWidth = .6 * u; g.stroke(); }
  blob(3.7, -8.2, 2.3, 1.9, .28, fur); blob(5.2, -7.5, 1.15, .95, .3, N ? fur : '#f0cdb4'); blob(1.7, -8.7, 1.5, .62, -.5 + up * .5, dark); g.beginPath(); g.arc(4.1 * u, -8.7 * u, .48 * u, 0, 7); g.fillStyle = N ? '#fff' : '#241a1a'; g.fill();
  g.beginPath(); g.moveTo(1.9 * u, -6.9 * u); g.lineTo(3.8 * u, -5.7 * u); g.strokeStyle = N ? '#ff6e7e' : '#c0392f'; g.lineWidth = .9 * u; g.stroke(); g.beginPath(); g.arc(3.4 * u, -4.9 * u, .75 * u, 0, 7); g.fillStyle = '#ffc93e'; g.fill(); g.strokeStyle = line; g.lineWidth = .25 * u; g.stroke(); plainG(g); g.restore();
}
/** По обе стороны поля одно и то же: предмет у края виден с двух сторон. */
const both = (x, r, f) => { f(X(x)); if (x < r) f(X(x + Sky.W)); else if (x > Sky.W - r) f(X(x - Sky.W)); };

function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - last)); last = t; if (K.paused() && !asleep) letGo(); asleep = K.paused(); squash = Math.max(0, squash - dt * 6); shake = Math.max(0, shake - dt); spun = S.dizzy ? spun : 0; cam += (S.cam - cam) * (Math.abs(S.cam - cam) > 90 ? 1 : 1 - Math.exp(-dt * 12)); const m = cam / Sky.METER + 14;
  if (S.dead) { S.vy -= Sky.G * dt; S.y += S.vy * dt; } for (const e of fx) { e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.k === 'dot') e.vy -= 90 * dt; } fx = fx.filter(e => e.t < e.T);
  g.save(); if (shake && !K.calm) g.translate(Math.sin(shake * 90) * shake * 14, 0); backdrop(g, A.W, A.H, Math.max(0, m), t);
  const wide = Sky.W * U, side = X0 > 12; if (side) { g.fillStyle = K.neon ? 'rgba(4,6,20,.6)' : K.dark ? 'rgba(8,12,28,.4)' : 'rgba(255,255,255,.28)'; g.fillRect(0, 0, X0, A.H); g.fillRect(X0 + wide, 0, A.W - X0 - wide, A.H); } g.beginPath(); g.rect(X0, 0, wide, A.H); g.clip();
  const hi = cam + (Y0 / U) + 8, top = cam - 12, seen = q => q.y > top && q.y < hi;
  for (const p of S.plats) { if (!seen(p)) continue; if (p.k < 0) { g.fillStyle = K.neon ? '#0c1230' : K.dark ? '#3c5a3a' : '#7fae5a'; g.fillRect(X0, Y(0), wide, A.H); g.fillStyle = K.neon ? '#7dffb0' : K.dark ? '#5f8a50' : '#9ccb6e'; g.fillRect(X0, Y(0), wide, U * .8); continue; }
    if (Sky.gone(p, S.t)) { const a = S.t - p.hit, left = Sky.BACK - a; if (p.t === 'crumb' && a < .7) { g.globalAlpha = 1 - a / .7; both(Sky.px(p, S.t), 20, x => ledge(g, p, x, Y(p.y - a * a * 90), p.w * U, U)); } else if (left < .8) { g.globalAlpha = .45 * (1 - left / .8); both(Sky.px(p, S.t), 20, x => ledge(g, p, x, Y(p.y), p.w * U, U)); } g.globalAlpha = 1; continue; } both(Sky.px(p, S.t), 20, x => ledge(g, p, x, Y(p.y), Sky.wide(p, S.t) * U, U)); }
  for (const q of S.items) if (seen(q)) both(q.x, 6, x => item(g, q, x, Y(q.y), U, t)); for (const f of S.foes) if (seen(f)) both(Sky.px(f, S.t), 12, x => foe(g, f, x, Y(f.y), U, t, f.t === 'storm' && Sky.lit(f, S.t)));
  if (!K.race && K.mode !== 'daily' && K.best('play') > 5) { const y = Y(K.best('play') * Sky.METER); if (y > 0 && y < A.H) { g.setLineDash([8, 7]); g.strokeStyle = K.pal.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, y); g.lineTo(X0 + wide, y); g.stroke(); g.setLineDash([]); label(g, 'рекорд', X0 + wide - 32, y - 10, 13); } }
  both(S.x, 9, x => { const y = Y(S.y); if (S.fly) { g.save(); g.translate(x, y - U * 21); g.rotate(K.calm ? 0 : Math.sin(t * 5) * .1); kite(g, U * 1.3, t); g.restore(); g.strokeStyle = ink(); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - U * 15); g.lineTo(x + S.dir * U * 2, y - U * 6); g.stroke(); }
    if (S.charm || S.safe) { g.globalAlpha = S.charm ? .85 : Math.min(1, S.safe) * (.5 + .4 * Math.sin(t * 18)); g.strokeStyle = '#ffd45e'; g.lineWidth = Math.max(1.5, U * .4); g.beginPath(); g.arc(x, y - U * 5.5, U * 9, 0, 7); g.stroke(); g.globalAlpha = 1; } kid(g, x, y, U, { vy: S.vy, dir: S.dir, sq: K.calm ? 0 : squash, spin: S.dead ? t * 5 : spun && !K.calm ? S.dizzy * 12 : 0 }); });
  for (const e of fx) { const k = 1 - e.t / e.T; g.globalAlpha = Math.min(1, k * 1.8); if (e.k === 'dot') { g.fillStyle = e.c; g.beginPath(); g.arc(X(Sky.mod(e.x)), Y(e.y), e.r * U * k, 0, 7); g.fill(); } else if (e.k === 'wind') { g.strokeStyle = K.neon ? '#8fe3ff' : '#fff'; g.lineWidth = U * .5; g.beginPath(); g.moveTo(X(e.x), Y(e.y)); g.lineTo(X(e.x), Y(e.y + 6)); g.stroke(); } else label(g, e.s, Math.max(X0 + 60, Math.min(X0 + wide - 60, X(Sky.mod(e.x)))), Y(e.y), Math.max(16, U * 4.4)); } g.globalAlpha = 1; g.restore(); hud(g);
}
function label(g, s, x, y, z) { g.font = `700 ${z}px Rubik,system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = z / 4.5; g.strokeStyle = 'rgba(16,18,40,.75)'; g.strokeText(s, x, y); g.fillStyle = '#fff'; g.fillText(s, x, y); }
/** Порывы и цветы: слева под шапкой. */
function hud(g) {
  const x = 14, y = A.y + 8, n = S.flowers % Sky.NEED; K.round(g, x, y, 132, 34, 12); g.fillStyle = K.pal.surface; g.globalAlpha = .88; g.fill(); g.globalAlpha = 1; for (let i = 0; i < Sky.GUSTS; i++) { g.strokeStyle = i < S.gust ? K.pal.accent : K.pal.border; g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round'; const cx = x + 16 + i * 16; g.beginPath(); g.moveTo(cx - 5, y + 17); g.lineTo(cx, y + 11); g.lineTo(cx + 5, y + 17); g.moveTo(cx - 5, y + 24); g.lineTo(cx, y + 18); g.lineTo(cx + 5, y + 24); g.stroke(); }
  for (let i = 0; i < Sky.NEED; i++) { g.beginPath(); g.arc(x + 70 + i * 12, y + 17, 4, 0, 7); if (i < n) { g.fillStyle = K.pal.gold; g.fill(); } else { g.strokeStyle = K.pal.muted; g.lineWidth = 1.4; g.stroke(); } }
}

const K = KuGame({
  id: 'skyhop', title: 'Выше облаков', sub: 'Помогите козлёнку-улаку допрыгать до звёзд', color: '#3aa38f', heroText: '#fff',
  rules: '<p>Улак прыгает сам, вы ведёте его вбок. Вышли за край — появитесь с другой стороны. Сорвались ниже края экрана — конец пути.</p><p><b>Опоры.</b> Камень держит всегда. Осыпь с трещинами рушится после одного прыжка. Лёд тает за полторы секунды. Опора со стрелками ездит. Войлочная крыша юрты подбрасывает, и тем выше, чем больше высота падения. Осыпь и лёд через четыре секунды снова целы.</p><p><b>Помощники.</b> Пять эдельвейсов дают порыв ветра — ещё один прыжок прямо в воздухе (в запасе до трёх). Воздушный змей уносит вверх. Тумар один раз спасает от падения или грозы.</p><p><b>Опасности.</b> Грозовая туча бьёт, только когда светится: сначала она мигает. Снежный вихрь отбрасывает и на миг кружит голову.</p><p><b>Тропа дня</b> у всех одинаковая и меняется в полночь.</p><p><b>Управление.</b> Ведите пальцем вбок, короткое нажатие — порыв. С наклоном наклоняйте телефон, нажатие — порыв. Взяли телефон иначе — поставьте паузу и продолжите: наклон выровняется.</p>', keys: 'С клавиатуры: ← → — вести, пробел или ↑ — порыв, P — пауза.',
  segs: [{ key: 'ctl', label: 'Управление на телефоне', items: [['touch', 'Палец'], ['tilt', 'Наклон']], def: 'touch' }],
  modes: [{ v: 'play', title: 'В горы', sub: K => K.best('play') ? `рекорд: ${K.best('play')} м` : 'как высоко получится?' }, { v: 'daily', title: 'Тропа дня', sub: K => K.data.day && K.data.day.d === today() ? `сегодня: ${K.data.day.s} м` : 'одна для всех' }],
  duel: { secs: 100, retry: true, sub: 'одна гора на двоих, 100 секунд' },
  start(mode, o) {
    if (mode === 'daily' && !o.load) o.d = today(); S = o.load ? Sky.load(o.load, K.rnd) : Sky.make(mode === 'daily' ? o.d : o.seed || K.seed(), K.rnd); cam = S.cam; fx = []; letGo(); squash = shake = spun = 0; zoneWas = Sky.zone(Sky.metres(S)); K.score(Sky.metres(S), K.race ? undefined : 'метров'); if (K.opt.ctl === 'tilt') askTilt();
    if (!o.again) K.tip(matchMedia('(pointer: coarse)').matches ? K.opt.ctl === 'tilt' ? 'Наклоняйте телефон. Нажатие — порыв ветра' : 'Ведите пальцем вбок. Короткое нажатие — порыв ветра' : 'Стрелки ← → — вести, пробел — порыв ветра', 4500);
  },
  save() { if (!S || S.dead || S.hops < 3) return null; const { ev, ...s } = S; return s; },
  step(dt) { if (!S || S.dead) return; Sky.step(S, dt, steer(), K.rnd); if (S.ev.length || Sky.metres(S) !== K.pts) events(); },
  layout, draw,
  down(x, y, id) { taps.set(id, { x, y, t: performance.now() }); if (!pad && K.opt.ctl !== 'tilt' || !pad && !tilt.on) pad = { id, x, ax: x, k: Math.max(18, Math.min(24, A.w * .052)) }; },
  move(x, y, id) { const q = taps.get(id); if (q && Math.hypot(x - q.x, y - q.y) > 12) q.far = true; if (!pad || pad.id !== id) return; pad.x = x; const d = x - pad.ax; if (Math.abs(d) > pad.k) pad.ax = x - Math.sign(d) * pad.k; },      // точка отсчёта едет за пальцем: назад козлёнок поворачивает сразу
  up(x, y, id, cancel) { const q = taps.get(id); taps.delete(id); if (pad && pad.id === id) pad = null; if (q && !q.far && !cancel && performance.now() - q.t < 260) gust(); },
  key(code, e) { if (code === 'ArrowLeft' || code === 'KeyA') return keys.l = true; if (code === 'ArrowRight' || code === 'KeyD') return keys.r = true; if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW' || code === 'Enter') { if (!e.repeat) gust(); return true; } return false; },
  keyup(code) { if (code === 'ArrowLeft' || code === 'KeyA') keys.l = false; if (code === 'ArrowRight' || code === 'KeyD') keys.r = false; },
  hero(g, w, h, t, Z) {
    backdrop(g, w, h, 40, t); if (Z.h < 50) return; const u = Math.max(1.6, Math.min(5, Math.min(Z.w / 74, Z.h / 58))), cx = Z.x + Z.w / 2, b = Z.y + Z.h - 9 * u, L = [[-22, 0, 'rock'], [18, 13, 'crumb'], [-14, 25, 'felt']];
    L.forEach(([x, y, k], i) => { if (y * u < Z.h - 30 * u + 14 * u || !i) ledge(g, { t: k, k: i + 2, y: 0 }, cx + x * u, b - y * u, 21 * u, u); }); item(g, { t: 'flower', x: 1 }, cx + 24 * u, b - 27 * u, u, t); const p = K.calm ? .5 : t * .75 % 1, hop = 4 * p * (1 - p) * 21; kid(g, cx - 22 * u, b - hop * u, u * 1.35, { vy: (1 - 2 * p) * 120, dir: 1, sq: K.calm ? 0 : Math.max(0, 1 - p * 9), spin: 0 });
  }
});
addEventListener('blur', letGo);
K.ready();
