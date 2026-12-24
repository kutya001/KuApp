'use strict';
// === ГРАФИКА ===
// Статичный стол (дерево, резина, сукно, лузы, свет ламп) рисуется один раз в буфер;
// каждый кадр — только тени, шары, кий и прицел.
function tableTransform(c) {
  const k = scale * dpr;
  if (vertical) c.setTransform(0, -k, k, 0, 0, FULL_W * k);   // x стола → вверх экрана, y стола → вправо
  else c.setTransform(k, 0, 0, k, 0, 0);
  c.translate(RAIL_W, RAIL_W);
}
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function roundRectPath(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function polyPath(c, pts) { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); }
const shade = (rgb, k) => [Math.min(255, rgb[0] * k), Math.min(255, rgb[1] * k), Math.min(255, rgb[2] * k)];

let tableLayer = null, tableKey = '';
function ensureTableLayer() {
  const key = canvas.width + 'x' + canvas.height + (vertical ? 'v' : 'h') + currentThemeIndex;
  if (tableLayer && tableKey === key) return;
  if (!tableLayer) tableLayer = document.createElement('canvas');
  tableLayer.width = canvas.width; tableLayer.height = canvas.height;
  const c = tableLayer.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0b0d14'; c.fillRect(0, 0, tableLayer.width, tableLayer.height);
  tableTransform(c);
  drawStaticTable(c);
  tableKey = key;
}

