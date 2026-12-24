'use strict';
/* ═════ Иконки блоков: изометрия на 2D-холсте ═════ */
const icoCache = {}, IK = 2;                                 // иконка 96×96 (2× от 48) — чёткая и на экранах высокой плотности
const isoP = (X, Y, Z) => [IK * (24 + (X - Z) * 20.5), IK * (24 + (X + Z) * 10.5 - Y * 22)];
const isoL = (X, Y, Z) => [IK * (X - Z) * 20.5, IK * ((X + Z) * 10.5 - Y * 22)];
function isoFace(c, t, O, U, V, u0, v0, u1, v1, shade) {
  const o = isoP(O[0], O[1], O[2]), u = isoL(U[0], U[1], U[2]), v = isoL(V[0], V[1], V[2]);
  const sx = (t % AT) * 16, sy = (t / AT | 0) * 16, w = (u1 - u0) * 16, h = (v1 - v0) * 16;
  if (w <= 0 || h <= 0) return;
  c.setTransform(u[0] / 16, u[1] / 16, v[0] / 16, v[1] / 16, o[0], o[1]);
  c.drawImage(atlas, sx + u0 * 16, sy + v0 * 16, w, h, u0 * 16, v0 * 16, w, h);
  if (shade < 1) {                                       // затемнение только нарисованных пикселей
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(0,0,0,' + (1 - shade) + ')'; c.fillRect(u0 * 16, v0 * 16, w, h);
    c.globalCompositeOperation = 'source-over';
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
}
function isoBox(c, b, q) {
  const x0 = q[0], y0 = q[1], z0 = q[2], x1 = q[3], y1 = q[4], z1 = q[5];
  isoFace(c, TT[b * 3], [0, y1, 0], [1, 0, 0], [0, 0, 1], x0, z0, x1, z1, 1);                         // верх: u=x, v=z
  isoFace(c, TT[b * 3 + 2], [x1, 1, 1], [0, 0, -1], [0, -1, 0], 1 - z1, 1 - y1, 1 - z0, 1 - y0, .78);  // +X: u=1−z, v=1−y
  isoFace(c, TT[b * 3 + 2], [0, 1, z1], [1, 0, 0], [0, -1, 0], x0, 1 - y1, x1, 1 - y0, .6);          // +Z: u=x, v=1−y
}
function eggIcon(c, col) {                                   // яйцо призыва: овал с пятнами и бликом
  c.save(); c.scale(IK, IK);
  const egg = () => { c.beginPath(); c.ellipse(24, 26, 14, 18, 0, 0, Math.PI * 2); };
  egg(); c.fillStyle = col[0]; c.fill();
  c.save(); egg(); c.clip(); c.fillStyle = col[1];
  for (const s of [[17, 18, 3.6], [29, 23, 4.4], [20, 33, 3.8], [32, 36, 3], [26, 12, 2.4], [14, 27, 2]]) { c.beginPath(); c.arc(s[0], s[1], s[2], 0, Math.PI * 2); c.fill(); }
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(18, 16, 3, 5.5, -.5, 0, Math.PI * 2); c.fill();
  c.restore();
  egg(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(0,0,0,.4)'; c.stroke();
  c.restore();
}
function icon(b) {
  if (icoCache[b]) return icoCache[b];
  const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 48 * IK;
  const c = cv2.getContext('2d'); c.imageSmoothingEnabled = false;
  if (isEgg(b)) { eggIcon(c, MOB[B[b].egg].egg); return (icoCache[b] = cv2.toDataURL()); }
  const sh = SHAPE[b];
  if (sh === 1 || sh === 4) { const t = TT[b * 3 + 2]; c.drawImage(atlas, (t % AT) * 16, (t / AT | 0) * 16, 16, 16, 4 * IK, 4 * IK, 40 * IK, 40 * IK); }
  else for (const q of (sh === 2 ? SLAB_B : sh === 3 ? STAIR_BOXES[0] : FULL)) isoBox(c, b, q);
  return (icoCache[b] = cv2.toDataURL());
}
