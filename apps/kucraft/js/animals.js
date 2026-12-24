'use strict';
/* ═════ Животные: бродят, пасутся, запрыгивают на блоки, убегают от ударов ═════ */
const MAXMOB = 1000, MOB_ACT = 96;                          // предел на мир; дальше MOB_ACT блоков от игрока животные замирают
let mobs = [], tMob = null, rA = 1, lastEgg = 0;            // tMob — животное под прицелом; rA — доля шага для плавной отрисовки
function mkMob(k, x, y, z, yaw) {
  const D = MOB[k];
  return { k, x, y, z, ox: x, oy: y, oz: z, yaw, oyaw: yaw, ty: yaw, vx: 0, vy: 0, vz: 0, hw: D.hw, hh: D.hh,
    st: 0, tm: Math.random() * 3, hurt: 0, flee: 0, hp: 3, ph: 0, oph: 0, sw: 0, head: 0, ohead: 0, ground: false };
}
// из сохранения: [вид, x, y, z, поворот]; испорченные записи пропускаются
function loadMobs(a) {
  mobs = [];
  if (!Array.isArray(a)) return;
  for (const r of a) {
    if (mobs.length >= MAXMOB) break;
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || !MOB[r[0]] || ![r[1], r[2], r[3], r[4]].every(Number.isFinite)) continue;
    mobs.push(mkMob(r[0], clamp(r[1], .5, W - .5), clamp(r[2], 0, H + 10), clamp(r[3], .5, W - .5), r[4] % (Math.PI * 2)));
  }
}
function solidAt(e) {                                       // тело пересекается с твёрдым блоком
  const x0 = e.x - e.hw, x1 = e.x + e.hw, y0 = e.y, y1 = e.y + e.hh, z0 = e.z - e.hw, z1 = e.z + e.hw;
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.floor(y1 - E)); y++)
    for (let z = Math.max(0, Math.floor(z0)); z <= Math.min(W - 1, Math.floor(z1)); z++)
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.floor(x1)); x++) {
        const i = (y * W + z) * W + x, b = blk[i];
        if (!b || !SOLID[b]) continue;
        for (const q of boxesOf(b, met[i]))
          if (x + q[0] < x1 - E && x + q[3] > x0 + E && y + q[1] < y1 - E && y + q[4] > y0 + E && z + q[2] < z1 - E && z + q[5] > z0 + E) return true;
      }
  return false;
}
function safeAhead(m, fx, fz) {                             // впереди опора не глубже 3 блоков и не вода
  const x = Math.floor(m.x + fx * (m.hw + .5)), z = Math.floor(m.z + fz * (m.hw + .5)), y = Math.floor(m.y + .01);
  if (x < 0 || z < 0 || x >= W || z >= W) return false;
  for (let yy = y; yy >= y - 3; yy--) { const b = getB(x, yy, z); if (b === WATER) return false; if (b && SOLID[b]) return true; }
  return false;
}
function stepMobs(dt) {
  const r2 = MOB_ACT * MOB_ACT;
  for (let i = 0; i < mobs.length; i++) {
    const m = mobs[i], dx = m.x - P.x, dz = m.z - P.z, d2 = dx * dx + dz * dz;
    m.ox = m.x; m.oy = m.y; m.oz = m.z; m.oyaw = m.yaw; m.oph = m.ph; m.ohead = m.head;
    if (d2 < r2) mobStep(m, dt, d2);
  }
}
function mobStep(m, dt, d2) {
  const D = MOB[m.k];
  if (m.hurt > 0) m.hurt -= dt;
  if (m.flee > 0 && (m.flee -= dt) <= 0) m.hp = 3;          // успокоилось — снова три удара до исчезновения
  if ((m.tm -= dt) <= 0) {
    const r = Math.random();
    if (m.flee > 0) { m.st = 1; m.tm = .5 + Math.random() * .8; m.ty = m.yaw + (Math.random() - .5) * 1.2; }
    else if (r < .5) { m.st = 0; m.tm = 1 + Math.random() * 4; }
    else if (r < .85) { m.st = 1; m.tm = 1.5 + Math.random() * 4; m.ty = m.yaw + (Math.random() - .5) * 3; }
    else { m.st = 2; m.tm = 1.5 + Math.random() * 2; }   // пасётся: голова вниз
  }
  let da = m.ty - m.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
  m.yaw += clamp(da, -5 * dt, 5 * dt);
  const turning = Math.abs(da) > .3, fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw);
  const wet = getB(Math.floor(m.x), Math.floor(m.y + m.hh * .4), Math.floor(m.z)) === WATER;
  if (m.st === 1 && m.ground && !wet && !turning && !safeAhead(m, fx, fz)) {   // обрыв или вода — развернуться
    m.ty = m.yaw + Math.PI * (.6 + Math.random() * .8); m.st = 0; m.tm = .3 + Math.random() * .5;
  }
  const sp = m.st === 1 ? D.sp * (m.flee > 0 ? 2.3 : 1) : 0, k = Math.min(1, dt * (m.ground ? 10 : wet ? 4 : 1.5));
  m.vx += (fx * sp - m.vx) * k; m.vz += (fz * sp - m.vz) * k;
  if (wet) m.vy = Math.min(m.vy + 22 * dt, 1.6) * Math.pow(.3, dt);        // всплывают
  else m.vy = Math.max(m.vy - 28 * dt, D.fall || -40);                     // курица падает медленно
  if (solidAt(m)) { m.y = Math.min(Math.floor(m.y) + 1, H); m.vy = 0; }    // замуровали блоком — вылезает наверх
  const ox = m.x, oz = m.z, ddx = m.vx * dt, ddy = m.vy * dt, ddz = m.vz * dt;
  const my = collide(m, 1, ddy); m.y += my;
  m.ground = ddy < 0 && my > ddy + 1e-9;
  if (my !== ddy) m.vy = 0;
  const mx = collide(m, 0, ddx); m.x += mx;
  const mz = collide(m, 2, ddz); m.z += mz;
  if ((mx !== ddx || mz !== ddz) && m.st === 1 && !turning) {   // упёрлось: ступенька — запрыгнуть, стена выше — развернуться
    const ax = Math.floor(m.x + fx * (m.hw + .4)), az = Math.floor(m.z + fz * (m.hw + .4)), ay = Math.floor(m.y + .01);
    if (SOLID[getB(ax, ay + 1, az)]) m.ty = m.yaw + Math.PI * (.5 + Math.random());
    else if (m.ground || wet) m.vy = wet ? 6 : 8;
  }
  if (m.x <= m.hw || m.x >= W - m.hw || m.z <= m.hw || m.z >= W - m.hw) {     // край мира — повернуть к центру
    m.x = clamp(m.x, m.hw, W - m.hw); m.z = clamp(m.z, m.hw, W - m.hw);
    m.ty = Math.atan2(-(W / 2 - m.x), -(W / 2 - m.z));
  }
  if (m.y < -10) { m.y = topY(Math.floor(m.x), Math.floor(m.z)) + 1; m.vy = 0; }
  const v = Math.hypot(m.x - ox, m.z - oz) / dt;
  m.sw += (Math.min(1, v / 1.5) - m.sw) * Math.min(1, dt * 8);              // размах шага
  m.ph += v * dt * 5;
  m.head += ((m.st === 2 && m.flee <= 0 ? 1 : 0) - m.head) * Math.min(1, dt * 5);
  if (d2 < 196 && Math.random() < dt / 10) mobVoice(m, Math.sqrt(d2), true);
}
function rayMob(ox, oy, oz, dx, dy, dz, tmax) {             // ближайшее животное на луче ближе tmax
  const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12), lim = (tmax + 2) * (tmax + 2);
  let best = null;
  for (const m of mobs) {
    const cx = m.x - ox, cz = m.z - oz; if (cx * cx + cz * cz > lim) continue;
    let t1 = (m.x - m.hw - ox) * ix, t2 = (m.x + m.hw - ox) * ix, tn = Math.min(t1, t2), tf = Math.max(t1, t2);
    t1 = (m.y - oy) * iy; t2 = (m.y + m.hh - oy) * iy; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2));
    t1 = (m.z - m.hw - oz) * iz; t2 = (m.z + m.hw - oz) * iz; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2));
    if (tf < 0 || tn > tf || tn >= tmax) continue;
    tmax = Math.max(tn, 0); best = m;
  }
  return best;
}
function hitMob(m) {
  const dx = m.x - P.x, dz = m.z - P.z, l = Math.hypot(dx, dz) || 1;
  m.vx = dx / l * 6; m.vz = dz / l * 6; m.vy = 5.5; m.ground = false;
  m.hurt = .3; m.flee = 5; m.st = 1; m.tm = .8; m.ty = Math.atan2(-dx, -dz);   // убегает от игрока
  sfx('hit'); mobVoice(m, 0);
  if (--m.hp <= 0) {
    mobs.splice(mobs.indexOf(m), 1); tMob = null; sfx('break');
    KuArcade.toast(MOB[m.k].name + ' исчезла', 'top', 1200);
  }
}
function placeEgg(h, k) {
  const t = performance.now();
  if (t - lastEgg < 350) return;                            // удержание кнопки не плодит стадо
  if (mobs.length >= MAXMOB) { KuArcade.toast('В мире уже ' + MAXMOB + ' животных — больше нельзя', 'bad top', 2000); return; }
  let x = h.x, y = h.y, z = h.z;
  if (!REPL[h.b]) { const n = FN[h.f]; x += n[0]; y += n[1]; z += n[2]; }
  if (x < 0 || z < 0 || x >= W || z >= W || y < 1 || y >= H || SOLID[getB(x, y, z)]) return;
  const m = mkMob(k, x + .5, y, z + .5, Math.atan2(-(P.x - x - .5), -(P.z - z - .5)));   // смотрит на игрока
  mobs.push(m); lastEgg = t; sfx('place'); mobVoice(m, 0);
}
/* отрисовка: модели собираются каждый кадр в один буфер (треугольники, тот же шейдер, что у блоков) */
let mobArr = new Float32Array(6 * 4096);
const MC = new Float32Array(12), MU = new Float32Array(8), QI = [0, 1, 2, 0, 2, 3];
function drawMobs(ex, ez) {
  if (!mobs.length) return;
  const far = S.dist * 16, f2 = far * far;
  let n = 0;
  for (const m of mobs) {
    const x = m.ox + (m.x - m.ox) * rA, z = m.oz + (m.z - m.oz) * rA;
    if ((x - ex) * (x - ex) + (z - ez) * (z - ez) > f2) continue;
    const y = m.oy + (m.y - m.oy) * rA;
    if (!inFr(x - 1, y, z - 1, x + 1, y + m.hh + .3, z + 1)) continue;
    n = emitMob(m, x, y, z, n);
  }
  if (!n) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, mobBuf); gl.bufferData(gl.ARRAY_BUFFER, mobArr.subarray(0, n * 6), gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
  gl.drawArrays(gl.TRIANGLES, 0, n);
}
function emitMob(m, x, y, z, n) {
  const D = MOB[m.k];
  let da = m.yaw - m.oyaw; da = Math.atan2(Math.sin(da), Math.cos(da));
  const yaw = m.oyaw + da * rA, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const leg = Math.sin(m.oph + (m.ph - m.oph) * rA) * m.sw * .7, head = -.9 * (m.ohead + (m.head - m.ohead) * rA), hurt = m.hurt > 0;
  for (const p of D.parts) {
    if ((n + 36) * 6 > mobArr.length) { const a = new Float32Array(mobArr.length * 2); a.set(mobArr); mobArr = a; }
    const b = p.b, a = p.k === 1 ? head : p.k === 2 ? leg : p.k === 3 ? -leg : 0;
    const py = p.k === 1 ? D.hp[0] : b[4], pz = p.k === 1 ? D.hp[1] : (b[2] + b[5]) / 2, ca = Math.cos(a), sa = Math.sin(a);
    for (let f = 0; f < 6; f++) {
      const C = FC[f], t = f === 5 && p.f >= 0 ? p.f : p.t, tu = t % AT, tv = t / AT | 0, l = hurt ? 2.6 : FSH[f];   // > 1,5 — вспышка от удара
      for (let k = 0; k < 4; k++) {
        const fx = C[k * 3], fy = C[k * 3 + 1], fz = C[k * 3 + 2];
        let lx = fx ? b[3] : b[0], ly = fy ? b[4] : b[1], lz = fz ? b[5] : b[2];
        if (a) { const yy = ly - py, zz = lz - pz; ly = py + yy * ca - zz * sa; lz = pz + yy * sa + zz * ca; }   // наклон головы, шаг ног
        MC[k * 3] = x + lx * cs + lz * sn; MC[k * 3 + 1] = y + ly; MC[k * 3 + 2] = z - lx * sn + lz * cs;           // поворот вокруг вертикали
        let u, v;
        switch (f) {
          case 0: u = 1 - fz; v = 1 - fy; break;
          case 1: u = fz; v = 1 - fy; break;
          case 2: u = fx; v = fz; break;
          case 3: u = fx; v = 1 - fz; break;
          case 4: u = fx; v = 1 - fy; break;
          default: u = 1 - fx; v = 1 - fy;
        }
        MU[k * 2] = (tu + (u ? 1 - EPS : EPS)) / AT; MU[k * 2 + 1] = (tv + (v ? 1 - EPS : EPS)) / AT;
      }
      for (const k of QI) {
        const o = n * 6;
        mobArr[o] = MC[k * 3]; mobArr[o + 1] = MC[k * 3 + 1]; mobArr[o + 2] = MC[k * 3 + 2];
        mobArr[o + 3] = MU[k * 2]; mobArr[o + 4] = MU[k * 2 + 1]; mobArr[o + 5] = l; n++;
      }
    }
  }
  return n;
}
