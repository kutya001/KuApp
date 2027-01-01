'use strict';
/* Свет «Рубежа»: рассеянный свет неба по объёму карты, небо, туман, общие правки шейдеров three.js.
 * Солнце — две карты теней: неподвижная карта мира считается один раз при загрузке, подвижная — только для бойцов рядом. */
const Light = (() => {
  const C = THREE.ShaderChunk, original = { lights: C.lights_fragment_begin, shadow: C.shadowmap_pars_fragment };
  const U = {
    uSky: { value: null }, uSkyMin: { value: new THREE.Vector3() }, uSkySize: { value: new THREE.Vector3(1, 1, 1) }, uBounce: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunFog: { value: new THREE.Color() }, uNoise: { value: null }, uTime: { value: 0 }, uEye: { value: new THREE.Vector3() },
    uWet: { value: 0 }, uSnow: { value: 0 }, uSoil: { value: new THREE.Color() },
  };

  // Тени: у первого источника умножаются обе карты, второй источник света не даёт и нужен только ради своей карты
  function setup(quality) {
    const from = original.lights.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), to = original.lights.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
    const one = (i) => `getShadow( directionalShadowMap[ ${i} ], directionalLightShadows[ ${i} ].shadowMapSize, 1.0, directionalLightShadows[ ${i} ].shadowBias, directionalLightShadows[ ${i} ].shadowRadius, vDirectionalShadowCoord[ ${i} ] )`;
    C.lights_fragment_begin = original.lights.slice(0, from) + `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
  if ( receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) {
    float sunLit = ${one(0)};
    #if NUM_DIR_LIGHT_SHADOWS > 1
    if ( sunLit > 0.0 ) sunLit *= ${one(1)};
    #endif
    directLight.color *= sunLit;
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
` + original.lights.slice(to);
    // На слабых устройствах тень — одна выборка вместо пяти: край сглаживает сама видеокарта
    C.shadowmap_pars_fragment = quality === 'low'
      ? original.shadow.replace(/vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/, 'shadow = texture( shadowMap, shadowCoord.xyz );')
      : original.shadow;
  }

  const PARS = `
uniform mediump sampler3D uSky; uniform vec3 uSkyMin, uSkySize, uBounce, uSunDir, uSunFog, uEye, uSoil; uniform sampler2D uNoise; uniform float uTime, uWet, uSnow;
varying vec3 vW;
float skyAt( vec3 p ) { return texture( uSky, ( p - uSkyMin ) / uSkySize ).r; }
`;
  const AO = (sky) => `
  { float sky = ${sky || 'skyAt( vW + inverseTransformDirection( nonPerturbedNormal, viewMatrix ) * 0.4 )'};
    reflectedLight.indirectDiffuse *= mix( uBounce, vec3( 1.0 ), sky );
    reflectedLight.indirectSpecular *= sky * sky; }
`;
  const FOG = `
#ifdef USE_FOG
  { vec3 ray = vW - uEye; float far = length( ray ); ray /= max( far, 0.001 );
    float low = exp( -max( vW.y, 0.0 ) * 0.05 );
    float fogFactor = 1.0 - exp( -fogDensity * fogDensity * far * far * ( 0.55 + 0.45 * low ) );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor + uSunFog * pow( max( dot( ray, uSunDir ), 0.0 ), 8.0 ), fogFactor ); }
#endif
`;
  const swap = (src, pairs) => pairs.reduce((s, [a, b]) => { if (!s.includes(a)) throw Error('Шейдер: нет ' + a); return s.replace(a, () => b); }, src);

  // Подключает материал к общему свету; parts — добавки к вершинному и точечному шейдеру
  function lit(material, key, parts = {}) {
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, parts.uniforms);
      sh.vertexShader = swap(sh.vertexShader, [
        ['#include <common>', '#include <common>\n' + (parts.sway ? PARS : 'varying vec3 vW;') + (parts.vertexPars || '')],
        ['#include <begin_vertex>', '#include <begin_vertex>\n' + (parts.vertex || '')],
        ['#include <worldpos_vertex>', '#include <worldpos_vertex>\n{ vec4 at = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n at = instanceMatrix * at;\n#endif\n vW = ( modelMatrix * at ).xyz; }'],
      ]);
      sh.fragmentShader = swap(sh.fragmentShader, [
        ['#include <common>', '#include <common>\n' + PARS + (parts.pars || '')],
        ...(parts.color ? [['#include <map_fragment>', parts.color]] : []),
        ...(parts.rough ? [['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + parts.rough]] : []),
        ...(parts.normal ? [['#include <normal_fragment_maps>', parts.normal]] : []),
        ...(parts.flat ? [['#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;']] : []),
        ...(parts.glow ? [['#include <emissivemap_fragment>', parts.glow]] : []),
        ['#include <aomap_fragment>', AO(parts.open)], ['#include <fog_fragment>', FOG],
      ]);
    };
    material.customProgramCacheKey = () => key;
    return material;
  }

  /* Видимость неба в каждой точке карты, шаг 0,5 м. Свет идёт сверху вниз по 17 направлениям от клетки к клетке — это в сотни раз дешевле лучей.
   * Отсюда мягкие тени под стенами, ящиками и полумрак в домах — и для стен, и для бойцов, и для оружия в руках. */
  const CELL_M = 0.5, TALL = 20;
  function skyVolume(map) {
    const nx = Math.ceil((map.half.x * 2 + 6) / CELL_M), nz = Math.ceil((map.half.z * 2 + 6) / CELL_M), ny = TALL, ox = -nx * CELL_M / 2, oz = -nz * CELL_M / 2;
    const solid = new Float32Array(nx * ny * nz), sum = new Float32Array(nx * ny * nz), at = (x, y, z) => (y * nz + z) * nx + x;
    for (const b of map.boxes) {
      if (!b.solid || b.max.y <= 0.01 || b.mat === 'glass') continue;
      const lo = [Math.max(0, Math.floor((b.min.x - ox) / CELL_M)), Math.max(0, Math.floor(b.min.y / CELL_M)), Math.max(0, Math.floor((b.min.z - oz) / CELL_M))];
      const hi = [Math.min(nx, Math.ceil((b.max.x - ox) / CELL_M)), Math.min(ny, Math.ceil(b.max.y / CELL_M)), Math.min(nz, Math.ceil((b.max.z - oz) / CELL_M))];
      const part = (i, o, a, c) => Math.min(c, o + (i + 1) * CELL_M) - Math.max(a, o + i * CELL_M);
      for (let y = lo[1]; y < hi[1]; y++) for (let z = lo[2]; z < hi[2]; z++) for (let x = lo[0]; x < hi[0]; x++) {
        const k = at(x, y, z), v = (part(x, ox, b.min.x, b.max.x) * part(y, 0, b.min.y, b.max.y) * part(z, oz, b.min.z, b.max.z)) / 0.125;
        solid[k] = Math.min(1, solid[k] + v * 2.2);                // стена тоньше клетки всё равно держит свет
      }
    }
    const DIRS = [[0, 0, 1.3]];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; DIRS.push([Math.cos(a) * 0.8, Math.sin(a) * 0.8, 1], [Math.cos(a + 0.4) * 2, Math.sin(a + 0.4) * 2, 0.6]); }
    const total = DIRS.reduce((s, d) => s + d[2], 0), up = new Float32Array(nx * nz), cur = new Float32Array(nx * nz);
    for (const [dx, dz, w] of DIRS) {
      up.fill(1);
      const ix = Math.floor(dx), iz = Math.floor(dz), fx = dx - ix, fz = dz - iz;
      for (let y = ny - 1; y >= 0; y--) {
        const over = (y + 1) * nz * nx, here = y * nz * nx;
        for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
          let v = 0;
          for (let c = 0; c < 4; c++) {
            const X = x + ix + (c & 1), Z = z + iz + (c >> 1), q = (c & 1 ? fx : 1 - fx) * (c >> 1 ? fz : 1 - fz);
            if (q < 0.001) continue;
            if (X < 0 || Z < 0 || X >= nx || Z >= nz) { v += q; continue; }
            const k = Z * nx + X;
            let block = y + 1 < ny ? solid[over + k] : 0;
            if (Math.abs(dx) + Math.abs(dz) > 1.5) {               // пологий луч проверяет и середину шага
              const mx = clamp(Math.round(x + dx / 2), 0, nx - 1), mz = clamp(Math.round(z + dz / 2), 0, nz - 1), m = mz * nx + mx;
              if (m !== z * nx + x) block = Math.max(block, solid[here + m]);
            }
            v += q * up[k] * (1 - block);
          }
          cur[z * nx + x] = v; sum[here + z * nx + x] += (v * w) / total;
        }
        up.set(cur);
      }
    }
    const data = new Uint8Array(sum.length);
    for (let i = 0; i < data.length; i++) data[i] = Math.min(1, Math.pow(sum[i], 0.85) * 1.06) * 255;
    const t = new THREE.Data3DTexture(data, nx, nz, ny);
    t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    return {
      texture: t, min: [ox, 0, oz], size: [nx * CELL_M, ny * CELL_M, nz * CELL_M],
      sample(p) { const x = ((p.x - ox) / CELL_M) | 0, y = clamp((p.y / CELL_M) | 0, 0, ny - 1), z = ((p.z - oz) / CELL_M) | 0; return x < 0 || z < 0 || x >= nx || z >= nz ? 1 : data[at(x, y, z)] / 255; },
    };
  }

  // Небо рисуется один раз в куб: облака, дымка и дальние хребты не стоят ничего во время боя
  const SKY_V = 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }';
  const BAKE = `
uniform vec3 top, hor, fogC, sunCol, sunDir; uniform float clouds, hills; varying vec3 d;
float h( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float n( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f*f*(3.0-2.0*f); return mix( mix( h(i), h(i+vec2(1,0)), f.x ), mix( h(i+vec2(0,1)), h(i+vec2(1,1)), f.x ), f.y ); }
float fbm( vec2 p ){ float a = .5, s = 0.; for ( int i = 0; i < 7; i++ ) { s += a * n( p ); p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 7.1; a *= .5; } return s; }
float cover( vec2 p ){ return smoothstep( 1.0 - clouds * 0.78, 1.32 - clouds * 0.62, fbm( p + 0.9 * fbm( p * 0.7 + 3.0 ) ) + 0.18 ); }
void main(){
  vec3 v = normalize( d ); float y = max( v.y, 0.0 ), s = max( dot( v, sunDir ), 0.0 );
  vec3 c = mix( hor, top, 1.0 - exp( -y * 3.2 ) );
  c += sunCol * ( pow( s, 240.0 ) * 0.9 + pow( s, 24.0 ) * 0.22 + pow( s, 5.0 ) * 0.09 * ( 1.0 - y ) );
  vec2 p = v.xz / ( y + 0.13 ) * 1.25, toSun = normalize( sunDir.xz + 0.001 ) * 0.22;
  float m = cover( p ), thick = cover( p + toSun ) * 0.6 + cover( p + toSun * 2.2 ) * 0.4;
  vec3 dark = mix( hor, top, 0.35 ) * 0.62, bright = mix( hor, vec3( 1.0 ), 0.6 ) * 1.12 + sunCol * 0.22 * pow( s, 3.0 );
  vec3 cl = mix( bright, dark, clamp( thick * 0.85 + m * 0.2, 0.0, 1.0 ) ) + sunCol * pow( s, 10.0 ) * ( 1.0 - thick ) * 0.9;
  c = mix( c, cl, m * smoothstep( 0.0, 0.16, v.y ) * 0.94 );
  c = mix( fogC, c, smoothstep( -0.02, 0.17, v.y ) );
  float a = atan( v.z, v.x );
  for ( int i = 0; i < 2; i++ ) {                                        // два ряда хребтов на горизонте
    float k = float( i ), r = ( fbm( vec2( cos( a ), sin( a ) ) * ( 2.6 + k * 2.0 ) + 11.0 * k ) - 0.3 ) * hills * ( 0.34 - k * 0.13 );
    c = mix( c, mix( fogC, top * 0.42, 0.36 + k * 0.16 ), smoothstep( 0.0, 0.006, r - v.y ) );
  }
  gl_FragColor = vec4( c, 1.0 );
}`;
  const SKY_F = `
uniform samplerCube sky; uniform vec3 sunCol, sunDir; uniform float disc; varying vec3 d;
void main(){ vec3 v = normalize( d ), c = textureCube( sky, v ).rgb; float s = max( dot( v, sunDir ), 0.0 );
  c += sunCol * smoothstep( 0.99965, 0.9999, s ) * disc;
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
}`;
  function sky(renderer, theme, size) {
    const sunDir = new THREE.Vector3(...theme.sunDir).normalize(), color = (c) => ({ value: new THREE.Color(c) });
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const bake = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: SKY_V, fragmentShader: BAKE,
      uniforms: { top: color(theme.skyTop), hor: color(theme.skyHorizon), fogC: color(theme.fog), sunCol: color(theme.sun), sunDir: { value: sunDir }, clouds: { value: theme.clouds }, hills: { value: theme.ground === 'concrete' ? 0.35 : theme.ground === 'asphalt' ? 0.6 : 1 } } });
    const scene = new THREE.Scene(), target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    scene.add(new THREE.Mesh(geo, bake));
    new THREE.CubeCamera(0.1, 10, target).update(renderer, scene);
    const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(scene, 0, 0.1, 10);
    pmrem.dispose(); bake.dispose();
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: SKY_V.replace('vec4( position, 1.0 );', 'vec4( position, 1.0 ); gl_Position.z = gl_Position.w * 0.99999;'), fragmentShader: SKY_F,
      uniforms: { sky: { value: target.texture }, sunCol: color(theme.sun), sunDir: { value: sunDir }, disc: { value: theme.clouds > 0.8 ? 0 : 24 } } }));
    mesh.scale.setScalar(100); mesh.frustumCulled = false; mesh.renderOrder = 5;                     // после непрозрачного: закрытое небо не красится
    return { mesh, env: env.texture, sunDir, dispose() { target.dispose(); env.dispose(); geo.dispose(); mesh.material.dispose(); } };
  }
  return { U, setup, lit, skyVolume, sky };
})();
