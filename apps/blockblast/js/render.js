'use strict';
/* ═══ Отрисовка ═══ */
const COL = ['', '#00d5f5', '#ffc814', '#b46cff', '#3fe07a', '#ff5575', '#4f82ff', '#ff9838'];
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
  const g = c.getContext('2d'), base = COL[col], e = Math.max(1, s * .03), q = s * .13;
  rr(g, e, e, s - 2 * e, s - 2 * e, s * .16); g.fillStyle = base; g.fill(); g.save(); g.clip();
  const poly = (f, ...p) => { g.fillStyle = f; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); };
  poly(shade(base, .5), [0, 0], [s, 0], [s - q, q], [q, q]); poly(shade(base, .2), [0, 0], [q, q], [q, s - q], [0, s]);
  poly(shade(base, -.25), [s, 0], [s, s], [s - q, s - q], [s - q, q]); poly(shade(base, -.42), [0, s], [q, s - q], [s - q, s - q], [s, s]);
  const gr = g.createLinearGradient(0, q, 0, s - q); gr.addColorStop(0, shade(base, .16)); gr.addColorStop(1, shade(base, -.08));
  g.fillStyle = gr; g.fillRect(q, q, s - 2 * q, s - 2 * q); g.restore();
  sprites.set(k, c); return c;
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
  g.globalAlpha = al; g.drawImage(sprite(col, c * dpr), x + o, y + o, d, d);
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

