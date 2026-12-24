'use strict';
/* ═══════════════════════════════════════════════════════════════
 * RENDER
 * ═════════════════════════════════════════════════════════════ */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
}
function wallRect(o, r, c) {
  const { pad, cs, gp, P } = G, t = gp * .92, len = 2 * cs + gp;
  return o === 'h'
    ? { x: pad + c * P, y: pad + (r + 1) * P - gp + (gp - t) / 2, w: len, h: t }
    : { x: pad + (c + 1) * P - gp + (gp - t) / 2, y: pad + r * P, w: t, h: len };
}
function drawWall(o, r, c, color, scale = 1, alpha = 1) {
  const q = wallRect(o, r, c);
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8;
  if (scale !== 1) {
    const cx = q.x + q.w / 2, cy = q.y + q.h / 2;
    const w = o === 'h' ? q.w * scale : q.w, h = o === 'v' ? q.h * scale : q.h;
    rr(cx - w / 2, cy - h / 2, w, h, 2);
  } else rr(q.x, q.y, q.w, q.h, 2);
  ctx.fill(); ctx.restore();
}

// Призрак стены: цвет игрока (выбранный касанием — пульсирует); серый с ✕ — сюда нельзя
function drawGhost(g, now) {
  if (wallCheck(g.o, g.r, g.c).ok) {
    if (g !== pend) { drawWall(g.o, g.r, g.c, COL[S.turn], 1, .6); return; }
    // выбранная касанием, ещё не поставленная стена: пульсирует и обведена пунктиром
    drawWall(g.o, g.r, g.c, COL[S.turn], 1, .62 + .25 * Math.sin(now / 150));
    const q = wallRect(g.o, g.r, g.c), e = Math.max(2, G.gp * .3);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.lineDashOffset = -now / 60;
    rr(q.x - e, q.y - e, q.w + 2 * e, q.h + 2 * e, 3); ctx.stroke();
    ctx.restore();
    return;
  }
  drawWall(g.o, g.r, g.c, '#8f9ac2', 1, .42);
  const q = wallRect(g.o, g.r, g.c), cx = q.x + q.w / 2, cy = q.y + q.h / 2, s = Math.max(3.5, G.gp * .75);
  ctx.save();
  ctx.strokeStyle = '#ff5d7d'; ctx.shadowColor = '#ff5d7d'; ctx.shadowBlur = 6;
  ctx.lineWidth = Math.max(1.6, G.gp * .3); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s); ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s); ctx.stroke();
  ctx.restore();
}

// Фишка плавно догоняет своё место на поле
function movePawn(p, ease) {
  const tx = S.pos[p][1], ty = S.pos[p][0], d = disp[p];
  d.x += (tx - d.x) * ease; d.y += (ty - d.y) * ease;
  if (Math.abs(tx - d.x) < .002) d.x = tx;
  if (Math.abs(ty - d.y) < .002) d.y = ty;
}

