'use strict';
/* ─── Сцена ─── */
const View = { cv: null, ctx: null, dpr: 1, cssW: 0, cssH: 0, scale: 1, viewW: 360, viewH: 640, top: 0, birdSX: 90, stars: [], streaks: [], cache: new Map() };
function viewSetup(cv) { View.cv = cv; View.ctx = cv.getContext('2d'); }
function viewResize(cssW, cssH) {
  const cv = View.cv;
  View.dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
  cv.width = Math.max(1, Math.round(cssW * View.dpr)); cv.height = Math.max(1, Math.round(cssH * View.dpr));
  View.cache.clear();                       // готовые картинки — под текущий размер
  View.cssW = cssW; View.cssH = cssH;
  const port = cssH > cssW, land = port ? Math.min(132, cssH * 0.17) : cssH * 0.12;      // высота земли на экране: место для пальца
  View.scale = Math.min((cssH - land) / FE.GROUND_Y, cssW / MIN_VIEW);
  View.viewW = cssW / View.scale; View.viewH = cssH / View.scale;
  View.top = (port || cssH > 560 ? 54 : 0) / View.scale;    // кроме телефона лёжа, сверху строка с названием и паузой — счёт под ней
  View.birdSX = Math.max(View.viewW * 0.24, Math.min(View.viewW - MAX_AHEAD, View.viewW * 0.3));
  // звёзды — в координатах экрана, с параллаксом
  let s = 12345;
  const r = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  View.stars = [];
  const wide = Math.max(1, View.viewW / 400);
  for (let i = 0; i < 55 * wide; i++) View.stars.push({ x: r() * View.viewW, y: r() * FE.GROUND_Y * 0.85, size: r() * 1.6 + 0.6, depth: 0.05 + r() * 0.12, tw: r() * TAU });
  View.streaks = [];
  for (let i = 0; i < 22 * wide; i++) View.streaks.push({ x: r() * View.viewW, y: r() * FE.GROUND_Y, len: 14 + r() * 26, sp: 0.7 + r() * 0.6 });
}

/* ─── Готовые картинки: небо, дали, земля, трубы, крупные цифры ───
 * Градиенты и свечение рисуются один раз на размер поля и тему, в кадре — только drawImage. */
const FAR_T = 520, GROUND_T = 48, PIPE_M = 14;       // период далей и земли; поле под свечение трубы
function cached(key, w, h, paint, q) {               // w, h — в единицах мира, q — доля чёткости
  let c = View.cache.get(key);
  if (!c) {
    const sc = View.scale * View.dpr * (q || 1);
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * sc)); c.height = Math.max(1, Math.ceil(h * sc));
    const g = c.getContext('2d'); g.scale(sc, sc);
    paint(g);
    c.ww = c.width / sc; c.wh = c.height / sc;       // точный размер в единицах мира
    if (View.cache.size > 90) View.cache.clear();
    View.cache.set(key, c);
  }
  return c;
}
const mixHex = (a, b, k) => { const p = hexRgb(a), q = hexRgb(b); return 'rgb(' + p.map((v, i) => Math.round(v + (q[i] - v) * k)).join(',') + ')'; };

