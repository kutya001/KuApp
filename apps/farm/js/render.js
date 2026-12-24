'use strict';
/* ═══ РИСОВАНИЕ: 3D и 2.5D — WebGL 1, 2D — холст с «запечёнными» картинками тех же моделей ═══ */
const cam = { mode: '3d', x: 12, z: 12, yaw: .5, pitch: .78, dist: 21, quarter: 0, zoom: 1 };
const cvG = $('gl'), cv2 = $('c2'), cvO = $('over'), c2 = cv2.getContext('2d'), co = cvO.getContext('2d');
let W = 1, H = 1, DPR = 1, padB = 0, padR = 0, gl = null, tNow = 0;
const VIEW = new Float32Array(16), PROJ = new Float32Array(16), VP = new Float32Array(16), LVP = new Float32Array(16);
let camR = [1, 0, 0], camU = [0, 1, 0], camF = [0, 0, -1], eye = [0, 0, 0], ortho = 10;
const mul = (o, a, b) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const FOV = .72;
const T2 = () => Math.max(20, Math.min(W, H * .9) / 11.5) * cam.zoom;       // размер клетки в 2D, px
function lookAt(o, e, r, u, f) { o.set([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), f[0] * e[0] + f[1] * e[1] + f[2] * e[2], 1]); }
function basis(yaw, pitch) { const cp = Math.cos(pitch), sp = Math.sin(pitch), s = Math.sin(yaw), c = Math.cos(yaw); return { f: [-s * cp, -sp, -c * cp], r: [c, 0, -s], u: [-s * sp, cp, -c * sp] }; }
function setCamera() {
  if (cam.mode === '2d') return; const iso = cam.mode === 'iso', b = iso ? basis(Math.PI / 4 + cam.quarter * Math.PI / 2, .6) : basis(cam.yaw, cam.pitch); camF = b.f; camR = b.r; camU = b.u;
  const D = iso ? 70 : cam.dist, as = W / H; eye = [cam.x - camF[0] * D, .4 - camF[1] * D, cam.z - camF[2] * D]; lookAt(VIEW, eye, camR, camU, camF); PROJ.fill(0);
  if (iso) { ortho = 15 / cam.zoom * (as < 1 ? 1 / Math.max(.6, as) * .62 : .62); PROJ[0] = 1 / (ortho * as); PROJ[5] = 1 / ortho; PROJ[10] = -2 / 160; PROJ[14] = -1; PROJ[15] = 1; }
  else { const n = .5, f = 260, q = 1 / Math.tan(FOV / 2); PROJ[0] = q / as; PROJ[5] = q; PROJ[10] = (f + n) / (n - f); PROJ[11] = -1; PROJ[14] = 2 * f * n / (n - f); }
  mul(VP, PROJ, VIEW);
}
/** Точка мира → пиксель экрана (CSS). null — за камерой. */
function project(x, y, z) {
  if (cam.mode === '2d') { const T = T2(); return [W / 2 + (x - cam.x) * T, H / 2 + (z - cam.z) * T - y * T * .8]; }
  const w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15]; if (w <= .05) return null; return [(((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w) * .5 + .5) * W, (.5 - ((VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w) * .5) * H];
}
function ray(px, py) {
  if (cam.mode === '2d') { const T = T2(); return { o: [(px - W / 2) / T + cam.x, 10, (py - H / 2) / T + cam.z + 8], d: [0, -1, -.8] }; }
  const a = px / W * 2 - 1, b = 1 - py / H * 2, iso = cam.mode === 'iso', as = W / H, k = iso ? ortho : Math.tan(FOV / 2), v = i => camR[i] * a * k * as + camU[i] * b * k;
  return iso ? { o: [0, 1, 2].map(i => eye[i] + v(i)), d: camF } : { o: eye, d: [0, 1, 2].map(i => camF[i] + v(i)) };
}
function groundAt(px, py) { const r = ray(px, py); if (r.d[1] > -.02) return null; const t = -r.o[1] / r.d[1]; return [r.o[0] + r.d[0] * t, r.o[2] + r.d[2] * t]; }
const TALL = { house: 2.4, barn: 1.9, stall: 1.5, board: 1.2, mill: 1.9, bakery: 1.6, dairy: 1.6, press: 1.5, kitchen: 1.6, loom: 1.6, yurt: 1.6, hive: .8, lamp: 1.4, fir: 1.8, well: 1.3, scare: 1.1, fount: 1.1, swing: 1.3 };
/** Что под пальцем: постройка (по объёму) или клетка земли. */
function pick(px, py) {
  const r = ray(px, py), g = groundAt(px, py); let best = null, bt = 1e9;
  for (const o of S.objs) {
    const D = KINDS[o.k], h = TALL[o.k] || (D.tree ? 1.3 : o.c ? .45 : 0); if (!h) continue; let t0 = 0, t1 = 1e9; const lo = [o.x + .06, 0, o.z + .06], hi = [o.x + D.s - .06, h, o.z + D.s - .06]; let ok = true;
    for (let i = 0; i < 3 && ok; i++) { if (Math.abs(r.d[i]) < 1e-6) { if (r.o[i] < lo[i] || r.o[i] > hi[i]) ok = false; continue; } let a = (lo[i] - r.o[i]) / r.d[i], b = (hi[i] - r.o[i]) / r.d[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false; }
    if (ok && t0 < bt) { bt = t0; best = o; }
  }
  if (!g) return { o: best, x: -99, z: -99 }; const x = Math.floor(g[0]), z = Math.floor(g[1]); return { o: best || F.at(x, z), x, z, gx: g[0], gz: g[1] };
}
// ── цвет земли — общий для всех видов
const RIVER = z => 28.6 + Math.sin(z * .16) * 1.6, noise = (x, z) => { const X = Math.floor(x), Z = Math.floor(z), a = x - X, b = z - Z, s = v => v * v * (3 - 2 * v), h = (i, j) => hash(i + 991, j + 577), u = s(a), v = s(b); return (h(X, Z) * (1 - u) + h(X + 1, Z) * u) * (1 - v) + (h(X, Z + 1) * (1 - u) + h(X + 1, Z + 1) * u) * v; };
const inMap = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
function groundCol(x, z) {
  const d = Math.abs(x - RIVER(z)); if (d < 2.3) return mix(0xe4d3a0, 0xcdb87f, noise(x * 2, z * 2)); if (z > 25.2 && z < 26.9 && x < RIVER(z)) return mix(0xcdb083, 0xbd9d6d, noise(x * 1.4, z * 1.4));
  const n = noise(x * .35, z * .35) * .6 + noise(x * 1.3, z * 1.3) * .4; if (inMap(x, z) && S.land[chunkOf(Math.floor(x), Math.floor(z))]) return mix(0x7cbd52, 0x90cc60, n * .75 + ((Math.floor(x) + Math.floor(z)) & 1) * .22); return mix(0x5f9f42, 0x7fb84e, n);
}
const vis = o => {
  const D = KINDS[o.k], q = {}; let key = o.k;
  if (o.k === 'bed') { Object.assign(q, { c: o.c, st: o.c ? F.stage(o) : 0, w: o.w, m: o.m, id: o.id % 4 + 1 }); key += o.c ? `:${o.c}${q.st}${o.w || 0}${o.m || 0}${q.id}` : ''; }
  else if (D.tree) { q.st = F.stage(o); q.id = o.id % 3 + 1; key += `:${q.st}${o.k === 'hive' ? '' : q.id}`; }
  else if (D.pen) { q.l = o.l; q.f = o.f && !F.ready(o); q.eg = F.ready(o) ? o.f : 0; key += `:${o.l}${q.f ? 1 : 0}${q.eg}`; }
  else if (D.fac) { q.l = o.l; key += ':' + o.l; } else if (o.k === 'house') { q.lv = S.house; key += ':' + S.house; } else if (o.k === 'barn') { q.lv = S.barn; key += ':' + S.barn; }
  else if (o.k === 'fence') { q.nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((n, [a, b], i) => { const p = F.at(o.x + a, o.z + b); return n + (p && p.k === 'fence' ? 1 << i : 0); }, 0); key += ':' + q.nb; }
  else if (o.k === 'path') { q.x = o.x & 3; q.z = o.z & 3; key += `:${q.x}${q.z}`; } else if (o.k === 'flowers') { q.id = o.id % 4 + 3; key += ':' + q.id; }
  return { k: o.k, q, key };
};
const meshes = new Map(); const meshOf = v => { let m = meshes.get(v.key); if (!m) { if (meshes.size > 700) meshes.clear(); meshes.set(v.key, m = build(v.k, v.q)); } return m; };
// лес на некупленных участках: одинаков во всех видах
const WILD = (() => { const a = []; for (let i = 0; i < N * N; i++) { const x = i % N, z = i / N | 0, h = hash(i, 3); if (h < .3) a.push({ x: x + .5, z: z + .5, c: chunkOf(x, z), k: h < .2 ? 'forest' : 'tuft', id: 1 + (hash(i, 8) * 24 | 0), s: .85 + hash(i, 4) * .4, r: hash(i, 6) * 6.28 }); } return a; })();
const OUTER = (() => { const a = []; for (let i = 0; i < 900; i++) { const x = -20 + hash(i, 21) * 64, z = -20 + hash(i, 22) * 62, d = Math.abs(x - RIVER(z)); if ((x > -1 && x < 25 && z > -1 && z < 25) || d < 3 || (z > 24.6 && z < 27.5)) continue; const t = hash(i, 23), near = z > 24; a.push({ x, z, k: t < (near ? .16 : .5) ? 'forest' : 'tuft', id: 1 + (hash(i, 24) * 24 | 0), s: .9 + hash(i, 25) * .5, r: hash(i, 26) * 6.28 }); } return a; })();
const TUFTS = (() => { const a = []; for (let i = 0; i < 260; i++) { const x = hash(i, 41) * N, z = hash(i, 42) * N; a.push({ x, z, k: 'tuft', id: 1 + (hash(i, 43) * 24 | 0), s: .8, r: 0 }); } return a; })();

// ── свет по времени суток: ночь 0…1, закат 0…1
let night = 0, dusk = 0, wx = 'sun', gloom = 0;
function daylight(dt) {
  const h = (S.clock / MIN) % 24, s = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }; const n = cfg.night ? Math.max(1 - s(4.5, 7, h), s(19, 21.5, h)) : 0, d = cfg.night ? Math.max(0, 1 - Math.abs(h - 6) / 1.6, 1 - Math.abs(h - 19.2) / 1.6) : 0, k = Math.min(1, dt * 2);
  night = n; dusk = Math.min(1, d); wx = F.weather(); gloom += ((wx === 'rain' ? 1 : wx === 'cloud' ? .5 : 0) - gloom) * k;
}
const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
function lights() { let sun = [.86, .8, .66], amb = [.46, .51, .6], sky = [.55, .8, .97], hor = [.84, .94, .98]; sun = lerp3(sun, [1.1, .62, .34], dusk * .8); hor = lerp3(hor, [1, .74, .5], dusk * .8); sky = lerp3(sky, [.62, .6, .8], dusk * .6); sun = lerp3(sun, [.4, .44, .5], gloom * .75); sky = lerp3(sky, [.55, .62, .7], gloom * .8); hor = lerp3(hor, [.68, .75, .8], gloom * .8); sun = lerp3(sun, [.12, .17, .34], night); amb = lerp3(amb, [.23, .28, .5], night); sky = lerp3(sky, [.05, .08, .22], night); hor = lerp3(hor, [.14, .2, .4], night); return { sun, amb, sky, hor }; }

/* ── WebGL ── */
let P = null, PD = null, PS = null, chunks = [], ground = null, far = null, outer = null, river = null, disc = null, clouds = null, quad = null, sm = null, shadowDirty = true, dyn = new Map(), glDead = false;
const LIGHT = (() => { const l = Math.hypot(.55, 1, .42); return [.55 / l, 1 / l, .42 / l]; })();
const VS = `attribute vec3 aP;attribute vec4 aN;attribute vec4 aC;uniform mat4 uVP,uM,uL;uniform float uT;varying vec3 vN,vC,vW;varying float vG;varying vec4 vS;
void main(){vec4 p=uM*vec4(aP,1.);float s=aN.w*.16;p.x+=sin(uT*1.7+p.x*1.1+p.z*.7)*s;p.z+=cos(uT*1.3+p.z*1.2)*s*.5;vW=p.xyz;vN=mat3(uM)*aN.xyz;vC=aC.rgb;vG=aC.a;vS=uL*vec4(p.xyz+normalize(vN)*.05,1.);gl_Position=uVP*p;}`;
const FS = `precision highp float;varying vec3 vN,vC,vW;varying float vG;varying vec4 vS;uniform sampler2D uSh;uniform vec3 uD,uSun,uAmb,uFog,uEye,uTint;uniform vec4 uP;uniform float uT,uWater,uSm;
float dep(vec2 u){return dot(texture2D(uSh,u),vec4(1.,1./255.,1./65025.,1./16581375.));}
void main(){vec3 n=normalize(vN);vec3 c=vC;float sh=1.;
if(uWater>.5){float w=sin(vW.x*3.+uT*1.1+sin(vW.z*2.))*sin(vW.z*2.6-uT*1.6);c=mix(vec3(.2,.58,.84),vec3(.42,.8,.94),.5+.5*sin(vW.z*.9-uT*.8+vW.x));c+=smoothstep(.82,1.,w)*.35;n=vec3(0.,1.,0.);}
if(uP.x>.5){vec3 s=vS.xyz/vS.w*.5+.5;if(s.x>.01&&s.x<.99&&s.y>.01&&s.y<.99&&s.z<1.){sh=0.;for(int i=0;i<3;i++)for(int j=0;j<3;j++)sh+=step(s.z-.0022,dep(s.xy+vec2(float(i)-1.,float(j)-1.)*uSm*.8));sh/=9.;}}
float d=max(dot(n,uD),0.);vec3 l=uAmb*(.72+.28*n.y)+uSun*(d*.85*sh);vec3 o=c*l;o=mix(o,vec3(1.,.86,.5)*1.1,vG*uP.y);o=mix(o,uTint,uP.z);
float f=clamp((distance(vW,uEye)-uP.w)/90.,0.,1.);gl_FragColor=vec4(mix(o,uFog,f*f*step(1.,uP.w)),1.);}`;
const VSD = 'attribute vec3 aP;uniform mat4 uL,uM;varying float z;void main(){gl_Position=uL*uM*vec4(aP,1.);z=gl_Position.z*.5+.5;}', FSD = 'precision highp float;varying float z;void main(){vec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(z,.9999));gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.);}';
const VSS = 'attribute vec3 aP;varying float y;void main(){y=aP.y;gl_Position=vec4(aP.xy,.9999,1.);}', FSS = 'precision mediump float;varying float y;uniform vec3 a,b;uniform vec2 h;void main(){gl_FragColor=vec4(mix(b,a,clamp((y-h.x)*h.y,0.,1.)),1.);}';
function prog(v, f) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } ['aP', 'aN', 'aC'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u }; }
// вершина 20 байт: место 3×f32, нормаль + качание 4×i8, цвет + свечение 4×u8. list — [{ m, x, z, r, s }]
function upload(list, old) {
  let n = 0; for (const e of list) n += e.m.p.length / 3; const buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf); let i = 0;
  for (const e of list) { const m = e.m, C = Math.cos(e.r || 0), Sn = Math.sin(e.r || 0), k = e.s || 1, L = m.p.length / 3; for (let j = 0; j < L; j++, i++) { const a = j * 3, x = m.p[a] * k, z = m.p[a + 2] * k, nx = m.n[a], nz = m.n[a + 2]; f[i * 5] = e.x + x * C + z * Sn; f[i * 5 + 1] = (e.y || 0) + m.p[a + 1] * k; f[i * 5 + 2] = e.z - x * Sn + z * C; const o = i * 20 + 12; b[o] = (nx * C + nz * Sn) * 127; b[o + 1] = m.n[a + 1] * 127; b[o + 2] = (-nx * Sn + nz * C) * 127; b[o + 3] = Math.min(127, m.w[j] * 508); u[o + 4] = m.c[a]; u[o + 5] = m.c[a + 1]; u[o + 6] = m.c[a + 2]; u[o + 7] = m.g[j] ? 255 : 0; } }
  const r = old || { b: gl.createBuffer() }; gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); r.n = n; return r;
}
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), MM = new Float32Array(16);
function draw(r, p, M) { if (!r || !r.n) return; gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16); if (p.u.uM) gl.uniformMatrix4fv(p.u.uM, false, M || IDENT); gl.drawArrays(gl.TRIANGLES, 0, r.n); }
const matY = (x, y, z, a, s = 1) => { const C = Math.cos(a) * s, Q = Math.sin(a) * s; MM.set([C, 0, -Q, 0, 0, s, 0, 0, Q, 0, C, 0, x, y, z, 1]); return MM; }, matZ = (x, y, z, a) => { const C = Math.cos(a), Q = Math.sin(a); MM.set([C, Q, 0, 0, -Q, C, 0, 0, 0, 0, 1, 0, x, y, z, 1]); return MM; };
function initGL() {
  if (gl || glDead) return !!gl;
  try {
    gl = cvG.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('нет WebGL');
    if (!cvG.__b) { cvG.__b = 1; cvG.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; }); cvG.addEventListener('webglcontextrestored', () => { chunks = []; ground = null; dyn.clear(); initGL(); }); }
    P = prog(VS, FS); PD = prog(VSD, FSD); PS = prog(VSS, FSS); for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i); gl.enable(gl.DEPTH_TEST);
    sm = { s: Math.min(cfg.low ? 1024 : 2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), t: gl.createTexture(), f: gl.createFramebuffer(), d: gl.createRenderbuffer() }; gl.bindTexture(gl.TEXTURE_2D, sm.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sm.s, sm.s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    gl.bindRenderbuffer(gl.RENDERBUFFER, sm.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, sm.s, sm.s); gl.bindFramebuffer(gl.FRAMEBUFFER, sm.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sm.t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sm.d); sm.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const f = LIGHT.map(v => -v), r0 = [f[2] * -1, 0, f[0]], l = Math.hypot(...r0), r = r0.map(v => -v / l), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], e = [12 + LIGHT[0] * 40, LIGHT[1] * 40, 12 + LIGHT[2] * 40], V = new Float32Array(16), O = new Float32Array(16); lookAt(V, e, r, u, f); O[0] = 1 / 19; O[5] = 1 / 18; O[10] = -2 / 80; O[14] = -1; O[15] = 1; mul(LVP, O, V);
    const one = g => upload([{ m: g, x: 0, z: 0 }]), g = new Mesh(); g.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0); quad = one(g);
    const d = new Mesh(); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = (i + 1) / 24 * TAU; d.v(0, .09, 0, 0, 1, 0, 0xffffff); d.v(Math.cos(a), .09, Math.sin(a), 0, 1, 0, 0); d.v(Math.cos(b), .09, Math.sin(b), 0, 1, 0, 0); } disc = one(d);
    const m = new Mesh(); for (let i = 0; i < 46; i++) { const a = i / 46 * TAU, R = 92 + hash(i, 31) * 34, h = 16 + hash(i, 32) * 30, x = 12 + Math.cos(a) * R, z = 12 + Math.sin(a) * R, w = 15 + h * .55; m.cyl(x, -3, z, w, w * .42, h * .6, mix(0x7e93b8, 0x8fa9bf, hash(i, 33)), 7); m.cyl(x, -3 + h * .6, z, w * .42, 0, h * .42, 0xf4f8ff, 7); } for (let i = 0; i < 40; i++) { const a = i / 40 * TAU + .1, R = 66 + hash(i, 35) * 16; m.sph(12 + Math.cos(a) * R, -4, 12 + Math.sin(a) * R, 13, 6 + hash(i, 36) * 5, 13, mix(0x6fae4c, 0x5c9c50, hash(i, 37)), 9, 6); } far = one(m);
    const c = new Mesh(); for (let i = 0; i < 9; i++) { const x = hash(i, 51) * 150 - 65, z = hash(i, 52) * 150 - 65, y = 27 + hash(i, 53) * 9; for (let j = 0; j < 5; j++) c.sph(x + j * 3 - 6, y + (j % 2), z + hash(i, j) * 3, 3.2, 1.8 - Math.abs(j - 2) * .3, 2.6, 0xffffff, 8, 5); } clouds = one(c);
    const w = new Mesh(); for (let i = -60; i < 84; i += 2) { const a = RIVER(i), b = RIVER(i + 2); w.quad([a - 1.75, .02, i], [a + 1.75, .02, i], [b + 1.75, .02, i + 2], [b - 1.75, .02, i + 2], 0x4db8e8, [0, 1, 0]); } river = one(w);
    outer = upload(OUTER.map(o => ({ m: meshOf({ k: o.k, q: { id: o.id }, key: o.k + o.id }), x: o.x, z: o.z, r: o.r, s: o.s }))); return true;
  } catch (e) { console.warn('3D недоступен:', e.message); gl = null; glDead = true; return false; }
}
function buildGround() {
  const g = new Mesh(), h = (x, z) => { const d = Math.max(0, Math.hypot(x - 12, z - 12) - 30); return Math.abs(x - RIVER(z)) < 3 ? 0 : d * .035 * noise(x * .12, z * .12) * 2; }; for (let z = -52; z < 76;) { const inner = z >= -8 && z < 32, sz = inner ? 1 : 4; for (let x = -52; x < 76;) { const sx = inner && x >= -8 && x < 36 ? 1 : 4; const c = groundCol(x + sx / 2, z + sz / 2); g.quad([x, h(x, z), z], [x + sx, h(x + sx, z), z], [x + sx, h(x + sx, z + sz), z + sz], [x, h(x, z + sz), z + sz], c, [0, 1, 0]); x += sx; } z += sz; } ground = upload([{ m: g, x: 0, z: 0 }], ground);
}
const dirty = new Set(); let landDirty = true;
function touch(o) { if (o) { const c = chunkOf(o.x, o.z); dirty.add(c); if (o.k === 'fence') for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inMap(o.x + a, o.z + b)) dirty.add(chunkOf(o.x + a, o.z + b)); } else { landDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); } }
function buildChunk(c) {
  const a = []; for (const o of S.objs) if (chunkOf(o.x, o.z) === c) { const D = KINDS[o.k]; a.push({ m: meshOf(vis(o)), x: o.x + D.s / 2, z: o.z + D.s / 2 }); } const g = F.grid();
  for (const w of S.land[c] ? TUFTS : WILD) { const x = Math.floor(w.x), z = Math.floor(w.z); if ((w.c === undefined ? chunkOf(x, z) : w.c) === c && !g[z * N + x]) a.push({ m: meshOf({ k: w.k, q: { id: w.id }, key: w.k + w.id }), x: w.x, z: w.z, r: w.r, s: w.s }); } chunks[c] = upload(a, chunks[c]);
}
function dynMesh(k, v, fr) { const key = k + v + fr; let r = dyn.get(key); if (!r) dyn.set(key, r = upload([{ m: build(k, { v, f: fr / 8 }), x: 0, z: 0 }])); return r; }
function renderGL() {
  if (!gl || gl.isContextLost()) return; const w = Math.round(W * DPR), h = Math.round(H * DPR); if (cvG.width !== w || cvG.height !== h) { cvG.width = w; cvG.height = h; }
  if (landDirty || !ground) { buildGround(); landDirty = false; } for (let i = 0; i < 16; i++) if (!chunks[i]) dirty.add(i); if (dirty.size) { for (const c of dirty) buildChunk(c); dirty.clear(); shadowDirty = true; }
  const sh = sm.ok && cfg.shadow; if (sh && shadowDirty) { shadowDirty = false; gl.bindFramebuffer(gl.FRAMEBUFFER, sm.f); gl.viewport(0, 0, sm.s, sm.s); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(PD.p); gl.uniformMatrix4fv(PD.u.uL, false, LVP); for (const c of chunks) draw(c, PD); draw(outer, PD); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  const L = lights(), d3 = cam.mode === '3d'; gl.viewport(0, 0, w, h); const bg = d3 ? L.hor : [.44 * (L.amb[0] + L.sun[0] * .7), .66 * (L.amb[1] + L.sun[1] * .7), .3 * (L.amb[2] + L.sun[2] * .7)]; gl.clearColor(...bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (d3) { gl.useProgram(PS.p); gl.uniform3fv(PS.u.a, L.sky); gl.uniform3fv(PS.u.b, L.hor); const q = project(eye[0] + camF[0] * 200, 0, eye[2] + camF[2] * 200); gl.uniform2f(PS.u.h, q ? 1 - q[1] / H * 2 : 0, 1.3); gl.depthMask(false); draw(quad, PS); gl.depthMask(true); }
  gl.useProgram(P.p); const u = P.u; gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uL, false, LVP); gl.uniform1f(u.uT, tNow); gl.uniform3fv(u.uD, LIGHT); gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uAmb, L.amb); gl.uniform3fv(u.uFog, L.hor); gl.uniform3fv(u.uEye, eye); gl.uniform3f(u.uTint, 1, 1, 1); gl.uniform1f(u.uWater, 0); gl.uniform1f(u.uSm, 1 / sm.s); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sm.t); gl.uniform1i(u.uSh, 0);
  const set = (s, tint = 0) => gl.uniform4f(u.uP, s ? 1 : 0, Math.max(night, gloom * .3), tint, d3 ? cam.dist + 22 : 0); set(sh); draw(ground, P); draw(outer, P); for (const c of chunks) draw(c, P); gl.uniform1f(u.uWater, 1); draw(river, P); gl.uniform1f(u.uWater, 0);
  set(false); if (d3) { gl.uniform4f(u.uP, 0, 0, 0, 40); draw(far, P); const x = (tNow * .4) % 60 - 30; gl.uniform4f(u.uP, 0, 0, night * .0, 60); draw(clouds, P, matY(x, 0, 0, 0)); }
  set(sh); for (const a of agents) draw(dynMesh(a.k, a.v, a.move ? Math.floor(a.f * 8) & 7 : 0), P, matY(a.x, a.y || 0, a.z, a.ry, a.s || 1)); for (const o of S.objs) if (o.k === 'mill') draw(dynMesh('blades', 0, 0), P, matZ(o.x + 1, 1.32, o.z + 1.58, tNow * (o.q.some(q => q.e > S.clock) ? 1.5 : .3)));
  if (ghost) { const D = KINDS[ghost.k], ok = ghost.ok; gl.uniform3fv(u.uTint, ok ? [.4, 1, .55] : [1, .3, .3]); set(false, ok ? .3 : .55); const v = vis(Object.assign({ id: 1, l: 1, q: [], n: 0, e: 0, f: 0 }, ghost.o || {}, { k: ghost.k, x: ghost.x, z: ghost.z })); let r = dyn.get('g' + v.key); if (!r) dyn.set('g' + v.key, r = upload([{ m: meshOf(v), x: 0, z: 0 }])); draw(r, P, matY(ghost.x + D.s / 2, .06, ghost.z + D.s / 2, 0)); }
  // пятна: тени под животными, свет фонарей ночью
  gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform4f(u.uP, 0, 0, 0, 0); gl.uniform3f(u.uSun, 0, 0, 0); const spot = (x, z, r, c, y = 0) => { gl.uniform3f(u.uAmb, ...c); draw(disc, P, matY(x, y - .05 * r, z, 0, r)); };
  gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); for (const a of agents) spot(a.x, a.z, a.R || .3, [.24, .24, .2]); gl.blendEquation(gl.FUNC_ADD); if (night > .05) for (const o of S.objs) { const s = KINDS[o.k].s / 2, k = night * .5; if (o.k === 'lamp') spot(o.x + .5, o.z + .5, 2.6, [k, k * .8, k * .45]); else if (o.k === 'house' || KINDS[o.k].fac) spot(o.x + s, o.z + s + s * .9, 1.5, [k * .7, k * .5, k * .25]); }
  gl.disable(gl.BLEND); gl.depthMask(true);
}

