'use strict';
/* ═══ Отрисовка ═══ */
/* Вид: neon — неоновая графика; blue — классическое синее поле с гранёными блоками; wood — деревянный набор.
 * COL — цвета блоков текущего вида, содержимое меняет applyLook() */
const LOOKS = {
  neon: { col: ['', '#00d5f5', '#ffc814', '#b46cff', '#3fe07a', '#ff5575', '#4f82ff', '#ff9838'] },
  blue: { col: ['', '#45b8ea', '#f6c22d', '#9059db', '#46b94d', '#e23b41', '#3e66e2', '#f28a26'] },
  wood: { col: ['', '#e6bd80', '#d29a4e', '#8d5a3a', '#a39150', '#b4543a', '#6f4a33', '#c9793c'] }
};
const COL = LOOKS.neon.col.slice();
let look = 'neon';
function applyLook() {
  look = KuTheme.art() === 'neon' ? 'neon' : settings.skin; COL.splice(0, COL.length, ...LOOKS[look].col);
  sprites.clear(); boardKey = ''; if (look === 'neon') delete document.documentElement.dataset.look; else document.documentElement.dataset.look = look;
}
const GEM = ['', '#ff3b6b', '#2fe38a', '#ffd60a'];
const cv = $('cv'), ctx = cv.getContext('2d');
let dpr = 1, G = null;                        // G — раскладка: x, y — угол поля, c — клетка, slots
const sprites = new Map();
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), f = v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; }
function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
function sprite(col, size) {                    // size — в пикселях холста
  const s = Math.max(4, Math.round(size)), k = col + '_' + s; let c = sprites.get(k); if (c) return c;
  if (sprites.size > 120) sprites.clear();
  c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), base = COL[col], e = Math.max(1, s * .03), q = s * .14, lin = (y0, y1, ...st) => { const l = g.createLinearGradient(0, y0, 0, y1); st.forEach(([p, f]) => l.addColorStop(p, f)); return l; };
  if (look !== 'neon') { classicSprite(g, s, base, col); sprites.set(k, c); return c; }
  rr(g, e, e, s - 2 * e, s - 2 * e, s * .18); g.fillStyle = base; g.fill(); g.save(); g.clip();
  const poly = (f, ...p) => { g.fillStyle = f; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); };
  poly(shade(base, .55), [0, 0], [s, 0], [s - q, q], [q, q]); poly(shade(base, .22), [0, 0], [q, q], [q, s - q], [0, s]);
  poly(shade(base, -.24), [s, 0], [s, s], [s - q, s - q], [s - q, q]); poly(shade(base, -.45), [0, s], [q, s - q], [s - q, s - q], [s, s]);
  // лицевая грань: свет сверху, отражение снизу, мягкий блик дугой
  rr(g, q, q, s - 2 * q, s - 2 * q, s * .07); g.fillStyle = lin(q, s - q, [0, shade(base, .24)], [.55, base], [1, shade(base, -.16)]); g.fill(); g.clip();
  g.fillStyle = lin(q, s * .56, [0, 'rgba(255,255,255,.42)'], [1, 'rgba(255,255,255,.04)']);
  g.beginPath(); g.moveTo(q, q); g.lineTo(s - q, q); g.lineTo(s - q, s * .36); g.quadraticCurveTo(s * .5, s * .6, q, s * .46); g.fill();
  g.fillStyle = lin(s * .68, s - q, [0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.16)']); g.fillRect(q, s * .68, s, s);
  g.restore(); rr(g, e, e, s - 2 * e, s - 2 * e, s * .18); g.lineWidth = Math.max(1, s * .02); g.strokeStyle = shade(base, -.55); g.globalAlpha = .55; g.stroke();
  sprites.set(k, c); return c;
}
/* Оригинальные блоки: четыре скоса и ровная лицевая грань; у дерева — волокна и мягкий скос */
function classicSprite(g, s, base, n) {
  const wood = look === 'wood', e = Math.max(.5, s * .015), a = e, b = s - e, q = s * (wood ? .1 : .17), r = s * (wood ? .12 : .08);
  const poly = (f, ...p) => { g.fillStyle = f; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); };
  g.save(); rr(g, a, a, b - a, b - a, r); g.clip(); g.fillStyle = base; g.fillRect(0, 0, s, s);
  if (wood) {                                       // волокна: пологие дуги, у каждого цвета свои
    g.lineWidth = Math.max(.6, s * .022);
    for (let i = 0; i < 9; i++) {
      const y = s * (i + .3) / 8.5, w = Math.sin(i * 2.3 + n * 1.7) * s * .05;
      g.strokeStyle = shade(base, i % 3 ? -.13 : -.26); g.globalAlpha = .75; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * .3, y + w, s * .6, y - w * 1.4, s, y + w * .6); g.stroke();
    }
    g.globalAlpha = 1;
  }
  g.globalAlpha = wood ? .55 : 1;
  poly(shade(base, .5), [a, a], [b, a], [b - q, a + q], [a + q, a + q]); poly(shade(base, .2), [a, a], [a + q, a + q], [a + q, b - q], [a, b]);
  poly(shade(base, -.2), [b, a], [b, b], [b - q, b - q], [b - q, a + q]); poly(shade(base, -.42), [a, b], [a + q, b - q], [b - q, b - q], [b, b]);
  g.globalAlpha = 1;
  if (!wood) { const l = g.createLinearGradient(0, q, 0, s - q); l.addColorStop(0, shade(base, .1)); l.addColorStop(1, shade(base, -.05)); g.fillStyle = l; g.fillRect(a + q, a + q, b - a - 2 * q, b - a - 2 * q); }
  g.restore(); rr(g, a, a, b - a, b - a, r); g.lineWidth = Math.max(1, s * .02); g.strokeStyle = shade(base, -.6); g.globalAlpha = .7; g.stroke(); g.globalAlpha = 1;
}
function drawGem(g, kind, x, y, r) {             // ромб, звезда, шестиугольник — различаются и формой
  g.save(); g.translate(x, y); g.beginPath();
  const n = kind === 1 ? 4 : kind === 2 ? 10 : 6;
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n, q = kind === 2 && i % 2 ? r * .48 : r; g.lineTo(Math.cos(a) * q * (kind === 1 ? .8 : 1), Math.sin(a) * q); }
  g.closePath(); g.lineWidth = r * .3; g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = GEM[kind]; g.fill();
  g.globalAlpha = .55; g.fillStyle = '#fff'; g.beginPath(); g.arc(-r * .22, -r * .26, r * .17, 0, 7); g.fill(); g.restore();
}
function block(g, col, gem, x, y, c, sc = 1, al = 1) {
  const d = c * sc, o = (c - d) / 2; if (al <= 0 || d <= 0) return;
  const px = G && c !== G.c && c !== G.pc ? G.c : c;   // в движении размер меняется каждый кадр — берём готовый спрайт
  g.globalAlpha = al; g.drawImage(sprite(col, px * dpr), x + o, y + o, d, d);
  if (gem) drawGem(g, gem, x + c / 2, y + c / 2, c * .25 * sc);
  g.globalAlpha = 1;
}
function layout() {
  const el = $('stage'), W = el.clientWidth, H = el.clientHeight; if (W < 40 || H < 40) return;
  dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const land = W > H * 1.15;
  let c, x, y, slots;
  if (land) {
    c = Math.floor(Math.min((H - 16) / N, (W - 24) / (N + 4.2))); const B = c * N, tw = Math.min(c * 5, W - B - 24);
    x = Math.round((W - B - tw - 12) / 2); y = Math.round((H - B) / 2);
    slots = [0, 1, 2].map(i => ({ x: x + B + 14, y: y + i * B / 3, w: tw, h: B / 3 }));
  } else {
    c = Math.floor(Math.min((W - 14) / N, (H - 24) / (N + 2.9))); const B = c * N, th = Math.min(c * 3.6, H - B - 22);
    x = Math.round((W - B) / 2); y = Math.round(Math.max(8, (H - B - th - 14) / 2));
    slots = [0, 1, 2].map(i => ({ x: x + i * B / 3, y: y + B + 14, w: B / 3, h: th }));
  }
  G = { W, H, c, x, y, B: c * N, slots, land, pc: Math.min(slots[0].w, slots[0].h) / 5.3 };
  drawNow();
}

