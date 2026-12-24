'use strict';
// === ПРИЦЕЛ: аналитический «луч-шар» до первого касания + короткая симуляция удара ===
// Время (путь, мм) до касания окружности радиуса r; если уже касаемся — 0, только при движении внутрь
function rayCircle(sx, sy, dx, dy, cx, cy, r) {
  const fx = sx - cx, fy = sy - cy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - r * r;
  if (c <= 0) return b < 0 ? 0 : Infinity;
  const disc = b * b - c; if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc); return t >= 0 ? t : Infinity;
}
function rayCapsule(sx, sy, dx, dy, w, r) {
  let best = Infinity;
  const nx = -w.dy, ny = w.dx;
  const d0 = (sx - w.ax) * nx + (sy - w.ay) * ny, dn = dx * nx + dy * ny;
  let t = Infinity;
  if (d0 >= r) { if (dn < 0) t = (r - d0) / dn; }
  else if (d0 <= -r) { if (dn > 0) t = (-r - d0) / dn; }
  else if (d0 * dn < 0) t = 0;
  if (t < Infinity) {
    const proj = (sx + dx * t - w.ax) * w.dx + (sy + dy * t - w.ay) * w.dy;
    if (proj >= 0 && proj <= w.len) best = t;
  }
  return Math.min(best, rayCircle(sx, sy, dx, dy, w.ax, w.ay, r), rayCircle(sx, sy, dx, dy, w.bx, w.by, r));
}
// Путь до кромки лузы (центр шара уходит за линию створа на SHELF)
function rayPocket(sx, sy, dx, dy, p) {
  const vd = dx * p.ax + dy * p.ay; if (vd <= 1e-9) return Infinity;
  const d0 = (sx - p.mx) * p.ax + (sy - p.my) * p.ay;
  const t = (SHELF + 1e-6 - d0) / vd; if (t < 0) return Infinity;
  const x = sx + dx * t - p.mx, y = sy + dy * t - p.my, lat = y * p.ax - x * p.ay;
  return lat < p.halfw && lat > -p.halfw ? t : Infinity;
}
function castBall(sx, sy, dx, dy, ignore, ignore2) {
  let best = { t: Infinity, type: 'none' };
  for (const o of balls) {
    if (!o.active || o === ignore || o === ignore2) continue;
    const t = rayCircle(sx, sy, dx, dy, o.x, o.y, 2 * R);
    if (t < best.t) best = { t, type: 'ball', ball: o };
  }
  for (const w of walls) { const t = rayCapsule(sx, sy, dx, dy, w, R + w.r); if (t < best.t) best = { t, type: 'cushion', wall: w }; }
  for (const p of pockets) { const t = rayPocket(sx, sy, dx, dy, p); if (t < best.t) best = { t, type: 'pocket', pocket: p }; }
  if (best.t === Infinity) best.t = 0;
  best.x = sx + dx * best.t; best.y = sy + dy * best.t;
  return best;
}
// Путь битка после удара по шару: досимулировать (накат/оттяжка изгибают путь) до борта/шара/остановки
function cueAfterPath(sim, maxLen, ignoreA, ignoreB) {
  const pts = [[sim.x, sim.y]];
  let len = 0, guard = 0, ended = null;
  while (!sim.sleep && guard++ < 4000 && len < maxLen) {
    const ox = sim.x, oy = sim.y;
    for (let i = 0; i < 6 && !sim.sleep; i++) moveBall(sim, 1 / 600);
    const sx = sim.x - ox, sy = sim.y - oy, sl = Math.sqrt(sx * sx + sy * sy);
    if (sl > 1e-6) {
      const hit = castBall(ox, oy, sx / sl, sy / sl, ignoreA, ignoreB);
      if (hit.type !== 'none' && hit.t <= sl) { pts.push([hit.x, hit.y]); ended = hit; break; }
    }
    len += sl; pts.push([sim.x, sim.y]);
  }
  return { pts, end: ended };
}
// Сколько мм пройдёт шар до остановки (по сукну, без препятствий), не дальше limit
function travelLength(st, limit) {
  const s = { x: st.x, y: st.y, vx: st.vx, vy: st.vy, wx: st.wx, wy: st.wy, wz: st.wz, sleep: false };
  let len = 0, guard = 0;
  while (!s.sleep && guard++ < 4000 && len < limit) {
    const ox = s.x, oy = s.y; moveBall(s, 1 / 240);
    const dx = s.x - ox, dy = s.y - oy; len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}
// Шар пришёл в губку: досчитать его физикой (дребезг в створе) — провалится ли в эту лузу
function simPocket(st, pk) {
  const s = { x: st.x, y: st.y, vx: st.vx, vy: st.vy, wx: st.wx, wy: st.wy, wz: st.wz, sleep: false };
  let near = -1;
  for (let i = 0; i < 4800 && !s.sleep; i++) {
    moveBall(s, SUBSTEP);
    collideWalls(s, QUIET);
    for (const p of pockets) if (inPocket(p, s.x, s.y)) return p === pk ? p : null;
    const dx = s.x - pk.mx, dy = s.y - pk.my;
    if (near < 0) { if (dx * dx + dy * dy < 160 * 160) near = i; }
    else if (i - near > 900 || dx * dx + dy * dy > 220 * 220) return null;   // выскочил из створа
  }
  return null;
}
// наименьшая сила удара: кнопкой «Ударить» можно бить и на 1 %; при ударе отпусканием шкалы
// первые 2 % — «отмена» (вернули шкалу к началу — удара нет)
const minPower = () => shootByButton ? 0.005 : 0.02;
const previewPower = () => gameState.aimPower >= minPower() ? gameState.aimPower : 0.4;
// ключ прогноза — точные значения: прогноз всегда ровно для того удара, который будет сделан
function previewKey(cb) {
  const h = gameState.phase === 'place' && gameState.hand;
  return [balls.indexOf(cb), gameState.aimAngle, gameState.spin.x, gameState.spin.y, gameState.elev || 0, previewPower(), ballsVersion,
          gameState.breakShot ? 'b' : '', h && h.rule ? h.zone : ''].join('|');
}
let previewCache = { key: '', data: null };
function aimPreview() {
  const cb = gameState.selectedBall; if (!cb) return null;
  const key = previewKey(cb);
  if (previewCache.key === key) return previewCache.data;
  const dx = Math.cos(gameState.aimAngle), dy = Math.sin(gameState.aimAngle);
  // биток до первого касания — той же физикой: с наклоном кия и боковым винтом путь изгибается
  const sim = { x: cb.x, y: cb.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, sleep: false };
  applyCue(sim, dx, dy, shotSpeed(previewPower()), gameState.spin, gameState.elev);
  const path = [[sim.x, sim.y]];
  let hit = null, guard = 0;
  while (!sim.sleep && guard++ < 20000) {
    const st = { x: sim.x, y: sim.y, vx: sim.vx, vy: sim.vy, wx: sim.wx, wy: sim.wy, wz: sim.wz, sleep: false };
    for (let i = 0; i < 4 && !sim.sleep; i++) moveBall(sim, SUBSTEP);
    const sx = sim.x - st.x, sy = sim.y - st.y, sl = Math.sqrt(sx * sx + sy * sy);
    if (sl < 1e-9) continue;
    const h = castBall(st.x, st.y, sx / sl, sy / sl, cb);
    if (h.type !== 'none' && h.t <= sl) {
      // уточнить момент касания: от начала отрезка шагами физики
      Object.assign(sim, st);
      for (let i = 0; i < 4 && !hit; i++) {
        const bx = sim.x, by = sim.y; moveBall(sim, SUBSTEP);
        const ex = sim.x - bx, ey = sim.y - by, el = Math.sqrt(ex * ex + ey * ey);
        if (el < 1e-9) continue;
        const h2 = castBall(bx, by, ex / el, ey / el, cb);
        if (h2.type !== 'none' && h2.t <= el) hit = h2;
      }
      if (!hit) hit = h;
      sim.x = hit.x; sim.y = hit.y; path.push([hit.x, hit.y]);
      break;
    }
    path.push([sim.x, sim.y]);
  }
  const data = { dx, dy, path, reaches: !!hit, hit: hit || { type: 'none', x: sim.x, y: sim.y } };
  if (!hit) { data.stopX = sim.x; data.stopY = sim.y; }
  const maxLen = 520;
  if (hit && hit.type === 'ball') {
    const o = hit.ball;
    const ob = { x: o.x, y: o.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, sleep: false };
    let nx = o.x - hit.x, ny = o.y - hit.y; const nd = Math.sqrt(nx * nx + ny * ny) || 1; nx /= nd; ny /= nd;
    const vn = sim.vx * nx + sim.vy * ny;
    if (vn > 0) impactBalls(sim, ob, nx, ny, vn);          // та же формула удара, что и в игре: учтён отброс
    const os = Math.sqrt(ob.vx * ob.vx + ob.vy * ob.vy) || 1;
    data.odx = ob.vx / os; data.ody = ob.vy / os;
    data.obj = castBall(o.x, o.y, data.odx, data.ody, o, cb);
    // хватит ли прицельному скорости докатиться (шар, остановившийся у створа, «зависает»)
    data.objLen = travelLength(ob, data.obj.t + 1);
    data.objStops = data.objLen < data.obj.t;
    data.pot = data.obj.type === 'pocket' && !data.objStops;
    if (data.obj.type === 'cushion' && !data.objStops) {
      // упирается в губку у самой лузы — может «прокатиться по губке» и упасть
      const pk = pockets.find(p => { const ex = data.obj.x - p.mx, ey = data.obj.y - p.my; return ex * ex + ey * ey < 110 * 110; });
      const got = pk && simPocket(ob, pk);
      if (got) { data.pot = true; data.obj.pocket = got; }
    }
    sim.sleep = false;
    data.cue = cueAfterPath(sim, maxLen, cb, o);
    data.svoyak = !!(data.cue.end && data.cue.end.type === 'pocket');
  } else if (hit && hit.type === 'cushion') {
    const w = hit.wall;
    let t = (hit.x - w.ax) * w.dx + (hit.y - w.ay) * w.dy; t = Math.max(0, Math.min(w.len, t));
    let nx = hit.x - (w.ax + w.dx * t), ny = hit.y - (w.ay + w.dy * t); const nd = Math.sqrt(nx * nx + ny * ny) || 1; nx /= nd; ny /= nd;
    const vs = Math.sqrt(sim.vx * sim.vx + sim.vy * sim.vy) || 1, ix = sim.vx / vs, iy = sim.vy / vs;   // направление прихода
    const dn = ix * nx + iy * ny;
    data.rdx = ix - 2 * dn * nx; data.rdy = iy - 2 * dn * ny;
    data.refl = castBall(hit.x + data.rdx * 0.5, hit.y + data.rdy * 0.5, data.rdx, data.rdy, cb);
  }
  previewCache = { key, data };
  return data;
}

// === ПОЛНАЯ ТРАЕКТОРИЯ: весь удар до остановки шаров на копии стола, тем же ядром физики ===
// Глубина — сколько «поколений» шаров показывать: биток — 0, шар, сдвинутый шаром поколения g, — g + 1.
// Расчёт идёт кусками (не больше ~6 мс за кадр), чтобы прицел не подтормаживал на телефоне: пока новый
// прогноз не готов, виден прежний (бледнее) — если он для того же битка и той же расстановки.
let fullCache = { key: '', data: null }, fullJob = null;
function fullPreview() {
  const cb = gameState.selectedBall; if (!cb) return null;
  const key = previewKey(cb);
  if (fullCache.key === key) return fullCache.data;
  if (!fullJob || fullJob.key !== key) fullJob = shotJob(cb, key);
  if (!fullJob) return null;
  if (runShotJob(fullJob, 6)) { fullCache = { key, data: fullJob.result }; fullJob = null; return fullCache.data; }
  const old = fullCache.data;
  return old && old.cb === cb && old.ver === ballsVersion ? Object.assign({}, old, { stale: true }) : null;
}
// весь удар сразу (проверки, тесты)
function simulateShot(cb) { const j = shotJob(cb, ''); if (!j) return null; runShotJob(j, Infinity); return j.result; }
function shotJob(cb, key) {
  const list = balls.map(b => ({ x: b.x, y: b.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, active: b.active, sleep: true,
                                 src: b, gen: Infinity, pts: null, lock: 0, kink: false, pocket: null }));
  const c = list[balls.indexOf(cb)];
  if (!c) return null;
  applyCue(c, Math.cos(gameState.aimAngle), Math.sin(gameState.aimAngle), shotSpeed(previewPower()), gameState.spin, gameState.elev);
  c.sleep = false; c.gen = 0; c.pts = [[c.x, c.y]];
  // тот же судья, что и в игре: прогноз заранее показывает, будет ли удар фолом
  const h = gameState.phase === 'place' && gameState.hand;
  const ref = new Referee(list, balls.indexOf(cb), { brk: gameState.breakShot, zone: h && h.rule ? h.zone : null });
  const ev = {
    hit(a, b, vn) {
      if (a.gen + 1 < b.gen) { b.gen = a.gen + 1; if (!b.pts) b.pts = [[b.x, b.y]]; }
      if (b.gen + 1 < a.gen) { a.gen = b.gen + 1; if (!a.pts) a.pts = [[a.x, a.y]]; }
      if (a === c || b === c) c.touched = true;               // биток кого-то задел: его падение — «свояк», не фол
      a.kink = b.kink = true;
      ref.hit(a, b, vn);
    },
    wall(b, vn, jaw, w) { b.kink = true; ref.wall(b, w); },
    pocket(b, p) { ref.pocket(b); b.pocket = p; b.active = false; stopBall(b); b.kink = true; }
  };
  return { key, cb, ver: ballsVersion, list, ev, ref, steps: 0, moving: true, result: null };
}
// точка пути; почти прямые участки склеиваются, точки ударов сохраняются
function addPathPt(b, keep) {
  const p = b.pts, n = p.length, x = b.x, y = b.y;
  if (n && Math.abs(p[n - 1][0] - x) < 0.05 && Math.abs(p[n - 1][1] - y) < 0.05) { if (keep) b.lock = n - 1; return; }
  if (!keep && n >= 2 && n - 1 > b.lock) {
    const ax = p[n - 1][0] - p[n - 2][0], ay = p[n - 1][1] - p[n - 2][1], bx = x - p[n - 1][0], by = y - p[n - 1][1];
    if (ax * bx + ay * by > 0 && Math.abs(ax * by - ay * bx) < 0.002 * (ax * ax + ay * ay + bx * bx + by * by)) { p[n - 1] = [x, y]; return; }
  }
  p.push([x, y]);
  if (keep) b.lock = p.length - 1;
}
// продвинуть расчёт не дольше budget мс; true — удар досчитан (до остановки шаров, не дольше 30 с игры)
function runShotJob(j, budget) {
  const t0 = performance.now(), list = j.list;
  while (j.moving && j.steps < 30 * 1200) {
    j.moving = physStep(list, SUBSTEP, j.ev); j.steps++; j.ref.step();
    for (const b of list) {
      if (!b.pts) continue;
      if (b.kink) { addPathPt(b, true); b.kink = false; }
      else if (j.steps % 12 === 0 && b.active && !b.sleep) addPathPt(b, false);
    }
    if ((j.steps & 63) === 0 && performance.now() - t0 > budget) return false;
  }
  for (const b of list) if (b.pts) addPathPt(b, true);
  j.result = { balls: list.filter(b => b.pts).map(b => ({ src: b.src, gen: b.gen, pts: b.pts, pocket: b.pocket, x: b.x, y: b.y, touched: !!b.touched })),
               time: j.steps * SUBSTEP, cb: j.cb, ver: j.ver, verdict: j.ref.verdict() };
  return true;
}
