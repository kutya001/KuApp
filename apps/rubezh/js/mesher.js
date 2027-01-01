'use strict';
/* Сборщик геометрии: складывает тысячи деталей в несколько больших мешей, разбитых на клетки — видеокарта рисует только то, что перед глазами.
 * Вершина: место, нормаль, развёртка, цвет (tint) и четыре числа (kind): у карты — номер поверхности и признаки, у оружия и бойцов — шероховатость, металл, камуфляж, свечение. */
class Mesher {
  constructor(cell = 0) { this.cell = cell; this.cells = new Map(); this.layers = []; this.seed = 1; }
  rand() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  layer(name) { let i = this.layers.indexOf(name); if (i < 0) i = this.layers.push(name) - 1; return i; }
  at(x, z) {
    const key = this.cell ? Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell) : '';
    let c = this.cells.get(key);
    if (!c) this.cells.set(key, (c = { p: [], n: [], u: [], t: [], k: [], i: [], si: [], sw: [] }));
    return c;
  }
  // Коробка: низ на y, середина в x и z. o: yaw/pitch/roll, bevel — скос рёбер, skip — каких граней не видно ('b' низ, 't' верх)
  box(x, y, z, w, h, d, mat, tint = 0xffffff, o = {}) {
    const S = this.surface(mat, o), c = this.at(x, z), b = Math.min(o.bevel || 0, w * 0.45, h * 0.45, d * 0.45), base = c.p.length / 3, turned = o.yaw || o.pitch || o.roll;
    const col = Mesher.rgb(tint), cy = y + h / 2, off = turned || o.local ? this.rand() * 7 : 0;
    const m = turned ? Mesher.M.makeRotationFromEuler(Mesher.E.set(o.pitch || 0, o.yaw || 0, o.roll || 0, 'YXZ')).elements : null;
    for (const [ax, s] of Mesher.FACES) {
      if (!b && ((ax === 1 && s < 0 && o.skip?.includes('b')) || (ax === 1 && s > 0 && o.skip?.includes('t')))) continue;
      const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3, H = [w / 2, h / 2, d / 2], first = c.p.length / 3;
      for (let q = 0; q < 4; q++) {
        const L = [0, 0, 0];
        L[ax] = s * H[ax]; L[a1] = (q === 1 || q === 2 ? 1 : -1) * (H[a1] - b); L[a2] = (q > 1 ? 1 : -1) * (H[a2] - b);
        let X = L[0], Y = L[1], Z = L[2], N = [0, 0, 0]; N[ax] = s;
        if (m) { [X, Y, Z] = [m[0] * X + m[4] * Y + m[8] * Z, m[1] * X + m[5] * Y + m[9] * Z, m[2] * X + m[6] * Y + m[10] * Z]; N = [m[ax * 4] * s, m[ax * 4 + 1] * s, m[ax * 4 + 2] * s]; }
        const wx = off ? L[0] + off : x + X, wy = off ? L[1] + h / 2 : cy + Y, wz = off ? L[2] + off : z + Z;
        let u = ax === 0 ? wz : wx, v = ax === 1 ? wz : wy;
        if (o.turn) [u, v] = [v, u];
        c.p.push(x + X, cy + Y, z + Z); c.n.push(N[0], N[1], N[2]); c.u.push(u / S.tile, v / S.tile); c.t.push(...col); c.k.push(...S.kind);
      }
      if (s > 0) c.i.push(first, first + 1, first + 2, first, first + 2, first + 3); else c.i.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
    if (b) for (const t of Mesher.EDGES) c.i.push(base + t);
    this.skin(c, base, o.bone);
  }
  surface(mat, o) { return Array.isArray(mat) ? { tile: 1, kind: [mat[0] * 255, mat[1] * 255, (mat[2] || 0) * 255, (mat[3] || 0) * 255] } : { tile: o.tile || Surfaces.TILE[mat], kind: [this.layer(mat), (o.flag || 0) * 255, (o.glow || 0) * 255, 0] }; }
  skin(c, from, bone) {
    if (bone === undefined) return;
    const b = Array.isArray(bone) ? bone : [bone, 1, 0, 0];
    for (let i = from; i < c.p.length / 3; i++) (c.si.push(b[0], b[2], 0, 0), c.sw.push(b[1], b[3], 0, 0));
  }
  // Готовая фигура three.js; развёртка — по граням или своя (o.own)
  add(geo, matrix, mat, tint = 0xffffff, o = {}) {
    const S = this.surface(mat, o), g = o.own || Array.isArray(mat) ? geo : geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, v = Mesher.V, n = Mesher.W, nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const o4 = matrix.elements, c = this.at(o.cx ?? o4[12], o.cz ?? o4[14]), base = c.p.length / 3, col = Mesher.rgb(tint), off = this.rand() * 5;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(matrix); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      let u, w;
      if (o.own) (u = UV.getX(i) * (o.su || 1)), (w = UV.getY(i) * (o.sv || 1));
      else if (!Array.isArray(mat)) {
        const f = i - (i % 3), ax = Mesher.dominant(N, f), A = [P.getX(i), P.getY(i), P.getZ(i)], sx = Math.hypot(o4[0], o4[1], o4[2]);
        u = ((ax === 0 ? A[2] : A[0]) * sx + off) / S.tile; w = ((ax === 1 ? A[2] : A[1]) * sx + off) / S.tile;
      } else u = w = 0;
      c.p.push(v.x, v.y, v.z); c.n.push(n.x, n.y, n.z); c.u.push(u, w); c.t.push(...col); c.k.push(...S.kind);
    }
    const ix = g.index;
    for (let i = 0; i < (ix ? ix.count : P.count); i++) c.i.push(base + (ix ? ix.getX(i) : i));
    this.skin(c, base, o.bone);
  }
  cyl(x, y, z, r0, r1, h, mat, tint, o = {}) {                     // стоячий или положенный (o.axis 'x' | 'z') цилиндр; r0 — низ
    const g = new THREE.CylinderGeometry(r1, r0, h, o.seg || 14, 1, !!o.open), m = new THREE.Matrix4();
    if (o.axis === 'x') m.makeRotationZ(Math.PI / 2); else if (o.axis === 'z') m.makeRotationX(Math.PI / 2);
    m.setPosition(x, o.axis ? y : y + h / 2, z);
    const T = Array.isArray(mat) ? 1 : o.tile || Surfaces.TILE[mat];
    this.add(g, m, mat, tint, { own: true, su: (Math.max(r0, r1) * 2 * Math.PI) / T, sv: h / T, ...o });
  }
  // Трубка по точкам: руки, ноги, стволы деревьев, провода. Точка: [x, y, z, радиус, второй радиус, кость…]
  tube(pts, seg, mat, tint, o = {}) {
    const S = this.surface(mat, o), c = this.at(o.cx ?? pts[0][0], o.cz ?? pts[0][2]), base = c.p.length / 3, col = Mesher.rgb(tint), V = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    let run = 0, last = null;
    pts.forEach((p, i) => {
      const dir = V[Math.min(i + 1, V.length - 1)].clone().sub(V[Math.max(i - 1, 0)]).normalize(), ref = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      if (last && last.clone().addScaledVector(dir, -last.dot(dir)).lengthSq() > 0.05) ref.copy(last);      // сечение не проворачивается вдоль трубы
      const a = ref.clone().addScaledVector(dir, -ref.dot(dir)).normalize(), b = dir.clone().cross(a), slope = i && i < pts.length - 1 ? (pts[i - 1][3] - pts[i + 1][3]) / Math.max(0.001, V[i - 1].distanceTo(V[i + 1])) : 0;
      last = a; if (i) run += V[i].distanceTo(V[i - 1]);
      for (let s = 0; s <= seg; s++) {
        const t = (s / seg) * Math.PI * 2, ca = Math.cos(t), sa = Math.sin(t), r0 = p[3], r1 = p[4] ?? p[3];
        c.p.push(p[0] + a.x * ca * r0 + b.x * sa * r1, p[1] + a.y * ca * r0 + b.y * sa * r1, p[2] + a.z * ca * r0 + b.z * sa * r1);
        const n = new THREE.Vector3().addScaledVector(a, ca * r1).addScaledVector(b, sa * r0).normalize().addScaledVector(dir, slope).normalize();
        c.n.push(n.x, n.y, n.z); c.u.push((s / seg) * Math.max(1, Math.round((r0 * 6.28) / S.tile)), run / S.tile); c.t.push(...col); c.k.push(...S.kind);
        if (p.length > 5) (c.si.push(p[5], p[7] ?? 0, 0, 0), c.sw.push(p[6], p[8] ?? 0, 0, 0)); else if (o.bone !== undefined) (c.si.push(o.bone, 0, 0, 0), c.sw.push(1, 0, 0, 0));
        if (i && s) { const k = base + i * (seg + 1) + s, q = k - seg - 1; c.i.push(q - 1, q, k, q - 1, k, k - 1); }
      }
    });
  }
  // Пластина по контуру [z, y], толщина по x — ствольные коробки, приклады, кузова
  plate(points, thick, bevel, x, y, z, mat, tint, o = {}) {
    const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, thick - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: o.round || 1, curveSegments: 4 });
    const m = new THREE.Matrix4().set(0, 0, -1, x + (thick - bevel * 2) / 2, 0, 1, 0, y, 1, 0, 0, z, 0, 0, 0, 1);
    if (o.matrix) m.premultiply(o.matrix);
    this.add(g, m, mat, tint, o);
    g.dispose();
  }
  geometry(c) {
    const g = new THREE.BufferGeometry(), N = new Int8Array((c.n.length / 3) * 4), set = (n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm));
    for (let i = 0, j = 0; i < c.n.length; i += 3, j += 4) (N[j] = c.n[i] * 127), (N[j + 1] = c.n[i + 1] * 127), (N[j + 2] = c.n[i + 2] * 127);
    set('position', new Float32Array(c.p), 3); set('normal', N, 4, true); set('uv', new Float32Array(c.u), 2); set('tint', new Uint8Array(c.t), 4, true); set('kind', new Uint8Array(c.k), 4, false);
    if (c.si.length) (set('skinIndex', new Uint8Array(c.si), 4, false), set('skinWeight', new Float32Array(c.sw), 4));
    g.setIndex(new THREE.BufferAttribute(c.p.length / 3 > 65535 ? new Uint32Array(c.i) : new Uint16Array(c.i), 1));
    g.computeBoundingSphere();
    return g;
  }
  build() { return [...this.cells.values()].filter((c) => c.i.length).map((c) => this.geometry(c)); }
  static rgb(c) { return [(c >> 16) & 255, (c >> 8) & 255, c & 255, 255]; }
  static dominant(N, i) { const x = Math.abs(N.getX(i)), y = Math.abs(N.getY(i)), z = Math.abs(N.getZ(i)); return y >= x && y >= z ? 1 : x >= z ? 0 : 2; }
}
Mesher.FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
Mesher.M = new THREE.Matrix4(); Mesher.E = new THREE.Euler(); Mesher.V = new THREE.Vector3(); Mesher.W = new THREE.Vector3();
// Скосы рёбер и углов: соединяют вершины шести граней; нормали общие с гранями, поэтому ребро выглядит скруглённым
Mesher.EDGES = (() => {
  const key = new Map(), out = [];
  Mesher.FACES.forEach(([ax, s], f) => { for (let q = 0; q < 4; q++) { const L = [0, 0, 0]; L[ax] = s; L[(ax + 1) % 3] = q === 1 || q === 2 ? 1 : -1; L[(ax + 2) % 3] = q > 1 ? 1 : -1; key.set(ax + ':' + L.join(), f * 4 + q); } });
  const id = (ax, L) => key.get(ax + ':' + L.join()), tri = (L, a, b, c, n) => { // сторона треугольника — наружу
    const P = (ax, l) => l.map((v, i) => (i === ax ? v * 2 : v)), [A, B, C] = [P(...a), P(...b), P(...c)], e = B.map((v, i) => v - A[i]), g = C.map((v, i) => v - A[i]);
    const w = (e[1] * g[2] - e[2] * g[1]) * n[0] + (e[2] * g[0] - e[0] * g[2]) * n[1] + (e[0] * g[1] - e[1] * g[0]) * n[2];
    out.push(id(...a), ...(w > 0 ? [id(...b), id(...c)] : [id(...c), id(...b)])); };
  for (let c = 0; c < 3; c++) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
    const a = (c + 1) % 3, b = (c + 2) % 3, v = (t) => { const L = [0, 0, 0]; L[c] = t; L[a] = s1; L[b] = s2; return L; }, n = v(0);
    tri(0, [a, v(-1)], [b, v(-1)], [b, v(1)], n); tri(0, [a, v(-1)], [b, v(1)], [a, v(1)], n);
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(0, [0, [x, y, z]], [1, [x, y, z]], [2, [x, y, z]], [x, y, z]);
  return out;
})();
