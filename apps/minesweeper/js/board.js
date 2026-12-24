'use strict';
/* ═══ Поле: размер, масштаб, отрисовка ═══ */
const cv = $('#cv');
let ctx = cv.getContext('2d'), dpr = 1, dirty = true;
// view: cs — клетка; ox, oy — сдвиг поля внутри холста; cw, ch — холст; aw, ah — доступная область (холст по центру неё).
// Холст по размеру поля, но не больше области: увеличенное поле прокручивается внутри.
const view = { cs: 28, fit: 28, max: 44, ox: 0, oy: 0, cw: 0, ch: 0, aw: 0, ah: 0, zoomable: false };
let layoutRaf = 0;
const queueLayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(() => layout(false)); };
const cx0 = () => (view.aw - view.cw) / 2, cy0 = () => (view.ah - view.ch) / 2;     // холст в координатах области
function resizeCanvas() {
  const cw = Math.max(1, Math.floor(Math.min(view.aw, G.w * view.cs))), ch = Math.max(1, Math.floor(Math.min(view.ah, G.h * view.cs)));
  dpr = Math.min(2.5, window.devicePixelRatio || 1);
  if (cw !== view.cw || ch !== view.ch || cv.width !== Math.round(cw * dpr)) {
    view.cw = cw; view.ch = ch;
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  }
}
function layout(reset) {
  if (screen !== 'game') return;
  const a = areaSize(); if (!a) return;
  // сдвиг поля относительно области — сохранить при изменении размеров
  const vox = view.ox + cx0(), voy = view.oy + cy0(), wasFit = view.cs <= view.fit + 0.01;
  let aw = Math.floor(a.w), ah = Math.floor(a.h);
  const comfy = coarse() ? 30 : 20;
  let fit = clamp(Math.floor(Math.min(aw / G.w, ah / G.h)), 6, 48);
  view.zoomable = fit < comfy;
  view.zoomSide = false;
  const barZoom = isOrig() && !lowScreen();              // в оригинальной графике кнопки масштаба — в полосе под полем
  if (barZoom) { arrange(); placeZoomBar(); }
  if (view.zoomable && !barZoom) {
    // кнопкам масштаба — своё место, чтобы не закрывали клетки: снизу или справа (где поле теряет меньше)
    const fitBelow = Math.floor(Math.min(aw / G.w, (ah - 48) / G.h)), fitSide = Math.floor(Math.min((aw - 54) / G.w, ah / G.h));
    if (fitSide > fitBelow) { aw -= 54; view.zoomSide = true; } else ah -= 48;
    fit = clamp(Math.floor(Math.min(aw / G.w, ah / G.h)), 6, 48);
  }
  const area = $('#board-area');
  area.style.paddingBottom = view.zoomable && !view.zoomSide && !barZoom ? '48px' : '0';
  area.style.paddingRight = view.zoomSide ? '54px' : '0';
  view.aw = aw; view.ah = ah;
  view.fit = fit; view.max = Math.max(fit, coarse() ? 46 : 40);
  // телефон: если всё поле видно только мелко — начать с удобных клеток (кнопка ⤢ покажет поле целиком)
  if (reset) view.cs = coarse() && fit < 22 ? 30 : fit; else if (!view.zoomable || wasFit) view.cs = fit;
  view.cs = clamp(view.cs, view.fit, view.max);
  resizeCanvas();
  view.ox = vox - cx0(); view.oy = voy - cy0();
  if (reset) { view.ox = (view.cw - G.w * view.cs) / 2; view.oy = (view.ch - G.h * view.cs) / 2; }
  clampView();
  placeZoomBar();
  cv.classList.toggle('pan', view.zoomable && view.cs > view.fit);
  dirty = true;
}
// кнопки масштаба — под правым нижним углом рамки поля, а если места нет — в углу области
function placeZoomBar() {
  const z = $('#zoom');
  z.hidden = !view.zoomable;
  if (!view.zoomable) return;
  if (z.parentNode.id === 'ms-bar') return;
  const k = chromeBox();
  z.classList.toggle('side', !!view.zoomSide);
  const left = cx0() + view.cw + k.l + k.r, bottom = cy0() + view.ch + k.t + k.b;        // правый и нижний край рамки поля
  z.style.right = 'auto'; z.style.bottom = 'auto';
  if (view.zoomSide) { z.style.left = (left + 8) + 'px'; z.style.top = Math.max(0, bottom - 126) + 'px'; }
  else { z.style.left = Math.max(0, left - 126) + 'px'; z.style.top = (bottom + 6) + 'px'; }
}
window.addEventListener('resize', queueLayout);
if (window.ResizeObserver) new ResizeObserver(queueLayout).observe($('#board-area'));
function clampView() {
  const bw = G.w * view.cs, bh = G.h * view.cs;
  view.ox = bw <= view.cw ? (view.cw - bw) / 2 : clamp(view.ox, view.cw - bw, 0);
  view.oy = bh <= view.ch ? (view.ch - bh) / 2 : clamp(view.oy, view.ch - bh, 0);
}
// точка экрана → координаты области (стабильны при изменении размера холста)
function areaPt(clientX, clientY) { const r = $('#board-area').getBoundingClientRect(); const k = chromeBox(); return [clientX - r.left - k.l, clientY - r.top - k.t]; }
// масштаб с опорной точкой (ax, ay) в координатах области: точка поля под ней остаётся на месте
function setZoom(cs, ax, ay) {
  if (!view.zoomable) return;
  cs = clamp(cs, view.fit, view.max);
  if (ax === undefined) { ax = view.aw / 2; ay = view.ah / 2; }
  const vox = view.ox + cx0(), voy = view.oy + cy0();
  const bx = (ax - vox) / view.cs, by = (ay - voy) / view.cs;
  view.cs = cs;
  resizeCanvas();
  view.ox = ax - bx * cs - cx0(); view.oy = ay - by * cs - cy0();
  clampView(); placeZoomBar();
  cv.classList.toggle('pan', view.cs > view.fit);
  dirty = true;
}
function centerOn(i) {
  if (!view.zoomable) return;
  const x = (i % G.w + 0.5) * view.cs, y = (Math.floor(i / G.w) + 0.5) * view.cs;
  view.ox = view.cw / 2 - x; view.oy = view.ch / 2 - y; clampView(); dirty = true;
}
function ensureVisible(cells) {
  if (!view.zoomable || !cells.length) return;
  const vis = c => { const x = view.ox + (c % G.w) * view.cs, y = view.oy + Math.floor(c / G.w) * view.cs; return x >= -0.5 && y >= -0.5 && x + view.cs <= view.cw + 0.5 && y + view.cs <= view.ch + 0.5; };
  if (!cells.every(vis)) centerOn(cells[0]);
}
$('#z-in').addEventListener('click', () => setZoom(view.cs * 1.25));
$('#z-out').addEventListener('click', () => setZoom(view.cs / 1.25));
$('#z-fit').addEventListener('click', () => setZoom(view.fit));

