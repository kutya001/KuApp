'use strict';
/* ═══ РИСОВАНИЕ: 3D и 2.5D — WebGL 1, 2D — холст с «запечёнными» картинками тех же моделей ═══ */
const cam = { mode: '3d', x: 12, z: 12, yaw: .5, pitch: .78, dist: 21, quarter: 0, zoom: 1, walk: false };      // walk — прогулка (walk.js)
const cvG = $('gl'), cv2 = $('c2'), cvO = $('over'), c2 = cv2.getContext('2d'), co = cvO.getContext('2d');
let W = 1, H = 1, DPR = 1, padB = 0, padR = 0, gl = null, tNow = 0;
const VIEW = new Float32Array(16), PROJ = new Float32Array(16), VP = new Float32Array(16), LVP = new Float32Array(16);
let camR = [1, 0, 0], camU = [0, 1, 0], camF = [0, 0, -1], eye = [0, 0, 0], ortho = 10;
const mul = (o, a, b) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const FOV = .72; let fov = FOV, noGrass = false;
const T2 = () => Math.max(20, Math.min(W, H * .9) / 11.5) * cam.zoom;       // размер клетки в 2D, px
function lookAt(o, e, r, u, f) { o.set([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), f[0] * e[0] + f[1] * e[1] + f[2] * e[2], 1]); }
function basis(yaw, pitch) { const cp = Math.cos(pitch), sp = Math.sin(pitch), s = Math.sin(yaw), c = Math.cos(yaw); return { f: [-s * cp, -sp, -c * cp], r: [c, 0, -s], u: [-s * sp, cp, -c * sp] }; }
function setCamera() {
  if (cam.mode === '2d') return; const iso = cam.mode === 'iso', b = iso ? basis(Math.PI / 4 + cam.quarter * Math.PI / 2, .6) : basis(cam.yaw, cam.pitch); camF = b.f; camR = b.r; camU = b.u;
  if (!iso && cam.walk) { walkCamera(); return; } fov = FOV; const D = iso ? 70 : cam.dist, as = W / H; eye = [cam.x - camF[0] * D, .4 - camF[1] * D, cam.z - camF[2] * D]; lookAt(VIEW, eye, camR, camU, camF); PROJ.fill(0);
  if (iso) { ortho = 15 / cam.zoom * (as < 1 ? 1 / Math.max(.6, as) * .62 : .62); PROJ[0] = 1 / (ortho * as); PROJ[5] = 1 / ortho; PROJ[10] = -2 / 160; PROJ[14] = -1; PROJ[15] = 1; }
  else persp(FOV, .5);
  mul(VP, PROJ, VIEW);
}
function persp(v, n) { const f = 420, q = 1 / Math.tan(v / 2); fov = v; PROJ.fill(0); PROJ[0] = q / (W / H); PROJ[5] = q; PROJ[10] = (f + n) / (n - f); PROJ[11] = -1; PROJ[14] = 2 * f * n / (n - f); }
/** Точка мира → пиксель экрана (CSS). null — за камерой. */
function project(x, y, z) {
  if (cam.mode === '2d') { const T = T2(); return [W / 2 + (x - cam.x) * T, H / 2 + (z - cam.z) * T - y * T * .8]; }
  const w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15]; if (w <= .05) return null; return [(((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w) * .5 + .5) * W, (.5 - ((VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w) * .5) * H];
}
function ray(px, py) {
  if (cam.mode === '2d') { const T = T2(); return { o: [(px - W / 2) / T + cam.x, 10, (py - H / 2) / T + cam.z + 8], d: [0, -1, -.8] }; }
  const a = px / W * 2 - 1, b = 1 - py / H * 2, iso = cam.mode === 'iso', as = W / H, k = iso ? ortho : Math.tan(fov / 2), v = i => camR[i] * a * k * as + camU[i] * b * k;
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
const RY = o => (o.r || 0) * Math.PI / 2;
/** Точка постройки (от угла, до поворота) → мир: дым, свет и животные поворачиваются вместе с ней. */
const spotOf = (o, x, z) => { const s = KINDS[o.k].s / 2, a = RY(o), C = Math.cos(a), S = Math.sin(a), u = x - s, v = z - s; return [o.x + s + u * C + v * S, o.z + s - u * S + v * C]; };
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
const OUTER = (() => { const a = []; for (let i = 0; i < 900; i++) { const x = -20 + hash(i, 21) * 64, z = -20 + hash(i, 22) * 62, d = Math.abs(x - RIVER(z)); if ((x > -1 && x < 25 && z > -1 && z < 25) || d < 3 || (z > 24.6 && z < 27.5) || (x > 33 && x < 44 && z > 1 && z < 25)) continue; const t = hash(i, 23), near = z > 24; a.push({ x, z, k: t < (near ? .16 : .5) ? 'forest' : 'tuft', id: 1 + (hash(i, 24) * 24 | 0), s: .9 + hash(i, 25) * .5, r: hash(i, 26) * 6.28 }); } return a; })();
const TUFTS = (() => { const a = []; for (let i = 0; i < 260; i++) { const x = hash(i, 41) * N, z = hash(i, 42) * N; a.push({ x, z, k: 'tuft', id: 1 + (hash(i, 43) * 24 | 0), s: .8, r: 0 }); } return a; })();

// ── свет по времени суток: ночь 0…1, закат 0…1
let night = 0, dusk = 0, wx = 'sun', gloom = 0;
function daylight(dt) {
  const h = (S.clock / MIN) % 24, s = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }; const n = cfg.night ? Math.max(1 - s(4.5, 7, h), s(19, 21.5, h)) : 0, d = cfg.night ? Math.max(0, 1 - Math.abs(h - 6) / 1.6, 1 - Math.abs(h - 19.2) / 1.6) : 0, k = Math.min(1, dt * 2);
  night = neon ? .9 : n; dusk = neon ? 0 : Math.min(1, d); wx = F.weather(); gloom += ((wx === 'rain' ? 1 : wx === 'cloud' ? .5 : 0) - gloom) * k;
}
// вид графики: original — дневная природа, neon — тот же мир ночью: лиловое небо, светящиеся сетка и кромки
let neon = window.KuTheme ? KuTheme.art() === 'neon' : false; addEventListener('ku-art', () => { neon = KuTheme.art() === 'neon'; shadowDirty = true; shAt.x = 1e9; });
const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
function lights() { if (neon) return { sun: [.34, .32, .78], amb: [.4, .34, .68], sky: [.035, .03, .15], hor: [.4, .1, .46] }; let sun = [.86, .8, .66], amb = [.46, .51, .6], sky = [.55, .8, .97], hor = [.84, .94, .98]; sun = lerp3(sun, [1.1, .62, .34], dusk * .8); hor = lerp3(hor, [1, .74, .5], dusk * .8); sky = lerp3(sky, [.62, .6, .8], dusk * .6); sun = lerp3(sun, [.4, .44, .5], gloom * .75); sky = lerp3(sky, [.55, .62, .7], gloom * .8); hor = lerp3(hor, [.68, .75, .8], gloom * .8); sun = lerp3(sun, [.12, .17, .34], night); amb = lerp3(amb, [.23, .28, .5], night); sky = lerp3(sky, [.05, .08, .22], night); hor = lerp3(hor, [.14, .2, .4], night); return { sun, amb, sky, hor }; }

/* ── WebGL ── */
let P = null, PD = null, PS = null, PP = null, NT = null, OT = null, chunks = [], grass = [], ground = null, far = null, outer = null, grassOut = null, river = null, disc = null, quad = null, sm = null, sd = null, dots = null, shadowDirty = true, occDirty = true, dyn = new Map(), glDead = false;
const LIGHT = (() => { const l = Math.hypot(.55, 1, .42); return [.55 / l, 1 / l, .42 / l]; })(), STAT = { tris: 0 };
/* Вершины: качание на ветру, трава расступается вокруг фермера (uF). vL, vO — своё место и нормаль детали: по ним ложится фактура. */
const VS = `attribute vec3 aP;attribute vec4 aN;attribute vec4 aC;uniform mat4 uVP,uM,uL;uniform float uT;uniform vec3 uF;varying vec3 vN,vC,vW,vS,vL,vO;varying float vG;
void main(){vec4 p=uM*vec4(aP,1.);float s=aN.w*.16;p.x+=sin(uT*1.7+p.x*1.1+p.z*.7)*s;p.z+=cos(uT*1.3+p.z*1.2)*s*.5;vec2 q=p.xz-uF.xy;float k=max(aN.w,0.)*smoothstep(uF.z,0.,length(q));p.xz+=normalize(q+.001)*k*.3;p.y-=k*.12;
vW=p.xyz;vN=mat3(uM)*aN.xyz;vL=aP;vO=aN.xyz;vC=aC.rgb;vG=aC.a;vS=(uL*vec4(p.xyz+normalize(vN)*.05,1.)).xyz;gl_Position=uVP*p;}`;
/* uKind: 0 — предметы, 1 — земля (vG — доля песка и дороги), 2 — река (vG — глубина). Фактуры считаются из одной картинки шума uNo. */
const FS = `precision highp float;varying vec3 vN,vC,vW,vS,vL,vO;varying float vG;uniform sampler2D uSh,uDs,uNo,uOc;uniform vec3 uD,uSun,uAmb,uFog,uSky,uEye,uTint;uniform vec4 uP,uLm[6];uniform float uT,uSm,uKind,uDy,uLn,uNr,uNe;
float dep(sampler2D t,vec2 u){return dot(texture2D(t,u),vec4(1.,1./255.,1./65025.,1./16581375.));}
float shade(){vec3 s=vS*.5+.5;vec2 e=min(s.xy,1.-s.xy);float m=min(e.x,e.y);if(m<.004||s.z>1.)return 1.;float a=0.;
#ifdef LOW
for(int i=0;i<2;i++)for(int j=0;j<2;j++)a+=step(s.z-.0016,dep(uSh,s.xy+(vec2(float(i),float(j))-.5)*uSm));a/=4.;
#else
for(int i=0;i<3;i++)for(int j=0;j<3;j++)a+=step(s.z-.0016,dep(uSh,s.xy+(vec2(float(i),float(j))-1.)*uSm*.85));a/=9.;
#endif
if(uDy>.5){float b=0.;for(int i=0;i<2;i++)for(int j=0;j<2;j++)b+=step(s.z-.0022,dep(uDs,s.xy+(vec2(float(i),float(j))-.5)*uDy*.001));a=min(a,b/4.);}
return mix(1.,a,smoothstep(.004,.05,m));}
vec3 skyAt(vec3 r){return mix(uFog,uSky,smoothstep(0.,.5,r.y));}
void main(){if(uNr>0.){float q=distance(vW,uEye)/uNr;if(q<1.&&fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.99,78.23)))*43758.5)>q*q*q)discard;}vec3 n=normalize(vN),V=normalize(uEye-vW),c=vC;float sh=uP.x>.5?shade():1.,gl=0.,sp=0.,pw=30.,wrap=0.,refl=0.;vec3 em=vec3(0.);
if(uKind>1.5){vec4 a=texture2D(uNo,vW.xz*.11+vec2(.013,-.05)*uT),b=texture2D(uNo,vW.xz*.23+vec2(-.02,-.035)*uT);n=normalize(vec3((a.r+b.g-1.)*.5,1.,(a.g+b.r-1.)*.5));c=mix(vec3(.36,.66,.66),vec3(.08,.36,.52),smoothstep(0.,.9,vG));c=mix(c,vec3(.93,.98,1.),smoothstep(.2,.0,vG+(b.b-.5)*.35)*.75);sp=1.1;pw=90.;refl=.55;}
if(uNe>.5&&uKind>.5){if(uKind>1.5)em=vec3(0.,.5,.75)*(.25+.5*smoothstep(.35,0.,vG));else{vec2 w=abs(fract(vW.xz)-.5),W=abs(fract(vW.xz/6.)-.5);float own=texture2D(uOc,(vW.xz+4.)/32.).g,z=smoothstep(60.,8.,distance(vW,uEye));em=(vec3(0.,.55,.8)*smoothstep(.465,.497,max(w.x,w.y))*.55*own+vec3(1.,.15,.75)*smoothstep(.49,.499,max(W.x,W.y))*.7)*z;}}
if(uKind>.5&&uKind<1.5){vec4 a=texture2D(uNo,vW.xz*.043),b=texture2D(uNo,vW.xz*.31),d=texture2D(uNo,vW.xz*1.7);vec4 oc=texture2D(uOc,(vW.xz+4.)/32.);
vec3 g=mix(vec3(.27,.41,.17),vec3(.41,.54,.24),a.r*.7+b.b*.4);g=mix(g,mix(vec3(.36,.54,.21),vec3(.47,.63,.28),a.r*.6+b.b*.4),oc.g);g*=.8+.4*(d.r*.6+b.r*.4);
vec2 q=floor(vW.xz);g*=1.+(mod(q.x+q.y,2.)-.5)*.07*oc.g;float k=smoothstep(.38,.62,vG+(b.r-.5)*.45+(d.g-.5)*.2);c=mix(g,vC*(.72+.56*(d.r*.5+b.g*.5)),k);n=normalize(n+vec3(b.r-.5,0.,b.g-.5)*.35);sh*=1.-.34*oc.r;c*=1.-.2*oc.r;}
else{float mt=floor(vG*15.+.5);if(mt>14.5){gl=1.;sp=.7;pw=60.;refl=.28;}
#ifndef LOW
else{vec3 a=abs(vO);bool side=a.y<.75;vec2 u=a.y>a.x&&a.y>a.z?vL.xz:a.x>a.z?vL.zy:vL.xy;vec4 t=texture2D(uNo,u*1.3);
if(mt<.5)c*=.94+.12*t.r;
else if(mt<1.5){vec2 w=a.y>.5?u.yx:u;float g=texture2D(uNo,vec2(w.x*3.1,w.y*.35)).g;c*=.74+.46*g;}
else if(mt<2.5){vec2 w=a.z>a.x?vL.xy:vL.zy;w.y/=.085;float r=floor(w.y);w.x=w.x/.13+mod(r,2.)*.5;vec2 f=vec2(fract(w.x),fract(w.y));float h=texture2D(uNo,vec2(floor(w.x)*.137,r*.211)).r;c*=(.8+.4*h)*mix(.62,1.,smoothstep(0.,.32,f.y))*mix(.8,1.,smoothstep(0.,.1,f.x)*smoothstep(1.,.9,f.x));}
else if(mt<3.5){c*=.72+.5*texture2D(uNo,u*.9).r;c*=.94+.12*t.b;n=normalize(n+(t.rgb-.5)*.35);sp=.06;}
else if(mt<4.5){c*=.68+.62*t.r;c.r*=.92+.2*t.b;wrap=.5;n=normalize(n+(t.rgb-.5)*.6);}
else if(mt<5.5){vec4 e=texture2D(uNo,u*3.3);c*=.6+.75*e.r;n=normalize(n+(e.rgb-.5)*.7);}
else if(mt<6.5){c*=.66+.6*texture2D(uNo,vec2(u.x*5.,u.y*.9)).g;wrap=.3;}
else if(mt<7.5){vec4 e=texture2D(uNo,vW.xz*.6+uT*vec2(.02,.03)),f=texture2D(uNo,vW.xz*.9-uT*vec2(.03,.015));n=normalize(vec3((e.r+f.g-1.)*.5,1.,(e.g+f.r-1.)*.5));sp=1.;pw=80.;refl=.4;}
else if(mt<8.5){if(a.y<.6){float y=vL.y/.115,f=fract(y);c*=mix(.72,1.,smoothstep(0.,.14,f))*(.95+.1*texture2D(uNo,vec2(u.x*.6,floor(y)*.17)).r)*(.96+.08*t.g);}}
else if(mt<9.5){sp=.8;pw=40.;refl=.18;c*=.93+.14*t.r;}
else if(mt<10.5){c*=.86+.24*texture2D(uNo,u*2.6).g;wrap=.25;}
else c*=.93+.13*t.r;
if(side)c*=mix(.7,1.,smoothstep(-.02,.4,vW.y));if(mt<3.5||mt>4.5)if(dot(n,V)<0.)n=-n;}
#endif
}
#ifndef LOW
sh*=mix(1.,.74,smoothstep(.5,.72,texture2D(uNo,vW.xz*.011+uT*vec2(.0016,.0009)).b)*uP.x);
#endif
float d=dot(n,uD);d=mix(max(d,0.),d*.5+.5,wrap);vec3 l=uAmb*mix(vec3(.66,.62,.54),vec3(1.06,1.07,1.1),n.y*.5+.5)+uSun*(d*.92*sh);
if(uLn>.5)for(int i=0;i<6;i++){vec3 q=uLm[i].xyz-vW;float r=dot(q,q);l+=vec3(1.,.7,.36)*uLm[i].w*(max(dot(n,q)/sqrt(r+.01),0.)*.8+.2)/(1.+r*1.1);}
vec3 o=c*l;vec3 H=normalize(V+uD);o+=uSun*sp*sh*pow(max(dot(n,H),0.),pw);if(refl>0.){float f=refl*(.25+.75*pow(1.-max(dot(n,V),0.),3.));o=mix(o,skyAt(reflect(-V,n)),f);}
o=mix(o,vec3(1.,.8,.42)*1.12,gl*uP.y);if(uNe>.5){float r=1.-max(dot(n,V),0.);if(uKind<.5)em+=mix(vec3(1.,.2,.8),vec3(.1,.85,1.),n.y*.5+.5)*r*r*r*.55;o=o*vec3(.9,.85,1.15)+em;}float y=dot(o,vec3(.3,.59,.11));o=mix(vec3(y),o,1.02);o=o/(1.+max(o-.72,0.)*.55);o=mix(o,uTint,uP.z);
if(uP.w>0.){float f=1.-exp(-max(distance(vW,uEye)-uP.w,0.)*.0046);o=mix(o,uFog+uSun*.3*pow(max(dot(-V,uD),0.),10.),f);}gl_FragColor=vec4(o,1.);}`;
const VSD = 'attribute vec3 aP;uniform mat4 uL,uM;varying float z;void main(){gl_Position=uL*uM*vec4(aP,1.);z=gl_Position.z*.5+.5;}', FSD = 'precision highp float;varying float z;void main(){vec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(z,.9999));gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.);}';
// небо: градиент, солнце или луна, облака из шума, звёзды
const VSS = 'attribute vec3 aP;varying vec2 p;void main(){p=aP.xy;gl_Position=vec4(aP.xy,.9999,1.);}', FSS = `precision highp float;varying vec2 p;uniform vec3 uR,uU,uF,uD,uSun,a,b;uniform vec4 uQ;uniform sampler2D uNo;
void main(){vec3 d=normalize(uF+p.x*uR+p.y*uU);float h=max(d.y,0.),m=max(dot(d,uD),0.),nt=uQ.x;vec3 c=mix(b,a,smoothstep(0.,.5,h));vec3 s=normalize(uSun+.001);
c+=s*(pow(m,6.)*.12+pow(m,90.)*.35)*(1.-uQ.y*.8)*(1.-nt*.6);float disc=smoothstep(.9988,.9993,m);
if(nt>.05){vec3 q=d*70.,g=floor(q);float r=fract(sin(dot(g,vec3(12.98,78.23,37.72)))*43758.5);float l=length(fract(q)-.5);c+=step(.975,r)*smoothstep(.32,.05,l)*(.6+.4*sin(uQ.z*2.+r*90.))*nt*smoothstep(.02,.25,h)*(1.-uQ.y);}
c=mix(c,mix(vec3(1.,.96,.82),vec3(.93,.95,1.),nt)*1.05,disc*(1.-uQ.y*.9));
if(h>.01){vec2 u=d.xz/(h+.22);vec4 x=texture2D(uNo,u*.055+uQ.z*.0011),y=texture2D(uNo,u*.17-uQ.z*.0007);float k=x.b*.7+y.r*.42+uQ.y*.3,e=smoothstep(.6,.86,k)*smoothstep(.01,.16,h);vec3 w=mix(vec3(1.02),vec3(.7,.74,.8),smoothstep(.75,1.05,k)*.7+uQ.y*.25)*mix(vec3(.55)+s*.5,vec3(.17,.2,.32),nt);c=mix(c,w,e*(.9-nt*.35));}
gl_FragColor=vec4(c,1.);}`;
// точки: дым, капли, светлячки, пыль. aN — цвет (умножен на прозрачность), aC.x — размер
const VSP = 'attribute vec3 aP;attribute vec4 aN;attribute vec4 aC;uniform mat4 uVP;uniform float uPx;varying vec4 c;void main(){gl_Position=uVP*vec4(aP,1.);gl_PointSize=clamp(aC.x*uPx/gl_Position.w,1.,240.);c=aN;}', FSP = 'precision mediump float;varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=c*smoothstep(1.,.15,d);}';
function prog(v, f) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } ['aP', 'aN', 'aC'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); } return { p, u }; }
let mains = {}; const mainProg = () => { const k = cfg.low ? 'low' : 'hi'; return mains[k] || (mains[k] = prog(VS, (cfg.low ? '#define LOW\n' : '') + FS)); };
// вершина 20 байт: место 3×f32, нормаль + качание 4×i8, цвет + материал 4×u8 (15 — светится ночью). list — [{ m, x, z, r, s }]
function upload(list, old) {
  let n = 0; for (const e of list) n += e.m.p.length / 3; const buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf); let i = 0;
  for (const e of list) { const m = e.m, C = Math.cos(e.r || 0), Sn = Math.sin(e.r || 0), k = e.s || 1, L = m.p.length / 3; for (let j = 0; j < L; j++, i++) { const a = j * 3, x = m.p[a] * k, z = m.p[a + 2] * k, nx = m.n[a], nz = m.n[a + 2]; f[i * 5] = e.x + x * C + z * Sn; f[i * 5 + 1] = (e.y || 0) + m.p[a + 1] * k; f[i * 5 + 2] = e.z - x * Sn + z * C; const o = i * 20 + 12; b[o] = (nx * C + nz * Sn) * 127; b[o + 1] = m.n[a + 1] * 127; b[o + 2] = (-nx * Sn + nz * C) * 127; b[o + 3] = Math.min(127, m.w[j] * 508); u[o + 4] = m.c[a]; u[o + 5] = m.c[a + 1]; u[o + 6] = m.c[a + 2]; u[o + 7] = m.g[j] ? 255 : m.raw ? m.t[j] : m.t[j] * 17; } }
  return send(buf, n, old);
}
function send(buf, n, old) { const r = old || { b: gl.createBuffer() }; gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); r.n = n; return r; }
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), MM = new Float32Array(16);
function draw(r, p, M) { if (!r || !r.n) return; gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16); if (p.u.uM) gl.uniformMatrix4fv(p.u.uM, false, M || IDENT); gl.drawArrays(gl.TRIANGLES, 0, r.n); STAT.tris += r.n / 3; }
const matY = (x, y, z, a, s = 1) => { const C = Math.cos(a) * s, Q = Math.sin(a) * s; MM.set([C, 0, -Q, 0, 0, s, 0, 0, Q, 0, C, 0, x, y, z, 1]); return MM; };

