'use strict';
/* ═══ Кадр ═══ */
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
function startAnim(t0) {
  const to = queue.shift();
  anim = { from: shown, to, t0, dur: DUR[to.kind] || 100 };
  if (to.kind === 'enter' && to.hide === 1) sfx('portal');
}
function advance(now) {
  if (!anim && queue.length) startAnim(now);
  while (anim && now - anim.t0 >= anim.dur) {
    shown = anim.to; const t1 = anim.t0 + anim.dur; anim = null;
    if (queue.length) startAnim(now - t1 > 100 ? now : t1); else animDone();
  }
}
function render(now) {
  if (!bgCanvas || !shown) return;
  const t = now / 1000, cs = CS, g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bgCanvas, 0, 0); g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const a = anim ? anim.from : shown, b = anim ? anim.to : shown;
  const k0 = anim ? Math.min(1, (now - anim.t0) / anim.dur) : 1, k = b.kind === 'move' ? ease(k0) : k0;
  const isOpen = allEaten(b.e), win = phase === 'winning' || phase === 'won';
  if (lv.portal) drawPortal(g, lv.portal.x, lv.portal.y, cs, t, isOpen);
  lv.apples.forEach((p, i) => { if (!a.e[i] || !b.e[i]) drawApple(g, p.x, p.y, cs, t, i, b.e[i] ? 1 - k : 1); });
  for (let i = 0; i < lv.T.length; i++) if (lv.T[i] === SAW) drawSaw(g, i % lv.W, (i / lv.W) | 0, cs, t);
  for (const o of b.b) { const p = a.b.find(z => z.id === o.id) || o; drawStone(g, p.x + (o.x - p.x) * k, p.y + (o.y - p.y) * k, cs); }
  const segs = b.s.map((q, i) => { const p = a.s[Math.min(i, a.s.length - 1)]; return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }; });
  const pts = [];
  for (let i = 0; i < segs.length; i++) {
    if (i > 0) { const p = segs[i - 1], q = segs[i]; if (Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01) pts.push(b.s[i]); }
    pts.push(segs[i]);
  }
  const dead = phase === 'dead';
  drawSnake(g, segs, pts, cs, dead ? DEAD_SKIN : skin(), b.dir, t, { dead, hideHead: b.hide > 0 || a.hide > 0 });
  if (win && lv.portal) drawPortal(g, lv.portal.x, lv.portal.y, cs, t, true, true);
  if (dead && state.deadAt) {
    const age = (now - deathAt) / 1000, p = state.deadAt;
    g.save(); g.strokeStyle = '#ff5d7d'; g.lineWidth = Math.max(2, cs * 0.08); g.globalAlpha = 0.5 + 0.5 * Math.sin(age * 7);
    g.beginPath(); g.arc(p.x * cs + cs / 2, p.y * cs + cs / 2, cs * (0.42 + 0.06 * Math.sin(age * 7)), 0, 7); g.stroke(); g.restore();
  }
  if (hintDir && !anim && now < hintUntil) drawHint(g, state.s[0], hintDir, cs, t);
}

/* Картинка в меню */
const HERO = parseMap(['.........', '.....A...', '.........', '321H...O.', '####^####']);
const heroCv = $('hero'), hctx = heroCv.getContext('2d');
let heroCS = 0, heroDPR = 1;
function sizeHero() {
  const w = heroCv.clientWidth; if (!w) return;
  heroDPR = Math.min(2, window.devicePixelRatio || 1); heroCS = w / HERO.W;
  heroCv.width = Math.round(w * heroDPR); heroCv.height = Math.round(HERO.H * heroCS * heroDPR);
}
function renderHero(now) {
  if (!heroCS) { sizeHero(); if (!heroCS) return; }
  const t = now / 1000, cs = heroCS, g = hctx;
  g.setTransform(heroDPR, 0, 0, heroDPR, 0, 0);
  drawStatic(g, HERO, cs);
  drawPortal(g, HERO.portal.x, HERO.portal.y, cs, t, true);
  HERO.apples.forEach((p, i) => drawApple(g, p.x, p.y, cs, t, i, 1));
  drawSnake(g, HERO.start.s, HERO.start.s, cs, skin(), 'R', t, {});
}
function loop(now) {
  requestAnimationFrame(loop);
  if (screen === 'game' && lv) { advance(now); render(now); }
  else if (screen === 'menu') renderHero(now);
}