const NUM_COLORS = ['', '#00e5ff', '#51f58b', '#ff5d7d', '#c77dff', '#ff9f43', '#5b8cff', '#ffd60a', '#eef2ff'];
function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function drawClosed(c, x, y, s, r, hot) {
  const g = c.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, hot ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.13)');
  g.addColorStop(1, hot ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.045)');
  c.fillStyle = g; rr(c, x, y, s, s, r); c.fill();
  if (s > 9) { c.fillStyle = 'rgba(255,255,255,.07)'; rr(c, x + s * .1, y + s * .08, s * .8, s * .3, r * .7); c.fill(); }
  c.strokeStyle = hot ? THEME.accent : 'rgba(255,255,255,.12)'; c.lineWidth = 1;
  rr(c, x + .5, y + .5, s - 1, s - 1, r); c.stroke();
}
function drawOpen(c, x, y, s, r, boom) {
  c.fillStyle = boom ? 'rgba(255,93,125,.38)' : 'rgba(255,255,255,.035)';
  rr(c, x, y, s, s, r); c.fill();
  c.strokeStyle = boom ? '#ff5d7d' : 'rgba(255,255,255,.06)'; c.lineWidth = 1;
  rr(c, x + .5, y + .5, s - 1, s - 1, r); c.stroke();
}
function drawNumber(c, x, y, s, n) {
  const col = NUM_COLORS[n] || '#eef2ff';
  c.save(); c.fillStyle = col; c.shadowColor = col; c.shadowBlur = Math.min(10, s * .3);
  c.font = `${Math.round(s * .62)}px 'Russo One', 'Rubik', sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(n, x + s / 2, y + s / 2 + s * .04); c.restore();
}
function drawMine(c, x, y, s) {
  const cx = x + s / 2, cy = y + s / 2, R = s * .2;
  c.save(); c.strokeStyle = '#ff5d7d'; c.lineWidth = Math.max(1.2, s * .07); c.lineCap = 'round';
  c.shadowColor = '#ff5d7d'; c.shadowBlur = Math.min(12, s * .35);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * .6, cy + Math.sin(a) * R * .6); c.lineTo(cx + Math.cos(a) * R * 1.55, cy + Math.sin(a) * R * 1.55); c.stroke(); }
  const g = c.createRadialGradient(cx - R * .35, cy - R * .35, R * .1, cx, cy, R);
  g.addColorStop(0, '#ffc2cf'); g.addColorStop(.45, '#ff5d7d'); g.addColorStop(1, '#a0183a');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
  c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(cx - R * .35, cy - R * .35, R * .22, 0, Math.PI * 2); c.fill();
  c.restore();
}
function drawFlag(c, x, y, s, wrong) {
  const col = THEME.accent2, lw = Math.max(1.2, s * .07), px = x + s * .36, top = y + s * .2, bot = y + s * .8;
  c.save(); if (wrong) c.globalAlpha = .45;
  c.strokeStyle = '#eef2ff'; c.lineWidth = lw; c.lineCap = 'round';
  c.beginPath(); c.moveTo(px, top); c.lineTo(px, bot); c.stroke();
  c.beginPath(); c.moveTo(x + s * .24, bot); c.lineTo(x + s * .62, bot); c.stroke();
  c.fillStyle = col; c.shadowColor = col; c.shadowBlur = Math.min(12, s * .35);
  c.beginPath(); c.moveTo(px + lw / 2, top); c.lineTo(x + s * .8, y + s * .36); c.lineTo(px + lw / 2, y + s * .52); c.closePath(); c.fill();
  c.restore();
  if (wrong) { const m = s * .22; c.save(); c.strokeStyle = '#ffd60a'; c.lineWidth = Math.max(2, s * .09); c.lineCap = 'round'; c.shadowColor = '#ffd60a'; c.shadowBlur = 6; c.beginPath(); c.moveTo(x + m, y + m); c.lineTo(x + s - m, y + s - m); c.moveTo(x + s - m, y + m); c.lineTo(x + m, y + s - m); c.stroke(); c.restore(); }
}
function drawQ(c, x, y, s) {
  c.save(); c.fillStyle = '#ffd60a'; c.shadowColor = '#ffd60a'; c.shadowBlur = Math.min(8, s * .25);
  c.font = `${Math.round(s * .6)}px 'Russo One', 'Rubik', sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('?', x + s / 2, y + s / 2 + s * .04); c.restore();
}
function drawStar(c, x, y, s, t) {
  const cx = x + s / 2, cy = y + s / 2, R = s * .31;
  c.save(); c.fillStyle = '#51f58b'; c.shadowColor = '#51f58b'; c.shadowBlur = Math.min(14, s * .45);
  c.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, rr2 = k % 2 ? R * .42 : R; c.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); } c.closePath(); c.fill(); c.restore();
}
function ring(c, x, y, s, r, col, lw) { c.save(); c.strokeStyle = col; c.lineWidth = lw; c.shadowColor = col; c.shadowBlur = 10; rr(c, x + lw / 2, y + lw / 2, s - lw, s - lw, r); c.stroke(); c.restore(); }

