'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ОРИГИНАЛЬНАЯ ГРАФИКА — деревянная доска с пазами, планки-стены, точёные пешки.
 * Доска, планки и пешки рисуются один раз на размер поля (WOOD), в кадре — только drawImage.
 * По сети у второго игрока холст повёрнут на 180° (CSS): пешки, тени и фаски рисуются с поправкой flip.
 * ═════════════════════════════════════════════════════════════ */
const PAINT = [
  { c: '#b8352b', lo: '#6d1711', hi: '#ef8a7c' },     // красный лак
  { c: '#28589c', lo: '#112f5e', hi: '#86b0ea' }      // синий лак
];
let WOOD = null;
function sprite(w, h, draw) {
  const c = document.createElement('canvas'), d = G.dpr;
  c.width = Math.ceil(w * d); c.height = Math.ceil(h * d);
  const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); draw(x);
  return { c, w: c.width / d, h: c.height / d };
}
const rbox = (x, a, b, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(a, b, w, h, r); else x.rect(a, b, w, h); };
function grain(x, a, b, w, h, seed, k) {
  let q = seed * 7919 % 997;
  const rnd = () => (q = (q * 137 + 59) % 997) / 997;
  for (let i = 0; i < 7; i++) {
    const y = b + h * (i + rnd()) / 7, s = (rnd() - .5) * h * .16;
    x.strokeStyle = `rgba(92,46,10,${(k * (.4 + rnd())).toFixed(3)})`; x.lineWidth = .5 + rnd() * .9;
    x.beginPath(); x.moveTo(a, y); x.bezierCurveTo(a + w * .3, y + s, a + w * .7, y - s, a + w, y + s * .4); x.stroke();
  }
}
function drawBoard(x, sy) {
  const { w, h, pad, cs, P } = G, TONES = ['#dcae6d', '#d5a461', '#e2b778', '#d09d59', '#d9a966'];
  x.fillStyle = '#4a240f'; x.fillRect(0, 0, w, h);                         // дно пазов
  grain(x, 0, 0, w, h, 3, .5);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const a = pad + c * P, b = pad + r * P, id = r * COLS + c, R = cs * .08;
    x.fillStyle = 'rgba(20,8,0,.55)'; rbox(x, a, b + sy * cs * .05, cs, cs, R); x.fill();
    x.save(); rbox(x, a, b, cs, cs, R); x.clip();
    x.fillStyle = TONES[(id * 7 + r * 3) % 5]; x.fillRect(a, b, cs, cs);
    grain(x, a, b, cs, cs, id + 11, .16);
    // цель: крашеный ряд; в гонке — шахматный финиш и линия старта
    if (GM === 'edge' && (r === 0 || r === AR)) { x.fillStyle = r ? 'rgba(30,86,172,.76)' : 'rgba(188,44,34,.68)'; x.fillRect(a, b, cs, cs); }
    if (GM === 'race' && r === 0) { const q = cs / 4; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? 'rgba(34,24,16,.88)' : 'rgba(252,244,226,.9)'; x.fillRect(a + j * q, b + i * q, q + .5, q + .5); } }
    if (GM === 'race' && r === AR) { x.fillStyle = 'rgba(62,118,60,.5)'; x.fillRect(a, b, cs, cs); }
    if (GM === 'center' && id === CENTER) {                                  // латунная звезда
      const X = a + cs / 2, Y = b + cs / 2;
      x.fillStyle = '#7a4a1e'; x.fillRect(a, b, cs, cs);
      const g = x.createLinearGradient(a, b, a + cs, b + cs); g.addColorStop(0, '#fff0b0'); g.addColorStop(.5, '#e2ad34'); g.addColorStop(1, '#9a6a12');
      x.fillStyle = g; x.beginPath();
      for (let i = 0; i < 16; i++) { const t = i * Math.PI / 8 - Math.PI / 2, d = cs * (i % 2 ? .17 : i % 4 ? .32 : .46); x[i ? 'lineTo' : 'moveTo'](X + Math.cos(t) * d, Y + Math.sin(t) * d); }
      x.closePath(); x.fill();
    }
    // фаска: свет сверху, тень снизу
    const g = x.createLinearGradient(0, sy > 0 ? b : b + cs, 0, sy > 0 ? b + cs : b);
    g.addColorStop(0, 'rgba(255,240,205,.5)'); g.addColorStop(.09, 'rgba(255,240,205,.08)'); g.addColorStop(.88, 'rgba(70,30,0,0)'); g.addColorStop(1, 'rgba(70,30,0,.3)');
    x.fillStyle = g; x.fillRect(a, b, cs, cs);
    x.restore();
  }
}
const PM = 4;                                                              // запас спрайта планки под тень
function drawPlank(x, o, p, sy) {
  const t = G.gp * .92, len = 2 * G.cs + G.gp, w = o === 'h' ? len : t, h = o === 'h' ? t : len, r = Math.min(2.5, t * .3);
  x.fillStyle = 'rgba(16,6,0,.5)'; rbox(x, PM + 1, PM + sy * 2.4, w, h, r); x.fill();
  const g = o === 'h' ? x.createLinearGradient(0, sy > 0 ? PM : PM + h, 0, sy > 0 ? PM + h : PM) : x.createLinearGradient(sy > 0 ? PM : PM + w, 0, sy > 0 ? PM + w : PM, 0);
  g.addColorStop(0, '#fff0ca'); g.addColorStop(.3, '#f3d9a4'); g.addColorStop(1, '#c79a5a');
  x.fillStyle = p < 0 ? '#a39b90' : g; rbox(x, PM, PM, w, h, r); x.fill();
  if (p >= 0) {                                                              // цветная полоса — чья стена
    const s = Math.max(2, t * .4); x.fillStyle = PAINT[p].c;
    if (o === 'h') x.fillRect(PM + t * .5, PM + (t - s) / 2, w - t, s); else x.fillRect(PM + (t - s) / 2, PM + t * .5, s, h - t);
  }
  x.strokeStyle = 'rgba(74,38,10,.85)'; x.lineWidth = .9; rbox(x, PM, PM, w, h, r); x.stroke();
}
// Пешка сбоку-сверху: подставка, ножка с пояском, шар
function drawPawn(x, p) {
  const u = G.cs, X = u * .5, Y = u * .5, C = PAINT[p];
  x.fillStyle = 'rgba(30,12,0,.36)'; x.beginPath(); x.ellipse(X + u * .07, Y + u * .33, u * .3, u * .1, 0, 0, 7); x.fill();
  const g = x.createLinearGradient(X - u * .28, 0, X + u * .28, 0);
  g.addColorStop(0, C.lo); g.addColorStop(.3, C.hi); g.addColorStop(.5, C.c); g.addColorStop(1, C.lo);
  x.fillStyle = g; x.strokeStyle = 'rgba(20,6,0,.6)'; x.lineWidth = Math.max(.7, u * .018);
  x.beginPath(); x.moveTo(X - u * .27, Y + u * .24);
  x.ellipse(X, Y + u * .3, u * .27, u * .1, 0, Math.PI, 0, true);
  x.lineTo(X + u * .27, Y + u * .24);
  x.bezierCurveTo(X + u * .24, Y + u * .12, X + u * .1, Y + u * .14, X + u * .085, Y - u * .1);
  x.lineTo(X - u * .085, Y - u * .1);
  x.bezierCurveTo(X - u * .1, Y + u * .14, X - u * .24, Y + u * .12, X - u * .27, Y + u * .24);
  x.closePath(); x.fill(); x.stroke();
  x.beginPath(); x.ellipse(X, Y - u * .09, u * .145, u * .05, 0, 0, 7); x.fill(); x.stroke();
  const s = x.createRadialGradient(X - u * .06, Y - u * .3, u * .01, X, Y - u * .24, u * .19);
  s.addColorStop(0, '#fff'); s.addColorStop(.22, C.hi); s.addColorStop(.6, C.c); s.addColorStop(1, C.lo);
  x.fillStyle = s; x.beginPath(); x.arc(X, Y - u * .245, u * .175, 0, 7); x.fill(); x.stroke();
}
function wood(flip) {
  const key = [G.w, G.h, G.dpr, GM, flip].join();
  if (WOOD && WOOD.key === key) return WOOD;
  const sy = flip ? -1 : 1, t = G.gp + 2 * PM + 2, l = 2 * G.cs + G.gp + 2 * PM + 2, two = f => [f(0), f(1), f(-1)];
  WOOD = { key, board: sprite(G.w, G.h, x => drawBoard(x, sy)),
    h: two(p => sprite(l, t, x => drawPlank(x, 'h', p, sy))), v: two(p => sprite(t, l, x => drawPlank(x, 'v', p, sy))),
    pawn: [0, 1].map(p => sprite(G.cs, G.cs, x => { const m = G.cs * .5; x.translate(m, m); x.scale(1.22, 1.22); x.translate(-m, -m - G.cs * .02); drawPawn(x, p); })) };
  return WOOD;
}
// p: 0 / 1 — чья стена, 2 — серая (сюда нельзя)
function plank(W, o, r, c, p, scale, alpha) {
  const q = wallRect(o, r, c), s = W[o][p];
  ctx.globalAlpha = alpha;
  if (scale === 1) ctx.drawImage(s.c, q.x - PM, q.y - PM, s.w, s.h);
  else if (o === 'h') ctx.drawImage(s.c, q.x + q.w / 2 - s.w * scale / 2, q.y - PM, s.w * scale, s.h);
  else ctx.drawImage(s.c, q.x - PM, q.y + q.h / 2 - s.h * scale / 2, s.w, s.h * scale);
  ctx.globalAlpha = 1;
}
function plankGhost(W, g, now) {
  const q = wallRect(g.o, g.r, g.c);
  if (wallCheck(g.o, g.r, g.c).ok) {
    plank(W, g.o, g.r, g.c, S.turn, 1, g !== pend ? .72 : .8 + .2 * Math.sin(now / 150));
    if (g !== pend) return;
    const e = Math.max(2, G.gp * .3);
    ctx.save(); ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -now / 60; ctx.strokeStyle = PAINT[S.turn].lo;
    rr(q.x - e, q.y - e, q.w + 2 * e, q.h + 2 * e, 3); ctx.stroke(); ctx.restore();
    return;
  }
  plank(W, g.o, g.r, g.c, 2, 1, .7);
  const x = q.x + q.w / 2, y = q.y + q.h / 2, s = Math.max(4, G.gp * .8);
  ctx.save(); ctx.lineCap = 'round';
  for (const [col, w] of [['#fff', .62], ['#c4201a', .34]]) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.8, G.gp * w);
    ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
  }
  ctx.restore();
}
function frameOriginal(now, act, ease) {
  const { pad, cs, P } = G, flip = boardFlipped(), W = wood(flip);
  ctx.clearRect(0, 0, G.w, G.h);
  ctx.drawImage(W.board.c, 0, 0, W.board.w, W.board.h);
  const mt = act && !armed ? (press || (hover && hover.t === 'm' ? hover : null)) : null;
  if (mt) {
    ctx.save(); ctx.fillStyle = PAINT[S.turn].c; ctx.globalAlpha = .3; rr(pad + mt.c * P, pad + mt.r * P, cs, cs, cs * .08); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = PAINT[S.turn].c; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  if (act && !armed) for (const [r, c] of legalMoves(S, S.turn)) {          // куда можно пойти — крашеная метка
    ctx.beginPath(); ctx.arc(pad + c * P + cs / 2, pad + r * P + cs / 2, cs * .13, 0, 7);
    ctx.fillStyle = PAINT[S.turn].c; ctx.fill(); ctx.strokeStyle = 'rgba(255,244,220,.9)'; ctx.lineWidth = Math.max(1.2, cs * .045); ctx.stroke();
  }
  for (let r = 0; r < AR; r++) for (let c = 0; c < AC; c++) for (const o of ['h', 'v']) {
    const own = (o === 'h' ? S.h : S.v)[r * AC + c];
    if (!own) continue;
    let sc = 1;
    if (lastWall && lastWall.o === o && lastWall.r === r && lastWall.c === c) { const k = Math.min(1, (now - lastWall.t) / 180); sc = .35 + .65 * (1 - Math.pow(1 - k, 3)); }
    plank(W, o, r, c, own - 1, sc, 1);
  }
  if (ghost) plankGhost(W, ghost, now);
  for (const p of [0, 1]) {
    const d = disp[p]; movePawn(p, ease);
    const x = pad + d.x * P + cs / 2, y = pad + d.y * P + cs / 2, on = !gameOver && S.turn === p;
    if (on) { ctx.strokeStyle = 'rgba(255,246,214,.95)'; ctx.lineWidth = Math.max(1.8, cs * .06); rr(x - cs * .44, y - cs * .44, cs * .88, cs * .88, cs * .1); ctx.stroke(); }
    const hop = gameOver && winner === p ? Math.abs(Math.sin(now / 200)) * cs * .12 : 0;
    ctx.save(); ctx.translate(x, y); if (flip) ctx.rotate(Math.PI);
    ctx.drawImage(W.pawn[p].c, -cs / 2, -cs / 2 - hop, W.pawn[p].w, W.pawn[p].h); ctx.restore();
  }
}
