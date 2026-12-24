'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Отрисовка: камера (метры → пиксели), площадка, щит со стойкой, кольцо в перспективе
 * (задняя половина дужки — за мячом, передняя — поверх), сетка-«ткань», игрок, мячи,
 * подсказка траектории, стрелка и кольцо силы, ветер, частицы.
 * Сетка и частицы считаются в tick() с фиксированным шагом 1/60 с и дорисовываются между шагами,
 * камера, игрок и вспышки идут по настоящему времени — плавно и на 60, и на 120 Гц.
 * Два вида графики: «Оригинальная» — двор и спортзал днём (рисунки в gym.js), «Неон» — ночная арена.
 * Арена, паркет, щит, кольцо, мяч и препятствия рисуются один раз в картинку (bake) и потом копируются.
 * ═════════════════════════════════════════════════════════════ */
const BBRender = (function () {
  'use strict';
  const P = BB.P;
  const NEON = { cyan: '#00e5ff', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b', red: '#ff5d7d', blue: '#5b8cff',
                orange: '#ff9f43', pink: '#ff4dd2', text: '#eef2ff', muted: '#8f9ac2' };
  const PAL = Object.assign({}, NEON);                    // цвета текущего вида графики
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
  const REDUCE = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const R = {
      W: 360, H: 400, DPR: 1, FLOOR: 26,
      cam: { s: 50, ox: 0, oy: 0 }, camT: null,
      parts: [], streaks: [], net: null, shakeA: 0, shakeX: 0, shakeY: 0,
      rimFlash: 0, boardFlash: 0, waves: [], flashes: [], cheer: 0, last: 0, now: 0, boardColor: PAL.cyan, boardAlarm: false, skin: 0, time: 0
    };

    let day = false;                                       // оригинальная графика: площадка днём
    R.setArt = function () {
      day = BBGym.on();
      Object.assign(PAL, day ? BBGym.PAL : NEON);
      R.boardColor = PAL.cyan;
      R.parts = []; R.waves = []; R.flashes = [];
      cache.clear();
    };
    // мяч: в оригинальной графике первый — кожаный оранжевый
    const skinOf = money => money ? (day ? BBGym.MONEY : MONEY) : day && !R.skin ? BBGym.BALL : SKINS[R.skin] || SKINS[0];

    /* ── Камера ── */
    R.resize = function (w, h, dpr) {
      R.W = w; R.H = h; R.DPR = dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      // полоса пола под площадкой: на высоком (портретном) поле — шире, это ещё и место для пальца
      R.FLOOR = Math.round(h > w * 1.2 ? Math.max(30, Math.min(120, h * 0.15)) : Math.max(18, Math.min(34, h * 0.07)));
      cache.clear();
      if (R.roi) R.fit(R.roi, true);
    };

    /* ── Кэш картинок ── f рисует в координатах CSS-пикселей вокруг точки (0,0); x, y, w, h — рамка картинки */
    const cache = new Map();
    function bake(key, x, y, w, h, f) {
      let im = cache.get(key);
      if (im) { cache.delete(key); cache.set(key, im); return im; }
      const cnv = document.createElement('canvas'), D = R.DPR;
      cnv.width = Math.max(1, Math.ceil(w * D)); cnv.height = Math.max(1, Math.ceil(h * D));
      const c = cnv.getContext('2d'); c.setTransform(D, 0, 0, D, -x * D, -y * D); f(c, D);
      im = { cnv, x, y, w: cnv.width / D, h: cnv.height / D };
      cache.set(key, im);
      if (cache.size > 60) cache.delete(cache.keys().next().value);
      return im;
    }
    // k — во сколько раз картинка сейчас крупнее, чем была нарисована (пока камера едет)
    const put = (im, x, y, k) => ctx.drawImage(im.cnv, x + im.x * k, y + im.y * k, im.w * k, im.h * k);
    // масштаб, под который рисуются картинки: конечный масштаб камеры
    const S = () => (R.camT || R.cam).s;
    // область сцены (метры), которую нужно показать целиком; пол — у нижнего края
    R.fit = function (roi, instant) {
      R.roi = roi;
      const w = roi.x1 - roi.x0, hh = roi.y1;
      const s = Math.min(R.W / w, (R.H - R.FLOOR - 6) / hh);
      // поле выше, чем нужно сцене (портрет, дальний бросок): лишнее делим между полом и «небом» — сцена по центру
      const extra = R.H - R.FLOOR - 6 - s * hh;
      const floor = extra > 20 ? Math.min(R.H * 0.36, R.FLOOR + extra * 0.38) : R.FLOOR;
      const t = { s, ox: (R.W - s * w) / 2 - s * roi.x0, oy: R.H - floor };
      if (instant || REDUCE || !R.camT) { R.cam = Object.assign({}, t); }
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
    R.shake = a => { if (!REDUCE) R.shakeA = Math.max(R.shakeA, a); };

    /* ── Сетка кольца: «ткань» из узлов (визуальная; на физику мяча не влияет) ── */
    const ROWS = 5, COLS = 7;
    function makeNet(hx, hy) {
      const nodes = [];
      for (let r = 0; r < ROWS; r++) {
        const f = r / (ROWS - 1), half = P.A + (P.netBot - P.A) * f, y = hy - P.netLen * f;
        for (let c = 0; c < COLS; c++) {
          const x = hx - half + 2 * half * c / (COLS - 1);
          nodes.push({ x, y, ox: x, oy: y, lx: x - hx, ly: y - hy, rx: -half + 2 * half * c / (COLS - 1), ry: -P.netLen * f });
        }
      }
      const links = [];
      const L = (a, b) => links.push([a, b, Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y)]);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        if (c < COLS - 1) L(i, i + 1);
        if (r < ROWS - 1) { L(i, i + COLS); if (c < COLS - 1) { L(i, i + COLS + 1); L(i + 1, i + COLS); } }
      }
      return { nodes, links, hx, hy, lhx: hx, lhy: hy };
    }
    function netTick(net, hx, hy, balls) {
      const dt = 1 / 60;
      for (let i = 0; i < net.nodes.length; i++) {
        const n = net.nodes[i];
        n.lx = n.x - net.lhx; n.ly = n.y - net.lhy;            // где был узел относительно кольца — для плавного показа между шагами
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
        R.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 1, life: 1, decay: 0.018 + Math.random() * 0.025, size: 0.02 + Math.random() * 0.04, color, g: 6 });
      }
      if (R.parts.length > 260) R.parts.splice(0, R.parts.length - 260);
    };
    // конфетти: лёгкие бумажки, кружатся и медленно падают
    R.confetti = function (x, y, n) {
      if (REDUCE) return;
      const cols = [PAL.cyan, PAL.pink, PAL.yellow, PAL.green, PAL.purple];
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.1 + 0.8 * Math.random()), v = 1.6 + Math.random() * 3;
        R.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 0.009 + Math.random() * 0.007, size: 0.035 + Math.random() * 0.03, color: cols[i % 5], g: 3.4, paper: Math.random() * 6 });
      }
    };
    // попадание: волны от кольца, вспышки на трибунах, игрок радуется
    R.goal = function (x, y, color, big) {
      R.cheer = 0.95;
      if (REDUCE) return;
      R.waves.push({ x, y, c: color, t: 0, d: 0.5, r: 1.1 });
      if (day) { R.waves.length = Math.min(R.waves.length, 1); return; }      // днём вспышек на трибунах не видно
      if (big) R.waves.push({ x, y, c: '#ffffff', t: -0.09, d: 0.55, r: 1.6 });
      for (let i = 0; i < (big ? 16 : 8); i++) R.flashes.push({ x: Math.random(), y: Math.random(), t: -Math.random() * 0.6 });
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
      const H = world.H;
      if (!R.net || Math.abs(R.net.hx - H.x) > 3 || Math.abs(R.net.hy - H.y) > 3) R.net = makeNet(H.x, H.y);
      R.net.hx = H.x; R.net.hy = H.y;
      netTick(R.net, H.x, H.y, ballsForNet || world.balls);
      R.net.lhx = H.x; R.net.lhy = H.y;
      for (const p of R.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= p.g * dt; p.vx *= p.paper ? 0.955 : 0.98; if (p.paper && p.vy < -1) p.vy = -1; p.life -= p.decay; }
      if (R.parts.length) R.parts = R.parts.filter(p => p.life > 0);
      // «горящий» мяч серии оставляет искры
      if (R.fire && !REDUCE) for (const b of world.balls) if (!b.result && Math.hypot(b.vx, b.vy) > 2)
        R.parts.push({ x: b.x - b.vx * 0.012 + (Math.random() - 0.5) * 0.14, y: b.y - b.vy * 0.012 + (Math.random() - 0.5) * 0.14, vx: b.vx * 0.15, vy: b.vy * 0.15 + 0.7, life: 1, decay: 0.045 + Math.random() * 0.03, size: 0.05 + Math.random() * 0.05, color: Math.random() < 0.5 ? PAL.orange : PAL.yellow, g: -1.5 });
      const wind = world.sc.wind;
      streaksFor(wind);
      for (const s of R.streaks) { s.x += (wind / 14) * s.k * dt * (wind ? 1 : 0); if (s.x > 1.15) s.x -= 1.3; if (s.x < -0.15) s.x += 1.3; }
      R.rimFlash = Math.max(0, R.rimFlash - dt * 5);
      R.boardFlash = Math.max(0, R.boardFlash - dt * 1.6);
      if (R.shakeA > 0.05) { R.shakeX = (Math.random() - 0.5) * R.shakeA; R.shakeY = (Math.random() - 0.5) * R.shakeA; R.shakeA *= 0.82; }
      else { R.shakeA = 0; R.shakeX = 0; R.shakeY = 0; }
    };

    /* ── Рисование частей ── */
    /* Арена: тёмный зал, лучи прожекторов, трибуны с болельщиками, световая лента. Нижний край картинки — у пола */
    function arena() {
      const W = Math.ceil(R.W * 1.24), H = R.H;
      if (day) return bake('day' + R.hall, 0, -H, W, H, c => (R.hall ? BBGym.hall : BBGym.yard)(c, W, H, BB.rng(R.hall ? 31 : 20261021)));
      return bake('arena', 0, -H, W, H, c => {
        const r = BB.rng(20261023), u = Math.max(0.8, Math.min(1.5, H / 420));
        let g = c.createLinearGradient(0, -H, 0, 0);
        g.addColorStop(0, '#060918'); g.addColorStop(0.55, '#0b1030'); g.addColorStop(1, '#111842');
        c.fillStyle = g; c.fillRect(0, -H, W, H);
        // трибуны: ряды голов, дальние — мельче и темнее
        const bot = -46 * u, rows = 7, topY = bot - Math.min(H * 0.42, 150 * u), main = c;
        const st = document.createElement('canvas'), D = R.DPR; st.width = W * D; st.height = H * D;
        c = st.getContext('2d'); c.setTransform(D, 0, 0, D, 0, H * D);
        for (let i = 0; i < rows; i++) {
          const f = i / (rows - 1), y = topY + (bot - topY) * f, sz = (3.1 + 2.9 * f) * u, step = sz * 2.75;
          c.fillStyle = `rgb(${10 + 6 * f | 0},${14 + 9 * f | 0},${40 + 18 * f | 0})`;
          c.fillRect(0, y + sz * 0.4, W, (bot - topY) / rows + sz * 2);
          for (let x = -r() * step; x < W + step; x += step * (0.86 + r() * 0.28)) {
            if (r() < 0.1) continue;
            const h = r() * sz * 0.8, tone = r(), k = 0.6 + 0.4 * f;
            c.fillStyle = tone < 0.12 ? `rgba(0,190,220,${0.3 * k})` : tone < 0.24 ? `rgba(220,70,185,${0.28 * k})` : tone < 0.32 ? `rgba(225,190,60,${0.24 * k})` : `rgba(${60 + tone * 40 | 0},${74 + tone * 40 | 0},${130 + tone * 40 | 0},${0.5 * k})`;
            c.beginPath(); c.arc(x, y - h, sz * 0.62, 0, 6.2832); c.fill();
            c.beginPath(); c.ellipse(x, y - h + sz * 1.5, sz * 1.05, sz * 1.05, 0, Math.PI, 0); c.fill();
          }
        }
        // верх трибун тонет в темноте
        g = c.createLinearGradient(0, topY - 8 * u, 0, topY + 80 * u); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalCompositeOperation = 'destination-out'; c.fillStyle = g; c.fillRect(0, topY - 30 * u, W, 112 * u);
        c = main; c.globalAlpha = 0.72; c.drawImage(st, 0, -H, W, H); c.globalAlpha = 1;
        // бортик со световой лентой
        c.fillStyle = '#0a0f2c'; c.fillRect(0, bot + 4 * u, W, 46 * u);
        c.shadowColor = PAL.pink; c.shadowBlur = 10 * R.DPR; c.fillStyle = 'rgba(255,77,210,0.5)'; c.fillRect(-20, bot + 4 * u, W + 40, 1.6); c.shadowBlur = 0;
        c.fillStyle = 'rgba(0,229,255,0.16)';
        for (let x = 6; x < W; x += 26 * u) { c.beginPath(); c.moveTo(x, bot + 15 * u); c.lineTo(x + 6 * u, bot + 15 * u); c.lineTo(x + 12 * u, bot + 23 * u); c.lineTo(x + 6 * u, bot + 31 * u); c.lineTo(x, bot + 31 * u); c.lineTo(x + 6 * u, bot + 23 * u); c.fill(); }
        // ферма под потолком с прожекторами и лучи
        const ty = -H + 12 * u;
        c.strokeStyle = 'rgba(143,154,194,0.16)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, ty - 5 * u); c.lineTo(W, ty - 5 * u); c.moveTo(0, ty + 5 * u); c.lineTo(W, ty + 5 * u);
        for (let x = 0; x < W; x += 20 * u) { c.moveTo(x, ty - 5 * u); c.lineTo(x + 10 * u, ty + 5 * u); c.lineTo(x + 20 * u, ty - 5 * u); } c.stroke();
        c.globalCompositeOperation = 'lighter';
        const n = Math.max(4, Math.round(W / 130));
        for (let i = 0; i < n; i++) {
          const x = (i + 0.5) * W / n, dx = (i % 2 ? -1 : 1) * W * 0.1, col = i % 3 === 0 ? '0,229,255' : i % 3 === 1 ? '199,125,255' : '255,77,210';
          g = c.createLinearGradient(0, ty, 0, -H * 0.12); g.addColorStop(0, `rgba(${col},0.13)`); g.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = g; c.beginPath(); c.moveTo(x - 4 * u, ty + 6 * u); c.lineTo(x + dx - W * 0.09, 0); c.lineTo(x + dx + W * 0.09, 0); c.lineTo(x + 4 * u, ty + 6 * u); c.fill();
          g = c.createRadialGradient(x, ty + 7 * u, 0, x, ty + 7 * u, 15 * u); g.addColorStop(0, `rgba(${col},0.6)`); g.addColorStop(0.2, `rgba(${col},0.22)`); g.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = g; c.fillRect(x - 16 * u, ty - 10 * u, 32 * u, 34 * u);
        }
        c.globalCompositeOperation = 'source-over';
      });
    }
    /* Паркет: доски сходятся в перспективе, лак блестит у дальнего края, по кромке — неон */
    function court() {
      const W = R.W, h = Math.ceil(R.H * 0.42);
      if (day) return bake('floor' + R.hall, 0, -14, W, h + 14, c => (R.hall ? BBGym.parquet : BBGym.asphalt)(c, W, h, BB.rng(77)));
      return bake('court', 0, -14, W, h + 14, c => {
        const r = BB.rng(77);
        let g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#2c3468'); g.addColorStop(0.18, '#1c2350'); g.addColorStop(1, '#0c1030');
        c.fillStyle = g; c.fillRect(0, 0, W, h);
        const vy = -h * 1.1, X0 = (bx, y) => W / 2 + (bx - W / 2) * (y - vy) / (h - vy), n = 22, bw = W * 1.7 / n;
        for (let i = 0; i < n; i++) {
          const a = -W * 0.35 + i * bw, b = a + bw;
          c.fillStyle = r() < 0.5 ? `rgba(255,190,120,${(0.02 + r() * 0.045).toFixed(3)})` : `rgba(4,6,24,${(r() * 0.2).toFixed(3)})`;
          c.beginPath(); c.moveTo(X0(a, 0), 0); c.lineTo(X0(b, 0), 0); c.lineTo(b, h); c.lineTo(a, h); c.fill();
          c.strokeStyle = 'rgba(4,6,24,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(X0(a, 0), 0); c.lineTo(a, h);
          let y = r() * h * 0.3; while (y < h) { c.moveTo(X0(a, y), y); c.lineTo(X0(b, y), y); y += h * (0.16 + r() * 0.3); } c.stroke();
        }
        g = c.createLinearGradient(0, 0, 0, h * 0.5); g.addColorStop(0, 'rgba(0,229,255,0.16)'); g.addColorStop(1, 'rgba(0,229,255,0)');
        c.fillStyle = g; c.fillRect(0, 0, W, h);
        c.shadowColor = PAL.cyan; c.shadowBlur = 10 * R.DPR; c.fillStyle = 'rgba(0,229,255,0.85)'; c.fillRect(-20, -1, W + 40, 2); c.shadowBlur = 0;
        c.fillStyle = 'rgba(230,252,255,0.8)'; c.fillRect(0, -0.6, W, 0.9);
      });
    }

    function bg(sc) {
      const W = R.W, fy = R.cam.oy, ar = arena(), co = court();
      ctx.fillStyle = day ? (R.hall ? '#dfe5e4' : '#3f93d8') : '#060918'; if (fy - R.H > 0) ctx.fillRect(0, 0, W, fy - R.H + 1);
      // зал дальше площадки, поэтому сдвигается слабее неё
      const par = Math.max(-W * 0.12, Math.min(W * 0.12, (R.cam.ox - W * 0.72) * 0.18)), ax = Math.round((par - W * 0.12) * R.DPR) / R.DPR, ay = Math.round(fy * R.DPR) / R.DPR;
      ctx.drawImage(ar.cnv, ax, ay - R.H, ar.w, ar.h);
      // вспышки фотокамер на трибунах
      for (const f of R.flashes) {
        const k = f.t / 0.22; if (k < 0 || k > 1) continue;
        const x = f.x * W, y = fy - 56 - f.y * Math.min(R.H * 0.36, 130), a = Math.sin(k * Math.PI), q = 1.5 + 4.5 * a;
        const im = bake('flash', -16, -16, 32, 32, c => {
          let g = c.createRadialGradient(0, 0, 0, 0, 0, 15); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.18, 'rgba(225,240,255,0.5)'); g.addColorStop(1, 'rgba(200,225,255,0)');
          c.fillStyle = g; c.fillRect(-16, -16, 32, 32);
          c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); for (let i = 0; i < 8; i++) { const d = i % 2 ? 1.3 : 14, z = i * Math.PI / 4; c.lineTo(Math.cos(z) * d, Math.sin(z) * d); } c.fill();
        });
        ctx.globalAlpha = a; ctx.drawImage(im.cnv, x - q * 2, y - q * 2, q * 4, q * 4); ctx.globalAlpha = 1;
      }
      ctx.drawImage(co.cnv, 0, ay - 14, co.w, co.h);
      if (fy + co.h - 14 < R.H) { ctx.fillStyle = day ? (R.hall ? '#d7a563' : '#377a5a') : '#0c1030'; ctx.fillRect(0, fy + co.h - 15, W, R.H); }
      // метки расстояния каждый метр от кольца
      ctx.strokeStyle = day ? (R.hall ? 'rgba(110,60,20,.55)' : 'rgba(255,255,255,.7)') : 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let m = 1; m <= 12; m++) { const x = X(sc.hx0 - m); if (x < 0) break; ctx.moveTo(x, fy + 2); ctx.lineTo(x, fy + 6); }
      ctx.stroke();
      // трёхочковая и штрафная — линии на паркете, уходят к зрителю
      const mark = (d, col, label) => {
        const x = X(sc.hx0 - d), len = Math.min(R.H - fy, 26);
        if (x < 4 || x > W - 4) return;
        ctx.strokeStyle = col; ctx.lineWidth = day ? 4 : 3; ctx.globalAlpha = day ? 1 : 0.75;
        ctx.beginPath(); ctx.moveTo(x, fy); ctx.lineTo(x + (x - W / 2) * 0.02, fy + 9); ctx.stroke();
        ctx.globalAlpha = 1;
        if (label && Math.abs(x - X(sc.spot)) > 46 && len > 12) {
          ctx.fillStyle = col; ctx.globalAlpha = 0.85; ctx.font = `${day ? 700 : 500} 9px 'Rubik', sans-serif`;
          const tw = ctx.measureText(label).width;
          ctx.textAlign = 'center';
          ctx.fillText(label, Math.max(4 + tw / 2, Math.min(W - 4 - tw / 2, x)), Math.min(R.H - 3, fy + 20)); ctx.globalAlpha = 1;
        }
      };
      const line = R.hall ? '#1f4f94' : '#ffffff';
      mark(BBLevels.FT, day ? line : 'rgba(238,242,255,0.6)', 'ШТРАФНАЯ');
      mark(BBLevels.THREE, day ? line : 'rgba(255,77,210,0.9)', '3 ОЧКА');
    }

    function wind(sc) {
      const w = sc.wind;
      if (!w) return;
      ctx.save();
      ctx.lineCap = 'round';
      const dir = Math.sign(w);
      for (const s of R.streaks) {
        const x = s.x * R.W, y = s.y * (R.cam.oy - 10), l = s.l * (14 + Math.abs(w) * 7);
        ctx.strokeStyle = `rgba(${day ? '255,255,255' : '190,235,255'},${s.a * (day ? 3.4 : 1) * Math.min(1, Math.abs(w) / 3 + 0.35)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * l, y); ctx.stroke();
      }
      ctx.restore();
    }

    // «глянцевый» пол: размытые отражения неона под щитом, кольцом, игроком, препятствиями и мячами
    function reflections(H, sc, balls, tr) {
      const fy = R.cam.oy, band = R.H - fy, s = R.cam.s;
      if (band < 12 || day && !R.hall) return;                 // асфальт не блестит
      const strip = (x0, x1, len, col, a) => {
        const L = Math.min(band, len);
        // полоска-градиент — одна картинка на цвет, растягивается под предмет
        const im = bake('strip' + col, 0, 0, 2, 64, c => { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, col.replace('A', 1)); g.addColorStop(1, col.replace('A', 0)); c.fillStyle = g; c.fillRect(0, 0, 3, 65); });
        ctx.globalAlpha = Math.min(1, a * 1.5); ctx.drawImage(im.cnv, x0, fy + 1, x1 - x0, L);
      };
      ctx.save();
      const bx = X(H.x + P.boardX);
      if (day) {                                              // лак паркета: бледные отражения
        strip(bx - 1, bx + Math.max(4, P.boardT * s) + 1, 1.2 * s, 'rgba(255,255,255,A)', 0.3);
        strip(X(R.pl.x - 0.18), X(R.pl.x + 0.18), 1.1 * s, 'rgba(190,60,40,A)', 0.14);
        for (const b of balls) { const k = Math.max(0, 1 - b.y / 5) * (b.fade == null ? 1 : b.fade); if (k > 0.02) strip(X(b.x - P.R), X(b.x + P.R), 0.7 * s, 'rgba(190,90,30,A)', 0.16 * k); }
        ctx.restore(); return;
      }
      strip(bx - 3, bx + Math.max(4, P.boardT * s) + 3, (P.boardAbove + P.boardBelow) * s * 0.9, R.boardAlarm ? 'rgba(255,93,125,A)' : 'rgba(0,229,255,A)', 0.2);
      strip(X(H.x - P.A), X(H.x + P.A), 0.9 * s, 'rgba(255,159,67,A)', 0.1);
      strip(X(R.pl.x - 0.2), X(R.pl.x + 0.2), 1.4 * s, 'rgba(0,229,255,A)', 0.13);
      const mm = { dx: 0, dy: 0, vx: 0, vy: 0 };
      for (const o of sc.obs) {
        const q = BB.motionAt(o.motion, tr, mm), oy = o.y0 + q.dy;
        if (oy - o.h / 2 < 1.2) strip(X(o.x0 + q.dx - o.w / 2), X(o.x0 + q.dx + o.w / 2), o.h * s * 0.6, 'rgba(91,140,255,A)', 0.14);
      }
      for (const b of balls) {
        const k = Math.max(0, 1 - b.y / 5) * (b.fade == null ? 1 : b.fade);
        if (k > 0.02) strip(X(b.x - P.R), X(b.x + P.R), 0.8 * s, 'rgba(255,159,67,A)', 0.16 * k);
      }
      ctx.restore();
    }

    function stand(H) {
      // стойка за щитом: мягкая тумба, столб и две тяги к щиту — приглушённо, чтобы не отвлекать
      const s = R.cam.s, bx = H.x + P.boardX + P.boardT, px = bx + 0.55, top = H.y + 0.36;
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const bar = (w, col, pts) => { ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, w * s); ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke(); };
      const arm = [[px, 0.3], [px, top], [bx + 0.06, top]], tie = [[px, H.y - 0.35], [bx + 0.06, H.y + 0.05]];
      bar(0.13, day ? '#3a444c' : '#070b22', arm); bar(0.09, day ? '#3a444c' : '#070b22', tie);
      bar(0.1, day ? '#8b98a1' : '#39426f', arm); bar(0.06, day ? '#76838c' : '#2d3560', tie);
      bar(0.026, day ? 'rgba(255,255,255,.75)' : 'rgba(190,205,255,0.4)', arm.map(q => [q[0] - 0.025, q[1] + 0.02]));
      const bw = 0.62 * s, bh = 0.46 * s, x0 = X(px) - bw / 2, y0 = Y(0.46);
      ctx.fillStyle = day ? '#2f62a8' : '#2a3166'; ctx.beginPath(); ctx.roundRect(x0, y0, bw, bh, [6, 6, 2, 2]); ctx.fill();
      ctx.fillStyle = day ? '#ffffff' : 'rgba(255,77,210,0.55)'; ctx.fillRect(x0, y0 + bh * 0.55, bw, Math.max(1.5, bh * 0.12));
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(x0 + 4, y0 + 2, bw - 8, 1.5);
      ctx.restore();
    }

    // щит: толстое стекло в светящейся раме, снизу — мягкая защита. Цвета: обычный, вспышка, сирена
    function boardImg(col) {
      const s = S(), w = Math.max(3, P.boardT * s), h = (P.boardAbove + P.boardBelow) * s;
      return bake(`board:${col}:${s.toFixed(2)}`, -26, -26, w + 52, h + 52, c => {
        if (day) { BBGym.board(c, w, h, s, col === 'base' ? '' : col); return; }
        const D = R.DPR;
        c.shadowColor = col; c.shadowBlur = 13 * D; c.fillStyle = col; c.beginPath(); c.roundRect(-1, -1, w + 2, h + 2, 2.5); c.fill(); c.shadowBlur = 0;
        let g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#dffaff'); g.addColorStop(0.35, '#5fb4d8'); g.addColorStop(1, '#1c3a6b');
        c.fillStyle = g; c.fillRect(0.6, 0.8, w - 1.2, h - 1.6);
        c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(0.6, h * 0.46, Math.max(1, w * 0.4), h * 0.3);     // прицельный квадрат (виден ребром)
        c.fillStyle = '#ff9f43'; c.fillRect(-0.8, h - Math.max(2.5, 0.07 * s), w + 1.6, Math.max(2.5, 0.07 * s));
      });
    }
    function board(H) {
      const x0 = X(H.x + P.boardX), y0 = Y(H.y + P.boardAbove), k = R.cam.s / S(), fl = R.boardAlarm ? 1 : Math.min(1, R.boardFlash);
      // крепление кольца
      const at = (x, y) => [X(H.x + x), Y(H.y + y)];
      ctx.fillStyle = day ? '#a82a12' : '#b8551c'; ctx.beginPath(); ctx.moveTo(...at(P.A, 0.02)); ctx.lineTo(...at(P.boardX, 0.03)); ctx.lineTo(...at(P.boardX, -0.14)); ctx.lineTo(...at(P.A + 0.03, -0.03)); ctx.fill();
      ctx.fillStyle = 'rgba(255,215,160,0.6)'; ctx.fillRect(at(P.A, 0)[0], at(0, 0.025)[1], (P.boardX - P.A) * R.cam.s, 1.2);
      put(boardImg(day ? 'base' : PAL.cyan), x0, y0, k);
      if (fl > 0.02) { ctx.globalAlpha = fl; put(boardImg(R.boardAlarm ? PAL.red : R.boardColor), x0, y0, k); ctx.globalAlpha = 1; }
    }

    const RIM_RY = 0.055;
    function rimImg(front, hot) {
      const s = S(), rx = P.A * s, ry = RIM_RY * s, lw = Math.max(2.4, P.rimT * 2 * s);
      return bake(`rim:${front}:${hot}:${s.toFixed(2)}`, -rx - 24, -ry - 24, rx * 2 + 48, ry * 2 + 48, c => {
        c.lineCap = 'round';
        const arc = (dy, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.ellipse(0, dy, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); c.stroke(); };
        if (day) {                                            // красное железное кольцо без свечения
          arc(0, lw + 1.2, 'rgba(60,14,6,.55)'); arc(0, lw, front ? (hot ? '#ff7a48' : '#e23a1a') : '#96240e');
          if (front) arc(-lw * 0.22, lw * 0.28, 'rgba(255,200,170,.85)');
          return;
        }
        if (front) { c.shadowColor = hot ? '#ffe08a' : PAL.orange; c.shadowBlur = (hot ? 22 : 9) * R.DPR; }
        arc(0, lw, front ? (hot ? '#ffd08a' : '#ff8a2b') : '#9c4a18'); c.shadowBlur = 0;
        if (front) { arc(lw * 0.22, lw * 0.5, 'rgba(120,40,0,0.45)'); arc(-lw * 0.2, lw * 0.32, 'rgba(255,240,210,0.85)'); }
      });
    }
    function rimHalf(H, front) {
      const x = X(H.x), y = Y(H.y), k = R.cam.s / S();
      put(rimImg(front, false), x, y, k);
      if (front && R.rimFlash > 0.02) { ctx.globalAlpha = R.rimFlash; put(rimImg(true, true), x, y, k); ctx.globalAlpha = 1; }
    }
    // нити между шагами сетки: положение относительно кольца, чтобы сетка не отставала от движущегося кольца
    function net(H, sub) {
      const n = R.net;
      if (!n) return;
      const px = [], py = [];
      for (const q of n.nodes) { px.push(X(H.x + q.lx + (q.x - n.lhx - q.lx) * sub)); py.push(Y(H.y + q.ly + (q.y - n.lhy - q.ly) * sub)); }
      const path = () => {
        ctx.beginPath();
        // ромбы — только диагонали и нижнее кольцо; нити слегка провисают
        for (const [a, b] of n.links) {
          const ra = Math.floor(a / COLS), rb = Math.floor(b / COLS);
          if (ra === rb && ra !== ROWS - 1) continue;
          if (ra !== rb && (a % COLS) === (b % COLS)) continue;
          ctx.moveTo(px[a], py[a]); ctx.lineTo(px[b], py[b]);
        }
        ctx.stroke();
      };
      const lw = Math.max(1, 0.018 * R.cam.s);
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = day ? 'rgba(40,54,66,.5)' : 'rgba(4,6,22,0.5)'; ctx.lineWidth = lw + 1.2; path();
      ctx.strokeStyle = day ? '#ffffff' : 'rgba(244,247,255,0.8)'; ctx.lineWidth = lw; path();
      ctx.restore();
    }

    // препятствие — поролоновый блок со световой рамкой
    function obstacle(o, ox, oy) {
      const s = S(), w = o.w * s, h = o.h * s;
      const im = bake(`obs:${w.toFixed(1)}:${h.toFixed(1)}`, -18, -18, w + 36, h + 36, c => {
        if (day) { BBGym.barrier(c, w, h); return; }
        const rr = Math.min(6, w / 2, h / 2), box = () => { c.beginPath(); c.roundRect(0, 0, w, h, rr); };
        c.shadowColor = PAL.blue; c.shadowBlur = 11 * R.DPR; c.fillStyle = '#1b2a66'; box(); c.fill(); c.shadowBlur = 0;
        const g = w > h ? c.createLinearGradient(0, 0, 0, h) : c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#5b7fe8'); g.addColorStop(0.35, '#2f4aa8'); g.addColorStop(1, '#162255');
        c.fillStyle = g; box(); c.fill();
        c.save(); box(); c.clip(); c.strokeStyle = 'rgba(255,214,10,0.34)'; c.lineWidth = 5; c.beginPath();
        for (let k = -h; k < w + h; k += 17) { c.moveTo(k, h + 2); c.lineTo(k + h, -2); } c.stroke(); c.restore();
        c.strokeStyle = '#9db8ff'; c.lineWidth = 1.6; c.beginPath(); c.roundRect(0.8, 0.8, w - 1.6, h - 1.6, Math.max(0, rr - 0.8)); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(rr, 1.8, w - rr * 2, 1.2);
      });
      put(im, X(ox - o.w / 2), Y(oy + o.h / 2), R.cam.s / s);
    }

    // мяч: объёмный шар и свечение — картинка; швы вращаются по-настоящему; поверх — тень снизу и блик
    function ballSprite(x, y, ang, skin, alpha, scale, sq) {
      const r = P.R * S() * (scale || 1), k = R.cam.s / S(), pad = scale ? 4 : 16;
      const id = skin.c1 + skin.line + r.toFixed(1);
      const base = bake('ball' + id, -r - pad, -r - pad, (r + pad) * 2, (r + pad) * 2, c => {
        if (!scale && !day) { c.shadowColor = skin.glow; c.shadowBlur = Math.min(15, r * 0.9) * R.DPR; }
        const g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r); g.addColorStop(0, skin.c1); g.addColorStop(0.55, skin.c1); g.addColorStop(1, skin.c2);
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 6.2832); c.fill(); c.shadowBlur = 0;
        if (r > 6) { const q = BB.rng(5); c.fillStyle = 'rgba(0,0,0,0.10)'; for (let i = 0; i < 46; i++) { const a = q() * 6.28, d = Math.sqrt(q()) * r * 0.94; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.035, 0, 6.2832); c.fill(); } }
      });
      const shade = bake('shade' + r.toFixed(1), -r - 1, -r - 1, r * 2 + 2, r * 2 + 2, c => {
        let g = c.createRadialGradient(-r * 0.32, -r * 0.42, r * 0.25, 0, 0, r); g.addColorStop(0, 'rgba(20,0,20,0)'); g.addColorStop(0.62, 'rgba(20,0,20,0.06)'); g.addColorStop(1, 'rgba(20,0,20,0.55)');
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 6.2832); c.fill();
        g = c.createRadialGradient(-r * 0.38, -r * 0.46, 0, -r * 0.38, -r * 0.46, r * 0.42); g.addColorStop(0, day ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,0.75)'); g.addColorStop(0.4, day ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 6.2832); c.fill();
      });
      ctx.save();
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      if (sq && sq.k > 0) { ctx.rotate(sq.a); ctx.scale(1 - 0.24 * sq.k, 1 + 0.14 * sq.k); ctx.rotate(-sq.a); }     // сминается при ударе
      put(base, 0, 0, k);
      const q = r * k;
      ctx.rotate(-ang);                                   // в мире ось y вверх, на экране — вниз
      ctx.strokeStyle = skin.line; ctx.lineWidth = Math.max(0.7, q * 0.085); ctx.globalAlpha *= day ? 0.9 : 0.72;
      ctx.beginPath(); ctx.moveTo(-q * 0.97, 0); ctx.quadraticCurveTo(0, q * 0.16, q * 0.97, 0); ctx.moveTo(0, -q * 0.97); ctx.quadraticCurveTo(-q * 0.16, 0, 0, q * 0.97);
      ctx.moveTo(q * 0.62, -q * 0.74); ctx.quadraticCurveTo(q * 0.24, 0, q * 0.62, q * 0.74); ctx.moveTo(-q * 0.62, -q * 0.74); ctx.quadraticCurveTo(-q * 0.24, 0, -q * 0.62, q * 0.74); ctx.stroke();
      ctx.rotate(ang); if (alpha == null) ctx.globalAlpha = 1; else ctx.globalAlpha = alpha;
      put(shade, 0, 0, k);
      ctx.restore();
    }

    /* ── Игрок ── суставы вычисляются от таза, кистей и ступней; всё движется по времени:
     * приседает тем глубже, чем сильнее замах, при броске выпрыгивает и провожает мяч рукой,
     * после попадания вскидывает руки, на новую точку перебегает. На бросок и физику не влияет. */
    R.pl = { x: null, c: 0.05, h1: [0.08, 2.06], h2: [0.17, 2.08], run: 0 };
    // сустав между точками a и b при длине звеньев l; dir — в какую сторону сгибается
    function joint(a, b, l, dir) {
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(l * 1.999, Math.hypot(dx, dy) || 1e-6), h = Math.sqrt(l * l - d * d / 4), L = Math.hypot(dx, dy) || 1e-6;
      return [(a[0] + b[0]) / 2 - dy / L * h * dir, (a[1] + b[1]) / 2 + dx / L * h * dir];
    }
    function player(spot, st, dt) {
      const L = R.pl, s = R.cam.s, e = r => REDUCE ? 1 : 1 - Math.exp(-dt * r), k = st.poseK;
      if (L.x == null || Math.abs(L.x - spot) > 7) L.x = spot;
      const was = L.x; L.x += (spot - L.x) * e(11); if (Math.abs(spot - L.x) < 0.004) L.x = spot;
      const v = L.x - was; L.run = Math.abs(spot - L.x) > 0.06 ? L.run + Math.abs(v) * 7 : 0;
      const ang = (st.aim ? st.aim.ang : st.lastAng == null ? 52 : st.lastAng) * Math.PI / 180;
      let hop = 0, c = 0.05 + (REDUCE ? 0 : 0.008 * Math.sin(R.now / 420)), h1, h2;
      if (st.pose === 'hold') { h1 = [0.07, 2.05]; h2 = [0.19, 2.07]; if (st.aim && !st.aim.cancel) c = 0.09 + 0.2 * st.aim.power; }
      else if (st.pose === 'shoot') {
        hop = REDUCE ? 0 : 0.26 * Math.sin(Math.PI * Math.min(1, k * 1.12)); c = 0.16 * Math.max(0, 1 - k * 6) + 0.12 * Math.max(0, k - 0.86) / 0.14;
        const wr = 0.1 * Math.min(1, k * 3);                    // кисть «закрывается» вслед мячу
        h1 = [0.03 + Math.cos(ang) * 0.66 + wr, 1.5 + Math.sin(ang) * 0.66 - wr * 0.5]; h2 = [h1[0] - 0.14, h1[1] - 0.05];
      } else if (R.cheer > 0) { const w = 0.05 * Math.sin(R.now / 55); h1 = [0.24, 2.12 + w]; h2 = [-0.26, 2.1 - w]; hop = REDUCE ? 0 : 0.09 * Math.abs(Math.sin(R.now / 130)); }
      else { h1 = [0.27, 1.2]; h2 = [0.16, 1.12]; c = 0.1; }
      const kc = e(16), kh = e(st.pose === 'shoot' ? 30 : 15);
      L.c += (c - L.c) * kc;
      for (const [q, t] of [[L.h1, h1], [L.h2, h2]]) { q[0] += (t[0] - q[0]) * kh; q[1] += (t[1] - q[1]) * kh; }
      const cr = L.c, hip = [-0.04 - cr * 0.35, 0.99 - cr + hop], neck = [0.02 + cr * 0.12, 1.52 - cr * 0.85 + hop], sh = [neck[0], neck[1] - 0.06];
      const sw = L.run ? Math.sin(L.run) : 0, lf = L.run ? Math.cos(L.run) : 0;
      const f1 = [0.1 + sw * 0.3, 0.05 + hop * 0.92 + Math.max(0, lf) * 0.16], f2 = [-0.2 - sw * 0.3, 0.05 + hop * 0.86 + Math.max(0, -lf) * 0.16];
      const up = hop, H1 = [L.h1[0], L.h1[1] + up], H2 = [L.h2[0], L.h2[1] + up];
      const Q = p => [X(L.x + p[0]), Y(p[1])];
      const line = (w, col, ...pts) => { ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.6, w * s); ctx.beginPath(); pts.forEach((p, i) => { const q = Q(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); };
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // пятно света и тень на полу
      const sk = 1 - hop * 1.4;
      const K = day ? BBGym.KIT : null, n2 = near => near ? 0 : 1;
      if (!day) { ctx.fillStyle = 'rgba(0,229,255,0.14)'; ctx.beginPath(); ctx.ellipse(X(L.x - 0.05), Y(0) + 1, 0.5 * s, 0.08 * s + 2, 0, 0, 6.2832); ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(X(L.x - 0.05), Y(0) + 1.5, 0.32 * s * sk, 0.04 * s + 1.5, 0, 0, 6.2832); ctx.fill();
      const leg = (f, near) => {
        const kn = joint(hip, f, 0.478, 1), mid = [hip[0] + (kn[0] - hip[0]) * 0.72, hip[1] + (kn[1] - hip[1]) * 0.72];
        line(0.125, near ? '#e0a06c' : '#99633f', hip, kn, f);
        line(0.105, K ? K.sock[n2(near)] : near ? '#f4f7ff' : '#9aa3c6', [kn[0] + (f[0] - kn[0]) * 0.72, kn[1] + (f[1] - kn[1]) * 0.72], f);
        line(0.2, K ? K.shorts[n2(near)] : near ? '#23307a' : '#161f55', hip, mid);
        line(0.095, K ? K.shoe[n2(near)] : near ? '#ff4dd2' : '#9b2f80', [f[0] - 0.02, f[1] - 0.005], [f[0] + 0.13, f[1] - 0.015]);
        line(0.03, K ? K.sole[n2(near)] : near ? '#ffffff' : '#a9b0cc', [f[0] - 0.045, f[1] - 0.045], [f[0] + 0.15, f[1] - 0.045]);
      };
      const armL = (h, near) => { const el = joint(sh, h, 0.335, Math.max(-1, Math.min(1, (h[1] - sh[1]) / 0.3)));      // рука внизу сгибается назад, вверху — вперёд
        line(0.095, near ? '#e8aa76' : '#99633f', sh, el, h); line(0.12, K ? K.sleeve[n2(near)] : near ? '#0fb6d6' : '#0a6f8c', sh, [sh[0] + (el[0] - sh[0]) * 0.36, sh[1] + (el[1] - sh[1]) * 0.36]); line(0.105, near ? '#f0b98a' : '#a86f49', h, [h[0] + 0.02, h[1] + 0.02]); };
      armL(H2, false); leg(f2, false); leg(f1, true);
      line(0.3, K ? K.side : '#0b8fb0', [hip[0], hip[1] + 0.08], [neck[0] - 0.005, neck[1] - 0.12]);       // майка: тёмный край, основа, полоса
      line(0.25, K ? K.shirt : '#12c4e4', [hip[0] + 0.012, hip[1] + 0.09], [neck[0] + 0.01, neck[1] - 0.12]);
      line(0.04, K ? K.stripe : 'rgba(255,255,255,0.75)', [hip[0] + 0.075, hip[1] + 0.07], [neck[0] + 0.075, neck[1] - 0.14]);
      armL(H1, true);
      line(0.1, '#d8965f', [neck[0], neck[1] - 0.02], [neck[0] + 0.03, neck[1] + 0.07]);
      const hd = [neck[0] + 0.045 - (st.pose === 'hold' ? 0.02 : 0), neck[1] + 0.185], hq = Q(hd), hr = Math.max(4, 0.13 * s);
      ctx.fillStyle = '#2a1a2e'; ctx.beginPath(); ctx.arc(hq[0] - hr * 0.12, hq[1] - hr * 0.12, hr * 1.04, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#e8aa76'; ctx.beginPath(); ctx.arc(hq[0] + hr * 0.08, hq[1] + hr * 0.12, hr * 0.92, -1.25, 2.6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = K ? K.band : '#ff4dd2'; ctx.lineWidth = Math.max(1.6, hr * 0.32); ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(hq[0] - hr * 1.06, hq[1] - hr * 0.05); ctx.lineTo(hq[0] + hr * 0.88, hq[1] - hr * 0.42); ctx.stroke();
      ctx.fillStyle = '#1b1024'; ctx.beginPath(); ctx.arc(hq[0] + hr * 0.58, hq[1] + hr * 0.12, Math.max(0.8, hr * 0.12), 0, 6.2832); ctx.fill();
      ctx.restore();
    }

    // стойка с мячами (конкурс трёхочковых)
    function rack(sx, list) {
      if (!list || !list.length) return;
      const s = R.cam.s, x0 = sx - 0.95;
      ctx.save();
      ctx.strokeStyle = day ? '#4d5962' : 'rgba(143,154,194,0.5)'; ctx.lineWidth = Math.max(1.5, 0.03 * s);
      ctx.beginPath(); ctx.moveTo(X(x0 - 0.05), Y(0.62)); ctx.lineTo(X(x0 + 0.62), Y(0.5));
      ctx.moveTo(X(x0), Y(0.6)); ctx.lineTo(X(x0), Y(0)); ctx.moveTo(X(x0 + 0.56), Y(0.5)); ctx.lineTo(X(x0 + 0.56), Y(0)); ctx.stroke();
      ctx.restore();
      list.forEach((money, i) => {
        const bx = x0 + 0.05 + i * 0.13, by = 0.62 - i * 0.02 + 0.075;
        ballSprite(X(bx), Y(by), 0, skinOf(money), 1, 0.5);
      });
    }

    function trail(b) {
      if (!b.trail || b.trail.length < 2) return;
      // сужающийся шлейф до самого мяча: широкая прозрачная лента и яркая середина
      const n = b.trail.length, pts = b.trail.map(p => [X(p[0]), Y(p[1])]);
      pts.push([X(b.x), Y(b.y)]);
      const ribbon = (w, col, a) => {
        const l = [], q = [];
        for (let i = 0; i <= n; i++) {
          const A = pts[Math.max(0, i - 1)], B = pts[Math.min(n, i + 1)], d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, h = w * i / n / 2;
          l.push([pts[i][0] - (B[1] - A[1]) / d * h, pts[i][1] + (B[0] - A[0]) / d * h]); q.push([pts[i][0] + (B[1] - A[1]) / d * h, pts[i][1] - (B[0] - A[0]) / d * h]);
        }
        ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(l[0][0], l[0][1]);
        for (const p of l) ctx.lineTo(p[0], p[1]); for (const p of q.reverse()) ctx.lineTo(p[0], p[1]); ctx.closePath(); ctx.fill();
      };
      const D = P.R * 2 * R.cam.s;
      ctx.save();
      ribbon(D * 0.95, R.fire ? PAL.orange : b.money ? PAL.yellow : day ? '#ffffff' : '#bfe9ff', R.fire ? 0.3 : day ? 0.22 : 0.14); ribbon(D * 0.45, R.fire ? PAL.yellow : day ? '#ffffff' : '#eef2ff', R.fire ? 0.4 : 0.2);
      ctx.restore();
    }

    /* ── Прицел: траектория, стрелка, кольцо силы, резинка ── */
    function aim(a, rp, world) {
      const s = R.cam.s, bx = X(rp.x), by = Y(rp.y);
      const col = a.short ? PAL.muted : a.cancel ? PAL.red : a.power < 0.5 ? PAL.green : a.power < 0.8 ? PAL.yellow : PAL.orange;
      // прошлый бросок с этой точки — тонкая линия
      if (a.last && a.last.length > 3) {
        ctx.save();
        ctx.strokeStyle = day ? 'rgba(20,40,64,.45)' : 'rgba(238,242,255,0.2)'; ctx.lineWidth = day ? 1.6 : 1.2; ctx.setLineDash([2, 5]);
        ctx.beginPath(); ctx.moveTo(X(a.last[0]), Y(a.last[1]));
        for (let i = 2; i < a.last.length; i += 2) ctx.lineTo(X(a.last[i]), Y(a.last[i + 1]));
        ctx.stroke(); ctx.restore();
      }
      if (!a.cancel && a.pred) {
        const pts = a.pred.pts, n = pts.length / 2, step = Math.max(1, Math.round(n / 70));
        ctx.save();
        // точки бегут по дуге от мяча к кольцу
        ctx.fillStyle = PAL.cyan; ctx.strokeStyle = 'rgba(16,36,60,.8)'; ctx.lineWidth = 1.4;
        const gap = Math.max(step * 2, n / 34), run = REDUCE ? 0 : (R.now / 1000 * 1.6 % 1) * gap;
        for (let q = run; q < n - 1; q += gap) {
          const i = Math.floor(q), u = q - i, f = 1 - q / n * 0.6;
          ctx.globalAlpha = 0.95 * f * Math.min(1, q / gap + 0.15);
          ctx.beginPath(); ctx.arc(X(lerp(pts[i * 2], pts[i * 2 + 2], u)), Y(lerp(pts[i * 2 + 1], pts[i * 2 + 3], u)), Math.max(1.7, 3.1 * f), 0, Math.PI * 2); if (day) ctx.stroke(); ctx.fill();
        }
        ctx.globalAlpha = 1;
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
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(4,6,22,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(bx, by, r + 6, 0, 6.2832); ctx.stroke();       // подложка шкалы силы
      ctx.strokeStyle = 'rgba(238,242,255,0.16)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = col; ctx.fillStyle = col;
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
        ctx.strokeStyle = day ? 'rgba(16,36,60,.6)' : 'rgba(238,242,255,0.3)'; ctx.lineWidth = day ? 2 : 1.5; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(a.drag.x0, a.drag.y0); ctx.lineTo(a.drag.x1, a.drag.y1); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = day ? 'rgba(16,36,60,.7)' : 'rgba(238,242,255,0.45)'; ctx.lineWidth = 2;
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
      R.hall = !!st.hall;                                    // спортзал или двор (только оригинальная графика)
      const world = st.world, sc = world.sc, a = st.alpha, sub = st.sub == null ? 1 : st.sub;
      // настоящее время кадра — для камеры, игрока и вспышек
      R.now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (R.now - R.last) / 1000)); R.last = R.now;
      if (R.camT) {
        const k = 1 - Math.exp(-dt * 7), C = R.cam, T = R.camT;
        C.s = lerp(C.s, T.s, k); C.ox = lerp(C.ox, T.ox, k); C.oy = lerp(C.oy, T.oy, k);
        if (Math.abs(C.s - T.s) < 0.02 && Math.abs(C.ox - T.ox) < 0.2 && Math.abs(C.oy - T.oy) < 0.2) Object.assign(C, T);
      }
      R.cheer = Math.max(0, R.cheer - dt);
      for (const f of R.flashes) f.t += dt; if (R.flashes.length) R.flashes = R.flashes.filter(f => f.t < 0.22);
      for (const w of R.waves) w.t += dt; if (R.waves.length) R.waves = R.waves.filter(w => w.t < w.d);
      if (R.sc !== sc) { R.sc = sc; R.scT = R.now; }                  // новая сцена: препятствия проявляются
      if (!st.hold) R.holdT = 0; else R.holdT = REDUCE ? 1 : Math.min(1, (R.holdT || 0) + dt / 0.2);
      if (R.pl.x == null) R.pl.x = sc.spot;
      ctx.setTransform(R.DPR, 0, 0, R.DPR, 0, 0);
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
      ctx.globalAlpha = REDUCE ? 1 : Math.min(1, 0.15 + (R.now - R.scT) / 260);
      for (const o of sc.obs) { const q = BB.motionAt(o.motion, tr, mm); obstacle(o, o.x0 + q.dx, o.y0 + q.dy); }
      ctx.globalAlpha = 1;
      rimHalf(H, false);
      rack(sc.spot, st.rack);
      const skin = skinOf(false), gold = skinOf(true);
      if (st.hold) {
        // новый мяч поднимается с груди в руки над головой
        const rp = world.releasePoint(), u = 1 - Math.pow(1 - R.holdT, 3), off = R.pl.x - sc.spot;
        ballSprite(X(rp.x + off + 0.12 * (1 - u)), Y(rp.y - 0.75 * (1 - u)), 2.4 * (1 - u), st.hold.money ? gold : skin, Math.min(1, R.holdT * 3));
      }
      player(sc.spot, st, dt);
      // тени мячей на полу — чем выше мяч, тем бледнее
      ctx.save();
      for (const b of st.balls) {
        const k = Math.max(0, 1 - b.y / 4) * (b.fade == null ? 1 : b.fade);
        if (k <= 0) continue;
        ctx.globalAlpha = (day ? 0.34 : 0.45) * k; ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.ellipse(X(b.x), Y(0) + 2, P.R * R.cam.s * (1.25 - 0.4 * k + 0.4), 3 + 2 * k, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      for (const b of st.balls) trail(b);
      for (const b of st.balls) ballSprite(X(b.x), Y(b.y), b.a, b.money ? gold : skin, b.fade, 0, b.sq);
      net(H, sub);
      rimHalf(H, true);
      // волны от кольца после попадания
      for (const w of R.waves) {
        const u = w.t / w.d; if (u <= 0) continue;
        const q = P.A + w.r * (1 - (1 - u) * (1 - u));
        ctx.globalAlpha = (1 - u) * 0.8; ctx.strokeStyle = w.c; ctx.lineWidth = 1 + 4 * (1 - u);
        ctx.beginPath(); ctx.ellipse(X(w.x), Y(w.y), q * R.cam.s, q * R.cam.s * 0.3, 0, 0, 6.2832); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // частицы
      for (const p of R.parts) {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        const px = X(p.x + p.vx * sub / 60), py = Y(p.y + p.vy * sub / 60);          // между шагами — по скорости
        if (p.paper) {
          const w = p.size * R.cam.s, t = p.paper + R.now / 130;
          ctx.globalAlpha = Math.min(1, p.life * 2.5); ctx.translate(px, py); ctx.rotate(t * 0.6); ctx.fillRect(-w * 0.7, -w * 0.45 * Math.cos(t), w * 1.4, w * 0.9 * Math.cos(t)); ctx.setTransform(R.DPR, 0, 0, R.DPR, 0, 0); if (R.shakeA) ctx.translate(R.shakeX, R.shakeY);
        } else { ctx.beginPath(); ctx.arc(px, py, Math.max(1, p.size * R.cam.s * p.life), 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      if (st.aim) aim(st.aim, world.releasePoint(), world);
      for (const b of st.balls) offscreen(b.x, b.y, b.money ? gold : skin);
      ctx.restore();
    };
    R.setArt();
    R.SKINS = SKINS; R.MONEY = MONEY; R.PAL = PAL;
    return R;
  }
  return { create, SKINS, MONEY, PAL };
})();
