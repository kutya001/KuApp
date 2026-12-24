'use strict';
/* ─── Сцена ─── */
const View = { cv: null, ctx: null, dpr: 1, cssW: 0, cssH: 0, scale: 1, viewW: 360, birdSX: 90, stars: [], streaks: [] };
function viewSetup(cv) { View.cv = cv; View.ctx = cv.getContext('2d'); }
function viewResize(cssW, cssH) {
  const cv = View.cv;
  View.dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
  cv.width = Math.max(1, Math.round(cssW * View.dpr)); cv.height = Math.max(1, Math.round(cssH * View.dpr));
  View.cssW = cssW; View.cssH = cssH;
  View.scale = cssH / FE.WORLD_H;
  View.viewW = cssW / View.scale;
  View.birdSX = Math.max(View.viewW - MAX_AHEAD, View.viewW * 0.24);
  // звёзды — в координатах экрана, с параллаксом
  let s = 12345;
  const r = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  View.stars = [];
  for (let i = 0; i < 55; i++) View.stars.push({ x: r() * View.viewW, y: r() * FE.GROUND_Y * 0.85, size: r() * 1.6 + 0.6, depth: 0.05 + r() * 0.12, tw: r() * TAU });
  View.streaks = [];
  for (let i = 0; i < 22; i++) View.streaks.push({ x: r() * View.viewW, y: r() * FE.GROUND_Y, len: 14 + r() * 26, sp: 0.7 + r() * 0.6 });
}

