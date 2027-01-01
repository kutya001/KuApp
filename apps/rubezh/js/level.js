'use strict';
/* Вид карты. Столкновения считает sim.js по map.boxes; здесь по map.props строятся подробные предметы тех же размеров.
 * Украшения без столкновений не закрывают проходы, окна и обзор на высоте человека. */
const Level = (() => {
  const TINT = { contRed: 0x9c4638, contBlue: 0x3a6a9c, contGreen: 0x5d7a4a, rust: 0xb8795a }, M4 = () => new THREE.Matrix4(), ROT = (x, y, z, yaw = 0, pitch = 0, roll = 0, s = [1, 1, 1]) => M4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(...s));
  const RUBBER = 0x2c2d30, DARK = 0x4a4b4e;

  // Листва, хвоя, пальмовые листья и трава — одна картинка на четыре клетки
  let leafTex = null;
  function foliageTexture() {
    if (leafTex) return leafTex;
    const S = 512, H = S / 2, cv = document.createElement('canvas'), r = new Random(9); cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true }), tone = (h, s, l) => `hsl(${h + r.range(-8, 8)} ${s}% ${l + r.range(-7, 7)}%)`;
    const blade = (x, y, a, len, w, c) => { g.fillStyle = c; g.beginPath(); const dx = Math.cos(a), dy = Math.sin(a); g.moveTo(x - dy * w, y + dx * w); g.quadraticCurveTo(x + dx * len * 0.5 - dy * w * 1.3, y + dy * len * 0.5 + dx * w * 1.3, x + dx * len, y + dy * len); g.quadraticCurveTo(x + dx * len * 0.5 + dy * w * 1.3, y + dy * len * 0.5 - dx * w * 1.3, x + dy * w, y - dx * w); g.fill(); };
    const clip = (x, y, draw) => { g.save(); g.beginPath(); g.rect(x + 2, y + 2, H - 4, H - 4); g.clip(); g.translate(x, y); draw(); g.restore(); };
    clip(0, 0, () => {                                                          // хвойная лапа: от левого края вправо
      for (let b = 0; b < 11; b++) { const t = b / 11, x = 6 + t * 200, len = (1 - t) * 92 + 24; for (const s of [-1, 1]) { const a = s * (0.95 - t * 0.35); for (let i = 0; i < 20; i++) { const k = i / 20, px = x + Math.cos(a) * len * k, py = 128 + Math.sin(a) * len * k; for (const q of [-0.8, 0.8]) blade(px, py, a + q, 17 * (1 - k * 0.4), 1.7, tone(112, 30, 26 + k * 12)); } } }
      g.strokeStyle = '#4b3a28'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 128); g.lineTo(215, 128); g.stroke();
    });
    clip(H, 0, () => { for (let i = 0; i < 260; i++) { const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; blade(x, y, r.range(0, 6.28), r.range(18, 30), r.range(5, 8), tone(88, 38, 24 + (i / 260) * 20)); } });
    clip(0, H, () => { for (let i = 0; i < 46; i++) { const t = i / 46, x = 8 + t * 226, len = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) * 112 + 6; for (const s of [-1, 1]) blade(x, 128, s * (1.15 - t * 0.55), len, 3.6, tone(82, 34, 30 + t * 8)); } g.strokeStyle = '#8a8a4c'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 128); g.lineTo(240, 128); g.stroke(); });
    clip(H, H, () => { for (let i = 0; i < 74; i++) { const x = r.range(40, 216); blade(x, 256, -Math.PI / 2 + (x - 128) / 210 + r.range(-0.25, 0.25), r.range(90, 236), r.range(2.2, 4.2), tone(80, 32, 28 + (i / 74) * 16)); } });
    const d = g.getImageData(0, 0, S, S).data;                                    // прозрачные точки красим в зелёный, иначе вдали появится тёмная кайма
    const out = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, j = ((S - 1 - y) * S + x) * 4, a = d[i + 3], own = a > 40; out[j] = own ? d[i] : 62; out[j + 1] = own ? d[i + 1] : 78; out[j + 2] = own ? d[i + 2] : 40; out[j + 3] = a; }
    leafTex = new THREE.DataTexture(out, S, S); leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.minFilter = THREE.LinearMipmapLinearFilter; leafTex.magFilter = THREE.LinearFilter; leafTex.generateMipmaps = true; leafTex.anisotropy = 4; leafTex.needsUpdate = true;
    return leafTex;
  }
  const CELL = { pine: [0, 0.5], leaf: [0.5, 0.5], palm: [0, 0], grass: [0.5, 0] };

  class Leaves {                                                             // карточки листвы: своя сетка, нормали — от середины кроны
    constructor(cell) { this.m = new Mesher(cell); }
    quad(cx, cz, pts, normals, kind, tint, sway) {
      const c = this.m.at(cx, cz), b = c.p.length / 3, [u, v] = CELL[kind], UV = [[0, 0], [1, 0], [1, 1], [0, 1]], col = Mesher.rgb(tint);
      pts.forEach((p, i) => { c.p.push(...p); c.n.push(...(normals[i] || normals[0])); c.u.push(u + 0.004 + UV[i][0] * 0.492, v + 0.004 + UV[i][1] * 0.492); c.t.push(...col); c.k.push((sway[i] ?? sway[0]) * 255, 0, 0, 0); });
      c.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }

  function build(map, quality) {
    const low = quality === 'low', m = new Mesher(26), leaves = new Leaves(26), grass = new Leaves(13), glass = new Mesher(), far = new Mesher(), r = new Random(41), th = map.theme, ground = th.ground;
    const box = (...a) => m.box(...a), paint = (mat) => (TINT[mat] ? ['paint', TINT[mat]] : [mat, 0xffffff]), cold = ground === 'snow' || ground === 'grass';
    const B = { bevel: low ? 0 : 0.03 };

    // ——— Простые коробки: стены, столбы, навесы
    const overlays = [];
    for (const b of map.boxes) {
      if (b.shape === 'none') continue;
      const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z, x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2, [mat, tint] = paint(b.mat);
      if (b.max.y <= 0.001) continue;                                                                     // земля — отдельно
      if (!b.solid && h < 0.05 && b.mat !== 'planks') { overlays.push(b); continue; }
      if (b.shape === 'rock') { rock(x, b.min.y, z, w, h, d, mat); continue; }
      if (b.shape === 'box') box(x, b.min.y, z, w, h, d, mat, tint, { skip: b.min.y <= 0 ? 'b' : '' });
      else m.cyl(x, b.min.y, z, w / 2, b.shape === 'cone' ? 0 : w / 2, h, mat, tint);
      if (b.solid && mat === 'rust' && h > 3) for (let y = 0.6; y < h; y += 1.6) for (const s of [-1, 1]) box(x + s * (w / 2 - 0.04), y, z, 0.1, 0.1, d + 0.06, 'rust', 0xd0a080);
      if (b.solid && h > 1 && h < 1.5 && Math.max(w, d) > 5) box(x, b.max.y - 0.02, z, w + 0.1, 0.1, d + 0.1, ground === 'sand' ? 'sandstone' : mat, 0xe8e0d0);                                    // верх невысокой стены
    }

    function rock(x, y, z, w, h, d, mat) {
      const g = new THREE.IcosahedronGeometry(0.6, Math.max(w, d) < 1 ? 1 : 2), p = g.attributes.position, a = r.range(0, 9);
      for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 0.94 + 0.13 * Math.sin(X * 7 + a) * Math.cos(Z * 6 + a * 2) + 0.1 * Math.sin(Y * 9 + X * 5 + a); p.setXYZ(i, clamp(X * k, -0.5, 0.5), clamp(Y * k, -0.42, 0.5), clamp(Z * k, -0.5, 0.5)); }
      g.computeVertexNormals();
      m.add(g, ROT(x, y + h / 2 - 0.02, z, 0, 0, 0, [w, h, d]), mat, 0xffffff);
    }
    const bag = new THREE.SphereGeometry(0.5, low ? 7 : 9, low ? 5 : 6); { const p = bag.attributes.position; for (let i = 0; i < p.count; i++) { const q = (v, e) => Math.sign(v) * Math.pow(Math.abs(v) * 2, e) / 2; p.setXYZ(i, q(p.getX(i), 0.6), q(p.getY(i), 0.75), q(p.getZ(i), 0.6)); } bag.computeVertexNormals(); }
    const wheel = (x, y, z, rad, wide, axis) => { m.cyl(x, y, z, rad, rad, wide, 'asphalt', 0x6a6a6c, { axis, seg: 18 }); m.cyl(x, y, z, rad * 0.58, rad * 0.58, wide + 0.02, 'paint', 0x8a8c8e, { axis, seg: 12 }); m.cyl(x, y, z, rad * 0.2, rad * 0.2, wide + 0.06, 'paint', DARK, { axis, seg: 8 }); };

    const PROPS = {
      crate([x, z, n = 1.1, y = 0]) {
        const t = [0xf0d8b0, 0xd8c8a8, 0xc8d0b0][(r.next() * 3) | 0], e = 0.09 * n;
        box(x, y + 0.03, z, n - 0.07, n - 0.06, n - 0.07, 'planks', t, { local: true });
        for (const s of [-1, 1]) for (const q of [-1, 1]) {
          const k = n / 2 - e / 2;
          box(x + s * k, y, z + q * k, e, n, e, 'wood', t, B);
          for (const Y of [0, n - e]) (box(x, y + Y, z + s * k, n - e * 2, e, e * (q > 0 ? 1 : 0.99), 'wood', t), q > 0 && box(x + s * k, y + Y, z, e, e, n - e * 2, 'wood', t));
        }
        for (const s of [-1, 1]) (box(x + s * (n / 2 - 0.03), y + 0.12 * n, z, 0.05, n * 0.76, e, 'wood', t, { pitch: 0.8 }), box(x, y + 0.12 * n, z + s * (n / 2 - 0.03), e, n * 0.76, 0.05, 'wood', t, { roll: 0.8 }));
      },
      barrel([x, z, mat = 'rust', y = 0]) {
        const t = mat === 'rust' ? [0xa8523a, 0x3f6f96, 0x6b7c48, 0xb08a3c][(r.next() * 4) | 0] : TINT[mat] || 0xc0c0c0, R = 0.33;
        m.tube([[x, y, z, 0.02], [x, y + 0.01, z, R], [x, y + 0.33, z, R], [x, y + 0.35, z, R + 0.02], [x, y + 0.37, z, R], [x, y + 0.68, z, R], [x, y + 0.7, z, R + 0.02], [x, y + 0.72, z, R], [x, y + 1.03, z, R], [x, y + 1.05, z, R + 0.02], [x, y + 1.05, z, R - 0.03], [x, y + 1.02, z, R - 0.04], [x, y + 1.02, z, 0.001]], low ? 12 : 18, 'paint', t);
        m.cyl(x + 0.16, y + 1.02, z, 0.04, 0.04, 0.03, 'paint', 0xd0d0d0, { seg: 8 });
      },
      sandbags([x, z, n, dir, h = 1]) {
        const rows = Math.round(h / 0.25), per = Math.round(n / 0.58);
        for (let i = 0; i < rows; i++) for (const side of [-0.17, 0.17]) for (let j = 0; j < per - (i & 1 ? 1 : 0); j++) {
          const u = (j + 0.5 + (i & 1 ? 0.5 : 0)) * (n / per) - n / 2, a = (dir === 'x' ? 0 : Math.PI / 2) + r.range(-0.09, 0.09), Y = (i + 0.5) * (h / rows);
          m.add(bag, ROT(dir === 'x' ? x + u : x + side, Y, dir === 'x' ? z + side : z + u, a, 0, r.range(-0.05, 0.05), [n / per + 0.05, h / rows + 0.07, 0.38]), 'sandbag', [0xffffff, 0xeadfc8, 0xd9d2b4][(r.next() * 3) | 0], { own: true, su: 2, sv: 1 });
        }
      },
      barrier([x, z, dir, n = 2.4]) {
        const P = [[-0.25, 0], [0.25, 0], [0.25, 0.1], [0.14, 0.34], [0.09, 1.05], [-0.09, 1.05], [-0.14, 0.34], [-0.25, 0.1]], a = dir === 'x' ? Math.PI / 2 : 0;
        m.plate(P, n - 0.03, low ? 0 : 0.02, 0, 0, 0, 'concrete', 0xf0eee8, { matrix: ROT(x, 0, z, a + Math.PI / 2) });
        for (const s of [-1, 1]) { const u = (s * n) / 4; box(dir === 'x' ? x + u : x, 0.6, dir === 'x' ? z : z + u, dir === 'x' ? 0.5 : 0.27, 0.14, dir === 'x' ? 0.27 : 0.5, 'paint', s > 0 ? 0xd8a020 : 0xc8c4b8); }
      },
      container([x, z, dir, mat, y = 0, open = false]) {
        const t = TINT[mat] || 0xb0b4b4, L = 6, W = 2.4, H = 2.6, P = (u, v) => (dir === 'x' ? [x + u, z + v] : [x + v, z + u]), bx = (u, Y, v, l, h, w, tint = t, o) => { const [X, Z] = P(u, v); box(X, y + Y, Z, dir === 'x' ? l : w, h, dir === 'x' ? w : l, 'paint', tint, o); };
        const ribs = low ? 10 : 18, step = (L - 0.3) / ribs;
        for (const s of [-1, 1]) {
          bx(0, 0.1, s * (W / 2 - 0.07), L - 0.1, H - 0.2, 0.05);
          for (let i = 0; i < ribs; i++) bx(-L / 2 + 0.15 + step * (i + 0.5), 0.14, s * (W / 2 - 0.035), step * 0.55, H - 0.28, 0.05, t, { bevel: low ? 0 : 0.022 });
          for (const Y of [0, H - 0.14]) bx(0, Y, s * (W / 2 - 0.06), L, 0.14, 0.12);
          for (const e of [-1, 1]) (bx(e * (L / 2 - 0.07), 0, s * (W / 2 - 0.07), 0.14, H, 0.14), [0, H - 0.13].forEach((Y) => bx(e * (L / 2 - 0.085), Y, s * (W / 2 - 0.085), 0.18, 0.14, 0.18, 0x77787a)));
        }
        bx(0, H - 0.09, 0, L - 0.1, 0.06, W - 0.2);
        for (let i = 0; i < ribs; i++) bx(-L / 2 + 0.15 + step * (i + 0.5), H - 0.05, 0, step * 0.5, 0.05, W - 0.24);
        if (open) { bx(0, 0.005, 0, L - 0.1, 0.02, W - 0.2, 0x9a8468); return; }
        for (const e of [-1, 1]) {
          bx(e * (L / 2 - 0.06), 0.1, 0, 0.06, H - 0.2, W - 0.2);
          if (e > 0) for (const v of [-0.85, -0.3, 0.3, 0.85]) { const [X, Z] = P(L / 2 - 0.01, v); m.cyl(X, y + 0.15, Z, 0.022, 0.022, H - 0.3, 'paint', 0xa8a8a4, { seg: 6 }); bx(L / 2 - 0.005, 1.05, v + 0.12, 0.03, 0.05, 0.26, 0x9a9a96); }
          else for (let i = 0; i < 7; i++) bx(-L / 2 + 0.035, 0.14, -W / 2 + 0.3 + i * 0.3, 0.05, H - 0.28, 0.16, t, { bevel: 0.02 });
        }
        for (const s of [-1, 1]) bx(-1.9, 1.75, s * (W / 2 - 0.005), 1.1, 0.42, 0.01, 0xe8e4d8);                     // номерная табличка
      },
      car([x, z, dir, mat = 'rust']) {
        const wreck = mat === 'rust', t = wreck ? 0x9c6a50 : TINT[mat], a = dir === 'x' ? Math.PI / 2 : 0, mx = ROT(x, 0, z, a), at = (u, v) => (dir === 'x' ? [x + u, z + v] : [x + v, z + u]), R = low ? 0 : 0.04;
        // Вдоль кузова: перёд — в сторону +u
        const arch = (c) => [[c + 0.44, 0.35], [c + 0.38, 0.58], [c + 0.2, 0.74], [c - 0.2, 0.74], [c - 0.38, 0.58], [c - 0.44, 0.35]];
        const body = [[-2.1, 0.42], [-2.1, 0.9], [-1.95, 1.0], [1.0, 1.0], [1.85, 0.92], [2.1, 0.78], [2.1, 0.42], [2.02, 0.35], ...arch(1.35), ...arch(-1.35), [-2.02, 0.35]];
        m.plate(body, 1.76, R, 0, 0, 0, 'paint', t, { matrix: mx, round: 2 });
        m.plate([[-1.5, 0.98], [-1.15, 1.58], [-1.0, 1.65], [0.25, 1.65], [0.42, 1.58], [0.95, 0.98]], 1.5, R, 0, 0, 0, 'paint', t, { matrix: mx, round: 2 });
        const win = (pts, th) => m.plate(pts, th, 0, 0, 0, 0, 'paint', wreck ? 0x17181a : 0x20282e, { matrix: mx });
        win([[-1.25, 1.06], [-1.02, 1.55], [-0.34, 1.55], [-0.34, 1.06]], 1.53); win([[-0.24, 1.06], [-0.24, 1.55], [0.24, 1.55], [0.66, 1.06]], 1.53);
        for (const [u0, y0, u1, y1] of [[0.94, 1.03, 0.43, 1.57], [-1.48, 1.03, -1.17, 1.56]]) { const s = u0 > 0 ? 1 : -1; win([[u0 + s * 0.015, y0], [u1 + s * 0.015, y1], [u1 - s * 0.02, y1], [u0 - s * 0.02, y0]], 1.34); }
        for (const u of [-1.35, 1.35]) for (const v of [-0.78, 0.78]) { const [X, Z] = at(u, v); wheel(X, 0.33, Z, 0.34, 0.24, dir === 'x' ? 'z' : 'x'); }
        const bit = (u, Y, v, l, h, w, c, o) => { const [X, Z] = at(u, v); box(X, Y, Z, dir === 'x' ? l : w, h, dir === 'x' ? w : l, 'paint', c, o); };
        for (const s of [-1, 1]) { bit(2.06, 0.66, s * 0.62, 0.1, 0.15, 0.34, 0xf4f2e6, B); bit(-2.08, 0.72, s * 0.66, 0.06, 0.14, 0.3, 0xa02018, B); bit(0.62, 1.02, s * 0.9, 0.16, 0.12, 0.08, t, B); bit(-0.55, 0.84, s * 0.885, 0.16, 0.025, 0.02, 0x303234); bit(0.35, 0.84, s * 0.885, 0.16, 0.025, 0.02, 0x303234); bit(-0.29, 0.44, s * 0.872, 0.012, 0.55, 0.01, 0x15161a); }
        bit(2.1, 0.4, 0, 0.1, 0.16, 1.7, 0x3a3c3e, B); bit(-2.1, 0.4, 0, 0.1, 0.16, 1.7, 0x3a3c3e, B); bit(2.085, 0.66, 0, 0.04, 0.14, 0.8, 0x1c1d1f); bit(0, 0.3, 0, 3.4, 0.1, 1.3, 0x242528);
      },
      truck([x, z, dir, mat = 'contGreen']) {
        const t = TINT[mat] || 0x5d7a4a, a = dir === 'x' ? Math.PI / 2 : 0, mx = ROT(x, 0, z, a), at = (u, v) => (dir === 'x' ? [x + u, z + v] : [x + v, z + u]), R = low ? 0 : 0.04;
        const bit = (u, Y, v, l, h, w, c, o, mm = 'paint') => { const [X, Z] = at(u, v); box(X, Y, Z, dir === 'x' ? l : w, h, dir === 'x' ? w : l, mm, c, o); };
        bit(-0.2, 0.55, 0, 6, 0.28, 1.0, 0x3a3c3c); bit(-0.8, 0.82, 0, 4.4, 0.1, 2.4, 0xb0a890, {}, 'planks');
        for (const s of [-1, 1]) { bit(-0.8, 0.9, s * 1.17, 4.4, 0.55, 0.06, t, B); for (let i = 0; i < 6; i++) bit(-2.9 + i * 0.84, 0.86, s * 1.2, 0.08, 0.6, 0.05, t); }
        bit(-2.97, 0.9, 0, 0.06, 0.55, 2.3, t, B);
        const tent = []; for (let i = 0; i <= 10; i++) { const k = (i / 10) * Math.PI; tent.push([-Math.cos(k) * 1.16, 1.42 + Math.pow(Math.sin(k), 0.55) * 1.36]); } // тент на дугах
        m.plate([...tent], 4.34, 0, 0, 0, 0, 'fabric', 0xffffff, { matrix: ROT(at(-0.8, 0)[0], 0, at(-0.8, 0)[1], a + Math.PI / 2) });
        if (!low) for (let i = 0; i < 5; i++) { const pts = tent.map(([v, Y]) => { const [X, Z] = at(-2.9 + i * 1.05, v); return [X, Y + 0.01, Z, 0.035]; }); m.tube(pts, 5, 'fabric', 0xb8b8a0); }
        m.plate([[1.5, 0.6], [1.5, 2.5], [1.6, 2.6], [2.45, 2.6], [2.6, 2.5], [3.0, 1.55], [3.3, 1.45], [3.3, 0.7], [3.2, 0.6]], 2.3, R, 0, 0, 0, 'paint', t, { matrix: mx, round: 2 });
        m.plate([[2.55, 2.42], [2.92, 1.6], [2.95, 1.6], [2.62, 2.42]], 2.0, 0, 0.0, 0, 0.03, 'paint', 0x1c252b, { matrix: mx });
        m.plate([[1.75, 1.6], [1.75, 2.4], [2.42, 2.4], [2.72, 1.6]], 2.33, 0, 0, 0, 0, 'paint', 0x1c252b, { matrix: mx });
        for (const s of [-1, 1]) { bit(3.3, 0.9, s * 0.85, 0.08, 0.2, 0.24, 0xf4f2e6, B); bit(2.75, 1.6, s * 1.28, 0.06, 0.34, 0.16, 0x26282a, B); bit(1.9, 0.42, s * 1.1, 0.5, 0.06, 0.2, 0x3a3c3e); bit(0.9, 0.5, s * 0.85, 0.8, 0.42, 0.5, 0x4c5040, B); }
        bit(3.32, 0.5, 0, 0.14, 0.24, 2.3, 0x3a3c3e, B); for (let i = 0; i < 5; i++) bit(3.31, 0.8 + i * 0.1, 0, 0.04, 0.05, 1.3, 0x222426);
        for (const u of [-2.3, -0.9, 2.3]) for (const v of [-0.98, 0.98]) { const [X, Z] = at(u, v); wheel(X, 0.47, Z, 0.48, 0.32, dir === 'x' ? 'z' : 'x'); }
      },
      rock(a, boxes) { const b = boxes[0]; rock(a[0], 0, a[1], b.max.x - b.min.x, b.max.y, b.max.z - b.min.z, 'rock'); for (let i = 0; i < 4; i++) { const s = r.range(0.2, 0.5), g = r.range(0, 6.28), d = a[2] * 0.56; rock(a[0] + Math.cos(g) * d, -0.05, a[1] + Math.sin(g) * d, s, s * 0.6, s, 'rock'); } },
      silo([x, z, R, h]) {
        m.cyl(x, 0, z, R, R, h, 'tank', 0xffffff, { seg: 40, open: true });
        m.tube([[x, h - 0.02, z, R + 0.06], [x, h + 0.14, z, R + 0.06], [x, h + 0.2, z, R * 0.96], [x, h + R * 0.16, z, R * 0.5], [x, h + R * 0.2, z, 0.01]], 40, 'tank', 0xe0dcd0);
        for (let y = h / 3; y < h; y += h / 3) m.tube([[x, y, z, R], [x, y + 0.02, z, R + 0.05], [x, y + 0.12, z, R + 0.05], [x, y + 0.14, z, R]], 40, 'paint', 0xa8a49a);
        m.cyl(x, 0, z, R + 0.16, R + 0.12, 0.22, 'concrete', 0xffffff, { seg: 40 });
        for (let y = 0.4; y < h; y += 0.35) box(x, y, z + R + 0.1, 0.5, 0.035, 0.035, 'paint', 0x6a6c6e); for (const s of [-0.25, 0.25]) box(x + s, 0, z + R + 0.1, 0.04, h + 0.6, 0.04, 'paint', 0x6a6c6e);
        const rail = []; for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2; rail.push([x + Math.cos(a) * R * 0.95, h + 1.05, z + Math.sin(a) * R * 0.95, 0.025]); if (i < 24 && !(i & 1)) box(x + Math.cos(a) * R * 0.95, h + 0.1, z + Math.sin(a) * R * 0.95, 0.04, 0.95, 0.04, 'paint', 0xc8a030); } m.tube(rail, 5, 'paint', 0xc8a030);
      },
      tree([x, z, kind = 'pine'], boxes) {
        const H = boxes[0].max.y / (kind === 'palm' ? 0.95 : 0.55), lean = r.range(-0.15, 0.15), tint = () => { const k = r.range(0.82, 1.12), c = kind === 'pine' ? [210, 222, 205] : kind === 'leaf' ? [226, 232, 196] : [232, 236, 200]; return (Math.min(255, c[0] * k) << 16) | (Math.min(255, c[1] * k) << 8) | Math.min(255, c[2] * k); };
        if (kind === 'palm') {
          const top = H * 0.95, P = []; for (let i = 0; i <= 9; i++) { const k = i / 9; P.push([x + lean * k * k * 2, k * top, z + lean * k * k, 0.23 - k * 0.1 + (i ? 0 : 0.1)], [x + lean * k * k * 2, k * top + 0.02, z + lean * k * k, 0.2 - k * 0.09]); } m.tube(P.slice(0, -1), 9, 'bark', 0xd8c8a8);
          const X = x + lean * 2, Z = z + lean;
          for (let i = 0; i < 15; i++) {
            const a = (i / 15) * Math.PI * 2 * 1.9 + r.range(-0.2, 0.2), len = r.range(2.1, 2.9), rise = 0.9 - (i / 15) * 1.1, t = tint(), dx = Math.cos(a), dz = Math.sin(a), N = 4, C = []; // лист — дуга из четырёх частей, края опущены
            for (let k = 0; k <= N; k++) { const q = k / N; C.push([X + dx * len * q * (1 - 0.12 * q), top + rise * q * 1.1 - q * q * (1.5 + (i / 15) * 0.9), Z + dz * len * q * (1 - 0.12 * q)]); }
            for (const s of [-1, 1]) for (let k = 0; k < N; k++) {
              const c = leaves.m.at(x, z), b = c.p.length / 3, W = 0.5;
              for (const [e, side] of [[k, 0], [k + 1, 0], [k + 1, 1], [k, 1]]) { const p = C[e], w = side * W * s; c.p.push(p[0] - dz * w, p[1] - side * 0.2, p[2] + dx * w); c.n.push(-dz * s * 0.35 * side + dx * 0.15, 0.9, dx * s * 0.35 * side + dz * 0.15); c.u.push(0.004 + (e / N) * 0.47, 0.25 + side * s * 0.235); c.t.push(...Mesher.rgb(t)); c.k.push((e / N) * 255, 0, 0, 0); }
              c.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
            }
          }
          for (let i = 0; i < 5; i++) m.cyl(X + Math.cos(i * 1.3) * 0.16, top - 0.22, Z + Math.sin(i * 1.3) * 0.16, 0.08, 0.06, 0.16, 'bark', 0xa87840, { seg: 6 });
        } else if (kind === 'pine') {
          m.tube([[x, -0.05, z, 0.3], [x, 0.3, z, 0.2], [x, H * 0.55, z, 0.13], [x, H * 1.02, z, 0.03]], 9, 'bark', 0xffffff);
          const rows = low ? 8 : 11;
          for (let i = 0; i < rows; i++) {
            const k = i / (rows - 1), y = H * (0.27 + k * 0.72), R = (1 - k) * 1.65 + 0.25, per = Math.round((low ? 5 : 7) - k * 2);
            for (let j = 0; j < per; j++) { const a = (j / per) * 6.28 + i * 2.4 + r.range(-0.2, 0.2), dx = Math.cos(a), dz = Math.sin(a), w = R * 0.52, dr = 0.3 + (1 - k) * 0.22, t = tint(), L = R * r.range(0.88, 1.12);
              leaves.quad(x, z, [[x + dz * w, y + 0.04, z - dx * w], [x + dx * L + dz * w, y - L * dr, z + dz * L - dx * w], [x + dx * L - dz * w, y - L * dr, z + dz * L + dx * w], [x - dz * w, y + 0.04, z + dx * w]], [[dx * 0.35 + dz * 0.3, 0.85, dz * 0.35 - dx * 0.3], [dx * 0.75, 0.6, dz * 0.75], [dx * 0.75, 0.6, dz * 0.75], [dx * 0.35 - dz * 0.3, 0.85, dz * 0.35 + dx * 0.3]], 'pine', t, [0.05, 0.7, 0.7, 0.05]); }
          }
        } else {
          const crowns = boxes.slice(1); m.tube([[x, -0.05, z, 0.34], [x, 0.3, z, 0.22], [x + lean, H * 0.5, z, 0.16], [x + lean * 2, H * 0.72, z - lean, 0.07]], 9, 'bark', 0xf0e8e0);
          let cx = 0, cy = 0, cz = 0; for (const b of crowns) { cx += (b.min.x + b.max.x) / 2 / crowns.length; cy += (b.min.y + b.max.y) / 2 / crowns.length; cz += (b.min.z + b.max.z) / 2 / crowns.length; }
          for (const b of crowns) {
            const X = (b.min.x + b.max.x) / 2, Y = (b.min.y + b.max.y) / 2, Z = (b.min.z + b.max.z) / 2, rx = (b.max.x - b.min.x) / 2, ry = (b.max.y - b.min.y) / 2, rz = (b.max.z - b.min.z) / 2;
            m.tube([[x + lean, H * 0.42, z, 0.08], [X, Y, Z, 0.03]], 5, 'bark', 0xf0e8e0, { cx: x, cz: z });
            for (let i = 0; i < (low ? 13 : 20); i++) {
              const u = r.range(-1, 1), a = r.range(0, 6.28), q = Math.sqrt(1 - u * u), P = [X + q * Math.cos(a) * rx * 0.85, Y + u * ry * 0.85, Z + q * Math.sin(a) * rz * 0.85], s = r.range(0.55, 0.85), e = M4().makeRotationFromEuler(new THREE.Euler(r.range(0, 6), r.range(0, 6), r.range(0, 6))).elements;
              const n = norm(vec(P[0] - cx, P[1] - cy + 0.5, P[2] - cz)), c = (A, D) => [P[0] + (e[0] * A + e[4] * D) * s, P[1] + (e[1] * A + e[5] * D) * s, P[2] + (e[2] * A + e[6] * D) * s];
              leaves.quad(x, z, [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], [[n.x, n.y, n.z]], 'leaf', tint(), [0.45]);
            }
          }
        }
        if (!low) for (let i = 0; i < 4; i++) { const a = r.range(0, 6.28); m.tube([[x + Math.cos(a) * 0.12, 0.16, z + Math.sin(a) * 0.12, 0.09], [x + Math.cos(a) * 0.5, -0.03, z + Math.sin(a) * 0.5, 0.04]], 5, 'bark', 0xe8e0d8, { cx: x, cz: z }); }
      },
      tower([x, z]) { for (const s of [-1, 1]) { box(x, 1.55, z + s * 1.3, 2.9, 0.12, 0.06, 'planks', 0xe0d0b0, { roll: 0.62 }); box(x + s * 1.3, 1.55, z, 0.06, 0.12, 2.9, 'planks', 0xe0d0b0, { pitch: 0.62 }); } m.add(new THREE.ConeGeometry(2.5, 0.9, 4), ROT(x, 5.95, z, Math.PI / 4), 'metal', 0xc0b8a8); },
      house: house,
      border: () => {},
    };

    // ——— Дом: стены приходят коробками, здесь — рамы, подоконники, двери, крыша, мелочи
    function house([x, z, w, d, mat, o = {}]) {
      const { doors = ['s'], windows = ['n', 'e', 'w'], floors = 1, roof = true, trim = 'concrete' } = o, top = floors * 3.1, metal = mat === 'metal', frame = metal || mat === 'concrete' ? ['paint', 0x8a9296] : mat === 'wood' || mat === 'planks' ? ['planks', 0xf4efe0] : ['planks', 0xb89a70];
      const shutter = [0x3f7a86, 0x4c7a50, 0x8a4a34, 0x356a9a][(r.next() * 4) | 0], SIDES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
      for (const s of 'nswe') {
        const [nx, nz] = SIDES[s], L = nx ? d : w, F = (nx ? w : d) / 2, yaw = nx ? Math.PI / 2 : 0;
        // u — вдоль стены от середины, out — наружу от её лица
        const on = (u, Y, out, l, h, t, mm, tint, oo) => box(x + (nx ? nx * (F + out) : u), Y, z + (nx ? u : nz * (F + out)), nx ? t : l, h, nx ? l : t, mm, tint, oo);
        for (let f = 0; f < floors; f++) {
          const y = f * 3.1, holes = [], door = f === 0 && doors.includes(s);
          if (windows.includes(s) || (f === 1 && doors.includes(s))) { if (L >= 5) holes.push([0.9, 1.3], [L - 2.2, 1.3]); else if (!door) holes.push([L / 2 - 0.65, 1.3]); }
          for (const [u0, ww] of holes) {
            const u = u0 + ww / 2 - L / 2, W = ww + 0.02;
            on(u, y + 0.97, 0.04, W + 0.24, 0.08, 0.24, trim === 'concrete' ? 'concrete' : frame[0], trim === 'concrete' ? 0xffffff : frame[1], B);                  // подоконник
            on(u, y + 2.25, 0.01, W + 0.24, 0.14, 0.12, frame[0], frame[1], B);
            for (const q of [-1, 1]) on(u + q * (W / 2 + 0.05), y + 1.05, 0.01, 0.1, 1.2, 0.12, frame[0], frame[1], B);
            if (!metal && !(f === 0 && r.next() < 0.3)) for (const q of [-1, 1]) { if (r.next() < 0.25) continue; const U = u + q * (W / 2 + 0.42); if (Math.abs(U) > L / 2 - 0.3) continue; on(U, y + 1.02, 0.045, 0.6, 1.26, 0.04, 'planks', shutter); for (const Y of [1.14, 2.06]) on(U, y + Y, 0.075, 0.56, 0.08, 0.03, 'planks', shutter); }
          }
          if (door) {
            for (const q of [-1, 1]) on(q * 0.82, 0, 0.02, 0.14, 2.4, 0.14, frame[0], frame[1], B);
            on(0, 2.35, 0.02, 1.78, 0.16, 0.16, frame[0], frame[1], B);
            if (!cold && ground === 'sand') { const c = [0xb8503c, 0x3f6f8c, 0xc09a48][(r.next() * 3) | 0]; for (let i = 0; i < 6; i++) on(-1.05 + i * 0.42, 2.58 - 0.16, 0.55, 0.42, 0.03, 1.15, 'sandbag', i & 1 ? 0xf6ecd8 : c, nx ? { roll: -nx * 0.28 } : { pitch: nz * 0.28 }); } // полосатый навес
            else { on(0, 2.62, 0.45, 2.0, 0.07, 0.95, metal ? 'metal' : 'planks', 0xd8d4cc, nx ? { roll: -nx * 0.18 } : { pitch: nz * 0.18 }); }
          }
          if (floors === 2 && f === 0) on(0, 3.02, 0.03, L + 0.08, 0.16, 0.1, mat === 'sandstone' ? 'sandstone' : trim, 0xf0e8dc);
        }
        on(0, 0, 0.02, L + 0.06, 0.28, 0.08, mat === 'sandstone' || mat === 'plaster' ? 'sandstone' : 'concrete', 0xc8c0b4, door0(s) ? { skip: 'b', gap: 1 } : { skip: 'b' });
        if (!metal && mat !== 'wood' && mat !== 'planks') for (const q of [-1, 1]) if (nx) for (let i = 0; i < floors * 6; i++) box(x + nx * (F - 0.1), 0.3 + i * 0.5, z + q * (d / 2 - (i & 1 ? 0.14 : 0.2)), 0.26, 0.46, i & 1 ? 0.32 : 0.44, mat === 'brick' ? 'concrete' : 'sandstone', 0xe8dcc8, B); // угловые камни
        if (roof) on(0, top + 0.2, 0.0, L + 0.3, 0.34, 0.16, metal ? 'metal' : mat === 'sandstone' ? 'sandstone' : trim === 'rust' ? 'planks' : trim, 0xe8e2d6, B);                            // парапет
      }
      function door0(s) { return doors.includes(s); }
      if (!roof) return;
      const R = top + 0.2;
      if (cold && floors === 1 && mat !== 'concrete') gable(x, R, z, w + 0.9, d + 0.9, mat);
      else {
        const a = (q) => r.range(-q, q);
        if (ground === 'sand') { m.cyl(x + w * 0.28, R + 0.35, z + d * 0.25, 0.55, 0.55, 1.0, 'tank', 0xffffff, { seg: 16 }); for (let i = 0; i < 4; i++) box(x + w * 0.28 + (i & 1 ? 0.35 : -0.35), R, z + d * 0.25 + (i > 1 ? 0.35 : -0.35), 0.07, 0.38, 0.07, 'paint', DARK); m.tube([[x - w * 0.3, R + 1.9, z - d * 0.2, 0.012], [x, R + 1.55, z, 0.012], [x + w * 0.3, R + 1.9, z + d * 0.1, 0.012]], 4, 'paint', 0x303030); for (let i = 0; i < 4; i++) box(x - w * 0.18 + i * w * 0.11, R + 0.95, z - d * 0.1 + i * 0.25, 0.7, 0.75, 0.02, 'sandbag', [0xe8e4dc, 0xa84438, 0x4878a0, 0xe0c070][i], { yaw: -0.15 }); for (const s of [-1, 1]) box(x + s * w * 0.3, R, z + (s > 0 ? d * 0.1 : -d * 0.2), 0.06, 2, 0.06, 'planks'); }
        box(x - w * 0.2, R, z - d * 0.15, 1.1, 0.6, 0.9, 'paint', 0xc8ccca, B); for (let i = 0; i < 5; i++) box(x - w * 0.2, R + 0.1 + i * 0.09, z - d * 0.15 + 0.46, 0.9, 0.03, 0.03, 'paint', 0x505456);
        m.tube([[x + w * 0.1, R, z - d * 0.3, 0.02], [x + w * 0.1, R + 2.2, z - d * 0.3, 0.015]], 5, 'paint', 0x909498); for (let i = 0; i < 4; i++) box(x + w * 0.1, R + 1.2 + i * 0.26, z - d * 0.3, 0.9 - i * 0.16, 0.02, 0.02, 'paint', 0xa0a4a8, { yaw: 0.5 });
        m.cyl(x + a(w * 0.2), R, z + d * 0.28, 0.12, 0.12, 0.55, 'paint', 0xa8a8a4, { seg: 10 });
      }
      m.cyl(x, top - 0.42, z, 0.16, 0.05, 0.14, 'paint', 0x3a4038, { seg: 10 }); box(x, top - 0.46, z, 0.1, 0.06, 0.1, 'paint', 0xffd890, { glow: 0.9 }); box(x, top - 0.3, z, 0.02, 0.28, 0.02, 'paint', 0x202020);
      if (floors === 2) { box(x + w * 0.2, 2.5, z, 0.1, 0.06, 0.1, 'paint', 0xffd890, { glow: 0.9 }); m.cyl(x + w * 0.2, 2.54, z, 0.16, 0.05, 0.14, 'paint', 0x3a4038, { seg: 10 }); box(x + w * 0.2, 2.66, z, 0.02, 0.26, 0.02, 'paint', 0x202020); }
    }
    function gable(x, y, z, w, d, mat) {
      const along = w >= d, L = along ? w : d, W = along ? d : w, H = W * 0.36, a = Math.atan2(H, W / 2), S = Math.hypot(H, W / 2) + 0.15, yaw = along ? 0 : Math.PI / 2, kind = mat === 'wood' ? 'tile' : mat === 'metal' ? 'metal' : 'planks';
      for (const s of [-1, 1]) { const off = (W / 4) * s; m.add(new THREE.BoxGeometry(L, 0.09, S), ROT(x + (along ? 0 : off), y + H / 2 + 0.02, z + (along ? off : 0), yaw, s * a, 0), kind, 0xffffff); }
      const g = new THREE.Shape([new THREE.Vector2(-W / 2 + 0.45, 0), new THREE.Vector2(W / 2 - 0.45, 0), new THREE.Vector2(0, H - 0.3)]), e = new THREE.ExtrudeGeometry(g, { depth: 0.1, bevelEnabled: false });
      for (const s of [-1, 1]) m.add(e, along ? ROT(x + s * (L / 2 - 0.5), y, z, Math.PI / 2) : ROT(x, y, z + s * (L / 2 - 0.5)), 'planks', 0xe8dcc0);
      box(x, y + H, z, along ? L + 0.1 : 0.24, 0.1, along ? 0.24 : L + 0.1, kind === 'tile' ? 'tile' : 'planks', 0xe0d0c0);
      box(x + (along ? L * 0.25 : W * 0.2), y + H * 0.3, z + (along ? W * 0.2 : L * 0.25), 0.6, H * 0.7 + 0.7, 0.6, 'brick', 0xffffff); box(x + (along ? L * 0.25 : W * 0.2), y + H + 0.7, z + (along ? W * 0.2 : L * 0.25), 0.76, 0.1, 0.76, 'concrete');
    }

    for (const p of map.props) PROPS[p.kind]?.(p.args, p.boxes);

    // ——— Ограда и дальний план
    const { x: hx, z: hz } = map.half, edge = map.props.find((p) => p.kind === 'border')?.args[0] || 'concrete';
    for (let i = 0; i < 4; i++) {
      const along = i < 2 ? hx : hz, s = i & 1 ? 1 : -1, n = Math.round((along * 2) / 6);
      const put = (u, y, out, l, h, t, mt, c, o) => (i < 2 ? box(u, y, s * (hz + out), l, h, t, mt, c, o) : box(s * (hx + out), y, u, t, h, l, mt, c, o));
      for (let j = 0; j <= n; j++) put(-along + (j * along * 2) / n, 0, 0.02, 0.6, 6.15, 0.24, edge, 0xe4dcd0, { bevel: low ? 0 : 0.04 });
      put(0, 5.95, 0.9, along * 2 + 4, 0.22, 2.3, edge === 'sandstone' ? 'sandstone' : 'concrete', 0xe8e0d4); put(0, 0, 0.02, along * 2, 0.5, 0.14, edge, 0xc8c0b4, { skip: 'b' });
    }
    const city = !cold;
    for (const b of map.props.find((p) => p.kind === 'border')?.boxes || []) if (!b.solid) {
      const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2, w = b.max.x - b.min.x, d = b.max.z - b.min.z, h = b.max.y;
      if (city) {
        const t = { sand: 0xe8cfa0, concrete: 0xb0b8bc, asphalt: 0xc4b8ac }[ground] || 0xc8c8c8, H = h + 3;
        far.box(x, 0, z, w, H, d, 'facade', t, { skip: 'b' }); far.box(x, H, z, w + 0.4, 0.5, d + 0.4, 'concrete', t); far.box(x + w * 0.2, H + 0.5, z, 1.6, 1.6, 1.6, 'concrete', t);
      } else for (let i = 0; i < (low ? 2 : 3); i++) PROPS.tree([x + r.range(-4, 4), z + r.range(-4, 4), ground === 'snow' || r.next() < 0.7 ? 'pine' : 'leaf'], farTree(x, z));
    }
    function farTree(x, z) { const H = r.range(8, 12), b = [{ max: { y: H * 0.55 } }]; for (let i = 0; i < 4; i++) { const X = x + r.range(-1, 1), Z = z + r.range(-1, 1), Y = H * 0.55 + r.range(0, 2); b.push({ min: { x: X - 1.6, y: Y, z: Z - 1.6 }, max: { x: X + 1.6, y: Y + 2.6, z: Z + 1.6 } }); } return b; }
    if (ground === 'concrete') for (const s of [-1, 1]) {                                                                 // портовые краны за оградой
      const X = s * (hx + 14), Z = s * -12, c = 0xc8642c; for (const a of [-3, 3]) for (const q of [-5, 5]) far.box(X + a, 0, Z + q, 0.9, 22, 0.9, 'paint', c);
      far.box(X - s * 8, 22, Z, 40, 1.4, 2.4, 'paint', c); far.box(X, 23.4, Z, 3, 9, 2, 'paint', c); far.box(X - s * 8, 20, Z, 2.6, 2, 2.4, 'paint', 0xe0e0dc); for (const q of [-5, 5]) far.box(X, 12, Z + q, 7, 0.8, 0.8, 'paint', c);
    }

    // ——— Земля: основа, тропы и грязь у стен — маска, а не отдельные плитки
    const MS = 256, span = Math.max(hx, hz) * 2 + 8, mask = new Uint8Array(MS * MS * 4), toM = (v) => ((v + span / 2) / span) * MS, step = span / MS, edgeOf = (b, x, z) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
    const stamp = (b, reach, ch, k) => { for (let j = Math.max(0, Math.floor(toM(b.min.z - reach))); j <= Math.min(MS - 1, toM(b.max.z + reach)); j++) for (let i = Math.max(0, Math.floor(toM(b.min.x - reach))); i <= Math.min(MS - 1, toM(b.max.x + reach)); i++) { const v = (1 - edgeOf(b, (i + 0.5) * step - span / 2, (j + 0.5) * step - span / 2) / reach) * 255 * k, q = (j * MS + i) * 4 + ch; if (v > mask[q]) mask[q] = v; } };
    for (const b of overlays) stamp(b, 1.1, 0, 1);
    for (const b of map.boxes) if (b.solid && b.min.y < 0.2 && b.max.y > 0.3 && b.max.x - b.min.x < span * 0.8 && b.max.z - b.min.z < span * 0.8) { stamp(b, ground === 'grass' ? 0.9 : 1.5, 1, 1); stamp({ min: b.min, max: b.max }, 0.25, 2, 1); }
    const maskTex = new THREE.DataTexture(mask, MS, MS); maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter; maskTex.needsUpdate = true;
    const soil = { sand: 'dirt', concrete: 'asphalt', grass: 'dirt', snow: 'dirt', asphalt: 'dirt' }[ground], G = 190;
    const floor = new Mesher(); floor.layers = m.layers; floor.box(0, -1, 0, G * 2, 1, G * 2, ground, 0xffffff, { flag: 1, skip: 'b' });
    const soilLayer = m.layer(soil); far.layers.forEach(() => {});

    // ——— Трава, сухие кустики, камешки
    const free = (x, z, pad) => { const i = ((toM(z) | 0) * MS + (toM(x) | 0)) * 4; return mask[i + 2] === 0 && !(pad && mask[i] > 110); };
    const tufts = { grass: low ? 2600 : quality === 'medium' ? 5200 : 8200, sand: low ? 120 : 260, snow: low ? 120 : 320, concrete: 60, asphalt: low ? 80 : 200 }[ground] || 0;
    const roofed = (x, z) => map.boxes.some((b) => b.min.y > 1.8 && b.max.x - b.min.x > 1.5 && b.max.z - b.min.z > 1.5 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z);
    for (let i = 0; i < tufts; i++) {
      const x = r.range(-hx, hx), z = r.range(-hz, hz); if (!free(x, z, true) || roofed(x, z)) continue;
      const k = ground === 'grass' ? r.range(0.24, 0.5) : r.range(0.2, 0.42), tall = k * r.range(0.8, 1.25), t = ground === 'grass' ? [0xe4ecc8, 0xf4f0cc, 0xccdcb0, 0xfff4c8][(r.next() * 4) | 0] : ground === 'snow' ? 0xe8d4b0 : 0xf0cc98, a0 = r.range(0, 3.1);
      for (let q = 0; q < 2; q++) { const a = a0 + q * 1.57, dx = Math.cos(a) * k, dz = Math.sin(a) * k; grass.quad(x, z, [[x - dx, -0.02, z - dz], [x + dx, -0.02, z + dz], [x + dx * 1.05, tall, z + dz * 1.05], [x - dx * 1.05, tall, z - dz * 1.05]], [[0, 1, 0]], 'grass', t, [0, 0, 0.5, 0.5]); }
    }
    const stones = low ? 180 : 520, pebble = new THREE.IcosahedronGeometry(0.5, 0);
    for (let i = 0; i < stones; i++) { const x = r.range(-hx, hx), z = r.range(-hz, hz); if (!free(x, z)) continue; const near = mask[((toM(z) | 0) * MS + (toM(x) | 0)) * 4 + 1] > 60, s = r.range(0.04, near ? 0.2 : 0.11); m.add(pebble, ROT(x, s * 0.15, z, r.range(0, 6), r.range(0, 6), 0, [s, s * r.range(0.5, 0.8), s * r.range(0.7, 1.2)]), ground === 'grass' || ground === 'snow' ? 'rock' : edge === 'sandstone' ? 'sandstone' : 'concrete', 0xe0dcd4); }

    for (const b of map.boxes) if (b.mat === 'glass' && b.shape === 'box') glass.box((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2, b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, [0.08, 0.2], 0x9ab8c0);
    // Дальний план собран отдельно: номера поверхностей переводим в общий список
    const shift = far.layers.map((n) => m.layer(n)); for (const c of far.cells.values()) for (let i = 0; i < c.k.length; i += 4) c.k[i] = shift[c.k[i]];
    return { world: [...m.build(), ...floor.build()], far: far.build(), leaves: leaves.m.build(), grass: grass.m.build(), glass: glass.build(), layers: m.layers, soilLayer, mask: maskTex, span };
  }

  // ——— Материалы карты
  const WORLD = {
    open: 'open',
    vertexPars: 'attribute vec4 tint; attribute vec4 kind; varying vec2 vU; varying vec3 vTint; varying vec3 vK;',
    vertex: 'vU = uv; vTint = tint.rgb * tint.rgb; vK = vec3( kind.x, kind.y / 255.0, kind.z / 255.0 );',
    pars: `
precision highp sampler2DArray; uniform sampler2DArray uCol, uNor; uniform sampler2D uMask; uniform float uSpan, uSoilLayer; varying vec2 vU; varying vec3 vTint; varying vec3 vK; vec4 gNor; float gWet;
mat3 frameOf( vec3 eye, vec3 n, vec2 st ) { vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 s0 = dFdx( st ), s1 = dFdy( st ); vec3 a = cross( q1, n ), b = cross( n, q0 ); vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ); float k = d == 0.0 ? 0.0 : inversesqrt( d ); return mat3( T * k, B * k, n ); }`,
    color: `
  float layer = floor( vK.x + 0.5 ); vec3 gN = inverseTransformDirection( normalize( vNormal ), viewMatrix );
  vec4 spots = texture2D( uNoise, vW.xz * 0.023 + vW.y * 0.011 );
  vec2 dx = dFdx( vU ), dy = dFdy( vU ); vec4 tex = texture( uCol, vec3( vU, layer ) ); gNor = texture( uNor, vec3( vU, layer ) );
  float open = skyAt( vW + gN * 0.6 ); gWet = 0.0;
  if ( vK.y > 0.5 ) {                                                         // земля: вторая выборка прячет повторы, маска — тропы и грязь
    mat2 turn = mat2( 0.31, 0.22, -0.22, 0.31 ); float mixK = smoothstep( 0.38, 0.62, spots.r ) * 0.75;
    if ( FULL && mixK > 0.02 ) { vec2 st = turn * vU + 0.37; tex = mix( tex, textureGrad( uCol, vec3( st, layer ), turn * dx, turn * dy ), mixK ); gNor = mix( gNor, textureGrad( uNor, vec3( st, layer ), turn * dx, turn * dy ), mixK ); }
    vec2 at = vW.xz / uSpan + 0.5; vec3 mk = texture2D( uMask, at ).rgb; float nz = texture2D( uNoise, vW.xz * 0.11 ).g;
    float soil = smoothstep( 0.42, 0.62, mk.r + ( nz - 0.5 ) * 0.7 ), near = smoothstep( 0.45, 0.95, mk.g * 0.8 + ( nz - 0.5 ) * 0.9 ) * 0.7;
    soil = max( soil, near ); soil = max( soil, smoothstep( 0.66, 0.8, spots.r ) * 0.55 );
    if ( soil > 0.01 ) { vec2 su = vW.xz * 0.27; tex = mix( tex, textureGrad( uCol, vec3( su, uSoilLayer ), dFdx( su ), dFdy( su ) ), soil ); gNor = mix( gNor, textureGrad( uNor, vec3( su, uSoilLayer ), dFdx( su ), dFdy( su ) ), soil ); }
    if ( uWet > 0.0 ) gWet = uWet * smoothstep( 0.52, 0.60, texture2D( uNoise, vW.xz * 0.037 + 0.3 ).r - tex.a * 0.10 ) * open;
  } else {
    float dirt = smoothstep( 1.0, 0.0, vW.y + ( spots.g - 0.5 ) * 1.3 ) * ( 1.0 - abs( gN.y ) ) * 0.5;
    tex.rgb = mix( tex.rgb, tex.rgb * uSoil * 2.0, dirt );
    float drift = uSnow * smoothstep( 0.55, 0.8, gN.y + ( tex.a - 0.5 ) * 0.35 + ( spots.g - 0.5 ) * 0.3 ) * smoothstep( 0.45, 0.7, open );
    tex.rgb = mix( tex.rgb, vec3( 0.80, 0.86, 0.94 ) / max( vTint, 0.05 ), drift ); gNor = mix( gNor, vec4( 0.5, 0.5, 0.75, 0.0 ), drift );
  }
  tex.rgb *= 0.80 + 0.42 * spots.r;
  float damp = uWet * open * 0.55; tex.rgb *= 1.0 - damp * 0.55 * ( 1.0 - gNor.a );
  diffuseColor.rgb *= tex.rgb * vTint * ( 1.0 - gWet * 0.45 );`,
    rough: 'roughnessFactor = mix( clamp( gNor.b * ( 1.0 - uWet * open * 0.38 ), 0.05, 1.0 ), 0.045, gWet ); metalnessFactor = gNor.a;',
    normal: `
  { vec3 t = vec3( gNor.xy * 2.0 - 1.0, 0.0 ) * ( 1.0 - gWet ); 
    if ( gWet > 0.3 ) { vec2 c = vW.xz * 2.6, id = floor( c ), f = fract( c ) - 0.5; float h = fract( sin( dot( id, vec2( 12.99, 78.23 ) ) ) * 43758.5 ), life = fract( uTime * 1.3 + h ), d = length( f ); t.xy += normalize( f + 0.0001 ) * sin( ( d - life * 0.5 ) * 42.0 ) * smoothstep( 0.12, 0.0, abs( d - life * 0.5 ) ) * ( 1.0 - life ) * 0.25; }
    t.z = sqrt( max( 0.0, 1.0 - dot( t.xy, t.xy ) ) ); normal = normalize( frameOf( - vViewPosition, normal, vU ) * t ); }`,
    glow: 'totalEmissiveRadiance += vTint * vK.z * 9.0;',
  };
  /* «Низкая»: одна-две выборки вместо восьми, без рельефа и отражений. Рисунок тот же, щели и швы уже затемнены в самой картинке. */
  const SIMPLE = {
    vertexPars: WORLD.vertexPars, vertex: WORLD.vertex, open: 'open', glow: WORLD.glow,
    pars: 'precision mediump sampler2DArray; uniform sampler2DArray uCol; uniform sampler2D uMask; uniform float uSpan, uSoilLayer; varying vec2 vU; varying vec3 vTint; varying vec3 vK;',
    color: `
  vec3 gN = inverseTransformDirection( normalize( vNormal ), viewMatrix ); vec4 spots = texture2D( uNoise, vW.xz * 0.023 + vW.y * 0.011 ), tex = texture( uCol, vec3( vU, floor( vK.x + 0.5 ) ) ); float open = skyAt( vW + gN * 0.5 );
  if ( vK.y > 0.5 ) {
    vec3 mk = texture2D( uMask, vW.xz / uSpan + 0.5 ).rgb; float soil = max( smoothstep( 0.35, 0.6, mk.r + ( spots.b - 0.5 ) * 0.4 ), smoothstep( 0.45, 0.95, mk.g + ( spots.b - 0.5 ) * 0.6 ) * 0.6 );
    tex = mix( tex, texture( uCol, vec3( vW.xz * 0.27, uSoilLayer ) ), soil ); tex.rgb *= 1.0 - uWet * open * 0.45 * smoothstep( 0.45, 0.6, spots.r );
  } else {
    tex.rgb = mix( tex.rgb, tex.rgb * uSoil * 2.0, smoothstep( 1.0, 0.0, vW.y + ( spots.g - 0.5 ) * 1.3 ) * ( 1.0 - abs( gN.y ) ) * 0.5 );
    tex.rgb = mix( tex.rgb, vec3( 0.80, 0.86, 0.94 ) / max( vTint, 0.05 ), uSnow * smoothstep( 0.55, 0.8, gN.y + ( spots.g - 0.5 ) * 0.3 ) * smoothstep( 0.45, 0.7, open ) );
  }
  diffuseColor.rgb *= tex.rgb * vTint * ( 0.80 + 0.42 * spots.r ) * ( 1.0 - uWet * open * 0.25 );`,
  };
  const PLAIN = {                                                               // оружие, бойцы, стекло: без картинок, свойства — в вершинах
    vertexPars: 'attribute vec4 tint; attribute vec4 kind; varying vec3 vTint; varying vec4 vK; varying vec3 vR;',
    vertex: 'vTint = tint.rgb * tint.rgb; vK = kind / 255.0; vR = position;',
    pars: 'varying vec3 vTint; varying vec4 vK; varying vec3 vR; float gFold;',
    color: `
  vec2 cp = vR.xy + vR.z * vec2( 0.71, 0.37 ); vec3 base = vTint; gFold = 0.0;
  if ( vK.z > 0.5 ) { float a = texture2D( uNoise, cp * 0.55 ).g, b = texture2D( uNoise, cp * 0.42 + 0.4 ).g; base = mix( base, base * 0.42, smoothstep( 0.52, 0.56, a ) ); base = mix( base, base * 1.7 + 0.012, smoothstep( 0.6, 0.64, b ) * 0.8 ); gFold = texture2D( uNoise, cp * 0.5 ).r; base *= 0.72 + gFold * 0.5; }
  else base *= 0.86 + 0.28 * texture2D( uNoise, cp * 2.1 ).g;
  diffuseColor.rgb *= base;`,
    rough: 'roughnessFactor = clamp( vK.x * ( 0.82 + 0.36 * texture2D( uNoise, cp * 3.3 ).g ), 0.04, 1.0 ); metalnessFactor = vK.y;',
    normal: `
  if ( vK.z > 0.5 ) { vec3 e = - vViewPosition, q0 = dFdx( e ), q1 = dFdy( e ), r1 = cross( q1, normal ), r2 = cross( normal, q0 ); float det = dot( q0, r1 ); vec2 h = vec2( dFdx( gFold ), dFdy( gFold ) ) * 0.06; if ( abs( det ) > 1e-9 ) normal = normalize( abs( det ) * normal - sign( det ) * ( h.x * r1 + h.y * r2 ) ); }`,
    glow: 'totalEmissiveRadiance += vTint * vK.w * 7.0;',
  };
  const plain = (extra = {}) => Light.lit(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, ...extra }), 'plain', PLAIN);
  function materials(L, quality, anisotropy) {
    const [col, nor] = Surfaces.stack(L.layers, quality === 'low' ? 256 : 512, anisotropy);
    const low = quality === 'low', parts = low ? SIMPLE : { ...WORLD, pars: `const bool FULL = ${quality === 'high'};\n` + WORLD.pars };
    const world = Light.lit(low ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }), 'world' + quality, { ...parts, uniforms: { uCol: { value: col }, uNor: { value: nor }, uMask: { value: L.mask }, uSpan: { value: L.span }, uSoilLayer: { value: L.soilLayer } } });
    const SWAY = 'float bend = kind.x / 255.0; transformed.xz += bend * 0.09 * vec2( sin( uTime * 1.5 + position.x * 0.9 + position.z * 0.5 ) + 0.4 * sin( uTime * 3.7 + position.z * 2.1 ), cos( uTime * 1.2 + position.z * 0.8 ) * 0.7 );';
    const look = { map: foliageTexture(), side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: !low }, leaf = Light.lit(low ? new THREE.MeshLambertMaterial(look) : new THREE.MeshStandardMaterial({ ...look, roughness: 0.85, metalness: 0 }), 'leaf' + low, {
      sway: true, flat: true, vertexPars: 'attribute vec4 tint; attribute vec4 kind; varying vec3 vTint;', vertex: 'vTint = tint.rgb * tint.rgb; ' + SWAY, pars: 'varying vec3 vTint;',
      color: '#include <map_fragment>\n diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) ), diffuseColor.rgb, 0.8 ) * vTint * 1.15; { vec3 up = inverseTransformDirection( normalize( vNormal ), viewMatrix ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.72, 0.78, 0.86 ), uSnow * smoothstep( 0.72, 0.92, up.y + texture2D( uNoise, vW.xz * 0.4 ).g * 0.35 - 0.1 ) * 0.85 ); }',
    });
    return { world, leaf, glass: plain({ transparent: true, opacity: 0.42, depthWrite: false }), dispose() { for (const t of [col, nor, L.mask]) t.dispose(); world.dispose(); leaf.dispose(); this.glass.dispose(); } };
  }
  return { build, materials, plain };
})();
