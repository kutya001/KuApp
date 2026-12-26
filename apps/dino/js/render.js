'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Дино — отрисовка на canvas. Рисуем в единицах мира (через матрицу масштаба), поэтому
 * картинка одинакова на любом экране. Силуэты динозавра, кактусов и птиц строятся из тех же
 * прямоугольников, что и хитбоксы в движке (DinoEngine.SHAPE / HIT).
 * Положения между тиками интерполируются — на 120 Гц движение плавное, а физика та же.
 * Всё дорогое (градиенты, свечение, горы, город, земля, кактусы, тело динозавра) рисуется один раз
 * в картинку (bake) и потом только копируется; каждый кадр рисуются ноги, глаз, крылья, частицы.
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
  const STARS = (() => { const r = prng(7), a = []; for (let i = 0; i < 60; i++) a.push({ x: r() * 600, y: -150 + r() * 230, s: 0.5 + r() * 1.1, p: r() * 6.28 }); return a; })();
  // облака: дальние мельче, бледнее и плывут медленнее ближних
  const CLOUDS = (() => { const r = prng(11), a = []; for (let i = 0; i < 8; i++) { const z = i % 2; a.push({ x: i * 95 + r() * 60, y: (z ? 12 : -46) + r() * 44, k: z ? 0.85 + r() * 0.35 : 0.5 + r() * 0.25, v: i % 3, par: z ? 0.2 : 0.11, a: z ? 1 : 0.7 }); } return a; })();
  function blocks(seed, wMin, wMax, hMin, hMax) {   // кварталы города
    const r = prng(seed), a = [];
    for (let x = 0; x < 600;) { const w = wMin + r() * (wMax - wMin); a.push({ x, w: Math.min(w, 600 - x), h: hMin + r() * (hMax - hMin), win: Math.floor(r() * 1e6) }); x += w + 2 + r() * 6; }
    return a;
  }

  /* ── Кэш картинок: рисуем один раз с нужной чёткостью, дальше только копируем ── */
  const cache = new Map();
  let blurK = 1;                                     // пикселей картинки в единице мира (для свечения)
  const blur = u => u * blurK;                       // shadowBlur не масштабируется матрицей
  function bake(key, res, x, y, w, h, fn) {
    const id = key + '@' + res.toFixed(2);
    let im = cache.get(id);
    if (im) { cache.delete(id); cache.set(id, im); return im; }      // недавно нужные — в конец очереди
    const cnv = document.createElement('canvas');
    cnv.width = Math.max(1, Math.ceil(w * res)); cnv.height = Math.max(1, Math.ceil(h * res));
    const c = cnv.getContext('2d'), was = blurK;
    c.setTransform(res, 0, 0, res, -x * res, -y * res);
    blurK = res; fn(c); blurK = was;
    im = { cnv, x, y, w: cnv.width / res, h: cnv.height / res };
    cache.set(id, im);
    if (cache.size > 140) cache.delete(cache.keys().next().value);
    return im;
  }
  const put = (c, im, x, y) => c.drawImage(im.cnv, x + im.x, y + im.y, im.w, im.h);

  /* ── Размер холста: мир шириной 600 вписывается по ширине (или по высоте, если мало места).
   * visW — «крупный план»: сколько мира помещается по ширине при самом близком положении камеры (телефон стоя).
   * Камера сама отъезжает до полных 600 с ростом скорости (см. camera) — на высокой скорости видно столько же, сколько раньше. ── */
  let resH = 0, RES = 2;                        // чёткость картинок поля: при самом близком положении камеры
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
  let band = BAND, orig = false, safeR = 0, safeT = 0;                // band — видимая толща под землёй (на телефоне больше: место для пальцев)
  function resize(canvas, w, h, ratio, visW, under) {
    band = Math.max(BAND, under || BAND);
    cv = canvas; ctx = cv.getContext('2d');
    dpr = Math.max(1, Math.min(ratio || 1, 2));
    camMin = Math.max(300, Math.min(E.W, visW || E.W));
    camW = Math.max(camMin, Math.min(E.W, camW));
    cssW = w; cssH = h; sc = w / camW;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const res = dpr * w / camMin;
    if (Math.abs(res - RES) > 0.001 || cv.height !== resH) { resH = cv.height; RES = res; cache.clear(); }
    top = E.GROUND + band - h / sc;
  }
  /* Камера крупного плана: видимая ширина мира зависит от скорости, меняется плавно */
  function camera(g, t, snap) {
    if (camMin >= E.W) { camW = E.W; return; }
    const want = Math.max(camMin, Math.min(E.W, E.DINO_X + E.RUN_W + CAM_LEAD_TICKS * (g.speed || 0)));
    const dt = Math.max(0, Math.min(100, t - camT)); camT = t;
    camW = snap ? want : camW + (want - camW) * (1 - Math.exp(-dt / 260));
    if (Math.abs(want - camW) < 0.4) camW = want;
    sc = cssW / camW; top = E.GROUND + band - cssH / sc;
  }
  const worldToCss = (x, y) => [x * sc, (y - top) * sc];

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

  function rr(c, r, sq) { c.roundRect(r[0], r[1], r[2], r[3], sq ? 0 : r[4] || 0); }

  /* Силуэт тела одним плавным контуром. Он всегда накрывает хитбоксы движка (HIT.run / HIT.duck):
   * части формы те же, но углы между ними скруглены, а хвост сходит на конус. */
  function bodyPath(c, duck, retro) {
    c.beginPath();
    if (retro) {                                       // «Ретро» — честные прямоугольники, как в старых играх
      const S = duck ? E.SHAPE.duck : E.SHAPE.run;
      for (const p of duck ? [S.tail, S.body, S.head] : [S.tail, S.body, S.neck, S.head, S.arm]) rr(c, p, true);
      return;
    }
    const q = (a, b, x, y) => c.quadraticCurveTo(a, b, x, y);
    if (duck) {
      c.moveTo(43, 0); c.lineTo(55.8, 0); q(59.5, 0, 59.5, 3.4); c.lineTo(59.5, 9.6); q(59.5, 13, 55, 13); c.lineTo(48, 13.4);
      q(44, 19.6, 37, 19.6); c.lineTo(15, 19.6); q(8, 19, 4, 12.6); q(-2, 10, -7, 3); q(1, 5.5, 9, 5); q(16, 2.4, 26, 2.4);
      c.lineTo(36, 2.4); q(39.5, 0, 43, 0);
    } else {
      c.moveTo(26.4, 0); c.lineTo(40.8, 0); q(44.5, 0, 44.5, 3.6); c.lineTo(44.5, 11.6); q(44.5, 15, 41, 15); c.lineTo(36, 15.2);
      q(34.2, 15.6, 34.2, 18); c.lineTo(34.4, 22.6); c.lineTo(39, 22.8); q(41, 24.4, 39, 26); c.lineTo(35.6, 26.2);
      q(35.6, 36.6, 27, 36.8); c.lineTo(14, 36.8); q(8, 36, 5, 29); q(-2, 24, -7, 13.5); q(1, 17.4, 9, 17.4);
      q(15, 17.6, 18.6, 16); q(22.6, 14, 22.8, 9); c.lineTo(22.8, 3.6); q(22.8, 0, 26.4, 0);
    }
    c.closePath();
  }

  /* Тело с шеей, головой и постоянными украшениями скина → картинка */
  function bodySprite(res, sk, duck, dead, col, glowK) {
    const own = sk.body ? '' : col.map(v => v | 0).join();
    return bake(`dino:${sk.id}:${duck}:${dead}:${own}:${glowK.toFixed(1)}`, res, -18, -18, 90, 68, c => {
      const retro = sk.id === 'retro', body = sk.body || css(col), h = duck ? 20 : 37;
      const rgb = sk.body ? T.hex(sk.body) : col;
      bodyPath(c, duck, retro);
      // свечение и заливка: сверху светлее, к животу темнее
      const g = c.createLinearGradient(0, 0, 0, h);
      if (sk.id === 'galaxy') { g.addColorStop(0, '#4a35ad'); g.addColorStop(1, '#1b2a7a'); }
      else if (sk.id === 'magma') { g.addColorStop(0, '#6a211c'); g.addColorStop(1, '#2a0c0c'); }
      else { g.addColorStop(0, css(mix(rgb, [255, 255, 255], 0.34))); g.addColorStop(0.55, body); g.addColorStop(1, css(mix(rgb, [5, 8, 40], 0.24))); }
      c.fillStyle = retro ? body : g;
      if (!retro || dead) { c.shadowColor = dead ? '#ff5d7d' : (sk.glow || css(col)); c.shadowBlur = blur(dead ? 9 : 5 * glowK); }
      c.fill(); c.shadowBlur = 0;
      if (!retro) {
        c.save(); bodyPath(c, duck, false); c.clip();
        // светлый живот и тень под челюстью
        if (sk.id !== 'bones') {
          c.fillStyle = 'rgba(255,255,255,0.2)';
          c.beginPath(); if (duck) c.ellipse(27, 18.5, 14, 4.6, 0, 0, 6.2832); else c.ellipse(29, 29, 7.6, 9.5, 0.12, 0, 6.2832); c.fill();
          c.fillStyle = 'rgba(5,8,40,0.2)';
          c.beginPath(); if (duck) c.ellipse(45, 15.5, 6, 3, -0.4, 0, 6.2832); else c.ellipse(31, 17.4, 6, 2.4, 0, 0, 6.2832); c.fill();
        }
        // пятнышки на спине
        if (sk.id === 'neon' || sk.id === 'dragon' || sk.id === 'king') {
          c.fillStyle = 'rgba(5,8,40,0.17)';
          for (const [x, y, r] of duck ? [[13, 7, 1.7], [20, 5.6, 2.1], [28, 5.4, 1.8], [35, 6, 1.4]] : [[11, 21, 1.8], [17, 20.4, 2.2], [22.6, 18, 1.7], [15, 26, 1.3], [25, 12, 1.3]]) { c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill(); }
        }
        // блик по верхнему краю: контур, сдвинутый вниз, вычитается сам из себя обрезкой
        c.translate(0, 0.75); bodyPath(c, duck, false);
        c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 1.1; c.stroke();
        c.restore();
      }
      if (dead || sk.rim) {                             // авария: белый контур и красное свечение
        bodyPath(c, duck, retro);
        c.strokeStyle = dead ? '#ffffff' : sk.rim; c.lineWidth = dead ? 1.1 : 0.9; c.globalAlpha = dead ? 1 : 0.75; c.stroke(); c.globalAlpha = 1;
      }
      decorStatic(c, sk, duck);
      // рот и ноздря
      c.fillStyle = sk.id === 'bones' ? '#eef2ff' : 'rgba(5,8,25,0.55)';
      if (duck) c.fillRect(51.5, 9.4, 8, 1); else c.fillRect(35.5, 10.4, 9, 1);
      if (sk.id === 'bones') { for (let i = 0; i < 3; i++) c.fillRect((duck ? 53 : 37) + i * 2, duck ? 10.5 : 11.5, 1, 1.2); }
      else if (!retro) c.fillRect(duck ? 57 : 41.8, duck ? 3.4 : 3.6, 1.1, 1.1);
    });
  }

  /* Нога: бедро неподвижно (в нём хитбокс), голень и ступня ходят плавно. lift — подъём, sw — вынос вперёд */
  function drawLeg(c, r, lift, sw, retro) {
    const hx = r[0] + 3, hy = r[1], by = r[1] + r[3] - lift;
    if (retro) { c.fillRect(r[0], hy, r[2], r[3] - lift); c.fillRect(r[0], by - 2, r[2] + 2.5, 2); return; }
    const fx = hx + sw, kn = hy + r[3] * 0.55;
    c.beginPath(); c.moveTo(hx, hy + 0.5); c.lineTo(hx + sw * 0.12, kn); c.lineTo(fx, by - 2.6); c.stroke();
    c.beginPath(); c.roundRect(fx - 3, by - 3, 8.6, 3, 1.3); c.fill();
  }

  /* Динозавр в координатах спрайта (0,0 — левый верх). pose: run | duck | jump | stand.
   * ph — фаза бега (радианы), t — время, мс (анимация скина), col — цвет тела для «Неона», res — чёткость картинки */
  function drawDino(c, skinId, pose, ph, t, col, glowK, dead, res) {
    const sk = skinById(skinId), duck = pose === 'duck', retro = sk.id === 'retro';
    const S = duck ? E.SHAPE.duck : E.SHAPE.run;
    const dark = sk.dark || css(mix(col, [5, 8, 30], 0.45)), dark2 = css(mix(T.hex(sk.dark || '#000000'), sk.dark ? [5, 8, 30] : col, sk.dark ? 0.3 : 0.38));
    const moving = pose === 'run' || pose === 'duck';
    // ноги (сзади тела): в опоре ступня уезжает назад, в переносе — поднимается и выносится вперёд
    const pair = moving ? [ph, ph + Math.PI].map(a => [Math.max(0, Math.sin(a)) * (duck ? 2.2 : 4.6), -Math.cos(a) * (duck ? 3.4 : 4.4)])
      : pose === 'jump' ? [[3.4, -2.6], [1.2, 2.2]] : [[0, 0], [0, 0]];
    if (retro && moving) { pair[0][0] = Math.sin(ph) > 0 ? S.legUp : 0; pair[1][0] = Math.sin(ph) > 0 ? 0 : S.legUp; }
    c.lineWidth = 6; c.lineCap = 'butt'; c.lineJoin = 'round';
    if (sk.rim) {                                       // у тёмных скинов ноги тоже со светлым контуром
      c.fillStyle = c.strokeStyle = css(mix(T.hex(sk.rim), [5, 8, 30], 0.35)); c.lineWidth = 7.6;
      for (const i of [1, 0]) drawLeg(c, i ? S.legB : S.legA, pair[i][0], pair[i][1], retro);
      c.lineWidth = 6;
    }
    c.fillStyle = c.strokeStyle = dark2; drawLeg(c, S.legB, pair[1][0], pair[1][1], retro);
    c.fillStyle = c.strokeStyle = dark; drawLeg(c, S.legA, pair[0][0], pair[0][1], retro);
    c.save();
    if (moving && !retro) c.translate(0, -0.9 * Math.abs(Math.sin(ph)));     // тело чуть пружинит в такт шагам
    // плащ короля — за телом
    if (sk.id === 'king') {
      const w = Math.sin(t / 140) * 2;
      c.fillStyle = '#ff5d7d';
      c.beginPath();
      if (duck) { c.moveTo(20, 4); c.quadraticCurveTo(4, 0, -4 - w, 6 + w); c.quadraticCurveTo(2, 10, 0, 16 - w); c.lineTo(20, 12); }
      else { c.moveTo(25, 13); c.quadraticCurveTo(8, 12, -1 - w, 24 + w); c.quadraticCurveTo(4, 28, 2 - w, 35); c.lineTo(16, 30); }
      c.closePath(); c.fill();
    }
    put(c, bodySprite(res, sk, duck, dead, col, glowK), 0, 0);
    decorLive(c, sk, duck, t, dead);

    // глаз
    const ex = duck ? 51 : 35, ey = duck ? 4.5 : 5;
    if (dead) {
      c.strokeStyle = '#ff2d55'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(ex - 2.2, ey - 2.2); c.lineTo(ex + 2.2, ey + 2.2); c.moveTo(ex + 2.2, ey - 2.2); c.lineTo(ex - 2.2, ey + 2.2); c.stroke();
    } else if (sk.id !== 'robo' && sk.id !== 'ninja') {
      const blink = (t % 3200) < 130;
      if (retro) { c.fillStyle = '#1b2030'; c.fillRect(ex - 1.5, ey - (blink ? 0.5 : 1.5), 3, blink ? 1 : 3); }
      else if (blink) { c.fillStyle = '#0b0f24'; c.fillRect(ex - 2.4, ey - 0.4, 4.8, 1); }
      else {
        const bones = sk.id === 'bones', py = pose === 'jump' ? 0.7 : 0;         // в прыжке смотрит вниз — куда приземлится
        c.fillStyle = bones ? '#0b0f24' : '#ffffff';
        c.beginPath(); c.arc(ex, ey, 2.8, 0, 6.2832); c.fill();
        if (bones) { c.fillStyle = 'rgba(255,93,125,0.35)'; c.beginPath(); c.arc(ex + 0.9, ey + py, 2.4, 0, 6.2832); c.fill(); }
        c.fillStyle = bones ? '#ff5d7d' : '#0b0f24';
        c.beginPath(); c.arc(ex + 0.9, ey + py, 1.45, 0, 6.2832); c.fill();
        if (!bones) { c.fillStyle = '#ffffff'; c.fillRect(ex + 1, ey + py - 1, 0.8, 0.8); }
      }
    }
    c.restore();
  }
  // украшения скина, которые не двигаются, — рисуются в картинку тела
  function decorStatic(c, sk, duck) {
    const id = sk.id;
    if (id === 'robo') {
      c.fillStyle = '#56688c';
      for (const [x, y] of duck ? [[16, 8], [24, 8], [32, 8]] : [[14, 23], [22, 23], [14, 31]]) { c.beginPath(); c.arc(x, y, 1, 0, 6.28); c.fill(); }
      c.strokeStyle = 'rgba(40,55,90,0.6)'; c.lineWidth = 0.7; c.beginPath();
      if (duck) { c.moveTo(38, 3); c.lineTo(38, 19); } else { c.moveTo(10, 28.5); c.lineTo(35, 28.5); } c.stroke();
      const ax = duck ? 47 : 30;                        // антенна
      c.strokeStyle = '#8fa6c8'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(ax, 0); c.lineTo(ax - 2, -5); c.stroke();
      c.fillStyle = '#00e5ff'; c.shadowColor = '#00e5ff'; c.shadowBlur = blur(4);          // визор вместо глаза
      c.fillRect(duck ? 46 : 30, duck ? 3 : 3.5, duck ? 11 : 12, 3); c.shadowBlur = 0;
    } else if (id === 'bones') {
      c.strokeStyle = '#dfe6ff'; c.lineWidth = 1; c.globalAlpha = 0.85;
      c.beginPath();
      if (duck) { for (let i = 0; i < 4; i++) { const x = 16 + i * 6; c.moveTo(x, 6); c.quadraticCurveTo(x + 2, 11, x, 16); } c.moveTo(10, 5.5); c.lineTo(42, 5.5); }
      else { for (let i = 0; i < 3; i++) { const y = 23 + i * 4; c.moveTo(13, y); c.quadraticCurveTo(22, y + 2, 31, y); } c.moveTo(27, 12); c.lineTo(27, 21); c.moveTo(4, 21); c.lineTo(12, 21); }
      c.stroke(); c.globalAlpha = 1;
    } else if (id === 'dragon') {
      c.fillStyle = '#ff4dd2';
      c.beginPath();
      const sp = duck ? [[12, 4.4], [19, 3], [26, 2.4], [33, 2.4], [40, 1]] : [[8, 17.4], [13, 17.4], [18.5, 16], [22.6, 11], [23.4, 4]];
      for (const [x, y] of sp) { c.moveTo(x - 2.6, y + 0.8); c.lineTo(x - 0.8, y - 4.2); c.lineTo(x + 2.6, y + 0.8); }
      c.fill();
    } else if (id === 'ninja') {
      const y = duck ? 2 : 2.5;                         // повязка и прищур
      c.fillStyle = '#ff5d7d'; c.shadowColor = '#ff5d7d'; c.shadowBlur = blur(3);
      c.fillRect(duck ? 40 : 22.8, y, duck ? 19.5 : 21.7, 2.6); c.shadowBlur = 0;
      c.fillStyle = '#eef2ff'; c.fillRect((duck ? 51 : 35) - 3, (duck ? 4.5 : 5) + 0.5, 6, 1.8);
    } else if (id === 'king') {
      const x = duck ? 43 : 26, y = 0;                  // корона
      c.fillStyle = '#ffe680'; c.shadowColor = '#ffd60a'; c.shadowBlur = blur(4);
      c.beginPath(); c.moveTo(x, y + 0.8); c.lineTo(x, y - 4.5); c.lineTo(x + 3, y - 1.8); c.lineTo(x + 5.5, y - 6.2); c.lineTo(x + 8, y - 1.8); c.lineTo(x + 11, y - 4.5); c.lineTo(x + 11, y + 0.8); c.closePath(); c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = 'rgba(120,80,0,0.55)'; c.lineWidth = 0.6; c.stroke();
      c.fillStyle = '#ff4dd2'; c.fillRect(x + 4.7, y - 2.2, 1.7, 1.7);
    } else if (id === 'retro') {
      c.fillStyle = '#c3cae0';                          // «пиксели» по спине
      for (const [x, y] of duck ? [[12, 6], [20, 6], [28, 6]] : [[12, 22], [18, 26], [24, 22]]) c.fillRect(x, y, 2, 2);
    }
  }
  // живые украшения — каждый кадр, без дорогого размытия
  function decorLive(c, sk, duck, t, dead) {
    const id = sk.id;
    if (id === 'robo') {
      const ax = duck ? 47 : 30, on = Math.floor(t / 400) % 2, col = on ? '255,93,125' : '81,245,139';
      c.fillStyle = `rgba(${col},0.35)`; c.beginPath(); c.arc(ax - 2, -5.5, 2.5, 0, 6.28); c.fill();
      c.fillStyle = `rgb(${col})`; c.beginPath(); c.arc(ax - 2, -5.5, 1.3, 0, 6.28); c.fill();
    } else if (id === 'dragon') {
      const fl = Math.sin(t / 120) * 3;                 // крыло
      c.fillStyle = 'rgba(104,48,168,0.95)'; c.strokeStyle = 'rgba(255,190,255,0.5)'; c.lineWidth = 0.7;
      c.beginPath();
      if (duck) { c.moveTo(18, 8); c.quadraticCurveTo(20, 0 - fl, 10, -4 - fl); c.quadraticCurveTo(28, -3 - fl, 33, 9); }
      else { c.moveTo(14, 25); c.quadraticCurveTo(14, 14 - fl, 4, 9 - fl); c.quadraticCurveTo(22, 9 - fl, 28, 25); }
      c.closePath(); c.fill(); c.stroke();
    } else if (id === 'ninja') {
      const y = duck ? 2 : 2.5, x0 = duck ? 40 : 23, wv = Math.sin(t / 90) * 2.5;      // концы повязки
      c.fillStyle = '#ff5d7d';
      c.beginPath(); c.moveTo(x0 + 1, y); c.quadraticCurveTo(x0 - 5, y - 1 - wv, x0 - 12, y - 2 + wv); c.lineTo(x0 - 11, y + 1.5 + wv); c.quadraticCurveTo(x0 - 5, y + 2 - wv, x0 + 1, y + 2.4);
      c.moveTo(x0 + 1, y + 1.2); c.quadraticCurveTo(x0 - 4, y + 2 + wv, x0 - 9, y + 5 - wv); c.lineTo(x0 - 8, y + 7 - wv); c.quadraticCurveTo(x0 - 3, y + 4 + wv, x0 + 1, y + 2.6);
      c.fill();
    } else if (id === 'magma') {
      const crack = () => {
        c.beginPath();
        if (duck) { c.moveTo(12, 8); c.lineTo(18, 12); c.lineTo(24, 7); c.lineTo(31, 13); c.lineTo(38, 8); c.moveTo(44, 4); c.lineTo(48, 9); }
        else { c.moveTo(12, 22); c.lineTo(17, 27); c.lineTo(22, 22); c.lineTo(28, 30); c.moveTo(26, 4); c.lineTo(30, 9); c.lineTo(34, 6); c.moveTo(4, 20); c.lineTo(9, 22); }
        c.stroke();
      };
      const k = 0.7 + 0.3 * Math.sin(t / 260);
      c.strokeStyle = `rgba(255,110,40,${(0.35 * k).toFixed(2)})`; c.lineWidth = 3; crack();
      c.strokeStyle = `rgba(255,190,90,${k.toFixed(2)})`; c.lineWidth = 1; crack();
      if (!dead) for (let i = 0; i < 3; i++) {          // искры над спиной
        const ph = ((t / 900) + i / 3) % 1;
        c.fillStyle = `rgba(255,159,67,${(1 - ph).toFixed(2)})`;
        c.fillRect((duck ? 18 : 12) + i * 7 - ph * 5, (duck ? 2 : 16) - ph * 12, 1.4, 1.4);
      }
    } else if (id === 'galaxy') {
      const r = prng(3);
      for (let i = 0; i < 12; i++) {
        const x = duck ? 6 + r() * 48 : 10 + r() * 24, y = duck ? 3 + r() * 14 : 19 + r() * 15;
        const a = 0.45 + 0.55 * Math.sin(t / 300 + i * 1.7);
        c.fillStyle = `rgba(238,242,255,${Math.max(0, a).toFixed(2)})`;
        c.fillRect(x, y, 1, 1);
      }
    }
  }

  /* ── Препятствия: кактус — готовая картинка одной «штуки», у птицы живое только крыло ── */
  const HIT_COL = [255, 93, 125];
  function cactusSprite(type, mir, col, glow) {
    const uw = E.TYPES[type].w, h = E.TYPES[type].h, shape = E.SHAPE[type];
    return bake(`${type}:${mir}:${col.map(v => v | 0).join()}:${glow.toFixed(1)}`, RES, -9, -9, uw + 18, h + 14, c => {
      if (mir) { c.translate(uw, 0); c.scale(-1, 1); }
      const all = () => { c.beginPath(); for (const r of shape) rr(c, r); };
      // мягкая тень у корня
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(uw / 2, h + 1, uw * 0.55, 1.8, 0, 0, 6.2832); c.fill();
      // свечение и тёмный контур — под заливкой, чтобы между частями не было швов
      c.fillStyle = css(col); c.shadowColor = css(col); c.shadowBlur = blur(5 * glow); all(); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = css(mix(col, [4, 6, 22], 0.72)); c.lineWidth = 1.5; all(); c.stroke();
      // объём: каждый побег светлее слева и темнее справа (при отражении свет остаётся слева)
      const lt = css(mix(col, [255, 255, 255], 0.38)), dk = css(mix(col, [10, 8, 40], 0.2)), order = [1, 2, 3, 4, 0];
      for (const i of order) {
        const r = shape[i], vert = r[3] > r[2];
        const g = vert ? c.createLinearGradient(mir ? r[0] + r[2] : r[0], 0, mir ? r[0] : r[0] + r[2], 0) : c.createLinearGradient(0, r[1], 0, r[1] + r[3]);
        g.addColorStop(0, lt); g.addColorStop(0.42, css(col)); g.addColorStop(1, dk);
        c.fillStyle = g; c.beginPath(); rr(c, r); c.fill();
      }
      const tr = shape[0], big = type === 'cl';
      c.strokeStyle = css(mix(col, [4, 6, 22], 0.5), 0.55); c.lineWidth = 0.6; c.beginPath();       // рёбра ствола
      for (const k of big ? [0.36, 0.66] : [0.5]) { const x = tr[0] + tr[2] * k; c.moveTo(x, tr[1] + 3); c.lineTo(x, tr[3] - 1); }
      c.stroke();
      c.strokeStyle = css(mix(col, [255, 255, 255], 0.75), 0.85); c.lineWidth = 0.55; c.beginPath();  // колючки
      for (let y = 4, i = 0; y < tr[3] - 4; y += big ? 5 : 4.4, i++) { const L = i % 2, x = L ? tr[0] : tr[0] + tr[2]; c.moveTo(x, y); c.lineTo(x + (L ? -1.7 : 1.7), y - 1); }
      for (const i of [1, 3]) { const r = shape[i]; c.moveTo(r[0] + r[2] / 2, r[1]); c.lineTo(r[0] + r[2] / 2, r[1] - 1.6); }
      c.stroke();
      if (mir) {                                         // у половины кактусов — цветок
        const x = tr[0] + tr[2] / 2;
        c.fillStyle = '#fff2fb'; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 1.2566; c.beginPath(); c.arc(x + Math.cos(a) * 1.7, -0.6 + Math.sin(a) * 1.5, 1.25, 0, 6.2832); c.fill(); }
        c.fillStyle = '#ffd60a'; c.beginPath(); c.arc(x, -0.6, 1, 0, 6.2832); c.fill();
      }
    });
  }
  function birdSprite(col, glow) {
    return bake(`bird:${col.map(v => v | 0).join()}:${glow.toFixed(1)}`, RES, -14, -4, 72, 38, c => {
      const path = () => {
        const q = (a, b, x, y) => c.quadraticCurveTo(a, b, x, y);
        c.beginPath(); c.moveTo(-5, 16.8); q(2, 14.2, 6, 11.6); q(10, 9.4, 14, 10); q(20, 7.4, 25, 4.6); q(22.4, 9.4, 18, 12.6);
        q(20, 14.6, 25, 14.6); c.lineTo(34, 14.8); q(40, 16.4, 48, 17); q(49, 18.6, 47, 20.6); q(40, 21, 36, 23.4); q(28, 25.6, 17, 24);
        q(13, 22.6, 11, 21); q(6, 21, 3, 18.8); q(-1, 18.4, -5, 16.8); c.closePath();
      };
      const g = c.createLinearGradient(0, 8, 0, 25);
      g.addColorStop(0, css(mix(col, [255, 255, 255], 0.35))); g.addColorStop(0.5, css(col)); g.addColorStop(1, css(mix(col, [10, 8, 40], 0.22)));
      path(); c.fillStyle = g; c.shadowColor = css(col); c.shadowBlur = blur(5 * glow); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = css(mix(col, [4, 6, 22], 0.72)); c.lineWidth = 1; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(26, 17.4, 9, 1.2, 0.05, 0, 6.2832); c.fill();
      c.strokeStyle = css(mix(col, [4, 6, 22], 0.6)); c.lineWidth = 0.7; c.beginPath(); c.moveTo(-3, 17.1); c.lineTo(6, 17.4); c.stroke();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(10, 13.8, 1.9, 0, 6.2832); c.fill();
      c.fillStyle = '#0b0f24'; c.beginPath(); c.arc(9.5, 13.9, 1, 0, 6.2832); c.fill();
      c.lineWidth = 0.9; c.beginPath(); c.moveTo(7.6, 11.6); c.lineTo(12, 12.6); c.stroke();
    });
  }
  function wing(c, x, y, w, dx) {                       // w: −1 — вверх, +1 — вниз
    const ty = 19.5 + w * 21.5, my = 19 + w * 12;
    c.beginPath(); c.moveTo(x + 14, y + 19); c.quadraticCurveTo(x + 19.6, y + my, x + 26.5 + dx, y + ty);
    c.quadraticCurveTo(x + 33, y + my, x + 37, y + 19); c.closePath();
  }
  function drawObstacle(c, o, x, P, a, glow) {
    const y = o.y, col = o.hit ? HIT_COL : o.type === 'pt' ? P.bird : P.cactus;
    if (o.hit) c.globalAlpha = 0.55;
    if (o.type === 'pt') {
      // движок знает два кадра крыла; показываем плавный мах — середина хода приходится на смену кадра,
      // так что там, где хитбокс крыла, крыло и нарисовано
      const u = o.ft + a, k = u < 3 ? 0.5 + u / 6 : u > 7 ? 0.5 + (10 - u) / 6 : 1;
      const dir = o.frame ? 1 : -1, w = dir * Math.sin((Math.max(0, k) * 2 - 1) * Math.PI / 2);
      c.fillStyle = css(mix(col, [4, 6, 22], 0.45)); wing(c, x + 3, y, w * 0.82, 2); c.fill();              // дальнее крыло
      put(c, birdSprite(col, glow), x, y);
      wing(c, x, y, w, 0);
      c.fillStyle = css(mix(col, [255, 255, 255], w < 0 ? 0.14 : 0.04)); c.fill();
      c.strokeStyle = css(mix(col, [4, 6, 22], 0.72)); c.lineWidth = 1; c.stroke();
      c.strokeStyle = css(mix(col, [4, 6, 22], 0.4), 0.6); c.lineWidth = 0.6; c.beginPath();                // перепонки
      for (const bx of [21, 27, 32]) { c.moveTo(x + bx, y + 19 + w); c.lineTo(x + 26.5, y + 19.5 + w * 17); } c.stroke();
    } else {
      const uw = E.TYPES[o.type].w;
      for (let i = 0; i < o.size; i++) put(c, cactusSprite(o.type, (o.mirror >> i) & 1, col, glow), x + i * uw, y);
    }
    c.globalAlpha = 1;
  }

  /* ── Фон: небо, звёзды, луна, силуэты, облака, земля ──
   * Для каждой темы и эпохи — по две готовые картинки, день и ночь; сумерки и смена темы — это
   * плавное наложение одной картинки на другую, ничего не пересчитывается посреди забега. */
  const TILE = 602;                                   // плитка 600 + 2 ед. внахлёст, чтобы не было шва
  // небо — картинка размером с поле, копируется точка в точку; от камеры и тряски не зависит
  const skyImg = (ti, era, n) => bake(`sky:${ti}:${era}:${n}:${cv.width}`, 1, 0, 0, cv.width, cv.height, c => {
    const s = T.sky(ti, era, n), g = c.createLinearGradient(0, 0, 0, cv.height - band * RES);
    g.addColorStop(0, css(s[0])); g.addColorStop(0.55, css(s[1])); g.addColorStop(0.86, css(s[2]));
    g.addColorStop(1, css(mix(s[2], T.RGB[ti].ground, 0.1)));             // дымка у горизонта
    c.fillStyle = g; c.fillRect(0, 0, cv.width, cv.height);
  });
  const groundTile = (ti, era, n) => bake(`ground:${ti}:${era}:${n}`, RES, 0, -10, TILE, 10 + BAND, c => {
    const col = T.RGB[ti].ground, r = prng(5 + ti), wrap = (x, f) => { f(x); if (x < 20) f(x + 600); if (x > 580) f(x - 600); };
    const g = c.createLinearGradient(0, 0, 0, BAND);
    g.addColorStop(0, css(mix([6, 7, 24], col, 0.24))); g.addColorStop(0.35, css(mix([5, 6, 20], col, 0.1))); g.addColorStop(1, css([4, 5, 16]));
    c.fillStyle = g; c.fillRect(0, 0, TILE, BAND);
    // слои грунта: волнистые пласты
    for (let k = 0; k < 2; k++) {
      c.beginPath(); c.moveTo(0, BAND);
      for (let x = 0; x <= TILE; x += 6) c.lineTo(x, 9 + k * 8 + Math.sin(x / 600 * 6.2832 * (5 + k * 3) + k) * 1.4 + Math.sin(x / 600 * 6.2832 * 13) * 0.6);
      c.lineTo(TILE, BAND); c.closePath(); c.fillStyle = 'rgba(2,3,12,0.34)'; c.fill();
    }
    for (let i = 0; i < 46; i++) {                    // камни с бликом сверху
      const x0 = r() * 600, y = 4 + r() * 20, w = 1.6 + r() * 5, h = 0.9 + r() * 1.6;
      wrap(x0, x => { c.fillStyle = css(col, 0.16 + 0.16 * (1 - y / 24)); c.beginPath(); c.ellipse(x, y, w / 2, h / 2, 0, 0, 6.2832); c.fill();
        c.fillStyle = css(mix(col, [255, 255, 255], 0.4), 0.3); c.fillRect(x - w * 0.3, y - h * 0.4, w * 0.5, 0.4); });
    }
    c.fillStyle = css(col, 0.13);
    for (let x = 0; x < TILE; x += 25) { c.fillRect(x, 7, 12, 0.8); c.fillRect(x + 8, 14.5, 7, 0.8); }
    // светящаяся кромка, над ней — редкая трава и бугорки
    c.fillStyle = css(col); c.shadowColor = css(col); c.shadowBlur = blur(5 * (1 + era * 0.3 + n * 0.35));
    c.fillRect(-20, -0.6, TILE + 40, 1.6); c.shadowBlur = 0;
    c.fillStyle = css(mix(col, [255, 255, 255], 0.55)); c.fillRect(-20, -0.6, TILE + 40, 0.5);
    c.strokeStyle = css(col, 0.75); c.lineWidth = 0.7;
    for (let i = 0; i < 16; i++) { const x0 = r() * 600, h = 1.6 + r() * 2.2; wrap(x0, x => { c.beginPath(); for (const d of [-1.6, 0, 1.6]) { c.moveTo(x + d * 0.4, -0.4); c.lineTo(x + d, -h * (d ? 0.7 : 1)); } c.stroke(); }); }
  });

  /* Силуэты вдали. Ни один тон не светлее неба у горизонта — препятствия на них читаются так же */
  const TH_H = 96;
  const wave = (x, seed, k) => { const u = x / 600 * 6.2832; return Math.sin(u * k + seed) * 0.5 + Math.sin(u * (k * 2 + 1) + seed * 2.3) * 0.3 + Math.sin(u * (k * 3 + 2) + seed * 4.1) * 0.2; };
  function hills(c, base, amp, seed, k, fill, line, sharp) {
    const y = x => { const w = wave(x, seed, k); return -(base + amp * (sharp ? 1 - Math.abs(w) * 1.7 : w)); };
    c.beginPath(); c.moveTo(0, 2); for (let x = 0; x <= TILE; x += 3) c.lineTo(x, y(x)); c.lineTo(TILE, 2); c.closePath(); c.fillStyle = fill; c.fill();
    c.beginPath(); for (let x = 0; x <= TILE; x += 3) x ? c.lineTo(x, y(x)) : c.moveTo(x, y(x)); c.strokeStyle = line; c.lineWidth = 0.8; c.stroke();
    return y;
  }
  function backTile(layer, ti, era, n) {
    return bake(`back${layer}:${ti}:${era}:${n}`, RES, 0, -TH_H, TILE, TH_H + 1, c => {
      const kind = T.THEMES[ti].back, sky = T.sky(ti, era, n)[2], gr = T.RGB[ti].ground;
      const tone = k => css(mix(sky, [0, 0, 0], k)), line = css(gr, T.BACK_LINE);
      const wrap = (x, w, f) => { f(x); if (x - w < 2) f(x + 600); if (x + w > 598) f(x - 600); };
      if (kind === 'mountains') {
        if (!layer) {
          const r = prng(21), pk = [];
          for (let i = 0; i < 13; i++) pk.push({ x: i * 46 + r() * 26, h: 38 + r() * 46, w: 42 + r() * 30, j: r() * 9 - 4 });
          pk.sort((a, b) => b.h - a.h);
          for (const m of pk) wrap(m.x, m.w, x => {
            const jx = x + m.j;
            c.fillStyle = tone(0.16); c.beginPath(); c.moveTo(x - m.w, 2); c.lineTo(x - m.w * 0.42, -m.h * 0.52); c.lineTo(x - m.w * 0.3, -m.h * 0.6); c.lineTo(jx, -m.h); c.lineTo(jx, 2); c.fill();
            c.fillStyle = tone(0.44); c.beginPath(); c.moveTo(jx - 0.3, -m.h); c.lineTo(x + m.w * 0.34, -m.h * 0.56); c.lineTo(x + m.w * 0.5, -m.h * 0.46); c.lineTo(x + m.w, 2); c.lineTo(jx + m.w * 0.1, 2); c.lineTo(jx - m.w * 0.08, -m.h * 0.4); c.fill();
            c.strokeStyle = line; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x - m.w * 0.42, -m.h * 0.52); c.lineTo(x - m.w * 0.3, -m.h * 0.6); c.lineTo(jx, -m.h); c.lineTo(x + m.w * 0.34, -m.h * 0.56); c.stroke();
            // снежная шапка
            c.fillStyle = css(mix(sky, [255, 255, 255], 0.1)); c.beginPath(); c.moveTo(jx, -m.h); c.lineTo(jx - m.w * 0.13, -m.h * 0.83); c.lineTo(jx - m.w * 0.05, -m.h * 0.86); c.lineTo(jx, -m.h * 0.78); c.lineTo(jx + m.w * 0.05, -m.h * 0.85); c.lineTo(jx + m.w * 0.12, -m.h * 0.81); c.fill();
          });
        } else {
          const y = hills(c, 17, 9, 1.7, 2, tone(0.56), line), r = prng(22);
          c.fillStyle = tone(0.62);                     // ельник на холмах
          for (let i = 0; i < 46; i++) { const x0 = r() * 600, h = 5 + r() * 7; wrap(x0, 5, x => { const yy = y(mod(x0, 600)) + 1.5; c.beginPath(); for (let k = 0; k < 3; k++) { const w = h * (0.2 + k * 0.1), b = yy - h * (0.62 - k * 0.3); c.moveTo(x - w, b); c.lineTo(x, b - h * 0.42); c.lineTo(x + w, b); } c.fill(); }); }
        }
      } else if (kind === 'sun') {
        if (!layer) hills(c, 26, 13, 0.6, 2, tone(0.24), line);
        else {
          const y = hills(c, 11, 6, 2.9, 3, tone(0.5), line), r = prng(31);
          c.strokeStyle = c.fillStyle = tone(0.62);     // пальмы
          for (let i = 0; i < 9; i++) { const x0 = i * 66 + r() * 40, h = 13 + r() * 9, b = r() * 5 - 2.5; wrap(x0, 14, x => { const yy = y(mod(x0, 600)) + 1; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x, yy); c.quadraticCurveTo(x + b * 0.2, yy - h * 0.6, x + b, yy - h); c.stroke();
            c.lineWidth = 1.5; c.beginPath(); for (const [dx, dy] of [[-7, 2], [-5.5, -2.6], [0, -4.6], [5.5, -2.6], [7, 2]]) { c.moveTo(x + b, yy - h); c.quadraticCurveTo(x + b + dx * 0.6, yy - h - 3 + dy * 0.4, x + b + dx, yy - h + dy); } c.stroke(); }); }
        }
      } else if (kind === 'city') {
        const bl = layer ? blocks(42, 14, 30, 12, 42) : blocks(41, 18, 40, 34, 82), win = T.RGB[2].bird;
        for (const b of bl) {
          const r = prng(b.win), y = -b.h, top2 = !layer && r() < 0.45;
          c.fillStyle = tone(layer ? 0.6 : 0.26); c.fillRect(b.x, y, b.w, b.h + 2);
          if (top2) c.fillRect(b.x + b.w * 0.22, y - 6, b.w * 0.56, 7);
          c.fillStyle = tone(layer ? 0.72 : 0.46); c.fillRect(b.x + b.w * 0.74, y, b.w * 0.26, b.h + 2);          // теневая сторона
          c.fillStyle = line; c.fillRect(b.x, y, b.w, 0.8);
          if (top2) { c.fillRect(b.x + b.w * 0.5, y - 13, 0.7, 7); c.fillStyle = css(T.RGB[2].cactus, 0.6); c.fillRect(b.x + b.w * 0.5 - 0.5, y - 14, 1.7, 1.7); }
          for (let wy = y + 5; wy < -4; wy += 6) for (let wx = b.x + 3; wx < b.x + b.w - 3; wx += 5) if (r() < (layer ? 0.16 : 0.34)) { c.fillStyle = css(r() < 0.3 ? T.RGB[2].dino : win, layer ? 0.2 : 0.24 + 0.14 * n); c.fillRect(wx, wy, 1.7, 2); }
        }
      } else {
        if (!layer) hills(c, 40, 24, 0.9, 1, tone(0.2), line, true);
        else { hills(c, 21, 15, 2.2, 2, tone(0.4), line, true); hills(c, 7, 5, 4.4, 3, tone(0.58), line, true); }
      }
    });
  }
  // солнце-«синтвейв» и вулкан — отдельные картинки: стоят на месте или едут своим ходом
  const sunSprite = () => bake('sun', RES, -66, -66, 132, 67, c => {
    let g = c.createRadialGradient(0, 0, 20, 0, 0, 66); g.addColorStop(0, css(T.RGB[1].ground, 0.28)); g.addColorStop(1, css(T.RGB[1].ground, 0));
    c.fillStyle = g; c.fillRect(-66, -66, 132, 67);
    g = c.createLinearGradient(0, -48, 0, 0); g.addColorStop(0, 'rgb(150,92,70)'); g.addColorStop(1, 'rgb(124,38,104)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, 48, Math.PI, 0); c.fill();
    c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 6; i++) c.fillRect(-50, -7 - i * 7, 100, 3.2 - i * 0.42);
  });
  const volcanoSprite = n => bake('volcano' + n, RES, -90, -90, 180, 91, c => {
    const sky = T.sky(3, 0, n)[2], lava = T.RGB[3].ground, tone = k => css(mix(sky, [0, 0, 0], k));
    const g = c.createRadialGradient(0, -60, 0, 0, -60, 30); g.addColorStop(0, css(lava, 0.4)); g.addColorStop(1, css(lava, 0));
    c.fillStyle = g; c.fillRect(-30, -90, 60, 60);
    const body = () => { c.beginPath(); c.moveTo(-78, 1); c.quadraticCurveTo(-30, -16, -13, -60); c.lineTo(13, -60); c.quadraticCurveTo(30, -16, 78, 1); c.closePath(); };
    body(); c.fillStyle = tone(0.24); c.fill();
    c.save(); body(); c.clip(); c.fillStyle = tone(0.46); c.beginPath(); c.moveTo(4, -62); c.lineTo(10, -30); c.lineTo(4, 2); c.lineTo(90, 2); c.lineTo(90, -62); c.fill();
    c.strokeStyle = css(lava, 0.5); c.lineWidth = 1.6; c.beginPath(); c.moveTo(-5, -60); c.quadraticCurveTo(-7, -46, -13, -36); c.moveTo(3, -60); c.quadraticCurveTo(5, -44, 1, -26); c.stroke(); c.restore();
    c.fillStyle = css(lava, 0.7); c.fillRect(-12.5, -61, 25, 1.8);
  });
  const cloudSprite = v => bake('cloud' + v, RES, -34, -16, 68, 26, c => {
    const pf = [[[0, 0, 27, 5.5], [-9, -4, 12, 6.5], [7, -5.5, 11, 7]], [[0, 0, 24, 4.6], [3, -4.5, 13, 6.5], [-13, -1.6, 8, 4]], [[0, 0, 30, 5], [-13, -3.4, 10, 5], [2, -6, 11, 7.4], [15, -2.6, 9, 4.6]]][v];
    const sh = () => { c.beginPath(); for (const [x, y, a, b] of pf) { c.moveTo(x + a, y); c.ellipse(x, y, a, b, 0, 0, 6.2832); } };
    const g = c.createLinearGradient(0, -13, 0, 6); g.addColorStop(0, 'rgba(214,224,255,0.17)'); g.addColorStop(1, 'rgba(214,224,255,0.035)');
    sh(); c.fillStyle = g; c.fill();
  });
  const moonSprite = p => bake('moon' + p, RES, -26, -26, 52, 52, c => {
    const r = 11;
    let g = c.createRadialGradient(0, 0, r * 0.8, 0, 0, 26); g.addColorStop(0, 'rgba(255,246,200,0.22)'); g.addColorStop(1, 'rgba(255,246,200,0)');
    c.fillStyle = g; c.fillRect(-26, -26, 52, 52);
    c.fillStyle = 'rgba(244,241,220,0.10)'; c.beginPath(); c.arc(0, 0, r, 0, 6.2832); c.fill();   // неосвещённая часть — едва видна
    moonPath(c, 0, 0, r, p); g = c.createRadialGradient(-3, -3, 1, 0, 0, r); g.addColorStop(0, '#fffdf0'); g.addColorStop(1, '#dcd6b4');
    c.fillStyle = g; c.shadowColor = '#fff6c8'; c.shadowBlur = blur(6); c.fill(); c.shadowBlur = 0;
    c.save(); moonPath(c, 0, 0, r, p); c.clip(); c.fillStyle = 'rgba(150,142,110,0.3)';                 // кратеры
    for (const [x, y, q] of [[-4, -3, 2.2], [3.4, 2, 2.8], [-2.6, 5, 1.6], [5, -5, 1.5], [-7, 2, 1.2]]) { c.beginPath(); c.arc(x, y, q, 0, 6.2832); c.fill(); }
    c.restore();
  });

  let shaking = false;
  function scroll(c, im, off, y, alpha) {
    if (alpha <= 0.01) return;
    c.globalAlpha = alpha; const x = -mod(off, 600), k = blurK;
    if (!shaking && Math.abs(k - RES) < 0.0004) {                  // масштаб картинки совпал с экраном — копируем точка в точку (вдвое быстрее)
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      const px = Math.round(x * k), py = Math.round((y + im.y - top) * k), W = cv.width, w = im.cnv.width, h = Math.min(im.cnv.height, cv.height - py);
      const n1 = Math.min(w + px, W); if (n1 > 0 && h > 0) c.drawImage(im.cnv, -px, 0, n1, h, 0, py, n1, h);
      const p2 = px + Math.round(600 * k), n2 = Math.min(w, W - p2); if (n2 > 0 && h > 0) c.drawImage(im.cnv, 0, 0, n2, h, p2, py, n2, h);
      c.restore();
    } else {
      c.drawImage(im.cnv, x, y + im.y, im.w, im.h);
      if (x + 600 < E.W + 8) c.drawImage(im.cnv, x + 600, y + im.y, im.w, im.h);
    }
    c.globalAlpha = 1;
  }
  // день и ночь одной темы с общей прозрачностью: ночь накладывается поверх дня
  function dayNight(nightK, alpha, f) { if (nightK < 1) f(0, alpha); if (nightK > 0) f(1, alpha * nightK); }

  function drawSky(c, g, dist, t, reduce) {
    const era = E.era(g), ti = E.theme(g), pi = E.prevTheme(g), k = Math.min(1, g.themeT / E.THEME_FADE), nightK = g.nightK;
    const layers = k < 1 ? [[pi, 1], [ti, k]] : [[ti, 1]], G0 = E.GROUND;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    for (const [th, a] of layers) dayNight(nightK, a, (n, al) => { c.globalAlpha = al; c.drawImage(skyImg(th, era, n).cnv, 0, 0); });
    c.restore();
    // звёзды (ночью ярче)
    const so = reduce ? 0 : dist * 0.01, stars = 0.25 + 0.75 * nightK;
    c.fillStyle = 'rgb(238,242,255)';
    for (const s of STARS) {
      if (s.y < top - 2 || s.y > G0 - 30) continue;
      const a = stars * (reduce ? 0.7 : 0.55 + 0.45 * Math.sin(t / 700 + s.p)) * 0.8;
      if (a < 0.03) continue;
      c.globalAlpha = a; const x = mod(s.x - so, E.W);
      c.fillRect(x, s.y, s.s, s.s);
      for (let y = s.y - 230; y > top; y -= 230) c.fillRect(mod(x + (s.y - y) * 1.7, E.W), y, s.s, s.s);      // стоя небо высокое — звёзды и выше
      if (s.s > 1.35 && nightK > 0.5) { c.globalAlpha = a * 0.4; c.fillRect(x - 1.4, s.y + s.s * 0.35, s.s + 2.8, 0.4); c.fillRect(x + s.s * 0.35, s.y - 1.4, 0.4, s.s + 2.8); }
    }
    c.globalAlpha = 1;
    if (nightK > 0.01) {
      // падающая звезда — раз в несколько секунд
      const sp = (t % 4300) / 620;
      if (sp < 1 && !reduce) {
        const n = Math.floor(t / 4300), x = 150 + (n * 137) % 380 - sp * 90, y = Math.max(top + 8, -30) + (n * 53) % 34 + sp * 32;
        c.strokeStyle = `rgba(238,242,255,${(Math.sin(sp * Math.PI) * 0.8 * nightK).toFixed(2)})`; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 20, y - 7); c.stroke();
      }
      // луна: фаза меняется от ночи к ночи (серп → половина → полная → … как в оригинале)
      const PH = [0.15, 0.25, 0.38, 0.5, 0.62, 0.75, 0.85], p = PH[Math.max(0, g.night - 1) % PH.length];
      c.globalAlpha = nightK; put(c, moonSprite(p), Math.min(470, camW - 70) - Math.max(0, g.nightT) * 0.06, Math.max(top + 20, 24)); c.globalAlpha = 1;
    }
    // силуэты фона: при смене темы прежние гаснут, новые проступают
    for (const [th, a0] of layers) {
      const a = k < 1 && th === pi ? 1 - k : a0, kind = T.THEMES[th].back;
      if (kind === 'sun') { c.globalAlpha = a * (1 - 0.35 * nightK); put(c, sunSprite(), Math.min(400, camW - 80), G0 - 6); c.globalAlpha = 1; }
      dayNight(nightK, a, (n, al) => scroll(c, backTile(0, th, era, n), dist * 0.05, G0, al));
      if (kind === 'dunes') dayNight(nightK, a, (n, al) => { c.globalAlpha = al; put(c, volcanoSprite(n), 690 - mod(dist * 0.03 + 260, E.W + 180), G0); c.globalAlpha = 1; });
    }
    for (const cl of CLOUDS) {
      if (cl.y < top - 20) continue;
      const x = mod(cl.x - dist * cl.par, E.W + 160) - 80, im = cloudSprite(cl.v);
      if (x > camW + 40) continue;
      c.globalAlpha = cl.a; c.drawImage(im.cnv, x + im.x * cl.k, cl.y + im.y * cl.k, im.w * cl.k, im.h * cl.k);
    }
    c.globalAlpha = 1;
    for (const [th, a0] of layers) dayNight(nightK, k < 1 && th === pi ? 1 - k : a0, (n, al) => scroll(c, backTile(1, th, era, n), dist * 0.12, G0, al));
    for (const [th, a] of layers) dayNight(nightK, a, (n, al) => scroll(c, groundTile(th, era, n), dist, G0, al));
    if (band > BAND) { c.fillStyle = css([4, 5, 16]); c.fillRect(-8, G0 + BAND - 0.5, E.W + 16, band - BAND + 8); }
  }
  /* Картинки, которые скоро понадобятся (ночь, следующая тема), готовим заранее по одной — без рывка посреди забега */
  let warmN = 0;
  function warm(g) {
    if (++warmN % 12) return;
    const ti = E.theme(g), era = E.era(g), nx = (ti + 1) & 3, ne = Math.min(3, (g.themeStep + 1) >> 2);
    const want = g.nightT >= 0 ? [[ti, era, 1], [ti, era, 0], [nx, ne, 1], [nx, ne, 0]] : [[ti, era, 1]];
    if (g.nightT < 0 && g.themeT >= E.THEME_FADE)       // фоны ушедших тем больше не нужны — освобождаем память
      for (const id of cache.keys()) if (/^(sky|back\d|ground):/.test(id) && !id.includes(`:${ti}:${era}:`)) cache.delete(id);
    for (const [th, e, n] of want) for (const [nm, f] of [['sky', skyImg], ['back0', () => backTile(0, th, e, n)], ['back1', () => backTile(1, th, e, n)], ['ground', groundTile]]) {
      const id = `${nm}:${th}:${e}:${n}` + (nm === 'sky' ? `:${cv.width}@1.00` : '@' + RES.toFixed(2));
      if (!cache.has(id)) { f(th, e, n); return; }
    }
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

  /* ── Частицы (оформление; живут по реальному времени) ── */
  let parts = [], rings = [];
  function burst(x, y, color, n, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, v = (0.3 + Math.random()) * (speed || 2);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6, life: 1, dec: 1 / ((life || 600) * (0.6 + Math.random() * 0.6)), s: 1 + Math.random() * 2.2, c: color, g: 0.08 });
    }
  }
  /* Пыль из-под лап: n клубов, v — скорость земли (пыль отстаёт от динозавра) */
  function dust(x, y, color, n, v, both) {
    for (let i = 0; i < (n || 5); i++) {
      const side = both && i % 2 ? 1 : -1;
      parts.push({ x: x + Math.random() * 8 * side, y: y - Math.random(), vx: side * (0.4 + Math.random() * 1.1) - (v || 0) * 0.28, vy: -0.25 - Math.random() * 0.7, life: 1, dec: 1 / (260 + Math.random() * 220), s: 1.6 + Math.random() * 1.8, c: color, g: 0.02, puff: true });
    }
    if (parts.length > 160) parts.splice(0, parts.length - 160);
  }
  function ring(x, y, color, r, life) { rings.push({ x, y, c: color, r, life: 1, dec: 1 / life }); }
  function stepParts(dt) {
    const k = dt / 16.667;
    for (const p of parts) { p.x += p.vx * k; p.y += p.vy * k; p.vy += p.g * k; p.life -= p.dec * dt; if (p.y > E.GROUND - 0.5 && p.vy > 0) { p.y = E.GROUND - 0.5; p.vy *= -0.4; p.vx *= 0.7; } }
    if (parts.length) parts = parts.filter(p => p.life > 0);
    for (const q of rings) q.life -= q.dec * dt;
    if (rings.length) rings = rings.filter(q => q.life > 0);
  }
  function drawParts(c) {
    for (const p of parts) {
      const l = Math.max(0, Math.min(1, p.life)), r = p.puff ? p.s * (1.7 - l) : p.s * (0.35 + 0.35 * l);
      c.globalAlpha = p.puff ? l * 0.7 : l; c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, r, 0, 6.2832); c.fill();
    }
    for (const q of rings) { const u = 1 - q.life; c.globalAlpha = q.life * 0.8; c.strokeStyle = q.c; c.lineWidth = 0.6 + 2.6 * q.life; c.beginPath(); c.arc(q.x, q.y, 4 + q.r * (1 - (1 - u) * (1 - u)), 0, 6.2832); c.stroke(); }
    c.globalAlpha = 1;
  }

  /* ── Пружинистость динозавра: только картинка и только на доли секунды, хитбоксы не меняются ── */
  const an = { g: null, t: 0, ph: 0, step: 0, jumping: false, duck: false, jumpT: -1e9, landT: -1e9, duckT: -1e9, upT: -1e9 };
  function animate(g, v) {
    const d = g.dino, t = v.t || 0, dt = Math.max(0, Math.min(60, t - an.t));
    if (an.g !== g) { an.g = g; an.ph = 0; an.step = 0; an.jumping = an.duck = false; an.jumpT = an.landT = an.duckT = an.upT = -1e9; }
    an.t = t;
    if (d.jumping !== an.jumping) { if (d.jumping) an.jumpT = t; else an.landT = t; an.jumping = d.jumping; }
    if (d.duck !== an.duck) { if (d.duck) an.duckT = t; else an.upT = t; an.duck = d.duck; }
    if (v.phase !== 'run' || g.over || !g.running || d.jumping) return;
    an.ph += dt / E.TICK_MS * 6.2832 / Math.max(9, 13.5 - (g.speed - 6) * 0.45);        // на скорости шаги чаще
    const s = Math.floor(an.ph / Math.PI);
    if (s !== an.step) { an.step = s; if (!v.reduce) dust(E.DINO_X + (d.duck ? 20 : 14), E.GROUND - 0.5, 'rgba(190,200,240,0.4)', g.speed > 9 ? 2 : 1, g.speed); }
  }
  function squash(t, duck) {                          // [растяжение по x, по y], опора — земля
    const f = (t0, ms) => { const u = (t - t0) / ms; return u >= 0 && u < 1 ? 1 - u : 0; };
    const j = f(an.jumpT, 200), l = f(an.landT, 170), e = duck ? f(an.duckT, 90) : 0, u = duck ? 0 : f(an.upT, 90);
    const ln = Math.sin(l * Math.PI) * 0.09;
    return [1 - 0.05 * j + ln * 0.8 - 0.12 * e + 0.1 * u, 1 + 0.08 * j - ln + 0.45 * e * e - 0.28 * u * u];
  }

  /* ── Кадр игры ──
   * v: { skin, alpha, t (мс), reduce, boxes, phase: ready|run|dead|pause, shake (0…1), hitFlash, flash } */
  function frame(g, v) {
    if (!ctx) return;
    camera(g, v.t || 0, v.reduce || !g.running);      // до старта и при «уменьшить движение» — без плавного наезда
    const c = ctx, k = dpr * sc;
    if (orig) {
      DinoPixel.frame(g, v, { c, cv, k, dpr, top, camW, parts, best: v.best || 0, safeR, safeT });
      if (v.boxes) { c.setTransform(k, 0, 0, k, 0, -top * k); drawBoxes(c, g, v.alpha == null ? 1 : v.alpha); }
      return;
    }
    const a = v.alpha == null ? 1 : v.alpha, t = v.t || 0;
    blurK = k;
    // цвета препятствий и динозавра: при смене темы — ступенями по 1/8, чтобы картинки брались из кэша
    const kq = Math.round(Math.min(1, g.themeT / E.THEME_FADE) * 8) / 8, nq = Math.round(g.nightK * 2) / 2;
    const P = T.palette(E.theme(g), E.prevTheme(g), kq, E.era(g), nq);
    const dist = g.dist - (g.running && !g.over ? g.speed * (1 - a) : 0);
    animate(g, v);
    c.setTransform(k, 0, 0, k, 0, -top * k);
    let sx = 0, sy = 0;
    if (v.shake > 0 && !v.reduce) { const q = v.shake * v.shake; sx = Math.sin(t / 17) * 4 * q; sy = Math.sin(t / 13 + 1) * 3 * q; }
    shaking = sx !== 0 || sy !== 0;
    c.save(); c.translate(sx, sy);
    drawSky(c, g, dist, t, v.reduce);
    if (g.running && !g.over) warm(g);
    // на большой скорости — штрихи ветра
    const fast = Math.min(1, (g.speed - 9) / 4);
    if (fast > 0 && g.running && !v.reduce) {
      c.strokeStyle = `rgba(220,230,255,${(0.13 * fast).toFixed(3)})`; c.lineWidth = 0.8; c.beginPath();
      for (let i = 0; i < 7; i++) { const x = mod(i * 97 + 40 - dist * (1.25 + (i % 3) * 0.2), E.W + 120) - 60, y = 30 + (i * 37) % 96; c.moveTo(x, y); c.lineTo(x + 26 + 26 * fast, y); }
      c.stroke();
    }
    // препятствия (интерполяция между тиками)
    for (const o of g.obs) {
      const x = o.px + (o.x - o.px) * a;
      if (x > Math.min(E.W, camW) + 12 || x + o.w < -12) continue;
      if (o.type === 'pt') { c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(x + 23, E.GROUND + 1.6, 15, 1.5, 0, 0, 6.2832); c.fill(); }
      drawObstacle(c, o, x, P, g.over ? 0.999 : a, P.glow);
    }
    // динозавр
    const d = g.dino;
    const y = d.py + (d.y - d.py) * a;
    const pose = d.duck ? 'duck' : !g.running ? 'stand' : d.jumping || g.over ? 'jump' : 'run';
    const lift = Math.max(0, E.TOP0 - y);
    // тень на земле
    c.fillStyle = `rgba(0,0,0,${(0.4 * Math.max(0.3, 1 - lift / 100)).toFixed(2)})`;
    c.beginPath(); c.ellipse(E.DINO_X + (d.duck ? 28 : 21), E.GROUND + 1.6, (d.duck ? 26 : 18) * Math.max(0.4, 1 - lift / 140), 2.2, 0, 0, 6.2832); c.fill();
    c.save();
    c.translate(E.DINO_X, d.duck ? E.GROUND - E.DUCK_H : y);
    if (!v.reduce && !v.boxes && !g.over) {
      let [qx, qy] = squash(t, d.duck);
      if (!g.running) qy += 0.012 * Math.sin(t / 420);        // дышит, пока ждёт старта
      const h = d.duck ? E.DUCK_H : E.RUN_H;
      c.translate(22, h); c.scale(qx, qy); c.translate(-22, -h);
    }
    drawDino(c, v.skin, pose, an.ph, t, P.dino, P.glow, g.over, RES);
    if (v.hitFlash > 0) {                          // тренировка: столкновение подсвечивается
      c.globalAlpha = v.hitFlash * 0.6; c.fillStyle = '#ff5d7d'; bodyPath(c, d.duck, false); c.fill(); c.globalAlpha = 1;
    }
    c.restore();
    // быстрое падение — штрихи скорости
    if (d.drop && !g.over && !v.reduce) {
      c.strokeStyle = css(P.dino, 0.45); c.lineWidth = 1; c.lineCap = 'round'; c.beginPath();
      for (let i = 0; i < 4; i++) { c.moveTo(E.DINO_X + 6 + i * 10, y - 4 - (i % 2) * 4); c.lineTo(E.DINO_X + 6 + i * 10, y - 18 - (i % 2) * 7); }
      c.stroke();
    }
    drawParts(c);
    if (v.boxes) drawBoxes(c, g, a);
    c.restore();
    if (v.flash > 0 && !v.reduce) { c.fillStyle = `rgba(255,120,140,${(0.3 * v.flash).toFixed(3)})`; c.fillRect(0, top, E.W, cssH / sc); }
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
    if (orig) { DinoPixel.preview(c, canvas.width, canvas.height, skinId, t, /neon|dark/.test(document.documentElement.dataset.theme), opts); return; }
    const s = Math.min(h / 62, w / 70);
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
    drawDino(c, skinId, opts.run ? 'run' : 'stand', t / 215 * 6.2832, t, col.dino, 1, false, r * s);
    c.restore();
  }

  return { fit, resize, frame, preview, burst, dust, ring, stepParts, SKINS, skinById, worldToCss, MIN_VIS, get scale() { return sc; }, set safeR(x) { safeR = x; }, set safeT(x) { safeT = x; }, get orig() { return orig; }, set orig(x) { orig = !!x; },
           clearParts() { parts = []; rings = []; }, _t: { bodyPath, wing } };
})();
