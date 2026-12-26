'use strict';
/* ═══════════════════════════════════════════════════════════════
 * BOUNCE CLASSIC — рисование: рельеф кусками 8×8 клеток (кэш), объекты, мяч, частицы.
 * ═════════════════════════════════════════════════════════════ */
const Render = (function () {
  const { T } = BCore;
  const CHUNK = 8;
  // виды поля: «Неон» (вид набора KuApp) и «Оригинальная» (как на Nokia: голубое небо, красный кирпич, стальные иглы) —
  // выбор общий, KuTheme.art(). Мяч красный в обоих — и маленький, и большой (большой чуть темнее).
  const THEMES = {
    neon: {
      bg: 'rgba(4,6,22,.62)', grid: 'rgba(120,140,255,.05)',
      brickA: '#2a2160', brickB: '#171245', seam: 'rgba(255,255,255,.045)', seamW: 1, depth: ['rgba(4,3,20,.32)', 'rgba(4,3,20,.55)'],
      edge: '#00e5ff', edgeGlow: 'rgba(0,229,255,.75)', edgeW: .07,
      rubberA: '#4f8dff', rubberB: '#1c3aa6', rubberEdge: '#a8ccff', rubberGlow: 'rgba(91,140,255,.95)',
      spikeA: '#ff9f43', spikeB: '#fff2a8', spikeGlow: 'rgba(255,214,10,.8)',
      water: 'rgba(40,120,255,.28)', waterTop: 'rgba(120,200,255,.85)', waterDeep: 'rgba(40,120,255,.07)',
      ring: '#ffd60a', ringGlow: 'rgba(255,214,10,.8)', ringDone: 'rgba(160,170,210,.35)', check: '#00e5ff', checkOn: '#ffd60a',
      jack: ['#ff5d7d', '#ff9f43', '#fff2a8'], jackGlow: 'rgba(255,93,125,.9)', jackCore: ['#ffd1dc', '#d81b4a', '#4a0718'], textShadow: null
    },
    // «Оригинальная»: телефонная игра с красным мячом — рисуется своими функциями (cls…), плоско, без свечения
    classic: {
      flat: true, textShadow: 'rgba(0,0,0,.75)',
      brick: ['#db6a3f', '#b9502f', '#9c4229'], mortar: ['#f0cfa9', '#8f3d25', '#7c3420'], cap: '#ffd9a0', line: '#4a1508',
      sky: ['#6fc3ef', '#b9e6fa', '#e6f7fd'], hill: ['#b5dff0', '#9ad3e2', '#8ccfae']
    }
  };
  let TH = THEMES.neon, themeName = 'neon';
  const COL = {
    // мяч красный, как в оригинале, — и маленький, и большой (большой чуть темнее)
    ball: ['#ff8496', '#e8264f', '#7a0f2a'], ballBig: ['#ff7088', '#d41c45', '#5e0a20']
  };
  let ts = 32, chunks = new Map(), chunkTs = 0, dpr = 1;

  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  // насколько клетка «внутри» массива: 0 — у края (рядом пусто), 1–2 — глубже (рисуется темнее)
  function depthAt(L, c, r) {
    for (let d = 1; d <= 2; d++)
      for (let rr = r - d; rr <= r + d; rr++) for (let cc = c - d; cc <= c + d; cc++) {
        if (cc < 0 || rr < 0 || cc >= L.w || rr >= L.h) continue;
        if (!BCore.isSolidT(L.tiles[rr * L.w + cc])) return d - 1;
      }
    return 2;
  }


  /* ═══ Оригинальная графика ═══ */
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function tint(hex, k) {                           // светлее (k > 0) или темнее (k < 0)
    const n = parseInt(hex.slice(1), 16), t = k > 0 ? 255 : 0, a = Math.abs(k);
    return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(v + (t - v) * a).toString(16).padStart(2, '0')).join('');
  }
  function cellPath(g, t, x, y) {
    g.beginPath();
    if (t === T.SL_R) { g.moveTo(x, y + ts); g.lineTo(x + ts, y); g.lineTo(x + ts, y + ts); }
    else if (t === T.SL_L) { g.moveTo(x, y); g.lineTo(x + ts, y + ts); g.lineTo(x, y + ts); }
    else if (t === T.CSL_R) { g.moveTo(x, y); g.lineTo(x + ts, y); g.lineTo(x + ts, y + ts); }
    else if (t === T.CSL_L) { g.moveTo(x, y); g.lineTo(x + ts, y); g.lineTo(x, y + ts); }
    else g.rect(x - 0.5, y - 0.5, ts + 1, ts + 1);
    g.closePath();
  }
  // кладка: два ряда кирпичей на клетку, каждый своего оттенка; в глубине стены — темнее и спокойнее
  function clsCell(g, L, t, c, r, x, y) {
    const full = (cc, rr) => cc < 0 || rr < 0 || cc >= L.w || rr >= L.h || L.tiles[rr * L.w + cc] === T.BRICK ? 1.5 : 0;
    g.save();
    if (t === T.BRICK) {                            // к соседним кирпичам — с нахлёстом, чтобы не было швов по клеткам
      const l = full(c - 1, r), u = full(c, r - 1);
      g.beginPath(); g.rect(x - l, y - u, ts + l + full(c + 1, r), ts + u + full(c, r + 1));
    } else cellPath(g, t, x, y);
    g.clip();
    if (t === T.RUBBER) {
      const gr = g.createLinearGradient(0, y, 0, y + ts);
      gr.addColorStop(0, '#6fb2ff'); gr.addColorStop(.4, '#2f74e6'); gr.addColorStop(1, '#1a3f9c');
      g.fillStyle = gr; g.fillRect(x - 1, y - 1, ts + 2, ts + 2);
      g.strokeStyle = '#bfe0ff'; g.lineWidth = Math.max(1.5, ts * .07); g.lineJoin = 'round';
      g.beginPath(); g.moveTo(x, y + ts * .8); g.lineTo(x + ts * .25, y + ts * .42); g.lineTo(x + ts * .5, y + ts * .8); g.lineTo(x + ts * .75, y + ts * .42); g.lineTo(x + ts, y + ts * .8); g.stroke();
      g.restore(); return;
    }
    const d = t === T.BRICK ? depthAt(L, c, r) : 0, m = Math.max(1, ts * .045), h = ts / 2;
    g.fillStyle = TH.mortar[d]; g.fillRect(x - 2, y - 2, ts + 4, ts + 4);
    const one = (bx, by, id) => {
      const col = tint(TH.brick[d], (hash(id, r * 2 + (by > y + 1 ? 1 : 0)) - .5) * (d ? .1 : .2));
      g.fillStyle = col; g.fillRect(bx + m / 2, by + m / 2, ts - m, h - m);
      g.fillStyle = tint(col, d ? .1 : .3); g.fillRect(bx + m / 2, by + m / 2, ts - m, m);
      g.fillStyle = tint(col, -.22); g.fillRect(bx + m / 2, by + h - m * 1.5, ts - m, m);
    };
    one(x, y, c); one(x - h, y + h, c); one(x + h, y + h, c + 1);
    g.restore();
  }
  // кромки: сверху — светлая каменная полоса (видно, где пол), по контуру — тёмная линия
  function clsEdges(g, W, c0, r0, at, atY) {
    const L = W.L, list = [];
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) for (let r = r0 - 1; r < r0 + CHUNK + 1; r++) for (let c = c0 - 1; c < c0 + CHUNK + 1; c++) {
      if (c < 0 || r < 0 || c >= L.w || r >= L.h) continue;
      const t = L.tiles[r * L.w + c]; if (!BCore.isSolidT(t)) continue;
      list.length = 0; W.edges(c, r, t, list);
      for (const e of list) {
        const x0 = at(e[0]), y0 = atY(e[1]), x1 = at(e[2]), y1 = atY(e[3]);
        if (pass === 0) {
          if (!(e[5] === 'top' || (e[5] === 'slope' && (t === T.SL_R || t === T.SL_L)))) continue;
          const l = Math.hypot(x1 - x0, y1 - y0), nx = (y1 - y0) / l, ny = -(x1 - x0) / l, o = ts * .1;
          g.lineCap = 'butt'; g.strokeStyle = t === T.RUBBER ? '#d6ecff' : TH.cap; g.lineWidth = ts * .15;
          g.beginPath(); g.moveTo(x0 - nx * o, y0 - ny * o); g.lineTo(x1 - nx * o, y1 - ny * o); g.stroke();
        } else {
          g.lineCap = 'round'; g.strokeStyle = t === T.RUBBER ? '#0f2a6e' : TH.line; g.lineWidth = Math.max(1.5, ts * .065);
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        }
      }
    }
  }
  function clsSpikes(g, t, x, y) {                  // стальные иглы: светлая и тёмная грани
    g.save(); g.translate(x + ts / 2, y + ts / 2);
    g.rotate(t === T.SP_U ? 0 : t === T.SP_D ? Math.PI : t === T.SP_L ? -Math.PI / 2 : Math.PI / 2);
    g.lineJoin = 'round'; g.lineWidth = Math.max(1.2, ts * .045); g.strokeStyle = '#20242e';
    for (let k = 0; k < 3; k++) {
      const a = -ts / 2 + ts * k / 3 + ts * .02, b = a + ts / 3 - ts * .04, m = (a + b) / 2, top = -ts * (k === 1 ? .36 : .28), bt = ts / 2;
      g.fillStyle = '#f2f5fa'; g.beginPath(); g.moveTo(a, bt); g.lineTo(m, top); g.lineTo(m, bt); g.fill();
      g.fillStyle = '#7d8799'; g.beginPath(); g.moveTo(m, bt); g.lineTo(m, top); g.lineTo(b, bt); g.fill();
      g.beginPath(); g.moveTo(a, bt); g.lineTo(m, top); g.lineTo(b, bt); g.stroke();
    }
    g.fillStyle = '#4c5467'; g.fillRect(-ts / 2, ts * .4, ts, ts * .1);
    g.restore();
  }
  // небо с облаками и далёкими холмами: полоса-картинка, едет медленнее уровня
  let sky = null, skyKey = '';
  function clsSky(g, cam, vw, vh) {
    const w = Math.ceil(26 * ts), h = Math.ceil(vh * ts), key = w + 'x' + h + ':' + dpr;
    if (skyKey !== key) {
      skyKey = key; sky = document.createElement('canvas'); sky.width = Math.ceil(w * dpr); sky.height = Math.ceil(h * dpr);
      const c = sky.getContext('2d'); c.scale(sky.width / w, sky.height / h);
      const gr = c.createLinearGradient(0, 0, 0, h); TH.sky.forEach((v, i) => gr.addColorStop(i / 2, v)); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      TH.hill.forEach((col, k) => {
        c.fillStyle = col; c.beginPath(); c.moveTo(0, h);
        for (let x = 0; x < w + 6; x += 6) { const a = x / w * Math.PI * 2; c.lineTo(x, h * (.72 + k * .1) - (Math.sin(a * (2 + k) + k * 2) * .5 + Math.sin(a * (5 - k) + k) * .28) * ts * (1.5 - k * .35)); }
        c.lineTo(w, h); c.fill();
      });
      for (let k = 0; k < 9; k++) {
        const x = (k + .2 + hash(k, 7) * .5) * w / 9, y = h * (.06 + hash(k, 3) * .5), z = ts * (.45 + hash(k, 5) * .45);
        for (const ox of [-w, 0, w]) for (const [col, dy] of [['rgba(120,180,215,.45)', .16], ['rgba(255,255,255,.95)', 0]]) {
          c.fillStyle = col; c.beginPath();
          for (const [u, v, q] of [[-1.3, .1, .55], [-.5, -.25, .85], [.45, -.1, .75], [1.25, .15, .5]]) { c.moveTo(x + ox + (u + q) * z, y + (v + dy) * z); c.arc(x + ox + u * z, y + (v + dy) * z, q * z, 0, 7); }
          c.fill();
        }
      }
    }
    let x = -Math.round(((cam.x * ts * .3) % w) * dpr) / dpr; if (x > 0) x -= w;   // по целым пикселям — без щели на стыке
    for (; x < vw * ts; x += w) g.drawImage(sky, x, 0, w, h);
  }
  function clsRing(g, rg, half, done) {             // золотая трубка: тёмный контур, тело, блик
    const cx = (rg.vert ? rg.x : rg.x + rg.len / 2) * ts, cy = (rg.vert ? rg.y + rg.len / 2 : rg.y) * ts;
    const rx = rg.vert ? ts * (rg.big ? .32 : .24) : (rg.span || rg.len) * ts / 2, ry = rg.vert ? rg.len * ts / 2 : ts * (rg.big ? .3 : .22);
    const a0 = rg.vert ? (half === 'back' ? Math.PI / 2 : -Math.PI / 2) : (half === 'back' ? Math.PI : 0), w = Math.max(3, ts * (rg.big ? .17 : .15));
    const back = half === 'back', cols = done ? ['#77818f', back ? '#a9b3c0' : '#c9d1db', '#eef2f6'] : ['#6b3f00', back ? '#d99a00' : '#ffc814', '#fff3a6'];
    g.save(); g.lineCap = 'butt'; if (done) g.globalAlpha = .75;
    [[cols[0], w + Math.max(2, ts * .07)], [cols[1], w], [cols[2], w * .3]].forEach(([c, lw]) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, a0, a0 + Math.PI); g.stroke(); });
    g.restore();
  }
  function gem(g, x, y, w, h, cols, line) {         // огранённый кристалл
    const P = [[x, y - h], [x + w, y], [x, y + h], [x - w, y]];
    P.forEach((p, i) => { const q = P[(i + 1) % 4]; g.fillStyle = cols[i]; g.beginPath(); g.moveTo(x, y - h * .1); g.lineTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.fill(); });
    g.strokeStyle = line; g.lineWidth = Math.max(1.4, ts * .055); g.lineJoin = 'round';
    g.beginPath(); P.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke();
  }
  function clsCheck(g, ch, now, on) {
    const x = ch.x * ts, y = ch.y * ts + Math.sin(now * 2.2 + ch.x) * ts * .05, w = ts * .29 * (Math.abs(Math.cos(now * 1.6 + ch.x)) * .35 + .65);
    g.save();
    if (on) { g.strokeStyle = '#fff6c2'; g.lineWidth = Math.max(1.5, ts * .06); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + now * .8; g.beginPath(); g.moveTo(x + Math.cos(a) * ts * .5, y + Math.sin(a) * ts * .5); g.lineTo(x + Math.cos(a) * ts * .62, y + Math.sin(a) * ts * .62); g.stroke(); } }
    gem(g, x, y, w, ts * .43, on ? ['#ffe04a', '#e08a00', '#ffb820', '#fff6c2'] : ['#5cc4f2', '#1465b0', '#2f93d8', '#e3f8ff'], on ? '#6b3f00' : '#0c3a6b');
    g.restore();
  }
  function orb(g, x, y, r, cols, line) {
    const gr = g.createRadialGradient(x - r * .35, y - r * .4, r * .08, x, y, r); cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = line; g.lineWidth = Math.max(1.3, ts * .05); g.stroke();
  }
  function clsItem(g, it, now) {
    const x = it.x * ts, y = it.y * ts;
    g.save(); g.lineJoin = g.lineCap = 'round';
    if (it.k === 'life') {                          // красный мячик в стеклянном шаре
      const yy = y + Math.sin(now * 3 + it.x) * ts * .06;
      orb(g, x, yy, ts * .36, ['#ffffff', 'rgba(214,240,255,.75)', 'rgba(110,180,230,.6)'], '#1b5d94');
      orb(g, x, yy, ts * .18, ['#ff9a8a', '#e0201c', '#8a0b0b'], '#5a0505');
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, ts * .06); g.beginPath(); g.arc(x, yy, ts * .27, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
    } else if (it.k === 'big' || it.k === 'small') { // насос и сдуватель: тумба с раструбом и шар со знаком
      const big = it.k === 'big', by = y + ts * .5, col = big ? '#2fae3f' : '#d8429f', br = ts * .23 * (1 + Math.sin(now * 4 + it.x) * .06), cy = by - ts * .66;
      g.strokeStyle = '#1c2430'; g.lineWidth = Math.max(1.3, ts * .05);
      g.fillStyle = tint(col, -.35); roundRect(g, x - ts * .36, by - ts * .16, ts * .72, ts * .15, ts * .04); g.fill(); g.stroke();
      const pg = g.createLinearGradient(x - ts * .15, 0, x + ts * .15, 0); pg.addColorStop(0, tint(col, .45)); pg.addColorStop(.5, col); pg.addColorStop(1, tint(col, -.45));
      g.fillStyle = pg; g.beginPath(); g.moveTo(x - ts * .17, by - ts * .16); g.lineTo(x - ts * .1, by - ts * .46); g.lineTo(x + ts * .1, by - ts * .46); g.lineTo(x + ts * .17, by - ts * .16); g.closePath(); g.fill(); g.stroke();
      orb(g, x, cy, br, big ? ['#fffbd0', '#ffd02a', '#d08a00'] : ['#ffffff', '#ffd9f0', '#e58cc4'], '#1c2430');
      g.strokeStyle = big ? '#4a2c00' : '#7a0f55'; g.lineWidth = Math.max(1.8, ts * .075);
      g.beginPath(); g.moveTo(x - ts * .1, cy); g.lineTo(x + ts * .1, cy); if (big) { g.moveTo(x, cy - ts * .1); g.lineTo(x, cy + ts * .1); } g.stroke();
    } else if (it.k === 'super') {                  // супер-прыжок: фиолетовый кристалл с двойной стрелкой
      const yy = y + Math.sin(now * 2.6 + it.x) * ts * .07;
      gem(g, x, yy, ts * .38, ts * .47, ['#b57af2', '#5a1fae', '#8a45dc', '#f1e2ff'], '#2e0b63');
      for (const [c, w] of [['#2e0b63', .17], ['#ffe14a', .09]]) { g.strokeStyle = c; g.lineWidth = ts * w; for (const o of [.12, -.1]) { g.beginPath(); g.moveTo(x - ts * .14, yy + ts * (o + .08)); g.lineTo(x, yy + ts * (o - .06)); g.lineTo(x + ts * .14, yy + ts * (o + .08)); g.stroke(); } }
    }
    g.restore();
  }
  function clsJack(g, jx, jy, now) {
    const R = ts * .5;
    g.save(); g.translate(jx * ts, jy * ts); g.rotate(now * 1.3 + jx * .7); g.lineJoin = 'round'; g.strokeStyle = '#14161c'; g.lineWidth = Math.max(1.2, ts * .04);
    for (let k = 0; k < 8; k++) {
      const l = k % 2 ? R * .64 : R, w = k % 2 ? ts * .12 : ts * .16;
      g.fillStyle = '#e8edf5'; g.beginPath(); g.moveTo(0, -w); g.lineTo(l, 0); g.lineTo(0, 0); g.fill();
      g.fillStyle = '#5a6274'; g.beginPath(); g.moveTo(0, w); g.lineTo(l, 0); g.lineTo(0, 0); g.fill();
      g.beginPath(); g.moveTo(0, -w); g.lineTo(l, 0); g.lineTo(0, w); g.stroke(); g.rotate(Math.PI / 4);
    }
    orb(g, 0, 0, ts * .2, ['#c8ced9', '#5b6374', '#20242e'], '#14161c');
    g.restore();
  }
  function clsDoor(g, W, now) {                     // каменная арка: решётка с числом колец, потом свет и стрелка
    const d = W.L.door, x = d.c * ts, y = d.r * ts, w = d.w * ts, h = d.h * ts, open = W.ringsLeft === 0, b = ts * .13;
    const arch = (o) => { g.beginPath(); g.moveTo(x + o, y + h); g.lineTo(x + o, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 - o, Math.PI, 0); g.lineTo(x + w - o, y + h); g.closePath(); };
    g.save(); g.lineJoin = 'round'; g.lineCap = 'butt';
    g.fillStyle = '#c9d0dc'; arch(ts * .02); g.fill(); g.strokeStyle = '#2b3140'; g.lineWidth = Math.max(1.4, ts * .055); g.stroke();
    if (open) {
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#fffbd8'); gr.addColorStop(1, '#ffd54a'); g.fillStyle = gr; arch(b); g.fill(); g.stroke();
      const o = Math.sin(now * 5) * ts * .06, cx = x + w / 2 + o, cy = y + h * .56;
      g.fillStyle = '#1f9a3a'; g.strokeStyle = '#0b4a19'; g.lineWidth = Math.max(1.3, ts * .05);
      g.beginPath(); g.moveTo(cx - ts * .24, cy - ts * .1); g.lineTo(cx, cy - ts * .1); g.lineTo(cx, cy - ts * .26); g.lineTo(cx + ts * .27, cy); g.lineTo(cx, cy + ts * .26); g.lineTo(cx, cy + ts * .1); g.lineTo(cx - ts * .24, cy + ts * .1); g.closePath(); g.fill(); g.stroke();
    } else {
      g.fillStyle = '#39404f'; arch(b); g.fill(); g.save(); g.clip();
      g.strokeStyle = '#a5aebd'; g.lineWidth = ts * .08; g.beginPath();
      for (let k = 1; k < 4; k++) { g.moveTo(x + w * k / 4, y); g.lineTo(x + w * k / 4, y + h); }
      for (let k = 1; k < 4; k++) { g.moveTo(x, y + h * k / 4); g.lineTo(x + w, y + h * k / 4); } g.stroke(); g.restore();
      orb(g, x + w / 2, y + h * .5, ts * .32, ['#fff6b8', '#ffc814', '#d08a00'], '#5a3600');
      g.fillStyle = '#4a2c00'; g.font = `${Math.round(ts * .38)}px 'Russo One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(W.ringsLeft), x + w / 2, y + h * .5 + ts * .02);
    }
    g.restore();
  }
  function clsBall(g, W, now) {
    const x = W.x * ts, y = W.y * ts, r = W.r * ts;
    g.save(); g.translate(x, y);
    if (W.superT > 0 && (W.superT > 3 || Math.sin(now * 18) > -.2)) {   // супер-прыжок — золотой ободок со стрелками
      g.strokeStyle = '#ffd21f'; g.lineWidth = Math.max(2.5, r * .2); g.beginPath(); g.arc(0, 0, r * 1.12, 0, 7); g.stroke();
      g.strokeStyle = '#7a4a00'; g.lineWidth = Math.max(1, r * .05); g.beginPath(); g.arc(0, 0, r * 1.23, 0, 7); g.stroke();
    }
    const sp = Math.hypot(W.vx, W.vy), a = Math.atan2(W.vy, W.vx), st = Math.min(.12, sp * .006) - W.squash;
    g.rotate(a); g.scale(1 + st, 1 - st); g.rotate(-a);
    const gr = g.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r);
    gr.addColorStop(0, '#ff8f7a'); gr.addColorStop(.4, '#ee2a20'); gr.addColorStop(1, W.big ? '#8a0a0a' : '#a30e0e');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
    g.save(); g.clip(); g.rotate(W.rot);            // полоса — видно, как катится
    g.strokeStyle = 'rgba(110,4,8,.55)'; g.lineWidth = r * .13; g.beginPath(); g.ellipse(0, 0, r * .36, r, 0, 0, 7); g.stroke();
    g.restore();
    g.strokeStyle = '#4e0404'; g.lineWidth = Math.max(1.4, ts * .05); g.beginPath(); g.arc(0, 0, r - g.lineWidth / 2, 0, 7); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(-r * .38, -r * .44, r * .2, r * .12, -.7, 0, 7); g.fill();
    g.restore();
  }

  /* ── рельеф одного куска ── */
  function drawChunk(W, kx, ky) {
    const L = W.L, px = Math.ceil(CHUNK * ts * dpr);
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const c0 = kx * CHUNK, r0 = ky * CHUNK;
    const at = (c, r) => (c - c0) * ts, atY = r => (r - r0) * ts;
    // заливка стен; за краем уровня — сплошная кладка: поле занимает весь экран, и вокруг уровня не пусто
    for (let r = r0 - 1; r < r0 + CHUNK + 1; r++) for (let c = c0 - 1; c < c0 + CHUNK + 1; c++) {
      const t = c < 0 || r < 0 || c >= L.w || r >= L.h ? T.BRICK : L.tiles[r * L.w + c];
      if (!BCore.isSolidT(t)) continue;
      const x = at(c), y = atY(r);
      if (TH.flat) { clsCell(g, L, t, c, r, x, y); continue; }
      const grd = g.createLinearGradient(0, y, 0, y + ts);
      if (t === T.RUBBER) { grd.addColorStop(0, TH.rubberA); grd.addColorStop(1, TH.rubberB); }
      else { grd.addColorStop(0, TH.brickA); grd.addColorStop(1, TH.brickB); }
      g.fillStyle = grd;
      g.beginPath();
      if (t === T.SL_R) { g.moveTo(x, y + ts); g.lineTo(x + ts, y); g.lineTo(x + ts, y + ts); }
      else if (t === T.SL_L) { g.moveTo(x, y); g.lineTo(x + ts, y + ts); g.lineTo(x, y + ts); }
      else if (t === T.CSL_R) { g.moveTo(x, y); g.lineTo(x + ts, y); g.lineTo(x + ts, y + ts); }
      else if (t === T.CSL_L) { g.moveTo(x, y); g.lineTo(x + ts, y); g.lineTo(x, y + ts); }
      else g.rect(x - 0.5, y - 0.5, ts + 1, ts + 1);
      g.fill();
      if (t === T.BRICK) {
        const dp = depthAt(L, c, r);                 // глубина массива — затемнение
        if (dp) { g.fillStyle = TH.depth[dp - 1]; g.fillRect(x - 0.5, y - 0.5, ts + 1, ts + 1); }
      }
      if (t === T.BRICK) {                          // кладка: тонкие швы
        g.strokeStyle = TH.seam; g.lineWidth = TH.seamW;
        g.beginPath(); g.moveTo(x, y + ts / 2); g.lineTo(x + ts, y + ts / 2);
        const o = Math.abs(r % 2) * ts / 2; g.moveTo(x + o + ts / 4, y); g.lineTo(x + o + ts / 4, y + ts / 2); g.moveTo(x + (o + ts * 3 / 4) % ts, y + ts / 2); g.lineTo(x + (o + ts * 3 / 4) % ts, y + ts);
        g.stroke();
      } else if (t === T.RUBBER) {                  // резина: мягкие «подушки»
        g.fillStyle = 'rgba(255,255,255,.16)';
        roundRect(g, x + ts * .1, y + ts * .12, ts * .8, ts * .3, ts * .14); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = Math.max(1, ts * .05);
        g.beginPath(); g.moveTo(x + ts * .14, y + ts * .64); g.lineTo(x + ts * .86, y + ts * .64); g.stroke();
      }
    }
    if (TH.flat) clsEdges(g, W, c0, r0, at, atY);
    // открытые рёбра — неоновая линия
    const list = [];
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (!TH.flat) for (let r = r0 - 1; r < r0 + CHUNK + 1; r++) for (let c = c0 - 1; c < c0 + CHUNK + 1; c++) {
      if (c < 0 || r < 0 || c >= L.w || r >= L.h) continue;
      const t = L.tiles[r * L.w + c];
      if (!BCore.isSolidT(t)) continue;
      list.length = 0; W.edges(c, r, t, list);
      for (const e of list) {
        const rub = t === T.RUBBER;
        g.strokeStyle = rub ? TH.rubberEdge : TH.edge;
        const glow = rub ? TH.rubberGlow : TH.edgeGlow;
        g.shadowColor = glow || 'transparent'; g.shadowBlur = glow ? ts * .35 : 0; g.lineWidth = Math.max(1.5, ts * TH.edgeW);
        g.beginPath(); g.moveTo(at(e[0]), atY(e[1])); g.lineTo(at(e[2]), atY(e[3])); g.stroke();
      }
    }
    g.restore();
    // шипы
    for (let r = r0; r < r0 + CHUNK; r++) for (let c = c0; c < c0 + CHUNK; c++) {
      if (c < 0 || r < 0 || c >= L.w || r >= L.h) continue;
      const t = L.tiles[r * L.w + c];
      if (!BCore.isSpikeT(t)) continue;
      (TH.flat ? clsSpikes : drawSpikes)(g, t, at(c), atY(r));
    }
    return cv;
  }
  function drawSpikes(g, t, x, y) {
    g.save();
    g.translate(x + ts / 2, y + ts / 2);
    g.rotate(t === T.SP_U ? 0 : t === T.SP_D ? Math.PI : t === T.SP_L ? -Math.PI / 2 : Math.PI / 2);
    if (TH.spikeGlow) { g.shadowColor = TH.spikeGlow; g.shadowBlur = ts * .3; }
    const grd = g.createLinearGradient(0, ts / 2, 0, -ts * .3);
    grd.addColorStop(0, TH.spikeA); grd.addColorStop(1, TH.spikeB);
    g.fillStyle = grd;
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const x0 = -ts / 2 + ts * (k / 3), x1 = x0 + ts / 3;
      g.moveTo(x0 + ts * .02, ts / 2); g.lineTo((x0 + x1) / 2, -ts * .32 + (k === 1 ? -ts * .06 : 0)); g.lineTo(x1 - ts * .02, ts / 2);
    }
    g.fill();
    g.restore();
  }

  // кольцо «лёжа», чьи столбики ушли в стены (узкая труба), рисуется по ширине проёма
  function fitRings(L) {
    for (const rg of L.rings) {
      if (rg.vert || rg.span !== undefined) continue;
      const r = Math.floor(rg.y), solid = c => c < 0 || c >= L.w || BCore.isSolidT(L.tiles[r * L.w + c]);
      const c0 = Math.floor(rg.x), c1 = Math.floor(rg.x + rg.len);
      let a = rg.x, b = rg.x + rg.len;
      if (solid(c0)) a = c0 + 1;
      if (solid(c1)) b = c1;
      rg.span = Math.max(0.6, Math.min(rg.len, b - a + 0.16));
    }
  }

  function setTheme(name) {
    const n = THEMES[name] ? name : 'neon';
    if (n !== themeName) { themeName = n; TH = THEMES[n]; chunks.clear(); skyKey = ''; }
  }

  function setScale(tileSize, ratio) {
    if (Math.abs(tileSize - ts) > 0.01 || ratio !== dpr) { ts = tileSize; dpr = ratio; chunks.clear(); }
  }
  function resetChunks() { chunks.clear(); }
  // открылась дверь — перерисовать только куски рядом с ней (рёбра соседних стен меняются)
  function resetAround(c0, r0, c1, r1) {
    for (let ky = Math.floor((r0 - 1) / CHUNK); ky <= Math.floor((r1 + 1) / CHUNK); ky++)
      for (let kx = Math.floor((c0 - 1) / CHUNK); kx <= Math.floor((c1 + 1) / CHUNK); kx++) chunks.delete(kx + ',' + ky);
  }

  /* ── кадр ── */
  // cam: { x, y } — левый верхний угол вида в клетках; vw, vh — размер вида в клетках
  function frame(g, W, cam, vw, vh, now, fx) {
    const L = W.L;
    if (!L.ringsFitted) { fitRings(L); L.ringsFitted = true; }
    g.save();
    g.scale(dpr, dpr);
    // фон
    if (TH.flat) clsSky(g, cam, vw, vh);
    else { g.fillStyle = TH.bg; g.fillRect(0, 0, vw * ts, vh * ts); }
    if (TH.grid) drawBackdrop(g, cam, vw, vh, now);
    g.translate(-cam.x * ts, -cam.y * ts);
    const c0 = Math.floor(cam.x), c1 = Math.ceil(cam.x + vw), r0 = Math.floor(cam.y), r1 = Math.ceil(cam.y + vh);
    // вода (позади)
    drawWater(g, W, c0, c1, r0, r1, now, false);
    // рельеф
    for (let ky = Math.floor(r0 / CHUNK); ky <= Math.floor((r1 - 1) / CHUNK); ky++) for (let kx = Math.floor(c0 / CHUNK); kx <= Math.floor((c1 - 1) / CHUNK); kx++) {
      const key = kx + ',' + ky;
      let cv = chunks.get(key);
      if (!cv) { cv = drawChunk(W, kx, ky); chunks.set(key, cv); }
      g.drawImage(cv, kx * CHUNK * ts, ky * CHUNK * ts, CHUNK * ts, CHUNK * ts);
    }
    drawDoor(g, W, now);
    // предметы
    L.checks.forEach((ch, k) => drawCheck(g, ch, now, W.checkOn === k));
    L.items.forEach((it, k) => { if (it.pad || !W.itemTaken[k]) drawItem(g, it, now); });
    L.rings.forEach((rg, k) => drawRing(g, rg, now, 'back', W.ringDone[k]));
    for (const j of L.jacks) { const [jx, jy] = W.jackPos(j); drawJack(g, jx, jy, now); }
    if (W.dead <= 0 && !W.won && !W.over) drawBall(g, W, now);
    L.rings.forEach((rg, k) => drawRing(g, rg, now, 'front', W.ringDone[k]));
    // вода (поверх мяча — полупрозрачная гладь)
    drawWater(g, W, c0, c1, r0, r1, now, true);
    fx.draw(g, ts);
    g.restore();
  }

  function drawBackdrop(g, cam, vw, vh, now) {
    // медленная сетка «вдали» (параллакс)
    const step = ts * 2, ox = -((cam.x * ts * 0.3) % step), oy = -((cam.y * ts * 0.3) % step);
    g.strokeStyle = TH.grid; g.lineWidth = 1;
    g.beginPath();
    for (let x = ox; x < vw * ts; x += step) { g.moveTo(x, 0); g.lineTo(x, vh * ts); }
    for (let y = oy; y < vh * ts; y += step) { g.moveTo(0, y); g.lineTo(vw * ts, y); }
    g.stroke();
  }

  function drawWater(g, W, c0, c1, r0, r1, now, top) {
    const L = W.L;
    for (let r = Math.max(0, r0); r < Math.min(L.h, r1 + 1); r++) for (let c = Math.max(0, c0); c < Math.min(L.w, c1 + 1); c++) {
      if (!L.water[r * L.w + c]) continue;
      const x = c * ts, y = r * ts, up = r > 0 ? (r - 1) * L.w + c : -1, surf = up >= 0 && !L.water[up] && !BCore.isSolidT(L.tiles[up]);   // гладь — только под воздухом
      if (!top) {
        g.fillStyle = TH.water || 'rgba(30,120,220,.42)';
        if (surf) {
          g.beginPath(); g.moveTo(x, y + ts);
          for (let k = 0; k <= 4; k++) { const xx = x + ts * k / 4; g.lineTo(xx, y + ts * .12 + Math.sin(now * 2.6 + xx / ts * 1.7) * ts * .06); }
          g.lineTo(x + ts, y + ts); g.closePath(); g.fill();
        } else g.fillRect(x, y, ts, ts);
      } else if (surf) {
        g.strokeStyle = TH.waterTop || '#ffffff'; g.lineWidth = Math.max(1, ts * .05);
        g.beginPath();
        for (let k = 0; k <= 4; k++) { const xx = x + ts * k / 4, yy = y + ts * .12 + Math.sin(now * 2.6 + xx / ts * 1.7) * ts * .06; k ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }
        g.stroke();
      } else {
        g.fillStyle = TH.waterDeep || 'rgba(20,80,200,.14)'; g.fillRect(x, y, ts, ts);
      }
    }
  }

  function drawRing(g, rg, now, half, done) {
    if (TH.flat) return clsRing(g, rg, half, done);
    const col = done ? TH.ringDone : TH.ring;
    const L = rg.len * ts, th = rg.big ? .14 : .12;
    g.save();
    g.lineWidth = Math.max(2, ts * th);
    g.strokeStyle = col;
    if (!done) { g.shadowColor = TH.ringGlow; g.shadowBlur = ts * .35; }
    if (rg.vert) {
      const cx = rg.x * ts, cy = (rg.y + rg.len / 2) * ts, rx = ts * (rg.big ? .32 : .24), ry = L / 2;
      g.beginPath();
      if (half === 'back') g.ellipse(cx, cy, rx, ry, 0, Math.PI / 2, Math.PI * 1.5);
      else g.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2, Math.PI / 2);
      g.stroke();
    } else {
      const cx = (rg.x + rg.len / 2) * ts, cy = rg.y * ts, rx = (rg.span || rg.len) * ts / 2, ry = ts * (rg.big ? .3 : .22);
      g.beginPath();
      if (half === 'back') g.ellipse(cx, cy, rx, ry, 0, Math.PI, Math.PI * 2);
      else g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
      g.stroke();
    }
    g.restore();
  }

  function drawCheck(g, ch, now, on) {
    if (TH.flat) return clsCheck(g, ch, now, on);
    const x = ch.x * ts, y = ch.y * ts + Math.sin(now * 2.2 + ch.x) * ts * .06, s = ts * .3;
    g.save();
    g.translate(x, y);
    g.scale(Math.cos(now * 2.4 + ch.x) * .35 + .65, 1);
    g.shadowColor = on ? 'rgba(255,214,10,.9)' : 'rgba(0,229,255,.8)'; g.shadowBlur = ts * (on ? .6 : .35);
    const grd = g.createLinearGradient(0, -s * 1.4, 0, s * 1.4);
    grd.addColorStop(0, '#fff'); grd.addColorStop(1, on ? TH.checkOn : TH.check);
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(0, -s * 1.4); g.lineTo(s, 0); g.lineTo(0, s * 1.4); g.lineTo(-s, 0); g.closePath(); g.fill();
    g.restore();
  }

  function drawItem(g, it, now) {
    if (TH.flat && (it.pad ? it.k === 'big' || it.k === 'small' || it.k === 'super' : it.k === 'life')) return clsItem(g, it, now);
    const x = it.x * ts, y = it.y * ts;
    g.save();
    if (it.k === 'life') {
      // кристальный шар: стеклянная сфера с бликом — жизнь и очки
      const yy = y + Math.sin(now * 3 + it.x) * ts * .07, r = ts * .27;
      g.shadowColor = 'rgba(140,200,255,.95)'; g.shadowBlur = ts * .45;
      const grd = g.createRadialGradient(x - r * .35, yy - r * .4, r * .08, x, yy, r);
      grd.addColorStop(0, '#ffffff'); grd.addColorStop(.45, '#bfe3ff'); grd.addColorStop(1, '#4f8dff');
      g.fillStyle = grd; g.beginPath(); g.arc(x, yy, r, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = Math.max(1, ts * .03);
      g.beginPath(); g.arc(x, yy, r * .72, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
      // искорка
      const tw = (Math.sin(now * 4 + it.x * 3) + 1) / 2, sx = x + r * .45, sy = yy - r * .55, sl = ts * (.06 + .07 * tw);
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(1, ts * .035);
      g.beginPath(); g.moveTo(sx - sl, sy); g.lineTo(sx + sl, sy); g.moveTo(sx, sy - sl); g.lineTo(sx, sy + sl); g.stroke();
    } else if (it.k === 'big' || it.k === 'small') {
      // насос — зелёный столбик с жёлтым шаром (+); сдуватель — розовый столбик с белым шаром (−)
      const big = it.k === 'big', col = big ? '#51f58b' : '#ff4dd2', colD = big ? '#1f9e57' : '#a8238a';
      const by = y + ts * .5, pulse = 1 + Math.sin(now * 4 + it.x) * .07;
      g.shadowColor = col; g.shadowBlur = ts * .35;
      g.fillStyle = 'rgba(255,255,255,.2)'; roundRect(g, x - ts * .34, by - ts * .1, ts * .68, ts * .1, ts * .04); g.fill();
      const pg = g.createLinearGradient(x - ts * .12, 0, x + ts * .12, 0);
      pg.addColorStop(0, colD); pg.addColorStop(.5, col); pg.addColorStop(1, colD);
      g.fillStyle = pg; roundRect(g, x - ts * .11, by - ts * .5, ts * .22, ts * .42, ts * .05); g.fill();
      const br = ts * .2 * pulse, bcy = by - ts * .62;
      const bg = g.createRadialGradient(x - br * .35, bcy - br * .35, br * .1, x, bcy, br);
      if (big) { bg.addColorStop(0, '#fff6b0'); bg.addColorStop(1, '#ffc300'); g.shadowColor = 'rgba(255,214,10,.9)'; }
      else { bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#ffb3ec'); g.shadowColor = 'rgba(255,77,210,.9)'; }
      g.fillStyle = bg; g.beginPath(); g.arc(x, bcy, br, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0; g.strokeStyle = big ? '#5a3d00' : '#8a1070'; g.lineWidth = Math.max(1.4, ts * .055); g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - ts * .09, bcy); g.lineTo(x + ts * .09, bcy);
      if (big) { g.moveTo(x, bcy - ts * .09); g.lineTo(x, bcy + ts * .09); }
      g.stroke();
    } else if (it.k === 'super') {
      // кристалл супер-прыжка: фиолетовый самоцвет со стрелками вверх и искрами
      const yy = y + Math.sin(now * 2.6 + it.x) * ts * .08, s = ts * .34;
      g.shadowColor = 'rgba(199,125,255,.95)'; g.shadowBlur = ts * .55;
      const grd = g.createLinearGradient(x, yy - s * 1.2, x, yy + s * 1.2);
      grd.addColorStop(0, '#f3e1ff'); grd.addColorStop(.5, '#c77dff'); grd.addColorStop(1, '#6a2bd9');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(x, yy - s * 1.25); g.lineTo(x + s * .9, yy - s * .35); g.lineTo(x + s * .62, yy + s * 1.05);
      g.lineTo(x - s * .62, yy + s * 1.05); g.lineTo(x - s * .9, yy - s * .35); g.closePath(); g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = Math.max(1, ts * .025);
      g.beginPath(); g.moveTo(x - s * .9, yy - s * .35); g.lineTo(x + s * .9, yy - s * .35); g.moveTo(x, yy - s * 1.25); g.lineTo(x, yy + s * 1.05); g.stroke();
      g.strokeStyle = '#ffd60a'; g.lineWidth = Math.max(1.5, ts * .07); g.lineCap = 'round'; g.lineJoin = 'round';
      g.shadowColor = 'rgba(255,214,10,.9)'; g.shadowBlur = ts * .2;
      for (const o of [.18, -.12]) { g.beginPath(); g.moveTo(x - s * .42, yy + s * (o + .3)); g.lineTo(x, yy + s * (o - .12)); g.lineTo(x + s * .42, yy + s * (o + .3)); g.stroke(); }
      for (let k = 0; k < 3; k++) {
        const t = (now * .9 + k / 3 + it.x * .13) % 1, px = x + Math.sin(k * 2.1 + it.x) * s * .9, py = yy + s * 1.1 - t * s * 3;
        g.globalAlpha = 1 - t; g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, Math.max(1, ts * .035), 0, Math.PI * 2); g.fill();
      }
    } else {
      // коробка: ускорение (жёлтая »), антигравитация (фиолетовая ⇅), обычная тяжесть (голубая ↓) — в уровнях не используются
      const sp = it.k === 'speed', nm = it.k === 'norm', col = sp ? '#ffd60a' : nm ? '#00e5ff' : '#c77dff', s = ts * .62, yy = y + Math.sin(now * 3 + it.x) * ts * .05;
      g.shadowColor = col; g.shadowBlur = ts * .4;
      g.fillStyle = col; roundRect(g, x - s / 2, yy - s / 2, s, s, ts * .1); g.fill();
      g.shadowBlur = 0; g.strokeStyle = '#041018'; g.lineWidth = Math.max(1.5, ts * .07); g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      if (sp) { for (const o of [-.1, .06]) { g.moveTo(x + ts * (o - .06), yy - ts * .12); g.lineTo(x + ts * (o + .06), yy); g.lineTo(x + ts * (o - .06), yy + ts * .12); } }
      else if (nm) { g.moveTo(x, yy - ts * .14); g.lineTo(x, yy + ts * .12); g.moveTo(x - ts * .1, yy + ts * .02); g.lineTo(x, yy + ts * .12); g.lineTo(x + ts * .1, yy + ts * .02); g.moveTo(x - ts * .14, yy + ts * .17); g.lineTo(x + ts * .14, yy + ts * .17); }
      else { g.moveTo(x - ts * .08, yy + ts * .13); g.lineTo(x - ts * .08, yy - ts * .13); g.lineTo(x - ts * .15, yy - ts * .06); g.moveTo(x + ts * .08, yy - ts * .13); g.lineTo(x + ts * .08, yy + ts * .13); g.lineTo(x + ts * .15, yy + ts * .06); }
      g.stroke();
    }
    g.restore();
  }

  // джек — крестообразная колючка: 4 длинных и 4 коротких шипа, медленно вращается
  function drawJack(g, jx, jy, now) {
    if (TH.flat) return clsJack(g, jx, jy, now);
    const x = jx * ts, y = jy * ts, R = ts * .5;
    g.save();
    g.translate(x, y);
    g.rotate(now * 1.3 + jx * .7);
    g.shadowColor = TH.jackGlow; g.shadowBlur = ts * .35;
    for (let k = 0; k < 8; k++) {
      const long = k % 2 === 0, L = long ? R : R * .62, w = long ? ts * .13 : ts * .1;
      const grd = g.createLinearGradient(0, 0, L, 0);
      grd.addColorStop(0, TH.jack[0]); grd.addColorStop(.6, TH.jack[1]); grd.addColorStop(1, TH.jack[2]);
      g.fillStyle = grd;
      g.beginPath(); g.moveTo(0, -w); g.lineTo(L, 0); g.lineTo(0, w); g.closePath(); g.fill();
      g.rotate(Math.PI / 4);
    }
    g.shadowBlur = 0;
    const cg = g.createRadialGradient(-ts * .06, -ts * .06, ts * .02, 0, 0, ts * .2);
    cg.addColorStop(0, TH.jackCore[0]); cg.addColorStop(.5, TH.jackCore[1]); cg.addColorStop(1, TH.jackCore[2]);
    g.fillStyle = cg; g.beginPath(); g.arc(0, 0, ts * .19, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  function drawDoor(g, W, now) {
    if (TH.flat) return clsDoor(g, W, now);
    const d = W.L.door, x = d.c * ts, y = d.r * ts, w = d.w * ts, h = d.h * ts, open = W.ringsLeft === 0;
    g.save();
    if (open) {
      // мерцающий портал
      const fl = .75 + Math.sin(now * 9) * .12 + Math.sin(now * 23) * .06;
      g.shadowColor = 'rgba(0,229,255,.9)'; g.shadowBlur = ts * .8;
      const grd = g.createLinearGradient(x, y, x, y + h);
      grd.addColorStop(0, `rgba(0,229,255,${fl})`); grd.addColorStop(1, `rgba(255,77,210,${fl * .75})`);
      g.fillStyle = grd; roundRect(g, x + ts * .08, y + ts * .04, w - ts * .16, h - ts * .04, ts * .35); g.fill();
      g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const t = (now * .8 + k / 3) % 1;
        g.globalAlpha = 1 - t;
        g.beginPath(); g.ellipse(x + w / 2, y + h * .55, w * .38 * t, h * .42 * t, 0, 0, Math.PI * 2); g.stroke();
      }
    } else {
      g.fillStyle = 'rgba(140,150,190,.18)'; roundRect(g, x + ts * .08, y + ts * .04, w - ts * .16, h - ts * .04, ts * .3); g.fill();
      g.strokeStyle = 'rgba(160,170,210,.75)'; g.lineWidth = Math.max(1.5, ts * .07);
      roundRect(g, x + ts * .08, y + ts * .04, w - ts * .16, h - ts * .04, ts * .3); g.stroke();
      g.beginPath();
      for (let k = 1; k < 3; k++) { g.moveTo(x + w * k / 3, y + ts * .2); g.lineTo(x + w * k / 3, y + h - ts * .05); }
      g.stroke();
      // число оставшихся колец
      g.fillStyle = '#ffd60a'; g.font = `${Math.round(ts * .36)}px 'Russo One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
      g.fillText(String(W.ringsLeft), x + w / 2, y + h * .42);
    }
    g.restore();
  }

  function drawBall(g, W, now) {
    if (TH.flat) return clsBall(g, W, now);
    const x = W.x * ts, y = W.y * ts, r = W.r * ts, cols = W.big ? COL.ballBig : COL.ball;
    g.save();
    g.translate(x, y);
    // супер-прыжок: золотое сияние и искры (в последние 3 с мигает)
    if (W.superT > 0 && (W.superT > 3 || Math.sin(now * 18) > -0.2)) {
      g.save();
      const halo = g.createRadialGradient(0, 0, r * .9, 0, 0, r * 1.75);
      halo.addColorStop(0, 'rgba(255,214,10,.45)'); halo.addColorStop(1, 'rgba(199,125,255,0)');
      g.fillStyle = halo; g.beginPath(); g.arc(0, 0, r * 1.75, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff6b0';
      for (let k = 0; k < 4; k++) {
        const t = (now * 1.6 + k / 4) % 1, a = k * 1.7 + now;
        g.globalAlpha = 1 - t;
        g.beginPath(); g.arc(Math.cos(a) * r * 1.1, r * .6 - t * r * 2.2, Math.max(1, r * .1), 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    // сплющивание при ударе и вытягивание в полёте
    const sp = Math.hypot(W.vx, W.vy), a = Math.atan2(W.vy, W.vx);
    const st = Math.min(0.12, sp * 0.006) - W.squash;
    g.rotate(a); g.scale(1 + st, 1 - st); g.rotate(-a);
    g.shadowColor = W.superT > 0 ? 'rgba(255,214,10,.9)' : 'rgba(255,93,125,.85)';
    g.shadowBlur = r * .9;
    const grd = g.createRadialGradient(-r * .35, -r * .4, r * .08, 0, 0, r);
    grd.addColorStop(0, cols[0]); grd.addColorStop(.55, cols[1]); grd.addColorStop(1, cols[2]);
    g.fillStyle = grd;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0;
    // полоска — видно, как катится
    g.save();
    g.beginPath(); g.arc(0, 0, r * .98, 0, Math.PI * 2); g.clip();
    g.rotate(W.rot);
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = r * .16;
    g.beginPath(); g.ellipse(0, 0, r * .32, r, 0, 0, Math.PI * 2); g.stroke();
    g.restore();
    // блик
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath(); g.ellipse(-r * .36, -r * .42, r * .22, r * .13, -0.6, 0, Math.PI * 2); g.fill();
    // ускорение / антигравитация — кольцо вокруг
    if (W.speedT > 0 || W.gravT > 0) {
      g.strokeStyle = W.gravT > 0 ? 'rgba(199,125,255,.85)' : 'rgba(255,214,10,.85)';
      g.lineWidth = Math.max(1.5, r * .1);
      g.setLineDash([r * .3, r * .25]); g.lineDashOffset = -now * 30;
      g.beginPath(); g.arc(0, 0, r * 1.25, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  /* ── Частицы ── */
  function Fx() {
    const ps = [];
    return {
      burst(x, y, col, n, sp, life) {
        for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, v = sp * (0.4 + Math.random() * 0.8); ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: life * (0.6 + Math.random() * 0.6), col, g: 6 }); }
      },
      text(x, y, s, col) { ps.push({ x, y, vx: 0, vy: -1.4, t: 0, life: 0.9, col, txt: s, g: 0 }); },
      update(dt) {
        for (let k = ps.length - 1; k >= 0; k--) {
          const p = ps[k]; p.t += dt;
          if (p.t >= p.life) { ps.splice(k, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
        }
      },
      draw(g, ts) {
        g.save();
        for (const p of ps) {
          const k = 1 - p.t / p.life;
          g.globalAlpha = k;
          if (p.txt) {
            g.fillStyle = p.col; g.font = `${Math.round(ts * .42)}px 'Russo One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.shadowColor = TH.textShadow || p.col; g.shadowBlur = TH.textShadow ? 3 : 8;
            if (TH.flat) { g.shadowBlur = 0; g.strokeStyle = '#16213c'; g.lineWidth = ts * .13; g.lineJoin = 'round'; g.strokeText(p.txt, p.x * ts, p.y * ts); }
            g.fillText(p.txt, p.x * ts, p.y * ts);
          } else {
            g.fillStyle = p.col; if (!TH.flat) { g.shadowColor = p.col; g.shadowBlur = 6; }
            g.beginPath(); g.arc(p.x * ts, p.y * ts, Math.max(1, ts * .07 * k + 1), 0, Math.PI * 2); g.fill();
          }
        }
        g.restore();
      },
      clear() { ps.length = 0; }
    };
  }

  // весь уровень одной картинкой (превью и проверка уровней)
  function wholeLevel(W, tileSize) {
    const save = ts; ts = tileSize; chunks.clear();
    const cv = document.createElement('canvas'); cv.width = W.L.w * ts; cv.height = W.L.h * ts;
    const g = cv.getContext('2d');
    const keepDpr = dpr; dpr = 1;
    frame(g, W, { x: 0, y: 0 }, W.L.w, W.L.h, 0, Fx());
    dpr = keepDpr; ts = save; chunks.clear();
    return cv;
  }

  return { setScale, setTheme, resetChunks, resetAround, frame, Fx, wholeLevel, get ts() { return ts; }, get theme() { return themeName; } };
})();
