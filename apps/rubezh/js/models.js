'use strict';
/* Бойцы: одна сетка с костями, один вызов отрисовки; оружие в руках — ещё один. Само оружие и руки игрока — guns.js.
 * Тело лепится в прямой стойке с опущенными руками, лицом в −z. Кости лежат в корне бойца рядом друг с другом (не цепочкой):
 * место и поворот каждой считает steer → apply, колени и локти сгибаются сами, поэтому ступня стоит там, где её поставили, а кисть — на оружии.
 * Варианты снаряжения: 0 штурмовик, 1 разведчик в кепке, 2 поддержка с рюкзаком, 3 стрелок в панаме. */
const Models = (() => {
  const { gun, gunFar, arm, HOLD, knife, material } = Guns;
  const TEAM = [
    { cloth: 0x959a6c, vest: 0x5e6448, helmet: 0x727854, band: 0x3a92ff, pack: 0x6c7050, scarf: 0x8a8468, mask: 0x5c5a44 },
    { cloth: 0x6e6b73, vest: 0x34353b, helmet: 0x45464d, band: 0xff5224, pack: 0x414249, scarf: 0x54484a, mask: 0x36363c },
  ];
  const CLOTH = [0.95, 0, 1], NYLON = [0.92, 0], RUBBER = [0.88, 0], PLASTIC = [0.55, 0.05], METAL = [0.42, 0.6], LENS = [0.06, 0.55], SKIN = [0.56, 0], BAND = [0.7, 0, 0, 0.06];
  const BLACK = 0x2b2d31, LEATHER = 0x4e4030, GLOVE = 0x443e33, FACE = 0xc79a7c, KINDS = 4;
  // Кости и места суставов в прямой стойке
  const HIPS = 0, WAIST = 1, CHEST = 2, HEAD = 3, LEG = [4, 7], ARM = [10, 13], MAG = 16, NADE = 17, BLADE = 18;
  const JOINT = [[0, 0.95, 0], [0, 1.08, 0], [0, 1.22, 0], [0, 1.5, 0]];
  for (const s of [-1, 1]) JOINT.push([s * 0.1, 0.92, 0], [s * 0.1, 0.5, 0], [s * 0.1, 0.09, 0]);
  for (const s of [-1, 1]) JOINT.push([s * 0.19, 1.43, 0], [s * 0.19, 1.15, 0], [s * 0.19, 0.9, 0]);
  JOINT.push([-0.19, 0.9, 0], [-0.19, 0.9, 0], [0.19, 0.9, 0]);
  const THIGH = 0.42, SHIN = 0.41, UPPER = 0.28, FORE = 0.25, { hypot, sin, cos, min, max, abs, sqrt, PI } = Math;

  // ——— Лепка
  const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
  // Поверхность по формуле at(u, v) → [x, y, z]; нормали — по соседним точкам сетки, поэтому складки и скулы ловят свет
  function surf(m, nu, nv, at, mat, tint, bone, o = {}) {
    const c = m.at(0, 0), base = c.p.length / 3, W = nu + 1, Q = [], kind = [0, 1, 2, 3].map((i) => (mat[i] || 0) * 255);
    for (let j = 0; j <= nv; j++) for (let i = 0; i < W; i++) Q.push(at(i / nu, j / nv));
    for (let j = 0; j <= nv; j++) for (let i = 0; i < W; i++) {
      const l = o.open ? max(0, i - 1) : (i + nu - 1) % nu, r = o.open ? min(nu, i + 1) : (i + 1) % nu, A = Q[j * W + l], B = Q[j * W + r], D = Q[max(0, j - 1) * W + i], U = Q[min(nv, j + 1) * W + i], p = Q[j * W + i];
      const ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2], bx = U[0] - D[0], by = U[1] - D[1], bz = U[2] - D[2];
      let x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, n = hypot(x, y, z);
      if (n < 1e-9) { const g = o.cap || [0, 1, 0], q = j ? 1 : -1; x = g[0] * q; y = g[1] * q; z = g[2] * q; n = 1; }
      n *= o.flip ? -1 : 1; c.p.push(p[0], p[1], p[2]); c.n.push(x / n, y / n, z / n); c.u.push(0, 0); c.k.push(...kind);
      c.t.push(...Mesher.rgb(typeof tint === 'function' ? tint(p[0], p[1], p[2]) : tint)); const w = typeof bone === 'function' ? bone(p[0], p[1], p[2]) : bone;
      if (Array.isArray(w)) (c.si.push(w[0], w[2], 0, 0), c.sw.push(w[1], 1 - w[1], 0, 0)); else (c.si.push(w, 0, 0, 0), c.sw.push(1, 0, 0, 0));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * W + i; if (o.flip) c.i.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); else c.i.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  }
  // Плавная кривая через заданные сечения
  function spline(keys, t, out) {
    const k = min(keys.length - 2, max(0, Math.floor(t * (keys.length - 1)))), f = t * (keys.length - 1) - k, a = keys[max(0, k - 1)], b = keys[k], c = keys[k + 1], d = keys[min(keys.length - 1, k + 2)];
    for (let i = 0; i < b.length; i++) out[i] = b[i] + 0.5 * f * (c[i] - a[i] + f * (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i] + f * (3 * (b[i] - c[i]) + d[i] - a[i])));
    return out;
  }
  // Тело по сечениям снизу вверх: [y, середина x, середина z, полуширина, полуглубина]; n — угловатость, fold(угол, y) — складки, front — гуще точек спереди, along — вдоль z (ботинок)
  function stack(m, seg, rows, keys, mat, tint, bone, o = {}) {
    const K = [], e = 2 / (o.n || 2);
    const at = (u, v) => {
      spline(keys, v, K); const a = u * PI * 2 - (o.front || 0) * cos(u * PI * 2), ca = cos(a), sa = sin(a), f = o.fold && v > 0.02 && v < 0.98 ? o.fold(a, K[0]) : 0, rx = max(0.0005, K[3] + f), rz = max(0.0005, K[4] + f);
      const x = K[1] + Math.sign(ca) * abs(ca) ** e * rx, z = K[2] + Math.sign(sa) * abs(sa) ** e * rz; return o.along ? [x, z, -K[0]] : [x, K[0], z + (o.bend || 0) * (x - K[1]) ** 2];
    };
    surf(m, seg, rows, at, mat, tint, bone, { cap: o.along ? [0, 0, -1] : [0, 1, 0], flip: o.flip });
  }
  // Накладка на округлость: углы a0…a1 от «вперёд», выпуклая к середине — щитки, очки, маски, нашивки
  function patch(m, nu, nv, [cx, cz, rx, rz], a0, a1, y0, y1, thick, mat, tint, bone, sharp = 6) {
    surf(m, nu, nv, (u, v) => { const a = a0 + (a1 - a0) * u, r = thick * (1 - abs(2 * u - 1) ** sharp) * (1 - abs(2 * v - 1) ** sharp); return [cx + sin(a) * (rx + r), y0 + (y1 - y0) * v, cz - cos(a) * (rz + r)]; }, mat, tint, bone, { open: true });
  }
  const chain = (bones, joints, soft) => (x, y) => { for (let i = 0; i < joints.length; i++) { const w = smooth((y - joints[i]) / (2 * soft[i]) + 0.5); if (w > 0.999) return bones[i]; if (w > 0.001) return [bones[i], w, bones[i + 1]]; } return bones[bones.length - 1]; };

  const bodies = new Map();
  /* fine — вблизи: до 16 тысяч треугольников; иначе — для дальних бойцов и для теней */
  function bodyGeometry(team, kind, fine) {
    const key = team * 100 + kind * 10 + (fine ? 1 : 0); if (bodies.has(key)) return bodies.get(key);
    const m = new Mesher(), T = TEAM[team], n = (a, b) => (fine ? a : b), seg = n(16, 8);
    const box = (x, y, z, w, h, d, mat, c, bone, o = {}) => m.box(x, y - h / 2, z, w, h, d, mat, c, { bone, ...o, bevel: !fine || min(w, h, d) < 0.0085 ? 0 : o.bevel ?? min(w, h, d) * 0.28 });
    const rod = (P, r, mat, c, bone, sg = n(6, 4)) => m.tube([[...P[0], 0.0004, 0.0004, bone, 1], ...P.map((p) => [p[0], p[1], p[2], p[3] ?? r, p[4] ?? p[3] ?? r, bone, 1]), [...P[P.length - 1].slice(0, 3), 0.0004, 0.0004, bone, 1]], sg, mat, c);
    const ball = (x, y, z, rx, ry, rz, mat, c, bone, sg = n(10, 6)) => { const g = new THREE.SphereGeometry(1, sg, max(4, sg * 0.7 | 0)); m.add(g, new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z), mat, c, { bone, cx: 0, cz: 0 }); g.dispose(); };
    // Мягкая подушка-карман: прямоугольное сечение со скруглением, можно выгнуть по телу
    const pad = (x, y0, y1, z, w0, w1, d, mat, c, bone, o = {}) => { const e = min(0.018, (y1 - y0) * 0.2); stack(m, n(o.seg || 14, 8), n(o.rows || 7, 3), fine ? [[y0, x, z, 0.001, 0.001], [y0, x, z, w0 * 0.42, d * 0.36], [y0 + e, x, z, w0 / 2, d / 2], [(y0 + y1) / 2, x, z, (w0 + w1) / 4, d * 0.53], [y1 - e, x, z, w1 / 2, d / 2], [y1, x, z, w1 * 0.42, d * 0.36], [y1, x, z, 0.001, 0.001]] : [[y0, x, z, 0.001, 0.001], [y0 + 0.002, x, z, w0 * 0.49, d * 0.47], [y1 - 0.002, x, z, w1 * 0.49, d * 0.47], [y1, x, z, 0.001, 0.001]], mat, c, bone, { n: 4.5, bend: o.bend }); };
    const dark = (c, k) => ((((c >> 16) & 255) * k) << 16) | ((((c >> 8) & 255) * k) << 8) | ((c & 255) * k);
    // Складки ткани собираются у суставов: [высота, размах, глубина]
    const folds = (list, ph) => (fine ? (a, y) => { let f = 0.0012 * sin(y * 70 + 2.2 * sin(a + ph) + a * 2); for (const [at, w, d] of list) { const k = (y - at) / w; if (k * k < 6) f += d * Math.exp(-k * k) * sin((y - at) * 118 + 1.9 * sin(a * 1 + ph + at * 9) + 0.8 * sin(a * 2 - ph)); } return f; } : null);

    // ——— Ноги: штаны, наколенники, ботинки
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, x = s * 0.102, [hip, knee, foot] = [LEG[i], LEG[i] + 1, LEG[i] + 2], w = chain([HIPS, hip, knee], [0.915, 0.5], [0.05, 0.055]);
      stack(m, seg, n(24, 11), [[0.145, x, 0.004, 0.044, 0.05], [0.165, x, 0.004, 0.056, 0.063], [0.205, x, 0.007, 0.068, 0.075], [0.25, x, 0.012, 0.065, 0.073], [0.34, x, 0.016, 0.067, 0.078], [0.43, x, 0.006, 0.067, 0.076], [0.5, x, -0.008, 0.069, 0.077], [0.57, x, -0.008, 0.073, 0.081], [0.7, x, -0.003, 0.087, 0.097], [0.83, s * 0.1, 0.002, 0.098, 0.112], [0.92, s * 0.094, 0.006, 0.096, 0.114], [0.97, s * 0.08, 0.006, 0.06, 0.08]], CLOTH, T.cloth, w, { fold: folds([[0.24, 0.05, 0.005], [0.49, 0.09, 0.0045], [0.84, 0.08, 0.005]], s) });
      patch(m, n(10, 4), n(8, 2), [x, -0.004, 0.066, 0.072], -1.1, 1.1, 0.42, 0.55, 0.027, RUBBER, dark(T.vest, 0.85), w, 4); if (fine) patch(m, 6, 5, [x, 0.0, 0.078, 0.1], -0.55, 0.55, 0.45, 0.52, 0.008, PLASTIC, BLACK, w, 4);
      if (fine) for (const y of [0.437, 0.548]) stack(m, 14, 3, [[y - 0.011, x, 0, 0.066, 0.074], [y - 0.009, x, 0, 0.0755, 0.0845], [y + 0.009, x, 0, 0.0765, 0.0855], [y + 0.011, x, 0, 0.066, 0.074]], NYLON, BLACK, w);
      // ботинок: голенище, носок, подошва
      stack(m, n(14, 7), n(7, 3), [[0.06, x, -0.004, 0.043, 0.05], [0.1, x, 0, 0.044, 0.052], [0.15, x, 0.006, 0.046, 0.052], [0.19, x, 0.008, 0.05, 0.056], [0.215, x, 0.008, 0.048, 0.054]], RUBBER, LEATHER, chain([knee, foot], [0.105], [0.035]));
      stack(m, n(12, 7), n(11, 5), [[-0.082, x, 0.052, 0.001, 0.001], [-0.078, x, 0.055, 0.03, 0.036], [-0.05, x, 0.063, 0.043, 0.05], [0.0, x, 0.068, 0.045, 0.055], [0.05, x, 0.062, 0.046, 0.048], [0.1, x, 0.048, 0.049, 0.034], [0.15, x, 0.041, 0.046, 0.028], [0.178, x, 0.036, 0.034, 0.02], [0.188, x, 0.034, 0.001, 0.001]], RUBBER, LEATHER, foot, { along: true, n: 2.3 });
      stack(m, n(16, 8), n(4, 2), [[0.0, x, -0.055, 0.001, 0.001], [0.001, x, -0.055, 0.047, 0.13], [0.014, x, -0.055, 0.052, 0.137], [0.029, x, -0.055, 0.051, 0.136], [0.032, x, -0.055, 0.044, 0.128]], RUBBER, 0x232120, foot, { n: 2.9 });
      if (fine) { for (let q = 0; q < 5; q++) box(x, 0.112 - q * 0.0086, -0.052 - q * 0.0155, 0.052 - q * 0.002, 0.006, 0.007, NYLON, 0x1f1c19, foot, { pitch: 0.5, bevel: 0.002 }); box(x, 0.02, 0.055, 0.1, 0.012, 0.03, RUBBER, 0x1a1918, foot); }
      if (fine && kind !== 1) { pad(x + s * 0.088, 0.62, 0.77, 0.005, 0.035, 0.035, 0.13, CLOTH, T.cloth, hip, { seg: 12, rows: 6 }); box(x + s * 0.1, 0.765, 0.005, 0.026, 0.036, 0.135, CLOTH, dark(T.cloth, 0.86), hip); }      // карман на бедре
    }
    // ——— Корпус: куртка, ремень, бронежилет
    const spine = chain([HEAD, CHEST, WAIST, HIPS], [1.525, 1.2, 1.045], [0.035, 0.07, 0.06]);
    stack(m, n(24, 10), n(25, 12), [[0.79, 0, 0.012, 0.03, 0.045], [0.835, 0, 0.01, 0.115, 0.1], [0.9, 0, 0.012, 0.168, 0.124], [0.97, 0, 0.008, 0.174, 0.126], [1.05, 0, 0.0, 0.163, 0.117], [1.13, 0, -0.004, 0.161, 0.113], [1.23, 0, -0.005, 0.17, 0.118], [1.33, 0, -0.002, 0.181, 0.122], [1.4, 0, 0.006, 0.176, 0.11], [1.445, 0, 0.013, 0.14, 0.09], [1.475, 0, 0.013, 0.088, 0.073], [1.5, 0, 0.01, 0.064, 0.066], [1.54, 0, 0.004, 0.055, 0.059], [1.59, 0, 0, 0.053, 0.056]],
      CLOTH, (x, y) => (y > 1.5 && kind !== 3 ? (kind === 1 ? FACE : T.mask) : T.cloth), spine, { fold: folds([[1.02, 0.06, 0.005], [0.88, 0.05, 0.003]], 0.7) });
    stack(m, n(24, 10), n(4, 3), [[0.975, 0, 0.006, 0.168, 0.12], [0.978, 0, 0.006, 0.184, 0.137], [1.02, 0, 0.004, 0.181, 0.134], [1.023, 0, 0.004, 0.164, 0.118]], NYLON, 0x2c2a26, HIPS);
    const wrap = (y) => (y < 1.14 ? [WAIST, 0.75, CHEST] : CHEST), V = T.vest, VD = dark(V, 0.8);
    stack(m, n(24, 10), n(6, 3), [[1.075, 0, -0.002, 0.16, 0.112], [1.078, 0, -0.002, 0.179, 0.13], [1.15, 0, -0.003, 0.18, 0.132], [1.235, 0, -0.004, 0.187, 0.135], [1.24, 0, -0.004, 0.168, 0.117]], NYLON, V, (x, y) => wrap(y));      // пояс жилета
    pad(0, 1.07, 1.415, -0.118, 0.292, 0.2, 0.066, NYLON, V, CHEST, { bend: 1.5, seg: 18, rows: 7 }); pad(0, 1.07, 1.43, 0.118, 0.3, 0.21, 0.064, NYLON, V, CHEST, { bend: -1.3, seg: 18, rows: 7 });
    for (const s of [-1, 1]) { const S = [[s * 0.086, 1.375, -0.137, 0.008, 0.026], [s * 0.1, 1.43, -0.098, 0.011, 0.031], [s * 0.108, 1.472, -0.035, 0.012, 0.034], [s * 0.108, 1.477, 0.03, 0.012, 0.034], [s * 0.1, 1.445, 0.095, 0.011, 0.031], [s * 0.09, 1.385, 0.135, 0.008, 0.026]]; rod(S, 0, NYLON, VD, CHEST, n(10, 5)); }
    if (fine) { for (let i = 0; i < 4; i++) box(0, 1.262 + i * 0.03, -0.153, 0.215 - i * 0.008, 0.013, 0.006, NYLON, VD, CHEST, { bevel: 0.002 }); for (let i = 0; i < 3; i++) box(0, 1.13 + i * 0.034, 0.152, 0.25, 0.013, 0.006, NYLON, VD, CHEST, { bevel: 0.002 }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) patch(m, 6, 2, [0, -0.003, 0.181, 0.133], s * 1.57 - 0.55, s * 1.57 + 0.55, 1.098 + i * 0.042, 1.112 + i * 0.042, 0.004, NYLON, VD, [WAIST, 0.5, CHEST]); }
    // подсумки с магазинами: по-своему у каждого варианта
    const pouch = (x, y, z, w, h, d, c, b, o = {}) => { box(x, y, z, w, h, d, NYLON, c, b, { bevel: fine ? 0.011 : 0, ...o }); if (fine) box(x, y + h * 0.36, z - Math.sign(-z) * 0.002, w * 1.05, h * 0.3, d * 1.08, NYLON, dark(c, 0.85), b, { bevel: 0.008, ...o }); };
    const clip = (x, y, z, b) => { box(x, y, z, 0.062, 0.05, 0.024, [0.5, 0.25], 0x3c3e42, b); if (fine) box(x, y + 0.02, z - 0.001, 0.066, 0.01, 0.027, PLASTIC, BLACK, b); };
    if (kind === 2) for (const s of [-1, 1]) pouch(s * 0.077, 1.135, -0.175, 0.132, 0.14, 0.07, T.pack, CHEST, { yaw: -s * 0.18 });
    else for (let i = -1; i < 2; i++) { clip(i * 0.082, 1.225, -0.166 + abs(i) * 0.012, CHEST); box(i * 0.082, 1.135, -0.168 + abs(i) * 0.012, 0.075, 0.135, 0.042, NYLON, i ? T.pack : V, CHEST, { bevel: fine ? 0.01 : 0, yaw: -i * 0.22 }); if (fine) box(i * 0.082, 1.165, -0.19 + abs(i) * 0.012, 0.078, 0.014, 0.006, NYLON, BLACK, CHEST, { bevel: 0.002, yaw: -i * 0.22 }); }
    for (const s of [-1, 1]) pouch(s * 0.19, 1.13, -0.06, 0.05, 0.12, 0.085, T.pack, [WAIST, 0.5, CHEST, 0.5]);
    pouch(-0.185, 0.945, -0.05, 0.05, 0.12, 0.1, T.pack, HIPS); pouch(-0.12, 0.96, 0.135, 0.11, 0.1, 0.06, V, HIPS); pouch(0.1, 0.965, 0.14, 0.09, 0.09, 0.05, T.pack, HIPS);
    box(0, 1.345, -0.157, 0.15, 0.062, 0.014, NYLON, VD, CHEST); box(0.0, 1.35, -0.166, 0.105, 0.036, 0.008, BAND, T.band, CHEST, { bevel: 0.002 });      // нашивка на груди
    if (kind !== 3) { box(-0.125, 1.31, -0.145, 0.05, 0.115, 0.036, PLASTIC, BLACK, CHEST, { yaw: 0.3 }); rod([[-0.138, 1.36, -0.14], [-0.15, 1.5, -0.11], [-0.155, 1.6, -0.06]], 0.0032, RUBBER, 0x1c1d20, CHEST, 5); }      // рация
    if (fine) { box(0.118, 1.37, -0.128, 0.026, 0.09, 0.02, PLASTIC, 0x3a3c40, CHEST, { yaw: -0.3 }); box(0.118, 1.31, -0.138, 0.03, 0.05, 0.026, NYLON, BLACK, CHEST, { yaw: -0.3 }); for (const s of [-1, 1]) box(s * 0.096, 1.4, -0.128, 0.05, 0.022, 0.014, PLASTIC, BLACK, CHEST, { pitch: 0.6, bevel: 0.004 }); rod([[-0.13, 1.36, -0.135], [-0.1, 1.45, -0.1], [-0.088, 1.52, -0.02], [-0.088, 1.575, 0.01]], 0.0035, RUBBER, 0x1c1d20, CHEST, 5); }
    // кобура на правом бедре
    if (kind !== 1) { const h = LEG[1]; box(0.197, 0.76, 0.0, 0.03, 0.17, 0.062, PLASTIC, BLACK, h); box(0.205, 0.852, 0.022, 0.026, 0.07, 0.036, [0.6, 0.1], 0x3a3c40, h, { pitch: -0.3 }); if (fine) for (const y of [0.7, 0.755]) stack(m, 14, 3, [[y - 0.012, 0.102, 0, 0.08, 0.092], [y - 0.01, 0.102, 0, 0.098, 0.109], [y + 0.01, 0.102, 0, 0.1, 0.111], [y + 0.012, 0.102, 0, 0.08, 0.092]], NYLON, BLACK, h); }
    // спина: рюкзак или плоская укладка; знак команды — на самом видном месте
    let back = 0.152;
    if (kind === 2) { back = 0.33; pad(0, 1.06, 1.46, 0.235, 0.32, 0.27, 0.185, CLOTH, T.pack, CHEST, { seg: 20, rows: 9 }); pad(0, 1.4, 1.5, 0.225, 0.3, 0.27, 0.19, NYLON, dark(T.pack, 0.85), CHEST); for (const s of [-1, 1]) pouch(s * 0.172, 1.18, 0.235, 0.06, 0.2, 0.12, T.pack, CHEST); rod([[-0.17, 1.045, 0.24], [0.17, 1.045, 0.24]], 0.056, CLOTH, T.cloth, CHEST, n(14, 7)); if (fine) { box(0, 1.2, 0.335, 0.2, 0.17, 0.035, NYLON, dark(T.pack, 0.85), CHEST, { bevel: 0.012 }); for (const s of [-1, 1]) { box(s * 0.09, 1.28, 0.332, 0.022, 0.4, 0.008, NYLON, BLACK, CHEST, { bevel: 0.002 }); rod([[s * 0.11 - 0.01, 1.045, 0.24], [s * 0.11 + 0.01, 1.045, 0.24]], 0.0585, NYLON, BLACK, CHEST, 14); } } }
    if (kind === 3) { back = 0.262; pad(0, 1.1, 1.42, 0.2, 0.25, 0.21, 0.115, CLOTH, T.pack, CHEST, { seg: 18, rows: 8 }); pad(0, 1.12, 1.25, 0.265, 0.18, 0.17, 0.035, NYLON, V, CHEST); rod([[-0.15, 1.445, 0.185], [0.15, 1.445, 0.185]], 0.045, CLOTH, T.scarf, CHEST, n(12, 7)); }
    if (kind === 1) { back = 0.19; pad(0, 1.12, 1.41, 0.165, 0.2, 0.15, 0.05, NYLON, T.pack, CHEST, { bend: -1 }); if (fine) rod([[0.05, 1.41, 0.17], [0.1, 1.475, 0.08], [0.11, 1.48, -0.04], [0.1, 1.38, -0.15], [0.09, 1.33, -0.16]], 0.006, RUBBER, 0x24262a, CHEST, 6); }
    if (kind === 0) for (const s of [-1, 1]) pouch(s * 0.075, 1.16, 0.17, 0.11, 0.13, 0.05, T.pack, CHEST);
    const by = kind === 2 ? 1.345 : 1.33; box(0, by, back + 0.003, 0.17, 0.06, 0.008, BAND, T.band, CHEST, { bevel: 0.002 }); if (fine) box(0, by, back, 0.184, 0.074, 0.008, NYLON, BLACK, CHEST, { bevel: 0.002 });

    // ——— Руки: рукава, налокотники, перчатки
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, x = s * 0.19, [up, fore, wrist] = [ARM[i], ARM[i] + 1, ARM[i] + 2], w = chain([CHEST, up, fore], [1.478, 1.15], [0.022, 0.045]), bare = kind === 1;
      const P = [[1.095, x, 0.0, 0.049, 0.051], [1.15, x, 0.003, 0.049, 0.052], [1.2, x, 0.0, 0.05, 0.053], [1.28, x + s * 0.004, 0, 0.055, 0.059], [1.36, x + s * 0.007, 0.001, 0.061, 0.066], [1.42, x + s * 0.002, 0.003, 0.063, 0.07], [1.46, x - s * 0.018, 0.005, 0.05, 0.06], [1.482, x - s * 0.04, 0.006, 0.02, 0.03]], f = folds([[1.15, 0.07, 0.0042], [1.4, 0.06, 0.0035]], s * 2);
      if (bare) { stack(m, n(14, 7), n(13, 7), [[1.083, x, 0, 0.04, 0.04], [1.085, x, 0, 0.053, 0.055], [1.11, x, 0, 0.055, 0.057], [1.125, x, 0.001, 0.049, 0.051], ...P.slice(1)], CLOTH, T.cloth, w, { fold: f }); stack(m, n(14, 7), n(8, 3), [[0.915, x, 0, 0.027, 0.03], [0.96, x, 0, 0.03, 0.033], [1.02, x, -0.002, 0.038, 0.04], [1.08, x, 0, 0.041, 0.043], [1.11, x, 0, 0.04, 0.042]], SKIN, FACE, fore); }
      else stack(m, n(14, 7), n(20, 9), [[0.917, x, 0, 0.03, 0.032], [0.922, x, 0, 0.037, 0.039], [0.95, x, 0, 0.038, 0.04], [1.02, x, -0.002, 0.045, 0.047], ...P], CLOTH, T.cloth, w, { fold: folds([[1.15, 0.07, 0.0042], [0.96, 0.04, 0.0035], [1.4, 0.06, 0.0035]], s * 2) });
      surf(m, n(10, 4), n(7, 2), (u, v) => { const a = -1 + 2 * u, r = 0.014 * (1 - abs(a) ** 4) * (1 - abs(2 * v - 1) ** 4); return [x - sin(a) * (0.051 + r), 1.085 + 0.125 * v, 0.003 + cos(a) * (0.053 + r)]; }, RUBBER, dark(T.vest, 0.85), w, { open: true });      // налокотник
      stack(m, n(16, 7), n(4, 3), [[1.298, x + s * 0.005, 0, 0.05, 0.054], [1.3, x + s * 0.005, 0, 0.063, 0.067], [1.352, x + s * 0.0065, 0.001, 0.067, 0.072], [1.354, x + s * 0.0065, 0.001, 0.055, 0.06]], BAND, T.band, up);      // повязка команды
      if (fine) patch(m, 6, 5, [x + s * 0.006, 0.002, 0.063, 0.069], s * 1.57 - 0.5, s * 1.57 + 0.5, 1.368, 1.415, 0.006, NYLON, BLACK, up);
      // кисть: ладонь к телу, пальцы согнуты вокруг рукоятки, которая идёт вдоль z
      const q = -s, G = (px, py, pz) => [x + q * px, py, pz], wb = wrist;
      stack(m, n(12, 6), n(8, 4), [[0.818, x + q * 0.004, 0, 0.006, 0.03], [0.826, x + q * 0.003, 0, 0.0135, 0.041], [0.85, x, 0, 0.0175, 0.0435], [0.875, x, 0.001, 0.02, 0.039], [0.9, x, 0, 0.024, 0.031], [0.92, x, 0, 0.029, 0.033], [0.95, x, 0, 0.035, 0.038], [0.953, x, 0, 0.028, 0.031]], RUBBER, GLOVE, wb);
      if (fine) {
        for (let k = 0; k < 4; k++) { const z = -0.032 + k * 0.0212, r = k === 3 ? 0.0088 : 0.0102, free = i && !k; rod(free ? [G(0.003, 0.83, z), G(0.006, 0.805, z - 0.002), G(0.018, 0.782, z - 0.004, r), G(0.036, 0.77, z - 0.004)] : [G(0.003, 0.832, z), G(0.006, 0.808, z), G(0.022, 0.789, z), G(0.045, 0.786, z), G(0.066, 0.797, z), G(0.073, 0.815, z)], r, RUBBER, GLOVE, wb, 6); } box(x - q * 0.007, 0.834, 0.002, 0.012, 0.016, 0.076, PLASTIC, 0x2c2a26, wb, { bevel: 0.005 });
        rod([G(0.008, 0.885, -0.03, 0.013), G(0.024, 0.866, -0.045, 0.013), G(0.048, 0.848, -0.042, 0.0115), G(0.07, 0.832, -0.03, 0.0095)], 0.012, RUBBER, GLOVE, wb, 7); if (bare) box(x - q * 0.002, 0.932, 0, 0.066, 0.016, 0.074, NYLON, BLACK, wb, { bevel: 0.006 });
        if (!i && bare) { box(x - q * 0.036, 0.965, 0, 0.012, 0.034, 0.032, PLASTIC, BLACK, fore); stack(m, 12, 3, [[0.956, x, 0, 0.034, 0.036], [0.958, x, 0, 0.0405, 0.0425], [0.973, x, 0, 0.0415, 0.0435], [0.975, x, 0, 0.035, 0.037]], RUBBER, 0x1c1d1f, fore); }
      } else { m.tube([G(0.003, 0.832, 0), G(0.008, 0.8, 0), G(0.045, 0.785, 0), G(0.073, 0.81, 0)].map((p) => [...p, 0.01, 0.041, wb, 1]), 5, RUBBER, GLOVE); rod([G(0.008, 0.88, -0.035), G(0.07, 0.835, -0.035)], 0.012, RUBBER, GLOVE, wb); }
    }
    // ——— Голова: лицо с носом, скулами и глазницами; маска, борода или платок — цветом и рельефом
    const hidden = kind === 0 || kind === 2 ? T.mask : kind === 3 ? T.scarf : 0, beard = team ? 0x4a3628 : 0x6a4c34;
    const paint = (x, y, z) => { if (z > -0.02 && !hidden) return y > 1.6 ? beard : FACE; if (hidden && (y < 1.604 || y > 1.648 || z > -0.045)) return hidden; if (kind === 1 && z < 0.02 && (y < 1.553 || (y < 1.585 && abs(x) > 0.045) || (y < 1.572 && y > 1.563 && abs(x) < 0.026))) return beard; return FACE; };
    const face = (a, y) => { const f = -sin(a); if (f < 0.2) return 0; const x = cos(a) * 0.078, g = (cx, cy, wx, wy) => Math.exp(-(((x - cx) / wx) ** 2) - ((y - cy) / wy) ** 2); return f * (0.022 * g(0, 1.588, 0.011, 0.013) + 0.011 * g(0, 1.606, 0.009, 0.018) + 0.005 * g(0, 1.64, 0.05, 0.008) - 0.009 * (g(0.031, 1.622, 0.015, 0.011) + g(-0.031, 1.622, 0.015, 0.011)) + 0.005 * (g(0.045, 1.592, 0.018, 0.013) + g(-0.045, 1.592, 0.018, 0.013)) + (kind === 1 ? 0.004 * g(0, 1.558, 0.02, 0.004) - 0.004 * g(0, 1.565, 0.022, 0.003) : 0) + (hidden ? 0.003 * sin(y * 210 + 3 * x / 0.05) * (y < 1.59 ? 1 : 0) : 0)); };
    stack(m, n(26, 10), n(25, 9), [[1.498, 0, -0.04, 0.001, 0.001], [1.502, 0, -0.04, 0.03, 0.034], [1.518, 0, -0.033, 0.05, 0.062], [1.545, 0, -0.022, 0.063, 0.08], [1.58, 0, -0.01, 0.071, 0.093], [1.615, 0, -0.003, 0.076, 0.098], [1.65, 0, 0.002, 0.079, 0.1], [1.69, 0, 0.004, 0.078, 0.1], [1.725, 0, 0.004, 0.066, 0.086], [1.75, 0, 0.004, 0.04, 0.055], [1.757, 0, 0.004, 0.001, 0.001]], SKIN, paint, HEAD, { fold: fine ? face : null, front: fine ? 0.45 : 0 });
    if (fine) { for (const s of [-1, 1]) { ball(s * 0.0305, 1.6215, -0.0815, 0.0115, 0.0062, 0.0095, [0.25, 0], 0xb4aaa0, HEAD, 8); ball(s * 0.0305, 1.6215, -0.0885, 0.0054, 0.0054, 0.004, [0.1, 0], 0x2a2420, HEAD, 6); if (kind > 1) box(s * 0.032, 1.639, -0.0955, 0.028, 0.0065, 0.008, SKIN, 0x3a2a20, HEAD, { yaw: -s * 0.35, roll: -s * 0.1, bevel: 0.002 }); if (kind === 1) ball(s * 0.0785, 1.603, 0.008, 0.008, 0.028, 0.017, SKIN, FACE, HEAD, 8); } }
    // гарнитура: чашки, дужка, микрофон
    if (kind !== 2) { for (const s of [-1, 1]) { ball(s * 0.089, 1.607, 0.008, 0.023, 0.042, 0.034, PLASTIC, kind === 1 ? dark(T.vest, 0.9) : BLACK, HEAD, n(11, 6)); if (fine) ball(s * 0.107, 1.607, 0.008, 0.008, 0.026, 0.022, RUBBER, 0x1d1e21, HEAD, 9); } if (fine) rod([[-0.098, 1.595, -0.012], [-0.09, 1.566, -0.062], [-0.05, 1.552, -0.108], [-0.024, 1.553, -0.118]], 0.0032, PLASTIC, 0x1c1d20, HEAD, 5), ball(-0.02, 1.553, -0.118, 0.012, 0.008, 0.008, RUBBER, 0x1c1d20, HEAD, 7); }
    const ringOn = (y, h, rx, rz, cz, mat, c, t = 0.003) => stack(m, n(24, 10), n(4, 3), [[y - h / 2 - 0.002, 0, cz, rx - 0.008, rz - 0.008], [y - h / 2, 0, cz, rx + t, rz + t], [y + h / 2, 0, cz, rx + t, rz + t], [y + h / 2 + 0.002, 0, cz, rx - 0.008, rz - 0.008]], mat, c, HEAD);
    if (kind === 0 || kind === 2) {                                                              // шлем: край выше над ушами, сзади ниже
      const cut = kind === 0, top = 1.79, R = [0.114, 0.137], rim = (a) => { const b = sin(a), side = smooth(1 - abs(b) * 1.5); return b < 0 ? 1.664 + (cut ? 0.004 : -0.03) * side : lerp(cut ? 1.668 : 1.634, 1.594, smooth(b * 1.3)); };
      const shell = (grow, v0, v1) => (u, v) => { const a = u * PI * 2, k = v0 + (v1 - v0) * v, y0 = rim(a); if (k < 0) return [cos(a) * (R[0] + k * 0.16), y0 - k * 0.05, 0.007 + sin(a) * (R[1] + k * 0.16)]; const r = cos(k * PI / 2) ** 0.72; return [cos(a) * r * (R[0] + grow), y0 + (top + grow - y0) * sin(k * PI / 2), 0.007 + sin(a) * r * (R[1] + grow)]; };
      const hull = (grow, v0, v1, nv, mat, c) => surf(m, n(28, 11), nv, shell(grow, v0, v1), mat, c, HEAD);
      hull(0, -0.08, 1, n(13, 6), cut ? [0.62, 0, 0.3] : CLOTH, cut ? T.helmet : dark(T.cloth, 0.92)); hull(0.0028, 0.3, 0.5, n(3, 1), BAND, T.band);
      if (fine) { hull(0.0022, 0.0, 0.05, 1, RUBBER, BLACK); for (const s of [-1, 1]) { rod([[s * 0.108, 1.668, -0.035], [s * 0.098, 1.6, -0.05], [s * 0.062, 1.528, -0.078], [0, 1.505, -0.092]], 0, NYLON, BLACK, HEAD, 5); rod([[s * 0.108, 1.668, -0.035, 0.0028, 0.008], [s * 0.096, 1.6, -0.052, 0.0028, 0.008], [s * 0.06, 1.526, -0.082, 0.0028, 0.008], [0, 1.501, -0.092, 0.0028, 0.008]], 0.004, NYLON, BLACK, HEAD, 6); rod([[s * 0.106, 1.65, 0.055, 0.0025, 0.007], [s * 0.09, 1.575, -0.02, 0.0025, 0.007], [s * 0.062, 1.528, -0.076, 0.0025, 0.007]], 0.004, NYLON, BLACK, HEAD, 6); } box(0, 1.703, -0.135, 0.044, 0.05, 0.016, PLASTIC, BLACK, HEAD, { pitch: 0.28 }); box(0, 1.706, -0.146, 0.022, 0.03, 0.012, METAL, 0x4a4c50, HEAD, { pitch: 0.28 }); }
      if (cut) { for (const s of [-1, 1]) { box(s * 0.118, 1.69, 0.0, 0.012, 0.02, 0.13, PLASTIC, BLACK, HEAD, { roll: s * 0.16 }); if (fine) { box(s * 0.125, 1.692, -0.035, 0.014, 0.014, 0.034, PLASTIC, 0x3a3c40, HEAD); box(s * 0.06, 1.772, 0.02, 0.05, 0.004, 0.07, NYLON, dark(T.helmet, 0.8), HEAD, { roll: -s * 0.42, bevel: 0.001 }); } } box(0, 1.67, 0.149, 0.075, 0.05, 0.03, NYLON, dark(T.helmet, 0.75), HEAD, { pitch: -0.18 }); }
      else { patch(m, n(14, 5), n(7, 2), [0, 0.007, 0.112, 0.132], -0.85, 0.85, 1.682, 1.742, 0.02, RUBBER, BLACK, HEAD); patch(m, n(12, 4), n(5, 2), [0, 0.007, 0.117, 0.141], -0.72, 0.72, 1.691, 1.733, 0.015, LENS, 0x7a5a30, HEAD); ringOn(1.708, 0.022, 0.108, 0.131, 0.007, NYLON, BLACK, 0.004); }      // очки подняты на шлем
    }
    if (kind === 0) { patch(m, n(18, 6), n(8, 2), [0, -0.002, 0.076, 0.094], -1.12, 1.12, 1.594, 1.65, 0.018, RUBBER, BLACK, HEAD); patch(m, n(16, 5), n(6, 2), [0, -0.002, 0.083, 0.106], -0.98, 0.98, 1.6, 1.644, 0.009, LENS, 0x31404e, HEAD); if (fine) ringOn(1.624, 0.024, 0.0785, 0.1, 0, NYLON, 0x232427, 0.002); }
    if (kind === 2) { patch(m, n(18, 6), n(9, 2), [0, -0.012, 0.072, 0.088], -1.35, 1.35, 1.512, 1.597, 0.02, PLASTIC, dark(T.vest, 0.7), HEAD, 5); if (fine) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(s * 0.034, 1.542 + i * 0.011, -0.113, 0.026, 0.004, 0.008, RUBBER, 0x101113, HEAD, { yaw: -s * 0.35, bevel: 0 }); for (const s of [-1, 1]) ball(s * 0.087, 1.6, 0.008, 0.02, 0.036, 0.03, PLASTIC, BLACK, HEAD, n(10, 6)); }
    if (kind === 1) {                                                                            // кепка, дужка гарнитуры сверху, тёмные очки
      stack(m, n(24, 10), n(10, 4), [[1.668, 0, 0.004, 0.07, 0.09], [1.665, 0, 0.004, 0.084, 0.106], [1.69, 0, 0.004, 0.087, 0.109], [1.73, 0, 0.004, 0.083, 0.104], [1.76, 0, 0.006, 0.064, 0.082], [1.777, 0, 0.006, 0.03, 0.04], [1.779, 0, 0.006, 0.001, 0.001]], CLOTH, dark(T.cloth, 0.95), HEAD); ringOn(1.69, 0.024, 0.087, 0.109, 0.004, BAND, T.band, 0.002);
      for (const f of [0, 1]) surf(m, n(12, 5), n(6, 2), (u, v) => { const x = (u * 2 - 1) * 0.073, k = sqrt(max(0, 1 - (u * 2 - 1) ** 2 * 0.8)); return [x, 1.676 - v * 0.018 - x * x * 3.4 - f * 0.005, 0.004 - 0.109 * sqrt(1 - (x / 0.09) ** 2) + 0.012 - v * 0.078 * k]; }, CLOTH, dark(T.cloth, f ? 0.6 : 0.9), HEAD, { open: true, flip: !f });
      if (fine) rod(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * PI; return [-cos(a) * 0.094, 1.64 + sin(a) ** 0.8 * 0.146, 0.009, 0.004, 0.011]; }), 0, PLASTIC, BLACK, HEAD, 7);
      for (const s of [-1, 1]) { patch(m, n(8, 3), n(6, 2), [0, -0.004, 0.077, 0.096], s * 0.4 - 0.34, s * 0.4 + 0.34, 1.604, 1.638, 0.012, LENS, 0x1c2024, HEAD, 3); if (fine) rod([[s * 0.06, 1.63, -0.078], [s * 0.081, 1.626, -0.03], [s * 0.083, 1.62, 0.005]], 0.0025, PLASTIC, 0x17181a, HEAD, 5); } if (fine) box(0, 1.63, -0.107, 0.022, 0.005, 0.006, PLASTIC, 0x17181a, HEAD);
    }
    if (kind === 3) {                                                                            // панама, платок на шее
      stack(m, n(24, 10), n(10, 4), [[1.672, 0, 0.004, 0.08, 0.1], [1.69, 0, 0.004, 0.09, 0.112], [1.73, 0, 0.004, 0.088, 0.108], [1.765, 0, 0.004, 0.076, 0.094], [1.783, 0, 0.004, 0.045, 0.058], [1.784, 0, 0.004, 0.001, 0.001]], CLOTH, T.cloth, HEAD); ringOn(1.697, 0.022, 0.09, 0.112, 0.004, BAND, T.band, 0.002);
      for (const f of [0, 1]) surf(m, n(32, 12), n(4, 1), (u, v) => { const a = u * PI * 2, d = 0.01 + 0.062 * v; return [cos(a) * (0.078 + d), 1.679 - v * (0.016 + 0.014 * cos(2 * a) + 0.004 * sin(5 * a)) - f * 0.005, 0.004 + sin(a) * (0.1 + d)]; }, CLOTH, dark(T.cloth, f ? 0.6 : 0.95), HEAD, { flip: !f });
      stack(m, n(22, 9), n(12, 4), [[1.425, 0, -0.01, 0.07, 0.07], [1.43, 0, -0.018, 0.115, 0.115], [1.455, 0, -0.018, 0.118, 0.118], [1.49, 0, -0.008, 0.096, 0.096], [1.52, 0, -0.008, 0.088, 0.096], [1.545, 0, -0.008, 0.078, 0.09]], [0.95, 0], T.scarf, chain([HEAD, CHEST], [1.5], [0.03]), { fold: fine ? (a, y) => 0.008 * sin(y * 150 + 2.4 * sin(a) + 1.3 * sin(a * 3)) : null });
    }
    // ——— В ладонях: магазин, граната, нож. Пока не нужны, их кости сжаты в точку
    { const x = -0.19 + 0.038, y = 0.822; box(x, y, -0.03, 0.026, 0.064, 0.17, [0.5, 0.25], 0x45474b, MAG, { pitch: 0.1 }); box(x, y, 0.056, 0.03, 0.068, 0.012, PLASTIC, BLACK, MAG, { pitch: 0.1 }); ball(x, y, 0, 0.029, 0.029, 0.037, [0.5, 0.3], 0x46523a, NADE, n(10, 6)); rod([[x, y, -0.035], [x, y, -0.056]], 0.011, METAL, 0x8a8d94, NADE, 6);
      const X = 0.152; rod([[X, y, 0.045], [X, y, -0.055]], 0.0145, RUBBER, BLACK, BLADE, 6); box(X, y, -0.06, 0.026, 0.05, 0.008, METAL, 0x6a6d72, BLADE); m.tube([[X, y, -0.064, 0.0025, 0.015], [X, y, -0.18, 0.0022, 0.0145], [X, y - 0.004, -0.235, 0.0006, 0.001]].map((p) => [...p, BLADE, 1]), 6, [0.24, 0.9], 0xc8ccd2); }

    // Затенение в складках и под снаряжением: темнее снизу, под подбородком, между ног и под мышками
    const c = m.cells.get(''); if (m.cells.size > 1) throw Error('Боец собран не в одну сетку');
    for (let i = 0; i < c.t.length; i += 4) { const k = (i / 4) * 3, x = abs(c.p[k]), y = c.p[k + 1], z = c.p[k + 2]; if (c.k[i + 3]) continue; let s = 0.8 + 0.2 * smooth(c.n[k + 1] * 0.5 + 0.75); if (x < 0.07 && y < 0.9 && y > 0.3) s *= 0.72 + 0.28 * smooth(x / 0.07); if (y > 1.43 && y < 1.53) s *= 0.72; if (c.k[i + 2] && y > 1.02 && y < 1.08) s *= 0.8; if (x > 0.12 && x < 0.165 && y > 1.1 && y < 1.4 && abs(z) < 0.08) s *= 0.75; for (let q = 0; q < 3; q++) c.t[i + q] *= s; }
    const g = m.build()[0]; bodies.set(key, g); return g;
  }
  // Собрать заранее, при загрузке карты: иначе первый встречный боец дал бы заметную паузу
  function prepare() { for (let t = 0; t < 2; t++) for (let k = 0; k < KINDS; k++) { bodyGeometry(t, k, true); bodyGeometry(t, k, false); } }

  // ——— Хват: куда ложатся кисти на данном оружии
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), E1 = new THREE.Euler(), TAU = PI * 2;
  /* side: 1 правая; at — что держим, back — куда смотрит тыльная сторона, along — куда уходит предплечье. Ответ — поворот кисти и место запястья */
  function grasp(side, at, back, along) {
    const x = new THREE.Vector3(...back).multiplyScalar(side).normalize(), y = new THREE.Vector3(...along); y.addScaledVector(x, -y.dot(x)).normalize(); const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    return { q, p: new THREE.Vector3(side * 0.038, 0.078, 0).applyQuaternion(q).add(new THREE.Vector3(...at)) };
  }
  // Нижняя кромка оружия в точке z: цевья у всех разные, ладонь ложится точно под него
  function under(geo, z) {
    const P = geo.attributes.position, I = geo.index; let low = 9;
    for (let i = 0; i < I.count; i += 3) { const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2), x1 = P.getX(a) - 0.001, z1 = P.getZ(a) - z, x2 = P.getX(b) - 0.001, z2 = P.getZ(b) - z, x3 = P.getX(c) - 0.001, z3 = P.getZ(c) - z, d = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3); if (abs(d) < 1e-10) continue; const u = ((z2 - z3) * -x3 + (x3 - x2) * -z3) / d, v = ((z3 - z1) * -x3 + (x1 - x3) * -z3) / d; if (u >= 0 && v >= 0 && u + v <= 1) low = min(low, u * P.getY(a) + v * P.getY(b) + (1 - u - v) * P.getY(c)); }
    return low < 0.06 && low > -0.14 ? low : 0.02;
  }
  const holds = new Map();
  function hold(id, att) {
    const key = id + att; let h = holds.get(key); if (h) return h;
    const far = gunFar(id, att), st = weaponStats(id, att), P = far.geo.attributes.position, pistol = st.cls === 'pistol'; let butt = 0, tip = 0, lowY = 0, lowZ = 0, lowN = 0;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i); butt = max(butt, z); tip = min(tip, z); lowY = min(lowY, y); } for (let i = 0; i < P.count; i++) if (P.getY(i) < lowY + 0.035) { lowZ += P.getZ(i); lowN++; }
    const hasMag = lowY < -0.12, magZ = pistol ? 0.03 : hasMag ? lowZ / lowN : -0.08, fz = pistol ? 0 : clamp(tip * 0.25 - (st.cls === 'shotgun' ? 0.19 : 0.145), -0.34, -0.2), fy = pistol ? 0 : under(far.geo, fz);
    h = { geo: far.geo, muzzle: far.muzzle, pistol, butt: pistol ? 0 : clamp(butt, 0.12, 0.4), shells: !!st.perShell, reload: st.reload || 2, cls: st.cls,
      right: grasp(1, [0, -0.05, 0.036], [1, 0.05, 0.25], [0.35, -0.42, 0.95]), left: pistol ? grasp(-1, [0.004, -0.06, 0.02], [-1, -0.15, 0.05], [-0.5, -0.35, 0.8]) : grasp(-1, [0, fy - 0.006, fz], [-0.5, -0.75, -0.3], [-0.5, -0.5, 0.75]),
      mag: grasp(-1, [0, pistol ? -0.1 : hasMag ? lowY * 0.72 : under(far.geo, magZ) - 0.02, magZ], [-0.75, -0.2, -0.6], [-0.45, -0.85, 0.35]), bolt: grasp(-1, [-0.02, 0.075, -0.02], [-0.8, 0.6, 0], [-0.7, -0.2, 0.7]) };
    holds.set(key, h); return h;
  }

  // ——— Положение тела — 57 чисел: так живое движение и падение складываются одним и тем же способом
  const P_TORSO = 3, P_LEG = [15, 23], P_HAND = [31, 41], P_GUN = 51, SIZE = 57;      // таз: 0–2; наклон, поворот, крен таза, поясницы, груди, головы: 3–14; нога: место стопы, её наклон и поворот, куда колено; рука: запястье, поворот, куда локоть; оружие: место и поворот
  const Q = Array.from({ length: 5 }, () => new THREE.Quaternion()), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion(), AX = new THREE.Vector3(), AY = new THREE.Vector3(), AZ = new THREE.Vector3(), MB = new THREE.Matrix4();
  const euler = (q, x, y, z) => q.setFromEuler(E1.set(x, y, z, 'YXZ'));
  // Две кости до цели; сгиб смотрит в сторону (px, py, pz), но колено и локоть не уходят в пол. back: 1 — вперёд (колено), −1 — локоть
  function limb(a, b, l1, l2, tx, ty, tz, px, py, pz, face) {
    const o = a.position; let dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, d = hypot(dx, dy, dz) || 1e-4; const far = (l1 + l2) * 0.999, len = clamp(d, abs(l1 - l2) + 0.02, far); dx /= d; dy /= d; dz /= d;
    const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len), out = sqrt(max(0, l1 * l1 - along * along)); let k = px * dx + py * dy + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; k = hypot(px, py, pz); if (k < 1e-4) { px = dz; py = 0; pz = -dx; k = hypot(px, pz) || 1; } px /= k; py /= k; pz /= k;
    b.position.set(o.x + dx * along + px * out, o.y + dy * along + py * out, o.z + dz * along + pz * out); if (b.position.y < 0.065) b.position.y = 0.065; const ex = o.x + dx * len, ey = o.y + dy * len, ez = o.z + dz * len;
    aimBone(a, b.position.x - o.x, b.position.y - o.y, b.position.z - o.z, px, py, pz, face); aimBone(b, ex - b.position.x, ey - b.position.y, ez - b.position.z, px, py, pz, face); V3.set(ex, ey, ez); return d - len;
  }
  function aimBone(b, x, y, z, px, py, pz, face) { AY.set(-x, -y, -z).normalize(); AZ.set(px * face, py * face, pz * face); AX.crossVectors(AY, AZ).normalize(); AZ.crossVectors(AX, AY); b.quaternion.setFromRotationMatrix(MB.makeBasis(AX, AY, AZ)); }
  function apply(s, P) {
    const B = s.bones; for (let i = 0; i < 4; i++) euler(B[i].quaternion, -P[P_TORSO + i * 3], P[P_TORSO + i * 3 + 1], P[P_TORSO + i * 3 + 2]);
    B[0].position.set(P[0], P[1], P[2]); B[1].position.set(0, 0.13, 0).applyQuaternion(B[0].quaternion).add(B[0].position); B[2].position.set(0, 0.14, 0).applyQuaternion(B[1].quaternion).add(B[1].position); B[3].position.set(0, 0.28, 0).applyQuaternion(B[2].quaternion).add(B[2].position);
    s.miss = 0;      // на сколько рука не дотянулась до оружия
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, f = P_LEG[i], h = P_HAND[i], t = B[LEG[i]], u = B[ARM[i]], w = B[ARM[i] + 2], ft = B[LEG[i] + 2];
      t.position.set(sd * 0.1, -0.03, 0).applyQuaternion(B[0].quaternion).add(B[0].position); limb(t, B[LEG[i] + 1], THIGH, SHIN, P[f], P[f + 1], P[f + 2], P[f + 5], P[f + 6], P[f + 7], -1); ft.position.copy(V3); euler(ft.quaternion, P[f + 3], P[f + 4], 0); if (s.limp) ft.quaternion.slerp(QA.copy(B[LEG[i] + 1].quaternion).multiply(QB.set(-0.24, 0, 0, 0.97)), s.limp); if (s.dead) { const q = ft.quaternion, uy = 1 - 2 * (q.x * q.x + q.z * q.z), fz = 2 * (q.y * q.z + q.x * q.w); ft.position.y = max(ft.position.y, 0.09 * uy + max(0.19 * fz, -0.08 * fz)); }
      u.position.set(sd * 0.19, 0.21, 0).applyQuaternion(B[2].quaternion).add(B[2].position); AX.set(P[h] - u.position.x, P[h + 1] - u.position.y, P[h + 2] - u.position.z); const d = AX.length(), give = clamp((d - 0.44) * 0.5, 0, 0.055); u.position.addScaledVector(AX, give / (d || 1));      // плечо тянется за рукой
      s.miss = max(s.miss, limb(u, B[ARM[i] + 1], UPPER, FORE, P[h], P[h + 1], P[h + 2], P[h + 7], P[h + 8], P[h + 9], 1)); w.position.copy(V3); w.quaternion.set(P[h + 3], P[h + 4], P[h + 5], P[h + 6]).normalize();
    }
    for (let k = MAG; k <= BLADE; k++) { const w = B[ARM[k === BLADE ? 1 : 0] + 2]; B[k].position.copy(w.position); B[k].quaternion.copy(w.quaternion); B[k].scale.setScalar(s.item === k ? 1 : 1e-4); }
    s.gun.position.set(P[P_GUN], P[P_GUN + 1], P[P_GUN + 2]); euler(s.gun.quaternion, P[P_GUN + 3], P[P_GUN + 4], P[P_GUN + 5]);
  }

  // ——— Живой боец: бег, присед, лёжа, прицел, перезарядка, бросок, нож, вздрагивание
  let hipX = 0, hipY = 0, hipZ = 0;
  const down = (len, tilt, yaw, roll) => { const x = -sin(roll), y = cos(roll) * cos(tilt), z = -cos(roll) * sin(tilt); hipX -= len * (x * cos(yaw) + z * sin(yaw)); hipY -= len * y; hipZ -= len * (z * cos(yaw) - x * sin(yaw)); };
  const put = (P, at, v, q) => { P[at] = v.x; P[at + 1] = v.y; P[at + 2] = v.z; P[at + 3] = q.x; P[at + 4] = q.y; P[at + 5] = q.z; P[at + 6] = q.w; };
  const toward = (v, q, x, y, z, w, turn) => { v.x += (x - v.x) * w; v.y += (y - v.y) * w; v.z += (z - v.z) * w; if (turn) q.slerp(turn, w); };
  const ON_BELT = grasp(-1, [0, 0, 0], [-1, 0, 0.2], [0, 1, 0.3]).q, LIFTED = grasp(-1, [0, 0, 0], [-0.3, 0.2, 1], [0, -1, -0.35]).q, STAB = grasp(1, [0, 0, 0], [1, 0.3, 0], [0.25, -0.2, 1]).q;
  function steer(s, r, dt, time) {
    const P = s.P, H = s.hold, fresh = s.fresh, ease = (k, to, rate) => (s[k] = fresh ? to : s[k] + (to - s[k]) * (1 - Math.exp(-dt * rate))); s.fresh = false;
    const vx = r.vel ? r.vel.x : 0, vz = r.vel ? r.vel.z : 0, vy = r.vel ? r.vel.y : 0, yaw = r.yaw || 0, pitch = r.pitch || 0, tall = r.height || 1.8, speed = hypot(vx, vz);
    s.turn = fresh ? yaw : s.turn + wrapAngle(yaw - s.turn) * (1 - Math.exp(-dt * 30));
    const low = ease('crouch', tall < 1.25 ? clamp((tall - 0.6) / 0.65, 0, 1) : clamp((1.8 - tall) / 0.55, 0, 1), 16), flat = ease('prone', clamp((1.25 - tall) / 0.65, 0, 1), 16), run = ease('run', min(1, speed / 1.4), 11), pace = ease('pace', speed, 9), air = ease('air', r.onGround === false ? 1 : 0, 13), dash = ease('dash', r.sprinting ? 1 : 0, 9), lean = ease('lean', r.lean || 0, 12);
    const aimed = ease('aimed', r.ads || 0, 18), load = ease('load', r.reloading > 0 ? 1 : 0, 11), cook = ease('cook', r.cooking >= 0 && r.cooking !== null ? 1 : 0, 14), swap = ease('swap', r.switching > 0 ? 1 : 0, 14), skid = ease('skid', r.slide > 0 ? 1 : 0, 12);
    // толчок от попадания и приземления, бросок, отдача
    if (r.health < s.health) { s.flinch = min(1, 0.45 + (s.health - r.health) / 50); s.flinchSide = s.flinchSide > 0 ? -1 : 1; } s.health = r.health ?? 100; s.flinch *= Math.exp(-dt * 7); s.recoil *= Math.exp(-dt * 15);
    if (r.onGround === false) s.fall = max(s.fall, -vy); else if (s.fall) { s.land = min(1, s.fall / 7); s.fall = 0; } s.land *= Math.exp(-dt * 8);
    const cooking = r.cooking >= 0 && r.cooking !== null; if (s.cooking && !cooking) s.toss = 0.42; s.cooking = cooking; s.toss = max(0, s.toss - dt); const toss = s.toss > 0 ? 1 - s.toss / 0.42 : 1, throwing = max(cook, s.toss > 0 ? 1 : 0), stab = r.melee > 0 ? 1 - min(1, r.melee / 0.55) : -1, knife = ease('knife', stab >= 0 ? 1 : 0, 22);
    if (r.reloading > s.loading + 0.05) s.loadTime = r.reloading; s.loading = r.reloading || 0; const lt = clamp(1 - s.loading / max(0.1, s.loadTime || H.reload), 0, 1), jolt = s.flinch * s.flinchSide, kick = s.recoil;

    // ноги: куда идём относительно взгляда; пятясь, боец не разворачивает таз
    const cy = cos(s.turn), sy = sin(s.turn), right = vx * cy - vz * sy, ahead = -(vx * sy + vz * cy); if (speed > 0.3) { const g = fresh ? 1 : 1 - Math.exp(-dt * 12); s.ux += (right / speed - s.ux) * g; s.uz += (-ahead / speed - s.uz) * g; } const un = hypot(s.ux, s.uz) || 1, ux = s.ux / un, uz = s.uz / un;
    if (speed > 0.3) { s.back = s.back ? uz > -0.25 : uz > 0.35; s.stepT = 0; } const way = s.back ? -1 : 1, head = -Math.atan2(ux * way, -uz * way) * 0.62 * run * (1 - flat);
    if (run > 0.3) s.base = s.turn; else { const d = wrapAngle(s.turn - s.base); if (s.stepT > 0) { s.stepT = max(0, s.stepT - dt); s.base += d * min(1, dt * 11); } else if (abs(d) > 0.6) s.stepT = 0.4; if (abs(d) > 1.3) s.base = s.turn - Math.sign(d) * 1.3; if (flat > 0.5) s.base = s.turn; }      // стоя на месте, переступает, когда уже не хватает поворота корпуса
    const legs = wrapAngle(s.base - s.turn) + head, stride = (1 + 0.33 * pace) * (1 - 0.25 * low), reach = min(0.7 * (1 - 0.2 * low), 0.3 + 0.3 * pace, 0.66 * stride), hold = reach / stride; s.phase = (s.phase + (speed * dt) / stride) % 1;
    const wave = (k) => sin((s.phase - hold / 2 + k) * TAU), bob = -cos((s.phase - hold / 2) * TAU * 2) * run * (1 - flat), swing = wave(0.25) * run, sway = wave(0) * run, breath = sin(time * 1.7 + s.seed) * (1 - run * 0.5);

    // корпус: наклон вперёд, разворот правым плечом назад, скручивание навстречу ногам
    const up = 1 - flat, squat = low * up, blade = (H.pistol ? -0.16 : -0.6) * (1 - dash * 0.55) * (1 - flat * 0.55) * (1 - throwing * 0.3), push = clamp(-uz * pace * 0.025, -0.07, 0.17) * run;
    let t0 = (0.05 + push * 0.8 + dash * 0.08 + squat * 0.3 - s.land * -0.2 - skid * 0.55) * up + 1.53 * flat, t1 = (0.1 + push + dash * 0.1 + squat * 0.42 + aimed * 0.05 + s.land * 0.22 - skid * 0.3) * up + 1.15 * flat, t2 = (0.1 + push + dash * 0.06 + squat * 0.3 + aimed * 0.06 + s.land * 0.2) * up + 0.78 * flat;
    t2 += breath * 0.012 - pitch * 0.34 * up - kick * 0.05 - s.flinch * 0.2; t1 -= pitch * 0.16 * up + kick * 0.025 + s.flinch * 0.1;
    const y0 = legs * 0.75 + swing * 0.14 * up, y2 = blade - swing * (0.1 + 0.14 * dash) + jolt * 0.25 + (throwing && s.toss > 0 ? 0.5 * sin(toss * PI) * -1 + 0.2 : cook * 0.45) + (stab >= 0 ? 0.75 * sin(min(1, stab * 1.7) * PI) : 0), y1 = (y0 + y2) / 2, roll = -lean * 0.36, r0 = (roll * 0.5 - sway * 0.05) * up, r1 = roll + sway * 0.03 * up - ux * run * 0.03, r2 = roll + sway * 0.025 * up + jolt * 0.1;
    const hp = clamp(pitch * 0.9 + s.flinch * 0.22 - kick * 0.01, -1.1, 1.1), tilt = -aimed * (H.pistol ? 0.02 : 0.16) * (1 - throwing) + lean * 0.12 + jolt * 0.16;
    // голова — ровно там, где её ждёт расчёт попаданий; таз находится от неё вниз по позвоночнику
    const hx = lean * 0.11 + sway * 0.006, hy = max(tall - 0.152, tall * 0.868) + bob * 0.014 - run * up * (0.01 + 0.02 * dash) - s.land * 0.055 + breath * 0.002, hz = -0.01 - dash * 0.03; hipX = hx; hipY = hy; hipZ = hz; down(0.145, -hp, 0, tilt); down(0.28, t2, y2, r2); down(0.14, t1, y1, r1); down(0.13, t0, y0, r0);
    hipY = max(hipY, 0.16); P[0] = hipX; P[1] = hipY; P[2] = hipZ; P[3] = t0; P[4] = y0; P[5] = r0; P[6] = t1; P[7] = y1; P[8] = r1; P[9] = t2; P[10] = y2; P[11] = r2; P[12] = -hp; P[13] = jolt * 0.12; P[14] = tilt;

    const cl = cos(legs), sl = sin(legs), zc = hipZ * 0.75 * run + hipZ * 0.35 * (1 - run);
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, f = P_LEG[i], ph = (s.phase + i * 0.5) % 1; let o, lift = 0, tip, k;
      if (ph < hold) { k = ph / hold; o = 0.49 - k; tip = s.back ? -0.25 * (1 - k) : 0.16 * max(0, 1 - k * 5) - 0.95 * max(0, k - 0.5); }      // стопа стоит: назад ровно со скоростью бега
      else { k = (ph - hold) / (1 - hold); const e = smooth(k); o = -0.51 + e; lift = sin(min(1, k * 1.08) ** 0.85 * PI) * (0.05 + 0.052 * pace) * (s.back ? 0.6 : 1) * (1 - 0.35 * low); tip = s.back ? -0.25 : lerp(-0.47 - 0.5 * sin(min(1, k * 2.2) * PI), 0.16, smooth(k * 1.25 - 0.25)); lift = max(0, lift); }
      // стоя: левая впереди; в приседе правое колено у земли. Ступня задана носком, пятка поднимается вокруг него
      let ix = sd * (0.13 + 0.03 * squat), iz = (i ? 0.1 : -0.2) + squat * (i ? 0.3 : -0.16), it = i ? -squat * 1.12 : 0, fy = legs * 0.9 + (i ? -0.32 : 0.1) * (1 - run); const step = s.stepT > 0 ? max(0, sin((1 - s.stepT / 0.4) * TAU + (i ? PI : 0))) * 0.07 : 0;
      const wide = sd * (0.07 + 0.05 * abs(ux) * run), sx = wide * cl + ux * o * reach, sz = -wide * sl * 1 + uz * o * reach - 0.09; ix = ix * cl + iz * sl; iz = iz * cl - sd * 0.13 * sl;
      let bx = ix + (sx - ix) * run, bz = iz + (sz - iz) * run + zc, by = step + lift * run + run * (1 - run) * 0.12, a = it + (tip * up - it) * run - step * 3;
      if (skid) { bx += (sd * 0.1 - bx) * skid; bz += ((i ? -0.1 : -0.72) - bz) * skid; a += ((i ? -0.6 : 0.5) - a) * skid; }
      if (air) { bx += (sd * 0.11 - bx) * air; bz += ((i ? 0.2 : -0.24) + hipZ * 0.5 - bz) * air; by += ((i ? 0.13 : 0.2) + clamp(vy * 0.012, -0.08, 0.05) - by) * air; a += ((i ? -0.85 : -0.3) - a) * air; }
      const ca = cos(a), sa = sin(a), ay = 0.09 * ca - 0.12 * sa, az = 0.09 * sa + 0.12 * ca; let x = bx + az * sin(fy), y = by + ay, z = bz + az * cos(fy);
      let px = sd * (0.14 + 0.2 * squat) - sin(fy), py = squat * (i ? -0.5 : 0.35) * (1 - run), pz = -1;
      if (flat) { const crawl = sin(s.phase * TAU + i * PI) * run; x += (sd * (0.17 + 0.05 * max(0, crawl)) - x) * flat; y += (0.115 - y) * flat; z += (hipZ + 0.74 - 0.13 * (crawl + 1) * run - z) * flat; a += (-2.35 - a) * flat; fy += (sd * -0.35 - fy) * flat; px += (sd * 1.1 - px) * flat; py += (-0.12 - py) * flat; pz += (-0.4 - pz) * flat; }
      P[f] = x; P[f + 1] = y; P[f + 2] = z; P[f + 3] = a; P[f + 4] = fy; P[f + 5] = px; P[f + 6] = py; P[f + 7] = pz;
    }

    // оружие: у плеча → к глазу → наперевес на бегу → к себе на перезарядке
    const stock = H.pistol ? -0.5 : -0.015 - H.butt + (-blade - 0.33) * 0.06; let gx = H.pistol ? 0.035 * (1 - aimed) : 0.105 - 0.065 * aimed, gy = (H.pistol ? -0.2 : -0.245) + (H.pistol ? 0.1 : 0.108) * aimed + breath * 0.003 + bob * 0.008 * (1 - aimed), gz = stock + kick * 0.03, ga = pitch + kick * (H.pistol ? 0.14 : 0.05) + s.flinch * 0.16, gb = jolt * 0.14 + sway * 0.03 * (1 - aimed), gc = 0;
    { const c = cos(pitch), q = sin(pitch), yy = gy + 0.17, n = yy * c - gz * q; gz = yy * q + gz * c; gy = n - 0.17; }
    const mix = (x, y, z, a, b, c, w) => { gx += (x - gx) * w; gy += (y - gy) * w; gz += (z - gz) * w; ga += (a - ga) * w; gb += (b - gb) * w; gc += (c - gc) * w; };
    if (dash) H.pistol ? mix(0.1, -0.34, -0.3 - swing * 0.06, 0.15, 0.25, 0, dash) : mix(0.15 + swing * 0.03, -0.37 + bob * 0.02, -0.2 - H.butt * 0.25, 0.32 + swing * 0.07, 0.85 + swing * 0.1, 0.1, dash);
    if (flat) { gy += 0.01 * flat; gz += 0.08 * flat; } if (swap) mix(gx, gy - 0.12, gz + 0.03, ga - 0.65, gb + 0.3, 0.2, swap);
    if (load) mix(H.pistol ? 0.05 : 0.1, H.pistol ? -0.22 : -0.265, (H.pistol ? -0.36 : stock + 0.02), pitch * 0.5 + 0.2 + 0.05 * sin(lt * 20), 0.12, H.shells ? 0.35 : -0.38, load * (1 - smooth((lt - 0.88) * 8)));
    if (throwing) mix(0.14, -0.36, H.pistol ? -0.3 : stock * 0.8, -0.45, 0.55, 0, throwing * 0.95); if (knife) mix(-0.02, -0.42, H.pistol ? -0.25 : -0.22, -0.5, 1.0, 0.3, knife);
    gx += hx; gy += hy; gz += hz; P[P_GUN] = gx; P[P_GUN + 1] = gy; P[P_GUN + 2] = gz; P[P_GUN + 3] = ga; P[P_GUN + 4] = gb; P[P_GUN + 5] = gc; euler(QC, ga, gb, gc); V1.set(gx, gy, gz); s.item = s.limp = 0;

    const A = P_HAND[1], L = P_HAND[0]; QA.multiplyQuaternions(QC, H.right.q); V2.copy(H.right.p).applyQuaternion(QC).add(V1);
    if (knife) { const n = stab < 0 ? 0 : stab, out = smooth(n * 3.2) * (1 - smooth(n * 2.4 - 0.95)); toward(V2, QA, 0.27 - 0.24 * out, hy - 0.24 + 0.05 * out, 0.02 - 0.55 * out, knife, STAB); if (knife > 0.3) s.item = BLADE; }
    put(P, A, V2, QA); P[A + 7] = 0.62 + aimed * 0.25; P[A + 8] = -0.85; P[A + 9] = 0.35;
    QA.multiplyQuaternions(QC, H.left.q); V2.copy(H.left.p); if (!H.pistol) V2.z += 0.13 * flat; V2.applyQuaternion(QC).add(V1);      // лёжа хват ближе: локти опираются о землю
    if (load && H.shells) { const k = smooth(lt * 2.4) * (1 - smooth(lt * 4 - 3)); QB.multiplyQuaternions(QC, H.mag.q); V3.copy(H.mag.p).applyQuaternion(QC).add(V1); toward(V2, QA, V3.x, V3.y, V3.z, load, QB); toward(V2, QA, hipX - 0.17, hipY + 0.16, hipZ - 0.13, load * (1 - k), ON_BELT); }
    else if (load) {                                                                            // к магазину → на пояс → новый на место → затвор → цевьё
      const grab = smooth(lt * 7) * (1 - smooth((lt - 0.7) * 9)), belt = smooth((lt - 0.22) * 6) * (1 - smooth((lt - 0.46) * 5.5)), rack = smooth((lt - 0.72) * 10) * (1 - smooth((lt - 0.88) * 9)); QB.multiplyQuaternions(QC, H.mag.q); V3.copy(H.mag.p).applyQuaternion(QC).add(V1); toward(V2, QA, V3.x, V3.y, V3.z, grab * load, QB); if (belt) toward(V2, QA, hipX - 0.19, hipY + 0.14, hipZ - 0.13, belt * load, ON_BELT);
      if (rack) { QB.multiplyQuaternions(QC, H.bolt.q); V3.copy(H.bolt.p).applyQuaternion(QC).add(V1); toward(V2, QA, V3.x, V3.y, V3.z, rack * load, QB); } if ((lt > 0.2 && lt < 0.34) || (lt > 0.44 && lt < 0.67)) s.item = MAG;
    }
    if (throwing) { if (s.toss > 0) { const go = smooth(toss * 3), home = smooth(toss * 2.4 - 1.3); toward(V2, QA, -0.3 + 0.25 * go, hy - 0.02 - 0.12 * home + 0.1 * sin(go * PI), 0.16 - 0.66 * go, 1 - home, LIFTED); if (toss < 0.2) s.item = NADE; } else { toward(V2, QA, -0.32, hy - 0.06 * (1 + breath * 0.1), 0.13, cook, LIFTED); if (cook > 0.25) s.item = NADE; } }
    put(P, L, V2, QA); P[L + 7] = -0.5 - throwing * 0.6; P[L + 8] = -0.85 + throwing * 0.75; P[L + 9] = 0.15 + throwing * 0.6; if (flat) { P[L + 8] -= flat; P[A + 8] -= flat * 0.3; }
  }

  // ——— Падение: шесть разных; направление выбирает вызывающий. Все опорные места — не ниже пола
  const fallen = (o) => {
    const P = new Float32Array(SIZE), set = (at, a) => a.forEach((v, i) => (P[at + i] = v)); set(0, o.hips); set(3, o.bend); set(15, o.left); set(23, o.right);
    o.hands.forEach(([at, back, along, elbow], i) => { const g = grasp(i ? 1 : -1, [0, 0, 0], back, along); set(P_HAND[i], at); set(P_HAND[i] + 3, [g.q.x, g.q.y, g.q.z, g.q.w]); set(P_HAND[i] + 7, elbow); }); return P;
  };
  const mirror = (P) => { const M = P.slice(), leg = (a, b) => { for (let k = 0; k < 8; k++) M[a + k] = P[b + k] * (k === 0 || k === 4 || k === 5 ? -1 : 1); }, hand = (a, b) => { for (let k = 0; k < 10; k++) M[a + k] = P[b + k] * (k === 0 || k === 4 || k === 5 || k === 7 ? -1 : 1); }; M[0] = -P[0]; for (let k = 4; k < 15; k += 3) { M[k] = -P[k]; M[k + 1] = -P[k + 1]; } leg(15, 23); leg(23, 15); hand(31, 41); hand(41, 31); return M; };
  const DOWN = (() => {
    const back = fallen({ hips: [0.02, 0.155, 0.3], bend: [-1.5, 0.1, 0, -1.53, 0.12, 0, -1.54, 0.16, 0.04, -1.4, 0.3, 0.45], left: [-0.17, 0.1, -0.5, 0.95, 0.5, -0.5, 1, 0], right: [0.2, 0.09, -0.16, 0.05, -0.35, 0.5, 1, -0.2], hands: [[[-0.56, 0.055, 0.72], [0, -1, 0.1], [0.8, 0, 0.25], [-0.3, 0.2, 1]], [[0.5, 0.055, 0.42], [0.1, -1, 0], [-0.55, 0, 0.8], [1, 0.3, 0.2]]] });
    const face = fallen({ hips: [0, 0.165, -0.22], bend: [1.52, 0, 0, 1.5, 0.05, 0, 1.5, 0.12, 0.05, 1.42, 0.7, 0], left: [-0.14, 0.12, 0.58, -1.35, 0.3, -0.7, -0.2, -0.4], right: [0.24, 0.12, 0.36, -1.3, -0.6, 1, 0.1, -0.5], hands: [[[-0.4, 0.06, -1.02], [0, 1, 0], [0.1, 0, 1], [-1, 0.25, 0.3]], [[0.36, 0.06, -0.42], [0, 1, 0], [-0.3, 0, -1], [1, 0.3, 0]]] });
    const side = fallen({ hips: [0.34, 0.2, 0.02], bend: [0.25, 0, -1.42, 0.2, 0.1, -1.46, 0.25, 0.1, -1.5, 0.35, 0.2, -1.38], left: [-0.16, 0.2, -0.16, -0.3, 1.2, 0, 0.35, -1], right: [-0.36, 0.1, 0.16, -0.5, 1.4, 0, 0.1, -1], hands: [[[0.72, 0.07, -0.4], [0, 1, -0.3], [0.1, 0.2, 1], [0.1, 1, 0]], [[1.1, 0.06, -0.36], [0, 1, 0], [0, 0, 1], [0.2, 0.1, -1]]] });
    const twist = fallen({ hips: [-0.1, 0.15, 0.26], bend: [-1.3, 0.5, 0.35, -1.45, 0.6, 0.2, -1.5, 0.7, 0.1, -1.35, 0.3, -0.4], left: [-0.36, 0.1, -0.3, 0.6, 0.9, -0.8, 0.8, -0.3], right: [0.1, 0.1, -0.46, 0.8, 0.1, 0.1, 1, 0], hands: [[[-0.12, 0.2, 0.62], [0, 1, 0], [-1, -0.2, 0.2], [-1, 0.3, 0.3]], [[0.72, 0.055, 0.7], [0, -1, 0], [-1, 0, 0], [0.3, 0.1, 1]]] });
    const knees = fallen({ hips: [0, 0.42, 0.06], bend: [0.18, 0, 0, 0.45, 0, 0.05, 0.75, 0.05, 0.1, 0.9, 0.1, 0.1], left: [-0.15, 0.13, 0.36, -1.3, 0.1, -0.15, -0.5, -1], right: [0.15, 0.13, 0.38, -1.3, -0.1, 0.15, -0.5, -1], hands: [[[-0.25, 0.55, -0.34], [-1, 0, 0], [0, 1, 0.2], [-0.6, 0, 1]], [[0.27, 0.5, -0.24], [1, 0, 0], [0, 1, 0.2], [0.6, 0, 1]]] });
    const fold = fallen({ hips: [0.08, 0.17, 0.05], bend: [1.3, -0.15, -0.35, 1.45, -0.2, -0.2, 1.52, -0.25, -0.1, 1.4, -0.8, 0], left: [-0.16, 0.12, 0.5, -1.4, 0.1, -0.5, 0.2, -0.8], right: [0.24, 0.1, 0.34, -1.2, -0.7, 0.7, 0.3, -1], hands: [[[-0.3, 0.055, -0.55], [0, 1, 0], [-0.1, 0, 1], [-1, 0.2, 0]], [[0.5, 0.055, -0.62], [0, 1, 0], [-0.5, 0, 0.8], [1, 0.2, 0.2]]] });
    return [{ end: back }, { end: twist }, { end: face }, { mid: knees, end: fold }, { end: side }, { end: mirror(side) }];
  })();
  const BACK = [0, 1, 3, 0, 4, 1, 5], FRONT = [2, 3, 3], RIGHT = [4, 1], LEFT = [5, 1];
  /* Начать падение. (x, z) — куда толкнула пуля (в мире) или 0, 0, если неизвестно; free(x, z) — есть ли там место */
  function drop(s, x, z, n, free) {
    const c = cos(s.turn), q = sin(s.turn), r = x * c - z * q, f = -(x * q + z * c), k = (s.seed * 7 + n * 3) | 0; let list = !x && !z ? [k % 6] : abs(f) >= abs(r) * 0.8 ? (f < 0 ? BACK : FRONT) : r > 0 ? RIGHT : LEFT, kind = list[k % list.length];
    const AT = [[0, 1], [0.1, 1], [0, -1], [0, -0.7], [1, 0], [-1, 0]]; for (let i = 0; free && i < 6; i++) { const [a, b] = AT[kind]; if (free(a * c + b * q, b * c - a * q)) break; kind = (kind + 1) % 6; }
    s.way = kind; s.D.set(s.P); s.twist = ((k % 5) - 2) * 0.12;
  }
  function collapse(s, t) {
    const P = s.P, D = s.D, { mid, end } = DOWN[s.way], cut = mid ? 0.42 : 0, late = mid && t > cut, from = late ? mid : D, to = mid && !late ? mid : end, T = late ? t - cut : t, slow = mid && !late ? 0.42 : 0.62;
    const all = smooth(T / slow), body = smooth(T / slow) ** 1.35, fall = min(1, T / (slow * 0.86)) ** 2, arms = smooth(T / (slow * 1.12)), legs = smooth((T - 0.06) / slow);
    for (let i = 0; i < P_GUN; i++) { const e = i === 1 ? fall : i < 3 ? all : i < 15 ? body : i < 31 ? legs : arms; P[i] = from[i] + (to[i] - from[i]) * e; }
    for (const f of P_LEG) { const a = P[f + 3], n = 0.09 * cos(a) + max(-0.19 * sin(a), 0.08 * sin(a)); P[f + 1] = max(P[f + 1], lerp(n, 0.07, mid && !late ? 0 : legs)); }      // носок не уходит в пол
    for (const h of P_HAND) { let dot = 0; for (let k = 3; k < 7; k++) dot += from[h + k] * to[h + k]; if (dot < 0) for (let k = 3; k < 7; k++) P[h + k] = from[h + k] + (-to[h + k] - from[h + k]) * arms; }
    const g = P_GUN, hit = sqrt(max(0.01, D[g + 1] - 0.03) / 4.9), d = min(1, t / hit); P[g] = D[g] + 0.16 * d; P[g + 1] = max(0.03, D[g + 1] - 4.9 * t * t) + (t > hit ? 0.05 * max(0, sin((t - hit) * 16)) * Math.exp(-(t - hit) * 9) : 0); P[g + 2] = D[g + 2] - 0.18 * d; P[g + 3] = D[g + 3] * (1 - d); P[g + 4] = D[g + 4] + 0.9 * d; P[g + 5] = D[g + 5] + (1.5 - D[g + 5]) * d; s.item = 0; s.limp = mid && !late ? 0 : legs;
  }

  // ——— Боец целиком
  const start = () => ({ P: new Float32Array(SIZE), D: new Float32Array(SIZE), fresh: true, turn: 0, base: 0, phase: 0, crouch: 0, prone: 0, run: 0, pace: 0, air: 0, dash: 0, lean: 0, aimed: 0, load: 0, cook: 0, swap: 0, skid: 0, knife: 0, health: 0, flinch: 0, flinchSide: 1, recoil: 0, fall: 0, land: 0, cooking: false, toss: 0, loading: 0, loadTime: 0, ux: 0, uz: -1, back: false, stepT: 0, item: 0, limp: 0, way: 0, twist: 0, miss: 0, seed: 0, falls: 0, near: true });
  function soldier(team, kind = 0) {
    const root = new THREE.Group(), bones = JOINT.map((p) => { const b = new THREE.Bone(); b.position.set(...p); root.add(b); return b; }), skin = new THREE.SkinnedMesh(bodyGeometry(team, kind, true), material()), far = new THREE.SkinnedMesh(bodyGeometry(team, kind, false), skin.material);
    root.add(skin, far); root.updateMatrixWorld(true); const sk = new THREE.Skeleton(bones), ball = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 2.1);
    for (const q of [skin, far]) { q.bind(sk); q.boundingSphere = ball; q.receiveShadow = true; } far.castShadow = true;
    const g = new THREE.Mesh(undefined, skin.material), muzzle = new THREE.Object3D(); g.castShadow = g.receiveShadow = true; g.visible = false; g.add(muzzle); root.add(g); g.layers.enable(2);
    const s = Object.assign(start(), { root, bones, skin, far, gun: g, muzzle, gunId: '', hold: null, kind, team, dispose: () => sk.dispose() }); s.near = false; detail(s, true); return s;
  }
  // Вблизи — подробная сетка, а тень от простой; вдали простая и на экране. Слой 2 — подвижные тени
  function detail(s, near) { if (s.near === near) return; s.near = near; s.skin.visible = near; if (near) s.far.layers.set(2); else { s.far.layers.set(0); s.far.layers.enable(2); } }
  function giveGun(s, id, att) { if (s.gunId === id + att) return; s.gunId = id + att; const h = (s.hold = hold(id, att)); s.gun.geometry = h.geo; s.gun.visible = true; s.muzzle.position.copy(h.muzzle); }
  function forget() { Guns.forget(); holds.clear(); for (const b of bodies.values()) b.dispose(); bodies.clear(); }
  return { gun, arm, HOLD, knife, soldier, giveGun, forget, material, prepare, steer, apply, drop, collapse, detail, KINDS, JOINT };
})();
