'use strict';
/* Сыпучий песок: управление, рисование, звук. Правила и физика — logic.js. Поле рисуется на маленьком холсте 80×140 и увеличивается без сглаживания. */
const { W, H, C } = Sand, COL = ['', '#f2415f', '#ffc531', '#8a5cf6', '#27b8f5', '#3fcf6b', '#ff8a34'], NEO = ['', '#ff2e63', '#ffe04a', '#b06bff', '#28d7ff', '#4dff8a', '#ff9d3d'];
let S = null, F = { x: 0, y: 0, s: 4 }, A = null, pal = null, look = '', hold = 0, held = 0, slip = 0, soft = false, drag = null, taps = new Map(), seeX = 0, seeOf = null, parts = [], words = [], shake = 0, clock0 = 0, hot = 0;
const off = document.createElement('canvas'), oc = off.getContext('2d'); off.width = W; off.height = H; const img = oc.createImageData(W, H), px = new Uint32Array(img.data.buffer), chips = new Map();

const abgr = c => { const n = parseInt(c.slice(1), 16); return 0xff000000 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16; }, hue = c => (K.neon ? NEO : COL)[c];
const GRAIN = [-.24, -.11, -.05, 0, .05, .1, .15, .3];
function colors() { const k = K.neon + '|' + K.dark; if (k === look) return; look = k; pal = new Uint32Array(56); for (let c = 1; c < 7; c++) for (let q = 0; q < 8; q++) pal[c << 3 | q] = abgr(K.mix(hue(c), GRAIN[q])); if (S) S.dirty = true; }
/** Фигура из песчинок на своём холстике — одинаково для летящей, следующей и заставки. */
function piece(g, p, x, y, s, a) {
  const [w, h] = Sand.size(p.c), key = p.c.join() + p.col + look; let chip = chips.get(key);
  if (!chip) { if (chips.size > 60) chips.clear(); chips.set(key, chip = document.createElement('canvas')); chip.width = w * C; chip.height = h * C; const cc = chip.getContext('2d'), im = cc.createImageData(w * C, h * C), d = new Uint32Array(im.data.buffer); p.c.forEach(([a, b], k) => { for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) d[(b * C + j) * w * C + a * C + i] = pal[p.col << 3 | Sand.shade(i, j, k)]; }); cc.putImageData(im, 0, 0); }
  g.globalAlpha = a == null ? 1 : a; g.imageSmoothingEnabled = false; if (K.neon && a == null) { g.shadowColor = hue(p.col); g.shadowBlur = 16; } g.drawImage(chip, x, y, w * C * s, h * C * s); g.shadowBlur = 0; g.globalAlpha = 1;
}
/** Поле S в прямоугольнике с левым нижним углом (x, bottom); rows — сколько нижних рядов видно. */
function sand(g, S, x, bottom, s, rows) {
  if (S.dirty || S.flash || off.of !== S) {
    for (let i = 0, n = W * H; i < n; i++) px[i] = pal[S.g[i]]; off.of = S; S.dirty = !!S.flash;
    if (S.flash) { const k = Math.min(1, S.flash.t / Sand.FLASH), base = [255, 255, 255], n = parseInt(hue(S.flash.col).slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255], q = K.calm ? 0 : .5 + .5 * Math.sin(k * 15 - 1.5), a = K.calm ? 1 - k : Math.min(1, (1 - k) * 3), v = (a * 255 | 0) << 24 | [2, 1, 0].reduce((o, i) => o << 8 | c[i] + (base[i] - c[i]) * q, 0); for (const i of S.flash.at) px[i] = v; }
    oc.putImageData(img, 0, 0);
  }
  g.imageSmoothingEnabled = false; g.drawImage(off, 0, H - rows, W, rows, x, bottom - rows * s, W * s, rows * s);
}