// Брус рамы: скруглённый профиль + волокна дерева вдоль бруса
function drawWoodRail(c, r, rand) {
  c.save();
  polyPath(c, r.poly); c.clip();
  const g = r.horiz ? c.createLinearGradient(0, r.a, 0, r.b) : c.createLinearGradient(r.a, 0, r.b, 0);
  g.addColorStop(0, '#2a0e05'); g.addColorStop(0.1, '#55200b'); g.addColorStop(0.42, '#7d3616');
  g.addColorStop(0.72, '#6b2b10'); g.addColorStop(0.92, '#471807'); g.addColorStop(1, '#240b03');
  c.fillStyle = g; c.fillRect(-RAIL_W - 20, -RAIL_W - 20, TABLE_W + 2 * RAIL_W + 40, TABLE_H + 2 * RAIL_W + 40);
  const len = (r.horiz ? TABLE_W : TABLE_H) + 2 * RAIL_W;
  const lo = Math.min(r.a, r.b), hi = Math.max(r.a, r.b);
  for (let i = 0; i < 54; i++) {
    const base = lo + (hi - lo) * rand();
    const a1 = 2 + rand() * 7, l1 = 260 + rand() * 900, p1 = rand() * 6.28;
    const a2 = 0.4 + rand() * 2.2, l2 = 50 + rand() * 120, p2 = rand() * 6.28;
    c.beginPath();
    for (let u = -RAIL_W; u <= len - RAIL_W + 40; u += 36) {
      const v = base + a1 * Math.sin(u / l1 + p1) + a2 * Math.sin(u / l2 + p2);
      if (r.horiz) { if (u === -RAIL_W) c.moveTo(u, v); else c.lineTo(u, v); }
      else { if (u === -RAIL_W) c.moveTo(v, u); else c.lineTo(v, u); }
    }
    const dark = rand() < 0.72;
    c.strokeStyle = dark ? `rgba(28,8,2,${0.07 + rand() * 0.17})` : `rgba(255,196,150,${0.025 + rand() * 0.05})`;
    c.lineWidth = 0.8 + rand() * (dark ? 5 : 3);
    c.stroke();
  }
  // лак: блики ламп на длинных брусах
  if (r.horiz) {
    const yMid = (r.a + r.b) / 2;
    for (const L of LAMPS) {
      c.save(); c.translate(L.x, yMid); c.scale(1, 0.16);
      const lg = c.createRadialGradient(0, 0, 0, 0, 0, 320);
      lg.addColorStop(0, 'rgba(255,236,210,.20)'); lg.addColorStop(1, 'rgba(255,236,210,0)');
      c.fillStyle = lg; c.fillRect(-320, -320, 640, 640); c.restore();
    }
  }
  c.restore();
}
// Перламутровая прицельная метка
function drawMarker(c, x, y) {
  const g = c.createRadialGradient(x - 2.5, y - 2.5, 0.5, x, y, 9);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#e7e2d6'); g.addColorStop(1, '#a89f8c');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, 8.5, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(20,6,0,.55)'; c.lineWidth = 1.5; c.stroke();
}
// Многоугольник резины борта: от торца губки 1 по носу до губки 2 и назад по дереву
function cushionPolygon(sec) {
  const rw = NOSE_R, n = sec.n, a = sec.a, b = sec.b;
  const nose0 = [a.j[0] + n[0] * rw, a.j[1] + n[1] * rw];
  const toWood = p => { const dn = (p[0] - nose0[0]) * n[0] + (p[1] - nose0[1]) * n[1]; return [p[0] - n[0] * (dn + CUSHION_W), p[1] - n[1] * (dn + CUSHION_W)]; };
  const pts = [];
  const pA0 = [a.j[0] + a.f[0] * a.L + a.c[0] * rw, a.j[1] + a.f[1] * a.L + a.c[1] * rw];
  pts.push(toWood(pA0), pA0);
  const arc = (j, from, to) => {
    let a0 = Math.atan2(from[1], from[0]), a1 = Math.atan2(to[1], to[0]), d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    for (let i = 0; i <= 8; i++) { const an = a0 + d * i / 8; pts.push([j[0] + Math.cos(an) * rw, j[1] + Math.sin(an) * rw]); }
  };
  arc(a.j, a.c, n);
  arc(b.j, n, b.c);
  const pB0 = [b.j[0] + b.f[0] * b.L + b.c[0] * rw, b.j[1] + b.f[1] * b.L + b.c[1] * rw];
  pts.push(pB0, toWood(pB0));
  return { pts, nose0 };
}
function drawStaticTable(c) {
  const W = TABLE_W, H = TABLE_H, CW = CUSHION_W, RW = RAIL_W;
  const cloth = hexRgb(themes[currentThemeIndex].cloth);
  const rand = rng(20261022);

  // 1) Деревянная рама — четыре бруса «на ус»
  c.save();
  roundRectPath(c, -RW, -RW, W + 2 * RW, H + 2 * RW, 64); c.clip();
  [
    { poly: [[-RW, -RW], [W + RW, -RW], [W + CW, -CW], [-CW, -CW]], horiz: true, a: -RW, b: -CW },
    { poly: [[-RW, H + RW], [W + RW, H + RW], [W + CW, H + CW], [-CW, H + CW]], horiz: true, a: H + RW, b: H + CW },
    { poly: [[-RW, -RW], [-CW, -CW], [-CW, H + CW], [-RW, H + RW]], horiz: false, a: -RW, b: -CW },
    { poly: [[W + RW, -RW], [W + CW, -CW], [W + CW, H + CW], [W + RW, H + RW]], horiz: false, a: W + RW, b: W + CW }
  ].forEach(r => drawWoodRail(c, r, rand));
  // стыки брусов «на ус»
  c.strokeStyle = 'rgba(15,4,0,.5)'; c.lineWidth = 2;
  [[-RW, -RW, -CW, -CW], [W + RW, -RW, W + CW, -CW], [-RW, H + RW, -CW, H + CW], [W + RW, H + RW, W + CW, H + CW]]
    .forEach(([x1, y1, x2, y2]) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); });
  c.restore();
  roundRectPath(c, -RW + 2, -RW + 2, W + 2 * RW - 4, H + 2 * RW - 4, 62);
  c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.55)'; c.stroke();
  roundRectPath(c, -RW + 7, -RW + 7, W + 2 * RW - 14, H + 2 * RW - 14, 58);
  c.lineWidth = 2; c.strokeStyle = 'rgba(255,200,160,.10)'; c.stroke();

  // прицельные метки (перламутр)
  const mOff = CW + (RW - CW) * 0.5;
  for (let i = 1; i < 8; i++) { if (i === 4) continue; const x = W * i / 8; drawMarker(c, x, -mOff); drawMarker(c, x, H + mOff); }
  for (let i = 1; i < 4; i++) { const y = H * i / 4; drawMarker(c, -mOff, y); drawMarker(c, W + mOff, y); }

  // 2) Кожаная окантовка луз и латунные накладки
  for (const p of pockets) {
    const g = c.createRadialGradient(p.hx, p.hy, HOLE_R * 0.9, p.hx, p.hy, HOLE_R + 30);
    g.addColorStop(0, '#0d0704'); g.addColorStop(0.35, '#3a2214'); g.addColorStop(0.75, '#2a160b'); g.addColorStop(1, 'rgba(25,10,4,0)');
    c.fillStyle = g; c.beginPath(); c.arc(p.hx, p.hy, HOLE_R + 30, 0, Math.PI * 2); c.fill();
    const ang = Math.atan2(p.ay, p.ax), span = p.corner ? 1.15 : 1.0;
    const bg = c.createLinearGradient(p.hx - 60, p.hy - 60, p.hx + 60, p.hy + 60);
    bg.addColorStop(0, '#fff1b8'); bg.addColorStop(0.35, '#d9a93c'); bg.addColorStop(0.7, '#8a5f12'); bg.addColorStop(1, '#e8c060');
    c.strokeStyle = bg; c.lineWidth = 11; c.lineCap = 'round';
    c.beginPath(); c.arc(p.hx, p.hy, HOLE_R + 26, ang - span, ang + span); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2;
    c.beginPath(); c.arc(p.hx, p.hy, HOLE_R + 23, ang - span * 0.9, ang + span * 0.9); c.stroke();
  }

  // 3) Сукно игрового поля и створов луз
  // полки луз обходим в ту же сторону, что и прямоугольник поля, — иначе при 'nonzero' пересечение станет дырой
  const orient = pts => {
    let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return a >= 0 ? pts : pts.slice().reverse();
  };
  const mouths = pockets.map(p => orient(p.mouth));
  const clothPath = () => {
    c.beginPath(); c.rect(0, 0, W, H);
    for (const m of mouths) { c.moveTo(m[0][0], m[0][1]); for (let i = 1; i < m.length; i++) c.lineTo(m[i][0], m[i][1]); c.closePath(); }
  };
  c.fillStyle = rgba(cloth); clothPath(); c.fill('nonzero');
  c.save(); clothPath(); c.clip('nonzero');
  // свет трёх ламп
  c.globalCompositeOperation = 'lighter';
  for (const L of LAMPS) {
    c.save(); c.translate(L.x, L.y); c.scale(1.25, 1);
    const lg = c.createRadialGradient(0, 0, 0, 0, 0, 640);
    lg.addColorStop(0, 'rgba(255,244,214,.13)'); lg.addColorStop(0.55, 'rgba(255,244,214,.05)'); lg.addColorStop(1, 'rgba(255,244,214,0)');
    c.fillStyle = lg; c.fillRect(-700, -700, 1400, 1400); c.restore();
  }
  c.globalCompositeOperation = 'source-over';
  // края поля в тени бортов
  const edge = (x0, y0, x1, y1) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,.34)'); g.addColorStop(1, 'rgba(0,0,0,0)'); return g; };
  c.fillStyle = edge(0, 0, 0, 240); c.fillRect(-60, -60, W + 120, 300);
  c.fillStyle = edge(0, H, 0, H - 240); c.fillRect(-60, H - 240, W + 120, 300);
  c.fillStyle = edge(0, 0, 240, 0); c.fillRect(-60, -60, 300, H + 120);
  c.fillStyle = edge(W, 0, W - 240, 0); c.fillRect(W - 240, -60, 300, H + 120);
  // фактура сукна — мелкий шум в пикселях экрана
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = c.createPattern(noiseTile(), 'repeat'); c.globalAlpha = 0.5;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore();
  // отметки: центральная, задняя, передняя; линия дома
  c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 2.2;
  c.beginPath(); c.moveTo(HOUSE_X, 0); c.lineTo(HOUSE_X, H); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.5)';
  [HOUSE_X, W / 2, BACK_SPOT_X].forEach(x => { c.beginPath(); c.arc(x, H / 2, 4.5, 0, Math.PI * 2); c.fill(); });
  // тень от носа резины на сукне
  for (const s of cushionSections) {
    const n = s.n, a = [s.a.j[0] + n[0] * NOSE_R, s.a.j[1] + n[1] * NOSE_R], b = [s.b.j[0] + n[0] * NOSE_R, s.b.j[1] + n[1] * NOSE_R];
    const g = c.createLinearGradient(a[0], a[1], a[0] + n[0] * 22, a[1] + n[1] * 22);
    g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    polyPath(c, [a, b, [b[0] + n[0] * 22, b[1] + n[1] * 22], [a[0] + n[0] * 22, a[1] + n[1] * 22]]); c.fill();
  }
  c.restore();

  // 4) Провалы луз и сетка
  for (const p of pockets) {
    const g = c.createRadialGradient(p.hx - p.ax * 6, p.hy - p.ay * 6, 4, p.hx, p.hy, HOLE_R + 3);
    g.addColorStop(0, '#000000'); g.addColorStop(0.7, '#050302'); g.addColorStop(1, '#1d120a');
    c.fillStyle = g; c.beginPath(); c.arc(p.hx, p.hy, HOLE_R + 3, 0, Math.PI * 2); c.fill();
    c.save(); c.beginPath(); c.arc(p.hx, p.hy, HOLE_R, 0, Math.PI * 2); c.clip();
    c.strokeStyle = 'rgba(150,110,70,.16)'; c.lineWidth = 1.6;
    for (let k = -60; k <= 60; k += 11) {
      c.beginPath(); c.moveTo(p.hx + k - 60, p.hy - 60); c.lineTo(p.hx + k + 60, p.hy + 60); c.stroke();
      c.beginPath(); c.moveTo(p.hx + k + 60, p.hy - 60); c.lineTo(p.hx + k - 60, p.hy + 60); c.stroke();
    }
    c.restore();
  }

  // 5) Резина бортов, обтянутая сукном
  for (const s of cushionSections) {
    const { pts, nose0 } = cushionPolygon(s), n = s.n;
    const g = c.createLinearGradient(nose0[0] - n[0] * CW, nose0[1] - n[1] * CW, nose0[0], nose0[1]);
    g.addColorStop(0, rgba(shade(cloth, 0.45))); g.addColorStop(0.55, rgba(shade(cloth, 0.78)));
    g.addColorStop(0.86, rgba(shade(cloth, 1.08))); g.addColorStop(1, rgba(shade(cloth, 0.9)));
    c.fillStyle = g; polyPath(c, pts); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.4; c.stroke();
    // блик на носу резины
    const a = [s.a.j[0] + n[0] * (NOSE_R - 3), s.a.j[1] + n[1] * (NOSE_R - 3)], b = [s.b.j[0] + n[0] * (NOSE_R - 3), s.b.j[1] + n[1] * (NOSE_R - 3)];
    c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  }
}

