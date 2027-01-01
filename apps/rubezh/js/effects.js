'use strict';
/* Дым, вспышки, искры, трассеры, следы, гильзы, погода. Все частицы — один вызов отрисовки: один меш с данными на каждую частицу.
 * Смешивание с умноженной прозрачностью: одна и та же сетка рисует и непрозрачный дым, и светящиеся искры. */
class Effects {
  constructor(scene, quality, sunny, air) {
    const low = quality === 'low';
    this.scene = scene; this.max = low ? 420 : 1300; this.own = []; this.list = []; this.clouds = []; this.lights = []; this.lightI = 0; this.shells = []; this.shellI = 0; this.sunny = sunny; this.low = low;
    const t = new THREE.Color(air), top = Math.max(t.r, t.g, t.b, 0.01); this.tone = t.multiplyScalar(1 / top).lerp(new THREE.Color(1, 1, 1), 0.35);      // дым и пыль берут оттенок воздуха карты
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    const attr = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aPos = attr('iPos', 4); this.aCol = attr('iCol', 4); this.aDir = attr('iDir', 4); g.instanceCount = 0; this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { map: { value: Effects.atlas() }, uSunDir: Light.U.uSunDir, fogC: { value: new THREE.Color() }, fogD: { value: 0 } },
      // iDir: для вытянутых частиц — направление и длина; для остальных — поворот в x и зерно формы в y. w: картинка + 8, если светится, + 16, если осколок
      vertexShader: `attribute vec4 iPos, iCol, iDir; uniform vec3 uSunDir; varying vec2 vU; varying vec2 vQ; varying float vChip; varying float vLit; varying vec4 vC; varying float vFar; varying float vAdd;
void main(){ float cell = mod( floor( iDir.w + 0.5 ), 8.0 ); float w8 = mod( iDir.w, 16.0 ); vAdd = w8 > 7.5 ? 1.0 : 0.0; vChip = iDir.w > 15.5 ? 0.35 + iDir.y * 0.5 : 0.0; vQ = position.xy * 2.0; vLit = 1.0; vec4 c = viewMatrix * vec4( iPos.xyz, 1.0 ); vec2 q = position.xy;
  if ( cell > 2.5 ) { vec4 e = viewMatrix * vec4( iPos.xyz + iDir.xyz, 1.0 ); vec2 a = e.xy / max( 0.1, -e.z ) - c.xy / max( 0.1, -c.z ); a = length( a ) < 1e-5 ? vec2( 0.0, 1.0 ) : normalize( a ); vec4 m = mix( c, e, q.y + 0.5 ); m.xy += vec2( -a.y, a.x ) * q.x * iPos.w; c = m; }
  else { float s = sin( iDir.x ), k = cos( iDir.x ); vec2 o = mat2( k, s, -s, k ) * q; if ( vChip > 0.0 ) o *= vec2( 1.0, 0.45 + 0.55 * abs( cos( iDir.x * 1.7 ) ) ); else if ( cell < 0.5 && vAdd < 0.5 ) vLit = 0.9 + dot( o, normalize( ( viewMatrix * vec4( uSunDir, 0.0 ) ).xy + 0.001 ) ) * 0.55; c.xy += o * iPos.w; }
  vU = vec2( ( clamp( position.x + 0.5, 0.01, 0.99 ) + cell ) * 0.25, position.y + 0.5 ); vC = iCol; vFar = length( c.xyz ); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogC; uniform float fogD; varying vec2 vU, vQ; varying vec4 vC; varying float vFar, vAdd, vChip, vLit;
void main(){ vec4 t = texture2D( map, vU ); if ( vChip > 0.0 ) { vec2 k = abs( vQ ); t = vec4( vec3( 0.75 + 0.35 * step( 0.0, vQ.x * 0.7 + vQ.y ) ), step( k.x + k.y * ( 1.2 + vChip ) + vQ.x * vQ.y * 0.5, 0.92 ) ); } t.rgb *= vLit; float f = 1.0 - exp( - fogD * fogD * vFar * vFar ), a = t.a * vC.a; vec3 c = vC.rgb * t.rgb;
  gl_FragColor = vec4( mix( c, fogC, vAdd > 0.5 ? 0.0 : f ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * a * ( vAdd > 0.5 ? 1.0 - f : 1.0 ), vAdd > 0.5 ? 0.0 : a ); }`,
    });
    const mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false; mesh.renderOrder = 20; scene.add(mesh);
    this.holes = this.decalSet(0.2, low ? 140 : 300, 0); this.burns = this.decalSet(3.4, 14, 1);
    for (let i = 0; i < (low ? 1 : 2); i++) { const l = new THREE.PointLight(0xffa040, 0, 10, 2); scene.add(l); this.lights.push(l); }
    const shell = Effects.turned([[0, -0.0155], [0.0062, -0.0155], [0.0062, -0.0135], [0.0048, -0.0128], [0.006, -0.0115], [0.0057, 0.008], [0.0042, 0.011], [0.0042, 0.0155], [0.0034, 0.0155], [0.0034, 0.006]], low ? 6 : 9); this.shellMesh = new THREE.InstancedMesh(shell, new THREE.MeshStandardMaterial({ color: 0xd8a850, metalness: 0.95, roughness: 0.28 }), 32); this.shellMesh.frustumCulled = false; this.shellMesh.count = 0; scene.add(this.shellMesh);
    for (let i = 0; i < 32; i++) this.shells.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, age: 9, floor: 0 });
    this.tmp = new THREE.Object3D(); this.plumes = [];
  }
  // Тело вращения вокруг оси y: точки профиля — [радиус, высота]
  static turned(P, seg) {
    const g = new THREE.BufferGeometry(), v = [], ix = [], w = seg + 1; for (const [r, y] of P) for (let j = 0; j <= seg; j++) { const a = (j / seg) * 6.28318; v.push(Math.cos(a) * r, y, Math.sin(a) * r); }
    for (let i = 1; i < P.length; i++) for (let j = 1; j <= seg; j++) { const k = i * w + j, d = k - w; ix.push(d - 1, k, d, d - 1, k - 1, k); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  // Картинки частиц: 0 дым, 1 вспышка, 2 точка, 3 полоса; и две отметины
  static atlas() {
    if (Effects.tex) return Effects.tex;
    const S = 128, d = new Uint8Array(S * 4 * S * 4), nz = Surfaces.noiseTexture().image.data, N = (x, y, c) => nz[(((y & 511) << 9) | (x & 511)) * 4 + c] / 255;
    for (let y = 0; y < S; y++) for (let x = 0; x < S * 4; x++) {
      const k = x >> 7, u = ((x % S) + 0.5) / 64 - 1, v = (y + 0.5) / 64 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u), i = (y * S * 4 + x) * 4; let A = 0, L = 1;
      if (k === 0) { const n = N(x * 2, y * 2, 0) * 0.65 + N(x * 2 + 90, y * 2, 1) * 0.35; A = Math.pow(clamp(1 - r * (0.72 + n * 0.55), 0, 1), 0.8) * (0.45 + n * 0.75) * clamp((1 - r) * 3.5, 0, 1); L = clamp(0.55 + n * 0.5 + v * 0.22, 0, 1); }
      else if (k === 1) { const s = 0.62 + 0.3 * Math.cos(a * 5 + 0.6) * Math.cos(a * 3) + 0.2 * (N((a * 40 + 300) | 0, 7, 1) - 0.5); A = Math.pow(clamp(1 - r / Math.max(0.2, s), 0, 1), 0.7); }
      else if (k === 2) A = Math.pow(clamp(1 - r, 0, 1), 0.6);
      else A = clamp(1 - Math.abs(u), 0, 1) ** 1.5 * clamp(1 - Math.abs(v) ** 3, 0, 1);
      d[i] = d[i + 1] = d[i + 2] = L * 255; d[i + 3] = clamp(A, 0, 1) * 255;
    }
    const t = (Effects.tex = new THREE.DataTexture(d, S * 4, S)); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  /* Следы пуль: 4×2 клетки — камень, дерево, металл, мягкое (грунт, мешок, штукатурка) и под ними те же с обратной стороны стены: рваная сквозная дыра.
   * Рельеф — из высоты, поэтому края скола ловят свет. kind 1 — копоть от взрыва. */
  static mark(kind) {
    Effects.marks ??= []; if (Effects.marks[kind]) return Effects.marks[kind];
    const S = 128, W = kind ? S : S * 4, H = kind ? S : S * 2, d = new Uint8Array(W * H * 4), h = new Float32Array(W * H).fill(0.5), nz = Surfaces.noiseTexture().image.data, N = (x, y, c) => nz[((y & 511) * 512 + (x & 511)) * 4 + c] / 255, soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = ((x % S) + 0.5) / 64 - 1, v = ((y % S) + 0.5) / 64 - 1, i = y * W + x, j = i * 4, r = Math.hypot(u, v), a = Math.atan2(v, u), n = N(x * 3, y * 3, 1); let c, A, z = 0.5;
      if (kind) { const q = r * (0.72 + n * 0.5), ray = 0.75 + 0.25 * N((a * 60 + 300) | 0, 9, 1); c = [18, 15, 13]; A = clamp((1 - q) ** 0.85 * ray * (0.55 + n * 0.75), 0, 0.92) || 0; }
      else {
        const m = x >> 7, back = y >= S, edge = 0.5 + 0.34 * (N((Math.cos(a) * 45 + 200 + m * 70) | 0, (Math.sin(a) * 45 + 200 + (back ? 120 : 0)) | 0, 1) - 0.5) * 2 + (back ? 0.2 : 0), core = back ? 0.2 + 0.1 * n : 0.13;
        if (m === 0) { const chip = 1 - soft(edge - 0.06, edge, r), deep = 1 - soft(core, core + 0.07, r); z = 0.5 - chip * (0.34 - r * 0.35) - deep * 0.3; const k = 0.8 + n * 0.4; c = deep > 0.5 ? [16, 14, 12] : [168 * k, 160 * k, 148 * k]; A = Math.max(chip * 0.95, (1 - soft(0.3, 0.98, r)) * 0.3); if (!chip) c = [70, 64, 58]; }
        else if (m === 1) { const g = Math.hypot(u * (back ? 0.62 : 0.8), v * 1.9), e = 0.34 + 0.4 * N(x * 9, (y >> 2) + 40, 2) + (back ? 0.14 : 0), chip = 1 - soft(e - 0.08, e, g), deep = 1 - soft(core, core + 0.06, r); z = 0.5 - chip * 0.2 + (N(x >> 1, y * 6, 2) - 0.5) * 0.3 * chip - deep * 0.35; const k = 0.7 + N(x >> 1, y * 5, 2) * 0.6; c = deep > 0.5 ? [14, 10, 8] : [196 * k, 152 * k, 102 * k]; A = chip * 0.96; }
        else if (m === 2) { const pet = back ? 0.3 + 0.13 * Math.cos(a * 5 + n * 2) : 0.27, deep = 1 - soft(pet - 0.1, pet - 0.05, r), lip = soft(pet - 0.08, pet, r) * (1 - soft(pet + 0.02, pet + 0.2, r)), bare = 1 - soft(0.4, 0.5 + n * 0.14, r); z = 0.5 + lip * (back ? 0.5 : 0.28) - deep * 0.3; const k = 0.75 + n * 0.5; c = deep > 0.5 ? [8, 8, 9] : lip > 0.3 ? [206 * k, 208 * k, 210 * k] : [104 * k, 96 * k, 90 * k]; A = Math.max(deep, lip, bare * 0.85, (1 - soft(0.4, 0.9, r)) * 0.25); }
        else { const e = (back ? 0.6 : 0.42) + n * 0.22, chip = 1 - soft(e - 0.2, e, r); z = 0.5 - chip * 0.3; const k = 0.55 + n * 0.4; c = [74 * k, 62 * k, 50 * k]; A = chip * (back ? 0.9 : 0.72); }
      }
      d[j] = Math.min(255, c[0]); d[j + 1] = Math.min(255, c[1]); d[j + 2] = Math.min(255, c[2]); d[j + 3] = clamp(A, 0, 1) * 255; h[i] = z;
    }
    const make = (data, color) => { const t = new THREE.DataTexture(data, W, H); if (color) t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }, map = make(d, true);
    if (!kind) { const q = new Uint8Array(W * H * 4), at = (x, y) => h[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = (at(x - 1, y) - at(x + 1, y)) * 5, Y = (at(x, y - 1) - at(x, y + 1)) * 5, l = Math.hypot(X, Y, 1), i = (y * W + x) * 4; q[i] = (X / l) * 127 + 128; q[i + 1] = (Y / l) * 127 + 128; q[i + 2] = (1 / l) * 127 + 128; q[i + 3] = 255; } map.relief = make(q); }
    return (Effects.marks[kind] = map);
  }
  decalSet(size, n, kind) {
    const g = new THREE.PlaneGeometry(size, size), map = Effects.mark(kind), mat = new THREE.MeshStandardMaterial({ map, normalMap: this.low ? null : map.relief || null, transparent: true, depthWrite: false, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), m = new THREE.InstancedMesh(g, mat, n);
    if (!kind) {                                                             // клетка картинки — своя у каждой дырки
      m.cell = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); m.cell.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iCell', m.cell);
      mat.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute vec2 iCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n{ vec2 at = ( iCell + 0.02 + uv * 0.96 ) * vec2( 0.25, 0.5 ); vMapUv = at;\n#ifdef USE_NORMALMAP\n vNormalMapUv = at;\n#endif\n}'); }; mat.customProgramCacheKey = () => 'hole';
    }
    m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 10; m.next = 0; m.max = n; this.scene.add(m); return m;
  }
  mark(set, p, n, k, cell = 0, back = 0) { const t = this.tmp; if (set.cell) { set.cell.setXY(set.next, cell, back); set.cell.needsUpdate = true; } t.position.set(p.x + n.x * 0.008, p.y + n.y * 0.008, p.z + n.z * 0.008); t.scale.setScalar(k); t.up.set(0, Math.abs(n.y) > 0.9 ? 0 : 1, Math.abs(n.y) > 0.9 ? 1 : 0); t.lookAt(t.position.x + n.x, t.position.y + n.y, t.position.z + n.z); if (cell !== 1) t.rotateZ(Math.random() * 6); else if (Math.random() < 0.5) t.rotateZ(Math.PI); t.updateMatrix(); t.up.set(0, 1, 0); set.setMatrixAt(set.next, t.matrix); set.next = (set.next + 1) % set.max; set.count = Math.max(set.count, set.next || set.max); set.instanceMatrix.needsUpdate = true; }
  /* o: kind 0 дым, 1 вспышка, 2 точка, 3 полоса, 4 осколок; trail — тянет за собой дымок; life, size, grow, gravity, drag, alpha, color, add (светится), up (всплывает), len — длина полосы */
  emit(p, v, o) { if (this.list.length >= this.max - 60) this.list.shift(); const c = new THREE.Color(o.color ?? 0xffffff); if (!o.add && !o.kind) c.multiply(this.tone); if (o.kind === 4) o = { spin: 22, ...o }; const k = (o.light ?? 1) * (o.add ? 1 : 1); this.list.push({ x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], r: c.r * k, g: c.g * k, b: c.b * k, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * (o.spin ?? 0.8), age: 0, kind: o.kind || 0, life: o.life * (0.8 + Math.random() * 0.4), size: o.size, grow: o.grow || 0, grav: o.gravity || 0, drag: o.drag ?? 1, alpha: o.alpha ?? 1, add: o.add ? 8 : 0, len: o.len || 0.02, seed: Math.random(), trail: o.trail ? 0.02 : 0, late: o.late || 0 }); }
  burst(n, p, d, speed, wide, o) { if (this.low) n = Math.ceil(n * 0.55); const s = () => (Math.random() - 0.5) * wide; for (let i = 0; i < n; i++) { const k = speed * (0.3 + Math.random() * 0.7); this.emit(p, [(d.x + s()) * k, (d.y + s()) * k, (d.z + s()) * k], o); } }
  // Чем пылит и крошится материал: цвет пыли, клетка следа
  static stuff(mat) {
    const surf = MATERIALS[mat]?.surface || 'stone', dust = { snow: 0xf4f8ff, sand: 0xd8bc8c, brick: 0xb08878, plaster: 0xd8cdb8, asphalt: 0x77767a, sandstone: 0xcdb48c, tile: 0xa8705a }[mat] || { soil: 0x7a6248, stone: 0xb8b2a6, wood: 0xa88860, metal: 0x808488, soft: 0xa8946c, glass: 0xd8ecf4 }[surf] || 0xa0a0a0;
    return { surf, dust, cell: { stone: 0, wood: 1, metal: 2, glass: 2 }[surf] ?? 3 };
  }
  impact(p, n, mat) {
    const sun = this.sunny * 0.9;
    if (mat === 'flesh') {
      this.burst(7, p, n, 2.8, 1.4, { kind: 3, life: 0.3, size: 0.018, len: 0.025, gravity: 9, color: 0x7a0d0d }); this.burst(4, p, { x: -n.x * 0.5, y: 0.35, z: -n.z * 0.5 }, 1.6, 1, { kind: 2, life: 0.5, size: 0.028, gravity: 9, color: 0x5c0c0c });
      this.burst(3, p, n, 0.7, 1, { life: 0.4, size: 0.14, grow: 1, color: 0x6a1414, alpha: 0.55, light: 0.8 }); this.burst(2, p, n, 0.9, 1, { life: 0.55, size: 0.12, grow: 0.9, drag: 3, color: 0x8c8478, alpha: 0.35, light: sun }); return;
    }
    const { surf, dust, cell } = Effects.stuff(mat), soil = surf === 'soil', up = { x: n.x, y: n.y + 0.25, z: n.z };
    this.burst(4, p, n, 1.5, 0.8, { life: 0.9, size: 0.12, grow: 1.1, drag: 3.2, gravity: 0.3, color: dust, alpha: 0.5, light: sun });
    if (surf !== 'metal') this.burst(1, p, n, 3.2, 0.25, { life: 0.55, size: 0.08, grow: 1.5, drag: 5, color: dust, alpha: 0.6, light: sun });      // плотная струйка по нормали
    this.burst(soil ? 9 : 7, p, up, soil ? 4.2 : 3.8, 1.3, { kind: soil ? 2 : 4, life: 0.75, size: surf === 'wood' ? 0.06 : surf === 'metal' ? 0.022 : 0.036, gravity: 12, color: surf === 'wood' ? 0xc8a070 : dust, light: sun * 0.75 });
    if (surf === 'metal' || (surf === 'stone' && Math.random() < 0.45)) { this.burst(9, p, n, 8, 1.5, { kind: 3, life: 0.24, size: 0.013, len: 0.03, gravity: 10, color: 0xffb040, add: true, light: 9 }); this.emit(p, [0, 0, 0], { kind: 1, life: 0.05, size: 0.16, add: true, color: 0xffc070, light: 6 }); }
    if (mat !== 'leaves' && surf !== 'glass') this.mark(this.holes, p, n, 0.75 + Math.random() * 0.5, cell);
  }
  // Пуля вышла с обратной стороны стены: рваная сквозная дыра и сноп пыли и щепок наружу. n — наружная нормаль этой стороны
  pierce(p, n, mat) {
    const { surf, dust, cell } = Effects.stuff(mat), sun = this.sunny * 0.9; if (mat === 'flesh') return this.impact(p, n, mat);
    this.burst(7, p, n, 3.6, 0.55, { life: 1, size: 0.13, grow: 1.5, drag: 3.6, gravity: 0.2, color: dust, alpha: 0.55, light: sun }); this.burst(2, p, n, 5, 0.2, { life: 0.5, size: 0.09, grow: 2.2, drag: 5, color: dust, alpha: 0.6, light: sun });
    if (surf === 'metal') { this.burst(12, p, n, 11, 0.8, { kind: 3, life: 0.3, size: 0.014, len: 0.03, gravity: 10, color: 0xffb040, add: true, light: 9 }); this.emit(p, [0, 0, 0], { kind: 1, life: 0.05, size: 0.22, add: true, color: 0xffc070, light: 7 }); }
    else if (surf === 'glass') this.burst(14, p, n, 4, 1, { kind: 4, life: 0.9, size: 0.035, gravity: 11, color: 0xdcecf2, light: 1.1 });
    else this.burst(surf === 'wood' ? 15 : 12, p, n, surf === 'wood' ? 6.5 : 5.5, 0.85, { kind: 4, life: 0.95, size: surf === 'wood' ? 0.085 : 0.05, gravity: 12, color: surf === 'wood' ? 0xd0a878 : dust, light: sun * 0.8 });
    if (surf !== 'glass' && mat !== 'leaves') this.mark(this.holes, p, n, 1.15 + Math.random() * 0.45, cell, 1);
  }
  // Столбы дыма за оградой: list — [x, y, z, размер, тёмный ли]
  smoke(list) { this.plumes = (list || []).slice(0, this.low ? 1 : 3).map(([x, y, z, k, dark]) => ({ x, y, z, k, dark, next: 0 })); for (const q of this.plumes) for (let i = 0; i < 16; i++) { this.puff(q); const u = this.list[this.list.length - 1]; u.age = u.life * (i / 16); u.x += u.vx * u.age; u.y += u.vy * u.age; u.z += u.vz * u.age; } }
  puff(q) { const r = () => Math.random() - 0.5; this.emit({ x: q.x + r() * q.k, y: q.y, z: q.z + r() * q.k }, [1.1 + r() * 0.4, 2.1 + r() * 0.5, 0.5 + r() * 0.4], { life: 13, size: q.k * 1.3, grow: q.k * 0.32, drag: 0, alpha: 0.5, color: q.dark ? 0x34322f : 0x9a9894, light: this.sunny * 0.9, spin: 0.25, late: 1 }); }
  light(p, k) { const l = this.lights[this.lightI++ % this.lights.length]; l.position.set(p.x, p.y, p.z); l.intensity = k; }
  muzzle(p, d, quiet) {
    if (!quiet) { this.emit(p, [0, 0, 0], { kind: 1, life: 0.05, size: 0.5, add: true, color: 0xffb060, light: 9 }); this.emit({ x: p.x + d.x * 0.2, y: p.y + d.y * 0.2, z: p.z + d.z * 0.2 }, [0, 0, 0], { kind: 2, life: 0.05, size: 0.28, add: true, color: 0xffe0a0, light: 9 }); this.light(p, 16); }
    this.burst(3, p, d, 2.2, 0.35, { life: 0.9, size: 0.09, grow: 1, drag: 4, alpha: 0.2, gravity: -0.3, light: this.sunny }); if (!quiet && !this.low) this.burst(3, p, d, 9, 0.5, { kind: 3, life: 0.1, size: 0.01, len: 0.02, add: true, color: 0xffc070, light: 7 });
  }
  casing(p, n) { const s = this.shells[this.shellI++ % 32]; s.p.set(p.x, p.y, p.z); s.age = 0; s.v.set(n.x * 2 + Math.random() - 0.5, 1.6 + Math.random(), n.z * 2 + Math.random() - 0.5); s.yaw = Math.random() * 6; s.rest = false; const hit = this.world?.raycast({ x: p.x + n.x * 0.3, y: p.y, z: p.z + n.z * 0.3 }, { x: 0, y: -1, z: 0 }, 6); s.floor = Math.max(0, hit ? p.y - hit.t : 0); }
  explosion(p, type) {
    const up = { x: 0, y: 1, z: 0 }, s = this.sunny;
    if (type === 'smoke') { const puffs = []; for (let i = 0; i < (this.low ? 26 : 46); i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 3.4; puffs.push([Math.cos(a) * r, 0.4 + Math.random() * 2.2, Math.sin(a) * r, (Math.random() - 0.5) * 0.25, Math.random() * 6.28, 0.82 + Math.random() * 0.25]); } this.clouds.push({ p: { ...p }, age: 0, dur: 15, puffs }); return; }
    this.light({ x: p.x, y: p.y + 0.6, z: p.z }, type === 'flash' ? 260 : 190);
    this.emit(p, [0, 0, 0], { kind: 1, life: 0.13, size: type === 'flash' ? 7 : 4.6, add: true, color: type === 'flash' ? 0xf4f8ff : 0xffc080, light: 14 });
    if (type === 'flash') return;
    this.burst(16, p, up, 6, 2.4, { kind: 0, life: 0.34, size: 0.9, grow: 3, drag: 4, add: true, color: 0xff7a20, light: 7 });
    this.burst(14, p, up, 4, 2.6, { kind: 0, life: 0.6, size: 0.7, grow: 2, drag: 4, color: 0xff5a18, light: 2.4, alpha: 0.8 });
    this.burst(24, p, up, 5, 2.4, { life: 2.8, size: 0.9, grow: 1.5, drag: 2.6, gravity: -0.25, color: 0x54504a, alpha: 0.72, light: s }); this.burst(14, p, { x: 0, y: 0.1, z: 0 }, 9, 2, { life: 1.7, size: 0.6, grow: 2, drag: 4.5, color: 0xa89878, alpha: 0.5, light: s });
    this.burst(34, p, up, 12, 2, { kind: 4, life: 1.3, size: 0.1, gravity: 14, color: 0x5a5046, light: s }); this.burst(7, p, up, 13, 1.7, { kind: 4, life: 1.5, size: 0.17, gravity: 13, color: 0x3a342c, light: s, trail: true }); this.burst(6, p, up, 1.6, 1.2, { life: 5, size: 1.1, grow: 0.9, drag: 1.2, gravity: -0.5, color: 0x34312d, alpha: 0.42, light: s });
    this.burst(10, p, up, 3, 2.6, { kind: 2, life: 2.2, size: 0.02, gravity: 1.2, drag: 2, color: 0xff8030, add: true, light: 6 }); this.burst(26, p, up, 17, 2.4, { kind: 3, life: 0.45, size: 0.03, len: 0.045, gravity: 8, color: 0xffb050, add: true, light: 10 });
    this.mark(this.burns, { x: p.x, y: Math.max(0.01, p.y - 0.12), z: p.z }, up, 0.8 + Math.random() * 0.4);
  }
  setWeather(kind) {
    if (this.weather) { this.scene.remove(this.weather); this.weather.geometry.dispose(); this.weather.material.dispose(); this.weather = null; }
    if (kind === 'none' || !kind) return;
    const n = Math.round({ dust: 420, rain: 2600, snow: 2600, pollen: 300, ash: 420 }[kind] * (this.low ? 0.35 : 1)), g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), d = new Float32Array(n * 4); for (let i = 0; i < d.length; i++) d[i] = Math.random();
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('seed', new THREE.InstancedBufferAttribute(d, 4)); g.instanceCount = n;
    const P = { pollen: ['vec3( 0.4, 0.05, 0.25 )', 'vec2( 0.011 )', 'vec3( 1.0, 0.95, 0.7 )', 0.5], ash: ['vec3( 0.7, 0.12, 0.3 )', 'vec2( 0.012, 0.009 )', 'vec3( 1.0, 0.72, 0.5 )', 0.42], dust: ['vec3( 1.5, -0.06, 0.5 )', 'vec2( 0.012 )', 'vec3( 1.0, 0.9, 0.7 )', 0.32], rain: ['vec3( 1.2, -15.0, 0.6 )', 'vec2( 0.011, 0.55 )', 'vec3( 0.75, 0.85, 1.0 )', 0.3], snow: ['vec3( 0.7, -1.5, 0.4 )', 'vec2( 0.022 )', 'vec3( 1.0 )', 0.85] }[kind];
    // Движение считает видеокарта: капля — это исходная точка + скорость·время, завёрнутые в куб вокруг глаз. Под крышей не идёт.
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...Light.U, lit: { value: Math.min(1.1, this.sunny) } },
      vertexShader: `attribute vec4 seed; uniform float uTime; uniform vec3 uEye, uSkyMin, uSkySize; uniform mediump sampler3D uSky; varying vec2 q; varying float fade;
void main(){ const vec3 B = vec3( 30.0, 16.0, 30.0 ); vec3 w = seed.xyz * B + ${P[0]} * ( 0.8 + 0.4 * seed.w ) * uTime; ${kind === 'rain' ? '' : 'w.xz += 0.5 * vec2( sin( uTime * ( 0.6 + seed.w ) + seed.x * 40.0 ), cos( uTime * 0.7 + seed.z * 40.0 ) );'}
  w = mod( w - uEye + B * 0.5, B ) - B * 0.5 + uEye; float sky = texture( uSky, ( ( w - uSkyMin ) / uSkySize ).xzy ).r; fade = ( 1.0 - smoothstep( 10.0, 15.0, distance( w, uEye ) ) ) * smoothstep( 0.3, 0.55, sky ) * smoothstep( 0.3, 1.2, distance( w, uEye ) );
  vec2 s = ${P[1]} * ( 0.7 + 0.6 * seed.w ); vec3 r = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ), u = ${kind === 'rain' ? 'normalize( vec3( -0.08, 1.0, -0.04 ) )' : 'vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] )'};
  w += r * position.x * s.x + u * position.y * s.y; q = position.xy * 2.0; gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 ); if ( w.y < 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
      fragmentShader: `uniform float lit; varying vec2 q; varying float fade; void main(){ float a = ${kind === 'rain' ? 'max( 0.0, 1.0 - q.x * q.x ) * max( 0.0, 1.0 - q.y * q.y )' : 'smoothstep( 1.0, 0.25, length( q ) )'}; gl_FragColor = vec4( ${P[2]} * lit, a * fade * ${P[3]} );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    this.weather = new THREE.Mesh(g, mat); this.weather.frustumCulled = false; this.weather.renderOrder = 21; this.scene.add(this.weather);
  }
  update(dt, bullets, camera, alpha) {
    for (const q of this.plumes) if ((q.next -= dt) <= 0) { q.next = 0.8; if (this.list.length < this.max * 0.6) this.puff(q); }
    const P = this.aPos.array, C = this.aCol.array, D = this.aDir.array, eye = camera.position, order = [], tails = []; let live = 0;
    for (const q of this.list) {
      if ((q.age += dt) >= q.life) continue; this.list[live++] = q;
      const k = 1 / (1 + q.drag * dt); q.vx *= k; q.vy = q.vy * k - q.grav * dt; q.vz *= k; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.spin * dt;
      if (q.grav > 5 && q.y < 0.015) { q.y = 0.015; q.vy *= -0.3; q.vx *= 0.5; q.vz *= 0.5; }
      if (q.trail && (q.trail -= dt) <= 0) { q.trail = 0.045; if (q.age < 0.9 && q.y > 0.05) tails.push(q); }
      const t = q.age / q.life; q.d = (q.x - eye.x) ** 2 + (q.y - eye.y) ** 2 + (q.z - eye.z) ** 2; q.a = q.alpha * (1 - t * t) * (q.kind === 0 && !q.add ? Math.min(1, q.age * (q.late ? 0.6 : 14)) : 1); q.s = q.size + q.grow * q.age; order.push(q);
    }
    this.list.length = live; for (const q of tails) this.emit(q, [0, 0.3, 0], { life: 0.9, size: 0.16, grow: 0.7, drag: 2, color: 0x6a6660, alpha: 0.4, light: this.sunny });
    for (const c of this.clouds) {
      c.age += dt; const a = Math.min(1, c.age / 1.4) * Math.min(1, (c.dur - c.age) / 3) * 0.9, r = Math.min(1, 0.2 + c.age / 1.8);
      for (const u of c.puffs) { const x = c.p.x + u[0] * r, y = c.p.y + u[1] * r, z = c.p.z + u[2] * r, l = (0.62 + u[1] * 0.16) * this.sunny * u[5]; order.push({ x, y, z, r: l * 0.82 * this.tone.r, g: l * 0.82 * this.tone.g, b: l * 0.82 * this.tone.b, a: Math.max(0, a), s: 2.9, kind: 0, add: 0, rot: u[4] + u[3] * c.age, d: (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 }); }
    }
    if (this.clouds.length && this.clouds[0].age >= this.clouds[0].dur) this.clouds.shift();
    order.sort((a, b) => b.d - a.d);
    let n = 0; const put = (x, y, z, s, r, g, b, a, dx, dy, dz, w) => { if (n >= this.max) return; const i = n++ * 4; P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = s; C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = a; D[i] = dx; D[i + 1] = dy; D[i + 2] = dz; D[i + 3] = w; };
    for (const q of order) if (q.kind === 3) put(q.x, q.y, q.z, q.s, q.r, q.g, q.b, q.a, q.vx * q.len, q.vy * q.len, q.vz * q.len, 3 + q.add); else put(q.x, q.y, q.z, q.s, q.r, q.g, q.b, q.a, q.rot, q.seed || 0, 0, q.kind === 4 ? 18 : q.kind + q.add);
    for (const b of bullets) { if (!b.tracer || b.travelled < 4) continue; const v = Math.hypot(b.vel.x, b.vel.y, b.vel.z), l = Math.min(7, v * 0.009) / v, k = (alpha - 1) * STEP; put(b.pos.x + b.vel.x * k, b.pos.y + b.vel.y * k, b.pos.z + b.vel.z * k, 0.05, 9, 5, 1.8, 1, -b.vel.x * l, -b.vel.y * l, -b.vel.z * l, 11); }
    this.geo.instanceCount = n; for (const a of [this.aPos, this.aCol, this.aDir]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = n > 0; }
    for (const l of this.lights) l.intensity = l.intensity < 0.05 ? 0 : l.intensity * Math.exp(-dt * 24);
    let c = 0; for (const s of this.shells) { if (s.age > 5) continue; s.age += dt; s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.a += dt * 14; const lie = s.floor + 0.007; if (!s.rest) s.yaw += dt * 9; if (s.p.y < lie) { s.p.y = lie; if (s.v.y < -0.7) { s.v.y *= -0.42; s.v.x = s.v.x * 0.6 + (Math.random() - 0.5) * 0.5; s.v.z = s.v.z * 0.6 + (Math.random() - 0.5) * 0.5; } else if (Math.hypot(s.v.x, s.v.z) > 0.12) { s.v.y = 0; s.v.x *= Math.exp(-dt * 5); s.v.z *= Math.exp(-dt * 5); } else { s.v.set(0, 0, 0); s.rest = true; } } const t = this.tmp, flat = s.p.y <= lie; t.position.copy(s.p); t.rotation.set(flat ? 1.5708 : s.a, 0, flat ? s.yaw : s.a * 0.7); t.scale.setScalar(1); t.updateMatrix(); this.shellMesh.setMatrixAt(c++, t.matrix); }
    this.shellMesh.count = c; this.shellMesh.visible = c > 0; if (c) this.shellMesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.setWeather('none'); this.geo.dispose(); this.mat.dispose(); for (const m of [this.holes, this.burns, this.shellMesh]) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } for (const l of this.lights) l.dispose(); }
}
