'use strict';
/* ═══ РИСОВАНИЕ: камера, свет и кадр. 3D и 2.5D — WebGL (gl.js), 2D — холст с «запечёнными» картинками тех же моделей ═══ */
const cam = { mode: '3d', x: 12, y: .4, z: 12, yaw: .5, pitch: .78, dist: 21, quarter: 0, zoom: 1, walk: false };      // walk — прогулка (walk.js)
const cvG = $('gl'), cv2 = $('c2'), cvO = $('over'), c2 = cv2.getContext('2d'), co = cvO.getContext('2d');
let W = 1, H = 1, DPR = 1, padB = 0, padR = 0, gl = null, tNow = 0;
const VIEW = new Float32Array(16), PROJ = new Float32Array(16), VP = new Float32Array(16), LVP = new Float32Array(16);
let camR = [1, 0, 0], camU = [0, 1, 0], camF = [0, 0, -1], eye = [0, 0, 0], ortho = 10;
const mul = (o, a, b) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const FOV = .72; let fov = FOV;
const T2 = () => Math.max(20, Math.min(W, H * .9) / 11.5) * cam.zoom;       // размер клетки в 2D, px
function lookAt(o, e, r, u, f) { o.set([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), f[0] * e[0] + f[1] * e[1] + f[2] * e[2], 1]); }
function basis(yaw, pitch) { const cp = Math.cos(pitch), sp = Math.sin(pitch), s = Math.sin(yaw), c = Math.cos(yaw); return { f: [-s * cp, -sp, -c * cp], r: [c, 0, -s], u: [-s * sp, cp, -c * sp] }; }
function setCamera() {
  if (cam.mode === '2d') return; const iso = cam.mode === 'iso', b = iso ? basis(Math.PI / 4 + cam.quarter * Math.PI / 2, .6) : basis(cam.yaw, cam.pitch); camF = b.f; camR = b.r; camU = b.u;
  if (!iso && cam.walk) { walkCamera(); return; } fov = FOV; const D = iso ? 70 : cam.dist, as = W / H; eye = [cam.x - camF[0] * D, cam.y - camF[1] * D, cam.z - camF[2] * D]; lookAt(VIEW, eye, camR, camU, camF); PROJ.fill(0);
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
/** Точка земли под пальцем. На ферме земля ровная — считаем сразу; за ней идём по лучу до холма и уточняем место делением пополам. */
function groundAt(px, py) {
  const r = ray(px, py), at = t => [r.o[0] + r.d[0] * t, r.o[2] + r.d[2] * t]; if (r.d[1] > -.02) return null; const T = -r.o[1] / r.d[1], g = at(T); if (cam.mode === '2d') return g; const H = t => r.o[1] + r.d[1] * t - landY(...at(t));
  const top = Math.max(0, (r.o[1] - 9) / -r.d[1]), far = Math.min((r.o[1] + 1.5) / -r.d[1], 160 / Math.hypot(...r.d)), n = 40; let a = top, b = -1; if (H(a) > 0) for (let i = 1; i <= n; i++) { const t = top + (far - top) * i / n; if (H(t) <= 0) { b = t; break; } a = t; } if (b < 0) return g;
  for (let i = 0; i < 12; i++) { const t = (a + b) / 2; H(t) > 0 ? a = t : b = t; } const q = at(b); return g[0] > -1 && g[1] > -1 && g[0] < N + 1 && g[1] < N + 1 && Math.hypot(q[0] - g[0], q[1] - g[1]) < 1 ? g : q;
}
const TALL = { tower: 2.7, stake: .8, kennel: .8, camp: 1.3, house: 1.9, barn: 1.7, stall: 1.5, board: 1.3, mill: 2, bakery: 1.15, dairy: 1.45, press: 1.35, kitchen: 1.2, loom: 1.25, yurt: 1.8, hive: .75, lamp: 1.4, fir: 1.8, well: 1.2, scare: 1.2, fount: .6, swing: 1.5, sign: 1.25, arch: 1.5, garl: 1.3, gazebo: 1.7, tub: .7, wagon: .8,
  kazan: .5, mama: 1.1, balbal: 1, tunduk: 1.1, saba: 1.1, tuur: 1.05, tug: 1.9, camel_d: 1, yurt_b: 1.25, yurt_k: 2.2 };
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
function groundCol(x, z) {
  const d = Math.abs(x - RIVER(z)); if (d < 2.3) return mix(0xe4d3a0, 0xcdb87f, noise(x * 2, z * 2)); if (z > 25.2 && z < 26.9 && x < RIVER(z)) return mix(0xcdb083, 0xbd9d6d, noise(x * 1.4, z * 1.4)); if (fieldAt(x, z) > .3) return mix(0xe0b84e, 0xc99a38, noise(x * 1.5, z * .4));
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
  else if (o.k === 'fence') { q.nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((n, [a, b], i) => { const p = F.at(o.x + a, o.z + b); return n + (p && p.k === 'fence' ? 1 << i : 0); }, 0); key += ':' + q.nb; } else if (o.k === 'stake') { q.nb = [[1, 0], [0, 1]].reduce((n, [a, b], i) => n + ([1, -1].some(s => { const p = F.at(o.x + a * s, o.z + b * s); return p && (p.k === 'stake' || p.k === 'tower'); }) ? 1 << i : 0), 0); key += ':' + q.nb; }
  else if (o.k === 'shyrdak') { q.id = o.id % 3; key += ':' + q.id; } else if (o.k === 'path') { q.x = o.x & 3; q.z = o.z & 3; key += `:${q.x}${q.z}`; } else if (o.k === 'flowers') { q.id = o.id % 4 + 3; key += ':' + q.id; }
  return { k: o.k, q, key };
};
const meshes = new Map(); const meshOf = v => { let m = meshes.get(v.key); if (!m) { if (meshes.size > 700) meshes.clear(); meshes.set(v.key, m = build(v.k, v.q)); } return m; };

// ── свет по времени суток: ночь 0…1, закат 0…1
let sea = 0, night = 0, dusk = 0, wx = 'sun', gloom = 0, wet = 0, mist = 0;      // wet — земля мокрая от дождя, mist — утренняя дымка
function daylight(dt) {
  const h = (S.clock / MIN) % 24, s = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }; const n = cfg.night ? Math.max(1 - s(4.5, 7, h), s(19, 21.5, h)) : 0, d = cfg.night ? Math.max(0, 1 - Math.abs(h - 6) / 1.6, 1 - Math.abs(h - 19.2) / 1.6) : 0, k = Math.min(1, dt * 2);
  night = neon ? .9 : n; dusk = neon ? 0 : Math.min(1, d); wx = F.weather(); sea += (neon ? -sea : [0, 0, -1, 1][F.season()] - sea) * (sea === 0 && tNow < 5 ? 1 : k * .3); gloom += ((wx === 'rain' ? 1 : wx === 'cloud' ? .5 : 0) - gloom) * k; wet += ((wx === 'rain' ? 1 : 0) - wet) * Math.min(1, dt * (wx === 'rain' ? .3 : .025)); mist = cfg.night && !neon ? smooth(4.4, 5.6, h) * (1 - smooth(6.4, 8, h)) * (cam.walk ? .8 : .3) : 0;
}
// вид графики: original — дневная природа, neon — тот же мир ночью: лиловое небо, светящиеся сетка и кромки
let neon = window.KuTheme ? KuTheme.art() === 'neon' : false; addEventListener('ku-art', () => { neon = KuTheme.art() === 'neon'; shadowDirty = true; shAt.x = 1e9; });
const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** Свет часа: солнце, рассеянный от неба, зенит и горизонт. Солнце тёплое и к земле золотеет, тени и ночь — холодные; рассвет розовый, закат медный. */
function lights() {
  if (neon) return { sun: [.34, .32, .78], amb: [.4, .34, .68], sky: [.035, .03, .15], hor: [.4, .1, .46] };
  let sun = [1, .87, .63], amb = [.41, .46, .555], sky = [.25, .53, .88], hor = [.72, .85, .94]; const am = (S.clock / MIN) % 24 < 12, to = (k, a, b, c, d) => { sun = lerp3(sun, a, k); amb = lerp3(amb, b, k); sky = lerp3(sky, c, k); hor = lerp3(hor, d, k); };
  to((1 - smooth(.42, .78, sunD[1])) * .75 * (cfg.night ? 1 : 0), [1.06, .8, .5], [.385, .43, .55], [.3, .55, .87], [.8, .84, .85]);
  to(Math.min(1, dusk * 1.15) * .92, ...(am ? [[1.12, .7, .5], [.43, .44, .58], [.46, .6, .86], [1, .81, .72]] : [[1.22, .62, .3], [.43, .4, .55], [.38, .46, .76], [1, .68, .45]]));
  to(gloom * .8, [.3, .33, .37], [.36, .41, .48], [.38, .45, .54], [.52, .59, .65]); to(night, [.33, .43, .68], [.25, .31, .53], [.035, .065, .2], [.15, .22, .42]); return { sun, amb, sky, hor };
}

