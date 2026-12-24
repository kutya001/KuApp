'use strict';
// === ФИЗИКА ===
// Скорость битка от доли силы: мягкие удары точнее (степень 1.7)
const shotSpeed = p => V_MIN + (V_MAX - V_MIN) * Math.pow(Math.max(0, Math.min(1, p)), 1.7);
// Удар кием. Импульс P = m·v0 идёт вдоль кия, наклонённого вниз на elev; точка удара смещена
// на a вправо и up вверх (до 0.5R, дальше — кикс). Шар получает горизонтальную часть импульса
// (вертикальную принимает стол), вращение ω = r × J / I = (P/I)·(a·u − up·s), где s — вправо,
// f — вдоль кия, u = s × f. Без наклона это накат/оттяжка и боковой винт; с наклоном боковой
// винт закручивает шар вокруг наклонной оси — сукно уводит его по дуге (массе).
function applyCue(b, dx, dy, v0, spin, elev) {
  const ce = Math.cos(elev || 0), se = Math.sin(elev || 0);
  const a = spin.x * 0.5 * R, up = -spin.y * 0.5 * R;
  const fx = dx * ce, fy = dy * ce, fz = se, sx = -dy, sy = dx;
  const ux = sy * fz, uy = -sx * fz, uz = sx * fy - sy * fx;
  const k = 5 * v0 / (2 * R * R);
  b.vx = dx * v0 * ce; b.vy = dy * v0 * ce;
  b.wx = k * (a * ux - up * sx); b.wy = k * (a * uy - up * sy); b.wz = k * a * uz;
}

// Движение шара по сукну за время h: точное решение для скольжения и качения
function moveBall(b, h) {
  let t = h;
  let ux = b.vx + R * b.wy, uy = b.vy - R * b.wx;            // скорость точки касания с сукном
  const s = Math.sqrt(ux * ux + uy * uy);
  if (s > 0.5) {                                             // скольжение
    const a = MU_SLIDE * GRAV, tr = 2 * s / (7 * a);
    const tau = tr < t ? tr : t, ex = ux / s, ey = uy / s;
    const dvx = -a * ex * tau, dvy = -a * ey * tau;
    b.x += (b.vx + dvx * 0.5) * tau; b.y += (b.vy + dvy * 0.5) * tau;
    b.vx += dvx; b.vy += dvy;
    const k = 2.5 * a / R * tau;
    b.wx += k * ey; b.wy -= k * ex;
    if (tr <= t) { b.wx = b.vy / R; b.wy = -b.vx / R; }      // перешёл в чистое качение
    t -= tau;
  } else { b.wx = b.vy / R; b.wy = -b.vx / R; }
  if (t > 0) {                                               // качение с сопротивлением
    const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (v > 0) {
      const a = MU_ROLL * GRAV, ts = v / a, tau = ts < t ? ts : t, nv = v - a * tau;
      const m = (v + nv) * 0.5 * tau / v;
      b.x += b.vx * m; b.y += b.vy * m;
      const f = nv / v; b.vx *= f; b.vy *= f;
      b.wx = b.vy / R; b.wy = -b.vx / R;
    }
  }
  if (b.wz !== 0) { const d = SPIN_DECEL * h; b.wz = b.wz > d ? b.wz - d : (b.wz < -d ? b.wz + d : 0); }
  if (b.q) qintegrate(b.q, b.wx, b.wy, b.wz, h);
  // остановка: сам шар почти стоит И точка касания не проскальзывает (иначе это разворот при оттяжке)
  if (b.vx * b.vx + b.vy * b.vy < 4 && b.wz * b.wz < 0.09) {
    const sx = b.vx + R * b.wy, sy = b.vy - R * b.wx;
    if (sx * sx + sy * sy < 4) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.sleep = true; }
  }
}

