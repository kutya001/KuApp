'use strict';
// === КОМПЬЮТЕР ===
// Удары ищутся в три шага: 1) геометрия — какие шары видны и куда могут упасть (прицельный в лузу или свояк);
// 2) тот же расчёт, что рисует линию прицела, находит точный угол и «ширину окна», в котором шар ещё падает;
// 3) лучшие удары целиком проигрываются той же физикой с тем же судьёй. Затем к углу и силе добавляется
// ошибка руки — она и отличает уровни. Расчёт идёт порциями по несколько миллисекунд, кадры не пропускаются.
const AI = {
  1: { name: 'Новичок', note: 'Часто ошибается', err: .007, perr: .12, geo: 14, full: 2, safe: 5, wait: 700 },
  2: { name: 'Любитель', note: 'Забивает несложные шары', err: .003, perr: .06, geo: 26, full: 4, safe: 8, wait: 600 },
  3: { name: 'Мастер', note: 'Считает удары и отыгрывается', err: .001, perr: .03, geo: 44, full: 7, safe: 12, wait: 500 },
};
let aiJob = null, aiPlan = null, aiKey = '', aiAt = 0, aiShow = false, aiFrom = 0, muted = false;
function aiReset() { aiJob = null; aiPlan = null; aiKey = ''; aiShow = false; }
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** Выполнить fn так, будто игрок прицелился: биток b (из точки at), угол, сила, винт. */
function withAim(b, at, ang, p, sp, fn) {
  const g = gameState, o = [g.selectedBall, g.aimAngle, g.aimPower, g.spin, g.elev, b.x, b.y];
  g.selectedBall = b; g.aimAngle = ang; g.aimPower = p; g.spin = new Vec2(0, sp); g.elev = 0;
  if (at) { b.x = at.x; b.y = at.y; ballsVersion++; }
  try { return fn(); }
  finally { [g.selectedBall, g.aimAngle, g.aimPower, g.spin, g.elev] = o; if (at) { b.x = o[5]; b.y = o[6]; ballsVersion++; } }
}
/** Шаг 1. Возможные удары битком b из точки C: { t, ang, tol — допуск угла, sv — свояк, len } */
function aiGeo(b, C, at, rule) {
  const out = [];
  for (const T of balls) {
    if (!T.active || T === b || (rule && inZone(ZONES[rule], T.x))) continue;
    const dct = Math.hypot(T.x - C.x, T.y - C.y); if (dct < 2 * R) continue;
    const seen = ang => { const h = castBall(C.x, C.y, Math.cos(ang), Math.sin(ang), b); return h.type === 'ball' && h.ball === T ? h : null; };
    for (const P of pockets) {
      let dx = P.mx - T.x, dy = P.my - T.y; const D = Math.hypot(dx, dy) || 1; dx /= D; dy /= D;
      // прицельный — в лузу
      const face = dx * P.ax + dy * P.ay;
      if (face > (P.corner ? .72 : .55)) {
        const gx = T.x - dx * 2 * R, gy = T.y - dy * 2 * R, ang = Math.atan2(gy - C.y, gx - C.x), L = Math.hypot(gx - C.x, gy - C.y), cut = Math.cos(ang) * dx + Math.sin(ang) * dy;
        if (cut > .3 && seen(ang)) {
          const h = castBall(T.x, T.y, dx, dy, T, b);
          if (h.type === 'pocket' && h.pocket === P || (h.type === 'cushion' && Math.hypot(h.x - P.mx, h.y - P.my) < 110))
            out.push({ t: T, b, at, ang, tol: (P.corner ? 4 : 6) * face / D * 2 * R * cut / Math.max(120, L), sv: false, len: L / cut + D / cut });
        }
      }
      // свояк: биток после касания уходит в лузу почти под прямым углом к линии центров
      if (D > 2.6 * R) {
        const a0 = Math.atan2(P.my - T.y, P.mx - T.x), al = Math.acos(2 * R / D);
        for (const k of [1, -1]) {
          const a = a0 + k * al, gx = T.x + Math.cos(a) * 2 * R, gy = T.y + Math.sin(a) * 2 * R, ang = Math.atan2(gy - C.y, gx - C.x), L = Math.hypot(gx - C.x, gy - C.y);
          const cut = (Math.cos(ang) * (T.x - gx) + Math.sin(ang) * (T.y - gy)) / (2 * R); if (cut < .06 || cut > .985) continue;
          let ex = P.mx - gx, ey = P.my - gy; const E = Math.hypot(ex, ey) || 1; ex /= E; ey /= E;
          if (ex * P.ax + ey * P.ay < (P.corner ? .72 : .55) || Math.cos(ang) * ex + Math.sin(ang) * ey <= 0 || !seen(ang)) continue;
          const h = castBall(gx, gy, ex, ey, b, T); if (h.type === 'ball') continue;
          out.push({ t: T, b, at, ang, tol: 4 / E * 2 * R * Math.max(.2, cut) / Math.max(120, L) * .8, sv: true, len: L + E / Math.sqrt(1 - cut * cut) });
        }
      }
    }
  }
  return out;
}
/** Шаг 2. Найти середину и ширину окна углов, в котором удар забивает. */
function* aiRefine(c, L) {
  const p = Math.max(.24, Math.min(.72, .2 + Math.pow(c.len / 5200, .8) * .42)), best = { w: 0 };
  for (const sp of c.sv && L > 1 ? [0, -.45] : [0]) {
    const step = Math.max(c.tol * .5, .00012), n = c.sv ? 11 : 6; let run = 0;
    for (let k = -n; k <= n + 1; k++) {
      const ok = k <= n && withAim(c.b, c.at, c.ang + k * step * (c.sv ? 2.2 : 1), p, sp, () => { const v = aimPreview(); return !!v && v.hit.type === 'ball' && v.hit.ball === c.t && !!(v.pot || v.svoyak); });
      if (ok) run++;
      else { if (run) { const st = step * (c.sv ? 2.2 : 1), w = run * st; if (w > best.w) Object.assign(best, { w, ang: c.ang + (k - 1 - (run - 1) / 2) * st, p, sp }); } run = 0; }
      if ((k & 3) === 0) yield;
    }
  }
  return best.w ? Object.assign({}, c, best) : null;
}
/** Шаг 3. Проиграть удар целиком. → { v — решение судьи, left — лёгких шаров сопернику } */
function* aiSim(c, look) {
  const j = withAim(c.b, c.at, c.ang, c.p, c.sp || 0, () => shotJob(c.b, ''));
  while (!runShotJob(j, 4)) yield;
  let easy = 0;
  if (look) {
    const keep = balls.map(b => [b.x, b.y, b.active]);
    balls.forEach((b, i) => { b.x = j.list[i].x; b.y = j.list[i].y; b.active = j.list[i].active; });
    for (const b of gameState.kind === 'moscow' ? [balls[0]] : balls) if (b.active) easy += aiGeo(b, b, null, null).filter(q => q.tol > .0016).length;
    balls.forEach((b, i) => { [b.x, b.y, b.active] = keep[i]; });
    yield;
  }
  return { v: j.result.verdict, easy };
}
/** Точки для битка с руки: напротив луз через прицельные шары, плюс случайные. */
function aiSpots(zone, n) {
  const z = ZONES[zone], out = [], lo = Math.max(R + 5, z.x0 + 5), hi = Math.min(TABLE_W - R - 5, z.x1 - 5);
  for (const T of balls) if (T.active && T !== balls[0] && !inZone(z, T.x)) for (const P of pockets) {
    const dx = T.x - P.mx, dy = T.y - P.my, x = lo + Math.random() * (hi - lo), k = (x - T.x) / (dx || 1e-9);
    if (k > 0) out.push({ x, y: T.y + dy * k + (Math.random() - .5) * 120 });
  }
  for (let i = 0; i < 10; i++) out.push({ x: lo + Math.random() * (hi - lo), y: R + Math.random() * (TABLE_H - 2 * R) });
  return out.filter(q => !handWhy(q.x, q.y, zone, balls[0])).sort(() => Math.random() - .5).slice(0, n);
}
function* aiThink(level) {
  const g = gameState, L = AI[level], h = g.phase === 'place' ? g.hand : null;
  if (h && h.brk) {                                          // разбой: сильно, почти в вершину
    let last = null;
    for (let i = 0; i < 6; i++) {
      const at = { x: HOUSE_X - 20 - Math.random() * 200, y: TABLE_H / 2 + (Math.random() - .5) * 700 };
      if (handWhy(at.x, at.y, 'house', balls[0])) continue;
      last = { b: balls[0], at, ang: Math.atan2(TABLE_H / 2 + (Math.random() - .5) * 50 - at.y, BACK_SPOT_X - at.x), p: level === 1 ? .7 : .82 + Math.random() * .12, sp: 0, w: 0 };
      if (!(yield* aiSim(last, false)).v.foul) break;
    }
    return last;
  }
  let list = [];
  if (h) for (const at of aiSpots(h.zone, 6 + level * 5)) { list.push(...aiGeo(balls[0], at, at, h.rule ? h.zone : null)); yield; }
  else for (const b of g.kind === 'moscow' ? [balls[0]] : balls) if (b.active) { list.push(...aiGeo(b, b, null, null)); yield; }
  list.sort((a, b) => b.tol - a.tol);
  const good = [];
  for (const c of list.slice(0, L.geo)) { const q = yield* aiRefine(c, level); if (q) good.push(q); }
  good.sort((a, b) => b.w - a.w);
  let best = null, bv = -1;
  for (const c of good.slice(0, L.full)) {
    const r = yield* aiSim(c, level === 3); if (r.v.foul || !r.v.potted.length) continue;
    const pr = Math.min(1, c.w / (L.err * 2.5)), val = pr * (1 + .5 * (r.v.potted.length - 1)) + (level === 3 ? Math.min(3, r.easy) * .05 : 0);
    if (val > bv) { bv = val; best = c; best.pr = pr; }
  }
  if (best && (level < 3 || best.pr > .12)) return best;
  // отыгрыш: законный удар, «Мастер» — такой, после которого сопернику труднее
  let safe = null, sv = 1e9, any = null;
  for (let i = 0, k = 0; i < 90 && k < L.safe; i++) {
    const cues = g.kind === 'moscow' || h ? [balls[0]] : balls.filter(b => b.active), b = cues[Math.floor(Math.random() * cues.length)];
    const at = h ? aiSpots(h.zone, 1)[0] || null : null, C = at || b, ts = balls.filter(t => t.active && t !== b && !(h && h.rule && inZone(ZONES[h.zone], t.x)));
    if (!ts.length) break;
    const T = ts[Math.floor(Math.random() * ts.length)], d = Math.hypot(T.x - C.x, T.y - C.y), ang = Math.atan2(T.y - C.y, T.x - C.x) + (Math.random() - .5) * 1.5 * Math.asin(Math.min(1, 2 * R / d));
    const hit = castBall(C.x, C.y, Math.cos(ang), Math.sin(ang), b); if (hit.type !== 'ball' || (h && h.rule && inZone(ZONES[h.zone], hit.ball.x))) continue;
    k++; const c = { b, at, ang, p: .3 + Math.random() * .3, sp: 0, w: 0 }; any = any || c;
    const r = yield* aiSim(c, level === 3); if (r.v.foul) continue;
    const val = r.v.potted.length ? -5 : r.easy; if (val < sv) { sv = val; safe = c; }
    if (level < 3 || val <= 0) break;
  }
  return safe || best || any;
}
/** Стоит ли бить самому: есть ли удар, который уровень скорее забьёт. */
function aiHasShot() {
  const g = gameState, one = g.kind === 'moscow' || g.cueOff; if (g.cueOff) return true;
  return (one ? [balls[0]] : balls).some(b => b.active && aiGeo(b, b, null, null).some(q => q.tol > AI[solo.level].err * .9));
}
function aiTick() {
  if (!aiTurn() || gameState.phase === 'over') { if (aiJob || aiPlan) aiReset(); return; }
  if (gameState.ballsMoving || gameState.stroke || anyOverlay()) return;
  const g = gameState, L = AI[solo.level], t = performance.now(), key = g.phase + '|' + g.shotSeq + '|' + g.seq;
  if (key !== aiKey) { aiReset(); aiKey = key; aiAt = t + L.wait; if (aimPhase()) { aiJob = aiThink(solo.level); setStatus('Компьютер думает…'); } }
  if (g.phase === 'pick') {
    if (t < aiAt + 500) return;
    // себе — шар, который стоит неудобнее всего: удобные пригодятся
    const list = balls.filter(canPickBall), far = b => Math.min(...pockets.map(p => Math.hypot(p.mx - b.x, p.my - b.y)));
    const b = list.sort((p, q) => far(q) - far(p))[0]; if (b && applyPick(b)) { toast('Компьютер снял ' + ballName(b)); afterDecision(); }
    return;
  }
  if (g.phase === 'choose') {
    if (t < aiAt) return;
    const o = solo.level === 1 || aiHasShot() ? 'shoot' : 'pass';
    if (applyChoice(o)) { toast(o === 'shoot' ? 'Компьютер бьёт сам' : 'Компьютер передал удар вам', o === 'pass' ? 'gold' : ''); afterDecision(); }
    return;
  }
  if (aiJob) {
    const t0 = performance.now(); let r;
    do r = aiJob.next(); while (!r.done && performance.now() - t0 < 8);
    if (!r.done) return;
    aiJob = null; const c = r.value || { b: g.selectedBall || balls.find(b => b.active), at: null, ang: 0, p: .3, sp: 0 };
    aiPlan = Object.assign({}, c, { ang: c.ang + gauss() * L.err, p: Math.max(.05, Math.min(1, c.p * (1 + gauss() * L.perr))) });
    if (c.at) { balls[0].x = c.at.x; balls[0].y = c.at.y; ballsVersion++; }
    g.selectedBall = c.b; aiFrom = aiPlan.ang + (Math.random() < .5 ? -1 : 1) * (.25 + Math.random() * .35); g.aimAngle = aiFrom; aiShow = true; aiAt = Math.max(aiAt, t + 900);
    setStatus('Компьютер целится…'); return;
  }
  if (aiPlan) {
    const k = Math.max(0, Math.min(1, 1 - (aiAt - t - 200) / 700)), e = 1 - Math.pow(1 - k, 3); g.aimAngle = aiFrom + (aiPlan.ang - aiFrom) * e;
    if (t < aiAt) return;
    const c = aiPlan, sp = new Vec2(0, c.sp || 0); aiPlan = null; aiShow = false; g.aimAngle = c.ang;
    beginStroke(c.b, c.ang, c.p, () => fireShot(c.b, c.ang, c.p, sp, 0), 0, sp);
  }
}
