'use strict';
/* ═════ Прицел: луч по клеткам (DDA), для плит и ступеней — по их коробкам ═════ */
let target = null;
function rayBoxes(ox, oy, oz, dx, dy, dz, x, y, z, bs) {
  let best = null;
  const O = [ox, oy, oz], D = [dx, dy, dz];
  for (const q of bs) {
    let tn = -Infinity, tf = Infinity, fa = -1, ok = true;
    for (let a = 0; a < 3; a++) {
      const lo = [x, y, z][a] + q[a], hi = [x, y, z][a] + q[a + 3];
      if (Math.abs(D[a]) < 1e-12) { if (O[a] < lo || O[a] > hi) { ok = false; break; } continue; }
      let t1 = (lo - O[a]) / D[a], t2 = (hi - O[a]) / D[a];
      const fn = D[a] > 0 ? a * 2 + 1 : a * 2;                  // грань входа
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tn) { tn = t1; fa = fn; }
      if (t2 < tf) tf = t2;
      if (tn > tf) { ok = false; break; }
    }
    if (!ok || tn < 0 || fa < 0) continue;
    if (!best || tn < best[0]) best = [tn, fa];
  }
  return best;
}
function raycast(ox, oy, oz, dx, dy, dz, maxD) {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0, sy = dy > 0 ? 1 : dy < 0 ? -1 : 0, sz = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
  let tx = sx > 0 ? (x + 1 - ox) * tdx : sx < 0 ? (ox - x) * tdx : Infinity;
  let ty = sy > 0 ? (y + 1 - oy) * tdy : sy < 0 ? (oy - y) * tdy : Infinity;
  let tz = sz > 0 ? (z + 1 - oz) * tdz : sz < 0 ? (oz - z) * tdz : Infinity;
  let f = -1, t = 0;
  for (let n = 0; n < 64; n++) {
    if (x >= 0 && z >= 0 && x < W && z < W && y >= 0 && y < H) {
      const i = (y * W + z) * W + x, b = blk[i];
      if (b && b !== WATER) {
        const m = met[i];
        if (SHAPE[b] === 0 || (SHAPE[b] === 2 && m === 2)) { if (f >= 0) return { x, y, z, b, m, f, t }; }
        else { const r = rayBoxes(ox, oy, oz, dx, dy, dz, x, y, z, boxesOf(b, m)); if (r) return { x, y, z, b, m, f: r[1], t: r[0] }; }
      }
    }
    if (tx < ty && tx < tz) { t = tx; x += sx; tx += tdx; f = sx > 0 ? 1 : 0; }
    else if (ty < tz) { t = ty; y += sy; ty += tdy; f = sy > 0 ? 3 : 2; }
    else { t = tz; z += sz; tz += tdz; f = sz > 0 ? 5 : 4; }
    if (t > maxD) break;
  }
  return null;
}
function updateTarget(ex, ey, ez) {
  const cp = Math.cos(P.pitch), dx = -Math.sin(P.yaw) * cp, dy = Math.sin(P.pitch), dz = -Math.cos(P.yaw) * cp;
  const h = raycast(ex, ey, ez, dx, dy, dz, REACH);
  if (h) { h.px = ex + dx * h.t; h.py = ey + dy * h.t; h.pz = ez + dz * h.t; }
  target = h;
  tMob = mobs.length ? rayMob(ex, ey, ez, dx, dy, dz, h ? h.t : REACH) : null;   // животное ближе блока
}