// Удар двух шаров: нормальный импульс с восстановлением + трение в точке контакта (отброс, винт)
function impactBalls(a, b, nx, ny, vn) {
  const m = BALL_M, Jn = (1 + E_BALL) * vn * m * 0.5;
  a.vx -= Jn * nx / m; a.vy -= Jn * ny / m; b.vx += Jn * nx / m; b.vy += Jn * ny / m;
  // скорости точек контакта: v + ω × r (r = +R·n у первого шара, −R·n у второго)
  const ax = a.vx - R * a.wz * ny, ay = a.vy + R * a.wz * nx, az = R * (a.wx * ny - a.wy * nx);
  const bx = b.vx + R * b.wz * ny, by = b.vy - R * b.wz * nx, bz = -R * (b.wx * ny - b.wy * nx);
  let rx = ax - bx, ry = ay - by; const rz = az - bz;
  const rn = rx * nx + ry * ny; rx -= rn * nx; ry -= rn * ny;
  // импульс, останавливающий проскальзывание: в плоскости 7/m, по вертикали 5/m (вертикаль держит стол)
  let jx = rx * m / 7, jy = ry * m / 7, jz = rz * m / 5;
  const jm = Math.sqrt(jx * jx + jy * jy + jz * jz), jmax = MU_BALL * Jn;
  if (jm > jmax) { const f = jmax / jm; jx *= f; jy *= f; jz *= f; }
  a.vx -= jx / m; a.vy -= jy / m; b.vx += jx / m; b.vy += jy / m;
  const kI = R * INV_I;
  const cx = ny * jz, cy = -nx * jz, cz = nx * jy - ny * jx;  // n × j
  a.wx -= kI * cx; a.wy -= kI * cy; a.wz -= kI * cz;
  b.wx -= kI * cx; b.wy -= kI * cy; b.wz -= kI * cz;
}

function collideBalls(list, ev) {
  const n = list.length, D = 2 * R;
  for (let i = 0; i < n; i++) {
    const a = list[i]; if (!a.active) continue;
    for (let j = i + 1; j < n; j++) {
      const b = list[j]; if (!b.active || (a.sleep && b.sleep)) continue;
      let dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= D * D) continue;
      const rvx = a.vx - b.vx, rvy = a.vy - b.vy;
      const app = rvx * dx + rvy * dy;                       // > 0 — сближаются
      if (app > 0) {
        // откат к точному моменту касания: |Δ + rv·τ| = D
        const A = rvx * rvx + rvy * rvy, B = 2 * app, C = d2 - D * D;
        let tau = A > 1e-9 ? (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A) : 0;
        if (!(tau >= 0) || tau > SUBSTEP * 2) tau = 0;
        a.x -= a.vx * tau; a.y -= a.vy * tau; b.x -= b.vx * tau; b.y -= b.vy * tau;
        dx = b.x - a.x; dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-9, nx = dx / d, ny = dy / d;
        const vn = rvx * nx + rvy * ny;
        if (vn > 0) {
          impactBalls(a, b, nx, ny, vn);
          a.sleep = b.sleep = false;
          ev.hit(a, b, vn);
        }
        a.x += a.vx * tau; a.y += a.vy * tau; b.x += b.vx * tau; b.y += b.vy * tau;
        dx = b.x - a.x; dy = b.y - a.y;
      }
      // раздвинуть остаточное перекрытие (без изменения скоростей)
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < D) {
        const nx = d > 1e-9 ? dx / d : 1, ny = d > 1e-9 ? dy / d : 0, ov = (D - d) * 0.5;
        a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
      }
    }
  }
}

