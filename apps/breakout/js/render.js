'use strict';
/* ═══════════════════════════════════════════════════════════════
 * АРКАНОИД — отрисовка на канвасе (палитра набора ku-arcade) и эффекты.
 * Кирпичи кэшируются в отдельном слое и перерисовываются только при
 * изменениях; поверх каждый кадр — вспышки, блики серебра/золота,
 * пульс взрывных, мячи, ракетка, капсулы, враги, босс, частицы.
 * ═════════════════════════════════════════════════════════════ */
const Render = (function () {
  'use strict';
  const { LW, CW, CH, R, PAD_H, CAPS, COLORS, CAP_W, CAP_H, SHOT_R } = ACore;
  const PAL = { cyan: '#00e5ff', yellow: '#ffd60a', purple: '#c77dff', green: '#51f58b', red: '#ff5d7d', blue: '#5b8cff', orange: '#ff9f43', pink: '#ff4dd2', white: '#eef2ff', text: '#eef2ff', muted: '#8f9ac2' };
  const FONT_D = "'Russo One', 'Rubik', system-ui, sans-serif", FONT_B = "'Rubik', system-ui, sans-serif";

  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(a, b, t) { const A = hexRgb(a), B = hexRgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
  function shade(h, p) { return p >= 0 ? mix(h, '#ffffff', p) : mix(h, '#000000', -p); }
  function alpha(h, a) { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* ── Эффекты: искры, кольца, всплывающий текст, вспышка, тряска ── */
  function Fx() {
    this.parts = []; this.shards = []; this.rings = []; this.texts = []; this.flash = 0; this.shake = 0; this.calm = false;
  }
  Fx.prototype.clear = function () { this.parts.length = 0; this.shards.length = 0; this.rings.length = 0; this.texts.length = 0; this.flash = 0; this.shake = 0; };
  Fx.prototype.burst = function (x, y, col, n, sp, life) {
    if (this.parts.length > 420) n = Math.min(n, 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * (sp || 120);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: (life || 0.6) * (0.6 + Math.random() * 0.6), t: 0, col, sz: 1.5 + Math.random() * 3 });
    }
  };
  // осколки кирпича: куски w×h разлетаются и падают, вращаясь; (dx, dy) — откуда пришёл удар
  Fx.prototype.shatter = function (x, y, w, h, col, n, dy) {
    if (this.shards.length > 160) return;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      this.shards.push({ x: x + w * u, y: y + (Math.random() - 0.5) * h * 0.6, vx: u * 190 + (Math.random() - 0.5) * 70, vy: (dy || 0) + (Math.random() - 0.7) * 130,
        a: Math.random() * 0.6 - 0.3, va: (Math.random() - 0.5) * 16, w: w / n * (0.7 + Math.random() * 0.5), h: h * (0.35 + Math.random() * 0.4), t: 0, life: 0.55 + Math.random() * 0.4, col });
    }
  };
  Fx.prototype.drawShards = function (ctx) {
    for (const s of this.shards) {
      const k = 1 - s.t / s.life;
      ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.7); ctx.translate(s.x, s.y); ctx.rotate(s.a);
      ctx.fillStyle = s.col; ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-s.w / 2, -s.h / 2, s.w, 1.3);
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(-s.w / 2, s.h / 2 - 1.3, s.w, 1.3);
      ctx.restore();
    }
  };
  Fx.prototype.ring = function (x, y, col, r1, life, w) { this.rings.push({ x, y, col, r1, life: life || 0.45, t: 0, w: w || 3 }); };
  Fx.prototype.text = function (x, y, s, col, size, life) { this.texts.push({ x, y, s, col, size: size || 14, life: life || 0.85, t: 0 }); };
  Fx.prototype.kick = function (amount) { if (!this.calm) this.shake = Math.max(this.shake, amount); };
  Fx.prototype.blink = function (a) { if (!this.calm) this.flash = Math.max(this.flash, a); };
  Fx.prototype.update = function (dt) {
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.vx *= Math.pow(0.2, dt); }
    this.parts = this.parts.filter(p => p.t < p.life);
    for (const s of this.shards) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 620 * dt; s.a += s.va * dt; }
    this.shards = this.shards.filter(s => s.t < s.life);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter(r => r.t < r.life);
    for (const s of this.texts) s.t += dt;
    this.texts = this.texts.filter(s => s.t < s.life);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.shake = this.shake > 0.3 ? this.shake * Math.pow(0.02, dt) : 0;
  };
  Fx.prototype.draw = function (ctx) {
    if (this.rings.length) {
      ctx.save();
      for (const r of this.rings) {
        const k = r.t / r.life;
        ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = r.col; ctx.lineWidth = r.w * (1 - k) + 0.5;
        ctx.shadowColor = r.col; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(r.x, r.y, 4 + r.r1 * (1 - Math.pow(1 - k, 2)), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    if (this.parts.length) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const p of this.parts) {
        const q = 1 - p.t / p.life;
        ctx.globalAlpha = q; ctx.fillStyle = p.col;
        const s = p.sz * (0.4 + q * 0.6);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.restore();
    }
    this.drawShards(ctx);
    if (this.texts.length) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const s of this.texts) {
        const k = s.t / s.life;
        ctx.globalAlpha = Math.min(1, (1 - k) * 1.6);
        ctx.font = `400 ${s.size}px ${FONT_D}`;
        ctx.shadowColor = s.col; ctx.shadowBlur = 10; ctx.fillStyle = s.col;
        ctx.fillText(s.s, Math.max(36, Math.min(LW - 36, s.x)), s.y - k * 34);
      }
      ctx.restore();
    }
  };

  /* ── Кирпичи ── */
  const INSET = 1.5;
  function brickBody(ctx, b) {
    const x = b.x + INSET, y = b.y + INSET, w = CW - 2 * INSET, h = CH - 2 * INSET, r = 3.5;
    if (b.kind === 'n') {
      const col = COLORS[b.ch][0];
      ctx.save();
      ctx.shadowColor = alpha(col, 0.7); ctx.shadowBlur = 8;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, shade(col, 0.38)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.32));
      ctx.fillStyle = g; rr(ctx, x, y, w, h, r); ctx.fill();
      ctx.restore();
      const hg = ctx.createLinearGradient(0, y, 0, y + h * 0.5);
      hg.addColorStop(0, 'rgba(255,255,255,.5)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg; rr(ctx, x + 2, y + 1.2, w - 4, h * 0.42, 2.5); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; rr(ctx, x + .5, y + .5, w - 1, h - 1, r); ctx.stroke();
      return;
    }
    if (b.kind === 's' || b.kind === 'g') {
      const gold = b.kind === 'g';
      ctx.save();
      ctx.shadowColor = gold ? 'rgba(255,214,10,.55)' : 'rgba(205,214,255,.45)'; ctx.shadowBlur = gold ? 9 : 6;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      if (gold) { g.addColorStop(0, '#fff3b0'); g.addColorStop(0.42, '#ffd60a'); g.addColorStop(1, '#a8740a'); }
      else { g.addColorStop(0, '#f4f6ff'); g.addColorStop(0.45, '#b9c3e2'); g.addColorStop(1, '#6f7ba1'); }
      ctx.fillStyle = g; rr(ctx, x, y, w, h, 2.5); ctx.fill();
      ctx.restore();
      // фаска
      ctx.strokeStyle = gold ? 'rgba(255,250,220,.75)' : 'rgba(255,255,255,.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 2, y + h - 1.5); ctx.lineTo(x + 2, y + 1.5); ctx.lineTo(x + w - 2, y + 1.5); ctx.stroke();
      ctx.strokeStyle = gold ? 'rgba(90,55,0,.6)' : 'rgba(30,38,70,.55)';
      ctx.beginPath(); ctx.moveTo(x + w - 1.5, y + 2); ctx.lineTo(x + w - 1.5, y + h - 1.5); ctx.lineTo(x + 2, y + h - 1.5); ctx.stroke();
      if (gold) {
        ctx.fillStyle = 'rgba(120,80,0,.55)';
        for (const fx of [0.16, 0.84]) { ctx.beginPath(); ctx.arc(x + w * fx, y + h / 2, 1.7, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = 'rgba(255,255,230,.8)';
        for (const fx of [0.16, 0.84]) { ctx.beginPath(); ctx.arc(x + w * fx - 0.5, y + h / 2 - 0.6, 0.7, 0, Math.PI * 2); ctx.fill(); }
      } else {
        // прочность — насечки; трещины у битого
        const n = Math.min(b.hp, 6), sp = 3.4, x0 = x + w / 2 - (n - 1) * sp / 2;
        ctx.fillStyle = 'rgba(40,50,90,.55)';
        for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(x0 + i * sp, y + h / 2 + 0.5, 1.05, 0, Math.PI * 2); ctx.fill(); }
        if (b.hp < b.max) {                    // трещины: ломаная с тёмной и светлой кромкой
          const cr = (pts) => {
            for (const [col, d] of [['rgba(255,255,255,.55)', 0.7], ['rgba(20,26,50,.7)', 0]]) {
              ctx.strokeStyle = col; ctx.lineWidth = 0.9; ctx.beginPath();
              pts.forEach(([u, v], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + w * u + d, y + h * v));
              ctx.stroke();
            }
          };
          cr([[0.08, 0.15], [0.17, 0.4], [0.13, 0.55], [0.24, 0.9]]);
          if (b.max - b.hp > 1) cr([[0.93, 0.1], [0.85, 0.35], [0.9, 0.55], [0.8, 0.88]]);
          if (b.max - b.hp > 2) cr([[0.4, 0.95], [0.36, 0.75], [0.42, 0.62]]);
        }
      }
      return;
    }
    if (b.kind === 'x') {
      ctx.save();
      ctx.shadowColor = 'rgba(255,93,125,.7)'; ctx.shadowBlur = 8;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#5a1222'); g.addColorStop(1, '#25060e');
      ctx.fillStyle = g; rr(ctx, x, y, w, h, r); ctx.fill();
      ctx.restore();
      // «опасная» кайма
      ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
      ctx.strokeStyle = 'rgba(255,159,67,.55)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = -h; k < w + h; k += 6) { ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + 4, y + h - 2.5); ctx.moveTo(x + k, y); ctx.lineTo(x + k + 4, y + 2.5); }
      ctx.stroke(); ctx.restore();
      ctx.strokeStyle = 'rgba(255,159,67,.8)'; ctx.lineWidth = 1; rr(ctx, x + .5, y + .5, w - 1, h - 1, r); ctx.stroke();
      return;
    }
    if (b.kind === 'h') {
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, alpha(PAL.purple, 0.85)); g.addColorStop(1, alpha('#6a3fb0', 0.65));
      ctx.save(); ctx.shadowColor = alpha(PAL.purple, 0.6); ctx.shadowBlur = 8;
      ctx.fillStyle = g; rr(ctx, x, y, w, h, r); ctx.fill(); ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; rr(ctx, x + .5, y + .5, w - 1, h - 1, r); ctx.stroke();
      // значок «восстанавливается»
      const cx = x + w / 2, cy = y + h / 2;
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(cx, cy, 3.6, -0.3, Math.PI * 1.45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 3.6, cy - 3.4); ctx.lineTo(cx + 3.8, cy - 0.6); ctx.lineTo(cx + 1.2, cy - 1.4); ctx.stroke();
    }
  }
  function renderLayer(layer, W, sx, sy) {
    const lc = layer.getContext('2d');
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.clearRect(0, 0, layer.width, layer.height);
    lc.setTransform(sx, 0, 0, sy, 0, 0);
    for (const b of W.bricks) if (b.alive) brickBody(lc, b);
    W.dirty = false;
  }

  /* ── Фон поля (кэш на размер/мир) ── */
  function renderBg(bg, H, sx, sy, world) {
    const c = bg.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bg.width, bg.height);
    c.setTransform(sx, 0, 0, sy, 0, 0);
    c.fillStyle = 'rgba(4,6,22,.6)'; c.fillRect(0, 0, LW, H);
    const g = c.createRadialGradient(LW / 2, 0, 0, LW / 2, 0, H * 0.8);
    g.addColorStop(0, alpha(world.accent, 0.13)); g.addColorStop(1, alpha(world.accent, 0));
    c.fillStyle = g; c.fillRect(0, 0, LW, H);
    const g2 = c.createRadialGradient(LW / 2, H, 0, LW / 2, H, H * 0.6);
    g2.addColorStop(0, alpha(world.glow, 0.08)); g2.addColorStop(1, alpha(world.glow, 0));
    c.fillStyle = g2; c.fillRect(0, 0, LW, H);
    c.strokeStyle = 'rgba(255,255,255,.035)'; c.lineWidth = 1;
    c.beginPath();
    for (let x = CW; x < LW; x += CW) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (let y = 48; y < H; y += 32) { c.moveTo(0, y); c.lineTo(LW, y); }
    c.stroke();
    // стенки поля — тонкий неон
    c.strokeStyle = alpha(world.accent, 0.35); c.lineWidth = 2;
    c.beginPath(); c.moveTo(1, H); c.lineTo(1, 1); c.lineTo(LW - 1, 1); c.lineTo(LW - 1, H); c.stroke();
  }

  /* ── Ракетка ── */
  function drawPaddle(ctx, W, acc, t) {
    const p = W.paddle, x = p.x - p.w / 2, y = p.y, w = p.w, h = PAD_H;
    const cap = Math.min(16, w * 0.2);
    ctx.save();
    ctx.shadowColor = acc; ctx.shadowBlur = 16;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, shade(acc, 0.5)); g.addColorStop(0.5, acc); g.addColorStop(1, shade(acc, -0.35));
    ctx.fillStyle = g; rr(ctx, x + cap * 0.6, y + 1, w - cap * 1.2, h - 2, 4); ctx.fill();
    ctx.restore();
    // торцы — как у «Вауса»
    const capCol = W.power === 'L' ? PAL.red : PAL.pink;
    for (const side of [0, 1]) {
      const cx = side ? x + w - cap : x;
      const cg = ctx.createLinearGradient(0, y, 0, y + h);
      cg.addColorStop(0, shade(capCol, 0.45)); cg.addColorStop(0.5, capCol); cg.addColorStop(1, shade(capCol, -0.4));
      ctx.save(); ctx.shadowColor = capCol; ctx.shadowBlur = 10;
      ctx.fillStyle = cg; rr(ctx, cx, y, cap, h, h / 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,.55)'; rr(ctx, x + cap + 2, y + 2.5, w - 2 * cap - 4, 2.2, 1.1); ctx.fill();
    ctx.fillStyle = 'rgba(4,16,24,.35)'; ctx.fillRect(x + w / 2 - 1, y + 3, 2, h - 6);
    if (W.power === 'L') {                     // пушки лазера
      for (const sx of [x + 8, x + w - 8]) {
        ctx.fillStyle = '#2a2f4a'; ctx.fillRect(sx - 2.5, y - 6, 5, 7);
        ctx.save(); ctx.shadowColor = PAL.red; ctx.shadowBlur = 8; ctx.fillStyle = PAL.red; ctx.fillRect(sx - 1.5, y - 8, 3, 3); ctx.restore();
      }
    }
    if (W.power === 'C') {                     // «липкая» поверхность
      ctx.save(); ctx.globalAlpha = 0.65 + 0.3 * Math.sin(t * 6);
      ctx.shadowColor = PAL.green; ctx.shadowBlur = 12; ctx.fillStyle = PAL.green;
      rr(ctx, x + cap, y - 1.5, w - 2 * cap, 3, 1.5); ctx.fill(); ctx.restore();
    }
  }

  /* ── Капсула-пилюля с «катящейся» полосой ── */
  function drawCapsule(ctx, c, t) {
    const info = CAPS[c.type], col = info.col, x = c.x - CAP_W / 2, y = c.y - CAP_H / 2;
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = 12;
    const g = ctx.createLinearGradient(0, y, 0, y + CAP_H);
    g.addColorStop(0, shade(col, 0.55)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.45));
    ctx.fillStyle = g; rr(ctx, x, y, CAP_W, CAP_H, CAP_H / 2); ctx.fill();
    ctx.restore();
    ctx.save(); rr(ctx, x, y, CAP_W, CAP_H, CAP_H / 2); ctx.clip();
    const ph = (c.t * 2.2) % 1;                // полоса «вращения»
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x, y + ph * CAP_H - 2, CAP_W, 2.2);
    ctx.restore();
    ctx.font = `400 10px ${FONT_D}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = c.type === 'P' ? '#1a2040' : '#041018';
    ctx.fillText(c.type, c.x, c.y + 0.8);
  }

  /* ── Враги ── */
  const EN_COLS = [PAL.cyan, PAL.pink, PAL.yellow, PAL.green];
  function drawEnemy(ctx, e, t) {
    const col = EN_COLS[e.kind % 4], a = e.t * 2.2, r = e.r;
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.strokeStyle = col; ctx.fillStyle = alpha(col, 0.22); ctx.lineWidth = 2;
    switch (e.kind % 4) {
      case 0: ctx.rotate(a); ctx.beginPath(); ctx.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44); ctx.fill(); ctx.stroke();
        ctx.rotate(-a * 2); ctx.beginPath(); ctx.rect(-r * 0.4, -r * 0.4, r * 0.8, r * 0.8); ctx.stroke(); break;
      case 1: ctx.rotate(a); ctx.beginPath();
        for (let k = 0; k < 3; k++) { const q = k * 2.094 - 1.571; ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
        ctx.closePath(); ctx.fill(); ctx.stroke(); break;
      case 2: ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.35, 0, 0, Math.PI * 2); ctx.stroke(); break;
      default: ctx.rotate(a); ctx.beginPath();
        for (let k = 0; k < 8; k++) { const q = k * Math.PI / 4, rad = k % 2 ? r * 0.38 : r; ctx.lineTo(Math.cos(q) * rad, Math.sin(q) * rad); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  /* ── Боссы ── */
  function drawBoss(ctx, B, W, t, acc) {
    const x = B.x - B.bw / 2, y = B.y - B.bh / 2, w = B.bw, h = B.bh;
    let alphaK = 1;
    if (B.dead) alphaK = Math.max(0, 1 - B.deathT / 1.4);
    if (alphaK <= 0) return;
    ctx.save();
    ctx.globalAlpha = alphaK;
    if (B.dead) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    const charge = B.charge > 0 ? 1 - B.charge / 0.55 : 0;
    const p = W.paddle, look = Math.max(-1, Math.min(1, (p.x - B.x) / 160));
    const eyeCol = charge > 0 ? mix(PAL.red, '#ffffff', charge * 0.6) : PAL.red;
    if (B.type === 'core') {
      // орбита спутников
      ctx.save(); ctx.strokeStyle = 'rgba(255,159,67,.18)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(B.x, B.y, 96, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    ctx.shadowColor = B.type === 'hive' ? PAL.yellow : B.type === 'crystal' ? PAL.purple : B.type === 'core' ? PAL.orange : PAL.cyan;
    ctx.shadowBlur = 18;
    if (B.type === 'sentinel') {
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#3a4a7a'); g.addColorStop(0.5, '#1b2347'); g.addColorStop(1, '#0d1230');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x + 14, y); ctx.lineTo(x + w - 14, y); ctx.lineTo(x + w, y + h * 0.45); ctx.lineTo(x + w - 20, y + h); ctx.lineTo(x + 20, y + h); ctx.lineTo(x, y + h * 0.45); ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = PAL.cyan; ctx.lineWidth = 2; ctx.stroke();
      // визор с глазом
      ctx.fillStyle = '#05070f'; rr(ctx, x + 22, y + h * 0.3, w - 44, h * 0.36, 6); ctx.fill();
      ctx.shadowColor = eyeCol; ctx.shadowBlur = 16 + charge * 14; ctx.fillStyle = eyeCol;
      rr(ctx, B.x - 12 + look * (w / 2 - 40), y + h * 0.36, 24, h * 0.24, 4); ctx.fill();
    } else if (B.type === 'crystal') {
      const cx = B.x, cy = B.y, hue = (Math.sin(t * 1.5) + 1) / 2;
      const c1 = mix(PAL.cyan, PAL.purple, hue), c2 = mix(PAL.pink, PAL.blue, hue);
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, alpha(c1, 0.95)); g.addColorStop(1, alpha(c2, 0.85));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(x + w, cy - h * 0.1); ctx.lineTo(x + w * 0.78, y + h); ctx.lineTo(x + w * 0.22, y + h); ctx.lineTo(x, cy - h * 0.1); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(x + w * 0.35, y + h); ctx.moveTo(cx, y); ctx.lineTo(x + w * 0.65, y + h); ctx.moveTo(x, cy - h * 0.1); ctx.lineTo(x + w, cy - h * 0.1); ctx.stroke();
      ctx.shadowColor = eyeCol; ctx.shadowBlur = 14 + charge * 16; ctx.fillStyle = eyeCol;
      ctx.beginPath(); ctx.arc(cx + look * 14, cy + 4, 6 + charge * 3, 0, Math.PI * 2); ctx.fill();
    } else if (B.type === 'hive') {
      const cells = [[-0.32, -0.2], [0, -0.28], [0.32, -0.2], [-0.32, 0.25], [0, 0.17], [0.32, 0.25]];
      const hr = h * 0.34;
      ctx.fillStyle = '#3a2a05';
      rr(ctx, x + 6, y + 4, w - 12, h - 8, 14); ctx.fill();
      ctx.shadowBlur = 0;
      cells.forEach(([u, v], i) => {
        const cx = B.x + u * w, cy = B.y + v * h * 1.6;
        const pulse = 0.55 + 0.45 * Math.sin(t * 3 + i);
        ctx.fillStyle = mix('#5a3d00', PAL.yellow, pulse * 0.8);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) { const q = k * Math.PI / 3 + Math.PI / 6; ctx.lineTo(cx + Math.cos(q) * hr, cy + Math.sin(q) * hr * 0.8); }
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = PAL.orange; ctx.lineWidth = 1.5; ctx.stroke();
      });
      ctx.shadowColor = eyeCol; ctx.shadowBlur = 14 + charge * 16; ctx.fillStyle = eyeCol;
      ctx.beginPath(); ctx.arc(B.x + look * 8, B.y + h * 0.27, 5 + charge * 3, 0, Math.PI * 2); ctx.fill();
    } else {
      const cx = B.x, cy = B.y;
      const g = ctx.createRadialGradient(cx - 10, cy - 8, 4, cx, cy, w / 2);
      g.addColorStop(0, '#ffe0b0'); g.addColorStop(0.35, PAL.orange); g.addColorStop(1, '#5a1a08');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,240,200,.6)'; ctx.lineWidth = 1.5;
      for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.ellipse(cx, cy, w / 2 + 6 + k * 6, h / 2 * 0.45, t * (k ? -0.6 : 0.8), 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = '#16040a'; ctx.beginPath(); ctx.ellipse(cx + look * 20, cy, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = eyeCol; ctx.shadowBlur = 14 + charge * 16; ctx.fillStyle = eyeCol;
      ctx.beginPath(); ctx.arc(cx + look * 22, cy, 5 + charge * 3, 0, Math.PI * 2); ctx.fill();
      for (const s of B.sats) {
        ctx.shadowColor = PAL.yellow; ctx.shadowBlur = 14;
        const sg = ctx.createRadialGradient(s.x - 3, s.y - 3, 1, s.x, s.y, s.r);
        sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.5, PAL.yellow); sg.addColorStop(1, PAL.orange);
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (B.flash > 0) {
      ctx.globalAlpha = alphaK * B.flash * 0.75; ctx.shadowBlur = 0; ctx.fillStyle = '#ffffff';
      rr(ctx, x, y, w, h, 10); ctx.fill();
    }
    ctx.restore();
  }
  function drawBossBar(ctx, B) {
    const w = LW - 40, x = 20, y = 14, k = Math.max(0, B.hp / B.maxHp);
    ctx.save();
    ctx.font = `400 10px ${FONT_D}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = PAL.text; ctx.fillText(B.name, x, y - 5);
    ctx.textAlign = 'right'; ctx.fillStyle = PAL.muted; ctx.fillText(Math.ceil(B.hp) + ' / ' + B.maxHp, x + w, y - 5);
    ctx.fillStyle = 'rgba(255,255,255,.1)'; rr(ctx, x, y + 2, w, 6, 3); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, PAL.red); g.addColorStop(1, PAL.pink);
    ctx.shadowColor = PAL.red; ctx.shadowBlur = 8; ctx.fillStyle = g;
    if (k > 0) { rr(ctx, x, y + 2, w * k, 6, 3); ctx.fill(); }
    ctx.restore();
  }

  /* ── Мини-превью уровня (выбор уровня) ── */
  function preview(canvas, def, done) {
    const c = canvas.getContext('2d'), cw = canvas.width / 13, ch = Math.min(cw / 2, canvas.height / Math.max(8, def.map.length));
    c.clearRect(0, 0, canvas.width, canvas.height);
    if (def.boss) {
      c.font = `400 ${Math.round(canvas.height * 0.5)}px ${FONT_D}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = done ? PAL.gold || '#ffd60a' : PAL.red; c.shadowColor = PAL.red; c.shadowBlur = 8;
      c.fillText('☠', canvas.width / 2, canvas.height / 2 + 2);
      return;
    }
    def.map.forEach((row, r) => {
      for (let i = 0; i < 13; i++) {
        const ch2 = row[i];
        if (!ch2 || ch2 === '.') continue;
        c.fillStyle = COLORS[ch2] ? COLORS[ch2][0] : ch2 === 's' ? '#b9c3e2' : ch2 === '#' ? '#ffd60a' : ch2 === 'x' ? '#ff5d7d' : '#9a6ad8';
        c.fillRect(i * cw + 0.5, r * ch + 0.5, cw - 1, ch - 1);
      }
    });
  }

  /* ═══ Кадр ═══ */
  function frame(ctx, view, W, fx, t, opt) {
    const H = W.H, world = opt.world, acc = world.accent;
    const sx = view.sx, sy = view.sy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, view.pw, view.ph);
    if (view.bgKey !== view.cur) { renderBg(view.bg, H, sx, sy, world); view.cur = view.bgKey; }
    ctx.drawImage(view.bg, 0, 0);
    let ox = 0, oy = 0;
    if (fx.shake > 0.3) { ox = (Math.random() - 0.5) * fx.shake; oy = (Math.random() - 0.5) * fx.shake; }
    ctx.setTransform(sx, 0, 0, sy, ox * sx, oy * sy);

    // ворота врагов
    for (let g = 0; g < 2; g++) {
      const gx = g ? LW - 112 : 112, open = W.gates[g] > 0 ? Math.sin(Math.min(1, W.gates[g] / 0.9) * Math.PI) : 0;
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(gx - 22, 0, 44, 5);
      if (open > 0.01) {
        ctx.save(); ctx.shadowColor = acc; ctx.shadowBlur = 12; ctx.fillStyle = alpha(acc, 0.8 * open);
        ctx.fillRect(gx - 20 * open, 0, 40 * open, 4); ctx.restore();
      }
    }

    // кирпичи (кэш) + вспышки + блики + пульс взрывных + «призраки» живых
    if (W.dirty || view.layerKey !== view.lcur) { renderLayer(view.layer, W, sx, sy); view.lcur = view.layerKey; }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, ox * sx, oy * sy); ctx.drawImage(view.layer, 0, 0); ctx.restore();
    const sweep = (t * 170) % 900 - 150;
    for (const b of W.bricks) {
      if (!b.alive) {
        if (b.kind === 'h' && b.regen > 0) {
          const k = 1 - b.regen / 9;
          ctx.save(); ctx.strokeStyle = alpha(PAL.purple, 0.25 + 0.25 * k); ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
          rr(ctx, b.x + 2, b.y + 2, CW - 4, CH - 4, 3); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = alpha(PAL.purple, 0.12 + 0.2 * k); ctx.fillRect(b.x + 3, b.y + CH - 4, (CW - 6) * k, 1.5);
          ctx.restore();
        }
        continue;
      }
      if (b.kind === 'x') {
        const pulse = 0.5 + 0.5 * Math.sin(t * 5 + b.c);
        ctx.save(); ctx.shadowColor = PAL.orange; ctx.shadowBlur = 8 + pulse * 10;
        ctx.fillStyle = mix(PAL.orange, '#ffffff', pulse * 0.35);
        ctx.beginPath(); ctx.arc(b.x + CW / 2, b.y + CH / 2, 2.6 + pulse * 1.4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      } else if ((b.kind === 's' || b.kind === 'g') && !opt.calm) {
        const d = sweep - (b.x + b.y * 0.6);
        if (d > -10 && d < CW + 12) {
          ctx.save(); rr(ctx, b.x + 1.5, b.y + 1.5, CW - 3, CH - 3, 2.5); ctx.clip();
          ctx.fillStyle = 'rgba(255,255,255,.45)';
          ctx.beginPath(); ctx.moveTo(b.x + d - 4, b.y + CH); ctx.lineTo(b.x + d + 2, b.y + CH); ctx.lineTo(b.x + d + 10, b.y); ctx.lineTo(b.x + d + 4, b.y); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
      if (b.flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${(b.flash * 0.75).toFixed(3)})`;
        rr(ctx, b.x + 1.5, b.y + 1.5, CW - 3, CH - 3, 3); ctx.fill();
      }
    }

    // проход B — ворота в правой стене
    if (W.warp) {
      const p = W.paddle, gy = p.y - 16, gh = PAD_H + 32;
      ctx.save();
      const g = ctx.createLinearGradient(LW - 14, 0, LW, 0);
      g.addColorStop(0, alpha(PAL.pink, 0)); g.addColorStop(1, alpha(PAL.pink, 0.75 + 0.2 * Math.sin(t * 8)));
      ctx.fillStyle = g; ctx.fillRect(LW - 14, gy, 14, gh);
      ctx.shadowColor = PAL.pink; ctx.shadowBlur = 14; ctx.fillStyle = PAL.pink; ctx.fillRect(LW - 3, gy, 3, gh);
      ctx.font = `400 14px ${FONT_D}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const ph = (t * 2) % 1;
      for (let k = 0; k < 3; k++) { ctx.globalAlpha = 0.3 + 0.7 * ((k / 3 + ph) % 1); ctx.fillText('›', LW - 40 + k * 9, p.y + PAD_H / 2); }
      ctx.restore();
    }

    // капсулы, лазеры
    for (const c of W.capsules) drawCapsule(ctx, c, t);
    if (W.lasers.length) {
      ctx.save(); ctx.shadowColor = PAL.red; ctx.shadowBlur = 10; ctx.fillStyle = '#ffd0da';
      for (const l of W.lasers) { rr(ctx, l.x - 1.5, l.y - 10, 3, 14, 1.5); ctx.fill(); }
      ctx.restore();
    }

    // враги, босс, снаряды
    for (const e of W.enemies) if (e.alive) drawEnemy(ctx, e, t);
    if (W.boss) drawBoss(ctx, W.boss, W, t, acc);
    if (W.marks.length) {
      ctx.save();
      for (const m of W.marks) {
        const k = 1 - m.t / 0.8;
        ctx.strokeStyle = alpha(PAL.red, 0.15 + 0.35 * k); ctx.setLineDash([6, 8]); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(m.x, 0); ctx.lineTo(m.x, H); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = PAL.red; ctx.font = `400 16px ${FONT_D}`; ctx.textAlign = 'center';
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 20); ctx.fillText('!', m.x, 46); ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    if (W.shots.length) {
      ctx.save(); ctx.shadowColor = PAL.red; ctx.shadowBlur = 12;
      for (const s of W.shots) {
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, SHOT_R + 2);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#ffb36b'); g.addColorStop(1, PAL.red);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, SHOT_R, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = alpha(PAL.red, 0.25); ctx.beginPath(); ctx.arc(s.x - s.vx * 0.03, s.y - s.vy * 0.03, SHOT_R * 0.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // барьер F, ракетка и мячи
    if (W.net) {
      ctx.save(); ctx.shadowColor = PAL.purple; ctx.shadowBlur = 12; ctx.fillStyle = alpha(PAL.purple, 0.7 + 0.25 * Math.sin(t * 5));
      ctx.fillRect(0, H - ACore.NET_Y, LW, 3); ctx.restore();
    }
    drawPaddle(ctx, W, acc, t);
    const ballC = W.power === 'M' ? PAL.yellow : acc;
    for (const b of W.balls) {
      const tr = b.trail;
      for (let i = 0; i < tr.length; i++) {
        const k = (i + 1) / tr.length;
        ctx.fillStyle = alpha(ballC, (W.power === 'M' ? 0.6 : 0.32) * k);
        ctx.beginPath(); ctx.arc(tr[i][0], tr[i][1], R * (0.35 + 0.5 * k), 0, Math.PI * 2); ctx.fill();
      }
      ctx.save(); ctx.shadowColor = ballC; ctx.shadowBlur = 16;
      const g = ctx.createRadialGradient(b.x - R * 0.35, b.y - R * 0.4, R * 0.1, b.x, b.y, R);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#f4fbff'); g.addColorStop(1, shade(ballC, 0.3));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      // мяч на ракетке ждёт запуска: кольцо автозапуска
      if (b.held && b.holdT < (b.start ? 5 : 2.5)) {
        const k = b.holdT / (b.start ? 5 : 2.5);
        ctx.strokeStyle = alpha(acc, 0.6); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(b.x, b.y, R + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
      }
    }

    fx.draw(ctx);

    // надписи поверх поля
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    if (W.boss && !W.boss.dead) drawBossBar(ctx, W.boss);
    if (W.combo >= 3 && W.comboT > 0) {
      ctx.save(); ctx.globalAlpha = Math.min(1, W.comboT * 2);
      ctx.font = `400 15px ${FONT_D}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const mult = Math.min(5, 1 + Math.floor(W.combo / 3));
      const col = mult >= 5 ? PAL.red : mult >= 3 ? PAL.yellow : PAL.text;
      ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.fillStyle = col;
      ctx.fillText(`КОМБО ${W.combo} · ×${mult}`, LW / 2, W.boss ? 40 : 24);
      ctx.restore();
    }
    const pw = W.activePower();
    if (pw) {
      const info = CAPS[pw], txt = info.name.toUpperCase() + (pw === 'M' ? ' ' + Math.ceil(W.powerT) : '');
      ctx.save(); ctx.font = `400 10px ${FONT_D}`;
      const tw = ctx.measureText(txt).width + 26, x = LW - tw - 8, y = H - 22;
      ctx.fillStyle = 'rgba(4,6,22,.7)'; rr(ctx, x, y, tw, 16, 8); ctx.fill();
      ctx.strokeStyle = alpha(info.col, 0.8); ctx.lineWidth = 1; rr(ctx, x + .5, y + .5, tw - 1, 15, 7.5); ctx.stroke();
      ctx.fillStyle = info.col; ctx.beginPath(); ctx.arc(x + 9, y + 8, 4, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = PAL.text; ctx.fillText(txt, x + 17, y + 8.5);
      ctx.restore();
    }
    // после паузы — «Приготовьтесь»; подсказка запуска / заставка уровня
    if (opt.ready > 0) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `400 22px ${FONT_D}`; ctx.shadowColor = acc; ctx.shadowBlur = 16; ctx.fillStyle = acc;
      ctx.fillText('ПРИГОТОВЬТЕСЬ', LW / 2, H * 0.58); ctx.restore();
    } else if (opt.intro > 0) {
      const k = Math.min(1, opt.intro / 0.4), y = H * 0.56;
      ctx.save(); ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `400 26px ${FONT_D}`; ctx.shadowColor = acc; ctx.shadowBlur = 18; ctx.fillStyle = acc;
      ctx.fillText(opt.introTitle, LW / 2, y);
      ctx.font = `600 15px ${FONT_B}`; ctx.shadowBlur = 0; ctx.fillStyle = PAL.text;
      ctx.fillText(opt.introSub, LW / 2, y + 28);
      ctx.font = `500 13px ${FONT_B}`; ctx.fillStyle = PAL.yellow;
      (opt.introTip || []).forEach((s, i) => ctx.fillText(s, LW / 2, y + 54 + i * 19));
      ctx.restore();
    } else if (opt.hint && W.hasHeld() && W.state === 'play') {
      ctx.save(); ctx.globalAlpha = 0.55 + 0.3 * Math.sin(t * 4);
      ctx.font = `500 13px ${FONT_B}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = PAL.muted;
      ctx.fillText(opt.hint, LW / 2, W.paddle.y - 46);
      ctx.restore();
    }
    if (fx.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${(fx.flash * 0.6).toFixed(3)})`; ctx.fillRect(0, 0, LW, H); }
  }

  return { Fx, frame, preview, PAL, alpha, shade, mix };
})();
