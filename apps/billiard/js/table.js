'use strict';
// === ШАР ===
// Координаты стола: x — вдоль стола, y — поперёк (вниз на экране), z — вниз, в сукно.
// q — ориентация шара (кватернион): по ней рисуются номера, которые катятся вместе с шаром.
function randomQuat() {
  const u1 = Math.random(), u2 = Math.random() * 2 * Math.PI, u3 = Math.random() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
}
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
                        a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const qaxis = (x, y, z, a) => [Math.cos(a / 2), x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2)];
// Шар в пирамиде: номер смотрит вверх (как выставляют маркёры), повёрнут как попало и чуть наклонён
function rackQuat() {
  const up = qaxis(0, 1, 0, Math.PI / 2);                    // ось номера (+X шара) → к камере (−Z)
  const spin = qaxis(0, 0, 1, Math.random() * 2 * Math.PI);  // поворот номера в плоскости стола
  const t = Math.random() * 2 * Math.PI, tilt = qaxis(Math.cos(t), Math.sin(t), 0, Math.random() * 0.35);
  return qmul(tilt, qmul(spin, up));
}
class Ball {
  constructor(x, y, number) {
    this.number = number;                  // 0 — жёлтый биток, 1…15 — белые с номерами
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;              // скорость, мм/с
    this.wx = 0; this.wy = 0; this.wz = 0; // угловая скорость, рад/с
    this.active = true; this.sleep = true;
    this.q = randomQuat();
  }
}
function stopBall(b) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.sleep = true; }
// поворот вектора кватернионом и интегрирование ориентации: q' = q + ½·(0,ω)⊗q·h
function qrot(q, vx, vy, vz) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}
function qintegrate(q, wx, wy, wz, h) {
  const w = q[0], x = q[1], y = q[2], z = q[3], k = 0.5 * h;
  const nw = w + k * (-wx * x - wy * y - wz * z);
  const nx = x + k * (wx * w + wy * z - wz * y);
  const ny = y + k * (wy * w + wz * x - wx * z);
  const nz = z + k * (wz * w + wx * y - wy * x);
  const n = 1 / Math.sqrt(nw * nw + nx * nx + ny * ny + nz * nz);
  q[0] = nw * n; q[1] = nx * n; q[2] = ny * n; q[3] = nz * n;
}