let lastFrame = 0;
function frame(now) {
  const { w: bw, h: bh, pad, cs, gp, P } = G;
  // шаг анимации фишек — по времени, а не по кадрам (60 и 120 Гц одинаково)
  const dt = Math.min(100, Math.max(0, now - (lastFrame || now))); lastFrame = now;
  const ease = 1 - Math.pow(1 - .28, dt / (1000 / 60));
  updateHover();
  ghost = currentGhost();
  const act = canAct();
  if (document.documentElement.dataset.art === 'original') { frameOriginal(now, act, ease); requestAnimationFrame(frame); return; }
  // фон поля даёт рамка .ku-board; клетки — стеклянные, как пустые клетки Тетриса
  ctx.clearRect(0, 0, bw, bh);
  ctx.fillStyle = 'rgba(4,6,22,.55)'; rr(0, 0, bw, bh, 11); ctx.fill();

  // cells
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = pad + c * P, y = pad + r * P;
    let fill = 'rgba(255,255,255,.045)', stroke = 'rgba(255,255,255,.07)', flag = false;
    if (GM === 'edge') {
      if (r === 0) { fill = 'rgba(255,93,125,.18)'; stroke = 'rgba(255,93,125,.42)'; }
      else if (r === AR) { fill = 'rgba(91,140,255,.18)'; stroke = 'rgba(91,140,255,.42)'; }
    } else if (GM === 'race') {
      if (r === 0) { fill = 'rgba(255,214,10,.06)'; stroke = 'rgba(255,214,10,.4)'; flag = true; }
      else if (r === AR) { fill = 'rgba(81,245,139,.1)'; stroke = 'rgba(81,245,139,.28)'; }
    } else if (r * COLS + c === CENTER) { fill = 'rgba(255,214,10,.2)'; stroke = 'rgba(255,214,10,.55)'; }
    ctx.fillStyle = fill; rr(x, y, cs, cs, cs * .12); ctx.fill();
    if (flag) {   // chequered finish flag
      ctx.save(); ctx.clip();
      const q = cs / 4; ctx.fillStyle = 'rgba(238,242,255,.2)';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) ctx.fillRect(x + j * q, y + i * q, q, q);
      ctx.restore();
    }
    ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
  }

  // race: glowing frame around the finish row
  if (GM === 'race') {
    const k = .5 + .5 * Math.sin(now / 420);
    ctx.save();
    ctx.strokeStyle = '#ffd60a'; ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 4 + 8 * k;
    ctx.lineWidth = Math.max(1.5, cs * .05); ctx.globalAlpha = .55 + .35 * k;
    rr(pad - gp * .35, pad - gp * .35, COLS * P - gp + gp * .7, cs + gp * .7, cs * .12); ctx.stroke();
    ctx.restore();
  }

  // centre target
  if (GM === 'center') {
    const cr = (CENTER / COLS) | 0, cc = CENTER % COLS;
    const x = pad + cc * P + cs / 2, y = pad + cr * P + cs / 2;
    const k = .5 + .5 * Math.sin(now / 420);
    ctx.save();
    ctx.strokeStyle = '#ffd60a'; ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 6 + 8 * k;
    ctx.lineWidth = Math.max(1.5, cs * .06);
    ctx.beginPath(); ctx.arc(x, y, cs * (.3 + .04 * k), 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd60a'; ctx.beginPath(); ctx.arc(x, y, cs * .07, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // клетка хода под курсором / под пальцем
  const mt = act && !armed ? (press || (hover && hover.t === 'm' ? hover : null)) : null;
  if (mt) {
    const x = pad + mt.c * P, y = pad + mt.r * P;
    ctx.save();
    ctx.fillStyle = COL[S.turn]; ctx.globalAlpha = .16; rr(x, y, cs, cs, cs * .12); ctx.fill();
    ctx.globalAlpha = .8; ctx.strokeStyle = COL[S.turn]; ctx.lineWidth = 1.5; ctx.shadowColor = COL[S.turn]; ctx.shadowBlur = 10; ctx.stroke();
    ctx.restore();
  }

  // move hints
  if (act && !armed) {
    const p = S.turn;
    ctx.fillStyle = COL[p];
    for (const [r, c] of legalMoves(S, p)) {
      ctx.globalAlpha = .5;
      ctx.beginPath(); ctx.arc(pad + c * P + cs / 2, pad + r * P + cs / 2, cs * .12, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // walls
  for (let r = 0; r < AR; r++) for (let c = 0; c < AC; c++) {
    for (const o of ['h', 'v']) {
      const own = (o === 'h' ? S.h : S.v)[r * AC + c];
      if (!own) continue;
      let sc = 1;
      if (lastWall && lastWall.o === o && lastWall.r === r && lastWall.c === c) {
        const k = Math.min(1, (now - lastWall.t) / 180);
        sc = .35 + .65 * (1 - Math.pow(1 - k, 3));
      }
      drawWall(o, r, c, COL[own - 1], sc);
    }
  }
  if (ghost) drawGhost(ghost, now);

  // pawns
  for (const p of [0, 1]) {
    movePawn(p, ease);
    const x = pad + disp[p].x * P + cs / 2, y = pad + disp[p].y * P + cs / 2;
    let rad = cs * .28;
    if (gameOver && winner === p) rad *= 1 + .08 * Math.sin(now / 140);
    ctx.save();
    ctx.shadowColor = COL[p]; ctx.shadowBlur = !gameOver && S.turn === p ? 18 : 8;
    const g = ctx.createRadialGradient(x - rad * .35, y - rad * .4, rad * .1, x, y, rad);
    g.addColorStop(0, '#fff'); g.addColorStop(.25, COL[p]); g.addColorStop(1, COL[p]);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  requestAnimationFrame(frame);
}