/* ── Местность: русло, дорога, холмы — рисуются только в 3D и 2.5D ── */
const smooth = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
function landY(x, z) { const r = Math.abs(x - RIVER(z)), d = Math.max(0, Math.hypot(x - 12, z - 12) - 33); return d * .1 * noise(x * .07 + 9, z * .07 + 4) * smooth(3, 12, r) - .42 * (1 - smooth(1.15, 2.45, r)); }
/** Доля дороги или песка: 0 — трава. */
function dirtAt(x, z) { const r = Math.abs(x - RIVER(z)); return Math.max(1 - smooth(2, 2.9, r), (1 - smooth(.55, 1.05, Math.abs(z - 26 - Math.sin(x * .3) * .15))), x > 36 && z < 26.5 && z > 2 ? 1 - smooth(.4, .85, Math.abs(x - 38 - Math.sin(z * .4) * .3)) : 0); }
const BRIDGE = { x: RIVER(26), z: 26 }, deckY = (x, z) => { const d = Math.abs(x - BRIDGE.x); return Math.abs(z - BRIDGE.z) < .95 && d < 3.1 ? Math.max(0, .1 + .12 * (1 - (d / 3) ** 2)) : 0; };
// соседи за рекой
const VILLAGE = [['house', { lv: 2 }, 35, 9, -.9], ['house', { lv: 1 }, 41.5, 12.5, 2.2], ['house', { lv: 3 }, 41.2, 19.5, -1.7], ['barn', { lv: 2 }, 35, 18, 1.3], ['mill', {}, 42, 6, -.6], ['yurt', {}, 34.6, 4, 0], ['hay', {}, 36.2, 13.8, 0], ['hay', {}, 35.2, 14.3, 1], ['well', {}, 40, 16, 0], ['lamp', {}, 36.6, 24.6, 0], ['lamp', {}, 39.4, 10, 0]];
function noiseTex() {                                     // 256×256, повторяется: R — мелкий шум, G — прожилки, B — крупные пятна
  const n = 256, d = new Uint8Array(n * n * 4), lay = (px, py, s) => { const t = new Float32Array(px * py); for (let i = 0; i < t.length; i++) t[i] = hash(i, s); return (x, y) => { const X = x / n * px, Y = y / n * py, i = X | 0, j = Y | 0, a = X - i, b = Y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), I = (i + 1) % px, J = (j + 1) % py; return (t[j * px + i] * (1 - u) + t[j * px + I] * u) * (1 - v) + (t[J * px + i] * (1 - u) + t[J * px + I] * u) * v; }; };
  const sum = (l, w) => (x, y) => { let s = 0; for (let i = 0; i < l.length; i++) s += l[i](x, y) * w[i]; return s; }, R = sum([lay(16, 16, 1), lay(37, 37, 2), lay(83, 83, 3), lay(181, 181, 4)], [.3, .27, .23, .2]), G = sum([lay(64, 6, 5), lay(128, 13, 6), lay(181, 90, 7)], [.45, .35, .2]), B = sum([lay(5, 5, 8), lay(11, 11, 9), lay(23, 23, 10), lay(61, 61, 11)], [.5, .27, .15, .08]), k = v => Math.max(0, Math.min(255, ((v - .5) * 1.7 + .5) * 255));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; d[i] = k(R(x, y)); d[i + 1] = k(G(x, y)); d[i + 2] = k(B(x, y)); d[i + 3] = 255; } return d;
}
function shadowMap(s) {
  const m = { s, t: gl.createTexture(), f: gl.createFramebuffer(), d: gl.createRenderbuffer() }; gl.bindTexture(gl.TEXTURE_2D, m.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
  gl.bindRenderbuffer(gl.RENDERBUFFER, m.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, s, s); gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, m.t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, m.d); m.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return m;
}
function initGL() {
  if (gl || glDead) return !!gl;
  try {
    gl = cvG.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('нет WebGL');
    if (!cvG.__b) { cvG.__b = 1; cvG.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; }); cvG.addEventListener('webglcontextrestored', () => { chunks = []; grass = []; ground = grassOut = null; mains = {}; dyn.clear(); shadowDirty = occDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); initGL(); }); }
    mainProg(); PD = prog(VSD, FSD); PS = prog(VSS, FSS); PP = prog(VSP, FSP); for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i); gl.enable(gl.DEPTH_TEST);
    const mx = gl.getParameter(gl.MAX_TEXTURE_SIZE); sm = shadowMap(Math.min(cfg.low ? 1024 : 2048, mx)); sd = shadowMap(Math.min(1024, mx));
    NT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, NT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTex()); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    OT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, OT); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const one = g => upload([{ m: g, x: 0, z: 0 }]), g = new Mesh(); g.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0); quad = one(g);
    const d = new Mesh(); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = (i + 1) / 24 * TAU; d.v(0, .09, 0, 0, 1, 0, 0xffffff); d.v(Math.cos(a), .09, Math.sin(a), 0, 1, 0, 0); d.v(Math.cos(b), .09, Math.sin(b), 0, 1, 0, 0); } disc = one(d);
    far = buildFar(); river = buildRiver(); ground = buildGround(); dots = { b: gl.createBuffer() };
    outer = upload([...OUTER.map(o => ({ m: meshOf({ k: o.k, q: { id: o.id }, key: o.k + o.id }), x: o.x, y: landY(o.x, o.z), z: o.z, r: o.r, s: o.s })), ...VILLAGE.map(([k, q, x, z, r]) => ({ m: build(k, q), x, z, r })), { m: build('bridge'), x: BRIDGE.x, z: BRIDGE.z }, ...[...Array(46)].map((_, i) => { const z = -14 + hash(i, 71) * 52, s = hash(i, 72) < .5 ? -1 : 1; return Math.abs(z - 26) < 2 ? null : { m: build('reed', { id: i + 1 }), x: RIVER(z) + s * (1.9 + hash(i, 73) * .5), z, y: -.2, s: .9 + hash(i, 74) * .4, r: i }; }).filter(Boolean)]); return true;
  } catch (e) { console.warn('3D недоступен:', e.message); gl = null; glDead = true; return false; }
}
function grid3(xs, zs, H, C, T, mt) {                      // сетка с плавными нормалями: H — высота, C — цвет, T — четвёртый байт
  const m = new Mesh(), at = (x, z) => { const y = H(x, z), e = .3, a = H(x - e, z) - H(x + e, z), b = H(x, z - e) - H(x, z + e), l = Math.hypot(a, 2 * e, b); return { p: [x, y, z], n: [a / l, 2 * e / l, b / l], c: C(x, z), t: T(x, z) }; }; let up = xs.map(x => at(x, zs[0])); m.raw = !mt;
  for (let j = 1; j < zs.length; j++) { const dn = xs.map(x => at(x, zs[j])); for (let i = 1; i < xs.length; i++) for (const q of [up[i - 1], dn[i - 1], dn[i], up[i - 1], dn[i], up[i]]) { m.v(...q.p, ...q.n, q.c, 0); m.t[m.t.length - 1] = q.t; } up = dn; } return m;
}
const steps = (...a) => { const r = [a[0]]; for (let i = 1; i < a.length; i += 2) while (r[r.length - 1] < a[i] - 1e-6) r.push(Math.min(a[i], r[r.length - 1] + a[i + 1])); return r; };
function buildGround() { return upload([{ m: grid3(steps(-64, -12, 4, -4, 2, 23, 1, 32, .5, 46, 2, 88, 6), steps(-64, -12, 4, 22, 2, 30, .5, 40, 2, 88, 4), landY, (x, z) => mix(Math.abs(x - RIVER(z)) < 3 && Math.abs(z - 26) > 1 ? 0xdcc897 : 0xc4a477, 0x9d7d55, noise(x * .6, z * .6) * .5), (x, z) => dirtAt(x, z) * 255), x: 0, z: 0 }]); }
function buildRiver() { const m = new Mesh(); m.raw = 1; const pt = (i, k) => { const x = RIVER(i) + k * 2.05; return [x, -.15, i, 0, 1, 0, 0xffffff, 0]; }, dp = [0, 200, 255, 200, 0], ks = [-1, -.55, 0, .55, 1]; for (let i = -64; i < 88; i++) for (let j = 0; j < 4; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { m.v(...pt(a, ks[b])); m.t[m.t.length - 1] = dp[b]; } return upload([{ m, x: 0, z: 0 }]); }
/** Горы кольцом: зелёные предгорья, скалы, снег; по склонам — ельник. */
function buildFar() {
  const m = new Mesh(), A = 180, R = [60, 68, 77, 87, 98, 110, 123, 137, 152, 168, 186, 205], H = (a, r) => { const t = (r - 60) / 145, x = Math.cos(a) * 3.2, z = Math.sin(a) * 3.2, q = 1 - Math.abs(noise(x * 1.7 + 20, z * 1.7 + 20) * 2 - 1), w = 1 - Math.abs(noise(x * 5 + r * .03 + 40, z * 5 + r * .02 + 40) * 2 - 1); return -2.5 + t * (6 + q * q * 40 * t + w * 13 * t) + noise(x * 9 + r * .09, z * 9) * 5 * t; };
  const V = [], at = (i, j) => { i %= A; const k = j * A + i; if (V[k]) return V[k]; const a = i / A * TAU, r = R[j], C = Math.cos(a), Q = Math.sin(a), y = H(a, r), dr = (H(a, r + 5) - H(a, r - 5)) / 10, da = (H(a + .03, r) - H(a - .03, r)) / (.06 * r), n = [-dr * C + da * Q, 1, -dr * Q - da * C], l = Math.hypot(...n), h = hash(k, 77), s = y + h * 5 + (n[1] / l - .8) * 14; return V[k] = { p: [12 + C * r, y, 12 + Q * r], n: n.map(v => v / l), c: s > 27 ? 0xf3f7fd : s > 17 ? mix(0x8b8f9c, 0x767c8c, h) : s > 9 ? mix(0x6d8a5a, 0x84876e, h) : mix(0x5d8f4a, 0x4a7a46, h) }; }; m.mt = 3;
  for (let i = 0; i < A; i++) for (let j = 0; j < R.length - 1; j++) for (const q of [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)]) m.v(...q.p, ...q.n, q.c);
  m.mt = 0; const L = [{ m, x: 0, z: 0 }], T = [0, 1, 2].map(i => { const t = new Mesh(); t.mt = 4; for (let j = 0; j < 3; j++) t.cyl(0, .4 + j * 1.1, 0, 1.25 - j * .33, 0, 1.9, dark(mix(0x2f6b4a, 0x3f7f52, i / 2), 1 + j * .1), 6); return t; });
  for (let i = 0; i < 620; i++) { const a = hash(i, 81) * TAU, r = 42 + hash(i, 82) * 62, x = 12 + Math.cos(a) * r, z = 12 + Math.sin(a) * r; if (Math.abs(x - RIVER(z)) < 5 || noise(x * .08, z * .08) < .42) continue; const y = r > 62 ? H(a, r) - .3 : landY(x, z); L.push({ m: T[i % 3], x, y, z, s: .7 + hash(i, 83) * .7 }); } return upload(L);
}
const dirty = new Set(); let landDirty = true;
function touch(o) { if (o) { const c = chunkOf(o.x, o.z); dirty.add(c); if (o.k === 'fence') for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inMap(o.x + a, o.z + b)) dirty.add(chunkOf(o.x + a, o.z + b)); } else { landDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); } }
function buildChunk(c) {
  const a = []; for (const o of S.objs) if (chunkOf(o.x, o.z) === c) { const D = KINDS[o.k]; a.push({ m: meshOf(vis(o)), x: o.x + D.s / 2, z: o.z + D.s / 2, r: RY(o) }); } const g = F.grid();
  for (const w of S.land[c] ? TUFTS : WILD) { const x = Math.floor(w.x), z = Math.floor(w.z); if ((w.c === undefined ? chunkOf(x, z) : w.c) === c && !g[z * N + x]) a.push({ m: meshOf({ k: w.k, q: { id: w.id }, key: w.k + w.id }), x: w.x, z: w.z, r: w.r, s: w.s }); } chunks[c] = upload(a, chunks[c]);
  const X = c % CN * CH, Z = (c / CN | 0) * CH, cells = []; for (let z = Z; z < Z + CH; z++) for (let x = X; x < X + CH; x++) if (!g[z * N + x]) cells.push(x, z); grass[c] = blades(cells, S.land[c] ? 26 : 16, !S.land[c], grass[c]);
}
/** Травинки: по одному треугольнику, цвет у корня — как у земли. */
function blades(cells, per, wild, old) {
  const n = cells.length / 2 * per, buf = new ArrayBuffer(n * 60), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf); let i = 0;
  for (let c = 0; c < cells.length; c += 2) for (let k = 0; k < per; k++) { const id = cells[c] * 977 + cells[c + 1] * 131 + k * 7919, x = cells[c] + hash(id, 91), z = cells[c + 1] + hash(id, 92), a = hash(id, 93) * TAU, h = (wild ? .13 : .075) + hash(id, 94) * (wild ? .17 : .085), w = .016 + hash(id, 95) * .012, y = wild === 2 ? landY(x, z) : 0, l = hash(id, 96), C = Math.cos(a), Q = Math.sin(a); if (wild === 2 && dirtAt(x, z) > .3) continue;
    for (const [e, t] of [[-w, 0], [w, 0], [h * .35, 1]]) { f[i * 5] = x + (t ? -Q * e : C * e); f[i * 5 + 1] = y + t * h; f[i * 5 + 2] = z + (t ? C * e : Q * e); const o = i * 20 + 12; b[o] = C * 20; b[o + 1] = 120; b[o + 2] = Q * 20; b[o + 3] = t * (wild ? 70 : 45); const s = (t ? 1.12 : .72) * (.85 + l * .3); u[o + 4] = Math.min(255, (wild ? 98 : 116) * s + l * 22 * t); u[o + 5] = Math.min(255, (wild ? 128 : 154) * s); u[o + 6] = 66 * s; i++; } }
  return send(buf.slice(0, i * 20), i, old);
}
function occupancy() { const d = new Uint8Array(32 * 32 * 4), g = F.grid(); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = ((z + 4) * 32 + x + 4) * 4, o = g[z * N + x] && F.at(x, z), D = o && KINDS[o.k]; d[i] = !o ? 0 : o.k === 'path' ? 0 : D.pen ? 70 : o.k === 'bed' || !TALL[o.k] && !D.tree ? 110 : 255; d[i + 1] = S.land[chunkOf(x, z)] ? 255 : 0; } gl.bindTexture(gl.TEXTURE_2D, OT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); }
function dynMesh(k, v, fr, n = 8) { const key = k + v + ':' + fr; let r = dyn.get(key); if (!r) dyn.set(key, r = upload([{ m: build(k, { v, f: fr / n }), x: 0, z: 0 }])); return r; }
/** Рамка вокруг того, с чем работает кнопка действия. */
function frameMesh(s) { let r = dyn.get('frame' + s); if (!r) { const m = new Mesh(), h = s / 2 - .03; for (const q of [-1, 1]) { m.box(0, 0, q * h, s, .035, .05, 0xffffff); m.box(q * h, 0, 0, .05, .035, s - .1, 0xffffff); } dyn.set('frame' + s, r = upload([{ m, x: 0, z: 0 }])); } return r; }
/** Фермер: шаг, бег, прыжок, дыхание, работа (farmer.act) и инструмент в руках. */
const HOLD = { seed: 'bag', water: 'can', fert: 'sack', build: 'hammer', move: 'hammer', grab: 'hammer' }, ACTT = { pick: 'basket', water: 'can', hit: 'hammer', use: '' };
const holding = () => farmer.act ? farmer.act.tool || ACTT[farmer.act.k] || '' : tool ? HOLD[tool.t] || '' : '', seedCol = () => { const c = tool && tool.c || cfg.seed; return { wheat: 0xe0bd55, corn: 0xffd447, carrot: 0xf08a3c, potato: 0xb5895a, tomato: 0xe8453c, sunfl: 0x3a3230, straw: 0xe0304a, cabb: 0x7cbd52, pump: 0xf0a040, grape: 0x7b3fa0 }[c]; };
function manMesh(a) {
  const A = a.act, t = holding(), air = a.air ? 1 : 0, go = a.move && !air, n = A ? 8 : 16, fr = go ? 1 + Math.floor(a.f * n) % n : 0, ph = A ? Math.min(7, Math.floor(A.t / A.d * 8)) : 0, br = !go && !A && !air && !reduced ? Math.floor(tNow * 5) % 10 : 0, c = t === 'bag' ? seedCol() : 0, key = `man:${t}${c}:${air}:${go ? (a.run ? 'r' : 'w') + fr : 's' + br}:${A ? A.k + ph : ''}`;
  let r = dyn.get(key); if (!r) { if (dyn.size > 500) { for (const [k, v] of dyn) if (k.startsWith('man:')) { gl.deleteBuffer(v.b); dyn.delete(k); } } dyn.set(key, r = upload([{ m: build('man', { f: go ? (fr - 1) / n || .001 : 0, run: a.run, tool: t, c, air, act: A && A.k, a: A ? (ph + .5) / 8 : 0, br: Math.sin(br / 10 * TAU) }), x: 0, z: 0 }])); } return r;
}
const agentMesh = a => { if (a.k === 'man') return manMesh(a); const n = a.k === 'dog' ? 16 : 10; return dynMesh(a.k, a.v, a.move ? Math.floor(a.f * n) % n : 0, n); };

