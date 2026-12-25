'use strict';
/* ═══════════════════════════════════════════════════════════════
 * ПИНГ-ПОНГ · отрисовка поля на канвасе.
 * Поле рисуется в единицах движка; ориентация — одно преобразование:
 *  • 'v' (стоя): x → вправо, y → вниз; вы внизу, соперник вверху;
 *  • 'h' (лёжа): поле повёрнуто на 90° по часовой — вы слева, соперник справа.
 * Два вида графики: оригинальная (зелёный стол, бортики, деревянный пол, мяч подпрыгивает) и неоновая;
 * ретро-понг в обоих одинаков — белое на чёрном. Неподвижный фон — в кэше (bg).
 * Текст всегда рисуется «прямо» (textAt), у игрока 2 в режиме стоя — вверх ногами (к нему лицом).
 * ═════════════════════════════════════════════════════════════ */
const Render = (() => {
  const { FW, FL, R, PT, FACE } = PC;
  // COL — цвета событий: cyan — сторона 0 (вы), pink — сторона 1; в оригинальной графике — красная и синяя резина
  const NEON = { cyan: '#00e5ff', pink: '#ff4dd2', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b',
    red: '#ff5d7d', blue: '#5b8cff', orange: '#ff9f43', text: '#eef2ff', muted: '#8f9ac2' };
  const CLASSIC = { cyan: '#d4362c', pink: '#2a62b8', yellow: '#ffe07a', purple: '#7d4a9c', green: '#3f9a4e',
    red: '#c23b2e', blue: '#2f6cb5', orange: '#e08a2c', text: '#fffdf4', muted: '#d8e4d6' };
  const COL = Object.assign({}, NEON), SIDE_COL = [COL.cyan, COL.pink];
  let art = 'neon', retro = false, oppNeon = null, bg = null, bgKey = '';
  function setArt() {
    art = window.KuTheme && KuTheme.art ? KuTheme.art() : 'neon';
    Object.assign(COL, art === 'original' ? CLASSIC : NEON);
    SIDE_COL[0] = COL.cyan; SIDE_COL[1] = COL.pink;
    bgKey = '';
    setColors(null, oppNeon);
  }
  // цвета соперников заданы для неона — на светлом столе гуще
  function deep(hex) {
    const n = parseInt(hex.slice(1), 16), f = v => Math.round(v * 0.68).toString(16).padStart(2, '0');
    return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255);
  }
  const FONT = "'Russo One','Rubik',system-ui,sans-serif";
  let cv = null, ctx = null;
  let orient = 'v', k = 1, dpr = 1, cssW = FW, cssH = FL;
  let sideCol = [NEON.cyan, NEON.pink];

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

  function init(canvas) { cv = canvas; ctx = cv.getContext('2d'); setArt(); window.addEventListener('ku-art', setArt); }
  // размер поля на экране: s — CSS-пикселей на единицу поля
  function setLayout(o, s, ratio) {
    orient = o; k = s; dpr = ratio;
    cssW = Math.round((o === 'v' ? FW : FL) * s);
    cssH = Math.round((o === 'v' ? FL : FW) * s);
    cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
  }
  function setColors(c0, c1) { oppNeon = c1 || null; sideCol = [SIDE_COL[0], c1 ? (art === 'original' ? deep(c1) : c1) : SIDE_COL[1]]; }
  // поле → экран (CSS px канваса)
  function toScreen(x, y) { return orient === 'v' ? [x * k, y * k] : [(FL - y) * k, x * k]; }
  // экран (CSS px от левого верхнего угла канваса) → поле
  function toField(sx, sy) { return orient === 'v' ? [sx / k, sy / k] : [sy / k, FL - sx / k]; }
  function fieldTransform(sx, sy, to) {
    const m = k * dpr, c = to || ctx;
    if (orient === 'v') c.setTransform(m, 0, 0, m, sx * dpr, sy * dpr);
    else c.setTransform(0, m, -m, 0, FL * m + sx * dpr, sy * dpr);
  }
  // сдвиг «по экрану» (вправо, вниз) в единицах поля — тени падают одинаково стоя и лёжа
  const sv = (dx, dy) => orient === 'v' ? [dx, dy] : [dy, -dx];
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
    if (opt.glow && !retro) { ctx.shadowColor = color; ctx.shadowBlur = opt.glow; }
    if (opt.glow && art === 'original' && !retro) {         // на зелёном столе — светлые буквы с цветной обводкой
      ctx.shadowBlur = 0; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.26); ctx.strokeStyle = color === COL.yellow || color === COL.text ? '#17513a' : color;
      ctx.strokeText(str, 0, 0); color = color === COL.yellow ? COL.yellow : '#fffdf4';
    }
    ctx.fillStyle = color;
    ctx.fillText(str, 0, 0);
    ctx.restore();
  }

  /* ── Эффекты ── */
  function burst(x, y, color, n, spd, life) {
    for (let i = 0; i < n && parts.length < 260; i++) {
      const a = rnd() * Math.PI * 2, v = (0.3 + rnd()) * (spd || 160);
      if (art === 'original') { color = '#fff6dc'; if (i % 3) continue; }        // пыль вместо искр
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 1 / ((life || 0.5) * (0.6 + 0.8 * rnd())), size: 1.5 + rnd() * 2.5, color });
    }
  }
  // искры веером в сторону полёта мяча после удара
  function spray(x, y, dirY, color, n) {
    for (let i = 0; i < n && parts.length < 260; i++) {
      const a = (rnd() - 0.5) * 2.2, v = 90 + rnd() * 200;
      if (art === 'original') { color = '#fff6dc'; if (i % 2) continue; }
      parts.push({ x, y, vx: Math.sin(a) * v, vy: dirY * Math.cos(a) * v, life: 1, decay: 1 / (0.25 + rnd() * 0.35), size: 1.2 + rnd() * 2, color });
    }
  }
  function float(x, y, text, color, size, flip) { floats.push({ x, y, text, color, size: size || 16, life: 1, flip: !!flip }); }
  function shake(a) { shakeA = Math.max(shakeA, a); }
  function flash(side, color) { flashes.push({ side, color, life: 1 }); }
  function showBanner(title, sub, color, dur) { banner = { title, sub, color: color || COL.yellow, t: 0, dur: dur || 2 }; }
  function setRetro(v) { retro = !!v; }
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


  /* ── Фон ── */
  function drawBack(c, sx, sy) {
    if (retro || art === 'original') {
      const key = [orient, k, dpr, art, retro].join();
      if (key !== bgKey) { bgKey = key; bg = makeBack(); }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = retro ? '#0b0b0b' : '#b98a55'; c.fillRect(0, 0, cv.width, cv.height);
      c.drawImage(bg, Math.round(sx * dpr), Math.round(sy * dpr));
      fieldTransform(sx, sy);
      if (!retro) for (const f of flashes) {                // очко: половина стола на миг светлеет
        c.fillStyle = `rgba(255,250,225,${0.3 * f.life})`;
        c.fillRect(TB.x0, f.side === 0 ? FL / 2 : TB.y0, TB.x1 - TB.x0, TB.y1 - FL / 2);
      }
      return;
    }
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
  }
  // стол в оригинальной графике: бортики по бокам, торцы открыты — за ними пол
  const TB = { x0: 6, x1: FW - 6, y0: 50, y1: FL - 50 };
  function makeBack() {
    const m = document.createElement('canvas'), c = m.getContext('2d');
    m.width = cv.width; m.height = cv.height;
    fieldTransform(0, 0, c);
    if (retro) {
      c.fillStyle = '#e9e9e2';
      for (let x = 4; x < FW; x += 20) c.fillRect(x, FL / 2 - 2.5, 11, 5);
      c.fillRect(0, 0, 4, FL); c.fillRect(FW - 4, 0, 4, FL);
      return m;
    }
    // пол зала — доски вдоль стола
    c.fillStyle = '#d2a56c'; c.fillRect(0, 0, FW, FL);
    const r = PC.rng(7);
    for (let x = 0; x < FW; x += 24) for (let y = -90 * r(); y < FL; y += 150) {
      c.fillStyle = ['#d8ad75', '#cb9c62', '#d4a66c', '#c99a5e'][Math.floor(r() * 4)];
      c.fillRect(x + 0.6, y + 0.6, 22.8, 148.8);
    }
    // тень и крышка стола
    const [hx, hy] = sv(5, 9);
    c.fillStyle = 'rgba(60,35,10,.32)'; rr(c, TB.x0 - 2 + hx, TB.y0 - 2 + hy, TB.x1 - TB.x0 + 4, TB.y1 - TB.y0 + 4, 5); c.fill();
    c.fillStyle = '#12492f'; rr(c, TB.x0 - 2, TB.y0 - 2, TB.x1 - TB.x0 + 4, TB.y1 - TB.y0 + 4, 4); c.fill();
    const g = c.createLinearGradient(...(orient === 'v' ? [0, TB.y0, FW, TB.y1] : [0, TB.y1, FW, TB.y0]));
    g.addColorStop(0, '#2f9a63'); g.addColorStop(0.55, '#258553'); g.addColorStop(1, '#1d7346');
    c.fillStyle = g; c.fillRect(TB.x0, TB.y0, TB.x1 - TB.x0, TB.y1 - TB.y0);
    // дневной свет из окон — мягкие косые полосы
    c.save(); c.beginPath(); c.rect(TB.x0, TB.y0, TB.x1 - TB.x0, TB.y1 - TB.y0); c.clip();
    c.fillStyle = 'rgba(255,255,235,.055)';
    for (const y of [90, 250, 410]) { c.beginPath(); c.moveTo(0, y); c.lineTo(FW, y - 70); c.lineTo(FW, y + 20); c.lineTo(0, y + 90); c.fill(); }
    c.restore();
    // белые линии: кромка и середина
    c.strokeStyle = '#f7f8f2'; c.lineWidth = 4.5; c.strokeRect(TB.x0 + 2.2, TB.y0 + 2.2, TB.x1 - TB.x0 - 4.4, TB.y1 - TB.y0 - 4.4);
    c.fillStyle = 'rgba(247,248,242,.85)'; c.fillRect(FW / 2 - 1, TB.y0, 2, TB.y1 - TB.y0);
    // бортики: мяч отскакивает от них
    for (const x of [0, FW - 6]) {
      const w = c.createLinearGradient(x, 0, x + 6, 0);
      w.addColorStop(0, '#8a5427'); w.addColorStop(0.5, '#b97a40'); w.addColorStop(1, '#7a4820');
      c.fillStyle = w; c.fillRect(x, 0, 6, FL);
      c.fillStyle = 'rgba(40,20,0,.18)'; c.fillRect(x === 0 ? 6 : FW - 9, 0, 3, FL);
    }
    return m;
  }
  // сетка поверх стола: тень, полотно, белый трос и стойки
  function drawNet(c) {
    const [hx, hy] = sv(3, 6), y = FL / 2;
    c.fillStyle = 'rgba(0,30,15,.28)'; c.fillRect(2 + hx, y - 3 + hy, FW - 4, 6);
    c.fillStyle = 'rgba(20,40,32,.9)'; c.fillRect(2, y - 3, FW - 4, 6);
    c.fillStyle = '#fbfbf6'; c.fillRect(0, y - 1.7, FW, 3.4);
    c.fillStyle = '#2b3a34'; rr(c, -1, y - 6, 8, 12, 2); c.fill(); rr(c, FW - 7, y - 6, 8, 12, 2); c.fill();
  }
  /* Высота мяча над столом (0…1) — только для глаз: летит через сетку, касается чужой половины, подскакивает к ракетке. */
  function hop(b) {
    if (b.held >= 0 && b.y !== FL / 2) return 0.35;               // у ракетки; а вылет от середины — уже над сеткой
    const u = b.vy < 0 ? FL - b.y : b.y, B = 445;
    const s = clamp(u < B ? (u - 40) / (B - 40) : (u - B) / 170, 0, 1);
    return u < B ? 0.35 * (1 - s) + 2.7 * s * (1 - s) : 2 * s * (1 - s);
  }
  const clamp = PC.clamp;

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

    drawBack(c, sx, sy);

    // крупный счёт в своих половинах (как в классическом Pong)
    if (ui.scores && retro) {
      const h = Math.min(cssW, cssH) * 0.15, off = orient === 'v' ? 62 : 76;
      retroDigits(ui.scores[0], FW / 2, FL / 2 + off, h); retroDigits(ui.scores[1], FW / 2, FL / 2 - off, h, ui.duo && orient === 'v');
    } else if (ui.scores) {
      const big = Math.round(Math.min(cssW, cssH) * 0.2);
      const off = orient === 'v' ? 74 : 96;
      textAt(FW / 2, FL / 2 + off, String(ui.scores[0]), big, art === 'original' ? '#ffffff' : sideCol[0], art === 'original' ? 0.17 : 0.13, { ox: sx, oy: sy });
      textAt(FW / 2, FL / 2 - off, String(ui.scores[1]), big, art === 'original' ? '#ffffff' : sideCol[1], art === 'original' ? 0.17 : 0.13, { ox: sx, oy: sy, flip: ui.duo && orient === 'v' });
    }

    fieldTransform(sx, sy);
    if (retro) { drawRetro(c, W, a); finish(c, ui, sx, sy); return; }
    const classic = art === 'original';
    if (classic) { drawNet(c); for (const p of W.pads) padShadow(c, p, p.px + (p.x - p.px) * a); }
    if (W.arcade) for (const it of W.items) drawItem(c, it);
    if (W.arcade) for (const s of [0, 1]) if (W.fx[s].shield) drawShield(c, s);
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
      if (classic) drawBallClassic(c, x, y, tr, b, W.obs.length ? 0.35 : 1); else drawBall(c, x, y, b.fire ? '#ff7a2f' : col, tr, b, ui);
    }
    for (const id of trails.keys()) if (!live.has(id)) trails.delete(id);

    // ракетки
    for (const p of W.pads) {
      const x = p.px + (p.x - p.px) * a;
      if (classic) drawRacket(c, p, x, sideCol[p.side]); else drawPaddle(c, p, x, sideCol[p.side]);
      if (W.arcade) drawFx(c, p, x, W.fx[p.side]);
    }

    // подача: кольцо-отсчёт вокруг мяча и подпись
    if (W.simple) {
      if (W.phase === 'serve' && W.balls[0]) drawLaunch(c, W);
    } else if (W.phase === 'serve' && W.balls[0]) {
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

    finish(c, ui, sx, sy);
  }
  // «Классика»: мяч вылетит сам — стрелки показывают, к кому
  function drawLaunch(c, W) {
    const d = W.pt.server === 0 ? -1 : 1, b = W.balls[0], col = art === 'original' ? '#fffdf4' : sideCol[d < 0 ? 1 : 0];
    c.strokeStyle = col; c.lineWidth = 4; c.lineCap = c.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const y = b.y + d * (24 + i * 15);
      c.globalAlpha = 0.25 + 0.6 * Math.max(0, Math.sin(time * 6 - i * 0.9));
      c.beginPath(); c.moveTo(b.x - 11, y - d * 5); c.lineTo(b.x, y + d * 4); c.lineTo(b.x + 11, y - d * 5); c.stroke();
    }
    c.globalAlpha = 1; c.lineCap = 'butt';
  }
  // подписи и табло — поверх всего
  function finish(c, ui, sx, sy) {
    // всплывающие подписи
    for (const f of floats) {
      textAt(f.x, f.y - (1 - f.life) * 40 * (f.flip ? -1 : 1), f.text, f.size, f.color, Math.min(1, f.life * 1.6), { ox: sx, oy: sy, glow: 12, flip: f.flip && orient === 'v' });
    }

    if (banner) drawBanner(c, cssW, cssH);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalAlpha = 1;
  }
  // табло между партиями (им пользуется и объёмный вид)
  function drawBanner(c, w, h, r) {
    if (!banner) return;
    const t = banner.t, al = clamp(Math.min(1, t * 4, (banner.dur - t) * 3), 0, 1), classic = art === 'original' && !retro, ratio = r || dpr;
    const ts = Math.round(Math.min(30, w / 12, w * 1.5 / Math.max(8, banner.title.length))), bh = Math.min(120, h * 0.34);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.globalAlpha = al * (classic ? 0.95 : 0.86);
    c.fillStyle = classic ? '#17513a' : retro ? '#0b0b0b' : 'rgba(3,5,16,.9)';
    c.fillRect(0, h / 2 - bh / 2, w, bh);
    if (classic) { c.fillStyle = '#f7f8f2'; c.fillRect(0, h / 2 - bh / 2 + 5, w, 2); c.fillRect(0, h / 2 + bh / 2 - 7, w, 2); }
    c.globalAlpha = al; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save();
    if (!classic && !retro) { c.shadowColor = banner.color; c.shadowBlur = 18; }
    c.fillStyle = classic || retro ? '#fffdf4' : banner.color; c.font = `${ts}px ${FONT}`;
    c.fillText(banner.title, w / 2, h / 2 - bh * (banner.sub ? 0.13 : 0));
    c.restore();
    if (banner.sub) {
      let fs = Math.round(Math.max(12, ts * 0.5));
      c.fillStyle = classic ? '#ffe07a' : COL.text; c.font = `500 ${fs}px 'Rubik',system-ui,sans-serif`;
      const tw = c.measureText(banner.sub).width; if (tw > w - 16) { fs = Math.floor(fs * (w - 16) / tw); c.font = `500 ${fs}px 'Rubik',system-ui,sans-serif`; }
      c.fillText(banner.sub, w / 2, h / 2 + bh * 0.24);
    }
    c.globalAlpha = 1;
  }

  /* ── Оригинальная графика: предметы ── */
  function padShadow(c, p, x) {
    const [hx, hy] = sv(4, 8);
    c.fillStyle = 'rgba(30,20,5,.28)'; rr(c, x - p.w / 2 + hx, p.y0 + hy, p.w, PT, 6); c.fill();
  }
  // ракетка сверху: накладка с губкой к сопернику, фанера, чёрная накладка, ручка назад
  function drawRacket(c, p, x, col) {
    const w = p.w, back = p.side === 0 ? 1 : -1, face = FACE[p.side], bar = (off, h, fill, inset, r) => {
      c.fillStyle = fill; rr(c, x - w / 2 + inset, back > 0 ? face + off : face - off - h, w - inset * 2, h, r); c.fill();
    };
    c.fillStyle = '#a8662f'; rr(c, x - 6, back > 0 ? face + 9 : face - 27, 12, 18, 4); c.fill();
    c.fillStyle = 'rgba(255,225,170,.45)'; c.fillRect(x - 3.5, back > 0 ? face + 12 : face - 25, 2, 12);
    bar(7.5, 4.5, '#24262a', 1, 3);
    bar(4.6, 3.6, '#e0b57c', 0, 2);
    bar(0, 5.2, col, 1, 3);
    bar(0.8, 1.2, 'rgba(255,255,255,.4)', 6, 0.6);
  }
  let ballSprite = null;
  function ballImg() {
    if (ballSprite) return ballSprite;
    const m = ballSprite = document.createElement('canvas'), c = m.getContext('2d'); m.width = m.height = 64;
    const g = c.createRadialGradient(24, 21, 2, 32, 32, 31);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#fbf8ef'); g.addColorStop(0.88, '#ddd6c4'); g.addColorStop(1, '#b9b09a');
    c.fillStyle = g; c.beginPath(); c.arc(32, 32, 31, 0, Math.PI * 2); c.fill();
    return m;
  }
  function drawBallClassic(c, x, y, tr, b, hk) {
    const z = hop(b) * hk, [hx, hy] = sv(3 + z * 9, 4 + z * 17), r = R * (1.02 + 0.3 * z);
    c.fillStyle = `rgba(10,30,15,${0.36 - 0.16 * z})`;
    c.beginPath(); c.arc(x + hx, y + hy, R * (0.95 + 0.25 * z), 0, Math.PI * 2); c.fill();
    if (b.held < 0) for (let i = 0, n = tr.length; i < n - 2; i += 4) {           // короткий смазанный след
      const q = i / n; if (q < 0.45) continue;
      c.fillStyle = b.fire ? `rgba(255,140,40,${0.5 * q})` : `rgba(255,255,255,${0.2 * q})`;
      c.beginPath(); c.arc(tr[i], tr[i + 1], r * (0.4 + 0.5 * q), 0, Math.PI * 2); c.fill();
    }
    c.drawImage(ballImg(), x - r, y - r, r * 2, r * 2);
    if (b.fire) { c.strokeStyle = '#ff8a2a'; c.lineWidth = 2.5; c.beginPath(); c.arc(x, y, r + 1, 0, Math.PI * 2); c.stroke(); }
    const s = Math.abs(b.curve || 0) / PC.MAX_CURVE;
    if (s > 0.12 && b.held < 0) {                                                 // вращение: две бегущие дужки
      const rot = time * 14 * -Math.sign(b.curve);
      c.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * s})`; c.lineWidth = 1.7;
      for (let j = 0; j < 2; j++) { const a0 = rot + j * Math.PI; c.beginPath(); c.arc(x, y, r + 3.5, a0, a0 + 0.8 + 0.8 * s); c.stroke(); }
    }
  }
  function drawBlock(c, o) {
    const x = o.x0, y = o.y0, w = o.x1 - o.x0, h = o.y1 - o.y0, col = o.color === '#51f58b' ? '#b5502e' : deep(o.color), [hx, hy] = sv(4, 7);   // зелёные кирпичи на зелёном не видны — терракота
    c.fillStyle = 'rgba(0,30,15,.3)'; rr(c, x + hx, y + hy, w, h, 4); c.fill();
    const wood = o.type === 'solid';
    c.fillStyle = wood ? '#9c6634' : col; rr(c, x, y, w, h, 4); c.fill();
    c.fillStyle = wood ? '#c08a52' : 'rgba(255,255,255,.2)'; rr(c, x + 2.5, y + 2.5, w - 5, h - 5, 2.5); c.fill();
    if (wood) {                                                                    // волокна и шурупы
      c.strokeStyle = 'rgba(90,50,15,.35)'; c.lineWidth = 1; c.beginPath();
      if (w >= h) for (let q = y + 6; q < y + h - 3; q += 5) { c.moveTo(x + 5, q); c.lineTo(x + w - 5, q); }
      else for (let q = x + 6; q < x + w - 3; q += 7) { c.moveTo(q, y + 5); c.lineTo(q, y + h - 5); }
      c.stroke();
    }
  }
  /* ── Аркада: жетоны усилений, щит и состояния ракеток ── */
  const ITEM_COL = { wide: '#2f7fd6', small: '#8a4bb8', multi: '#e0a11c', fire: '#e2562b', freeze: '#2ba3c9', shield: '#3c9a52' };
  function drawItem(c, it) {
    const classic = art === 'original', col = ITEM_COL[it.type], pop = Math.min(1, it.t * 5), fade = Math.min(1, (11 - it.t) * 1.5);
    const r = PC.ITEM_R * (0.3 + 0.7 * pop) * (1 + 0.04 * Math.sin(time * 4)), [hx, hy] = sv(2, 5);
    c.globalAlpha = fade;
    if (classic) { c.fillStyle = 'rgba(0,30,15,.3)'; c.beginPath(); c.arc(it.x + hx, it.y + hy, r, 0, 7); c.fill(); }
    else { c.shadowBlur = 14; c.shadowColor = col; }
    c.fillStyle = col; c.beginPath(); c.arc(it.x, it.y, r, 0, 7); c.fill(); c.shadowBlur = 0;
    c.strokeStyle = classic ? '#fffaf0' : 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(it.x, it.y, r - 2.5, 0, 7); c.stroke();
    c.save(); c.translate(it.x, it.y); if (orient === 'h') c.rotate(-Math.PI / 2);
    c.scale(r / 17, r / 17); itemIcon(c, it.type); c.restore();
    c.globalAlpha = 1;
  }
  // значки нарисованы линиями — одинаковы на всех устройствах
  function itemIcon(c, type) {
    c.strokeStyle = c.fillStyle = '#ffffff'; c.lineWidth = 2.2; c.lineCap = c.lineJoin = 'round';
    const ln = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
    if (type === 'wide') { ln(-9, 0, 9, 0); ln(-5.5, -4, -9.5, 0, -5.5, 4); ln(5.5, -4, 9.5, 0, 5.5, 4); }
    else if (type === 'small') { ln(-10, 0, -2.5, 0); ln(10, 0, 2.5, 0); ln(-6, -4, -2, 0, -6, 4); ln(6, -4, 2, 0, 6, 4); }
    else if (type === 'multi') for (const [x, y] of [[-5, 3.5], [5, 3.5], [0, -5]]) { c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fill(); }
    else if (type === 'fire') { c.beginPath(); c.moveTo(0, -10); c.bezierCurveTo(3, -4, 8, -1, 6.5, 4.5); c.bezierCurveTo(5, 9.5, -5, 9.5, -6.5, 4.5); c.bezierCurveTo(-7.5, 1, -4, -1, -3.5, -4); c.bezierCurveTo(-1, -3, 0, -6, 0, -10); c.fill(); }
    else if (type === 'freeze') for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 2; ln(Math.cos(a) * 9, Math.sin(a) * 9, -Math.cos(a) * 9, -Math.sin(a) * 9); }
    else { c.beginPath(); c.moveTo(0, -9); c.lineTo(7.5, -6); c.quadraticCurveTo(8, 5, 0, 10); c.quadraticCurveTo(-8, 5, -7.5, -6); c.closePath(); c.fill(); }
  }
  function drawShield(c, s) {
    const y = s === 0 ? FL - PC.SHIELD_Y : PC.SHIELD_Y, classic = art === 'original';
    c.globalAlpha = 0.75 + 0.2 * Math.sin(time * 5);
    c.strokeStyle = classic ? '#3c9a52' : '#51f58b'; c.lineWidth = 6; c.lineCap = 'round';
    if (!classic) { c.shadowBlur = 14; c.shadowColor = '#51f58b'; }
    c.beginPath(); c.moveTo(12, y); c.lineTo(FW - 12, y); c.stroke();
    c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(12, y); c.lineTo(FW - 12, y); c.stroke();
    c.globalAlpha = 1; c.lineCap = 'butt';
  }
  function drawFx(c, p, x, f) {
    if (f.freeze > 0) {                                                            // ледяная корка
      c.fillStyle = `rgba(190,235,255,${0.55 + 0.15 * Math.sin(time * 6)})`; rr(c, x - p.w / 2 - 3, p.y0 - 3, p.w + 6, PT + 6, 7); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; c.stroke();
    }
    if (f.fire) {
      const y = FACE[p.side], d = p.side === 0 ? -1 : 1;
      for (let i = 0; i < 7; i++) {
        const q = x - p.w / 2 + 6 + (p.w - 12) * i / 6, h = 7 + 5 * Math.sin(time * 13 + i * 2.1);
        c.fillStyle = i % 2 ? '#ffb02e' : '#f0602a';
        c.beginPath(); c.moveTo(q - 5, y); c.quadraticCurveTo(q, y + d * h * 0.4, q, y + d * h); c.quadraticCurveTo(q, y + d * h * 0.4, q + 5, y); c.fill();
      }
    }
  }
  /* ── Ретро: белые прямоугольники, квадратный мяч ── */
  function drawRetro(c, W, a) {
    c.fillStyle = '#e9e9e2';
    for (const p of W.pads) c.fillRect(p.px + (p.x - p.px) * a - p.w / 2, p.y0, p.w, PT);
    for (const b of W.balls) if (b.active) {
      if (b.held >= 0 && Math.floor(W.phaseT * 6) % 2) continue;                    // перед вылетом мяч мигает
      c.fillRect((b.held >= 0 ? b.x : b.px + (b.x - b.px) * a) - R, (b.held >= 0 ? b.y : b.py + (b.y - b.py) * a) - R, R * 2, R * 2);
    }
  }
  // цифры табло из прямоугольников: сегменты abcdefg
  const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  function retroDigits(n, x, y, h, flip) {
    const str = String(n), w = h * 0.55, t = h * 0.15, gap = w * 0.4, all = str.length * w + (str.length - 1) * gap, [sx, sy] = toScreen(x, y);
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(sx, sy); if (flip) ctx.rotate(Math.PI);
    ctx.fillStyle = '#a9a9a3';
    for (let i = 0; i < str.length; i++) {
      const x0 = -all / 2 + i * (w + gap), y0 = -h / 2, m = h / 2;
      const box = { a: [0, 0, w, t], b: [w - t, 0, t, m], c: [w - t, m, t, m], d: [0, h - t, w, t], e: [0, m, t, m], f: [0, 0, t, m], g: [0, m - t / 2, w, t] };
      for (const q of SEG[+str[i]] || '') { const b = box[q]; ctx.fillRect(x0 + b[0], y0 + b[1], b[2], b[3]); }
    }
    ctx.restore();
  }

  function drawObstacle(c, o) {
    if (art === 'original') { drawBlock(c, o); return; }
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

  return { init, setLayout, setColors, setRetro, drawBanner, rr, hexA, deep, FONT, itemIcon, ITEM_COL, toField, toScreen, draw, update, burst, spray, float, shake, flash, showBanner, clear,
    get orient() { return orient; }, get scale() { return k; }, get art() { return art; }, get banner() { return banner; }, get sideCol() { return sideCol; }, COL, SIDE_COL };
})();
