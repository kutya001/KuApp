'use strict';
/* Тогуз коргоол: как выглядит доска. Вытянутые лунки у каждого игрока, посередине два казана; коргоолы — каменные шарики, число — у края лунки.
 * Board.layout(место) → размеры; Board.hole(номер), Board.kazan(игрок) — где что; flip — чья сторона снизу. Всё рисуется кодом, оба вида: original и neon. */
const Board = (() => {
  let V = null, flip = 0; const TINT = ['#f6ecd6', '#efe0c2', '#e6cfa6', '#f2e6cf', '#dcc193'], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const canvas = (w, h, draw) => { const r = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'); c.width = Math.ceil(w * r); c.height = Math.ceil(h * r); const g = c.getContext('2d'); g.scale(r, r); draw(g); return c; };

  /** Самый крупный шарик не больше max, чтобы n штук легли в один слой на поле w×h. */
  const fill = (w, h, n, max) => { let d = max; while (d > 7 && Math.floor(w / d) * Math.floor(h / d) < n) d -= .25; return d; };
  /** Размеры: стоя лунки длинные, лёжа — короче; казаны во всю ширину. */
  function layout(a) {
    const w = Math.min(a.w - 8, 1120), f = clamp(w * .018, 7, 18), cell = (w - 2 * f) / 9, hw = cell - Math.max(3, cell * .1), nh = clamp(cell * .36, 21, 30), gap = clamp(a.h * .012, 4, 12), room = a.h - 8, kz = clamp(room * .115, 38, 84);
    const hh = Math.min((room - 2 * f - 2 * nh - 3 * gap - 2 * kz) / 2, hw * 4.2), h = 2 * f + 2 * nh + 3 * gap + 2 * kz + 2 * hh, x = a.x + (a.w - w) / 2, y = a.y + (a.h - h) / 2, d = fill(hw - 3, hh - hw * .3, 10, Math.min((hw - 5) / 2, 30));
    V = { x, y, w, h, f, cell, hw, hh, nh, gap, kz, d, top: y + f + nh, low: y + f + nh + hh + 3 * gap + 2 * kz, k0: y + f + nh + hh + gap, r: Math.min(hw * .42, hh * .42) };
    // места коргоолов в лунке: от середины к краям, потом второй слой
    const cols = Math.max(2, Math.floor((hw - 3) / d)), rows = Math.max(2, Math.floor((hh - hw * .3) / d)), l = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) l.push([(c - (cols - 1) / 2) * d, (r - (rows - 1) / 2) * d]); V.slots = l.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]) || p[1] - q[1] || p[0] - q[0]);
    V.tall = kz >= 56; V.nx = V.tall ? 10 : clamp(w * .15, 108, 150); V.num = clamp(kz * .5, 22, 38); const kx = V.tall ? 10 : V.nx + 6, top = V.tall ? 24 : 5, kh = kz - top - 5, kw = w - 2 * f - kx - V.num * 2 - 10; V.kd = fill(kw, kh, 82, Math.min(d, kh / 2, 20)); const kr = Math.max(1, Math.floor(kh / V.kd)), kc = Math.max(1, Math.floor(kw / V.kd)); V.kl = { x: kx, y: top + (kh - kr * V.kd) / 2, kr, kc };
    V.wood = canvas(w, h, wood); V.st = TINT.map(t => canvas(d * 1.3, d * 1.3, g => stone(g, d * .65, d * .62, d * .47, t))); V.ks = TINT.map(t => canvas(V.kd * 1.3, V.kd * 1.3, g => stone(g, V.kd * .65, V.kd * .62, V.kd * .47, t))); return V;
  }
  const col = i => { const q = (i - flip * 9 + 18) % 18; return q < 9 ? [q, 1] : [17 - q, 0]; };                    // лунка → столбец и ряд на экране (1 — снизу)
  /** Место лунки: { x, y — середина, top, low } и казана игрока s. */
  const hole = i => { const [c, r] = col(i); return { x: V.x + V.f + (c + .5) * V.cell, y: (r ? V.low : V.top) + V.hh / 2, r }; };
  const kazan = s => ({ x: V.x + V.f, y: V.k0 + (s === flip ? V.kz + V.gap : 0), w: V.w - 2 * V.f, h: V.kz });
  /** Какая лунка под пальцем: берём и число рядом с ней. −1 — мимо. */
  function at(x, y) { const c = Math.floor((x - V.x - V.f) / V.cell); if (c < 0 || c > 8) return -1; const r = y >= V.low - V.gap / 2 && y <= V.y + V.h ? 1 : y >= V.y && y <= V.top + V.hh + V.gap / 2 ? 0 : -1; return r < 0 ? -1 : ((r ? c : 17 - c) + flip * 9) % 18; }
  const wob = (i, k) => { const q = Math.sin(i * 12.99 + k * 78.23) * 43758.5; return q - Math.floor(q); };
  /** Где лежит k-й коргоол в лунке i (18, 19 — казаны первого и второго). */
  function slot(i, k) {
    if (i > 17) { const z = kazan(i - 18), L = V.kl, cap = L.kr * L.kc, lay = Math.floor(k / cap), q = k % cap; return [z.x + L.x + (Math.floor(q / L.kr) + .5 + lay * .4) * V.kd + (wob(i, k) - .5) * 1.5, z.y + L.y + (q % L.kr + .5) * V.kd]; }
    const h = hole(i), n = V.slots.length, lay = Math.floor(k / n), s = V.slots[k % n]; return [h.x + s[0] + (wob(i, k) - .5) * V.d * .16 + lay % 3 * V.d * .22, h.y + s[1] + (wob(k, i) - .5) * V.d * .16 - lay % 3 * V.d * .3];
  }
  const pebble = (g, x, y, k, kaz, z = 1) => { const im = (kaz ? V.ks : V.st)[k % TINT.length], q = (kaz ? V.kd : V.d) * 1.3 * z; g.drawImage(im, x - q / 2, y - q / 2, q, q); };

  /* ── Рисунок ── */
  function stone(g, x, y, r, tint) {
    if (K.neon) { g.beginPath(); g.arc(x, y, r * .8, 0, 7); g.fillStyle = '#123f52'; g.fill(); g.lineWidth = Math.max(1.4, r * .24); g.strokeStyle = '#7df9ff'; g.shadowColor = '#7df9ff'; g.shadowBlur = r * .5; g.stroke(); return; }
    g.beginPath(); g.arc(x + r * .08, y + r * .2, r, 0, 7); g.fillStyle = 'rgba(20,8,2,.5)'; g.fill(); const q = g.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r * 1.05); q.addColorStop(0, '#fffdf6'); q.addColorStop(.35, tint); q.addColorStop(.8, K.mix(tint, -.2)); q.addColorStop(1, K.mix(tint, -.45)); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = q; g.fill();
  }
  function grain(g, w, h, r, color, gap) { g.strokeStyle = color; for (let i = r() * gap; i < h + gap; i += gap * (.5 + r() * .9)) { const a = r() * 6, k = gap * .2; g.lineWidth = .6 + r() * 1.3; g.beginPath(); for (let j = 0; j <= 14; j++) { const yy = i + Math.sin(a + j * .5) * k; j ? g.lineTo(w * j / 14, yy) : g.moveTo(0, yy); } g.stroke(); } }
  /** «Кочкор мүйүз» — бараний рог, главный завиток кыргызского узора. */
  function horn(g, x, y, s, up = 1) {
    g.beginPath(); for (const q of [-1, 1]) { g.moveTo(x, y + s * .5 * up); g.bezierCurveTo(x, y - s * .2 * up, x + q * s * .25, y - s * .5 * up, x + q * s * .55, y - s * .36 * up); g.bezierCurveTo(x + q * s * .88, y - s * .2 * up, x + q * s * .76, y + s * .18 * up, x + q * s * .5, y + s * .12 * up); g.bezierCurveTo(x + q * s * .32, y + s * .06 * up, x + q * s * .36, y - s * .14 * up, x + q * s * .52, y - s * .1 * up); } g.stroke();
  }
  /** Вырезанная лунка: тёмное дно, светлый нижний край. */
  function pit(g, x, y, w, h, r) {
    K.round(g, x, y, w, h, r); if (K.neon) { g.fillStyle = '#090d26'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(125,249,255,.4)'; g.stroke(); return; }
    const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, '#2c160a'); q.addColorStop(.25, '#45260f'); q.addColorStop(1, '#6b4022'); g.fillStyle = q; g.fill(); g.save(); g.clip(); K.round(g, x, y + Math.max(3, h * .05), w, h, r); g.strokeStyle = 'rgba(15,6,0,.35)'; g.lineWidth = Math.max(3, w * .08); K.round(g, x, y, w, h, r); g.stroke(); g.restore();
    K.round(g, x - .5, y, w + 1, h + 1, r); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,214,160,.28)'; g.stroke();
  }
  function wood(g) {
    const { w, h, f, cell, hw, hh, nh, gap, kz } = V, q = g.createLinearGradient(0, 0, w, h); if (K.neon) { q.addColorStop(0, '#1a1330'); q.addColorStop(1, '#0c1026'); } else { q.addColorStop(0, '#a5693a'); q.addColorStop(.5, '#8c5630'); q.addColorStop(1, '#744424'); }
    K.round(g, 0, 0, w, h, f * 1.6); g.fillStyle = q; g.fill(); g.save(); g.clip(); if (!K.neon) { grain(g, w, h, K.rnd(7), 'rgba(50,22,6,.17)', Math.max(14, h / 26)); grain(g, w, h, K.rnd(3), 'rgba(255,214,160,.07)', Math.max(20, h / 16)); } g.restore();
    K.round(g, 1.5, 1.5, w - 3, h - 3, f * 1.4); g.strokeStyle = K.neon ? '#ffb454' : 'rgba(255,218,165,.35)'; g.lineWidth = K.neon ? 2 : 1.5; g.stroke(); const y0 = f + nh, r = V.r;
    for (let i = 0; i < 9; i++) for (const y of [y0, y0 + hh + 3 * gap + 2 * kz]) pit(g, f + i * cell + (cell - hw) / 2, y, hw, hh, r);
    for (const n of [0, 1]) { const y = y0 + hh + gap + n * (kz + gap); pit(g, f, y, w - 2 * f, kz, Math.min(kz * .42, 26)); g.strokeStyle = K.neon ? 'rgba(255,180,84,.3)' : 'rgba(232,184,120,.22)'; g.lineWidth = Math.max(1.6, kz * .035); g.lineCap = 'round'; for (const k of w > kz * 4 + V.num * 5 ? [-1, 0, 1] : [0]) horn(g, w * .5 + k * kz * 1.5, y + kz * (V.tall ? .58 : .5), kz * (k ? .42 : .56), k ? -1 : 1); }
  }
  const ring = (g, i, color, w) => { const h = hole(i); K.round(g, h.x - V.hw / 2 - 1, h.y - V.hh / 2 - 1, V.hw + 2, V.hh + 2, V.r + 1); g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
  function cut(g, s, w, size) { g.font = `600 ${size}px Rubik,system-ui,sans-serif`; if (g.measureText(s).width <= w) return s; while (s && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
  /** Доска с коргоолами. a — что показывать (лунки, казаны, тузы), o: { names, turn, can — куда можно нажать, last: [откуда, куда], t }. */
  function draw(g, a, o) {
    g.drawImage(V.wood, V.x, V.y, V.w, V.h); const gold = K.neon ? '#ffe066' : '#ffd45e', ink = K.neon ? '#ffcf8f' : '#fff0d6', fs = clamp(V.cell * .4, 15, 22);
    for (let i = 0; i < 18; i++) {
      const h = hole(i), n = a[i], own = a[20] === i ? 0 : a[21] === i ? 1 : -1, ny = h.r ? V.low + V.hh + V.nh / 2 + 2 : V.top - V.nh / 2 - 1;
      if (own >= 0) {                                                 // туз: золотой край и узор на дне
        K.round(g, h.x - V.hw / 2, h.y - V.hh / 2, V.hw, V.hh, V.r); g.fillStyle = K.neon ? 'rgba(255,106,213,.2)' : 'rgba(214,150,44,.4)'; g.fill(); ring(g, i, K.neon ? '#ff6ad5' : '#f3bd4b', 3); g.strokeStyle = K.neon ? '#ff9be4' : '#ffdf94'; g.lineWidth = Math.max(2, V.hw * .06); g.lineCap = 'round'; horn(g, h.x, h.y, V.hw * .52, h.r ? 1 : -1); K.text(g, 'туз', h.x, ny, Math.min(fs, 16), ink); continue;
      }
      for (let k = 0; k < Math.min(n, V.slots.length * 3); k++) pebble(g, ...slot(i, k), k + i); K.text(g, n, h.x, ny, fs, n ? ink : K.neon ? 'rgba(255,207,143,.6)' : 'rgba(255,240,214,.68)', 'center', 700);
    }
    for (const s of [0, 1]) {
      const z = kazan(s), n = a[18 + s], on = o.turn === s, cap = V.kl.kr * V.kl.kc; if (on) { K.round(g, z.x, z.y, z.w, z.h, Math.min(z.h * .42, 26)); g.strokeStyle = gold; g.lineWidth = 2.5; g.stroke(); }
      for (let k = Math.max(0, n - cap * 3); k < n; k++) pebble(g, ...slot(18 + s, k), k, true); K.text(g, cut(g, o.names[s], V.tall ? V.w * .5 : V.nx - 12, 15), z.x + 14, z.y + (V.tall ? 15 : z.h / 2), 15, ink, 'left'); K.text(g, n, z.x + z.w - 12, z.y + z.h / 2 + 1, V.num, gold, 'right', 700);
    }
    if (o.last) o.last.forEach((i, n) => ring(g, i, n ? gold : K.neon ? 'rgba(255,224,102,.5)' : 'rgba(255,226,150,.55)', n ? 3 : 2));
    if (o.can) { g.globalAlpha = .55 + (K.calm ? 0 : .2 * Math.sin(o.t * 3)); for (const i of o.can) ring(g, i, K.neon ? '#7dffaf' : '#a9e07f', 2); g.globalAlpha = 1; }
  }
  /** Надпись-облачко у лунки: «+12», «туз». */
  function badge(g, i, text, color) { const h = hole(i), s = 17; g.font = `700 ${s}px Rubik,system-ui,sans-serif`; const w = Math.max(40, g.measureText(text).width + 18), x = clamp(h.x, V.x + w / 2, V.x + V.w - w / 2); K.round(g, x - w / 2, h.y - 16, w, 32, 16); g.fillStyle = color; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); K.text(g, text, x, h.y + 1, s, '#fff', 'center', 700); }
  return { layout, hole, kazan, at, slot, pebble, stone, horn, pit, grain, ring, draw, badge, canvas, get V() { return V; }, set flip(v) { flip = v; }, get flip() { return flip; } };
})();