// S — состояние для кадра (см. ui.js: frameState)
function drawScene(S) {
  const ctx = View.ctx, run = S.run;
  if (!ctx || !run || !View.cssW) return;
  const W = View.viewW, H = FE.WORLD_H, a = S.alpha;
  const sc = View.scale * View.dpr;
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';   // до save(): restore() вернёт именно это
  const th = THEMES[S.theme], camX = run.px + (run.x - run.px) * a;
  const bx = View.birdSX;
  // фон: градиент темы (плавная смена)
  bg(ctx, th, 1, W, H);
  if (S.themeFade < 1) bg(ctx, THEMES[S.prevTheme], 1 - S.themeFade, W, H);
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
  // звёзды
  const scroll = camX + S.readyScroll;
  for (const st of View.stars) {
    let x = (st.x - scroll * st.depth) % W; if (x < 0) x += W;
    ctx.globalAlpha = S.calm ? 0.45 : 0.3 + Math.sin(st.tw + S.time * 1.2) * 0.25;
    ctx.fillStyle = th.star;
    ctx.fillRect(x, st.y, st.size, st.size);
  }
  ctx.globalAlpha = 1;
  // ветер (Хардкор): штрихи по направлению ветра
  if (S.windShow > 0.04) {
    ctx.strokeStyle = S.wind < 0 ? K.cyan : K.orange; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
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
    if (x + FE.CAP_W / 2 < -4 || x - FE.CAP_W / 2 > W + 4) continue;
    pipe(ctx, x, p.pcy + (p.cy - p.pcy) * a, p, th);
  }
  // земля
  const gy = FE.GROUND_Y;
  ctx.fillStyle = 'rgba(4,6,22,.92)'; ctx.fillRect(0, gy, W, H - gy);
  ctx.fillStyle = 'rgba(255,255,255,.045)';
  const off = -(scroll % 24);
  for (let x = off - 24; x < W + 24; x += 24) { ctx.beginPath(); ctx.moveTo(x, gy + 6); ctx.lineTo(x + 12, gy + 6); ctx.lineTo(x + 2, H); ctx.lineTo(x - 10, H); ctx.closePath(); ctx.fill(); }
  ctx.shadowColor = th.pipe; ctx.shadowBlur = 8; ctx.fillStyle = th.pipe; ctx.fillRect(0, gy, W, 2.5); ctx.shadowBlur = 0;
  // частицы и всплывающие числа (координаты мира)
  for (const q of S.parts) { ctx.globalAlpha = Math.max(0, q.life); ctx.fillStyle = q.color; const z = q.size * Math.max(0.2, q.life); ctx.fillRect(q.x - camX + bx - z / 2, q.y - z / 2, z, z); }
  ctx.globalAlpha = 1;
  // птица
  const by = run.py + (run.y - run.py) * a + S.bob;
  const rot = run.prot + (run.rot - run.prot) * a;
  let alpha = 1;
  if (run.ghost > 0 && !run.dead) alpha = Math.sin(S.time * 38) > 0 ? 0.85 : 0.3;
  if (S.ringT > 0) {                                 // кольцо-подсказка до первого тапа / вспышка касания
    ctx.strokeStyle = S.ringColor; ctx.lineWidth = 2.5; ctx.globalAlpha = S.ringT;
    ctx.beginPath(); ctx.arc(bx, by, 26 + (1 - S.ringT) * 22, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  drawBird(ctx, S.skin, bx, by, rot, S.time, S.wing, alpha);
  for (const f of S.floats) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
    ctx.font = "400 26px 'Russo One','Rubik',sans-serif";
    ctx.fillStyle = f.color; ctx.shadowColor = f.color; ctx.shadowBlur = 12;
    ctx.fillText(f.text, bx + f.dx, f.y);
  }
  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  ctx.restore();
  // вспышка удара
  if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.55})`; ctx.fillRect(0, 0, W, H); }
  // крупный счёт сверху по центру (не в левом верхнем углу)
  if (S.state !== 'ready') {
    ctx.font = "400 54px 'Russo One','Rubik',sans-serif";
    ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(4,6,22,.75)'; ctx.strokeText(String(run.score), W / 2, 62);
    ctx.fillStyle = '#fff'; ctx.shadowColor = th.pipe; ctx.shadowBlur = 16; ctx.fillText(String(run.score), W / 2, 62); ctx.shadowBlur = 0;
  }
  // ветер: стрелки справа сверху
  if (S.windShow > 0.1 && S.state !== 'ready') {
    const n = S.windShow > 0.66 ? 3 : S.windShow > 0.33 ? 2 : 1, up = S.wind < 0;
    ctx.font = "600 12px 'Rubik',sans-serif"; ctx.textAlign = 'right'; ctx.fillStyle = K.muted;
    ctx.fillText('ВЕТЕР', W - 12, 20);
    ctx.font = "400 22px 'Russo One','Rubik',sans-serif"; ctx.fillStyle = up ? K.cyan : K.orange;
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
    ctx.fillText((up ? '↑' : '↓').repeat(n), W - 12, 42); ctx.shadowBlur = 0; ctx.textAlign = 'center';
  }
  // смена темы
  if (S.banner && S.banner.life > 0) {
    ctx.globalAlpha = Math.min(1, S.banner.life * 2);
    ctx.font = "400 17px 'Russo One','Rubik',sans-serif";
    const tw = ctx.measureText(S.banner.text).width + 28;
    ctx.fillStyle = 'rgba(4,6,22,.72)'; if (rrect(ctx, W / 2 - tw / 2, 102, tw, 32, 10)) ctx.fill();
    ctx.strokeStyle = rgba(th.pipe, 0.5); ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = th.pipe; ctx.fillText(S.banner.text, W / 2, 119);
    ctx.globalAlpha = 1;
  }
  // «Приготовьтесь» с подсказкой до первого тапа
  if (S.state === 'ready') {
    const cy = 150;
    ctx.shadowColor = th.pipe; ctx.shadowBlur = 18; ctx.fillStyle = K.text;
    ctx.font = "400 30px 'Russo One','Rubik',sans-serif"; ctx.fillText('ПРИГОТОВЬТЕСЬ!', W / 2, cy);
    ctx.shadowBlur = 0;
    ctx.font = "500 15px 'Rubik',sans-serif"; ctx.fillStyle = K.muted;
    S.readyLines.forEach((l, i) => ctx.fillText(l, W / 2, cy + 36 + i * 21));
    ctx.globalAlpha = S.calm ? 1 : 0.6 + 0.4 * Math.sin(S.time * 4.5);
    ctx.font = "600 16px 'Rubik',sans-serif"; ctx.fillStyle = th.pipe;
    ctx.fillText('👆 Тап, пробел или ↑ — взмах', W / 2, FE.START_Y + 92);
    ctx.globalAlpha = 1;
  }
  // отсчёт после паузы
  if (S.state === 'countdown') {
    const k = S.cdLeft, d = Math.ceil(k), fr = d - k;
    ctx.fillStyle = 'rgba(3,5,16,.35)'; ctx.fillRect(0, 0, W, H);
    const z = S.calm ? 1 : 1 + 0.25 * (1 - fr);
    ctx.save(); ctx.translate(W / 2, 300); ctx.scale(z, z);
    ctx.font = "400 96px 'Russo One','Rubik',sans-serif"; ctx.fillStyle = '#fff'; ctx.shadowColor = K.cyan; ctx.shadowBlur = 26;
    ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, fr * 3 + 0.2);
    ctx.fillText(String(d), 0, 0); ctx.restore();
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.strokeStyle = K.cyan; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(W / 2, 300, 74, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k / S.cdTotal)); ctx.stroke();
  }
}
function bg(ctx, t, alpha, W, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, t.bg1); g.addColorStop(1, t.bg2);
  ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
}
function pipe(ctx, x, cy, p, th) {
  const top = cy - p.g / 2, bot = cy + p.g / 2, bw = FE.PIPE_W, cw = FE.CAP_W, ch = FE.CAP_H, gy = FE.GROUND_Y;
  const y1 = top - ch, y2 = bot + ch;
  ctx.shadowBlur = 12; ctx.shadowColor = th.pipe; ctx.fillStyle = th.pipe;
  if (y1 > -10) ctx.fillRect(x - bw / 2, -10, bw, y1 + 10);
  if (gy > y2) ctx.fillRect(x - bw / 2, y2, bw, gy - y2);
  ctx.shadowColor = th.cap; ctx.fillStyle = th.cap;
  if (rrect(ctx, x - cw / 2, y1, cw, ch, FE.CAP_R)) ctx.fill();
  if (rrect(ctx, x - cw / 2, bot, cw, ch, FE.CAP_R)) ctx.fill();
  ctx.shadowBlur = 0;
  // объём: блик слева, тень справа (как у блоков Тетриса)
  ctx.fillStyle = 'rgba(255,255,255,.22)';
  if (y1 > -10) ctx.fillRect(x - bw / 2 + 5, -10, 6, y1 + 10);
  if (gy > y2) ctx.fillRect(x - bw / 2 + 5, y2, 6, gy - y2);
  ctx.fillRect(x - cw / 2 + 4, y1 + 3, cw - 8, 3); ctx.fillRect(x - cw / 2 + 4, bot + 3, cw - 8, 3);
  ctx.fillStyle = 'rgba(4,6,22,.22)';
  if (y1 > -10) ctx.fillRect(x + bw / 2 - 9, -10, 9, y1 + 10);
  if (gy > y2) ctx.fillRect(x + bw / 2 - 9, y2, 9, gy - y2);
  // подвижная труба: стрелки ⇕ на колпаках
  if (p.A) {
    ctx.fillStyle = 'rgba(4,16,24,.6)';
    for (const yc of [y1 + ch / 2 + 1.5, bot + ch / 2 + 1.5]) {
      ctx.beginPath(); ctx.moveTo(x, yc - 8); ctx.lineTo(x + 5.5, yc - 2.5); ctx.lineTo(x - 5.5, yc - 2.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, yc + 5); ctx.lineTo(x + 5.5, yc - 0.5); ctx.lineTo(x - 5.5, yc - 0.5); ctx.closePath(); ctx.fill();
    }
  }
}
