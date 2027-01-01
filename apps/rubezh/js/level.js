'use strict';
/* Вид карты. Столкновения считает sim.js по map.boxes; здесь по map.props строятся подробные предметы тех же размеров.
 * Украшения без столкновений не закрывают проходы, окна и обзор на высоте человека. */
const Level = (() => {
  const TINT = { contRed: 0x9c4638, contBlue: 0x3a6a9c, contGreen: 0x5d7a4a, rust: 0xb8795a }, M4 = () => new THREE.Matrix4(), ROT = (x, y, z, yaw = 0, pitch = 0, roll = 0, s = [1, 1, 1]) => M4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(...s));
  const RUBBER = 0x2c2d30, DARK = 0x4a4b4e;

  /* Листва, трава и наклейки (мусор, трещины, вывески, плакаты) — одна картинка 1024×1024 с прозрачностью. Место каждой — в CELL: [x, y, ширина, высота] в точках, y сверху. */
  const CELL = {
    pine: [0, 0, 256, 256], leaf: [256, 0, 256, 256], dry: [512, 0, 256, 256], fern: [768, 0, 256, 256], palm: [0, 256, 256, 256], grass: [256, 256, 256, 256], flower: [512, 256, 256, 256], fallen: [768, 256, 256, 256],
    paper: [0, 512, 128, 128], paper2: [128, 512, 128, 128], card: [0, 640, 128, 128], twigs: [128, 640, 128, 128], crack: [256, 512, 256, 256], holes: [512, 512, 256, 256],
    poster0: [512, 768, 128, 256], poster1: [640, 768, 128, 256], manhole: [768, 768, 128, 128], stripe: [896, 768, 128, 128], graffiti0: [768, 896, 256, 64], graffiti1: [768, 960, 256, 64],
  };
  for (let i = 0; i < 8; i++) CELL['sign' + i] = [(i & 1) * 256, 768 + (i >> 1) * 64, 256, 64];
  const SIGNS = [['ЛАВКА', '#2f5f58', '#f2e6c4'], ['ПЕКАРНЯ', '#8a3a2c', '#f6e7c8'], ['МАСТЕРСКАЯ', '#2f4d74', '#eef0ea'], ['АПТЕКА', '#e9ece6', '#2d7a4c'], ['СКЛАД № 4', '#d8a62c', '#22231f'], ['ПРОЕЗДА НЕТ', '#a8322a', '#f4f1ea'], ['НЕ КУРИТЬ', '#ece8dc', '#a8322a'], ['ПОСТ 12', '#4b5540', '#e6e4d2']];
  let leafTex = null;
  function foliageTexture() {
    if (leafTex) return leafTex;
    const S = 1024, cv = document.createElement('canvas'), r = new Random(9); cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true }), tone = (h, s, l) => `hsl(${h + r.range(-8, 8)} ${s}% ${l + r.range(-7, 7)}%)`;
    const blade = (x, y, a, len, w, c) => { g.fillStyle = c; g.beginPath(); const dx = Math.cos(a), dy = Math.sin(a); g.moveTo(x - dy * w, y + dx * w); g.quadraticCurveTo(x + dx * len * 0.5 - dy * w * 1.3, y + dy * len * 0.5 + dx * w * 1.3, x + dx * len, y + dy * len); g.quadraticCurveTo(x + dx * len * 0.5 + dy * w * 1.3, y + dy * len * 0.5 - dx * w * 1.3, x + dy * w, y - dx * w); g.fill(); };
    const clip = (name, draw) => { const [x, y, w, h] = CELL[name]; g.save(); g.beginPath(); g.rect(x + 2, y + 2, w - 4, h - 4); g.clip(); g.translate(x, y); draw(w, h); g.restore(); };
    clip('pine', () => {                                                        // хвойная лапа: от левого края вправо
      for (let b = 0; b < 12; b++) { const t = b / 12, x = 4 + t * 206, len = (1 - t) * 96 + 22; for (const s of [-1, 1]) { const a = s * (0.95 - t * 0.35); for (let i = 0; i < 24; i++) { const k = i / 24, px = x + Math.cos(a) * len * k, py = 128 + Math.sin(a) * len * k; for (const q of [-0.8, 0.8]) blade(px, py, a + q, 19 * (1 - k * 0.4), 1.8, tone(108, 26, 22 + k * 14)); } } }
      g.strokeStyle = '#4b3a28'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 128); g.lineTo(215, 128); g.stroke();
    });
    clip('leaf', () => { for (let i = 0; i < 300; i++) { const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; blade(x, y, r.range(0, 6.28), r.range(16, 27), r.range(4.5, 7), tone(86, 34, 20 + (i / 300) * 24)); } });
    clip('palm', () => { for (let i = 0; i < 34; i++) { const t = i / 34, x = 8 + t * 226, len = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) * 112 + 6; for (const s of [-1, 1]) blade(x, 128, s * (1.15 - t * 0.55), len, 3, tone(82, 30, 28 + t * 8)); } g.strokeStyle = '#8a8a4c'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 128); g.lineTo(240, 128); g.stroke(); });
    const tuft = (n, hue, sat, dark, lo, hi, wide) => () => { for (let i = 0; i < n; i++) { const x = r.range(34, 222); blade(x, 256, -Math.PI / 2 + (x - 128) / 190 + r.range(-0.28, 0.28), r.range(lo, hi), r.range(...wide), tone(hue, sat, dark + (i / n) * 18)); } };
    clip('grass', tuft(84, 82, 30, 24, 80, 238, [2, 3.8])); clip('dry', tuft(62, 46, 30, 40, 70, 226, [1.4, 2.8]));
    clip('flower', () => { tuft(58, 88, 30, 24, 60, 180, [1.8, 3.2])(); for (let i = 0; i < 15; i++) { const x = r.range(40, 216), y = r.range(34, 130), c = ['#e9e4d6', '#d8b850', '#a892c8'][i % 3]; g.strokeStyle = '#5c7040'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); g.lineTo(128 + (x - 128) * 0.7, 256); g.stroke(); for (let k = 0; k < 6; k++) blade(x, y, k * 1.05, 11, 3.6, c); g.fillStyle = '#8a6a28'; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); } });
    clip('fern', () => { for (let f = 0; f < 9; f++) { const A = -Math.PI / 2 + (f - 4) * 0.33 + r.range(-0.1, 0.1), L = r.range(150, 215); for (let i = 3; i < 26; i++) { const t = i / 26, x = 128 + Math.cos(A) * L * t, y = 250 + Math.sin(A) * L * t + t * t * 44 * Math.abs(Math.cos(A)); for (const s of [-1, 1]) blade(x, y, A + s * 1.1, 36 * Math.sin(Math.PI * (1 - t * 0.9)) + 5, 3.4, tone(96, 32, 24 + t * 14)); } } });
    clip('fallen', () => { for (let i = 0; i < 60; i++) { const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * 112, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, q = r.range(0, 6.28), c = tone([34, 26, 46, 72][i % 4], 42, 36); blade(x, y, q, 15, 5, c); blade(x, y, q + 3.14, 8, 4, c); } });
    clip('twigs', () => { for (let i = 0; i < 9; i++) { g.strokeStyle = tone(30, 22, 32); g.lineWidth = r.range(2.5, 5); g.beginPath(); const x = r.range(16, 70), y = r.range(12, 116); g.moveTo(x, y); g.lineTo(x + r.range(20, 48), y + r.range(-26, 26)); g.stroke(); } });
    const sheet = (bg, draw) => (w, h) => { g.fillStyle = bg; g.beginPath(); g.moveTo(8, 12); g.lineTo(w - 10, 7); g.lineTo(w - 6, h * 0.5); g.lineTo(w - 9, h - 9); g.lineTo(w * 0.4, h - 6); g.lineTo(9, h - 12); g.fill(); draw(w, h); };
    const rows = (x, y, w, n, step, c) => { g.fillStyle = c; for (let i = 0; i < n; i++) g.fillRect(x, y + i * step, w * r.range(0.72, 1), step * 0.45); };
    clip('paper', sheet('#d9d4c6', (w) => { g.fillStyle = '#4a4844'; g.fillRect(18, 18, 88, 11); rows(18, 36, 42, 11, 7, '#8c8880'); g.fillStyle = '#9a958a'; g.fillRect(66, 36, 42, 34); rows(66, 76, 42, 5, 7, '#8c8880'); }));
    clip('paper2', sheet('#e4e1d6', () => rows(20, 24, 84, 9, 10, '#a09c94'))); clip('card', sheet('#a98a62', () => { g.fillStyle = '#8f7350'; g.fillRect(60, 8, 7, 112); g.fillStyle = '#c4a981'; g.fillRect(8, 50, 110, 12); }));
    clip('crack', () => { const walk = (x, y, a, w, n) => { for (let i = 0; i < n; i++) { const X = x + Math.cos(a) * 13, Y = y + Math.sin(a) * 13; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); x = X; y = Y; a += r.range(-0.6, 0.6); w = Math.max(1.7, w * 0.93); if (w > 2.4 && r.next() < 0.26) walk(x, y, a + r.range(0.6, 1.2) * (r.next() < 0.5 ? -1 : 1), w * 0.7, n - i - 2); } }; g.strokeStyle = '#2b2926'; g.lineCap = 'round'; for (let i = 0; i < 4; i++) walk(128, 128, i * 1.57 + r.range(-0.3, 0.3), 5.5, 10); });
    clip('holes', () => { for (let i = 0; i < 17; i++) { const x = r.range(26, 230), y = r.range(26, 230), q = r.range(6, 12); g.fillStyle = tone(36, 9, 62); g.beginPath(); for (let k = 0; k < 9; k++) g.lineTo(x + Math.cos(k * 0.7) * q * r.range(1, 1.8), y + Math.sin(k * 0.7) * q * r.range(1, 1.8)); g.fill(); g.fillStyle = '#191714'; g.beginPath(); g.arc(x, y, q * 0.52, 0, 7); g.fill(); } });
    SIGNS.forEach(([t, bg, ink], i) => clip('sign' + i, (w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 34px Arial, sans-serif'; g.fillText(t, w / 2, h / 2 + 2, w - 30); for (let k = 0; k < 26; k++) { g.fillStyle = k & 1 ? 'rgba(70,60,48,.35)' : bg; g.fillRect(r.range(0, w), r.range(0, h), r.range(2, 12), r.range(1, 4)); } }));
    const torn = (w, h, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(6, 8); g.lineTo(w - 8, 5); g.lineTo(w - 5, h * 0.7); g.lineTo(w - 22, h * 0.78); g.lineTo(w - 14, h - 8); g.lineTo(8, h - 6); g.fill(); };
    clip('poster0', (w, h) => { torn(w, h, '#d8c9a4'); g.fillStyle = '#a63d2c'; g.beginPath(); g.arc(w / 2, 88, 40, 0, 7); g.fill(); g.fillStyle = '#26333c'; g.beginPath(); g.moveTo(18, 168); g.lineTo(50, 96); g.lineTo(70, 130); g.lineTo(88, 104); g.lineTo(112, 168); g.fill(); g.font = '700 22px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('ВЫСТАВКА', w / 2, 200, 100); rows(26, 212, 74, 2, 12, '#6b6250'); });
    clip('poster1', (w, h) => { torn(w, h, '#3f5f6c'); g.fillStyle = '#e8dcb8'; g.fillRect(16, 20, 92, 5); g.font = '700 24px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('ЦИРК', w / 2, 52, 92); for (let i = 0; i < 7; i++) { g.fillStyle = i & 1 ? '#e8dcb8' : '#c8593c'; g.beginPath(); g.moveTo(w / 2, 76); g.lineTo(18 + i * 13, 150); g.lineTo(31 + i * 13, 150); g.fill(); } g.fillStyle = '#e8dcb8'; g.fillRect(24, 150, 78, 34); rows(24, 198, 78, 3, 13, '#b9b598'); });
    clip('manhole', () => { g.fillStyle = '#6a6964'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.fillStyle = '#3c3b38'; g.beginPath(); g.arc(64, 64, 51, 0, 7); g.fill(); g.fillStyle = '#5d5b56'; g.beginPath(); g.arc(64, 64, 48, 0, 7); g.fill(); g.fillStyle = '#454440'; for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) if (i * i + j * j < 19) g.fillRect(64 + i * 10 - 3, 64 + j * 10 - 3, 6, 6); });
    clip('stripe', (w, h) => { g.fillStyle = '#d6d3c8'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 90; i++) { const q = r.range(1, 6); g.beginPath(); g.ellipse(r.range(0, w), r.range(0, h), q, q * 0.6, r.range(0, 3), 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; });
    ['ТИШЕ!', 'ДОМОЙ'].forEach((t, i) => clip('graffiti' + i, (w, h) => { g.font = 'italic 900 50px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.strokeStyle = '#22242a'; g.strokeText(t, w / 2, h / 2, w - 20); g.fillStyle = i ? '#b8503e' : '#5f93a8'; g.fillText(t, w / 2, h / 2, w - 20); }));
    const d = g.getImageData(0, 0, S, S).data, src = new Uint32Array(d.buffer), out = new Uint32Array(S * S), greenish = 0x00284e3e; // прозрачные точки красим в зелёный, иначе вдали появится тёмная кайма
    for (let y = 0; y < S; y++) for (let x = 0, i = y * S, j = (S - 1 - y) * S; x < S; x++, i++, j++) { const v = src[i], a = v >>> 24; out[j] = a > 40 ? v : ((a << 24) | (y < 512 ? greenish : 0x00585c5e)) >>> 0; }
    leafTex = new THREE.DataTexture(new Uint8Array(out.buffer), S, S); leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.minFilter = THREE.LinearMipmapLinearFilter; leafTex.magFilter = THREE.LinearFilter; leafTex.generateMipmaps = true; leafTex.anisotropy = 4; leafTex.needsUpdate = true;
    return leafTex;
  }
  const uvOf = (name) => { const [x, y, w, h] = CELL[name]; return [(x + 3) / 1024, 1 - (y + h - 3) / 1024, (w - 6) / 1024, (h - 6) / 1024]; };

  class Leaves {                                                             // карточки листвы и наклейки: своя сетка, нормали — от середины кроны
    constructor(cell) { this.m = new Mesher(cell); }
    quad(cx, cz, pts, normals, kind, tint, sway) {
      const c = this.m.at(cx, cz), b = c.p.length / 3, [u, v, w, h] = uvOf(kind), R = (tint >> 16) & 255, G = (tint >> 8) & 255, B = tint & 255;
      for (let i = 0; i < 4; i++) { const p = pts[i], n = normals[i] || normals[0]; c.p.push(p[0], p[1], p[2]); c.n.push(n[0], n[1], n[2]); c.u.push(u + (i === 1 || i === 2 ? w : 0), v + (i > 1 ? h : 0)); c.t.push(R, G, B, 255); c.k.push((sway[i] ?? sway[0]) * 255, 0, 0, 0); }
      c.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    // Лежит на полу: середина, размеры, поворот
    floor(x, y, z, w, d, a, kind, tint) { const C = Math.cos(a), S = Math.sin(a), P = (u, v) => [x + C * u + S * v, y, z - S * u + C * v]; this.quad(x, z, [P(-w / 2, d / 2), P(w / 2, d / 2), P(w / 2, -d / 2), P(-w / 2, -d / 2)], [[0, 1, 0]], kind, tint, [0]); }
    // Висит на стене: середина, наружная нормаль, размеры, наклон
    wall(x, y, z, nx, nz, w, h, kind, tint, roll = 0) { const C = Math.cos(roll), S = Math.sin(roll), P = (u, v) => { const a = C * u - S * v, b = S * u + C * v; return [x + nz * a, y + b, z - nx * a]; }; this.quad(x, z, [P(-w / 2, -h / 2), P(w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, h / 2)], [[nx, 0, nz]], kind, tint, [0]); }
  }

  function build(map, quality) {
    const low = quality === 'low', near = new Mesher(26), treeTop = new Leaves(26), farTop = new Leaves(200), grass = new Leaves(13), stick = new Leaves(40), glass = new Mesher(), far = new Mesher(200), r = new Random(41), D = new Random(77), th = Light.mood(map), ground = th.ground;
    let m = near, leaves = treeTop;                                        // дальний план строится теми же функциями, но в свою сетку
    const SIGN = { quarter: [0, 1, 2, 3], port: [4, 6], village: [0, 2], base: [7, 4], terminal: [4, 6, 5], city: [0, 1, 2, 3] }[map.id] || [0], own = new Set(map.props.flatMap((p) => p.boxes)), shafts = [], chance = (k) => D.next() < k, oneOf = (a) => a[(D.next() * a.length) | 0];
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
      if (mat === 'rust' && Math.max(w, d) > 10 && h <= 0.6 && Math.min(w, d) <= 0.6) { pipe(x, b.min.y + h / 2, z, w > d ? 'x' : 'z', Math.max(w, d), h / 2); continue; }
      if (b.shape === 'box') box(x, b.min.y, z, w, h, d, mat, tint, { skip: b.min.y <= 0 ? 'b' : '' });
      else m.cyl(x, b.min.y, z, w / 2, b.shape === 'cone' ? 0 : w / 2, h, mat, tint);
      if (b.solid && mat === 'rust' && h > 3) for (let y = 0.6; y < h; y += 1.6) for (const s of [-1, 1]) box(x + s * (w / 2 - 0.04), y, z, 0.1, 0.1, d + 0.06, 'rust', 0xd0a080);
      if (b.solid && h > 1 && h < 1.5 && Math.max(w, d) > 5) box(x, b.max.y - 0.02, z, w + 0.1, 0.1, d + 0.1, ground === 'sand' ? 'sandstone' : mat, 0xe8e0d0);                                    // верх невысокой стены
    }

    // Трубопровод: труба, фланцы с болтами, хомуты, тонкая труба рядом
    function pipe(x, y, z, axis, L, R) {
      const at = (u) => (axis === 'x' ? [x + u, z] : [x, z + u]), cyl = (u, r0, l, mt, t, dy = 0, seg = low ? 10 : 16) => { const [X, Z] = at(u); m.cyl(X, y + dy, Z, r0, r0, l, mt, t, { axis, seg }); };
      for (let u = -L / 2; u < L / 2 - 0.1; u += 15.5) cyl(u + Math.min(15.5, L / 2 - u) / 2, R * 0.93, Math.min(15.5, L / 2 - u), 'tank', 0xe2d2c0);
      for (let u = -L / 2 + 0.06; u <= L / 2; u += L > 30 ? 5.16 : 3.47) { cyl(u - 0.045, R * 1.16, 0.07, 'rust', 0xe8dcd0); cyl(u + 0.045, R * 1.16, 0.07, 'rust', 0xe8dcd0); if (!low) for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, [X, Z] = at(u), c = Math.cos(a) * R * 1.06, s = Math.sin(a) * R * 1.06; m.cyl(axis === 'x' ? X : X + c, y + s, axis === 'x' ? Z + c : Z, 0.022, 0.022, 0.22, 'paint', 0x55504c, { axis, seg: 5 }); } }
      if (y > 2) { cyl(0, 0.07, L, 'paint', 0xb8a04c, R + 0.13, 8); for (let u = -L / 2 + 2; u < L / 2; u += 4) { const [X, Z] = at(u); box(X, y + R - 0.02, Z, 0.14, 0.1, 0.14, 'paint', 0x4a4a4c); } }
      const [X, Z] = at(L * 0.21); m.cyl(X, y + R, Z, 0.06, 0.06, 0.34, 'paint', 0x5a5c5e, { seg: 8 }); m.add(new THREE.TorusGeometry(0.2, 0.022, 6, 16), ROT(X, y + R + 0.34, Z, 0, Math.PI / 2), 'paint', 0xa83c2c); // вентиль
    }
    function rock(x, y, z, w, h, d, mat) {
      const g = new THREE.IcosahedronGeometry(0.6, Math.max(w, d) < 1 ? 1 : 2), p = g.attributes.position, a = r.range(0, 9);
      for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 0.94 + 0.13 * Math.sin(X * 7 + a) * Math.cos(Z * 6 + a * 2) + 0.1 * Math.sin(Y * 9 + X * 5 + a); p.setXYZ(i, clamp(X * k, -0.5, 0.5), clamp(Y * k, -0.42, 0.5), clamp(Z * k, -0.5, 0.5)); }
      g.computeVertexNormals();
      m.add(g, ROT(x, y + h / 2 - 0.02, z, 0, 0, 0, [w, h, d]), mat, 0xffffff);
    }
    const bag = new THREE.SphereGeometry(0.5, low ? 7 : 9, low ? 5 : 6); { const p = bag.attributes.position; for (let i = 0; i < p.count; i++) { const q = (v, e) => Math.sign(v) * Math.pow(Math.abs(v) * 2, e) / 2; p.setXYZ(i, q(p.getX(i), 0.6), q(p.getY(i), 0.75), q(p.getZ(i), 0.6)); } bag.computeVertexNormals(); }
    /* Обвод по сечениям: rings — список сечений, в каждом одинаковое число точек [x, y, z]. Нормали общие, поэтому кузов выглядит гнутым, а не склеенным из плит.
     * Сторона граней выбирается сама: объём должен получиться положительным. */
    function hull(rings, mx, mat, tint, roof = false) {
      const n = rings[0].length, P = [], I = []; for (const q of rings) for (const p of q) P.push(p[0], p[1], p[2]);
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; I.push(a, b, d, a, d, c); }
      let V = 0, mid = [0, 0, 0]; for (let i = 0; i < P.length; i++) mid[i % 3] += P[i] / (P.length / 3);
      for (let i = 0; i < I.length; i += 3) { const [A, B, C] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => P[I[i + k] * 3 + q] - mid[q])); V += A[0] * (B[1] * C[2] - B[2] * C[1]) + A[1] * (B[2] * C[0] - B[0] * C[2]) + A[2] * (B[0] * C[1] - B[1] * C[0]); }
      if (roof) { V = 0; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3]; V += (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]); } }      // крыша незамкнута: смотрит вверх
      if (V < 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); g.setIndex(I); g.computeVertexNormals();
      m.add(g, mx, mat, tint);
    }
    // Четырёхугольная панель толщиной в пару сантиметров: стёкла, дверцы. pts — углы по кругу, out — куда смотрит
    const pane = (pts, mx, mat, tint) => { const a = pts.map((p) => m3(mx, p)), e = sub3(a[1], a[0]), f = sub3(a[3], a[0]), N = norm3([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]); face(a, N, mat, tint); };
    const m3 = (M, p) => { const e = M.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; }, sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], norm3 = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    // Одна грань с готовой нормалью; uv — развёртка в плитках или обычная, по месту
    function face(a, N, mat, tint, o = {}) {
      const M = o.to || m, c = M.at(o.cx ?? a[0][0], o.cz ?? a[0][2]), S = M.surface(mat, o), b = c.p.length / 3, col = Mesher.rgb(tint), T = S.tile, flat = Math.abs(N[1]) > 0.7, side = Math.abs(N[0]) > Math.abs(N[2]);
      a.forEach((p, i) => { const u = o.uv ? o.uv[i] : [(side && !flat ? p[2] : p[0]) / T, (flat ? p[2] : p[1]) / T]; c.p.push(...p); c.n.push(...N); c.u.push(u[0], u[1]); c.t.push(...col); c.k.push(...S.kind); });
      for (let i = 1; i < a.length - 1; i++) c.i.push(b, b + i, b + i + 1);
    }
    // Колесо: покрышка точёная, внутри диск со ступицей и болтами. side — куда смотрит наружная сторона
    // Точёная деталь: profile — точки [вдоль оси, радиус]; наружу смотрит левая сторона пути
    function lathe(x, y, z, axis, side, profile, seg, mat, tint) {
      const c = m.at(x, z), S = m.surface(mat, {}), b = c.p.length / 3, col = Mesher.rgb(tint), n = profile.length, A = axis === 'x', Y = axis === 'y';
      const put = (o, a, k) => (Y ? [k, o, a] : A ? [o * side, a, k] : [k, a, o * side]), flip = !Y && (A ? side < 0 : side > 0);
      let run = 0; for (let i = 0; i < n; i++) {
        const q = profile[i], u = profile[Math.max(0, i - 1)], v = profile[Math.min(n - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nr = (v[0] - u[0]) / l, no = -(v[1] - u[1]) / l; if (i) run += Math.hypot(q[0] - u[0], q[1] - u[1]);
        for (let j = 0; j <= seg; j++) { const t = (j / seg) * 6.28318, C = Math.cos(t), D = Math.sin(t), P = put(q[0], C * q[1], D * q[1]), N = put(no, C * nr, D * nr); c.p.push(x + P[0], y + P[1], z + P[2]); c.n.push(...N); c.u.push((t * q[1]) / S.tile, run / S.tile); c.t.push(...col); c.k.push(...S.kind);
          if (i && j) { const k = b + i * (seg + 1) + j, d = k - seg - 1; if (flip) c.i.push(d - 1, k, d, d - 1, k - 1, k); else c.i.push(d - 1, d, k, d - 1, k, k - 1); } }
      }
    }
    // Колесо: покрышка, внутри диск со ступицей и болтами. side — куда смотрит наружная сторона
    function wheel(x, y, z, rad, wide, axis, side = 1, worn = false) {
      const A = axis === 'x', w = wide / 2, R = rad, mt = worn ? 'rust' : 'paint', rim = worn ? 0xc8beb4 : 0xa8aaac;
      lathe(x, y, z, axis, side, [[-w, R * 0.5], [-w - 0.004, R * 0.84], [-w * 0.74, R * 0.98], [-w * 0.3, R], [w * 0.3, R], [w * 0.74, R * 0.98], [w + 0.004, R * 0.84], [w, R * 0.66], [w * 0.8, R * 0.62]], low ? 12 : 20, 'asphalt', 0x4c4c4e);
      lathe(x, y, z, axis, side, [[w * 0.9, R * 0.67], [w * 1.02, R * 0.63], [w * 0.66, R * 0.56], [w * 0.42, R * 0.47], [w * 0.6, R * 0.3], [w * 0.92, R * 0.22], [w * 1.0, R * 0.14], [w * 1.02, 0.002]], low ? 9 : 14, mt, rim);
      if (!low) for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, c = Math.cos(a), s = Math.sin(a), at = (q, o, l, r, t) => m.cyl(A ? x + o * side : x + c * q, y + s * q, A ? z + c * q : z + o * side, r, r, l, 'paint', t, { axis, seg: 6 }); at(R * 0.4, w * 0.52, 0.02, R * 0.075, 0x1c1c1e); if (i < 5) at(R * 0.23, w * 0.9, 0.03, 0.013, 0x3a3a3c); }
    }

    const PU = uvOf('palm');
    const glassBit = (x, y, z, q, tint = 0xb8ccd0) => { const a = D.range(0, 6.28), P = [0, 1.9, 4.1].map((k) => [x + Math.cos(a + k) * q, y, z + Math.sin(a + k) * q]); face([P[2], P[1], P[0]], [0, 1, 0], 'paint', tint); };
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
        const wreck = mat === 'rust', skin = wreck ? 'rust' : 'paint', t = wreck ? 0xf4ece4 : { contRed: 0xa85244, contBlue: 0x5b83a8, contGreen: 0x74876a }[mat] || 0xb4b6b0, mx = ROT(x, 0, z, dir === 'x' ? Math.PI / 2 : 0), T = (v, y, u) => m3(mx, [v, y, u]), ax = dir === 'x' ? 'z' : 'x', out = dir === 'x' ? -1 : 1;
        const bit = (u, y, v, l, h, w, c, o, mm = 'paint') => { const [X, , Z] = T(v, 0, u); box(X, y, Z, dir === 'x' ? l : w, h, dir === 'x' ? w : l, mm, c, o); };
        // Кузов: сечения вдоль машины, перёд — в сторону +u. Над колёсами нижний край поднят дугой
        const us = [], R = 0.43, arcs = [-1.35, 1.35], n = low ? 5 : 9; for (const c of arcs) for (let i = 0; i <= n; i++) us.push(c - R * Math.cos((i / n) * Math.PI)); us.push(-2.08, -2, -0.45, 0.35, 0.95, 2, 2.08); us.sort((a, b) => a - b);
        const ring = (u, k = 1) => { let lo = 0.33; for (const c of arcs) if (Math.abs(u - c) < R) lo = 0.33 + Math.sqrt(Math.max(0, R * R - (u - c) ** 2)) * 0.95; if (Math.abs(u) > 1.95) lo = 0.4;
          const w = (0.875 - 0.05 * Math.max(0, (Math.abs(u) - 1.5) / 0.6) ** 2) * k, belt = u > 0.95 ? 0.97 - ((u - 0.95) / 1.15) ** 1.6 * 0.15 : u < -1.5 ? 0.97 - ((-u - 1.5) / 0.6) ** 2 * 0.05 : 0.97, y1 = Math.max(0.46, lo + 0.03), y2 = Math.max(0.66, y1 + 0.05), y3 = Math.max(belt - 0.13, y2 + 0.03), h = [[w - 0.05, lo], [w - 0.005, y1], [w + 0.01, y2], [w - 0.02, y3], [w - 0.055, belt - 0.02], [w - 0.14, belt + 0.012], [w * 0.45, belt + 0.03]];
          return [...h.map((p) => [p[0], p[1], u]), [0, belt + 0.035, u], ...h.reverse().map((p) => [-p[0], p[1], u])]; };
        const cap = (u, s) => ring(u, 1).map((p) => [0, 0.66 + (p[1] - 0.66) * 0.3, u + s]);
        hull([cap(-2.08, -0.012), ring(-2.08, 0.97), ...us.slice(1, -1).map((u) => ring(u)), ring(2.08, 0.97), cap(2.08, 0.012)], mx, skin, t);
        for (const c of arcs) { bit(c, 0.3, 0, 0.84, 0.5, 1.2, 0x1b1c1e); for (const s of [-1, 1]) { const A = []; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; A.push([...T(s * 0.872, 0.33 + Math.sin(a) * R * 0.96, c - Math.cos(a) * R), 0.022]); } m.tube(A, 4, wreck ? 'rust' : 'paint', wreck ? 0xa89c92 : 0x3a3c3f); } }
        bit(0, 0.24, 0, 3.6, 0.16, 1.5, 0x232426); for (const s of [-1, 1]) bit(0, 0.3, s * 0.8, 1.78, 0.1, 0.1, 0x3a3b3d);
        // Кабина: стойки, крыша, стёкла
        const B = [[0.76, 0.98, 0.98], [0.76, 0.98, -1.5]], U = [[0.6, 1.6, 0.3], [0.6, 1.6, -1.1]], mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], flip = (p, s) => [p[0] * s, p[1], p[2]];
        for (const s of [-1, 1]) {
          for (const k of [0, 0.5, 1]) { const a = mix3(B[0], B[1], k === 0.5 ? 0.52 : k), b = mix3(U[0], U[1], k === 0.5 ? 0.46 : k); m.tube([[...T(s * a[0], a[1] - 0.05, a[2]), k === 0.5 ? 0.04 : 0.05], [...T(s * b[0], b[1], b[2]), 0.035]], 6, skin, t); }
          const side = (a, b) => { const p = [mix3(B[0], B[1], a), mix3(B[0], B[1], b), mix3(U[0], U[1], b), mix3(U[0], U[1], a)].map((q) => flip(q, s)); return s < 0 ? p.reverse() : p; };
          for (const [a, b] of [[0.03, 0.5], [0.54, 0.97]]) pane(side(a, b), mx, 'glaze', wreck ? 0xb0b0ac : 0xffffff);      // стёкла целы: кабина держит пулю и взгляд, сквозной она быть не должна
        }
        pane([[-0.74, 0.99, 0.97], [0.74, 0.99, 0.97], [0.58, 1.59, 0.31], [-0.58, 1.59, 0.31]], mx, 'glaze', wreck ? 0xb0b0ac : 0xffffff); pane([[0.74, 0.99, -1.49], [-0.74, 0.99, -1.49], [-0.58, 1.59, -1.11], [0.58, 1.59, -1.11]], mx, 'glaze', 0xffffff);
        { const q = (w, y, a, b) => [[-w, y, b], [-w, y, a], [w, y, a], [w, y, b], [-w, y, b]]; hull([q(0.61, 1.57, 0.33, -1.14), q(0.63, 1.605, 0.31, -1.12), q(0.56, 1.645, 0.2, -1.02), q(0.01, 1.655, -0.4, -0.41)], mx, skin, t, true); }
        // Свет, решётка, бамперы, ручки, зеркала, номера, дворники
        for (const s of [-1, 1]) {
          const lamp = T(s * 0.6, 0.69, 2.07); m.cyl(lamp[0], lamp[1], lamp[2], 0.095, 0.095, 0.05, 'paint', 0x8c8e90, { axis: dir === 'x' ? 'x' : 'z', seg: 12 }); const lens = T(s * 0.6, 0.69, 2.085); if (!wreck || s > 0) m.cyl(lens[0], lens[1], lens[2], 0.078, 0.078, 0.045, 'paint', 0xfdfbf0, { axis: dir === 'x' ? 'x' : 'z', seg: 12 });
          bit(2.075, 0.63, s * 0.77, 0.05, 0.12, 0.1, 0xd08a30, { bevel: 0.01 }); bit(-2.075, 0.66, s * 0.66, 0.045, 0.17, 0.26, 0x8c2018, { bevel: 0.012 }); bit(-2.08, 0.66, s * 0.5, 0.045, 0.1, 0.06, 0xd8d0c0);
          if (!low) { for (const u of [-0.72, 0.18]) { bit(u, 0.84, s * 0.872, 0.17, 0.028, 0.03, wreck ? 0x77706a : 0xb8babc, { bevel: 0.008 }); } for (const u of [-1.02, -0.28, 0.78]) bit(u, 0.42, s * 0.874, 0.012, 0.5, 0.012, 0x1d1d1f); bit(-0.1, 0.6, s * 0.882, 1.7, 0.035, 0.018, 0x2a2b2d); }
          if (!wreck || s < 0) { bit(0.72, 1.0, s * 0.87, 0.06, 0.05, 0.14, 0x2c2d30); bit(0.72, 1.02, s * 0.96, 0.07, 0.13, 0.17, skin === 'rust' ? 0x6a625c : t, { bevel: 0.025 }); }
          for (const u of arcs) { const [X, , Z] = T(s * 0.755, 0, u); wheel(X, wreck && u * s > 0 ? 0.28 : 0.325, Z, 0.325, 0.21, ax, s * out, wreck); }
        }
        bit(2.1, 0.42, 0, 0.12, 0.15, 1.66, 0x55575a, { bevel: 0.035 }); bit(-2.1, 0.42, 0, 0.12, 0.15, 1.66, 0x55575a, { bevel: 0.035 }); bit(2.078, 0.6, 0, 0.03, 0.19, 0.92, 0x1a1b1d); for (let i = 0; i < (low ? 2 : 5); i++) bit(2.095, 0.62 + i * 0.034, 0, 0.012, 0.01, 0.9, 0x9a9c9e);
        if (!wreck) { bit(2.165, 0.45, 0, 0.012, 0.1, 0.46, 0xe6e4da); bit(-2.165, 0.45, 0, 0.012, 0.1, 0.46, 0xe6e4da); }
        if (!low) { const a = T(-0.45, 1.01, 1.0), b = T(0.05, 1.13, 0.84), c = T(0.1, 1.01, 1.0), d = T(0.52, 1.13, 0.84); m.tube([[...a, 0.011], [...b, 0.008]], 4, 'paint', 0x18181a); m.tube([[...c, 0.011], [...d, 0.008]], 4, 'paint', 0x18181a); const e = T(-0.55, 0.35, -2.02); m.cyl(e[0], e[1], e[2], 0.03, 0.03, 0.22, 'rust', 0xffffff, { axis: dir === 'x' ? 'x' : 'z', seg: 7 }); const p = T(0.66, 0.97, -1.7); m.tube([[...p, 0.008], [p[0], 1.85, p[2], 0.004]], 4, 'paint', 0x3a3a3c); }
        if (wreck) { if (!low) for (let i = 0; i < 9; i++) { const a = D.range(0, 6.28), q = D.range(1.3, 2.3); glassBit(x + Math.cos(a) * q, 0.008, z + Math.sin(a) * q, D.range(0.02, 0.05)); } }
      },
      truck([x, z, dir, mat = 'contGreen']) {
        const t = { contGreen: 0x707b58, contRed: 0xa05a48, contBlue: 0x58799a }[mat] || 0xa88a74, mx = ROT(x, 0, z, dir === 'x' ? Math.PI / 2 : 0), T = (v, y, u) => m3(mx, [v, y, u]), ax = dir === 'x' ? 'z' : 'x', lon = dir === 'x' ? 'x' : 'z', out = dir === 'x' ? -1 : 1, E = low ? {} : { bevel: 0.03 };
        const bit = (u, Y, v, l, h, w, c, o, mm = 'paint') => { const [X, , Z] = T(v, 0, u); box(X, Y, Z, dir === 'x' ? l : w, h, dir === 'x' ? w : l, mm, c, o); };
        bit(-0.2, 0.62, 0.42, 6, 0.2, 0.14, 0x3a3c3c); bit(-0.2, 0.62, -0.42, 6, 0.2, 0.14, 0x3a3c3c); for (const u of [-2.3, -0.9, 2.3]) { const [X, , Z] = T(0, 0, u); m.cyl(X, 0.48, Z, 0.07, 0.07, 1.9, 'paint', 0x2c2d2e, { axis: ax, seg: 8 }); m.add(new THREE.SphereGeometry(0.19, 8, 6), ROT(X, 0.48, Z), 'paint', 0x2f3031); }
        bit(-0.8, 0.84, 0, 4.4, 0.1, 2.36, 0xd8ccb0, {}, 'planks');
        for (const s of [-1, 1]) { for (let k = 0; k < 3; k++) bit(-0.8, 0.93 + k * 0.19, s * 1.17, 4.4, 0.17, 0.05, t, E); for (let i = 0; i < 6; i++) bit(-2.9 + i * 0.84, 0.88, s * 1.2, 0.07, 0.62, 0.05, t, E); if (!low) for (let i = 0; i < 9; i++) { const a = T(s * 1.2, 1.43, -2.8 + i * 0.5), b = T(s * 1.215, 1.2, -2.8 + i * 0.5 + 0.1); m.tube([[...a, 0.009], [...b, 0.009]], 3, 'sandbag', 0xe0d6c0); } }
        bit(-2.98, 0.93, 0, 0.05, 0.55, 2.3, t, E); for (const s of [-1, 1]) { bit(-3.02, 0.62, s * 0.9, 0.05, 0.14, 0.3, 0x8c2018, E); bit(-2.75, 0.3, s * 1.0, 0.03, 0.42, 0.44, 0x202124); }
        // Тент: провисает между дугами, сзади полог с прорехой
        const arc = (k, sag) => { const a = k * Math.PI; return [-Math.cos(a) * (1.17 - sag * 0.4), 1.42 + Math.pow(Math.sin(a), 0.5) * (1.34 - sag)]; }, N = low ? 10 : 16, rows = low ? 9 : 17, tent = []; for (let i = 0; i < rows; i++) { const q = i / (rows - 1), sag = Math.abs(Math.sin(q * Math.PI * 4)) * 0.055, u = -2.97 + q * 4.34, L = []; for (let j = 0; j <= N; j++) { const [v, y] = arc(j / N, sag); L.push([v, y, u]); } tent.push(L); }
        hull([tent[0].map(([v, , u]) => [v * 0.9, 1.42, u + 0.01]), ...tent, tent.at(-1).map(([v, , u]) => [v * 0.9, 1.42, u - 0.01])], mx, 'fabric', mat === 'contGreen' ? 0xffffff : mat === 'rust' ? 0xe0d4c4 : 0xe8eaf0);
        pane([[0.42, 1.44, -2.985], [-0.42, 1.44, -2.985], [-0.36, 2.5, -2.985], [0.36, 2.5, -2.985]], mx, 'paint', 0x151614); if (!low) { for (const s of [-1, 1]) { const a = T(s * 0.42, 2.5, -3.0); m.tube([[...a, 0.05], [...T(s * 0.5, 1.9, -3.02), 0.085], [...T(s * 0.5, 1.46, -3.0), 0.05]], 6, 'fabric', 0xd8d8c8); } for (let i = 1; i < 4; i++) { const u = -2.97 + i * 1.085; m.tube(Array.from({ length: N + 1 }, (_, j) => { const [v, y] = arc(j / N, 0); return [...T(v * 1.004, y + 0.004, u), 0.018]; }), 4, 'fabric', 0xc8c8b0, { cx: x, cz: z }); } }
        // Кабина: гнутая, с арками, решёткой, дверьми
        const R = 0.56, n = low ? 5 : 9, us = [1.5, 1.52, 1.68, 2.5, 2.62, 2.95, 3.05, 3.22, 3.3]; for (let i = 0; i <= n; i++) us.push(2.3 - R * Math.cos((i / n) * Math.PI)); us.sort((a, b) => a - b);
        const top = (u) => (u < 1.6 ? 2.52 + (u - 1.5) * 0.8 : u < 2.5 ? 2.6 : u < 3.02 ? 2.6 - ((u - 2.5) / 0.52) * 1.02 : 1.58 - (u - 3.02) * 0.6), ring = (u, k = 1) => { let lo = 0.62; if (Math.abs(u - 2.3) < R) lo = Math.max(lo, 0.47 + Math.sqrt(Math.max(0, R * R - (u - 2.3) ** 2))); const H = top(u), w = 1.14 * k, y1 = Math.max(0.8, lo + 0.03), y2 = Math.max(1.2, y1 + 0.05), h = [[w - 0.04, lo], [w, y1], [w + 0.02, y2], [w, 1.52 > H - 0.16 ? H - 0.16 : 1.52], [w - 0.07, H - 0.1], [w - 0.17, H - 0.015], [w * 0.4, H + 0.02]]; return [...h.map((p) => [p[0], p[1], u]), [0, H + 0.025, u], ...h.reverse().map((p) => [-p[0], p[1], u])]; };
        const cap = (u, s) => ring(u).map((p) => [0, 1.2 + (p[1] - 1.2) * 0.2, u + s]); hull([cap(1.5, -0.01), ring(1.5, 0.98), ...us.slice(1, -1).map((u) => ring(u)), ring(3.3, 0.97), cap(3.3, 0.01)], mx, 'paint', t);
        bit(2.3, 0.5, 0, 1.08, 0.5, 1.6, 0x1b1c1d); pane([[-0.94, 1.66, 3.0], [-0.05, 1.66, 3.0], [-0.05, 2.45, 2.6], [-0.9, 2.45, 2.6]], mx, 'glaze', 0xffffff); pane([[0.05, 1.66, 3.0], [0.94, 1.66, 3.0], [0.9, 2.45, 2.6], [0.05, 2.45, 2.6]], mx, 'glaze', 0xffffff);
        for (const s of [-1, 1]) {
          const win = [[s * 1.158, 1.6, 2.72], [s * 1.158, 1.6, 1.78], [s * 1.1, 2.42, 1.78], [s * 1.1, 2.42, 2.4]]; pane(s < 0 ? win.reverse() : win, mx, 'glaze', 0xffffff); if (!low) { bit(1.72, 0.9, s * 1.15, 0.012, 1.5, 0.02, 0x22241f); bit(2.84, 1.06, s * 1.15, 0.012, 0.5, 0.02, 0x22241f); bit(1.88, 1.42, s * 1.165, 0.2, 0.035, 0.03, 0x33352f, E); }
          const q = T(s * 0.84, 1.0, 3.3); m.cyl(q[0], q[1], q[2], 0.15, 0.15, 0.06, 'paint', 0x55584a, { axis: lon, seg: 14 }); const e = T(s * 0.84, 1.0, 3.325); m.cyl(e[0], e[1], e[2], 0.12, 0.12, 0.05, 'paint', 0xfdfbf0, { axis: lon, seg: 14 }); bit(3.3, 1.2, s * 0.88, 0.06, 0.07, 0.16, 0xd08a30, E);
          const a = T(s * 1.12, 2.1, 2.7), b = T(s * 1.36, 1.98, 2.78); m.tube([[...a, 0.014], [...b, 0.014]], 5, 'paint', 0x26282a); bit(2.78, 1.66, s * 1.36, 0.05, 0.4, 0.2, 0x26282a, E);
          bit(1.62, 0.42, s * 1.06, 0.34, 0.05, 0.24, 0x4a4c4e); bit(1.62, 0.44, s * 1.16, 0.34, 0.24, 0.03, 0x3a3c3e); const A = []; for (let i = 0; i <= n; i++) { const k = (i / n) * Math.PI; A.push([...T(s * 1.13, 0.47 + Math.sin(k) * R, 2.3 - Math.cos(k) * R), 0.03]); } m.tube(A, 4, 'paint', 0x303230); bit(-1.6, 0.78, s * 1.02, 2.5, 0.04, 0.4, 0x3a3c38, E);
        }
        { const a = T(0.92, 0.66, 0.85); m.cyl(a[0], a[1], a[2], 0.27, 0.27, 0.9, 'paint', 0x6a6e60, { axis: lon, seg: 14 }); bit(0.85, 0.5, -0.9, 0.8, 0.4, 0.44, 0x4c5040, E); const b = T(0.98, 1.0, 1.42); m.tube([[b[0], 0.9, b[2], 0.05], [b[0], 2.85, b[2], 0.05], [...T(1.06, 2.96, 1.36), 0.045]], 8, 'rust', 0xe0d8d0); }
        bit(3.34, 0.52, 0, 0.14, 0.24, 2.3, 0x44464a, { bevel: 0.04 }); bit(3.31, 0.82, 0, 0.03, 0.56, 1.24, 0x191a1b); for (let i = 0; i < (low ? 4 : 9); i++) bit(3.335, 0.84, -0.56 + i * (low ? 0.37 : 0.14), 0.03, 0.52, 0.04, t, low ? {} : { bevel: 0.012 }); for (const s of [-0.7, 0.7]) bit(3.43, 0.58, s, 0.06, 0.08, 0.06, 0x8c2a20, E); bit(3.415, 0.58, 0, 0.012, 0.12, 0.56, 0xe6e4da);
        for (const s of [-1, 1]) for (const u of [-2.3, -0.9, 2.3]) { const [X, , Z] = T(s * 0.98, 0, u); wheel(X, 0.47, Z, 0.47, 0.3, ax, s * out, mat === 'rust'); }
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
              for (const [e, side] of [[k, 0], [k + 1, 0], [k + 1, 1], [k, 1]]) { const p = C[e], w = side * W * s; c.p.push(p[0] - dz * w, p[1] - side * 0.2, p[2] + dx * w); c.n.push(-dz * s * 0.35 * side + dx * 0.15, 0.9, dx * s * 0.35 * side + dz * 0.15); c.u.push(PU[0] + (e / N) * PU[2] * 0.95, PU[1] + PU[3] * (0.5 + side * s * 0.47)); c.t.push(...Mesher.rgb(t)); c.k.push((e / N) * 255, 0, 0, 0); }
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
        // Наклейка на стене: inside — с внутренней стороны
        const dec = (u, y, w, h, kind, tint = 0xffffff, roll = 0, inside = 0, lift = 0.012) => { const o = inside ? F - 0.3 - lift : F + lift, k = inside ? -1 : 1; stick.wall(x + (nx ? nx * o : u), y, z + (nx ? u : nz * o), nx * k, nz * k, w, h, kind, tint, roll); };
        const dress = (f, y, door, holes) => {
          const busy = [...holes.map(([a, b]) => [a - L / 2 - 0.14, a + b - L / 2 + 0.14]), ...(door ? [[-0.95, 0.95]] : [])].sort((a, b) => a[0] - b[0]), gaps = []; let from = -L / 2 + 0.4; for (const [a, b] of busy) { if (a - from > 0.45) gaps.push([from, a]); from = b; } if (L / 2 - 0.4 - from > 0.45) gaps.push([from, L / 2 - 0.4]);
          for (const [a, b] of gaps) {
            const mid = (a + b) / 2, wide = b - a, U = (q) => mid + D.range(-1, 1) * Math.max(0, wide / 2 - q), stone = !metal && mat !== 'wood' && mat !== 'planks';
            if (stone && chance(low ? 0.3 : 0.65)) { const q = Math.min(wide, D.range(0.7, 1.3)); dec(U(q / 2), y + D.range(0.9, 2.1), q, q, chance(0.5) ? 'holes' : 'crack', 0xffffff, D.range(-0.4, 0.4)); }
            if (!low && chance(0.4)) { const q = Math.min(wide, D.range(0.6, 1)); dec(U(q / 2), y + D.range(1, 2), q, q, stone ? 'crack' : 'holes', 0xd8d0c4, D.range(0, 3), 1); }
            if (f === 0 && wide > 0.8 && chance(0.4)) dec(U(0.3), 1.55, 0.55, 1.1, oneOf(['poster0', 'poster1']), 0xe8e4dc, D.range(-0.05, 0.05), 0, 0.02); else if (f === 0 && wide > 1.7 && chance(0.3)) dec(U(0.85), 1.4, 1.6, 0.4, oneOf(['graffiti0', 'graffiti1']), 0xe0dcd4, D.range(-0.06, 0.06), 0, 0.016);
            if (!low && wide > 0.7 && chance(0.45)) { const u = U(0.35), q = nx ? 0 : 1, X = (o) => x + (nx ? nx * (F - 0.3 - o) : u), Z = (o) => z + (nx ? u : nz * (F - 0.3 - o)); box(X(0.11), y + 1.5, Z(0.11), q ? 0.7 : 0.2, 0.03, q ? 0.2 : 0.7, 'planks', 0xd8c8b0); for (let i = 0; i < 4; i++) { const e = -0.25 + i * 0.16, hh = D.range(0.1, 0.24); m.cyl(X(0.1) + (q ? e : 0), y + 1.53, Z(0.1) + (q ? 0 : e), 0.04, 0.035, hh, 'paint', oneOf([0xb0a070, 0x7a8c98, 0x9a5a48, 0x6f7d58]), { seg: 7 }); } } // полка с банками
            if (!low && wide > 1 && y > 3 && stone && chance(0.55)) { const u = U(0.45); on(u, y + 1.5, 0.19, 0.8, 0.52, 0.34, 'paint', 0xdcdcd4, { bevel: 0.02 }); on(u - 0.12, y + 1.55, 0.37, 0.42, 0.42, 0.02, 'paint', 0x3c3e40); for (let i = 0; i < 5; i++) on(u - 0.12, y + 1.59 + i * 0.08, 0.385, 0.42, 0.015, 0.012, 'paint', 0xc8c8c0); for (const q of [-0.3, 0.3]) on(u + q, y + 1.42, 0.16, 0.04, 0.08, 0.3, 'paint', 0x55585a); } // кондиционер
          }
          // Окна: осколки в рамах, внутри занавески; снаружи подтёки
          for (const [u0, ww] of holes) {
            const u = u0 + ww / 2 - L / 2, G = (a, b) => [x + (nx ? nx * (F - 0.12) : u + a), y + 1.05 + b, z + (nx ? u + a : nz * (F - 0.12))], W = ww / 2;
            for (const [cx, cy] of [[-W, 0], [W, 0], [-W, 1.2], [W, 1.2]]) if (chance(low ? 0.3 : 0.7)) { const q = -Math.sign(cx), v = cy ? -1 : 1, T = [G(cx, cy), G(cx + q * D.range(0.16, 0.4), cy), G(cx + q * D.range(0.02, 0.1), cy + v * D.range(0.12, 0.34))]; face(T, [nx, 0, nz], [0.06, 0.2], 0xc8dce0, { to: glass }); face([T[2], T[1], T[0]], [-nx, 0, -nz], [0.06, 0.2], 0xc8dce0, { to: glass }); }
            if (!metal && chance(0.55)) { const c = oneOf([0xc8b898, 0x9a6a58, 0x6e8494, 0x8a8c6a]); for (const q of chance(0.6) ? [-1, 1] : [1]) for (let i = 0; i < (low ? 1 : 3); i++) { const o = F - 0.34 - (i & 1) * 0.025, e = u + q * (W - 0.03 + i * (low ? 0 : 0.085)); box(x + (nx ? nx * o : e), y + 0.75 - i * 0.02, z + (nx ? e : nz * o), nx ? 0.02 : low ? 0.24 : 0.1, 1.62, nx ? (low ? 0.24 : 0.1) : 0.02, 'sandbag', c); } }
            if (!low && f === 0) for (let i = 0; i < 6; i++) { const o = F + D.range(0.2, 0.9); glassBit(x + (nx ? nx * o : u + D.range(-0.6, 0.6)), 0.01, z + (nx ? u + D.range(-0.6, 0.6) : nz * o), D.range(0.02, 0.05)); }
            shafts.push([G(-W, 0), G(W, 0), G(W, 1.2), G(-W, 1.2), nx, nz, y, x, z, w, d]);
          }
          if (door) { const i = oneOf(SIGN); on(0, 2.66, 0.05, 1.72, 0.44, 0.05, 'paint', 0x4a4844); dec(0, 2.88, 1.64, 0.4, 'sign' + i, 0xffffff, 0, 0, 0.085); for (const q of low ? [1] : [-1, 1]) { on(q * 1.02, 2.3, 0.1, 0.1, 0.05, 0.2, 'paint', 0x33363a); on(q * 1.02, 2.14, 0.15, 0.09, 0.15, 0.09, 'paint', 0xffdc9c, { glow: 0.12 + th.lamp * 0.45 }); on(q * 1.02, 2.1, 0.15, 0.12, 0.03, 0.12, 'paint', 0x33363a); } }
          if (f === 0 && chance(0.7)) { const q = chance(0.5) ? 1 : -1, u = q * (L / 2 - 0.34), X = (o) => x + (nx ? nx * (F + o) : u), Z = (o) => z + (nx ? u : nz * (F + o)); m.tube([[X(0.16), top + 0.1, Z(0.16), 0.05], [X(0.1), top - 0.2, Z(0.1), 0.05], [X(0.1), 0.34, Z(0.1), 0.05], [X(0.26), 0.16, Z(0.26), 0.05]], low ? 5 : 8, metal ? 'paint' : 'rust', 0xd0c8bc); for (let Y = 0.8; Y < top - 0.3; Y += 1.2) on(u, Y, 0.07, 0.17, 0.05, 0.15, 'paint', 0x6a6864); } // водосток
          if (!low && ground === 'grass' && f === 0 && chance(0.4)) { const u = (chance(0.5) ? 1 : -1) * (L / 2 - 0.5); for (let i = 0; i < 16; i++) { const Y = D.range(0.1, 2.9), e = u + D.range(-0.5, 0.5) * (1.2 - Y * 0.25), o = F + D.range(0.06, 0.16), q = D.range(0.3, 0.48), t = [D.range(-0.3, 0.3), D.range(-0.3, 0.3)], X = x + (nx ? nx * o : e), Z = z + (nx ? e : nz * o), P = (a, b) => [X + (nx ? t[0] * 0.3 * b : a), Y + b, Z + (nx ? a : t[1] * 0.3 * b)]; leaves.quad(x, z, [P(-q, -q), P(q, -q), P(q, q), P(-q, q)], [[nx * 0.9, 0.4, nz * 0.9]], 'leaf', 0xc8d4b0, [0.1]); } } // плющ
        };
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
          dress(f, y, door, holes);
          if (floors === 2 && f === 0) on(0, 3.02, 0.03, L + 0.08, 0.16, 0.1, mat === 'sandstone' ? 'sandstone' : trim, 0xf0e8dc);
        }
        { const pm = mat === 'sandstone' || mat === 'plaster' ? 'sandstone' : 'concrete'; if (doors.includes(s)) for (const q of [-1, 1]) on(q * (L / 4 + 0.46), 0, 0.02, L / 2 - 0.86, 0.28, 0.08, pm, 0xc8c0b4, { skip: 'b' }); else on(0, 0, 0.02, L + 0.06, 0.28, 0.08, pm, 0xc8c0b4, { skip: 'b' }); }
        if (!metal && mat !== 'wood' && mat !== 'planks') for (const q of [-1, 1]) if (nx) for (let i = 0; i < floors * 6; i++) box(x + nx * (F - 0.1), 0.3 + i * 0.5, z + q * (d / 2 - (i & 1 ? 0.14 : 0.2)), 0.26, 0.46, i & 1 ? 0.32 : 0.44, mat === 'brick' ? 'concrete' : 'sandstone', 0xe8dcc8, B); // угловые камни
        if (roof) on(0, top + 0.2, 0.0, L + 0.3, 0.34, 0.16, metal ? 'metal' : mat === 'sandstone' ? 'sandstone' : trim === 'rust' ? 'planks' : trim, 0xe8e2d6, B);                            // парапет
      }
      // Внутри: потолочные балки, ковёр, плинтус, мусор на полу
      if (roof) { const long = w > d, n = low ? 2 : 4; for (let f = 0; f < floors; f++) { const Y = f ? top - 0.2 : floors > 1 ? 2.78 : top - 0.2; if (f === 0 && floors > 1) continue; for (let i = 0; i < n; i++) { const k = ((i + 0.5) / n - 0.5) * ((long ? w : d) - 0.8); box(x + (long ? k : 0), Y, z + (long ? 0 : k), long ? 0.14 : w - 0.62, 0.16, long ? d - 0.62 : 0.14, metal || mat === 'concrete' ? 'paint' : 'wood', metal || mat === 'concrete' ? 0x7c8082 : 0xd8c8b0); } } }
      if (!metal && !low) { const c = [0x9a5a4c, 0x4f6a7a, 0xa08850][(D.next() * 3) | 0], a = D.range(-0.2, 0.2), X = x + w * 0.12, Z = z + d * 0.1; box(X, 0.022, Z, 2.2, 0.012, 1.4, 'sandbag', c, { yaw: a, skip: 'b' }); box(X, 0.03, Z, 1.9, 0.01, 1.1, 'sandbag', 0xd8ccb0, { yaw: a, skip: 'b' }); box(X, 0.036, Z, 1.6, 0.01, 0.8, 'sandbag', c, { yaw: a, skip: 'b' }); }
      for (let i = 0; i < (low ? 2 : 6); i++) stick.floor(x + D.range(-0.38, 0.38) * w, 0.05 + i * 0.001, z + D.range(-0.38, 0.38) * d, 0.26, 0.26, D.range(0, 6), oneOf(['paper', 'paper2', 'card', 'paper2']), 0xe8e4dc);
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
    // Стена карты: плакаты, надписи, трещины, фонари, колючая проволока, трубы
    const stony = !['metal', 'rock'].includes(edge), wallH = map.props.find((p) => p.kind === 'border')?.boxes[0].max.y || 6, wired = edge === 'metal' || edge === 'concrete';
    for (let i = 0; i < 4; i++) {
      const along = i < 2 ? hx : hz, s = i & 1 ? 1 : -1, n = Math.round((along * 2) / 6), seg = (along * 2) / n, P = (u, y, o) => (i < 2 ? [u, y, s * (hz - o)] : [s * (hx - o), y, u]), N = i < 2 ? [0, -s] : [-s, 0], dec = (u, y, w, h, k, t = 0xffffff, a = 0, o = 0.014) => stick.wall(...P(u, y, o), N[0], N[1], w, h, k, t, a);
      for (let j = 0; j < n; j++) {
        const u = -along + (j + 0.5) * seg; if (low && j & 1) continue;
        if (stony && chance(0.6)) { const q = D.range(1.2, 2.6); dec(u + D.range(-1, 1), D.range(1.4, 3.8), q, q, chance(0.6) ? 'crack' : 'holes', 0xe8e0d4, D.range(0, 6)); }
        if (chance(0.28)) for (let k = 0; k < 3; k++) dec(u - 1 + k * 0.72, 1.7 + D.range(-0.06, 0.06), 0.6, 1.2, k & 1 ? 'poster1' : 'poster0', 0xdcd8cc, D.range(-0.05, 0.05), 0.02); else if (chance(0.3)) dec(u, D.range(1.3, 1.8), 2.8, 0.7, chance(0.5) ? 'graffiti0' : 'graffiti1', 0xd8d4cc, D.range(-0.05, 0.05), 0.02);
        if (j % 3 === 1 && ground !== 'grass') { const A = P(u, 4.3, 0.1), B = P(u, 4.62, 0.5), C = P(u, 4.5, 0.95); m.tube([[...A, 0.03], [...B, 0.03], [...C, 0.03]], low ? 4 : 6, 'paint', 0x3c3f42); box(C[0], 4.42, C[2], i < 2 ? 0.26 : 0.4, 0.09, i < 2 ? 0.4 : 0.26, 'paint', 0x3a3d40, low ? {} : { bevel: 0.02 }); box(C[0], 4.395, C[2], i < 2 ? 0.19 : 0.32, 0.03, i < 2 ? 0.32 : 0.19, 'paint', 0xffe2ac, { glow: 0.15 + th.lamp * 0.85 }); }
      }
      if (wired) {                                                            // колючая проволока над стеной
        for (let j = 0; j <= n * (low ? 1 : 2); j++) { const a = P(-along + (j * seg) / (low ? 1 : 2), wallH + 0.15, -0.3), b = P(-along + (j * seg) / (low ? 1 : 2), wallH + 1.0, 0.1); m.tube([[...a, 0.03], [...b, 0.022]], 4, 'paint', 0x55585a); }
        for (let k = 0; k < (low ? 2 : 3); k++) { const q = [0.35, 0.95, 0.65][k], o = -0.3 + (q - 0.15) * 0.47, a = P(-along, wallH + q, o), b = P(along, wallH + q, o); m.tube([[...a, 0.012], [...b, 0.012]], 3, 'paint', 0x77797a, { cx: a[0], cz: a[2] }); }
      }
      if (edge === 'metal' && !low) for (const [y, q, t] of [[0.75, 0.09, 0xb0a060], [1.02, 0.06, 0x8a9094]]) { const a = P(-along + 1, y, 0.2), b = P(along - 1, y, 0.2), mid = P(0, y, 0.2); m.tube([[...a, q], [...mid, q], [...b, q]], 8, 'paint', t); for (let j = 1; j < n; j++) { const c = P(-along + j * seg, y - 0.12, 0.13); box(c[0], c[1], c[2], i < 2 ? 0.1 : 0.26, 0.05, i < 2 ? 0.26 : 0.1, 'paint', 0x4a4c4e); } }
    }
    // Руины и отдельные стенки: рваный верх, арматура, следы боя
    for (const b of map.boxes) {
      const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z, t = Math.min(w, d), l = Math.max(w, d); if (!b.solid || own.has(b) || b.shape !== 'box' || t > 0.6 || h < 0.9 || l < 1.5 || b.min.y > 0.1 || h > 8 || !MATERIALS[b.mat] || MATERIALS[b.mat].surface !== 'stone') continue;
      const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2, X = w > d, at = (u) => (X ? [x + u, z] : [x, z + u]), [mat, tint] = paint(b.mat);
      if (map.id === 'city') {
        const n = low ? 3 : 7; for (let i = 0; i < n; i++) { const q = l / n, [px, pz] = at(-l / 2 + q * (i + 0.5)), hh = D.range(0.04, 0.34) * (i === 0 || i === n - 1 ? 0.7 : 1); box(px, b.max.y - 0.03, pz, X ? q * D.range(0.7, 0.98) : t * 0.96, hh, X ? t * 0.96 : q * D.range(0.7, 0.98), mat, tint, low ? {} : { bevel: 0.02 }); if (!low && b.mat === 'concrete' && chance(0.5)) m.tube([[px, b.max.y, pz, 0.011], [px + D.range(-0.05, 0.05), b.max.y + 0.3, pz, 0.011], [px + D.range(-0.25, 0.25), b.max.y + D.range(0.4, 0.62), pz + D.range(-0.2, 0.2), 0.009]], 4, 'rust', 0xd0c0b0); }
        for (let i = 0; i < (low ? 2 : 7); i++) { const [px, pz] = at(D.range(-l / 2, l / 2)), q = D.range(0.07, 0.22), o = (chance(0.5) ? 1 : -1) * D.range(t / 2 + 0.05, t / 2 + 0.7); box(px + (X ? 0 : o), -0.01, pz + (X ? o : 0), q * 1.5, q * 0.6, q, mat, tint, { yaw: D.range(0, 3), roll: D.range(-0.25, 0.25), skip: 'b' }); }
      }
      for (const s of [-1, 1]) if (chance(low ? 0.4 : 0.85)) { const q = Math.min(l * 0.9, h * 0.85, D.range(0.8, 1.7)), [px, pz] = at(D.range(-1, 1) * (l - q) * 0.5), y = b.min.y + D.range(q * 0.5, Math.max(q * 0.5, h - q * 0.5)); stick.wall(px + (X ? 0 : s * (t / 2 + 0.012)), y, pz + (X ? s * (t / 2 + 0.012) : 0), X ? 0 : s, X ? s : 0, q, q, chance(0.6) ? 'holes' : 'crack', 0xf0ece4, D.range(-0.3, 0.3)); }
    }
    if (map.id === 'port') {                                                   // кран: раскосы, кабина, тележка с тросами и крюком
      for (const s of [-1, 1]) { for (let y = 1; y < 10; y += 3) { m.tube([[4 * s, y, -2.5, 0.07], [4 * s, y + 3, 2.5, 0.07]], 6, 'rust', 0xe0b8a0); m.tube([[4 * s, y, 2.5, 0.07], [4 * s, y + 3, -2.5, 0.07]], 6, 'rust', 0xe0b8a0); } for (const q of [-2.5, 2.5]) { box(4 * s, 0, q, 0.95, 0.5, 1.1, 'paint', 0xc09030, B); for (const k of [-0.3, 0.3]) wheel(4 * s, 0.2, q + k, 0.2, 0.2, 'x'); } }
      box(2.2, 9.4, 4.4, 1.5, 1.5, 1.6, 'paint', 0xd8a83c, B); box(2.2, 9.9, 4.4, 1.54, 0.7, 1.64, 'glaze', 0xffffff); box(0, 11.35, -8, 2.2, 0.4, 1.4, 'paint', 0xc09030, B); for (const q of [-0.4, 0.4]) m.tube([[q, 11.4, -8, 0.02], [q * 0.5, 7.4, -8, 0.02]], 4, 'paint', 0x2c2c2e); box(0, 6.95, -8, 0.7, 0.5, 0.35, 'paint', 0xd8a020, B); m.add(new THREE.TorusGeometry(0.2, 0.05, 6, 12, 4.4), ROT(0, 6.72, -8, 0, 0, 2.2), 'paint', 0x3a3c3e);
    }

    // ——— Дальний план: дома, холмы, столбы с проводами. Своя сетка из четырёх частей, без теней
    const inside = Math.max(hx, hz) * 1.05, smoke = []; m = far; leaves = farTop;
    const city = !cold, D2 = new Random(5), TONES = { sand: [0xe6cfa4, 0xd8bf96, 0xeedcba, 0xc9ab86], concrete: [0xaab4ba, 0xc0beb4, 0x8f9ca6, 0xb8a898], asphalt: map.id === 'city' ? [0xb4aca2, 0xa39a92, 0xc2b8a8, 0x9aa0a2] : [0xb0a6a0, 0xc4b4a4, 0x98989c, 0xa88f80] }[ground] || [0xa8a49a, 0xb89c80];
    function building(x, z, w, d, h, t, ruin) {
      const cols = (l) => Math.max(1, Math.round(l / 2.9)), rows = Math.max(1, Math.round(h / 3.3)), v0 = ((D2.next() * 3) | 0) * 0.332;
      for (const [nx, nz, l, o] of [[0, 1, w, d / 2], [0, -1, w, d / 2], [1, 0, d, w / 2], [-1, 0, d, w / 2]]) {
        const u0 = ((D2.next() * 4) | 0) * 0.25, c = cols(l) * 0.25, v1 = v0 + rows * 0.332, P = (a, y) => [x + nx * o + nz * a * l / 2, y, z + nz * o - nx * a * l / 2], tall = (a) => (ruin ? h - Math.abs(Math.sin(a * 5 + x + nx * 3)) * h * 0.3 : h);
        if (!ruin) face([P(-1, 0), P(1, 0), P(1, h), P(-1, h)], [nx, 0, nz], 'facade', t, { to: far, cx: x, cz: z, flag: 0.25, uv: [[u0, v0], [u0 + c, v0], [u0 + c, v1], [u0, v1]] });
        else for (let k = 0; k < 6; k++) { const a = -1 + k / 3, b = a + 1 / 3, H = tall(a), H2 = k % 2 ? H : tall(b), U = (q) => u0 + ((q + 1) / 2) * c; face([P(a, 0), P(b, 0), P(b, H2), P(a, H)], [nx, 0, nz], 'facade', t, { to: far, cx: x, cz: z, flag: 0.25, uv: [[U(a), v0], [U(b), v0], [U(b), v0 + (H2 / h) * rows * 0.332], [U(a), v0 + (H / h) * rows * 0.332]] }); }
      }
      if (ruin) { box(x, 0, z, w - 0.6, h * 0.66, d - 0.6, 'concrete', 0x8a8680, { skip: 'b' }); for (let i = 0; i < 4; i++) m.tube([[x + D2.range(-w, w) * 0.4, h * 0.6, z + D2.range(-d, d) * 0.4, 0.06], [x + D2.range(-w, w) * 0.45, h * D2.range(0.9, 1.1), z + D2.range(-d, d) * 0.45, 0.05]], 3, 'rust', 0xb0a498, { cx: x, cz: z }); return; }
      const top = (X, Y, Z, W, H, L, mat, c) => far.box(X, Y, Z, W, H, L, mat, c, { skip: 'b' });
      top(x, h, z, w + 0.5, 0.35, d + 0.5, 'concrete', t); top(x + w * 0.2, h + 0.35, z - d * 0.15, 2.4, 2.3, 2.2, 'concrete', t); top(x - w * 0.25, h + 0.35, z + d * 0.2, 1.5, 0.9, 1.3, 'paint', 0xb8bcbc);
      if (D2.next() < 0.45) far.cyl(x - w * 0.2, h + 0.9, z - d * 0.25, 0.8, 0.8, 1.5, 'tank', 0xffffff, { seg: 10 });
      if (D2.next() < 0.5) { const X = x + D2.range(-0.3, 0.3) * w, Z = z + D2.range(-0.3, 0.3) * d; far.tube([[X, h, Z, 0.06], [X, h + D2.range(3, 6), Z, 0.03]], 4, 'paint', 0x6a6c70); }
      if (!low && h > 7) { const q = Math.sign(-x) || 1, r0 = Math.sign(-z) || 1, face2 = Math.abs(x) > Math.abs(z); for (let f = 1; f < rows; f++) for (let k = 0; k < cols(face2 ? d : w); k += 2) { const l = face2 ? d : w, u = ((k + 0.5) / cols(l) - 0.5) * l, Y = (f * h) / rows + 0.35, bx = face2 ? x + q * (w / 2 + 0.45) : x + u, bz = face2 ? z + u : z + r0 * (d / 2 + 0.45); far.box(bx, Y, bz, face2 ? 0.9 : 1.9, 0.9, face2 ? 1.9 : 0.9, 'concrete', t, {}); } } // балконы
    }
    for (const b of map.props.find((p) => p.kind === 'border')?.boxes || []) if (!b.solid) {
      const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2, w = b.max.x - b.min.x, d = b.max.z - b.min.z, h = b.max.y + 3, t = TONES[(D2.next() * TONES.length) | 0];
      if (city) {
        const ruin = map.id === 'city' && D2.next() < 0.4; building(x, z, w, d, h, t, ruin); if (!ruin && D2.next() < 0.5) building(x + w * 0.7, z + d * 0.3, w * 0.6, d * 0.8, h * D2.range(0.5, 0.8), t);
      } else for (let i = 0; i < (low ? 2 : 4); i++) PROPS.tree([x + r.range(-5, 5), z + r.range(-5, 5), ground === 'snow' || r.next() < 0.7 ? 'pine' : 'leaf'], farTree(x, z));
    }
    // Кольцо холмов: дюны, лесистые склоны или снежные горы
    { const N = low ? 56 : 96, K = low ? 4 : 7, R0 = inside * 1.9, R1 = inside * 4.1, tall = { sand: 26, grass: 34, snow: 52, asphalt: 24, concrete: 16 }[ground] || 20, mat = { sand: 'sand', grass: 'grass', snow: 'rock', asphalt: 'gravel', concrete: 'rock' }[ground], t = { sand: 0xf0e0c0, grass: 0x9cb088, snow: 0xdce4ee, asphalt: 0xb8b0a8, concrete: 0xa8b0b4 }[ground];
      const high = (a, k) => { const q = Math.sin(a * 3 + 1) * 0.3 + Math.sin(a * 7 + 2.2) * 0.2 + Math.sin(a * 17 + k * 2) * 0.11 + Math.sin(a * 31 + k * 5) * 0.06; return -1 + Math.sin(Math.min(1, k * 1.15) * 1.62) * tall * (0.62 + q); }, pt = (i, k) => { const a = (i / N) * 6.28318, e = R0 + (R1 - R0) * k; return [Math.cos(a) * e, high(a, k), Math.sin(a) * e]; };
      for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const A = pt(i, j / K), B2 = pt(i + 1, j / K), C = pt(i + 1, (j + 1) / K), E = pt(i, (j + 1) / K), e = sub3(C, A), f = sub3(E, B2); let n = norm3([e[2] * f[1] - e[1] * f[2], e[0] * f[2] - e[2] * f[0], e[1] * f[0] - e[0] * f[1]]); const ok = n[1] > 0; if (!ok) n = n.map((v) => -v); const p = ok ? [B2, A, E, C] : [A, B2, C, E];
        const g = sub3(p[1], p[0]), q = sub3(p[2], p[0]), up = g[2] * q[0] - g[0] * q[2] > 0 ? p : [p[1], p[0], p[3], p[2]]; face(up, n, mat, t, { to: far, tile: 15 }); }
      if (ground === 'grass' || ground === 'snow') for (let i = 0; i < (low ? 70 : 240); i++) { const a = D2.range(0, 6.283), k = D2.range(0.12, 0.6), e = R0 + (R1 - R0) * k, x = Math.cos(a) * e, z = Math.sin(a) * e, y = high(a, k) - 0.5, H = D2.range(7, 12), W = H * 0.3, dx = -Math.sin(a), dz = Math.cos(a), t2 = 0xa8b8a0; // дальний лес: ёлка — лапа, поставленная вверх
          leaves.quad(x, z, [[x - dx * W, y, z - dz * W], [x - dx * W * 0.9, y + H, z - dz * W * 0.9], [x + dx * W * 0.9, y + H, z + dz * W * 0.9], [x + dx * W, y, z + dz * W]], [[-Math.cos(a) * 0.5, 0.8, -Math.sin(a) * 0.5]], 'pine', t2, [0, 0.3, 0.3, 0]); } }
    // Столбы с проводами вдоль двух сторон
    if (ground !== 'concrete') for (const s of [-1, 1]) { const X = s * (hx + 6.5), pole = []; for (let i = 0; i < 6; i++) { const z = -hz * 1.25 + i * hz * 0.5; pole.push(z); far.cyl(X, 0, z, 0.15, 0.11, 10.4, 'wood', 0xb8a890, { seg: 7 }); far.box(X, 9.5, z, 2.1, 0.13, 0.13, 'wood', 0xb8a890); for (const q of [-0.9, 0, 0.9]) far.cyl(X + q, 9.63, z, 0.05, 0.05, 0.16, 'paint', 0xd8dcd8, { seg: 5 }); }
      for (let i = 0; i < 5; i++) for (const q of low ? [0] : [-0.9, 0, 0.9]) far.tube([0, 0.25, 0.5, 0.75, 1].map((k) => [X + q, 9.8 - Math.sin(k * Math.PI) * 0.9, pole[i] + (pole[i + 1] - pole[i]) * k, 0.022]), 3, 'paint', 0x2c2d30); }
    // Свои приметы у каждой карты
    const mark = { quarter() { const X = -inside * 1.5, Z = -inside * 1.25, c = 0xf0e0c4; far.box(X, 0, Z, 12, 11, 12, 'plaster', c); far.add(new THREE.SphereGeometry(5.2, low ? 12 : 20, low ? 8 : 12), ROT(X, 11.5, Z), 'tank', 0xa8d0cc); for (const q of [-9, 9]) { far.cyl(X + q, 0, Z, 1.5, 1.2, 24, 'plaster', c, { seg: 12 }); far.cyl(X + q, 24, Z, 1.9, 1.9, 0.6, 'sandstone', c, { seg: 12 }); far.cyl(X + q, 24.6, Z, 1.1, 1, 3, 'plaster', c, { seg: 10 }); far.cyl(X + q, 27.6, Z, 1.3, 0.02, 2.6, 'tank', 0xa8d0cc, { seg: 12 }); } smoke.push([inside * 1.5, 6, -inside * 1.7, 5, 0]); },
      port() { for (const s of [-1, 1]) { const X = s * (hx + 14), Z = s * -12, c = 0xc07a4c; for (const a of [-3, 3]) for (const q of [-5, 5]) { far.box(X + a, 0, Z + q, 0.8, 22, 0.8, 'paint', c); } for (const q of [-5, 5]) for (let y = 2; y < 20; y += 6) { far.tube([[X - 3, y, Z + q, 0.16], [X + 3, y + 6, Z + q, 0.16]], 4, 'paint', c); far.tube([[X + 3, y, Z + q, 0.16], [X - 3, y + 6, Z + q, 0.16]], 4, 'paint', c); } for (const q of [-1, 1]) { far.box(X - s * 8, 22, Z + q, 40, 0.35, 0.35, 'paint', c); far.box(X - s * 8, 24, Z + q, 40, 0.25, 0.25, 'paint', c); for (let i = 0; i < 14; i++) far.tube([[X - s * 8 - 20 + i * 2.85, 22.2, Z + q, 0.08], [X - s * 8 - 18.6 + i * 2.85, 24.1, Z + q, 0.08], [X - s * 8 - 17.15 + i * 2.85, 22.2, Z + q, 0.08]], 3, 'paint', c); } far.box(X, 24, Z, 2.2, 8, 2, 'paint', c); far.tube([[X, 32, Z, 0.07], [X - s * 26, 24.2, Z, 0.07]], 4, 'paint', 0x3a3c3e); far.tube([[X, 32, Z, 0.07], [X + s * 11, 24.2, Z, 0.07]], 4, 'paint', 0x3a3c3e); far.box(X - s * 8, 19.6, Z, 2.6, 2.2, 2.4, 'paint', 0xe0e0dc); far.box(X - s * 8, 20.4, Z, 2.64, 0.9, 2.44, 'glaze', 0xffffff); }
        const Z = -inside * 1.75, c = 0x50606c; far.plate([[-34, 5], [-38, 11], [34, 11], [34, 2], [-30, 2]], 11, 0, 0, 0, 0, 'paint', c, { matrix: ROT(6, 0, Z, Math.PI / 2) }); far.box(28, 11, Z, 9, 11, 9, 'facade', 0xe8e8e4, { flag: 0.25 }); far.cyl(29, 22, Z, 1.6, 1.4, 5, 'paint', 0xb04838, { seg: 12 }); for (let i = 0; i < 9; i++) for (let k = 0; k < 1 + ((D2.next() * 3) | 0); k++) far.box(-26 + i * 5.6, 11 + k * 2.6, Z, 5.3, 2.5, 8, 'metal', [0xa85244, 0x5b83a8, 0x74876a, 0xc0a060][(D2.next() * 4) | 0]); },
      terminal() { for (const [X, Z, H] of [[-inside * 1.45, inside * 0.9, 30], [-inside * 1.6, inside * 0.62, 22], [inside * 1.4, -inside * 1.1, 26]]) { far.cyl(X, 0, Z, 1.9, 1.7, H, 'tank', 0xe8e4dc, { seg: 14 }); for (let y = 5; y < H; y += 5) far.cyl(X, y, Z, 2.7, 2.7, 0.25, 'paint', 0x8a8478, { seg: 12 }); far.tube([[X + 2.4, 0, Z, 0.22], [X + 2.4, H - 1, Z, 0.22], [X, H + 1, Z, 0.22]], 6, 'paint', 0xa8a090); } const X = inside * 1.35, Z = inside * 1.15; for (const a of [0, 2.09, 4.19]) far.tube([[X + Math.cos(a) * 4, 0, Z + Math.sin(a) * 4, 0.16], [X + Math.cos(a) * 0.5, 31, Z + Math.sin(a) * 0.5, 0.12]], 4, 'paint', 0xa85a44); far.cyl(X, 0, Z, 0.45, 0.35, 33, 'paint', 0x8a8886, { seg: 8 }); far.add(new THREE.IcosahedronGeometry(1, 1), ROT(X + 0.4, 34.6, Z, 0, 0, 0.3, [0.9, 2.2, 0.9]), 'paint', 0xffa040, { glow: 1 }); for (let i = 0; i < 5; i++) { const a = -0.5 + i * 0.35, e = inside * 1.75; far.cyl(Math.cos(a) * e, 0, Math.sin(a) * e, 8, 8, 12, 'tank', 0xf0ece4, { seg: low ? 14 : 24 }); } smoke.push([X + 0.5, 38, Z, 2.6, 1], [-inside * 1.6, 23, inside * 0.62, 2.2, 0]); },
      city() { smoke.push([-inside * 1.3, 9, -inside * 1.1, 5, 1], [inside * 1.45, 12, inside * 0.5, 4.5, 1]); const X = inside * 1.4, Z = -inside * 1.35; for (const a of [-1.6, 1.6]) for (const b of [-1.6, 1.6]) far.tube([[X + a * 2, 0, Z + b * 2, 0.25], [X + a * 0.7, 26, Z + b * 0.7, 0.16], [X, 42, Z, 0.08]], 4, 'paint', 0xa86050); for (let y = 4; y < 27; y += 4.4) { const k = 3.2 - (y / 26) * 2.1; far.box(X, y, Z, k * 2, 0.14, k * 2, 'paint', 0xa86050); } },
      village() { const X = inside * 1.35, Z = -inside * 1.3; for (const a of [-2, 2]) for (const b of [-2, 2]) far.tube([[X + a * 1.3, 0, Z + b * 1.3, 0.2], [X + a, 15, Z + b, 0.18]], 5, 'wood', 0xb8a488); far.cyl(X, 15, Z, 3.2, 3.2, 5, 'planks', 0xc8b494, { seg: 16 }); far.cyl(X, 20, Z, 3.6, 0.1, 2.4, 'rust', 0xffffff, { seg: 16 }); },
      base() { const X = -inside * 1.5, Z = -inside * 0.9; far.cyl(X, 0, Z, 4, 3.6, 13, 'concrete', 0xffffff, { seg: 14 }); far.add(new THREE.IcosahedronGeometry(6.4, low ? 2 : 3), ROT(X, 18, Z), 'tank', 0xffffff); for (const q of [0.55, 0.95]) { const x = inside * 1.55, z = -inside * q; for (const a of [-1.4, 1.4]) far.tube([[x + a, 0, z, 0.2], [x + a * 0.3, 27, z, 0.12]], 4, 'paint', 0xb85040); for (let y = 2; y < 26; y += 3) far.tube([[x - 1.4 + y * 0.036, y, z, 0.07], [x + 1.4 - (y + 3) * 0.036, y + 3, z, 0.07]], 3, 'paint', 0xd8d8d4); } smoke.push([inside * 1.2, 9, inside * 1.35, 3.4, 0]); } }[map.id];
    mark?.(); m = near; leaves = treeTop;
    function farTree(x, z) { const H = r.range(8, 12), b = [{ max: { y: H * 0.55 } }]; for (let i = 0; i < 4; i++) { const X = x + r.range(-1, 1), Z = z + r.range(-1, 1), Y = H * 0.55 + r.range(0, 2); b.push({ min: { x: X - 1.6, y: Y, z: Z - 1.6 }, max: { x: X + 1.6, y: Y + 2.6, z: Z + 1.6 } }); } return b; }

    // ——— Земля: основа, тропы и грязь у стен — маска, а не отдельные плитки
    const MS = low ? 256 : 512, span = Math.max(hx, hz) * 2 + 8, mask = new Uint8Array(MS * MS * 4), toM = (v) => ((v + span / 2) / span) * MS, step = span / MS, edgeOf = (b, x, z) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
    const stamp = (b, reach, ch, k) => { for (let j = Math.max(0, Math.floor(toM(b.min.z - reach))); j <= Math.min(MS - 1, toM(b.max.z + reach)); j++) for (let i = Math.max(0, Math.floor(toM(b.min.x - reach))); i <= Math.min(MS - 1, toM(b.max.x + reach)); i++) { const v = (1 - edgeOf(b, (i + 0.5) * step - span / 2, (j + 0.5) * step - span / 2) / reach) * 255 * k, q = (j * MS + i) * 4 + ch; if (v > mask[q]) mask[q] = v; } };
    for (const b of overlays) stamp(b, 1.1, 0, 1);
    for (const b of map.boxes) if (b.solid && b.min.y < 0.2 && b.max.y > 0.3 && b.max.x - b.min.x < span * 0.8 && b.max.z - b.min.z < span * 0.8) { stamp(b, ground === 'grass' ? 0.9 : 1.5, 1, 1); stamp(b, 0.25, 2, 0.02); }
    // Контактная тень: мягкая полоса у всего, что стоит на земле, и под машинами. Колеи — четвёртый канал
    const taken = new Uint8Array(MS * MS); for (let i = 0; i < taken.length; i++) taken[i] = mask[i * 4 + 2] ? 1 : 0;
    for (const b of map.boxes) if (b.solid && b.min.y < 0.95 && b.max.y > 0.2 && b.max.x - b.min.x < span * 0.8 && b.max.z - b.min.z < span * 0.8) { const h = b.max.y - b.min.y; stamp(b, clamp(0.25 + h * 0.22, 0.35, 0.9), 2, b.min.y > 0.1 ? 0.8 : 0.95); }
    const rut = (x0, z0, x1, z1, bend, k) => { const L = Math.hypot(x1 - x0, z1 - z0), nx = (z1 - z0) / L, nz = -(x1 - x0) / L, n = Math.ceil((L / step) * 1.6); for (const q of [-0.82, 0.82]) for (let i = 0; i <= n; i++) { const t = i / n, w = Math.sin(t * Math.PI) * bend + q, X = x0 + (x1 - x0) * t + nx * w, Z = z0 + (z1 - z0) * t + nz * w, f = k * Math.min(1, t * 6, (1 - t) * 6) * D.range(0.75, 1); const gx = toM(X) - 0.5, gz = toM(Z) - 0.5, ix = Math.floor(gx), iz = Math.floor(gz); for (let c = 0; c < 4; c++) { const px = ix + (c & 1), pz = iz + (c >> 1); if (px < 0 || pz < 0 || px >= MS || pz >= MS) continue; const v = (c & 1 ? gx - ix : 1 - gx + ix) * (c >> 1 ? gz - iz : 1 - gz + iz) * 255 * f, j = (pz * MS + px) * 4 + 3; if (v > mask[j]) mask[j] = v; } } };
    for (const p of map.props) if (p.kind === 'car' || p.kind === 'truck') { const [x, z, dir] = p.args, s = (dir === 'x' ? x : z) > 0 ? 1 : -1, L = p.kind === 'car' ? 16 : 24; if (dir === 'x') rut(x, z, clamp(x + s * L, -hx, hx), z + D.range(-3, 3), D.range(-2, 2), 1); else rut(x, z, x + D.range(-3, 3), clamp(z + s * L, -hz, hz), D.range(-2, 2), 1); }
    for (let i = 0; i < 5; i++) { const a = D.range(-0.6, 0.6), x = D.range(-hx * 0.7, hx * 0.7); rut(x, -hz * 0.95, x + a * 24, hz * 0.95, D.range(-9, 9), D.range(0.5, 0.9)); }
    // Масляные пятна и копоть — туда же: края мягкие
    if (ground !== 'grass') for (let i = 0; i < 70; i++) { const wreck = map.props[i], burnt = wreck?.kind === 'car' && (wreck.args[3] || 'rust') === 'rust', x = burnt ? wreck.args[0] : D.range(-hx, hx), z = burnt ? wreck.args[1] : D.range(-hz, hz), q = burnt ? 2.6 : D.range(0.4, 1.1); if (ground === 'sand' || ground === 'snow' ? burnt : true) stamp({ min: { x: x - 0.1, z: z - 0.1 }, max: { x: x + 0.1, z: z + 0.1 } }, q, 3, burnt ? 1 : D.range(0.7, 1)); }
    const maskTex = new THREE.DataTexture(mask, MS, MS); maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter; maskTex.needsUpdate = true;
    const soil = { sand: 'dirt', concrete: 'asphalt', grass: 'dirt', snow: 'dirt', asphalt: 'gravel' }[ground], G = 190;
    const floor = new Mesher(); floor.layers = m.layers; floor.box(0, -1, 0, G * 2, 1, G * 2, ground, 0xffffff, { flag: 1, skip: 'b' });
    const soilLayer = m.layer(soil); far.layers.forEach(() => {});

    // ——— Трава, сухие кустики, камешки
    const free = (x, z, pad) => { const i = ((toM(z) | 0) * MS + (toM(x) | 0)) * 4; return !taken[i >> 2] && !(pad && (mask[i] > 110 || mask[i + 3] > 90)); };
    const tufts = { grass: low ? 3000 : quality === 'medium' ? 6500 : 10500, sand: low ? 130 : 420, snow: low ? 120 : 360, concrete: low ? 60 : 160, asphalt: low ? 100 : 330 }[ground] || 0;
    const roofs = map.boxes.filter((b) => b.min.y > 1.8 && b.max.x - b.min.x > 1.5 && b.max.z - b.min.z > 1.5), roofed = (x, z) => roofs.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z), byWall = (x, z) => mask[((toM(z) | 0) * MS + (toM(x) | 0)) * 4 + 1];
    const clump = (x, z, k, tall, kind, t, n = 2) => { const a0 = D.range(0, 3.1); for (let q = 0; q < n; q++) { const a = a0 + (q * 3.1416) / n, dx = Math.cos(a) * k, dz = Math.sin(a) * k, ox = D.range(-0.12, 0.12) * k, oz = D.range(-0.12, 0.12) * k; grass.quad(x, z, [[x - dx + ox, -0.02, z - dz + oz], [x + dx + ox, -0.02, z + dz + oz], [x + dx * 1.05 + ox * 2, tall, z + dz * 1.05 + oz * 2], [x - dx * 1.05 + ox * 2, tall, z - dz * 1.05 + oz * 2]], [[dz * 0.3, 1, -dx * 0.3]], kind, t, [0, 0, 0.5, 0.5]); } };
    for (let i = 0; i < tufts; i++) {
      const x = r.range(-hx, hx), z = r.range(-hz, hz); if (!free(x, z, true) || (ground !== 'grass' && byWall(x, z) < 40 && r.next() < 0.6) || roofed(x, z)) continue;
      const k = ground === 'grass' ? r.range(0.22, 0.46) : r.range(0.18, 0.36), tall = k * r.range(0.75, 1.2), q = r.next(), kind = ground === 'grass' ? (q < 0.7 ? 'grass' : q < 0.84 ? 'dry' : q < 0.93 ? 'flower' : 'fern') : q < 0.7 ? 'dry' : 'grass';
      clump(x, z, k, kind === 'fern' ? tall * 0.7 : tall, kind, ground === 'grass' ? [0xd8e0c4, 0xe8e6cc, 0xc4d2b0, 0xece4c4][(r.next() * 4) | 0] : ground === 'snow' ? 0xe0d4bc : 0xe8dcc0);
    }
    // Кусты — только вплотную к стене карты: там за ними никто не пройдёт
    if (ground !== 'concrete') for (let i = 0; i < (low ? 40 : ground === 'grass' ? 190 : 80); i++) { const e = (D.next() * 4) | 0, o = D.range(0.15, 0.55), along = e < 2 ? hx : hz, u = D.range(-along, along), s = e & 1 ? 1 : -1, x = e < 2 ? u : s * (hx - o), z = e < 2 ? s * (hz - o) : u, k = D.range(0.35, 0.7); clump(x, z, k, k * D.range(0.9, 1.25), ground === 'grass' ? oneOf(['fern', 'fern', 'flower', 'grass']) : ground === 'snow' ? 'dry' : oneOf(['dry', 'fern', 'dry']), ground === 'sand' ? 0xe8dcb8 : 0xd4dcc0, 3); }
    const stones = low ? 180 : 620, pebble = new THREE.IcosahedronGeometry(0.5, 0), stoneMat = ground === 'grass' || ground === 'snow' ? 'rock' : edge === 'sandstone' ? 'sandstone' : 'concrete';
    for (let i = 0; i < stones; i++) { const x = r.range(-hx, hx), z = r.range(-hz, hz); if (!free(x, z)) continue; const close = byWall(x, z) > 60, s = r.range(0.035, close ? 0.17 : 0.09); m.add(pebble, ROT(x, s * 0.15, z, r.range(0, 6), r.range(0, 6), 0, [s, s * r.range(0.5, 0.8), s * r.range(0.7, 1.2)]), stoneMat, [0xe0dcd4, 0xc8c2b8, 0xf0e8dc][i % 3]); }
    // Плоские наклейки: листья, бумага, пятна, трещины, люки, разметка
    const flat = { sand: ['twigs', 'card', 'paper2', 'twigs', 'dryleaf'], concrete: ['paper', 'crack', 'card', 'crack'], grass: ['dryleaf', 'dryleaf', 'twigs', 'dryleaf', 'twigs'], snow: ['twigs', 'twigs', 'card'], asphalt: ['crack', 'paper', 'dryleaf', 'card', 'paper2', 'crack'] }[ground] || [];
    for (let i = 0, lift = 0; i < (low ? 70 : ground === 'grass' ? 420 : 300); i++) {
      const x = D.range(-hx, hx), z = D.range(-hz, hz); if (!free(x, z) || (byWall(x, z) < 50 && chance(0.45))) continue;
      const k = oneOf(flat), kind = k === 'dryleaf' ? 'fallen' : k, big = kind === 'crack' ? D.range(1.1, 2.6) : kind === 'fallen' ? D.range(0.7, 1.4) : kind === 'twigs' ? D.range(0.4, 0.8) : D.range(0.22, 0.42); lift = (lift + 1) % 9;
      (kind === 'crack' ? stick : grass).floor(x, 0.008 + lift * 0.0012, z, big, big, D.range(0, 6.28), kind, kind === 'crack' ? 0xb0aca4 : 0xe4ded0);
    }
    const line = (x, z, w, d, t) => { if (free(x, z)) stick.floor(x, 0.0065, z, w, d, 0, 'stripe', t); };
    if (map.id === 'city') { for (let z = -hz + 3; z < hz - 2; z += 4.2) line(0, z, 0.17, 2.2, 0xe8e6dc); for (const Z of [-11.5, 11.5]) for (let i = -4; i <= 4; i++) line(i * 0.95, Z, 0.5, 2.6, 0xe0ded4); for (const q of [-4.6, 4.6]) for (let z = -hz + 2; z < hz; z += 6) line(q, z, 0.13, 5.7, 0xd8d4c8); }
    if (map.id === 'port') for (const q of [-3.1, 3.1]) for (let z = -hz + 3; z < hz - 1; z += 5) line(q, z, 0.2, 4.8, 0xd8a83c);
    if (map.id === 'terminal') { for (const q of [-5.5, 5.5]) for (let z = -hz + 3; z < hz - 1; z += 5) line(q, z, 0.15, 4.8, 0xd8b04c); for (let i = 0; i < 6; i++) line(-9 + i * 3, -36, 0.14, 4.6, 0xe0ded4); }
    if (ground === 'asphalt' || ground === 'concrete') for (const [x, z] of [[1.8, -13], [-2.2, 17], [13, 1.5], [-12, -19], [18, 27]]) if (free(x, z)) stick.floor(x, 0.0195, z, 0.86, 0.86, D.range(0, 3), 'manhole', 0xd0cec6);
    // Объёмный мусор по щиколотку: кирпичи, доски, банки, бутылки, покрышки, поддоны
    const JUNK = {
      brick(x, z, a) { for (let i = 0; i < 3; i++) box(x + D.range(-0.25, 0.25), -0.005, z + D.range(-0.25, 0.25), 0.24, 0.065, 0.115, 'brick', oneOf([0xe8d8d0, 0xd0b8b0]), { yaw: a + i, tile: 1.1, skip: 'b' }); },
      plank(x, z, a) { for (let i = 0; i < 2; i++) box(x, 0.002 + i * 0.03, z, D.range(0.8, 1.7), 0.03, 0.13, 'planks', 0xe0d4bc, { yaw: a + i * 0.7, skip: 'b' }); },
      can(x, z) { for (let i = 0; i < 2; i++) m.cyl(x + i * 0.17, 0.033, z + D.range(-0.1, 0.1), 0.032, 0.032, 0.12, 'paint', oneOf([0xa8b0b4, 0xa84a3c, 0x4c7a90]), { axis: i ? 'x' : 'z', seg: 7 }); },
      bottle(x, z) { m.tube([[x, 0.035, z, 0.002], [x + 0.002, 0.035, z, 0.034], [x + 0.17, 0.035, z, 0.034], [x + 0.21, 0.035, z, 0.013], [x + 0.28, 0.035, z, 0.013]], 7, 'glaze', 0xa8d0a0); },
      tyre(x, z) { lathe(x, 0.1, z, 'y', 1, [[-0.1, 0.2], [-0.1, 0.27], [-0.06, 0.325], [0.06, 0.325], [0.1, 0.27], [0.1, 0.2], [0.05, 0.19], [-0.05, 0.19]], 14, 'asphalt', 0x4c4c4e); },
      pallet(x, z, a) { const C = Math.cos(a), S = Math.sin(a); for (const q of [-0.5, 0, 0.5]) box(x + S * q, 0, z + C * q, 1.15, 0.08, 0.1, 'wood', 0xf0e4cc, { yaw: a, skip: 'b' }); for (let i = 0; i < 6; i++) box(x + C * (-0.5 + i * 0.2), 0.08, z - S * (-0.5 + i * 0.2), 0.13, 0.025, 1.12, 'planks', 0xe8dcc4, { yaw: a }); },
      coil(x, z) { for (let i = 0; i < 3; i++) m.add(new THREE.TorusGeometry(0.24 - i * 0.025, 0.028, 5, 14), ROT(x, 0.03 + i * 0.045, z, i, Math.PI / 2), 'sandbag', 0xd8c49c); },
    }, sets = { sand: ['brick', 'plank', 'can', 'bottle', 'tyre', 'coil'], concrete: ['pallet', 'coil', 'can', 'tyre', 'plank', 'pallet'], grass: ['plank', 'bottle', 'can', 'brick'], snow: ['plank', 'pallet', 'can', 'coil', 'tyre'], asphalt: map.id === 'city' ? ['brick', 'brick', 'plank', 'can', 'bottle', 'tyre'] : ['pallet', 'tyre', 'can', 'coil', 'plank'] }[ground] || ['plank'];
    for (let i = 0, put = 0; i < 900 && put < (low ? 26 : 110); i++) { const x = D.range(-hx + 1, hx - 1), z = D.range(-hz + 1, hz - 1); if (!free(x, z) || (byWall(x, z) < 70 && chance(0.85)) || roofed(x, z)) continue; put++; JUNK[oneOf(sets)](x, z, D.range(0, 3.1)); }

    for (const b of map.boxes) if (b.mat === 'glass' && b.shape === 'box') glass.box((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2, b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, [0.08, 0.2], 0x9ab8c0);
    // Дальний план собран отдельно: номера поверхностей переводим в общий список
    const shift = far.layers.map((n) => m.layer(n)); for (const c of far.cells.values()) for (let i = 0; i < c.k.length; i += 4) c.k[i] = shift[c.k[i]];
    // Лучи из окон: косые столбы света от проёма до пола; окно в тени луча не даёт
    const rays = { p: [], a: [] }, sun = new THREE.Vector3(...th.sunDir).normalize(); if (!low && shafts.length && th.clouds < 0.72) { const W = new World(map.boxes); for (const [a, b, c, d, nx, nz, y, x, z, w, l] of shafts) {
      const facing = nx * sun.x + nz * sun.z; if (facing < 0.2 || W.raycast({ x: (a[0] + b[0]) / 2 + nx * 0.4, y: a[1] + 0.6, z: (a[2] + b[2]) / 2 + nz * 0.4 }, sun, 60)) continue;
      const fall = (p) => { let k = (p[1] - y - 0.03) / sun.y; for (const [q, v, e, h] of [[p[0], sun.x, x, w], [p[2], sun.z, z, l]]) if (Math.abs(v) > 0.01) k = Math.min(k, (q - (e - Math.sign(v) * (h / 2 - 0.32))) / v); return [p[0] - sun.x * k, p[1] - sun.y * k, p[2] - sun.z * k]; }, Q = [a, b, c, d], E = Q.map(fall);
      const mid = (A, B, k) => [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k], sheet = (A, B, G, H) => { for (const [p, k, e] of [[A, 1, 0], [B, 1, 1], [H, 0, 1], [A, 1, 0], [H, 0, 1], [G, 0, 0]]) { rays.p.push(...p); rays.a.push(k, e); } };      // листы света поперёк и вдоль проёма, края размыты
      for (let i = 0; i < 5; i++) { const k = (i + 0.5) / 5; sheet(mid(Q[0], Q[1], k), mid(Q[3], Q[2], k), mid(E[0], E[1], k), mid(E[3], E[2], k)); sheet(mid(Q[0], Q[3], k), mid(Q[1], Q[2], k), mid(E[0], E[3], k), mid(E[1], E[2], k)); }
    } }
    const beam = []; if (rays.a.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rays.p), 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(rays.a), 2)); g.computeBoundingSphere(); beam.push(g); }
    return { beam, smoke, farLeaves: farTop.m.build(), world: [...m.build(), ...floor.build()], far: far.build(), leaves: leaves.m.build(), grass: grass.m.build(), stick: stick.m.build(), glass: glass.build(), layers: m.layers, soilLayer, mask: maskTex, span };
  }

  // ——— Материалы карты
  const WORLD = {
    open: 'open', spec: '( 1.0 - 0.5 * gWet )',
    vertexPars: 'attribute vec4 tint; attribute vec4 kind; varying vec2 vU; varying vec3 vTint; varying vec3 vK;',
    vertex: 'vU = uv; vTint = tint.rgb * tint.rgb; vK = vec3( kind.x, kind.y / 255.0, kind.z / 255.0 );',
    pars: `
precision highp sampler2DArray; uniform sampler2DArray uCol, uNor; uniform sampler2D uMask; uniform float uSpan, uSoilLayer; varying vec2 vU; varying vec3 vTint; varying vec3 vK; vec4 gNor; float gWet, gLit;
uniform float uPool, uLamp;
mat3 frameOf( vec3 eye, vec3 n, vec2 st ) { vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 s0 = dFdx( st ), s1 = dFdy( st ); vec3 a = cross( q1, n ), b = cross( n, q0 ); vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ); float k = d == 0.0 ? 0.0 : inversesqrt( d ); return mat3( T * k, B * k, n ); }`,
    color: `
  float layer = floor( vK.x + 0.5 ); vec3 gN = inverseTransformDirection( normalize( vNormal ), viewMatrix );
  vec4 spots = texture2D( uNoise, vW.xz * 0.023 + vW.y * 0.011 );
  vec2 dx = dFdx( vU ), dy = dFdy( vU ); vec4 tex = texture( uCol, vec3( vU, layer ) ); gNor = texture( uNor, vec3( vU, layer ) );
  float open = skyAt( vW + gN * 0.6 ), away = length( vW - uEye ), close = 1.0 - smoothstep( 3.0, 17.0, away ); gWet = 0.0; gLit = 0.0;
  if ( vK.y > 0.5 ) {                                                         // земля: вторая выборка прячет повторы, маска — тропы и грязь
    mat2 turn = mat2( 0.31, 0.22, -0.22, 0.31 ); float mixK = smoothstep( 0.38, 0.62, spots.r ) * 0.75;
    if ( FULL && mixK > 0.02 ) { vec2 st = turn * vU + 0.37; tex = mix( tex, textureGrad( uCol, vec3( st, layer ), turn * dx, turn * dy ), mixK ); gNor = mix( gNor, textureGrad( uNor, vec3( st, layer ), turn * dx, turn * dy ), mixK ); }
    vec2 at = vW.xz / uSpan + 0.5; vec4 mk = texture2D( uMask, at ); float nz = texture2D( uNoise, vW.xz * 0.11 ).g;
    float soil = smoothstep( 0.42, 0.62, mk.r + ( nz - 0.5 ) * 0.7 ), near = smoothstep( 0.45, 0.95, mk.g * 0.8 + ( nz - 0.5 ) * 0.9 ) * 0.7;
    soil = max( soil, near ); soil = max( soil, smoothstep( 0.66, 0.8, spots.r ) * 0.55 );
    if ( soil > 0.01 ) { vec2 su = vW.xz * 0.27; tex = mix( tex, textureGrad( uCol, vec3( su, uSoilLayer ), dFdx( su ), dFdy( su ) ), soil ); gNor = mix( gNor, textureGrad( uNor, vec3( su, uSoilLayer ), dFdx( su ), dFdy( su ) ), soil ); }
    float wide = texture2D( uNoise, vW.xz * 0.0071 + 0.17 ).r, wetK = max( uWet, uPool );                      // крупные пятна: вдали земля не складывается в узор
    tex.rgb *= mix( vec3( 0.86, 0.9, 0.94 ), vec3( 1.13, 1.08, 1.02 ), wide );
    if ( close > 0.0 ) {                                                       // песчинки и камешки видны только под ногами
      vec2 gp = vW.xz * 0.9; float g0 = texture2D( uNoise, gp ).b; tex.rgb *= 1.0 + ( g0 - 0.5 ) * 0.42 * close;
      if ( FULL ) { vec2 ge = vec2( 0.004, 0.0 ); gNor.xy += vec2( g0 - texture2D( uNoise, gp + ge.xy ).b, g0 - texture2D( uNoise, gp + ge.yx ).b ) * 0.5 * close; }
    }
    float rut = mk.a * smoothstep( 0.25, 0.6, mk.a + ( nz - 0.5 ) * 0.5 ); tex.rgb *= 1.0 - rut * 0.34; gNor.xy = mix( gNor.xy, vec2( 0.5 ), rut * 0.5 );
    tex.rgb *= 1.0 - mk.b * mk.b * 0.55;
    if ( wetK > 0.0 ) gWet = wetK * smoothstep( uWet > 0.5 ? 0.52 : 0.66, uWet > 0.5 ? 0.60 : 0.72, texture2D( uNoise, vW.xz * 0.037 + 0.3 ).r - tex.a * 0.10 + rut * 0.06 ) * smoothstep( 0.3, 0.7, open ) * ( uWet < 0.5 && uPool < 0.85 ? soil : 1.0 );      // на лугу лужи стоят только на дорогах
  } else {
    if ( close > 0.0 ) tex.rgb *= 1.0 + ( texture2D( uNoise, vU * 3.1 ).b - 0.5 ) * 0.3 * close;
    if ( vK.y > 0.2 ) gLit = ( 1.0 - smoothstep( 0.04, 0.14, tex.a ) ) * uLamp;                               // окна дальних домов, где горит свет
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
    if ( gWet > 0.3 && uWet > 0.5 ) { vec2 c = vW.xz * 2.6, id = floor( c ), f = fract( c ) - 0.5; float h = fract( sin( dot( id, vec2( 12.99, 78.23 ) ) ) * 43758.5 ), life = fract( uTime * 1.3 + h ), d = length( f ); t.xy += normalize( f + 0.0001 ) * sin( ( d - life * 0.5 ) * 42.0 ) * smoothstep( 0.12, 0.0, abs( d - life * 0.5 ) ) * ( 1.0 - life ) * 0.25; }
    t.z = sqrt( max( 0.0, 1.0 - dot( t.xy, t.xy ) ) ); normal = normalize( frameOf( - vViewPosition, normal, vU ) * t ); }`,
    glow: 'totalEmissiveRadiance += vTint * vK.z * 9.0 + vec3( 2.6, 1.5, 0.6 ) * gLit;',
  };
  /* «Низкая»: одна-две выборки вместо восьми, без рельефа и отражений. Рисунок тот же, щели и швы уже затемнены в самой картинке. */
  const SIMPLE = {
    vertexPars: WORLD.vertexPars, vertex: WORLD.vertex, open: 'open', glow: 'totalEmissiveRadiance += vTint * vK.z * 5.0 + gAdd;',
    pars: 'precision mediump sampler2DArray; uniform sampler2DArray uCol; uniform sampler2D uMask; uniform float uSpan, uSoilLayer; varying vec2 vU; varying vec3 vTint; varying vec3 vK; uniform float uPool, uLamp; vec3 gAdd;',
    color: `
  gAdd = vec3( 0.0 ); vec3 gN = inverseTransformDirection( normalize( vNormal ), viewMatrix ); vec4 spots = texture2D( uNoise, vW.xz * 0.023 + vW.y * 0.011 ), tex = texture( uCol, vec3( vU, floor( vK.x + 0.5 ) ) ); float open = skyAt( vW + gN * 0.5 );
  if ( vK.y > 0.5 ) {
    vec4 mk = texture2D( uMask, vW.xz / uSpan + 0.5 ); float soil = max( smoothstep( 0.35, 0.6, mk.r + ( spots.b - 0.5 ) * 0.4 ), smoothstep( 0.45, 0.95, mk.g + ( spots.b - 0.5 ) * 0.6 ) * 0.6 );
    tex = mix( tex, texture( uCol, vec3( vW.xz * 0.27, uSoilLayer ) ), soil ); tex.rgb *= ( 1.0 - mk.b * mk.b * 0.55 ) * ( 1.0 - mk.a * 0.3 );
    vec3 ray = vW - uEye; float far = length( ray ), pool = max( uWet, uPool ) * open * ( uWet < 0.5 && uPool < 0.85 ? soil : 1.0 ) * smoothstep( uWet > 0.5 ? 0.5 : 0.63, uWet > 0.5 ? 0.6 : 0.69, spots.r ); tex.rgb *= ( 1.0 - pool * 0.5 ) * mix( 1.0, 0.72 + 0.56 * texture2D( uNoise, vW.xz * 0.9 ).b, clamp( 1.3 - far * 0.09, 0.0, 1.0 ) );
#ifdef USE_FOG
    gAdd = fogColor * pool * pow( 1.0 - clamp( -ray.y / max( far, 0.01 ), 0.0, 1.0 ), 6.0 ) * 0.3;                      // лужа отражает небо у горизонта
#endif
  } else {
    if ( vK.y > 0.2 ) gAdd = vec3( 1.5, 0.9, 0.35 ) * ( 1.0 - smoothstep( 0.04, 0.14, tex.a ) ) * uLamp;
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
    // Свет в пыльном воздухе: чуть заметная добавка к цвету
    const beam = low ? null : new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { tone: { value: new THREE.Color() }, uTime: Light.U.uTime, uNoise: Light.U.uNoise }, vertexShader: 'attribute vec2 glow; varying vec2 a; varying vec3 w; void main(){ a = glow; w = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform vec3 tone; uniform float uTime; uniform sampler2D uNoise; varying vec2 a; varying vec3 w; void main(){ float d = texture2D( uNoise, w.xy * 0.35 + w.z * 0.2 + uTime * 0.01 ).r; gl_FragColor = vec4( tone * ( 0.2 + 0.8 * a.x ) * pow( sin( a.y * 3.1416 ), 1.5 ) * ( 0.4 + d ), 1.0 ); }' });
    return { world, leaf, beam, glass: plain({ transparent: true, opacity: 0.42, depthWrite: false }), dispose() { for (const t of [col, nor, L.mask]) t.dispose(); world.dispose(); leaf.dispose(); beam?.dispose(); this.glass.dispose(); } };
  }
  return { build, materials, plain };
})();
