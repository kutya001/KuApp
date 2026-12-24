'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Отрисовка: камера (метры → пиксели), площадка, щит со стойкой, кольцо в перспективе
 * (задняя половина дужки — за мячом, передняя — поверх), сетка-«ткань», игрок, мячи,
 * подсказка траектории, стрелка и кольцо силы, ветер, частицы.
 * Визуальные эффекты (сетка, частицы, камера) обновляются tick() с фиксированным шагом 1/60 с.
 * ═════════════════════════════════════════════════════════════ */
const BBRender = (function () {
  'use strict';
  const P = BB.P;
  const PAL = { cyan: '#00e5ff', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b', red: '#ff5d7d', blue: '#5b8cff',
                orange: '#ff9f43', pink: '#ff4dd2', text: '#eef2ff', muted: '#8f9ac2' };
  const SKINS = [
    { c1: '#ffac62', c2: '#c25000', line: '#2a1200', glow: '#ff9f43' },
    { c1: '#7ff6ff', c2: '#0055ff', line: '#ffffff', glow: '#00e5ff' },
    { c1: '#ffe066', c2: '#b8860b', line: '#4a3500', glow: '#ffd60a' },
    { c1: '#8dff7a', c2: '#008000', line: '#002200', glow: '#51f58b' },
    { c1: '#ff7fa8', c2: '#c2185b', line: '#880e4f', glow: '#ff4dd2' },
    { c1: '#e7a0ff', c2: '#7b1fa2', line: '#4a148c', glow: '#c77dff' }
  ];
  const MONEY = { c1: '#fff3a8', c2: '#d4a000', line: '#ff4dd2', glow: '#ffd60a' };
  const lerp = (a, b, t) => a + (b - a) * t;
  // огни арены: доли ширины/высоты «неба», размер, цвет, мерцание
  const LIGHTS = (() => {
    const r = BB.rng(20261023), out = [], cols = ['#00e5ff', '#ff4dd2', '#eef2ff', '#c77dff', '#ffd60a'];
    for (let i = 0; i < 22; i++) out.push({ x: r(), y: 0.08 + r() * 0.8, r: 0.8 + r() * 1.8, a: 0.18 + r() * 0.3, c: cols[Math.floor(r() * cols.length)], f: 0.6 + r() * 1.6, p: r() * 6.3 });
    return out;
  })();

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const R = {
      W: 360, H: 400, DPR: 1, FLOOR: 26,
      cam: { s: 50, ox: 0, oy: 0 }, camT: null,
      parts: [], streaks: [], net: null, shakeA: 0, shakeX: 0, shakeY: 0,
      rimFlash: 0, boardFlash: 0, boardColor: PAL.cyan, boardAlarm: false, skin: 0, time: 0
    };

    /* ── Камера ── */
    R.resize = function (w, h, dpr) {
      R.W = w; R.H = h; R.DPR = dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      // полоса пола под площадкой: на высоком (портретном) поле — шире, это ещё и место для пальца
      R.FLOOR = Math.round(h > w * 1.2 ? Math.max(30, Math.min(120, h * 0.15)) : Math.max(18, Math.min(34, h * 0.07)));
      if (R.roi) R.fit(R.roi, true);
    };
    // область сцены (метры), которую нужно показать целиком; пол — у нижнего края
    R.fit = function (roi, instant) {
      R.roi = roi;
      const w = roi.x1 - roi.x0, hh = roi.y1;
      const s = Math.min(R.W / w, (R.H - R.FLOOR - 6) / hh);
      // поле выше, чем нужно сцене (портрет, дальний бросок): лишнее делим между полом и «небом» — сцена по центру
      const extra = R.H - R.FLOOR - 6 - s * hh;
      const floor = extra > 20 ? Math.min(R.H * 0.36, R.FLOOR + extra * 0.38) : R.FLOOR;
      const t = { s, ox: (R.W - s * w) / 2 - s * roi.x0, oy: R.H - floor };
      if (instant || !R.camT) { R.cam = Object.assign({}, t); }
      R.camT = t;
    };
    R.roiFor = function (world, withRack) {
      const sc = world.sc, m = sc.hMotion;
      const ax = m && (m.kind === 'h' || m.kind === 'orbit') ? m.amp : 0;
      const ay = m && (m.kind === 'v' || m.kind === 'orbit') ? (m.ampY != null ? m.ampY : m.amp) : 0;
      let y1 = Math.max(4.9, sc.hy0 + ay + P.boardAbove + 0.5);
      for (const o of sc.obs) {
        const oy = o.motion && (o.motion.kind === 'v' || o.motion.kind === 'orbit') ? (o.motion.ampY != null ? o.motion.ampY : o.motion.amp) : 0;
        y1 = Math.max(y1, o.y0 + o.h / 2 + oy + 0.35);
      }
      return { x0: sc.spot - (withRack ? 1.1 : 0.7), x1: sc.hx0 + ax + P.boardX + P.boardT + 0.8, y1 };
    };
    const X = x => R.cam.ox + x * R.cam.s;
    const Y = y => R.cam.oy - y * R.cam.s;
    R.toScreen = (x, y) => ({ x: X(x) + R.shakeX, y: Y(y) + R.shakeY });
    R.shake = a => { R.shakeA = Math.max(R.shakeA, a); };

    /* ── Сетка кольца: «ткань» из узлов (визуальная; на физику мяча не влияет) ── */
    const ROWS = 5, COLS = 7;
    function makeNet(hx, hy) {
      const nodes = [];
      for (let r = 0; r < ROWS; r++) {
        const f = r / (ROWS - 1), half = P.A + (P.netBot - P.A) * f, y = hy - P.netLen * f;
        for (let c = 0; c < COLS; c++) {
          const x = hx - half + 2 * half * c / (COLS - 1);
          nodes.push({ x, y, ox: x, oy: y, rx: -half + 2 * half * c / (COLS - 1), ry: -P.netLen * f });
        }
      }
      const links = [];
      const L = (a, b) => links.push([a, b, Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y)]);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        if (c < COLS - 1) L(i, i + 1);
        if (r < ROWS - 1) { L(i, i + COLS); if (c < COLS - 1) { L(i, i + COLS + 1); L(i + 1, i + COLS); } }
      }
      return { nodes, links, hx, hy };
    }
    function netTick(net, hx, hy, balls) {
      const dt = 1 / 60;
      for (let i = 0; i < net.nodes.length; i++) {
        const n = net.nodes[i];
        if (i < COLS) { n.x = hx + n.rx; n.y = hy; n.ox = n.x; n.oy = n.y; continue; }
        const vx = (n.x - n.ox) * 0.96, vy = (n.y - n.oy) * 0.96;
        n.ox = n.x; n.oy = n.y;
        // тянется к форме сетки (упругость) + тяжесть
        n.x += vx + (hx + n.rx - n.x) * 0.06;
        n.y += vy + (hy + n.ry - n.y) * 0.06 - 2.5 * dt * dt;
      }
      for (let k = 0; k < 3; k++) for (const [a, b, d0] of net.links) {
        const A = net.nodes[a], B = net.nodes[b];
        const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1e-6;
        if (d <= d0 * 1.0) continue;                         // нить не сжимается — только не растягивается
        const f = (d - d0) / d * 0.5;
        if (a >= COLS) { A.x += dx * f; A.y += dy * f; }
        if (b >= COLS) { B.x -= dx * f; B.y -= dy * f; }
      }
      // мяч раздвигает нити
      for (const b of balls) {
        if (Math.abs(b.x - hx) > 0.6 || b.y > hy + 0.3 || b.y < hy - P.netLen - 0.4) continue;
        const rr = P.R * 1.04;
        for (let i = COLS; i < net.nodes.length; i++) {
          const n = net.nodes[i], dx = n.x - b.x, dy = n.y - b.y, d = Math.hypot(dx, dy);
          if (d < rr && d > 1e-6) { n.x = b.x + dx / d * rr; n.y = b.y + dy / d * rr; }
        }
      }
    }
    R.netSwish = function (strength) {
      if (!R.net) return;
      for (let i = COLS; i < R.net.nodes.length; i++) { const n = R.net.nodes[i]; n.oy += 0.012 * strength * (1 + (i % 3)); }
    };

    /* ── Частицы и ветер ── */
    R.burst = function (x, y, color, n, speed) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * (speed || 2.5);
        R.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 1, life: 1, decay: 0.018 + Math.random() * 0.025, size: 0.02 + Math.random() * 0.04, color });
      }
      if (R.parts.length > 260) R.parts.splice(0, R.parts.length - 260);
    };
    function streaksFor(wind) {
      const n = Math.round(Math.min(22, 6 + Math.abs(wind) * 2.6));
      while (R.streaks.length < n) R.streaks.push({ x: Math.random(), y: 0.12 + Math.random() * 0.8, l: 0.4 + Math.random() * 0.8, a: 0.05 + Math.random() * 0.12, k: 0.6 + Math.random() * 0.8 });
      R.streaks.length = n;
    }

    // визуальный шаг 1/60 с: камера, сетка, частицы, ветер, вспышки
    R.tick = function (world, ballsForNet) {
      const dt = 1 / 60;
      R.time += dt;
      if (R.camT) {
        const k = 1 - Math.exp(-dt * 7);
        R.cam.s = lerp(R.cam.s, R.camT.s, k); R.cam.ox = lerp(R.cam.ox, R.camT.ox, k); R.cam.oy = lerp(R.cam.oy, R.camT.oy, k);
      }
      const H = world.H;
      if (!R.net || Math.abs(R.net.hx - H.x) > 3 || Math.abs(R.net.hy - H.y) > 3) R.net = makeNet(H.x, H.y);
      R.net.hx = H.x; R.net.hy = H.y;
      netTick(R.net, H.x, H.y, ballsForNet || world.balls);
      for (const p of R.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 6 * dt; p.vx *= 0.98; p.life -= p.decay; }
      if (R.parts.length) R.parts = R.parts.filter(p => p.life > 0);
      const wind = world.sc.wind;
      streaksFor(wind);
      for (const s of R.streaks) { s.x += (wind / 14) * s.k * dt * (wind ? 1 : 0); if (s.x > 1.15) s.x -= 1.3; if (s.x < -0.15) s.x += 1.3; }
      R.rimFlash = Math.max(0, R.rimFlash - dt * 5);
      R.boardFlash = Math.max(0, R.boardFlash - dt * 1.6);
      if (R.shakeA > 0.05) { R.shakeX = (Math.random() - 0.5) * R.shakeA; R.shakeY = (Math.random() - 0.5) * R.shakeA; R.shakeA *= 0.82; }
      else { R.shakeA = 0; R.shakeX = 0; R.shakeY = 0; }
    };

    /* ── Рисование частей ── */
    function bg(sc) {
      const W = R.W, H = R.H, fy = R.cam.oy;
      ctx.fillStyle = 'rgba(4,6,22,0.62)';
      ctx.fillRect(0, 0, W, H);
      // мягкие «прожекторы арены»
      let g = ctx.createRadialGradient(W * 0.2, 0, 0, W * 0.2, 0, W * 0.7);
      g.addColorStop(0, 'rgba(0,229,255,0.10)'); g.addColorStop(1, 'rgba(0,229,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      g = ctx.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, W * 0.6);
      g.addColorStop(0, 'rgba(255,77,210,0.08)'); g.addColorStop(1, 'rgba(255,77,210,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // далёкие огни арены (боке) — над площадкой, чтобы «небо» не было пустым
      const top = Math.max(30, fy - (4.9 + 0.6) * R.cam.s);
      for (const L of LIGHTS) {
        const lx = L.x * W, ly = L.y * top, tw = 0.65 + 0.35 * Math.sin(R.time * L.f + L.p);
        ctx.globalAlpha = L.a * tw;
        ctx.fillStyle = L.c;
        ctx.beginPath(); ctx.arc(lx, ly, L.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = L.a * tw * 0.25;
        ctx.beginPath(); ctx.arc(lx, ly, L.r * 3.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // пол: полоса с отражением и разметкой
      g = ctx.createLinearGradient(0, fy, 0, H);
      g.addColorStop(0, 'rgba(0,229,255,0.14)'); g.addColorStop(1, 'rgba(0,229,255,0.02)');
      ctx.fillStyle = g; ctx.fillRect(0, fy, W, H - fy);
      ctx.save();
      ctx.shadowColor = PAL.cyan; ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(0,229,255,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();
      ctx.restore();
      // доски площадки в перспективе (сходятся к точке над центром)
      if (H - fy > 40) {
        ctx.save();
        ctx.beginPath(); ctx.rect(0, fy, W, H - fy); ctx.clip();
        const vx = W / 2, vy = fy - (H - fy) * 2.2;
        ctx.strokeStyle = 'rgba(0,229,255,0.07)'; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = -8; k <= 8; k++) { const bx = W / 2 + k * W / 6; ctx.moveTo(vx + (bx - vx) * ((fy - vy) / (H - vy)), fy); ctx.lineTo(bx, H); }
        for (let k = 1; k <= 4; k++) { const yy = fy + (H - fy) * (k * k) / 20; ctx.moveTo(0, yy); ctx.lineTo(W, yy); }
        ctx.stroke();
        // отражение кольца и щита на «лакированном» полу
        ctx.restore();
      }
      // метки расстояния каждый метр от кольца
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let m = 1; m <= 12; m++) { const x = X(sc.hx0 - m); if (x < 0) break; ctx.moveTo(x, fy + 2); ctx.lineTo(x, fy + 6); }
      ctx.stroke();
      // трёхочковая и штрафная — неоновые засечки на полу
      const mark = (d, col, label) => {
        const x = X(sc.hx0 - d);
        if (x < 4 || x > W - 4) return;
        ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.moveTo(x, fy - 1); ctx.lineTo(x, fy + 8); ctx.stroke();
        ctx.globalAlpha = 1;
        if (label && Math.abs(x - X(sc.spot)) > 46) {
          ctx.fillStyle = col; ctx.globalAlpha = 0.7; ctx.font = "500 9px 'Rubik', sans-serif";
          const tw = ctx.measureText(label).width;
          ctx.textAlign = 'center';
          ctx.fillText(label, Math.max(4 + tw / 2, Math.min(W - 4 - tw / 2, x)), Math.min(R.H - 3, fy + 19)); ctx.globalAlpha = 1;
        }
      };
      mark(BBLevels.FT, 'rgba(238,242,255,0.5)', 'ШТРАФНАЯ');
      mark(BBLevels.THREE, 'rgba(255,77,210,0.8)', '3 ОЧКА');
    }

    function wind(sc) {
      const w = sc.wind;
      if (!w) return;
      ctx.save();
      ctx.lineCap = 'round';
      const dir = Math.sign(w);
      for (const s of R.streaks) {
        const x = s.x * R.W, y = s.y * (R.cam.oy - 10), l = s.l * (14 + Math.abs(w) * 7);
        ctx.strokeStyle = `rgba(190,235,255,${s.a * Math.min(1, Math.abs(w) / 3 + 0.35)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * l, y); ctx.stroke();
      }
      ctx.restore();
    }

    // «глянцевый» пол: размытые отражения неона под щитом, кольцом, игроком, препятствиями и мячами
    function reflections(H, sc, balls, tr) {
      const fy = R.cam.oy, band = R.H - fy, s = R.cam.s;
      if (band < 12) return;
      const strip = (x0, x1, len, col, a) => {
        const L = Math.min(band, len);
        const g = ctx.createLinearGradient(0, fy, 0, fy + L);
        g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0));
        ctx.fillStyle = g; ctx.fillRect(x0, fy + 1, x1 - x0, L);
      };
      ctx.save();
      const bx = X(H.x + P.boardX);
      strip(bx - 3, bx + Math.max(4, P.boardT * s) + 3, (P.boardAbove + P.boardBelow) * s * 0.9, R.boardAlarm ? 'rgba(255,93,125,A)' : 'rgba(0,229,255,A)', 0.2);
      strip(X(H.x - P.A), X(H.x + P.A), 0.9 * s, 'rgba(255,159,67,A)', 0.1);
      strip(X(sc.spot - 0.2), X(sc.spot + 0.2), 1.4 * s, 'rgba(0,229,255,A)', 0.13);
      const mm = { dx: 0, dy: 0, vx: 0, vy: 0 };
      for (const o of sc.obs) {
        const q = BB.motionAt(o.motion, tr, mm), oy = o.y0 + q.dy;
        if (oy - o.h / 2 < 1.2) strip(X(o.x0 + q.dx - o.w / 2), X(o.x0 + q.dx + o.w / 2), o.h * s * 0.6, 'rgba(91,140,255,A)', 0.14);
      }
      for (const b of balls) {
        const k = Math.max(0, 1 - b.y / 5) * (b.fade == null ? 1 : b.fade);
        if (k > 0.02) strip(X(b.x - P.R), X(b.x + P.R), 0.8 * s, 'rgba(255,159,67,A)', +(0.16 * k).toFixed(3));
      }
      ctx.restore();
    }

    function stand(H) {
      // стойка за щитом: опора на полу, столб, вынос к щиту — приглушённо, чтобы не отвлекать
      const s = R.cam.s, bx = H.x + P.boardX + P.boardT, px = bx + 0.55;
      ctx.save();
      ctx.strokeStyle = 'rgba(143,154,194,0.38)'; ctx.fillStyle = 'rgba(143,154,194,0.08)';
      ctx.lineWidth = Math.max(2, 0.07 * s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(X(px), Y(0.3)); ctx.lineTo(X(px), Y(H.y + 0.3)); ctx.lineTo(X(bx + 0.06), Y(H.y + 0.3));
      ctx.moveTo(X(px), Y(H.y - 0.25)); ctx.lineTo(X(bx + 0.06), Y(H.y + 0.15));
      ctx.stroke();
      ctx.lineWidth = 1.5;
      const bw = 0.6 * s, bh = 0.3 * s;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(X(px) - bw / 2, Y(0.3), bw, bh, 4); else ctx.rect(X(px) - bw / 2, Y(0.3), bw, bh);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    function board(H) {
      const x0 = X(H.x + P.boardX), x1 = X(H.x + P.boardX + P.boardT), y0 = Y(H.y + P.boardAbove), y1 = Y(H.y - P.boardBelow);
      const flash = R.boardFlash, col = R.boardAlarm ? PAL.red : flash > 0 ? R.boardColor : PAL.cyan;
      ctx.save();
      ctx.fillStyle = 'rgba(200,240,255,0.12)';
      ctx.fillRect(x0, y0, Math.max(2, x1 - x0), y1 - y0);
      ctx.shadowColor = col; ctx.shadowBlur = 12 + 14 * flash + (R.boardAlarm ? 10 : 0);
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, Math.max(2, x1 - x0), y1 - y0);
      ctx.restore();
      // крепление кольца
      ctx.strokeStyle = 'rgba(255,159,67,0.55)'; ctx.lineWidth = Math.max(2, 0.035 * R.cam.s);
      ctx.beginPath(); ctx.moveTo(X(H.x + P.A), Y(H.y)); ctx.lineTo(x0, Y(H.y)); ctx.moveTo(X(H.x + P.A + 0.06), Y(H.y)); ctx.lineTo(x0, Y(H.y - 0.12)); ctx.stroke();
    }

    const RIM_RY = 0.055;
    function rimHalf(H, front) {
      const s = R.cam.s, cx = X(H.x), cy = Y(H.y), rx = P.A * s, ry = RIM_RY * s;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = front ? PAL.orange : 'rgba(255,159,67,0.55)';
      ctx.lineWidth = Math.max(2.2, P.rimT * 2 * s);
      if (front) { ctx.shadowColor = PAL.orange; ctx.shadowBlur = 10 + 16 * R.rimFlash; }
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    function net() {
      const n = R.net;
      if (!n) return;
      ctx.save();
      ctx.strokeStyle = 'rgba(238,242,255,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const [a, b] of n.links) {
        const A = n.nodes[a], B = n.nodes[b];
        // ромбы — только диагонали и нижнее кольцо
        const ra = Math.floor(a / COLS), rb = Math.floor(b / COLS);
        if (ra === rb && ra !== ROWS - 1) continue;
        if (ra !== rb && (a % COLS) === (b % COLS)) continue;
        ctx.moveTo(X(A.x), Y(A.y)); ctx.lineTo(X(B.x), Y(B.y));
      }
      ctx.stroke();
      ctx.restore();
    }

    function obstacle(o, ox, oy) {
      const x0 = X(ox - o.w / 2), y0 = Y(oy + o.h / 2), w = o.w * R.cam.s, h = o.h * R.cam.s;
      ctx.save();
      ctx.fillStyle = 'rgba(91,140,255,0.16)'; ctx.strokeStyle = PAL.blue; ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(91,140,255,0.7)'; ctx.shadowBlur = 12;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, Math.min(5, w / 2, h / 2)); else ctx.rect(x0, y0, w, h);
      ctx.fill(); ctx.stroke();
      ctx.restore();
      // диагональная штриховка
      ctx.save();
      ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
      ctx.strokeStyle = 'rgba(91,140,255,0.28)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = -h; k < w; k += 9) { ctx.moveTo(x0 + k, y0 + h); ctx.lineTo(x0 + k + h, y0); }
      ctx.stroke();
      ctx.restore();
    }

    function ballSprite(x, y, ang, skin, alpha, scale) {
      const r = P.R * R.cam.s * (scale || 1);
      ctx.save();
      ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.translate(x, y);
      ctx.shadowColor = skin.glow; ctx.shadowBlur = Math.min(18, r * 1.1);
      const gr = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
      gr.addColorStop(0, skin.c1); gr.addColorStop(1, skin.c2);
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.rotate(-ang);                                   // в мире ось y вверх, на экране — вниз
      ctx.strokeStyle = skin.line; ctx.lineWidth = Math.max(1, r * 0.11); ctx.globalAlpha *= 0.85;
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.72, 0, r * 0.62, Math.PI * 0.62, Math.PI * 1.38); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.72, 0, r * 0.62, -Math.PI * 0.38, Math.PI * 0.38); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = (alpha == null ? 1 : alpha) * 0.25;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x - r * 0.32, y - r * 0.34, r * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Игрок: неоновый силуэт. pose: 'hold' — мяч над головой, 'shoot' — сопровождение броска (k 0…1), 'wait' — без мяча
    function player(sx, pose, k, aimAng) {
      const s = R.cam.s;
      const P0 = (x, y) => [X(sx + x), Y(y)];
      const hip = [-0.02, 1.0], neck = [0.0, 1.55], head = [0.03, 1.73];
      const knee1 = [0.1, 0.52], foot1 = [0.06, 0.03], knee2 = [-0.15, 0.5], foot2 = [-0.24, 0.03];
      let elbow, hand, elbow2, hand2;
      if (pose === 'hold') {
        const lean = aimAng != null ? (aimAng - 50) / 400 : 0;
        elbow = [0.16, 1.82 + lean]; hand = [0.12, 2.12]; elbow2 = [-0.1, 1.8]; hand2 = [0.0, 2.17];
      } else if (pose === 'shoot') {
        const a = (aimAng != null ? aimAng : 50) * Math.PI / 180, e = Math.min(1, k * 2.2);
        const reach = 0.62 + 0.1 * e;
        hand = [0.04 + Math.cos(a) * reach * e + 0.12 * (1 - e), 1.52 + Math.sin(a) * reach * e + 0.6 * (1 - e)];
        elbow = [0.06 + Math.cos(a) * 0.32 * e + 0.1 * (1 - e), 1.6 + Math.sin(a) * 0.28 * e + 0.2 * (1 - e)];
        hand2 = [hand[0] - 0.12, hand[1] - 0.05]; elbow2 = [elbow[0] - 0.12, elbow[1] - 0.04];
      } else {
        elbow = [0.1, 1.25]; hand = [0.16, 1.02]; elbow2 = [-0.12, 1.26]; hand2 = [-0.1, 1.02];
      }
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = PAL.cyan; ctx.shadowBlur = 8;
      // дальняя рука и нога — темнее
      ctx.strokeStyle = 'rgba(0,229,255,0.35)'; ctx.lineWidth = Math.max(2, 0.075 * s);
      ctx.beginPath();
      ctx.moveTo(...P0(...hip)); ctx.lineTo(...P0(...knee2)); ctx.lineTo(...P0(...foot2));
      ctx.moveTo(...P0(...neck)); ctx.lineTo(...P0(...elbow2)); ctx.lineTo(...P0(...hand2));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,229,255,0.85)'; ctx.lineWidth = Math.max(2.2, 0.085 * s);
      ctx.beginPath();
      ctx.moveTo(...P0(...hip)); ctx.lineTo(...P0(...knee1)); ctx.lineTo(...P0(...foot1));
      ctx.moveTo(...P0(...hip)); ctx.lineTo(...P0(...neck));
      ctx.moveTo(...P0(...neck)); ctx.lineTo(...P0(...elbow)); ctx.lineTo(...P0(...hand));
      ctx.stroke();
      ctx.beginPath(); ctx.arc(...P0(...head), Math.max(4, 0.115 * s), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(4,6,22,0.9)'; ctx.fill(); ctx.stroke();
      ctx.restore();
      // точка на полу
      ctx.save();
      ctx.fillStyle = 'rgba(0,229,255,0.16)';
      ctx.beginPath(); ctx.ellipse(X(sx - 0.05), Y(0) + 1, 0.42 * s, 0.07 * s + 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // стойка с мячами (конкурс трёхочковых)
    function rack(sx, list) {
      if (!list || !list.length) return;
      const s = R.cam.s, x0 = sx - 0.95;
      ctx.save();
      ctx.strokeStyle = 'rgba(143,154,194,0.5)'; ctx.lineWidth = Math.max(1.5, 0.03 * s);
      ctx.beginPath(); ctx.moveTo(X(x0 - 0.05), Y(0.62)); ctx.lineTo(X(x0 + 0.62), Y(0.5));
      ctx.moveTo(X(x0), Y(0.6)); ctx.lineTo(X(x0), Y(0)); ctx.moveTo(X(x0 + 0.56), Y(0.5)); ctx.lineTo(X(x0 + 0.56), Y(0)); ctx.stroke();
      ctx.restore();
      list.forEach((money, i) => {
        const bx = x0 + 0.05 + i * 0.13, by = 0.62 - i * 0.02 + 0.075;
        ballSprite(X(bx), Y(by), 0, money ? MONEY : SKINS[R.skin] || SKINS[0], 1, 0.5);
      });
    }

    function trail(b) {
      if (!b.trail || b.trail.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < b.trail.length; i++) {
        const a = i / b.trail.length;
        ctx.strokeStyle = `rgba(238,242,255,${0.22 * a})`;
        ctx.lineWidth = Math.max(1, P.R * R.cam.s * 1.2 * a);
        ctx.beginPath();
        ctx.moveTo(X(b.trail[i - 1][0]), Y(b.trail[i - 1][1])); ctx.lineTo(X(b.trail[i][0]), Y(b.trail[i][1]));
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ── Прицел: траектория, стрелка, кольцо силы, резинка ── */
    function aim(a, rp, world) {
      const s = R.cam.s, bx = X(rp.x), by = Y(rp.y);
      const col = a.short ? PAL.muted : a.cancel ? PAL.red : a.power < 0.5 ? PAL.green : a.power < 0.8 ? PAL.yellow : PAL.orange;
      // прошлый бросок с этой точки — тонкая линия
      if (a.last && a.last.length > 3) {
        ctx.save();
        ctx.strokeStyle = 'rgba(238,242,255,0.2)'; ctx.lineWidth = 1.2; ctx.setLineDash([2, 5]);
        ctx.beginPath(); ctx.moveTo(X(a.last[0]), Y(a.last[1]));
        for (let i = 2; i < a.last.length; i += 2) ctx.lineTo(X(a.last[i]), Y(a.last[i + 1]));
        ctx.stroke(); ctx.restore();
      }
      if (!a.cancel && a.pred) {
        const pts = a.pred.pts, n = pts.length / 2, step = Math.max(1, Math.round(n / 70));
        ctx.save();
        for (let i = 0, j = 0; i < n; i += step, j++) {
          const f = 1 - i / n * 0.75;
          ctx.fillStyle = `rgba(0,229,255,${0.9 * f})`;
          ctx.beginPath(); ctx.arc(X(pts[i * 2]), Y(pts[i * 2 + 1]), Math.max(1.6, 2.6 * f), 0, Math.PI * 2); ctx.fill();
        }
        // конец полной подсказки: «призрак» кольца в момент прилёта (если кольцо движется) и метка
        const e = a.pred.end;
        if (a.full && e) {
          if (world.sc.hMotion && (e.kind === 'in' || e.kind === 'rim' || e.kind === 'net' || e.kind === 'board')) {
            const Hg = world.hoopAt(e.t, {});
            ctx.strokeStyle = 'rgba(255,159,67,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
            ctx.beginPath(); ctx.ellipse(X(Hg.x), Y(Hg.y), P.A * s, RIM_RY * s, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
          }
          const mc = e.kind === 'in' ? PAL.green : e.kind === 'rim' || e.kind === 'board' ? PAL.orange : e.kind === 'floor' ? PAL.red : PAL.muted;
          ctx.strokeStyle = mc; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(X(e.x), Y(e.y), P.R * s, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      }
      // стрелка направления и кольцо силы вокруг мяча
      const r = P.R * s;
      ctx.save();
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8;
      ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(bx, by, r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, a.power)); ctx.stroke();
      if (!a.cancel) {
        const ang = a.ang * Math.PI / 180, L = r + 10 + 34 * a.power;
        const ex = bx + Math.cos(ang) * L, ey = by - Math.sin(ang) * L;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(bx + Math.cos(ang) * (r + 9), by - Math.sin(ang) * (r + 9)); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(ang) * 7, ey - Math.sin(ang) * 7);
        ctx.lineTo(ex + Math.cos(ang + 2.4) * 7, ey - Math.sin(ang + 2.4) * 7);
        ctx.lineTo(ex + Math.cos(ang - 2.4) * 7, ey - Math.sin(ang - 2.4) * 7);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // резинка от точки, где зажали, до пальца
      if (a.drag) {
        ctx.save();
        ctx.strokeStyle = 'rgba(238,242,255,0.3)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(a.drag.x0, a.drag.y0); ctx.lineTo(a.drag.x1, a.drag.y1); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(238,242,255,0.45)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(a.drag.x0, a.drag.y0, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }

    // мяч выше поля — стрелка у верхнего края
    function offscreen(x, y, skin) {
      const sx = X(x), sy = Y(y);
      if (sy > -4) return;
      ctx.save();
      ctx.fillStyle = skin.glow; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(sx, 4); ctx.lineTo(sx - 6, 14); ctx.lineTo(sx + 6, 14); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    /* ── Кадр ──
     * st = { world, alpha, balls: [{x,y,a,money,trail,fade}], hold: {money} | null, pose, poseK, aim, rack: [money…] } */
    R.draw = function (st) {
      const world = st.world, sc = world.sc, a = st.alpha;
      ctx.setTransform(R.DPR, 0, 0, R.DPR, 0, 0);
      ctx.clearRect(0, 0, R.W, R.H);
      ctx.save();
      if (R.shakeA) ctx.translate(R.shakeX, R.shakeY);
      bg(sc);
      wind(sc);
      // кольцо и препятствия — на момент между шагами физики (плавно на 90/120/144 Гц)
      const tr = world.t - (1 - a) * P.dt, H = world.hoopAt(tr, {});
      reflections(H, sc, st.balls, tr);
      stand(H);
      board(H);
      const mm = { dx: 0, dy: 0, vx: 0, vy: 0 };
      for (const o of sc.obs) { const q = BB.motionAt(o.motion, tr, mm); obstacle(o, o.x0 + q.dx, o.y0 + q.dy); }
      rimHalf(H, false);
      player(sc.spot, st.pose, st.poseK, st.aim ? st.aim.ang : st.lastAng);
      rack(sc.spot, st.rack);
      const skin = SKINS[R.skin] || SKINS[0];
      if (st.hold) {
        const rp = world.releasePoint();
        ballSprite(X(rp.x), Y(rp.y), 0, st.hold.money ? MONEY : skin, 1);
      }
      // тени мячей на полу — чем выше мяч, тем бледнее
      ctx.save();
      for (const b of st.balls) {
        const k = Math.max(0, 1 - b.y / 4) * (b.fade == null ? 1 : b.fade);
        if (k <= 0) continue;
        ctx.globalAlpha = 0.45 * k; ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.ellipse(X(b.x), Y(0) + 2, P.R * R.cam.s * (1.25 - 0.4 * k + 0.4), 3 + 2 * k, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      for (const b of st.balls) trail(b);
      for (const b of st.balls) ballSprite(X(b.x), Y(b.y), b.a, b.money ? MONEY : skin, b.fade);
      net();
      rimHalf(H, true);
      // частицы
      for (const p of R.parts) {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), Math.max(1, p.size * R.cam.s * p.life), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (st.aim) aim(st.aim, world.releasePoint(), world);
      for (const b of st.balls) offscreen(b.x, b.y, b.money ? MONEY : skin);
      ctx.restore();
    };
    R.SKINS = SKINS; R.MONEY = MONEY; R.PAL = PAL;
    return R;
  }
  return { create, SKINS, MONEY, PAL };
})();