/* ── Кадр ── */
let lastGL = 0, frameNo = 0; /* свет ночью: [высота, сила, сдвиг вперёд от середины в долях половины клетки, вправо] */
const NIGHTL = { tower: [2.4, 1.1], camp: [.3, 1.2, .3], lamp: [1.3, 1.5], garl: [1.1, .8], gazebo: [1.1, 1], house: [.8, .9, 1.05], stall: [1, .8, 1.05], bakery: [.45, .9, .75, .6], kitchen: [.4, 1, .75, .55], kazan: [.4, 1.2], yurt_k: [.6, 1, .95], yurt: [.7, .5, 1] }, VFIRE = { lamp: 1.3, camp: .4, forge: .7, kazan: .4 }, VLAMPS = PROPS.filter(o => VFIRE[o.k]);
/** Шесть ближайших огней ночью: фонари, окна, гирлянды. */
function lampsNow() {
  if (night <= .04) return []; const d = v => Math.hypot(v[0] - cam.x, v[2] - cam.z); const a = VLAMPS.map(o => [o.x, VFIRE[o.k] + (o.ly ?? (o.ly = o.y === undefined ? landY(o.x, o.z) : o.y)), o.z, 1.5 * night]);
  for (const o of S.objs) { const n = NIGHTL[o.k]; if (!n) continue; const s = KINDS[o.k].s / 2, [x, z] = spotOf(o, s + s * (n[3] || 0), s + s * (n[2] || 0)); a.push([x, n[0], z, n[1] * night]); } return a.sort((p, q) => d(p) - d(q)).slice(0, 6);
}
function renderGL() { LEAFQ.length = 0;
  if (!gl || gl.isContextLost()) return; const [w, h] = glSize(); if (cvG.width !== w || cvG.height !== h) { cvG.width = w; cvG.height = h; } STAT.tris = STAT.calls = 0; frameNo++; const dt = Math.min(.1, Math.max(0, tNow - lastGL)); lastGL = tNow;
  const lw = low(), Q = mainProgs(); P = Q.obj; rebuild(); sunMove(); life(dt); const t0 = performance.now(); outStep(2); if (performance.now() - t0 < 2) meadowStep();
  const wide = cam.mode === '3d' && !cam.walk && cam.dist > 34, sh = sm.ok && cfg.shadow, dy = sh && !lw && sd.ok && !wide, d3 = cam.mode === '3d', walk = d3 && cam.walk, L = lights(), hideMan = walk && (walkFirst() || wk.D < .8); L.sun = L.sun.map(v => v * sunK); const po = postOn() && postBufs(w, h), fb = po && !po.bad ? po.f : null, rain = wx === 'rain' && !reduced ? Math.min(1, gloom * 1.3) : 0;
  if (sh) {
    aimShadow(); const pass = (m, f) => { gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, m.s, m.s); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(PD.p); gl.uniformMatrix4fv(PD.u.uL, false, LVP); f(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, LT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    if (shadowDirty) { shadowDirty = false; pass(sm, () => { const L = []; for (const c of chunks) if (sees(SPL, c.hi.box)) L.push(wide && c.fr || c.lo || c.hi); for (const g of outGr) if (sees(SPL, g.box)) { if (wide && g.far || g.cells.some(c => !c.lo)) L.push(g.far); else for (const c of g.cells) if (sees(SPL, c.box)) L.push(c.lo); } for (const r of L) draw(r, PD);
      // листва в карте теней стоит лицом к солнцу
      const u = PL.u; gl.useProgram(PL.p); gl.uniformMatrix4fv(u.uVP, false, LVP); gl.uniform1f(u.uT, 0); gl.uniform3f(u.uCr, LVP[0] * shAt.r, LVP[4] * shAt.r, LVP[8] * shAt.r); gl.uniform3f(u.uCu, LVP[1] * shAt.r, LVP[5] * shAt.r, LVP[9] * shAt.r); for (const r of L) drawLeaf(r, PL); }); } if (dy) pass(sd, () => movers(PD, SPL, false, true));
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); const bg = d3 ? L.hor : [.36 * (L.amb[0] + L.sun[0] * .7), .56 * (L.amb[1] + L.sun[1] * .7), .22 * (L.amb[2] + L.sun[2] * .7)]; gl.clearColor(...bg, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  [sm.t, sd.t, NT, OT, LT].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0);
  const lm = lampsNow(), ln = lm.length ? 1 : 0; while (lm.length < 6) lm.push([0, -99, 0, 0]); const LM = new Float32Array(lm.flat()), fog = d3 ? walk ? 16 : Math.min(cam.dist + 20, 62) : 0, nr = walk ? hideMan ? .35 : Math.min(1.9, wk.D * .62) : 0, pl = planes(VP); let cur = null;
  /** Включить программу: общее для кадра ставится ей один раз. s — тени, tint — доля подкраски. */
  const use = (p, s = sh, tint = 0) => {
    const u = p.u; if (cur !== p) { gl.useProgram(p.p); cur = p; if (p.fr !== frameNo) { p.fr = frameNo; gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uL, false, LVP); gl.uniform1f(u.uT, reduced ? 0 : tNow); gl.uniform3fv(u.uD, sunD); gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uAmb, L.amb); gl.uniform3fv(u.uFog, L.hor); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uSm, 1 / sm.s); gl.uniform1f(u.uNe, neon ? 1 : 0); gl.uniform1f(u.uDy, dy ? 1 : 0); gl.uniform3f(u.uF, farmer.x, farmer.z, .5); gl.uniform1f(u.uLn, ln); gl.uniform4fv(u.uLm, LM); gl.uniform1f(u.uNr, nr); gl.uniform4f(u.uW, wet, mist, rain, sea); if (u.uFw) gl.uniform3f(u.uFw, .006, -.05, 0); } }
    gl.uniform4f(u.uP, s ? 1 : 0, Math.max(night, gloom * .3), tint, fog);
  };
  // предметы — от ближних к дальним: закрытое ими видеокарта уже не раскрашивает
  const reach = lw ? 6 : walk ? 7.5 : 17, fine = (c, d) => cam.mode === 'iso' ? cam.zoom > 1.5 : d < reach, list = []; for (const c of chunks) if (sees(pl, c.hi.box)) { const d = nearTo(c.hi.box); list.push([d, fine(c, d) || !c.lo ? c.hi : c.fr && d > 34 && !walk ? c.fr : c.lo]); } outDraw(pl, (m, d) => list.push([d, m])); list.sort((a, b) => a[0] - b[0]);
  if (nr) { use(Q.near); for (const [d, c] of list) if (d <= nr) draw(c, Q.near); movers(Q.near, pl, hideMan, false, 1); } use(P); for (const [d, c] of list) if (!(nr && d <= nr)) draw(c, P); movers(P, pl, hideMan, false, nr ? 2 : 0); flyers(P, pl);
  { use(Q.leaf); gl.uniform1f(Q.leaf.u.uNr, nr); gl.uniform3fv(Q.leaf.u.uCr, camR); gl.uniform3fv(Q.leaf.u.uCu, camU); const soft = !lw; if (soft) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (fb) gl.colorMask(true, true, true, false); for (const [, c] of list) drawLeaf(c, Q.leaf); for (const [r, M] of LEAFQ) drawLeaf(r, Q.leaf, M); if (d3) { gl.uniform4f(Q.leaf.u.uP, 0, Math.max(night, gloom * .3), 0, fog); drawLeaf(far, Q.leaf); } gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (fb) gl.colorMask(true, true, true, true); }
  const gk = cfg.grass && !cfg.low ? GRADE[GOV.lv].grass : 0; if (gk) { use(Q.grass); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (fb) gl.colorMask(true, true, true, false); const thin = d => d3 ? d < 9 ? 1 : d < 18 ? .62 : d < 30 ? .36 : .2 : .5; const all = [...grass]; for (const t of meadow.values()) { if (t.g) all.push(t.g); if (t.c) all.push(t.c); } for (const g of all) if (sees(pl, g.box)) { const d = nearTo(g.box); if (g.corn || d < 44) draw(g, Q.grass, null, Math.min(1, gk * thin(d) * (g.corn ? 1.5 : 1))); } gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (fb) gl.colorMask(true, true, true, true); }
  use(Q.ground); draw(ground, Q.ground); if (d3) { use(Q.far, false); draw(far, Q.far); }
  if (ghost) { const D = KINDS[ghost.k], ok = ghost.ok; use(P, false, ok ? .3 : .55); gl.uniform3fv(P.u.uTint, ok ? [.4, 1, .55] : [1, .3, .3]); const v = vis(Object.assign({ id: 1, l: 1, q: [], n: 0, e: 0, f: 0 }, ghost.o || {}, { k: ghost.k, x: ghost.x, z: ghost.z })); let r = dyn.get('g' + v.key); if (!r) dyn.set('g' + v.key, r = upMesh(build(v.k, v.q))); draw(r, P, matY(ghost.x + D.s / 2, .06, ghost.z + D.s / 2, RY(ghost))); if (r.l) { const M = Float32Array.from(MM); use(Q.leaf, false, ok ? .3 : .55); gl.uniform3fv(Q.leaf.u.uTint, ok ? [.4, 1, .55] : [1, .3, .3]); drawLeaf(r, Q.leaf, M); gl.uniform3f(Q.leaf.u.uTint, 1, 1, 1); use(P, false, ok ? .3 : .55); } draw(frameMesh(D.s), P, matY(ghost.x + D.s / 2, .1, ghost.z + D.s / 2, 0)); }
  const tg = walk && walkTarget(); if (tg && tg.s) { use(P, false, .75 + Math.sin(tNow * 5) * .2); gl.uniform3f(P.u.uTint, 1, .86, .25); draw(frameMesh(tg.s), P, matY(tg.x + tg.s / 2, .1, tg.z + tg.s / 2, 0)); }
  if (d3) { gl.useProgram(PS.p); cur = PS; const q = PS.u, t = Math.tan(fov / 2), as = W / H; gl.uniform1i(q.uNo, 2); gl.uniform3fv(q.uR, camR.map(v => v * t * as)); gl.uniform3fv(q.uU, camU.map(v => v * t)); gl.uniform3fv(q.uF, camF); gl.uniform3fv(q.uD, sunD); gl.uniform3fv(q.uSun, L.sun); gl.uniform3fv(q.a, L.sky); gl.uniform3fv(q.b, L.hor); gl.uniform4f(q.uZ, neon ? 0 : dusk, (S.clock / MIN) % 24 < 12 ? 1 : 0, 0, 0); gl.uniform4f(q.uQ, night, gloom, reduced ? 0 : tNow, wx === 'rain' || night > .3 || neon ? 0 : smooth(.08, .5, wet) * (1 - gloom)); gl.depthMask(false); draw(quad, PS); gl.depthMask(true); }
  // вода — поверх земли: у берега видно дно
  use(Q.river); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); if (fb) gl.colorMask(true, true, true, false); draw(river, Q.river); if (lake && sees(pl, lake.box)) { gl.uniform3f(Q.river.u.uFw, .009, -.007, 1); draw(lake, Q.river); gl.uniform3f(Q.river.u.uFw, .006, -.05, 0); } gl.disable(gl.BLEND);
  // пятна: тень-подушка под животными, свет фонарей и окон ночью
  use(P, false); const u = P.u; gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform4f(u.uP, 0, 0, 0, 0); gl.uniform1f(u.uLn, 0); gl.uniform1f(u.uNe, 0); gl.uniform4f(u.uW, 0, 0, 0, 0); gl.uniform3f(u.uSun, 0, 0, 0); const spot = (x, z, r, c, y = 0) => { if (!seesAt(pl, x, y, z, r)) return; gl.uniform3f(u.uAmb, ...c); draw(disc, P, matY(x, y - .05 * r, z, 0, r)); }, k0 = dy ? .1 : .24;
  gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); for (const a of agents) if (!(hideMan && a === farmer) && Math.hypot(a.x - eye[0], (a.y || 0) - eye[1], a.z - eye[2]) < 46) spot(a.x, a.z, a.R || .3, [k0, k0, k0 * .85], (a.y || 0) - (a.h || 0)); gl.blendEquation(gl.FUNC_ADD);
  if (night > .05) { const k = night * .34; for (const o of S.objs) { const s = KINDS[o.k].s / 2; if (o.k === 'lamp') spot(o.x + .5, o.z + .5, 2.6, [k, k * .75, k * .4]); else if (o.k === 'garl' || o.k === 'gazebo' || o.k === 'kazan') spot(o.x + s, o.z + s, 1.7, [k * .8, k * .6, k * .34]); else if (o.k === 'house' || o.k === 'yurt_k' || KINDS[o.k].fac) spot(...spotOf(o, s, s * 1.9), 1.5, [k * .7, k * .5, k * .25]); } for (const o of VLAMPS) spot(o.x, o.z, 2.6, [k, k * .75, k * .4], o.ly || 0); }
  gl.disable(gl.BLEND); gl.depthMask(true); particles(L, dt); gl.colorMask(true, true, true, true); if (hideMan) viewHand(L);
  if (fb) { const f = sunD[0] * camF[0] + sunD[1] * camF[1] + sunD[2] * camF[2], t = Math.tan(fov / 2), q = v => sunD[0] * v[0] + sunD[1] * v[1] + sunD[2] * v[2], x = f > .05 ? q(camR) / f / t / (W / H) : 9, y = f > .05 ? q(camU) / f / t : 9, k = d3 && !neon ? smooth(.1, .6, f) * smooth(2.1, 1, Math.abs(x)) * smooth(2.4, 1, Math.abs(y)) * (1 - gloom * .9) * sunK * (night > .5 ? .25 : .5 + dusk * .35 + mist * .4) : 0; postDraw([x * .5 + .5, y * .5 + .5, k], L.sun, [neon ? 1.1 : .62 + night * .5, neon ? .22 : .17 + night * .08]); }
}
/** Рука с инструментом глазами фермера: рисуется последней, поверх мира. */
function viewHand(L) {
  const A = farmer.act, a = A ? Math.min(1, A.t / A.d) : 0, q = Math.sin(Math.PI * a), t = holding(), ph = A ? Math.min(7, Math.floor(a * 8)) : 0, c = t === 'bag' ? seedCol() : 0, key = `hand:${t}${c}:${A ? A.k + ph : ''}`; let r = dyn.get(key); if (!r) dyn.set(key, r = upMesh(build('hand', { tool: t, c, act: A && A.k, a: A ? (ph + .5) / 8 : 0 })));
  const w = farmer.move && !reduced ? farmer.f * TAU : 0, k = A && A.k, f = .46 + (k === 'use' || k === 'pick' ? .14 * q : k === 'sow' ? .1 * q : 0), hv = .46 * Math.tan(fov / 2), u = -hv * (W < H ? .42 : .66) + Math.abs(Math.sin(w)) * .012 - (k === 'pick' ? .12 * q : 0) + (k === 'hit' ? .16 * Math.cos(a * TAU * 2) : 0), s = Math.min(.21, hv * W / H * .66) + Math.sin(w) * .012 + (k === 'sow' ? -.1 * Math.sin(a * TAU * 1.5) : 0);
  MM.set([...camF.map(v => v * .68), 0, ...camU.map(v => v * .68), 0, ...camR.map(v => v * .68), 0, eye[0] + camF[0] * f + camU[0] * u + camR[0] * s, eye[1] + camF[1] * f + camU[1] * u + camR[1] * s, eye[2] + camF[2] * f + camU[2] * u + camR[2] * s, 1]);
  gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(P.p); const n = P.u; gl.uniform3fv(n.uSun, L.sun); gl.uniform3fv(n.uAmb, L.amb); gl.uniform4f(n.uP, 0, 0, 0, 0); gl.uniform1f(n.uDy, 0); draw(r, P, MM);
}
/** Всё, что движется: животные, люди, крылья мельниц, жизнь вокруг. pl — плоскости кадра; part: 1 — только те, кто у самой камеры, 2 — остальные. */
const MILLS = PROPS.filter(o => o.k === 'mill');
function movers(p, pl, hide, shade, part = 0) {
  const snow = !shade && sea && p.u.uW; if (snow) gl.uniform4f(p.u.uW, wet, mist, 0, 0);   // снег ложится на землю и крыши, не на зверей
  const lw = low(), go = (x, y, z, R) => { if (!seesAt(pl, x, y + R * .6, z, R)) return -1; const d = Math.hypot(x - eye[0], y + .5 - eye[1], z - eye[2]); return part && (d < 3) !== (part === 1) ? -1 : d; };
  for (const a of agents) { if (hide && a === farmer) continue; const d = go(a.x, a.y || 0, a.z, .9); if (d < 0 || shade && d > (cam.walk ? 12 : 34)) continue; draw(agentMesh(a, shade || lw || d > (cam.walk ? 9 : 16) ? .5 : 1), p, matY(a.x, a.y || 0, a.z, a.ry, a.s || 1)); if (a.rider !== undefined) draw(riderMesh(a, shade || lw || d > 16 ? .5 : 1), p, matY(a.x, a.y || 0, a.z, a.ry, a.s || 1)); }
  for (const o of LIVE) { const d = go(o.x, o.y, o.z, o.R); if (d >= 0 && d < 60 && !(d < 8 && o.y > 3)) draw(o.r, p, matY(o.x, o.y, o.z, o.ry, o.s)); }
  const wing = (x, z, r, v) => { if (go(x, 1.3, z, 1) < 0) return; const a = tNow * v, C = Math.cos(a), Q = Math.sin(a), c = Math.cos(r), s = Math.sin(r); MM.set([C * c, Q, -C * s, 0, -Q * c, C, Q * s, 0, s, 0, c, 0, x, 1.32, z, 1]); draw(dynMesh('blades', 0, 0), p, MM); };
  for (const o of S.objs) if (o.k === 'mill') { const [x, z] = spotOf(o, 1, 1.58); wing(x, z, RY(o), o.q.some(q => q.e > S.clock) ? 1.5 : .3); } for (const o of MILLS) wing(o.x + Math.sin(o.r) * .58, o.z + Math.cos(o.r) * .58, o.r, reduced ? 0 : .7);
  if (snow) gl.uniform4f(p.u.uW, wet, mist, 0, sea);
}