let pressCells = null;      // клетки, нарисованные «нажатыми» (нажатие и соседи числа)
let revealAt = 0;           // время последнего открытия клеток
let hover = -1;
function render(t, dt) {
  if (isOrig()) { renderOriginal(ctx); return; }
  const c = ctx, W = view.cw, H = view.ch, cs = view.cs;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(4,6,22,.55)'; rr(c, 0, 0, W, H, 8); c.fill();
  if (!G.open) return;
  const gap = Math.max(.5, Math.round(cs * .06)), s = cs - gap * 2, r = Math.max(1.5, s * .18);
  const c0 = clamp(Math.floor(-view.ox / cs), 0, G.w), c1 = clamp(Math.ceil((W - view.ox) / cs), 0, G.w);
  const r0 = clamp(Math.floor(-view.oy / cs), 0, G.h), r1 = clamp(Math.ceil((H - view.oy) / cs), 0, G.h);
  const lost = G.state === 'over', B = G.B, tt = now();
  const pressed = pressCells ? new Set(pressCells) : null;
  for (let y = r0; y < r1; y++) for (let x = c0; x < c1; x++) {
    const i = y * G.w + x, px = view.ox + x * cs + gap, py = view.oy + y * cs + gap;
    if (G.open[i] || (lost && B && B.mine[i] && G.mark[i] !== 1)) {
      drawOpen(c, px, py, s, r, i === G.boom);
      if (B.mine[i]) drawMine(c, px, py, s);
      else if (B.num[i] > 0) drawNumber(c, px, py, s, B.num[i]);
      const age = tt - G.revT[i];
      if (G.open[i] && age < REVEAL_MS) { c.globalAlpha = 1 - age / REVEAL_MS; drawClosed(c, px, py, s, r, false); c.globalAlpha = 1; }
    } else {
      const isP = pressed && pressed.has(i) && G.mark[i] !== 1;
      if (isP) drawOpen(c, px, py, s, r, false);
      else drawClosed(c, px, py, s, r, playable() && hover === i);
      if (G.mark[i] === 1) drawFlag(c, px, py, s, lost && B && !B.mine[i]);
      else if (G.mark[i] === 2) drawQ(c, px, py, s);
      else if (i === G.startCell && G.state === 'idle') drawStar(c, px, py, s, t);
    }
  }
  // подсказка: числа-основания — голубые рамки, вывод — зелёные (безопасно) / красные (мина) / жёлтые (неверный флаг)
  if (G.hint) {
    const lw = Math.max(1.5, cs * .08);
    (G.hint.src || []).forEach((i, k) => ring(c, view.ox + (i % G.w) * cs, view.oy + Math.floor(i / G.w) * cs, cs, r, k ? '#c77dff' : THEME.accent, lw));
    const col = G.hint.kind === 'mine' ? '#ff5d7d' : G.hint.kind === 'wrongflag' ? '#ffd60a' : '#51f58b';
    for (const i of G.hint.cells) ring(c, view.ox + (i % G.w) * cs, view.oy + Math.floor(i / G.w) * cs, cs, r, col, lw * 1.3);
  }
  // курсор клавиатуры
  if (G.kbd && G.cursor >= 0 && playable()) ring(c, view.ox + (G.cursor % G.w) * cs, view.oy + Math.floor(G.cursor / G.w) * cs, cs, r, '#ffd60a', Math.max(1.5, cs * .08));
  if (G.flashT > 0) { c.fillStyle = `rgba(255,93,125,${G.flashT * .35})`; c.fillRect(0, 0, W, H); G.flashT = Math.max(0, G.flashT - .03 * dt / 16.7); }
  for (let k = G.particles.length - 1; k >= 0; k--) {
    const p = G.particles[k], f = dt / 16.7;
    p.x += p.vx * f; p.y += p.vy * f; p.life -= .02 * f;
    if (p.life <= 0) { G.particles.splice(k, 1); continue; }
    c.globalAlpha = p.life; c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.s, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
}
