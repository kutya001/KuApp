'use strict';
/* Отрисовка боя: сцена, камера, бойцы, оружие в руках, последние проходы.
 * Качество: «Низкая» рисует сразу на экран; «Средняя» и «Высокая» — в промежуточный кадр со сглаживанием, свечением и обработкой цвета.
 * Разрешение подстраивается само: если устройство не успевает, картинка становится чуть мягче, а не дёргается. */
class View {
  constructor(canvas, quality) {
    const low = quality === 'low', Q = { low: [0.5, 1.15, 2048, 512], medium: [0.5, 1.5, 2048, 512], high: [0.55, 2, 4096, 1024] }[quality];
    this.quality = quality; this.low = low; this.minScale = Q[0]; this.maxRatio = Q[1]; this.shadowSize = Q[2]; this.skySize = Q[3];
    this.three = new THREE.WebGLRenderer({ canvas, antialias: low && hasTouch(), powerPreference: 'high-performance', alpha: false, stencil: false });
    // Сглаживание на «Низкой» — только телефонам: их видеокарты делают его почти даром, а у слабых компьютеров это четверть кадра
    this.three.toneMapping = THREE.ACESFilmicToneMapping; this.three.toneMappingExposure = low ? 1.18 : 1.05; this.three.shadowMap.enabled = true; this.three.shadowMap.type = THREE.PCFShadowMap; this.three.info.autoReset = false;
    this.scene = new THREE.Scene(); this.viewScene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(75, 1, 0.08, 600); this.viewCamera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    this.soldiers = new Map(); this.nades = new Map(); this.flags = []; this.gunRoot = new THREE.Group(); this.viewScene.add(this.gunRoot); this.gunKey = ''; this.armsKey = -1; this.arms = [];
    Object.assign(this, { map: null, level: null, gun: null, flashTime: 0, kick: 0, bob: 0, shake: 0, hurtLevel: 0, time: 0, eyeY: 0, fov: 78, scale: 1, autoScale: true, land: 0, here: 1, sunHere: 1, checkIn: 0, slow: 0, fast: 0, lockUp: 0, seen: 0, seenTime: 0 });
    this.sway = { x: 0, y: 0, lastYaw: 0, lastPitch: 0 }; this.v = new THREE.Vector3();
    Light.setup(quality); Models.forget(); this.post();
    const star = new THREE.PlaneGeometry(0.28, 0.28); this.flash = new THREE.Group();
    const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { map: { value: Effects.atlas() } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'uniform sampler2D map; varying vec2 u; void main(){ float a = texture2D( map, vec2( ( u.x * 0.98 + 1.01 ) * 0.25, u.y ) ).a; gl_FragColor = vec4( vec3( 6.0, 3.0, 1.0 ) * a + vec3( 6.0 ) * a * a * a, a );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const f1 = new THREE.Mesh(star, fm), f2 = new THREE.Mesh(star, fm); f2.rotation.y = Math.PI / 2; f2.scale.x = 1.4; f2.position.z = -0.1; this.flash.add(f1, f2); this.flash.visible = false; this.gunLight = new THREE.PointLight(0xffa050, 0, 3, 2); this.gunLight.position.set(0.1, 0, -0.9); this.viewScene.add(this.gunLight);
    this.knife = Models.knife(); this.knife.visible = false; this.viewScene.add(this.knife);
    this.bomb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.3), new THREE.MeshStandardMaterial({ color: 0x3a3f36, emissive: 0x330000, roughness: 0.6 }));
    this.nadeGeo = new THREE.CapsuleGeometry(0.045, 0.05, 4, 10); this.nadeMat = { frag: 0x3f4a30, flash: 0xa8aeb4, smoke: 0x6a7480 }; for (const k in this.nadeMat) this.nadeMat[k] = new THREE.MeshStandardMaterial({ color: this.nadeMat[k], metalness: 0.5, roughness: 0.45 });
  }

  // ——— Последние проходы: свечение ярких мест и общая обработка кадра одним шейдером
  post() {
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    const V = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', mat = (f, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: f, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
    const GRADE = `c = mix( vec3( dot( c, vec3( 0.299, 0.587, 0.114 ) ) ), c, 1.0 - hurt * 0.85 ); float y = dot( c, vec3( 0.299, 0.587, 0.114 ) ); c = mix( vec3( y ), c, sat ); c += c * ( 1.0 - c ) * ( 1.0 - c ) * lift; c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.24 ); c *= mix( darkC, lightC, smoothstep( 0.1, 0.75, y ) );`;
    const TAIL = `float r = dot( u - 0.5, u - 0.5 ); `;
    this.over = mat(`uniform float hurt, flash; varying vec2 u; void main(){ ${TAIL} float a = hurt * smoothstep( 0.05, 0.42, r ) * 0.85; gl_FragColor = vec4( mix( vec3( 0.42, 0.02, 0.0 ), vec3( 1.0 ), flash ), max( a, flash ) ); }`, { hurt: { value: 0 }, flash: { value: 0 } }, { transparent: true });
    if (this.low) return;
    const U = (o) => Object.fromEntries(Object.entries({ map: null, px: new THREE.Vector2(), ...o }).map(([k, v]) => [k, { value: v }]));
    this.down = mat(`uniform sampler2D map; uniform vec2 px; uniform float cut; varying vec2 u; vec3 s( vec2 o ){ vec3 c = min( texture2D( map, u + o * px ).rgb, vec3( 12.0 ) ); float b = max( c.r, max( c.g, c.b ) ); return c * mix( 1.0, max( 0.0, b - 1.1 ) / max( b, 0.001 ), cut ); }
void main(){ gl_FragColor = vec4( s( vec2( 0.0 ) ) * 0.2 + ( s( vec2( -1.0 ) ) + s( vec2( 1.0 ) ) + s( vec2( 1.0, -1.0 ) ) + s( vec2( -1.0, 1.0 ) ) ) * 0.2, 1.0 ); }`, U({ cut: 0 }));
    this.up = mat(`uniform sampler2D map; uniform vec2 px; varying vec2 u; void main(){ vec3 c = vec3( 0.0 ); for ( int i = 0; i < 4; i++ ) { vec2 o = vec2( i < 2 ? -0.75 : 0.75, ( i == 0 || i == 2 ) ? -0.75 : 0.75 ); c += texture2D( map, u + o * px ).rgb; } gl_FragColor = vec4( c * 0.25, 1.0 ); }`, U(), { transparent: true, blending: THREE.AdditiveBlending });
    this.final = mat(`uniform sampler2D map, bloom; uniform vec2 px; uniform float hurt, flash, time, glare, sharp, lift, sat; uniform vec3 sun, sunCol, darkC, lightC; uniform float toneMappingExposure; varying vec2 u;
#define saturate( a ) clamp( a, 0.0, 1.0 )
vec3 fit( vec3 v ) { vec3 a = v * ( v + 0.0245786 ) - 0.000090537, b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081; return a / b; }
vec3 film( vec3 c ) { c *= toneMappingExposure / 0.6; c = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * c; c = fit( c ); return saturate( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * c ); }
void main(){ ${TAIL} vec3 c = texture2D( map, u ).rgb;
  vec3 n = ( texture2D( map, u + vec2( px.x, 0.0 ) ).rgb + texture2D( map, u - vec2( px.x, 0.0 ) ).rgb + texture2D( map, u + vec2( 0.0, px.y ) ).rgb + texture2D( map, u - vec2( 0.0, px.y ) ).rgb ) * 0.25;
  c = max( c + clamp( ( c - n ) * sharp, -0.12 * c - 0.01, 0.12 * c + 0.01 ), 0.0 ); c += texture2D( bloom, u ).rgb * 0.13;
  if ( glare > 0.0 ) { vec2 d = ( u - sun.xy ) * vec2( sun.z, 1.0 ); float l = length( d ); c += sunCol * glare * ( 0.05 / ( 0.03 + l * l * 9.0 ) * 0.12 + 0.05 * smoothstep( 0.9, 0.0, l ) ); vec3 rays = vec3( 0.0 ); vec2 go = ( sun.xy - u ) * 0.085, q = u + go * fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.067, 0.0058 ) ) ) ); for ( int i = 0; i < 9; i++ ) { rays += min( texture2D( bloom, q ).rgb, vec3( 3.0 ) ) * ( 1.0 - float( i ) * 0.1 ); q += go; } c += rays * glare * 0.022 * smoothstep( 1.5, 0.2, l ); vec2 g = ( u - 0.5 ) * 2.0, s = ( sun.xy - 0.5 ) * 2.0; for ( int i = 1; i < 4; i++ ) { float k = -0.35 * float( i ); c += sunCol * glare * 0.012 * smoothstep( 0.02, 0.0, abs( length( ( g - s * k ) * vec2( sun.z, 1.0 ) ) - 0.06 * float( i ) ) - 0.03 * float( i ) ); } }
  c = film( c ); c = mix( c * 12.92, 1.055 * pow( c, vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) ); ${GRADE}
  c *= 1.0 - r * 0.34; c = mix( c, vec3( 0.42, 0.02, 0.0 ), hurt * smoothstep( 0.06, 0.45, r ) * 0.85 );
  c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy + time * 60.0, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) * 0.014; gl_FragColor = vec4( mix( c, vec3( 1.0 ), flash ), 1.0 ); }`,
      U({ bloom: null, hurt: 0, flash: 0, time: 0, glare: 0, sharp: 0.35, lift: 0.3, sat: 1, darkC: new THREE.Vector3(1, 1, 1), lightC: new THREE.Vector3(1, 1, 1), sun: new THREE.Vector3(), sunCol: new THREE.Color(), toneMappingExposure: 1.05 }));
  }
  pass(mat, target) { this.quad.material = mat; this.three.setRenderTarget(target); this.three.render(this.quadScene, this.quadCam); }

  load(map, mode) {
    this.dispose();
    const th = Light.mood(map), q = this.quality, U = Light.U;
    this.sky = Light.sky(this.three, th, this.skySize); const sun = this.sky.sunDir; this.scene.add(this.sky.mesh);
    this.air = Light.skyVolume(map); U.uSky.value = this.air.texture; U.uSkyMin.value.set(...this.air.min); U.uSkySize.value.set(...this.air.size);
    U.uNoise.value = Surfaces.noiseTexture(); U.uSunDir.value.copy(sun); U.uSunFog.value.set(th.sun).multiplyScalar(0.06 * th.sunIntensity); U.uWet.value = th.weather === 'rain' ? 1 : 0; U.uSnow.value = th.weather === 'snow' ? 1 : 0; U.uPool.value = th.pool; U.uLamp.value = th.lamp;
    U.uSoil.value.set({ sand: 0xc8a878, grass: 0x7a6a50, snow: 0xa8b0b8 }[th.ground] || 0x8c8a86); U.uBounce.value.set({ sand: 0xb49a78, snow: 0x98a0a8, grass: 0x74766a }[th.ground] || 0x7c8088).multiplyScalar(th.room);
    this.scene.fog = new THREE.FogExp2(th.fog, th.fogDensity * 0.9); this.viewScene.environment = this.sky.env; this.scene.environment = this.low ? null : this.sky.env; this.envPower = th.ambient * 0.72; this.scene.environmentIntensity = this.envPower;
    const dusk = clamp(sun.y * 2.2, 0.8, 1), bounce = new THREE.Color(U.uSoil.value).multiplyScalar(0.55);
    this.hemi = new THREE.HemisphereLight(th.shade, bounce, th.ambient * (this.low ? 2.1 : 1.15) * dusk); this.viewHemi = new THREE.HemisphereLight(new THREE.Color(th.shade).lerp(new THREE.Color(0xc8c4bc), 0.5), bounce, 1);
    const power = th.sunIntensity * 1.06;
    this.sun = new THREE.DirectionalLight(th.sun, power); this.near = new THREE.DirectionalLight(0x000000, 0); this.viewSun = new THREE.DirectionalLight(th.sun, power); this.sunPower = power; this.hemiPower = th.ambient * dusk * 0.75;
    this.sun.position.copy(sun).multiplyScalar(110); this.sun.castShadow = this.near.castShadow = true;
    // Карта теней мира обжимается точно по карте, считается один раз и больше не стоит ничего
    const cam = this.sun.shadow.camera; cam.position.copy(this.sun.position); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); const box = [1e9, -1e9, 1e9, -1e9]; for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 13]) { this.v.set(x * (map.half.x + 2), y, z * (map.half.z + 2)).applyMatrix4(cam.matrixWorldInverse); box[0] = Math.min(box[0], this.v.x); box[1] = Math.max(box[1], this.v.x); box[2] = Math.min(box[2], this.v.y); box[3] = Math.max(box[3], this.v.y); }
    const set = (l, size, [a, b, c, d], near, far, layer) => { const s = l.shadow; s.mapSize.set(size, size); Object.assign(s.camera, { left: a, right: b, bottom: c, top: d, near, far }); s.camera.updateProjectionMatrix(); s.camera.layers.set(layer); };
    set(this.sun, this.shadowSize, box, 20, 220, 1); set(this.near, this.low ? 512 : 1024, [-24, 24, -24, 24], 5, 90, 2); const texel = (box[1] - box[0]) / this.shadowSize;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.02 + texel * 1.1; this.sun.shadow.radius = this.low ? 1 : 1.6; this.near.shadow.bias = -0.0004; this.near.shadow.normalBias = 0.03; this.near.shadow.radius = 1.3; this.sun.shadow.autoUpdate = false; this.sun.shadow.needsUpdate = true;
    this.scene.add(this.hemi, this.sun, this.near, this.near.target); this.viewScene.add(this.viewHemi, this.viewSun);

    const L = Level.build(map, q); this.mats = Level.materials(L, q, this.low ? 2 : Math.min(q === 'high' ? 8 : 4, this.three.capabilities.getMaxAnisotropy())); this.level = new THREE.Group(); this.grass = [];
    const put = (list, mat, shadow, far) => list.forEach((g) => { const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = !far; m.matrixAutoUpdate = false; if (shadow) m.layers.enable(1); this.level.add(m); if (shadow === null) this.grass.push(m); });
    this.three.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || (a.object.far || 0) - (b.object.far || 0) || a.id - b.id);      // ближнее — первым: закрытое им видеокарта уже не считает
    put(L.world, this.mats.world, true); put(L.far, this.mats.world, false, true); put(L.leaves, this.mats.leaf, true); put(L.stick, this.mats.leaf, false); put(L.farLeaves, this.mats.leaf, false, true); if (this.mats.beam) { this.mats.beam.uniforms.tone.value.set(th.sun).multiplyScalar(0.007 * th.sunIntensity); put(L.beam, this.mats.beam, false, true); } put(L.grass, this.mats.leaf, null); put(L.glass, this.mats.glass, false); this.scene.add(this.level);

    this.sunny = 0.3 + th.ambient * 0.28 + th.sunIntensity * 0.1; this.effects = new Effects(this.scene, q, this.sunny, th.fog); this.effects.setWeather(th.motes && !this.low ? th.motes : th.weather); this.effects.smoke(L.smoke); this.effects.mat.uniforms.fogC.value.set(th.fog); this.effects.mat.uniforms.fogD.value = th.fogDensity;
    this.scene.add(this.bomb); this.bomb.visible = false; this.flags = [];
    if (mode === 'dom' || mode === 'bomb') for (const p of mode === 'dom' ? map.points : map.sites) {
      const g = new THREE.Group(), mk = (geo, o) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false })), ring = mk(new THREE.RingGeometry(3.32, 3.5, 56).rotateX(-Math.PI / 2), 0.6), beam = mk(new THREE.CylinderGeometry(0.05, 0.05, 7, 8), 0.3), cloth = mk(new THREE.PlaneGeometry(1.1, 0.65, 6, 1).translate(0.58, 0, 0), 0.75);
      ring.position.y = 0.05; beam.position.y = 3.5; cloth.position.y = 6.55; cloth.material.side = THREE.DoubleSide; g.add(ring, beam, cloth); g.cloth = cloth; g.position.set(p.pos.x, 0, p.pos.z); this.scene.add(g); this.flags.push(g);
    }
    if (!this.low) { const u = this.final.uniforms; u.lift.value = th.lift; u.sat.value = th.sat; u.darkC.value.set(...th.dark); u.lightC.value.set(...th.light); }
    this.scene.updateMatrixWorld(true); this.world = new World(map.boxes); this.effects.world = this.world; this.map = map; this.slow = this.fast = 0; this.air.now = this.air.lit = this.here = this.sunHere = 1; this.checkIn = 0; this.warm(); this.resize();
  }
  // Шейдеры готовим до боя: иначе первый выстрел и первый боец дали бы заметную паузу
  warm() { Models.prepare(); const s = Models.soldier(0); Models.giveGun(s, 'ar15s', 'none'); s.root.position.set(0, -50, 0); this.scene.add(s.root); this.three.compile(this.scene, this.camera); this.scene.remove(s.root); s.dispose(); }

  resize() {
    const c = this.three.domElement, w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight, ratio = Math.min(devicePixelRatio || 1, this.maxRatio), k = ratio * this.scale;
    this.three.setPixelRatio(this.low ? k : ratio); this.three.setSize(w, h, false); this.camera.aspect = this.viewCamera.aspect = w / h; this.viewCamera.updateProjectionMatrix();
    if (this.low) return;
    const W = Math.max(64, Math.round(w * k)), H = Math.max(64, Math.round(h * k)); if (this.frame?.width === W && this.frame.height === H) return;
    this.freeTargets(); this.frame = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.quality === 'high' ? 4 : 2 }); this.chain = [];
    for (let i = 2; i <= 6; i++) this.chain.push(new THREE.WebGLRenderTarget(Math.max(4, W >> i), Math.max(4, H >> i), { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  freeTargets() { this.frame?.dispose(); this.chain?.forEach((t) => t.dispose()); this.frame = null; this.chain = []; }
  // Держим плавность: две секунды просадки — меньше точек, долгий запас — снова больше
  adapt(ms) {
    if (!this.autoScale || ms > 400) return; this.seen++; this.seenTime += ms; if (this.seenTime < 1000) return;
    const avg = this.seenTime / this.seen; this.seen = this.seenTime = 0; this.lockUp--;
    if (avg > 21) { this.fast = 0; if (++this.slow >= 2 && this.scale > this.minScale) { this.scale = Math.max(this.minScale, this.scale * (avg > 32 ? 0.75 : 0.87)); this.slow = 0; this.lockUp = 45; this.resize(); } }
    else { this.slow = 0; if (avg < 17.6 && ++this.fast >= 8 && this.scale < 1 && this.lockUp <= 0) { this.scale = Math.min(1, this.scale * 1.12); this.fast = 0; this.resize(); } }
  }

  onEvents(events, me, actors) {
    for (const r of events)
      if (r.e === 'impact') r.out && this.effects.pierce ? this.effects.pierce(r.p, r.n, r.m) : this.effects.impact(r.p, r.n, r.m);
      else if (r.e === 'explode') { this.effects.explosion(r.p, r.type); if (me && r.type === 'frag') this.shake = Math.max(this.shake, clamp(1 - Math.hypot(me.pos.x - r.p.x, me.pos.z - r.p.z) / 22, 0, 1)); }
      else if (r.e === 'hit' && me && r.v === me.id) { this.hurtLevel = Math.min(1, this.hurtLevel + r.d / 60); this.shake = Math.max(this.shake, 0.25); }
      else if (r.e === 'shot') {
        const s = weaponStats(r.w, r.att), quiet = r.att === 'suppressor';
        if (me && r.a === me.id) {
          this.kick = Math.min(1.6, this.kick + (s.cls === 'sniper' || s.cls === 'shotgun' ? (s.auto ? 0.95 : 1.4) : s.auto ? 0.5 : 0.8)); this.flashTime = quiet ? 0 : 0.045; this.flash.rotation.z = Math.random() * 6; this.flash.scale.setScalar(0.75 + Math.random() * 0.5);
          const n = vec(Math.cos(me.yaw), 0, -Math.sin(me.yaw)), d = dirOf(me.yaw, me.pitch), at = (f, x, y) => ({ x: r.o.x + d.x * f + n.x * x, y: r.o.y + d.y * f - y, z: r.o.z + d.z * f + n.z * x });
          this.slideT = 0; if (!this.gun?.turn && !this.gun?.pump) this.effects.casing(at(0.45, 0.14, 0.14), n); if (!quiet) this.effects.light(at(1, 0.1, 0.1), 9); this.effects.burst(1, at(1.1, 0.12, 0.12), d, 1.6, 0.3, { life: 0.7, size: 0.07, grow: 0.8, drag: 4, alpha: 0.1, gravity: -0.3, light: this.sunny });
        } else { const b = this.soldiers.get(r.a), a = actors.find((q) => q.id === r.a); if (b && a) { b.recoil = 1; this.effects.muzzle(b.muzzle.getWorldPosition(new THREE.Vector3()), dirOf(a.yaw, a.pitch), quiet); } }
      }
  }

  /* Бойцы: выбор модели и подробности — здесь, сами движения — Models.steer (живой) и Models.collapse (падение).
   * v.actors бывают и записанными снимками (повтор убийства): часть полей может отсутствовать, время — прыгнуть назад, мёртвый — ожить. */
  updateSoldiers(v, dt, alpha) {
    const mark = (this.soldierMark = (this.soldierMark || 0) + 1), eye = this.camera.position, zoom = Math.tan((this.camera.fov * Math.PI) / 360) / 0.767, edge = this.low ? 9 : this.quality === 'high' ? 17 : 13; dt = clamp(dt, 0, 0.1);
    for (const r of v.actors) {
      if (v.me && r.id === v.me.id && v.me.alive) continue;
      const team = v.teamMode && r.team === v.myTeam ? 0 : 1; let s = this.soldiers.get(r.id);
      if (!s || s.team !== team) { if (s) { this.scene.remove(s.root); s.dispose(); } s = Models.soldier(team, (r.id >> 1) % Models.KINDS); s.dead = r.alive || (v.me && r.id === v.me.id && r.respawnIn > 3) ? 0 : 9; s.seed = r.id * 1.7; s.phase = (r.id * 0.37) % 1; s.wait = 0; this.scene.add(s.root); this.soldiers.set(r.id, s); }
      s.mark = mark; const w = r.weapons && r.weapons[r.cur || 0], a = r.was, b = r.pos, k = a && alpha < 1 && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) <= 2 ? alpha : 1, x = k < 1 ? a.x + (b.x - a.x) * k : b.x, y = k < 1 ? a.y + (b.y - a.y) * k : b.y, z = k < 1 ? a.z + (b.z - a.z) * k : b.z, p = s.root.position;
      if (w) Models.giveGun(s, w.id, w.att || 'none'); else if (!s.hold) Models.giveGun(s, 'ar15s', 'none');
      if (Math.abs(p.x - x) + Math.abs(p.y - y) + Math.abs(p.z - z) > 2.5) s.fresh = true;                 // появился заново или время прыгнуло: без плавного перелёта
      const far = Math.hypot(eye.x - x, eye.y - y - 1, eye.z - z) * zoom;
      if (!r.alive) {
        if (!s.dead) this.fallen(s, r, v); s.dead += dt; s.root.visible = s.dead < 6; if (!s.root.visible) continue;
        s.sink = Math.min(s.sink + dt * (0.5 + s.dead * 9), s.depth); p.set(x, y - s.sink, z); s.root.rotation.y = s.turn + s.twist * Math.min(1, s.dead * 2); Models.collapse(s, s.dead); Models.apply(s, s.P);
      } else { if (s.dead) s.fresh = true; s.dead = 0; s.root.visible = true; p.set(x, y, z); s.wait += dt; if (s.fresh || far < 45 || (mark + r.id) & 1) { Models.steer(s, r, s.wait, this.time); s.wait = 0; s.root.rotation.y = s.turn; Models.apply(s, s.P); } }      // дальним позу считаем через кадр Models.detail(s, far < (s.near ? edge * 1.15 : edge));
    }
    for (const [id, s] of this.soldiers) if (s.mark !== mark) { this.scene.remove(s.root); s.dispose(); this.soldiers.delete(id); }
  }
  // Куда падать: стрелял тот, кто только что отдал выстрел и целился в эту сторону; место для тела и пол под ногами — по карте
  fallen(s, r, v) {
    let hx = 0, hz = 0, best = 0.985; const P = r.pos, W = this.world, n = s.falls++, at = (x, y, z) => ({ x, y, z });
    if (s.fresh) { s.health = 0; Models.steer(s, { ...r, alive: true }, 0, this.time); }
    for (const q of v.actors) { if (q.id === r.id || !q.alive || !q.pos) continue; const b = this.soldiers.get(q.id), own = v.me && q.id === v.me.id; if (!(own ? q.cooldown > 0 || this.kick > 0.05 : b && b.recoil > 0.02)) continue; const dx = P.x - q.pos.x, dz = P.z - q.pos.z, d = Math.hypot(dx, dz) || 1, dot = (-Math.sin(q.yaw) * dx - Math.cos(q.yaw) * dz) / d; if (dot > best) { best = dot; hx = dx / d; hz = dz / d; } }
    Models.drop(s, hx, hz, n, W && ((x, z) => !W.raycast(at(P.x, P.y + 0.45, P.z), at(x / Math.hypot(x, z), 0, z / Math.hypot(x, z)), 1.35)));
    const floor = W && W.raycast(at(P.x, P.y + 0.3, P.z), at(0, -1, 0), 12); s.depth = floor ? Math.max(0, floor.t - 0.3) : 0; s.sink = 0;
  }

  // Оружие в руках: место, качание, отдача, перезарядка. Сами движения магазина, затвора и кистей — Guns.act
  updateViewModel(e, dt) {
    const w = e.weapons[e.cur], key = w.id + w.att, S = this.sway;
    if (!this.arms.length) { this.arms = [0, 1].map(() => { const m = new THREE.Mesh(undefined, Models.material()); m.matrixAutoUpdate = false; m.frustumCulled = false; return m; }); this.gunRoot.add(...this.arms, this.flash); this.act = { reload: -1, empty: false, cycle: -1, kick: 0, held: 0 }; }
    if (key !== this.gunKey) {
      if (this.gun) { this.gunRoot.remove(this.gun.group); this.gun.dispose(); } this.gunKey = key; const g = (this.gun = Guns.gun(w.id, w.att)); this.gunRoot.add(g.group); this.flash.position.copy(g.muzzle); this.flash.position.z -= 0.03;
      Guns.arms(g).forEach((geo, i) => (this.arms[i].geometry = geo)); this.slideT = 1; this.rackT = 1; this.act.held = 0; this.wasDry = false;
    }
    const g = this.gun, st = weaponStats(w.id, w.att), ads = e.ads * e.ads * (3 - 2 * e.ads), free = 1 - ads, scoped = st.zoom >= 2.5 && ads > 0.92, soft = (a, b, k) => a + (b - a) * Math.min(1, dt * k); this.gunRoot.visible = e.alive && !scoped && e.melee <= 0;
    const speed = e.onGround ? Math.hypot(e.vel.x, e.vel.z) : 0; this.bob += dt * speed * 1.9; this.sprint = soft(this.sprint || 0, e.sprinting ? 1 : 0, 9); this.walk = soft(this.walk || 0, Math.min(1, speed / 4), 8); const run = this.sprint, walk = this.walk * (1 - ads * 0.94);
    const yaw = clamp(wrapAngle(e.yaw - S.lastYaw), -0.1, 0.1), pitch = clamp(e.pitch - S.lastPitch, -0.1, 0.1), strafe = clamp((e.vel.x * Math.cos(e.yaw) - e.vel.z * Math.sin(e.yaw)) / 5, -1, 1); S.lastYaw = e.yaw; S.lastPitch = e.pitch;
    S.x = soft(S.x, yaw * 0.5, 9); S.y = soft(S.y, -pitch * 0.5, 9); S.side = soft(S.side || 0, strafe, 7); this.kick *= Math.exp(-dt * 13); this.land = soft(this.land, e.onGround ? 0 : clamp(e.vel.y * 0.02, -0.06, 0.06), 10);

    // Что сейчас делает оружие: перезарядка, передёргивание после выстрела, ход затвора
    const A = this.act, busy = e.reloading > 0, beat = 60 / st.rpm, pistol = st.cls === 'pistol'; this.slideT = Math.min(1, this.slideT + dt / Math.min(0.085, beat * 0.9));
    if (busy && st.perShell && !w.mag) this.wasDry = true; if (!busy && this.wasDry) { this.wasDry = false; if (w.mag) this.rackT = 0; } this.rackT = Math.min(1, this.rackT + dt / 0.5);
    A.empty = !w.mag; A.reload = busy ? clamp(1 - e.reloading / (w.mag && !st.perShell ? st.reload : st.reloadEmpty), 0, 1) : -1; A.held = soft(A.held, busy && st.perShell ? 1 : 0, 11); A.kick = Math.sin(this.slideT * Math.PI); A.cycle = e.cooldown > 0 && w.mag ? clamp(1 - e.cooldown / beat, 0, 1) : this.rackT < 1 && !busy ? this.rackT : -1; Guns.act(g, A);
    if (g.pop && e.alive) { const n = vec(Math.cos(e.yaw), 0, -Math.sin(e.yaw)), d = dirOf(e.yaw, e.pitch), o = eyeOf(e); this.effects.casing(vec(o.x + d.x * 0.4 + n.x * 0.14, o.y + d.y * 0.4 - 0.13, o.z + d.z * 0.4 + n.z * 0.14), n); }

    // От бедра → в прицел; в прицеле остаются только крохи качания, чтобы мушка не уходила с линии выстрела
    const T = g.tilt, B = this.bob, eye = g.eye ?? (pistol ? -0.38 : st.cls === 'sniper' ? -0.34 : -0.3), hx = pistol ? 0.115 : 0.14, hy = pistol ? -0.15 : g.hinge ? -0.21 : -0.19, hz = (pistol ? -0.4 : g.hinge ? -0.45 : -0.42) + g.step, p = this.v, q = 1 - ads * 0.7;
    p.set(hx * free, hy * free - g.sight * ads, hz * free + eye * ads);
    p.x += Math.cos(B) * (0.011 + run * 0.02) * walk + S.x * q - S.side * 0.008 * free + T.x - 0.055 * run; p.y += -Math.abs(Math.sin(B)) * (0.012 + run * 0.014) * walk + S.y * q + Math.sin(this.time * 1.6) * 0.0022 * free - this.land * (1 - ads * 0.6) + T.y - 0.035 * run; p.z += this.kick * 0.05 * (1 - ads * 0.4) + T.z + 0.03 * run;
    let rx = this.kick * (g.pistol ? 0.13 : 0.085) * (1 - ads * 0.8) + this.land * 0.5 * (1 - ads * 0.5) + T.rx - 0.2 * run + Math.cos(B * 2) * 0.012 * walk + Math.sin(this.time * 1.1) * 0.003 * free, ry = S.x * 1.5 * free + T.ry + (pistol ? 0.35 : 0.72) * run + Math.cos(B) * 0.05 * run * walk + 0.02 * free, rz = S.x * 0.8 * free + T.rz - S.side * 0.05 * free + 0.16 * run - 0.035 * free + Math.sin(B) * 0.016 * walk;
    if (e.switching > 0) { const t = Math.min(1, e.switching / st.switchTime), k = t * t * (3 - 2 * t), over = Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.12; p.y -= k * 0.3; p.x += k * 0.05; rx += -k * 0.95 + over; rz += k * 0.5; } this.stow = soft(this.stow || 0, e.cooking >= 0 || e.mantle ? 1 : 0, 14); p.y -= 0.22 * this.stow; rx -= 0.5 * this.stow;
    this.gunRoot.position.copy(p); this.gunRoot.rotation.set(rx, ry, rz);
    this.one ??= new THREE.Vector3(1, 1, 1); this.arms[0].matrix.compose(g.R.p, g.R.q, this.one); this.arms[1].matrix.compose(g.L.p, g.L.q, this.one); this.arms[0].matrixWorldNeedsUpdate = this.arms[1].matrixWorldNeedsUpdate = true;
    this.flashTime -= dt; this.flash.visible = this.flashTime > 0 && !scoped; this.gunLight.intensity = this.flash.visible ? 1.6 : 0; this.knife.visible = e.melee > 0 && e.alive;
    if (this.knife.visible) { const n = Math.sin(Math.min(1, (1 - e.melee / 0.55) * 1.7) * Math.PI); this.knife.position.set(0.18 - n * 0.2, -0.14 + n * 0.03, -0.25 - n * 0.22); this.knife.rotation.set(0.1, 0.5 - n * 0.2, -0.3); }
    // Оружие в руках темнеет в тени и в доме вместе с миром
    if ((this.checkIn -= dt) <= 0) { this.checkIn = 0.08; const at = eyeOf(e), d = Light.U.uSunDir.value; this.air.now = this.air.sample(at); this.air.lit = this.world.raycast(at, d, 70) ? 0 : 1; }
    const t = Math.min(1, dt * 9); this.here += (this.air.now - this.here) * t; this.sunHere += (this.air.lit - this.sunHere) * t; this.viewSun.intensity = this.sunPower * this.sunHere * 0.95; this.viewHemi.intensity = this.hemiPower * (0.3 + 0.7 * this.here); this.viewScene.environmentIntensity = this.envPower * (0.25 + 0.95 * this.here);
  }

  render(v, dt, alpha = 1) {
    if (!this.map) return; this.time += dt; const T = this.three, me = v.me, U = Light.U, C = this.camera; U.uTime.value = this.time % 3600;
    if (v.eye) { C.position.copy(v.eye.from); C.lookAt(v.eye.to.x, v.eye.to.y, v.eye.to.z); C.fov = v.eye.fov || 60; }      // свободная камера: снимки для проверки
    else if (me && me.alive) {
      const e = eyeOf(me); if (Math.abs(this.eyeY - e.y) > 1.2) this.eyeY = e.y; this.eyeY += (e.y - this.eyeY) * Math.min(1, dt * 18); this.shake *= Math.exp(-dt * 6);
      const j = (a) => Math.sin(this.time * a) * this.shake * 0.035, speed = me.onGround ? Math.hypot(me.vel.x, me.vel.z) : 0; C.position.set(e.x, this.eyeY + Math.sin(this.bob * 2) * 0.022 * Math.min(1, speed / 5) * (1 - me.ads), e.z); C.rotation.set(me.pitch + me.recoilPitch + j(71), me.yaw + me.recoilYaw + j(57), -me.lean * 0.12 + (me.slide > 0 ? 0.06 : 0) + j(43) * 0.6, 'YXZ');
      const zoom = 1 + (weaponStats(me.weapons[me.cur].id, me.weapons[me.cur].att).zoom - 1) * me.ads, fov = 2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) / zoom) * (180 / Math.PI) + (me.sprinting ? 7 : 0); C.fov += (fov - C.fov) * Math.min(1, dt * 14);
    } else if (me) { const a = this.time * 0.25; C.position.lerp(this.v.set(me.pos.x + Math.sin(a) * 3, me.pos.y + 2.8, me.pos.z + Math.cos(a) * 3), Math.min(1, dt * 3)); C.lookAt(me.pos.x, me.pos.y + 0.5, me.pos.z); C.fov = this.fov; }
    else { const a = this.time * 0.05 + 0.6; C.position.set(Math.sin(a) * this.map.half.x * 0.72, 8.5, Math.cos(a) * this.map.half.z * 0.72); C.lookAt(0, 1, 0); C.fov = 58; }
    C.updateProjectionMatrix(); C.updateMatrixWorld(); U.uEye.value.copy(C.position);
    this.updateSoldiers(v, dt, alpha); if (me && me.weapons.length) this.updateViewModel(me, dt); else this.gunRoot.visible = this.knife.visible = false;

    const ids = new Set(); for (const n of v.grenades) { ids.add(n.id); let m = this.nades.get(n.id); if (!m) { m = new THREE.Mesh(this.nadeGeo, this.nadeMat[n.type]); this.scene.add(m); this.nades.set(n.id, m); } const p = between(n, alpha); m.position.set(p.x, p.y, p.z); m.rotation.x += dt * 8; }
    for (const [id, m] of this.nades) if (!ids.has(id)) { this.scene.remove(m); this.nades.delete(id); }
    this.flags.forEach((g, i) => { const o = v.points[i]?.owner ?? -1, c = !v.points.length || o < 0 ? 0xffffff : o === v.myTeam ? 0x4aa6ff : 0xff5a3c; for (const m of g.children) m.material.color.setHex(c); const P = g.cloth.geometry.attributes.position; for (let k = 0; k < P.count; k++) P.setZ(k, Math.sin(this.time * 5 + P.getX(k) * 5) * 0.09 * P.getX(k)); P.needsUpdate = true; });
    const b = v.bomb; this.bomb.visible = !!b && (b.state === 'planted' || b.state === 'dropped'); if (this.bomb.visible) { this.bomb.position.set(b.pos.x, b.pos.y + 0.1, b.pos.z); this.bomb.material.emissive.setHex(Math.sin(this.time * 9) > 0 ? 0xff2200 : 0x110000); }
    this.effects.update(dt, v.bullets, C, alpha); this.sky.mesh.position.copy(C.position); this.hurtLevel *= Math.exp(-dt * 1.3);
    for (const m of this.level.children) { const s = m.geometry.boundingSphere; m.far = s.radius > 100 ? 1e4 : Math.max(0.01, Math.hypot(s.center.x - C.position.x, s.center.z - C.position.z) - s.radius * 0.7); }
    for (const m of this.grass) { const s = m.geometry.boundingSphere; m.visible = (s.center.x - C.position.x) ** 2 + (s.center.z - C.position.z) ** 2 < (s.radius + (this.low ? 22 : 40)) ** 2; }
    // Подвижные тени — участок 48 м впереди игрока, с шагом в точку карты теней, чтобы края не дрожали
    const f = this.v.set(0, 0, -1).applyQuaternion(C.quaternion), k = 48 / this.near.shadow.mapSize.x * 8, nx = Math.round((C.position.x + f.x * 14) / k) * k, nz = Math.round((C.position.z + f.z * 14) / k) * k; this.near.target.position.set(nx, 0, nz); this.near.position.copy(U.uSunDir.value).multiplyScalar(45).add(this.near.target.position);

    const hurt = Math.max(me && me.alive ? clamp((60 - me.health) / 80, 0, 0.7) : 0, this.hurtLevel * 0.7), flash = me && me.alive ? clamp(me.flashed / 1.8, 0, 1) : 0;
    T.info.reset(); T.setRenderTarget(this.low ? null : this.frame); T.autoClear = true; T.render(this.scene, C);
    if (this.gunRoot.visible || this.knife.visible) { T.autoClear = false; T.clearDepth(); T.render(this.viewScene, this.viewCamera); }
    T.autoClear = false;
    if (this.low) { if (hurt > 0.01 || flash > 0.01) { this.over.uniforms.hurt.value = hurt; this.over.uniforms.flash.value = flash; this.pass(this.over, null); } }
    else {
      let src = this.frame; this.chain.forEach((t, i) => { const d = this.down.uniforms; d.map.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.cut.value = i ? 0 : 1; this.pass(this.down, t); src = t; });
      for (let i = this.chain.length - 1; i > 0; i--) { const u = this.up.uniforms, s = this.chain[i]; u.map.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); this.pass(this.up, this.chain[i - 1]); }
      const u = this.final.uniforms, s = this.v.copy(U.uSunDir.value).multiplyScalar(50).add(C.position).project(C), ahead = s.z < 1 && Math.abs(s.x) < 1.3 && Math.abs(s.y) < 1.3;
      const clear = ahead && this.map.theme.clouds < 0.8 && !this.world.raycast(C.position, U.uSunDir.value, 60) ? 1 : 0; this.glare = (this.glare || 0) + (clear - (this.glare || 0)) * Math.min(1, dt * 8);
      u.map.value = this.frame.texture; u.bloom.value = this.chain[0].texture; u.px.value.set(1 / this.frame.width, 1 / this.frame.height); u.hurt.value = hurt; u.flash.value = flash; u.time.value = this.time % 10; u.sharp.value = 0.3 + (1 - this.scale) * 0.7; u.glare.value = ahead ? this.glare : 0; u.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, C.aspect); u.sunCol.value.set(this.map.theme.sun); this.pass(this.final, null);
    }
    T.autoClear = true;
  }

  dispose() {
    if (!this.map) return; this.effects.dispose(); this.level.traverse((m) => m.geometry?.dispose()); this.mats.dispose(); this.sky.dispose(); this.air.texture.dispose(); for (const l of [this.sun, this.near]) { l.shadow.dispose(); l.dispose(); }
    for (const s of this.soldiers.values()) s.dispose(); for (const g of this.flags) for (const m of g.children) { m.geometry.dispose(); m.material.dispose(); }
    this.scene.clear(); this.viewScene.remove(this.viewHemi, this.viewSun); this.soldiers.clear(); this.nades.clear(); this.grass = []; this.map = null;
  }
  destroy() { this.dispose(); this.freeTargets(); this.three.dispose(); this.three.forceContextLoss(); }
}
// Положение между двумя шагами расчёта: расчёт идёт 60 раз в секунду, а экран может быть 90 или 120 Гц
function between(a, k) { const w = a.was; if (!w || k >= 1 || Math.abs(w.x - a.pos.x) + Math.abs(w.y - a.pos.y) + Math.abs(w.z - a.pos.z) > 2) return a.pos; return { x: w.x + (a.pos.x - w.x) * k, y: w.y + (a.pos.y - w.y) * k, z: w.z + (a.pos.z - w.z) * k }; }