let S = null, drag = null, kb = null, phase = 'menu', fx = [], parts = [], placed = new Map(), dealAt = 0, back = null, shakeT = 0, shown = 0, raf = 0, prevT = 0, gv = null, heat = 0;
const now = () => performance.now();
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
/* Плавность: движение считается по времени, а не по кадрам, — одинаково на 60 и 120 Гц */
const easeOut = k => 1 - Math.pow(1 - k, 3), easeBack = k => { k -= 1; return 1 + 2.6 * k * k * k + 1.6 * k * k; };
const near = (v, to, dt, tau, eps = .3) => { const n = to + (v - to) * Math.exp(-dt / tau); return Math.abs(n - to) < eps ? to : n; };
/* Поле не меняется между ходами — рисуется один раз на размер */
let boardCv = null, boardKey = '';
function boardImg() {
  const { c, B } = G, m = 10, key = c + '_' + dpr; if (key === boardKey) return boardCv;
  boardKey = key; boardCv = document.createElement('canvas'); boardCv.width = boardCv.height = Math.round((B + 2 * m) * dpr);
  const g = boardCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, m * dpr, m * dpr);
  if (look !== 'neon') { classicBoard(g, c, B); return boardCv; }
  const f = g.createLinearGradient(0, 0, 0, B); f.addColorStop(0, '#121a44'); f.addColorStop(1, '#080c24');
  rr(g, -6, -6, B + 12, B + 12, 14); g.fillStyle = f; g.fill();
  const ed = g.createLinearGradient(0, 0, B, B); ed.addColorStop(0, 'rgba(0,229,255,.75)'); ed.addColorStop(.4, 'rgba(255,255,255,.12)'); ed.addColorStop(.65, 'rgba(255,255,255,.12)'); ed.addColorStop(1, 'rgba(255,77,210,.75)');
  g.lineWidth = 1.2; g.strokeStyle = ed; g.stroke();
  for (let i = 0; i < 64; i++) {                 // лунки: тёмный верх, светлая нижняя кромка
    const x = (i % N) * c + 1.5, y = (i >> 3) * c + 1.5, z = c - 3;
    rr(g, x, y, z, z, c * .15); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill();
    rr(g, x, y, z, z - 1.2, c * .15); g.fillStyle = (i + (i >> 3)) % 2 ? '#0e1538' : '#10183f'; g.fill();
  }
  return boardCv;
}