// небо: градиент темы, светило и зарево у горизонта
function skyPic(i) {
  if (ORIG) return oSky(i);
  const t = THEMES[i], W = View.viewW, H = FE.WORLD_H;
  return cached('sky' + i, W, H, g => {
    let gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, t.bg1); gr.addColorStop(1, t.bg2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    gr = g.createRadialGradient(W * 0.5, FE.GROUND_Y + 40, 20, W * 0.5, FE.GROUND_Y + 40, 380);
    gr.addColorStop(0, rgba(t.pipe, 0.26)); gr.addColorStop(1, rgba(t.pipe, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const mx = W * 0.8, my = 84, r = 27;
    gr = g.createRadialGradient(mx, my, r * 0.8, mx, my, r * 4);
    gr.addColorStop(0, rgba(t.moon, 0.2)); gr.addColorStop(1, rgba(t.moon, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    gr = g.createLinearGradient(mx - r, my - r, mx + r, my + r);
    gr.addColorStop(0, rgba(t.moon, 0.5)); gr.addColorStop(1, rgba(t.moon, 0.14)); g.fillStyle = gr;
    g.beginPath(); g.arc(mx, my, r, 0, TAU); g.fill();
    g.fillStyle = rgba(t.bg1, 0.16);
    for (const [x, y, k] of [[-8, -5, 5.5], [7, 7, 7], [9, -10, 3], [-6, 11, 3]]) { g.beginPath(); g.arc(mx + x, my + y, k, 0, TAU); g.fill(); }
  });
}
// дали: два слоя с повтором через FAR_T; near — ближний. Вид зависит от темы: холмы, горы или город
function farPic(i, near) {
  if (ORIG) return oFar(i, near);
  const t = THEMES[i], H = 250;
  return cached('far' + i + near, FAR_T + 3, H, g => {
    const top = mixHex(t.bg2, t.pipe, near ? 0.2 : 0.11), low = mixHex(t.bg1, t.pipe, near ? 0.05 : 0.04);
    const gr = g.createLinearGradient(0, near ? 110 : 40, 0, H);
    gr.addColorStop(0, top); gr.addColorStop(1, low); g.fillStyle = gr;
    if (t.far === 'city') {
      let s = near ? 77 : 31;
      const r = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
      const lit = rgba(t.cap, near ? 0.42 : 0.22);
      for (let x = 0; x < FAR_T;) {
        const w = Math.min(FAR_T - x, 26 + r() * 34), h = near ? 40 + r() * 85 : 95 + r() * 110, mast = r() > 0.7, seed = s;
        for (const dx of [0, FAR_T]) {
          s = seed;
          g.fillStyle = gr; g.fillRect(x + dx, H - h, w - (near ? 3 : 0), h);
          if (mast) g.fillRect(x + dx + w / 2 - 1, H - h - 16, 2, 16);
          g.fillStyle = lit;
          for (let wy = H - h + 8; wy < H - 12; wy += 11) for (let wx = 5; wx < w - 9; wx += 8) if (r() > 0.68) g.fillRect(x + dx + wx, wy, 3.4, 4.6);
        }
        x += w;
      }
      return;
    }
    const peaks = t.far === 'peaks', tri = v => Math.abs(((v % 1) + 1) % 1 * 2 - 1);
    const line = x => {
      const u = x / FAR_T;
      if (peaks) return near ? 150 + 46 * tri(u * 5 + 0.2) + 9 * tri(u * 11) : 60 + 80 * tri(u * 3) + 16 * tri(u * 7 + 0.3);
      return near ? 172 + 24 * Math.sin(u * TAU * 2 + 1) + 12 * Math.sin(u * TAU * 5) : 112 + 34 * Math.sin(u * TAU * 3) + 18 * Math.sin(u * TAU * 5 + 2);
    };
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= FAR_T + 4; x += 2) g.lineTo(x, line(x));
    g.lineTo(FAR_T + 4, H); g.closePath(); g.fill();
    g.beginPath();
    for (let x = 0; x <= FAR_T + 4; x += 2) g.lineTo(x, line(x) + 0.8);
    g.strokeStyle = rgba(t.pipe, near ? 0.3 : 0.16); g.lineWidth = 1.6; g.stroke();
  });
}
function groundPic(i) {
  if (ORIG) return oGround(i);
  const t = THEMES[i], H = View.viewH - FE.GROUND_Y + 10, W = View.viewW + GROUND_T * 2 + 2;       // запас — на тряску
  return cached('ground' + i, W, H + 10, g => {
    g.translate(0, 10);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, mixHex(t.bg2, t.pipe, 0.2)); gr.addColorStop(0.35, mixHex(t.bg1, t.pipe, 0.07)); gr.addColorStop(1, t.bg1);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // плиты в два ряда со сдвигом
    g.strokeStyle = rgba(t.pipe, 0.16); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, 32); g.lineTo(W, 32);
    for (let x = 0; x <= W; x += GROUND_T) { g.moveTo(x + 1, 13); g.lineTo(x + 1, 32); g.moveTo(x + 1 + GROUND_T / 2, 32); g.lineTo(x + 1 + GROUND_T / 2, H); }
    g.stroke();
    // светящаяся кромка с зубцами
    g.fillStyle = rgba(t.pipe, 0.3);
    for (let x = -GROUND_T; x < W; x += 12) { g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 12, 4); g.lineTo(x + 8, 12); g.lineTo(x - 4, 12); g.closePath(); g.fill(); }
    g.shadowColor = t.pipe; g.shadowBlur = 9 * View.scale * View.dpr; g.fillStyle = t.pipe; g.fillRect(-20, 0, W + 40, 3.5); g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, W, 1.1);
  });
}
// труба: ствол во всю высоту (показываем нужную часть) и колпак — цилиндры со светом слева
function roundShade(g, color, x, w) {
  const gr = g.createLinearGradient(x, 0, x + w, 0);
  gr.addColorStop(0, mixHex(color, '#041018', 0.42)); gr.addColorStop(0.1, mixHex(color, '#041018', 0.08));
  gr.addColorStop(0.24, mixHex(color, '#ffffff', 0.55)); gr.addColorStop(0.36, color);
  gr.addColorStop(0.68, mixHex(color, '#041018', 0.26)); gr.addColorStop(1, mixHex(color, '#041018', 0.62));
  return gr;
}
function trunkPic(i) {
  if (ORIG) return oTrunk(i);
  const t = THEMES[i], w = FE.PIPE_W;
  return cached('trunk' + i, w + PIPE_M * 2, FE.GROUND_Y, g => {
    g.shadowColor = rgba(t.pipe, 0.8); g.shadowBlur = 11 * View.scale * View.dpr;
    g.fillStyle = t.pipe; g.fillRect(PIPE_M, -40, w, FE.GROUND_Y + 80); g.shadowBlur = 0;
    g.fillStyle = roundShade(g, t.pipe, PIPE_M, w); g.fillRect(PIPE_M, -1, w, FE.GROUND_Y + 2);
  });
}
function capPic(i) {
  if (ORIG) return oCap(i);
  const t = THEMES[i], w = FE.CAP_W, h = FE.CAP_H, m = PIPE_M;
  return cached('cap' + i, w + m * 2, h + m * 2, g => {
    g.shadowColor = t.cap; g.shadowBlur = 11 * View.scale * View.dpr; g.fillStyle = t.cap;
    if (rrect(g, m, m, w, h, FE.CAP_R)) g.fill();
    g.shadowBlur = 0; g.fillStyle = roundShade(g, t.cap, m, w);
    if (rrect(g, m, m, w, h, FE.CAP_R)) g.fill();
    g.save(); if (rrect(g, m, m, w, h, FE.CAP_R)) g.clip();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(m, m, w, 2.4);
    g.fillStyle = 'rgba(4,10,24,.3)'; g.fillRect(m, m + h - 4, w, 4);
    g.restore();
  });
}
// крупная надпись со свечением и обводкой
function labelPic(text, size, color, glow, edge) {
  return cached('t' + [text, size, color, glow, edge].join('|'), text.length * size * 0.72 + 44, size * 1.3 + 34, g => {
    const x = (text.length * size * 0.72 + 44) / 2, y = (size * 1.3 + 34) / 2;
    g.font = `400 ${size}px 'Russo One','Rubik',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (edge) { g.lineWidth = edge; g.lineJoin = 'round'; g.strokeStyle = 'rgba(4,6,22,.75)'; g.strokeText(text, x, y); }
    g.shadowColor = glow; g.shadowBlur = size * 0.3 * View.scale * View.dpr; g.fillStyle = color; g.fillText(text, x, y);
  });
}
// Картинка один к одному, по целым точкам экрана (без пересчёта пикселей — в разы быстрее);
// x, y — левый верхний угол в единицах мира, cropH — показать только верхнюю часть этой высоты
function blit(ctx, c, x, y, cropH) {
  const m = ctx.getTransform(), k = m.a;
  const h = cropH == null ? c.height : Math.min(c.height, Math.ceil(cropH * k));
  if (h < 1) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(c, 0, 0, c.width, h, Math.round(m.e + x * k), Math.round(m.f + y * k), c.width, h);
  ctx.setTransform(m);
}
function putPic(ctx, c, x, y, z) { ctx.drawImage(c, x - c.ww * z / 2, y - c.wh * z / 2, c.ww * z, c.wh * z); }
// задний план одной темы: небо, поверх звёзд — дали с параллаксом
function backdrop(ctx, i, alpha) {
  ctx.globalAlpha = alpha;
  blit(ctx, skyPic(i), 0, 0);
}
function farLayers(ctx, i, alpha, scroll, W) {
  ctx.globalAlpha = alpha;
  for (const near of [0, 1]) {
    const c = farPic(i, near), k = near ? 0.34 : 0.14;
    for (let x = -12 - ((scroll * k) % FAR_T); x < W + 12; x += FAR_T) blit(ctx, c, x, FE.GROUND_Y - 248);
  }
  ctx.globalAlpha = 1;
}

// S — состояние для кадра (см. ui.js: frameState)
function drawScene(S) {
  const ctx = View.ctx, run = S.run;
  if (!ctx || !run || !View.cssW) return;
  const W = View.viewW, H = View.viewH, a = S.alpha;
  const sc = View.scale * View.dpr;
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';   // до save(): restore() вернёт именно это
  const th = THEMES[S.theme], camX = run.px + (run.x - run.px) * a;
  const bx = View.birdSX;
  // смена темы — плавная: под новой картинкой ещё видна прежняя
  const fading = S.themeFade < 1 && S.prevTheme !== S.theme, fade = fading ? S.themeFade : 1;
  if (fading) backdrop(ctx, S.prevTheme, 1);
  backdrop(ctx, S.theme, fade);
  ctx.globalAlpha = 1;                               // до save(): счёт и надписи — всегда непрозрачные
  ctx.save();
  if (S.shake > 0) ctx.translate(Math.sin(S.time * 71) * S.shake * 0.5, Math.cos(S.time * 87) * S.shake * 0.5);
  // звёзды
  const scroll = camX + S.readyScroll;
  if (!ORIG) for (const st of View.stars) {
    let x = (st.x - scroll * st.depth) % W; if (x < 0) x += W;
    ctx.globalAlpha = S.calm ? 0.45 : 0.3 + Math.sin(st.tw + S.time * 1.2) * 0.25;
    ctx.fillStyle = th.star;
    ctx.beginPath(); ctx.arc(x, st.y, st.size * 0.55, 0, TAU); ctx.fill();
  }
  if (fading) farLayers(ctx, S.prevTheme, 1, scroll, W);
  farLayers(ctx, S.theme, fade, scroll, W);
  // ветер (Хардкор): штрихи по направлению ветра
  if (S.windShow > 0.04) {
    ctx.strokeStyle = ORIG ? '#ffffff' : S.wind < 0 ? K.cyan : K.orange; ctx.lineWidth = ORIG ? 2.4 : 1.4; ctx.lineCap = 'round';
    const dir = S.wind < 0 ? -1 : 1;
    for (const st of View.streaks) {
      ctx.globalAlpha = Math.min(0.5, S.windShow * 0.6) * st.sp;
      ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(st.x + st.len * 0.35, st.y - dir * st.len); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // трубы
  for (const p of run.pipes) {
    const x = p.x - camX + bx;
    const far = Math.max(0, (x - bx - MAX_AHEAD) / GROW);                 // дальние трубы ещё за краем: выезжают сверху и снизу
    if (x + FE.CAP_W / 2 < -4 || x - FE.CAP_W / 2 > W + 4 || far >= 1) continue;
    const cy = p.pcy + (p.cy - p.pcy) * a;
    if (fading) pipe(ctx, x, cy, p, S.prevTheme, 1, far);
    pipe(ctx, x, cy, p, S.theme, fade, far);
    if (S.passFx && S.passFx.i === p.i) {             // пролёт: колпаки на миг вспыхивают
      ctx.globalAlpha = S.passFx.t * 0.55; ctx.fillStyle = '#fff';
      if (rrect(ctx, x - FE.CAP_W / 2, cy - p.g / 2 - FE.CAP_H, FE.CAP_W, FE.CAP_H, FE.CAP_R)) ctx.fill();
      if (rrect(ctx, x - FE.CAP_W / 2, cy + p.g / 2, FE.CAP_W, FE.CAP_H, FE.CAP_R)) ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  // земля
  const gy = FE.GROUND_Y;
  const gx = -(scroll % GROUND_T) - GROUND_T;
  for (const [i, al] of fading ? [[S.prevTheme, 1], [S.theme, fade]] : [[S.theme, 1]]) {
    const c = groundPic(i);
    ctx.globalAlpha = al; blit(ctx, c, gx, gy - 10);
  }
  ctx.globalAlpha = 1;
  // частицы и всплывающие числа (координаты мира)
  for (const q of S.parts) {
    const x = q.x - camX + bx, z = q.size * (0.35 + 0.65 * q.life);
    ctx.globalAlpha = Math.max(0, Math.min(1, q.life * 1.4)) * (q.dim || 1); ctx.fillStyle = q.color;
    if (ORIG) { const e = q.feather ? q.size * 1.2 : z; ctx.fillRect(x - e / 2, q.y - e / 2, e, e); continue; }
    ctx.beginPath();
    if (q.feather) ctx.ellipse(x, q.y, q.size * 1.25, q.size * 0.45, q.rot, 0, TAU); else ctx.arc(x, q.y, Math.max(0.3, z / 2), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // птица
  const by = run.py + (run.y - run.py) * a + S.bob;
  const rot = S.rot == null ? run.prot + (run.rot - run.prot) * a : S.rot;
  let alpha = 1;
  if (run.ghost > 0 && !run.dead) alpha = Math.sin(S.time * 38) > 0 ? 0.85 : 0.3;
  if (S.ringT > 0 && !(ORIG && S.state === 'ready')) {                                 // кольцо-подсказка до первого тапа / вспышка касания
    ctx.strokeStyle = S.ringColor; ctx.lineWidth = 2.5; ctx.globalAlpha = S.ringT;
    ctx.beginPath(); ctx.arc(bx, by, 26 + (1 - S.ringT) * 22, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  drawBird(ctx, S.skin, bx, by, rot, S.time, S.wing, alpha, S.stretch);
  for (const f of S.floats) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
    const grow = Math.min(1, (1 - f.life) * 7);
    putPic(ctx, ORIG ? oDigits(f.text, 24, f.color === K.red ? '#ff7a63' : '#ffffff') : labelPic(f.text, 26, f.color, f.color, 4), bx + f.dx, Math.max(24, by + f.dy), S.calm ? 1 : 0.5 + 0.5 * grow + 0.25 * Math.sin(Math.PI * grow));
  }
  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  ctx.restore();
  // вспышка удара
  if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.55})`; ctx.fillRect(0, 0, W, H); }
  // крупный счёт сверху по центру (не в левом верхнем углу)
  const sy = Math.max(62, View.top + 32), wy = 62 / View.scale;     // ветер — под кнопкой паузы
  if (S.state !== 'ready') {
    putPic(ctx, ORIG ? oDigits(String(run.score), 46, '#ffffff') : labelPic(String(run.score), 54, '#ffffff', th.pipe, 6), W / 2, sy, 1 + 0.28 * S.scorePop);
  }
  // ветер: стрелки справа сверху
  if (S.windShow > 0.1 && S.state !== 'ready') {
    const n = S.windShow > 0.66 ? 3 : S.windShow > 0.33 ? 2 : 1, up = S.wind < 0;
    if (ORIG) oPlate(ctx, W - 80, wy, 66, 48);
    else { ctx.fillStyle = 'rgba(4,6,22,.6)'; if (rrect(ctx, W - 80, wy, 66, 48, 10)) ctx.fill(); }   // подложка: видно и на трубе
    ctx.font = "600 12px 'Rubik',sans-serif"; ctx.textAlign = 'right'; ctx.fillStyle = ORIG ? INK : K.muted;
    ctx.fillText('ВЕТЕР', W - 20, wy + 11);
    ctx.font = "400 22px 'Russo One','Rubik',sans-serif"; ctx.fillStyle = ORIG ? (up ? '#1c6fa8' : '#b8481b') : up ? K.cyan : K.orange;
    if (!ORIG) { ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10; }
    ctx.fillText((up ? '↑' : '↓').repeat(n), W - 20, wy + 33); ctx.shadowBlur = 0; ctx.textAlign = 'center';
  }
  // смена темы
  if (S.banner && S.banner.life > 0) {
    ctx.globalAlpha = Math.min(1, S.banner.life * 2.5, (1 - S.banner.life) * 9);
    const dy = S.calm ? 0 : -14 * Math.pow(1 - Math.min(1, (1 - S.banner.life) * 7), 2);
    ctx.font = "400 17px 'Russo One','Rubik',sans-serif";
    const tw = ctx.measureText(S.banner.text).width + 28;
    if (ORIG) oPlate(ctx, W / 2 - tw / 2, sy + 40 + dy, tw, 32);
    else {
      ctx.fillStyle = 'rgba(4,6,22,.72)'; if (rrect(ctx, W / 2 - tw / 2, sy + 40 + dy, tw, 32, 10)) ctx.fill();
      ctx.strokeStyle = rgba(th.pipe, 0.5); ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.fillStyle = ORIG ? INK : th.pipe; ctx.fillText(S.banner.text, W / 2, sy + 57 + dy);
    ctx.globalAlpha = 1;
  }
  // «Приготовьтесь» с подсказкой до первого тапа
  if (S.state === 'ready' && ORIG) {
    oText(ctx, 'ПРИГОТОВЬТЕСЬ!', W / 2, 132, "400 31px 'Russo One','Rubik',sans-serif", '#ffffff', 7);
    ctx.font = "600 14.5px 'Rubik',sans-serif";
    const tw = Math.max(...S.readyLines.map(l => ctx.measureText(l).width)) + 26;
    oPlate(ctx, W / 2 - tw / 2, 160, tw, 52); ctx.fillStyle = INK;
    S.readyLines.forEach((l, i) => ctx.fillText(l, W / 2, 176 + i * 20));
    oTapHint(ctx, W / 2, FE.START_Y + 62, S.calm ? 1 : S.time);
    oText(ctx, S.tapText, W / 2, FE.START_Y + 118, "700 16px 'Rubik',sans-serif", '#ffffff', 5);
  } else if (S.state === 'ready') {
    const cy = 150;
    ctx.shadowColor = th.pipe; ctx.shadowBlur = 18; ctx.fillStyle = K.text;
    ctx.font = "400 30px 'Russo One','Rubik',sans-serif"; ctx.fillText('ПРИГОТОВЬТЕСЬ!', W / 2, cy);
    ctx.shadowBlur = 0;
    ctx.font = "500 15px 'Rubik',sans-serif"; ctx.fillStyle = K.muted;
    S.readyLines.forEach((l, i) => ctx.fillText(l, W / 2, cy + 36 + i * 21));
    ctx.globalAlpha = S.calm ? 1 : 0.6 + 0.4 * Math.sin(S.time * 4.5);
    ctx.font = "600 16px 'Rubik',sans-serif"; ctx.fillStyle = K.text;
    ctx.fillText('👆 ' + S.tapText, W / 2, FE.START_Y + 92);
    ctx.globalAlpha = 1;
  }
  // отсчёт после паузы
  if (S.state === 'countdown') {
    const k = S.cdLeft, d = Math.ceil(k), fr = d - k;
    ctx.fillStyle = 'rgba(3,5,16,.35)'; ctx.fillRect(0, 0, W, H);
    const z = S.calm ? 1 : 1 + 0.25 * (1 - fr);
    ctx.save(); ctx.translate(W / 2, 300); ctx.scale(z, z);
    ctx.font = "400 96px 'Russo One','Rubik',sans-serif"; ctx.fillStyle = '#fff';
    if (!ORIG) { ctx.shadowColor = K.cyan; ctx.shadowBlur = 26; }
    ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, fr * 3 + 0.2);
    if (ORIG) putPic(ctx, oDigits(String(d), 84, '#ffffff'), 0, 0, 1); else ctx.fillText(String(d), 0, 0);
    ctx.restore();
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    const fresh = "700 15px 'Rubik',sans-serif";
    if (ORIG) oText(ctx, S.goText, W / 2, FE.GROUND_Y + 32, fresh, '#ffffff', 5);
    else { ctx.font = fresh; ctx.fillStyle = K.text; ctx.fillText(S.goText, W / 2, FE.GROUND_Y + 32); }
    ctx.strokeStyle = ORIG ? '#ffffff' : K.cyan; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(W / 2, 300, 74, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k / S.cdTotal)); ctx.stroke();
  }
}
function pipe(ctx, x, cy, p, i, alpha, far) {
  const slide = far * far * FE.GROUND_Y, top = cy - p.g / 2 - slide, bot = cy + p.g / 2 + slide, ch = FE.CAP_H, gy = FE.GROUND_Y, m = PIPE_M;
  const y1 = top - ch, y2 = bot + ch, T = trunkPic(i), C = capPic(i);
  const lx = x - FE.PIPE_W / 2 - m, cx = x - FE.CAP_W / 2 - m;
  ctx.globalAlpha = alpha;
  if (y1 > -10) blit(ctx, T, lx, -10, y1 + 12);
  if (gy > y2) blit(ctx, T, lx, y2 - 2, gy - y2 + 2);
  // тень колпака на стволе
  ctx.fillStyle = 'rgba(4,8,22,.28)';
  if (y1 > 6) ctx.fillRect(x - FE.PIPE_W / 2, y1 - 6, FE.PIPE_W, 6);
  if (gy > y2) ctx.fillRect(x - FE.PIPE_W / 2, y2, FE.PIPE_W, Math.min(7, gy - y2));
  blit(ctx, C, cx, y1 - m);
  if (bot < gy) blit(ctx, C, cx, bot - m);
  // подвижная труба: стрелки ⇕ на колпаках
  if (p.A) {
    ctx.fillStyle = 'rgba(4,16,24,.6)';
    for (const yc of [y1 + ch / 2 + 1.5, bot + ch / 2 + 1.5]) {
      ctx.beginPath(); ctx.moveTo(x, yc - 8); ctx.lineTo(x + 5.5, yc - 2.5); ctx.lineTo(x - 5.5, yc - 2.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, yc + 5); ctx.lineTo(x + 5.5, yc - 0.5); ctx.lineTo(x - 5.5, yc - 0.5); ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