/* ── Солнце и тени: карта теней идёт за взглядом и перерисовывается, только когда что-то сдвинулось ── */
let sunD = LIGHT, sunK = 1; const shAt = { x: 1e9, z: 0, r: 0, d: [0, 0, 0] };
function sunMove() {
  if (neon) { const l = Math.hypot(.45, 1, .35); sunD = [-.45 / l, 1 / l, .35 / l]; sunK = 1; return; } if (!cfg.night) { sunD = LIGHT; sunK = 1; return; } const h = (S.clock / MIN) % 24, k = (h - 4.6) / 15.6, day = k > 0 && k < 1, a = k * Math.PI, v = day ? [Math.cos(a) * .95, .3 + Math.sin(a) * .85, .5] : [-.45, 1, .35], l = Math.hypot(...v); sunD = v.map(q => q / l); sunK = day ? smooth(4.6, 5.8, h) * (1 - smooth(19, 20.2, h)) : h > 12 ? smooth(20.3, 21.4, h) : 1 - smooth(3.6, 4.5, h);
}
function aimShadow() {
  const w = cam.walk, r = w ? 13 : cam.mode === 'iso' ? 21 : Math.max(12, Math.min(26, 9 + cam.dist * .6)), g = r / 8, x = Math.round((w ? farmer.x - Math.sin(cam.yaw) * 5 : cam.x) / g) * g, z = Math.round((w ? farmer.z - Math.cos(cam.yaw) * 5 : cam.z) / g) * g, D = sunD, s = shAt; if (x === s.x && z === s.z && Math.abs(r - s.r) < 1.5 && D[0] * s.d[0] + D[1] * s.d[1] + D[2] * s.d[2] > .99985) return; Object.assign(s, { x, z, r, d: D }); shadowDirty = true;
  const f = D.map(v => -v), r0 = [f[2] * -1, 0, f[0]], l = Math.hypot(...r0), R = r0.map(v => -v / l), u = [R[1] * f[2] - R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1] - R[1] * f[0]], V = new Float32Array(16), O = new Float32Array(16); lookAt(V, [x + D[0] * 45, D[1] * 45, z + D[2] * 45], R, u, f); O[0] = O[5] = 1 / r; O[10] = -2 / 100; O[14] = -1; O[15] = 1; mul(LVP, O, V);
}
/* ── Частицы: положение считается от времени, хранить нечего; вспышки (сбор, шаги) — в sparks ── */
const DOT = new Float32Array(900 * 9), sparks = []; let dotN = 0;
function dot3(x, y, z, s, r, g, b, a, add) { if (dotN >= 900) return; const i = dotN++ * 9; DOT[i] = x; DOT[i + 1] = y; DOT[i + 2] = z; DOT[i + 3] = r * a; DOT[i + 4] = g * a; DOT[i + 5] = b * a; DOT[i + 6] = add ? 0 : a; DOT[i + 7] = s; }
function spark(x, y, z, n, c, v = 1.4) { if (cam.mode === '2d' || reduced) return; for (let i = 0; i < n && sparks.length < 160; i++) { const a = Math.random() * TAU, q = v * (.3 + Math.random() * .7); sparks.push({ x, y, z, u: Math.cos(a) * q, v: 1 + Math.random() * v, w: Math.sin(a) * q, t: 0, l: .5 + Math.random() * .5, c }); } }
function particles(L, dt) {
  dotN = 0; const lit = .35 + .65 * Math.min(1, L.sun[0] + .25), smoke = (x, y, z, id, n, s = 1) => { for (let i = 0; i < n; i++) { const k = (tNow * .16 + i / n + id * .37) % 1, w = .55 + k * .6; dot3(x + k * k * 1.3 + Math.sin(tNow * .7 + i * 2 + id) * .1 * k, y + k * 2.1, z + k * .35, (.16 + k * .75) * s, w * lit, w * lit, (w + .02) * lit, .3 * (1 - k) * Math.min(1, k * 8)); } }, act = o => o.q && o.q.some(q => q.e > S.clock);
  for (const o of S.objs) {
    const sm = (x, y, z, ...a) => { const [X, Z] = spotOf(o, x, z); smoke(X, y, Z, ...a); }; if (o.k === 'house') sm(2.25, S.house > 2 ? 3.1 : 2.6, 1, 1, 7, .8); else if (o.k === 'bakery' && act(o)) sm(1.45, 1.95, .65, o.id, 7); else if (o.k === 'kitchen' && act(o)) { sm(.45, 1.75, .55, o.id, 6); sm(1.62, .3, 1.7, o.id + 3, 4, .5); } else if (KINDS[o.k].fac && o.k !== 'mill' && act(o)) sm(1, 1.7, .7, o.id, 4, .7);
    else if (o.k === 'sprink') for (let i = 0; i < 42; i++) { const k = (tNow * .9 + i / 42 * 5) % 1, a = Math.floor(tNow * .9 + i / 42 * 5) * 1.3 + i * TAU / 42 + tNow * .8, r = .15 + k * 1.75; dot3(o.x + .5 + Math.cos(a) * r, .56 + k * 1.5 - k * k * 2.05, o.z + .5 + Math.sin(a) * r, .045, .8 * lit, .93 * lit, lit, .7); }
    else if (o.k === 'fount') for (let i = 0; i < 46; i++) { const k = (tNow * 1.1 + hash(i, 5)) % 1, a = i * 2.4, r = k * (.35 + .4 * hash(i, 6)); dot3(o.x + 1 + Math.cos(a) * r, 1.3 + k * 1.5 - k * k * 2.6, o.z + 1 + Math.sin(a) * r, .06, .8 * lit, .94 * lit, lit, .65); }
    else if (o.k === 'hive' && night < .5) for (let i = 0; i < 6; i++) { const a = tNow * (1.3 + i * .31) + i * 2 + o.id, r = .35 + .3 * Math.sin(tNow * .6 + i); dot3(o.x + .5 + Math.cos(a) * r, .55 + Math.sin(a * 1.7) * .25, o.z + .5 + Math.sin(a) * r, .04, 1 * lit, .72 * lit, .1, 1); }
    if (o.k === 'lamp' && night > .05) dot3(o.x + .5, 1.34, o.z + .5, 1.5, 1, .74, .36, .55 * night, 1);
  }
  const fx = cam.walk ? farmer.x : cam.x, fz = cam.walk ? farmer.z : cam.z, wrap = (v, c, r) => ((v - c + r) % (2 * r) + 2 * r) % (2 * r) + c - r;
  if (!reduced && !gloom) { if (night > .4) for (let i = 0; i < 70; i++) { const x = wrap(hash(i, 1) * 40 + Math.sin(tNow * .3 + i) * 1.2, fx, 12), z = wrap(hash(i, 2) * 40 + Math.cos(tNow * .23 + i * 2) * 1.2, fz, 12), b = Math.max(0, Math.sin(tNow * 1.3 + i * 1.7)); dot3(x, .35 + hash(i, 3) * .9 + Math.sin(tNow * .8 + i) * .2, z, .1, .75, 1, .3, b * (night - .4) * 1.6, 1); } else if (night < .1) for (let i = 0; i < 60; i++) { const x = wrap(hash(i, 1) * 40 + tNow * .25, fx, 9), z = wrap(hash(i, 2) * 40 + tNow * .1, fz, 9); dot3(x, .4 + hash(i, 3) * 2 + Math.sin(tNow * .5 + i) * .25, z, .035, 1, .97, .8, .5 * lit); } }
  if (wx === 'rain' && !reduced) for (let i = 0; i < 120; i++) { const c = tNow * 1.6 + hash(i, 4), k = c % 1, q = c | 0; dot3(wrap(hash(i, q) * 40, fx, 9), .03 + k * .1, wrap(hash(i, q + 99) * 40, fz, 9), .05 + k * .1, .8 * lit, .88 * lit, lit, .5 * (1 - k)); }
  for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.t += dt; if (s.t > s.l) { sparks.splice(i, 1); continue; } s.v -= 6 * dt; s.x += s.u * dt; s.y = Math.max(.03, s.y + s.v * dt); s.z += s.w * dt; const c = s.c; dot3(s.x, s.y, s.z, .07, (c >> 16) / 255 * lit, (c >> 8 & 255) / 255 * lit, (c & 255) / 255 * lit, 1 - s.t / s.l); }
  { const A = farmer.act; if (A && A.x !== undefined && !reduced && (A.k === 'water' || A.k === 'sow')) { const w = A.k === 'water', fst = cam.walk && walkFirst(), c = Math.cos(farmer.ry), s = -Math.sin(farmer.ry), hx = farmer.x + c * .5 - s * .16, hz = farmer.z + s * .5 + c * .16, hy = (farmer.y || 0) + (fst ? .7 : .62), C = w ? [.62, .85, 1] : [.85, .68, .35]; for (let i = 0; i < 22; i++) { const k = (tNow * 2.6 + i / 22) % 1, j = hash(i, 9) - .5, l = hash(i, 10) - .5; dot3(hx + (A.x - hx) * k + j * .5 * k, hy * (1 - k * k) + .12 * k, hz + (A.z - hz) * k + l * .5 * k, w ? .05 : .035, C[0] * lit, C[1] * lit, C[2] * lit, .85); } } }
  if (!dotN) return; gl.useProgram(PP.p); gl.uniformMatrix4fv(PP.u.uVP, false, VP); gl.uniform1f(PP.u.uPx, PROJ[5] * cvG.height * .5); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.bindBuffer(gl.ARRAY_BUFFER, dots.b); gl.bufferData(gl.ARRAY_BUFFER, DOT.subarray(0, dotN * 9), gl.DYNAMIC_DRAW); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 36, 28); gl.drawArrays(gl.POINTS, 0, dotN); gl.disable(gl.BLEND); gl.depthMask(true);
}
/** Бабочки у цветов и стая птиц. */
function flyers(p) {
  if (reduced || night > .35 || gloom > .4) return; const fl = S.objs.filter(o => o.k === 'flowers' || o.k === 'bush' || o.k === 'hive').slice(0, 6), n = fl.length + 3; for (let i = 0; i < n; i++) { const o = fl[i], x = o ? o.x + .5 : 8 + i * 3, z = o ? o.z + .5 : 9 + i * 2, a = tNow * (.5 + i * .07) + i * 2; draw(dynMesh('fly', i & 3, Math.floor(tNow * 26 + i) & 7), p, matY(x + Math.cos(a) * .7 + Math.sin(a * 2.3) * .2, .55 + Math.sin(a * 3.1) * .18, z + Math.sin(a) * .7, -a - Math.PI / 2, .8)); }
  for (let i = 0; i < 7; i++) { const a = -tNow * .1 - i * .06, r = 24 + (i & 1) * 1.6 + i * .3; draw(dynMesh('bird', 0, Math.floor(tNow * 9 + i * 1.7) & 7), p, matY(12 + Math.cos(a) * r, 13 + Math.sin(tNow * .3 + i) * .6, 12 + Math.sin(a) * r, -a + Math.PI / 2)); }
}
let lastGL = 0;
function renderGL() {
  if (!gl || gl.isContextLost()) return; const w = Math.round(W * DPR), h = Math.round(H * DPR); if (cvG.width !== w || cvG.height !== h) { cvG.width = w; cvG.height = h; } STAT.tris = 0; const dt = Math.min(.1, Math.max(0, tNow - lastGL)); lastGL = tNow; P = mainProg();
  if (landDirty) { landDirty = false; occDirty = true; } for (let i = 0; i < 16; i++) if (!chunks[i]) dirty.add(i); if (dirty.size) { for (const c of dirty) buildChunk(c); dirty.clear(); shadowDirty = occDirty = true; } if (occDirty) { occDirty = false; occupancy(); }
  const wantGrass = cfg.grass && !cfg.low && !noGrass; if (wantGrass && !grassOut) { const a = []; for (let z = -9; z < 33; z++) for (let x = -9; x < 26; x++) if (!inMap(x, z)) a.push(x, z); grassOut = blades(a, 12, 2); }
  sunMove(); const sh = sm.ok && cfg.shadow, d3 = cam.mode === '3d', walk = d3 && cam.walk, L = lights(), hideMan = walk && (walkFirst() || wk.D < .8); L.sun = L.sun.map(v => v * sunK);
  if (sh) { aimShadow(); const pass = (m, f) => { gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, m.s, m.s); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(PD.p); gl.uniformMatrix4fv(PD.u.uL, false, LVP); f(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
    if (shadowDirty) { shadowDirty = false; pass(sm, () => { for (const c of chunks) draw(c, PD); draw(outer, PD); }); } if (!cfg.low && sd.ok) pass(sd, () => { movers(PD); }); }
  gl.viewport(0, 0, w, h); const bg = d3 ? L.hor : [.36 * (L.amb[0] + L.sun[0] * .7), .56 * (L.amb[1] + L.sun[1] * .7), .22 * (L.amb[2] + L.sun[2] * .7)]; gl.clearColor(...bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(P.p); const u = P.u; [sm.t, sd.t, NT, OT].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uSh, 0); gl.uniform1i(u.uDs, 1); gl.uniform1i(u.uNo, 2); gl.uniform1i(u.uOc, 3);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uL, false, LVP); gl.uniform1f(u.uT, tNow); gl.uniform3fv(u.uD, sunD); gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uAmb, L.amb); gl.uniform3fv(u.uFog, L.hor); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uEye, eye); gl.uniform3f(u.uTint, 1, 1, 1); gl.uniform1f(u.uSm, 1 / sm.s); gl.uniform1f(u.uNe, neon ? 1 : 0); gl.uniform1f(u.uDy, sh && !cfg.low && sd.ok ? 1 : 0); gl.uniform3f(u.uF, farmer.x, farmer.z, .5);
  const lm = night > .04 ? S.objs.filter(o => o.k === 'lamp' || o.k === 'house' || o.k === 'stall').map(o => { const s = KINDS[o.k].s / 2, l = o.k === 'lamp'; const [x, z] = spotOf(o, s, s + (l ? 0 : s * 1.05)); return [x, l ? 1.25 : 1, z, (l ? 1.5 : .8) * night]; }).sort((a, b) => Math.hypot(a[0] - cam.x, a[2] - cam.z) - Math.hypot(b[0] - cam.x, b[2] - cam.z)).slice(0, 6) : []; gl.uniform1f(u.uLn, lm.length ? 1 : 0); gl.uniform1f(u.uNr, walk ? hideMan ? .35 : Math.min(1.9, wk.D * .62) : 0); while (lm.length < 6) lm.push([0, -99, 0, 0]); gl.uniform4fv(u.uLm, new Float32Array(lm.flat()));
  const fog = d3 ? walk ? 16 : cam.dist + 22 : 0, kind = k => gl.uniform1f(u.uKind, k), set = (s, tint = 0) => gl.uniform4f(u.uP, s ? 1 : 0, Math.max(night, gloom * .3), tint, fog);
  const seen = [...chunks.keys()].map(i => { const x = i % CN * CH + 3 - eye[0], z = (i / CN | 0) * CH + 3 - eye[2], y = 1 - eye[1], d = x * camF[0] + y * camF[1] + z * camF[2], t = Math.tan(fov / 2), R = 5.2; return !d3 || (d > -R && Math.abs(x * camR[0] + z * camR[2]) < d * t * W / H + R * Math.hypot(1, t * W / H) && Math.abs(x * camU[0] + y * camU[1] + z * camU[2]) < d * t + R * Math.hypot(1, t)); });
  set(sh); kind(0); chunks.forEach((c, i) => { if (seen[i]) draw(c, P); }); movers(P, hideMan); draw(outer, P); if (wantGrass) { grass.forEach((c, i) => { if (seen[i]) draw(c, P); }); draw(grassOut, P); } kind(1); draw(ground, P); kind(2); draw(river, P); kind(0); if (d3) { set(false); draw(far, P); } flyers(P);
  if (ghost) { const D = KINDS[ghost.k], ok = ghost.ok; gl.uniform3fv(u.uTint, ok ? [.4, 1, .55] : [1, .3, .3]); set(false, ok ? .3 : .55); const v = vis(Object.assign({ id: 1, l: 1, q: [], n: 0, e: 0, f: 0 }, ghost.o || {}, { k: ghost.k, x: ghost.x, z: ghost.z })); let r = dyn.get('g' + v.key); if (!r) dyn.set('g' + v.key, r = upload([{ m: meshOf(v), x: 0, z: 0 }])); draw(r, P, matY(ghost.x + D.s / 2, .06, ghost.z + D.s / 2, RY(ghost))); draw(frameMesh(D.s), P, matY(ghost.x + D.s / 2, .1, ghost.z + D.s / 2, 0)); }
  const tg = walk && walkTarget(); if (tg && tg.s) { gl.uniform3f(u.uTint, 1, .86, .25); set(false, .75 + Math.sin(tNow * 5) * .2); draw(frameMesh(tg.s), P, matY(tg.x + tg.s / 2, .1, tg.z + tg.s / 2, 0)); }
  if (d3) { gl.useProgram(PS.p); const q = PS.u, t = Math.tan(fov / 2), as = W / H; gl.uniform1i(q.uNo, 2); gl.uniform3fv(q.uR, camR.map(v => v * t * as)); gl.uniform3fv(q.uU, camU.map(v => v * t)); gl.uniform3fv(q.uF, camF); gl.uniform3fv(q.uD, sunD); gl.uniform3fv(q.uSun, L.sun); gl.uniform3fv(q.a, L.sky); gl.uniform3fv(q.b, L.hor); gl.uniform4f(q.uQ, night, gloom, tNow, 0); gl.depthMask(false); draw(quad, PS); gl.depthMask(true); }
  // пятна: тень-подушка под животными, свет фонарей и окон ночью
  gl.useProgram(P.p); gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform4f(u.uP, 0, 0, 0, 0); gl.uniform1f(u.uLn, 0); gl.uniform3f(u.uSun, 0, 0, 0); const spot = (x, z, r, c, y = 0) => { gl.uniform3f(u.uAmb, ...c); draw(disc, P, matY(x, y - .05 * r, z, 0, r)); }, k0 = sh && !cfg.low ? .1 : .24;
  gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); for (const a of agents) if (!(hideMan && a === farmer)) spot(a.x, a.z, a.R || .3, [k0, k0, k0 * .85], (a.y || 0) - (a.h || 0)); gl.blendEquation(gl.FUNC_ADD); if (night > .05) for (const o of S.objs) { const s = KINDS[o.k].s / 2, k = night * .34; if (o.k === 'lamp') spot(o.x + .5, o.z + .5, 2.6, [k, k * .75, k * .4]); else if (o.k === 'house' || KINDS[o.k].fac) spot(...spotOf(o, s, s * 1.9), 1.5, [k * .7, k * .5, k * .25]); }
  gl.disable(gl.BLEND); gl.depthMask(true); particles(L, dt); if (hideMan) viewHand(L);
}
/** Рука с инструментом глазами фермера: рисуется последней, поверх мира. */
function viewHand(L) {
  const A = farmer.act, a = A ? Math.min(1, A.t / A.d) : 0, q = Math.sin(Math.PI * a), t = holding(), ph = A ? Math.min(7, Math.floor(a * 8)) : 0, c = t === 'bag' ? seedCol() : 0, key = `hand:${t}${c}:${A ? A.k + ph : ''}`; let r = dyn.get(key); if (!r) dyn.set(key, r = upload([{ m: build('hand', { tool: t, c, act: A && A.k, a: A ? (ph + .5) / 8 : 0 }), x: 0, z: 0 }]));
  const w = farmer.move && !reduced ? farmer.f * TAU : 0, k = A && A.k, f = .46 + (k === 'use' || k === 'pick' ? .14 * q : k === 'sow' ? .1 * q : 0), hv = .46 * Math.tan(fov / 2), u = -hv * (W < H ? .42 : .66) + Math.abs(Math.sin(w)) * .012 - (k === 'pick' ? .12 * q : 0) + (k === 'hit' ? .16 * Math.cos(a * TAU * 2) : 0), s = Math.min(.21, hv * W / H * .66) + Math.sin(w) * .012 + (k === 'sow' ? -.1 * Math.sin(a * TAU * 1.5) : 0);
  MM.set([...camF.map(v => v * .68), 0, ...camU.map(v => v * .68), 0, ...camR.map(v => v * .68), 0, eye[0] + camF[0] * f + camU[0] * u + camR[0] * s, eye[1] + camF[1] * f + camU[1] * u + camR[1] * s, eye[2] + camF[2] * f + camU[2] * u + camR[2] * s, 1]);
  gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(P.p); const n = P.u; gl.uniform3fv(n.uSun, L.sun); gl.uniform3fv(n.uAmb, L.amb); gl.uniform4f(n.uP, 0, 0, 0, 0); gl.uniform1f(n.uNr, 0); gl.uniform1f(n.uDy, 0); gl.uniform1f(n.uKind, 0); draw(r, P, MM);
}
/** Всё, что движется: животные, люди, крылья мельниц. */
function movers(p, hide) { for (const a of agents) if (!(hide && a === farmer)) draw(agentMesh(a), p, matY(a.x, a.y || 0, a.z, a.ry, a.s || 1)); for (const o of S.objs) if (o.k === 'mill') { const [x, z] = spotOf(o, 1, 1.58), a = tNow * (o.q.some(q => q.e > S.clock) ? 1.5 : .3), r = RY(o), C = Math.cos(a), Q = Math.sin(a), c = Math.cos(r), s = Math.sin(r); MM.set([C * c, Q, -C * s, 0, -Q * c, C, Q * s, 0, s, 0, c, 0, x, 1.32, z, 1]); draw(dynMesh('blades', 0, 0), p, MM); } }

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
    const k = T * (e.sc || 1), rr = e.o ? e.o.r || 0 : e.gh ? ghost.r || 0 : 0, s = sprite(e.v.key + (rr ? '@' + rr : ''), () => meshOf(e.v), rr * Math.PI / 2, e.v.k === 'tuft' ? 0 : e.v.k === 'bed' ? 1 : 2), tall = e.o ? TALL[e.o.k] || KINDS[e.o.k].tree : e.v.k === 'forest', D = e.o && KINDS[e.o.k]; if (!s) continue; if (tall) shadow(X + .1 * T, Y + (D ? D.s * .22 : .05) * T, (D && ['lamp', 'board', 'scare', 'hive', 'fir'].includes(D && e.o.k) ? .3 : D ? D.s * .52 : .42) * T, (D && D.s > 1 ? D.s * .3 : .18) * T); if (e.gh) g.globalAlpha = .75;
    if (e.gh) { g.fillStyle = ghost.ok ? 'rgba(80,255,130,.45)' : 'rgba(255,60,60,.5)'; const q = KINDS[ghost.k].s * T; g.fillRect(X - q / 2, Y - q / 2, q, q); }
    const sw = e.tree || D && D.tree ? Math.sin(tNow * 1.4 + e.x) * .012 : 0; if (sw) { g.save(); g.transform(1, 0, sw, 1, -sw * Y, 0); } g.drawImage(s.c, X + s.x * k, Y + s.y * k, s.w * k, s.h * k); if (sw) g.restore(); g.globalAlpha = 1;
    if (e.o && e.o.k === 'mill' && !(e.o.r === 2)) { const b = sprite('blades', () => build('blades')); if (!b) continue; g.save(); g.translate(X + (rr === 1 ? .58 : rr === 3 ? -.58 : 0) * T, Y + ((rr ? 0 : .58) - 1.32 * .8) * T); g.scale(rr ? .22 : 1, .85); g.rotate(-tNow * (e.o.q.some(q => q.e > S.clock) ? 1.5 : .3)); g.drawImage(b.c, b.x * T, b.y * T, b.w * T, b.h * T); g.restore(); }
  }
  const dk = night * .5 + gloom * .14; if (dk > .02) { g.fillStyle = `rgba(14,20,64,${dk})`; g.fillRect(0, 0, W, H); } if (dusk > .05) { g.fillStyle = `rgba(255,120,40,${dusk * .13})`; g.fillRect(0, 0, W, H); }
  if (night > .05) { g.globalCompositeOperation = 'lighter'; for (const o of S.objs) if (o.k === 'lamp' || o.k === 'house' || KINDS[o.k].fac) { const s = KINDS[o.k].s / 2, l = o.k === 'lamp', X = ox + (o.x + s) * T, Y = oy + (o.z + s) * T - (l ? .9 : .1) * T, R = (l ? 2.3 : 1.6) * T; if (X < -R || X > W + R || Y < -R || Y > H + R) continue; const q = g.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, `rgba(255,200,110,${night * (l ? .6 : .38)})`); q.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = q; g.fillRect(X - R, Y - R, R * 2, R * 2); } g.globalCompositeOperation = 'source-over'; }
}