function classicBoard(g, c, B) {
  const wood = look === 'wood';
  rr(g, -7, -7, B + 14, B + 14, wood ? 8 : 10); g.fillStyle = wood ? '#8a5a34' : '#1a2450'; g.fill();
  if (wood) {                                       // резная рама
    g.save(); g.clip(); g.strokeStyle = 'rgba(60,32,12,.35)'; g.lineWidth = 1; for (let i = -7; i < B + 7; i += 3.2) { g.beginPath(); g.moveTo(-7, i); g.bezierCurveTo(B * .3, i + 2, B * .7, i - 2, B + 7, i + 1); g.stroke(); } g.restore();
    g.strokeStyle = 'rgba(255,225,180,.5)'; g.lineWidth = 1; rr(g, -6, -6, B + 12, B + 12, 7); g.stroke();
  }
  g.fillStyle = wood ? '#4c2f1b' : '#232f63'; g.fillRect(-1, -1, B + 2, B + 2);
  for (let i = 0; i < 64; i++) {
    const x = (i % N) * c, y = (i >> 3) * c;
    if (wood) { rr(g, x + 1, y + 1, c - 2, c - 2, c * .1); g.fillStyle = '#7d5433'; g.fill(); rr(g, x + 1, y + 2.5, c - 2, c - 3.5, c * .1); g.fillStyle = (i + (i >> 3)) % 2 ? '#62402a' : '#6a462d'; g.fill(); }
    else { g.fillStyle = '#2c3a75'; g.fillRect(x + 1, y + 1, c - 1.5, c - 1.5); g.fillStyle = '#27346b'; g.fillRect(x + 1, y + 1, c - 1.5, 1.5); }
  }
}

