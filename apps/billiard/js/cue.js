'use strict';
// === КИЙ: наклейка в мелу, костяное кольцо, клёновое древко, соединение, турняк с «пиками», обмотка ===
const CUE_L = 1460, CUE_W0 = 6.3, CUE_W1 = 15.5, CUE_LIFT = 150;   // длина, полутолщина у наклейки и у торца, подъём торца, мм
function cueState() {
  const s = gameState.stroke;
  if (s) return { x: s.x0, y: s.y0, ang: s.ang, gap: s.gap, alpha: s.alpha, elev: s.elev, spin: s.spin };
  const b = gameState.selectedBall;
  if (!b || !b.active || gameState.ballsMoving || !(myAction() || (aiTurn() && aiShow)) || !aimPhase()) return null;
  return { x: b.x, y: b.y, ang: gameState.aimAngle, gap: R + 12 + gameState.aimPower * 300, alpha: 1, elev: gameState.elev, spin: gameState.spin };
}
// наклон кия для картинки: не меньше пары градусов (кий лежит на мостике руки)
const cueElevVis = cs => Math.max(cs.elev || 0, 2 * Math.PI / 180);
// смещение кия вбок к точке удара (боковой винт) — в мм
const cueSide = cs => (cs.spin ? cs.spin.x : 0) * 0.5 * R;
function cuePath(c, u0) {
  const wAt = u => CUE_W0 + (CUE_W1 - CUE_W0) * (u / CUE_L), L = CUE_L, w1 = CUE_W1;
  c.beginPath();
  c.moveTo(u0, -wAt(u0)); c.lineTo(L - 6, -w1); c.quadraticCurveTo(L, -w1, L, 0); c.quadraticCurveTo(L, w1, L - 6, w1);
  c.lineTo(u0, wAt(u0)); c.closePath();
}
let cueSpr = null, cueKey = '';
function cueSprite() {
  const k = scale * dpr, key = k.toFixed(5);
  if (cueSpr && cueKey === key) return cueSpr;
  const pad = 2, wpx = Math.ceil(CUE_L * k) + pad * 2, hpx = Math.ceil(2 * CUE_W1 * k) + pad * 2;
  const cv = document.createElement('canvas'); cv.width = wpx; cv.height = hpx;
  const c = cv.getContext('2d');
  c.translate(pad, hpx / 2); c.scale(k, k);
  const L = CUE_L, wAt = u => CUE_W0 + (CUE_W1 - CUE_W0) * (u / L), f = u => u / L;
  const g = c.createLinearGradient(0, 0, L, 0);
  g.addColorStop(0, '#4f7fb3'); g.addColorStop(f(8), '#4a6f9c');                 // наклейка в мелу
  g.addColorStop(f(8.5), '#f4efe3'); g.addColorStop(f(29), '#e8e1d0');           // костяное кольцо
  g.addColorStop(f(30), '#efdaa8'); g.addColorStop(f(520), '#e3c690'); g.addColorStop(f(735), '#d4b179');   // клён
  g.addColorStop(f(736), '#dfe3e8'); g.addColorStop(f(748), '#8d939b');          // металлическое соединение
  g.addColorStop(f(749), '#4d1d0b'); g.addColorStop(f(1060), '#3a1407');         // турняк (палисандр)
  g.addColorStop(f(1061), '#171515'); g.addColorStop(f(1300), '#1e1b1a');        // обмотка
  g.addColorStop(f(1301), '#d0a94e'); g.addColorStop(f(1308), '#b8902f');        // латунное кольцо
  g.addColorStop(f(1309), '#401809'); g.addColorStop(f(1450), '#2b1006');        // торец турняка
  g.addColorStop(f(1451), '#0f0f0f'); g.addColorStop(1, '#0f0f0f');              // резиновый бампер
  c.fillStyle = g; cuePath(c, 0); c.fill();
  c.save(); cuePath(c, 0); c.clip();
  // «пики» светлого клёна, остриями к соединению
  c.fillStyle = 'rgba(228,198,142,.92)';
  for (const sd of [-1, 1]) {
    c.beginPath(); c.moveTo(1060, sd * wAt(1060) * 1.02); c.lineTo(812, sd * wAt(812) * 0.08); c.lineTo(1060, sd * wAt(1060) * 0.2); c.closePath(); c.fill();
  }
  // волокна клёна на древке
  c.strokeStyle = 'rgba(150,100,40,.12)'; c.lineWidth = 0.7;
  for (let i = 0; i < 7; i++) { const y = (i / 6 - 0.5) * 1.4; c.beginPath(); c.moveTo(40, y * wAt(40)); c.lineTo(735, y * wAt(735)); c.stroke(); }
  // обмотка — мелкая насечка
  c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1.1;
  for (let u = 1064; u < 1298; u += 6) { const w = wAt(u); c.beginPath(); c.moveTo(u, -w); c.lineTo(u + 5, w); c.stroke(); }
  // цилиндр: свет сверху-слева, тень по краям — отдельный градиент на каждый участок (кий сужается)
  const N = 28;
  for (let i = 0; i < N; i++) {
    const u0 = L * i / N, u1 = L * (i + 1) / N, w = wAt((u0 + u1) / 2) + 0.3;
    const sh = c.createLinearGradient(0, -w, 0, w);
    sh.addColorStop(0, 'rgba(0,0,0,.5)'); sh.addColorStop(0.16, 'rgba(255,255,255,.10)'); sh.addColorStop(0.3, 'rgba(255,255,255,.34)');
    sh.addColorStop(0.46, 'rgba(255,255,255,.04)'); sh.addColorStop(0.78, 'rgba(0,0,0,.16)'); sh.addColorStop(1, 'rgba(0,0,0,.6)');
    c.fillStyle = sh; c.fillRect(u0, -w, u1 - u0 + 0.6, 2 * w);
  }
  c.restore();
  c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 0.8; cuePath(c, 0); c.stroke();
  cueSpr = { cv, pad, k, wpx, hpx }; cueKey = key;
  return cueSpr;
}
// Тень кия от каждой лампы: кончик у шара, торец приподнят — тень расходится к торцу
function drawCueShadow(cs) {
  const ux = Math.cos(cs.ang), uy = Math.sin(cs.ang), el = cueElevVis(cs), side = cueSide(cs), L = CUE_L * Math.cos(el);
  const lift = Math.max(CUE_LIFT, CUE_L * Math.sin(el));
  const tx = cs.x - ux * cs.gap - uy * side, ty = cs.y - uy * cs.gap + ux * side, bx = tx - ux * L, by = ty - uy * L;
  const proj = (x, y, h, L) => { const k = h / (LAMP_H - h); return [x + (x - L.x) * k, y + (y - L.y) * k, LAMP_H / (LAMP_H - h)]; };
  ctx.save();
  for (const L of LAMPS) {
    const T = proj(tx, ty, R, L), B = proj(bx, by, R + lift, L);
    let dx = B[0] - T[0], dy = B[1] - T[1]; const d = Math.sqrt(dx * dx + dy * dy) || 1; dx /= d; dy /= d;
    const px = -dy, py = dx, w0 = CUE_W0 * T[2] + 2, w1 = CUE_W1 * B[2] + 6;
    ctx.globalAlpha = 0.16 * cs.alpha * lampLight(L, (tx + bx) / 2, (ty + by) / 2); ctx.fillStyle = '#000';
    polyPath(ctx, [[T[0] + px * w0, T[1] + py * w0], [B[0] + px * w1, B[1] + py * w1], [B[0] - px * w1, B[1] - py * w1], [T[0] - px * w0, T[1] - py * w0]]);
    ctx.fill();
  }
  ctx.restore();
}
function drawCue(cs) {
  const spr = cueSprite();
  ctx.save();
  ctx.globalAlpha = cs.alpha;
  const ux = Math.cos(cs.ang), uy = Math.sin(cs.ang), side = cueSide(cs);
  ctx.translate(cs.x - ux * cs.gap - uy * side, cs.y - uy * cs.gap + ux * side);
  ctx.rotate(cs.ang + Math.PI);                        // ось +X — от шара к торцу
  ctx.scale(Math.cos(cueElevVis(cs)), 1);              // наклонённый кий сверху выглядит короче
  ctx.drawImage(spr.cv, -spr.pad / spr.k, -spr.hpx / 2 / spr.k, spr.wpx / spr.k, spr.hpx / spr.k);
  ctx.restore();
}