function layout(a) {
  A = a; const p = a.m === 'p', strip = p ? 50 : 0, r = Math.min(2, devicePixelRatio || 1); let s = Math.min((a.w - (p ? 16 : 260)) / W, (a.h - strip - 10) / H); const e = Math.floor(s * r) / r; if (e / s > .95) s = e;   // целые песчинки, если это не сильно уменьшит поле
  F = { s, x: Math.round(a.x + (a.w - W * s) / 2), y: Math.round(p ? a.y + strip + Math.max(0, (a.h - strip - 10 - H * s) / 2) : a.y + (a.h - 6 - H * s) / 2), w: W * s, h: H * s };
}
/** Палец теперь ведёт фигуру отсюда: после смены фигуры, упора в стену или песок. */
function anchor(d) { d.x = d.lx; if (S.cur) { d.px = S.cur.x; d.of = S.cur; } }
const letGo = () => { hold = 0; soft = false; drag = null; taps.clear(); };
function events() {
  for (const e of S.ev) {
    if (e.t === 'land') { K.noise(e.fast ? .28 : .18, e.fast ? 900 : 1400, e.fast ? .3 : .16); K.buzz(e.fast ? 18 : 8); if (e.fast) shake = .12; for (let i = 0; i < 14; i++) { const q = e.c[i % 4]; parts.push({ x: e.x + q[0] * C + Math.random() * C, y: e.y + q[1] * C + C, vx: (Math.random() - .5) * 60, vy: -Math.random() * 50, a: 0, l: .5, c: e.col }); } soft = false; if (drag) { anchor(drag); drag.ty = drag.ly; } K.score(S.score); }          // ускорение кончается вместе с фигурой: следующая падает спокойно
    else if (e.t === 'flash') { const k = S.chainT > 0 ? S.chain : 0; [523, 659, 784, 1047].forEach((f, i) => K.tone(f * 2 ** (Math.min(5, k) / 12 * 2), .16, 'triangle', .17, 0, i * .07)); K.buzz([12, 30, 20]); }
    else if (e.t === 'clear') {
      K.noise(.5, 2600, .18); K.score(S.score); let sx = 0, sy = 0; for (const i of e.at) { sx += i % W; sy += i / W | 0; } words.push({ t: '+' + e.pts, s: e.chain > 1 ? `Цепочка ×${e.chain}` : '', x: Math.max(16, Math.min(W - 16, sx / e.n)), y: Math.max(12, sy / e.n), a: 0 });
      if (!K.calm) for (let k = 0; k < 90; k++) { const i = e.at[Math.random() * e.n | 0]; parts.push({ x: i % W, y: i / W | 0, vx: (Math.random() - .5) * 90, vy: -20 - Math.random() * 90, a: 0, l: .9, c: e.col }); }
    } else if (e.t === 'level') { K.tone('good'); const n = Sand.colors(e.l); K.tip(n > Sand.colors(e.l - 1) ? `Уровень ${e.l}: добавился цвет` : `Уровень ${e.l}: быстрее`, 2200); }
    else if (e.t === 'over') { K.noise(.7, 500, .3); S.ev = []; return K.finish({ score: S.score, title: 'Песок дошёл до верха', mode: 'play', label: 'Песок', view: true, stats: [['уровень', S.level], ['фигур', S.pieces], ['цепочка', S.bestChain]], delay: 900 }); }
  }
  S.ev = [];
}

