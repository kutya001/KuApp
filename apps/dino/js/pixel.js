'use strict';
/* ═══════════════════════════════════════════════════════════════════════════
 * Дино — оригинальная графика: одноцветная пиксельная пустыня. Светлый фон, серые силуэты,
 * ночью цвета меняются местами, счёт — крупными пиксельными цифрами. Рисунки свои, заданы строками
 * и прямоугольниками хитбоксов (DinoEngine.SHAPE), поэтому столкновения совпадают с картинкой.
 * Точка динозавра и птицы — 2 единицы мира, кактусов и земли — 1. Спрайты хранятся точка в точку
 * и увеличиваются без сглаживания: это дешевле, чем готовить их под каждый размер экрана.
 * ═════════════════════════════════════════════════════════════════════════ */
const DinoPixel = (() => {
  const E = DinoEngine;
  const DAY = { bg: [247, 247, 247], fg: '#535353', mid: '#9a9a9a', soft: '#d6d6d6' };
  const NIGHT = { bg: [32, 33, 36], fg: '#c9ccd1', mid: '#8a8d93', soft: '#4a4c52' };
  const mod = (a, n) => ((a % n) + n) % n;
  function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const cache = new Map();
  function sprite(key, w, h, fn) {
    let c = cache.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); cache.set(key, c); }
    return c;
  }
  const box = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const rows = (g, map, col, ox, oy) => map.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (col[r[x]]) box(g, col[r[x]], x + ox, y + oy, 1, 1); });

  /* ── Динозавр: # — тело, o — глаз, - — складка (светлее) ── */
  const STAND = [
    '.............########.', '............##########', '............##o#######', '............##########', '............##########', '............##########',
    '............######....', '............########..', '##.........#####......', '###.......#######.....', '####....##########....', '#####.#############...',
    '###################...', '#################..#..', '.################.....', '..###############.....', '...##############.....', '....############......'];
  const DUCK = [
    '....................#########.', '#.....#...#...#....###########', '##..##################o#######', '##############################', '.#############################', '..############################',
    '...#######################....', '.....#################.######.', '......###############.........', '.......####...####............'];
  // ноги: [ряд за рядом]; A — левая опорная, B — правая, S — обе
  const LEGS = {
    S: ['.....####.#####.......', '.....####..####.......', '......##....##........', '......##....##........', '......##....##........', '......####..####......'],
    A: ['.....####.#####.......', '.....####..####.......', '......##....#####.....', '......##..............', '......##..............', '......####............'],
    B: ['.....####.#####.......', '.....####..####.......', '......#####.##........', '............##........', '............##........', '............####......']
  };
  const DLEGS = {
    A: ['.......###....####............', '.......##......###............', '.......##.....................'],
    B: ['.......####...###.............', '........###...##..............', '..............##..............']
  };
  // украшения скинов: [цвет, x, y, w, h] в точках, отдельно стоя и в приседе; bg — «вырез» цветом фона
  const DECOR = {
    retro: { s: [['bg', 4, 13, 2, 1], ['bg', 8, 12, 2, 1], ['bg', 8, 15, 2, 1], ['bg', 12, 13, 2, 1]], d: [['bg', 6, 4, 2, 1], ['bg', 11, 3, 2, 1], ['bg', 15, 5, 2, 1]] },
    robo: { s: [['fg', 15, -3, 1, 3], ['mid', 14, -4, 3, 2], ['bg', 13, 2, 7, 1], ['mid', 6, 12, 1, 4], ['mid', 10, 12, 1, 4]], d: [['fg', 23, -3, 1, 3], ['mid', 22, -4, 3, 2], ['bg', 21, 2, 7, 1], ['mid', 9, 3, 1, 4], ['mid', 14, 3, 1, 4]] },
    bones: { s: [['bg', 5, 12, 8, 1], ['bg', 5, 14, 9, 1], ['bg', 6, 16, 7, 1], ['bg', 14, 8, 1, 4], ['bg', 17, 5, 1, 1], ['bg', 19, 5, 1, 1]], d: [['bg', 6, 3, 13, 1], ['bg', 7, 4, 1, 3], ['bg', 10, 4, 1, 3], ['bg', 13, 4, 1, 3], ['bg', 16, 4, 1, 3]] },
    dragon: { s: [['fg', 11, 1, 1, 2], ['fg', 10, 4, 2, 2], ['fg', 9, 7, 2, 2], ['fg', 6, 8, 2, 3], ['fg', 3, 9, 2, 2], ['mid', 6, 11, 5, 1], ['mid', 5, 12, 5, 1], ['mid', 4, 13, 4, 1]], d: [['fg', 6, 0, 2, 2], ['fg', 10, 0, 2, 2], ['fg', 14, 0, 2, 2], ['mid', 9, 3, 6, 1], ['mid', 8, 4, 5, 1]] },
    ninja: { s: [['mid', 12, 1, 10, 2], ['bg', 15, 2, 3, 1], ['mid', 8, 1, 4, 1], ['mid', 9, 3, 3, 1]], d: [['mid', 19, 1, 11, 2], ['bg', 23, 2, 3, 1], ['mid', 15, 0, 4, 1], ['mid', 15, 2, 4, 1]] },
    magma: { s: [['mid', 5, 12, 1, 2], ['mid', 6, 14, 2, 1], ['mid', 8, 13, 1, 1], ['mid', 9, 15, 3, 1], ['mid', 12, 14, 1, 1], ['mid', 15, 4, 3, 1]], d: [['mid', 6, 3, 2, 1], ['mid', 8, 4, 2, 1], ['mid', 11, 5, 3, 1], ['mid', 15, 4, 2, 1], ['mid', 22, 5, 3, 1]] },
    galaxy: { s: [['bg', 5, 13, 1, 1], ['bg', 8, 11, 1, 1], ['bg', 10, 14, 1, 1], ['bg', 13, 12, 1, 1], ['bg', 7, 16, 1, 1], ['bg', 17, 4, 1, 1]], d: [['bg', 6, 3, 1, 1], ['bg', 9, 5, 1, 1], ['bg', 12, 3, 1, 1], ['bg', 16, 6, 1, 1], ['bg', 19, 4, 1, 1]] },
    king: { s: [['fg', 13, -3, 1, 3], ['fg', 16, -4, 1, 4], ['fg', 19, -3, 1, 3], ['fg', 13, -1, 7, 1], ['mid', 2, 11, 7, 1], ['mid', 1, 12, 7, 2], ['mid', 0, 14, 6, 2]], d: [['fg', 21, -3, 1, 3], ['fg', 24, -4, 1, 4], ['fg', 27, -3, 1, 3], ['fg', 21, -1, 7, 1], ['mid', 4, 3, 7, 1], ['mid', 2, 4, 7, 2]] }
  };
  const NAMES = { neon: 'Классик', retro: 'Пятнистый', galaxy: 'Звёздный' };
  // P — палитра (день/ночь), legs — S/A/B, face: '' | blink | dead
  function dino(skin, duck, legs, face, P) {
    return sprite(['d', skin, duck, legs, face, P.fg].join(), 34, 32, g => {
      const bg = P === NIGHT ? '#202124' : '#f7f7f7', col = { '#': P.fg, 'o': face === 'blink' ? P.fg : bg }, OX = 2, OY = 6;
      rows(g, duck ? DUCK : STAND, col, OX, OY);
      rows(g, (duck ? DLEGS : LEGS)[legs] || LEGS.S, col, OX, OY + (duck ? 10 : 18));
      const dc = DECOR[skin];
      if (dc) for (const [c, x, y, w, h] of duck ? dc.d : dc.s) box(g, c === 'bg' ? bg : P[c], OX + x, OY + y, w, h);
      const ex = OX + (duck ? 22 : 14), ey = OY + 2;
      if (face === 'dead') { box(g, bg, ex - 1, ey - 1, 3, 3); box(g, P.fg, ex, ey, 1, 1); if (!duck) box(g, bg, OX + 17, OY + 6, 5, 1); }
      else if (skin === 'ninja' || skin === 'robo') box(g, bg, ex + 1, ey, 2, 1);
    });
  }

  /* ── Кактусы: побеги — ровно части хитбокса, углы срезаны ступенькой, справа тень, внутри колючки ── */
  function cactus(type, mir, P, hit) {
    const T = E.TYPES[type], S = E.SHAPE[type];
    return sprite(['c', type, mir, hit, P.fg].join(), T.w + 4, T.h + 2, g => {
      if (mir) { g.translate(T.w + 4, 0); g.scale(-1, 1); }
      g.translate(2, 0);
      const c = hit ? P.mid : P.fg;
      for (const [x, y, w, h] of S) {
        const up = h > w, r = w > 6 ? 2 : 1;
        if (!up) { box(g, c, x, y, w, h); continue; }
        for (let i = 0; i < r; i++) box(g, c, x + r - i, y + i, w - 2 * (r - i), 1);
        box(g, c, x, y + r, w, h - r - (y + h < T.h ? r : 0));
        if (y + h < T.h) for (let i = 0; i < r; i++) box(g, c, x + r - i, y + h - 1 - i, w - 2 * (r - i), 1);
      }
      const bg = P === NIGHT ? '#202124' : '#f7f7f7', st = S[0], big = type === 'cl';
      for (let y = 5, i = 0; y < T.h - 4; y += big ? 6 : 5, i++) box(g, bg, st[0] + (i % 2 ? st[2] - 3 : 2), y, 1, big ? 3 : 2);
      for (const i of [1, 3]) box(g, bg, S[i][0] + (S[i][2] >> 1), S[i][1] + 4, 1, big ? 4 : 2);
      for (const i of big ? [7, 21, 35] : [9, 22]) { box(g, c, st[0] - 1, i, 1, 1); box(g, c, st[0] + st[2], i + 4, 1, 1); }
    });
  }
  /* ── Птеродактиль: два кадра крыла, как в движке ── */
  const BIRD = [
    ['.......................', '..........#............', '..........##...........', '..........###..........', '..........####.........', '....##....#####........', '...####...######.......', '..##o###..#######......',
      '########..########.....', '..#####################', '......##############...', '.......############....', '........##########.....', '.........######........'],
    ['.......................', '.......................', '.......................', '.......................', '.......................', '....##.................', '...####................', '..##o###...............',
      '#################......', '..#####################', '......##############...', '.......############....', '........##########.....', '.........######........', '.........######........', '.........#####.........', '..........###..........', '..........###..........', '..........##...........', '..........#............']];
  const bird = (f, P, hit) => sprite(['b', f, hit, P.fg].join(), 23, 20, g => rows(g, BIRD[f], { '#': hit ? P.mid : P.fg }, 0, 0));

  /* ── Пустыня ── */
  const CLOUD = ['..............####................', '.........######....###............', '......###.............###.........', '...###...................#####....', '..#...........................###.', '##################################'];
  const cloud = P => sprite('cl' + P.fg, 34, 6, g => rows(g, CLOUD, { '#': P.soft }, 0, 0));
  const ground = P => sprite('gr' + P.fg, 600, 26, g => {
    const r = prng(19), bumps = [];
    for (let x = 40; x < 580; x += 70 + r() * 90) bumps.push([Math.floor(x), r() > 0.45]);
    box(g, P.fg, 0, 6, 600, 1);
    for (const [x, up] of bumps) {                   // бугорки и ямки на линии земли
      g.clearRect(x, 6, 14, 1);
      if (up) { box(g, P.fg, x, 5, 2, 1); box(g, P.fg, x + 2, 4, 3, 1); box(g, P.fg, x + 5, 3, 5, 1); box(g, P.fg, x + 10, 4, 2, 1); box(g, P.fg, x + 12, 5, 2, 1); }
      else { box(g, P.fg, x, 7, 3, 1); box(g, P.fg, x + 3, 8, 8, 1); box(g, P.fg, x + 11, 7, 3, 1); }
    }
    for (let i = 0; i < 84; i++) box(g, r() > 0.5 ? P.fg : P.mid, Math.floor(r() * 594), 9 + Math.floor(r() * 15), 1 + Math.floor(r() * 4), 1);
  });
  // луна: серп — половина — полная…, как фазы от ночи к ночи
  const moon = p => sprite('mo' + p, 22, 22, g => {
    const wax = p <= 0.5, f = wax ? p * 2 : (1 - p) * 2;
    for (let y = -10; y <= 10; y++) { const w = Math.sqrt(110 - y * y), a = -w, b = w, q = w * (1 - 2 * f); const x0 = wax ? q : a, x1 = wax ? b : -q; box(g, '#d9dbe0', Math.round(11 + x0), 11 + y, Math.max(1, Math.round(x1 - x0)), 1); }
  });
  const CLOUDS = [[60, 26, 1], [250, 2, 0.9], [420, 44, 1.1], [560, -30, 0.9], [150, -66, 1], [360, -104, 1], [500, -150, 1], [80, -190, 1]];
  const STARS = (() => { const r = prng(5), a = []; for (let i = 0; i < 26; i++) a.push([r() * 600, -230 + r() * 300, r() > 0.75 ? 2 : 1]); return a; })();

  /* ── Пиксельные цифры ── */
  const FONT = { 0: '01110 11011 11011 11011 11011 11011 01110', 1: '00110 01110 00110 00110 00110 00110 01111', 2: '01110 11011 00011 00110 01100 11000 11111', 3: '11110 00011 00011 01110 00011 00011 11110',
    4: '00011 00111 01111 11011 11111 00011 00011', 5: '11111 11000 11110 00011 00011 11011 01110', 6: '01110 11000 11110 11011 11011 11011 01110', 7: '11111 00011 00110 00110 01100 01100 01100',
    8: '01110 11011 11011 01110 11011 11011 01110', 9: '01110 11011 11011 01111 00011 00011 01110', H: '11011 11011 11011 11111 11011 11011 11011', I: '01111 00110 00110 00110 00110 00110 01111' };
  const glyph = (ch, color) => sprite('g' + ch + color, 5, 7, g => (FONT[ch] || '').split(' ').forEach((r, y) => { for (let x = 0; x < 5; x++) if (r[x] === '1') box(g, color, x, y, 1, 1); }));
  // px — размер точки в пикселях холста, x — правый край
  function digits(c, text, xr, y, px, color) { let x = xr - text.length * 6 * px + px; for (const ch of text) { if (ch !== ' ') c.drawImage(glyph(ch, color), x, y, 5 * px, 7 * px); x += 6 * px; } }
  const pad5 = n => String(Math.floor(n)).padStart(5, '0');

  let was = null, stepPh = 0, prevT = 0, blinkAt = 0;
  /* Кадр. o: { c, cv, k — пикселей в единице мира, dpr, top, camW, parts, safeR, best } */
  function frame(g, v, o) {
    const { c, cv, k } = o, a = v.alpha == null ? 1 : v.alpha, t = v.t || 0, nk = g.nightK;
    const P = nk >= 0.5 ? NIGHT : DAY, m = Math.max(0, Math.min(1, (nk - 0.3) / 0.4)), bg = DAY.bg.map((b, i) => Math.round(b + (NIGHT.bg[i] - b) * m));
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false;
    c.fillStyle = `rgb(${bg})`; c.fillRect(0, 0, cv.width, cv.height);
    let sx = 0; if (v.shake > 0 && !v.reduce) sx = Math.round(Math.sin(t / 17) * 3 * v.shake * v.shake * k);
    const X = x => Math.round(x * k) + sx, Y = y => Math.round((y - o.top) * k), S = n => Math.max(1, Math.round(n * k));
    const im = (s, x, y, z) => c.drawImage(s, X(x), Y(y), S(s.width * z), S(s.height * z));
    const dist = g.dist - (g.running && !g.over ? g.speed * (1 - a) : 0), G0 = E.GROUND;
    if (P === NIGHT) {
      const PH = [0.15, 0.25, 0.38, 0.5, 0.62, 0.75, 0.85];
      for (const [x, y, z] of STARS) { const q = mod(x - dist * 0.012, 600); if (y > o.top) box(c, v.reduce || Math.sin(t / 600 + x) > -0.6 ? '#9a9da4' : '#5a5d64', X(q), Y(y), S(z), S(z)); }
      im(moon(PH[Math.max(0, g.night - 1) % 7]), Math.min(440, o.camW - 90) - Math.max(0, g.nightT) * 0.06, Math.max(o.top + 46, 20), 1.3);
    }
    for (const [x, y, z] of CLOUDS) if (y > o.top + 6) im(cloud(P), mod(x - dist * 0.1 * z, 720) - 70, y, 1.5 * z);
    // земля: две плитки по 600; под полосой с камешками — просто фон
    const gs = ground(P), off = mod(dist, 600), gx = X(-off), gw = S(600);
    for (const x of [gx, gx + gw]) if (x < cv.width) c.drawImage(gs, x, Y(G0 - 7), gw + 1, S(26));
    for (const q of g.obs) {
      const x = q.px + (q.x - q.px) * a;
      if (x > Math.min(E.W, o.camW) + 12 || x + q.w < -12) continue;
      if (q.type === 'pt') im(bird(q.frame, P, q.hit), x, q.y, 2);
      else for (let i = 0; i < q.size; i++) im(cactus(q.type, (q.mirror >> i) & 1, P, q.hit), x + i * E.TYPES[q.type].w - 2, q.y + 1, 1);
    }
    // динозавр: шаг — по времени и скорости, в прыжке ноги прямые
    const d = g.dino, y = d.py + (d.y - d.py) * a;
    if (was !== g) { was = g; stepPh = 0; }
    if (v.phase === 'run') stepPh += Math.min(60, Math.max(0, t - prevT)) / (112 - g.speed * 3);
    prevT = t;
    if (t - blinkAt > 3400) blinkAt = t;
    const run = g.running && !g.over && (!d.jumping || d.duck), legs = run ? (Math.floor(stepPh) % 2 ? 'A' : 'B') : d.duck ? 'A' : 'S';
    im(dino(v.skin, d.duck, legs, g.over ? 'dead' : !g.running && t - blinkAt < 140 ? 'blink' : '', P), E.DINO_X - 4, (d.duck ? G0 - E.DUCK_H : y) - 13 + (d.duck ? 0 : 1), 2);
    if (v.hitFlash > 0 && Math.floor(v.hitFlash * 6) % 2) { c.strokeStyle = P.fg; c.lineWidth = S(1.5); c.strokeRect(X(E.DINO_X - 6), Y(d.duck ? G0 - 30 : y - 5), S(d.duck ? 70 : 56), S(d.duck ? 32 : 54)); }
    for (const p of o.parts) { const z = p.s * (0.5 + 0.5 * Math.max(0, p.life)); box(c, P.mid, X(p.x), Y(p.y - z), S(z), S(z)); }
    // счёт: рекорд бледнее, каждая сотня мигает — как в старых аркадах
    const px = Math.max(1, Math.round(o.dpr * (cv.width / o.dpr >= 700 ? 3 : 2.4))), xr = cv.width - Math.round((12 + o.safeR) * o.dpr), yt = Math.round((12 + (o.safeT || 0)) * o.dpr);
    const fl = g.running && !g.over && g.score >= 100 && g.score % 100 < 12 && !v.reduce;
    if (!fl || Math.floor(t / 130) % 2) digits(c, pad5(fl ? g.score - g.score % 100 : g.score), xr, yt, px, P.fg);
    if (o.best > 0) digits(c, 'HI ' + pad5(o.best), xr - 33 * px, yt, px, P.mid);
    c.imageSmoothingEnabled = true;
    return P === NIGHT;
  }
  function preview(c, w, h, skin, t, dark, opts) {      // c уже в точках холста; w, h — его размер
    const P = dark ? NIGHT : DAY, k = Math.max(1, Math.min(h / 66, w / 76)), gy = Math.round(h - 7 * k);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.imageSmoothingEnabled = false;
    if (opts.ground !== false) { const gs = ground(P), off = opts.run ? mod(t * 0.2, 600) : 0; for (const x of [-off, 600 - off]) c.drawImage(gs, Math.round(x * k), gy - Math.round(7 * k), Math.round(600 * k), Math.round(26 * k)); }
    if (opts.locked) c.globalAlpha = 0.35;
    const s = dino(skin, false, opts.run ? (Math.floor(t / 95) % 2 ? 'A' : 'B') : 'S', opts.run && t % 3200 < 140 ? 'blink' : '', P), z = 2 * k;
    c.drawImage(s, Math.round(w / 2 - 14 * z), Math.round(gy - 30 * z + k), Math.round(s.width * z), Math.round(s.height * z));
    c.globalAlpha = 1; c.imageSmoothingEnabled = true;
  }
  return { frame, preview, NAMES, _maps: { STAND, DUCK, LEGS, DLEGS, BIRD } };
})();