// Анимация удара кием: разгон к шару → касание (onHit) → проводка и исчезновение
function beginStroke(ball, ang, power, onHit, elev, spin) {
  gameState.stroke = { ball, ang, power, onHit, x0: ball.x, y0: ball.y, gap0: R + 12 + power * 300, gap: R + 12 + power * 300,
                       alpha: 1, t: 0, hit: false, elev: elev || 0, spin: spin ? { x: spin.x, y: spin.y } : { x: 0, y: 0 } };
}
function updateStroke(dt) {
  const s = gameState.stroke; if (!s) return;
  s.t += dt;
  if (!s.hit) {
    const T = 0.075 + 0.07 * (1 - s.power);
    const k = Math.min(1, s.t / T);
    s.gap = s.gap0 + (R + 0.5 - s.gap0) * k * k;
    if (k >= 1) { s.hit = true; s.t = 0; const cb = s.onHit; s.onHit = null; if (cb) cb(); }
  } else {
    const k = Math.min(1, s.t / 0.32);
    s.gap = R + 0.5 - (25 + 45 * s.power) * Math.sin(k * Math.PI / 2);
    s.alpha = 1 - k * k;
    if (k >= 1) gameState.stroke = null;
  }
}

// === ЛУПА: увеличенная точка соударения, пока прицел доводят ===
// Шар на телефоне — 12–13 px, толщину резки на глаз не разобрать. Пока прицел поворачивают (протяжкой по столу,
// линейкой, клавишами, колесом), в углу стола виден тот же участок стола крупнее в 3 раза: прицельный шар,
// «призрачный» биток в момент касания и линии прицела. Через полторы секунды после последнего движения лупа гаснет.
const LOUPE_MS = 1500, LOUPE_ZOOM = 3;
let loupeT = -1e9, loupeCv = null, loupeSpot = null, loupeOn = false;
function aimTouched() { loupeT = performance.now(); }
function tablePx(x, y) {                                   // точка стола (мм) → пиксель холста (как tableTransform)
  const k = scale * dpr, X = (x + RAIL_W) * k, Y = (y + RAIL_W) * k;
  return vertical ? [Y, FULL_W * k - X] : [X, Y];
}
function loupeTarget() {
  if (!aimLoupe || performance.now() - loupeT > LOUPE_MS) return null;
  if (gameState.ballsMoving || gameState.stroke || !gameState.selectedBall || !myAction() || !aimPhase()) return null;
  const pv = aimPreview(); if (!pv || !pv.reaches) return null;
  const h = pv.hit;
  if (h.type === 'ball') return { x: (h.x + h.ball.x) / 2, y: (h.y + h.ball.y) / 2 };
  if (h.type === 'cushion') return { x: h.x, y: h.y };
  return null;                                             // биток идёт прямо в лузу или не докатывается — увеличивать нечего
}
// место лупы: угол стола, дальний от точки соударения, пальца и битка; пока лупа видна — место не меняется
function loupePlace(D, hx, hy) {
  const W = canvas.width, H = canvas.height, m = D / 2 + 10 * dpr;
  // разовая подсказка по управлению лежит поверх стола — под неё лупа не встаёт
  const tipEl = document.getElementById('aim-tip');
  let tr = null;
  if (tipEl && !tipEl.hidden) {
    const a = tipEl.getBoundingClientRect(), b = canvas.getBoundingClientRect();
    tr = [(a.left - b.left) * dpr, (a.top - b.top) * dpr, (a.right - b.left) * dpr, (a.bottom - b.top) * dpr];
  }
  const far = (cx, cy) => {
    let d = Math.hypot(cx - hx, cy - hy);
    if (aimPtr) d = Math.min(d, Math.hypot(cx - aimPtr[0] * dpr, cy - aimPtr[1] * dpr) * 1.3);
    const cb = gameState.selectedBall, c = tablePx(cb.x, cb.y);
    d = Math.min(d, Math.hypot(cx - c[0], cy - c[1]) * 1.6 + D);
    if (cy < H / 2 && !chip.hidden) d *= 0.5;              // сверху по центру — подсказка с кнопкой
    if (tr && cx + D / 2 > tr[0] && cx - D / 2 < tr[2] && cy + D / 2 > tr[1] && cy - D / 2 < tr[3]) d *= 0.3;
    return d;
  };
  if (loupeSpot && loupeOn && far(loupeSpot[0], loupeSpot[1]) > D * 1.15) return loupeSpot;
  let best = null, bd = -1;
  for (const c of [[m, m], [W - m, m], [m, H - m], [W - m, H - m]]) { const d = far(c[0], c[1]); if (d > bd) { bd = d; best = c; } }
  return (loupeSpot = best);
}
function loupeCapture() {                                  // снимок участка стола с шарами — до линий прицела
  const t = loupeTarget();
  if (!t) { loupeOn = false; return null; }
  const D = Math.round(Math.max(92, Math.min(132, Math.min(canvas.width, canvas.height) / dpr * 0.3)) * dpr), S = D / LOUPE_ZOOM;
  const [hx, hy] = tablePx(t.x, t.y);
  if (!loupeCv) loupeCv = document.createElement('canvas');
  if (loupeCv.width !== D) { loupeCv.width = D; loupeCv.height = D; }
  const lc = loupeCv.getContext('2d');
  lc.setTransform(1, 0, 0, 1, 0, 0); lc.fillStyle = '#0b0d14'; lc.fillRect(0, 0, D, D);
  lc.imageSmoothingEnabled = true; lc.imageSmoothingQuality = 'high';
  lc.drawImage(canvas, hx - S / 2, hy - S / 2, S, S, 0, 0, D, D);
  return { D, hx, hy };
}
function loupeDraw(L) {
  const [cx, cy] = loupePlace(L.D, L.hx, L.hy), r = L.D / 2;
  const fade = Math.max(0, Math.min(1, (LOUPE_MS - (performance.now() - loupeT)) / 260));
  loupeOn = true;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = fade;
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 14 * dpr;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fillStyle = '#0b0d14'; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.clip();
  ctx.drawImage(loupeCv, cx - r, cy - r);
  // линии прицела — заново, в увеличенных координатах стола (толщина линий — как на столе, шары — крупнее)
  const k = scale * dpr;
  ctx.translate(cx, cy); ctx.scale(LOUPE_ZOOM, LOUPE_ZOOM); ctx.translate(-L.hx, -L.hy);
  if (vertical) ctx.transform(0, -k, k, 0, 0, FULL_W * k); else ctx.transform(k, 0, 0, k, 0, 0);
  ctx.translate(RAIL_W, RAIL_W);
  spriteZoom = LOUPE_ZOOM;                                 // шары — заново, спрайтами нужного размера (на снимке они размыты)
  try { drawBalls(); } finally { spriteZoom = 1; }
  const s0 = scale; scale = s0 * LOUPE_ZOOM;               // перья меряют толщину линий в долях scale
  try { drawAimWith(pen2d); } finally { scale = s0; }
  ctx.restore();
  ctx.lineWidth = 2 * dpr; ctx.strokeStyle = `rgba(${LOOK.sel},.9)`;
  ctx.beginPath(); ctx.arc(cx, cy, r - dpr, 0, 2 * Math.PI); ctx.stroke();
  ctx.restore();
}
function render() {
  ensureTableLayer(); makeFxSprites();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!LOOK.corner) ctx.clearRect(0, 0, canvas.width, canvas.height);   // углы прозрачные: сквозь них виден ковёр
  ctx.drawImage(tableLayer, 0, 0);
  tableTransform(ctx);
  drawFalling();
  drawZoneWith(pen2d);
  drawShadows();
  const cs = cueState();
  if (cs) drawCueShadow(cs);
  drawBalls();
  drawSelection();
  const loupe = loupeCapture();
  tableTransform(ctx);
  drawRulesWith(pen2d);
  drawAim();
  if (cs) drawCue(cs);
  if (loupe) loupeDraw(loupe);
}