/* ── Рисованный 2D ── */
const PX = 96, sprites = new Map(); let ground2 = null;
/** Модель → картинка: растеризация с буфером глубины, три тона света и тёмный контур. */
function bake(m, SS = 2, ry = 0, line = 2, side = 0) {     // side — вид сбоку (значки товаров)
  const p = PX * SS, C = Math.cos(ry), Q = Math.sin(ry); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const n = m.p.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = m.p[i * 3], y = m.p[i * 3 + 1], z = m.p[i * 3 + 2]; X[i] = (x * C + z * Q) * p; const zz = -x * Q + z * C; Y[i] = side ? zz * p * .42 - y * p * 1.1 : zz * p - y * p * .8; Z[i] = side ? zz + y * .4 : y; x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  x0 = Math.floor(x0) - 6; y0 = Math.floor(y0) - 6; const w = Math.ceil((x1 - x0 + 6) / SS) * SS, h = Math.ceil((y1 - y0 + 6) / SS) * SS, zb = new Float32Array(w * h).fill(-9), im = new ImageData(w, h), D = im.data;
  for (let i = 0; i < n; i += 3) {
    const ax = X[i] - x0, ay = Y[i] - y0, bx = X[i + 1] - x0, by = Y[i + 1] - y0, cx = X[i + 2] - x0, cy = Y[i + 2] - y0, ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(ar) < .01) continue;
    const a = i * 3, nn = (m.n[a] + m.n[a + 3] + m.n[a + 6]) / 3, ny = (m.n[a + 1] + m.n[a + 4] + m.n[a + 7]) / 3, nz = (m.n[a + 2] + m.n[a + 5] + m.n[a + 8]) / 3, nx = nn * C + nz * Q, nZ = -nn * Q + nz * C, g = m.g[i / 1 | 0], d = Math.max(0, -nx * .45 + ny * .72 + nZ * .5), k = g ? 1.1 : d > .72 ? 1.06 : d > .4 ? .92 : .74, r = m.c[a] * k, gg = m.c[a + 1] * k, bl = m.c[a + 2] * (k < .8 ? k * 1.06 : k);
    const X0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), X1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), Y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const px = x + .5, py = y + .5, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / ar, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / ar, t = 1 - u - v; if (u < 0 || v < 0 || t < 0) continue; const z = u * Z[i] + v * Z[i + 1] + t * Z[i + 2], o = y * w + x; if (z < zb[o]) continue; zb[o] = z; D[o * 4] = r; D[o * 4 + 1] = gg; D[o * 4 + 2] = bl; D[o * 4 + 3] = 255; }
  }
  const E = line === 2 ? SS + 1 : 1, dg = line === 2 ? SS : 1, src = new Float32Array(zb); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, z = src[o]; let edge = 0; for (const [a, b] of [[E, 0], [-E, 0], [0, E], [0, -E], [dg, dg], [-dg, -dg], [dg, -dg], [-dg, dg]]) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= w || v >= h) continue; const q = src[v * w + u]; if (z < -8 ? q > -8 : false) { edge = 2; break; } if (z > -8 && q > -8 && q - z > .34 && Math.abs(a) + Math.abs(b) === E) edge = 1; } if (edge && !line) continue; if (edge === 2) { D[o * 4] = 58; D[o * 4 + 1] = 38; D[o * 4 + 2] = 34; D[o * 4 + 3] = line === 2 ? 235 : 150; } else if (edge) { D[o * 4] *= .6; D[o * 4 + 1] *= .56; D[o * 4 + 2] *= .58; } }
  const A = document.createElement('canvas'); A.width = w; A.height = h; A.getContext('2d').putImageData(im, 0, 0); const B = document.createElement('canvas'); B.width = w / SS; B.height = h / SS; const q = B.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(A, 0, 0, B.width, B.height); return { c: B, x: x0 / SS / PX, y: y0 / SS / PX, w: B.width / PX, h: B.height / PX };
}
let bakeEnd = 0;                                          // картинки готовятся порциями, чтобы кадр не вставал
function sprite(key, f, ry, line) { let s = sprites.get(key); if (!s) { if (performance.now() > bakeEnd) return null; if (sprites.size > 420) sprites.clear(); sprites.set(key, s = bake(f(), 2, ry || 0, line)); } return s; }
function buildGround2() {
  const K = 40, A = -7, B = 33, n = (B - A) * K; ground2 = ground2 || document.createElement('canvas'); ground2.width = ground2.height = n; const g = ground2.getContext('2d'), hex = c => '#' + c.toString(16).padStart(6, '0');
  for (let z = A; z < B; z++) for (let x = A; x < B; x++) { const own = inMap(x, z) && S.land[chunkOf(x, z)]; g.fillStyle = hex(own ? mix(0x8fd05c, 0x9ddb69, (x + z) & 1 ? .85 : .1) : mix(0x6cae49, 0x78bb52, noise(x * .5, z * .5))); g.fillRect((x - A) * K, (z - A) * K, K + 1, K + 1); }
  const line = (f, w, c) => { g.strokeStyle = c; g.lineWidth = w * K; g.lineCap = 'round'; g.beginPath(); for (let z = A - 1; z <= B + 1; z += .5) { const [x, y] = f(z); g.lineTo((x - A) * K, (y - A) * K); } g.stroke(); };
  line(z => [z - 8, 26 + Math.sin(z * .7) * .08], 1.75, '#b9966a'); line(z => [z - 8, 26 + Math.sin(z * .7) * .08], 1.5, '#d8bb8a'); line(z => [RIVER(z), z], 4.5, '#c9b27a'); line(z => [RIVER(z), z], 4.1, '#ead9a6'); line(z => [RIVER(z), z], 3.5, '#3f9fd4'); line(z => [RIVER(z), z], 3.1, '#5cc0ec');
  for (let i = 0; i < 2600; i++) { const x = A + hash(i, 61) * 40, z = A + hash(i, 62) * 40; if (Math.abs(x - RIVER(z)) < 2.6 || (z > 24.9 && z < 27.1)) continue; const X = (x - A) * K, Y = (z - A) * K, own = inMap(x, z) && S.land[chunkOf(Math.floor(x), Math.floor(z))]; g.strokeStyle = own ? 'rgba(74,142,48,.5)' : 'rgba(40,98,40,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(X - 4, Y - 5); g.lineTo(X - 1, Y); g.lineTo(X + 1, Y - 7); g.moveTo(X + 1, Y); g.lineTo(X + 5, Y - 5); g.stroke(); if (hash(i, 63) < .09) { g.fillStyle = ['#fff', '#ffe26b', '#ff9ac0'][hash(i, 64) * 3 | 0]; g.beginPath(); g.arc(X + 8, Y - 3, 3, 0, 7); g.fill(); } }
  g.strokeStyle = 'rgba(48,90,36,.55)'; g.lineWidth = 4; for (let c = 0; c < 16; c++) if (S.land[c]) { const x = (c % CN) * CH, z = (c / CN | 0) * CH; for (const [a, b, X0, Z0, X1, Z1] of [[1, 0, 6, 0, 6, 6], [-1, 0, 0, 0, 0, 6], [0, 1, 0, 6, 6, 6], [0, -1, 0, 0, 6, 0]]) { const u = c % CN + a, v = (c / CN | 0) + b; if (u >= 0 && v >= 0 && u < CN && v < CN && S.land[v * CN + u]) continue; g.beginPath(); g.moveTo((x + X0 - A) * K, (z + Z0 - A) * K); g.lineTo((x + X1 - A) * K, (z + Z1 - A) * K); g.stroke(); } }
}
function render2D() {
  bakeEnd = performance.now() + 24;
  const w = Math.round(W * DPR), h = Math.round(H * DPR); if (cv2.width !== w || cv2.height !== h) { cv2.width = w; cv2.height = h; } if (landDirty || !ground2) { buildGround2(); landDirty = false; } dirty.clear();
  const T = T2(), g = c2, ox = W / 2 - cam.x * T, oy = H / 2 - cam.z * T; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = '#6fb14b'; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = true; g.drawImage(ground2, ox - 7 * T, oy - 7 * T, 40 * T, 40 * T);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1, T * .05); g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const z = ((i * 1.55 + tNow * .5) % 40) - 7, x = RIVER(z) + Math.sin(i * 7.3) * 1.15; g.beginPath(); g.moveTo(ox + (x - .25) * T, oy + z * T); g.quadraticCurveTo(ox + x * T, oy + (z + .13) * T, ox + (x + .25) * T, oy + z * T); g.stroke(); }
  const vw = (x, z, r) => { const X = ox + x * T, Y = oy + z * T; return X > -r * T && X < W + r * T && Y > -r * T && Y < H + (r + 1.6) * T; }, L = [], G = F.grid();
  for (const o of S.objs) { const D = KINDS[o.k], s = D.s / 2, x = o.x + s, z = o.z + s; if (vw(x, z, s + 1)) L.push({ z: o.k === 'path' || o.k === 'bed' && !o.c ? o.z - 90 : D.pen ? z - s + .1 : z + s * .55, x, y: z, o, v: vis(o) }); }
  for (const a of [WILD, OUTER, TUFTS]) for (const o of a) { if (a !== OUTER) { const x = Math.floor(o.x), z = Math.floor(o.z), own = S.land[chunkOf(x, z)]; if (a === WILD ? own : !own || G[z * N + x]) continue; } if (vw(o.x, o.z, 1.5)) L.push({ z: o.z + .2, x: o.x, y: o.z, v: { k: o.k, q: { id: o.id }, key: o.k + o.id }, sc: o.s, tree: 1 }); }
  for (const a of agents) L.push({ z: a.z + .05, x: a.x, y: a.z, a }); if (ghost) { const s = KINDS[ghost.k].s / 2; L.push({ z: 99, x: ghost.x + s, y: ghost.z + s, gh: 1, v: vis(Object.assign({ id: 1, l: 1, q: [], n: 0, e: 0, f: 0 }, ghost.o || {}, { k: ghost.k, x: ghost.x, z: ghost.z })) }); }
  L.sort((a, b) => a.z - b.z);
  const shadow = (x, y, a, b) => { g.fillStyle = 'rgba(30,50,20,.24)'; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  for (const e of L) {
    const X = ox + e.x * T, Y = oy + e.y * T; if (e.a) { const a = e.a, dir = Math.round(a.ry / (Math.PI / 4)) & 7, fr = a.move ? Math.floor(a.f * 4) & 3 : 0, s = sprite(`${a.k}${a.v}:${dir}:${fr}`, () => build(a.k, { v: a.v, f: fr / 4 }), dir * Math.PI / 4), k = T * (a.s || 1); if (!s) continue; shadow(X, Y, (a.R || .3) * T, (a.R || .3) * T * .5); g.drawImage(s.c, X + s.x * k, Y + s.y * k, s.w * k, s.h * k); continue; }
    const k = T * (e.sc || 1), s = sprite(e.v.key, () => meshOf(e.v), 0, e.v.k === 'tuft' ? 0 : e.v.k === 'bed' ? 1 : 2), tall = e.o ? TALL[e.o.k] || KINDS[e.o.k].tree : e.v.k === 'forest', D = e.o && KINDS[e.o.k]; if (!s) continue; if (tall) shadow(X + .1 * T, Y + (D ? D.s * .22 : .05) * T, (D && ['lamp', 'board', 'scare', 'hive', 'fir'].includes(D && e.o.k) ? .3 : D ? D.s * .52 : .42) * T, (D && D.s > 1 ? D.s * .3 : .18) * T); if (e.gh) g.globalAlpha = .75;
    if (e.gh) { g.fillStyle = ghost.ok ? 'rgba(80,255,130,.45)' : 'rgba(255,60,60,.5)'; const q = KINDS[ghost.k].s * T; g.fillRect(X - q / 2, Y - q / 2, q, q); }
    const sw = e.tree || D && D.tree ? Math.sin(tNow * 1.4 + e.x) * .012 : 0; if (sw) { g.save(); g.transform(1, 0, sw, 1, -sw * Y, 0); } g.drawImage(s.c, X + s.x * k, Y + s.y * k, s.w * k, s.h * k); if (sw) g.restore(); g.globalAlpha = 1;
    if (e.o && e.o.k === 'mill') { const b = sprite('blades', () => build('blades')); if (!b) continue; g.save(); g.translate(X, Y + (.58 - 1.32 * .8) * T); g.scale(1, .85); g.rotate(-tNow * (e.o.q.some(q => q.e > S.clock) ? 1.5 : .3)); g.drawImage(b.c, b.x * T, b.y * T, b.w * T, b.h * T); g.restore(); }
  }
  const dk = night * .5 + gloom * .14; if (dk > .02) { g.fillStyle = `rgba(14,20,64,${dk})`; g.fillRect(0, 0, W, H); } if (dusk > .05) { g.fillStyle = `rgba(255,120,40,${dusk * .13})`; g.fillRect(0, 0, W, H); }
  if (night > .05) { g.globalCompositeOperation = 'lighter'; for (const o of S.objs) if (o.k === 'lamp' || o.k === 'house' || KINDS[o.k].fac) { const s = KINDS[o.k].s / 2, l = o.k === 'lamp', X = ox + (o.x + s) * T, Y = oy + (o.z + s) * T - (l ? .9 : .1) * T, R = (l ? 2.3 : 1.6) * T; if (X < -R || X > W + R || Y < -R || Y > H + R) continue; const q = g.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, `rgba(255,200,110,${night * (l ? .6 : .38)})`); q.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = q; g.fillRect(X - R, Y - R, R * 2, R * 2); } g.globalCompositeOperation = 'source-over'; }
}