/** Куда встанет поднятая фигура: ближайшая подходящая клетка не дальше ~0,8 клетки. */
function target(d) {
  const s = SHAPES[S.p[d.i].s], fxp = (d.px - G.x) / G.c, fy = (d.py - G.y) / G.c;
  let best = null, bd = .82;
  for (let y = Math.floor(fy); y <= Math.floor(fy) + 1; y++) for (let x = Math.floor(fxp); x <= Math.floor(fxp) + 1; x++) {
    const q = Math.hypot(x - fxp, y - fy); if (q < bd && fits(S.b, s, x, y)) { bd = q; best = { x, y }; }
  }
  return best;
}
function drawShape(p, x, y, c, al) { SHAPES[p.s].m.forEach(([dx, dy], k) => block(ctx, p.c, p.g[k], x + dx * c, y + dy * c, c, 1, al)); }
function slotPos(i) { const s = SHAPES[S.p[i].s], q = G.slots[i]; return [q.x + (q.w - s.w * G.pc) / 2, q.y + (q.h - s.h * G.pc) / 2]; }

function drawNow() {
  if (!G || !S) return false;
  const t = now(), dt = t - prevT > 100 ? 16 : t - prevT; prevT = t; let live = false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, G.W, G.H);
  if (t < shakeT && !calm) { const k = (shakeT - t) / 320 * 5; ctx.translate(Math.sin(t / 17) * k, Math.cos(t / 13) * k); live = true; }
  const { x: X, y: Y, c, B } = G;
  // серия взрывов «разогревает» рамку поля
  const hot = phase === 'play' ? Math.min(1, S.combo / 5) : 0; if (heat !== hot) { heat = near(heat, hot, dt, 160, .01); live = true; }
  if (heat > 0) for (let i = 4; i > 0; i--) { rr(ctx, X - 6 - i * 2.5, Y - 6 - i * 2.5, B + 12 + i * 5, B + 12 + i * 5, 14 + i * 2.5); ctx.fillStyle = `rgba(255,120,60,${(.09 * heat).toFixed(3)})`; ctx.fill(); }
  ctx.drawImage(boardImg(), X - 10, Y - 10, B + 20, B + 20);
  // предпросмотр: куда встанет и какие линии взорвутся
  let hl = null, ghost = null; const act = drag || kb;
  if (act && S.p[act.i] && phase === 'play') {
    const s = SHAPES[S.p[act.i].s], tg = drag ? target(drag) : (fits(S.b, s, kb.x, kb.y) ? kb : null);
    if (tg) {
      ghost = tg; const n = S.b.slice(); for (const [dx, dy] of s.m) n[(tg.y + dy) * N + tg.x + dx] = 1;
      const l = fullLines(n); if (l.rows.length || l.cols.length) hl = new Set(lineCells(l));
    }
  }
  const pc = act && S.p[act.i] ? S.p[act.i].c : 1, glow = hl ? .26 + (calm ? 0 : .16 * Math.sin(t / 110)) : 0; if (hl && !calm) live = true;
  const dead = phase === 'over' ? Math.min(1, (t - overAt) / 900) : 0; if (phase === 'over' && dead < 1) live = true;
  const late = [];                                // только что поставленные рисуются поверх соседей
  const cell = i => {
    let x = X + (i % N) * c, y = Y + (i >> 3) * c, sc = 1; const p0 = placed.get(i);
    if (p0) {                                     // долетает от пальца до клетки, затем пружинит
      const k = (t - p0.t) / 110, q = (t - p0.t - 80) / 220;
      if (k < 1) { const e = 1 - easeOut(Math.max(0, k)); x += p0.dx * e; y += p0.dy * e; }
      if (q > 0 && q < 1) sc = 1 + .13 * Math.sin(Math.PI * 2 * q) * (1 - q);
      if (q < 1) live = true; else placed.delete(i);
    }
    const h = hl && hl.has(i); block(ctx, h ? pc : S.b[i], S.g[i], x, y, c, sc);
    if (h) { rr(ctx, x + 1, y + 1, c - 2, c - 2, c * .15); ctx.fillStyle = `rgba(255,255,255,${glow.toFixed(3)})`; ctx.fill(); }
    const dk = Math.min(1, Math.max(0, dead * 9 - (7 - (i >> 3))));
    if (dk > 0) { rr(ctx, x + 1, y + 1, c - 2, c - 2, c * .15); ctx.fillStyle = `rgba(20,24,52,${(.62 * dk).toFixed(3)})`; ctx.fill(); }
  };
  for (let i = 0; i < 64; i++) if (S.b[i]) { if (placed.has(i)) late.push(i); else cell(i); }
  // тень-подсказка скользит от клетки к клетке
  if (ghost) {
    const gx = X + ghost.x * c, gy = Y + ghost.y * c;
    if (!gv || gv.i !== act.i) gv = { i: act.i, x: gx, y: gy, a: 0 };
    if (gv.x !== gx || gv.y !== gy || gv.a < 1) live = true;
    gv.x = near(gv.x, gx, dt, 28); gv.y = near(gv.y, gy, dt, 28); gv.a = near(gv.a, 1, dt, 50, .02);
    drawShape(S.p[act.i], gv.x, gv.y, c, .45 * gv.a);
  } else {
    gv = null;
    if (kb && S.p[kb.i]) { ctx.save(); ctx.filter = 'grayscale(1)'; drawShape(S.p[kb.i], X + kb.x * c, Y + kb.y * c, c, .45); ctx.restore(); }
  }
  late.forEach(cell);
  if (kb && S.p[kb.i]) { const s = SHAPES[S.p[kb.i].s]; rr(ctx, X + kb.x * c, Y + kb.y * c, s.w * c, s.h * c, 6); ctx.strokeStyle = ghost ? '#51f58b' : '#ff5d7d'; ctx.lineWidth = 2; ctx.stroke(); }
  // лоток: новые фигуры выпрыгивают по очереди
  S.p.forEach((p, i) => {
    const q = G.slots[i], on = kb && kb.i === i, kd = calm ? 1 : Math.max(0, Math.min(1, (t - dealAt - i * 70) / 320)); if (kd < 1) live = true;
    rr(ctx, q.x + 3, q.y + 3, q.w - 6, q.h - 6, 14); ctx.fillStyle = look === 'wood' ? (on ? 'rgba(255,240,205,.8)' : 'rgba(96,58,28,.2)') : look === 'blue' ? (on ? 'rgba(255,255,255,.28)' : 'rgba(20,30,76,.3)') : on ? 'rgba(0,229,255,.12)' : 'rgba(255,255,255,.035)'; ctx.fill();
    ctx.strokeStyle = look !== 'neon' ? (on ? '#fff' : 'rgba(255,255,255,.14)') : on ? 'rgba(0,229,255,.6)' : 'rgba(255,255,255,.06)'; ctx.lineWidth = on ? 1.5 : 1; ctx.stroke();
    if (!p || (drag && drag.i === i) || (back && back.i === i)) return;
    const s = SHAPES[p.s], e = easeBack(kd), z = G.pc * Math.max(0, e);
    drawShape(p, q.x + (q.w - s.w * z) / 2, q.y + (q.h - s.h * z) / 2 + (1 - Math.min(1, e)) * 16, z, (anyFit(S.b, s) ? 1 : .3) * Math.min(1, kd * 2));
  });
  if (back) {
    const k = Math.min(1, (t - back.t) / 230), e = easeOut(k), [x, y] = slotPos(back.i);
    drawShape(S.p[back.i], back.x + (x - back.x) * e, back.y + (y - back.y) * e, back.c + (G.pc - back.c) * e, 1);
    if (k >= 1) back = null; live = true;
  }
  // взрыв: вспышка вдоль линии, блоки сжимаются волной от места хода
  fx = fx.filter(f => t - f.t < f.d);
  for (const f of fx) {
    live = true; const k = Math.max(0, (t - f.t) / f.d);
    if (f.cell !== undefined) {
      const x = X + (f.cell % N) * c, y = Y + (f.cell >> 3) * c;
      if (t < f.t) { block(ctx, f.col, f.g, x, y, c); continue; }
      const sc = k < .25 ? 1 + .6 * k : 1.15 * (1 - easeOut((k - .25) / .75)), z = c * sc;
      ctx.save(); ctx.translate(x + c / 2, y + c / 2); ctx.rotate(calm ? 0 : f.spin * k * k); block(ctx, f.col, f.g, -c / 2, -c / 2, c, sc, 1 - k * k * k);
      rr(ctx, -z / 2 + 1, -z / 2 + 1, z - 2, z - 2, z * .16); ctx.fillStyle = `rgba(255,255,255,${(.8 * (1 - k)).toFixed(3)})`; ctx.fill(); ctx.restore();
    } else if (f.beam) {
      const w = B * easeOut(Math.min(1, k * 1.6)), h = c * .9 * (1 - k), a = .55 * (1 - k), v = f.beam === 'col';
      ctx.save(); ctx.translate(v ? X + (f.n + .5) * c : f.x, v ? f.y : Y + (f.n + .5) * c); if (v) ctx.rotate(Math.PI / 2);
      const l0 = v ? Math.max(Y - f.y, -w) : Math.max(X - f.x, -w), l1 = v ? Math.min(Y + B - f.y, w) : Math.min(X + B - f.x, w);
      const lg = ctx.createLinearGradient(l0, 0, l1, 0); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.5, `rgba(255,255,255,${a.toFixed(3)})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg; ctx.fillRect(l0, -h / 2, l1 - l0, h); ctx.fillRect(l0, -h / 6, l1 - l0, h / 3); ctx.restore();
    } else {
      const sz = f.size * (calm ? 1 : .5 + .5 * easeBack(Math.min(1, k * 4.5))); ctx.font = `${sz}px "Russo One",Rubik,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = k > .65 ? (1 - k) / .35 : 1; ctx.lineWidth = sz * .16; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(5,8,28,.9)';
      const w = ctx.measureText(f.text).width / 2 + 8, x = Math.max(w, Math.min(G.W - w, f.x)), y = f.y - 34 * easeOut(k); ctx.strokeText(f.text, x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y); ctx.globalAlpha = 1;
    }
  }
  parts = parts.filter(p => t - p.t < p.d);
  for (const p of parts) {
    live = true; if (t < p.t) continue; const s = (t - p.t) / 1000, k = (t - p.t) / p.d, z = p.s * (1 - k * .6), a = p.r * s;
    ctx.globalAlpha = 1 - k * k; ctx.fillStyle = p.c; ctx.save(); ctx.translate(p.x + p.vx * s, p.y + p.vy * s + 520 * s * s); ctx.rotate(a); ctx.fillRect(-z / 2, -z / 2, z, z); ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (drag && S.p[drag.i]) {                      // фигура вырастает из лотка и мягко догоняет палец
    const d = drag, p = S.p[d.i], tau = calm ? 1 : 20;
    if (d.vx !== d.px || d.vy !== d.py || d.vc !== c) live = true;
    d.vx = near(d.vx, d.px, dt, tau); d.vy = near(d.vy, d.py, dt, tau); d.vc = near(d.vc, c, dt, calm ? 1 : 45);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; const o = d.vc * .16;
    for (const [dx, dy] of SHAPES[p.s].m) { rr(ctx, d.vx + dx * d.vc + 2, d.vy + dy * d.vc + o, d.vc - 4, d.vc - 2, d.vc * .18); ctx.fill(); }
    drawShape(p, d.vx, d.vy, d.vc, 1);
  }
  if (shown !== S.score) { shown = calm || S.score < shown ? S.score : Math.min(S.score, shown + Math.max(1, Math.round((S.score - shown) * (1 - Math.exp(-dt / 90))))); $('h-score').textContent = shown.toLocaleString('ru-RU'); live = true; }
  return live;
}
function kick() { if (!raf) raf = requestAnimationFrame(function f() { raf = 0; if (drawNow()) kick(); }); }
let overAt = 0;

function hud() {
  $('h-best').textContent = Math.max(data.best, S.mode === 'classic' ? S.score : 0).toLocaleString('ru-RU');
  $('h-best-box').hidden = S.mode !== 'classic';
  $('h-combo').textContent = S.combo ? '×' + S.combo : '—';
  const box = $('h-goals'); box.textContent = ''; box.hidden = S.mode === 'classic';
  if (S.need) S.need.forEach((n, i) => {
    if (!n) return; const left = Math.max(0, n - S.got[i]), d = document.createElement('div'), k = document.createElement('canvas'), s = document.createElement('span');
    k.width = k.height = 44; drawGem(k.getContext('2d'), i + 1, 22, 22, 16); s.textContent = left || '✓'; d.className = 'bb-goal' + (left ? '' : ' done');
    d.setAttribute('aria-label', 'Осталось самоцветов: ' + left); d.append(k, s); box.appendChild(d);
  });
  else if (S.target) { const d = document.createElement('div'); d.className = 'bb-goal'; d.textContent = '🎯 ' + S.target.toLocaleString('ru-RU'); box.appendChild(d); }
}
