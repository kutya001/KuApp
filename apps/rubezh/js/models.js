'use strict';
/* Бойцы: одна сетка с костями, один вызов отрисовки; оружие в руках — ещё один. Само оружие и руки игрока — guns.js. */
const Models = (() => {
  const { gun, gunFar, arm, hand, HOLD, knife, TEAM, material, DARK, RUB } = Guns;

  /* Боец: одна сетка с костями. Кости: 0 тело, 1 корпус, 2 голова, 3 бедро Л, 4 голень Л, 5 бедро П, 6 голень П, 7 руки с оружием.
   * Колени, пояс и плечи принадлежат двум костям сразу, поэтому сгибаются без разрывов. */
  const bodies = [];
  function bodyGeometry(team) {
    if (bodies[team]) return bodies[team];
    const m = new Mesher(), t = TEAM[team], CL = [0.95, 0, 1], V = [0.92, 0, 0.0], S = 12, box = (x, y, z, w, h, d, mm, c, bone, o = {}) => m.box(x, y - h / 2, z, w, h, d, mm, c, { bevel: Math.min(w, h, d) * 0.3, bone, ...o }), ring = (P, seg, mat, tint) => m.tube(P.map(([x, y, z, deep, wide, ...k]) => [x, y, z, wide, deep, ...k]), seg, mat, tint);      // сечение: глубина, ширина
    for (const [s, hip, knee] of [[-1, 3, 4], [1, 5, 6]]) {
      const x = s * 0.105;
      m.tube([[x * 0.8, 0.98, 0.005, 0.105, 0.115, 0, 1], [x, 0.9, 0, 0.1, 0.108, hip, 0.6, 0, 0.4], [x, 0.78, -0.005, 0.094, 0.102, hip, 1], [x, 0.62, -0.005, 0.082, 0.088, hip, 1], [x, 0.53, -0.008, 0.074, 0.078, hip, 0.85, knee, 0.15], [x, 0.47, -0.01, 0.07, 0.074, hip, 0.5, knee, 0.5], [x, 0.41, -0.004, 0.071, 0.074, hip, 0.12, knee, 0.88], [x, 0.3, 0.008, 0.07, 0.076, knee, 1], [x, 0.18, 0.006, 0.063, 0.066, knee, 1], [x, 0.14, 0.004, 0.066, 0.07, knee, 1], [x, 0.12, 0.004, 0.05, 0.055, knee, 1]], S, CL, t.cloth);
      m.tube([[x, 0.2, 0.004, 0.052, 0.056, knee, 1], [x, 0.19, 0.004, 0.06, 0.066, knee, 1], [x, 0.1, 0.0, 0.056, 0.064, knee, 1], [x, 0.07, -0.01, 0.052, 0.07, knee, 1]], 10, [0.8, 0], 0x4a3e30); box(x, 0.055, -0.052, 0.104, 0.085, 0.255, [0.8, 0], 0x4a3e30, knee); box(x, 0.014, -0.05, 0.11, 0.028, 0.27, RUB, 0x24221f, knee, { bevel: 0.008 });
      box(x, 0.475, -0.078, 0.115, 0.14, 0.045, [0.7, 0], t.vest, knee); box(x + s * 0.09, 0.7, 0.0, 0.05, 0.16, 0.13, V, t.vest, hip); box(x + s * 0.095, 0.765, 0, 0.055, 0.03, 0.135, V, t.pack, hip);
    }
    ring([[0, 0.9, 0, 0.11, 0.15, 0, 1], [0, 0.95, 0, 0.13, 0.182, 0, 0.6, 1, 0.4], [0, 1.02, 0, 0.122, 0.172, 1, 0.8, 0, 0.2], [0, 1.14, 0, 0.125, 0.178, 1, 1], [0, 1.28, 0, 0.13, 0.2, 1, 1], [0, 1.38, 0.0, 0.118, 0.205, 1, 1], [0, 1.44, 0.004, 0.092, 0.165, 1, 1], [0, 1.475, 0.006, 0.06, 0.075, 1, 1], [0, 1.53, 0, 0.052, 0.054, 1, 0.5, 2, 0.5]], 16, CL, t.cloth);      // корпус
    // Бронежилет, подсумки, рация, рюкзак
    ring([[0, 1.05, 0, 0.14, 0.186, 1, 1], [0, 1.06, 0, 0.152, 0.2, 1, 1], [0, 1.2, 0, 0.156, 0.204, 1, 1], [0, 1.34, 0, 0.15, 0.196, 1, 1], [0, 1.4, 0, 0.13, 0.17, 1, 1], [0, 1.41, 0, 0.1, 0.14, 1, 1]], 16, V, t.vest);
    for (const s of [-1, 1]) (box(s * 0.105, 1.42, 0.0, 0.062, 0.035, 0.25, V, t.vest, 1), box(s * 0.13, 1.06, -0.13, 0.07, 0.12, 0.06, V, t.pack, 1)); for (let i = -1; i < 2; i++) (box(i * 0.088, 1.14, -0.168, 0.078, 0.15, 0.05, V, t.vest, 1), box(i * 0.088, 1.2, -0.172, 0.08, 0.05, 0.05, V, t.pack, 1)); box(0, 1.31, -0.158, 0.22, 0.09, 0.02, V, t.pack, 1); box(0.0, 1.32, -0.17, 0.09, 0.035, 0.012, [0.7, 0], t.band, 1);
    ring([[0, 0.965, 0, 0.135, 0.188, 1, 1], [0, 0.97, 0, 0.143, 0.197, 1, 1], [0, 1.02, 0, 0.141, 0.194, 1, 1], [0, 1.025, 0, 0.13, 0.185, 1, 1]], 16, [0.8, 0], 0x2e2c28); box(-0.19, 0.95, 0.03, 0.06, 0.13, 0.1, V, t.pack, 1);
    box(0, 1.24, 0.215, 0.27, 0.34, 0.14, V, t.pack, 1, { bevel: 0.045 }); box(0, 1.17, 0.3, 0.2, 0.17, 0.05, V, t.vest, 1, { bevel: 0.02 }); m.tube([[-0.15, 1.435, 0.21, 0.01, 0.01, 1, 1], [-0.145, 1.435, 0.21, 0.052, 0.052, 1, 1], [0.145, 1.435, 0.21, 0.052, 0.052, 1, 1], [0.15, 1.435, 0.21, 0.01, 0.01, 1, 1]], 10, CL, t.cloth); box(-0.14, 1.36, 0.13, 0.05, 0.12, 0.04, [0.6, 0], 0x26282b, 1); m.tube([[-0.14, 1.42, 0.13, 0.005, 0.005, 1, 1], [-0.145, 1.64, 0.15, 0.003, 0.003, 1, 1]], 5, RUB, 0x202124);
    // Голова: балаклава, кожа вокруг глаз, очки, шлем с обвязкой
    const head = (g, x, y, z, s, mm, c) => m.add(g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(...s)), mm, c, { bone: 2, cx: 0, cz: 0 }), ball = new THREE.SphereGeometry(1, 16, 12);
    head(ball, 0, 1.605, 0, [0.094, 0.122, 0.108], [0.95, 0], team ? 0x3c3c42 : 0x6a6448); head(ball, 0, 1.585, -0.016, [0.084, 0.05, 0.1], [0.6, 0], 0xc89878); box(0, 1.592, -0.098, 0.15, 0.056, 0.036, [0.08, 0.4], 0x28323e, 2, { bevel: 0.014 }); ring([[0, 1.58, 0, 0.11, 0.1, 2, 1], [0, 1.58, 0, 0.114, 0.104, 2, 1], [0, 1.604, 0, 0.116, 0.106, 2, 1], [0, 1.604, 0, 0.11, 0.1, 2, 1]], 16, [0.8, 0], 0x25272a);
    const dome = new THREE.SphereGeometry(1, 20, 9, 0, Math.PI * 2, 0, Math.PI * 0.53); head(dome, 0, 1.63, 0.008, [0.13, 0.135, 0.15], [0.75, 0, 1], t.helmet); ring([[0, 1.618, 0.008, 0.149, 0.129, 2, 1], [0, 1.613, 0.008, 0.156, 0.136, 2, 1], [0, 1.626, 0.008, 0.156, 0.136, 2, 1], [0, 1.632, 0.008, 0.149, 0.129, 2, 1]], 20, [0.75, 0], t.helmet);
    ring([[0, 1.672, 0.008, 0.143, 0.1235, 2, 1], [0, 1.674, 0.008, 0.149, 0.129, 2, 1], [0, 1.696, 0.008, 0.1405, 0.1215, 2, 1], [0, 1.698, 0.008, 0.135, 0.116, 2, 1]], 20, [0.6, 0, 0, 0.03], t.band); box(0, 1.72, -0.125, 0.045, 0.05, 0.035, DARK, 0x2c2e32, 2); for (const s of [-1, 1]) { box(s * 0.13, 1.64, 0.01, 0.022, 0.03, 0.12, DARK, 0x2c2e32, 2); box(s * 0.108, 1.598, 0.012, 0.045, 0.075, 0.06, [0.7, 0], 0x33363a, 2); }
    // Руки держат оружие; плечи наполовину за корпусом
    const A = 1.37, arm1 = (P) => m.tube(P, 10, CL, t.cloth);
    arm1([[0.15, A + 0.02, 0, 0.05, 0.07, 1, 1], [0.2, A + 0.02, 0, 0.066, 0.072, 1, 0.5, 7, 0.5], [0.245, A - 0.04, 0, 0.062, 0.064, 7, 1], [0.285, A - 0.17, 0.005, 0.054, 0.055, 7, 1], [0.3, A - 0.24, -0.02, 0.052, 0.054, 7, 1], [0.24, A - 0.27, -0.08, 0.047, 0.048, 7, 1], [0.155, A - 0.222, -0.155, 0.036, 0.037, 7, 1]]);
    arm1([[-0.15, A + 0.02, 0, 0.05, 0.07, 1, 1], [-0.2, A + 0.02, 0, 0.066, 0.072, 1, 0.5, 7, 0.5], [-0.245, A - 0.04, -0.03, 0.062, 0.064, 7, 1], [-0.25, A - 0.15, -0.12, 0.054, 0.055, 7, 1], [-0.235, A - 0.22, -0.2, 0.052, 0.053, 7, 1], [-0.1, A - 0.23, -0.33, 0.046, 0.046, 7, 1], [0.032, A - 0.178, -0.44, 0.036, 0.036, 7, 1]]);
    for (const s of [-1, 1]) m.tube([[s * 0.256, A - 0.07, s < 0 ? -0.055 : 0, 0.06, 0.062, 7, 1], [s * 0.258, A - 0.072, s < 0 ? -0.057 : 0, 0.07, 0.072, 7, 1], [s * 0.27, A - 0.115, s < 0 ? -0.09 : 0.003, 0.068, 0.07, 7, 1], [s * 0.271, A - 0.118, s < 0 ? -0.092 : 0.003, 0.055, 0.057, 7, 1]], 10, [0.8, 0], t.band);
    const held = (M) => M.premultiply(new THREE.Matrix4().setPosition(0.09, A - 0.14, -0.24)); hand(m, held(HOLD.grip()), 1, { seg: 5, bone: 7 }); hand(m, held(HOLD.fore(0, 0.042, -0.25, 0.05)), -1, { seg: 5, bone: 7 });
    const c = m.cells; if (c.size > 1) throw Error('Боец собран не в одну сетку');
    return (bodies[team] = m.build()[0]);
  }
  function soldier(team) {
    const root = new THREE.Group(), B = Array.from({ length: 8 }, () => new THREE.Bone()), [body, torso, head, hl, kl, hr, kr, arms] = B, q = new THREE.SkinnedMesh(bodyGeometry(team), material());
    torso.position.y = 0.9; head.position.y = 0.6; arms.position.y = 0.47; hl.position.set(-0.105, 0.9, 0); hr.position.set(0.105, 0.9, 0); kl.position.y = kr.position.y = -0.43;
    body.add(torso, hl, hr); torso.add(head, arms); hl.add(kl); hr.add(kr); root.add(body, q); root.updateMatrixWorld(true);
    q.bind(new THREE.Skeleton(B)); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.7); q.castShadow = q.receiveShadow = true;
    const g = new THREE.Mesh(undefined, material()); g.position.set(0.09, -0.14, -0.24); g.castShadow = true; g.receiveShadow = true; const muzzle = new THREE.Object3D(); g.add(muzzle); arms.add(g); g.visible = false;
    return { root, body, torso, head, legs: [{ hip: hl, knee: kl }, { hip: hr, knee: kr }], arms, skin: q, gun: g, muzzle, gunId: '', dispose: () => q.skeleton.dispose() };
  }
  function giveGun(s, id, att) { if (s.gunId === id + att) return; s.gunId = id + att; const g = gunFar(id, att); s.gun.geometry = g.geo; s.gun.visible = true; s.muzzle.position.copy(g.muzzle); }
  function forget() { Guns.forget(); bodies.forEach((b) => b.dispose()); bodies.length = 0; }
  return { gun, arm, HOLD, knife, soldier, giveGun, forget, material };
})();