// Удар о борт/губку: нормаль точки удара наклонена (нос резины выше центра шара)
function cushionImpact(b, nx, ny, vn, w, ev) {
  const m = BALL_M, s = CUSH_S, c = CUSH_C;
  const e = Math.max(0.6, 0.83 - 0.02 * vn / 1000);           // сильный удар — резина «мягче»
  const Jn = (1 + e) * m * vn / c;
  const rcx = -R * c * nx, rcy = -R * c * ny, rcz = -R * s;  // точка удара относительно центра
  const vcx = b.vx + (b.wy * rcz - b.wz * rcy);
  const vcy = b.vy + (b.wz * rcx - b.wx * rcz);
  const vcz = b.wx * rcy - b.wy * rcx;
  // касательные: t1 — вдоль борта, t2 — «вертикальная» в плоскости нормали
  const s1 = -vcx * ny + vcy * nx;
  const s2 = -s * (vcx * nx + vcy * ny) + c * vcz;
  let j1 = -s1 * m / 3.5, j2 = -s2 * m / (s * s + 2.5);
  const jm = Math.sqrt(j1 * j1 + j2 * j2), jmax = MU_CUSHION * Jn;
  if (jm > jmax) { const f = jmax / jm; j1 *= f; j2 *= f; }
  const Jx = Jn * c * nx - j1 * ny - j2 * s * nx;
  const Jy = Jn * c * ny + j1 * nx - j2 * s * ny;
  const Jz = Jn * s + j2 * c;                                // уходит в стол, но даёт момент
  b.vx += Jx / m; b.vy += Jy / m;
  b.wx += (rcy * Jz - rcz * Jy) * INV_I;
  b.wy += (rcz * Jx - rcx * Jz) * INV_I;
  b.wz += (rcx * Jy - rcy * Jx) * INV_I;
  ev.wall(b, vn, w.jaw, w);
}
function collideWalls(b, ev) {
  for (const w of walls) {
    const px = b.x - w.ax, py = b.y - w.ay;
    let t = px * w.dx + py * w.dy; t = t < 0 ? 0 : (t > w.len ? w.len : t);
    const cx = w.ax + w.dx * t, cy = w.ay + w.dy * t;
    let nx = b.x - cx, ny = b.y - cy;
    const d2 = nx * nx + ny * ny, D = R + w.r;
    if (d2 >= D * D) continue;
    const d = Math.sqrt(d2) || 1e-9; nx /= d; ny /= d;
    const vn = -(b.vx * nx + b.vy * ny);
    if (vn > 0) {
      const tau = Math.min((D - d) / vn, SUBSTEP * 2);       // откат к моменту касания
      b.x -= b.vx * tau; b.y -= b.vy * tau;
      cushionImpact(b, nx, ny, vn, w, ev);
      b.sleep = false;
      b.x += b.vx * tau; b.y += b.vy * tau;
    }
    // вытолкнуть, если всё ещё внутри резины
    const qx = b.x - cx, qy = b.y - cy, q2 = qx * qx + qy * qy;
    if (q2 < D * D) { const q = Math.sqrt(q2) || 1e-9; b.x = cx + qx / q * D; b.y = cy + qy / q * D; }
  }
}
// глубина центра шара за линией створа и смещение поперёк оси лузы
function inPocket(p, x, y) {
  const dx = x - p.mx, dy = y - p.my, depth = dx * p.ax + dy * p.ay, lat = dy * p.ax - dx * p.ay;
  return depth > SHELF && lat < p.halfw && lat > -p.halfw;
}
// Луза, в которую упал шар (или null)
function pocketOf(b) {
  for (const p of pockets) if (inPocket(p, b.x, b.y)) return p;
  // страховка: шар каким-то образом оказался за бортом — в ближайшую лузу
  if (b.x < -RAIL_W || b.x > TABLE_W + RAIL_W || b.y < -RAIL_W || b.y > TABLE_H + RAIL_W) {
    let best = pockets[0], bd = Infinity;
    for (const p of pockets) { const ex = b.x - p.hx, ey = b.y - p.hy, d = ex * ex + ey * ey; if (d < bd) { bd = d; best = p; } }
    return best;
  }
  return null;
}
function pocketBall(b, p) {
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  falling.push({ b, p, x: b.x, y: b.y, vx: b.vx, vy: b.vy, t: 0 });
  b.active = false; stopBall(b);
  playSound('pocket', speed);
  handlePocketedBall(b);
}
// Один шаг физики над списком шаров; возвращает, есть ли движущиеся. Одно и то же ядро считает
// и игру, и предпросмотр «полной траектории» (на копии стола) — поэтому предсказание точное.
// ev — обработчики событий: hit(a, b, vn) — соударение шаров, wall(b, vn, jaw) — борт/губка, pocket(b, p) — луза
function physStep(list, h, ev) {
  let awake = false;
  for (const b of list) if (b.active && !b.sleep) { moveBall(b, h); awake = true; }
  if (!awake) return false;
  collideBalls(list, ev);
  for (const b of list) if (b.active && !b.sleep) collideWalls(b, ev);
  for (const b of list) if (b.active && !b.sleep) { const p = pocketOf(b); if (p) ev.pocket(b, p); }
  for (const b of list) if (b.active && !b.sleep) return true;
  return false;
}
const QUIET = { hit() {}, wall() {}, pocket() {} };
// события настоящего удара: звук + судья (он решает, правильный ли удар)
const GAME_EV = {
  hit(a, b, vn) {
    if (a === gameState.selectedBall || b === gameState.selectedBall) gameState.hitOccurred = true;
    if (referee) referee.hit(a, b, vn);
    playSound('hit', vn);
  },
  wall(b, vn, jaw, w) { if (referee) referee.wall(b, w); playSound(jaw ? 'jaw' : 'cushion', vn); },
  pocket(b, p) { if (referee) referee.pocket(b); pocketBall(b, p); }
};
function stepPhysics(h) { const r = physStep(balls, h, GAME_EV); if (referee) referee.step(); return r; }
