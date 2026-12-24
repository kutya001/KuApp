'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Дино — отрисовка на canvas. Рисуем в единицах мира (через матрицу масштаба), поэтому
 * картинка одинакова на любом экране. Силуэты динозавра, кактусов и птиц строятся из тех же
 * прямоугольников, что и хитбоксы в движке (DinoEngine.SHAPE / HIT).
 * Положения между тиками интерполируются — на 120 Гц движение плавное, а физика та же.
 * ═════════════════════════════════════════════════════════════════════════ */
const DinoRender = (() => {
  const E = DinoEngine, T = DinoTheme;
  const BAND = 28;                    // сколько мира видно под линией земли
  const MIN_VIS = 180;                // минимальная видимая высота мира (прыжок + земля)
  let cv = null, ctx = null, dpr = 1, cssH = 0, sc = 1, top = 0;
  const css = T.css, mix = T.mix;

  /* ── Детерминированный «шум» для декораций (не трогает случайность мира) ── */
  function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const mod = (a, n) => ((a % n) + n) % n;

  /* ── Декорации: звёзды, облака, силуэты фона (по зерну, плитка шириной 600) ── */
  const STARS = (() => { const r = prng(7), a = []; for (let i = 0; i < 46; i++) a.push({ x: r() * 600, y: -150 + r() * 230, s: 0.5 + r() * 1.1, p: r() * 6.28 }); return a; })();
  const CLOUDS = (() => { const r = prng(11), a = []; for (let i = 0; i < 4; i++) a.push({ x: i * 190 + r() * 80, y: 18 + r() * 52, w: 34 + r() * 30 }); return a; })();
  const PEBBLES = (() => { const r = prng(5), a = []; for (let i = 0; i < 34; i++) a.push({ x: r() * 600, y: 4 + r() * 18, w: 1.5 + r() * 5, h: 0.8 + r() * 1.2 }); return a; })();
  function ridge(seed, step, hMin, hMax) {          // зубчатый хребет: точки [x, высота], плитка 600
    const r = prng(seed), pts = [];
    for (let x = 0; x < 600; x += step * (0.6 + r() * 0.8)) pts.push([x, hMin + r() * (hMax - hMin)]);
    pts.push([600, pts[0][1]]);
    return pts;
  }
  function blocks(seed, wMin, wMax, hMin, hMax) {   // кварталы города
    const r = prng(seed), a = [];
    for (let x = 0; x < 600;) { const w = wMin + r() * (wMax - wMin); a.push({ x, w: Math.min(w, 600 - x), h: hMin + r() * (hMax - hMin), win: Math.floor(r() * 1e6) }); x += w + 2 + r() * 6; }
    return a;
  }
  const BACK = {
    mountains: { far: ridge(21, 46, 34, 78), near: ridge(22, 30, 14, 40) },
    sun: { near: ridge(31, 60, 8, 22) },
    city: { far: blocks(41, 18, 40, 30, 80), near: blocks(42, 14, 30, 12, 42) },
    dunes: { far: ridge(51, 90, 16, 34), near: ridge(52, 70, 8, 20) }
  };

  /* ── Размер холста: мир шириной 600 вписывается по ширине (или по высоте, если мало места).
   * visW — «крупный план»: сколько мира помещается по ширине при самом близком положении камеры (телефон стоя).
   * Камера сама отъезжает до полных 600 с ростом скорости (см. camera) — на высокой скорости видно столько же, сколько раньше. ── */
  let cssW = 0, camMin = E.W, camW = E.W, camT = 0;
  const CAM_LEAD_TICKS = 37;          // впереди всегда видно не меньше ~0,62 с пути (как на полном поле при макс. скорости)
  function fit(availW, availH, maxScale, maxVis, visW) {
    visW = Math.max(300, Math.min(E.W, visW || E.W));
    let s = Math.min(availW / visW, availH / MIN_VIS, maxScale || 1.6);
    s = Math.max(0.3, s);
    const w = Math.floor(visW * s);
    const vis = Math.max(MIN_VIS, Math.min(availH / s, maxVis || 260));
    return { w, h: Math.floor(vis * s), s, visW };
  }
  function resize(canvas, w, h, ratio, visW) {
    cv = canvas; ctx = cv.getContext('2d');
    dpr = Math.max(1, Math.min(ratio || 1, 2));
    camMin = Math.max(300, Math.min(E.W, visW || E.W));
    camW = Math.max(camMin, Math.min(E.W, camW));
    cssW = w; cssH = h; sc = w / camW;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    top = E.GROUND + BAND - h / sc;
  }
  /* Камера крупного плана: видимая ширина мира зависит от скорости, меняется плавно */
  function camera(g, t, snap) {
    if (camMin >= E.W) { camW = E.W; return; }
    const want = Math.max(camMin, Math.min(E.W, E.DINO_X + E.RUN_W + CAM_LEAD_TICKS * (g.speed || 0)));
    const dt = Math.max(0, Math.min(100, t - camT)); camT = t;
    camW = snap ? want : camW + (want - camW) * (1 - Math.exp(-dt / 260));
    if (Math.abs(want - camW) < 0.4) camW = want;
    sc = cssW / camW; top = E.GROUND + BAND - cssH / sc;
  }
  const worldToCss = (x, y) => [x * sc, (y - top) * sc];
  const blur = u => u * sc * dpr;                    // shadowBlur не масштабируется матрицей

  /* ── Скины динозавра ── */
  const SKINS = [
    { id: 'neon', name: 'Неон', desc: 'Цвет меняется вместе с темой' },
    { id: 'retro', name: 'Ретро', body: '#e3e8f6', dark: '#8d96b3', glow: '#ffffff' },
    { id: 'robo', name: 'Робо', body: '#a6b8da', dark: '#56688c', glow: '#00e5ff' },
    { id: 'bones', name: 'Скелет', body: '#1a1f3c', dark: '#0f132a', glow: '#eef2ff', rim: '#c9d2f2' },
    { id: 'dragon', name: 'Дракон', body: '#c77dff', dark: '#7d3fc0', glow: '#ff4dd2' },
    { id: 'ninja', name: 'Ниндзя', body: '#262b4a', dark: '#161a33', glow: '#ff5d7d', rim: '#8f9ac2' },
    { id: 'magma', name: 'Магма', body: '#4a1517', dark: '#260b0c', glow: '#ff9f43', rim: '#ff9f43' },
    { id: 'galaxy', name: 'Галактика', body: '#2b3196', dark: '#191c5e', glow: '#00e5ff', rim: '#7d8cff' },
    { id: 'king', name: 'Король', body: '#ffd60a', dark: '#b88a00', glow: '#ffd60a' }
  ];
  const skinById = id => SKINS.find(s => s.id === id) || SKINS[0];

  function rr(c, r) { c.roundRect(r[0], r[1], r[2], r[3], r[4] || 0); }
  function liftLeg(r, up) { return [r[0], r[1], r[2], r[3] - up, r[4]]; }

  /* Динозавр в координатах спрайта (0,0 — левый верх). pose: run | duck | jump | stand | dead.
   * leg — кадр бега (0/1), t — время, мс (анимация скина), col — цвет тела для «Неона» */
  function drawDino(c, skinId, pose, leg, t, col, glowK, dead) {
    const sk = skinById(skinId), duck = pose === 'duck';
    const S = duck ? E.SHAPE.duck : E.SHAPE.run;
    const body = sk.body || css(col), dark = sk.dark || css(mix(col, [5, 8, 30], 0.45));
    const glowCol = sk.glow || css(col);
    const retro = sk.id === 'retro';
    // ноги (сзади тела): на бегу одна поднята
    const moving = pose === 'run' || pose === 'duck';
    const la = moving && leg === 0 ? liftLeg(S.legA, S.legUp) : S.legA, lb = moving && leg === 1 ? liftLeg(S.legB, S.legUp) : S.legB;
    c.fillStyle = dark;
    c.beginPath(); rr(c, retro ? [la[0], la[1], la[2], la[3], 0] : la); rr(c, retro ? [lb[0], lb[1], lb[2], lb[3], 0] : lb); c.fill();
    // ступни
    c.fillRect(la[0], la[1] + la[3] - 2, la[2] + 2.5, 2); c.fillRect(lb[0], lb[1] + lb[3] - 2, lb[2] + 2.5, 2);

    // плащ короля — за телом
    if (sk.id === 'king') {
      const w = Math.sin(t / 140) * 2;
      c.fillStyle = '#ff5d7d';
      c.beginPath();
      if (duck) { c.moveTo(14, 4); c.lineTo(2 - w, 9); c.lineTo(4, 17); c.lineTo(20, 12); }
      else { c.moveTo(24, 12); c.lineTo(6 - w, 16); c.lineTo(2 - w, 34); c.lineTo(14, 30); }
      c.closePath(); c.fill();
    }
    // тело: один контур из частей формы
    const parts = duck ? [S.tail, S.body, S.head] : [S.tail, S.body, S.neck, S.head, S.arm];
    c.beginPath();
    for (const p of parts) rr(c, retro ? [p[0], p[1], p[2], p[3], 0] : p);
    let fill = body;
    if (!retro) {
      const g = c.createLinearGradient(0, 0, 0, duck ? 25 : 47);
      if (sk.id === 'galaxy') { g.addColorStop(0, '#3b2a8f'); g.addColorStop(1, '#1b2a7a'); }
      else if (sk.id === 'magma') { g.addColorStop(0, '#5a1a17'); g.addColorStop(1, '#2a0c0c'); }
      else { g.addColorStop(0, sk.body ? lighten(sk.body, 0.25) : css(mix(col, [255, 255, 255], 0.28))); g.addColorStop(1, body); }
      fill = g;
    }
    c.fillStyle = fill;
    if (!retro || dead) { c.shadowColor = dead ? '#ff5d7d' : glowCol; c.shadowBlur = blur(dead ? 9 : 5 * glowK); }
    c.fill();
    c.shadowBlur = 0;
    if (dead) { c.strokeStyle = '#ffffff'; c.lineWidth = 1.1; c.stroke(); }          // авария: белый контур и красное свечение
    else if (sk.rim) { c.strokeStyle = sk.rim; c.globalAlpha = 0.75; c.lineWidth = 0.9; c.stroke(); c.globalAlpha = 1; }

    // живот — светлее
    if (!retro && !dead && sk.id !== 'bones') {
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath(); if (duck) c.roundRect(14, 11, 26, 6, 3); else c.roundRect(14, 27, 18, 7, 3.5); c.fill();
    }
    decorate(c, sk, duck, t, dead);

    // глаз и рот
    const ex = duck ? 51 : 35, ey = duck ? 4.5 : 5;
    if (dead) {
      c.strokeStyle = '#ff2d55'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(ex - 2.2, ey - 2.2); c.lineTo(ex + 2.2, ey + 2.2); c.moveTo(ex + 2.2, ey - 2.2); c.lineTo(ex - 2.2, ey + 2.2); c.stroke();
    } else if (sk.id === 'robo') {
      // визор вместо глаза
      c.fillStyle = '#00e5ff'; c.shadowColor = '#00e5ff'; c.shadowBlur = blur(4);
      c.fillRect(duck ? 46 : 30, duck ? 3 : 3.5, duck ? 11 : 12, 3); c.shadowBlur = 0;
    } else if (sk.id === 'ninja') {
      c.fillStyle = '#eef2ff'; c.fillRect(ex - 3, ey - 0.8, 6, 1.8);
    } else {
      const blink = pose === 'stand' && (t % 3200) < 140;
      if (retro) { c.fillStyle = '#1b2030'; c.fillRect(ex - 1.5, ey - (blink ? 0.5 : 1.5), 3, blink ? 1 : 3); }
      else if (blink) { c.fillStyle = '#0b0f24'; c.fillRect(ex - 2.4, ey - 0.4, 4.8, 1); }
      else {
        c.fillStyle = sk.id === 'bones' ? '#0b0f24' : '#ffffff';
        c.beginPath(); c.arc(ex, ey, 2.6, 0, 6.2832); c.fill();
        c.fillStyle = sk.id === 'bones' ? '#ff5d7d' : '#0b0f24';
        if (sk.id === 'bones') { c.shadowColor = '#ff5d7d'; c.shadowBlur = blur(4); }
        c.beginPath(); c.arc(ex + 0.9, ey, 1.25, 0, 6.2832); c.fill(); c.shadowBlur = 0;
      }
    }
    // рот
    c.fillStyle = sk.id === 'bones' ? '#eef2ff' : 'rgba(5,8,25,0.55)';
    if (duck) c.fillRect(52, 9.5, 6, 1); else c.fillRect(36, 10.5, 7, 1);
    if (sk.id === 'bones') { for (let i = 0; i < 3; i++) c.fillRect((duck ? 53 : 37) + i * 2, duck ? 10.5 : 11.5, 1, 1.2); }
  }
  function lighten(h, k) { return css(mix(T.hex(h), [255, 255, 255], k)); }

  function decorate(c, sk, duck, t, dead) {
    const id = sk.id;
    if (id === 'robo') {
      c.fillStyle = '#56688c';
      for (const [x, y] of duck ? [[16, 8], [24, 8], [32, 8]] : [[14, 23], [22, 23], [14, 31]]) { c.beginPath(); c.arc(x, y, 1, 0, 6.28); c.fill(); }
      // антенна с огоньком
      const ax = duck ? 47 : 30, ay = 0;
      c.strokeStyle = '#8fa6c8'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - 2, ay - 5); c.stroke();
      c.fillStyle = (Math.floor(t / 400) % 2) ? '#ff5d7d' : '#51f58b';
      c.beginPath(); c.arc(ax - 2, ay - 5.5, 1.3, 0, 6.28); c.fill();
    } else if (id === 'bones') {
      c.strokeStyle = '#dfe6ff'; c.lineWidth = 1; c.globalAlpha = 0.85;
      c.beginPath();
      if (duck) { for (let i = 0; i < 4; i++) { const x = 16 + i * 6; c.moveTo(x, 6); c.quadraticCurveTo(x + 2, 11, x, 16); } c.moveTo(10, 5.5); c.lineTo(42, 5.5); }
      else { for (let i = 0; i < 3; i++) { const y = 23 + i * 4; c.moveTo(13, y); c.quadraticCurveTo(22, y + 2, 31, y); } c.moveTo(27, 12); c.lineTo(27, 21); c.moveTo(4, 21); c.lineTo(12, 21); }
      c.stroke(); c.globalAlpha = 1;
    } else if (id === 'dragon') {
      c.fillStyle = '#ff4dd2';
      c.beginPath();
      const sp = duck ? [[12, 3], [19, 3], [26, 3], [33, 3], [40, 1]] : [[10, 18], [16, 18], [22, 17], [24, 11], [26, 5]];
      for (const [x, y] of sp) { c.moveTo(x - 2.5, y + 0.5); c.lineTo(x, y - 4); c.lineTo(x + 2.5, y + 0.5); }
      c.fill();
      // крыло
      const fl = Math.sin(t / 120) * 2;
      c.fillStyle = 'rgba(125,63,192,0.9)';
      c.beginPath();
      if (duck) { c.moveTo(20, 6); c.lineTo(30, 1 - fl); c.lineTo(34, 8); } else { c.moveTo(14, 22); c.lineTo(22, 12 - fl); c.lineTo(28, 24); }
      c.closePath(); c.fill();
    } else if (id === 'ninja') {
      // повязка и развевающиеся концы
      const y = duck ? 2 : 2.5, x0 = duck ? 40 : 23, w = duck ? 19 : 21;
      c.fillStyle = '#ff5d7d'; c.shadowColor = '#ff5d7d'; c.shadowBlur = blur(3);
      c.fillRect(x0, y, w, 2.6);
      const wv = Math.sin(t / 90) * 2.5;
      c.beginPath(); c.moveTo(x0 + 1, y + 0.5); c.lineTo(x0 - 9, y - 2 + wv); c.lineTo(x0 - 8, y + 1.5 + wv); c.lineTo(x0 + 1, y + 2.4);
      c.moveTo(x0 + 1, y + 1.4); c.lineTo(x0 - 7, y + 4 - wv); c.lineTo(x0 - 6, y + 6 - wv); c.lineTo(x0 + 1, y + 2.6);
      c.fill(); c.shadowBlur = 0;
    } else if (id === 'magma') {
      c.strokeStyle = '#ff9f43'; c.lineWidth = 1; c.shadowColor = '#ff9f43'; c.shadowBlur = blur(4);
      c.globalAlpha = 0.7 + 0.3 * Math.sin(t / 260);
      c.beginPath();
      if (duck) { c.moveTo(12, 8); c.lineTo(18, 12); c.lineTo(24, 7); c.lineTo(31, 13); c.lineTo(38, 8); c.moveTo(44, 4); c.lineTo(48, 9); }
      else { c.moveTo(12, 22); c.lineTo(17, 27); c.lineTo(22, 22); c.lineTo(28, 30); c.moveTo(26, 4); c.lineTo(30, 9); c.lineTo(34, 6); c.moveTo(4, 20); c.lineTo(9, 22); }
      c.stroke(); c.globalAlpha = 1; c.shadowBlur = 0;
      if (!dead) for (let i = 0; i < 3; i++) {     // искры над спиной
        const ph = ((t / 900) + i / 3) % 1;
        c.fillStyle = `rgba(255,159,67,${(1 - ph).toFixed(2)})`;
        c.fillRect((duck ? 18 : 12) + i * 7, (duck ? 2 : 16) - ph * 12, 1.2, 1.2);
      }
    } else if (id === 'galaxy') {
      const r = prng(3);
      for (let i = 0; i < 12; i++) {
        const x = duck ? 6 + r() * 48 : 4 + r() * 36, y = duck ? 3 + r() * 14 : 2 + r() * 33;
        const a = 0.45 + 0.55 * Math.sin(t / 300 + i * 1.7);
        c.fillStyle = `rgba(238,242,255,${Math.max(0, a).toFixed(2)})`;
        c.fillRect(x, y, 1, 1);
      }
    } else if (id === 'king') {
      // корона
      const x = duck ? 43 : 26, y = 0;
      c.fillStyle = '#ffe680'; c.shadowColor = '#ffd60a'; c.shadowBlur = blur(4);
      c.beginPath(); c.moveTo(x, y + 0.5); c.lineTo(x, y - 4); c.lineTo(x + 3, y - 1.5); c.lineTo(x + 5.5, y - 5.5); c.lineTo(x + 8, y - 1.5); c.lineTo(x + 11, y - 4); c.lineTo(x + 11, y + 0.5); c.closePath(); c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#ff4dd2'; c.fillRect(x + 4.8, y - 2.2, 1.6, 1.6);
    } else if (id === 'retro') {
      // «пиксели» по спине
      c.fillStyle = '#c3cae0';
      const px = duck ? [[12, 6], [20, 6], [28, 6]] : [[12, 22], [18, 26], [24, 22]];
      for (const [x, y] of px) c.fillRect(x, y, 2, 2);
    }
  }

  /* ── Препятствия ── */
  function obstaclePath(c, o, x, y) {
    c.beginPath();
    if (o.type === 'pt') {
      for (const r of E.SHAPE.pt) c.roundRect(x + r[0], y + r[1], r[2], r[3], r[4]);
      const w = E.SHAPE.ptWing[o.frame];
      c.moveTo(x + w[0][0], y + w[0][1]); c.lineTo(x + w[1][0], y + w[1][1]); c.lineTo(x + w[2][0], y + w[2][1]); c.closePath();
      return;
    }
    const uw = E.TYPES[o.type].w;
    for (let i = 0; i < o.size; i++) {
      const mir = (o.mirror >> i) & 1;
      for (const r of E.SHAPE[o.type]) c.roundRect(x + i * uw + (mir ? uw - r[0] - r[2] : r[0]), y + r[1], r[2], r[3], r[4]);
    }
  }
  function drawObstacle(c, o, x, P, hit) {
    const col = o.type === 'pt' ? P.bird : P.cactus;
    const y = o.y;
    obstaclePath(c, o, x, y);
    const g = c.createLinearGradient(0, y, 0, y + o.h);
    g.addColorStop(0, css(mix(col, [255, 255, 255], 0.22))); g.addColorStop(1, css(col));
    c.fillStyle = hit ? 'rgba(255,93,125,0.55)' : g;
    c.shadowColor = css(col); c.shadowBlur = blur(5 * P.glow);
    c.fill();
    c.shadowBlur = 0;
    // блик сверху и тёмная обводка — читается даже на светлом силуэте фона
    c.strokeStyle = 'rgba(4,6,22,0.55)'; c.lineWidth = 0.7; c.stroke();
    if (o.type === 'pt') {
      c.fillStyle = '#0b0f24'; c.beginPath(); c.arc(x + 9, y + 14.5, 1.2, 0, 6.28); c.fill();
    } else {
      c.fillStyle = 'rgba(255,255,255,0.28)';
      const uw = E.TYPES[o.type].w;
      for (let i = 0; i < o.size; i++) {
        const mir = (o.mirror >> i) & 1, tr = E.SHAPE[o.type][0];
        const tx = x + i * uw + (mir ? uw - tr[0] - tr[2] : tr[0]);
        c.fillRect(tx + 1.5, y + 3, 1.2, tr[3] - 8);
      }
    }
  }

  /* ── Фон: небо, звёзды, луна, силуэты, облака, земля ── */
  function drawSky(c, P, nightK, dist, t, reduce, nights, nightT) {
    const bottom = E.GROUND + BAND;
    const g = c.createLinearGradient(0, top, 0, E.GROUND);
    g.addColorStop(0, css(P.sky[0])); g.addColorStop(0.55, css(P.sky[1])); g.addColorStop(1, css(P.sky[2]));
    c.fillStyle = g; c.fillRect(0, top, E.W, E.GROUND - top + 1);
    // звёзды (ночью ярче)
    const so = reduce ? 0 : dist * 0.01;
    for (const s of STARS) {
      const y = s.y;
      if (y < top - 2 || y > E.GROUND - 30) continue;
      const tw = reduce ? 0.7 : 0.55 + 0.45 * Math.sin(t / 700 + s.p);
      const a = P.stars * tw * 0.8;
      if (a < 0.03) continue;
      c.fillStyle = `rgba(238,242,255,${a.toFixed(2)})`;
      c.fillRect(mod(s.x - so, E.W), y, s.s, s.s);
    }
    // луна: фаза меняется от ночи к ночи (серп → половина → полная → … как в оригинале)
    if (nightK > 0.01) {
      const mx = 470 - Math.max(0, nightT) * 0.06, my = Math.max(top + 16, 26), r = 10;
      const PH = [0.15, 0.25, 0.38, 0.5, 0.62, 0.75, 0.85], p = PH[Math.max(0, nights - 1) % PH.length];
      c.globalAlpha = nightK;
      c.fillStyle = 'rgba(244,241,220,0.10)';            // неосвещённая часть — едва видна
      c.beginPath(); c.arc(mx, my, r, 0, 6.2832); c.fill();
      moonPath(c, mx, my, r, p);
      c.fillStyle = '#f4f1dc'; c.shadowColor = '#fff6c8'; c.shadowBlur = blur(9);
      c.fill(); c.shadowBlur = 0;
      c.globalAlpha = 1;
    }
    // силуэты фона: при смене темы — плавный переход
    if (P.backK >= 1 || !P.backFrom) drawBack(c, P.back, P, dist, 1);
    else { drawBack(c, P.backFrom, P, dist, 1 - P.backK); drawBack(c, P.back || P.backFrom, P, dist, P.backK); }
    // облака
    for (const cl of CLOUDS) {
      const x = mod(cl.x - dist * 0.2, E.W + 160) - 80;
      const y = cl.y;
      c.beginPath();
      c.ellipse(x, y, cl.w * 0.5, 5.5, 0, 0, 6.2832);
      c.ellipse(x - cl.w * 0.16, y - 4, cl.w * 0.24, 5, 0, 0, 6.2832);
      c.ellipse(x + cl.w * 0.14, y - 5, cl.w * 0.2, 5.5, 0, 0, 6.2832);
      c.fillStyle = 'rgba(255,255,255,0.05)'; c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 0.8; c.stroke();
    }
    // земля
    const gg = c.createLinearGradient(0, E.GROUND, 0, bottom);
    gg.addColorStop(0, css(P.ground, 0.16)); gg.addColorStop(1, css(P.ground, 0));
    c.fillStyle = 'rgba(3,4,14,0.55)'; c.fillRect(0, E.GROUND, E.W, bottom - E.GROUND);
    c.fillStyle = gg; c.fillRect(0, E.GROUND, E.W, bottom - E.GROUND);
    c.fillStyle = css(P.ground);
    c.shadowColor = css(P.ground); c.shadowBlur = blur(4 * P.glow);
    c.fillRect(0, E.GROUND - 0.6, E.W, 1.5);
    c.shadowBlur = 0;
    // камешки и штрихи — едут со скоростью земли
    c.fillStyle = css(P.ground, 0.35);
    for (const p of PEBBLES) c.fillRect(mod(p.x - dist, E.W + 10) - 5, E.GROUND + p.y * 0.8, p.w, p.h);
    c.fillStyle = css(P.ground, 0.12);
    const off = mod(-dist, 24);
    for (let x = off - 24; x < E.W; x += 24) { c.fillRect(x, E.GROUND + 9, 12, 0.8); c.fillRect(x + 6, E.GROUND + 16, 8, 0.8); }
  }

  // освещённая часть луны: фаза p (0 — новолуние, 0,5 — полнолуние); растущая — справа, убывающая — слева
  function moonPath(c, x, y, r, p) {
    const waxing = p <= 0.5, f = waxing ? p * 2 : (1 - p) * 2;      // 0…1 — доля «от серпа до полной»
    const rx = Math.abs(1 - 2 * f) * r, H = Math.PI / 2;
    c.beginPath();
    if (waxing) { c.arc(x, y, r, -H, H, false); c.ellipse(x, y, Math.max(0.01, rx), r, 0, H, -H, f < 0.5); }
    else { c.arc(x, y, r, H, -H, false); c.ellipse(x, y, Math.max(0.01, rx), r, 0, -H, H, f < 0.5); }
    c.closePath();
  }

  function drawBack(c, kind, P, dist, alpha) {
    if (!kind || alpha <= 0.01) return;
    const B = BACK[kind];
    const dark = css(mix(P.sky[2], [0, 0, 0], T.BACK_DARK), alpha);
    const line = css(P.ground, T.BACK_LINE * alpha);
    const ridgeLayer = (pts, par) => {
      const off = mod(dist * par, E.W);
      for (const base of [-off, E.W - off]) {
        c.beginPath(); c.moveTo(base, E.GROUND);
        for (const [x, h] of pts) c.lineTo(base + x, E.GROUND - h);
        c.lineTo(base + E.W, E.GROUND); c.closePath();
        c.fillStyle = dark; c.fill();
        c.beginPath();
        pts.forEach(([x, h], i) => i ? c.lineTo(base + x, E.GROUND - h) : c.moveTo(base + x, E.GROUND - h));
        c.strokeStyle = line; c.lineWidth = 0.8; c.stroke();
      }
    };
    if (kind === 'mountains') {
      ridgeLayer(B.far, 0.05); ridgeLayer(B.near, 0.12);
    } else if (kind === 'sun') {
      // солнце-«синтвейв» за холмами
      const sx = 400, sy = E.GROUND - 6, r = 46;
      c.save();
      c.beginPath(); c.arc(sx, sy, r, Math.PI, 0); c.closePath(); c.clip();
      const g = c.createLinearGradient(0, sy - r, 0, sy);
      g.addColorStop(0, css(T.RGB[0].bird, 0.2 * alpha)); g.addColorStop(1, css(P.ground, 0.16 * alpha));
      c.fillStyle = g; c.fillRect(sx - r, sy - r, r * 2, r);
      c.fillStyle = css(P.sky[2], alpha);
      for (let i = 0; i < 6; i++) { const yy = sy - 6 - i * 7; c.fillRect(sx - r, yy, r * 2, 1 + i * 0.35); }
      c.restore();
      ridgeLayer(B.near, 0.12);
    } else if (kind === 'city') {
      const layer = (bl, par, winA) => {
        const off = mod(dist * par, E.W);
        for (const base of [-off, E.W - off]) for (const b of bl) {
          const x = base + b.x;
          if (x > E.W || x + b.w < 0) continue;
          c.fillStyle = dark; c.fillRect(x, E.GROUND - b.h, b.w, b.h);
          c.strokeStyle = line; c.lineWidth = 0.8; c.strokeRect(x + 0.4, E.GROUND - b.h + 0.4, b.w - 0.8, b.h);
          if (winA) {
            const r = prng(b.win);
            c.fillStyle = css(T.RGB[2].bird, winA * alpha);
            for (let wy = E.GROUND - b.h + 5; wy < E.GROUND - 4; wy += 6) for (let wx = x + 3; wx < x + b.w - 3; wx += 5) if (r() < 0.3) c.fillRect(wx, wy, 1.6, 1.6);
          }
        }
      };
      layer(B.far, 0.05, 0.16); layer(B.near, 0.12, 0);
    } else if (kind === 'dunes') {
      // вулкан вдали
      const vx = 680 - mod(dist * 0.03 + 260, E.W + 160);           // вулкан медленно уходит влево и возвращается справа
      c.beginPath(); c.moveTo(vx - 70, E.GROUND); c.lineTo(vx - 14, E.GROUND - 58); c.lineTo(vx + 14, E.GROUND - 58); c.lineTo(vx + 70, E.GROUND); c.closePath();
      c.fillStyle = dark; c.fill(); c.strokeStyle = line; c.lineWidth = 0.8; c.stroke();
      c.fillStyle = css(T.RGB[3].ground, 0.25 * alpha); c.fillRect(vx - 12, E.GROUND - 59.5, 24, 1.6);
      ridgeLayer(B.far, 0.06); ridgeLayer(B.near, 0.13);
    }
  }

  /* ── Частицы (оформление; живут по реальному времени) ── */
  let parts = [];
  function burst(x, y, color, n, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, v = (0.3 + Math.random()) * (speed || 2);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6, life: 1, dec: 1 / ((life || 600) * (0.6 + Math.random() * 0.6)), s: 1 + Math.random() * 2.2, c: color });
    }
  }
  function dust(x, y, color) {
    for (let i = 0; i < 5; i++) parts.push({ x: x + Math.random() * 10, y, vx: -0.6 - Math.random() * 1.2, vy: -0.3 - Math.random() * 0.6, life: 1, dec: 1 / 380, s: 1 + Math.random() * 1.4, c: color });
  }
  function stepParts(dt) {
    const k = dt / 16.667;
    for (const p of parts) { p.x += p.vx * k; p.y += p.vy * k; p.vy += 0.08 * k; p.life -= p.dec * dt; }
    parts = parts.filter(p => p.life > 0);
  }
  function drawParts(c) {
    for (const p of parts) { c.globalAlpha = Math.max(0, Math.min(1, p.life)); c.fillStyle = p.c; c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
    c.globalAlpha = 1;
  }

  /* ── Кадр игры ──
   * v: { skin, alpha, t (мс), reduce, boxes, phase: ready|run|dead|pause, shake (0…1), crashAt } */
  function frame(g, v) {
    if (!ctx) return;
    camera(g, v.t || 0, v.reduce || !g.running);      // до старта и при «уменьшить движение» — без плавного наезда
    const c = ctx, k = dpr * sc;
    const a = v.alpha == null ? 1 : v.alpha;
    const ti = E.theme(g), pi = E.prevTheme(g);
    const P = T.palette(ti, pi, Math.min(1, g.themeT / E.THEME_FADE), E.era(g), g.nightK);
    const dist = g.dist - (g.running && !g.over ? g.speed * (1 - a) : 0);
    c.setTransform(k, 0, 0, k, 0, -top * k);
    c.clearRect(0, top, E.W, cssH / sc);
    let sx = 0, sy = 0;
    if (v.shake > 0 && !v.reduce) { sx = (Math.random() - 0.5) * 6 * v.shake; sy = (Math.random() - 0.5) * 4 * v.shake; }
    c.save(); c.translate(sx, sy);
    drawSky(c, P, g.nightK, dist, v.t, v.reduce, g.night, g.nightT);
    // препятствия (интерполяция между тиками)
    for (const o of g.obs) {
      const x = o.px + (o.x - o.px) * a;
      if (x > E.W + 2 || x + o.w < -2) continue;
      drawObstacle(c, o, x, P, o.hit);
    }
    // динозавр
    const d = g.dino;
    const y = d.py + (d.y - d.py) * a;
    const pose = g.over ? (d.duck ? 'duck' : 'run') : !g.running ? 'stand' : d.duck ? 'duck' : d.jumping ? 'jump' : 'run';
    const leg = Math.floor(g.tick / 6) & 1;
    const lift = Math.max(0, E.TOP0 - y);
    // тень на земле
    c.fillStyle = `rgba(0,0,0,${(0.3 * Math.max(0.3, 1 - lift / 100)).toFixed(2)})`;
    c.beginPath(); c.ellipse(E.DINO_X + 22, E.GROUND + 1.5, 18 * Math.max(0.4, 1 - lift / 140), 2, 0, 0, 6.2832); c.fill();
    c.save();
    c.translate(E.DINO_X, d.duck ? E.GROUND - E.DUCK_H : y);
    drawDino(c, v.skin, g.over ? (d.duck ? 'duck' : 'jump') : pose, leg, v.t, P.dino, P.glow, g.over);
    if (v.hitFlash > 0) {                          // тренировка: столкновение подсвечивается
      c.globalAlpha = v.hitFlash * 0.6; c.fillStyle = '#ff5d7d';
      c.beginPath(); for (const p of Object.values(d.duck ? E.SHAPE.duck : E.SHAPE.run)) if (Array.isArray(p)) c.roundRect(p[0], p[1], p[2], p[3], p[4]); c.fill();
      c.globalAlpha = 1;
    }
    c.restore();
    // быстрое падение — штрихи скорости
    if (d.drop && !g.over && !v.reduce) {
      c.strokeStyle = css(P.dino, 0.35); c.lineWidth = 0.8; c.beginPath();
      for (let i = 0; i < 3; i++) { c.moveTo(E.DINO_X + 10 + i * 10, y - 4 - i * 2); c.lineTo(E.DINO_X + 10 + i * 10, y - 14 - i * 3); }
      c.stroke();
    }
    drawParts(c);
    if (v.boxes) drawBoxes(c, g, a);
    c.restore();
  }

  function drawBoxes(c, g, a) {
    c.lineWidth = 0.6;
    c.strokeStyle = 'rgba(81,245,139,0.95)';
    const tmp = [], n = E.dinoBoxes(g.dino, tmp);
    for (let i = 0; i < n; i++) c.strokeRect(tmp[i][0], tmp[i][1], tmp[i][2], tmp[i][3]);
    c.strokeStyle = 'rgba(255,214,10,0.95)';
    for (const o of g.obs) {
      const x = o.px + (o.x - o.px) * a;
      for (const b of E.obstacleRel(o.type, o.size, o.mirror, o.frame)) c.strokeRect(x + b[0], o.y + b[1], b[2], b[3]);
    }
  }

  /* Превью скина (меню, окно скинов): динозавр на полоске земли */
  function preview(canvas, skinId, t, opts) {
    opts = opts || {};
    const w = canvas.clientWidth || +canvas.getAttribute('width') || 120, h = canvas.clientHeight || +canvas.getAttribute('height') || 60;
    const r = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    const c = canvas.getContext('2d');
    const s = Math.min(h / 62, w / 70);
    const prevDpr = dpr, prevSc = sc; dpr = r; sc = s;
    c.setTransform(r * s, 0, 0, r * s, 0, 0);
    c.clearRect(0, 0, w / s, h / s);
    const gy = h / s - 6, gx = (w / s - (opts.duck ? 59 : 44)) / 2;
    const col = T.RGB[opts.theme || 0];
    if (opts.ground !== false) {
      c.fillStyle = css(col.ground); c.shadowColor = css(col.ground); c.shadowBlur = 3 * r * s;
      c.fillRect(0, gy, w / s, 1.2); c.shadowBlur = 0;
      if (opts.run) { c.fillStyle = css(col.ground, 0.3); const off = mod(-t * 0.36, 16); for (let x = off - 16; x < w / s; x += 16) c.fillRect(x, gy + 3, 7, 0.8); }
    }
    c.save();
    c.translate(gx, gy - (opts.duck ? 25 : 47));
    if (opts.locked) c.globalAlpha = 0.28;
    drawDino(c, skinId, opts.run ? 'run' : 'stand', Math.floor(t / 100) & 1, t, col.dino, 1, false);
    c.restore();
    dpr = prevDpr; sc = prevSc;
  }

  return { fit, resize, frame, preview, burst, dust, stepParts, SKINS, skinById, worldToCss, MIN_VIS, get scale() { return sc; },
           clearParts() { parts = []; } };
})();
