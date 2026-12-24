'use strict';
/* ═══ Рисование ═══ */
function rr(g, x, y, w, h, r) { if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
const isWall = (lv, x, y) => (x < 0 || x >= lv.W || y >= lv.H) ? true : y < 0 ? false : lv.T[y * lv.W + x] === WALL;
function drawStatic(g, lv, cs) {
  const w = lv.W * cs, h = lv.H * cs;
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#17215c'); bg.addColorStop(1, '#0a0e2a');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const dot = Math.max(1.5, cs * 0.05);
  g.fillStyle = 'rgba(255,255,255,.08)';
  for (let y = 0; y < lv.H; y++) for (let x = 0; x < lv.W; x++)
    if (!lv.T[y * lv.W + x]) g.fillRect(x * cs + cs / 2 - dot / 2, y * cs + cs / 2 - dot / 2, dot, dot);
  // пропасть: красноватая дымка у нижнего края там, где нет земли
  for (let x = 0; x < lv.W; x++) if (lv.T[(lv.H - 1) * lv.W + x] !== WALL) {
    const gr = g.createLinearGradient(0, h - cs * 0.7, 0, h);
    gr.addColorStop(0, 'rgba(255,93,125,0)'); gr.addColorStop(1, 'rgba(255,93,125,.25)');
    g.fillStyle = gr; g.fillRect(x * cs, h - cs * 0.7, cs, cs * 0.7);
  }
  for (let y = 0; y < lv.H; y++) for (let x = 0; x < lv.W; x++) {
    const t = lv.T[y * lv.W + x];
    if (t === WALL) drawWall(g, lv, x, y, cs); else if (t === SPIKE) drawSpike(g, lv, x, y, cs);
  }
}
function drawWall(g, lv, x, y, cs) {
  const up = isWall(lv, x, y - 1), dn = isWall(lv, x, y + 1), lf = isWall(lv, x - 1, y), rt = isWall(lv, x + 1, y);
  const R = cs * 0.3, px = x * cs, py = y * cs, rad = [!up && !lf ? R : 0, !up && !rt ? R : 0, !dn && !rt ? R : 0, !dn && !lf ? R : 0];
  const shape = () => { g.beginPath(); rr(g, px, py, cs + 0.5, cs + 0.5, rad); };
  const gr = g.createLinearGradient(0, py, 0, py + cs);
  gr.addColorStop(0, '#30418a'); gr.addColorStop(1, '#212c62');
  g.fillStyle = gr; shape(); g.fill();
  g.save(); shape(); g.clip();
  let hs = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  hs = Math.imul(hs ^ (hs >>> 13), 1274126177) >>> 0;
  g.fillStyle = 'rgba(8,10,34,.28)';
  for (let i = 0; i < 2; i++) {
    const ox = ((hs >>> (i * 8)) & 255) / 255, oy = ((hs >>> (i * 8 + 4)) & 255) / 255;
    g.beginPath(); g.ellipse(px + cs * (0.2 + ox * 0.6), py + cs * (0.45 + oy * 0.4), cs * 0.09, cs * 0.06, 0, 0, 7); g.fill();
  }
  if (!dn) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(px, py + cs * 0.88, cs + 1, cs * 0.12); }
  if (!up) {                                                   // трава сверху
    const gh = cs * 0.24, gg = g.createLinearGradient(0, py, 0, py + gh);
    gg.addColorStop(0, '#8dffb8'); gg.addColorStop(1, '#2fcf72');
    g.fillStyle = gg; g.fillRect(px, py, cs + 1, gh);
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(px + (i + 0.5) * cs / 4, py + gh - 0.5, cs * 0.055, 0, Math.PI); g.fill(); }
  }
  g.restore();
}
function drawSpike(g, lv, x, y, cs) {
  // остриём от стены, к которой шипы прикреплены (снизу, сверху, слева, справа)
  let ang = 0;
  if (isWall(lv, x, y + 1)) ang = 0; else if (isWall(lv, x, y - 1)) ang = Math.PI;
  else if (isWall(lv, x - 1, y)) ang = Math.PI / 2; else if (isWall(lv, x + 1, y)) ang = -Math.PI / 2;
  g.save(); g.translate(x * cs + cs / 2, y * cs + cs / 2); g.rotate(ang);
  const n = 3, w = cs / n, base = cs / 2, tip = -cs * 0.14;
  for (let i = 0; i < n; i++) {
    const x0 = -cs / 2 + i * w, gr = g.createLinearGradient(x0, 0, x0 + w, 0);
    gr.addColorStop(0, '#f1f4ff'); gr.addColorStop(0.5, '#b9c2dc'); gr.addColorStop(1, '#6d7799');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0 + 0.5, base); g.lineTo(x0 + w / 2, tip); g.lineTo(x0 + w - 0.5, base); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(20,24,50,.5)'; g.lineWidth = 1; g.stroke();
  }
  g.fillStyle = 'rgba(255,93,125,.85)';
  for (let i = 0; i < n; i++) { g.beginPath(); g.arc(-cs / 2 + (i + 0.5) * w, tip + cs * 0.05, cs * 0.035, 0, 7); g.fill(); }
  g.restore();
}
function drawSaw(g, x, y, cs, t) {
  g.save(); g.translate(x * cs + cs / 2, y * cs + cs / 2); g.rotate(t * 5);
  const R = cs * 0.46, r = cs * 0.33, n = 12;
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + 0.18) * R, Math.sin(a + 0.18) * R); }
  g.closePath();
  const gr = g.createRadialGradient(0, 0, r * 0.2, 0, 0, R);
  gr.addColorStop(0, '#f4f6ff'); gr.addColorStop(1, '#7f88a8');
  g.fillStyle = gr; g.shadowColor = 'rgba(255,93,125,.7)'; g.shadowBlur = cs * 0.3; g.fill(); g.shadowBlur = 0;
  g.strokeStyle = 'rgba(20,24,50,.45)'; g.lineWidth = 1; g.stroke();
  g.beginPath(); g.arc(0, 0, cs * 0.13, 0, 7); g.fillStyle = '#ff5d7d'; g.fill();
  g.beginPath(); g.arc(0, 0, cs * 0.05, 0, 7); g.fillStyle = '#3a0a18'; g.fill();
  g.restore();
}
function drawPortal(g, x, y, cs, t, open, boost) {
  const R = cs * 0.46;
  g.save(); g.translate(x * cs + cs / 2, y * cs + cs / 2);
  if (open) { g.shadowColor = '#c77dff'; g.shadowBlur = cs * (boost ? 0.9 : 0.5); }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.68, open ? '#1a0838' : '#101327'); gr.addColorStop(1, open ? '#c77dff' : '#4a4f6e');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.shadowBlur = 0;
  g.rotate(-t * (open ? 3 : 0.5));
  g.globalAlpha = open ? 1 : 0.45; g.strokeStyle = open ? '#ecd2ff' : '#8a90b0';
  g.lineWidth = Math.max(1.2, cs * 0.05); g.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    g.beginPath();
    for (let s = 0; s <= 18; s++) { const a = k * 2.094 + s * 0.24, rr2 = R * 0.88 * (1 - s / 20); s ? g.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) : g.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
    g.stroke();
  }
  g.restore();
}
function drawApple(g, x, y, cs, t, i, sc) {
  if (sc <= 0.01) return;
  const R = cs * 0.3 * sc, cx = x * cs + cs / 2, cy = y * cs + cs / 2 + Math.sin(t * 2.4 + i) * cs * 0.03 + cs * 0.04;
  g.save();
  g.shadowColor = 'rgba(255,70,90,.55)'; g.shadowBlur = cs * 0.3;
  const gr = g.createRadialGradient(cx - R * 0.4, cy - R * 0.4, R * 0.1, cx, cy, R * 1.2);
  gr.addColorStop(0, '#ffa3ad'); gr.addColorStop(0.45, '#ff3b55'); gr.addColorStop(1, '#a50f2b');
  g.fillStyle = gr; g.beginPath();
  g.arc(cx - R * 0.33, cy, R * 0.8, 0, 7); g.moveTo(cx + R * 0.33 + R * 0.8, cy); g.arc(cx + R * 0.33, cy, R * 0.8, 0, 7);
  g.fill(); g.shadowBlur = 0;
  g.strokeStyle = '#6b3a12'; g.lineWidth = Math.max(1, cs * 0.05); g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx, cy - R * 0.6); g.quadraticCurveTo(cx + R * 0.05, cy - R * 1.0, cx + R * 0.25, cy - R * 1.15); g.stroke();
  g.fillStyle = '#51f58b'; g.beginPath(); g.ellipse(cx + R * 0.45, cy - R * 0.95, R * 0.32, R * 0.15, -0.5, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(cx - R * 0.45, cy - R * 0.3, R * 0.16, R * 0.24, 0.5, 0, 7); g.fill();
  g.restore();
}
function drawStone(g, x, y, cs) {
  const p = cs * 0.05, px = x * cs + p, py = y * cs + p, s = cs - p * 2;
  const gr = g.createLinearGradient(px, py, px + s, py + s);
  gr.addColorStop(0, '#d6dcec'); gr.addColorStop(1, '#69728f');
  g.fillStyle = gr; g.beginPath(); rr(g, px, py, s, s, cs * 0.2); g.fill();
  g.strokeStyle = 'rgba(20,24,48,.55)'; g.lineWidth = Math.max(1, cs * 0.05); g.stroke();
  g.strokeStyle = 'rgba(40,46,80,.5)'; g.lineWidth = Math.max(1, cs * 0.04); g.lineCap = 'round';
  g.beginPath(); g.moveTo(px + s * 0.25, py + s * 0.3); g.lineTo(px + s * 0.45, py + s * 0.47); g.lineTo(px + s * 0.38, py + s * 0.68);
  g.moveTo(px + s * 0.45, py + s * 0.47); g.lineTo(px + s * 0.72, py + s * 0.52); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); rr(g, px + s * 0.14, py + s * 0.1, s * 0.4, s * 0.1, s * 0.05); g.fill();
}
/* segs — центры сегментов (в клетках, дробные при анимации), pts — те же точки с углами изгибов */
function drawSnake(g, segs, pts, cs, skin, dir, t, o) {
  if (!segs.length) return;
  o = o || {};
  const C = p => [p.x * cs + cs / 2, p.y * cs + cs / 2];
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  const line = () => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = C(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (pts.length === 1) { const [x, y] = C(pts[0]); g.lineTo(x + 0.01, y); } };
  if (skin.glow) { g.shadowColor = skin.body; g.shadowBlur = cs * 0.45; }
  line(); g.strokeStyle = skin.dark; g.lineWidth = cs * 0.76; g.stroke(); g.shadowBlur = 0;
  line(); g.strokeStyle = skin.body; g.lineWidth = cs * 0.6; g.stroke();
  if (skin.stripe) {
    g.strokeStyle = skin.stripe; g.lineWidth = cs * 0.14; g.lineCap = 'butt';
    for (let i = 1; i < segs.length; i += 2) {
      const p = segs[i], q = segs[i - 1]; let dx = q.x - p.x, dy = q.y - p.y; const l = Math.hypot(dx, dy);
      if (l < 0.05) continue;
      dx /= l; dy /= l; const [x, y] = C(p), w = cs * 0.29;
      g.beginPath(); g.moveTo(x - dy * w, y + dx * w); g.lineTo(x + dy * w, y - dx * w); g.stroke();
    }
    g.lineCap = 'round';
  }
  g.translate(-cs * 0.05, -cs * 0.08); line(); g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = cs * 0.14; g.stroke(); g.translate(cs * 0.05, cs * 0.08);
  if (!o.hideHead) {
    const [hx, hy] = C(segs[0]), [dx, dy] = DIRS[dir] || DIRS.R, px = -dy, py = dx;
    if (!o.dead && t % 3.2 < 0.35) {                           // язычок
      const L0 = cs * 0.4, L1 = cs * 0.66, ex = hx + dx * L1, ey = hy + dy * L1;
      g.strokeStyle = '#ff4d6d'; g.lineWidth = Math.max(1, cs * 0.05);
      g.beginPath(); g.moveTo(hx + dx * L0, hy + dy * L0); g.lineTo(ex, ey);
      g.lineTo(ex + dx * cs * 0.08 + px * cs * 0.07, ey + dy * cs * 0.08 + py * cs * 0.07);
      g.moveTo(ex, ey); g.lineTo(ex + dx * cs * 0.08 - px * cs * 0.07, ey + dy * cs * 0.08 - py * cs * 0.07); g.stroke();
    }
    g.fillStyle = skin.body; g.strokeStyle = skin.dark; g.lineWidth = cs * 0.07;
    g.beginPath(); g.arc(hx + dx * cs * 0.04, hy + dy * cs * 0.04, cs * 0.42, 0, 7); g.fill(); g.stroke();
    const f = cs * 0.14, sd = cs * 0.17;
    for (const sg of [-1, 1]) {
      const ex = hx + dx * f + px * sd * sg, ey = hy + dy * f + py * sd * sg;
      if (o.dead) {
        const k = cs * 0.08; g.strokeStyle = '#2a1030'; g.lineWidth = Math.max(1, cs * 0.05);
        g.beginPath(); g.moveTo(ex - k, ey - k); g.lineTo(ex + k, ey + k); g.moveTo(ex + k, ey - k); g.lineTo(ex - k, ey + k); g.stroke();
      } else if ((t + 0.7) % 4 < 0.12) {
        g.strokeStyle = '#123'; g.lineWidth = Math.max(1, cs * 0.045);
        g.beginPath(); g.moveTo(ex - px * cs * 0.09, ey - py * cs * 0.09); g.lineTo(ex + px * cs * 0.09, ey + py * cs * 0.09); g.stroke();
      } else {
        g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, cs * 0.11, 0, 7); g.fill();
        g.fillStyle = '#101428'; g.beginPath(); g.arc(ex + dx * cs * 0.035, ey + dy * cs * 0.035, cs * 0.06, 0, 7); g.fill();
      }
    }
  }
  g.restore();
}
function drawHint(g, h, d, cs, t) {
  const [dx, dy] = DIRS[d];
  g.save(); g.translate((h.x + dx) * cs + cs / 2, (h.y + dy) * cs + cs / 2); g.rotate(Math.atan2(dy, dx));
  g.globalAlpha = 0.55 + 0.45 * Math.sin(t * 8);
  g.fillStyle = '#ffd60a'; g.shadowColor = '#ffd60a'; g.shadowBlur = cs * 0.4;
  g.beginPath(); g.moveTo(cs * 0.32, 0); g.lineTo(-cs * 0.16, -cs * 0.28); g.lineTo(-cs * 0.16, cs * 0.28); g.closePath(); g.fill();
  g.restore();
}