// === ГЕОМЕТРИЯ СТОЛА ===
// Резина бортов и губки луз — «капсулы» (отрезок + радиус скругления NOSE_R): так носы губок
// получаются круглыми, как у настоящей резины. Стенки губок слегка расходятся вглубь лузы.
// Шар падает, когда его центр ушёл за кромку плиты — она в паре миллиметров за линией створа
// (между остриями губок). Если шар коснулся губки уже за кромкой — он всё равно проваливается.
const CQ = (CORNER_OP + 2 * NOSE_R) / Math.SQRT2 - NOSE_R;   // угол поля → ось губки угловой лузы вдоль борта
const MH = MIDDLE_OP / 2 + NOSE_R;                           // полуширина средней лузы по осям губок
const JAW_DIV_C = 8 * Math.PI / 180, JAW_DIV_M = 14 * Math.PI / 180;   // развал стенок губок (угловые / средние)
const SHELF = 2;                                             // кромка плиты за линией створа, мм
let cushionSections = [];                                    // для отрисовки резины
function addWall(ax, ay, bx, by, jaw) {
  const dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy);
  walls.push({ ax, ay, bx, by, dx: dx / len, dy: dy / len, len, r: NOSE_R, jaw: !!jaw });
}
// стенка губки: из острия j по оси лузы f0, развёрнутой от канала (c0 — нормаль в канал) на угол div, до дерева
function jawFacing(j, f0, c0, div, back) {
  const cs = Math.cos(div), sn = Math.sin(div);
  const f = [f0[0] * cs - c0[0] * sn, f0[1] * cs - c0[1] * sn];
  const c = [c0[0] * cs + f0[0] * sn, c0[1] * cs + f0[1] * sn];
  const depth = -(f[0] * back[0] + f[1] * back[1]);          // скорость ухода к дереву вдоль «вглубь борта»
  const L = (CUSHION_W - NOSE_R) / depth;
  addWall(j[0], j[1], j[0] + f[0] * L, j[1] + f[1] * L, true);
  return { j, f, c, L, w: walls[walls.length - 1] };
}
function buildTable() {
  walls = []; pockets = []; cushionSections = [];
  const W = TABLE_W, H = TABLE_H, rw = NOSE_R;
  const S2 = Math.SQRT1_2;
  const jaw = {};                                            // точки губок по именам для бортов
  // угловые лузы: (cx, cy) — угол поля, (sx, sy) — направление внутрь стола
  [['tl', 0, 0, 1, 1], ['tr', W, 0, -1, 1], ['bl', 0, H, 1, -1], ['br', W, H, -1, -1]].forEach(([id, cx, cy, sx, sy]) => {
    const o = [-sx * S2, -sy * S2];                          // ось лузы наружу
    const A = [cx + sx * CQ, cy - sy * rw];                  // губка на длинном борту
    const B = [cx - sx * rw, cy + sy * CQ];                  // губка на коротком борту
    jaw[id + 'A'] = jawFacing(A, o, [-sx * S2, sy * S2], JAW_DIV_C, [0, sy]);
    jaw[id + 'B'] = jawFacing(B, o, [sx * S2, -sy * S2], JAW_DIV_C, [sx, 0]);
    const a = jaw[id + 'A'], b = jaw[id + 'B'];
    const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], k = SHELF + HOLE_R;
    // полка лузы (сукно створа) — для отрисовки: от края поля до дерева между стенками губок
    const mouth = [[A[0] - o[0] * rw, A[1] - o[1] * rw], [A[0] + a.f[0] * a.L, A[1] + a.f[1] * a.L],
                   [B[0] + b.f[0] * b.L, B[1] + b.f[1] * b.L], [B[0] - o[0] * rw, B[1] - o[1] * rw]];
    pockets.push({ hx: M[0] + o[0] * k, hy: M[1] + o[1] * k, hr: HOLE_R, corner: true, ax: o[0], ay: o[1], id, mouth,
                   mx: M[0], my: M[1], halfw: CORNER_OP / 2 + 30 });
  });
  // средние лузы
  [['tm', W / 2, 0, 1], ['bm', W / 2, H, -1]].forEach(([id, cx, cy, sy]) => {
    const A = [cx - MH, cy - sy * rw], B = [cx + MH, cy - sy * rw];
    jaw[id + 'A'] = jawFacing(A, [0, -sy], [1, 0], JAW_DIV_M, [0, sy]);
    jaw[id + 'B'] = jawFacing(B, [0, -sy], [-1, 0], JAW_DIV_M, [0, sy]);
    jaw[id + 'A'].w.mid = jaw[id + 'B'].w.mid = true;      // губки средней лузы (для правила средней линии)
    const a = jaw[id + 'A'], b = jaw[id + 'B'], k = SHELF + HOLE_R;
    const mouth = [[A[0], A[1] + sy * rw], [A[0] + a.f[0] * a.L, A[1] + a.f[1] * a.L],
                   [B[0] + b.f[0] * b.L, B[1] + b.f[1] * b.L], [B[0], B[1] + sy * rw]];
    pockets.push({ hx: cx, hy: cy - sy * (rw + k), hr: HOLE_R, corner: false, ax: 0, ay: -sy, id, mouth,
                   mx: cx, my: cy - sy * rw, halfw: MIDDLE_OP / 2 + 30 });
  });
  // борта между лузами: [губка 1, губка 2, нормаль внутрь стола]; sec — номер борта (губки — часть своего борта):
  // 0, 1 — верхний длинный (левая и правая половины), 2, 3 — нижний, 4 — короткий у дома, 5 — дальний короткий
  const sec = (a, b, n) => {
    addWall(a.j[0], a.j[1], b.j[0], b.j[1], false);
    walls[walls.length - 1].sec = a.w.sec = b.w.sec = cushionSections.length;
    cushionSections.push({ a, b, n });
  };
  sec(jaw.tlA, jaw.tmA, [0, 1]); sec(jaw.tmB, jaw.trA, [0, 1]);
  sec(jaw.blA, jaw.bmA, [0, -1]); sec(jaw.bmB, jaw.brA, [0, -1]);
  sec(jaw.tlB, jaw.blB, [1, 0]); sec(jaw.trB, jaw.brB, [-1, 0]);
}
