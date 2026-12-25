'use strict';
/* ═══════════════════════════════════════════════════════════════
 * «3D» · стол в перспективе поверх обычного движка PC.World.
 * Движок считает мяч на плоскости (как в «Классике»), здесь он только показан: поле переводится в метры стола,
 * высота берётся из PC.height. Зал, стол и сетка — из tennis-render.js (TR.kit).
 * Ракетка — платформа во всю ширину, которой движок ловит мяч: что видно, то и отбивает.
 * Вдвоём кадр делится пополам, и каждый видит стол со своей стороны.
 * ═════════════════════════════════════════════════════════════ */
const T3 = (() => {
  const { FW, FL, FACE, ARC, clamp } = PC, { L, HW } = TT, { rr, hexA } = Render, K = TR.kit, project = TR.project;
  const KX = 2 * HW / FW, KY = L / (FL / 2 - FACE[1]);         // метров в единице поля
  const RAIL = 0.24;                                           // высота прозрачных бортиков
  let ctx = null, cv = null, W = 360, H = 600, dpr = 1, views = [], key = '', hall = null, table = null, time = 0, shakeA = 0;
  const sparks = [], floats = [], marks = [], trails = new Map(), jab = [9, 9];
  let flashes = [], landed = '', figure = false;

  /* ── Раскладка: один кадр или два (stack — друг над другом, верхний перевёрнут; row — рядом) ── */
  function setLayout(w, h, ratio, o) {
    cv = document.getElementById('cv'); ctx = cv.getContext('2d'); dpr = ratio;
    w = Math.round(w); h = Math.round(h);
    cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    if (!o.duo) views = [{ side: 0, x: 0, y: 0, rot: false }];
    else if (w > h) views = [{ side: 0, x: 0, y: 0, rot: false }, { side: 1, x: Math.round(w / 2), y: 0, rot: false }];
    else views = [{ side: 1, x: 0, y: 0, rot: true }, { side: 0, x: 0, y: Math.round(h / 2), rot: false }];
    W = o.duo && w > h ? Math.floor(w / 2) : w; H = o.duo && w <= h ? Math.floor(h / 2) : h;
    // в высоком кадре смотрим круче — стол занимает больше места; на низком соперник не помещается, остаётся его ракетка
    const a = clamp((W / H - 0.6) / 0.9, 0, 1);
    figure = !o.duo && H >= 380;
    K.camera(W, H, dpr, {
      th: (47 - (figure ? 11 : 17) * a) * Math.PI / 180, D: 4.9 - 0.3 * a, side: [HW + 0.06, L + 0.05, RAIL],
      top: figure ? [-1.9, 0.9] : [-L, RAIL + 0.05], low: [L + 0.12, -0.08], head: figure ? 6 : 10, foot: o.touch && !o.duo ? Math.min(60, H * 0.09) : 8
    });
    key = '';
  }
  // поле → метры стола глазами игрока side: свой край всегда ближний
  const wx = (x, side) => (x - FW / 2) * KX * (side ? -1 : 1), wy = (y, side) => (y - FL / 2) * KY * (side ? -1 : 1);
  const near = () => project(0, L, ARC.face)[2] * KX;          // пикселей в единице поля у ближней ракетки
  // мышь: ракетка точно под курсором
  const mouseX = sx => FW / 2 + (sx - W / 2) / near();
  // палец: сдвиг по экрану → сдвиг ракетки в единицах поля
  const dragX = (dx, side) => dx / near() * (side === 1 && !views.find(v => v.side === 1).rot ? -1 : 1);
  // чья половина под пальцем (вдвоём)
  function sideAt(sx, sy) {
    if (views.length < 2) return 0;
    return views[0].rot ? (sy < cv.clientHeight / 2 ? 1 : 0) : (sx < cv.clientWidth / 2 ? 0 : 1);
  }

  /* ── Эффекты: тот же набор вызовов, что у Render, координаты — поля ── */
  function burst(x, y, color, n, spd, life) {
    const b = K.isClassic();
    for (let i = 0; i < n && sparks.length < 90; i++) {
      if (b && i % 3) continue;
      const a = Math.random() * 6.283, v = (0.3 + Math.random()) * (spd || 160) / 260;
      sparks.push({ x, y, z: 0.08, vx: Math.cos(a) * v / KX, vy: Math.sin(a) * v / KY, vz: 0.4 + Math.random() * 0.9, life: 1, d: 1 / ((life || 0.5) * (0.7 + 0.6 * Math.random())), color: b ? '#fff6dc' : color });
    }
  }
  const spray = (x, y, dir, color, n) => { jab[dir < 0 ? 0 : 1] = 0; burst(x, y, color, n, 170, 0.35); };
  function float(x, y, text, color, size) { floats.push({ x, y, text, color, size: size || 16, life: 1 }); }
  const shake = a => { shakeA = Math.max(shakeA, a); };
  const flash = side => { flashes.push({ side, life: 1 }); };
  function clear() { sparks.length = floats.length = marks.length = 0; trails.clear(); flashes = []; shakeA = 0; landed = ''; jab[0] = jab[1] = 9; key = ''; }
  function update(dt) {
    time += dt; jab[0] += dt; jab[1] += dt;
    for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vz -= 3.5 * dt; s.life -= s.d * dt; }
    for (const f of floats) f.life -= dt * 0.9;
    for (const m of marks) m.life -= dt * 1.7;
    for (const f of flashes) f.life -= dt * 2.2;
    for (const a of [sparks, floats, marks, flashes]) for (let i = a.length - 1; i >= 0; i--) if (a[i].life <= 0) a.splice(i, 1);
    shakeA *= Math.pow(0.002, dt); if (shakeA < 0.3) shakeA = 0;
  }
  // мяч стукнул о стол? — отметка на столе; звук добавит игра
  function bounce(w) {
    const b = w.balls[0];
    if (!b || !b.active || b.held >= 0 || PC.progress(b) < ARC.land) return false;
    const k = b.id + '/' + b.hits + (b.vy > 0);
    if (k === landed) return false;
    landed = k; marks.push({ x: b.x, y: b.y, life: 1 });
    return true;
  }

  /* ── Неподвижное: зал и стол с прозрачными бортиками ── */
  function rails(m) {
    const c = m.getContext('2d'), classic = K.isClassic();
    for (const s of [-1, 1]) {
      const x = s * (HW + 0.012), p = [[x, -L, 0], [x, L, 0], [x, L, RAIL], [x, -L, RAIL]];
      K.poly(c, p, classic ? 'rgba(225,240,250,.3)' : 'rgba(0,229,255,.07)');
      K.poly(c, [[x, -L, 0], [x, L, 0], [x, L, 0.03], [x, -L, 0.03]], classic ? '#b9824a' : 'rgba(0,229,255,.3)');
      c.save();
      if (!classic) { c.shadowColor = '#00e5ff'; c.shadowBlur = 10; }
      c.strokeStyle = classic ? '#ffffff' : '#00e5ff'; c.lineCap = 'round';
      const line = (a, b, w) => { const u = project(...a), v = project(...b); c.lineWidth = w; c.beginPath(); c.moveTo(u[0], u[1]); c.lineTo(v[0], v[1]); c.stroke(); };
      line([x, -L, RAIL], [x, L, RAIL], 2.6);
      for (const y of [-L, 0, L]) line([x, y, 0], [x, y, RAIL], y ? 2.4 : 1.4);
      c.restore();
    }
    return m;
  }
  /* ── Ракетка-платформа: брусок с накладкой у края стола ── */
  function platform(c, X, half, far, col, t) {
    const classic = K.isClassic(), hit = t < 0.05 ? t / 0.05 : t < 0.22 ? 1 - (t - 0.05) / 0.17 : 0, d = (far ? 1 : -1) * 0.035 * hit;
    const y0 = far ? -L + d : L + d, y1 = far ? y0 - 0.05 : y0 + 0.05, z0 = -0.012, z1 = 0.1;
    // тень на столе перед ракеткой
    K.quad(c, X - half * 0.96, X + half * 0.96, far ? y0 : y0 - 0.05, far ? y0 + 0.05 : y0, 0.001, 'rgba(0,12,35,.3)');
    const show = far ? y0 : y1, A = project(X - half, show, z1), B = project(X + half, show, z0), w = B[0] - A[0], h = B[1] - A[1], r = Math.min(h * 0.32, 9);
    if (!far) {                                                // ручка — к вам
      const u = project(X, y1, 0.045), v = project(X, y1 + 0.16, 0.0), k = u[2];
      c.lineCap = 'round'; c.strokeStyle = classic ? '#8d5828' : col; c.lineWidth = 0.05 * k; c.beginPath(); c.moveTo(u[0], u[1]); c.lineTo(v[0], v[1]); c.stroke();
      c.strokeStyle = classic ? '#c08a52' : '#0b1140'; c.lineWidth = 0.036 * k; c.stroke(); c.lineCap = 'butt';
    }
    if (!classic) { c.save(); c.shadowColor = col; c.shadowBlur = 16; }
    // верхняя грань: видно, что ракетка — брусок из фанеры с накладками
    K.poly(c, [[X - half * 0.97, y0, z1], [X + half * 0.97, y0, z1], [X + half * 0.97, y1, z1], [X - half * 0.97, y1, z1]], classic ? '#e8c692' : hexA(col, 0.9));
    if (classic) K.poly(c, [[X - half * 0.97, y0, z1], [X + half * 0.97, y0, z1], [X + half * 0.97, y0 + (y1 - y0) * 0.3, z1], [X - half * 0.97, y0 + (y1 - y0) * 0.3, z1]], '#2a2d33');
    const g = c.createLinearGradient(0, A[1], 0, B[1]);
    if (classic) { g.addColorStop(0, K.lighten(col)); g.addColorStop(0.6, col); g.addColorStop(1, Render.deep(col)); } else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, col); g.addColorStop(1, col); }
    c.fillStyle = g; rr(c, A[0], A[1], w, h, r); c.fill();
    if (!classic) c.restore();
    // светлая середина — удар прямо, края — вбок
    c.fillStyle = classic ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.75)';
    rr(c, A[0] + w / 2 - Math.max(1.2, w * 0.012), A[1] + h * 0.22, Math.max(2.4, w * 0.024), h * 0.5, 2); c.fill();
    if (classic) { c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 1; rr(c, A[0] + 2, A[1] + 2, w - 4, h - 4, Math.max(1, r - 2)); c.stroke(); }
  }
  // куда прилетит мяч: кольцо на столе (сжимается к отскоку) и метка у края — туда вести ракетку
  function landing(c, b, side) {
    const classic = K.isClassic(), col = classic ? '255,240,150' : '255,214,10', u = PC.progress(b);
    if (u > 1) return;
    const ly = PC.landY(b), end = side === 0 ? FACE[0] - PC.R : FACE[1] + PC.R;
    const x1 = wx(PC.xAt(b, ly), side), y1 = wy(ly, side), x2 = wx(PC.xAt(b, end), side);
    if (u < ARC.land) {
      const p = project(x1, y1, 0.002), r = (0.035 + 0.1 * (1 - Math.max(0, u) / ARC.land)) * p[2];
      c.strokeStyle = `rgba(${col},.95)`; c.lineWidth = 2.5; c.beginPath(); c.ellipse(p[0], p[1], r, r * 0.72, 0, 0, 7); c.stroke();
      c.fillStyle = `rgba(${col},.9)`; c.beginPath(); c.ellipse(p[0], p[1], 3.4, 2.4, 0, 0, 7); c.fill();
    }
    const q = project(x2, L - 0.06, 0.002), s = 0.045 * q[2];
    c.fillStyle = `rgba(${col},${0.65 + 0.3 * Math.sin(time * 9)})`;
    c.beginPath(); c.moveTo(q[0], q[1] + s * 0.7); c.lineTo(q[0] - s, q[1] - s * 0.6); c.lineTo(q[0] + s, q[1] - s * 0.6); c.fill();
  }
  function launchArrows(c, w, side) {
    const dir = (w.pt.server === side) ? -1 : 1;               // −1 — мяч полетит от нас
    c.strokeStyle = K.isClassic() ? '#ffffff' : '#ffd60a'; c.lineCap = c.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const y = dir * (0.22 + i * 0.15), a = project(-0.09, y - dir * 0.045, 0.002), b = project(0, y + dir * 0.03, 0.002), d = project(0.09, y - dir * 0.045, 0.002);
      c.globalAlpha = 0.25 + 0.65 * Math.max(0, Math.sin(time * 6 - i * 0.9)); c.lineWidth = Math.max(2.5, 0.022 * b[2]);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.stroke();
    }
    c.globalAlpha = 1; c.lineCap = 'butt';
  }
  function drawBall(c, w, b, x, y, side) {
    const classic = K.isClassic(), z = PC.height({ y, vy: b.vy, held: b.held }), p = project(wx(x, side), wy(y, side), z), r = Math.max(6, 0.036 * p[2]);
    const tr = trails.get(b.id) || [], n = tr.length / 3;
    for (let i = 1; i < n; i++) {
      const A = project(wx(tr[i * 3 - 3], side), wy(tr[i * 3 - 2], side), tr[i * 3 - 1]), B = project(wx(tr[i * 3], side), wy(tr[i * 3 + 1], side), tr[i * 3 + 2]), t = i / n;
      c.strokeStyle = classic ? `rgba(255,255,255,${0.42 * t})` : hexA(b.owner >= 0 ? Render.sideCol[b.owner] : '#eef2ff', 0.45 * t);
      c.lineWidth = r * 1.6 * t; c.lineCap = 'round'; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke();
    }
    c.lineCap = 'butt';
    if (classic) {
      const g = c.createRadialGradient(p[0] - r * 0.3, p[1] - r * 0.4, r * 0.1, p[0], p[1], r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#fdf3dc'); g.addColorStop(1, '#c9b48c'); c.fillStyle = g;
    } else { c.fillStyle = '#ffffff'; c.shadowColor = b.owner >= 0 ? Render.sideCol[b.owner] : '#ffffff'; c.shadowBlur = 18; }
    c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); c.shadowBlur = 0;
    if (classic) { c.strokeStyle = 'rgba(70,45,10,.45)'; c.lineWidth = 1; c.stroke(); }
  }
  function ballShadow(c, y, x, z, side) {
    const Y = wy(y, side); if (Math.abs(Y) > L) return;
    const p = project(wx(x, side), Y, 0.001), r = 0.032 * p[2] * (1 + z);
    c.fillStyle = K.isClassic() ? `rgba(5,16,40,${0.55 - z})` : `rgba(0,0,0,${0.7 - z})`;
    c.beginPath(); c.ellipse(p[0], p[1], r, r * 0.7, 0, 0, 7); c.fill();
  }

  /* ── Кадр одного игрока ── */
  function drawView(c, w, a, ui, v, sx, sy) {
    const side = v.side, col = Render.sideCol, me = w.pads[side], op = w.pads[1 - side], classic = K.isClassic();
    const at = p => p.px + (p.x - p.px) * a;
    c.save();
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.beginPath(); c.rect(v.x, v.y, W, H); c.clip();
    if (v.rot) c.setTransform(-dpr, 0, 0, -dpr, (v.x + W) * dpr, (v.y + H) * dpr); else c.setTransform(dpr, 0, 0, dpr, v.x * dpr, v.y * dpr);
    c.drawImage(hall, 0, 0, W, H);
    c.translate(sx, sy);
    const X1 = wx(at(op), side), half = op.w / 2 * KX;
    if (figure) K.drawOpponent(c, { pads: [null, { px: X1 - 0.27, x: X1 - 0.27, y: -1.6, swing: 9, hx: 0, pz: 0, z: 0 }], ball: { x: w.balls[0] ? wx(w.balls[0].x, side) : 0 } }, 1, col[1 - side], false);
    c.drawImage(table, 0, 0, W, H);
    for (const f of flashes) { const mine = f.side === side; K.quad(c, -HW, HW, mine ? 0 : -L, mine ? L : 0, 0.001, classic ? `rgba(255,250,215,${0.4 * f.life})` : hexA(col[1 - f.side], 0.4 * f.life)); }
    for (const m of marks) { const p = project(wx(m.x, side), wy(m.y, side), 0.002), r = (0.03 + 0.07 * (1 - m.life)) * p[2]; c.strokeStyle = `rgba(255,255,255,${0.85 * m.life})`; c.lineWidth = 2; c.beginPath(); c.ellipse(p[0], p[1], r, r * 0.72, 0, 0, 7); c.stroke(); }
    if (w.phase === 'serve') launchArrows(c, w, side);
    const b = w.balls.find(q => q.active), toMe = b && b.held < 0 && (side === 0 ? b.vy > 0 : b.vy < 0);
    if (toMe && ui.assist) landing(c, b, side);
    let bx = 0, by = 0, Y = 0;
    if (b) { bx = b.px + (b.x - b.px) * a; by = b.py + (b.y - b.py) * a; Y = wy(by, side); ballShadow(c, by, bx, PC.height({ y: by, vy: b.vy, held: b.held }), side); }
    // рука соперника держит платформу за ручку
    if (figure) {
      const B = K.body, skin = classic ? '#e8b48c' : '#141b50', s0 = project(B.x - 0.2, B.y, 0.54), s1 = project(X1 - 0.03, -L - 0.09, 0.05), k = s1[2];
      const mid = [(s0[0] + s1[0]) / 2 - 0.09 * k, (s0[1] + s1[1]) / 2];
      const arm = (wd, st) => { c.strokeStyle = st; c.lineWidth = wd * k; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(s0[0], s0[1]); c.lineTo(mid[0], mid[1]); c.lineTo(s1[0], s1[1]); c.stroke(); };
      if (!classic) arm(0.085, col[1 - side]);
      arm(0.066, skin); c.lineCap = 'butt';
    }
    if (b && Y < -L) drawBall(c, w, b, bx, by, side);
    platform(c, X1, half, true, col[1 - side], jab[1 - side]);
    if (b && Y >= -L && Y < 0) drawBall(c, w, b, bx, by, side);
    K.drawNet(c, {});
    platform(c, wx(at(me), side), me.w / 2 * KX, false, col[side], jab[side]);
    if (b && Y >= 0) drawBall(c, w, b, bx, by, side);
    for (const s of sparks) { const p = project(wx(s.x, side), wy(s.y, side), Math.max(0, s.z)); c.globalAlpha = clamp(s.life, 0, 1); c.fillStyle = s.color; c.beginPath(); c.arc(p[0], p[1], 1 + 1.8 * s.life, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    for (const f of floats) {
      const p = project(wx(f.x, side), wy(f.y, side), 0.2);
      c.globalAlpha = clamp(f.life * 1.6, 0, 1);
      K.label(c, clamp(p[0], 60, W - 60), clamp(p[1] - (1 - f.life) * 36, 24, H - 20), f.text, f.size + 2, f.color, classic ? 'rgba(20,30,45,.75)' : 'rgba(5,8,30,.85)');
    }
    c.globalAlpha = 1;
    if (views.length > 1) K.label(c, W / 2, 20, `${ui.scores[side]} : ${ui.scores[1 - side]}`, 22, '#ffffff', 'rgba(15,28,48,.7)');
    c.restore();
  }
  function draw(w, a, ui) {
    const c = ctx, k = [W, H, dpr, Render.art].join();
    if (k !== key) { key = k; hall = K.buildHall(); table = rails(K.buildTable('')); }
    const live = new Set();
    for (const b of w.balls) {
      live.add(b.id);
      let t = trails.get(b.id); if (!t || b.held >= 0) trails.set(b.id, t = []);
      if (b.held < 0) { const y = b.py + (b.y - b.py) * a; t.push(b.px + (b.x - b.px) * a, y, PC.height({ y, vy: b.vy, held: -1 })); if (t.length > 42) t.splice(0, 3); }
    }
    for (const id of trails.keys()) if (!live.has(id)) trails.delete(id);
    let sx = 0, sy = 0;
    if (shakeA && ui.shakeOn) { sx = (Math.random() * 2 - 1) * shakeA; sy = (Math.random() * 2 - 1) * shakeA; }
    for (const v of views) drawView(c, w, a, ui, v, sx, sy);
    if (views.length > 1) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = K.isClassic() ? '#ffffff' : '#0b0f30';
      if (views[0].rot) c.fillRect(0, H - 2, W, 4); else c.fillRect(W - 2, 0, 4, H);
    }
    Render.drawBanner(c, cv.width / dpr, cv.height / dpr, dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return { setLayout, draw, update, bounce, burst, spray, float, shake, flash, clear, mouseX, dragX, sideAt, near, get views() { return views; } };
})();
