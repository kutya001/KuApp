'use strict';
/* ═══ Кадр ═══ */
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
const FALL_T = 105;                                            // время падения на первую клетку, мс; дальше — с ускорением
let headAng = 0, openK = 0, lastNow = 0;                       // показ: угол головы, открытость портала
let bulges = [], bump = null, land = null, quake = null, fade = null, snapHead = true;
function resetFx() { parts = []; pops = []; bulges = []; bump = land = quake = fade = null; }
// Перед мгновенной сменой позиции (заново, возврат): прежний кадр плавно растворяется
function crossfade() {
  if (CALM || !shown || !cv.width) return;
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0);
  fade = { c, t0: performance.now() }; snapHead = true; bulges = [];
}
function startAnim(t0) {
  const to = queue.shift();
  if (to.kind === 'fall') to.n = shown.kind === 'fall' ? (shown.n || 0) + 1 : 0;
  anim = { from: shown, to, t0, dur: to.dur || (to.kind === 'fall' ? Math.max(20, FALL_T * (Math.sqrt(to.n + 1) - Math.sqrt(to.n))) : DUR[to.kind] || 100) };
  if (to.kind === 'enter' && to.hide === 1) { sfx('portal'); ring(lv.portal.x, lv.portal.y, '#e3b8ff', 0.9); }
}
function frameDone(a, b, now) {
  if (b.kind === 'move') {
    for (let i = 0; i < b.e.length; i++) if (b.e[i] && !a.e[i]) {              // съели: брызги, «комок» побежит к хвосту
      const p = lv.apples[i];
      emit(14, p.x, p.y, ['#ff5d72', '#ffb0b4', '#51f58b'], { v: 3.4, up: true }); ring(p.x, p.y, '#ff8d9c');
      if (!CALM) bulges.push(now);
      if (allEaten(b.e) && lv.portal) { emit(16, lv.portal.x, lv.portal.y, ['#e3b8ff', '#a94dff'], { v: 2.6, g: 0, life: 700 }); ring(lv.portal.x, lv.portal.y, '#c77dff', 1.1); }
    }
    for (const o of b.b) { const p = a.b.find(z => z.id === o.id); if (p && p.x !== o.x) emit(4, o.x - (o.x - p.x) * 0.4, o.y + 0.42, ['rgba(200,196,240,.7)'], { v: 1.1, up: true, g: 3, r: 0.06, life: 380 }); }
  }
}
// Приземление: тело пружинит, из-под опоры — пыль, тяжёлое падение встряхивает поле
function landed(f, now) {
  const n = (f.n || 0) + 1, p = Math.min(1, 0.35 + n * 0.16);
  if (CALM) return;
  land = { t0: now, p }; if (n > 1) quake = { t0: now, p: Math.min(1, n * 0.2) };
  const dust = ['rgba(190,255,214,.75)', 'rgba(200,196,240,.7)'];
  for (const q of f.s) if (tileAt(lv, q.x, q.y + 1) === WALL) emit(3, q.x, q.y + 0.42, dust, { v: 1.3 + p, up: true, g: 4, r: 0.06, w: 0.9, life: 420, flat: 0.6 });
  for (const q of f.b) if (tileAt(lv, q.x, q.y + 1) === WALL && !lv.start.b.some(z => z.id === q.id && z.x === q.x && z.y === q.y)) emit(3, q.x, q.y + 0.42, dust, { v: 1.4, up: true, g: 4, r: 0.06, w: 0.9, life: 420 });
}
function advance(now) {
  if (!anim && queue.length) startAnim(now);
  while (anim && now - anim.t0 >= anim.dur) {
    const from = shown; shown = anim.to; const t1 = anim.t0 + anim.dur; anim = null;
    frameDone(from, shown, now);
    if (queue.length) startAnim(now - t1 > 100 ? now : t1); else animDone(now - t1 > 100 ? now : t1);
  }
}
// Часть пути за кадр: ход — плавно (в серии ходов — ровно, без толчков), падение — с ускорением
function progress(now) {
  if (!anim) return 1;
  const k = Math.max(0, Math.min(1, (now - anim.t0) / anim.dur)), to = anim.to;
  if (to.kind === 'fall') { const a = Math.sqrt(to.n), q = a + k * (Math.sqrt(to.n + 1) - a); return q * q - to.n; }
  return to.kind === 'move' && !to.flow ? ease(k) : k;
}
function render(now) {
  if (!bgCanvas || !shown) return;
  const t = now / 1000, cs = CS, g = ctx, dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000)); lastNow = now; RD = DPR;
  g.setTransform(1, 0, 0, 1, 0, 0);
  let qy = 0;
  if (quake) { const q = (now - quake.t0) / 260; if (q >= 1) quake = null; else qy = Math.sin(Math.max(0, q) * 12) * (1 - q) * cs * 0.07 * quake.p; }
  g.drawImage(bgCanvas, 0, Math.round(qy * DPR)); if (qy > 0) g.drawImage(bgCanvas, 0, 0, bgCanvas.width, 1, 0, 0, bgCanvas.width, Math.ceil(qy * DPR));
  g.setTransform(DPR, 0, 0, DPR, 0, qy * DPR);
  const a = anim ? anim.from : shown, b = anim ? anim.to : shown, k = progress(now);
  const isOpen = allEaten(b.e) && (!anim || allEaten(a.e) || k > 0.7), win = phase === 'winning' || phase === 'won', dead = phase === 'dead';
  openK = CALM ? +isOpen : isOpen ? Math.min(1, openK + dt / 0.35) : Math.max(0, openK - dt / 0.2);
  if (lv.portal) drawPortal(g, lv.portal.x, lv.portal.y, cs, t, openK);
  let mouth = 0;
  lv.apples.forEach((p, i) => {
    if (a.e[i] && b.e[i]) return;
    const eating = a.e[i] !== b.e[i], q = a.e[i] ? 1 - k : k;                 // при отмене — в обратную сторону
    if (eating) mouth = Math.sin(Math.min(1, q * 1.15) * Math.PI);
    drawApple(g, p.x, p.y, cs, t, i, eating ? Math.max(0, 1 - Math.max(0, q - 0.35) / 0.5) : 1);
  });
  for (let i = 0; i < lv.T.length; i++) if (lv.T[i] === SAW) drawSaw(g, i % lv.W, (i / lv.W) | 0, cs, t);
  for (const o of b.b) { const p = a.b.find(z => z.id === o.id) || o; drawStone(g, p.x + (o.x - p.x) * k, p.y + (o.y - p.y) * k, cs); }
  // сегмент i едет туда, где был сегмент i-1; на повороте между ними остаётся угол
  const back = b.kind === 'back', n = Math.max(b.s.length, back ? a.s.length : 0), segs = [], pts = [];
  for (let i = 0; i < n; i++) { const q = b.s[Math.min(i, b.s.length - 1)], p = a.s[Math.min(i, a.s.length - 1)]; segs.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }); }
  for (let i = 0; i < n; i++) {
    if (i > 0) { const p = segs[i - 1], q = segs[i]; if (Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01) pts.push(back ? a.s[i] : b.s[i]); }
    pts.push(segs[i]);
  }
  if (bump) {                                                  // упёрлась: голова тянется и отскакивает
    const q = (now - bump.t0) / 190;
    if (q >= 1) bump = null; else { const h = { x: segs[0].x + DIRS[bump.d][0] * 0.15 * Math.sin(Math.max(0, q) * Math.PI), y: segs[0].y + DIRS[bump.d][1] * 0.15 * Math.sin(Math.max(0, q) * Math.PI) }; segs[0] = pts[0] = h; }
  }
  // голова поворачивается плавно по короткой стороне
  let da = (DIR_ANG[b.dir] || 0) - headAng; da = Math.atan2(Math.sin(da), Math.cos(da));
  headAng += snapHead || CALM ? da : da * (1 - Math.exp(-dt * 24)); snapHead = false;
  const eat = bulges.map(z => (now - z) / 1000 * 8); bulges = bulges.filter(z => (now - z) / 1000 * 8 < n + 1);
  // глаза следят за ближайшим яблоком, потом — за порталом
  let tgt = isOpen ? lv.portal : null, bd = 1e9;
  if (!isOpen) lv.apples.forEach((p, i) => { const d = Math.hypot(p.x - segs[0].x, p.y - segs[0].y); if (!b.e[i] && d < bd) { bd = d; tgt = p; } });
  let look; if (tgt) { const w = Math.atan2(tgt.y - segs[0].y, tgt.x - segs[0].x) - headAng; look = [Math.cos(w) * 0.045, Math.sin(w) * 0.045]; }
  g.save();
  if (land) {
    const q = (now - land.t0) / 320;
    if (q >= 1) land = null; else {
      const w = Math.sin(Math.max(0, q) * Math.PI * 2) * (1 - q) * 0.13 * land.p, xs = segs.map(z => z.x), y0 = Math.max(...segs.map(z => z.y)) + 0.95, x0 = (Math.min(...xs) + Math.max(...xs)) / 2 + 0.5;
      g.translate(x0 * cs, y0 * cs); g.scale(1 + w * 0.25, 1 - w); g.translate(-x0 * cs, -y0 * cs);
    }
  }
  drawSnake(g, segs, pts, cs, dead ? DEAD_SKIN : skin(), b.dir, t, { dead, hideHead: b.hide > 0 || a.hide > 0, ang: headAng, look, mouth, bulges: eat });
  g.restore();
  if (win && lv.portal) { g.globalAlpha = 0.85; drawPortal(g, lv.portal.x, lv.portal.y, cs, t, 1, true); g.globalAlpha = 1; }
  drawParts(g, cs, now);
  if (dead && state.deadAt) {
    const age = (now - deathAt) / 1000, p = state.deadAt;
    g.save(); g.strokeStyle = '#ff5d7d'; g.lineWidth = Math.max(2, cs * 0.08); g.globalAlpha = 0.5 + 0.5 * Math.sin(age * 7);
    g.beginPath(); g.arc(p.x * cs + cs / 2, p.y * cs + cs / 2, cs * (0.42 + 0.06 * Math.sin(age * 7)), 0, 7); g.stroke(); g.restore();
  }
  if (hintDir && !anim && now < hintUntil) drawHint(g, state.s[0], hintDir, cs, t);
  if (fade) {
    const q = (now - fade.t0) / 200;
    if (q >= 1 || fade.c.width !== cv.width || fade.c.height !== cv.height) fade = null;
    else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1 - Math.max(0, q); g.drawImage(fade.c, 0, 0); g.globalAlpha = 1; }
  }
}

