'use strict';
/* ═══ ПРИЦЕЛ И ВВОД ═══ */
let aim = null;            // { src: 'ptr'|'key', ang, power, cancel, drag, pred }
let drag = null;           // { id, x0, y0, x1, y1 }
const DEAD = 14;
const maxDrag = () => Math.max(170, Math.min(300, 0.62 * Math.min(R.W, R.H)));
function cancelAim() { aim = null; drag = null; updateAimBar(); }
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (R.W / r.width), y: (e.clientY - r.top) * (R.H / r.height) };
}
// вектор перетаскивания → угол и сила
function aimFromDrag(d) {
  let vx = d.x0 - d.x1, vy = d.y0 - d.y1;                      // «тянуть назад»: бросок — от пальца к началу
  if (settings.ctl === 'push') { vx = -vx; vy = -vy; }
  const len = Math.hypot(vx, vy);
  const a = { src: 'ptr', drag: d, ang: 52, power: 0, cancel: true };
  if (len < DEAD) { a.short = true; return a; }
  let ang = Math.atan2(-vy, vx) * 180 / Math.PI;                // экран: y вниз
  if (ang < -100) ang += 360;
  if (ang < -25 || ang > 125) return Object.assign(a, { ang: Math.max(P.angMin, Math.min(P.angMax, ang)), power: Math.min(1, (len - DEAD) / (maxDrag() - DEAD)) });
  a.ang = Math.max(P.angMin, Math.min(P.angMax, ang));
  a.power = Math.min(1, (len - DEAD) / (maxDrag() - DEAD));
  a.cancel = false;
  return a;
}
canvas.addEventListener('pointerdown', e => {
  Snd.init();
  if (!G || state !== 'play' || drag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  if (G.finished || G.ending) return;                            // мяч ещё не в руках — тянуть уже можно: бросок будет, если он успеет
  hideIntro();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  const p = canvasPos(e);
  drag = { id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  aim = aimFromDrag(drag);
  updateAimBar();
});
canvas.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = canvasPos(e);
  drag.x1 = p.x; drag.y1 = p.y;
  aim = aimFromDrag(drag);
  updateAimBar();
});
canvas.addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const a = aimFromDrag(drag);                                   // координаты последнего движения (без «дрожи» при отпускании)
  drag = null; aim = null;
  if (!a.cancel && canShoot()) G.queued = { ang: a.ang, power: a.power };
  updateAimBar();
});
canvas.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) cancelAim(); });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// Клавиатура: ← → угол, ↑ ↓ сила, пробел/Enter — бросок, P/Esc — пауза
document.addEventListener('keydown', e => {
  if (document.querySelector('.ku-dialog')) return;
  const modal = document.querySelector('.ku-overlay.open .ku-modal');
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (e.repeat) return;
    if (modal) { if (e.code === 'Escape') closeModal(modal.parentElement.id); return; }
    if (state === 'play') { pause(); e.preventDefault(); }
    else if (state === 'pause') { resume(); e.preventDefault(); }
    return;
  }
  if (state !== 'play' || modal) return;
  const big = e.shiftKey ? 5 : 1;
  let changed = false;
  if (!aim || aim.src !== 'key') {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) { aim = { src: 'key', ang: G.kAim.ang, power: G.kAim.power, cancel: false }; changed = true; }
  }
  if (e.code === 'ArrowLeft') { aim.ang = Math.min(P.angMax, aim.ang + big); changed = true; }
  else if (e.code === 'ArrowRight') { aim.ang = Math.max(P.angMin, aim.ang - big); changed = true; }
  else if (e.code === 'ArrowUp') { aim.power = Math.min(1, +(aim.power + big / 100).toFixed(3)); changed = true; }
  else if (e.code === 'ArrowDown') { aim.power = Math.max(0, +(aim.power - big / 100).toFixed(3)); changed = true; }
  else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    e.preventDefault();
    if (e.repeat) return;
    const a = aim && aim.src === 'key' ? aim : { ang: G.kAim.ang, power: G.kAim.power };
    if (canShoot()) { G.queued = { ang: a.ang, power: a.power }; hideIntro(); }
    aim = null; updateAimBar();
    return;
  }
  if (changed) { e.preventDefault(); hideIntro(); G.kAim = { ang: aim.ang, power: aim.power }; updateAimBar(); if (state === 'play' && !raf) startLoop(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function updateAimBar() {
  const fill = $('pw-fill'), info = $('aim-info'), tip = $('aim-tip'), last = $('pw-last');
  const a = aim;
  if (a) {
    const p = Math.max(0.005, a.power);
    fill.style.width = (p * 100).toFixed(1) + '%';
    fill.style.setProperty('--bw', (100 / p).toFixed(1) + '%');
    info.innerHTML = a.short ? (settings.ctl === 'push' ? 'Тяни к цели…' : 'Тяни назад, от кольца…')
      : a.cancel ? `<span class="cancel">Отмена — ${settings.ctl === 'push' ? 'тяни к кольцу' : 'тяни от кольца'}</span>`
      : `Сила <b>${Math.round(a.power * 100)} %</b> · угол <b>${Math.round(a.ang)}°</b>`;
  } else {
    fill.style.width = '0%';
    info.innerHTML = G && G.lastPow != null ? `Прошлый: <b>${Math.round(G.lastPow * 100)} %</b> · <b>${Math.round(G.lastAng)}°</b>` : 'Сила —';
  }
  last.hidden = !(G && G.lastPow != null);
  if (G && G.lastPow != null) last.style.left = (G.lastPow * 100).toFixed(1) + '%';
  if (!G) return;
  let t = settings.ctl === 'push' ? 'Тяни к цели от любой точки поля' : 'Тяни назад от любой точки поля';
  if (G.world && G.world.sc.wind) t = G.world.sc.wind < 0 ? 'Встречный ветер — бросай сильнее' : 'Попутный ветер — бросай слабее';
  if (G.mode === 'campaign' && G.lv.goal === 'clean') t = 'В счёт — только чистые';
  if (G.mode === 'campaign' && G.lv.goal === 'bank') t = 'В счёт — только от щита';
  if (G.mode === 'three' && G.moving > 0) t = 'Переход к следующей стойке…';
  tip.textContent = t;
}

/* ═══ ОТРИСОВКА КАДРА ═══ */
let predCache = null;
function render(alpha) {
  if (!G) return;
  if (alpha == null) alpha = 1;
  const w = G.world;
  const balls = [];
  const now = performance.now();
  for (const b of w.balls) {
    const v = G.vis.get(b.id) || {}, sq = v.sq && now - v.sq.t < 150 ? { a: v.sq.a, k: v.sq.k * (1 - (now - v.sq.t) / 150) } : null;
    balls.push({ x: b.px + (b.x - b.px) * alpha, y: b.py + (b.y - b.py) * alpha, a: b.a - b.w * P.dt * (1 - alpha), money: v.money, trail: v.trail, fade: 1, sq });
  }
  for (const g of G.ghosts) balls.push(g);
  let aimSt = null;
  if (aim && canShoot()) {
    const hint = effHint();
    let pred = null;
    if (!aim.cancel && hint !== 'off') {
      // траектория пересчитывается, если сдвинулся прицел или время (кольцо движется)
      const moving = !!(w.sc.hMotion || w.sc.obs.some(o => o.motion));
      const key = `${aim.ang.toFixed(2)}|${aim.power.toFixed(4)}|${moving ? w.steps : 0}|${hint}|${w.sc.spot}|${w.sc.wind}`;
      if (!predCache || predCache.key !== key) predCache = { key, v: w.predict(aim.ang, aim.power, hint === 'short' ? 0.32 : 4) };
      pred = predCache.v;
    }
    const lt = G.lastTrace && G.lastTrace.spot === w.sc.spot ? G.lastTrace.pts : null;
    aimSt = { ang: aim.ang, power: aim.power, cancel: aim.cancel, short: aim.short, pred, full: hint === 'full', drag: aim.drag && aim.src === 'ptr' ? aim.drag : null, last: lt };
  }
  let rack = null;
  if (G.mode === 'three' && !G.finished) {
    rack = [];
    const from = G.rackBall + (G.ready ? 1 : 0);
    for (let j = from; j < LV.THREE_CFG.perRack; j++) rack.push(LV.isMoney(G.rack, j, G.moneyRack));
  }
  const hold = G.ready && !G.finished && !(G.mode === 'three' && G.moving > 0) ? { money: G.mode === 'three' && LV.isMoney(G.rack, G.rackBall, G.moneyRack) } : null;
  R.draw({ world: w, alpha, sub: ((G.steps & 3) + alpha) / 4, balls, hold, pose: hold ? 'hold' : G.poseT < 1 ? 'shoot' : 'wait', poseK: G.poseT, aim: aimSt, lastAng: G.lastAng, rack, hall: G.mode === 'timed' || G.mode === 'three' });
}
