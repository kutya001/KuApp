'use strict';
/* ═══════════════════════════════════════════════════════════════
 * Картинки для режима «Картинка»: сюжеты рисуются кодом на canvas (без внешних файлов).
 * Здесь — неоновые; дневные, для оригинальной графики, — в art-paint.js.
 * Рисунок задаётся сюжетом и зерном — сохранённая партия восстанавливает ту же картинку.
 * Каждый сюжет несимметричен и меняет цвет и по горизонтали, и по вертикали, чтобы кусочки
 * различались между собой.
 * ═════════════════════════════════════════════════════════════ */
const Art = (() => {
  const C = { cyan: '#00e5ff', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b', red: '#ff5d7d', blue: '#5b8cff', orange: '#ff9f43', pink: '#ff4dd2' };
  const TAU = Math.PI * 2;
  const pick = (R, a) => a[Math.floor(R() * a.length)];
  const lin = (ctx, x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const rad = (ctx, x, y, r0, r1, stops) => { const g = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  let GS = 1;                                  // масштаб рисунка: shadowBlur не подчиняется трансформации холста
  const glow = (ctx, color, blur) => { ctx.shadowColor = color; ctx.shadowBlur = blur * GS; };
  const noGlow = ctx => { ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; };
  function stars(ctx, S, R, count, yMax, big) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < count; i++) {
      const x = R() * S, y = R() * yMax, r = S * (0.0012 + R() * R() * (big ? 0.005 : 0.003));
      ctx.globalAlpha = 0.35 + R() * 0.65;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // мягкий цветной оттенок по диагонали — соседние кусочки одного ряда отличаются цветом
  function tint(ctx, S, a, b, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = lin(ctx, 0, 0, S, S * 0.6, [[0, a], [0.5, 'rgba(0,0,0,0)'], [1, b]]);
    ctx.fillRect(0, 0, S, S);
    ctx.globalAlpha = 1;
  }
  const layer = S => { const c = document.createElement('canvas'); c.width = c.height = Math.ceil(S); return c; };

  /* ── Закат: солнце с прорезями, горы, пальма, сетка до горизонта ── */
  function sunset(ctx, S, R) {
    const hz = S * (0.6 + R() * 0.04), warm = R() < 0.5;
    ctx.fillStyle = lin(ctx, 0, 0, 0, hz, [[0, '#07041f'], [0.42, '#26094d'], [0.78, warm ? '#86206e' : '#3b1d8f'], [1, warm ? '#ff6a7f' : '#ff4dd2']]);
    ctx.fillRect(0, 0, S, hz);
    tint(ctx, S, 'rgba(0,229,255,.55)', 'rgba(255,159,67,.55)', 0.28);
    stars(ctx, S, R, 110, hz * 0.62, true);
    // луна-серп в верхнем углу
    const mx = S * (R() < 0.5 ? 0.16 + R() * 0.1 : 0.74 + R() * 0.1), my = S * (0.1 + R() * 0.08), mr = S * 0.045;
    glow(ctx, '#fff6c8', S * 0.03); ctx.fillStyle = '#fff1b8';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill(); noGlow(ctx);
    ctx.fillStyle = '#120737'; ctx.beginPath(); ctx.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.9, 0, TAU); ctx.fill();
    // солнце с горизонтальными прорезями — на отдельном слое
    const sr = S * (0.19 + R() * 0.03), sx = S * (0.5 + (R() - 0.5) * 0.18), sy = hz - sr * 0.62;
    const L = layer(S * GS), lc = L.getContext('2d');
    lc.scale(GS, GS);
    lc.fillStyle = lin(lc, 0, sy - sr, 0, sy + sr, [[0, '#fff27a'], [0.45, '#ffb347'], [1, '#ff3fa4']]);
    lc.beginPath(); lc.arc(sx, sy, sr, 0, TAU); lc.fill();
    lc.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 6; k++) { const y = sy + sr * (0.02 + k * 0.17); lc.fillRect(sx - sr, y, sr * 2, sr * (0.03 + k * 0.024)); }
    glow(ctx, '#ff7ac8', S * 0.06); ctx.drawImage(L, 0, 0, S, S); noGlow(ctx);
    // горы в два слоя
    for (const [base, hmax, fill, line] of [[hz, S * 0.17, '#2b0f5c', C.purple], [hz, S * 0.1, '#14072f', C.cyan]]) {
      ctx.beginPath(); ctx.moveTo(0, base);
      let x = 0;
      while (x < S) { const w = S * (0.06 + R() * 0.12); ctx.lineTo(x + w / 2, base - hmax * (0.35 + R() * 0.65)); x += w; ctx.lineTo(Math.min(S, x), base - hmax * R() * 0.25); }
      ctx.lineTo(S, base); ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      glow(ctx, line, S * 0.015); ctx.strokeStyle = line; ctx.lineWidth = S * 0.004; ctx.stroke(); noGlow(ctx);
    }
    // земля и перспективная сетка
    ctx.fillStyle = lin(ctx, 0, hz, 0, S, [[0, '#2a0749'], [1, '#05010f']]);
    ctx.fillRect(0, hz, S, S - hz);
    ctx.save(); ctx.beginPath(); ctx.rect(0, hz, S, S - hz); ctx.clip();
    glow(ctx, C.pink, S * 0.012); ctx.strokeStyle = warm ? C.pink : C.cyan; ctx.lineWidth = S * 0.0035;
    for (let k = 1; k <= 9; k++) { const t = k / 9, y = hz + (S - hz) * t * t; ctx.globalAlpha = 0.35 + 0.65 * t; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
    ctx.globalAlpha = 1;
    const vx = sx;
    for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(vx + i * S * 0.012, hz); ctx.lineTo(vx + i * S * 0.16, S); ctx.stroke(); }
    noGlow(ctx); ctx.restore();
    // пальма у одного края
    const left = sx > S * 0.5, px = left ? S * (0.08 + R() * 0.08) : S * (0.84 + R() * 0.08), py = S * 0.98, top = S * (0.3 + R() * 0.08);
    const lean = (left ? 1 : -1) * S * 0.07;
    ctx.strokeStyle = '#0b0420'; ctx.lineCap = 'round';
    ctx.lineWidth = S * 0.022; ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + lean * 1.4, (py + top) / 2, px + lean, top); ctx.stroke();
    const tx = px + lean, ty = top;
    for (let f = 0; f < 7; f++) {
      const a = -Math.PI / 2 + (f - 3) * 0.55 + (R() - 0.5) * 0.2, len = S * (0.13 + R() * 0.06);
      const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.55 + len * 0.35;
      ctx.lineWidth = S * 0.012;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.6 - S * 0.03, ex, ey); ctx.stroke();
    }
    glow(ctx, C.pink, S * 0.02); ctx.strokeStyle = 'rgba(255,77,210,.55)'; ctx.lineWidth = S * 0.003;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + lean * 1.4, (py + top) / 2, px + lean, top); ctx.stroke(); noGlow(ctx);
    ctx.lineCap = 'butt';
  }

  /* ── Ночной город: луна, два ряда домов с окнами, неоновые вывески, отражения ── */
  function city(ctx, S, R) {
    const street = S * 0.8;
    ctx.fillStyle = lin(ctx, 0, 0, 0, street, [[0, '#040822'], [0.55, '#1d0c4a'], [1, '#5a1a72']]);
    ctx.fillRect(0, 0, S, street);
    tint(ctx, S, 'rgba(91,140,255,.6)', 'rgba(255,77,210,.6)', 0.25);
    stars(ctx, S, R, 70, S * 0.4, false);
    const mx = S * (0.15 + R() * 0.7), my = S * (0.12 + R() * 0.08), mr = S * 0.07;
    ctx.fillStyle = rad(ctx, mx, my, mr * 0.5, mr * 3.2, [[0, 'rgba(255,240,200,.35)'], [1, 'rgba(255,240,200,0)']]);
    ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    ctx.fillStyle = '#fff4cf'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(200,180,140,.25)';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(mx + (R() - 0.5) * mr, my + (R() - 0.5) * mr, mr * (0.12 + R() * 0.15), 0, TAU); ctx.fill(); }
    // дальний ряд — силуэты
    let x = -S * 0.02;
    while (x < S) {
      const w = S * (0.05 + R() * 0.08), h = S * (0.22 + R() * 0.3);
      ctx.fillStyle = '#26124f'; ctx.fillRect(x, street - h, w, h);
      if (R() < 0.3) { ctx.fillRect(x + w * 0.4, street - h - S * 0.05, w * 0.12, S * 0.05); }
      x += w + S * 0.004;
    }
    // ближний ряд — дома с окнами и вывесками
    x = -S * 0.03;
    const colors = [C.yellow, C.cyan, C.pink, C.orange, C.purple];
    while (x < S) {
      const w = S * (0.09 + R() * 0.1), h = S * (0.18 + R() * 0.42), top = street - h, edge = pick(R, colors);
      ctx.fillStyle = lin(ctx, x, top, x + w, street, [[0, '#170b36'], [1, '#0a0620']]);
      ctx.fillRect(x, top, w, h);
      glow(ctx, edge, S * 0.012); ctx.strokeStyle = edge; ctx.lineWidth = S * 0.003;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w, top); ctx.stroke(); noGlow(ctx);
      const cols = Math.max(2, Math.round(w / (S * 0.022))), rows = Math.max(2, Math.round(h / (S * 0.03)));
      const cw = w / cols, rh = h / rows, lit = 0.25 + R() * 0.45, wc = pick(R, [C.yellow, C.yellow, C.cyan, '#ffe7a3']);
      for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
        ctx.fillStyle = R() < lit ? wc : 'rgba(255,255,255,.05)';
        ctx.globalAlpha = 0.55 + R() * 0.45;
        ctx.fillRect(x + c * cw + cw * 0.25, top + r * rh, cw * 0.5, rh * 0.45);
      }
      ctx.globalAlpha = 1;
      if (R() < 0.45 && h > S * 0.25) {         // вертикальная неоновая вывеска
        const sxp = x + (R() < 0.5 ? -S * 0.012 : w - S * 0.012), sy = top + h * (0.1 + R() * 0.3), sc = pick(R, [C.pink, C.cyan, C.green, C.red]);
        glow(ctx, sc, S * 0.03); ctx.fillStyle = sc; ctx.fillRect(sxp, sy, S * 0.024, h * 0.3); noGlow(ctx);
        ctx.fillStyle = 'rgba(10,6,32,.55)';
        for (let k = 0; k < 4; k++) ctx.fillRect(sxp + S * 0.006, sy + h * 0.3 * (0.08 + k * 0.23), S * 0.012, h * 0.3 * 0.1);
      }
      x += w + S * 0.006;
    }
    // улица: асфальт, отражения окон, разметка
    ctx.fillStyle = lin(ctx, 0, street, 0, S, [[0, '#120a2e'], [1, '#04020f']]);
    ctx.fillRect(0, street, S, S - street);
    for (let i = 0; i < 26; i++) {
      const rx = R() * S, rc = pick(R, colors);
      ctx.fillStyle = lin(ctx, 0, street, 0, S, [[0, rc], [1, 'rgba(0,0,0,0)']]);
      ctx.globalAlpha = 0.18 + R() * 0.2; ctx.fillRect(rx, street, S * (0.006 + R() * 0.012), (S - street) * (0.4 + R() * 0.6));
    }
    ctx.globalAlpha = 1;
    glow(ctx, C.cyan, S * 0.015); ctx.strokeStyle = C.cyan; ctx.lineWidth = S * 0.004;
    ctx.beginPath(); ctx.moveTo(0, street + S * 0.004); ctx.lineTo(S, street + S * 0.004); ctx.stroke();
    ctx.strokeStyle = C.yellow; ctx.setLineDash([S * 0.04, S * 0.035]); ctx.lineWidth = S * 0.006;
    ctx.beginPath(); ctx.moveTo(0, S * 0.91); ctx.lineTo(S, S * 0.91); ctx.stroke(); ctx.setLineDash([]); noGlow(ctx);
  }

  /* ── Волны: слои синусоид с градиентом и светящимся гребнем, светило и искры ── */
  function waves(ctx, S, R) {
    ctx.fillStyle = lin(ctx, 0, 0, S * 0.3, S, [[0, '#050628'], [0.5, '#1a0a48'], [1, '#2a0a3f']]);
    ctx.fillRect(0, 0, S, S);
    tint(ctx, S, 'rgba(81,245,139,.45)', 'rgba(255,77,210,.5)', 0.22);
    stars(ctx, S, R, 60, S * 0.3, false);
    const ox = S * (0.2 + R() * 0.6), oy = S * (0.16 + R() * 0.06), orr = S * 0.11;
    ctx.fillStyle = rad(ctx, ox, oy, orr * 0.3, orr * 2.6, [[0, 'rgba(255,214,10,.45)'], [1, 'rgba(255,214,10,0)']]);
    ctx.fillRect(0, 0, S, S * 0.6);
    ctx.fillStyle = lin(ctx, 0, oy - orr, 0, oy + orr, [[0, '#fff7b0'], [1, '#ff9f43']]);
    ctx.beginPath(); ctx.arc(ox, oy, orr, 0, TAU); ctx.fill();
    const pairs = [[C.cyan, C.blue], [C.blue, C.purple], [C.purple, C.pink], [C.pink, C.red], [C.orange, C.pink], [C.green, C.cyan], [C.cyan, C.purple], [C.yellow, C.orange]];
    const off = Math.floor(R() * pairs.length), K = 8;
    for (let k = 0; k < K; k++) {
      const y0 = S * (0.3 + k * 0.088), A = S * (0.025 + R() * 0.035), f1 = TAU * (1 + R() * 1.8) / S, f2 = TAU * (2.5 + R() * 3) / S, p1 = R() * TAU, p2 = R() * TAU;
      const [a, b] = pairs[(k + off) % pairs.length];
      const yAt = x => y0 + A * Math.sin(f1 * x + p1) + A * 0.35 * Math.sin(f2 * x + p2);
      ctx.beginPath(); ctx.moveTo(0, S); ctx.lineTo(0, yAt(0));
      for (let xx = 0; xx <= S; xx += S / 90) ctx.lineTo(xx, yAt(xx));
      ctx.lineTo(S, S); ctx.closePath();
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = lin(ctx, 0, 0, S, 0, [[0, a], [1, b]]); ctx.fill();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = lin(ctx, 0, y0 - A, 0, y0 + S * 0.16, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(4,2,20,.9)']]); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(0, yAt(0));
      for (let xx = 0; xx <= S; xx += S / 90) ctx.lineTo(xx, yAt(xx));
      glow(ctx, a, S * 0.02); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = S * 0.003; ctx.stroke(); noGlow(ctx);
    }
    for (let i = 0; i < 40; i++) {
      const x = R() * S, y = S * (0.3 + R() * 0.7), r = S * (0.002 + R() * 0.004);
      glow(ctx, '#fff', S * 0.01); ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    noGlow(ctx);
  }

  /* ── Космос: туманности, звёзды, планета с кольцом, луна, комета ── */
  function space(ctx, S, R) {
    ctx.fillStyle = lin(ctx, 0, 0, S, S, [[0, '#070726'], [1, '#02020e']]);
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'lighter';
    const neb = [C.pink, C.purple, C.cyan, C.blue, C.orange, C.green];
    for (let i = 0; i < 9; i++) {
      const x = S * (0.1 + R() * 0.8), y = S * (0.1 + R() * 0.8), r = S * (0.18 + R() * 0.3), c = neb[(i + Math.floor(R() * 2)) % neb.length];
      ctx.globalAlpha = 0.16 + R() * 0.16;
      ctx.fillStyle = rad(ctx, x, y, 0, r, [[0, c], [1, 'rgba(0,0,0,0)']]);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    stars(ctx, S, R, 220, S, true);
    for (let i = 0; i < 7; i++) {                // яркие звёзды с лучами
      const x = R() * S, y = R() * S, l = S * (0.015 + R() * 0.02);
      glow(ctx, '#fff', S * 0.015); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = S * 0.0025;
      ctx.beginPath(); ctx.moveTo(x - l, y); ctx.lineTo(x + l, y); ctx.moveTo(x, y - l); ctx.lineTo(x, y + l); ctx.stroke();
    }
    noGlow(ctx);
    // планета с кольцом
    const px = S * (0.3 + R() * 0.4), py = S * (0.35 + R() * 0.3), pr = S * (0.15 + R() * 0.05), tilt = -0.35 + R() * 0.25;
    const ring = (front) => {
      ctx.save(); ctx.translate(px, py); ctx.rotate(tilt);
      ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.75, pr * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
      glow(ctx, C.yellow, S * 0.02); ctx.strokeStyle = 'rgba(255,214,10,.85)'; ctx.lineWidth = S * 0.014; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,159,67,.7)'; ctx.lineWidth = S * 0.005;
      ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.5, pr * 0.34, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.stroke();
      noGlow(ctx); ctx.restore();
    };
    ring(false);
    glow(ctx, C.purple, S * 0.05);
    ctx.fillStyle = rad(ctx, px - pr * 0.4, py - pr * 0.4, pr * 0.1, pr * 1.2, [[0, '#9fd8ff'], [0.45, C.blue], [0.8, '#5a2a9e'], [1, '#1a0b3a']]);
    ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill(); noGlow(ctx);
    ctx.save(); ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.clip();
    ctx.globalAlpha = 0.35; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = S * 0.01;
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.ellipse(px, py + k * pr * 0.32, pr * 1.1, pr * 0.08, tilt, 0, TAU); ctx.stroke(); }
    ctx.restore(); ctx.globalAlpha = 1;
    ring(true);
    // луна и комета
    const ang = R() * TAU, mx = px + Math.cos(ang) * pr * 2.4, my = py + Math.sin(ang) * pr * 2.1, mr = pr * 0.28;
    ctx.fillStyle = rad(ctx, mx - mr * 0.3, my - mr * 0.3, 0, mr * 1.1, [[0, '#ffe0f4'], [1, C.pink]]);
    glow(ctx, C.pink, S * 0.03); ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill(); noGlow(ctx);
    const cx = S * (0.1 + R() * 0.25), cy = S * (0.75 + R() * 0.15), ca = -0.6 - R() * 0.3, cl = S * 0.32;
    ctx.strokeStyle = lin(ctx, cx, cy, cx - Math.cos(ca) * cl, cy - Math.sin(ca) * cl, [[0, 'rgba(0,229,255,.95)'], [1, 'rgba(0,229,255,0)']]);
    ctx.lineWidth = S * 0.012; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - Math.cos(ca) * cl, cy - Math.sin(ca) * cl); ctx.stroke(); ctx.lineCap = 'butt';
    glow(ctx, C.cyan, S * 0.03); ctx.fillStyle = '#e8fdff'; ctx.beginPath(); ctx.arc(cx, cy, S * 0.012, 0, TAU); ctx.fill(); noGlow(ctx);
  }

  /* ── Мозаика: низкополигональная сетка с плавным переходом четырёх цветов по углам ── */
  function mosaic(ctx, S, R) {
    const sets = [[C.cyan, C.purple, C.yellow, C.pink], [C.green, C.cyan, C.orange, C.purple], [C.blue, C.pink, C.cyan, C.yellow], [C.purple, C.orange, C.blue, C.green]];
    const [tl, tr, bl, br] = pick(R, sets).map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const colAt = (x, y, j) => {
      const u = Math.min(1, Math.max(0, x / S)), v = Math.min(1, Math.max(0, y / S)), out = [];
      for (let i = 0; i < 3; i++) out.push((tl[i] * (1 - u) + tr[i] * u) * (1 - v) + (bl[i] * (1 - u) + br[i] * u) * v);
      const k = 0.62 + j * 0.5;                    // яркость треугольника
      return `rgb(${out.map(c => Math.round(Math.min(255, c * k))).join(',')})`;
    };
    const G = 9, cell = S / G, P = [];
    for (let r = 0; r <= G; r++) { P.push([]); for (let c = 0; c <= G; c++) {
      const edgeX = c === 0 || c === G, edgeY = r === 0 || r === G;
      P[r].push([c * cell + (edgeX ? 0 : (R() - 0.5) * cell * 0.7), r * cell + (edgeY ? 0 : (R() - 0.5) * cell * 0.7)]);
    } }
    ctx.lineJoin = 'round';
    for (let r = 0; r < G; r++) for (let c = 0; c < G; c++) {
      const a = P[r][c], b = P[r][c + 1], d = P[r + 1][c], e = P[r + 1][c + 1];
      const tris = R() < 0.5 ? [[a, b, e], [a, e, d]] : [[a, b, d], [b, e, d]];
      for (const t of tris) {
        const cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
        ctx.beginPath(); ctx.moveTo(t[0][0], t[0][1]); ctx.lineTo(t[1][0], t[1][1]); ctx.lineTo(t[2][0], t[2][1]); ctx.closePath();
        ctx.fillStyle = colAt(cx, cy, R()); ctx.fill();
        ctx.strokeStyle = 'rgba(8,6,30,.35)'; ctx.lineWidth = S * 0.0025; ctx.stroke();
      }
    }
    // несколько светящихся рёбер и узлов
    glow(ctx, '#fff', S * 0.02); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = S * 0.003;
    for (let i = 0; i < 14; i++) {
      const r = 1 + Math.floor(R() * (G - 1)), c = 1 + Math.floor(R() * (G - 1)), [x, y] = P[r][c], [x2, y2] = P[r + (R() < 0.5 ? 1 : 0)][c + 1];
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, S * 0.006, 0, TAU); ctx.fill();
    }
    noGlow(ctx);
  }

  /* ── Фигуры: неоновые контуры (круги, треугольники, зигзаги, плюсы) на цветном фоне с точками ── */
  function shapes(ctx, S, R) {
    ctx.fillStyle = lin(ctx, 0, 0, S, S, [[0, '#1b0846'], [0.5, '#0a0b2e'], [1, '#2a0a3a']]);
    ctx.fillRect(0, 0, S, S);
    const blobs = [C.cyan, C.pink, C.yellow, C.purple, C.green, C.blue];
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const x = S * ((i % 3) * 0.35 + 0.15 + (R() - 0.5) * 0.15), y = S * (Math.floor(i / 3) * 0.5 + 0.25 + (R() - 0.5) * 0.2), r = S * (0.25 + R() * 0.15);
      ctx.globalAlpha = 0.2; ctx.fillStyle = rad(ctx, x, y, 0, r, [[0, blobs[i]], [1, 'rgba(0,0,0,0)']]);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    for (let y = S * 0.03; y < S; y += S * 0.045) for (let x = S * 0.03; x < S; x += S * 0.045) { ctx.beginPath(); ctx.arc(x, y, S * 0.0025, 0, TAU); ctx.fill(); }
    // по одной фигуре в каждой клетке сетки 3×3 (со сдвигом) — у каждого края поля что-то своё
    const kinds = ['circle', 'tri', 'square', 'zig', 'plus', 'ring', 'tri', 'circle', 'wave'];
    const cols = [C.cyan, C.pink, C.yellow, C.green, C.orange, C.purple, C.red, C.blue, C.cyan];
    const order = kinds.map((k, i) => i).sort(() => R() - 0.5);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      const k = kinds[order[i]], col = cols[(order[i] + i) % cols.length];
      const x = S * ((i % 3) / 3 + 1 / 6 + (R() - 0.5) * 0.12), y = S * (Math.floor(i / 3) / 3 + 1 / 6 + (R() - 0.5) * 0.12), s = S * (0.09 + R() * 0.05), a = R() * TAU;
      glow(ctx, col, S * 0.025); ctx.strokeStyle = col; ctx.lineWidth = S * (0.012 + R() * 0.008);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath();
      if (k === 'circle') ctx.arc(0, 0, s, 0, TAU);
      else if (k === 'ring') { ctx.arc(0, 0, s, 0, TAU); ctx.moveTo(s * 0.55, 0); ctx.arc(0, 0, s * 0.55, 0, TAU); }
      else if (k === 'tri') { for (let j = 0; j < 3; j++) { const t = j * TAU / 3; ctx[j ? 'lineTo' : 'moveTo'](Math.cos(t) * s * 1.15, Math.sin(t) * s * 1.15); } ctx.closePath(); }
      else if (k === 'square') ctx.rect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7);
      else if (k === 'zig') { ctx.moveTo(-s * 1.2, s * 0.3); for (let j = 1; j <= 5; j++) ctx.lineTo(-s * 1.2 + j * s * 0.48, j % 2 ? -s * 0.3 : s * 0.3); }
      else if (k === 'plus') { ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.moveTo(0, -s); ctx.lineTo(0, s); }
      else { ctx.moveTo(-s * 1.2, 0); for (let j = 0; j <= 24; j++) ctx.lineTo(-s * 1.2 + j * s * 0.1, Math.sin(j / 24 * TAU * 1.5) * s * 0.35); }
      ctx.stroke(); ctx.restore();
    }
    noGlow(ctx);
    for (let i = 0; i < 26; i++) {                 // мелкие кружки и крестики
      const x = R() * S, y = R() * S, col = pick(R, cols), s = S * (0.008 + R() * 0.012);
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = S * 0.004;
      if (R() < 0.5) { ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke(); }
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  }

  const LIST = [
    { id: 'sunset', name: 'Закат', draw: sunset },
    { id: 'city', name: 'Город', draw: city },
    { id: 'waves', name: 'Волны', draw: waves },
    { id: 'space', name: 'Космос', draw: space },
    { id: 'mosaic', name: 'Мозаика', draw: mosaic },
    { id: 'shapes', name: 'Фигуры', draw: shapes }
  ];
  const byId = id => LIST.find(a => a.id === id) || null;

  // Нарисовать сюжет id с зерном seed на холсте размера px×px (кэш — последние несколько картинок)
  const cache = new Map();
  const isNeon = () => !!window.KuTheme && KuTheme.art() === 'neon';
  function render(id, seed, px) {
    px = Math.max(16, Math.round(px));
    const neon = isNeon(), key = (neon ? 'n:' : 'o:') + id + ':' + seed + ':' + px;
    if (cache.has(key)) return cache.get(key);
    const art = byId(id) || LIST[0], c = layer(px), ctx = c.getContext('2d');
    // рисуем в «эталонном» размере 600, масштабируя — пропорции сюжета не зависят от размера экрана
    const S = 600;
    GS = px / S;
    ctx.save(); ctx.scale(GS, GS);
    try { (neon ? art.draw : ArtPaint[art.id])(ctx, S, F15.rng(seed)); } catch (e) { ctx.fillStyle = '#1a0b45'; ctx.fillRect(0, 0, S, S); }
    ctx.restore();
    // большой рисунок (для поля) в памяти держим один — прежний (другой размер или сюжет) выбрасываем
    if (px > 300) for (const [k, c2] of cache) if (c2.width > 300) cache.delete(k);
    cache.set(key, c);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    return c;
  }
  return { LIST, byId, render, isNeon };
})();
