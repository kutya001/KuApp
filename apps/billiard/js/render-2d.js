'use strict';
// === РИСОВАНИЕ ДИНАМИКИ ===
// Освещённость от лампы в точке стола (cos/r², 1 — прямо под лампой)
function lampLight(L, x, y) {
  const dx = x - L.x, dy = y - L.y, h2 = LAMP_H * LAMP_H, q = h2 / (dx * dx + dy * dy + h2);
  return q * Math.sqrt(q);
}
function drawShadows() {
  for (const b of balls) {
    if (!b.active) continue;
    ctx.globalAlpha = 0.6;                               // контактная тень под шаром
    ctx.drawImage(shSprite, b.x - R * 1.05, b.y - R * 1.05, R * 2.1, R * 2.1);
    for (const L of LAMPS) {                             // мягкие тени от трёх ламп — от дальней слабее
      const w = lampLight(L, b.x, b.y);
      if (w < 0.05) continue;
      const k = R / (LAMP_H - R), ox = (b.x - L.x) * k, oy = (b.y - L.y) * k;
      const len = Math.sqrt(ox * ox + oy * oy);
      ctx.save(); ctx.translate(b.x + ox, b.y + oy);
      if (len > 0.1) ctx.rotate(Math.atan2(oy, ox));
      ctx.scale(1 + len / (2.4 * R), 1);
      ctx.globalAlpha = 0.3 * w;
      ctx.drawImage(shSprite, -R * 1.2, -R * 1.2, R * 2.4, R * 2.4);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
const DECALS_OBJ = [[1, 0, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, 1]];   // нормаль, «вправо», «вверх» в осях шара
const DECALS_CUE = [[0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, -1, 0, 0, 0, 1, 0]];
// Номер шара — заранее отрисованная картинка (с запасом по разрешению), её кладём на сферу аффинным преобразованием
let numSprites = {}, numKey = '';
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { numSprites = {}; numKey = ''; });
function numberSprite(n) {
  const fs = R * 0.8, px = Math.max(12, Math.round(fs * scale * dpr * 2));
  if (numKey !== px) { numSprites = {}; numKey = px; }
  if (numSprites[n]) return numSprites[n];
  const cv = document.createElement('canvas'), w = Math.ceil(px * 1.5), h = Math.ceil(px * 1.35);
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.fillStyle = '#18120b';
  c.font = `700 ${px}px Rubik, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(String(n), w / 2, h / 2 + px * 0.04);
  if (n === 6 || n === 9) c.fillRect(w / 2 - px * 0.24, h / 2 + px * 0.45, px * 0.48, px * 0.08);   // черта под 6 и 9
  numSprites[n] = { cv, w: w / px * fs, h: h / px * fs };
  return numSprites[n];
}
function drawDecals(b) {
  const cue = b.number === 0, list = cue ? DECALS_CUE : DECALS_OBJ, spr = cue ? null : numberSprite(b.number);
  ctx.save();
  ctx.beginPath(); ctx.arc(b.x, b.y, R - 0.3, 0, Math.PI * 2); ctx.clip();
  for (const D of list) {
    const n = qrot(b.q, D[0], D[1], D[2]);
    const f = -n[2];                                   // к камере (ось z — вниз, в сукно)
    if (f <= 0.02) continue;
    const e1 = qrot(b.q, D[3], D[4], D[5]), e2 = qrot(b.q, D[6], D[7], D[8]);
    ctx.save();
    ctx.globalAlpha = Math.min(1, f * 2.2);
    // наклейка в касательной плоскости, ортографическая проекция: у края шара она сжимается, как на настоящей сфере
    ctx.transform(e1[0], e1[1], -e2[0], -e2[1], b.x + n[0] * R, b.y + n[1] * R);
    if (cue) { ctx.fillStyle = '#c4161c'; ctx.beginPath(); ctx.arc(0, 0, R * 0.17, 0, Math.PI * 2); ctx.fill(); }
    else ctx.drawImage(spr.cv, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
    ctx.restore();
  }
  ctx.restore();
}
function drawBall(b, x, y, k, alpha) {
  const spr = ballSprite(b.number === 0, spriteZoom), s = spr.S / (scale * dpr * spriteZoom) * k;
  ctx.globalAlpha = alpha;
  ctx.drawImage(spr.cv, x - s / 2, y - s / 2, s, s);
  ctx.globalAlpha = 1;
}
function drawBalls() {
  for (const b of balls) {
    if (!b.active) continue;
    drawBall(b, b.x, b.y, 1, 1);
    if (showNumbers || b.number === 0) drawDecals(b);
    // блики трёх ламп: точка на сфере, где нормаль = полувектор (к лампе + к камере)
    for (const L of LAMPS) {
      let lx = L.x - b.x, ly = L.y - b.y, lz = LAMP_H - R;
      const ll = Math.sqrt(lx * lx + ly * ly + lz * lz); lx /= ll; ly /= ll; lz /= ll;
      let hx = lx, hy = ly, hz = lz + 1; const hl = Math.sqrt(hx * hx + hy * hy + hz * hz); hx /= hl; hy /= hl; hz /= hl;
      const kk = Math.pow(hz, 8), size = R * (0.2 + 0.12 * kk);
      ctx.globalAlpha = (0.35 + 0.6 * kk) * (0.3 + 0.7 * lampLight(L, b.x, b.y));
      ctx.drawImage(hlSprite, b.x + hx * R * 0.96 - size, b.y + hy * R * 0.96 - size, size * 2, size * 2);
    }
    ctx.globalAlpha = 1;
  }
}
// Шар проваливается в лузу: съезжает к центру провала, уходит вниз (меньше и темнее) и пропадает
const FALL_T = 0.45;
function updateFalling(dt) {
  for (const f of falling) {
    f.t += dt;
    const k = Math.min(1, dt * 14);
    f.x += (f.p.hx - f.x) * k + f.vx * dt * 0.15; f.y += (f.p.hy - f.y) * k + f.vy * dt * 0.15;
    f.vx *= 0.85; f.vy *= 0.85;
  }
  falling = falling.filter(f => f.t < FALL_T);
}
function drawFalling() {
  for (const f of falling) {
    const p = Math.min(1, f.t / FALL_T), a = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55, k = 1 - 0.3 * p;
    drawBall(f.b, f.x, f.y, k, a);
    ctx.globalAlpha = a * 0.85 * p; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(f.x, f.y, R * k + 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
}
// фаза удара: биток выбран, можно целиться и бить (в т. ч. с руки)
const aimPhase = () => gameState.phase === 'aim' || gameState.phase === 'place';
function drawSelection() {
  const b = gameState.selectedBall;
  if (!b || !b.active || gameState.ballsMoving || !myAction() || !aimPhase()) return;
  const px = 1 / scale, inHand = gameState.phase === 'place';
  ctx.save();
  ctx.strokeStyle = 'rgba(140,235,255,.75)'; ctx.lineWidth = (inHand ? 2 : 1.6) * px;
  ctx.shadowColor = 'rgba(0,229,255,.8)'; ctx.shadowBlur = 6 * dpr;
  if (inHand) { ctx.setLineDash([5 * px, 4 * px]); ctx.lineDashOffset = -performance.now() / 60 * px; }   // биток «в руке» — бегущий пунктир
  ctx.beginPath(); ctx.arc(b.x, b.y, R + 3.5 * px + 2, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// Линии прицела рисуются через «перо»: в 2D — прямо в координатах стола, в 3D — с проекцией на экран.
// Перо: path(точки, {dash, width, color, skip}), circle(x, y, r, {…}), cross(x, y, {…}), ring(луза, {…})
const AIM = { GREEN: 'rgba(81,245,139,.95)', WHITE: 'rgba(255,255,255,.72)', RED: 'rgba(255,93,125,.9)',
              YEL: 'rgba(255,214,10,.9)', DIM: 'rgba(255,255,255,.6)' };
// отрезать начало ломаной на len мм (линия начинается от края шара, а не из центра)
function trimPath(pts, len) {
  if (!len || pts.length < 2) return pts;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], ay = pts[i - 1][1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, d = Math.sqrt(dx * dx + dy * dy);
    if (d >= len) { const k = len / d; return [[ax + dx * k, ay + dy * k]].concat(pts.slice(i)); }
    len -= d;
  }
  return [];
}
const pen2d = {
  alpha(a) { ctx.globalAlpha = a; },
  path(pts, o) {
    pts = trimPath(pts, o.skip); if (pts.length < 2) return;
    const px = 1 / scale;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(o.dash ? o.dash.map(v => v * px) : []); ctx.lineWidth = (o.width || 1.5) * px; ctx.strokeStyle = o.color;
    if (o.glow) { ctx.shadowColor = o.color; ctx.shadowBlur = 6 * dpr; }
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
    ctx.restore();
  },
  circle(x, y, r, o) {
    const px = 1 / scale;
    ctx.save(); ctx.setLineDash(o.dash ? o.dash.map(v => v * px) : []); ctx.lineWidth = (o.width || 1.4) * px; ctx.strokeStyle = o.color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    ctx.stroke(); ctx.restore();
  },
  cross(x, y, o) {
    const px = 1 / scale, s = 9;
    ctx.save(); ctx.lineWidth = 1.4 * px; ctx.strokeStyle = o.color;
    ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
    ctx.restore();
  },
  ring(p, o) {
    const px = 1 / scale;
    ctx.save(); ctx.lineWidth = 2 * px; ctx.strokeStyle = o.color;
    if (o.glow) { ctx.shadowColor = o.color; ctx.shadowBlur = 8 * dpr; }
    ctx.beginPath(); ctx.arc(p.hx, p.hy, HOLE_R + 6, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  },
  poly(pts, o) {
    ctx.save(); polyPath(ctx, pts);
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    if (o.color) { ctx.lineWidth = (o.width || 1.5) / scale; ctx.strokeStyle = o.color; ctx.stroke(); }
    ctx.restore();
  },
  // надпись в экранных координатах (стол может быть повёрнут — текст всегда горизонтально)
  label(x, y, text, o) {
    const X = x + RAIL_W, Y = y + RAIL_W, sx = vertical ? Y * scale : X * scale, sy = vertical ? (FULL_W - X) * scale : Y * scale;
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `400 ${o.size || 11}px 'Russo One', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = o.color; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 4;
    if (o.spacing) ctx.letterSpacing = o.spacing + 'px';
    const hw = ctx.measureText(text).width / 2 + 6, W = canvas.width / dpr;   // не вылезать за край стола
    ctx.fillText(text, Math.max(hw, Math.min(W - hw, sx)), sy + (o.dy || 0)); ctx.restore();
  }
};
// Подсветка правил на столе. Под шарами: зона удара с руки (дом / временный дом) и её линия.
// Над шарами: шары, по которым можно бить первыми с руки (зелёные) и нельзя (красные), шары на выбор
// (штрафной / за свояк), «призрак» битка там, куда его тянут, если туда нельзя.
function drawZoneWith(pen) {
  const g = gameState;
  if (g.phase !== 'place' || !g.hand || g.ballsMoving || g.stroke) return;
  const z = ZONES[g.hand.zone]; if (!z || !z.dir) return;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
  pen.poly([[z.x0, 0], [z.x1, 0], [z.x1, TABLE_H], [z.x0, TABLE_H]], { fill: `rgba(0,229,255,${(0.08 + 0.06 * pulse).toFixed(3)})` });
  pen.path([[z.x, 0], [z.x, TABLE_H]], { dash: [9, 6], width: 2, color: 'rgba(0,229,255,.9)', glow: true });
  pen.label((z.x0 + z.x1) / 2, TABLE_H * 0.1, z.name.toUpperCase(), { color: 'rgba(160,240,255,.85)', size: 11, spacing: 2 });
}
function drawRulesWith(pen) {
  const g = gameState;
  if (g.ballsMoving || g.stroke) return;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
  if (g.phase === 'place' && g.hand) {
    const z = ZONES[g.hand.zone];
    if (g.hand.rule && z) for (const b of balls) {
      if (!b.active || b.number === 0) continue;
      if (inZone(z, b.x)) pen.circle(b.x, b.y, R + 4, { color: 'rgba(255,93,125,.85)', dash: [3, 3], width: 1.6 });
      else pen.circle(b.x, b.y, R + 4, { color: 'rgba(81,245,139,.8)', width: 1.5 });
    }
    if (handGhost && myAction()) {
      pen.circle(handGhost.x, handGhost.y, R, { color: 'rgba(255,93,125,.95)', fill: 'rgba(255,93,125,.22)', dash: [4, 3], width: 1.6 });
      pen.cross(handGhost.x, handGhost.y, { color: 'rgba(255,93,125,.95)' });
    }
  }
  if (g.phase === 'pick' && g.pick) {
    for (const b of balls) {
      if (!canPickBall(b)) continue;
      const sel = b === pickSel;
      pen.circle(b.x, b.y, R + 5 + (sel ? 2 : 2 * pulse), { color: sel ? 'rgba(255,214,10,1)' : `rgba(255,214,10,${(0.4 + 0.4 * pulse).toFixed(3)})`, width: sel ? 3 : 1.6 });
    }
  }
}
// Прицел: путь битка (с наклоном кия — дугой), «призрачный» шар, путь прицельного с учётом отброса,
// путь битка после удара; в режиме «полная траектория» — весь удар до остановки шаров на заданную глубину
function drawAimWith(pen) {
  if (gameState.ballsMoving || gameState.stroke || !gameState.selectedBall || !myAction() || !aimPhase()) return;
  const pv = aimPreview(); if (!pv) return;
  const hit = pv.hit, full = trajMode === 'full' ? fullPreview() : null;
  if (!full) pen.path(pv.path, { dash: [7, 6], width: 1.5, color: hit.type === 'pocket' ? AIM.RED : AIM.DIM, skip: R });
  if (!pv.reaches) { if (!full) pen.cross(pv.stopX, pv.stopY, { color: AIM.DIM }); }
  else if (hit.type === 'ball' || hit.type === 'cushion') pen.circle(hit.x, hit.y, R, { color: 'rgba(255,255,255,.78)', fill: 'rgba(255,255,255,.07)' });
  else if (hit.type === 'pocket') pen.ring(hit.pocket, { color: AIM.RED });
  if (full) {
    pen.alpha(full.stale ? 0.4 : 1); drawFullWith(pen, full); pen.alpha(1);
    // прогноз судьи: удар будет фолом — предупреждение у битка
    const v = !full.stale && full.verdict, cb = gameState.selectedBall;
    if (v && v.foul) pen.label(cb.x, cb.y, '⚠ ' + (FOUL_SHORT[v.code] || 'фол'), { color: 'rgba(255,140,160,.98)', size: 12, dy: -26 });
    return;
  }
  if (pv.reaches && hit.type === 'ball' && pv.obj) {
    const o = hit.ball, fullLen = Math.min(pv.obj.t, pv.objLen), len = Math.max(R, pv.pot ? fullLen : Math.min(fullLen, 430));
    pen.path([[o.x, o.y], [o.x + pv.odx * len, o.y + pv.ody * len]], { width: 2, color: pv.pot ? AIM.GREEN : AIM.WHITE, skip: R });
    if (pv.objStops && len >= fullLen - 1) pen.cross(o.x + pv.odx * fullLen, o.y + pv.ody * fullLen, { color: AIM.WHITE });
    if (pv.pot) pen.ring(pv.obj.pocket, { color: AIM.GREEN, glow: true });
    if (pv.cue.pts.length > 1) pen.path(pv.cue.pts, { dash: [2, 5], width: 1.8, color: pv.svoyak ? 'rgba(81,245,139,.8)' : 'rgba(255,255,255,.5)' });
  } else if (pv.reaches && hit.type === 'cushion' && pv.refl) {
    const len = Math.min(pv.refl.t, 360);
    pen.path([[hit.x, hit.y], [hit.x + pv.rdx * len, hit.y + pv.rdy * len]], { dash: [2, 5], width: 1.8, color: 'rgba(255,255,255,.5)' });
  }
}
// Полная траектория: биток — жёлтым пунктиром, сбитые шары — белым (дальние поколения бледнее),
// упавшие в лузу — зелёным с кольцом лузы, место остановки — пунктирный кружок
function drawFullWith(pen, full) {
  for (const b of full.balls) {
    if (b.gen > trajDepth) continue;
    const cue = b.gen === 0;
    const color = b.pocket ? (cue && !b.touched ? AIM.RED : AIM.GREEN) : (cue ? AIM.YEL : (b.gen === 1 ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.5)'));
    pen.path(b.pts, { dash: cue ? [7, 6] : null, width: cue ? 1.7 : 2, color, skip: R });
    if (b.pocket) pen.ring(b.pocket, { color: cue && !b.touched ? AIM.RED : AIM.GREEN, glow: true });
    else if (b.pts.length > 1) pen.circle(b.x, b.y, R, { color: cue ? 'rgba(255,214,10,.8)' : 'rgba(255,255,255,.6)', dash: [4, 4] });
  }
}
function drawAim() { drawAimWith(pen2d); }
