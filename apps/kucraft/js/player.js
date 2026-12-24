'use strict';
/* ═════ Игрок и физика (фиксированный шаг 1/60 с) ═════ */
const DT = 1 / 60, PW = .3, PH = 1.8, EYE = 1.62, REACH = 8, E = 1e-6;
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ox: 0, oy: 0, oz: 0, yaw: 0, pitch: 0, fly: false, ground: false, hw: PW, hh: PH };
const keys = {}, TB = { up: false, down: false }, JOY = { x: 0, y: 0, id: null, cx: 0, cy: 0 };
let sprintLatch = false;
// сдвиг тела e (игрок или животное: x, y, z, полуширина hw, высота hh) по одной оси с упором в коробки твёрдых блоков;
// возвращает пройденное расстояние
function collide(e, ax, d) {
  if (!d) return 0;
  const x0 = e.x - e.hw, x1 = e.x + e.hw, y0 = e.y, y1 = e.y + e.hh, z0 = e.z - e.hw, z1 = e.z + e.hw;
  let bx0 = x0, bx1 = x1, by0 = y0, by1 = y1, bz0 = z0, bz1 = z1;
  if (ax === 0) { if (d < 0) bx0 += d; else bx1 += d; } else if (ax === 1) { if (d < 0) by0 += d; else by1 += d; } else { if (d < 0) bz0 += d; else bz1 += d; }
  const ix0 = Math.max(0, Math.floor(bx0)), ix1 = Math.min(W - 1, Math.floor(bx1)), iy0 = Math.max(0, Math.floor(by0)), iy1 = Math.min(H - 1, Math.floor(by1)),
    iz0 = Math.max(0, Math.floor(bz0)), iz1 = Math.min(W - 1, Math.floor(bz1));
  for (let y = iy0; y <= iy1; y++) for (let z = iz0; z <= iz1; z++) for (let x = ix0; x <= ix1; x++) {
    const i = (y * W + z) * W + x, b = blk[i];
    if (!b || !SOLID[b]) continue;
    for (const q of boxesOf(b, met[i])) {
      const qx0 = x + q[0], qy0 = y + q[1], qz0 = z + q[2], qx1 = x + q[3], qy1 = y + q[4], qz1 = z + q[5];
      if (ax === 0) {
        if (y1 <= qy0 + E || y0 >= qy1 - E || z1 <= qz0 + E || z0 >= qz1 - E) continue;
        if (d > 0 && qx0 >= x1 - E) d = Math.min(d, qx0 - x1); else if (d < 0 && qx1 <= x0 + E) d = Math.max(d, qx1 - x0);
      } else if (ax === 1) {
        if (x1 <= qx0 + E || x0 >= qx1 - E || z1 <= qz0 + E || z0 >= qz1 - E) continue;
        if (d > 0 && qy0 >= y1 - E) d = Math.min(d, qy0 - y1); else if (d < 0 && qy1 <= y0 + E) d = Math.max(d, qy1 - y0);
      } else {
        if (x1 <= qx0 + E || x0 >= qx1 - E || y1 <= qy0 + E || y0 >= qy1 - E) continue;
        if (d > 0 && qz0 >= z1 - E) d = Math.min(d, qz0 - z1); else if (d < 0 && qz1 <= z0 + E) d = Math.max(d, qz1 - z0);
      }
    }
  }
  return d;
}
function move(dx, dy, dz) {
  const my = collide(P, 1, dy); P.y += my;
  const landed = dy < 0 && my > dy + 1e-9;
  if (my !== dy) P.vy = 0;
  P.ground = landed;
  const ox = P.x, oz = P.z;
  let mx = collide(P, 0, dx); P.x += mx;
  let mz = collide(P, 2, dz); P.z += mz;
  if ((mx !== dx || mz !== dz) && landed && !P.fly) {       // шаг на плиту или ступень (до 0,6 блока)
    const sx = P.x, sy = P.y, sz = P.z;
    P.x = ox; P.z = oz;
    const up = collide(P, 1, .6); P.y += up;
    const mx2 = collide(P, 0, dx); P.x += mx2;
    const mz2 = collide(P, 2, dz); P.z += mz2;
    P.y += collide(P, 1, -up);
    if (mx2 * mx2 + mz2 * mz2 > mx * mx + mz * mz + 1e-9) { mx = mx2; mz = mz2; } else { P.x = sx; P.y = sy; P.z = sz; }
  }
  if (mx !== dx) P.vx = 0;
  if (mz !== dz) P.vz = 0;
}
function step(dt) {
  P.ox = P.x; P.oy = P.y; P.oz = P.z;
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - JOY.y;
  let s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + JOY.x;
  const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
  const up = keys.Space || TB.up, down = keys.ShiftLeft || keys.ShiftRight || TB.down;
  const sprint = (keys.KeyR || sprintLatch) && f > 0;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  const wx = -sy * f + cy * s, wz = -cy * f - sy * s;          // вперёд (−sin, −cos), вправо (cos, −sin)
  const wet = getB(Math.floor(P.x), Math.floor(P.y + .4), Math.floor(P.z)) === WATER;
  if (P.fly) {
    const sp = sprint ? 22 : 11, k = Math.min(1, dt * 10);
    P.vx += (wx * sp - P.vx) * k; P.vz += (wz * sp - P.vz) * k;
    P.vy += (((up ? 1 : 0) - (down ? 1 : 0)) * (sprint ? 14 : 8) - P.vy) * k;
  } else {
    const sp = down ? 1.4 : sprint ? 5.6 : 4.3, k = Math.min(1, dt * (P.ground ? 14 : wet ? 6 : 3));
    P.vx += (wx * sp - P.vx) * k; P.vz += (wz * sp - P.vz) * k;
    if (wet) {                                                  // плавание
      P.vy = (P.vy - 10 * dt) * Math.pow(.25, dt);
      if (up) P.vy = Math.min(P.vy + 30 * dt, 3.4);
      P.vy = Math.max(P.vy, -4);
    } else {
      P.vy = Math.max(P.vy - 28 * dt, -60);
      if (up && P.ground) { P.vy = 8.6; P.ground = false; }
    }
  }
  move(P.vx * dt, P.vy * dt, P.vz * dt);
  if (P.fly && P.ground) P.fly = false;                         // приземлился — полёт выключается
  if (P.x < PW) { P.x = PW; P.vx = 0; } else if (P.x > W - PW) { P.x = W - PW; P.vx = 0; }
  if (P.z < PW) { P.z = PW; P.vz = 0; } else if (P.z > W - PW) { P.z = W - PW; P.vz = 0; }
  if (P.y > H + 24) { P.y = H + 24; P.vy = 0; }
  if (P.y < -20) { const sp = spawnPoint(); P.x = sp[0]; P.y = sp[1]; P.z = sp[2]; P.vx = P.vy = P.vz = 0; P.ox = P.x; P.oy = P.y; P.oz = P.z; }
  stepMobs(dt);
}
function toggleFly() { P.fly = !P.fly; P.vy = 0; updFly(); KuArcade.toast(P.fly ? 'Полёт включён' : 'Полёт выключен', 'top', 1200); }