// Шум для фактуры сукна (в пикселях экрана)
let noiseCanvas = null;
function noiseTile() {
  if (noiseCanvas) return noiseCanvas;
  noiseCanvas = document.createElement('canvas'); noiseCanvas.width = noiseCanvas.height = 128;
  const c = noiseCanvas.getContext('2d'), img = c.createImageData(128, 128), d = img.data, rnd = rng(77);
  for (let i = 0; i < d.length; i += 4) {
    const v = rnd(), light = v > 0.5;
    d[i] = d[i + 1] = d[i + 2] = light ? 255 : 0;
    d[i + 3] = Math.floor(Math.abs(v - 0.5) * 2 * 26);
  }
  c.putImageData(img, 0, 0);
  return noiseCanvas;
}

// === СПРАЙТЫ ШАРОВ, БЛИКОВ И ТЕНЕЙ ===
let spriteCache = {}, spriteKey = '';
let hlSprite = null, shSprite = null;
function makeFxSprites() {
  if (hlSprite) return;
  hlSprite = document.createElement('canvas'); hlSprite.width = hlSprite.height = 64;
  let c = hlSprite.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(255,255,255,.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  shSprite = document.createElement('canvas'); shSprite.width = shSprite.height = 64;
  c = shSprite.getContext('2d'); g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
}
// Тело шара считается попиксельно: свет ламп сверху, затемнение к краю, отражение сукна снизу
// zoom — во сколько раз крупнее обычного нужен спрайт (лупа рисует шары резкими, а не растянутыми)
let spriteZoom = 1;
function ballSprite(cue, zoom) {
  zoom = zoom || 1;
  const key = (R * scale * dpr).toFixed(2) + ':' + currentThemeIndex;
  if (key !== spriteKey) { spriteCache = {}; spriteKey = key; }
  const rpx = R * scale * dpr * zoom;
  const k = (cue ? 'cue' : 'obj') + zoom;
  if (spriteCache[k]) return spriteCache[k];
  const S = Math.ceil(rpx * 2 + 4), cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'), img = c.createImageData(S, S), d = img.data;
  const base = cue ? [250, 196, 40] : [246, 241, 226];
  const cloth = hexRgb(themes[currentThemeIndex].cloth);
  const cc = S / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = (x + 0.5 - cc) / rpx, py = (y + 0.5 - cc) / rpx, r2 = px * px + py * py;
    const cov = Math.max(0, Math.min(1, rpx - Math.sqrt(r2) * rpx + 0.5));
    if (cov <= 0) continue;
    const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));
    const diff = 0.26 + 0.74 * Math.pow(nz, 0.8);
    const rim = Math.pow(1 - nz, 2.4);
    const i = (y * S + x) * 4;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.min(255, base[ch] * diff * (1 - 0.4 * rim) + cloth[ch] * rim * 0.65);
    d[i + 3] = Math.round(255 * cov);
  }
  c.putImageData(img, 0, 0);
  spriteCache[k] = { cv, S };
  return spriteCache[k];
}