/** Контур тени: видно, куда ляжет фигура, даже на песке того же цвета. */
function outline(g, p, x, y, u) {
  const has = (a, b) => p.c.some(q => q[0] === a && q[1] === b); g.beginPath(); for (const [a, b] of p.c) { const X = x + a * u, Y = y + b * u; if (!has(a, b - 1)) { g.moveTo(X, Y); g.lineTo(X + u, Y); } if (!has(a, b + 1)) { g.moveTo(X, Y + u); g.lineTo(X + u, Y + u); } if (!has(a - 1, b)) { g.moveTo(X, Y); g.lineTo(X, Y + u); } if (!has(a + 1, b)) { g.moveTo(X + u, Y); g.lineTo(X + u, Y + u); } }
  g.strokeStyle = K.dark || K.neon ? 'rgba(255,255,255,.6)' : 'rgba(70,45,15,.55)'; g.lineWidth = 1.5; g.lineCap = 'round'; g.stroke();
}
function field(g, t) {
  const { x, y, w, h, s } = F, bg = K.neon ? '#0a0c22' : K.dark ? '#171d3a' : '#fbf3e2', line = K.neon ? '#ff5b86' : K.dark ? '#3b4576' : '#d6bf95';
  g.save(); if (K.neon) { g.shadowColor = line; g.shadowBlur = 18; } K.round(g, x - 4, y - 4, w + 8, h + 8, 12); g.fillStyle = line; g.fill(); g.shadowBlur = 0; K.round(g, x - 1, y - 1, w + 2, h + 2, 8); g.fillStyle = bg; g.fill(); g.clip();
  g.fillStyle = K.dark || K.neon ? 'rgba(255,255,255,.028)' : 'rgba(120,80,20,.05)'; for (let i = 0; i < 10; i += 2) g.fillRect(x + i * C * s, y, C * s, h);
  const p = S.cur; if (p && !S.flash) { const [pw, ph] = Sand.size(p.c), ly = Sand.landing(S); g.fillStyle = hue(p.col) + (K.dark || K.neon ? '16' : '20'); g.fillRect(x + p.x * s, y, pw * C * s, (ly + ph * C) * s); if (!p.fast) { piece(g, p, x + p.x * s, y + ly * s, s, K.dark || K.neon ? .3 : .38); outline(g, p, x + p.x * s, y + ly * s, C * s); } }
  sand(g, S, x, y + h, s, H); if (p) { const u = p.touch && !p.fast ? 1 : 0; piece(g, p, x + (K.calm ? p.x : seeX) * s, y + (p.y + (S.flash || u ? 0 : Math.min(.99, p.f))) * s, s); if (u && !S.flash) outline(g, p, x + (K.calm ? p.x : seeX) * s, y + p.y * s, C * s); }
  if (hot > .02) { const k = hot * (K.calm ? .5 : .38 + .16 * Math.sin(t * 5)), gr = g.createLinearGradient(0, y, 0, y + 26 * s); gr.addColorStop(0, `rgba(255,50,70,${k})`); gr.addColorStop(1, 'rgba(255,50,70,0)'); g.fillStyle = gr; g.fillRect(x, y, w, 26 * s); }
  for (const q of parts) { g.globalAlpha = 1 - q.a / q.l; g.fillStyle = hue(q.c); g.fillRect(x + q.x * s, y + q.y * s, s, s); } g.globalAlpha = 1; g.restore();
  if (!S.pieces && !K.race && !K.best('play')) { const z = Math.max(12, Math.min(20, w / 19)), l = A.m === 'd' ? ['← → — двигать', '↑ — повернуть', 'пробел — сбросить'] : ['Ведите пальцем — двигать', 'Нажатие — повернуть', 'Тяните вниз — быстрее', 'Взмах вниз — сбросить']; l.forEach((q, i) => K.text(g, q, x + w / 2, y + h * .5 + i * z * 1.7, z, K.dark || K.neon ? '#e6e9ff' : '#5b4522')); }
  for (const q of words) { const k = q.a / 1.3, u = Math.max(20, 8 * s); g.globalAlpha = Math.min(1, (1 - k) * 2.4); g.lineJoin = 'round'; const X = x + q.x * s, Y = y + (q.y - k * 14) * s; for (const [m, dy, z] of [[q.t, 0, u], [q.s, u * .85, u * .62]]) if (m) { g.font = `700 ${z}px Rubik,system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const half = g.measureText(m).width / 2 + 4, xx = Math.max(x + half, Math.min(x + w - half, X)); g.lineWidth = z / 5; g.strokeStyle = 'rgba(12,14,36,.8)'; g.strokeText(m, xx, Y + dy); g.fillStyle = '#fff'; g.fillText(m, xx, Y + dy); } g.globalAlpha = 1; }
}
/** Следующая фигура и уровень: стоя — полоской над полем, иначе — справа от него. */
function side(g) {
  const p = A.m === 'p', [w, h] = Sand.size(S.nxt.c), k = S.area % Sand.STEP / Sand.STEP, bar = (x, y, bw) => { K.round(g, x, y, bw, 6, 3); g.fillStyle = K.pal.surface3; g.fill(); if (k > .02) { K.round(g, x, y, Math.max(6, bw * k), 6, 3); g.fillStyle = K.o.color; g.fill(); } };
  if (p) { const s = Math.min(32 / (h * C), 1.7, 72 / (w * C)), y = F.y - 29; K.text(g, 'Дальше', F.x + 2, y, 14, K.pal.muted, 'left', 500); piece(g, S.nxt, F.x + 62, y - h * C * s / 2, s); K.text(g, 'Уровень ' + S.level, F.x + F.w - 2, y - 7, 14, K.pal.text, 'right', 600); bar(F.x + F.w - 86, y + 7, 84); }
  else { const x = F.x + F.w + 22, s = A.m === 'l' ? 1.7 : 2.6; K.text(g, 'Дальше', x, F.y + 16, A.m === 'l' ? 14 : 17, K.pal.muted, 'left', 500); piece(g, S.nxt, x, F.y + 32, s); const y = F.y + 32 + 4 * C * s + 14; K.text(g, 'Уровень ' + S.level, x, y, A.m === 'l' ? 15 : 18, K.pal.text, 'left', 600); bar(x, y + 14, 100); }
}
function draw(g, t) {
  const dt = Math.min(.05, Math.max(0, t - (clock0 || t))); clock0 = t; colors(); g.fillStyle = K.pal.bg; g.fillRect(0, 0, A.W, A.H); if (!K.neon) { const gr = g.createRadialGradient(A.W / 2, A.H, 40, A.W / 2, A.H, A.H); gr.addColorStop(0, K.o.color + '30'); gr.addColorStop(1, K.o.color + '00'); g.fillStyle = gr; g.fillRect(0, 0, A.W, A.H); }
  let hi = H; for (let i = 0; i < W * 30; i++) if (S.g[i]) { hi = i / W | 0; break; } hot += ((hi < 30 ? 1 - hi / 34 : 0) - hot) * Math.min(1, dt * 4); shake = Math.max(0, shake - dt);
  for (const q of parts) { q.a += dt; q.vy += 260 * dt; q.x += q.vx * dt; q.y += q.vy * dt; } parts = parts.filter(q => q.a < q.l); for (const q of words) q.a += dt; words = words.filter(q => q.a < 1.3);
  if (K.paused()) letGo(); if (S.cur) { if (seeOf !== S.cur) { seeOf = S.cur; seeX = S.cur.x; } seeX += (S.cur.x - seeX) * (1 - Math.exp(-dt * 32)); if (Math.abs(S.cur.x - seeX) < .05) seeX = S.cur.x; }
  side(g); if (shake && !K.calm) g.translate(0, Math.sin(shake * 80) * shake * 18); field(g, t);
}

/* Заставка: настоящий песок, фигуры ложатся сами и собирают полосу. */
let D = null, dT = 0, dN = 0;
function hero(g, w, h, t, Z) {
  colors(); const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, K.neon ? '#080a20' : '#1b2150'); gr.addColorStop(.6, K.neon ? '#160d30' : '#43296f'); gr.addColorStop(1, K.neon ? '#2a0b2c' : '#8c3568'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; for (let i = 0; i < 50; i++) { g.globalAlpha = .12 + .3 * Math.abs(Math.sin(t * .7 + i)); g.fillRect((i * 97.13 + 13) % 100 / 100 * w, (i * 57.31) % 100 / 100 * h, 2, 2); } g.globalAlpha = 1; if (Z.h < 50) return;
  const s = Math.min(Z.w / W, h > w ? 5 : 6, (Z.h - 14) / 46), rows = Math.min(H, Math.max(12, (Z.h - 14) / s | 0)), x = Z.x + (Z.w - W * s) / 2, b = Z.y + Z.h - 8, fresh = !D || D.over || D.pieces > 40;
  if (fresh) { const q = K.rnd(7); D = Sand.create(q); dN = 0; const give = () => { const l = []; for (const c of [4, 2, 1, 3]) l.push(c, c, c, c, c); return l; }; D.bag = give(); D.give = give; D.nxt = { c: Sand.SHAPES[2], col: 1 }; D.cur = null; D.cur = { c: Sand.SHAPES[1], col: 1, x: 0, y: 60, f: 0 }; }
  function tick() { if (D.bag.length < 2) D.bag = [...D.give(), ...D.bag]; const n = D.cur; if (n && !n.set && !D.flash) { n.set = true; const y = Math.max(n.y, H - rows - 16); if (Sand.hits(D, n.c, n.x, y)) { D.over = true; return; } n.y = y; Sand.moveTo(D, Math.min(W - Sand.size(n.c)[0] * C, [2, 26, 50, 62, 14][dN++ % 5])); } if (D.cur) D.cur.soft = true; Sand.step(D, 1 / 120); D.ev = []; }
  if (fresh) for (let k = 0; k < (K.calm ? 1100 : 420); k++) tick(); let hi = H; for (let i = 0; i < W * H; i++) if (D.g[i]) { hi = i / W | 0; break; } if (hi < H - rows + 14) { D.over = true; }
  if (!K.calm) for (dT += Math.min(.05, Math.max(0, t - (D.t || t))); dT > 0; dT -= 1 / 120) tick(); D.t = t;
  g.save(); K.round(g, x - 5, b - rows * s - 5, W * s + 10, rows * s + 10, 14); g.fillStyle = 'rgba(8,10,34,.42)'; g.fill(); g.strokeStyle = K.neon ? '#ff5b86' : 'rgba(255,255,255,.26)'; g.lineWidth = 2; if (K.neon) { g.shadowColor = '#ff2e63'; g.shadowBlur = 14; } g.stroke(); g.shadowBlur = 0; g.clip(); sand(g, D, x, b, s, rows); if (D.cur) piece(g, D.cur, x + D.cur.x * s, b - (H - D.cur.y - D.cur.f) * s, s); g.restore(); off.of = null;
}

const rotate = () => { if (S && Sand.turn(S)) { K.tone(380, .05, 'triangle', .1); if (drag) anchor(drag); } }, dropNow = () => { if (S && Sand.drop(S)) { K.tone(300, .1, 'sine', .1, 140); drag = null; soft = false; } };
/** Держат стрелку или кнопку: сразу полклетки, через миг — плавный ход с разгоном. */
const go = d => { hold = d; held = slip = 0; if (d && S && S.cur) Sand.moveTo(S, S.cur.x + d * 4); }, ARROW = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }, side_ = (id, icon, title, d) => ({ id, icon, title, bare: true, on() { Sand.moveTo(S, S.cur ? S.cur.x + d * 8 : 0); }, hold(v) { v ? go(d) : hold === d && go(0); } });

const K = KuGame({
  id: 'sand', title: 'Сыпучий песок', sub: 'Соедините один цвет от стены до стены', color: '#e8456b', heroText: '#ffe3a8',
  rules: '<p>Фигуры падают и рассыпаются в цветной песок. Коснувшись опоры, фигура ещё полсекунды ждёт: её можно сдвинуть или повернуть. Контур внизу показывает, куда она ляжет.</p><p>Когда песок одного цвета без разрыва соединит левую и правую стену, вся эта область исчезнет. Чем она больше, тем больше очков.</p><p>Если следующая полоса исчезла в течение трёх секунд, это цепочка: очки умножаются на 2, 3 и так далее.</p><p>С уровнем фигуры падают быстрее, а цветов становится больше: сначала три, потом до шести. Партия кончается, когда песок доходит до верха.</p><p>Ведите пальцем — фигура едет вбок. Нажатие — поворот. Тяните вниз и держите — фигура падает быстрее. Резкий взмах вниз с отпусканием — сброс. То же делают кнопки под полем.</p>', keys: 'С клавиатуры: ← → — двигать, ↑ — повернуть, ↓ — быстрее, пробел — сбросить, P — пауза.',
  modes: [{ v: 'play', title: 'Играть', sub: K => K.best('play') ? 'рекорд: ' + K.best('play') : 'сколько очков наберёте?' }],
  duel: { secs: 150, retry: true, sub: 'у обоих одни и те же фигуры' },
  start(mode, o) {
    colors(); S = o.load ? Sand.unpack(o.load, K.rnd(K.seed())) : Sand.create(K.rnd(o.seed || K.seed())); parts = []; words = []; shake = hot = 0; letGo(); K.score(S.score);
  },
  save: () => S && !S.over && S.pieces ? Sand.pack(S) : null,
  tools: [side_('left', '<path d="M19 12H5M11 5l-7 7 7 7"/>', 'Влево', -1), { id: 'turn', icon: 'turn', title: 'Повернуть', bare: true, on: () => rotate() }, side_('right', '<path d="M5 12h14M13 5l7 7-7 7"/>', 'Вправо', 1), { id: 'drop', icon: '<path d="M12 3v12M6 10l6 6 6-6M5 21h14"/>', title: 'Сбросить', bare: true, on: () => dropNow() }],
  step(dt) { if (hold && (held += dt) > .12) { slip += hold * Math.min(76, 42 + (held - .12) * 110) * dt; const n = Math.trunc(slip); if (n && S.cur) { slip -= n; Sand.moveTo(S, S.cur.x + n); } } if (S.cur) S.cur.soft = soft; Sand.step(S, dt); if (S.ev.length) events(); },
  layout, draw, hero,
  /* Ведёт первый палец; второй, пока первый на экране, только поворачивает коротким нажатием. */
  down(x, y, id) { if (drag) { taps.set(id, { x, y, t: performance.now() }); return; } drag = { id, x, lx: x, ly: y, sx: x, sy: y, t: performance.now(), ty: y, px: S.cur ? S.cur.x : 0, of: S.cur, far: false, log: [] }; },
  move(x, y, id) {
    const d = drag; if (!d || d.id !== id) return; const now = performance.now(); d.lx = x; d.ly = y; d.log.push({ x, y, t: now }); while (d.log.length > 2 && now - d.log[0].t > 140) d.log.shift();
    if (!d.far) { if (Math.hypot(x - d.sx, y - d.sy) < 9) return; d.far = true; anchor(d); } if (!S.cur) return; if (d.of !== S.cur) { anchor(d); d.ty = y; soft = false; return; }
    if (y < d.ty) d.ty = y; if (y - d.ty < 16) soft = false; else if (y - d.ty > 40 && now - d.t > 180) soft = true;
    const to = Math.round(d.px + (x - d.x) / F.s * 1.1); Sand.moveTo(S, to); if (S.cur.x !== to) anchor(d);                        // упёрлись — обратный ход пальца работает сразу, без пустого места
  },
  up(x, y, id, cancel) {
    const now = performance.now(), q = taps.get(id); taps.delete(id); if (q) { if (!cancel && now - q.t < 350 && Math.hypot(x - q.x, y - q.y) < 14) rotate(); return; }
    const d = drag; if (!d || d.id !== id) return; drag = null; soft = false; if (cancel) return; if (!d.far) { if (now - d.t < 400) rotate(); return; }
    const a = d.log.find(e => now - e.t < 140) || { x: d.sx, y: d.sy, t: d.t }, b = now - d.t < 160 ? { x: d.sx, y: d.sy } : a; if (y - b.y > 52 && y - b.y > Math.abs(x - b.x) * 2 && d.of === S.cur) dropNow();      // сброс — только резким взмахом с отпусканием
  },
  key(code, e) {
    const d = ARROW[code]; if (d) { if (!e.repeat) go(d); return true; }
    if (code === 'ArrowDown' || code === 'KeyS') { if (!e.repeat) soft = true; return true; } if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyX') { if (!e.repeat) rotate(); return true; } if (code === 'Space' || code === 'Enter') { if (!e.repeat) dropNow(); return true; } return false;
  },
  keyup(code) { if (hold && hold === ARROW[code]) go(0); if (code === 'ArrowDown' || code === 'KeyS') soft = false; }
});
addEventListener('blur', letGo);
K.ready();
