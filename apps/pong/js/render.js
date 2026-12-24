'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ПИНГ-ПОНГ · отрисовка поля на канвасе.
 * Поле рисуется в единицах движка; ориентация — одно преобразование:
 *  • 'v' (стоя): x → вправо, y → вниз; вы внизу, соперник вверху;
 *  • 'h' (лёжа): поле повёрнуто на 90° по часовой — вы слева, соперник справа.
 * Текст всегда рисуется «прямо» (textAt), у игрока 2 в режиме стоя — вверх ногами (к нему лицом).
 * ═════════════════════════════════════════════════════════════ */
const Render = (() => {
  const { FW, FL, R, PT, FACE } = PC;
  const COL = { cyan: '#00e5ff', pink: '#ff4dd2', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b',
    red: '#ff5d7d', blue: '#5b8cff', orange: '#ff9f43', text: '#eef2ff', muted: '#8f9ac2' };
  const SIDE_COL = [COL.cyan, COL.pink];
  const FONT = "'Russo One','Rubik',system-ui,sans-serif";
  let cv = null, ctx = null;
  let orient = 'v', k = 1, dpr = 1, cssW = FW, cssH = FL;
  let sideCol = SIDE_COL.slice();

  const parts = [], floats = [];
  const trails = new Map();          // id мяча → недавние позиции
  let shakeA = 0, flashes = [], banner = null, rnd = Math.random;
  let time = 0;

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
    r = Math.min(r, w / 2, h / 2);
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function init(canvas) { cv = canvas; ctx = cv.getContext('2d'); }
  // размер поля на экране: s — CSS-пикселей на единицу поля
  function setLayout(o, s, ratio) {
    orient = o; k = s; dpr = ratio;
    cssW = Math.round((o === 'v' ? FW : FL) * s);
    cssH = Math.round((o === 'v' ? FL : FW) * s);
    cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
  }
  function setColors(c0, c1) { sideCol = [c0 || SIDE_COL[0], c1 || SIDE_COL[1]]; }
  // поле → экран (CSS px канваса)
  function toScreen(x, y) { return orient === 'v' ? [x * k, y * k] : [(FL - y) * k, x * k]; }
  // экран (CSS px от левого верхнего угла канваса) → поле
  function toField(sx, sy) { return orient === 'v' ? [sx / k, sy / k] : [sy / k, FL - sx / k]; }
  function fieldTransform(sx, sy) {
    const m = k * dpr;
    if (orient === 'v') ctx.setTransform(m, 0, 0, m, sx * dpr, sy * dpr);
    else ctx.setTransform(0, m, -m, 0, FL * m + sx * dpr, sy * dpr);
  }
  // текст «прямо» в точке поля; flip — повернуть на 180° (игрок 2 стоя смотрит с другой стороны)
  function textAt(x, y, str, size, color, alpha, opt) {
    opt = opt || {};
    const [sx, sy] = toScreen(x, y);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, (opt.ox || 0) * dpr, (opt.oy || 0) * dpr);
    ctx.translate(sx, sy);
    if (opt.flip) ctx.rotate(Math.PI);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.font = opt.font || `${size}px ${FONT}`;        // opt.font — полная строка шрифта CSS
    ctx.textAlign = opt.align || 'center'; ctx.textBaseline = 'middle';
    if (opt.glow) { ctx.shadowColor = color; ctx.shadowBlur = opt.glow; }
    ctx.fillStyle = color;
    ctx.fillText(str, 0, 0);
    ctx.restore();
  }

  /* ── Эффекты ── */
  function burst(x, y, color, n, spd, life) {
    for (let i = 0; i < n && parts.length < 260; i++) {
      const a = rnd() * Math.PI * 2, v = (0.3 + rnd()) * (spd || 160);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 1 / ((life || 0.5) * (0.6 + 0.8 * rnd())), size: 1.5 + rnd() * 2.5, color });
    }
  }
  // искры веером в сторону полёта мяча после удара
  function spray(x, y, dirY, color, n) {
    for (let i = 0; i < n && parts.length < 260; i++) {
      const a = (rnd() - 0.5) * 2.2, v = 90 + rnd() * 200;
      parts.push({ x, y, vx: Math.sin(a) * v, vy: dirY * Math.cos(a) * v, life: 1, decay: 1 / (0.25 + rnd() * 0.35), size: 1.2 + rnd() * 2, color });
    }
  }
  function float(x, y, text, color, size, flip) { floats.push({ x, y, text, color, size: size || 16, life: 1, flip: !!flip }); }
  function shake(a) { shakeA = Math.max(shakeA, a); }
  function flash(side, color) { flashes.push({ side, color, life: 1 }); }
  function showBanner(title, sub, color, dur) { banner = { title, sub, color: color || COL.yellow, t: 0, dur: dur || 2 }; }
  function clear() { parts.length = 0; floats.length = 0; trails.clear(); flashes = []; banner = null; shakeA = 0; }

  function update(dt) {
    time += dt;
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; p.life -= p.decay * dt; }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
    for (const f of floats) { f.life -= dt * 0.9; }
    for (let i = floats.length - 1; i >= 0; i--) if (floats[i].life <= 0) floats.splice(i, 1);
    for (const f of flashes) f.life -= dt * 2.2;
    flashes = flashes.filter(f => f.life > 0);
    if (shakeA > 0) { shakeA *= Math.pow(0.002, dt); if (shakeA < 0.3) shakeA = 0; }
    if (banner) { banner.t += dt; if (banner.t > banner.dur) banner = null; }
  }

  const field = (sx, sy) => toField(sx, sy);

  /* ── Кадр ── */
  // W — мир, a — доля шага для плавности, ui — {scores, names, serveHint, duo, shakeOn, reduce, curveOn}
  function draw(W, a, ui) {
    ui = ui || {};
    const c = ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, cssW, cssH);
    let sx = 0, sy = 0;
    if (shakeA > 0 && ui.shakeOn !== false) { sx = (rnd() * 2 - 1) * shakeA; sy = (rnd() * 2 - 1) * shakeA; }
    fieldTransform(sx, sy);

    // фон поля
    c.fillStyle = 'rgba(4,6,22,.62)';
    c.fillRect(-20, -20, FW + 40, FL + 40);
    // подсветка торцов: у каждого — цвет его ракетки
    let g = c.createLinearGradient(0, 0, 0, 70);
    g.addColorStop(0, hexA(sideCol[1], 0.2)); g.addColorStop(1, hexA(sideCol[1], 0));
    c.fillStyle = g; c.fillRect(0, 0, FW, 70);
    g = c.createLinearGradient(0, FL, 0, FL - 70);
    g.addColorStop(0, hexA(sideCol[0], 0.2)); g.addColorStop(1, hexA(sideCol[0], 0));
    c.fillStyle = g; c.fillRect(0, FL - 70, FW, 70);
    for (const f of flashes) {
      const y0 = f.side === 0 ? FL - 160 : 0;
      g = c.createLinearGradient(0, f.side === 0 ? FL : 0, 0, f.side === 0 ? FL - 160 : 160);
      g.addColorStop(0, hexA(f.color, 0.55 * f.life)); g.addColorStop(1, hexA(f.color, 0));
      c.fillStyle = g; c.fillRect(0, y0, FW, 160);
    }
    // сетка
    c.strokeStyle = 'rgba(255,255,255,.04)'; c.lineWidth = 1;
    c.beginPath();
    for (let x = 30; x < FW; x += 30) { c.moveTo(x, 0); c.lineTo(x, FL); }
    for (let y = 30; y < FL; y += 30) { c.moveTo(0, y); c.lineTo(FW, y); }
    c.stroke();
    // боковые борта
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(1, 0); c.lineTo(1, FL); c.moveTo(FW - 1, 0); c.lineTo(FW - 1, FL); c.stroke();
    // сетка стола (средняя линия) и круг
    c.setLineDash([10, 9]);
    c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, FL / 2); c.lineTo(FW, FL / 2); c.stroke();
    c.setLineDash([]);
    c.strokeStyle = 'rgba(255,255,255,.08)';
    c.beginPath(); c.arc(FW / 2, FL / 2, 36, 0, Math.PI * 2); c.stroke();

    // крупный счёт в своих половинах (как в классическом Pong)
    if (ui.scores) {
      const big = Math.round(Math.min(cssW, cssH) * 0.2);
      const off = orient === 'v' ? 74 : 96;
      textAt(FW / 2, FL / 2 + off, String(ui.scores[0]), big, sideCol[0], 0.13, { ox: sx, oy: sy });
      textAt(FW / 2, FL / 2 - off, String(ui.scores[1]), big, sideCol[1], 0.13, { ox: sx, oy: sy, flip: ui.duo && orient === 'v' });
    }

    fieldTransform(sx, sy);
    // преграды кампании
    for (const o of W.obs) if (o.alive) drawObstacle(c, o);
    // бонусы
    for (const u of W.powerups) {
      const x = u.px + (u.x - u.px) * a, y = u.py + (u.y - u.py) * a;
      drawPower(c, u.type, x, y);
    }
    // частицы
    for (const p of parts) {
      c.globalAlpha = Math.max(0, p.life);
      c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x, p.y, p.size * (0.4 + 0.6 * p.life), 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;

    // мячи: след, свечение, метка закрутки
    const live = new Set();
    for (const b of W.balls) {
      if (!b.active) continue;
      live.add(b.id);
      const x = b.held >= 0 ? b.x : b.px + (b.x - b.px) * a, y = b.held >= 0 ? b.y : b.py + (b.y - b.py) * a;
      const col = b.owner >= 0 ? sideCol[b.owner] : COL.text;
      let tr = trails.get(b.id);
      if (!tr || b.held >= 0) { tr = []; trails.set(b.id, tr); }
      if (b.held < 0) { tr.push(x, y); if (tr.length > 36) tr.splice(0, 2); }
      drawBall(c, x, y, col, tr, b, ui);
    }
    for (const id of trails.keys()) if (!live.has(id)) trails.delete(id);

    // ракетки
    for (const p of W.pads) {
      const x = p.px + (p.x - p.px) * a;
      drawPaddle(c, p, x, sideCol[p.side]);
    }

    // подача: кольцо-отсчёт вокруг мяча и подпись
    if (W.phase === 'serve' && W.balls[0]) {
      const b = W.balls[0], s = b.held, p = W.pads[s];
      const x = p.px + (p.x - p.px) * a, y = b.y;
      const human = !W.ai[s];
      const kT = human ? Math.min(1, W.phaseT / PC.SERVE_AUTO) : 0;
      c.strokeStyle = hexA(sideCol[s], 0.85); c.lineWidth = 2;
      const pulse = 1 + 0.12 * Math.sin(time * 7);
      c.beginPath(); c.arc(x, y, (R + 7) * pulse, 0, Math.PI * 2); c.stroke();
      if (human) {
        c.strokeStyle = hexA(COL.text, 0.8); c.lineWidth = 2.5;
        c.beginPath(); c.arc(x, y, R + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - kT)); c.stroke();
      }
      if (ui.serveLabel) {
        const fnt = "600 13px 'Rubik',system-ui,sans-serif";
        if (orient === 'v') {
          // стоя: над ракеткой, со стороны поля
          textAt(x, s === 0 ? FACE[0] - 52 : FACE[1] + 52, ui.serveLabel, 13, COL.text, 0.85, { ox: sx, oy: sy, flip: ui.duo && s === 1, font: fnt });
        } else {
          // лёжа: сбоку от мяча (выше или ниже — где больше места), текст уходит к центру поля
          const lx = x + (x < FW / 2 ? 1 : -1) * 30, ly = s === 0 ? FACE[0] - 4 : FACE[1] + 4;
          textAt(lx, ly, ui.serveLabel, 13, COL.text, 0.85, { ox: sx, oy: sy, font: fnt, align: s === 0 ? 'left' : 'right' });
        }
      }
    }

    // всплывающие подписи
    for (const f of floats) {
      textAt(f.x, f.y - (1 - f.life) * 40 * (f.flip ? -1 : 1), f.text, f.size, f.color, Math.min(1, f.life * 1.6), { ox: sx, oy: sy, glow: 12, flip: f.flip && orient === 'v' });
    }

    // табло между партиями
    if (banner) {
      const t = banner.t, al = Math.min(1, t * 4, (banner.dur - t) * 3);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalAlpha = al * 0.86;
      c.fillStyle = 'rgba(3,5,16,.9)';
      const bh = Math.min(120, cssH * 0.34);
      c.fillRect(0, cssH / 2 - bh / 2, cssW, bh);
      c.globalAlpha = 1;
      const ts = Math.round(Math.min(30, cssW / 12));
      textAt(...field(cssW / 2, cssH / 2 - bh * 0.14), banner.title, ts, banner.color, al, { glow: 18 });
      if (banner.sub) { const fs = Math.round(Math.max(12, ts * 0.5)); textAt(...field(cssW / 2, cssH / 2 + bh * 0.24), banner.sub, fs, COL.text, al * 0.9, { font: `500 ${fs}px 'Rubik',system-ui,sans-serif` }); }
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalAlpha = 1;
  }

  function drawObstacle(c, o) {
    const x = o.x0, y = o.y0, w = o.x1 - o.x0, h = o.y1 - o.y0, col = o.color;
    if (o.type === 'solid') {
      c.fillStyle = hexA(col, 0.16);
      rr(c, x, y, w, h, 5); c.fill();
      c.shadowBlur = 10; c.shadowColor = col;
      c.strokeStyle = col; c.lineWidth = 2;
      rr(c, x + 1, y + 1, w - 2, h - 2, 4); c.stroke();
      c.shadowBlur = 0;
    } else {
      c.shadowBlur = 10; c.shadowColor = col;
      c.fillStyle = col;
      rr(c, x, y, w, h, 5); c.fill();
      c.shadowBlur = 0;
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(255,255,255,.45)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
      c.fillStyle = g; rr(c, x, y, w, h, 5); c.fill();
    }
  }
  function drawPower(c, type, x, y) {
    const col = type === 'expand' ? COL.blue : COL.yellow;
    c.shadowBlur = 12; c.shadowColor = col; c.fillStyle = col;
    c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = c.strokeStyle = '#041018';
    // значок «поперёк поля» — в обеих ориентациях он идёт вдоль ракетки
    if (type === 'expand') {
      c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x - 6, y); c.lineTo(x + 6, y);
      c.moveTo(x - 3, y - 3); c.lineTo(x - 6, y); c.lineTo(x - 3, y + 3);
      c.moveTo(x + 3, y - 3); c.lineTo(x + 6, y); c.lineTo(x + 3, y + 3);
      c.stroke();
    } else {
      for (const dx of [-5, 0, 5]) { c.beginPath(); c.arc(x + dx, y, 2.1, 0, Math.PI * 2); c.fill(); }
    }
  }
  function drawBall(c, x, y, col, tr, b, ui) {
    // след: тонкая линия, светлеет к мячу — изгиб от закрутки виден сразу
    const n = tr.length / 2;
    if (n > 2) {
      for (let i = 1; i < n; i++) {
        const t = i / n;
        c.strokeStyle = hexA(col, 0.35 * t);
        c.lineWidth = R * 1.5 * t;
        c.lineCap = 'round';
        c.beginPath(); c.moveTo(tr[(i - 1) * 2], tr[(i - 1) * 2 + 1]); c.lineTo(tr[i * 2], tr[i * 2 + 1]); c.stroke();
      }
    }
    const sp = Math.hypot(b.vx, b.vy);
    c.shadowBlur = 14 + Math.min(14, sp / 60); c.shadowColor = col;
    c.fillStyle = col;
    c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.beginPath(); c.arc(x, y, R * 0.55, 0, Math.PI * 2); c.fill();
    // закрутка: дуги вращаются вокруг мяча (быстрее — сильнее закрутка)
    if (ui.curveOn !== false && Math.abs(b.curve) > 0.05) {
      const s = Math.min(1, Math.abs(b.curve) / PC.MAX_CURVE), rot = time * 14 * Math.sign(b.curve);
      c.strokeStyle = hexA('#ffffff', 0.35 + 0.5 * s); c.lineWidth = 1.6;
      for (let j = 0; j < 2; j++) {
        const a0 = rot + j * Math.PI;
        c.beginPath(); c.arc(x, y, R + 4, a0, a0 + 0.9 + 0.8 * s); c.stroke();
      }
    }
  }
  function drawPaddle(c, p, x, col) {
    const y0 = p.y0, h = PT, w = p.w;
    // след движения: размытая «тень» при быстром ходе
    const v = p.vel || 0;
    if (Math.abs(v) > 250) {
      c.globalAlpha = Math.min(0.35, Math.abs(v) / 3000);
      c.fillStyle = col;
      rr(c, x - w / 2 - v * 0.03, y0 + 2, w, h - 4, 5); c.fill();
      c.globalAlpha = 1;
    }
    c.shadowBlur = 16; c.shadowColor = col;
    const g = c.createLinearGradient(0, y0, 0, y0 + h);
    if (p.side === 0) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, col); g.addColorStop(1, col); }
    else { g.addColorStop(0, col); g.addColorStop(0.65, col); g.addColorStop(1, '#ffffff'); }
    c.fillStyle = g;
    rr(c, x - w / 2, y0, w, h, 6); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(255,255,255,.45)';
    rr(c, x - w / 2 + 9, y0 + 3.5, w - 18, h - 7, 3); c.fill();
    // широкая ракетка (бонус): метки по краям
    if (w > p.baseW + 1) {
      c.fillStyle = COL.blue;
      c.fillRect(x - w / 2 + 3, y0 + 2, 3, h - 4); c.fillRect(x + w / 2 - 6, y0 + 2, 3, h - 4);
    }
  }

  return { init, setLayout, setColors, toField, toScreen, draw, update, burst, spray, float, shake, flash, showBanner, clear,
    get orient() { return orient; }, get scale() { return k; }, COL, SIDE_COL };
})();
