'use strict';
/* ═════ WebGL: шейдеры, текстура, секции 16×16×16 ═════ */
const cv = $('gl');
let gl = null, U32 = null, prog = null, lprog = null, tex = null, lineBuf = null, mobBuf = null;
const VS = `attribute vec3 aP;attribute vec2 aT;attribute float aL;
uniform mat4 uM;uniform vec3 uC;uniform float uFN,uFF;
varying vec2 vT;varying float vL,vF;
void main(){gl_Position=uM*vec4(aP,1.0);vT=aT;vL=aL;vF=clamp((length(aP.xz-uC.xz)-uFN)/(uFF-uFN),0.0,1.0);}`;
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uS;uniform vec3 uFC;uniform float uDay,uCut;
varying vec2 vT;varying float vL,vF;
void main(){vec4 c=texture2D(uS,vT);if(c.a<uCut)discard;float l=vL>1.5?vL-1.0:vL*uDay;gl_FragColor=vec4(mix(c.rgb*l,uFC,vF),c.a);}`;
const LVS = 'attribute vec3 aP;uniform mat4 uM;void main(){gl_Position=uM*vec4(aP,1.0);}';
const LFS = 'precision mediump float;uniform vec4 uCol;void main(){gl_FragColor=uCol;}';
function mkProg(vs, fs, attrs, unis) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; unis.forEach(n => { u[n] = gl.getUniformLocation(p, n); });
  return { p, u };
}
function initGL() {
  try { gl = cv.getContext('webgl', { antialias: false, alpha: false, stencil: false }) || cv.getContext('experimental-webgl'); } catch (e) { gl = null; }
  if (!gl) return false;
  try {
    U32 = gl.getExtension('OES_element_index_uint');
    prog = mkProg(VS, FS, ['aP', 'aT', 'aL'], ['uM', 'uC', 'uFN', 'uFF', 'uS', 'uFC', 'uDay', 'uCut']);
    lprog = mkProg(LVS, LFS, ['aP'], ['uM', 'uCol']);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    lineBuf = gl.createBuffer(); mobBuf = gl.createBuffer();
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    return true;
  } catch (e) { console.error(e); gl = null; return false; }
}
const secI = (sx, sy, sz) => (sy * SX + sz) * SX + sx;
function mkSecs() {
  secs = new Array(SX * SY * SX);
  for (let i = 0; i < secs.length; i++) secs[i] = { vo: null, io: null, no: 0, vt: null, it: null, nt: 0, dirty: true };
}
function freeSec(s) {
  if (s.vo) { gl.deleteBuffer(s.vo); gl.deleteBuffer(s.io); }
  if (s.vt) { gl.deleteBuffer(s.vt); gl.deleteBuffer(s.it); }
  s.vo = s.io = s.vt = s.it = null; s.no = s.nt = 0; s.dirty = true;
}
function freeAll() { if (gl) for (const s of secs) freeSec(s); secs = []; }
// изменился блок — пересобрать его секцию и соседние, которых касаются тени в углах (AO)
function markRegion(x0, y0, z0, x1, y1, z1) {
  const ax = Math.max(0, x0 >> 4), bx = Math.min(SX - 1, x1 >> 4), ay = Math.max(0, y0 >> 4), by = Math.min(SY - 1, y1 >> 4),
    az = Math.max(0, z0 >> 4), bz = Math.min(SX - 1, z1 >> 4);
  for (let sy = ay; sy <= by; sy++) for (let sz = az; sz <= bz; sz++) for (let sx = ax; sx <= bx; sx++) secs[secI(sx, sy, sz)].dirty = true;
}
const markDirty = (x, y, z) => markRegion(x - 1, y - 1, z - 1, x + 1, y + 1, z + 1);

/* ── Сборка сетки секции ── */
class MeshBuf {
  constructor() { this.v = new Float32Array(6 * 8192); this.i = new Uint32Array(12288); this.nv = 0; this.ni = 0; }
  room(n) {                                     // false — без OES_element_index_uint больше 65 535 вершин нельзя
    if (!U32 && this.nv + n > 65535) return false;
    if ((this.nv + n) * 6 > this.v.length) { const a = new Float32Array(this.v.length * 2); a.set(this.v); this.v = a; }
    if (this.ni + n * 1.5 > this.i.length) { const a = new Uint32Array(this.i.length * 2); a.set(this.i); this.i = a; }
    return true;
  }
}
const MO = new MeshBuf(), MT = new MeshBuf();     // непрозрачное (с вырезами) и полупрозрачное (вода, лёд)
function pushV(m, x, y, z, u, v, l) { const o = m.nv * 6, a = m.v; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = u; a[o + 4] = v; a[o + 5] = l; m.nv++; }
function pushQ(m, flip) {
  const b = m.nv - 4, o = m.ni, a = m.i;
  if (flip) { a[o] = b + 1; a[o + 1] = b + 2; a[o + 2] = b + 3; a[o + 3] = b + 1; a[o + 4] = b + 3; a[o + 5] = b; }
  else { a[o] = b; a[o + 1] = b + 1; a[o + 2] = b + 2; a[o + 3] = b; a[o + 4] = b + 2; a[o + 5] = b + 3; }
  m.ni += 6;
}
// Грани: нормаль, углы (0 — минимум коробки, 1 — максимум по осям x,y,z) против часовой при взгляде снаружи, оттенок
const FN = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FC = [[1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1], [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0], [0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0],
  [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], [0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1], [1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0]];
const FSH = [.62, .62, 1, .5, .8, .8], FAX = [0, 0, 1, 1, 2, 2], AOK = [.42, .62, .8, 1], EPS = .01;
// закрывает ли соседняя клетка грань целиком (полный непрозрачный куб или двойная плита)
function occ(x, y, z) {
  if (y < 0) return 1;
  if (x < 0 || z < 0 || x >= W || z >= W || y >= H) return 0;
  const i = (y * W + z) * W + x, b = blk[i];
  return OCC[b] || (SHAPE[b] === 2 && met[i] === 2) ? 1 : 0;
}
function aoV(px, py, pz, a, c1, c2) {
  let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
  if (a === 0) { ay = c1; bz = c2; } else if (a === 1) { az = c1; bx = c2; } else { ax = c1; by = c2; }
  const s1 = occ(px + ax, py + ay, pz + az), s2 = occ(px + bx, py + by, pz + bz);
  if (s1 && s2) return 0;
  return 3 - s1 - s2 - occ(px + ax + bx, py + ay + by, pz + az + bz);
}
const T1 = [1, 2, 0], T2 = [2, 0, 1];
function faceTex(b, m, f) {
  if (AXIS[b]) { const ax = m & 3, end = ax === 0 ? f === 2 || f === 3 : ax === 1 ? f < 2 : f > 3; return TT[b * 3 + (end ? 0 : 2)]; }
  return TT[b * 3 + (f === 2 ? 0 : f === 3 ? 1 : 2)];
}
const LV = [0, 0, 0, 0];
function emitBox(x, y, z, b, m, q, useAO) {
  const tr = TRANS[b], mb = tr ? MT : MO;
  const x0 = q[0], y0 = q[1], z0 = q[2], x1 = q[3], y1 = q[4], z1 = q[5];
  for (let f = 0; f < 6; f++) {
    const n = FN[f], nx = x + n[0], ny = y + n[1], nz = z + n[2];
    const edge = f === 0 ? x1 === 1 : f === 1 ? x0 === 0 : f === 2 ? y1 === 1 : f === 3 ? y0 === 0 : f === 4 ? z1 === 1 : z0 === 0;
    if (edge) {
      if (occ(nx, ny, nz)) continue;
      const nb = getB(nx, ny, nz);
      if (nb === b && SHAPE[b] === 0 && (tr || (CUT[b] && !LEAFY[b]))) continue;   // стекло к стеклу, вода к воде
    }
    if (!mb.room(4)) return;
    const t = faceTex(b, m, f), tu = t % AT, tv = t / AT | 0, C = FC[f], sh = FSH[f];
    const sw = AXIS[b] && ((m & 3) === 1 ? f >= 2 : (m & 3) === 2 ? f < 2 : false);   // повернуть волокна бревна
    if (EMIT[b]) LV[0] = LV[1] = LV[2] = LV[3] = 1 + Math.max(sh, .8);                   // > 1,5 — светится
    else if (useAO && edge) {
      const a = FAX[f];
      for (let k = 0; k < 4; k++) LV[k] = sh * AOK[aoV(nx, ny, nz, a, C[k * 3 + T1[a]] ? 1 : -1, C[k * 3 + T2[a]] ? 1 : -1)];
    } else LV[0] = LV[1] = LV[2] = LV[3] = sh;
    for (let k = 0; k < 4; k++) {
      const cx = C[k * 3] ? x1 : x0, cy = C[k * 3 + 1] ? y1 : y0, cz = C[k * 3 + 2] ? z1 : z0;
      let u, v;
      switch (f) {
        case 0: u = 1 - cz; v = 1 - cy; break;
        case 1: u = cz; v = 1 - cy; break;
        case 2: u = cx; v = cz; break;
        case 3: u = cx; v = 1 - cz; break;
        case 4: u = cx; v = 1 - cy; break;
        default: u = 1 - cx; v = 1 - cy;
      }
      if (sw) { const s = u; u = v; v = s; }
      u = u < EPS ? EPS : u > 1 - EPS ? 1 - EPS : u; v = v < EPS ? EPS : v > 1 - EPS ? 1 - EPS : v;
      pushV(mb, x + cx, y + cy, z + cz, (tu + u) / AT, (tv + v) / AT, LV[k]);
    }
    pushQ(mb, LV[0] + LV[2] < LV[1] + LV[3]);
  }
}
function emitCross(x, y, z, b) {
  const t = TT[b * 3 + 2], u0 = (t % AT + EPS) / AT, u1 = (t % AT + 1 - EPS) / AT, v0 = ((t / AT | 0) + EPS) / AT, v1 = ((t / AT | 0) + 1 - EPS) / AT;
  const a = .15, c = .85, l = .92;
  const P = [[x + a, z + a, x + c, z + c], [x + a, z + c, x + c, z + a], [x + c, z + c, x + a, z + a], [x + c, z + a, x + a, z + c]];
  for (const p of P) {                                    // две плоскости крест-накрест, с обеих сторон
    if (!MO.room(4)) return;
    pushV(MO, p[0], y, p[1], u0, v1, l); pushV(MO, p[2], y, p[3], u1, v1, l);
    pushV(MO, p[2], y + 1, p[3], u1, v0, l); pushV(MO, p[0], y + 1, p[1], u0, v0, l);
    pushQ(MO, false);
  }
}
function buildSec(sx, sy, sz) {
  const s = secs[secI(sx, sy, sz)];
  MO.nv = MO.ni = MT.nv = MT.ni = 0;
  const X0 = sx << 4, Y0 = sy << 4, Z0 = sz << 4;
  for (let y = Y0; y < Y0 + 16; y++) for (let z = Z0; z < Z0 + 16; z++) {
    let i = (y * W + z) * W + X0;
    for (let x = X0; x < X0 + 16; x++, i++) {
      const b = blk[i]; if (!b) continue;
      const sh = SHAPE[b];
      if (sh === 1) { emitCross(x, y, z, b); continue; }
      const m = met[i];
      if (sh === 0) {
        if (b === WATER) emitBox(x, y, z, b, m, getB(x, y + 1, z) === WATER ? FULL[0] : WTOP, false);
        else emitBox(x, y, z, b, m, FULL[0], !TRANS[b]);
      } else {
        const bs = boxesOf(b, m);
        for (const q of bs) emitBox(x, y, z, b, m, q, bs === FULL);
      }
    }
  }
  s.no = upload(s, 'vo', 'io', MO); s.nt = upload(s, 'vt', 'it', MT); s.dirty = false;
}
function upload(s, vk, ik, m) {
  if (!m.ni) { if (s[vk]) { gl.deleteBuffer(s[vk]); gl.deleteBuffer(s[ik]); s[vk] = s[ik] = null; } return 0; }
  if (!s[vk]) { s[vk] = gl.createBuffer(); s[ik] = gl.createBuffer(); }
  gl.bindBuffer(gl.ARRAY_BUFFER, s[vk]); gl.bufferData(gl.ARRAY_BUFFER, m.v.subarray(0, m.nv * 6), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s[ik]);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, U32 ? m.i.subarray(0, m.ni) : new Uint16Array(m.i.subarray(0, m.ni)), gl.STATIC_DRAW);
  return m.ni;
}

/* ── Камера, отсечение по пирамиде видимости, отрисовка ── */
const PM = new Float32Array(16), VM = new Float32Array(16), MM = new Float32Array(16), FR = new Float32Array(24);
function perspective(fovy, asp, n, f) {
  const t = 1 / Math.tan(fovy / 2); PM.fill(0);
  PM[0] = t / asp; PM[5] = t; PM[10] = (f + n) / (n - f); PM[11] = -1; PM[14] = 2 * f * n / (n - f);
}
function lookView(ex, ey, ez, yaw, pitch) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const fx = -sy * cp, fy = sp, fz = -cy * cp, rx = cy, rz = -sy, ux = sy * sp, uy = cp, uz = cy * sp;
  VM[0] = rx; VM[4] = 0; VM[8] = rz; VM[12] = -(rx * ex + rz * ez);
  VM[1] = ux; VM[5] = uy; VM[9] = uz; VM[13] = -(ux * ex + uy * ey + uz * ez);
  VM[2] = -fx; VM[6] = -fy; VM[10] = -fz; VM[14] = fx * ex + fy * ey + fz * ez;
  VM[3] = 0; VM[7] = 0; VM[11] = 0; VM[15] = 1;
}
function mul4(o, a, b) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[i + k * 4] * b[k + j * 4]; o[i + j * 4] = s; } }
function frustum(m) { for (let p = 0; p < 6; p++) { const r = p >> 1, sg = p & 1 ? -1 : 1; for (let k = 0; k < 4; k++) FR[p * 4 + k] = m[3 + k * 4] + sg * m[r + k * 4]; } }
function inFr(x0, y0, z0, x1, y1, z1) {
  for (let p = 0; p < 24; p += 4) {
    const a = FR[p], b = FR[p + 1], c = FR[p + 2];
    if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + FR[p + 3] < 0) return false;
  }
  return true;
}
const TIMES = [{ n: 'Утро', sky: [.96, .8, .66], d: .92 }, { n: 'День', sky: [.55, .76, 1], d: 1 },
  { n: 'Вечер', sky: [.93, .55, .4], d: .74 }, { n: 'Ночь', sky: [.03, .05, .12], d: .3 }];
let ring = [], ringR = -1;
function mkRing(r) {          // смещения столбцов секций вокруг игрока — от ближних к дальним
  ring = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const d = dx * dx + dz * dz; if (d <= (r + .5) * (r + .5)) ring.push([dx, dz, d]); }
  ring.sort((a, b) => a[2] - b[2]); ringR = r;
}
function buildSome(ex, ez, ms, lim) {                       // lim — квадрат радиуса в секциях (Infinity — вся дальность)
  if (ringR !== S.dist) mkRing(S.dist);
  const t0 = performance.now(), pcx = Math.floor(ex) >> 4, pcz = Math.floor(ez) >> 4;
  let left = 0;
  for (const o of ring) {
    if (o[2] > lim) break;                                  // кольцо отсортировано от ближних к дальним
    const sx = pcx + o[0], sz = pcz + o[1];
    if (sx < 0 || sz < 0 || sx >= SX || sz >= SX) continue;
    for (let sy = 0; sy < SY; sy++) {
      if (!secs[secI(sx, sy, sz)].dirty) continue;
      if (performance.now() - t0 > ms) { left++; continue; }
      buildSec(sx, sy, sz);
    }
  }
  return left;                                              // сколько секций ещё ждут сборки
}
function unloadFar(ex, ez) {                                // дальние секции — освободить память видеокарты
  const pcx = Math.floor(ex) >> 4, pcz = Math.floor(ez) >> 4, r = S.dist + 2;
  for (let sz = 0; sz < SX; sz++) for (let sx = 0; sx < SX; sx++) {
    if ((sx - pcx) * (sx - pcx) + (sz - pcz) * (sz - pcz) <= r * r) continue;
    for (let sy = 0; sy < SY; sy++) { const s = secs[secI(sx, sy, sz)]; if (s.vo || s.vt) freeSec(s); }
  }
}
function drawBuf(vb, ib, n) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.drawElements(gl.TRIANGLES, n, U32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
}
const vis = [];
function render(ex, ey, ez) {
  const dpr = window.devicePixelRatio || 1, k = S.res === 0 ? .6 : S.res === 1 ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
  const w = Math.max(1, Math.round(cv.clientWidth * k)), h = Math.max(1, Math.round(cv.clientHeight * k));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h);
  if (ringR !== S.dist) mkRing(S.dist);
  const uw = getB(Math.floor(ex), Math.floor(ey), Math.floor(ez)) === WATER;
  $('uw').classList.toggle('on', uw);
  const T = TIMES[S.time], fog = uw ? [.1, .25, .6] : T.sky, far = S.dist * 16;
  gl.clearColor(fog[0], fog[1], fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  perspective(S.fov * Math.PI / 180, w / h, .05, far + 96); lookView(ex, ey, ez, P.yaw, P.pitch); mul4(MM, PM, VM); frustum(MM);
  gl.useProgram(prog.p);
  gl.uniformMatrix4fv(prog.u.uM, false, MM); gl.uniform3f(prog.u.uC, ex, ey, ez);
  gl.uniform1f(prog.u.uFN, uw ? 2 : far * .55); gl.uniform1f(prog.u.uFF, uw ? 22 : far - 4);
  gl.uniform1i(prog.u.uS, 0); gl.uniform3f(prog.u.uFC, fog[0], fog[1], fog[2]); gl.uniform1f(prog.u.uDay, T.d); gl.uniform1f(prog.u.uCut, .5);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
  gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE);
  const pcx = Math.floor(ex) >> 4, pcz = Math.floor(ez) >> 4;
  vis.length = 0;
  for (const o of ring) {
    const sx = pcx + o[0], sz = pcz + o[1];
    if (sx < 0 || sz < 0 || sx >= SX || sz >= SX) continue;
    for (let sy = 0; sy < SY; sy++) {
      const s = secs[secI(sx, sy, sz)];
      if (!s.no && !s.nt) continue;
      if (!inFr(sx * 16, sy * 16, sz * 16, sx * 16 + 16, sy * 16 + 16, sz * 16 + 16)) continue;
      if (s.no) drawBuf(s.vo, s.io, s.no);
      if (s.nt) vis.push(s);
    }
  }
  drawMobs(ex, ez);
  if (vis.length) {                                         // вода и лёд — после, от дальних к ближним
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.uniform1f(prog.u.uCut, .01);
    for (let i = vis.length - 1; i >= 0; i--) drawBuf(vis[i].vt, vis[i].it, vis[i].nt);
    gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
  }
  drawLines();
}
function lineBox(a, x0, y0, z0, x1, y1, z1) {
  for (const bit of [1, 2, 4]) for (let i = 0; i < 8; i++) {
    if (i & bit) continue;
    for (const c of [i, i | bit]) a.push(c & 1 ? x1 : x0, c & 2 ? y1 : y0, c & 4 ? z1 : z0);
  }
}
function drawLines() {
  const tg = [], sel = [];
  if (tMob) {                                                // животное под прицелом — рамка по его коробке
    const m = tMob, x = m.ox + (m.x - m.ox) * rA, y = m.oy + (m.y - m.oy) * rA, z = m.oz + (m.z - m.oz) * rA;
    lineBox(tg, x - m.hw, y, z - m.hw, x + m.hw, y + m.hh, z + m.hw);
  } else if (target) for (const q of boxesOf(target.b, target.m)) {
    const e = .003; lineBox(tg, target.x + q[0] - e, target.y + q[1] - e, target.z + q[2] - e, target.x + q[3] + e, target.y + q[4] + e, target.z + q[5] + e);
  }
  if (selA) {
    const b2 = selB || selA, e = .02;
    lineBox(sel, Math.min(selA[0], b2[0]) - e, Math.min(selA[1], b2[1]) - e, Math.min(selA[2], b2[2]) - e,
      Math.max(selA[0], b2[0]) + 1 + e, Math.max(selA[1], b2[1]) + 1 + e, Math.max(selA[2], b2[2]) + 1 + e);
  }
  if (!tg.length && !sel.length) return;
  gl.useProgram(lprog.p); gl.uniformMatrix4fv(lprog.u.uM, false, MM);
  gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  if (tg.length) {
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tg), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.uniform4f(lprog.u.uCol, 0, 0, 0, .7); gl.drawArrays(gl.LINES, 0, tg.length / 3);
  }
  if (sel.length) {                                          // рамка области видна и сквозь блоки
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sel), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.uniform4f(lprog.u.uCol, 0, .9, 1, selB ? .95 : .6); gl.drawArrays(gl.LINES, 0, sel.length / 3);
    gl.enable(gl.DEPTH_TEST);
  }
  gl.disable(gl.BLEND);
  gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
}