/* ── Рисованный 2D ── */
const PX = 96, sprites = new Map(); let ground2 = null;
/** Модель → картинка: растеризация с буфером глубины, три тона света и тёмный контур. */
function bake(m, SS = 2, ry = 0, line = 2, side = 0) {     // side — вид сбоку (значки товаров)
  const p = PX * SS, C = Math.cos(ry), Q = Math.sin(ry); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const n = m.p.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = m.p[i * 3], y = m.p[i * 3 + 1], z = m.p[i * 3 + 2]; X[i] = (x * C + z * Q) * p; const zz = -x * Q + z * C; Y[i] = side ? zz * p * .42 - y * p * 1.1 : zz * p - y * p * .8; Z[i] = side ? zz + y * .4 : y; const lt = m.t[i] - 100; if (lt >= 0) { const c = lt >> 2, k = lt & 3, a = k === 1 || k === 2 ? 1 : -1, b = k > 1 ? 1 : -1; if (c < 4) { const s = m.w[i] * 6 * p, f = (hash(Math.round(m.p[i * 3] * 90), Math.round(m.p[i * 3 + 1] * 70)) - .5) * 1.5; X[i] += (a * Math.cos(f) - b * Math.sin(f)) * s; Y[i] -= (a * Math.sin(f) + b * Math.cos(f)) * s; Z[i] += m.n[i * 3 + 1] * .1 + (side ? zz * .2 : 0); } else if (c < 8) { const h = m.w[i] * 32 * p; X[i] += a * h * .5 * TREEW[c - 4]; Y[i] -= (b + 1) / 2 * h * .92; Z[i] += (b + 1) * .5; } } x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  x0 = Math.floor(x0) - 6; y0 = Math.floor(y0) - 6; const w = Math.ceil((x1 - x0 + 6) / SS) * SS, h = Math.ceil((y1 - y0 + 6) / SS) * SS, zb = new Float32Array(w * h).fill(-9), im = new ImageData(w, h), D = im.data;
  const LF = m.t.some(t => t >= 100) ? leafData() : null, uvL = i => { const t = m.t[i] - 100, c = t >> 2, k = t & 3; return [((c & 3) + (k === 1 || k === 2 ? .98 : .02)) * LEAFN / 4, ((c >> 2) + (k > 1 ? .02 : .98)) * LEAFN / 4]; };
  for (let i = 0; i < n; i += 3) {
    const lf = m.t[i] >= 100 ? [uvL(i), uvL(i + 1), uvL(i + 2)] : null, ax = X[i] - x0, ay = Y[i] - y0, bx = X[i + 1] - x0, by = Y[i + 1] - y0, cx = X[i + 2] - x0, cy = Y[i + 2] - y0, ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(ar) < .01) continue;
    const a = i * 3, nn = (m.n[a] + m.n[a + 3] + m.n[a + 6]) / 3, ny = (m.n[a + 1] + m.n[a + 4] + m.n[a + 7]) / 3, nz = (m.n[a + 2] + m.n[a + 5] + m.n[a + 8]) / 3, T = m.t[i] === MAT.ORN && [m.c[a + 2], Math.round(m.w[i] * 508)], nx = nn * C + nz * Q, nZ = -nn * Q + nz * C, g = m.g[i / 1 | 0], d = Math.max(0, -nx * .45 + ny * .72 + nZ * .5), k = g ? 1.1 : d > .72 ? 1.06 : d > .4 ? .92 : .74, r = m.c[a] * k, gg = m.c[a + 1] * k, bl = m.c[a + 2] * (k < .8 ? k * 1.06 : k);
    const X0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), X1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), Y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const px = x + .5, py = y + .5, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / ar, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / ar, t = 1 - u - v; if (u < 0 || v < 0 || t < 0) continue; const z = u * Z[i] + v * Z[i + 1] + t * Z[i + 2], o = y * w + x; if (z < zb[o]) continue; let K = 1, lr, lg, lb; if (lf) { const q = ((u * lf[0][1] + v * lf[1][1] + t * lf[2][1] | 0) * LEAFN + (u * lf[0][0] + v * lf[1][0] + t * lf[2][0] | 0)) * 4; if (LF[q + 3] < 128) continue; K = 1.42 * (.84 + ny * .22); lr = Math.min(255, m.c[a] * LF[q] / 255 * K); lg = Math.min(255, m.c[a + 1] * LF[q + 1] / 255 * K); lb = Math.min(255, m.c[a + 2] * LF[q + 2] / 255 * K); } zb[o] = z; D[o * 4 + 3] = 255; if (T) { const c = ornAt(T[0], T[1], (u * m.c[a] + v * m.c[a + 3] + t * m.c[a + 6]) / 255, (u * m.c[a + 1] + v * m.c[a + 4] + t * m.c[a + 7]) / 255); D[o * 4] = (c >> 16) * k; D[o * 4 + 1] = (c >> 8 & 255) * k; D[o * 4 + 2] = (c & 255) * k; } else if (lf) { D[o * 4] = lr; D[o * 4 + 1] = lg; D[o * 4 + 2] = lb; } else { D[o * 4] = r; D[o * 4 + 1] = gg; D[o * 4 + 2] = bl; } }
  }
  const E = line === 2 ? SS + 1 : 1, dg = line === 2 ? SS : 1, src = new Float32Array(zb); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, z = src[o]; let edge = 0; for (const [a, b] of [[E, 0], [-E, 0], [0, E], [0, -E], [dg, dg], [-dg, -dg], [dg, -dg], [-dg, dg]]) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= w || v >= h) continue; const q = src[v * w + u]; if (z < -8 ? q > -8 : false) { edge = 2; break; } if (z > -8 && q > -8 && q - z > .34 && Math.abs(a) + Math.abs(b) === E) edge = 1; } if (edge && !line) continue; if (edge === 2) { D[o * 4] = 58; D[o * 4 + 1] = 38; D[o * 4 + 2] = 34; D[o * 4 + 3] = line === 2 ? 235 : 150; } else if (edge) { D[o * 4] *= .6; D[o * 4 + 1] *= .56; D[o * 4 + 2] *= .58; } }
  const A = document.createElement('canvas'); A.width = w; A.height = h; A.getContext('2d').putImageData(im, 0, 0); const B = document.createElement('canvas'); B.width = w / SS; B.height = h / SS; const q = B.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(A, 0, 0, B.width, B.height); return { c: B, x: x0 / SS / PX, y: y0 / SS / PX, w: B.width / PX, h: B.height / PX };
}
let bakeEnd = 0;                                          // картинки готовятся порциями, чтобы кадр не вставал
function sprite(key, f, ry, line) { let s = sprites.get(key); if (!s) { if (performance.now() > bakeEnd) return null; if (sprites.size > 900) sprites.clear(); sprites.set(key, s = bake(f(), 2, ry || 0, line)); } return s; }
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
  const T = T2(), g = c2, ox = W / 2 - cam.x * T, oy = H / 2 - cam.z * T; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = '#6fb14b'; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = true; g.drawImage(ground2, ox - 7 * T, oy - 7 * T, 40 * T, 40 * T); if (Math.abs(sea) > .02) { g.fillStyle = sea > 0 ? `rgba(238,244,252,${.5 * sea})` : `rgba(206,132,30,${-.2 * sea})`; g.fillRect(0, 0, W, H); }
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1, T * .05); g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const z = ((i * 1.55 + tNow * .5) % 40) - 7, x = RIVER(z) + Math.sin(i * 7.3) * 1.15; g.beginPath(); g.moveTo(ox + (x - .25) * T, oy + z * T); g.quadraticCurveTo(ox + x * T, oy + (z + .13) * T, ox + (x + .25) * T, oy + z * T); g.stroke(); }
  const vw = (x, z, r) => { const X = ox + x * T, Y = oy + z * T; return X > -r * T && X < W + r * T && Y > -r * T && Y < H + (r + 1.6) * T; }, L = [], G = F.grid();
  for (const o of S.objs) { const D = KINDS[o.k], s = D.s / 2, x = o.x + s, z = o.z + s; if (vw(x, z, s + 1)) L.push({ z: o.k === 'path' || o.k === 'shyrdak' || o.k === 'bed' && !o.c ? o.z - 90 : D.pen ? z - s + .1 : z + s * .55, x, y: z, o, v: vis(o) }); }
  for (const a of [WILD, OUTER, TUFTS]) for (const o of a) { if (a !== OUTER) { const x = Math.floor(o.x), z = Math.floor(o.z), own = S.land[chunkOf(x, z)]; if (a === WILD ? own : !own || G[z * N + x]) continue; } if (vw(o.x, o.z, 1.5)) L.push({ z: o.z + .2, x: o.x, y: o.z, v: { k: o.k, q: { id: o.id }, key: o.k + o.id }, sc: o.s, tree: 1 }); }
  for (const o of PROPS) if (o.x > -8 && o.x < 34 && o.z < 34 && !(o.who && !isHere(o.who)) && vw(o.x, o.z, 3)) L.push({ z: o.k === 'pier' || o.k === 'bridge' || o.k === 'lily' || o.k === 'shyrdak' ? -80 : o.z + .2, x: o.x, y: o.z, v: { k: o.k, q: o.q || {}, key: o.k + JSON.stringify(o.q || 0) + (o.r || 0).toFixed(1) }, sc: o.s, ry: o.r || 0 });
  for (const a of agents) L.push({ z: a.z + .05, x: a.x, y: a.z, a }); if (ghost) { const s = KINDS[ghost.k].s / 2; L.push({ z: 99, x: ghost.x + s, y: ghost.z + s, gh: 1, v: vis(Object.assign({ id: 1, l: 1, q: [], n: 0, e: 0, f: 0 }, ghost.o || {}, { k: ghost.k, x: ghost.x, z: ghost.z })) }); }
  L.sort((a, b) => a.z - b.z);
  const shadow = (x, y, a, b) => { g.fillStyle = 'rgba(30,50,20,.24)'; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  for (const e of L) {
    const X = ox + e.x * T, Y = oy + e.y * T; if (e.a) { const a = e.a, dir = Math.round(a.ry / (Math.PI / 4)) & 7, fr = a.move ? Math.floor(a.f * 4) & 3 : 0, B = BEAST[a.k] && beastOpt(a), s = sprite(B ? B.key + ':' + dir : `${a.k}${a.v}:${dir}:${fr}`, () => build(a.k, B ? B.o : { v: a.v, f: fr / 4 }), dir * Math.PI / 4) || a.pic, k = T * (a.s || 1), up = Y - (a.y || 0) * T * .8; if (!s) continue; a.pic = s; shadow(X, Y, (a.R || .3) * T, (a.R || .3) * T * .5); g.drawImage(s.c, X + s.x * k, up + s.y * k, s.w * k, s.h * k); if (a.rider !== undefined && typeof riderOpt === 'function') { const O = riderOpt(a), p = sprite(O.key + ':' + dir, () => build('rider', O.o), dir * Math.PI / 4) || a.picR; if (p) { a.picR = p; g.drawImage(p.c, X + p.x * k, up + p.y * k, p.w * k, p.h * k); } } continue; }
    const k = T * (e.sc || 1), rr = e.o ? e.o.r || 0 : e.gh ? ghost.r || 0 : 0, s = sprite(e.v.key + (rr ? '@' + rr : ''), () => meshOf(e.v), rr * Math.PI / 2 + (e.ry || 0), e.v.k === 'tuft' ? 0 : e.v.k === 'bed' ? 1 : 2), tall = e.o ? TALL[e.o.k] || KINDS[e.o.k].tree : e.v.k === 'forest', D = e.o && KINDS[e.o.k]; if (!s) continue; if (tall) shadow(X + .1 * T, Y + (D ? D.s * .22 : .05) * T, (D && ['lamp', 'board', 'scare', 'hive', 'fir', 'mama', 'balbal', 'tug', 'tuur', 'saba', 'tunduk', 'kazan'].includes(D && e.o.k) ? .3 : D ? D.s * .52 : .42) * T, (D && D.s > 1 ? D.s * .3 : .18) * T); if (e.gh) g.globalAlpha = .75;
    if (e.gh) { g.fillStyle = ghost.ok ? 'rgba(80,255,130,.45)' : 'rgba(255,60,60,.5)'; const q = KINDS[ghost.k].s * T; g.fillRect(X - q / 2, Y - q / 2, q, q); }
    const sw = e.tree || D && D.tree ? Math.sin(tNow * 1.4 + e.x) * .012 : 0; if (sw) { g.save(); g.transform(1, 0, sw, 1, -sw * Y, 0); } g.drawImage(s.c, X + s.x * k, Y + s.y * k, s.w * k, s.h * k); if (sw) g.restore(); g.globalAlpha = 1;
    if (e.o && e.o.k === 'mill' && !(e.o.r === 2)) { const b = sprite('blades', () => build('blades')); if (!b) continue; g.save(); g.translate(X + (rr === 1 ? .58 : rr === 3 ? -.58 : 0) * T, Y + ((rr ? 0 : .58) - 1.32 * .8) * T); g.scale(rr ? .22 : 1, .85); g.rotate(-tNow * (e.o.q.some(q => q.e > S.clock) ? 1.5 : .3)); g.drawImage(b.c, b.x * T, b.y * T, b.w * T, b.h * T); g.restore(); }
  }
  const dk = night * .5 + gloom * .14; if (dk > .02) { g.fillStyle = `rgba(14,20,64,${dk})`; g.fillRect(0, 0, W, H); } if (dusk > .05) { g.fillStyle = `rgba(255,120,40,${dusk * .13})`; g.fillRect(0, 0, W, H); }
  if (night > .05) { g.globalCompositeOperation = 'lighter'; for (const o of S.objs) if (o.k === 'lamp' || o.k === 'kazan' || o.k === 'house' || o.k === 'yurt_k' || KINDS[o.k].fac) { const s = KINDS[o.k].s / 2, l = o.k === 'lamp', X = ox + (o.x + s) * T, Y = oy + (o.z + s) * T - (l ? .9 : .1) * T, R = (l ? 2.3 : 1.6) * T; if (X < -R || X > W + R || Y < -R || Y > H + R) continue; const q = g.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, `rgba(255,200,110,${night * (l ? .6 : .38)})`); q.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = q; g.fillRect(X - R, Y - R, R * 2, R * 2); } g.globalCompositeOperation = 'source-over'; }
}
