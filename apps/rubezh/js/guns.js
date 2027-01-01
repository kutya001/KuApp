'use strict';
/* Оружие и руки игрока. Всё собирается из деталей кодом: выточенные тела, пластины по контуру с фасками и отверстиями, гнутые трубки.
 * Ствол смотрит в −z, рукоятка — около начала координат, размеры — в метрах.
 * Один и тот же чертёж (DRAW) даёт две модели: подробную для рук игрока (fine) и простую, одним мешем, для бойцов.
 * Части игрока: body — само оружие, mag — то, что меняют при перезарядке, bolt — затвор (у помпы — вместе с цевьём), lid — крышка ленты у пулемётов. */
const Guns = (() => {
  // ——— Материалы. Вершина хранит цвет и [шероховатость, металл, камуфляж, свечение]; на фасках примешивается «потёртый» вариант
  const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255], lift = (c, k) => rgb(c).reduce((s, v) => s * 256 + Math.min(255, Math.round(v * k)), 0);
  const mt = (c, r, m, ec = lift(c, 1.22), er = r * 0.8, em = m, camo = 0, glow = 0) => ({ t: rgb(c), e: rgb(ec), k: [r * 255, m * 255, camo * 255, glow * 255], w: [er * 255, em * 255, camo * 255, glow * 255] });
  const memo = new Map(), once = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };
  const POLY = (c) => once('p' + c, () => mt(c, 0.6, 0.02, lift(c, 1.3), 0.46)), PAINT = (c) => once('t' + c, () => mt(c, 0.48, 0.3, 0x9a9c9e, 0.34, 0.8)), LUMBER = (c) => once('w' + c, () => mt(c, 0.4, 0.02, lift(c, 1.3), 0.34));
  const BLUED = mt(0x555a63, 0.38, 0.75, 0xa4a8ae, 0.26, 0.9), PARK = mt(0x50545b, 0.5, 0.55, 0x8c9096, 0.34, 0.85), BLACK = mt(0x373a3f, 0.5, 0.4, 0x6e7278, 0.38, 0.7), SILVER = mt(0x8c9098, 0.34, 0.85, 0xc8ccd0, 0.22, 0.95), CHROME = mt(0xa8acb2, 0.24, 0.9, 0xd8dcde, 0.16, 0.95);
  const GUM = mt(0x28292c, 0.9, 0, 0x3a3b3e, 0.8), HOLE = mt(0x0a0a0c, 0.95, 0), BRASSY = mt(0xd0aa5c, 0.32, 0.7), TIP = mt(0xa86840, 0.3, 0.9), INK = mt(0xb4b4ac, 0.7, 0.05), RED = mt(0xc83428, 0.6, 0), LENS = mt(0x3a5a90, 0.05, 0.9), EYE = mt(0x1e222a, 0.05, 0.9), DOT = mt(0xff1808, 0.9, 0, 0xff1808, 0.9, 0, 0, 0.32), TRIT = mt(0x60d070, 0.5, 0, 0x60d070, 0.5, 0, 0, 0.9);

  // ——— Буферы вершин: общие на все сборки, растут по мере надобности, готовый меш получает точную копию
  class Buf {
    constructor() { this.size(6000, 24000); this.n = this.q = 0; }
    size(v, i) { const grow = (A, n, old) => { const a = new A(n); if (old) a.set(old); return a; }; this.P = grow(Float32Array, v * 3, this.P); this.N = grow(Int16Array, v * 4, this.N); this.T = grow(Uint8Array, v * 4, this.T); this.K = grow(Uint8Array, v * 4, this.K); this.I = grow(Uint32Array, i, this.I); this.cap = v; this.icap = i; }
    geometry() {
      const g = new THREE.BufferGeometry(), set = (name, a, s, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, s, norm)), n = this.n;
      set('position', this.P.slice(0, n * 3), 3); set('normal', this.N.slice(0, n * 4), 4, true); set('tint', this.T.slice(0, n * 4), 4, true); set('kind', this.K.slice(0, n * 4), 4, false);
      const I = this.I.subarray(0, this.q); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.computeBoundingSphere(); return g;
    }
  }
  const pool = {};

  // Контур: точки [z, y, радиус скругления]; на выходе — обход против часовой стрелки
  function trace(pts, fine) {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], r = p[2] || 0; if (!r || (!fine && r < 0.008)) { out.push([p[0], p[1]]); continue; }
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ax = (a[0] - p[0]) / la, ay = (a[1] - p[1]) / la, bx = (b[0] - p[0]) / lb, by = (b[1] - p[1]) / lb;
      const ang = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by))), t = Math.min(r / Math.tan(ang / 2), la * 0.49, lb * 0.49), m = fine ? Math.max(2, Math.ceil((Math.PI - ang) / 0.42)) : 1;
      for (let j = 0; j <= m; j++) { const k = j / m, q = (1 - k) * (1 - k), w = k * k; out.push([p[0] + (ax * q + bx * w) * t, p[1] + (ay * q + by * w) * t]); }
    }
    return area(out) < 0 ? out.reverse() : out;
  }
  const area = (L) => { let s = 0; for (let i = 0, j = L.length - 1; i < L.length; j = i++) s += L[j][0] * L[i][1] - L[i][0] * L[j][1]; return s / 2; };
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  // Разбиение контура с отверстиями на треугольники: отверстие присоединяем разрезом, дальше отрезаем «уши»
  function fill(outer, holes) {
    const V = outer.slice(); let ring = outer.map((_, i) => i);
    const sets = holes.map((h) => { const b = V.length; V.push(...h); let m = 0; h.forEach((p, i) => p[0] > h[m][0] && (m = i)); return h.map((_, i) => b + ((i + m) % h.length)); }).sort((a, b) => V[b[0]][0] - V[a[0]][0]);
    const cuts = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    for (const h of sets) {
      const p = V[h[0]], far = (i) => (V[i][0] - p[0]) ** 2 + (V[i][1] - p[1]) ** 2, order = ring.map((v, at) => [far(v), at]).sort((a, b) => a[0] - b[0]);
      let at = order[0][1]; for (const [, o] of order) { const q = V[ring[o]]; let ok = q[0] >= p[0]; for (let i = 0; ok && i < ring.length; i++) ok = !cuts(p, q, V[ring[i]], V[ring[(i + 1) % ring.length]]); if (ok) { at = o; break; } }
      ring = [...ring.slice(0, at + 1), ...h, h[0], ...ring.slice(at)];
    }
    const out = []; let guard = ring.length * 3, i = 0;
    while (ring.length > 3 && guard-- > 0) {
      const n = ring.length, ia = ring[(i + n - 1) % n], ib = ring[i % n], ic = ring[(i + 1) % n], a = V[ia], b = V[ib], c = V[ic], s = side(a, b, c); let ear = s > -1e-12;
      if (ear && s > 1e-12) for (let j = 0; j < n; j++) { const q = ring[j]; if (q === ia || q === ib || q === ic) continue; const p = V[q]; if (side(a, b, p) > 1e-13 && side(b, c, p) > 1e-13 && side(c, a, p) > 1e-13) { ear = false; break; } }
      if (ear) { if (s > 1e-12) out.push(ia, ib, ic); ring.splice(i % n, 1); guard = ring.length * 3; i = i % ring.length; i += 1; } else i++;
      i %= ring.length;
    }
    if (ring.length === 3) out.push(...ring);
    return { tri: out };
  }

  const GLYPH = { 0: '00040424242020 00'.replace(' ', ''), 1: '10140314', 2: '0424242222020200 0020', 3: '04242420200002 22', 4: '0402022224 20', 5: '24040402022222202000', 6: '240404000020202222 02', 7: '04242410', 8: '0004042424202000 0222', 9: '22020204042424202000',
    К: '000424020220', В: '00040423230202212100', С: '240404000020', Г: '00040424', Б: '24040400002020222202', Ш: '0400002020241014', О: '0004042424202000', М: '0004041212242420', Т: '04241410', П: '000404242420', Р: '0004042424222202', И: '040000242420', Й: '0400002424200515', А: '0004042424200222', Е: '24040400002002 22', Л: '000404242420', '-': '0222' };
  for (const c in GLYPH) GLYPH[c] = GLYPH[c].replace(/ /g, '');

  /* Набор инструментов: формы и готовые узлы. Каждая вершина идёт через v(): поворот детали, цвет, потёртость */
  class Kit {
    constructor(id, att, fine) { Object.assign(this, { id, att, fine, seg: fine ? 20 : 7, M: null, own: att === 'extmag', muzzle: -0.6, bore: 0.055, sight: 0.12 }); this.sets = {}; this.use('body'); }
    use(name, draw) {
      if (!this.fine) name = 'body'; const old = this.b; this.b = this.sets[name] ??= (() => { const b = (pool[name] ??= new Buf()); b.n = b.q = 0; return b; })();
      if (draw) { draw(); this.b = old; }
    }
    // Всё, что нарисовано внутри draw, сдвинуто и повёрнуто
    place(x, y, z, rx, ry, rz, draw) { const old = this.M, m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z); if (old) m.premultiply(old); this.M = m; this.e = m.elements; draw(); this.M = old; this.e = old?.elements; }
    v(x, y, z, nx, ny, nz, m, w = 0) {
      const b = this.b; if (b.n >= b.cap) b.size(b.cap * 2, b.icap); const i = b.n++, j = i * 4;
      if (this.M) { const e = this.e, X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14], A = e[0] * nx + e[4] * ny + e[8] * nz, B = e[1] * nx + e[5] * ny + e[9] * nz; nz = e[2] * nx + e[6] * ny + e[10] * nz; nx = A; ny = B; x = X; y = Y; z = Z; }
      b.P[i * 3] = x; b.P[i * 3 + 1] = y; b.P[i * 3 + 2] = z; b.N[j] = nx * 32767; b.N[j + 1] = ny * 32767; b.N[j + 2] = nz * 32767;
      if (w) { const h = Math.sin(x * 417.1 + y * 893.7 + z * 231.3) * 43758.5; w *= 0.12 + 0.88 * (h - Math.floor(h)); }      // потёртость пятнами, а не ровной каймой
      for (let c = 0; c < 3; c++) b.T[j + c] = m.t[c] + (m.e[c] - m.t[c]) * w; b.T[j + 3] = 255; for (let c = 0; c < 4; c++) b.K[j + c] = m.k[c] + (m.w[c] - m.k[c]) * w;
      return i;
    }
    // Лицевая сторона — туда, куда смотрит нормаль: порядок вершин в чертежах можно не помнить
    tri(a, b, c) {
      const B = this.b, P = B.P, N = B.N; if (B.q + 3 > B.icap) B.size(B.cap, B.icap * 2); const a3 = a * 3, b3 = b * 3, c3 = c * 3, ux = P[b3] - P[a3], uy = P[b3 + 1] - P[a3 + 1], uz = P[b3 + 2] - P[a3 + 2], vx = P[c3] - P[a3], vy = P[c3 + 1] - P[a3 + 1], vz = P[c3 + 2] - P[a3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, a4 = a * 4, b4 = b * 4, c4 = c * 4; if (nx * nx + ny * ny + nz * nz < 1e-20) return;
      const s = nx * (N[a4] + N[b4] + N[c4]) + ny * (N[a4 + 1] + N[b4 + 1] + N[c4 + 1]) + nz * (N[a4 + 2] + N[b4 + 2] + N[c4 + 2]); B.I[B.q++] = a; B.I[B.q++] = s < 0 ? c : b; B.I[B.q++] = s < 0 ? b : c;
    }
    quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

    // Коробка по центру; b — фаска
    box(x, y, z, w, h, d, m, o) {
      if (o && (o.rx || o.ry || o.rz)) return this.place(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, () => this.box(0, 0, 0, w, h, d, m, { b: o.b }));
      const H = [w / 2, h / 2, d / 2], b = this.fine ? Math.min(o?.b ?? 0.0012, H[0] * 0.5, H[1] * 0.5, H[2] * 0.5) : 0, C = [x, y, z], p = [0, 0, 0], N = [0, 0, 0], worn = Math.min(1, b / 0.0018), put = (w1) => this.v(C[0] + p[0], C[1] + p[1], C[2] + p[2], N[0], N[1], N[2], m, w1 * worn);
      for (let a = 0; a < 3; a++) { const e = (a + 1) % 3, f = (a + 2) % 3;
        for (let s = -1; s < 2; s += 2) { N[0] = N[1] = N[2] = 0; N[a] = s; p[a] = s * H[a]; const i = this.b.n; for (let q = 0; q < 4; q++) { p[e] = (q === 1 || q === 2 ? 1 : -1) * (H[e] - b); p[f] = (q > 1 ? 1 : -1) * (H[f] - b); put(0); } this.quad(i, i + 1, i + 2, i + 3); } }
      if (!b) return;
      for (let a = 0; a < 3; a++) { const e = (a + 1) % 3, f = (a + 2) % 3;
        for (let s = -1; s < 2; s += 2) for (let t = -1; t < 2; t += 2) { N[a] = 0; N[e] = s * 0.7071; N[f] = t * 0.7071; const i = this.b.n; for (let q = 0; q < 4; q++) { p[a] = (q === 1 || q === 2 ? 1 : -1) * (H[a] - b); p[e] = s * (H[e] - (q > 1 ? b : 0)); p[f] = t * (H[f] - (q > 1 ? 0 : b)); put(1); } this.quad(i, i + 1, i + 2, i + 3); } }
      for (let s = 0; s < 8; s++) { const S = [s & 1 ? 1 : -1, s & 2 ? 1 : -1, s & 4 ? 1 : -1], i = this.b.n; N[0] = S[0] * 0.577; N[1] = S[1] * 0.577; N[2] = S[2] * 0.577; for (let q = 0; q < 3; q++) { for (let c = 0; c < 3; c++) p[c] = S[c] * (H[c] - (c === q ? 0 : b)); put(1); } this.tri(i, i + 1, i + 2); }
    }
    // Пластина по контуру [z, y, скругление] толщиной thick поперёк ствола. b — фаска; r — ширина скругления вместо фаски; holes — сквозные отверстия
    plate(pts, thick, m, o = {}) {
      const fine = this.fine, x = o.x || 0, h = thick / 2, r = Math.min(o.r || 0, h), steps = r ? (fine ? o.n || 3 : 1) : 1, b = r ? (fine || r >= 0.005 ? r : 0) : fine ? Math.min(o.b ?? 0.0014, h * 0.6) : 0;
      const outer = trace(pts, fine), holes = (o.holes || []).filter(() => fine || o.keep).map((q) => trace(q, fine).reverse()), S = [], put = (a, xa, ca, sa, c, xc, cc, sc, wa, wc) => S.push([a, xa, ca, sa, c, xc, cc, sc, wa, wc]);
      if (!b) put(0, -h, 1, 0, 0, h, 1, 0, 0, 0);
      else { for (const s of [-1, 1]) for (let i = 0; i < steps; i++) { if (r && steps > 1) { const a0 = (i / steps) * Math.PI / 2, a1 = ((i + 1) / steps) * Math.PI / 2; put(b * (1 - Math.cos(a0)), s * (h - b + b * Math.sin(a0)), Math.cos(a0), s * Math.sin(a0), b * (1 - Math.cos(a1)), s * (h - b + b * Math.sin(a1)), Math.cos(a1), s * Math.sin(a1), i ? 0.45 : 0, i < steps - 1 ? 0.45 : 0); } else put(0, s * (h - b), 0.707, s * 0.707, b, s * h, 0.707, s * 0.707, 1, 1); } if (h - b > 1e-6) put(0, -h + b, 1, 0, 0, h - b, 1, 0, 0, 0); }
      const inset = [], worn = r ? 1 : Math.min(1, b / 0.0018);
      for (const L of [outer, ...holes]) {
        const n = L.length, E = L.map((p, i) => { const q = L[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
        const K = L.map((_, i) => { const a = E[(i + n - 1) % n], c = E[i], d = a[0] * c[0] + a[1] * c[1], q = 1 / Math.max(0.35, 1 + d); return [(a[0] + c[0]) * q, (a[1] + c[1]) * q, d > 0.72]; });
        for (let i = 0; i < n; i++) { const j = (i + 1) % n, A = L[i], B = L[j], ka = K[i], kb = K[j], e = E[i], soft = (k) => { if (!k[2]) return e; const l = Math.hypot(k[0], k[1]); return [k[0] / l, k[1] / l]; }, na = soft(ka), nb = soft(kb);
          for (const s of S) { const q = this.b.n, P = (p, k, nn, a, xx, c, sn, w) => this.v(x + xx, p[1] - k[1] * a, p[0] - k[0] * a, sn, nn[1] * c, nn[0] * c, m, w * worn); P(A, ka, na, s[0], s[1], s[2], s[3], s[8]); P(B, kb, nb, s[0], s[1], s[2], s[3], s[8]); P(B, kb, nb, s[4], s[5], s[6], s[7], s[9]); P(A, ka, na, s[4], s[5], s[6], s[7], s[9]); this.quad(q, q + 1, q + 2, q + 3); } }
        inset.push(b ? L.map((p, i) => [p[0] - K[i][0] * b, p[1] - K[i][1] * b]) : L);
      }
      const F = fill(outer, holes), rim = inset.flat(); for (const s of [-1, 1]) { const q = this.b.n; for (const p of rim) this.v(x + s * h, p[1], p[0], s, 0, 0, m); for (let i = 0; i < F.tri.length; i += 3) this.tri(q + F.tri[i], q + F.tri[i + 1], q + F.tri[i + 2]); }
    }
    /* Точёное тело вокруг оси ствола: [z, радиус] от дула к прикладу. Острые наружные кромки сами получают фаску.
     * ax: 'x' или 'y' — ось детали вдоль x или y; flat — грани вместо круга */
    lathe(pts, m, o = {}) {
      let P = pts; const seg = o.seg || this.seg, x = o.x || 0, y = o.y ?? this.bore, z = o.z || 0, ax = o.ax || 'z', c = this.fine ? o.b ?? 0.001 : 0;
      if (c) { P = []; pts.forEach((p, i) => { const a = pts[i - 1], b = pts[i + 1]; if (!a || !b || p[1] < 0.002) return P.push(p); const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ux = (p[0] - a[0]) / la, uy = (p[1] - a[1]) / la, wx = (b[0] - p[0]) / lb, wy = (b[1] - p[1]) / lb; if (uy * wx - ux * wy < 0.5) return P.push(p); const k = Math.min(c, la * 0.35, lb * 0.35); P.push([p[0] - ux * k, p[1] - uy * k], [p[0] + wx * k, p[1] + wy * k, 1]); }); }
      const D = []; for (let i = 0; i < P.length - 1; i++) { const dz = P[i + 1][0] - P[i][0], dr = P[i + 1][1] - P[i][1], l = Math.hypot(dz, dr) || 1; D.push([-dr / l, dz / l]); }
      const put = (p, nz, nr, t, w) => { const C = Math.cos(t), S = Math.sin(t), a = p[1] * C, b = p[1] * S, na = nr * C, nb = nr * S; return ax === 'z' ? this.v(x + a, y + b, z + p[0], na, nb, nz, m, w) : ax === 'x' ? this.v(x + p[0], y + a, z + b, nz, na, nb, m, w) : this.v(x + b, y + p[0], z + a, nb, nz, na, m, w); };
      const turn = o.turn || 0, step = (Math.PI * 2) / seg;
      for (let i = 0; i < D.length; i++) { const A = P[i], B = P[i + 1], d = D[i], mix = (e) => { if (!e || e[0] * d[0] + e[1] * d[1] < 0.8) return d; const l = Math.hypot(e[0] + d[0], e[1] + d[1]); return [(e[0] + d[0]) / l, (e[1] + d[1]) / l]; }, na = mix(D[i - 1]), nb = mix(D[i + 1]), w = B[2] ? 1 : 0, q = this.b.n;
        if (o.flat) for (let s = 0; s < seg; s++) { const t0 = turn + s * step, t1 = t0 + step, tm = t0 + step / 2, k = this.b.n, at = (p, t) => { const C = Math.cos(t), S = Math.sin(t), nc = Math.cos(tm) * d[1], ns = Math.sin(tm) * d[1]; return ax === 'z' ? this.v(x + p[1] * C, y + p[1] * S, z + p[0], nc, ns, d[0], m, w) : ax === 'x' ? this.v(x + p[0], y + p[1] * C, z + p[1] * S, d[0], nc, ns, m, w) : this.v(x + p[1] * S, y + p[0], z + p[1] * C, ns, d[0], nc, m, w); }; at(A, t0); at(A, t1); at(B, t1); at(B, t0); this.quad(k, k + 1, k + 2, k + 3); }
        else { for (let s = 0; s <= seg; s++) { put(A, na[0], na[1], turn + s * step, w); put(B, nb[0], nb[1], turn + s * step, w); } for (let s = 0; s < seg; s++) { const k = q + s * 2; this.quad(k, k + 2, k + 3, k + 1); } } }
    }
    rod(z0, z1, y, r, m, o) { this.lathe([[z0, 0], [z0, r], [z1, r], [z1, 0]], m, { y, ...o }); }
    // Гнутый пруток: [x, y, z, радиус, второй радиус]
    pipe(pts, m, seg = this.fine ? 10 : 5, caps = true) {
      const n = pts.length, q = this.b.n; let ax = 0, ay = 1, az = 0, first = true;
      for (let i = 0; i < n; i++) { const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; if (first && Math.abs(dy) > 0.9) { ax = 1; ay = 0; } first = false;
        let d = ax * dx + ay * dy + az * dz; ax -= dx * d; ay -= dy * d; az -= dz * d; l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax, r = p[3], R = p[4] ?? r, sl = i && i < n - 1 ? (a[3] - b[3]) / (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1) : 0;
        for (let s = 0; s <= seg; s++) { const t = (s / seg) * Math.PI * 2, c = Math.cos(t), e = Math.sin(t); let nx = ax * c * R + bx * e * r, ny = ay * c * R + by * e * r, nz = az * c * R + bz * e * r; l = Math.hypot(nx, ny, nz) || 1; nx = nx / l + dx * sl; ny = ny / l + dy * sl; nz = nz / l + dz * sl; l = Math.hypot(nx, ny, nz); this.v(p[0] + ax * c * r + bx * e * R, p[1] + ay * c * r + by * e * R, p[2] + az * c * r + bz * e * R, nx / l, ny / l, nz / l, p[5] || m, p[6] || 0); } }
      for (let i = 1; i < n; i++) for (let s = 0; s < seg; s++) { const k = q + i * (seg + 1) + s, j = k - seg - 1; this.quad(j, j + 1, k + 1, k); }
      if (caps) for (const i of [0, n - 1]) { const p = pts[i], o = pts[i ? n - 2 : 1], l = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) || 1, N = [(p[0] - o[0]) / l, (p[1] - o[1]) / l, (p[2] - o[2]) / l], B = this.b, s0 = q + i * (seg + 1), M = this.M, k = B.n, T = []; for (let s = 0; s < seg; s++) T.push(B.P[(s0 + s) * 3], B.P[(s0 + s) * 3 + 1], B.P[(s0 + s) * 3 + 2]); if (M) { const e = this.e, [a, b, c] = N; N[0] = e[0] * a + e[4] * b + e[8] * c; N[1] = e[1] * a + e[5] * b + e[9] * c; N[2] = e[2] * a + e[6] * b + e[10] * c; } this.M = null; for (let s = 0; s < seg; s++) this.v(T[s * 3], T[s * 3 + 1], T[s * 3 + 2], ...N, p[5] || m); this.M = M; for (let s = 1; s < seg - 1; s++) this.tri(k, k + s, k + s + 1); }
    }
    ball(x, y, z, a, b, c, m, seg = 10, w = 0) { const q = this.b.n, R = Math.max(4, seg >> 1); for (let i = 0; i <= R; i++) for (let s = 0; s <= seg; s++) { const f = (i / R) * Math.PI, t = (s / seg) * Math.PI * 2, X = Math.sin(f) * Math.cos(t), Y = Math.cos(f), Z = Math.sin(f) * Math.sin(t), nx = X / a, ny = Y / b, nz = Z / c, l = Math.hypot(nx, ny, nz); this.v(x + X * a, y + Y * b, z + Z * c, nx / l, ny / l, nz / l, m, w); } for (let i = 0; i < R; i++) for (let s = 0; s < seg; s++) { const k = q + i * (seg + 1) + s; this.quad(k, k + 1, k + seg + 2, k + seg + 1); } }

    // ——— Мелочи: винты, штифты, надписи, прорези. У бойцов вдали их нет
    both(draw) { draw(1); draw(-1); }
    screw(x, y, z, r = 0.0036, m = PARK) { if (!this.fine) return; this.both((s) => { this.lathe(s > 0 ? [[-0.001, r], [0.0012, r], [0.0012, r * 0.62], [0.0004, r * 0.55]] : [[-0.0004, r * 0.55], [-0.0012, r * 0.62], [-0.0012, r], [0.001, r]], m, { ax: 'x', x: s * x, y, z, seg: 12, b: 0.0004 }); this.lathe(s > 0 ? [[0.0005, r * 0.6], [0.0005, 0]] : [[-0.0005, 0], [-0.0005, r * 0.6]], HOLE, { ax: 'x', x: s * x, y, z, seg: 6, b: 0 }); }); }
    pin(x, y, z, r = 0.0022, m = SILVER) { if (this.fine) this.lathe([[-x - 0.0007, 0], [-x - 0.0007, r], [x + 0.0007, r], [x + 0.0007, 0]], m, { ax: 'x', x: 0, y, z, seg: 10, b: 0.0004 }); }
    // Надпись на боку: s = −1 — левая сторона (её видит игрок), 1 — правая
    text(str, s, x, y, z, h, m = INK) {
      if (!this.fine) return; const u = h / 4, w = h * 0.085, X = s * (x + 0.00025); let at = 0;
      for (const ch of str) { const g = GLYPH[ch]; if (g) for (let i = 0; i < g.length; i += 4) { const a = (+g[i] + at) * u, b = +g[i + 1] * u, c = (+g[i + 2] + at) * u, d = +g[i + 3] * u, l = Math.hypot(c - a, d - b), ex = ((c - a) / l) * w, ey = ((d - b) / l) * w, q = this.b.n, P = (t, v) => this.v(X, y + v, z - s * t, s, 0, 0, m); P(a - ex - ey, b - ey + ex); P(c + ex - ey, d + ey + ex); P(c + ex + ey, d + ey - ex); P(a - ex + ey, b - ey - ex); this.quad(q, q + 1, q + 2, q + 3); } at += ch === '1' ? 2.4 : 3; }
    }
    cuts(x, y, z, n, step, w, h, d, o = {}) { if (this.fine) for (let i = 0; i < n; i++) this.both((s) => this.box(s * x, y + (o.dy || 0) * i, z + step * i, w, h, d, o.m || HOLE, { b: o.b || 0, rx: o.rx || 0 })); }
    slot(z, y, l, h) { const r = h * 0.49; return [[z - l / 2, y - h / 2, r], [z + l / 2, y - h / 2, r], [z + l / 2, y + h / 2, r], [z - l / 2, y + h / 2, r]]; }
    round(z, y, r) { const P = []; for (let i = 0; i < 10; i++) P.push([z + Math.cos(i * 0.6283) * r, y + Math.sin(i * 0.6283) * r]); return P; }
    loop(x, y, z, r = 0.009) { if (!this.fine) return; const P = []; for (let i = 0; i <= 12; i++) { const t = (i / 12) * Math.PI * 2; P.push([x, y + Math.cos(t) * r * 1.3, z + Math.sin(t) * r, 0.0014]); } this.pipe(P, PARK, 6, false); }

    // ——— Узлы
    rail(z0, z1, y, w = 0.021, m = BLACK) {                                   // планка: низ на y, верх — y + 0.009
      const L = z1 - z0, c = (z0 + z1) / 2; if (!this.fine) return this.box(0, y + 0.0045, c, w, 0.009, L, m);
      this.box(0, y + 0.002, c, w * 0.72, 0.004, L, m, { b: 0.0004 }); const n = Math.max(1, Math.round(L / 0.0102)), st = L / n; for (let i = 0; i < n; i++) this.box(0, y + 0.0063, z0 + st * (i + 0.5), w, 0.0055, st * 0.54, m, { b: 0.0013 });
    }
    // Цевьё восьмигранником с настоящими прорезями; slots — сколько прорезей на боку
    hull(z0, z1, y, w, h, c, m, o = {}) {
      if (!this.fine) return this.plate([[z0, y - h / 2], [z1, y - h / 2], [z1, y + h / 2], [z0, y + h / 2]], w, m, { r: c });
      const t = 0.0032, L = z1 - z0, n = o.slots ?? 5, st = (L - 0.03) / n, D = ((w + h) / 2 - c) / Math.SQRT2, face = (ang, dist, half, cut) => this.place(0, y, 0, 0, 0, ang, () => this.plate([[z0, -half], [z1, -half], [z1, half], [z0, half]], t, m, { x: dist - t / 2, b: 0.0006, holes: cut ? Array.from({ length: n }, (_, i) => this.slot(z0 + 0.015 + st * (i + 0.5), 0, st * 0.66, Math.min(half * 1.1, o.cut || 0.0085))) : [] }));
      const Q = Math.PI / 2; face(0, w / 2, h / 2 - c, true); face(Math.PI, w / 2, h / 2 - c, true); face(Q, h / 2, w / 2 - c, false); face(-Q, h / 2, w / 2 - c, o.under !== false); for (let i = 0; i < 4; i++) face(Q / 2 + Q * i, D, c / Math.SQRT2, o.diag);
      this.box(0, y, z1 - 0.003, w - 0.004, h - 0.004, 0.004, HOLE, { b: 0 });
    }
    trigger(z0, z1, y0, y1, o = {}) {                                         // скоба и спуск
      const P = [], n = this.fine ? 12 : 4; for (let i = 0; i <= n; i++) { const a = Math.PI * (i / n), c = Math.cos(a), s = Math.sin(a); P.push([0, y0 - Math.pow(s, 0.6) * (y0 - y1), (z0 + z1) / 2 - Math.sign(c) * Math.pow(Math.abs(c), 0.6) * ((z1 - z0) / 2), 0.0022, 0.0055]); } this.pipe(P, o.m || BLACK, this.fine ? 8 : 4);
      if (!this.fine) return; const z = (z0 + z1) / 2 + 0.002; this.pipe([[0, y0 + 0.004, z + 0.001, 0.0028, 0.0034], [0, y0 - 0.006, z + 0.004, 0.0027, 0.0034], [0, y0 - 0.014, z + 0.003, 0.0024, 0.0032], [0, y0 - 0.021, z - 0.002, 0.0018, 0.0028]], o.t || SILVER, 8);
    }
    grip(z, m, o = {}) {                                                       // пистолетная рукоятка с насечкой
      const q = o.k || 1, w = o.w || 0.031, P = [[z - 0.021, 0.014], [z + 0.024, 0.014], [z + 0.029, -0.014, 0.012], [z + 0.047 * q, -0.084 * q, 0.006], [z + 0.012 * q, -0.095 * q, 0.006], [z + 0.002, -0.056, 0.014], [z - 0.012, -0.022, 0.01]];
      this.plate(P, w, m, { r: w * 0.42, n: 4 }); if (!this.fine) return;
      const lean = 0.235; for (let i = 0; i < 7; i++) this.both((s) => this.box(s * (w / 2 - 0.0004), -0.026 - i * 0.0075 * q, z + 0.0145 + i * 0.0021, 0.0022, 0.0042, 0.02, o.pad || m, { b: 0.0009, rx: -lean }));
      this.box(0, -0.0895 * q, z + 0.0298 * q, w * 0.8, 0.004, 0.032, BLACK, { b: 0.001, rx: -lean - 0.06 });
    }
    // Магазин: изогнутый короб от горловины (y) вниз; curve — общий поворот, lean — наклон у горловины
    magazine(z, y, o) {
      const { deep, wide, m } = o, len = o.len * (this.own ? 1.38 : 1), curve = (o.curve || 0) * (this.own ? 1.25 : 1), lean = o.lean || 0, n = curve ? (this.fine ? 8 : 3) : 1, C = []; let cz = z, cy = y;
      for (let i = 0; i <= n; i++) { const a = lean + curve * (i / n); C.push([cz, cy, a]); const b = a + curve / n / 2; cz -= Math.sin(b) * (len / n); cy -= Math.cos(b) * (len / n); }
      const at = (i, off) => [C[i][0] + Math.cos(C[i][2]) * off, C[i][1] - Math.sin(C[i][2]) * off], band = (a, b, w, mm, oo, from = 0, to = n) => { const A = [], B = []; for (let i = from; i <= to; i++) { A.push(at(i, a)); B.push(at(i, b)); } this.plate([...A, ...B.reverse()], w, mm, oo); };
      this.use('mag', () => {
        band(-deep / 2, deep / 2, wide, m, { b: 0.0026 }); const e = C[n]; this.box(0, e[1] - 0.003, e[0], wide + 0.005, 0.011, deep + 0.007, o.foot || BLACK, { b: 0.0025, rx: e[2] }); if (!this.fine) return;
        const R = o.ribs ?? 2; for (let i = 0; i < R; i++) { const a = -deep * 0.3 + (deep * 0.6 * i) / Math.max(1, R - 1); band(a - 0.0024, a + 0.0024, wide + 0.0022, m, { b: 0.0008 }); }
        const X = o.bars || 0; for (let i = 0; i < X; i++) { const t = 0.3 + (0.62 * i) / X, j = Math.min(n - 1, Math.floor(t * n)), f = t * n - j, a = C[j], b = C[j + 1]; this.box(0, a[1] + (b[1] - a[1]) * f, a[0] + (b[0] - a[0]) * f, wide + 0.0026, 0.0045, deep * 0.94, m, { b: 0.0011, rx: a[2] + (b[2] - a[2]) * f }); }
        if (o.window) { band(-0.0035, 0.0035, wide + 0.001, HOLE, { b: 0 }, n > 2 ? 2 : 0, n > 2 ? n - 1 : n); for (let i = 0; i < 9; i++) { const t = 0.32 + i * 0.062, j = Math.min(n - 1, Math.floor(t * n)), f = t * n - j, a = C[j], b = C[j + 1] || a; this.lathe([[-wide / 2 - 0.0011, 0], [-wide / 2 - 0.0011, 0.0028], [wide / 2 + 0.0011, 0.0028], [wide / 2 + 0.0011, 0]], BRASSY, { ax: 'x', x: 0, y: a[1] + (b[1] - a[1]) * f, z: a[0] + (b[0] - a[0]) * f, seg: 8, b: 0 }); } }
        const c = o.round || 0.0052, L = deep * 0.86; for (const s of [-1, 1]) this.round1(s * wide * 0.16, y + 0.004 - (s > 0 ? c * 1.1 : 0), z + L * 0.46, L, c);
      });
      return { z: e0(C)[0], y: e0(C)[1] };
    }
    round1(x, y, z, L, r, m = BRASSY) { this.lathe([[-L, 0], [-L * 0.97, r * 0.22], [-L * 0.84, r * 0.5], [-L * 0.68, r * 0.68]], TIP, { x, y, z, seg: 8, b: 0 }); this.lathe([[-L * 0.68, r * 0.7], [-L * 0.6, r * 0.72], [-L * 0.54, r], [0, r], [0, 0]], m, { x, y, z, seg: 8, b: 0 }); }
    barrel(z0, z1, r, m = BLUED, o = {}) { const y = o.y ?? this.bore, r1 = o.r1 || r; this.lathe([[z0 + 0.02, r * 0.42], [z0, r * 0.5], [z0, r], [(z0 + z1) / 2, r], [(z0 + z1) / 2 + 0.01, r1], [z1, r1]], m, { y }); this.lathe([[z0 + 0.019, 0], [z0 + 0.019, r * 0.5]], HOLE, { y, b: 0 }); }
    // Пламегаситель с продольными прорезями
    hider(z, r = 0.0115, L = 0.05, m = BLACK, n = 5) { const y = this.bore; this.lathe([[z + L - 0.012, r * 0.98], [z + L - 0.01, r * 1.05], [z + L, r * 1.05], [z + L, 0.004]], m, { y }); if (!this.fine) return this.rod(z, z + L, y, r, m); this.lathe([[z + L - 0.012, 0], [z + L - 0.012, r]], HOLE, { y, b: 0 }); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 2; this.box(Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78, z + (L - 0.01) / 2, r * 0.44, r * 0.72, L - 0.01, m, { b: 0.0012, rz: a }); } this.lathe([[z + 0.001, r * 0.55], [z, r * 0.6], [z, r], [z + 0.006, r], [z + 0.006, r * 0.6]], m, { y }); this.muzzle = z; }
    // Дульный тормоз: брусок со сквозными окнами поперёк ствола
    brake(z, L, w, h, m = BLACK, n = 3) { const y = this.bore, st = (L - 0.012) / n; this.plate([[z, y - h / 2, 0.003], [z + L, y - h / 2, 0.003], [z + L, y + h / 2, 0.003], [z, y + h / 2, 0.003]], w, m, { b: 0.0026, holes: Array.from({ length: n }, (_, i) => this.slot(z + 0.008 + st * (i + 0.5), y, st * 0.55, h * 0.62)) }); this.lathe([[z - 0.0006, 0], [z - 0.0006, 0.0055]], HOLE, { y, b: 0 }); if (this.fine) this.lathe([[z - 0.001, 0.0056], [z - 0.002, 0.0066], [z - 0.002, 0.0085], [z + 0.001, 0.0095]], SILVER, { y }); this.muzzle = z; }
    // Окно выброса справа, рама затвора в нём (движется) и отражатель гильз
    port(x, y, z, h, l, o = {}) { const X = x - 0.0015; this.box(X, y, z, 0.004, h + 0.005, l + 0.006, o.m || BLACK, { b: 0.001 }); if (!this.fine) return; this.box(x + 0.0002, y, z, 0.0016, h, l, HOLE, { b: 0 }); this.use('bolt', () => { this.lathe([[z - l * 0.42, 0], [z - l * 0.42, h * 0.36], [z + l * 0.48, h * 0.36], [z + l * 0.48, 0]], SILVER, { x: x - h * 0.34 + 0.0016, y, seg: 14 }); }); if (o.deflect !== false) this.plate([[z + l / 2 + 0.003, y - h / 2], [z + l / 2 + 0.016, y - h / 2], [z + l / 2 + 0.006, y + h / 2]], 0.008, o.m || BLACK, { x: x + 0.002, b: 0.0015 }); }
    selector(x, y, z, a = 0.5) { if (!this.fine) return; this.pin(x + 0.001, y, z, 0.0055, PARK); this.both((s) => this.box(s * (x + 0.0022), y + Math.sin(a) * 0.007, z - Math.cos(a) * 0.007, 0.0028, 0.0052, 0.019, PARK, { b: 0.001, rx: a })); this.both((s) => { this.box(s * (x + 0.0003), y + 0.0005, z - 0.017, 0.0006, 0.0022, 0.0022, INK, { b: 0 }); this.box(s * (x + 0.0003), y + 0.012, z - 0.006, 0.0006, 0.0022, 0.0022, RED, { b: 0 }); }); }
    button(s, x, y, z, r = 0.005, m = PARK) { if (this.fine) this.lathe(s > 0 ? [[0, r], [0.002, r], [0.002, 0]] : [[-0.002, 0], [-0.002, r], [0, r]], m, { ax: 'x', x: s * x, y, z, seg: 14, b: 0.0006 }); }

    /* Мушка и целик: верх мушки и середина целика — ровно на прицельной линии top + h.
     * ring — диоптр, иначе прорезь. Совпадает с направлением полёта пули, поэтому координаты здесь точные */
    irons(front, rear, top, h, o = {}) {
      const y = top + h, m = o.m || BLACK; this.sight = y; if (o.front !== false) {
        this.plate([[front - 0.011, top - 0.001], [front + 0.011, top - 0.001], [front + 0.006, y - 0.011], [front - 0.006, y - 0.011]], 0.017, m, { b: 0.0012 }); this.box(0, y - 0.0065, front, 0.0032, 0.013, 0.0045, SILVER, { b: 0.0003 });
        this.both((s) => this.plate([[front - 0.007, y - 0.014], [front + 0.007, y - 0.014], [front + 0.0045, y + 0.0025, 0.002], [front - 0.0045, y + 0.0025, 0.002]], 0.0028, m, { x: s * (o.wing || 0.0095), b: 0.0007 })); if (this.fine) this.box(0, y - 0.0016, front + 0.0024, 0.0016, 0.0016, 0.0008, TRIT, { b: 0 }); }
      const base = o.rtop ?? top; this.plate([[rear - 0.011, base - 0.001], [rear + 0.011, base - 0.001], [rear + 0.008, y - 0.0115], [rear - 0.006, y - 0.0115]], 0.021, m, { b: 0.0012 });
      if (o.ring && this.fine) { this.lathe([[rear - 0.002, 0.0066], [rear - 0.0025, 0.0074], [rear - 0.0025, 0.0092], [rear + 0.0025, 0.0092], [rear + 0.0025, 0.0074], [rear + 0.002, 0.0066], [rear - 0.002, 0.0066]], m, { y, b: 0.0004 }); this.both((s) => this.plate([[rear - 0.006, y - 0.0125], [rear + 0.006, y - 0.0125], [rear + 0.004, y + 0.006, 0.002], [rear - 0.004, y + 0.006, 0.002]], 0.0026, m, { x: s * 0.0118, b: 0.0007 })); this.both((s) => this.lathe(s > 0 ? [[0, 0.0042], [0.004, 0.0042], [0.004, 0]] : [[-0.004, 0], [-0.004, 0.0042], [0, 0.0042]], m, { ax: 'x', x: s * 0.013, y: y - 0.009, z: rear, seg: 12 })); }
      else this.both((s) => { this.box(s * 0.0066, y - 0.006, rear, 0.0068, 0.0128, 0.005, m, { b: 0.0006 }); if (this.fine) this.box(s * 0.006, y - 0.0035, rear + 0.0026, 0.0015, 0.0015, 0.0005, TRIT, { b: 0 }); });
    }
    // Коллиматор: корпус-рамка, стекло окна остаётся пустым, точка — ровно на оси
    reddot(z, y) {
      const Y = y + 0.033, B = BLACK; this.sight = Y; this.box(0, y + 0.004, z, 0.03, 0.01, 0.052, B, { b: 0.002 }); this.box(0, y + 0.011, z, 0.022, 0.008, 0.044, B, { b: 0.002 });
      this.place(0, Y, z, 0, Math.PI / 2, 0, () => { const R = (w, h, r) => [[-w, -h, r], [w, -h, r], [w, h, r], [-w, h, r]]; this.plate(R(0.0225, 0.0195, 0.007), 0.042, B, { keep: true, b: 0.002, holes: [R(0.0178, 0.0148, 0.005)] }); if (this.fine) this.both((s) => this.plate(R(0.0238, 0.0208, 0.008), 0.004, B, { x: s * 0.0195, b: 0.001, holes: [R(0.0178, 0.0148, 0.005)] })); });
      if (!this.fine) return; this.lathe([[0, 0.0075], [0.007, 0.0075], [0.007, 0]], B, { ax: 'x', x: 0.0225, y: Y - 0.004, z: z + 0.004, seg: 16 }); this.lathe([[0.007, 0.0048], [0.0074, 0.0048], [0.0074, 0]], PARK, { ax: 'x', x: 0.0225, y: Y - 0.004, z: z + 0.004, seg: 6, b: 0 }); this.lathe([[0, 0.005], [0.004, 0.005], [0.004, 0]], B, { ax: 'y', y: Y + 0.0195, z: z - 0.008, seg: 14 }); this.both((s) => this.box(-0.0228, Y - 0.004 + s * 0.005, z + 0.008, 0.003, 0.006, 0.01, GUM, { b: 0.001 })); this.box(-0.018, y + 0.003, z, 0.008, 0.006, 0.03, PARK, { b: 0.0015 }); this.screw(0.0155, y + 0.004, z - 0.016, 0.0034);
      this.ball(0, Y, z - 0.012, 0.0012, 0.0012, 0.0003, DOT, 10); if (!this.sets.lid) this.use('glass', () => { const q = this.b.n; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.v(a * 0.0178, Y + b * 0.0148, z - 0.0195, 0, 0, 1, LENS); this.quad(q, q + 1, q + 2, q + 3); });
    }
    // Оптическая труба: z — середина, r — радиус трубы, front/back — радиусы объектива и окуляра
    tubeScope(z, y, o) {
      const { r = 0.015, front = 0.023, back = 0.019, l0 = 0.1, l1 = 0.09, shade = 0 } = o, B = o.m || BLACK, z0 = z - l0 - shade, z1 = z + l1; this.sight = y;
      this.lathe([[z0 + 0.012 + shade, front - 0.004], [z0 + 0.004, front - 0.003], [z0, front - 0.0025], [z0, front], [z0 + 0.008, front], [z0 + 0.009, front - 0.001], [z - l0 * 0.72, front - 0.001], [z - l0 * 0.45, r], [z + l1 * 0.5, r], [z + l1 * 0.6, back], [z1 - 0.012, back], [z1 - 0.011, back + 0.001], [z1, back + 0.001], [z1, back - 0.0025], [z1 - 0.01, back - 0.004]], B, { y });
      this.lathe([[z0 + 0.011 + shade, 0], [z0 + 0.011 + shade, front - 0.003]], LENS, { y, b: 0 }); this.lathe([[z1 - 0.009, back - 0.003], [z1 - 0.009, 0]], EYE, { y, b: 0 }); if (!this.fine) return this.box(0, y + r, z, 0.02, 0.03, 0.022, B);
      const turret = (rz, h, rr = 0.0105) => this.place(0, y, z, 0, 0, rz, () => { this.lathe([[r - 0.004, rr * 0.8], [r + 0.003, rr * 0.8], [r + 0.003, rr], [r + h, rr], [r + h, rr * 0.5], [r + h - 0.001, 0]], B, { ax: 'y', y: 0, x: 0, seg: 18 }); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; this.box(Math.cos(a) * rr, r + h * 0.62, Math.sin(a) * rr, 0.0012, h * 0.5, 0.0016, B, { b: 0, ry: -a }); } this.box(0, r + 0.0045, rr, 0.0008, 0.002, 0.0006, INK, { b: 0 }); });
      turret(0, 0.019); turret(-Math.PI / 2, 0.015); if (o.focus) turret(Math.PI / 2, 0.013, 0.012); for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, d = z + l1 * 0.64; this.box(Math.cos(a) * back, y + Math.sin(a) * back, d + 0.007, 0.0016, 0.002, 0.013, GUM, { b: 0, rz: a }); } this.box(0, y + back + 0.002, z + l1 * 0.64 + 0.007, 0.004, 0.006, 0.011, B, { b: 0.001 }); this.lathe([[z - l0 * 0.72 - 0.004, front - 0.0005], [z - l0 * 0.72 - 0.003, front + 0.0002], [z - l0 * 0.72, front + 0.0002], [z - l0 * 0.72 + 0.001, front - 0.0012]], o.ring || PARK, { y, b: 0 });
    }
    clamp(z, y, base, r, m = BLACK) { const h = y - base; this.box(0, base + h * 0.42, z, 0.02, h * 0.84 - r * 0.4, 0.016, m, { b: 0.002 }); this.lathe([[z - 0.009, r - 0.001], [z - 0.009, r + 0.0042], [z + 0.009, r + 0.0042], [z + 0.009, r - 0.001]], m, { y }); this.both((s) => this.box(s * (r + 0.0035), y, z, 0.006, 0.008, 0.016, m, { b: 0.0014 })); if (this.fine) for (const d of [-0.004, 0.004]) this.both((s) => this.lathe([[0.003, 0.0022], [0.0055, 0.0022], [0.0055, 0]], SILVER, { ax: 'y', x: s * (r + 0.0035), y, z: z + d, seg: 6, b: 0 })); this.box(0, base + 0.004, z, 0.028, 0.009, 0.02, m, { b: 0.002 }); }
    scope3(z, y) { const Y = y + 0.033; this.tubeScope(z, Y, { r: 0.0155, front: 0.022, back: 0.0195, l0: 0.085, l1: 0.072 }); this.clamp(z - 0.026, Y, y, 0.0155); this.clamp(z + 0.026, Y, y, 0.0155); }
    silencer() { const y = this.bore, z = this.muzzle; this.lathe([[z - 0.13, 0.005], [z - 0.15, 0.0062], [z - 0.155, 0.009], [z - 0.155, 0.0165], [z - 0.15, 0.0195], [z + 0.008, 0.0195], [z + 0.012, 0.0165], [z + 0.026, 0.0165], [z + 0.028, 0.012], [z + 0.028, 0.006]], BLACK, { y }); this.lathe([[z - 0.131, 0], [z - 0.131, 0.0055]], HOLE, { y, b: 0 }); if (this.fine) { for (let i = 0; i < 5; i++) this.lathe([[z - 0.13 + i * 0.006, 0.0192], [z - 0.129 + i * 0.006, 0.0202], [z - 0.127 + i * 0.006, 0.0202], [z - 0.126 + i * 0.006, 0.0192]], PARK, { y, b: 0 }); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; this.box(Math.cos(a) * 0.0165, y + Math.sin(a) * 0.0165, z + 0.019, 0.002, 0.0025, 0.012, BLACK, { b: 0, rz: a }); } } this.muzzle = z - 0.155; }
    /* Прицел по обвесу: y — верх планки, z — место прицела; irons — свои мушка и целик, когда обвеса нет */
    optic(z, y, irons) { if (this.att === 'reddot') this.reddot(z, y); else if (this.att === 'scope') this.scope3(z, y); else irons(); }
    bipod(z, y, L, o = {}) { const down = o.down || 0; this.box(0, y, z, 0.034, 0.016, 0.024, BLACK, { b: 0.003 }); this.both((s) => { const c = Math.cos(down), q = Math.sin(down), x = s * (0.018 + down * 0.01), end = [s * (0.022 + L * 0.28 * q), y - L * q, z + L * c]; this.pipe([[x, y, z, 0.0062], [x + (end[0] - x) * 0.5, y + (end[1] - y) * 0.5, z + (end[2] - z) * 0.5, 0.0062]], PARK, this.fine ? 12 : 5); this.pipe([[x + (end[0] - x) * 0.48, y + (end[1] - y) * 0.48, z + (end[2] - z) * 0.48, 0.0044], [...end, 0.0044]], SILVER, this.fine ? 10 : 5); this.ball(...end, 0.009, 0.007, 0.011, GUM, this.fine ? 12 : 6); if (this.fine) this.pipe([[x, y, z - 0.002, 0.008], [x, y - 0.006 * q, z + 0.01, 0.008]], BLACK, 12); }); }
  }
  const e0 = (C) => C[C.length - 1];

  /* Чертежи. В каждом: формы, место магазина, прицел (top + h) и сведения для рук и движений:
   * left — что держит левая рука: [z, y, полуширина, полувысота]; out — куда уходит магазин [x, y, z, наклон]; grab — где его берёт рука;
   * rack — рукоятка затвора: [сторона, x, y, z, ход] */
  const OLIVE = 0x5c604a, SAND = 0x94876c;
  // Ползун затвора: щель на боку и рукоятка, которая ездит вместе с затвором
  const cocking = (k, s, x, y, z, travel, o = {}) => {
    k.rack = [s, x, y, z, travel]; if (!k.fine) return k.box(s * (x + 0.012), y, z, 0.024, 0.01, 0.012, PARK); if (o.slot !== false) k.box(s * x, y, z + travel / 2, 0.0014, 0.0075, travel + 0.016, HOLE, { b: 0 });
    k.use('bolt', () => { const L = o.len || 0.022; k.box(s * (x + 0.0015), y, z, 0.005, 0.0062, 0.02, SILVER, { b: 0.001 }); k.lathe(s > 0 ? [[0, 0.0035], [L * 0.35, 0.0035], [L * 0.45, 0.0056], [L, 0.0056], [L, 0]] : [[-L, 0], [-L, 0.0056], [-L * 0.45, 0.0056], [-L * 0.35, 0.0035], [0, 0.0035]], PARK, { ax: 'x', x: s * (x + 0.002), y, z, seg: 14 }); for (let i = 0; i < 4; i++) k.lathe(s > 0 ? [[0, 0.0052], [0.0006, 0.0061], [0.0014, 0.0061], [0.002, 0.0052]] : [[-0.002, 0.0052], [-0.0014, 0.0061], [-0.0006, 0.0061], [0, 0.0052]], BLACK, { ax: 'x', x: s * (x + 0.002 + L * 0.55 + i * 0.0026), y, z, seg: 12, b: 0 }); });
  };
  const butt = (k, z, y0, y1, w = 0.036, d = 0.016) => { k.plate([[z, y0, 0.006], [z + d, y0 + 0.004, 0.008], [z + d * 0.7, (y0 + y1) / 2, 0.06], [z + d, y1 - 0.003, 0.008], [z, y1, 0.004]], w, GUM, { r: 0.005, n: 2 }); if (k.fine) for (let i = 0; i < 7; i++) k.box(0, y0 + (y1 - y0) * (0.14 + i * 0.12), z + d * 0.72, w * 0.8, 0.003, d * 0.5, HOLE, { b: 0 }); };
  // Приклад на трубе: труба с зубцами, тело с отверстием под ремень, затылок
  const tubeStock = (k, m, z0 = 0.19, z1 = 0.325, o = {}) => {
    k.lathe([[0.116, 0], [0.116, 0.0185], [0.124, 0.0185], [0.124, 0.0145], [z1 - 0.02, 0.0145], [z1 - 0.02, 0]], BLACK, { y: 0.056 }); if (k.fine) for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; k.box(Math.cos(a) * 0.0185, 0.056 + Math.sin(a) * 0.0185, 0.12, 0.003, 0.005, 0.0082, HOLE, { b: 0, rz: a }); }
    k.plate([[z0, 0.07, 0.006], [z1, 0.074, 0.004], [z1, -0.062, 0.006], [z1 - 0.022, -0.066, 0.01], [z0 + 0.045, 0.008, 0.02], [z0 + 0.004, 0.028, 0.008]], 0.037, m, { r: 0.007, n: 3, holes: [[[z1 - 0.055, 0.008, 0.005], [z1 - 0.018, 0.012, 0.005], [z1 - 0.018, -0.034, 0.005]]] });
    butt(k, z1, -0.064, 0.074, 0.037); if (!k.fine) return; k.both((s) => { k.plate([[z0 + 0.012, 0.05, 0.004], [z1 - 0.012, 0.05, 0.004], [z1 - 0.012, 0.064, 0.004], [z0 + 0.012, 0.064, 0.004]], 0.004, m, { x: s * 0.019, b: 0.001 }); }); k.box(0, 0.022, z0 + 0.03, 0.02, 0.006, 0.03, BLACK, { b: 0.0015, rx: 0.25 }); k.pin(0.0185, 0.016, z1 - 0.06, 0.004);
  };
  const DRAW = {
    // ——— Автоматы
    kv74(k) {                                                                 // дерево и сталь: газовая трубка сверху, сильно изогнутый магазин
      const W = LUMBER(0x74482c), y = k.bore = 0.056;
      k.plate([[0.112, 0.003, 0.004], [0.114, 0.046], [-0.172, 0.05], [-0.176, 0.012, 0.004], [-0.15, 0.0]], 0.036, PARK, { b: 0.0018 }); k.plate([[0.102, 0.044], [0.098, 0.068, 0.014], [0.072, 0.0815, 0.01], [-0.1, 0.083, 0.004], [-0.112, 0.072, 0.004], [-0.112, 0.046]], 0.0345, BLUED, { r: 0.011, n: 4 });
      if (k.fine) { for (let i = 0; i < 5; i++) k.plate([[-0.082 + i * 0.034, 0.055], [-0.074 + i * 0.034, 0.055], [-0.074 + i * 0.034, 0.0845], [-0.082 + i * 0.034, 0.0845]], 0.0362, BLUED, { r: 0.011, n: 3 }); k.both((s) => { k.plate([[-0.15, 0.014, 0.003], [-0.095, 0.014, 0.003], [-0.095, 0.03, 0.003], [-0.15, 0.03, 0.003]], 0.0016, BLACK, { x: s * 0.0178, b: 0.0005 }); k.box(s * 0.0181, 0.0455, -0.03, 0.0012, 0.0022, 0.25, BLACK, { b: 0.0004 }); }); k.box(-0.0192, 0.026, 0.045, 0.004, 0.02, 0.075, PARK, { b: 0.0012 }); k.screw(0.0206, 0.03, 0.02, 0.003); k.screw(0.0206, 0.022, 0.068, 0.003); k.text('КВ-74', -1, 0.018, 0.017, -0.075, 0.0065); k.text('5204', -1, 0.018, 0.034, -0.145, 0.0042); }
      for (const [z, yy] of [[0.096, 0.02], [0.084, 0.034], [-0.16, 0.02], [-0.162, 0.038], [0.004, 0.011], [0.03, 0.011]]) k.pin(0.018, yy, z, 0.0028, PARK); k.loop(-0.0195, 0.03, 0.118);
      k.plate([[-0.17, 0.008, 0.004], [-0.17, 0.05], [-0.365, 0.052], [-0.378, 0.044, 0.006], [-0.382, 0.018, 0.008], [-0.3, 0.001, 0.05], [-0.2, 0.0, 0.02]], 0.046, W, { r: 0.013, n: 4, holes: [k.slot(-0.215, 0.047, 0.03, 0.007), k.slot(-0.262, 0.047, 0.03, 0.007), k.slot(-0.309, 0.047, 0.03, 0.007)] }); if (k.fine) k.both((s) => k.box(s * 0.0226, 0.026, -0.275, 0.0016, 0.006, 0.15, LUMBER(0x54321e), { b: 0.0005 }));
      k.lathe([[-0.342, 0.008], [-0.342, 0.0152], [-0.334, 0.0172], [-0.15, 0.0172], [-0.142, 0.0152], [-0.142, 0.008]], W, { y: 0.083 }); k.rod(-0.43, -0.34, 0.083, 0.0086, BLUED); if (k.fine) for (let i = 0; i < 4; i++) k.both((s) => k.lathe(s > 0 ? [[0, 0.0026], [0.0004, 0]] : [[-0.0004, 0], [0, 0.0026]], HOLE, { ax: 'x', x: s * 0.0086, y: 0.083, z: -0.418 + i * 0.016, seg: 8, b: 0 }));
      k.plate([[-0.366, 0.006, 0.004], [-0.366, 0.096, 0.004], [-0.386, 0.096, 0.004], [-0.396, 0.05, 0.02], [-0.392, 0.012, 0.004]], 0.03, PARK); k.plate([[-0.416, 0.046], [-0.428, 0.095, 0.006], [-0.45, 0.095, 0.006], [-0.47, 0.062, 0.02], [-0.47, 0.044]], 0.024, PARK); k.plate([[-0.15, 0.07], [-0.1, 0.07], [-0.1, 0.086], [-0.15, 0.093, 0.003]], 0.027, PARK); k.barrel(-0.66, -0.17, 0.0078); k.rod(-0.62, -0.38, 0.033, 0.0028, SILVER);
      k.plate([[-0.585, 0.045], [-0.545, 0.045], [-0.552, 0.085, 0.004], [-0.578, 0.085, 0.004]], 0.02, PARK, { holes: [k.round(-0.565, 0.074, 0.005)] });
      k.lathe([[-0.722, 0.0055], [-0.722, 0.0135], [-0.7, 0.0135], [-0.7, 0.011], [-0.69, 0.011], [-0.69, 0.0135], [-0.66, 0.0135], [-0.656, 0.0115], [-0.63, 0.0115], [-0.63, 0.007]], BLUED, {}); k.lathe([[-0.7205, 0], [-0.7205, 0.0062]], HOLE, { b: 0 }); if (k.fine) for (let i = 0; i < 2; i++) k.both((s) => k.box(s * 0.0125, y + 0.002, -0.679 + i * -0.0325, 0.005, 0.014, 0.011, HOLE, { b: 0 })); k.muzzle = -0.722;
      k.plate([[0.104, 0.045], [0.15, 0.037, 0.03], [0.352, 0.022, 0.004], [0.358, -0.094, 0.006], [0.344, -0.101, 0.008], [0.19, -0.034, 0.06], [0.104, 0.004]], 0.035, W, { r: 0.012, n: 4 }); k.plate([[0.354, 0.022, 0.003], [0.366, 0.02, 0.004], [0.37, -0.093, 0.004], [0.357, -0.096, 0.003]], 0.036, PARK); if (k.fine) { k.box(0, -0.036, 0.3715, 0.012, 0.03, 0.002, BLACK); k.loop(-0.02, -0.03, 0.27, 0.01); }
      k.grip(0.05, mt(0x4c2a1a, 0.42, 0, 0x6e4028, 0.3), { k: 0.96 }); k.trigger(-0.055, 0.026, 0.0, -0.036); k.box(0, -0.006, -0.066, 0.008, 0.026, 0.006, PARK, { rx: 0.3 });
      if (k.fine) { k.both((s) => k.pin(0.018, 0.022, 0.07, 0.006, PARK)); k.box(0.0198, 0.033, 0.022, 0.003, 0.009, 0.1, BLUED, { rx: -0.1 }); k.box(0.0222, 0.027, -0.026, 0.005, 0.006, 0.008, BLUED); k.box(0.0172, 0.058, -0.04, 0.0016, 0.014, 0.085, HOLE, { b: 0 }); k.use('bolt', () => { k.box(0.0165, 0.06, -0.035, 0.004, 0.011, 0.07, SILVER); k.pipe([[0.016, 0.06, -0.055, 0.004], [0.03, 0.06, -0.056, 0.0042], [0.037, 0.066, -0.058, 0.0048], [0.04, 0.073, -0.06, 0.003]], SILVER, 10); }); } else k.box(0.028, 0.06, -0.055, 0.024, 0.008, 0.01, PARK);
      k.rack = [1, 0.03, 0.062, -0.056, 0.055]; k.magazine(-0.1, 0.01, { len: 0.205, deep: 0.064, wide: 0.0265, curve: 1.0, lean: 0.06, m: mt(0x5c3424, 0.42, 0.02, 0x8a5238, 0.3), foot: mt(0x5a2e1c, 0.45, 0.02), ribs: 3 });
      k.optic(-0.01, 0.0925, () => k.irons(-0.565, -0.118, 0.0845, 0.03, { rtop: 0.088 })); if (k.att === 'reddot' || k.att === 'scope') { k.rail(-0.09, 0.07, 0.0835); k.plate([[-0.06, 0.03], [0.05, 0.03], [0.05, 0.088], [-0.06, 0.088]], 0.004, BLACK, { x: -0.0215, holes: [k.slot(-0.005, 0.06, 0.06, 0.02)] }); }
      k.left = [-0.285, 0.03, 0.024, 0.027]; k.out = [-0.02, -0.3, -0.05, -0.55]; k.grab = [0, -0.1, -0.125]; k.hang = false;
    },
    ar15s(k) {                                                                // современный карабин: гранёное цевьё с прорезями, раздвижной приклад
      const A = PAINT(0x555a61), G = POLY(0x44474c); k.bore = 0.057;
      k.plate([[0.116, 0.004, 0.006], [0.116, 0.044], [-0.178, 0.044], [-0.178, 0.0], [-0.07, 0.0, 0.006], [0.06, 0.0], [0.08, 0.004]], 0.036, A, { b: 0.0022 }); k.plate([[-0.18, 0.02, 0.004], [-0.18, -0.03, 0.005], [-0.084, -0.03, 0.005], [-0.078, 0.004, 0.012], [-0.07, 0.02]], 0.0405, A, { b: 0.0026 });
      k.plate([[0.118, 0.045], [0.118, 0.072, 0.006], [0.104, 0.081], [-0.181, 0.081], [-0.181, 0.045]], 0.0345, A, { b: 0.0045 }); k.hull(-0.45, -0.18, 0.058, 0.043, 0.047, 0.0125, A, { slots: 6, diag: true }); k.rail(-0.45, 0.108, 0.081);
      k.barrel(-0.61, -0.18, 0.0078); k.box(0, 0.062, -0.47, 0.018, 0.026, 0.022, PARK); k.hider(-0.655, 0.0115, 0.052); tubeStock(k, G);
      k.grip(0.05, G); k.trigger(-0.062, 0.024, 0.001, -0.033); k.port(0.018, 0.06, -0.05, 0.02, 0.056, { m: A }); cocking(k, -1, 0.0176, 0.0725, -0.135, 0.06); k.selector(0.018, 0.024, 0.045, 0.3);
      if (k.fine) { k.box(-0.0188, 0.028, -0.062, 0.003, 0.018, 0.008, PARK); k.box(-0.02, 0.036, -0.064, 0.0045, 0.009, 0.013, PARK, { b: 0.0015 }); k.button(1, 0.018, 0.02, -0.062, 0.0052); k.both((s) => k.plate([[-0.082, 0.008, 0.002], [-0.05, 0.008, 0.002], [-0.05, 0.032, 0.002], [-0.056, 0.032], [-0.056, 0.014], [-0.082, 0.014]], 0.002, A, { x: s * 0.0186, b: 0.0006 })); for (const [z, y] of [[0.1, 0.03], [-0.16, 0.03], [0.0, 0.02], [0.028, 0.03]]) k.pin(0.0185, y, z, 0.0032); k.text('С-5', -1, 0.0205, -0.012, -0.155, 0.012); k.text('5,56'.replace(',', '-'), -1, 0.0182, 0.034, 0.066, 0.004); k.lathe([[0.03, 0], [0.03, 0.006], [0.062, 0.0065], [0.066, 0.005], [0.066, 0]], A, { x: 0.02, y: 0.064 }); for (let i = 0; i < 5; i++) k.box(0, -0.0305, -0.17 + i * 0.019, 0.034, 0.0014, 0.005, A, { b: 0.0005 }); k.box(0, 0.0785, 0.121, 0.034, 0.008, 0.01, PARK, { b: 0.002 }); k.loop(-0.021, 0.046, 0.128); }
      k.magazine(-0.128, 0.01, { len: 0.205, deep: 0.062, wide: 0.025, curve: 0.34, lean: 0.08, m: POLY(0x3c3f43), ribs: 2, bars: 6, window: true });
      k.optic(-0.02, 0.09, () => k.irons(-0.42, 0.075, 0.09, 0.027, { ring: true })); k.left = [-0.315, 0.052, 0.0225, 0.026]; k.out = [-0.02, -0.32, 0.03, -0.35]; k.grab = [0, -0.1, -0.145];
    },
    grom(k) {                                                                 // тяжёлая винтовка: песочная, прямой широкий магазин, рамный приклад
      const S = PAINT(SAND), P = POLY(0x877a60), D = POLY(0x3a3c40); k.bore = 0.06;
      k.plate([[0.12, 0.002, 0.006], [0.12, 0.05], [-0.19, 0.05], [-0.19, -0.014, 0.004], [-0.096, -0.014, 0.004], [-0.086, 0.0, 0.006]], 0.041, D, { b: 0.0024 }); k.plate([[0.124, 0.05], [0.124, 0.086, 0.01], [-0.5, 0.086], [-0.5, 0.062, 0.006], [-0.48, 0.05]], 0.042, S, { b: 0.006, holes: Array.from({ length: 6 }, (_, i) => k.slot(-0.232 - i * 0.042, 0.068, 0.026, 0.011)) });
      k.plate([[-0.19, 0.016, 0.004], [-0.19, 0.052], [-0.46, 0.052], [-0.46, 0.026, 0.01], [-0.44, 0.016, 0.006]], 0.047, P, { r: 0.009, n: 3 }); if (k.fine) for (let i = 0; i < 9; i++) k.both((s) => k.box(s * 0.0235, 0.034, -0.215 - i * 0.026, 0.003, 0.024, 0.012, P, { b: 0.0012 }));
      k.rail(-0.5, 0.115, 0.086); k.barrel(-0.64, -0.4, 0.0098, BLUED, { r1: 0.0115 }); k.plate([[-0.53, 0.046], [-0.5, 0.046], [-0.5, 0.09, 0.004], [-0.53, 0.09, 0.004]], 0.026, PARK); k.rod(-0.545, -0.53, 0.08, 0.007, SILVER); k.brake(-0.715, 0.075, 0.03, 0.026, BLACK, 3);
      k.plate([[0.12, 0.074, 0.004], [0.33, 0.07, 0.006], [0.338, -0.078, 0.01], [0.318, -0.085, 0.01], [0.15, 0.002, 0.03], [0.12, 0.006]], 0.036, P, { keep: true, r: 0.008, n: 3, holes: [[[0.165, 0.036, 0.01], [0.3, 0.036, 0.01], [0.306, -0.05, 0.012]]] }); k.plate([[0.17, 0.068], [0.19, 0.09, 0.01], [0.285, 0.09, 0.01], [0.3, 0.068]], 0.03, D, { r: 0.009, n: 3 }); butt(k, 0.334, -0.084, 0.07, 0.037, 0.02);
      k.grip(0.052, D, { k: 1.03 }); k.trigger(-0.068, 0.026, 0.0, -0.036); k.port(0.0212, 0.067, -0.05, 0.023, 0.07, { m: S }); cocking(k, -1, 0.0212, 0.077, -0.16, 0.07, { len: 0.026 }); k.selector(0.0206, 0.024, 0.045, 0.7);
      if (k.fine) { k.box(-0.0215, 0.03, -0.075, 0.004, 0.022, 0.011, PARK); for (const [z, y] of [[0.1, 0.03], [-0.175, 0.034], [0.006, 0.018], [0.03, 0.028]]) k.pin(0.021, y, z, 0.0036); k.text('ГРОМ-3', -1, 0.0212, 0.0575, 0.03, 0.009, mt(0x4a4032, 0.7, 0)); k.screw(0.0212, 0.068, 0.1, 0.0045); k.screw(0.0212, 0.068, -0.2, 0.0045); k.loop(-0.024, 0.03, -0.47); k.loop(-0.019, 0.02, 0.15, 0.01); k.pin(0.0155, 0.078, 0.215, 0.005, PARK); k.pin(0.0155, 0.078, 0.26, 0.005, PARK); }
      k.magazine(-0.143, 0.01, { len: 0.155, deep: 0.082, wide: 0.031, curve: 0, lean: 0.1, m: PAINT(0x3a3c40), ribs: 2, bars: 3, round: 0.0062 });
      k.optic(-0.02, 0.095, () => k.irons(-0.47, 0.085, 0.095, 0.027, { ring: true })); k.left = [-0.315, 0.034, 0.0245, 0.022]; k.out = [-0.02, -0.3, 0.04, -0.4]; k.grab = [0, -0.07, -0.155];
    },
    bulat(k) {                                                                // буллпап: магазин за рукояткой, цельный корпус, короткий ствол
      const P = POLY(0x4c5144), D = POLY(0x34373a); k.bore = 0.058;
      k.plate([[-0.26, 0.03, 0.01], [-0.25, 0.08, 0.008], [-0.06, 0.088], [0.1, 0.092, 0.04], [0.2, 0.084, 0.06], [0.325, 0.078, 0.008], [0.33, -0.058, 0.01], [0.235, -0.046, 0.012], [0.225, -0.004, 0.01], [0.13, -0.006, 0.012], [0.118, 0.004, 0.01], [0.03, 0.004], [-0.06, 0.004, 0.02], [-0.1, 0.018, 0.02], [-0.24, 0.018, 0.008]], 0.046, P, { r: 0.0115, n: 4, holes: [k.slot(-0.212, 0.058, 0.034, 0.012), k.slot(-0.164, 0.058, 0.034, 0.012), k.slot(-0.116, 0.058, 0.034, 0.012)] });
      k.plate([[0.126, 0.01], [0.13, -0.03, 0.005], [0.222, -0.036, 0.005], [0.228, 0.01]], 0.0415, D, { b: 0.003 }); butt(k, 0.327, -0.06, 0.078, 0.042, 0.016); k.plate([[-0.235, 0.078], [-0.225, 0.1], [0.085, 0.1], [0.11, 0.084]], 0.02, D, { b: 0.0015, holes: [k.slot(-0.16, 0.0925, 0.05, 0.007), k.slot(-0.09, 0.0935, 0.05, 0.005)] }); k.rail(-0.225, 0.085, 0.1);
      k.barrel(-0.36, -0.24, 0.0085); k.lathe([[-0.285, 0.01], [-0.285, 0.0165], [-0.24, 0.0185], [-0.24, 0]], BLACK, {}); k.hider(-0.405, 0.012, 0.052); k.grip(0.024, P, { k: 0.95, pad: D }); k.trigger(-0.082, 0.0, 0.014, -0.032, { m: P });
      cocking(k, -1, 0.0228, 0.075, -0.17, 0.062, { len: 0.024 }); k.port(0.0228, 0.06, 0.15, 0.022, 0.058, { m: D }); k.selector(0.0228, 0.022, 0.026, 0.4);
      if (k.fine) { k.both((s) => { k.plate([[0.1, 0.026, 0.01], [0.3, 0.02, 0.01], [0.3, 0.058, 0.012], [0.235, 0.066, 0.012], [0.1, 0.034, 0.01]], 0.003, P, { x: s * 0.0228, b: 0.001 }); k.plate([[0.235, -0.03, 0.006], [0.305, -0.04, 0.006], [0.308, 0.006, 0.006], [0.24, 0.006, 0.006]], 0.002, D, { x: s * 0.0228, b: 0.0008 }); for (let i = 0; i < 6; i++) k.box(s * 0.023, -0.03 + i * 0.006, 0.272, 0.0024, 0.0024, 0.05, D, { b: 0.0006 }); for (let i = 0; i < 5; i++) k.box(s * 0.021, 0.029, -0.225 + i * 0.03, 0.006, 0.013, 0.014, D, { b: 0.001 }); }); for (const [z, y] of [[0.31, 0.064], [0.118, 0.074], [-0.04, 0.022], [0.09, 0.02], [-0.076, 0.074]]) k.screw(0.0228, y, z, 0.0042); k.text('Б-7', -1, 0.0245, 0.044, 0.16, 0.011); k.box(-0.021, -0.01, 0.116, 0.008, 0.02, 0.01, PARK); k.loop(-0.0245, 0.056, 0.304); k.loop(-0.0245, 0.032, -0.246); }
      k.magazine(0.176, -0.006, { len: 0.19, deep: 0.064, wide: 0.026, curve: 0.55, lean: 0.05, m: POLY(0x34373a), ribs: 2, bars: 6 });
      k.optic(-0.03, 0.109, () => k.irons(-0.205, 0.06, 0.109, 0.026, { ring: true })); k.left = [-0.165, 0.046, 0.023, 0.03]; k.out = [-0.03, -0.3, 0.06, 0.4]; k.grab = [0, -0.1, 0.168]; k.far = 0.55;
    },
    sekach(k) {                                                               // тяжёлый автомат: кожух ствола в круглых отверстиях, толстый изогнутый магазин
      const A = PAINT(0x565d66), B = POLY(0x5c4c3a), D = POLY(0x33363a); k.bore = 0.06;
      k.plate([[0.13, 0.0, 0.006], [0.13, 0.072, 0.014], [0.116, 0.086, 0.006], [-0.2, 0.086], [-0.2, 0.03], [-0.184, -0.006, 0.006], [-0.08, -0.006, 0.006], [-0.066, 0.0]], 0.044, A, { b: 0.0055 }); k.hull(-0.5, -0.2, 0.06, 0.05, 0.05, 0.0146, PARK, { slots: 10, cut: 0.0125, diag: true }); k.rail(-0.5, 0.11, 0.0855);
      k.barrel(-0.66, -0.2, 0.0115); k.lathe([[-0.52, 0.012], [-0.52, 0.0195], [-0.5, 0.0235], [-0.49, 0.0235]], BLACK, {}); k.lathe([[-0.735, 0.006], [-0.737, 0.0105], [-0.732, 0.0165], [-0.69, 0.0165], [-0.685, 0.0135], [-0.655, 0.0135], [-0.655, 0]], BLACK, {}); k.lathe([[-0.7365, 0], [-0.7365, 0.0065]], HOLE, { b: 0 }); if (k.fine) for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const a = (j / 6) * 6.283 + 0.52; k.box(Math.cos(a) * 0.0158, k.bore + Math.sin(a) * 0.0158, -0.7 - i * 0.0105, 0.003, 0.009, 0.0055, HOLE, { b: 0, rz: a }); } k.muzzle = -0.737;
      k.plate([[-0.36, 0.036], [-0.255, 0.036], [-0.262, -0.006, 0.012], [-0.29, -0.052, 0.012], [-0.318, -0.052, 0.01], [-0.35, 0.02, 0.02]], 0.034, B, { r: 0.0105, n: 4 }); if (k.fine) for (let i = 0; i < 5; i++) k.both((s) => k.box(s * 0.017, 0.004 - i * 0.009, -0.3, 0.002, 0.004, 0.034, B, { b: 0.0008, rx: -0.2 }));
      k.plate([[0.13, 0.07, 0.004], [0.345, 0.062, 0.006], [0.352, -0.086, 0.01], [0.32, -0.092, 0.012], [0.22, -0.016, 0.03], [0.13, 0.008, 0.006]], 0.042, B, { r: 0.012, n: 4 }); k.plate([[0.155, 0.066], [0.165, 0.08, 0.006], [0.325, 0.076, 0.006], [0.335, 0.06]], 0.034, D, { r: 0.006, n: 2 }); butt(k, 0.348, -0.09, 0.062, 0.043, 0.02); k.box(0, 0.03, 0.13, 0.046, 0.05, 0.012, PARK, { b: 0.002 });
      k.grip(0.056, B, { k: 1.04, pad: D }); k.trigger(-0.064, 0.03, 0.0, -0.037); k.port(0.0222, 0.066, -0.045, 0.024, 0.07, { m: A }); cocking(k, -1, 0.0222, 0.074, -0.15, 0.07, { len: 0.028 }); k.selector(0.0222, 0.022, 0.05, 0.2);
      if (k.fine) { k.both((s) => { k.plate([[-0.19, 0.016, 0.004], [-0.075, 0.016, 0.004], [-0.075, 0.05, 0.004], [-0.19, 0.05, 0.004]], 0.0022, A, { x: s * 0.0222, b: 0.0008 }); k.box(s * 0.0212, 0.036, 0.24, 0.003, 0.004, 0.13, D, { b: 0.001, rx: 0.08 }); }); k.text('СК-12', -1, 0.0236, 0.026, -0.168, 0.0125); for (const [z, y] of [[0.112, 0.022], [0.112, 0.066], [-0.19, 0.072], [-0.004, 0.016], [0.02, 0.034]]) k.screw(0.0222, y, z, 0.0042); k.box(-0.024, 0.0, -0.07, 0.005, 0.024, 0.01, PARK); k.loop(-0.026, 0.05, -0.47); k.loop(-0.022, -0.03, 0.31, 0.01); }
      k.magazine(-0.132, 0.004, { len: 0.19, deep: 0.08, wide: 0.032, curve: 0.72, lean: 0.05, m: PAINT(0x3a3e44), ribs: 3, bars: 5, round: 0.006 });
      k.optic(-0.02, 0.0945, () => k.irons(-0.475, 0.085, 0.0945, 0.028)); k.left = [-0.4, 0.056, 0.0255, 0.027]; k.out = [-0.02, -0.32, -0.03, -0.5]; k.grab = [0, -0.1, -0.15];
    },
    kaskad(k) {                                                               // винтовка с отсечкой: сквозная дуга сверху, тонкий ствол, рамный приклад
      const P = POLY(0x56616a), D = POLY(0x383c42); k.bore = 0.05;
      k.plate([[0.13, 0.0, 0.006], [0.14, 0.05, 0.01], [0.12, 0.072, 0.01], [-0.19, 0.072], [-0.2, 0.06, 0.006], [-0.2, 0.0, 0.006], [-0.184, -0.02, 0.006], [-0.094, -0.02, 0.006], [-0.08, 0.0, 0.008]], 0.042, P, { r: 0.007, n: 3 });
      k.plate([[-0.2, 0.012, 0.004], [-0.2, 0.07], [-0.42, 0.064, 0.02], [-0.47, 0.055, 0.008], [-0.465, 0.03, 0.01], [-0.42, 0.014, 0.02]], 0.04, P, { r: 0.01, n: 3, holes: Array.from({ length: 5 }, (_, i) => [[-0.24 - i * 0.04, 0.034, 0.003], [-0.222 - i * 0.04, 0.034, 0.003], [-0.232 - i * 0.04, 0.054, 0.003], [-0.25 - i * 0.04, 0.054, 0.003]]) });
      k.plate([[-0.235, 0.068], [-0.19, 0.118, 0.02], [0.075, 0.118, 0.02], [0.118, 0.068]], 0.024, P, { keep: true, r: 0.004, n: 2, holes: [[[-0.19, 0.074, 0.008], [0.07, 0.074, 0.008], [0.05, 0.103, 0.012], [-0.168, 0.103, 0.012]]] }); k.rail(-0.17, 0.055, 0.117);
      k.barrel(-0.66, -0.3, 0.0072); k.lathe([[-0.5, 0.008], [-0.5, 0.0125], [-0.46, 0.0155], [-0.46, 0]], BLACK, {}); k.box(0, 0.06, -0.55, 0.017, 0.034, 0.022, PARK); k.hider(-0.725, 0.0105, 0.07, BLACK, 4);
      k.plate([[0.13, 0.06, 0.006], [0.34, 0.058, 0.006], [0.344, -0.07, 0.01], [0.322, -0.076, 0.01], [0.13, 0.002, 0.006]], 0.03, D, { keep: true, r: 0.007, n: 3, holes: [[[0.158, 0.042, 0.008], [0.318, 0.042, 0.008], [0.318, -0.046, 0.008], [0.158, 0.014, 0.01]]] }); butt(k, 0.338, -0.074, 0.06, 0.034, 0.016); k.lathe([[0, 0], [0, 0.009], [0.064, 0.009], [0.064, 0]], PARK, { ax: 'y', x: -0.017, y: -0.001, z: 0.136, seg: k.fine ? 14 : 6 });
      k.grip(0.05, D); k.trigger(-0.066, 0.024, 0.0, -0.036, { m: P }); k.port(0.021, 0.044, -0.045, 0.02, 0.06, { m: D }); cocking(k, -1, 0.0205, 0.06, -0.15, 0.06); k.selector(0.021, 0.022, 0.05, 0.9);
      if (k.fine) { k.text('К-3', -1, 0.021, 0.026, -0.17, 0.015); for (let i = 0; i < 3; i++) k.box(-0.0213, 0.018, -0.052 + i * 0.008, 0.0008, 0.011, 0.0032, INK, { b: 0 }); k.both((s) => { k.box(s * 0.0205, 0.006, -0.02, 0.002, 0.004, 0.17, D, { b: 0.0008 }); k.box(s * 0.0195, 0.06, -0.33, 0.003, 0.004, 0.2, D, { b: 0.0008 }); }); for (const [z, y] of [[0.118, 0.02], [0.1, 0.058], [-0.186, 0.05], [0.004, 0.02]]) k.screw(0.021, y, z, 0.0038); k.box(-0.0215, -0.008, -0.088, 0.005, 0.02, 0.009, PARK); k.loop(-0.022, 0.035, -0.455); }
      k.magazine(-0.138, 0.002, { len: 0.18, deep: 0.058, wide: 0.0255, curve: 0.16, lean: 0.14, m: mt(0x7c7466, 0.3, 0.05, 0x9c9484, 0.22), ribs: 2, window: true, foot: D });
      k.optic(-0.04, 0.126, () => k.irons(-0.155, 0.04, 0.126, 0.022)); k.left = [-0.32, 0.04, 0.021, 0.026]; k.out = [-0.02, -0.3, 0.02, -0.35]; k.grab = [0, -0.09, -0.155];
    },

    // ——— Пистолеты-пулемёты
    vihr(k) {                                                                 // круглая коробка, трубка взвода над стволом, приклад из двух прутков
      const D = POLY(0x3a3c40); k.bore = 0.052;
      k.lathe([[-0.205, 0], [-0.205, 0.021], [0.09, 0.021], [0.1, 0.018], [0.1, 0]], BLUED, { y: 0.058 }); k.plate([[0.1, 0.0, 0.006], [0.1, 0.052], [-0.2, 0.052], [-0.2, 0.026], [-0.13, 0.012, 0.01], [-0.125, -0.022, 0.004], [-0.078, -0.022, 0.004], [-0.072, 0.0, 0.006]], 0.035, BLUED, { b: 0.0022 }); k.rod(-0.335, -0.2, 0.08, 0.0098, BLUED); k.lathe([[-0.34, 0], [-0.34, 0.011], [-0.328, 0.011], [-0.328, 0.009]], BLUED, { y: 0.08 });
      k.plate([[-0.2, 0.012, 0.006], [-0.2, 0.068], [-0.325, 0.068, 0.006], [-0.335, 0.05, 0.01], [-0.33, 0.026, 0.01], [-0.3, 0.01, 0.02]], 0.043, D, { r: 0.0135, n: 4 }); if (k.fine) for (let i = 0; i < 9; i++) k.both((s) => k.box(s * 0.0212, 0.036, -0.215 - i * 0.0125, 0.0026, 0.03, 0.006, D, { b: 0.0009 }));
      k.barrel(-0.375, -0.3, 0.0078); k.lathe([[-0.382, 0.004], [-0.382, 0.0095], [-0.372, 0.0095], [-0.372, 0.0115], [-0.36, 0.0115], [-0.36, 0.007]], BLACK, {}); k.muzzle = -0.382; k.grip(0.044, D, { w: 0.032 }); k.trigger(-0.05, 0.022, 0.0, -0.034);
      cocking(k, -1, 0.0085, 0.082, -0.3, 0.07, { len: 0.026 }); k.port(0.0205, 0.062, -0.05, 0.017, 0.045, { m: BLUED, deflect: false }); k.selector(0.018, 0.02, 0.042, 0.6);
      if (k.fine) { k.both((s) => { k.plate([[-0.06, 0.02, 0.003], [0.08, 0.02, 0.003], [0.08, 0.036, 0.003], [-0.06, 0.036, 0.003]], 0.0016, BLUED, { x: s * 0.0178, b: 0.0005 }); k.pin(0.018, 0.012, 0.085, 0.0036); }); for (const z of [-0.18, -0.1, 0.07]) k.lathe([[z, 0.0208], [z + 0.001, 0.0222], [z + 0.007, 0.0222], [z + 0.008, 0.0208]], BLUED, { y: 0.058 }); k.text('В-9', -1, 0.0186, 0.0235, -0.04, 0.009); k.box(0, -0.012, -0.07, 0.014, 0.022, 0.006, PARK); k.loop(-0.023, 0.03, -0.325); }
      k.both((s) => k.pipe([[s * 0.0215, 0.05, 0.04, 0.0044], [s * 0.0215, 0.05, 0.265, 0.0044]], SILVER, k.fine ? 10 : 4)); k.box(0, 0.052, 0.1, 0.05, 0.03, 0.014, BLUED, { b: 0.003 }); k.plate([[0.262, 0.074, 0.006], [0.282, 0.076, 0.008], [0.29, -0.05, 0.01], [0.276, -0.058, 0.006], [0.262, 0.02, 0.03]], 0.036, GUM, { r: 0.008, n: 3 });
      k.magazine(-0.102, 0.0, { len: 0.185, deep: 0.034, wide: 0.0235, curve: 0.62, lean: 0.1, m: PARK, ribs: 1, bars: 0, round: 0.0047 }); const top = 0.079;
      if (k.att === 'reddot' || k.att === 'scope') k.rail(-0.09, 0.07, top); k.optic(-0.01, top + 0.009, () => { k.sight = 0.109; k.box(0, 0.094, -0.318, 0.0028, 0.03, 0.005, SILVER, { b: 0.0003 }); if (k.fine) { k.box(0, 0.1075, -0.3152, 0.0015, 0.0015, 0.0006, TRIT, { b: 0 }); k.lathe([[-0.325, 0.0125], [-0.325, 0.0145], [-0.311, 0.0145], [-0.311, 0.0125], [-0.325, 0.0125]], BLUED, { y: 0.109 }); k.lathe([[0.062, 0.0062], [0.061, 0.007], [0.061, 0.0115], [0.071, 0.0115], [0.071, 0.007], [0.07, 0.0062], [0.062, 0.0062]], BLUED, { y: 0.109 }); } k.box(0, 0.0905, -0.318, 0.014, 0.014, 0.018, BLUED); k.box(0, 0.088, 0.066, 0.018, 0.022, 0.022, BLUED); });
      k.left = [-0.262, 0.04, 0.0225, 0.028]; k.out = [-0.02, -0.28, -0.08, -0.6]; k.grab = [0, -0.1, -0.125];
    },
    shmel(k) {                                                                // угловатый корпус, прямой толстый магазин, передняя рукоятка
      const P = POLY(OLIVE), D = POLY(0x34363a); k.bore = 0.052;
      k.plate([[0.11, 0.0, 0.006], [0.11, 0.076, 0.008], [-0.22, 0.076, 0.006], [-0.235, 0.064, 0.004], [-0.235, 0.022, 0.006], [-0.15, 0.014], [-0.145, -0.03, 0.005], [-0.078, -0.03, 0.005], [-0.07, 0.0, 0.008]], 0.047, P, { b: 0.0055 }); k.rail(-0.22, 0.09, 0.076); k.lathe([[-0.3, 0.005], [-0.3, 0.0125], [-0.27, 0.0125], [-0.27, 0.0155], [-0.232, 0.0155], [-0.232, 0]], BLACK, {}); k.lathe([[-0.299, 0], [-0.299, 0.0062]], HOLE, { b: 0 }); if (k.fine) for (let i = 0; i < 3; i++) k.lathe([[-0.264 + i * 0.01, 0.015], [-0.263 + i * 0.01, 0.0168], [-0.259 + i * 0.01, 0.0168], [-0.258 + i * 0.01, 0.015]], BLACK, { b: 0 }); k.muzzle = -0.3;
      k.plate([[-0.222, 0.018], [-0.18, 0.018], [-0.178, -0.004, 0.01], [-0.184, -0.076, 0.01], [-0.216, -0.076, 0.01], [-0.222, -0.004, 0.01]], 0.03, D, { r: 0.012, n: 4 }); if (k.fine) for (let i = 0; i < 6; i++) k.box(0, -0.012 - i * 0.0098, -0.2, 0.0312, 0.0042, 0.034, D, { b: 0.0016 });
      k.grip(0.048, D, { w: 0.033 }); k.trigger(-0.055, 0.024, 0.0, -0.036, { m: P }); cocking(k, -1, 0.0236, 0.062, -0.17, 0.06, { len: 0.024 }); k.port(0.0236, 0.05, -0.045, 0.022, 0.05, { m: D }); k.selector(0.0236, 0.02, 0.045, 0.2);
      if (k.fine) { k.both((s) => { for (let i = 0; i < 5; i++) k.box(s * 0.023, 0.045, -0.21 + i * 0.011, 0.004, 0.026, 0.005, HOLE, { b: 0 }); k.plate([[-0.14, 0.03, 0.004], [0.09, 0.03, 0.004], [0.09, 0.036, 0.002], [-0.14, 0.036, 0.002]], 0.0026, P, { x: s * 0.0236, b: 0.0008 }); k.plate([[-0.14, -0.024, 0.003], [-0.083, -0.024, 0.003], [-0.083, 0.014, 0.003], [-0.14, 0.014, 0.003]], 0.002, P, { x: s * 0.0236, b: 0.0008 }); }); k.text('Ш-45', -1, 0.0236, 0.0405, -0.01, 0.012); for (const [z, y] of [[0.095, 0.014], [0.095, 0.064], [-0.16, 0.024], [0.0, 0.016]]) k.screw(0.0236, y, z, 0.0044); k.box(0, -0.018, -0.068, 0.02, 0.026, 0.006, PARK); k.loop(-0.0255, 0.05, 0.1); }
      k.box(0, 0.046, 0.117, 0.036, 0.05, 0.014, PARK, { b: 0.002 }); k.plate([[0.122, 0.068, 0.006], [0.318, 0.068, 0.008], [0.322, -0.058, 0.012], [0.298, -0.064, 0.01], [0.122, 0.03, 0.006]], 0.026, D, { keep: true, r: 0.007, n: 3, holes: [[[0.15, 0.052, 0.006], [0.296, 0.052, 0.008], [0.296, -0.036, 0.01], [0.15, 0.038, 0.004]]] }); butt(k, 0.316, -0.062, 0.068, 0.034, 0.014);
      k.magazine(-0.112, -0.006, { len: 0.185, deep: 0.046, wide: 0.031, curve: 0, lean: 0.03, m: PAINT(0x3a3c40), ribs: 2, bars: 4, round: 0.006, window: true });
      k.optic(-0.02, 0.085, () => k.irons(-0.2, 0.07, 0.085, 0.026, { ring: true })); k.left = [-0.2, -0.034, 0.0155, 0.02, 'post']; k.out = [-0.02, -0.3, 0.02, -0.3]; k.grab = [0, -0.11, -0.115];
    },
    osa(k) {                                                                  // плоский магазин лежит сверху вдоль ствола, приклад-корпус с окном под большой палец
      const P = POLY(0x565b62), D = POLY(0x303236), Y = mt(0xc89a3c, 0.5, 0.05); k.bore = 0.05;
      k.plate([[-0.235, 0.03, 0.01], [-0.225, 0.07, 0.006], [0.11, 0.07], [0.125, 0.098, 0.012], [0.185, 0.102, 0.03], [0.25, 0.082, 0.01], [0.256, -0.048, 0.014], [0.2, -0.066, 0.02], [0.12, -0.06, 0.02], [0.088, -0.02, 0.02], [0.03, 0.004, 0.01], [-0.07, 0.004, 0.012], [-0.1, -0.03, 0.012], [-0.15, -0.03, 0.014], [-0.18, 0.006, 0.02], [-0.225, 0.014, 0.01]], 0.05, P, { keep: true, r: 0.012, n: 4, holes: [[[0.092, 0.03, 0.012], [0.19, 0.04, 0.016], [0.19, -0.028, 0.018], [0.125, -0.03, 0.02]]] });
      k.grip(0.03, D, { k: 0.93, w: 0.034 }); k.trigger(-0.08, 0.008, 0.004, -0.032, { m: P }); butt(k, 0.25, -0.052, 0.084, 0.044, 0.014); k.barrel(-0.3, -0.22, 0.0085); k.lathe([[-0.33, 0.0045], [-0.33, 0.0115], [-0.295, 0.0115], [-0.29, 0.014], [-0.23, 0.0165], [-0.23, 0]], BLACK, {}); k.lathe([[-0.329, 0], [-0.329, 0.0056]], HOLE, { b: 0 }); k.muzzle = -0.33;
      k.plate([[-0.235, 0.064], [-0.232, 0.116, 0.008], [-0.204, 0.116, 0.008], [-0.196, 0.064]], 0.022, D, { b: 0.002 }); k.plate([[0.112, 0.07], [0.118, 0.118, 0.006], [0.2, 0.118, 0.01], [0.222, 0.084]], 0.026, D, { b: 0.002 }); k.rail(0.118, 0.19, 0.1175);
      if (k.fine) { k.both((s) => { k.box(s * 0.0247, 0.046, -0.05, 0.003, 0.004, 0.3, Y, { b: 0.0008 }); for (let i = 0; i < 5; i++) k.box(s * 0.0235, 0.034, -0.205 + i * 0.014, 0.005, 0.016, 0.007, HOLE, { b: 0, rx: 0.3 }); k.plate([[0.2, -0.04, 0.006], [0.238, -0.036, 0.006], [0.238, 0.06, 0.006], [0.2, 0.06, 0.006]], 0.002, D, { x: s * 0.0248, b: 0.0007 }); k.box(s * 0.012, 0.073, 0.09, 0.012, 0.012, 0.022, D, { b: 0.003 }); }); k.text('О-57', -1, 0.0252, 0.054, 0.03, 0.01); for (const [z, y] of [[0.075, 0.056], [-0.1, 0.03], [0.232, 0.072], [-0.216, 0.056], [0.03, 0.022]]) k.screw(0.025, y, z, 0.0042); k.loop(-0.027, 0.03, 0.23); k.loop(-0.027, 0.02, -0.19); }
      cocking(k, -1, 0.0248, 0.06, -0.15, 0.05); k.selector(0.025, 0.016, 0.026, 0.3);
      const L = k.own ? 0.33 : 0.305, H = k.own ? 0.036 : 0.024, z0 = -0.19, G = mt(0x8a6a34, 0.24, 0.05, 0xb08a4c, 0.18);
      k.use('mag', () => { k.plate([[z0, 0.0735, 0.004], [z0 + L - 0.012, 0.0735, 0.004], [z0 + L - 0.012, 0.0735 + H, 0.006], [z0, 0.0735 + H, 0.006]], 0.041, G, { r: 0.005, n: 2 }); k.box(0, 0.0735 + H / 2, z0 + 0.008, 0.044, H + 0.003, 0.018, D, { b: 0.003 }); k.box(0, 0.0735 + H / 2, z0 + L - 0.034, 0.044, H + 0.003, 0.05, D, { b: 0.004 }); if (!k.fine) return; for (let i = 0; i < 23; i++) { const z = z0 + 0.022 + i * 0.0096; k.both((s) => k.lathe(s > 0 ? [[0, 0.0037], [0.0006, 0]] : [[-0.0006, 0], [0, 0.0037]], BRASSY, { ax: 'x', x: s * 0.0205, y: 0.0735 + H * 0.5, z, seg: 8, b: 0 })); k.box(0, 0.0735 + H + 0.0002, z, 0.03, 0.0008, 0.0068, BRASSY, { b: 0 }); } for (let i = 0; i < 4; i++) k.both((s) => k.box(s * 0.0205, 0.0735 + H / 2, z0 + 0.06 + i * 0.055, 0.002, H * 0.9, 0.004, G, { b: 0.0008 })); k.box(0, 0.0735 + H, z0 + L - 0.034, 0.026, 0.003, 0.03, GUM, { b: 0.001 }); });
      if (k.att === 'reddot') k.reddot(0.14, 0.1265); else if (k.att === 'scope') k.scope3(0.15, 0.1265); else { k.irons(-0.217, 0.165, 0.116, 0.031, { rtop: 0.1265 }); }
      k.top = true; k.left = [-0.125, -0.006, 0.024, 0.026]; k.out = [-0.16, 0.06, 0.12, 0.35]; k.grab = [-0.022, 0.088, -0.02]; k.eye = -0.42; k.step = -0.08;
    },
    strizh(k) {                                                               // крошечный короб: магазин в рукоятке, складной приклад из проволоки, петля под руку
      const A = PAINT(0x595d64), D = POLY(0x303236); k.bore = 0.048;
      k.plate([[0.088, 0.008, 0.005], [0.088, 0.066, 0.008], [-0.17, 0.066, 0.006], [-0.176, 0.058], [-0.176, 0.024, 0.004], [-0.16, 0.008, 0.01]], 0.038, A, { b: 0.0045 }); k.plate([[-0.06, 0.012], [0.05, 0.012], [0.062, -0.005, 0.01], [0.03, -0.004, 0.01], [-0.06, 0.002]], 0.034, D, { b: 0.002 });
      k.plate([[-0.012, 0.01], [0.032, 0.01], [0.034, -0.02, 0.008], [0.044, -0.088, 0.004], [0.002, -0.088, 0.004], [-0.006, -0.03, 0.02]], 0.035, D, { r: 0.0095, n: 4 }); if (k.fine) for (let i = 0; i < 7; i++) k.both((s) => k.box(s * 0.0172, -0.02 - i * 0.0088, 0.016 + i * 0.0014, 0.0024, 0.0052, 0.026, D, { b: 0.001, rx: -0.13 })); k.trigger(-0.066, -0.008, 0.004, -0.032); k.rail(-0.15, 0.07, 0.066, 0.02);
      k.barrel(-0.225, -0.17, 0.0075); k.lathe([[-0.2, 0.008], [-0.2, 0.0115], [-0.176, 0.0135], [-0.176, 0]], PARK, {}); k.muzzle = -0.225; if (k.fine) for (let i = 0; i < 5; i++) k.lathe([[-0.222 + i * 0.0045, 0.007], [-0.2212 + i * 0.0045, 0.0086], [-0.2195 + i * 0.0045, 0.0086], [-0.2188 + i * 0.0045, 0.007]], PARK, { b: 0, seg: 14 });
      k.plate([[-0.166, 0.012], [-0.13, 0.012], [-0.134, -0.03, 0.008], [-0.14, -0.058, 0.006], [-0.158, -0.058, 0.006], [-0.166, -0.02, 0.01]], 0.022, D, { r: 0.009, n: 3 }); if (k.fine) for (let i = 0; i < 5; i++) k.box(0, -0.008 - i * 0.0095, -0.15, 0.0232, 0.004, 0.026, D, { b: 0.0014 });
      const w = [[0.0195, 0.05, 0.0], [0.0195, 0.05, 0.2], [0.0195, 0.036, 0.214], [0.0195, -0.03, 0.214]]; k.pipe([...w.map((p) => [...p, 0.0034]), [0.012, -0.04, 0.214, 0.0034], [-0.012, -0.04, 0.214, 0.0034], ...w.slice().reverse().map((p) => [-p[0], p[1], p[2], 0.0034])], SILVER, k.fine ? 8 : 4); k.both((s) => k.box(s * 0.021, 0.05, 0.07, 0.008, 0.014, 0.03, PARK, { b: 0.002 }));
      cocking(k, -1, 0.0192, 0.056, -0.13, 0.055, { len: 0.018 }); k.port(0.0192, 0.05, -0.03, 0.018, 0.04, { m: A, deflect: false }); k.selector(0.0192, 0.022, 0.03, 0.2);
      if (k.fine) { k.both((s) => { for (let i = 0; i < 6; i++) k.box(s * 0.0188, 0.034, -0.16 + i * 0.01, 0.003, 0.02, 0.0045, HOLE, { b: 0 }); k.box(s * 0.0192, 0.018, -0.06, 0.0016, 0.003, 0.12, A, { b: 0.0006 }); }); k.text('С-10', -1, 0.0192, 0.028, -0.085, 0.01); for (const [z, y] of [[0.076, 0.018], [-0.166, 0.018], [-0.02, 0.016]]) k.screw(0.0192, y, z, 0.0036); k.box(0, 0.037, 0.09, 0.026, 0.04, 0.005, PARK, { b: 0.002 }); }
      k.magazine(0.0185, -0.07, { len: 0.12, deep: 0.031, wide: 0.0235, curve: 0, lean: -0.12, m: PARK, ribs: 1, bars: 0, window: true, round: 0.0047 });
      k.optic(0.0, 0.075, () => k.irons(-0.135, 0.06, 0.075, 0.024)); k.left = [-0.15, -0.014, 0.0115, 0.017, 'post']; k.out = [-0.02, -0.26, 0.05, 0.12]; k.grab = [0, -0.15, 0.03]; k.far = 0.3;
    },

    // ——— Пулемёты
    bars(k) {                                                                 // ручной пулемёт: короб под лентой, ручка переноса, сложенные сошки
      const D = POLY(0x3c3f43), A = PAINT(0x55595f); k.bore = 0.06;
      k.plate([[0.13, 0.0, 0.006], [0.13, 0.056], [-0.22, 0.056], [-0.22, 0.012, 0.004], [-0.2, -0.006, 0.006], [-0.07, -0.006, 0.006], [-0.06, 0.0]], 0.048, A, { b: 0.003 }); k.use('lid', () => { k.plate([[0.04, 0.056], [0.036, 0.084, 0.01], [-0.2, 0.092, 0.006], [-0.212, 0.056]], 0.046, A, { b: 0.004 }); k.rail(-0.18, 0.02, 0.0885); if (k.fine) k.both((s) => k.box(s * 0.0235, 0.068, -0.08, 0.002, 0.003, 0.2, A, { b: 0.0008, rx: 0.03 })); }); k.plate([[0.13, 0.056], [0.124, 0.08, 0.01], [0.042, 0.084, 0.004], [0.046, 0.056]], 0.044, A, { b: 0.004 });
      k.hull(-0.46, -0.22, 0.056, 0.05, 0.052, 0.014, D, { slots: 5, diag: false }); k.barrel(-0.74, -0.22, 0.0105, BLUED, { r1: 0.0125 }); k.rod(-0.58, -0.44, 0.032, 0.0075, BLUED); k.box(0, 0.046, -0.58, 0.022, 0.044, 0.026, PARK); k.hider(-0.8, 0.0135, 0.062, BLACK, 5); k.bipod(-0.56, 0.02, 0.23);
      k.pipe([[0.0, 0.07, -0.25, 0.005], [-0.014, 0.092, -0.255, 0.005], [-0.03, 0.104, -0.26, 0.005]], PARK, k.fine ? 10 : 4); k.pipe([[-0.032, 0.105, -0.215, 0.0095], [-0.032, 0.105, -0.325, 0.0095]], GUM, k.fine ? 14 : 5); if (k.fine) for (let i = 0; i < 8; i++) k.lathe([[-0.32 + i * 0.013, 0.0092], [-0.319 + i * 0.013, 0.0104], [-0.315 + i * 0.013, 0.0104], [-0.314 + i * 0.013, 0.0092]], GUM, { x: -0.032, y: 0.105, b: 0 });
      k.plate([[0.13, 0.072, 0.006], [0.16, 0.076, 0.03], [0.345, 0.068, 0.006], [0.352, -0.082, 0.01], [0.32, -0.088, 0.012], [0.23, -0.018, 0.04], [0.13, 0.002, 0.006]], 0.042, D, { r: 0.011, n: 4, holes: [[[0.25, 0.0, 0.01], [0.315, 0.004, 0.01], [0.318, -0.05, 0.01]]] }); butt(k, 0.348, -0.086, 0.068, 0.043, 0.018);
      k.grip(0.056, D, { k: 1.02 }); k.trigger(-0.056, 0.03, 0.0, -0.037); cocking(k, 1, 0.0242, 0.03, -0.15, 0.08, { len: 0.03 }); k.selector(0.0242, 0.022, 0.05, 0.5); k.port(0.0242, 0.06, -0.06, 0.016, 0.06, { m: A, deflect: false });
      if (k.fine) { k.text('БАРС-М', -1, 0.0242, 0.03, -0.06, 0.011); for (const [z, y] of [[0.112, 0.02], [0.112, 0.046], [-0.2, 0.04], [-0.006, 0.016], [0.02, 0.04]]) k.screw(0.0242, y, z, 0.0042); k.loop(-0.027, 0.03, -0.45); k.loop(-0.022, -0.02, 0.3, 0.01); }
      const w = k.own ? 1.22 : 1, BX = POLY(0x5e6446); k.box(-0.03, 0.05, -0.14, 0.016, 0.008, 0.08, PARK, { b: 0.002 });
      k.use('mag', () => { k.plate([[-0.215 * (w > 1 ? 1.06 : 1), -0.018, 0.008], [-0.066, -0.018, 0.008], [-0.066, -0.14 * w, 0.014], [-0.215 * (w > 1 ? 1.06 : 1), -0.14 * w, 0.014]], 0.088, BX, { x: -0.008, r: 0.007, n: 3 }); k.box(-0.008, -0.016, -0.14, 0.092, 0.012, 0.156, BX, { b: 0.003 }); if (k.fine) { k.both((s) => { for (let i = 0; i < 4; i++) k.box(-0.008 + s * 0.0445, -0.08, -0.19 + i * 0.033, 0.003, 0.085, 0.009, BX, { b: 0.0012 }); }); k.box(-0.0535, -0.03, -0.14, 0.004, 0.022, 0.03, PARK, { b: 0.0012 }); k.text('80', -1, 0.0542, -0.1, -0.157, 0.022); } belt(k, [[-0.05, -0.012], [-0.056, 0.01], [-0.054, 0.032], [-0.043, 0.05], [-0.026, 0.0605]], -0.14, 0.0046, k.fine ? 10 : 0); });
      if (k.att === 'reddot' || k.att === 'scope') k.use('lid', () => k.optic(-0.07, 0.0975)); else { k.irons(-0.43, 0.085, 0.084, 0.0395, { rtop: 0.082 }); } k.hinge = [0.07, 0.04]; k.left = [-0.345, 0.05, 0.026, 0.029]; k.box_ = true; k.out = [-0.16, -0.26, 0.04, -0.1]; k.grab = [-0.054, -0.09, -0.14]; k.eye = -0.33;
    },
    bastion(k) {                                                              // тяжёлый пулемёт: толстый ребристый ствол, раструб, патронный ящик слева с лентой
      const A = PAINT(0x60655a), D = POLY(0x34363a), BX = PAINT(0x5a6044); k.bore = 0.062;
      k.plate([[0.14, -0.008, 0.006], [0.14, 0.06, 0.004], [-0.26, 0.06], [-0.27, 0.05], [-0.27, -0.01, 0.006], [-0.25, -0.02, 0.006], [-0.08, -0.02, 0.006], [-0.066, -0.008, 0.006]], 0.06, A, { b: 0.003 }); k.use('lid', () => { k.plate([[0.05, 0.06], [0.046, 0.09, 0.012], [-0.02, 0.098, 0.01], [-0.235, 0.098, 0.006], [-0.25, 0.06]], 0.056, A, { b: 0.005 }); k.rail(-0.2, -0.02, 0.0975, 0.022); if (k.fine) for (let i = 0; i < 3; i++) k.both((s) => k.box(s * 0.0282, 0.078, -0.19 + i * 0.07, 0.003, 0.016, 0.05, A, { b: 0.0012 })); }); k.plate([[0.14, 0.06], [0.132, 0.086, 0.012], [0.054, 0.09, 0.004], [0.056, 0.06]], 0.05, A, { b: 0.004 });
      k.barrel(-0.78, -0.26, 0.0135, BLUED, { r1: 0.016 }); const fins = k.fine ? 17 : 5, st = 0.25 / fins; for (let i = 0; i < fins; i++) { const z = -0.535 + i * st; k.lathe([[z, 0.015], [z, 0.0265], [z + st * 0.42, 0.0265], [z + st * 0.42, 0.015]], PARK, { seg: k.fine ? 20 : 6, b: 0.0008 }); } k.rod(-0.6, -0.26, 0.03, 0.009, BLUED); k.box(0, 0.046, -0.59, 0.03, 0.05, 0.034, PARK, { b: 0.003 });
      k.lathe([[-0.845, 0.0125], [-0.86, 0.02], [-0.86, 0.0235], [-0.79, 0.014], [-0.775, 0.017], [-0.765, 0.017], [-0.765, 0]], BLACK, {}); k.lathe([[-0.84, 0], [-0.84, 0.014]], HOLE, { b: 0 }); if (k.fine) for (let j = 0; j < 6; j++) { const a = (j / 6) * 6.283; k.box(Math.cos(a) * 0.0185, k.bore + Math.sin(a) * 0.0185, -0.825, 0.008, 0.005, 0.028, HOLE, { b: 0, rz: a }); } k.muzzle = -0.86;
      k.bipod(-0.64, 0.032, 0.21, { down: 1.12 }); k.both((s) => k.rod(0.14, 0.27, 0.03 + s * 0.02, 0.0085, SILVER)); k.box(0, 0.03, 0.152, 0.036, 0.07, 0.014, PARK, { b: 0.003 }); k.plate([[0.235, 0.07, 0.01], [0.33, 0.066, 0.008], [0.336, -0.07, 0.012], [0.3, -0.076, 0.012], [0.235, -0.02, 0.03]], 0.044, D, { r: 0.011, n: 4 }); butt(k, 0.332, -0.074, 0.066, 0.046, 0.022);
      k.grip(0.058, D, { k: 1.04, w: 0.034 }); k.trigger(-0.056, 0.032, -0.006, -0.042); cocking(k, 1, 0.0302, 0.02, -0.17, 0.09, { len: 0.036 }); k.selector(0.0302, 0.018, 0.05, 0.4);
      k.pipe([[0.012, 0.06, -0.3, 0.0055], [0.034, 0.09, -0.305, 0.0055], [0.036, 0.104, -0.31, 0.0055]], PARK, k.fine ? 10 : 4); k.pipe([[0.036, 0.105, -0.265, 0.0105], [0.036, 0.105, -0.385, 0.0105]], GUM, k.fine ? 14 : 5);
      if (k.fine) { k.text('Б-100', -1, 0.0302, 0.022, 0.0, 0.014); for (let i = 0; i < 6; i++) k.pin(0.0303, 0.004 + (i % 2) * 0.042, -0.245 + i * 0.066, 0.0044, PARK); for (const [z, y] of [[0.12, 0.02], [0.02, 0.05]]) k.screw(0.0302, y, z, 0.0055); k.both((s) => k.plate([[-0.25, 0.0, 0.006], [-0.08, 0.0, 0.006], [-0.08, 0.032, 0.006], [-0.25, 0.032, 0.006]], 0.0024, A, { x: s * 0.0302, b: 0.001 })); k.loop(0.033, 0.04, 0.13, 0.011); }
      const w = k.own ? 1.2 : 1; k.box(-0.04, 0.056, -0.16, 0.026, 0.008, 0.08, PARK, { b: 0.002 }); k.box(-0.034, -0.016, -0.16, 0.012, 0.01, 0.12, PARK);
      k.use('mag', () => { k.plate([[-0.25 * (w > 1 ? 1.05 : 1), -0.006, 0.006], [-0.07, -0.006, 0.006], [-0.07, -0.135 * w, 0.008], [-0.25 * (w > 1 ? 1.05 : 1), -0.135 * w, 0.008]], 0.082, BX, { x: -0.083, b: 0.003 }); k.box(-0.083, -0.003, -0.16, 0.088, 0.009, 0.188, BX, { b: 0.002 }); if (k.fine) { k.both((s) => k.plate([[-0.235, -0.03, 0.006], [-0.085, -0.03, 0.006], [-0.085, -0.115, 0.006], [-0.235, -0.115, 0.006]], 0.0026, BX, { x: -0.083 + s * 0.0415, b: 0.001 })); k.text('100', -1, 0.1262, -0.086, -0.19, 0.026, mt(0xc8b048, 0.7, 0)); k.pipe([[-0.083, 0.0, -0.2, 0.0025], [-0.083, 0.014, -0.19, 0.0025], [-0.083, 0.014, -0.13, 0.0025], [-0.083, 0.0, -0.12, 0.0025]], PARK, 8); k.box(-0.083, -0.02, -0.0685, 0.02, 0.03, 0.004, PARK); } belt(k, [[-0.1, 0.002], [-0.098, 0.03], [-0.086, 0.054], [-0.066, 0.067], [-0.03, 0.0675]], -0.15, 0.0062, k.fine ? 13 : 4, 0.072); });
      if (k.att === 'reddot' || k.att === 'scope') k.use('lid', () => k.optic(-0.1, 0.1065)); else k.irons(-0.57, 0.095, 0.07, 0.061, { rtop: 0.086 }); k.hinge = [0.076, 0.05]; k.left = [-0.345, 0.05, 0.028, 0.026]; k.box_ = true; k.out = [-0.2, -0.22, 0.05, 0]; k.grab = [-0.122, -0.07, -0.16]; k.eye = -0.34;
    },

    // ——— Дробовики
    taran(k) {                                                                // помпа: дерево, трубчатый магазин под стволом, кожух
      const W = LUMBER(0x6c4430); k.bore = 0.062;
      k.plate([[0.102, 0.006, 0.01], [0.1, 0.05, 0.02], [0.08, 0.077, 0.014], [-0.14, 0.077, 0.004], [-0.146, 0.006, 0.004], [-0.05, 0.0], [0.04, 0.0]], 0.042, BLUED, { r: 0.005, n: 3 }); k.plate([[0.088, 0.066, 0.01], [0.14, 0.044, 0.05], [0.345, 0.03, 0.004], [0.352, -0.094, 0.008], [0.338, -0.1, 0.008], [0.2, -0.046, 0.06], [0.13, -0.034, 0.02], [0.1, -0.066, 0.02], [0.068, -0.066, 0.014], [0.072, -0.01, 0.02]], 0.037, W, { r: 0.0135, n: 4 }); butt(k, 0.346, -0.098, 0.03, 0.037, 0.018);
      if (k.fine) for (let i = 0; i < 7; i++) k.both((s) => k.box(s * 0.0172, -0.012 - i * 0.0068, 0.092 + i * 0.0015, 0.003, 0.0034, 0.028, LUMBER(0x5c3418), { b: 0.0008, rx: -0.4 })); k.trigger(-0.05, 0.032, 0.002, -0.036); k.plate([[-0.06, 0.004], [0.06, 0.004], [0.05, -0.004], [-0.05, -0.004]], 0.024, PARK);
      const T = k.own ? -0.61 : -0.53; k.barrel(-0.62, -0.13, 0.0122); k.rod(T, -0.13, 0.031, 0.0125, BLUED); k.lathe([[T - 0.014, 0], [T - 0.014, 0.011], [T - 0.01, 0.0142], [T + 0.01, 0.0142], [T + 0.01, 0.012]], PARK, { y: 0.031 }); k.plate([[-0.5, 0.02, 0.004], [-0.48, 0.02, 0.004], [-0.48, 0.076, 0.004], [-0.5, 0.076, 0.004]], 0.032, PARK, { r: 0.008, n: 2 });
      k.plate([[-0.46, 0.066], [-0.15, 0.066], [-0.15, 0.081, 0.006], [-0.46, 0.081, 0.006]], 0.03, PARK, { r: 0.011, n: 3 }); if (k.fine) for (let i = 0; i < 9; i++) k.both((s) => k.box(s * 0.0135, 0.0745, -0.44 + i * 0.032, 0.0045, 0.006, 0.018, HOLE, { b: 0, rz: s * -0.5 })); k.muzzle = -0.62;
      if (k.fine) { k.port(0.0212, 0.05, -0.05, 0.026, 0.078, { m: BLUED, deflect: false }); k.text('Т-12', -1, 0.0213, 0.0615, 0.045, 0.009); for (const [z, y] of [[0.066, 0.03], [-0.115, 0.022], [0.03, 0.014], [-0.03, 0.014]]) k.screw(0.0212, y, z, 0.0042); k.button(-1, 0.0212, 0.012, 0.048, 0.0045, RED); k.box(0, 0.002, -0.09, 0.024, 0.003, 0.07, HOLE, { b: 0 });
        k.plate([[-0.1, 0.012, 0.003], [0.05, 0.012, 0.003], [0.05, 0.034, 0.003], [-0.1, 0.034, 0.003]], 0.006, GUM, { x: -0.0235, b: 0.0015 }); for (let i = 0; i < 5; i++) { const z = 0.034 - i * 0.03; k.lathe([[-0.012, 0], [-0.012, 0.0104], [-0.0095, 0.0104], [-0.0095, 0.0095], [0, 0.0095]], BRASSY, { ax: 'y', x: -0.0352, y: 0.016, z, seg: 14, b: 0.0004 }); k.lathe([[0, 0.0096], [0.038, 0.0096], [0.04, 0.008], [0.04, 0]], mt(0xa83024, 0.5, 0), { ax: 'y', x: -0.0352, y: 0.016, z, seg: 14, b: 0.0006 }); k.box(-0.035, 0.026, z, 0.024, 0.012, 0.024, GUM, { b: 0.006 }); }
        k.use('mag', () => { k.lathe([[-0.034, 0], [-0.034, 0.0078], [-0.032, 0.0096], [0.014, 0.0096]], mt(0xa83024, 0.5, 0), { y: -0.02, z: -0.08, seg: 16 }); k.lathe([[0.014, 0.0096], [0.026, 0.0096], [0.026, 0.0108], [0.028, 0.0108], [0.028, 0]], BRASSY, { y: -0.02, z: -0.08, seg: 16 }); }); }
      k.use('bolt', () => { k.plate([[-0.25, 0.012, 0.006], [-0.25, 0.052, 0.006], [-0.42, 0.054, 0.01], [-0.43, 0.044, 0.01], [-0.43, 0.014, 0.01], [-0.4, 0.004, 0.02], [-0.27, 0.002, 0.01]], 0.05, W, { r: 0.0145, n: 4 }); if (k.fine) { for (let i = 0; i < 10; i++) k.plate([[-0.272 - i * 0.0145, 0.008], [-0.266 - i * 0.0145, 0.008], [-0.266 - i * 0.0145, 0.044], [-0.272 - i * 0.0145, 0.044]], 0.0525, W, { r: 0.004, n: 2 }); k.both((s) => k.box(s * 0.0165, 0.032, -0.2, 0.0035, 0.007, 0.14, SILVER)); } });
      k.pump = true; k.rack = [0, 0, 0.03, -0.34, 0.085]; k.optic(-0.03, 0.0855, () => { k.irons(-0.585, 0.055, 0.077, 0.028); k.box(0, 0.075, -0.585, 0.018, 0.012, 0.024, PARK); }); if (k.att === 'reddot') k.rail(-0.1, 0.05, 0.0765);
      k.left = [-0.34, 0.028, 0.0265, 0.026]; k.shell = true; k.out = [0, -0.16, -0.04, 0.5]; k.grab = [0, -0.02, -0.08]; k.gripAt = 0.026;
    },
    molot(k) {                                                                // автоматический дробовик: барабан, толстый ствол с зубчатой насадкой
      const A = PAINT(0x4a4e54), D = POLY(0x303236), R = PAINT(0x9a3428); k.bore = 0.062;
      k.plate([[0.13, 0.0, 0.008], [0.13, 0.066, 0.016], [0.108, 0.088, 0.008], [-0.21, 0.088, 0.004], [-0.216, 0.02, 0.006], [-0.18, -0.008, 0.01], [-0.09, -0.008, 0.01], [-0.07, 0.0]], 0.05, A, { b: 0.006 }); k.rail(-0.42, 0.1, 0.087); k.plate([[-0.215, 0.012, 0.006], [-0.215, 0.088], [-0.42, 0.088, 0.004], [-0.435, 0.07, 0.01], [-0.43, 0.026, 0.012], [-0.39, 0.012, 0.02]], 0.054, D, { r: 0.011, n: 4, holes: Array.from({ length: 4 }, (_, i) => [[-0.258 - i * 0.045, 0.04, 0.004], [-0.232 - i * 0.045, 0.04, 0.004], [-0.24 - i * 0.045, 0.07, 0.004], [-0.266 - i * 0.045, 0.07, 0.004]]) });
      k.barrel(-0.53, -0.3, 0.0145); k.lathe([[-0.585, 0.0105], [-0.585, 0.0195], [-0.53, 0.0195], [-0.525, 0.0175], [-0.5, 0.0175], [-0.5, 0]], BLACK, {}); k.lathe([[-0.575, 0], [-0.575, 0.012]], HOLE, { b: 0 }); k.muzzle = -0.585; if (k.fine) for (let j = 0; j < 8; j++) { const a = (j / 8) * 6.283; k.box(Math.cos(a) * 0.015, k.bore + Math.sin(a) * 0.015, -0.589, 0.0085, 0.0055, 0.012, BLACK, { b: 0.0008, rz: a }); k.box(Math.cos(a + 0.39) * 0.0188, k.bore + Math.sin(a + 0.39) * 0.0188, -0.552, 0.003, 0.006, 0.026, HOLE, { b: 0, rz: a + 0.39 }); } k.rod(-0.5, -0.43, 0.034, 0.0105, PARK);
      k.plate([[0.13, 0.064, 0.008], [0.335, 0.058, 0.008], [0.342, -0.086, 0.012], [0.31, -0.092, 0.014], [0.215, -0.012, 0.04], [0.13, 0.004, 0.006]], 0.044, D, { r: 0.012, n: 4 }); butt(k, 0.338, -0.09, 0.058, 0.046, 0.022); k.grip(0.056, D, { k: 1.04, w: 0.034 }); k.trigger(-0.062, 0.03, 0.0, -0.038); cocking(k, -1, 0.0252, 0.072, -0.15, 0.08, { len: 0.03 }); k.port(0.0252, 0.062, -0.045, 0.028, 0.084, { m: A }); k.selector(0.0252, 0.022, 0.05, 0.5);
      if (k.fine) { k.both((s) => { k.box(s * 0.0254, 0.05, -0.02, 0.0012, 0.0045, 0.24, R, { b: 0.0004 }); k.box(s * 0.0268, 0.028, -0.325, 0.0024, 0.005, 0.17, R, { b: 0.0008 }); }); k.text('М-12А', -1, 0.0252, 0.027, -0.045, 0.0145); for (const [z, y] of [[0.115, 0.02], [0.112, 0.066], [-0.2, 0.06], [0.005, 0.014]]) k.screw(0.0252, y, z, 0.0046); k.loop(-0.029, 0.04, -0.425); k.loop(-0.024, -0.03, 0.3, 0.01); k.box(-0.0235, -0.006, -0.075, 0.008, 0.024, 0.012, PARK); }
      const r = k.own ? 0.082 : 0.067, c = -0.022 - r, z = -0.135; k.use('mag', () => { k.plate([[z - 0.036, 0.012], [z + 0.036, 0.012], [z + 0.036, c + r * 0.6], [z - 0.036, c + r * 0.6]], 0.036, D, { b: 0.003 }); const S = k.fine ? 36 : 10; k.lathe([[-0.034, 0], [-0.034, r * 0.55], [-0.03, r * 0.6], [-0.03, r * 0.9], [-0.024, r], [0.024, r], [0.03, r * 0.9], [0.03, r * 0.6], [0.034, r * 0.55], [0.034, 0]], A, { ax: 'x', x: 0, y: c, z, seg: S, b: 0.0012 }); if (!k.fine) return; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; k.box(0, c + Math.sin(a) * r, z + Math.cos(a) * r, 0.044, 0.005, 0.01, A, { b: 0.0012, rx: Math.PI / 2 - a }); k.both((s) => k.lathe(s > 0 ? [[0, 0.0062], [0.0008, 0.0062], [0.0008, 0]] : [[-0.0008, 0], [-0.0008, 0.0062], [0, 0.0062]], i < 9 ? BRASSY : HOLE, { ax: 'x', x: s * 0.03, y: c + Math.sin(a + 0.26) * r * 0.76, z: z + Math.cos(a + 0.26) * r * 0.76, seg: 10, b: 0 })); } k.both((s) => { k.lathe(s > 0 ? [[0, 0.016], [0.004, 0.016], [0.005, 0.006], [0.003, 0]] : [[-0.003, 0], [-0.005, 0.006], [-0.004, 0.016], [0, 0.016]], R, { ax: 'x', x: s * 0.034, y: c, z, seg: 18 }); }); for (const s of [-1, 1]) k.lathe([[-0.03, 0], [-0.03, 0.0095], [0.02, 0.0095], [0.02, 0]], s > 0 ? mt(0xa83024, 0.5, 0) : BRASSY, { x: s * 0.004, y: 0.008 - (s > 0 ? 0 : 0.012), z, seg: 12, b: 0 }); });
      k.optic(-0.03, 0.096, () => k.irons(-0.4, 0.075, 0.096, 0.027)); k.left = [-0.325, 0.046, 0.0275, 0.036]; k.out = [-0.06, -0.32, 0.03, -0.3]; k.grab = [-0.02, c - r * 0.35, z]; k.drum = true;
    },

    // ——— Снайперские
    orlan(k) {                                                                // болтовая: оливковое ложе с щекой, длинный ствол с долами
      const P = POLY(0x545a44), D = POLY(0x43483a); k.bore = 0.064;
      k.plate([[0.35, 0.05, 0.006], [0.355, -0.08, 0.012], [0.325, -0.088, 0.014], [0.2, -0.05, 0.05], [0.13, -0.024, 0.03], [0.03, -0.008, 0.01], [-0.12, 0.0, 0.01], [-0.4, 0.014, 0.01], [-0.43, 0.028, 0.012], [-0.41, 0.048, 0.006], [0.06, 0.052, 0.01], [0.11, 0.026, 0.03], [0.165, 0.046, 0.02]], 0.048, P, { r: 0.0135, n: 4, holes: [k.slot(-0.34, 0.032, 0.05, 0.011), k.slot(-0.27, 0.031, 0.05, 0.011), k.slot(-0.2, 0.03, 0.05, 0.011)] });
      k.plate([[0.155, 0.05], [0.175, 0.088, 0.016], [0.285, 0.088, 0.016], [0.31, 0.05]], 0.034, D, { r: 0.012, n: 4 }); k.both((s) => k.pin(0.0175, 0.058, 0.2, 0.006, PARK)); k.box(0, -0.018, 0.353, 0.044, 0.126, 0.008, PARK, { b: 0.002 }); butt(k, 0.356, -0.084, 0.05, 0.044, 0.02); k.grip(0.05, P, { k: 1.04, w: 0.034, pad: D }); k.trigger(-0.045, 0.026, 0.002, -0.034);
      k.lathe([[-0.2, 0.012], [-0.2, 0.0185], [0.1, 0.0185], [0.1, 0.012]], PARK, {}); k.box(0, 0.052, -0.05, 0.036, 0.02, 0.3, PARK, { b: 0.002 }); k.rail(-0.18, 0.07, 0.081); k.lathe([[-0.9, 0.005], [-0.9, 0.0095], [-0.45, 0.0108], [-0.26, 0.0145], [-0.2, 0.0165], [-0.2, 0]], BLUED, {}); if (k.fine) for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.5; k.pipe([[Math.cos(a) * 0.0135, 0.064 + Math.sin(a) * 0.0135, -0.3, 0.002], [Math.cos(a) * 0.0096, 0.064 + Math.sin(a) * 0.0096, -0.78, 0.0018]], BLACK, 6); } k.brake(-0.975, 0.08, 0.042, 0.026, BLACK, 3);
      k.fine && k.box(0.0182, 0.064, -0.045, 0.003, 0.018, 0.085, HOLE, { b: 0 }); boltAction(k, 0.095, 0.0115, 0.056, 1); k.bipod(-0.385, 0.006, 0.2);
      if (k.fine) { k.text('ОРЛАН-338', -1, 0.0187, 0.0605, -0.16, 0.0075); for (const [z, y] of [[-0.42, 0.036], [0.3, 0.0], [0.02, 0.028], [-0.14, 0.028]]) k.screw(0.024, y, z, 0.0046); k.loop(-0.0255, 0.03, -0.14, 0.01); k.loop(-0.0255, -0.02, 0.29, 0.01); k.box(-0.0235, 0.012, -0.03, 0.005, 0.014, 0.01, PARK); k.both((s) => k.box(s * 0.023, 0.006, 0.25, 0.002, 0.004, 0.13, D, { b: 0.0008, rx: 0.3 })); }
      k.magazine(-0.075, 0.006, { len: 0.085, deep: 0.088, wide: 0.032, curve: 0, lean: 0.03, m: PAINT(0x3a3c40), ribs: 2, bars: 2, round: 0.007 }); k.tubeScope(-0.04, 0.136, { r: 0.0155, front: 0.028, back: 0.022, l0: 0.13, l1: 0.12, shade: 0.04, focus: true }); k.clamp(-0.085, 0.136, 0.09, 0.0155); k.clamp(0.012, 0.136, 0.09, 0.0155);
      k.left = [-0.245, 0.024, 0.024, 0.026]; k.out = [-0.02, -0.28, 0.02, -0.3]; k.grab = [0, -0.05, -0.08];
    },
    krechet(k) {                                                              // лёгкая самозарядная: светлое слоёное дерево, приклад с окном, тонкий ствол
      const W = LUMBER(0x80603e), S = LUMBER(0x583e28); k.bore = 0.056;
      k.plate([[0.11, 0.0, 0.004], [0.11, 0.062, 0.016], [0.07, 0.078, 0.01], [-0.19, 0.078, 0.004], [-0.196, 0.004, 0.004], [-0.14, -0.006, 0.006], [-0.06, -0.006, 0.006]], 0.038, PARK, { b: 0.004 }); k.rail(-0.17, 0.065, 0.078);
      k.plate([[-0.195, 0.012, 0.004], [-0.195, 0.066, 0.004], [-0.43, 0.06, 0.006], [-0.45, 0.05, 0.008], [-0.45, 0.026, 0.008], [-0.42, 0.012, 0.01]], 0.04, W, { r: 0.0125, n: 4, holes: Array.from({ length: 5 }, (_, i) => k.slot(-0.235 - i * 0.042, 0.042, 0.03, 0.01)) }); if (k.fine) k.both((s) => { k.box(s * 0.0198, 0.025, -0.32, 0.0014, 0.003, 0.22, S, { b: 0 }); k.box(s * 0.0198, 0.055, -0.3, 0.0014, 0.0026, 0.18, S, { b: 0, rx: 0.02 }); });
      k.plate([[0.105, 0.05, 0.006], [0.15, 0.056, 0.03], [0.24, 0.066, 0.03], [0.34, 0.056, 0.006], [0.348, -0.088, 0.012], [0.31, -0.092, 0.014], [0.18, -0.05, 0.03], [0.13, -0.094, 0.014], [0.084, -0.096, 0.012], [0.068, -0.05, 0.02], [0.05, 0.004, 0.01]], 0.036, W, { keep: true, r: 0.0125, n: 4, holes: [[[0.108, 0.018, 0.012], [0.2, 0.026, 0.016], [0.2, -0.024, 0.02], [0.13, -0.052, 0.014]], [[0.232, 0.026, 0.012], [0.31, 0.024, 0.012], [0.314, -0.054, 0.014], [0.232, -0.028, 0.014]]] }); butt(k, 0.343, -0.09, 0.056, 0.037, 0.016); k.plate([[0.17, 0.056], [0.18, 0.076, 0.012], [0.27, 0.076, 0.012], [0.285, 0.056]], 0.03, GUM, { r: 0.01, n: 3 });
      k.trigger(-0.05, 0.034, -0.002, -0.038); k.barrel(-0.76, -0.19, 0.0072, BLUED, { r1: 0.0085 }); k.rod(-0.52, -0.44, 0.078, 0.006, BLUED); k.plate([[-0.535, 0.046], [-0.505, 0.046], [-0.505, 0.086, 0.004], [-0.535, 0.086, 0.004]], 0.02, PARK); k.hider(-0.825, 0.0105, 0.07, BLACK, 5);
      k.port(0.0192, 0.056, -0.05, 0.02, 0.066, { m: PARK, deflect: false }); cocking(k, -1, 0.0192, 0.064, -0.13, 0.065, { len: 0.022 }); k.selector(0.0192, 0.02, 0.03, 0.3);
      if (k.fine) { k.text('КР-М', -1, 0.0192, 0.02, -0.15, 0.012); for (const [z, y] of [[0.096, 0.014], [-0.18, 0.02], [0.0, 0.014]]) k.pin(0.0195, y, z, 0.0036); k.loop(-0.022, 0.036, -0.44); k.loop(-0.02, -0.04, 0.33, 0.01); k.screw(0.018, 0.04, 0.33, 0.004); k.box(0, -0.014, -0.064, 0.016, 0.022, 0.006, PARK); }
      k.magazine(-0.12, 0.0, { len: 0.105, deep: 0.074, wide: 0.0275, curve: 0.22, lean: 0.06, m: PARK, ribs: 3, round: 0.006 }); k.tubeScope(-0.05, 0.126, { r: 0.0135, front: 0.02, back: 0.018, l0: 0.1, l1: 0.1, shade: 0.02 }); k.clamp(-0.09, 0.126, 0.087, 0.0135); k.clamp(-0.005, 0.126, 0.087, 0.0135);
      k.left = [-0.3, 0.036, 0.0205, 0.027]; k.out = [-0.02, -0.28, -0.02, -0.4]; k.grab = [0, -0.06, -0.13]; k.gripAt = 0.05;
    },
    gromoboy(k) {                                                             // крупный калибр: огромный дульный тормоз, рёбра на стволе, короб-магазин, широкие сошки
      const A = PAINT(0x7c725e), D = POLY(0x34363a); k.bore = 0.066;
      k.plate([[0.15, -0.004, 0.006], [0.15, 0.06, 0.006], [0.12, 0.092, 0.01], [-0.28, 0.092, 0.006], [-0.3, 0.07, 0.006], [-0.3, 0.02, 0.008], [-0.24, -0.008, 0.01], [-0.09, -0.008, 0.01], [-0.07, 0.0]], 0.054, A, { b: 0.006 }); k.rail(-0.27, 0.11, 0.0915, 0.023); k.plate([[-0.3, 0.024, 0.006], [-0.3, 0.088, 0.006], [-0.47, 0.084, 0.01], [-0.48, 0.03, 0.01]], 0.05, A, { b: 0.006, holes: Array.from({ length: 4 }, (_, i) => k.round(-0.325 - i * 0.042, 0.057, 0.0125)) });
      k.lathe([[-1.03, 0.006], [-1.03, 0.0135], [-0.62, 0.0155], [-0.48, 0.019], [-0.3, 0.021], [-0.3, 0]], BLUED, {}); if (k.fine) { for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.pipe([[Math.cos(a) * 0.0165, 0.066 + Math.sin(a) * 0.0165, -0.56, 0.0026], [Math.cos(a) * 0.0137, 0.066 + Math.sin(a) * 0.0137, -0.98, 0.0024]], BLACK, 6); } }
      k.plate([[-1.165, 0.046, 0.008], [-1.15, 0.046], [-1.1, 0.04, 0.006], [-1.03, 0.046, 0.008], [-1.03, 0.086, 0.008], [-1.1, 0.092, 0.006], [-1.15, 0.086], [-1.165, 0.086, 0.008]], 0.07, BLACK, { b: 0.004, holes: [[[-1.152, 0.052, 0.003], [-1.132, 0.049, 0.003], [-1.118, 0.084, 0.003], [-1.14, 0.08, 0.003]], [[-1.118, 0.05, 0.003], [-1.098, 0.047, 0.003], [-1.084, 0.085, 0.003], [-1.104, 0.085, 0.003]], [[-1.082, 0.05, 0.003], [-1.062, 0.052, 0.003], [-1.048, 0.08, 0.003], [-1.068, 0.083, 0.003]]] }); k.lathe([[-1.166, 0], [-1.166, 0.0085]], HOLE, { b: 0 }); k.lathe([[-1.035, 0.0135], [-1.035, 0.021], [-1.015, 0.021], [-1.012, 0.017], [-1.0, 0.0145]], PARK, {}); k.muzzle = -1.166;
      k.both((s) => k.rod(0.15, 0.3, 0.036 + s * 0.022, 0.0095, PARK)); k.plate([[0.235, 0.078, 0.01], [0.375, 0.074, 0.008], [0.38, -0.084, 0.012], [0.33, -0.09, 0.012], [0.3, -0.02, 0.02], [0.235, 0.0, 0.01]], 0.046, D, { r: 0.011, n: 4 }); k.plate([[0.17, 0.07], [0.18, 0.096, 0.012], [0.31, 0.096, 0.012], [0.33, 0.07]], 0.034, D, { r: 0.011, n: 3 }); butt(k, 0.376, -0.088, 0.074, 0.048, 0.03); k.lathe([[-0.155, 0], [-0.155, 0.014], [-0.145, 0.014], [-0.143, 0.006], [-0.085, 0.006], [-0.085, 0]], PARK, { ax: 'y', x: 0, y: 0, z: 0.345, seg: k.fine ? 16 : 6 });
      k.grip(0.058, D, { k: 1.06, w: 0.035 }); k.trigger(-0.06, 0.032, -0.002, -0.042); k.fine && k.box(0.0272, 0.066, -0.05, 0.002, 0.026, 0.13, HOLE, { b: 0 }); boltAction(k, 0.15, 0.0145, 0.1, 1.25); k.bipod(-0.45, 0.018, 0.24, { down: 1.05 });
      if (k.fine) { k.text('ГРОМОБОЙ-50', -1, 0.0272, 0.066, -0.2, 0.012, mt(0x3a3428, 0.7, 0)); k.both((s) => { k.plate([[-0.22, 0.01, 0.006], [0.12, 0.01, 0.006], [0.12, 0.036, 0.006], [-0.22, 0.036, 0.006]], 0.0026, A, { x: s * 0.0272, b: 0.001 }); }); for (const [z, y] of [[0.13, 0.022], [0.13, 0.056], [-0.27, 0.05], [-0.27, 0.078], [0.03, 0.05], [-0.12, 0.05]]) k.screw(0.0276, y, z, 0.0056); k.loop(-0.029, 0.04, -0.465, 0.011); k.pipe([[-0.012, 0.104, -0.3, 0.004], [-0.034, 0.116, -0.3, 0.004], [-0.034, 0.118, -0.37, 0.004], [-0.012, 0.104, -0.38, 0.004]], PARK, 8); }
      k.magazine(-0.155, 0.004, { len: 0.14, deep: 0.13, wide: 0.04, curve: 0, lean: 0.04, m: PAINT(0x3a3c40), ribs: 2, bars: 4, round: 0.0095 }); k.tubeScope(-0.07, 0.156, { r: 0.0175, front: 0.033, back: 0.025, l0: 0.15, l1: 0.14, shade: 0.06, focus: true }); k.clamp(-0.125, 0.156, 0.1, 0.0175); k.clamp(-0.01, 0.156, 0.1, 0.0175);
      k.left = [-0.385, 0.05, 0.026, 0.034]; k.out = [-0.03, -0.32, 0.03, -0.25]; k.grab = [-0.005, -0.08, -0.16];
    },

    // ——— Пистолеты
    p9(k) { pistol(k, { F: -0.158, w: 0.027, top: 0.064, frame: POLY(0x3c3f43), slide: PARK, grip: POLY(0x3c3f43), name: 'ПК-9' }); },
    kobra(k) {                                                                // крупный калибр: блестящий, длинный гранёный ствол с планкой, деревянные щёчки
      pistol(k, { F: -0.215, w: 0.032, top: 0.069, frame: CHROME, slide: CHROME, grip: LUMBER(0x5a3420), name: 'К-50', big: true });
    },
    iskra(k) {                                                                // автоматический: компенсатор, длинный магазин, скоба приклада
      pistol(k, { F: -0.165, w: 0.028, top: 0.065, frame: POLY(0x5a4a3a), slide: PAINT(0x3c3e42), grip: POLY(0x5a4a3a), name: 'И-18', auto: true });
    },
  };
  // Лента: звенья с патронами вдоль кривой [x, y] на месте z
  const belt = (k, P, z, r, n, L = 0.058) => { const D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); for (let j = 0; j < n; j++) { const d = (j / (n - 1)) * D[D.length - 1]; let i = 1; while (i < P.length - 1 && D[i] < d) i++; const f = (d - D[i - 1]) / (D[i] - D[i - 1]), x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, y = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f, a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]); if (!k.fine) { k.rod(z - L / 2, z + L / 2, y, r, BRASSY, { x, seg: 5 }); continue; } k.round1(x, y, z + L / 2, L, r); k.box(x, y, z + L * 0.22, r * 2.5, r * 1.3, 0.011, PARK, { b: 0.0008, rz: a }); } };
  // Продольно-скользящий затвор: стебель и рукоятка с шаром
  const boltAction = (k, z, r, travel, q) => { const y = k.bore; k.rack = [1, 0.06 * q, y - 0.03 * q, z - 0.04, travel]; k.turn = true; k.use('bolt', () => { k.lathe([[z - 0.16, 0], [z - 0.16, r], [z + 0.022, r], [z + 0.03, r * 0.7], [z + 0.03, 0]], SILVER, { b: 0.002 }); k.pipe([[r * 0.8, y, z - 0.04, 0.0058 * q], [0.034 * q, y - 0.012 * q, z - 0.038, 0.0046 * q], [0.056 * q, y - 0.03 * q, z - 0.034, 0.0046 * q]], SILVER, k.fine ? 12 : 4); k.ball(0.061 * q, y - 0.035 * q, z - 0.033, 0.0105 * q, 0.0105 * q, 0.0105 * q, GUM, k.fine ? 14 : 5); if (k.fine) for (let i = 0; i < 5; i++) k.pipe([[r * Math.cos(i * 1.2566) * 0.98, y + r * Math.sin(i * 1.2566) * 0.98, z - 0.15, 0.0016], [r * Math.cos(i * 1.2566 + 0.6) * 0.98, y + r * Math.sin(i * 1.2566 + 0.6) * 0.98, z - 0.02, 0.0016]], PARK, 6); }); };
  function pistol(k, o) {
    const { F, w, top, frame, slide, grip, big, auto } = o, y = (k.bore = top - 0.017), q = big ? 1.0 : 0.9;
    k.use('bolt', () => {                                                     // кожух-затвор с целиком и мушкой
      const side = big ? [[F + 0.075, 0.03], [F + 0.075, top - 0.004, 0.004], [F + 0.082, top], [0.034, top], [0.042, top - 0.01, 0.004], [0.042, 0.03]] : [[F, 0.03, 0.002], [F, top - 0.01, 0.003], [F + 0.01, top], [0.032, top], [0.039, top - 0.008, 0.004], [0.039, 0.03]];
      k.plate(side, w, slide, { b: 0.0042, holes: auto ? [0, 1, 2].map((i) => k.slot(F + 0.034 + i * 0.021, 0.052, 0.014, 0.008)) : [] }); if (k.fine) { for (let i = 0; i < 8; i++) k.both((s) => k.box(s * (w / 2), 0.045, 0.032 - i * 0.0046, 0.0014, 0.024, 0.0022, slide, { b: 0.0004, rx: 0.14 })); if (!big) for (let i = 0; i < 5; i++) k.both((s) => k.box(s * (w / 2), 0.045, F + 0.012 + i * 0.0046, 0.0014, 0.02, 0.0022, slide, { b: 0.0004, rx: 0.14 })); k.box(w / 2 - 0.0035, top - 0.0095, -0.045, 0.0085, 0.018, 0.046, HOLE, { b: 0 }); k.box(w / 2 - 0.0028, top - 0.0094, -0.045, 0.0082, 0.0195, 0.042, SILVER, { b: 0.0016 }); k.box(w / 2, top - 0.02, -0.016, 0.0016, 0.004, 0.022, PARK, { b: 0.0005 }); k.text(o.name, -1, w / 2, 0.038, -0.062, 0.0085, big ? mt(0x30343a, 0.6, 0.3) : INK); }
      const S = top + 0.0125, m = BLACK; k.sight = S; k.box(0, top + 0.002, 0.024, 0.021, 0.005, 0.011, m, { b: 0.001 }); k.both((s) => { k.box(s * 0.0062, S - 0.0045, 0.024, 0.0072, 0.009, 0.0085, m, { b: 0.0006 }); if (k.fine) k.box(s * 0.006, S - 0.003, 0.0285, 0.0017, 0.0017, 0.0005, TRIT, { b: 0 }); }); if (!big) { const f = F + 0.016; k.plate([[f - 0.008, top - 0.001], [f + 0.007, top - 0.001], [f + 0.004, S], [f, S]], 0.0032, m, { b: 0.0003 }); if (k.fine) k.box(0, S - 0.0018, f + 0.0058, 0.0017, 0.0017, 0.0007, TRIT, { b: 0, rx: 0.2 }); }
    });
    if (big) { const S = k.sight; k.plate([[F, 0.032, 0.004], [F, top, 0.003], [F + 0.073, top], [F + 0.073, 0.032]], w * 0.94, CHROME, { b: 0.006, holes: [0, 1, 2].map((i) => k.slot(F + 0.018 + i * 0.019, top - 0.006, 0.012, 0.0045)) }); if (k.fine) for (let i = 0; i < 6; i++) k.box(0, top + 0.0008, F + 0.032 + i * 0.0068, 0.009, 0.0018, 0.0034, CHROME, { b: 0.0004 }); k.plate([[F + 0.004, top - 0.001], [F + 0.024, top - 0.001], [F + 0.019, S], [F + 0.015, S]], 0.0034, BLACK, { b: 0.0003 }); if (k.fine) k.box(0, S - 0.0018, F + 0.0205, 0.0017, 0.0017, 0.0007, TRIT, { b: 0, rx: 0.2 }); k.lathe([[F - 0.001, 0], [F - 0.001, 0.0066]], HOLE, { b: 0 }); k.lathe([[F - 0.0012, 0.0066], [F - 0.002, 0.0075], [F - 0.002, 0.0088], [F + 0.002, 0.0098]], SILVER, {}); }
    else { k.rod(F + 0.01, -0.03, y, 0.0072, SILVER); k.lathe([[F + 0.006, 0.0045], [F - 0.003, 0.0048], [F - 0.003, 0.0068], [F + 0.02, 0.0072]], SILVER, {}); k.lathe([[F + 0.005, 0], [F + 0.005, 0.0048]], HOLE, { b: 0 }); k.rod(F + 0.004, -0.03, y - 0.0135, 0.0036, SILVER); }
    k.muzzle = F - 0.003; if (auto) { k.brake(F - 0.042, 0.04, w, 0.032, PAINT(0x3c3e42), 2); k.plate([[F - 0.004, 0.012, 0.003], [F + 0.02, 0.012], [F + 0.02, 0.03], [F - 0.004, 0.03]], 0.02, frame); }
    const bot = F + (big ? 0.006 : 0.008); k.plate([[bot, 0.014, 0.004], [bot, 0.0295], [0.036, 0.0295], [0.05, 0.027, 0.004], [0.048, 0.016, 0.01], [0.026, 0.002], [-0.058, 0.002, 0.006], [-0.066, 0.012, 0.006]], w * 0.94, frame, { b: 0.0024 }); if (k.fine) { for (let i = 0; i < (big ? 0 : 4); i++) k.box(0, 0.0125, bot + 0.014 + i * 0.011, w * 0.8, 0.003, 0.005, frame, { b: 0.0008 }); }
    const g = [[-0.016, 0.014], [0.028, 0.014], [0.031, -0.012, 0.014], [0.054 * q, -0.096 * q, 0.005], [0.014 * q, -0.104 * q, 0.005], [0.004, -0.055, 0.02], [-0.008, -0.018, 0.012]]; k.plate(g, w + 0.003, big ? frame : grip, { r: 0.0115, n: 4 });
    if (k.fine) { const L = 0.245; if (big) k.both((s) => k.plate([[-0.006, -0.008, 0.01], [0.026, -0.008, 0.01], [0.05, -0.088, 0.01], [0.018, -0.098, 0.01]], 0.006, grip, { x: s * (w / 2 + 0.0012), r: 0.0026, n: 2 })); for (let i = 0; i < 9; i++) k.both((s) => k.box(s * (w / 2 + (big ? 0.0035 : 0.0012)), -0.018 - i * 0.0084 * q, 0.0165 + i * 0.0023 * q, 0.0018, 0.0042, 0.025, big ? LUMBER(0x3c2214) : grip, { b: 0.0007, rx: -L })); for (let i = 0; i < 6; i++) k.box(0, -0.03 - i * 0.009, 0.0375 + i * 0.0026, w * 0.55, 0.0045, 0.0035, big ? frame : grip, { b: 0.001, rx: -L });
      k.both((s) => { k.box(s * (w / 2 + 0.0006), 0.0235, -0.004, 0.0028, 0.0055, 0.03, PARK, { b: 0.0009 }); k.box(s * (w / 2 + 0.0008), 0.0255, 0.03, 0.0032, 0.0075, 0.013, PARK, { b: 0.0012, rx: -0.2 }); }); k.pin(w / 2, 0.016, -0.034, 0.0026); k.pin(w / 2, 0.011, 0.004, 0.0022); k.button(-1, w / 2 + 0.001, -0.004, -0.004, 0.0046); k.plate([[0.04, 0.03], [0.052, 0.046, 0.003], [0.058, 0.044, 0.003], [0.05, 0.026]], 0.008, PARK, { b: 0.001 }); if (auto) k.box(-(w / 2 + 0.001), 0.022, 0.012, 0.003, 0.009, 0.009, RED, { b: 0.001 }); }
    k.trigger(-0.062, -0.002, 0.004, -0.029, { m: big ? CHROME : BLACK }); k.rack = [0, 0, top - 0.008, 0.022, big ? 0.045 : 0.034];
    const ext = k.own ? (auto ? 0.075 : 0.045) : auto ? 0.04 : 0; k.use('mag', () => { k.plate([[-0.002, 0.006], [0.0215, 0.006], [(0.047 + ext * 0.26) * q, (-0.1 - ext) * q], [(0.02 + ext * 0.26) * q, (-0.107 - ext) * q]], w * 0.72, PARK, { b: 0.0016 }); k.box(0, (-0.108 - ext) * q, (0.0345 + ext * 0.26) * q, w * 0.98, 0.011, 0.046 * q, big ? PARK : frame, { b: 0.0026, rx: -0.2 }); if (k.fine) { for (let i = 0; i < 7; i++) k.both((s) => k.lathe(s > 0 ? [[0, 0.0019], [0.0003, 0]] : [[-0.0003, 0], [0, 0.0019]], HOLE, { ax: 'x', x: s * w * 0.3605, y: -0.012 - i * 0.0125, z: 0.018 + i * 0.0032, seg: 8, b: 0 })); k.round1(0.001, 0.0095, 0.021, 0.024, 0.0046); } });
    k.pistol = true; k.left = null; k.out = [0, -0.24, 0.06, 0.1]; k.grab = [0, (-0.108 - ext) * q, (0.036 + ext * 0.26) * q]; k.eye = big ? -0.42 : -0.4;
  }

  // ——— Сборка
  function gunParts(id, att, fine) { const k = new Kit(id, att, fine); (DRAW[id] || DRAW.ar15s)(k); if (att === 'suppressor') k.silencer(); return k; }
  let mat = null, glassMat = null;
  const material = () => (mat ??= Level.plain()), glass = () => (glassMat ??= Level.plain({ transparent: true, opacity: 0.13, depthWrite: false }));
  const mesh = (m, shadow = false) => { const q = new THREE.Mesh(m.isBufferGeometry ? m : m.build()[0], material()); q.castShadow = shadow; q.receiveShadow = shadow; return q; };
  /* Подробная модель. Готовые формы последних видов помним: при смене оружия туда и обратно собирать заново не нужно.
   * dispose() освобождает память видеокарты; если та же модель стоит ещё где-то (экран «Снаряжение»), three.js загрузит её снова сам. */
  const ready = new Map(), KEEP = 8;
  function gun(id, att = 'none') {
    const key = id + ':' + att; let R = ready.get(key); ready.delete(key);
    if (!R) { const k = gunParts(id, att, true), geo = {}; for (const n in k.sets) if (k.sets[n].q) geo[n] = k.sets[n].geometry(); R = { geo, k: { id, att, own: !!DRAW[id], muzzle: [0, k.bore, k.muzzle], sight: k.sight, bore: k.bore, eye: k.eye, rack: k.rack, turn: !!k.turn, pump: !!k.pump, shell: !!k.shell, pistol: !!k.pistol, top: !!k.top, hinge: k.hinge, out: k.out, grab: k.grab, far: k.far || 0, step: k.step || 0, hold: holds(k) } }; k.sets = null; }
    ready.set(key, R); if (ready.size > KEEP) ready.delete(ready.keys().next().value);
    const group = new THREE.Group(), g = { ...R.k, group, muzzle: new THREE.Vector3(...R.k.muzzle), L: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, R: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, tilt: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }, pull: 0, pop: false };
    for (const n of ['body', 'mag', 'bolt', 'lid', 'glass']) { g[n] = R.geo[n] ? mesh(R.geo[n]) : new THREE.Group(); if (n === 'glass' && R.geo.glass) g.glass.material = glass(); if (R.geo[n]) group.add(g[n]); }
    if (g.shell) g.mag.visible = false; g.dispose = () => { for (const n in R.geo) R.geo[n].dispose(); }; return g;
  }
  const carried = new Map();
  function gunFar(id, att = 'none') {                                       // в руках бойца: один меш на всех
    const key = id + att; if (!carried.has(key)) { const k = gunParts(id, att, false); carried.set(key, { geo: k.b.geometry(), muzzle: new THREE.Vector3(0, k.bore, k.muzzle) }); } return carried.get(key);
  }

  const TEAM = [
    { cloth: 0x8e9268, vest: 0x5c6046, helmet: 0x6f7450, band: 0x3a8ae8, pack: 0x666a4a },
    { cloth: 0x6c6a72, vest: 0x35363c, helmet: 0x46474e, band: 0xff5a34, pack: 0x404148 },
  ];
  // Кисть бойца (простая): сжимает цилиндр вдоль −z; side: 1 — правая, −1 — левая
  function hand(m, at, side, o) {
    const T = (x, y, z) => { const v = new THREE.Vector3(x * side, y, z).applyMatrix4(at); return [v.x, v.y, v.z]; }, G = [0.85, 0], c = 0x4a4438, seg = o.seg, bone = o.bone === undefined ? [] : [o.bone, 1];
    const tube = (pts) => m.tube(pts.map(([x, y, z, a, b]) => [...T(x, y, z), a, b ?? a, ...bone]), seg, G, c);
    tube([[0, 0, 0.062, 0.004], [0, 0, 0.06, 0.031, 0.027], [0.001, 0.002, 0.03, 0.031, 0.022], [0.002, 0.004, 0, 0.041, 0.021], [0.002, 0.003, -0.03, 0.043, 0.019], [0.002, 0, -0.046, 0.036, 0.014], [0.002, 0, -0.05, 0.004]]);
    for (let i = 0; i < 4; i++) { const x = -0.031 + i * 0.021, l = [0.9, 1.05, 1, 0.8][i], r = 0.0102 - (i === 3 ? 0.0012 : 0); tube([[x, 0.0, -0.036, r], [x, 0.002, -0.056 * l - 0.008, r], [x, -0.016, -0.078 * l, r * 0.97], [x, -0.042, -0.072 * l, r * 0.9], [x, -0.054, -0.05 * l, r * 0.84], [x, -0.055, -0.042 * l, 0.002]]); }
    tube([[-0.034, -0.004, 0.02, 0.013], [-0.05, -0.018, -0.004, 0.0125], [-0.046, -0.036, -0.03, 0.0112], [-0.034, -0.044, -0.046, 0.0095], [-0.03, -0.045, -0.052, 0.002]]);
  }
  /* Положение кисти: back — куда от ладони смотрит тыльная сторона, arm — куда уходит запястье, at — середина того, что держит рука, deep — от кости ладони до этой середины */
  function grasp(at, back, arm, deep) {
    const y = new THREE.Vector3(...back).normalize(), z = new THREE.Vector3(...arm); z.addScaledVector(y, -z.dot(y)).normalize(); const x = y.clone().cross(z), M = new THREE.Matrix4().makeBasis(x, y, z);
    return M.setPosition(new THREE.Vector3(0, -(deep ?? 0.046), -0.034).applyMatrix4(M).negate().add(new THREE.Vector3(...at)));
  }
  const HOLD = {
    grip: (k = 0) => grasp([0, -0.05, 0.036 + k], [1, 0.05, 0.25], [0.42, -0.5, 0.9], 0.036),                   // правая на рукоятке
    fore: (x, y, z, deep) => grasp([x, y, z], [-0.45, -0.7, -0.5], [-0.42, -0.68, 0.75], deep),                    // левая под цевьём
    both: () => grasp([0.006, -0.062, 0.03], [-1, -0.1, 0.1], [-0.55, -0.45, 0.8], 0.05),                      // левая поверх правой на пистолете
  };

  /* Хваты под конкретный ствол. a, b — полуоси того, что лежит в кулаке: пальцы обходят именно этот овал, поэтому не проходят насквозь.
   * elbow — куда от кисти уходит предплечье (в осях оружия) */
  const turn = (M) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, new THREE.Vector3()); return { p, q }; };
  function holds(k) {
    const dz = k.gripAt ? k.gripAt - 0.006 : 0, pistol = k.pistol, at = [0, pistol ? -0.042 : -0.048, (pistol ? 0.02 : 0.034) + (k.top ? -0.012 : k.id === 'strizh' ? -0.014 : k.id === 'bulat' ? -0.016 : 0) + dz * 0.6];
    const R = { M: grasp(at, [1, 0.12, 0.3], [0.3, -0.42, 0.9], 0.0335), a: 0.0245, b: 0.0175, side: 1, elbow: [0.34, -0.5, 0.8] }; R.trig = [0.002, -0.012, pistol ? -0.026 : k.id === 'bulat' ? -0.036 : k.top ? -0.03 : k.id === 'strizh' ? -0.033 : k.gripAt ? -0.004 : -0.014];
    let L; const l = k.left;
    if (pistol) L = { M: grasp([-0.002, -0.055, 0.016], [-1, -0.22, -0.18], [-0.35, -0.5, 0.8], 0.051), a: 0.036, b: 0.034, elbow: [-0.5, -0.5, 0.75] };
    else if (l[4] === 'post') L = { M: grasp([0, l[1], l[0]], [-1, -0.05, 0.28], [-0.3, -0.35, 0.9], l[2] + 0.0165), a: l[3], b: l[2], elbow: [-0.45, -0.5, 0.75] };
    else L = { M: grasp([0, l[1], l[0]], [-0.62, -0.78, -0.1], [-0.55, 0.05, 0.75], l[3] + 0.0135), a: l[2] * 1.12, b: l[3] - 0.002, elbow: [-0.42, -0.5, 0.75] };
    L.side = -1; const g = k.grab, r = k.rack || [0, 0, 0.06, 0, 0.03], s = r[0];
    const onMag = k.top ? grasp(g, [-0.75, 0.65, 0.15], [-0.6, -0.2, 0.8], 0.04) : pistol ? grasp([g[0], g[1] - 0.006, g[2]], [-0.25, -1, 0.1], [-0.55, -0.1, 0.8], 0.026) : k.shell ? grasp(g, [-0.72, -0.6, 0.3], [0.1, -0.8, 0.5], 0.028) : grasp(g, [-0.9, -0.42, 0.1], [-0.35, -0.4, 0.85], 0.034);
    const onRack = k.turn ? grasp([r[1], r[2], r[3]], [0.6, 0.35, 0.75], [0.35, -0.5, 0.8], 0.03) : k.pump ? L.M : pistol ? grasp([-0.004, r[2] - 0.004, r[3]], [-0.72, 0.62, 0.3], [-0.4, -0.62, 0.7], 0.033) : s < 0 ? grasp([-r[1] - 0.012, r[2], r[3]], [-0.75, 0.5, 0.45], [-0.45, -0.45, 0.8], 0.028) : grasp([r[1] + 0.016, r[2], r[3]], [0.5, -0.75, 0.35], [-0.6, -0.5, 0.65], 0.028);
    return { R, L, rest: turn(L.M), grip: turn(R.M), mag: turn(onMag), rack: turn(onRack) };
  }

  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // ——— Руки игрока: перчатка с накладками, манжета, рукав со складками. Кисть — в ладони, начало координат
  const GLOVE = mt(0x4c463a, 0.82, 0, 0x5e5748, 0.75), PALM = mt(0x33302a, 0.9, 0, 0x403c34, 0.85), ARMOR = mt(0x24262a, 0.5, 0.05, 0x3c3e42, 0.4), SEAM = mt(0x2a2620, 0.9, 0);
  function glove(k, side, o) {
    const S = side, d = o.b + 0.0165, f = -0.034, P = (pts, m, seg = 12, caps) => k.pipe(pts.map((p) => [p[0] * S, ...p.slice(1)]), m, seg, caps), lerp = lerp3;
    P([[0, 0, 0.07, 0.0215, 0.027], [0, 0.0005, 0.045, 0.0205, 0.0285], [0.0, 0.002, 0.022, 0.0198, 0.034], [0.001, 0.003, 0, 0.0188, 0.0405], [0.002, 0.003, -0.022, 0.017, 0.0425], [0.002, 0.0015, -0.04, 0.0142, 0.0415], [0.002, 0, -0.05, 0.0095, 0.037], [0.002, 0, -0.053, 0.004, 0.031]], GLOVE, 20);
    P([[0.0, -0.0075, 0.05, 0.014, 0.022], [0.0, -0.0075, 0.012, 0.0142, 0.034], [0.002, -0.0065, -0.03, 0.0112, 0.0385], [0.002, -0.005, -0.046, 0.005, 0.034]], PALM, 16); k.ball(-0.018 * S, -0.008, 0.024, 0.0175, 0.014, 0.026, GLOVE, 12);
    const finger = (J, r, pad) => { const [a, b, c, e] = J, n = [e[0] - c[0], e[1] - c[1], e[2] - c[2]], l = Math.hypot(...n) || 1, tip = (t) => [e[0] + (n[0] / l) * t, e[1] + (n[1] / l) * t, e[2] + (n[2] / l) * t];
      P([[...a, r * 1.02], [...lerp(a, b, 0.4), r * 0.97], [...lerp(a, b, 0.84), r * 0.97], [...b, r * 1.05], [...lerp(b, c, 0.2), r * 0.97], [...lerp(b, c, 0.5), r * 0.92], [...lerp(b, c, 0.84), r * 0.94], [...c, r], [...lerp(c, e, 0.3), r * 0.93], [...e, r * 0.88], [...tip(r * 0.45), r * 0.72], [...tip(r * 0.75), r * 0.4]], GLOVE, 12);
      for (const [u, v, t] of [[a, b, 0.62], [b, c, 0.5]]) { const q = lerp(u, v, t), w = lerp(u, v, t + 0.07); P([[...q, r * 1.005], [...w, r * 1.005]], SEAM, 12, false); } if (pad) { const q = lerp(a, b, 0.5), h = Math.hypot(b[1] - a[1], b[2] - a[2]) || 1, ny = -(b[2] - a[2]) / h, nz = (b[1] - a[1]) / h; k.place((q[0]) * S, q[1] + ny * r * 0.78, q[2] + nz * r * 0.78, Math.atan2(nz, ny), 0, 0, () => k.ball(0, 0, 0, r * 0.66, r * 0.42, 0.0105, ARMOR, 10)); } };
    const ring = (from, L, r, back) => { const A = o.a + r + 0.0008, B = o.b + r + 0.0008, J = [from]; let th = 0.15, p = from; for (const l of L) { let q; do { th += 0.02; q = [from[0] + (back ? -0.006 * J.length : 0), -d + B * Math.cos(th), f - back * A * Math.sin(th)]; } while (Math.hypot(q[1] - p[1], q[2] - p[2]) < l && th < 3.9); J.push(q); p = q; } return J; };
    for (let i = 0; i < 4; i++) { const x = -0.0315 + i * 0.0212, l = [0.95, 1.06, 1, 0.84][i], r = [0.0102, 0.0104, 0.01, 0.0089][i], a = [x, 0.0005, -0.041]; let J;
      if (i === 0 && o.trig) { const t = o.trig, m = lerp(a, t, 0.45), c = lerp(a, t, 0.82); J = [a, [m[0], m[1] + 0.009, m[2] - 0.006], [c[0], c[1] + 0.008, c[2] - 0.004], t]; } else { J = ring(a, [0.045 * l, 0.029 * l, 0.021 * l], r, 1); for (const q of J) q[0] = x; }
      finger(J, r, true); k.ball(x * S, 0.0095, -0.0395, 0.0094, 0.0066, 0.0118, ARMOR, 12); }
    const T = [-0.028, -0.005, 0.02], J = ring(T, [0.034, 0.03, 0.023], 0.0115, -1); J.forEach((q, i) => (q[0] = [-0.028, -0.043, -0.049, -0.05][i])); finger(J, 0.0115, false);
  }
  function arm(team, side, o = { a: 0.02, b: 0.015, elbow: null }) {
    const k = new Kit('', '', true), t = TEAM[team], S = side; k.sets = {}; k.use('arm');
    const CLOTH = mt(t.cloth, 0.95, 0, t.cloth, 0.95, 0, 1), CUFF = mt(0x3a362e, 0.85, 0, 0x4a463c, 0.8), E = o.elbow || [0, -0.05, 1];
    glove(k, side, o);
    const path = []; { let x = 0, y = 0, z = 0.055; const n = Math.hypot(...E); for (let i = 0; i <= 44; i++) { path.push([x, y, z]); const u = Math.min(1, i / 7), w = u * u * (3 - 2 * u), dx = (E[0] / n) * w, dy = (E[1] / n) * w, dz = 1 - w + (E[2] / n) * w, l = Math.hypot(dx, dy, dz), st = 0.0125; x += (dx / l) * st; y += (dy / l) * st; z += (dz / l) * st; } }
    const on = (i, r, R = r) => [...path[i], r, R]; k.pipe([on(0, 0.0235, 0.0295), on(1, 0.026, 0.0315), on(3, 0.0275, 0.0325), on(4, 0.0285, 0.0335), on(5, 0.0275, 0.0325)], CUFF, 18, false); k.pipe([on(1, 0.0265, 0.032), on(2, 0.029, 0.0345), on(3, 0.0285, 0.034)], ARMOR, 18, false);
    k.box(path[2][0], path[2][1] + 0.0285, path[2][2], 0.026, 0.004, 0.015, GLOVE, { b: 0.0012 });
    const F = []; for (let i = 4; i <= 44; i++) { const u = Math.min(1, (i - 4) / 26), w = Math.sin(i * 2.1) * 0.0016 + Math.sin(i * 0.9 + 1) * 0.0014, r = 0.0325 + u * 0.021 + (i === 4 ? -0.003 : 0) + (i === 5 ? 0.0015 : 0); F.push([path[i][0] + Math.sin(i * 1.7) * 0.0012, path[i][1] + Math.cos(i * 1.3) * 0.0012, path[i][2], r + w, r + 0.004 - w]); } k.pipe(F, CLOTH, 20);
    if (S < 0) { const c = path[7], b = path[8], a = path[6]; const top = F[3][3]; k.pipe([[...a, top - 0.002, top + 0.002], [...lerp3(a, c, 0.15), top + 0.0032, top + 0.0075], [...lerp3(c, b, 0.85), top + 0.0036, top + 0.0079], [...b, top - 0.002, top + 0.002]], GUM, 22, false); const ry = Math.atan2(b[0] - a[0], b[2] - a[2]), rx = -Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2])); k.place(...c, rx, ry, 0, () => { k.place(0, top - 0.032, 0, 0, 0, 0, () => { k.lathe([[0.034, 0.0185], [0.045, 0.0185], [0.045, 0.0145], [0.0435, 0.0135]], BLACK, { ax: 'y', x: 0, y: 0, z: 0, seg: 22 }); k.lathe([[0.0435, 0.0138], [0.0435, 0]], mt(0x2c4a40, 0.12, 0.1, 0x2c4a40, 0.12, 0.1, 0, 0.05), { ax: 'y', x: 0, y: 0, z: 0, seg: 22, b: 0 }); k.box(0.002, 0.0439, -0.003, 0.0012, 0.0004, 0.009, INK, { b: 0 }); k.box(-0.003, 0.0439, 0.001, 0.0075, 0.0004, 0.0012, INK, { b: 0 }); k.box(0.0195, 0.04, 0, 0.004, 0.004, 0.005, PARK); }); }); }
    return mesh(k.b.geometry());
  }
  // Пара рук под ствол: [правая, левая]; готовые формы храним по виду оружия
  const sleeves = new Map();
  function arms(g) {
    if (!sleeves.has(g.id)) { const H = g.hold, make = (h) => { const inv = h.M.clone().invert(), e = new THREE.Vector3(...h.elbow).transformDirection(inv), o = { a: h.a, b: h.b, elbow: [e.x, e.y, e.z] }; if (h.trig) { const t = new THREE.Vector3(...h.trig).applyMatrix4(inv); o.trig = [t.x * h.side, t.y, t.z]; } const m = arm(0, h.side, o); return m.geometry; }; sleeves.set(g.id, [make(H.R), make(H.L)]); }
    return sleeves.get(g.id);
  }

  /* ——— Движения. act() ставит магазин, затвор, крышку и обе кисти и отвечает наклоном всего оружия (g.tilt).
   * s: reload — доля перезарядки 0…1 (−1 — нет), empty — магазин пуст, cycle — доля паузы после выстрела (−1 — нет), kick — ход затвора от выстрела 0…1, held — плавный признак «заряжаю по патрону» */
  const sm = (t, a, b) => { t = (t - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }, hump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));
  const tp = new THREE.Vector3(), tq = new THREE.Quaternion();
  const mix = (out, A, B, w) => { out.p.lerpVectors(A.p, B.p, w); out.q.slerpQuaternions(A.q, B.q, w); };
  function act(g, s) {
    const T = g.tilt, H = g.hold, D = g.out, t = s.reload, on = t >= 0, empty = s.empty; let away = 0, hm = 0, hb = 0, pull = s.kick * 0.9, lift = 0, lid = 0, K = 0, Kb = 0, jolt = 0, rHand = 0, push = 0;
    const lock = g.turn || g.pump || !empty || g.hinge || g.id === 'kv74' ? 0 : 0.8; T.x = T.y = T.z = T.rx = T.ry = T.rz = 0;
    const work = (v) => { lift = sm(v, 0.2, 0.32) - sm(v, 0.74, 0.86); pull = sm(v, 0.32, 0.48) - sm(v, 0.54, 0.72); rHand = sm(v, 0, 0.18) - sm(v, 0.86, 1); };      // затвор: вверх, назад, вперёд, вниз
    if (on && g.shell) {
      hm = s.held; away = 1 - sm(t, 0.06, 0.46); push = sm(t, 0.5, 0.7); jolt = hump(t, 0.52, 0.72) * 0.6; K = s.held; g.mag.visible = t < 0.7;
    } else if (on) {
      const E = empty ? 0.7 : 0.92, u = t / E, v = (t - E) / (1 - E); hm = sm(u, 0.02, 0.15); away = sm(u, 0.17, 0.36) * (1 - 0.94 * sm(u, 0.46, 0.68)) - 0.06 * sm(u, 0.74, 0.78) * sm(u, 0.17, 0.36); jolt = hump(u, 0.74, 0.88) - 0.5 * hump(u, 0.16, 0.26);
      if (g.hinge) lid = sm(u, 0.02, 0.14) - sm(u, 0.84, 0.95); K = sm(t, 0, 0.12) - sm(t, 0.86, 1); pull = lock;
      if (empty) { if (g.turn) { hm -= sm(u, 0.84, 1); work(v); } else { hb = sm(v, 0, 0.25); pull = Math.max(lock, sm(v, 0.28, 0.48)) * (1 - sm(v, 0.56, 0.64)); jolt += hump(v, 0.56, 0.78) * 0.8; if (v > 0) { const back = sm(v, 0.7, 1); hm *= 1 - back; hb *= 1 - back; } if (g.rack && g.rack[0] > 0) Kb = sm(v, -0.1, 0.2) - sm(v, 0.7, 0.95); } } else hm -= sm(u, 0.84, 1.06);
    } else { if (g.shell) g.mag.visible = false; if (g.pistol || lock) pull = Math.max(pull, lock); if (s.cycle >= 0) { const c = s.cycle; if (g.turn) { work(sm2(c, 0.14, 0.9)); T.rz = -0.1 * rHand; T.rx = 0.05 * rHand; } else if (g.pump) { pull = sm(c, 0.22, 0.42) - sm(c, 0.5, 0.72); T.rx = -0.05 * pull; T.rz = 0.06 * pull; T.y = -0.006 * pull; } } }
    // магазин: сперва вдоль горловины, потом в сторону; наклон — вокруг места хвата
    const a2 = away * away, r = D[3] * a2, c = Math.cos(r), q = Math.sin(r), [, gy, gz] = g.grab, ox = D[0] * (g.top ? away : a2), oy = D[1] * (g.top ? sm(away, 0, 0.3) : away), oz = D[2] * a2 - push * 0.07, oY = g.shell ? D[1] * away + push * 0.035 : oy;
    g.mag.position.set(ox, oY + gy - (gy * c - gz * q), oz + gz - (gy * q + gz * c)); g.mag.rotation.x = r;
    const tr = g.rack ? g.rack[4] : 0, b = g.bore, an = lift * 1.05, k = pull * tr; g.bolt.position.set(-b * Math.sin(-an), b - b * Math.cos(an), k); g.bolt.rotation.z = an;
    if (g.hinge) { const w = lid * 1.15, [hy, hz] = g.hinge, cc = Math.cos(w), ss = Math.sin(w); g.lid.rotation.x = w; g.lid.position.set(0, hy - (hy * cc - hz * ss), hz - (hy * ss + hz * cc)); }
    // руки
    if (hm > 0.001) { mix(g.L, H.rest, H.mag, hm); tp.set(ox, oY, oz).multiplyScalar(hm); g.L.p.add(tp); } else { g.L.p.copy(H.rest.p); g.L.q.copy(H.rest.q); }
    if (hb > 0.001) { g.L.p.lerp(tp.set(H.rack.p.x, H.rack.p.y, H.rack.p.z + k), hb); g.L.q.slerp(H.rack.q, hb); } if (g.pump) g.L.p.z += k * (1 - hm);
    if (rHand > 0.001) { const y0 = H.rack.p.y - b, x0 = H.rack.p.x, C = Math.cos(an), Q = Math.sin(an); g.R.p.copy(H.grip.p).lerp(tp.set(x0 * C - y0 * Q, b + x0 * Q + y0 * C, H.rack.p.z + k), rHand); g.R.q.copy(H.grip.q).slerp(H.rack.q, rHand); } else { g.R.p.copy(H.grip.p); g.R.q.copy(H.grip.q); }
    // наклон оружия: показать горловину магазина, потом — рукоятку затвора
    if (K > 0) { const m = K * (1 - Kb); if (g.top) { T.rz += 0.3 * m; T.rx += 0.08 * m; T.y += 0.005 * m; T.x -= 0.03 * m; } else if (g.hinge) { T.rz -= 0.2 * m; T.rx += 0.14 * m; T.y += 0.035 * m; T.x -= 0.02 * m; } else if (g.pistol) { T.rz -= 0.4 * m; T.rx += 0.3 * m; T.y += 0.085 * m; T.z -= 0.07 * m; T.x -= 0.03 * m; } else if (g.shell) { T.rz -= 0.5 * m; T.rx += 0.2 * m; T.y += 0.075 * m; T.x -= 0.01 * m; T.z -= 0.03 * m; } else if (g.far) { T.rz -= 0.5 * m; T.rx += g.far * m; T.y += 0.125 * m; T.z -= 0.24 * m; T.x -= 0.05 * m; } else { T.rz -= 0.45 * m; T.rx += 0.2 * m; T.y += 0.055 * m; T.x -= 0.03 * m; }
      T.rz += 0.4 * Kb; T.rx += 0.05 * Kb; T.y += 0.01 * Kb; }
    T.y += jolt * 0.008; T.rx += jolt * 0.03; T.z += jolt * 0.004;
    g.pop = (g.turn || g.pump) && g.pull < 0.6 && pull >= 0.6; g.pull = pull;
  }
  const sm2 = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));

  function knife() {
    const g = new THREE.Group(), k = new Kit('', '', true); k.sets = {}; k.use('knife');
    k.plate([[0.05, -0.013, 0.006], [0.05, 0.015, 0.006], [0.0, 0.012, 0.03], [-0.06, 0.015, 0.004], [-0.06, -0.013, 0.004], [0.0, -0.01, 0.03]], 0.024, GUM, { r: 0.008, n: 3 }); for (let i = 0; i < 7; i++) k.box(0, 0.001, 0.036 - i * 0.0125, 0.025, 0.029, 0.003, GUM, { b: 0.001 }); k.box(0, 0.002, -0.066, 0.026, 0.05, 0.009, PARK, { b: 0.002 }); k.pin(0.0125, 0.002, 0.044, 0.004);
    k.plate([[-0.07, -0.013], [-0.07, 0.015], [-0.16, 0.015], [-0.205, 0.008, 0.03], [-0.235, -0.002], [-0.2, -0.0125, 0.04], [-0.1, -0.013]], 0.0052, CHROME, { b: 0.0021 }); k.plate([[-0.08, 0.002, 0.003], [-0.17, 0.003, 0.003], [-0.17, 0.008, 0.003], [-0.08, 0.008, 0.003]], 0.0056, PARK, { b: 0.0003 }); for (let i = 0; i < 9; i++) k.box(0, 0.0155, -0.085 - i * 0.006, 0.005, 0.003, 0.003, CHROME, { b: 0.0006 });
    const h = arm(0, 1, { a: 0.0135, b: 0.0125, elbow: [0.1, -0.35, 0.9] }), M = grasp([0, 0.001, -0.004], [0.82, 0.55, 0.1], [0.5, -0.5, 0.75], 0.029); h.applyMatrix4(M); g.add(mesh(k.b.geometry()), h); return g;
  }
  function forget() { mat?.dispose(); glassMat?.dispose(); mat = glassMat = null; for (const c of carried.values()) c.geo.dispose(); carried.clear(); for (const r of ready.values()) for (const n in r.geo) r.geo[n].dispose(); for (const s of sleeves.values()) s.forEach((q) => q.dispose()); sleeves.clear(); }
  return { gun, gunFar, gunParts, arm, arms, act, hand, grasp, HOLD, knife, TEAM, material, mesh, forget, KINDS: Object.keys(DRAW), DARK: [0.44, 0.45], STEEL: [0.45, 0.7], RUB: [0.9, 0], K: { black: 0x50535a, steel: 0x8a8d94, poly: 0x46494e, wood: 0x8a5430, tan: 0xa8946e, olive: 0x707456, lens: 0x4a6a9a } };
})();
