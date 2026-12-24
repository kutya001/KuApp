'use strict';
// === 3D-ВИД (WebGL 1, без библиотек) ===
// Тот же стол и та же физика. Сукно, дерево, метки и лузы — текстура из 2D-слоя стола (вид сверху);
// поверх — объёмные борта и резина. Шары — сферы, освещённые тремя лампами, с номерами
// (проекция наклейки на касательную плоскость, катятся вместе с шаром); тени — мягкие пятна;
// кий — конус с наклоном и точкой удара. Камера: из-за битка по линии прицела; во время удара —
// обзор всего стола. Протянуть по столу — поворот прицела (влево/вправо) и высота камеры (вверх/вниз),
// тап по шару — выбрать биток, тап по сукну — прицел в эту точку, колесо/щипок — приближение.
const V3 = (() => {
  let gl = null, ok = null, glc = null, ovc = null, oc = null, aniso = null, lost = false, bound = false;
  let progMesh, progBall, progBlob, progCue;
  let texTable = null, texTableKey = '', texAtlas = null, texShadow = null, texCue = null, texFloor = null;
  let tableBuf = null, tableTexCount = 0, tableColCount = 0, sphere = null, cueMesh = null, blobBuf = null, floorBuf = null;
  let cssW = 0, cssH = 0, shown = false;
  const H_RAIL = 46, H_NOSE = 0.64 * 2 * R, APRON = 230, FLOOR = 800, ROOM = 6500;   // мм: рама, царга, пол
  // камера из-за битка: своя высота и дальность для портретного и альбомного экрана (их меняет игрок)
  const cam = { eye: null, tgt: null, over: false, userOver: false,
                port: { pitch: 0.8, dist: 1900 }, land: { pitch: 0.5, dist: 1500 } };
  const camSet = () => cssW < cssH ? cam.port : cam.land;
  let FOV = 0.92;                                              // в портрете шире: виден весь стол поперёк
  const VIEW = new Float32Array(16), PROJ = new Float32Array(16), VP = new Float32Array(16);
  let camF = [1, 0, 0], camS = [0, 1, 0], camU = [0, 0, -1], camEye = [0, 0, 0];

  // ---- матрицы (по столбцам) ----
  function persp(out, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    out.fill(0); out[0] = f / aspect; out[5] = f; out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
  }
  function lookAt(out, e, t) {
    let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2], l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
    const up = [0, 0, -1];                                     // ось z направлена вниз, в сукно
    let sx = fy * up[2] - fz * up[1], sy = fz * up[0] - fx * up[2], sz = fx * up[1] - fy * up[0];
    l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l;
    const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx;
    out[0] = sx; out[1] = ux; out[2] = -fx; out[3] = 0; out[4] = sy; out[5] = uy; out[6] = -fy; out[7] = 0;
    out[8] = sz; out[9] = uz; out[10] = -fz; out[11] = 0;
    out[12] = -(sx * e[0] + sy * e[1] + sz * e[2]); out[13] = -(ux * e[0] + uy * e[1] + uz * e[2]); out[14] = fx * e[0] + fy * e[1] + fz * e[2]; out[15] = 1;
    camF = [fx, fy, fz]; camS = [sx, sy, sz]; camU = [ux, uy, uz]; camEye = e.slice();
  }
  function mul(out, a, b) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      out[i * 4 + j] = s;
    }
  }
  // точка мира → экран (CSS px) и глубина w; null — за камерой
  function project(x, y, z) {
    const m = VP, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w < 8) return null;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    return [(cx / w * 0.5 + 0.5) * cssW, (0.5 - cy / w * 0.5) * cssH, w];
  }
  // луч из камеры через точку экрана
  function ray(px, py) {
    const t = Math.tan(FOV / 2), nx = (px / cssW) * 2 - 1, ny = 1 - (py / cssH) * 2, a = cssW / cssH;
    let dx = camF[0] + camS[0] * nx * t * a + camU[0] * ny * t, dy = camF[1] + camS[1] * nx * t * a + camU[1] * ny * t,
        dz = camF[2] + camS[2] * nx * t * a + camU[2] * ny * t;
    const l = Math.hypot(dx, dy, dz); return [camEye, [dx / l, dy / l, dz / l]];
  }

  // ---- шейдеры ----
  const VS_MESH = `attribute vec3 aP; attribute vec3 aN; attribute vec2 aT; uniform mat4 uVP;
    varying vec2 vT; varying vec3 vN; void main(){ vT = aT; vN = aN; gl_Position = uVP * vec4(aP, 1.0); }`;
  const FS_MESH = `precision mediump float; uniform sampler2D uTex; uniform float uUseTex; uniform vec3 uColor;
    varying vec2 vT; varying vec3 vN;
    void main(){
      vec3 base = uUseTex > 0.5 ? texture2D(uTex, vT).rgb : uColor;
      vec3 n = normalize(vN); float up = clamp(-n.z, 0.0, 1.0);
      float side = clamp(dot(n, normalize(vec3(-0.35, -0.55, -0.75))), 0.0, 1.0);
      float lit = mix(0.5 + 0.35 * side, 1.0, smoothstep(0.55, 0.95, up));
      gl_FragColor = vec4(base * lit, 1.0);
    }`;
  const VS_BALL = `attribute vec3 aP; uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uPos; uniform float uRad;
    varying vec3 vL; varying vec3 vN; varying vec3 vW;
    void main(){ vL = aP; vN = uRot * aP; vW = uPos + vN * uRad; gl_Position = uVP * vec4(vW, 1.0); }`;
  const FS_BALL = `precision mediump float;
    uniform vec3 uEye; uniform vec3 uL0; uniform vec3 uL1; uniform vec3 uL2; uniform vec3 uLW;
    uniform vec3 uBase; uniform vec3 uCloth; uniform sampler2D uAtlas; uniform vec4 uCell; uniform float uCue; uniform float uDark;
    varying vec3 vL; varying vec3 vN; varying vec3 vW;
    vec2 lamp(vec3 p, vec3 n, vec3 v){ vec3 l = normalize(p - vW); vec3 h = normalize(l + v);
      return vec2(max(dot(n, l), 0.0), pow(max(dot(n, h), 0.0), 140.0)); }
    void main(){
      vec3 n = normalize(vN), v = normalize(uEye - vW), loc = normalize(vL), col = uBase;
      if (uCue > 0.5) {
        float az = abs(loc.z);
        if (az > 0.9) { float d = length(loc.xy / az); col = mix(col, vec3(0.77, 0.09, 0.11), 1.0 - smoothstep(0.15, 0.185, d)); }
      } else if (uCell.z > 0.0) {
        float ax = abs(loc.x);
        if (ax > 0.45) {
          vec2 uv = vec2(loc.y / loc.x, -loc.z / ax) / 1.2 + 0.5;
          if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) { vec4 d = texture2D(uAtlas, uCell.xy + uv * uCell.zw); col = mix(col, d.rgb, d.a); }
        }
      }
      vec2 a = lamp(uL0, n, v) * uLW.x + lamp(uL1, n, v) * uLW.y + lamp(uL2, n, v) * uLW.z;
      float up = clamp(-n.z, 0.0, 1.0);
      vec3 amb = mix(uCloth * 0.95, vec3(0.40), 0.25 + 0.75 * up);
      float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      vec3 c = col * (amb * 0.55 + a.x * 0.8) + vec3(a.y) * 0.9 + vec3(0.08, 0.09, 0.12) * fres;
      gl_FragColor = vec4(c * (1.0 - uDark), 1.0);
    }`;
  const VS_BLOB = `attribute vec3 aP; attribute vec2 aT; attribute float aA; uniform mat4 uVP;
    varying vec2 vT; varying float vA; void main(){ vT = aT; vA = aA; gl_Position = uVP * vec4(aP, 1.0); }`;
  const FS_BLOB = `precision mediump float; uniform sampler2D uTex; varying vec2 vT; varying float vA;
    void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(uTex, vT).a * vA); }`;
  const VS_CUE = `attribute vec3 aP; attribute vec3 aN; attribute vec2 aT; uniform mat4 uVP; uniform mat4 uM; uniform mat3 uR;
    varying vec2 vT; varying vec3 vN; varying vec3 vW;
    void main(){ vT = aT; vN = uR * aN; vec4 w = uM * vec4(aP, 1.0); vW = w.xyz; gl_Position = uVP * w; }`;
  const FS_CUE = `precision mediump float; uniform sampler2D uTex; uniform vec3 uEye; uniform vec3 uLamp; uniform float uAlpha;
    varying vec2 vT; varying vec3 vN; varying vec3 vW;
    void main(){
      vec3 base = texture2D(uTex, vec2(vT.x, 0.5)).rgb;
      vec3 n = normalize(vN), l = normalize(uLamp - vW), v = normalize(uEye - vW), h = normalize(l + v);
      float d = max(dot(n, l), 0.0), s = pow(max(dot(n, h), 0.0), 50.0);
      gl_FragColor = vec4(base * (0.38 + 0.72 * d) + vec3(0.3) * s, uAlpha);
    }`;
  function program(vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), u = {}, a = {};
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < na; i++) { const info = gl.getActiveAttrib(p, i); a[info.name] = gl.getAttribLocation(p, info.name); }
    return { p, u, a };
  }
  function texture(src, mip) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (mip && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }

  // ---- текстуры ----
  function tableTexture() {                                    // 2D-слой стола (вид сверху) → текстура 2048×1024
    const key = currentThemeIndex + artKind;
    if (texTable && texTableKey === key) return;
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = LOOK.under; g.fillRect(0, 0, 2048, 1024);
    g.setTransform(2048 / FULL_W, 0, 0, 1024 / FULL_H, 0, 0); g.translate(RAIL_W, RAIL_W);
    drawStaticTable(g);
    if (texTable) gl.deleteTexture(texTable);
    texTable = texture(c, true); texTableKey = key;
  }
  function atlasTexture() {                                    // номера 1…15 в сетке 4×4 (ячейки 128 px)
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d'), fs = 128 / 1.5;
    g.fillStyle = '#18120b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${fs}px Rubik, Arial, sans-serif`;
    for (let n = 1; n <= 15; n++) {
      const cx = (n % 4) * 128 + 64, cy = Math.floor(n / 4) * 128 + 64;
      g.fillText(String(n), cx, cy + fs * 0.04);
      if (n === 6 || n === 9) g.fillRect(cx - fs * 0.24, cy + fs * 0.45, fs * 0.48, fs * 0.08);
    }
    if (texAtlas) gl.deleteTexture(texAtlas);
    texAtlas = texture(c, true);
  }
  // пол: тёмный паркет, светлое пятно от ламп и тень стола; к краям уходит в цвет фона
  function floorTexture() {
    const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), k = N / (2 * ROOM);           // px на мм
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#20150e'; g.fillRect(0, 0, N, N);
    const PW = 150 * k;                                          // доски вдоль стола
    for (let y = 0; y < N; y += PW) {
      let x = -rnd() * 160;
      while (x < N) {
        const len = (1300 + rnd() * 900) * k, t = rnd();
        g.fillStyle = `rgb(${46 + t * 18 | 0},${30 + t * 12 | 0},${20 + t * 8 | 0})`;
        g.fillRect(x, y, len - 1, PW - 1); x += len;
      }
    }
    g.globalCompositeOperation = 'multiply';                    // свет ламп над столом
    g.save(); g.translate(N / 2, N / 2); g.scale(1.45, 1);
    let gr = g.createRadialGradient(0, 0, 0, 0, 0, N * 0.36);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#c9c2bb'); gr.addColorStop(1, '#262626');
    g.fillStyle = gr; g.fillRect(-N, -N, 2 * N, 2 * N); g.restore();
    g.globalCompositeOperation = 'source-over';
    const tw = FULL_W * k, th = FULL_H * k;                     // тень стола (свет сверху), размытая
    g.save(); g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 26 * k * 10; g.shadowOffsetX = 4 * N;
    g.fillStyle = '#000'; g.fillRect(N / 2 - tw * 0.47 - 4 * N, N / 2 - th * 0.45, tw * 0.94, th * 0.9); g.restore();
    gr = g.createRadialGradient(N / 2, N / 2, N * 0.3, N / 2, N / 2, N * 0.5);   // край пола = фон
    gr.addColorStop(0, 'rgba(14,15,23,0)'); gr.addColorStop(1, 'rgba(14,15,23,1)');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    g.fillStyle = 'rgb(14,15,23)';                              // углы квадрата за кругом
    g.beginPath(); g.rect(0, 0, N, N); g.arc(N / 2, N / 2, N * 0.5, 0, Math.PI * 2, true); g.fill();
    texFloor = texture(c, true);
  }
  function cueTexture() {                                      // цвета кия вдоль длины (как у 2D-спрайта, без теней)
    const c = document.createElement('canvas'); c.width = 512; c.height = 4;
    const g = c.getContext('2d'), L = CUE_L, f = u => u / L, gr = g.createLinearGradient(0, 0, 512, 0);
    [[0, '#4f7fb3'], [f(8), '#4a6f9c'], [f(8.5), '#f4efe3'], [f(29), '#e8e1d0'], [f(30), '#efdaa8'], [f(520), '#e3c690'], [f(735), '#d4b179'],
     [f(736), '#dfe3e8'], [f(748), '#8d939b'], [f(749), '#4d1d0b'], [f(1060), '#3a1407'], [f(1061), '#171515'], [f(1300), '#1e1b1a'],
     [f(1301), '#d0a94e'], [f(1308), '#b8902f'], [f(1309), '#401809'], [f(1450), '#2b1006'], [f(1451), '#0f0f0f'], [1, '#0f0f0f']]
      .forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr; g.fillRect(0, 0, 512, 4);
    texCue = texture(c, false);
  }

  // ---- геометрия стола: плоскость с текстурой, рама «на ус» с закруглёнными углами, резина с наклонным верхом ----
  function buildTableMesh() {
    const tex = [], col = [];
    const uv = (x, y) => [(x + RAIL_W) / FULL_W, (y + RAIL_W) / FULL_H];
    const v = (arr, x, y, z, nx, ny, nz, t) => { const q = t || uv(x, y); arr.push(x, y, z, nx, ny, nz, q[0], q[1]); };
    const tri = (arr, a, b, c) => { v(arr, ...a); v(arr, ...b); v(arr, ...c); };
    const W = TABLE_W, Hh = TABLE_H, RW = RAIL_W, CW = CUSHION_W;
    // плоскость сукна (под всем столом)
    const P = [[-RW, -RW], [W + RW, -RW], [W + RW, Hh + RW], [-RW, Hh + RW]];
    tri(tex, [P[0][0], P[0][1], 0, 0, 0, -1], [P[1][0], P[1][1], 0, 0, 0, -1], [P[2][0], P[2][1], 0, 0, 0, -1]);
    tri(tex, [P[0][0], P[0][1], 0, 0, 0, -1], [P[2][0], P[2][1], 0, 0, 0, -1], [P[3][0], P[3][1], 0, 0, 0, -1]);
    // рама: внешний контур — прямоугольник со скруглёнными углами (как в 2D), внутренний — линия дерева
    const rr = 64, outer = [], corners = [[-CW, -CW, -RW + rr, -RW + rr, Math.PI], [W + CW, -CW, W + RW - rr, -RW + rr, -Math.PI / 2],
      [W + CW, Hh + CW, W + RW - rr, Hh + RW - rr, 0], [-CW, Hh + CW, -RW + rr, Hh + RW - rr, Math.PI / 2]];
    const zt = -H_RAIL;
    corners.forEach(([ix, iy, ox, oy, a0], k) => {
      const pts = [];
      for (let i = 0; i <= 6; i++) { const a = a0 + (Math.PI / 2) * i / 6; pts.push([ox + Math.cos(a) * rr, oy + Math.sin(a) * rr]); }
      for (let i = 0; i < 6; i++) tri(tex, [ix, iy, zt, 0, 0, -1], [pts[i][0], pts[i][1], zt, 0, 0, -1], [pts[i + 1][0], pts[i + 1][1], zt, 0, 0, -1]);
      outer.push({ inner: [ix, iy], pts });
    });
    for (let k = 0; k < 4; k++) {                              // прямые участки рамы между углами
      const a = outer[k], b = outer[(k + 1) % 4], o1 = a.pts[6], o2 = b.pts[0];
      tri(tex, [a.inner[0], a.inner[1], zt, 0, 0, -1], [o1[0], o1[1], zt, 0, 0, -1], [o2[0], o2[1], zt, 0, 0, -1]);
      tri(tex, [a.inner[0], a.inner[1], zt, 0, 0, -1], [o2[0], o2[1], zt, 0, 0, -1], [b.inner[0], b.inner[1], zt, 0, 0, -1]);
    }
    // наружные стенки рамы (корпус стола) — сплошным цветом
    const ring = []; outer.forEach(o => o.pts.forEach(p => ring.push(p)));
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      let nx = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      tri(col, [a[0], a[1], zt, nx, ny, 0], [b[0], b[1], zt, nx, ny, 0], [b[0], b[1], APRON, nx, ny, 0]);
      tri(col, [a[0], a[1], zt, nx, ny, 0], [b[0], b[1], APRON, nx, ny, 0], [a[0], a[1], APRON, nx, ny, 0]);
    }
    // резина: верх от носа (высота носа) к дереву (высота рамы), передние грани до сукна
    for (const sec of cushionSections) {
      const { pts, nose0 } = cushionPolygon(sec), n = sec.n;
      const hz = p => { const dn = (p[0] - nose0[0]) * n[0] + (p[1] - nose0[1]) * n[1]; const k = Math.max(0, Math.min(1, -dn / CW));
        return -(H_NOSE + (H_RAIL - H_NOSE) * k); };
      for (let i = 1; i < pts.length - 1; i++) {
        const a = pts[0], b = pts[i], c = pts[i + 1];
        tri(tex, [a[0], a[1], hz(a), 0, 0, -1], [b[0], b[1], hz(b), 0, 0, -1], [c[0], c[1], hz(c), 0, 0, -1]);
      }
      let area = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; }
      const sgn = area > 0 ? 1 : -1;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const da = -((a[0] - nose0[0]) * n[0] + (a[1] - nose0[1]) * n[1]), db = -((b[0] - nose0[0]) * n[0] + (b[1] - nose0[1]) * n[1]);
        if (da > CW - 0.5 && db > CW - 0.5) continue;          // грань по линии дерева закрыта рамой
        let nx = (b[1] - a[1]) * sgn, ny = -(b[0] - a[0]) * sgn; const l = Math.hypot(nx, ny); if (l < 1e-6) continue; nx /= l; ny /= l;
        const ta = uv(a[0], a[1]), tb = uv(b[0], b[1]);
        tri(tex, [a[0], a[1], hz(a), nx, ny, 0, ta], [b[0], b[1], hz(b), nx, ny, 0, tb], [b[0], b[1], 0, nx, ny, 0, tb]);
        tri(tex, [a[0], a[1], hz(a), nx, ny, 0, ta], [b[0], b[1], 0, nx, ny, 0, tb], [a[0], a[1], 0, nx, ny, 0, ta]);
      }
    }
    // ножки: шесть четырёхгранных, сужаются к полу
    const leg = (cx, cy) => {
      const t = 80, b = 56, ring0 = [[-t, -t], [t, -t], [t, t], [-t, t]], ring1 = [[-b, -b], [b, -b], [b, b], [-b, b]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, a0 = ring0[i], a1 = ring0[j], b0 = ring1[i], b1 = ring1[j];
        const mx = (a0[0] + a1[0]) / 2, my = (a0[1] + a1[1]) / 2, l = Math.hypot(mx, my), nx = mx / l, ny = my / l;
        tri(col, [cx + a0[0], cy + a0[1], APRON, nx, ny, 0], [cx + a1[0], cy + a1[1], APRON, nx, ny, 0], [cx + b1[0], cy + b1[1], FLOOR, nx, ny, 0]);
        tri(col, [cx + a0[0], cy + a0[1], APRON, nx, ny, 0], [cx + b1[0], cy + b1[1], FLOOR, nx, ny, 0], [cx + b0[0], cy + b0[1], FLOOR, nx, ny, 0]);
      }
    };
    const li = 110;
    [[-RW + li, -RW + li], [W / 2, -RW + li], [W + RW - li, -RW + li], [-RW + li, Hh + RW - li], [W / 2, Hh + RW - li], [W + RW - li, Hh + RW - li]]
      .forEach(([x, y]) => leg(x, y));
    const all = new Float32Array(tex.concat(col));
    tableBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tableBuf); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    tableTexCount = tex.length / 8; tableColCount = col.length / 8;
  }
  function buildFloor() {
    const x0 = TABLE_W / 2 - ROOM, x1 = TABLE_W / 2 + ROOM, y0 = TABLE_H / 2 - ROOM, y1 = TABLE_H / 2 + ROOM, z = FLOOR;
    const d = [x0, y0, z, 0, 0, -1, 0, 0, x1, y0, z, 0, 0, -1, 1, 0, x1, y1, z, 0, 0, -1, 1, 1,
               x0, y0, z, 0, 0, -1, 0, 0, x1, y1, z, 0, 0, -1, 1, 1, x0, y1, z, 0, 0, -1, 0, 1];
    floorBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, floorBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  }
  // комната оригинальной графики: пол с ковром и четыре стены (строится при первом показе)
  const ROOM_M = 3900, CEIL = -2600;                           // от стола до стены, верх стены, мм
  let roomBuf = null, texRoom = null, texWall = null;
  function drawRoom(pr) {
    const x0 = -ROOM_M, x1 = TABLE_W + ROOM_M, y0 = -ROOM_M, y1 = TABLE_H + ROOM_M;
    if (!roomBuf) {
      const d = [], quad = (a, b, n) => {                      // стена от a до b: u — вдоль, v — сверху вниз
        const p = [[a, CEIL, 0, 0], [b, CEIL, 1, 0], [b, FLOOR, 1, 1], [a, FLOOR, 0, 1]];
        [0, 1, 2, 0, 2, 3].forEach(i => d.push(p[i][0][0], p[i][0][1], p[i][1], n[0], n[1], 0, p[i][2], p[i][3]));
      };
      [[x0, y0, 0, 0], [x1, y0, 1, 0], [x1, y1, 1, 1], [x0, y0, 0, 0], [x1, y1, 1, 1], [x0, y1, 0, 1]].forEach(p => d.push(p[0], p[1], FLOOR, 0, 0, -1, p[2], p[3]));
      quad([x0, y0], [x1, y0], [-0.35, -0.95]); quad([x1, y0], [x1, y1], [-0.7, -0.7]); quad([x1, y1], [x0, y1], [-0.35, -0.95]); quad([x0, y1], [x0, y0], [-0.7, -0.7]);
      roomBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, roomBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
      texRoom = texture(paintFloor(x1 - x0, y1 - y0), true); texWall = texture(paintWall(x1 - x0, FLOOR - CEIL), true);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, roomBuf); bindMesh(pr, 8);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(pr.u.uTex, 0); gl.uniform1f(pr.u.uUseTex, 1);
    gl.bindTexture(gl.TEXTURE_2D, texRoom); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindTexture(gl.TEXTURE_2D, texWall); gl.drawArrays(gl.TRIANGLES, 6, 24);
  }
  function buildSphere() {
    const pos = [], idx = [], LAT = 20, LON = 32;
    for (let i = 0; i <= LAT; i++) {
      const th = Math.PI * i / LAT;
      for (let j = 0; j <= LON; j++) { const ph = 2 * Math.PI * j / LON; pos.push(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)); }
    }
    for (let i = 0; i < LAT; i++) for (let j = 0; j < LON; j++) {
      const a = i * (LON + 1) + j, b = a + LON + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    sphere = { vb, ib, n: idx.length };
  }
  function buildCue() {                                        // конус вдоль +X: 0 — наклейка, CUE_L — торец
    const d = [], SEG = 18, r0 = CUE_W0, r1 = CUE_W1, L = CUE_L, k = (r1 - r0) / L;
    const nl = 1 / Math.sqrt(1 + k * k);
    for (let i = 0; i < SEG; i++) {
      const a0 = 2 * Math.PI * i / SEG, a1 = 2 * Math.PI * (i + 1) / SEG;
      const ring = (a, r, x) => [x, Math.cos(a) * r, Math.sin(a) * r];
      const nrm = a => [-k * nl, Math.cos(a) * nl, Math.sin(a) * nl];
      const p = [ring(a0, r0, 0), ring(a1, r0, 0), ring(a1, r1, L), ring(a0, r1, L)], nn = [nrm(a0), nrm(a1), nrm(a1), nrm(a0)], u = [0, 0, 1, 1];
      [[0, 1, 2], [0, 2, 3]].forEach(t => t.forEach(j => d.push(...p[j], ...nn[j], u[j], 0.5)));
      d.push(0, 0, 0, -1, 0, 0, 0.004, 0.5, ...ring(a0, r0, 0), -1, 0, 0, 0.004, 0.5, ...ring(a1, r0, 0), -1, 0, 0, 0.004, 0.5);   // наклейка
      d.push(L, 0, 0, 1, 0, 0, 0.999, 0.5, ...ring(a1, r1, L), 1, 0, 0, 0.999, 0.5, ...ring(a0, r1, L), 1, 0, 0, 0.999, 0.5);   // торец
    }
    cueMesh = { b: gl.createBuffer(), n: d.length / 8 };
    gl.bindBuffer(gl.ARRAY_BUFFER, cueMesh.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  }

  // ---- инициализация ----
  // контекст WebGL может пропасть (свернули вкладку, сброс видеодрайвера): ждём восстановления
  // и создаём шейдеры, буферы и текстуры заново
  function init() {
    if (ok !== null) return ok;
    if (lost) return false;
    try {
      if (!glc) {
        glc = $('gl-canvas'); ovc = $('ov-canvas'); oc = ovc.getContext('2d');
        glc.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; ok = null; });
        glc.addEventListener('webglcontextrestored', () => { lost = false; ok = null; texTable = texAtlas = roomBuf = null; texTableKey = ''; });
      }
      gl = glc.getContext('webgl', { antialias: true, alpha: false }) || glc.getContext('experimental-webgl', { antialias: true, alpha: false });
      if (!gl) return (ok = false);
      aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      progMesh = program(VS_MESH, FS_MESH); progBall = program(VS_BALL, FS_BALL);
      progBlob = program(VS_BLOB, FS_BLOB); progCue = program(VS_CUE, FS_CUE);
      makeFxSprites();
      texShadow = texture(shSprite, true); atlasTexture(); cueTexture(); floorTexture();
      buildTableMesh(); buildFloor(); buildSphere(); buildCue();
      blobBuf = gl.createBuffer(); texTable = null; texTableKey = '';
      if (!bound) {
        bound = true; bindInput();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (ok && !lost) atlasTexture(); });
      }
      return (ok = true);
    } catch (e) {
      console.warn('3D недоступен:', e && e.message);
      return (ok = false);
    }
  }

  // ---- камера ----
  // обзор: со стороны «дома» (портрет) или длинного борта; расстояние подбирается так,
  // чтобы весь стол с рамой поместился в кадр (пересчёт только при смене размера)
  let overFit = { key: '', pose: null };
  function overPose() {
    const key = cssW + 'x' + cssH;
    if (overFit.key === key) return overFit.pose;
    const port = cssW < cssH, el = port ? 1.08 : 0.9, dir = port ? [-1, 0] : [0, 1], fov = port ? 1.12 : 0.92;
    const pts = [];
    for (const x of [-RAIL_W, TABLE_W + RAIL_W]) for (const y of [-RAIL_W, TABLE_H + RAIL_W]) pts.push([x, y, -H_RAIL], [x, y, APRON]);
    overFit = { key, pose: fitPose(pts, dir, el, fov, 0.95, 0.9) };
    return overFit.pose;
  }
  // установка битка с руки: неподвижная камера над зоной (дом / временный дом) со стороны её короткого борта —
  // протяжка по столу двигает шар точно под пальцем (камера не «плывёт» вслед за шаром)
  let placeFit = { key: '', pose: null };
  function placePose() {
    const zk = gameState.hand ? gameState.hand.zone : 'house', z = ZONES[zk] || ZONES.house;
    if (!z.dir) return overPose();
    const key = cssW + 'x' + cssH + zk;
    if (placeFit.key === key) return placeFit.pose;
    const port = cssW < cssH, x0 = z.dir > 0 ? z.x - 90 : -RAIL_W * 0.4, x1 = z.dir > 0 ? TABLE_W + RAIL_W * 0.4 : z.x + 90, pts = [];
    for (const x of [x0, x1]) for (const y of [-RAIL_W * 0.35, TABLE_H + RAIL_W * 0.35]) pts.push([x, y, -H_RAIL]);
    placeFit = { key, pose: fitPose(pts, [z.dir > 0 ? 1 : -1, 0], port ? 1.12 : 1.0, port ? 1.12 : 0.92, 0.92, 0.8) };
    return placeFit.pose;
  }
  // камера смотрит из направления dir (от точки взгляда к глазу) под углом el; дальность — чтобы точки pts
  // поместились в кадр (|x| ≤ mx, |y| ≤ my в нормированных координатах), затем стол сдвигается в центр кадра
  function fitPose(pts, dir, el, fov, mx, my) {
    const V = new Float32Array(16), P = new Float32Array(16), M = new Float32Array(16);
    let c0 = [0, 0];
    for (const p of pts) { c0[0] += p[0] / pts.length; c0[1] += p[1] / pts.length; }
    persp(P, fov, cssW / Math.max(1, cssH), 20, 14000);
    const eyeAt = (t, d) => [t[0] + dir[0] * d * Math.cos(el), t[1] + dir[1] * d * Math.cos(el), -d * Math.sin(el)];
    const ndc = (t, d) => {                                    // углы стола на экране (−1…1) при такой камере
      lookAt(V, eyeAt(t, d), t); mul(M, P, V);
      return pts.map(p => { const w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
        return w < 10 ? null : [(M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w, (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w]; });
    };
    const fits = (t, d) => ndc(t, d).every(q => q && Math.abs(q[0]) <= mx && Math.abs(q[1]) <= my);
    let shift = 0, tgt = null, d = 0;
    for (let it = 0; it < 3; it++) {                           // подобрать дальность, затем сдвинуть точку взгляда,
      tgt = [c0[0] + dir[0] * shift, c0[1] + dir[1] * shift, 0];   // чтобы стол стоял по центру кадра
      let lo = 300, hi = 14000;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fits(tgt, m)) hi = m; else lo = m; }
      d = hi;
      const ys = ndc(tgt, d).map(q => q ? q[1] : 0), c = (Math.min(...ys) + Math.max(...ys)) / 2;
      shift -= c * d * Math.tan(fov / 2) / Math.sin(el);
    }
    return [eyeAt(tgt, d), tgt];
  }
  // из-за битка по линии прицела; точка взгляда подбирается так, чтобы дальний борт был у верхнего
  // края кадра, а биток с кием — в нижней половине (меньше пустоты над столом)
  function aimPose() {
    const cs = cueState(), b = gameState.selectedBall;
    const x = cs ? cs.x : (b ? b.x : TABLE_W / 2), y = cs ? cs.y : (b ? b.y : TABLE_H / 2);
    const a = cs ? cs.ang : gameState.aimAngle, dx = Math.cos(a), dy = Math.sin(a), c = camSet();
    const Lc = c.dist * Math.cos(c.pitch), Hc = c.dist * Math.sin(c.pitch);
    const eye = [x - dx * Lc, y - dy * Lc, -R - Hc];
    let far = Infinity;                                          // до внешнего края рамы по линии прицела
    if (dx > 1e-6) far = Math.min(far, (TABLE_W + RAIL_W - x) / dx); else if (dx < -1e-6) far = Math.min(far, (-RAIL_W - x) / dx);
    if (dy > 1e-6) far = Math.min(far, (TABLE_H + RAIL_W - y) / dy); else if (dy < -1e-6) far = Math.min(far, (-RAIL_W - y) / dy);
    const th = Math.tan(FOV / 2), dB = Math.atan2(Hc, Lc), dF = Math.atan2(Hc, Lc + Math.max(0, far));
    const dC = Math.max(dB - Math.atan(0.58 * th), Math.min(dB - Math.atan(0.12 * th), dF + Math.atan(0.86 * th)));
    const hd = Math.min(Hc / Math.tan(Math.max(0.02, dC)), Lc + 6000);
    return [eye, [eye[0] + dx * hd, eye[1] + dy * hd, -R]];
  }
  function updateCamera(dt) {
    FOV = cssW < cssH ? 1.12 : 0.92;
    const aiming = !gameState.ballsMoving && myAction() && !!gameState.selectedBall && aimPhase() || (gameState.stroke && !replaying);
    cam.over = !aiming || cam.userOver;
    const placing = handPlacing() && !cam.userOver;
    const [e, t] = placing ? placePose() : (cam.over ? overPose() : aimPose());
    if (!cam.eye) { cam.eye = e.slice(); cam.tgt = t.slice(); }
    const k = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < 3; i++) { cam.eye[i] += (e[i] - cam.eye[i]) * k; cam.tgt[i] += (t[i] - cam.tgt[i]) * k; }
    lookAt(VIEW, cam.eye, cam.tgt);
    persp(PROJ, FOV, cssW / Math.max(1, cssH), 20, 14000);
    mul(VP, PROJ, VIEW);
    const btn = $('btn-cam'); const lbl = cam.userOver ? '🎯 Прицел' : '👁 Обзор';
    if (btn.textContent !== lbl) btn.textContent = lbl;
  }

  // ---- кадр ----
  function bindMesh(pr, stride) {
    const a = pr.a; gl.enableVertexAttribArray(a.aP); gl.vertexAttribPointer(a.aP, 3, gl.FLOAT, false, stride * 4, 0);
    if (a.aN !== undefined) { gl.enableVertexAttribArray(a.aN); gl.vertexAttribPointer(a.aN, 3, gl.FLOAT, false, stride * 4, 12); }
    if (a.aT !== undefined) { gl.enableVertexAttribArray(a.aT); gl.vertexAttribPointer(a.aT, 2, gl.FLOAT, false, stride * 4, 24); }
  }
  function drawTable() {
    tableTexture();
    const pr = progMesh; gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u.uVP, false, VP);
    if (artKind === 'original') drawRoom(pr);
    else {
      gl.bindBuffer(gl.ARRAY_BUFFER, floorBuf); bindMesh(pr, 8);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texFloor); gl.uniform1i(pr.u.uTex, 0);
      gl.uniform1f(pr.u.uUseTex, 1); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, tableBuf); bindMesh(pr, 8);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texTable); gl.uniform1i(pr.u.uTex, 0);
    gl.uniform1f(pr.u.uUseTex, 1); gl.drawArrays(gl.TRIANGLES, 0, tableTexCount);
    gl.uniform1f(pr.u.uUseTex, 0); gl.uniform3f(pr.u.uColor, ...LOOK.side); gl.drawArrays(gl.TRIANGLES, tableTexCount, tableColCount);
    gl.disableVertexAttribArray(pr.a.aN); gl.disableVertexAttribArray(pr.a.aT);
  }
  function rotMat(q) {                                         // кватернион → матрица 3×3 (по столбцам)
    const [w, x, y, z] = q;
    return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y),
                             2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x),
                             2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]);
  }
  function drawBalls(list) {
    const pr = progBall; gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u.uVP, false, VP);
    gl.uniform3fv(pr.u.uEye, cam.eye);
    gl.uniform3f(pr.u.uL0, LAMPS[0].x, LAMPS[0].y, -LAMP_H); gl.uniform3f(pr.u.uL1, LAMPS[1].x, LAMPS[1].y, -LAMP_H); gl.uniform3f(pr.u.uL2, LAMPS[2].x, LAMPS[2].y, -LAMP_H);
    const cl = hexRgb(themes[currentThemeIndex].cloth); gl.uniform3f(pr.u.uCloth, cl[0] / 255, cl[1] / 255, cl[2] / 255);
    gl.uniform1f(pr.u.uRad, R);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texAtlas); gl.uniform1i(pr.u.uAtlas, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, sphere.vb); gl.enableVertexAttribArray(pr.a.aP); gl.vertexAttribPointer(pr.a.aP, 3, gl.FLOAT, false, 12, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphere.ib);
    for (const it of list) {
      const b = it.b;
      gl.uniformMatrix3fv(pr.u.uRot, false, rotMat(b.q));
      gl.uniform3f(pr.u.uPos, it.x, it.y, it.z);
      const w = LAMPS.map(L => lampLight(L, it.x, it.y));
      gl.uniform3f(pr.u.uLW, w[0], w[1], w[2]);
      if (b.number === 0) gl.uniform3f(pr.u.uBase, 0.98, 0.74, 0.12); else gl.uniform3f(pr.u.uBase, 0.95, 0.93, 0.87);
      gl.uniform1f(pr.u.uCue, b.number === 0 ? 1 : 0);
      if (b.number > 0 && showNumbers) gl.uniform4f(pr.u.uCell, (b.number % 4) / 4, Math.floor(b.number / 4) / 4, 0.25, 0.25);
      else gl.uniform4f(pr.u.uCell, 0, 0, 0, 0);
      gl.uniform1f(pr.u.uDark, it.dark || 0);
      gl.drawElements(gl.TRIANGLES, sphere.n, gl.UNSIGNED_SHORT, 0);
    }
  }
  function drawShadows(list) {                                  // мягкие тени: под шаром и от каждой лампы
    const d = [];
    const quad = (cx, cy, ax, ay, bx, by, a) => {               // центр и полуоси (a — вдоль, b — поперёк)
      const p = [[cx - ax - bx, cy - ay - by, 0, 0], [cx + ax - bx, cy + ay - by, 1, 0], [cx + ax + bx, cy + ay + by, 1, 1], [cx - ax + bx, cy - ay + by, 0, 1]];
      [0, 1, 2, 0, 2, 3].forEach(i => d.push(p[i][0], p[i][1], -0.4, p[i][2], p[i][3], a));
    };
    for (const it of list) {
      if (it.z > -R * 0.6) continue;                           // шар уже в лузе
      quad(it.x, it.y, R * 1.05, 0, 0, R * 1.05, 0.62);
      for (const L of LAMPS) {
        const w = lampLight(L, it.x, it.y); if (w < 0.05) continue;
        const k = R / (LAMP_H - R), ox = (it.x - L.x) * k, oy = (it.y - L.y) * k, len = Math.hypot(ox, oy);
        const ux = len > 0.1 ? ox / len : 1, uy = len > 0.1 ? oy / len : 0, s = 1 + len / (2.4 * R);
        quad(it.x + ox, it.y + oy, ux * R * 1.2 * s, uy * R * 1.2 * s, -uy * R * 1.2, ux * R * 1.2, 0.3 * w);
      }
    }
    if (!d.length) return;
    const pr = progBlob; gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u.uVP, false, VP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texShadow); gl.uniform1i(pr.u.uTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, blobBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(pr.a.aP); gl.vertexAttribPointer(pr.a.aP, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(pr.a.aT); gl.vertexAttribPointer(pr.a.aT, 2, gl.FLOAT, false, 24, 12);
    gl.enableVertexAttribArray(pr.a.aA); gl.vertexAttribPointer(pr.a.aA, 1, gl.FLOAT, false, 24, 20);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, d.length / 6);
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(pr.a.aT); gl.disableVertexAttribArray(pr.a.aA);
  }
  // кий: наклейка у точки удара на шаре, ось уходит назад и вверх под углом наклона
  function drawCue(cs) {
    const ux = Math.cos(cs.ang), uy = Math.sin(cs.ang);
    const sp = cs.spin || { x: 0, y: 0 }, a = sp.x * 0.5 * R, up = -sp.y * 0.5 * R;
    const el = Math.max(cs.elev || 0, 2 * Math.PI / 180) + railLift(cs, ux, uy);
    const ce = Math.cos(el), se = Math.sin(el);
    const f = [ux * ce, uy * ce, se], s = [-uy, ux, 0], u = [s[1] * f[2], -s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
    const c = Math.sqrt(Math.max(0, R * R - a * a - up * up)), back = cs.gap - R;
    const tip = [cs.x + a * s[0] + up * u[0] - (c + back) * f[0], cs.y + a * s[1] + up * u[1] - (c + back) * f[1], -R + a * s[2] + up * u[2] - (c + back) * f[2]];
    const X = [-f[0], -f[1], -f[2]], Y = s, Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
    const M = new Float32Array([X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, tip[0], tip[1], tip[2], 1]);
    const Rm = new Float32Array([X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2]]);
    const pr = progCue; gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u.uVP, false, VP); gl.uniformMatrix4fv(pr.u.uM, false, M); gl.uniformMatrix3fv(pr.u.uR, false, Rm);
    gl.uniform3fv(pr.u.uEye, cam.eye); gl.uniform3f(pr.u.uLamp, LAMPS[1].x, LAMPS[1].y, -LAMP_H); gl.uniform1f(pr.u.uAlpha, cs.alpha);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texCue); gl.uniform1i(pr.u.uTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, cueMesh.b); bindMesh(pr, 8);
    if (cs.alpha < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    gl.drawArrays(gl.TRIANGLES, 0, cueMesh.n);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(pr.a.aN); gl.disableVertexAttribArray(pr.a.aT);
  }
  // у самого борта кий приходится поднимать, чтобы он прошёл над рамой (только для картинки)
  function railLift(cs, ux, uy) {
    let d = Infinity;
    if (ux > 1e-6) d = Math.min(d, (cs.x + CUSHION_W) / ux); else if (ux < -1e-6) d = Math.min(d, (TABLE_W + CUSHION_W - cs.x) / -ux);
    if (uy > 1e-6) d = Math.min(d, (cs.y + CUSHION_W) / uy); else if (uy < -1e-6) d = Math.min(d, (TABLE_H + CUSHION_W - cs.y) / -uy);
    const need = Math.atan2(H_RAIL + 14 - R, Math.max(40, d)), have = Math.max(cs.elev || 0, 2 * Math.PI / 180);
    return Math.max(0, need - have);
  }
  function frame(dt) {
    if (!init() || lost) return;
    updateCamera(dt);
    gl.viewport(0, 0, glc.width, glc.height);
    gl.clearColor(LOOK.fog[0] / 255, LOOK.fog[1] / 255, LOOK.fog[2] / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    drawTable();
    const list = [];
    for (const b of balls) if (b.active) list.push({ b, x: b.x, y: b.y, z: -R, dark: 0 });
    for (const f of falling) {
      const p = Math.min(1, f.t / FALL_T);
      list.push({ b: f.b, x: f.x, y: f.y, z: -R + p * p * 2.4 * R, dark: 0.75 * p });
    }
    drawBalls(list);
    drawShadows(list);
    const cs = cueState();
    if (cs) drawCue(cs);
    drawOverlay();
  }

  // ---- оверлей: линии прицела и полной траектории с проекцией ----
  const ZL = -R;                                               // линии — на высоте центров шаров
  function clipSeg(a, b) {                                     // отрезок в мире → экран, с отсечением за камерой
    const pa = project(a[0], a[1], a[2]), pb = project(b[0], b[1], b[2]);
    if (pa && pb) return [pa, pb];
    if (!pa && !pb) return null;
    const ins = pa ? a : b, out = pa ? b : a;
    let lo = 0, hi = 1, best = null;
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2, q = [ins[0] + (out[0] - ins[0]) * m, ins[1] + (out[1] - ins[1]) * m, ins[2] + (out[2] - ins[2]) * m], pq = project(q[0], q[1], q[2]);
      if (pq) { best = pq; lo = m; } else hi = m;
    }
    if (!best) return null;
    return pa ? [pa, best] : [best, pb];
  }
  const pen3d = {
    alpha(a) { oc.globalAlpha = a; },
    path(pts, o) {
      pts = trimPath(pts, o.skip); if (pts.length < 2) return;
      oc.save(); oc.lineCap = 'round'; oc.lineJoin = 'round';
      oc.setLineDash(o.dash || []); oc.lineWidth = o.width || 1.5; oc.strokeStyle = o.color;
      if (o.glow) { oc.shadowColor = o.color; oc.shadowBlur = 6; }
      oc.beginPath();
      let last = null;
      for (let i = 1; i < pts.length; i++) {
        const sg = clipSeg([pts[i - 1][0], pts[i - 1][1], ZL], [pts[i][0], pts[i][1], ZL]);
        if (!sg) { last = null; continue; }
        if (!last || Math.abs(last[0] - sg[0][0]) > 0.5 || Math.abs(last[1] - sg[0][1]) > 0.5) oc.moveTo(sg[0][0], sg[0][1]);
        oc.lineTo(sg[1][0], sg[1][1]); last = sg[1];
      }
      oc.stroke(); oc.restore();
    },
    circle(x, y, r, o) {
      const p = project(x, y, ZL); if (!p) return;
      const rp = r * (cssH / 2) / Math.tan(FOV / 2) / p[2];
      oc.save(); oc.setLineDash(o.dash || []); oc.lineWidth = o.width || 1.4; oc.strokeStyle = o.color;
      oc.beginPath(); oc.arc(p[0], p[1], rp, 0, Math.PI * 2); if (o.fill) { oc.fillStyle = o.fill; oc.fill(); } oc.stroke(); oc.restore();
    },
    cross(x, y, o) {
      const p = project(x, y, ZL); if (!p) return;
      oc.save(); oc.lineWidth = 1.4; oc.strokeStyle = o.color; oc.beginPath();
      oc.moveTo(p[0] - 6, p[1] - 6); oc.lineTo(p[0] + 6, p[1] + 6); oc.moveTo(p[0] + 6, p[1] - 6); oc.lineTo(p[0] - 6, p[1] + 6); oc.stroke(); oc.restore();
    },
    ring(pk, o) { ellipseOnCloth(pk.hx, pk.hy, HOLE_R + 6, -H_RAIL - 1, o.color, 2, o.glow); },
    poly(pts, o) {                                             // многоугольник на сукне (если весь перед камерой)
      const sp = pts.map(p => project(p[0], p[1], -0.5)); if (sp.some(q => !q)) return;
      oc.save(); oc.beginPath(); sp.forEach((q, i) => i ? oc.lineTo(q[0], q[1]) : oc.moveTo(q[0], q[1])); oc.closePath();
      if (o.fill) { oc.fillStyle = o.fill; oc.fill(); }
      if (o.color) { oc.lineWidth = o.width || 1.5; oc.strokeStyle = o.color; oc.stroke(); }
      oc.restore();
    },
    label(x, y, text, o) {
      const p = project(x, y, -0.5); if (!p) return;
      oc.save(); oc.font = `400 ${o.size || 11}px ${LOOK.font}`; oc.textAlign = 'center'; oc.textBaseline = 'middle';
      oc.fillStyle = o.color; oc.shadowColor = 'rgba(0,0,0,.8)'; oc.shadowBlur = 4;
      if (o.spacing) oc.letterSpacing = o.spacing + 'px';
      const hw = oc.measureText(text).width / 2 + 6;          // не вылезать за край кадра
      oc.fillText(text, Math.max(hw, Math.min(cssW - hw, p[0])), p[1] + (o.dy || 0)); oc.restore();
    }
  };
  function ellipseOnCloth(x, y, r, z, color, width, glow) {
    oc.save(); oc.lineWidth = width; oc.strokeStyle = color; if (glow) { oc.shadowColor = color; oc.shadowBlur = 8; }
    oc.beginPath(); let started = false;
    for (let i = 0; i <= 40; i++) {
      const a = 2 * Math.PI * i / 40, p = project(x + Math.cos(a) * r, y + Math.sin(a) * r, z);
      if (!p) { started = false; continue; }
      if (!started) { oc.moveTo(p[0], p[1]); started = true; } else oc.lineTo(p[0], p[1]);
    }
    oc.stroke(); oc.restore();
  }
  function drawOverlay() {
    oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, ovc.width, ovc.height);
    oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawZoneWith(pen3d);
    const b = gameState.selectedBall;
    if (b && b.active && !gameState.ballsMoving && myAction() && aimPhase()) {
      if (gameState.phase === 'place') { oc.save(); oc.setLineDash([6, 5]); oc.lineDashOffset = -performance.now() / 50; ellipseOnCloth(b.x, b.y, R + 9, -0.5, `rgba(${LOOK.sel},.9)`, 2, true); oc.restore(); }
      else ellipseOnCloth(b.x, b.y, R + 9, -0.5, `rgba(${LOOK.sel},.75)`, 1.6, true);
    }
    drawRulesWith(pen3d);
    drawAimWith(pen3d);
  }

  // ---- ввод: прицел, высота камеры, приближение, выбор битка ----
  // точка на плоскости центров шаров под точкой экрана
  function rayTable(px, py) {
    const [o, d] = ray(px, py);
    if (!(d[2] > 1e-6)) return null;
    const t = (-R - o[2]) / d[2];
    return { x: o[0] + d[0] * t, y: o[1] + d[1] * t };
  }
  function bindInput() {
    const pts = new Map(); let drag = false, x0 = 0, y0 = 0, lastX = 0, lastY = 0, pinch0 = 0, dist0 = 0, hand = null;
    const local = e => { const r = ovc.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    ovc.addEventListener('pointerdown', e => {
      resumeAudio();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); capture(ovc, e);
      pts.set(e.pointerId, local(e));
      if (pts.size === 2) { const [a, c] = [...pts.values()]; pinch0 = Math.hypot(a[0] - c[0], a[1] - c[1]); dist0 = camSet().dist; drag = true; hand = null; handDrag = null; return; }
      [x0, y0] = local(e); lastX = x0; lastY = y0; drag = false; hand = null;
      // установка битка: от шара — тянем его, по зоне — ставим в точку касания; вне зоны — это уже прицел
      if (handPlacing() && !cam.userOver) {
        const t = rayTable(x0, y0), cb = gameState.selectedBall, sp = cb && project(cb.x, cb.y, -R);
        const rp = sp ? R * (cssH / 2) / Math.tan(FOV / 2) / sp[2] : 0;
        const onCue = !!sp && Math.hypot(sp[0] - x0, sp[1] - y0) < Math.max(rp * 1.6, 22);
        if (t && handStart(t, onCue)) hand = { moved: false };
      }
    });
    ovc.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const p = local(e); pts.set(e.pointerId, p);
      if (pts.size >= 2) {
        const [a, c] = [...pts.values()], d = Math.hypot(a[0] - c[0], a[1] - c[1]);
        if (pinch0 > 10) camSet().dist = Math.max(420, Math.min(3400, dist0 * pinch0 / Math.max(10, d)));
        return;
      }
      if (!drag && Math.abs(p[0] - x0) + Math.abs(p[1] - y0) > 6) drag = true;
      if (hand) {                                              // биток едет по столу за пальцем; камера стоит
        if (drag) { const t = rayTable(p[0], p[1]); if (t) handMove(t); }
        return;
      }
      if (!drag) return;
      const dx = p[0] - lastX, dy = p[1] - lastY; lastX = p[0]; lastY = p[1];
      if (!gameState.ballsMoving && myAction() && gameState.selectedBall && aimPhase()) { gameState.aimAngle += dx * 0.0045; aimChanged(); }
      const c = camSet(); c.pitch = Math.max(0.06, Math.min(1.35, c.pitch + dy * 0.004));
    });
    // палец убрали: после щипка оставшийся палец продолжает от своего места (иначе прицел прыгнет)
    const lift = e => {
      const p = pts.get(e.pointerId); pts.delete(e.pointerId);
      if (pts.size === 1) { const q = pts.values().next().value; lastX = q[0]; lastY = q[1]; pinch0 = 0; }
      return p;
    };
    ovc.addEventListener('pointerup', e => {
      if (!pts.has(e.pointerId)) return;
      const p = lift(e);
      if (hand) { hand = null; handEnd(); return; }
      if (pts.size > 0 || drag) return;
      tap(p[0], p[1]);
    });
    ovc.addEventListener('pointercancel', e => { if (pts.has(e.pointerId)) lift(e); if (hand) { hand = null; handEnd(); } });
    ovc.addEventListener('wheel', e => { e.preventDefault(); const c = camSet(); c.dist = Math.max(420, Math.min(3400, c.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
    ovc.addEventListener('contextmenu', e => e.preventDefault());
    $('btn-cam').onclick = e => { e.currentTarget.blur(); cam.userOver = !cam.userOver; };
  }
  // шар, в который луч попал первым (видимый); если мимо всех — ближайший к лучу в пределах допуска
  function rayBall(px, py, ok) {
    const [o, d] = ray(px, py);
    let hit = null, ht = Infinity, near = null, nd = (R * 1.6) * (R * 1.6);
    for (const b of balls) {
      if (!b.active || (ok && !ok(b))) continue;
      const cx = b.x - o[0], cy = b.y - o[1], cz = -R - o[2], t = cx * d[0] + cy * d[1] + cz * d[2];
      if (t <= 0) continue;
      const qx = cx - d[0] * t, qy = cy - d[1] * t, qz = cz - d[2] * t, q2 = qx * qx + qy * qy + qz * qz;
      if (q2 < R * R) { const te = t - Math.sqrt(R * R - q2); if (te < ht) { ht = te; hit = b; } }
      else if (q2 < nd) { nd = q2; near = b; }
    }
    return hit || near;
  }
  // тап: по шару — выбрать биток (или шар на полку), по сукну — направить прицел в эту точку
  function tap(px, py) {
    if (gameState.ballsMoving || !myAction()) return;
    if (gameState.phase === 'pick') { const b = rayBall(px, py, canPickBall); if (b) pickTap(b); return; }
    if (!aimPhase()) return;
    const best = rayBall(px, py), sb = gameState.selectedBall;
    if (best && best === sb && gameState.phase === 'place') { handMode = 'place'; return; }   // тап по битку в руке — переставить
    if (best && best !== sb) {
      if (canChooseCue(best)) { gameState.selectedBall = best; setStatus('Цельтесь'); return; }
      if (sb) aimAtPoint(best.x, best.y, true);              // этим шаром бить нельзя — просто целимся в него
      return;
    }
    const t = rayTable(px, py);
    if (t && sb && Math.hypot(t.x - sb.x, t.y - sb.y) > R) aimAtPoint(t.x, t.y, false);
  }

  return {
    available: () => init() || lost,
    show(on) {
      shown = on && (init() || lost);                        // контекст потерян — покажем, когда вернётся
      if (!glc) return;
      glc.hidden = ovc.hidden = $('btn-cam').hidden = !shown;
      cam.eye = null;                                          // камера встанет на место без «пролёта»
    },
    resize(w, h) {
      cssW = w; cssH = h;
      if (!glc) return;
      for (const c of [glc, ovc]) { c.style.width = w + 'px'; c.style.height = h + 'px'; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    },
    render(dt) { if (shown) frame(dt); },
    project: (x, y, z) => project(x, y, z === undefined ? -R : z),   // мир → экран (для проверок)
    // направления «вправо» и «вверх» экрана на плоскости стола (для стрелок при установке битка)
    screenAxes() {
      const n = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      return { r: n(camS[0], camS[1]), u: n(camF[0], camF[1]) };
    },
    get camera() { return cam; }
  };
})();