/* Картинка в меню */
const HERO = parseMap(['.........', '.....A...', '.........', '321H...O.', '####^####']);
const heroCv = $('hero'), hctx = heroCv.getContext('2d');
let heroCS = 0, heroDPR = 1, heroBg = null;
function sizeHero() {
  const w = heroCv.clientWidth; if (!w) return;
  heroDPR = Math.min(2, window.devicePixelRatio || 1); heroCS = w / HERO.W;
  heroCv.width = Math.round(w * heroDPR); heroCv.height = Math.round(HERO.H * heroCS * heroDPR);
  heroBg = document.createElement('canvas'); heroBg.width = heroCv.width; heroBg.height = heroCv.height;
  const g = heroBg.getContext('2d'); g.setTransform(heroDPR, 0, 0, heroDPR, 0, 0); drawStatic(g, HERO, heroCS);
}
function renderHero(now) {
  if (!heroCS) { sizeHero(); if (!heroCS) return; }
  const t = now / 1000, cs = heroCS, g = hctx;
  RD = heroDPR;
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(heroBg, 0, 0); g.setTransform(heroDPR, 0, 0, heroDPR, 0, 0);
  drawPortal(g, HERO.portal.x, HERO.portal.y, cs, t, 1);
  HERO.apples.forEach((p, i) => drawApple(g, p.x, p.y, cs, t, i, 1));
  drawSnake(g, HERO.start.s, HERO.start.s, cs, skin(), 'R', t, { look: [0.03, -0.035] });
}
function loop(now) {
  requestAnimationFrame(loop);
  if (screen === 'game' && lv) { advance(now); render(now); }
  else if (screen === 'menu') renderHero(now);
}
