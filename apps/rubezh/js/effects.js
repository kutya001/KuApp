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
      uniforms: { map: { value: Effects.atlas() }, fogC: { value: new THREE.Color() }, fogD: { value: 0 } },
      // iDir: для вытянутых частиц — направление и длина; для дыма — поворот в x, признак света в y, картинка в w
      vertexShader: `attribute vec4 iPos, iCol, iDir; varying vec2 vU; varying vec4 vC; varying float vFar; varying float vAdd;
void main(){ float cell = mod( floor( iDir.w + 0.5 ), 8.0 ); vAdd = iDir.w > 7.5 ? 1.0 : 0.0; vec4 c = viewMatrix * vec4( iPos.xyz, 1.0 ); vec2 q = position.xy;
  if ( cell > 2.5 ) { vec4 e = viewMatrix * vec4( iPos.xyz + iDir.xyz, 1.0 ); vec2 a = e.xy / max( 0.1, -e.z ) - c.xy / max( 0.1, -c.z ); a = length( a ) < 1e-5 ? vec2( 0.0, 1.0 ) : normalize( a ); vec4 m = mix( c, e, q.y + 0.5 ); m.xy += vec2( -a.y, a.x ) * q.x * iPos.w; c = m; }
  else { float s = sin( iDir.x ), k = cos( iDir.x ); c.xy += mat2( k, s, -s, k ) * q * iPos.w; }
  vU = vec2( ( clamp( position.x + 0.5, 0.01, 0.99 ) + cell ) * 0.25, position.y + 0.5 ); vC = iCol; vFar = length( c.xyz ); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogC; uniform float fogD; varying vec2 vU; varying vec4 vC; varying float vFar; varying float vAdd;
void main(){ vec4 t = texture2D( map, vU ); float f = 1.0 - exp( - fogD * fogD * vFar * vFar ), a = t.a * vC.a; vec3 c = vC.rgb * t.rgb;
  gl_FragColor = vec4( mix( c, fogC, vAdd > 0.5 ? 0.0 : f ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * a * ( vAdd > 0.5 ? 1.0 - f : 1.0 ), vAdd > 0.5 ? 0.0 : a ); }`,
    });
    const mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false; mesh.renderOrder = 20; scene.add(mesh);
    this.holes = this.decalSet(0.13, low ? 120 : 260, 0); this.burns = this.decalSet(3.4, 14, 1);
    for (let i = 0; i < (low ? 1 : 2); i++) { const l = new THREE.PointLight(0xffa040, 0, 10, 2); scene.add(l); this.lights.push(l); }
    const shell = new THREE.CylinderGeometry(0.0055, 0.006, 0.03, 7); this.shellMesh = new THREE.InstancedMesh(shell, new THREE.MeshStandardMaterial({ color: 0xd8a850, metalness: 0.95, roughness: 0.28 }), 32); this.shellMesh.frustumCulled = false; this.shellMesh.count = 0; scene.add(this.shellMesh);
    for (let i = 0; i < 32; i++) this.shells.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, age: 9 });
    this.tmp = new THREE.Object3D();
  }
  // Картинки частиц: 0 дым, 1 вспышка, 2 точка, 3 полоса; и две отметины
  static atlas() {
    if (Effects.tex) return Effects.tex;
    const S = 128, d = new Uint8Array(S * 4 * S * 4), nz = Surfaces.noiseTexture().image.data, N = (x, y, c) => nz[(((y & 511) << 9) | (x & 511)) * 4 + c] / 255;
    for (let y = 0; y < S; y++) for (let x = 0; x < S * 4; x++) {
      const k = x >> 7, u = ((x % S) + 0.5) / 64 - 1, v = (y + 0.5) / 64 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u), i = (y * S * 4 + x) * 4; let A = 0, L = 1;
      if (k === 0) { const n = N(x * 2, y * 2, 0) * 0.65 + N(x * 2 + 90, y * 2, 1) * 0.35; A = Math.pow(clamp(1 - r * (0.72 + n * 0.55), 0, 1), 0.8) * (0.45 + n * 0.75); L = clamp(0.55 + n * 0.5 + v * 0.22, 0, 1); }
      else if (k === 1) { const s = 0.62 + 0.3 * Math.cos(a * 5 + 0.6) * Math.cos(a * 3) + 0.2 * (N((a * 40 + 300) | 0, 7, 1) - 0.5); A = Math.pow(clamp(1 - r / Math.max(0.2, s), 0, 1), 0.7); }
      else if (k === 2) A = Math.pow(clamp(1 - r, 0, 1), 0.6);
      else A = clamp(1 - Math.abs(u), 0, 1) ** 1.5 * clamp(1 - Math.abs(v) ** 3, 0, 1);
      d[i] = d[i + 1] = d[i + 2] = L * 255; d[i + 3] = clamp(A, 0, 1) * 255;
    }
    const t = (Effects.tex = new THREE.DataTexture(d, S * 4, S)); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  static mark(kind) {
    Effects.marks ??= []; if (Effects.marks[kind]) return Effects.marks[kind];
    const S = 128, d = new Uint8Array(S * S * 4), nz = Surfaces.noiseTexture().image.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x + 0.5) / 64 - 1, v = (y + 0.5) / 64 - 1, n = nz[((y * 3) * 512 + x * 3) * 4 + 1] / 255, r = Math.hypot(u, v) * (0.75 + n * 0.5), i = (y * S + x) * 4;
      if (kind) { const a = clamp(1 - r, 0, 1) ** 0.8 * (0.5 + n * 0.7); d[i] = 14; d[i + 1] = 12; d[i + 2] = 10; d[i + 3] = clamp(a, 0, 0.9) * 255; }
      else { const core = r < 0.3, rim = r < 0.58; d[i] = core ? 8 : 120; d[i + 1] = core ? 7 : 112; d[i + 2] = core ? 6 : 100; d[i + 3] = (core ? 0.96 : rim ? 0.75 - (r - 0.3) * 1.6 : clamp(0.9 - r, 0, 0.3)) * 255; } }
    const t = new THREE.DataTexture(d, S, S); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return (Effects.marks[kind] = t);
  }
  decalSet(size, n, kind) { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: Effects.mark(kind), transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), n); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 10; m.next = 0; m.max = n; this.scene.add(m); return m; }
  mark(set, p, n, k) { const t = this.tmp; t.position.set(p.x + n.x * 0.008, p.y + n.y * 0.008, p.z + n.z * 0.008); t.scale.setScalar(k); t.up.set(0, Math.abs(n.y) > 0.9 ? 0 : 1, Math.abs(n.y) > 0.9 ? 1 : 0); t.lookAt(t.position.x + n.x, t.position.y + n.y, t.position.z + n.z); t.rotateZ(Math.random() * 6); t.updateMatrix(); t.up.set(0, 1, 0); set.setMatrixAt(set.next, t.matrix); set.next = (set.next + 1) % set.max; set.count = Math.max(set.count, set.next || set.max); set.instanceMatrix.needsUpdate = true; }
  /* o: kind 0–3, life, size, grow, gravity, drag, alpha, color, add (светится), up (всплывает), len — длина полосы */
  emit(p, v, o) { if (this.list.length >= this.max - 60) this.list.shift(); const c = new THREE.Color(o.color ?? 0xffffff); if (!o.add && !o.kind) c.multiply(this.tone); const k = (o.light ?? 1) * (o.add ? 1 : 1); this.list.push({ x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], r: c.r * k, g: c.g * k, b: c.b * k, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * (o.spin ?? 0.8), age: 0, kind: o.kind || 0, life: o.life * (0.8 + Math.random() * 0.4), size: o.size, grow: o.grow || 0, grav: o.gravity || 0, drag: o.drag ?? 1, alpha: o.alpha ?? 1, add: o.add ? 8 : 0, len: o.len || 0.02 }); }
  burst(n, p, d, speed, wide, o) { if (this.low) n = Math.ceil(n * 0.55); const s = () => (Math.random() - 0.5) * wide; for (let i = 0; i < n; i++) { const k = speed * (0.3 + Math.random() * 0.7); this.emit(p, [(d.x + s()) * k, (d.y + s()) * k, (d.z + s()) * k], o); } }
  impact(p, n, mat) {
    if (mat === 'flesh') { this.burst(6, p, n, 2.6, 1.4, { kind: 3, life: 0.3, size: 0.02, len: 0.025, gravity: 9, color: 0x7a0d0d }); this.burst(3, p, n, 0.7, 1, { life: 0.35, size: 0.16, grow: 0.9, color: 0x6a1414, alpha: 0.6, light: 0.8 }); return; }
    const surf = MATERIALS[mat]?.surface || 'stone', c = { soil: mat === 'snow' ? 0xf4f8ff : mat === 'sand' ? 0xd8bc8c : 0x7a6248, stone: mat === 'brick' ? 0xb08878 : 0xb8b2a6, wood: 0xa88860, metal: 0x808488, soft: 0xa8946c, glass: 0xd8ecf4 }[surf] || 0xa0a0a0, sun = this.sunny * 0.9;
    this.burst(4, p, n, 1.5, 0.8, { life: 0.9, size: 0.12, grow: 1.1, drag: 3.2, gravity: 0.3, color: c, alpha: 0.5, light: sun });
    this.burst(surf === 'soil' ? 9 : 6, p, n, surf === 'soil' ? 4.6 : 3.8, 1.3, { kind: 2, life: 0.55, size: surf === 'wood' ? 0.035 : 0.026, gravity: 12, color: c, light: sun * 0.7 });
    if (surf === 'metal' || (surf === 'stone' && Math.random() < 0.45)) { this.burst(8, p, n, 8, 1.5, { kind: 3, life: 0.22, size: 0.014, len: 0.03, gravity: 10, color: 0xffb040, add: true, light: 9 }); this.emit(p, [0, 0, 0], { kind: 1, life: 0.05, size: 0.16, add: true, color: 0xffc070, light: 6 }); }
    if (surf !== 'soft' && mat !== 'leaves') this.mark(this.holes, p, n, 0.75 + Math.random() * 0.5);
  }
  light(p, k) { const l = this.lights[this.lightI++ % this.lights.length]; l.position.set(p.x, p.y, p.z); l.intensity = k; }
  muzzle(p, d, quiet) {
    if (!quiet) { this.emit(p, [0, 0, 0], { kind: 1, life: 0.05, size: 0.5, add: true, color: 0xffb060, light: 9 }); this.emit({ x: p.x + d.x * 0.2, y: p.y + d.y * 0.2, z: p.z + d.z * 0.2 }, [0, 0, 0], { kind: 2, life: 0.05, size: 0.28, add: true, color: 0xffe0a0, light: 9 }); this.light(p, 16); }
    this.burst(2, p, d, 1.4, 0.3, { life: 0.8, size: 0.09, grow: 0.9, drag: 4, alpha: 0.16, gravity: -0.3, light: this.sunny });
  }
  casing(p, n) { const s = this.shells[this.shellI++ % 32]; s.p.set(p.x, p.y, p.z); s.age = 0; s.v.set(n.x * 2 + Math.random() - 0.5, 1.6 + Math.random(), n.z * 2 + Math.random() - 0.5); }
  explosion(p, type) {
    const up = { x: 0, y: 1, z: 0 }, s = this.sunny;
    if (type === 'smoke') { const puffs = []; for (let i = 0; i < (this.low ? 26 : 46); i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 3.4; puffs.push([Math.cos(a) * r, 0.4 + Math.random() * 2.2, Math.sin(a) * r, (Math.random() - 0.5) * 0.25, Math.random() * 6.28, 0.82 + Math.random() * 0.25]); } this.clouds.push({ p: { ...p }, age: 0, dur: 15, puffs }); return; }
    this.light({ x: p.x, y: p.y + 0.6, z: p.z }, type === 'flash' ? 260 : 190);
    this.emit(p, [0, 0, 0], { kind: 1, life: 0.13, size: type === 'flash' ? 7 : 4.6, add: true, color: type === 'flash' ? 0xf4f8ff : 0xffc080, light: 14 });
    if (type === 'flash') return;
    this.burst(16, p, up, 6, 2.4, { kind: 0, life: 0.34, size: 0.9, grow: 3, drag: 4, add: true, color: 0xff7a20, light: 7 });
    this.burst(14, p, up, 4, 2.6, { kind: 0, life: 0.6, size: 0.7, grow: 2, drag: 4, color: 0xff5a18, light: 2.4, alpha: 0.8 });
    this.burst(24, p, up, 5, 2.4, { life: 2.8, size: 0.9, grow: 1.5, drag: 2.6, gravity: -0.25, color: 0x54504a, alpha: 0.72, light: s }); this.burst(14, p, { x: 0, y: 0.1, z: 0 }, 9, 2, { life: 1.7, size: 0.6, grow: 2, drag: 4.5, color: 0xa89878, alpha: 0.5, light: s });
    this.burst(30, p, up, 12, 2, { kind: 2, life: 1, size: 0.07, gravity: 14, color: 0x3a342c }); this.burst(26, p, up, 17, 2.4, { kind: 3, life: 0.45, size: 0.03, len: 0.045, gravity: 8, color: 0xffb050, add: true, light: 10 });
    this.mark(this.burns, { x: p.x, y: Math.max(0.01, p.y - 0.12), z: p.z }, up, 0.8 + Math.random() * 0.4);
  }
  setWeather(kind) {
    if (this.weather) { this.scene.remove(this.weather); this.weather.geometry.dispose(); this.weather.material.dispose(); this.weather = null; }
    if (kind === 'none' || !kind) return;
    const n = Math.round({ dust: 420, rain: 2600, snow: 2600 }[kind] * (this.low ? 0.35 : 1)), g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), d = new Float32Array(n * 4); for (let i = 0; i < d.length; i++) d[i] = Math.random();
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('seed', new THREE.InstancedBufferAttribute(d, 4)); g.instanceCount = n;
    const P = { dust: ['vec3( 1.5, -0.06, 0.5 )', 'vec2( 0.012 )', 'vec3( 1.0, 0.9, 0.7 )', 0.32], rain: ['vec3( 1.2, -15.0, 0.6 )', 'vec2( 0.011, 0.55 )', 'vec3( 0.75, 0.85, 1.0 )', 0.3], snow: ['vec3( 0.7, -1.5, 0.4 )', 'vec2( 0.022 )', 'vec3( 1.0 )', 0.85] }[kind];
    // Движение считает видеокарта: капля — это исходная точка + скорость·время, завёрнутые в куб вокруг глаз. Под крышей не идёт.
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...Light.U, lit: { value: Math.min(1.1, this.sunny) } },
      vertexShader: `attribute vec4 seed; uniform float uTime; uniform vec3 uEye, uSkyMin, uSkySize; uniform mediump sampler3D uSky; varying vec2 q; varying float fade;
void main(){ const vec3 B = vec3( 30.0, 16.0, 30.0 ); vec3 w = seed.xyz * B + ${P[0]} * ( 0.8 + 0.4 * seed.w ) * uTime; ${kind === 'rain' ? '' : 'w.xz += 0.5 * vec2( sin( uTime * ( 0.6 + seed.w ) + seed.x * 40.0 ), cos( uTime * 0.7 + seed.z * 40.0 ) );'}
  w = mod( w - uEye + B * 0.5, B ) - B * 0.5 + uEye; float sky = texture( uSky, ( w - uSkyMin ) / uSkySize ).r; fade = ( 1.0 - smoothstep( 10.0, 15.0, distance( w, uEye ) ) ) * smoothstep( 0.3, 0.55, sky ) * smoothstep( 0.3, 1.2, distance( w, uEye ) );
  vec2 s = ${P[1]} * ( 0.7 + 0.6 * seed.w ); vec3 r = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ), u = ${kind === 'rain' ? 'normalize( vec3( -0.08, 1.0, -0.04 ) )' : 'vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] )'};
  w += r * position.x * s.x + u * position.y * s.y; q = position.xy * 2.0; gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 ); if ( w.y < 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
      fragmentShader: `uniform float lit; varying vec2 q; varying float fade; void main(){ float a = ${kind === 'rain' ? 'max( 0.0, 1.0 - q.x * q.x ) * max( 0.0, 1.0 - q.y * q.y )' : 'smoothstep( 1.0, 0.25, length( q ) )'}; gl_FragColor = vec4( ${P[2]} * lit, a * fade * ${P[3]} );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    this.weather = new THREE.Mesh(g, mat); this.weather.frustumCulled = false; this.weather.renderOrder = 21; this.scene.add(this.weather);
  }
  update(dt, bullets, camera, alpha) {
    const P = this.aPos.array, C = this.aCol.array, D = this.aDir.array, eye = camera.position, order = []; let live = 0;
    for (const q of this.list) {
      if ((q.age += dt) >= q.life) continue; this.list[live++] = q;
      const k = 1 / (1 + q.drag * dt); q.vx *= k; q.vy = q.vy * k - q.grav * dt; q.vz *= k; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.spin * dt;
      if (q.grav > 5 && q.y < 0.015) { q.y = 0.015; q.vy *= -0.3; q.vx *= 0.5; q.vz *= 0.5; }
      const t = q.age / q.life; q.d = (q.x - eye.x) ** 2 + (q.y - eye.y) ** 2 + (q.z - eye.z) ** 2; q.a = q.alpha * (1 - t * t) * (q.kind === 0 && !q.add ? Math.min(1, q.age * 14) : 1); q.s = q.size + q.grow * q.age; order.push(q);
    }
    this.list.length = live;
    for (const c of this.clouds) {
      c.age += dt; const a = Math.min(1, c.age / 1.4) * Math.min(1, (c.dur - c.age) / 3) * 0.9, r = Math.min(1, 0.2 + c.age / 1.8);
      for (const u of c.puffs) { const x = c.p.x + u[0] * r, y = c.p.y + u[1] * r, z = c.p.z + u[2] * r, l = (0.62 + u[1] * 0.16) * this.sunny * u[5]; order.push({ x, y, z, r: l * 0.82 * this.tone.r, g: l * 0.82 * this.tone.g, b: l * 0.82 * this.tone.b, a: Math.max(0, a), s: 2.9, kind: 0, add: 0, rot: u[4] + u[3] * c.age, d: (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 }); }
    }
    if (this.clouds.length && this.clouds[0].age >= this.clouds[0].dur) this.clouds.shift();
    order.sort((a, b) => b.d - a.d);
    let n = 0; const put = (x, y, z, s, r, g, b, a, dx, dy, dz, w) => { if (n >= this.max) return; const i = n++ * 4; P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = s; C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = a; D[i] = dx; D[i + 1] = dy; D[i + 2] = dz; D[i + 3] = w; };
    for (const q of order) if (q.kind === 3) put(q.x, q.y, q.z, q.s, q.r, q.g, q.b, q.a, q.vx * q.len, q.vy * q.len, q.vz * q.len, 3 + q.add); else put(q.x, q.y, q.z, q.s, q.r, q.g, q.b, q.a, q.rot, 0, 0, q.kind + q.add);
    for (const b of bullets) { if (!b.tracer || b.travelled < 4) continue; const v = Math.hypot(b.vel.x, b.vel.y, b.vel.z), l = Math.min(7, v * 0.009) / v, k = (alpha - 1) * STEP; put(b.pos.x + b.vel.x * k, b.pos.y + b.vel.y * k, b.pos.z + b.vel.z * k, 0.05, 9, 5, 1.8, 1, -b.vel.x * l, -b.vel.y * l, -b.vel.z * l, 11); }
    this.geo.instanceCount = n; for (const a of [this.aPos, this.aCol, this.aDir]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = n > 0; }
    for (const l of this.lights) l.intensity = l.intensity < 0.05 ? 0 : l.intensity * Math.exp(-dt * 24);
    let c = 0; for (const s of this.shells) { if (s.age > 5) continue; s.age += dt; s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.a += dt * 14; if (s.p.y < 0.012) { s.p.y = 0.012; if (Math.abs(s.v.y) > 1) { s.v.y *= -0.35; s.v.x *= 0.5; s.v.z *= 0.5; } else s.v.set(0, 0, 0); } const t = this.tmp, flat = s.v.lengthSq() === 0; t.position.copy(s.p); t.rotation.set(flat ? 1.57 : s.a, s.a * 0.2, flat ? 0 : s.a * 0.7); t.scale.setScalar(1); t.updateMatrix(); this.shellMesh.setMatrixAt(c++, t.matrix); }
    this.shellMesh.count = c; this.shellMesh.visible = c > 0; if (c) this.shellMesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.setWeather('none'); this.geo.dispose(); this.mat.dispose(); for (const m of [this.holes, this.burns, this.shellMesh]) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } for (const l of this.lights) l.dispose(); }
}
