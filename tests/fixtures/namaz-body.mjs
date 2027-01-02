/* Выдуманный человек для проверок «Намаза»: скелет с обычными пропорциями тела (доли роста), позы из углов суставов, съёмка телефоном с перспективой.
 * От порогов распознавания не зависит. Настоящих людей и записей здесь нет. Оси тела: вперёд f, влево l, вверх u; метры. */
const D = Math.PI / 180;
export function dice(seed = 1) { let s = seed >>> 0; const u = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; return { u, g: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }; }
/** Углы от вертикали, вперёд +: голень, бедро, корпус, голова; yaw — поворот головы вправо; hands — где кисти. */
export const POSE = {
  stand: { shin: 0, thigh: 0, trunk: 2, head: 15, yaw: 0, hands: 'belly' }, straight: { shin: 0, thigh: 0, trunk: 0, head: 5, yaw: 0, hands: 'down' },
  bow: { shin: -4, thigh: -8, trunk: 80, head: 88, yaw: 0, hands: 'knees' }, sujud: { shin: 90, thigh: 5, trunk: 112, head: 135, yaw: 0, hands: 'floor' }, sit: { shin: 90, thigh: -76, trunk: 6, head: 18, yaw: 0, hands: 'lap' },
  salamR: { shin: 90, thigh: -76, trunk: 4, head: 8, yaw: 70, hands: 'lap' }, salamL: { shin: 90, thigh: -76, trunk: 4, head: 8, yaw: -70, hands: 'lap' },
  kneel: { shin: 88, thigh: 0, trunk: 8, head: 15, yaw: 0, hands: 'down' }, squat: { shin: 38, thigh: -75, trunk: 45, head: 35, yaw: 0, hands: 'knees' },
  chair: { shin: 0, thigh: -88, trunk: 4, head: 8, yaw: 0, hands: 'lap' }, pick: { shin: 8, thigh: -30, trunk: 112, head: 125, yaw: 0, hands: 'feet' }, lean: { shin: 0, thigh: -2, trunk: 20, head: 30, yaw: 0, hands: 'down' }
};
export const mix = (a, b, k) => { const s = k * k * (3 - 2 * k), o = {}; for (const n of ['shin', 'thigh', 'trunk', 'head', 'yaw']) o[n] = a[n] + (b[n] - a[n]) * s; o.hands = a.hands; o.hands2 = b.hands; o.k = s; return o; };
/** 33 точки тела в метрах. */
function body(p, H) {
  const go = (o, a, n) => ({ f: o.f + Math.sin(a * D) * n * H, u: o.u + Math.cos(a * D) * n * H }), ank = { f: 0, u: 0.039 * H }, knee = go(ank, p.shin, 0.246), hip = go(knee, p.thigh, 0.245), sh = go(hip, p.trunk, 0.288), ear = go(sh, p.head, 0.105);
  const hand = n => n === 'belly' ? { f: hip.f + 0.13 * H, u: hip.u + 0.09 * H, w: 0.03 } : n === 'down' ? { f: sh.f, u: Math.max(0.03, sh.u - 0.33 * H), w: 0.14 } : n === 'knees' ? { f: knee.f + 0.02, u: knee.u + 0.02, w: 0.07 } : n === 'floor' ? { f: sh.f + 0.06 * H, u: 0.02, w: 0.15 } : n === 'feet' ? { f: 0.14 * H, u: 0.06 * H, w: 0.05 } : { f: (hip.f + knee.f * 2) / 3, u: knee.u + 0.05 * H, w: 0.07 };
  const a = hand(p.hands), b = p.hands2 ? hand(p.hands2) : a, k = p.k || 0, wr = { f: a.f + (b.f - a.f) * k, u: a.u + (b.u - a.u) * k, w: a.w + (b.w - a.w) * k }, el = { f: (sh.f + wr.f) / 2 - 0.02 * H, u: (sh.u + wr.u) / 2, w: 0.15 };
  /* голова: ось вдоль head, лицо — перпендикулярно оси; поворот вокруг оси */
  const up = { f: Math.sin(p.head * D), u: Math.cos(p.head * D) }, face = { f: Math.cos(p.head * D), u: -Math.sin(p.head * D) }, c = Math.cos(p.yaw * D), s = Math.sin(p.yaw * D), m = H / 1.75;
  const on = (fw, left, hi) => { const x = fw * c + left * s, l = left * c - fw * s; return { f: ear.f + (face.f * x + up.f * hi) * m, u: Math.max(0.01, ear.u + (face.u * x + up.u * hi) * m), l: l * m }; };
  const P = Array(33), two = (i, o, w) => { P[i] = { f: o.f, u: o.u, l: w * H }; P[i + 1] = { f: o.f, u: o.u, l: -w * H }; };
  P[0] = on(0.11, 0, -0.01); [[1, 0.015], [2, 0.03], [3, 0.045]].forEach(([i, w]) => { P[i] = on(0.085, w, 0.03); P[i + 3] = on(0.085, -w, 0.03); }); P[7] = on(0, 0.075, 0); P[8] = on(0, -0.075, 0); P[9] = on(0.09, 0.025, -0.05); P[10] = on(0.09, -0.025, -0.05);
  two(11, sh, 0.108); two(13, el, el.w); two(15, wr, wr.w); for (const i of [17, 19, 21]) two(i, { f: wr.f + 0.05, u: wr.u }, wr.w); two(23, hip, 0.058); two(25, knee, 0.06); two(27, ank, 0.06); two(29, { f: ank.f - 0.05, u: ank.u - 0.03 }, 0.06); two(31, { f: ank.f + 0.12 * (1 - p.shin / 90), u: 0.02 }, 0.065);
  return P;
}
/** Точки в кадре. cam: d — расстояние, h — высота телефона, pitch — наклон вниз, roll — завал набок, turn — куда человек повёрнут (0 — лицом, 90 — виден левый бок, −90 — правый), side — сдвиг в кадре, f — фокус в высотах кадра. */
export function shoot(p, cam = {}, rnd = dice(1), mem = {}) {
  const { H = 1.75, d = 2.6, h = 0.9, pitch = 0, roll = 0, turn = 0, side = 0, f = 0.85, aspect = 0.75, noise = 1, deep = 0.75, off = 0 } = cam, t = turn * D, c = Math.cos(t), s = Math.sin(t), cp = Math.cos(pitch * D), sp = Math.sin(pitch * D), cr = Math.cos(roll * D), sr = Math.sin(roll * D), B = body(p, H), low = p.shin > 60, down = low && p.trunk > 70, frontal = Math.abs(c), hipD = d;
  const eye = B.map(q => { const fw = q.f + off, R = -fw * s + q.l * c + side, Z = d - fw * c - q.l * s, U = q.u - h; return { R, U: U * cp + Z * sp, Z: Z * cp - U * sp }; }), hz = (eye[23].Z + eye[24].Z) / 2;
  mem.n ||= Array.from({ length: 33 }, () => [0, 0, 0]);
  return eye.map((q, i) => {
    const Z = Math.max(0.15, q.Z), x0 = f * q.R / Z, y0 = -f * q.U / Z, far = Math.abs(s) > 0.5 && i > 10 && (i % 2 === 1) !== s > 0;          // левые точки нечётные: при turn > 0 виден левый бок
    let v = 0.97, k = 1; if (far) { v = 0.6; k = 2; }
    if (frontal > 0.6 && low) { if (i >= 27) { v = 0.2; k = 3; } else if (down && i >= 25) { v = 0.25; k = 3; } else if (down && i >= 23) { v = 0.45; k = 2; } }
    if (down && i < 11) { v = 0.6; k = 2; } const gone = Math.cos((turn + p.yaw) * D); if (i < 11 && !down && gone < -0.3) { v = i === 7 || i === 8 ? 0.7 : 0.3; k = 2.5; }
    const e = mem.n[i]; for (let n = 0; n < 3; n++) e[n] = e[n] * 0.7 + rnd.g() * 0.7 * k; const sig = 0.005 * noise, x = x0 * cr - y0 * sr + e[0] * sig, y = x0 * sr + y0 * cr + e[1] * sig, X = 0.5 + x / aspect, Y = 0.5 + y;
    if (X < 0 || X > 1 || Y < 0 || Y > 1) v *= 0.25;
    return { x: X, y: Y, z: ((q.Z - hz) * f / hipD * deep + e[2] * 0.02 * noise) / aspect, v: Math.max(0.01, Math.min(1, v + rnd.g() * 0.02)) };
  });
}
/** Как человек переходит из позы в позу: через присед и колени. */
const VIA = { 'stand>sujud': ['squat', 'kneel'], 'sujud>stand': ['kneel', 'squat'], 'sit>stand': ['kneel', 'squat'], 'stand>sit': ['squat', 'kneel'], 'salamL>stand': ['kneel', 'squat'], 'salamR>stand': ['kneel', 'squat'] };
/** Кадры по расписанию [[поза, мс]…]: { t, pts, real } — real пустой, пока человек движется. gone — поза 'gone': человека нет. */
export function film(plan, cam = {}, o = {}) {
  const { fps = 15, seed = 1, drop = 0, spike = 0, move = 1400 } = o, rnd = dice(seed), mem = {}, cuts = []; let T = o.from || 0, was = null;
  for (const [name, ms] of plan) { if (was && was !== 'gone' && name !== 'gone' && was !== name) { const way = [was, ...(VIA[was + '>' + name] || []), name], n = way.length - 1, one = (n > 1 ? move * 1.6 : move * 0.7) / n; for (let i = 0; i < n; i++) { cuts.push({ a: way[i], b: way[i + 1], from: T, to: T + one }); T += one; } } cuts.push({ a: name, b: name, from: T, to: T + ms, real: name }); T += ms; was = name; }
  const out = []; let t = o.from || 0, c = 0; while (t < T) { while (cuts[c].to <= t) c++; const q = cuts[c], k = (t - q.from) / (q.to - q.from), empty = q.a === 'gone' || rnd.u() < drop; let pts = empty ? [] : shoot(q.a === q.b ? { ...POSE[q.a], trunk: POSE[q.a].trunk + Math.sin(t / 900) * 1.5 } : mix(POSE[q.a], POSE[q.b], k), cam, rnd, mem); if (pts.length && rnd.u() < spike) pts = pts.map(p => ({ ...p, x: p.x + rnd.g() * 0.15, y: p.y + rnd.g() * 0.15 })); out.push({ t: Math.round(t), pts, real: q.real || '' }); t += 1000 / fps * (0.75 + rnd.u() * 0.5); }
  return out;
}
