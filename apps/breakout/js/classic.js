'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АРКАНОИД — оригинальная графика: игровой автомат 80-х.
 * Рамка из стальных труб (стенки поля), узорная плитка фона, глянцевые
 * кирпичи с тенью, ракетка с красными концами, капсулы с буквами.
 * Фон с рамкой, слой кирпичей, мяч и капсулы — в кэше; каждый кадр
 * рисуется только то, что движется. Поле начинается с отступа M (трубы).
 * ═════════════════════════════════════════════════════════════ */
const Classic = (function () {
  'use strict';
  const { LW, CW, CH, R, PAD_H, CAPS, CAP_W, CAP_H, SHOT_R, NET_Y } = ACore;
  const { alpha, shade, mix } = Render;
  const M = 13;                                    // толщина труб в единицах поля
  const SX = 5, SY = 6, SHADOW = 'rgba(0,0,10,.42)';   // тень предметов на фоне
  const FONT = "'Russo One', 'Rubik', system-ui, sans-serif";
  const BRICK = { w: '#eceef2', o: '#ff8a1c', c: '#35cdf0', g: '#2fbe3c', r: '#e63329', b: '#2f64ea', v: '#9a48dc', m: '#f04fcb', y: '#f7d21e' };
  const CAPC = { S: '#ee7a12', C: '#1fae3c', E: '#2a4df0', D: '#17b3d6', L: '#de2420', B: '#e23fc4', P: '#8d95a5', M: '#d9a400', F: '#8a3fd0' };
  // плитка фона: своя у каждого мира (тёмная, свет, основа)
  const TILE = [['#101c62', '#3450bc', '#1f3490'], ['#063c2b', '#219068', '#0f6046'], ['#3a1047', '#93409c', '#62216e'], ['#3f200d', '#a5662c', '#743f18']];

  function rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function poly(c, pts) { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); }
  // надпись с чёрной обводкой, как на экране автомата
  function label(c, s, x, y, size, col, align) {
    c.font = `400 ${size}px ${FONT}`; c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.strokeStyle = '#04040c'; c.lineWidth = Math.max(2.5, size * 0.24); c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y);
  }

  /* ── Плитка фона ── */
  function tiles(c, H, kind, pal) {
    const [dark, light, base] = pal;
    c.fillStyle = base; c.fillRect(0, 0, LW, H);
    c.lineWidth = 1.6; c.lineJoin = 'round';
    if (kind === 0) {                               // соты с фаской
      const r = 20, w = r * Math.sqrt(3), h = r * 1.5;
      for (let j = -1; j * h < H + r; j++) for (let i = -1; i * w < LW + w; i++) {
        const x = i * w + (j & 1 ? w / 2 : 0), y = j * h, pt = k => { const a = Math.PI / 3 * k + Math.PI / 6; return [x + Math.cos(a) * (r - 1.6), y + Math.sin(a) * (r - 1.6)]; };
        c.fillStyle = mix(base, dark, 0.45); poly(c, [0, 1, 2, 3, 4, 5].map(pt)); c.fill();
        c.strokeStyle = light; c.beginPath(); [2, 3, 4, 5].forEach((k, n) => { const p = pt(k); n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.stroke();
        c.strokeStyle = dark; c.beginPath(); [5, 6, 7, 8].forEach((k, n) => { const p = pt(k); n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.stroke();
        c.fillStyle = base; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill();
      }
    } else if (kind === 1) {                        // чешуя
      const r = 18;
      for (let j = Math.ceil(H / r) + 1; j >= -1; j--) for (let i = -1; i * r * 2 < LW + r * 2; i++) {
        const x = i * r * 2 + (j & 1 ? r : 0), y = j * r;
        c.fillStyle = mix(base, dark, 0.5); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
        c.strokeStyle = dark; c.lineWidth = 2.4; c.beginPath(); c.arc(x, y, r - 0.5, 0, 7); c.stroke();
        c.strokeStyle = light; c.lineWidth = 1.4; c.beginPath(); c.arc(x, y, r - 3, Math.PI * 1.08, Math.PI * 1.75); c.stroke();
        c.fillStyle = base; c.beginPath(); c.arc(x, y - 4, 7, 0, 7); c.fill();
      }
    } else if (kind === 2) {                        // плетёнка
      const s = 26;
      for (let j = 0; j * s < H + s; j++) for (let i = 0; i * s < LW + s; i++) {
        const x = i * s, y = j * s, hor = (i + j) & 1;
        c.fillStyle = dark; c.fillRect(x, y, s, s);
        for (let k = 0; k < 3; k++) {
          const o = 1.5 + k * (s / 3), w = s / 3 - 2;
          c.fillStyle = mix(base, dark, 0.35);
          if (hor) c.fillRect(x + 1, y + o, s - 2, w); else c.fillRect(x + o, y + 1, w, s - 2);
          c.fillStyle = alpha(light, 0.75);
          if (hor) c.fillRect(x + 1, y + o, s - 2, 1.3); else c.fillRect(x + o, y + 1, 1.3, s - 2);
        }
      }
    } else {                                        // стальные плиты с заклёпками
      const w = 52, h = 40;
      for (let j = 0; j * h < H + h; j++) for (let i = -1; i * w < LW + w; i++) {
        const x = i * w + (j & 1 ? w / 2 : 0), y = j * h;
        c.fillStyle = mix(base, dark, 0.4); c.fillRect(x, y, w, h);
        c.fillStyle = alpha(light, 0.8); c.fillRect(x + 1, y + 1, w - 2, 1.5); c.fillRect(x + 1, y + 1, 1.5, h - 2);
        c.fillStyle = dark; c.fillRect(x + 1, y + h - 2, w - 1, 2); c.fillRect(x + w - 2, y + 1, 2, h - 1);
        for (const [u, v] of [[7, 7], [w - 7, 7], [7, h - 7], [w - 7, h - 7]]) {
          c.fillStyle = dark; c.beginPath(); c.arc(x + u + 0.6, y + v + 0.8, 2.3, 0, 7); c.fill();
          c.fillStyle = light; c.beginPath(); c.arc(x + u, y + v, 1.8, 0, 7); c.fill();
        }
        c.strokeStyle = alpha(base, 0.9); c.strokeRect(x + 14, y + 12, w - 28, h - 24);
      }
    }
  }
  /* ── Трубы рамки ── */
  const STEEL = [[0, '#23262e'], [0.14, '#6d7482'], [0.34, '#eef1f6'], [0.5, '#b7bdc9'], [0.8, '#5b616e'], [1, '#17191f']];
  function steel(c, x0, y0, x1, y1) { const g = c.createLinearGradient(x0, y0, x1, y1); for (const [k, v] of STEEL) g.addColorStop(k, v); return g; }
  function collar(c, x, y, w, h, vert) {            // муфта на трубе
    c.fillStyle = vert ? steel(c, x, 0, x + w, 0) : steel(c, 0, y, 0, y + h);
    c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(8,10,16,.75)';
    if (vert) { c.fillRect(x, y, w, 1.2); c.fillRect(x, y + h - 1.2, w, 1.2); c.fillRect(x, y + h / 2 - 0.5, w, 1); }
    else { c.fillRect(x, y, 1.2, h); c.fillRect(x + w - 1.2, y, 1.2, h); c.fillRect(x + w / 2 - 0.5, y, 1, h); }
  }
  function pipes(c, H) {
    const t = M - 2.5;
    c.fillStyle = '#05060c'; c.fillRect(-M, -M, LW + 2 * M, M); c.fillRect(-M, 0, M, H); c.fillRect(LW, 0, M, H);
    c.fillStyle = steel(c, 0, -M + 1, 0, -1.5); c.fillRect(-M + 6, -M + 1, LW + 2 * M - 12, t);
    for (const x of [-M + 1, LW + 1.5]) { c.fillStyle = steel(c, x, 0, x + t, 0); c.fillRect(x, -M + 6, t, H + M); }
    for (const x of [-M, LW - 1]) {                 // угловые колена
      const g = c.createRadialGradient(x + 5, -M + 4, 1, x + 7, -M + 7, 12);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#b9bfcb'); g.addColorStop(1, '#2a2d36');
      c.fillStyle = g; rr(c, x, -M, M + 1, M + 1, 5); c.fill(); c.strokeStyle = '#0a0b10'; c.lineWidth = 1; c.stroke();
    }
    for (let y = 58; y < H - 40; y += 118) { collar(c, -M + 0.2, y, M - 1, 15, true); collar(c, LW + 0.8, y, M - 1, 15, true); }
    for (const x of [112, LW - 112]) {              // ворота, откуда вылетают враги
      collar(c, x - 30, -M + 0.2, 8, M - 1, false); collar(c, x + 22, -M + 0.2, 8, M - 1, false);
      gate(c, x, 0);
    }
    collar(c, LW / 2 - 6, -M + 0.2, 12, M - 1, false);
  }
  function gate(c, x, open) {
    c.fillStyle = '#0a0c14'; c.fillRect(x - 22, -M + 1, 44, M - 1.5);
    const w = 22 * (1 - open);
    if (w < 0.5) return;
    c.fillStyle = steel(c, 0, -M + 1, 0, -1);
    c.fillRect(x - 22, -M + 1.5, w, M - 3); c.fillRect(x + 22 - w, -M + 1.5, w, M - 3);
    c.fillStyle = '#c3261c'; c.fillRect(x - 22 + Math.max(0, w - 4), -M + 3.5, Math.min(3, w), M - 7); c.fillRect(x + 22 - w + 1, -M + 3.5, Math.min(3, w), M - 7);
  }
  function renderBg(bg, H, sx, sy, def, wi) {
    const c = bg.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bg.width, bg.height);
    c.setTransform(sx, 0, 0, sy, M * sx, M * sy);
    c.save(); c.beginPath(); c.rect(0, 0, LW, H); c.clip();
    tiles(c, H, def.boss ? 3 : (wi + ((def.n || 1) - 1)) % 4, TILE[wi]);
    // тень от труб и мягкое затемнение к низу
    let g = c.createLinearGradient(0, 0, 0, 16); g.addColorStop(0, 'rgba(0,0,8,.7)'); g.addColorStop(1, 'rgba(0,0,8,0)'); c.fillStyle = g; c.fillRect(0, 0, LW, 16);
    g = c.createLinearGradient(0, 0, 12, 0); g.addColorStop(0, 'rgba(0,0,8,.65)'); g.addColorStop(1, 'rgba(0,0,8,0)'); c.fillStyle = g; c.fillRect(0, 0, 12, H);
    g = c.createLinearGradient(0, H * 0.45, 0, H); g.addColorStop(0, 'rgba(0,0,10,.12)'); g.addColorStop(1, 'rgba(0,0,10,.5)'); c.fillStyle = g; c.fillRect(0, 0, LW, H);
    c.restore();
    pipes(c, H);
  }

  /* ── Кирпичи ── */
  function face(c, x, y, w, h, col) {               // глянцевая грань с фаской
    c.fillStyle = shade(col, -0.62); c.fillRect(x, y, w, h);
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, shade(col, 0.28)); g.addColorStop(0.45, col); g.addColorStop(1, shade(col, -0.2));
    c.fillStyle = g; c.fillRect(x, y, w - 1.3, h - 1.3);
    c.fillStyle = shade(col, 0.62); c.fillRect(x, y, w - 1.3, 1.7); c.fillRect(x, y, 1.7, h - 1.3);
    c.fillStyle = shade(col, -0.38); c.fillRect(x + 1.7, y + h - 3, w - 3, 1.7); c.fillRect(x + w - 3, y + 1.7, 1.7, h - 3);
    c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(x + 4, y + 3.4, w * 0.36, 1.7);
  }
  const CRACKS = [[[0.1, 0], [0.2, 0.35], [0.14, 0.55], [0.3, 1]], [[0.92, 0], [0.8, 0.4], [0.88, 0.6], [0.72, 1]], [[0.45, 1], [0.4, 0.6], [0.54, 0.4], [0.5, 0]], [[0.3, 0.2], [0.62, 0.5], [0.66, 0.95]]];
  function brickO(c, b, col) {
    const x = b.x + 0.5, y = b.y + 0.5, w = CW - 1, h = CH - 1;
    if (b.kind === 'n') { face(c, x, y, w, h, BRICK[b.ch]); return; }
    if (b.kind === 's') {
      face(c, x, y, w, h, '#a9b1c0');
      const n = Math.min(b.hp, 5);                  // заклёпки — сколько ударов осталось
      for (let i = 0; i < n; i++) { const cx = x + w / 2 + (i - (n - 1) / 2) * 4.6; c.fillStyle = '#4a5162'; c.fillRect(cx - 1.2, y + 8, 2.6, 2.6); c.fillStyle = '#fff'; c.fillRect(cx - 1.2, y + 8, 1.2, 1.2); }
      const cr = Math.ceil((b.max - b.hp) / Math.max(1, b.max - 1) * CRACKS.length);
      for (let k = 0; k < cr; k++) for (const [s, d, lw] of [['rgba(255,255,255,.8)', 0.9, 0.8], ['#1b1f2a', 0, 1.2]]) {
        c.strokeStyle = s; c.lineWidth = lw; c.beginPath();
        CRACKS[k].forEach(([u, v], i) => i ? c.lineTo(x + (w - 2) * u + d, y + (h - 1.5) * v) : c.moveTo(x + (w - 2) * u + d, y + (h - 1.5) * v)); c.stroke();
      }
      return;
    }
    if (b.kind === 'g') {
      face(c, x, y, w, h, '#e2a512');
      c.strokeStyle = 'rgba(110,66,0,.75)'; c.lineWidth = 1; c.strokeRect(x + 6.5, y + 5.2, w - 14, h - 10.6);
      c.fillStyle = '#6e4200'; for (const u of [3.2, w - 5.6]) c.fillRect(x + u, y + 6.4, 2.2, 2.2);
      return;
    }
    if (b.kind === 'x') {                           // динамит: полосы и лампа (лампа — в кадре)
      face(c, x, y, w, h, '#a3140f');
      c.save(); c.beginPath(); c.rect(x + 2, y + 2.6, w - 5, h - 6); c.clip();
      c.fillStyle = '#f7c81e'; c.fillRect(x + 2, y + 2, w, h);
      c.fillStyle = '#17130a'; for (let k = -2; k < 8; k++) { poly(c, [[x + k * 7, y + h], [x + k * 7 + 3.6, y + h], [x + k * 7 + 9, y], [x + k * 7 + 5.4, y]]); c.fill(); }
      c.restore();
      c.fillStyle = '#a3140f'; c.fillRect(x + w / 2 - 6.5, y + 2, 12.5, h - 4.6);
      return;
    }
    // «живой» — со стрелкой по кругу
    face(c, x, y, w, h, '#168f86');
    const cx = x + w / 2 - 0.5, cy = y + h / 2 - 0.4;
    c.strokeStyle = '#eafff6'; c.lineWidth = 1.7; c.beginPath(); c.arc(cx, cy, 3.7, 0, Math.PI * 1.5); c.stroke();
    c.fillStyle = '#eafff6'; poly(c, [[cx - 0.4, cy - 6.4], [cx + 4, cy - 3.6], [cx - 0.4, cy - 1]]); c.fill();
  }
  function renderLayer(layer, W, sx, sy) {
    const c = layer.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, layer.width, layer.height);
    c.setTransform(sx, 0, 0, sy, M * sx, M * sy);
    c.beginPath(); c.save(); c.rect(0, 0, LW, W.H); c.clip();
    c.fillStyle = SHADOW; c.beginPath();            // одним контуром — тени не накладываются
    for (const b of W.bricks) if (b.alive) c.rect(b.x + SX, b.y + SY, CW, CH);
    c.fill('nonzero');
    for (const b of W.bricks) if (b.alive) brickO(c, b);
    c.restore();
    W.dirty = false;
  }

  /* ── Кэш мелких картинок (мяч, капсулы) ── */
  let spr = {}, sprK = 0;
  function sprite(key, w, h, k, draw) {
    if (k !== sprK) { spr = {}; sprK = k; }
    if (!spr[key]) {
      const v = document.createElement('canvas'); v.width = Math.ceil(w * k); v.height = Math.ceil(h * k);
      const c = v.getContext('2d'); c.scale(k, k); draw(c); spr[key] = v;
    }
    return spr[key];
  }
  function ballSpr(k, mega) {
    return sprite(mega ? 'bm' : 'b', 16, 16, k, c => {
      const g = c.createRadialGradient(6, 5.6, 0.6, 8, 8, R + 0.4);
      if (mega) { g.addColorStop(0, '#fffbe0'); g.addColorStop(0.45, '#ffb71f'); g.addColorStop(1, '#b22a05'); }
      else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#dfe9f4'); g.addColorStop(1, '#6d8bb0'); }
      c.fillStyle = '#10131f'; c.beginPath(); c.arc(8, 8, R + 0.6, 0, 7); c.fill();
      c.fillStyle = g; c.beginPath(); c.arc(8, 8, R - 0.3, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(6.1, 5.8, 1.4, 0, 7); c.fill();
    });
  }
  function capBody(c, t) {
    const col = CAPC[t], g = c.createLinearGradient(0, 1, 0, 1 + CAP_H);
    g.addColorStop(0, shade(col, 0.55)); g.addColorStop(0.35, col); g.addColorStop(1, shade(col, -0.5));
    c.fillStyle = '#0a0b12'; rr(c, 0.2, 0.2, CAP_W + 1.6, CAP_H + 1.6, 7); c.fill();
    c.fillStyle = g; rr(c, 1, 1, CAP_W, CAP_H, 6); c.fill();
    c.fillStyle = 'rgba(255,255,255,.7)'; rr(c, 5, 2.4, CAP_W - 8, 1.8, 0.9); c.fill();
    c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(7.4, 1, 1, CAP_H); c.fillRect(CAP_W - 6.4, 1, 1, CAP_H);
  }
  function drawCap(c, cp, k) {
    const x = cp.x - CAP_W / 2 - 1, y = cp.y - CAP_H / 2 - 1;
    c.fillStyle = SHADOW; rr(c, x + 1 + SX, y + 1 + SY, CAP_W, CAP_H, 6); c.fill();
    c.drawImage(sprite('c' + cp.type, CAP_W + 2, CAP_H + 2, k, q => capBody(q, cp.type)), x, y, CAP_W + 2, CAP_H + 2);
    // буква «прокатывается» вместе с пилюлей
    const ph = (cp.t * 1.5) % 1, sq = Math.abs(Math.cos(ph * Math.PI));
    c.save(); c.translate(cp.x, cp.y + 0.7); c.scale(1, Math.max(0.12, sq));
    label(c, cp.type, 0, 0, 10.5, '#fff36b'); c.restore();
  }

  /* ── Ракетка ── */
  function drawPaddle(c, W, t) {
    const p = W.paddle, x = p.x - p.w / 2, y = p.y, w = p.w, h = PAD_H, L = W.power === 'L', C = W.power === 'C', cap = 15;
    c.fillStyle = SHADOW; rr(c, x + SX, y + SY, w, h, 6); c.fill();
    c.fillStyle = '#0b0c13'; rr(c, x - 0.6, y - 0.6, w + 1.2, h + 1.2, 6.5); c.fill();
    let g = c.createLinearGradient(0, y, 0, y + h);   // стальной корпус
    if (L) { g.addColorStop(0, '#ffd9b0'); g.addColorStop(0.35, '#c98a4a'); g.addColorStop(1, '#4e2a10'); }
    else { g.addColorStop(0, '#7a8294'); g.addColorStop(0.3, '#f7f9fc'); g.addColorStop(0.55, '#aab2c1'); g.addColorStop(1, '#3f4553'); }
    c.fillStyle = g; c.fillRect(x + cap, y, w - 2 * cap, h);
    c.fillStyle = 'rgba(10,12,20,.5)'; for (let k = 1; k < 4; k++) c.fillRect(x + cap + (w - 2 * cap) * k / 4 - 0.5, y + 1, 1, h - 2);
    g = c.createLinearGradient(0, y, 0, y + h);       // красные концы
    g.addColorStop(0, '#ff9a86'); g.addColorStop(0.35, '#ee2f1d'); g.addColorStop(1, '#6d0a05');
    c.fillStyle = g;
    for (const s of [0, 1]) {
      const cx = s ? x + w - cap : x;
      rr(c, cx, y, cap, h, 6); c.fill(); c.fillRect(s ? cx : cx + cap - 5, y, 5, h);
      c.fillStyle = '#0b0c13'; c.fillRect(s ? cx - 1 : cx + cap - 1, y, 2, h);
      c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(cx + 4, y + 2, cap - 8, 1.6);
      // огонёк на торце
      c.fillStyle = mix('#0f7fc4', '#aef4ff', 0.5 + 0.5 * Math.sin(t * 7 + s * 3)); c.fillRect(s ? x + w - 3 : x + 0.6, y + 3.4, 2.4, h - 6.8);
      c.fillStyle = g;
    }
    if (L) for (const gx of [x + 8, x + w - 8]) {
      c.fillStyle = '#0b0c13'; c.fillRect(gx - 3.6, y - 7, 7.2, 8); c.fillStyle = '#c9cfda'; c.fillRect(gx - 2.4, y - 6, 4.8, 7); c.fillStyle = '#ff3b24'; c.fillRect(gx - 1.3, y - 8.5, 2.6, 4);
    }
    if (C) { c.fillStyle = Math.sin(t * 6) > 0 ? '#7dff7a' : '#25c53c'; rr(c, x + 5, y - 2.4, w - 10, 3, 1.5); c.fill(); }
  }

  /* ── Враги: вращающиеся тела ── */
  function drawEnemy(c, e) {
    const r = e.r, a = e.t * 2.4;
    c.fillStyle = SHADOW; c.beginPath(); c.arc(e.x + SX, e.y + SY, r * 0.85, 0, 7); c.fill();
    c.save(); c.translate(e.x, e.y); c.lineWidth = 1.2; c.strokeStyle = '#0a0b14'; c.lineJoin = 'round';
    switch (e.kind % 4) {
      case 0: {                                     // куб
        const s = Math.sin(a) * 0.5;
        const T = [[0, -r], [r * 0.9, -r * 0.5 - s * 2], [0, 0], [-r * 0.9, -r * 0.5 + s * 2]];
        c.fillStyle = '#8ff0ff'; poly(c, T); c.fill(); c.stroke();
        c.fillStyle = '#1aa3cf'; poly(c, [T[3], [0, 0], [0, r], [-r * 0.9, r * 0.5]]); c.fill(); c.stroke();
        c.fillStyle = '#0c5f8c'; poly(c, [T[1], [0, 0], [0, r], [r * 0.9, r * 0.5]]); c.fill(); c.stroke(); break;
      }
      case 1: {                                     // пирамида
        const q = Math.cos(a) * r * 0.75;
        c.fillStyle = '#ff6a54'; poly(c, [[0, -r], [q, r * 0.95], [-r, r * 0.55]]); c.fill(); c.stroke();
        c.fillStyle = '#a81a10'; poly(c, [[0, -r], [r, r * 0.55], [q, r * 0.95]]); c.fill(); c.stroke(); break;
      }
      case 2:                                       // молекула
        for (let k = 0; k < 3; k++) {
          const q = a + k * 2.094, x = Math.cos(q) * r * 0.55, y = Math.sin(q) * r * 0.55, col = ['#ffd21f', '#ff8a1c', '#f7f3d0'][k];
          c.fillStyle = col; c.beginPath(); c.arc(x, y, r * 0.5, 0, 7); c.fill(); c.stroke();
          c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(x - 1.6, y - 1.8, 1.3, 0, 7); c.fill();
        }
        break;
      default: {                                    // конус-волчок
        c.rotate(Math.sin(a) * 0.35);
        const g = c.createLinearGradient(-r, 0, r, 0); g.addColorStop(0, '#0f7a24'); g.addColorStop(0.4, '#8dff8a'); g.addColorStop(1, '#0a5218');
        c.fillStyle = g; c.beginPath(); c.moveTo(-r * 0.9, -r * 0.35); c.lineTo(0, r); c.lineTo(r * 0.9, -r * 0.35); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#d8ffd0'; c.beginPath(); c.ellipse(0, -r * 0.35, r * 0.9, r * 0.36, 0, 0, 7); c.fill(); c.stroke();
        c.fillStyle = '#e63329'; c.beginPath(); c.arc(0, -r * 0.62, r * 0.28, 0, 7); c.fill(); c.stroke();
      }
    }
    c.restore();
  }

  /* ── Боссы: литые машины с заклёпками ── */
  function vgrad(c, y, h, a) { const g = c.createLinearGradient(0, y, 0, y + h); a.forEach((v, i) => g.addColorStop(i / (a.length - 1), v)); return g; }
  function eye(c, x, y, r, ch) {
    c.fillStyle = '#0a0508'; c.beginPath(); c.arc(x, y, r + 2.5, 0, 7); c.fill();
    c.fillStyle = mix('#e0190c', '#ffe9a0', ch); c.beginPath(); c.arc(x, y, r + ch * 2, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.4, r * 0.28, 0, 7); c.fill();
  }
  function drawBoss(c, B, W, t) {
    const x = B.x - B.bw / 2, y = B.y - B.bh / 2, w = B.bw, h = B.bh, k = B.dead ? Math.max(0, 1 - B.deathT / 1.4) : 1;
    if (k <= 0) return;
    const ch = B.charge > 0 ? 1 - B.charge / 0.55 : 0, look = Math.max(-1, Math.min(1, (W.paddle.x - B.x) / 160)), cx = B.x, cy = B.y;
    c.save(); c.globalAlpha = k; c.lineJoin = 'round';
    if (B.dead) c.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    c.fillStyle = SHADOW; rr(c, x + 9, y + 11, w, h, 14); c.fill();
    c.strokeStyle = '#0a0b14'; c.lineWidth = 2.2;
    let shape;
    if (B.type === 'sentinel') {
      shape = [[x + 14, y], [x + w - 14, y], [x + w, y + h * 0.45], [x + w - 20, y + h], [x + 20, y + h], [x, y + h * 0.45]];
      c.fillStyle = vgrad(c, y, h, ['#e6eaf2', '#8b94a6', '#3c4253']); poly(c, shape); c.fill(); c.stroke();
      c.fillStyle = vgrad(c, y, h, ['#ff8b78', '#c8231a', '#5f0a06']);
      poly(c, [[x + 14, y], [x + 34, y], [x + 20, y + h * 0.45], [x, y + h * 0.45]]); c.fill(); c.stroke();
      poly(c, [[x + w - 14, y], [x + w - 34, y], [x + w - 20, y + h * 0.45], [x + w, y + h * 0.45]]); c.fill(); c.stroke();
      c.fillStyle = '#0b0c14'; rr(c, x + 24, y + h * 0.27, w - 48, h * 0.42, 5); c.fill();
      eye(c, cx + look * (w / 2 - 38), y + h * 0.48, 5.5, ch);
      c.fillStyle = '#23283a'; for (let i = 0; i < 6; i++) c.fillRect(x + 30 + i * (w - 64) / 5, y + h - 8, 4, 5);
    } else if (B.type === 'crystal') {
      const P = [[cx, y], [x + w, cy - h * 0.1], [x + w * 0.78, y + h], [x + w * 0.22, y + h], [x, cy - h * 0.1]], q = [cx, cy + 2];
      shape = P;
      const f = Math.floor(t * 3) % 5, cols = ['#e9b6ff', '#8a35cf', '#5a1d99', '#a352e6', '#d48bff'];
      P.forEach((p, i) => { c.fillStyle = i === f ? '#f8e6ff' : cols[i]; poly(c, [p, P[(i + 1) % 5], q]); c.fill(); });
      poly(c, P); c.stroke(); c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.6)';
      P.forEach(p => { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); });
      eye(c, cx + look * 14, cy + 4, 6, ch);
    } else if (B.type === 'hive') {
      c.fillStyle = vgrad(c, y, h, ['#f0b54a', '#a8651a', '#4c2807']); rr(c, x, y, w, h, 18); c.fill(); c.stroke();
      const hr = h * 0.25;
      for (let i = 0; i < 8; i++) {
        const u = x + w * (0.13 + 0.247 * (i % 4)) + (i > 3 ? 0 : 0), v = y + (i > 3 ? h * 0.74 : h * 0.27);
        c.fillStyle = Math.sin(t * 3 + i * 1.7) > 0.2 ? '#ffd84a' : '#5e3208';
        poly(c, [0, 1, 2, 3, 4, 5].map(n => [u + Math.cos(n * Math.PI / 3) * hr, v + Math.sin(n * Math.PI / 3) * hr * 0.86])); c.fill(); c.lineWidth = 1.6; c.stroke();
      }
      eye(c, cx + look * 8, cy, 7, ch);
    } else {
      c.strokeStyle = 'rgba(210,220,235,.35)'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 96, 0, 7); c.stroke();   // рельс спутников
      c.strokeStyle = '#0a0b14'; c.lineWidth = 2.2;
      c.fillStyle = vgrad(c, y, h, ['#f1f4f9', '#8f98a9', '#2d3240']); c.beginPath(); c.ellipse(cx, cy, w / 2, h / 2, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = vgrad(c, y, h, ['#ffcf5a', '#ea5a12', '#6d1204']); c.beginPath(); c.ellipse(cx, cy, w * 0.34, h * 0.33, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#3a4152'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + t * 0.4; c.beginPath(); c.arc(cx + Math.cos(a) * w * 0.43, cy + Math.sin(a) * h * 0.42, 2, 0, 7); c.fill(); }
      eye(c, cx + look * 20, cy, 7, ch);
      for (const s of B.sats) {
        c.fillStyle = SHADOW; c.beginPath(); c.arc(s.x + SX, s.y + SY, s.r, 0, 7); c.fill();
        const g = c.createRadialGradient(s.x - 4, s.y - 4, 1, s.x, s.y, s.r); g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#9aa3b4'); g.addColorStop(1, '#343a49');
        c.fillStyle = g; c.beginPath(); c.arc(s.x, s.y, s.r, 0, 7); c.fill(); c.stroke();
      }
    }
    if (B.flash > 0) { c.globalAlpha = k * B.flash * 0.75; c.fillStyle = '#fff'; if (shape) poly(c, shape); else if (B.type === 'hive') rr(c, x, y, w, h, 18); else { c.beginPath(); c.ellipse(cx, cy, w / 2, h / 2, 0, 0, 7); } c.fill(); }
    c.restore();
  }
  function bossBar(c, B) {                          // прочность — красными делениями
    const w = LW - 48, x = 24, y = 12, n = B.maxHp, g = w / n, left = Math.ceil(B.hp);
    c.fillStyle = 'rgba(4,4,12,.82)'; c.fillRect(x - 5, y - 5, w + 10, 24);
    label(c, B.name, x, y + 1.5, 10, '#ffe36b', 'left'); label(c, left + ' / ' + n, x + w, y + 1.5, 10, '#fff', 'right');
    for (let i = 0; i < n; i++) { c.fillStyle = i < left ? '#e8291b' : '#3a1512'; c.fillRect(x + i * g, y + 9, g - 1.5, 6); if (i < left) { c.fillStyle = '#ff9d8a'; c.fillRect(x + i * g, y + 9, g - 1.5, 1.6); } }
  }

  /* ── Осколки, искры, надписи — плоские, без свечения ── */
  function drawFx(c, fx) {
    for (const r of fx.rings) { const k = r.t / r.life; c.globalAlpha = 1 - k; c.strokeStyle = r.col; c.lineWidth = r.w * (1 - k) + 1; c.beginPath(); c.arc(r.x, r.y, 4 + r.r1 * (1 - (1 - k) * (1 - k)), 0, 7); c.stroke(); }
    for (const p of fx.parts) { const q = 1 - p.t / p.life, s = p.sz * (0.5 + q * 0.6); c.globalAlpha = Math.min(1, q * 1.8); c.fillStyle = p.col; c.fillRect(p.x - s / 2, p.y - s / 2, s, s); }
    fx.drawShards(c);
    for (const s of fx.texts) { const k = s.t / s.life; c.globalAlpha = Math.min(1, (1 - k) * 2); label(c, s.s, Math.max(40, Math.min(LW - 40, s.x)), s.y - k * 30, s.size, s.col); }
    c.globalAlpha = 1;
  }

  function preview(canvas, def, done) {
    const c = canvas.getContext('2d'), k = canvas.width / LW;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    const pal = TILE[def.world || 0]; c.fillStyle = pal[0]; c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = pal[2]; for (let j = 0; j < 9; j++) for (let i = j & 1; i < 14; i += 2) c.fillRect(i * 10, j * 10, 10, 10);
    if (def.boss) {
      const B = { type: def.boss, x: canvas.width / 2 / 0.72, y: canvas.height / 2 / 0.72, bw: 128, bh: 56, charge: 0, flash: 0, dead: false, sats: [] };
      c.setTransform(0.72, 0, 0, 0.72, 0, 0); drawBoss(c, B, { paddle: { x: B.x } }, 1); c.setTransform(1, 0, 0, 1, 0, 0);
      if (done) { c.fillStyle = 'rgba(20,130,50,.35)'; c.fillRect(0, 0, canvas.width, canvas.height); }
      return;
    }
    const s = Math.min(1, canvas.height / k / (def.map.length * CH + 8));
    c.setTransform(k, 0, 0, k * s, 0, 0);
    def.map.forEach((row, r) => { for (let i = 0; i < 13; i++) {
      const q = row[i]; if (!q || q === '.') continue;
      brickO(c, { x: i * CW, y: 4 + r * CH, ch: q, kind: BRICK[q] ? 'n' : q === '#' ? 'g' : q, hp: 0, max: 0 });
    } });
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ═══ Кадр ═══ */
  function frame(ctx, view, W, fx, t, opt) {
    const H = W.H, sx = view.sx, sy = view.sy, c = ctx, wi = W.def.world || 0;
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (view.bgKey !== view.cur) { renderBg(view.bg, H, sx, sy, W.def, wi % 4); view.cur = view.bgKey; }
    if (W.dirty || view.layerKey !== view.lcur) { renderLayer(view.layer, W, sx, sy); view.lcur = view.layerKey; }
    c.drawImage(view.bg, 0, 0);
    let ox = 0, oy = 0;
    if (fx.shake > 0.3) { ox = (Math.random() - 0.5) * fx.shake; oy = (Math.random() - 0.5) * fx.shake; }
    c.save();
    c.setTransform(sx, 0, 0, sy, M * sx, M * sy);
    // проход B: в правой трубе открыт люк
    const p = W.paddle, wy = p.y - 14, wh = PAD_H + 28;
    if (W.warp || W.exiting) {
      c.fillStyle = '#06060e'; c.fillRect(LW, wy, M, wh);
      c.fillStyle = Math.sin(t * 10) > 0 ? '#ff5ad8' : '#8d1b74'; c.fillRect(LW, wy - 3, M, 3); c.fillRect(LW, wy + wh, M, 3);
    }
    c.beginPath(); c.rect(0, 0, LW, H); if (W.warp || W.exiting) c.rect(LW, wy, M, wh); c.clip();
    c.setTransform(1, 0, 0, 1, ox * sx, oy * sy); 
    const lh = Math.min(view.ph, Math.ceil((M + ACore.TOP + W.rows * CH + SY + 2) * sy));   // слой — только до нижнего ряда кирпичей
    c.drawImage(view.layer, 0, 0, view.pw, lh, 0, 0, view.pw, lh);
    c.setTransform(sx, 0, 0, sy, (M + ox) * sx, (M + oy) * sy);

    const sweep = (t * 260) % 1500 - 100;
    for (const b of W.bricks) {
      if (!b.alive) {
        if (b.kind === 'h' && b.regen > 0) {          // место «живого» кирпича
          const k = 1 - b.regen / 9;
          c.strokeStyle = 'rgba(140,255,235,.6)'; c.lineWidth = 1; c.setLineDash([3, 3]); c.strokeRect(b.x + 2, b.y + 2, CW - 4, CH - 4); c.setLineDash([]);
          c.fillStyle = '#3fe0cc'; c.fillRect(b.x + 3, b.y + CH - 5, (CW - 6) * k, 2);
        }
        continue;
      }
      if (b.kind === 'x') { c.fillStyle = Math.sin(t * 6 + b.c) > 0 ? '#fff2a0' : '#ff5a1e'; c.beginPath(); c.arc(b.x + CW / 2 - 0.3, b.y + CH / 2 - 0.4, 3.2, 0, 7); c.fill(); }
      else if ((b.kind === 's' || b.kind === 'g') && !opt.calm) {
        const d = sweep - (b.x + b.y * 0.6);
        if (d > -6 && d < CW - 4) { c.fillStyle = 'rgba(255,255,255,.75)'; const a = Math.max(0.5, d), z = Math.min(CW - 2, d + 6); if (z > a) c.fillRect(b.x + a, b.y + 1, z - a, CH - 3); }
      }
      if (b.flash > 0) { c.fillStyle = `rgba(255,255,255,${(b.flash * 0.8).toFixed(3)})`; c.fillRect(b.x + 0.5, b.y + 0.5, CW - 1, CH - 1); }
    }
    if (W.net) {                                      // барьер F
      const y = H - NET_Y; c.fillStyle = '#0a0b14'; c.fillRect(0, y - 1, LW, 6);
      for (let i = 0; i < 26; i++) { c.fillStyle = (i + Math.floor(t * 8)) & 1 ? '#c98bff' : '#7a2fd0'; c.fillRect(i * 16, y, 15, 4); }
    }
    const kk = Math.max(sx, 1);
    for (const q of W.capsules) drawCap(c, q, kk);
    for (const l of W.lasers) { c.fillStyle = '#ff3b1c'; c.fillRect(l.x - 2, l.y - 10, 4, 14); c.fillStyle = '#ffe9a8'; c.fillRect(l.x - 0.8, l.y - 9, 1.6, 12); }
    for (const e of W.enemies) if (e.alive) drawEnemy(c, e);
    if (W.boss) drawBoss(c, W.boss, W, t);
    for (const m of W.marks) {
      c.strokeStyle = 'rgba(255,80,50,.55)'; c.setLineDash([6, 8]); c.lineWidth = 2; c.beginPath(); c.moveTo(m.x, 0); c.lineTo(m.x, H); c.stroke(); c.setLineDash([]);
      if (Math.sin(t * 20) > -0.3) label(c, '!', m.x, 46, 18, '#ffde3a');
    }
    for (const s of W.shots) {
      c.fillStyle = SHADOW; c.beginPath(); c.arc(s.x + SX, s.y + SY, SHOT_R, 0, 7); c.fill();
      c.fillStyle = '#3a0500'; c.beginPath(); c.arc(s.x, s.y, SHOT_R + 1, 0, 7); c.fill();
      c.fillStyle = Math.sin(t * 24) > 0 ? '#ffcf3a' : '#ff5a1e'; c.beginPath(); c.arc(s.x, s.y, SHOT_R - 0.4, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x - 1, s.y - 1, 1.6, 0, 7); c.fill();
    }
    if (W.warp) for (let k = 0; k < 3; k++) { c.globalAlpha = 0.3 + 0.7 * ((k / 3 + t * 2) % 1); label(c, '►', LW - 40 + k * 12, p.y + PAD_H / 2, 10, '#ff7be2'); c.globalAlpha = 1; }
    if (W.state !== 'over') drawPaddle(c, W, t);
    const mega = W.power === 'M', bs = ballSpr(kk, mega);
    for (const b of W.balls) {
      const tr = b.trail, col = mega ? '255,150,30' : '225,235,250';
      for (let i = mega ? 0 : Math.max(0, tr.length - 5); i < tr.length; i++) { const k = (i + 1) / tr.length; c.fillStyle = `rgba(${col},${((mega ? 0.4 : 0.16) * k).toFixed(3)})`; c.beginPath(); c.arc(tr[i][0], tr[i][1], R * (0.4 + 0.5 * k), 0, 7); c.fill(); }
      c.fillStyle = SHADOW; c.beginPath(); c.arc(b.x + SX, b.y + SY, R, 0, 7); c.fill();
      c.drawImage(bs, b.x - 8, b.y - 8, 16, 16);
      if (b.held && b.holdT < (b.start ? 5 : 2.5)) { c.strokeStyle = '#ffe36b'; c.lineWidth = 1.8; c.beginPath(); c.arc(b.x, b.y, R + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * b.holdT / (b.start ? 5 : 2.5)); c.stroke(); }
    }
    drawFx(c, fx);
    c.setTransform(sx, 0, 0, sy, M * sx, M * sy);
    if (W.boss && !W.boss.dead) bossBar(c, W.boss);
    const mult = Math.min(5, 1 + Math.floor(W.combo / 3));
    if (W.combo >= 3 && W.comboT > 0) { c.globalAlpha = Math.min(1, W.comboT * 2); label(c, `КОМБО ${W.combo} · ×${mult}`, LW / 2, W.boss ? 46 : 26, 15, mult >= 5 ? '#ff6a4a' : mult >= 3 ? '#ffe03a' : '#fff'); c.globalAlpha = 1; }
    const pw = W.activePower();
    if (pw) {
      const txt = CAPS[pw].name.toUpperCase() + (pw === 'M' ? ' ' + Math.ceil(W.powerT) : '');
      c.font = `400 10px ${FONT}`; const tw = c.measureText(txt).width + 30, x = LW - tw - 6, y = H - 24;
      c.fillStyle = 'rgba(4,4,12,.8)'; c.fillRect(x, y, tw, 17); c.fillStyle = CAPC[pw]; rr(c, x + 3, y + 4, 17, 9, 4.5); c.fill();
      label(c, pw, x + 11.5, y + 9, 8, '#fff36b'); c.fillStyle = '#fff'; c.font = `400 10px ${FONT}`; c.textAlign = 'left'; c.fillText(txt, x + 24, y + 9.2);
    }
    if (opt.ready > 0) label(c, 'ПРИГОТОВЬТЕСЬ', LW / 2, H * 0.58, 22, '#ffe36b');
    else if (opt.intro > 0) {
      c.globalAlpha = Math.min(1, opt.intro / 0.4); const y = H * 0.56;
      label(c, opt.introTitle, LW / 2, y, 28, '#ff4a34'); label(c, opt.introSub, LW / 2, y + 28, 15, '#fff');
      (opt.introTip || []).forEach((s, i) => label(c, s, LW / 2, y + 54 + i * 19, 12.5, '#ffe36b')); c.globalAlpha = 1;
    } else if (opt.hint && W.hasHeld() && W.state === 'play' && Math.sin(t * 5) > -0.4) label(c, opt.hint, LW / 2, p.y - 46, 13, '#fff');
    if (fx.flash > 0) { c.fillStyle = `rgba(255,255,255,${(fx.flash * 0.6).toFixed(3)})`; c.fillRect(0, 0, LW, H); }
    c.restore();
    c.setTransform(sx, 0, 0, sy, M * sx, M * sy);
    for (let g = 0; g < 2; g++) if (W.gates[g] > 0) gate(c, g ? LW - 112 : 112, Math.sin(Math.min(1, W.gates[g] / 0.9) * Math.PI));
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  return { frame, preview, M, BRICK, CAPC };
})();