let S = null, drag = null, kb = null, phase = 'menu', fx = [], parts = [], placed = new Map(), dealAt = 0, back = null, shakeT = 0, shown = 0, raf = 0;
const now = () => performance.now();
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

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
  const t = now(); let live = false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, G.W, G.H);
  if (t < shakeT && !calm) { const k = (shakeT - t) / 260 * 4; ctx.translate(Math.sin(t / 14) * k, Math.cos(t / 11) * k); live = true; }
  const { x: X, y: Y, c, B } = G;
  rr(ctx, X - 6, Y - 6, B + 12, B + 12, 14); ctx.fillStyle = '#0a0f2a'; ctx.fill(); ctx.lineWidth = 1.2;
  const ed = ctx.createLinearGradient(X, Y, X + B, Y + B); ed.addColorStop(0, 'rgba(0,229,255,.75)'); ed.addColorStop(.4, 'rgba(255,255,255,.12)'); ed.addColorStop(.65, 'rgba(255,255,255,.12)'); ed.addColorStop(1, 'rgba(255,77,210,.75)');
  ctx.strokeStyle = ed; ctx.stroke();
  for (let i = 0; i < 64; i++) { rr(ctx, X + (i % N) * c + 1, Y + (i >> 3) * c + 1, c - 2, c - 2, c * .14); ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fill(); }
  // предпросмотр: куда встанет и какие линии взорвутся
  let hl = null, ghost = null; const act = drag || kb;
  if (act && S.p[act.i] && phase === 'play') {
    const s = SHAPES[S.p[act.i].s], tg = drag ? target(drag) : (fits(S.b, s, kb.x, kb.y) ? kb : null);
    if (tg) {
      ghost = tg; const n = S.b.slice(); for (const [dx, dy] of s.m) n[(tg.y + dy) * N + tg.x + dx] = 1;
      const l = fullLines(n); if (l.rows.length || l.cols.length) hl = new Set(lineCells(l));
    }
  }
  const pc = act && S.p[act.i] ? S.p[act.i].c : 1;
  const dead = phase === 'over' ? Math.min(1, (t - overAt) / 900) : 0; if (phase === 'over' && dead < 1) live = true;
  for (let i = 0; i < 64; i++) if (S.b[i]) {
    const x = X + (i % N) * c, y = Y + (i >> 3) * c; let sc = 1; const p0 = placed.get(i);
    if (p0) { const k = (t - p0) / 170; if (k < 1) { sc = 1 + .16 * Math.sin(Math.PI * k); live = true; } else placed.delete(i); }
    const h = hl && hl.has(i); block(ctx, h ? pc : S.b[i], S.g[i], x, y, c, sc);
    if (h) { rr(ctx, x + 1, y + 1, c - 2, c - 2, c * .15); ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fill(); }
    if (dead * 8 > 7 - (i >> 3)) { rr(ctx, x + 1, y + 1, c - 2, c - 2, c * .15); ctx.fillStyle = 'rgba(20,24,52,.62)'; ctx.fill(); }
  }
  if (ghost) drawShape(S.p[act.i], X + ghost.x * c, Y + ghost.y * c, c, .42);
  else if (kb && S.p[kb.i]) { ctx.save(); ctx.filter = 'grayscale(1)'; drawShape(S.p[kb.i], X + kb.x * c, Y + kb.y * c, c, .45); ctx.restore(); }
  if (kb && S.p[kb.i]) { const s = SHAPES[S.p[kb.i].s]; rr(ctx, X + kb.x * c, Y + kb.y * c, s.w * c, s.h * c, 6); ctx.strokeStyle = ghost ? '#51f58b' : '#ff5d7d'; ctx.lineWidth = 2; ctx.stroke(); }
  // лоток
  const kd = Math.min(1, (t - dealAt) / 240); if (kd < 1) live = true;
  S.p.forEach((p, i) => {
    const q = G.slots[i], on = kb && kb.i === i;
    rr(ctx, q.x + 3, q.y + 3, q.w - 6, q.h - 6, 12); ctx.fillStyle = on ? 'rgba(0,229,255,.12)' : 'rgba(255,255,255,.035)'; ctx.fill();
    if (on) { ctx.strokeStyle = 'rgba(0,229,255,.6)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    if (!p || (drag && drag.i === i) || (back && back.i === i)) return;
    const [x, y] = slotPos(i), e = 1 - Math.pow(1 - kd, 3);
    drawShape(p, x, y + (1 - e) * 18, G.pc, (anyFit(S.b, SHAPES[p.s]) ? 1 : .3) * e);
  });
  if (back) {
    const k = Math.min(1, (t - back.t) / 160), e = 1 - (1 - k) * (1 - k), [x, y] = slotPos(back.i);
    drawShape(S.p[back.i], back.x + (x - back.x) * e, back.y + (y - back.y) * e, c + (G.pc - c) * e, 1);
    if (k >= 1) back = null; live = true;
  }
  // взрыв
  fx = fx.filter(f => t - f.t < f.d);
  for (const f of fx) {
    live = true; const k = Math.max(0, (t - f.t) / f.d);
    if (f.cell !== undefined) { if (t >= f.t) block(ctx, f.col, f.g, X + (f.cell % N) * c, Y + (f.cell >> 3) * c, c, 1 + .12 * k - k * k, 1 - k * k); else block(ctx, f.col, f.g, X + (f.cell % N) * c, Y + (f.cell >> 3) * c, c); }
    else {
      const e = Math.min(1, k * 5), sz = f.size * (.6 + .4 * e); ctx.font = `${sz}px "Russo One",Rubik,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = k > .65 ? (1 - k) / .35 : 1; ctx.lineWidth = sz * .16; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(5,8,28,.9)';
      const w = ctx.measureText(f.text).width / 2 + 8, x = Math.max(w, Math.min(G.W - w, f.x)), y = f.y - 26 * k; ctx.strokeText(f.text, x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y); ctx.globalAlpha = 1;
    }
  }
  parts = parts.filter(p => t - p.t < p.d);
  for (const p of parts) { live = true; if (t < p.t) continue; const s = (t - p.t) / 1000, k = (t - p.t) / p.d; ctx.globalAlpha = 1 - k; ctx.fillStyle = p.c; const z = p.s * (1 - k * .5); ctx.fillRect(p.x + p.vx * s - z / 2, p.y + p.vy * s + 520 * s * s - z / 2, z, z); }
  ctx.globalAlpha = 1;
  if (drag && S.p[drag.i]) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 14 * dpr; ctx.shadowOffsetY = 6 * dpr; drawShape(S.p[drag.i], drag.px, drag.py, c, .96); ctx.restore(); }
  if (shown !== S.score) { shown += Math.ceil((S.score - shown) / 7); $('h-score').textContent = shown.toLocaleString('ru-RU'); live = true; }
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
