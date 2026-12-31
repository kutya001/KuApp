'use strict';
/* ═══ ОТ ЛИЦА ФЕРМЕРА: полный 3D — всё хозяйство, не выходя в вид сверху ═══
 * Компьютер: мышь захвачена (Pointer Lock), прицел в центре, ЛКМ — инструментом, E — руками, колесо и 1–6 — инструмент.
 * Телефон: джойстик, взгляд пальцем, круглая кнопка действия. Кнопку можно держать и идти вдоль грядок.
 * Правила и деньги те же, что в обзоре (engine.js): меняются только камера и ввод. */
const wk = { dist: 3.6, D: 3.6, pitch: .42, jx: 0, jy: 0, vx: 0, vz: 0, h: 0, vy: 0, keys: new Set(), act: false, last: '', tgt: null, prev: null, said: 0, acc: 0, foot: 0, back: null, grab: false,
  mouse: (() => { try { return matchMedia('(pointer: fine)').matches; } catch (e) { return true; } })(), locked: false, noLock: false, ever: false, retry: 0, escAt: -1e9, byUs: false, busy: false, wheel: 0 };
const walkFirst = () => wk.dist < 1.5 && !farmer.ride, EYE = .93, HEAD = 1.35, REACH = 3.4;
const TREES = (() => { const m = new Map(), add = (o, own) => { if (o.k !== 'forest') return; const k = Math.floor(o.x) + ',' + Math.floor(o.z); (m.get(k) || m.set(k, []).get(k)).push({ x: o.x, z: o.z, c: own ? o.c : -1 }); }; WILD.forEach(o => add(o, 1)); OUTER.forEach(o => add(o)); return m; })();
const HOUSES = PROPS.filter(o => o.w).map(o => ({ x: o.x, z: o.z, r: o.w, y: o.gy || 0 })), HGRID = (() => { const m = new Map(); for (const h of HOUSES) for (let i = Math.floor((h.x - h.r) / 4); i <= Math.floor((h.x + h.r) / 4); i++) for (let j = Math.floor((h.z - h.r) / 4); j <= Math.floor((h.z + h.r) / 4); j++) { const k = i + ',' + j; (m.get(k) || m.set(k, []).get(k)).push(h); } return m; })();
/** Можно ли здесь стоять: постройки, деревья, река (кроме моста и причала), край долины. */
function walkFree(x, z) {
  const r = .2; if (!inValley(x, z) || wetAt(x, z)) return false; if (Math.abs(x - BRIDGE.x) < 3 && Math.abs(Math.abs(z - BRIDGE.z) - .82) < .18) return false;
  for (const a of [-r, r]) for (const b of [-r, r]) { const X = Math.floor(x + a), Z = Math.floor(z + b); if (inMap(X, Z) && solid(X, Z)) return false; }
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const X = Math.floor(x) + i, Z = Math.floor(z) + j; for (const t of TREES.get(X + ',' + Z) || []) if ((t.c < 0 || (!S.land[t.c] && !F.at(X, Z))) && Math.hypot(t.x - x, t.z - z) < .34) return false; } for (const h of HGRID.get(Math.floor(x / 4) + ',' + Math.floor(z / 4)) || []) if (Math.hypot(h.x - x, h.z - z) < h.r) return false; return true;
}
function setWalk(on) {
  camFree();   on = !!on && cam.mode === '3d'; if (on === cam.walk) return; Plan.hold(); wk.keys.clear(); wk.act = false; wk.jx = wk.jy = wk.vx = wk.vz = wk.h = wk.vy = 0; wk.last = ''; farmer.air = farmer.run = false; farmer.h = 0;
  if (on) { wk.back = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }; farmer.path = []; cam.walk = true; wk.D = wk.dist; farmer.ry = Math.atan2(Math.cos(cam.yaw), -Math.sin(cam.yaw)); if (!walkFree(farmer.x, farmer.z)) unstick(); if (panel) close(); }
  else { cam.walk = false; unlockMouse(); if (tool && tool.t === 'grab') setTool(null); if (wk.back) Object.assign(cam, wk.back); camFollow(farmer.x, farmer.z); farmer.path = []; clampCam(); }
  document.body.classList.toggle('walk', on); for (const [id, h] of [['btn-rot', on || cam.mode === '2d'], ['btn-eye', !on], ['btn-walk', cam.mode !== '3d'], ['joy', !on], ['btn-act', true], ['aim', !on], ['hot', !on && !wide()]]) $(id).hidden = h; $('btn-walk').classList.toggle('active', on); $('btn-walk').setAttribute('aria-pressed', on); if (!on && farmer.ride) dismount(); rideBtn(); actKey = ''; toolbar(); veil();
}
/** На место фермера поставили дом — отойти на ближайшую свободную клетку. */
function unstick() { for (let r = .4; r < 6; r += .4) for (let i = 0; i < 16; i++) { const x = farmer.x + Math.cos(i * .393) * r, z = farmer.z + Math.sin(i * .393) * r; if (walkFree(x, z)) { farmer.x = x; farmer.z = z; return; } } let best = null, bd = 1e9; for (let i = 0; i < N * N; i++) { const x = i % N + .5, z = (i / N | 0) + .5, d = Math.hypot(x - farmer.x, z - farmer.z); if (d < bd && walkFree(x, z)) { bd = d; best = [x, z]; } } if (best) [farmer.x, farmer.z] = best; }
function walkInput() {
  let f = -wk.jy, r = wk.jx, run = Math.hypot(wk.jx, wk.jy) > .92; const k = wk.keys; if (k.has('KeyW') || k.has('ArrowUp')) f += 1; if (k.has('KeyS') || k.has('ArrowDown')) f -= 1; if (k.has('KeyD') || k.has('ArrowRight')) r += 1; if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1; if (k.has('ShiftLeft') || k.has('ShiftRight')) run = true; const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; } return { f, r, run };
}
/** Шаг по 1/60 с: на медленном телефоне фермер не проскакивает сквозь стены. */
function walkStep(dt) {
  if (!cam.walk || !playing) { if (wk.locked) unlockMouse(); return; } const stop = !!document.querySelector('.ku-overlay.open') || !!panel, i = stop ? { f: 0, r: 0 } : walkInput(), go = Math.hypot(i.f, i.r) > .08; if (go) { farmer.path = []; Plan.hold(); } let moved = 0; wk.acc = Math.min(.1, wk.acc + dt); mouseTurn(stop);
  while (wk.acc >= 1 / 60) {
    const h = 1 / 60; wk.acc -= h; if (wk.h > 0 || wk.vy > 0) { wk.vy -= 9.5 * h; wk.h = Math.max(0, wk.h + wk.vy * h); if (!wk.h) { wk.vy = 0; step(); } } const v = farmer.ride ? i.run ? 9 : 5.4 : i.run ? 4.7 : 2.7, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), tx = (-s * i.f + c * i.r) * v, tz = (-c * i.f - s * i.r) * v, q = Math.min(1, h * 11); wk.vx += (tx - wk.vx) * q; wk.vz += (tz - wk.vz) * q;
    const face = farmer.act && farmer.face !== undefined, want = face ? farmer.face : go ? Math.atan2(-wk.vz, wk.vx) : farmer.path.length ? null : Math.atan2(c, -s); if (want !== null) { let a = want - farmer.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); farmer.ry += a * Math.min(1, h * (face || go ? 12 : 5)); }
    const dx = wk.vx * h, dz = wk.vz * h; if (Math.hypot(dx, dz) < 2e-4) continue;
    const stuck = !walkFree(farmer.x, farmer.z), x0 = farmer.x, z0 = farmer.z; if (stuck || walkFree(x0 + dx, z0)) farmer.x += dx; if (stuck || walkFree(farmer.x, z0 + dz)) farmer.z += dz; moved += Math.hypot(farmer.x - x0, farmer.z - z0);
    if (go && !drag && !wk.mouse) cam.yaw -= i.r * h * .75;
  }
  if (!farmer.act) farmer.face = undefined; if (walkFirst() && !go) farmer.ry = Math.atan2(Math.cos(cam.yaw), -Math.sin(cam.yaw)); farmer.air = wk.h > .01; farmer.run = go && i.run;
  if (go || moved > 1e-3) { farmer.f = (farmer.f + moved * (i.run ? .8 : 1.25)) % 1; farmer.move = moved > 1e-4; if (!farmer.air) wk.foot += moved; if (wk.foot > .55) { wk.foot = 0; step(); } }
  farmer.h = wk.h; farmer.y = groundY(farmer.x, farmer.z) + wk.h; cam.x = farmer.x; cam.z = farmer.z; const lim = camLimit(); wk.D = lim < wk.D ? lim : wk.D + (lim - wk.D) * Math.min(1, dt * 7); setCamera(); wk.tgt = findTarget(); follow(); actButton(); if (wk.act) doAct(true, wk.act === 'hand');
}
function step() { const o = inMap(farmer.x, farmer.z) && F.at(Math.floor(farmer.x), Math.floor(farmer.z)), hard = o && o.k === 'path' || deckY(farmer.x, farmer.z) > 0; if (!hard) spark(farmer.x, .03, farmer.z, 3, 0xb9a06a, .5); if (cfg.snd && ac && ac.state === 'running') { const t = ac.currentTime, a = ac.createOscillator(), g = ac.createGain(); a.type = 'sine'; a.frequency.setValueAtTime(hard ? 210 : 120, t); a.frequency.exponentialRampToValueAtTime(60, t + .06); g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .07); a.connect(g); g.connect(master); a.start(t); a.stop(t + .08); } }

/* ── Камера: из-за правого плеча, чтобы фермер не закрывал прицел; стены придвигают её, совсем близко — глазами фермера ── */
/** Высокие коробки, сквозь которые камера не проходит: [x0, y1, z0, x1, z1]. */
function camWalls() {
  const a = []; for (const o of S.objs) { const D = KINDS[o.k], h = D.pen ? 1.75 : TALL[o.k]; if (!h || o.k === 'lamp' || o.k === 'sign' || OPEN[o.k]) continue; const [x0, z0] = spotOf(o, -.08, -.08), [x1, z1] = spotOf(o, D.s + .08, (D.pen ? 1.6 : D.s) + .08); /* у загона высок только сарай сзади */ a.push([Math.min(x0, x1), h, Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); }
  for (const h of HOUSES) if (h.r > .9 && Math.abs(h.x - farmer.x) < 14 && Math.abs(h.z - farmer.z) < 14) a.push([h.x - h.r, h.y + 2.3, h.z - h.r, h.x + h.r, h.z + h.r]); return a;
}
let walls = []; const inWall = (x, y, z) => walls.some(b => x > b[0] && x < b[3] && z > b[2] && z < b[4] && y < b[1]);
const shoulder = () => walkFirst() ? 0 : .42 * Math.min(1, W / H * 1.25);
function pivot() { const y = (farmer.y || 0) + (farmer.ride ? .5 : 0); if (walkFirst()) return [farmer.x, y + EYE, farmer.z]; const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); let k = shoulder(); while (k > .02 && inWall(farmer.x + c * k, .8, farmer.z - s * k)) k *= .5; if (k <= .02) k = 0; return [farmer.x + c * k, y + HEAD, farmer.z - s * k]; }
function camLimit() {
  walls = camWalls(); if (walkFirst()) return 0; const p = pivot(), f = basis(cam.yaw, wk.pitch).f; let D = farmer.ride ? Math.max(4.2, wk.dist + 1) : wk.dist;
  for (const b of walls) { const lo = [b[0], 0, b[2]], hi = [b[3], b[1], b[4]]; let t0 = 0, t1 = D, ok = true; for (let i = 0; i < 3 && ok; i++) { const d = -f[i]; if (Math.abs(d) < 1e-6) { if (p[i] < lo[i] || p[i] > hi[i]) ok = false; continue; } let a = (lo[i] - p[i]) / d, c = (hi[i] - p[i]) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) ok = false; } if (ok) D = Math.min(D, Math.max(.05, t0 - .12)); } return D;
}
function walkCamera() {
  const b = basis(cam.yaw, wk.pitch), p = pivot(), D = walkFirst() ? 0 : wk.D; camF = b.f; camR = b.r; camU = b.u;
  eye = [p[0] - camF[0] * D, Math.max(.16 + landY(p[0] - camF[0] * D, p[2] - camF[2] * D), p[1] - camF[1] * D), p[2] - camF[2] * D]; lookAt(VIEW, eye, camR, camU, camF); persp(W < H ? 1.12 : .95, .06); mul(VP, PROJ, VIEW);
}
function walkZoom(k) { wk.dist = Math.max(1.3, Math.min(8, wk.dist / k)); if (wk.dist < 1.5) wk.dist = k > 1 ? 1.3 : 1.7; }
function walkLook(dx, dy) { const s = cfg.sens; cam.yaw -= dx * .0062 * s; wk.pitch = Math.max(walkFirst() ? -1.1 : -.3, Math.min(1.25, wk.pitch + dy * .0052 * s * (cfg.invY ? -1 : 1))); }

/* ── Что под прицелом ── */
const walkTarget = () => wk.tgt;
const distTo = (x, z, s) => Math.hypot(Math.max(x - farmer.x, 0, farmer.x - x - s), Math.max(z - farmer.z, 0, farmer.z - z - s));
/** Луч из центра экрана: постройка, грядка или клетка земли — и как далеко она от фермера. */
function aimAt() {
  const o0 = eye, d = camF, tMin = wk.D * .85; let best = null, bt = 60; const g = d[1] < -.02 ? -o0[1] / d[1] : 1e9;
  for (const o of S.objs) { const D = KINDS[o.k], h = TALL[o.k] || (D.tree ? 1.3 : o.c ? [.08, .2, .34, .45][F.stage(o)] : 0); if (!h) continue; const lo = [o.x + .06, 0, o.z + .06], hi = [o.x + D.s - .06, h, o.z + D.s - .06]; let t0 = tMin, t1 = 60, ok = true; for (let i = 0; i < 3 && ok; i++) { if (Math.abs(d[i]) < 1e-6) { if (o0[i] < lo[i] || o0[i] > hi[i]) ok = false; continue; } let a = (lo[i] - o0[i]) / d[i], b = (hi[i] - o0[i]) / d[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false; } if (ok && t0 < bt) { bt = t0; best = o; } }
  const x = o0[0] + d[0] * g, z = o0[2] + d[2] * g, r = { gx: x, gz: z, sky: g > 60 }; if (best && bt < g) return Object.assign(r, { o: best, d: distTo(best.x, best.z, KINDS[best.k].s) }); if (r.sky) return r;
  const X = Math.floor(x), Z = Math.floor(z), o = F.at(X, Z); return Object.assign(r, { x: X, z: Z, o, d: o ? distTo(o.x, o.z, KINDS[o.k].s) : distTo(X, Z, 1) });
}
const bedTool = () => !!tool && ['seed', 'water', 'fert'].includes(tool.t), tgtOf = o => ({ o, x: o.x, z: o.z, s: KINDS[o.k].s, id: o.id }), tgtLand = c => ({ land: c, x: c % CN * CH, z: (c / CN | 0) * CH, s: CH, id: 'l' + c });
function findTarget() {
  if (ghost) return null; const a = aimAt(), put = tool && tool.t === 'build', grab = tool && tool.t === 'grab', near = a.d !== undefined && a.d <= REACH, bed = bedTool();
  if (put && near && !a.o && inMap(a.x, a.z) && S.land[chunkOf(a.x, a.z)]) return { x: a.x, z: a.z, s: 1, put: 1, id: 'p' + a.x + ',' + a.z };
  { const pet = !put && !tool && petted(); if (pet) return pet; } if (near && !put) { if (a.o && (a.o.k !== 'path' || grab)) return tgtOf(a.o); if (!a.o && !tool && inMap(a.x, a.z) && F.landNear(chunkOf(a.x, a.z))) return tgtLand(chunkOf(a.x, a.z)); if (wk.mouse || put) return null; } else if (near) return null;
  // взгляд выше рук (или палец вместо мыши) — берём то, что прямо перед фермером
  const first = walkFirst(), dx = first || wk.mouse ? -Math.sin(cam.yaw) : Math.cos(farmer.ry), dz = first || wk.mouse ? -Math.cos(cam.yaw) : -Math.sin(farmer.ry); let land = null;
  for (let t = bed || put ? .12 : .3; t < 1.45; t += .12) {
    const x = Math.floor(farmer.x + dx * t), z = Math.floor(farmer.z + dz * t); if (!inMap(x, z)) continue; const o = F.at(x, z); if (put) { if (!o && t > .55 && S.land[chunkOf(x, z)]) return { x, z, s: 1, put: 1, id: 'p' + x + ',' + z }; continue; }
    if (o) { if (bed ? o.k === 'bed' : o.k !== 'path') return tgtOf(o); } else if (!tool && !land) { const c = chunkOf(x, z); if (F.landNear(c)) land = tgtLand(c); }
  }
  if (!tool && !land) { let best = null, bd = 1.7; for (const a of agents) { if (!a.rec && a.k !== 'wild' && a.k !== 'wolf' || a === steed && farmer.ride) continue; const d = away_(a, farmer); if (d < bd && ((a.x - farmer.x) * dx + (a.z - farmer.z) * dz) / (d || 1) > .55) { bd = d; best = a; } } if (best) return { beast: best, x: best.x, z: best.z, s: 0, id: 'b' + best.id }; } return land;
}
function petted() { if (raidHot()) { let b = null, bt = .22; for (const f of raid.R.foes) if (f.h > 0 && f.st !== 'gone' && !(f.wait > 0) && away_(f, farmer) < RAID.heroR) { const v = [f.x - eye[0], (f.y || 0) + .6 - eye[1], f.z - eye[2]], t = v[0] * camF[0] + v[1] * camF[1] + v[2] * camF[2], d = t > 0 ? Math.hypot(v[0] - camF[0] * t, (v[1] - camF[1] * t) * .5, v[2] - camF[2] * t) / t : 9; if (d < bt) { bt = d; b = f; } } if (b) return { beast: b, x: b.x, z: b.z, s: 0, id: b.id }; } for (const a of agents) if (a.rec || a.k === 'wild' || a.k === 'wolf' && !a.foe) { if (a === steed && farmer.ride || Math.hypot(a.x - farmer.x, a.z - farmer.z) > 2.6) continue; const v = [a.x - eye[0], (a.y || 0) + (a.R > .35 ? .55 : .25) - eye[1], a.z - eye[2]], t = v[0] * camF[0] + v[1] * camF[1] + v[2] * camF[2]; if (t > wk.D * .8 && Math.hypot(v[0] - camF[0] * t, (v[1] - camF[1] * t) * .7, v[2] - camF[2] * t) < (a.R || .3) + .08) return { beast: a, x: a.x, z: a.z, s: 0, id: 'b' + a.id }; } for (const a of agents) if (a.npc && Math.hypot(a.x - farmer.x, a.z - farmer.z) < 2.6) { const v = [a.x - eye[0], .7 + (a.y || 0) - eye[1], a.z - eye[2]], t = v[0] * camF[0] + v[1] * camF[1] + v[2] * camF[2]; if (t > wk.D * .8 && Math.hypot(v[0] - camF[0] * t, (v[1] - camF[1] * t) * .5, v[2] - camF[2] * t) < .42) return { npc: a.npc, x: a.x, z: a.z, s: 0, id: 'n' + a.npc }; } return null; }
/** Большая постройка-призрак стоит под прицелом: не ближе вытянутой руки и не дальше нескольких шагов. */
function follow() {
  if (!ghost) return; const s = KINDS[ghost.k].s, a = aimAt(), lo = s / 2 + .75, hi = s / 2 + 4.5, dx = -Math.sin(cam.yaw), dz = -Math.cos(cam.yaw); let gx = a.gx - farmer.x, gz = a.gz - farmer.z, l = Math.hypot(gx, gz); if (a.sky || l > hi || gx * dx + gz * dz < 0) { const k = a.sky || l > hi ? hi : lo; gx = dx * k; gz = dz * k; } else if (l < lo) { gx *= lo / (l || 1); gz *= lo / (l || 1); }
  const x = Math.round(farmer.x + gx - s / 2), z = Math.round(farmer.z + gz - s / 2); if (x !== ghost.x || z !== ghost.z) { ghost.x = x; ghost.z = z; checkGhost(); }
}
/** [значок, действие] для кнопки и подсказки; hand — «руками», без учёта инструмента. */
function actInfo(t, hand) {
  if (!t) return null; if (t.npc) return ['💬', 'Поговорить']; if (t.beast) return t.beast.foe ? away_(t.beast, farmer) < RAID.whip ? ['🪢', 'Камча'] : ['🏹', 'Стрелять'] : t.beast.k === 'wolf' ? ['🐺', 'Прогнать'] : t.beast.k === 'wild' ? ['🌿', 'Собрать'] : hand ? ['✋', 'Подойти'] : ['🤲', F.canCare(t.beast.rec, 'pet') ? 'Погладить' : 'Подойти']; if (t.land !== undefined) return ['🪧', 'Участок']; if (t.put) return ['🔨', 'Поставить']; const o = t.o, D = KINDS[o.k], T = !hand && tool ? tool.t : '';
  if (T === 'grab') return ['✥', 'Взять']; if (T && T !== 'build' && o.k === 'bed') { if (F.ready(o)) return ['🧺', 'Собрать']; if (T === 'seed') return o.c ? null : ['🌱', 'Посадить']; if (T === 'water') return o.c && !o.w ? ['💧', 'Полить'] : null; if (T === 'fert') return o.c && !o.m ? ['🌿', 'Удобрить'] : null; }
  if (F.ready(o)) return ['🧺', 'Собрать']; if (o.k === 'bed') return o.c ? ['🔍', 'Осмотреть'] : ['🌱', 'Посадить']; if (D.pen && o.n && !o.f && S.inv.feed) return ['🌾', 'Покормить']; if (o.k === 'stall') return ['⚖️', 'Базар']; if (o.k === 'board') return ['📋', 'Заказы']; if (o.k === 'barn') return ['📦', 'Амбар']; if (o.k === 'house') return ['⛺', 'Боз үй']; return ['✋', D.n];
}
/** Что это и в каком состоянии — строка под прицелом. */
function about(t) {
  if (t.npc) return NPCS[t.npc].n; if (t.beast) return t.beast.foe ? FOES[t.beast.kind].n : t.beast.k === 'wolf' ? 'Волк!' : t.beast.k === 'wild' ? ITEMS[WILDS[t.beast.v]].n : t.beast.rec.n + ' · ' + mood(t.beast); if (t.put) { const D = KINDS[tool.k]; return `${D.n} · ${fmt(F.price(tool.k))} мон.`; } if (t.land !== undefined) { const q = F.landNext(); return q ? `Участок 6×6 · ${F.lvl() < q.lvl ? 'с уровня ' + q.lvl : fmt(q.cost) + ' мон.'}` : 'Участок'; } const o = t.o, D = KINDS[o.k];
  if (o.k === 'bed') return o.c ? `${CROPS[o.c].n} · ${F.ready(o) ? 'созрело ×' + F.yieldOf(o) : dur(o.e - S.clock) + (o.w ? ' · полито' : '') + (o.m ? ' · удобрено' : '')}` : tool && tool.t === 'seed' ? `${CROPS[tool.c].n} · ${CROPS[tool.c].cost} мон.` : 'Пустая грядка';
  if (D.tree) return `${D.n} · ${F.ready(o) ? 'готово ×' + F.yieldOf(o) : dur(o.e - S.clock)}`; if (D.pen) return `${D.n} · ${!o.n ? 'пусто: посели животных' : F.ready(o) ? 'готово: ' + o.f : o.f ? dur(o.e - S.clock) : S.inv.feed ? 'ждут корм' : 'нет корма: смели на мельнице'}`;
  if (D.fac) { const r = o.q.filter(q => S.clock >= q.e).length; return `${D.n} · ${r ? 'готово: ' + r : o.q.length ? dur(o.q[0].e - S.clock) : 'стоит без дела'}`; } if (o.k === 'board') { const n = S.orders.filter(q => q.need && F.has(q.need)).length; return n ? 'Доска · можно отдать: ' + n : 'Доска заказов'; } if (o.k === 'barn') return `Амбар · ${F.used()}/${F.cap()}`; return D.n;
}
let actKey = ''; function actButton() {
  const t = panel ? null : wk.tgt, i = actInfo(t), e = wk.mouse ? actInfo(t, true) : null, txt = ghost ? ghost.ok ? 'Здесь можно поставить' : 'Здесь занято или чужая земля' : t ? about(t) : '', k = (i ? i.join() : '') + '|' + (e ? e.join() : '') + '|' + txt + '|' + (tool ? tool.t : '') + wk.mouse + !!ghost; if (k === actKey && $('btn-act').hidden === (!i && !ghost)) return; actKey = k;
  const G = ghost ? ['🔨', 'Поставить'] : i; $('btn-act').hidden = !G; if (G) { $('act-i').textContent = G[0]; $('act-t').textContent = G[1]; } $('aim').classList.toggle('on', !!i); $('aim').classList.toggle('no', !!ghost && !ghost.ok);
  const key = (a, b) => `<span><kbd>${a}</kbd>${esc(b)}</span>`; $('aim-t').innerHTML = (txt ? `<b>${esc(txt)}</b>` : '') + (wk.mouse ? ghost ? key('ЛКМ', 'Поставить') + (TURNS(ghost.k) ? key('ПКМ', 'Повернуть') : '') + key('Q', 'Отмена') : (i ? key('ЛКМ', i[1]) : '') + (e && (!i || e[1] !== i[1]) ? key('E', e[1]) : '') : ''); $('aim-t').hidden = !$('aim-t').innerHTML;
}
function doAct(hold, hand) {
  if (ghost) { if (!hold) placeGhost(); return; } const t = wk.tgt; if (!t) { if (hold) wk.prev = null; return; } if (!hold) { wk.said = 0; wk.prev = null; }
  // быстро провели прицелом вдоль ряда — не пропускаем грядки между двумя кадрами
  if (hold && wk.prev && t.o && t.o.k === 'bed' && !hand && t.id !== wk.last) { const p = wk.prev, n = Math.ceil(Math.hypot(t.x - p.x, t.z - p.z) * 2); if (n > 2 && n < 14) for (let i = 1; i < n; i++) { const o = F.at(Math.round(p.x + (t.x - p.x) * i / n), Math.round(p.z + (t.z - p.z) * i / n)); if (o && o.k === 'bed' && o !== t.o) perform(tgtOf(o), true, hand); } }
  perform(t, hold, hand); wk.prev = t.o && t.o.k === 'bed' ? t : null;
}
/** Сделать дело с тем, что под прицелом (или под пальцем). */
function perform(t, hold, hand) {
  if (panel || !actInfo(t, hand)) return; const o = t.o, bed = o && o.k === 'bed', many = t.put || (bed && ((bedTool() && !hand) || F.ready(o))); if (hold && (t.id === wk.last || !many)) return; wk.last = t.id;
  if (t.npc) { snd('click'); gesture('use', t.x, t.z); meet(t.npc); return; } if (t.beast) { const a = t.beast; if (a.foe) raidHit(a); else if (a.k === 'wolf') chaseWolf(true); else if (a.k === 'wild') { const r = F.pickWild(a.i); if (r.ok) { snd('pop'); gesture('pick', a.x, a.z); fx.push({ x: a.x, z: a.z, y: .6 + groundY(a.x, a.z), it: r.it, txt: '+' + r.n, col: '#fff', t: 0 }); changed(); } else toast(r.why, 'bad'); } else if (!hand && F.canCare(a.rec, 'pet')) { gesture('use', a.x, a.z); doCare(a, 'pet'); } else { a.hold = tNow + 1.5; open({ t: 'beast', id: a.id, at: 1 }); } return; } if (t.land !== undefined) { snd('click'); open({ t: 'land', c: t.land }); return; }
  if (!hand && tool && tool.t === 'grab') { snd('click'); setTool({ t: 'move', k: o.k, o }); wk.grab = true; return; }
  if (many) { const T = tool; if (hand && !t.put) tool = null; stroke = new Set(); stroke.said = wk.said; strokeCell(t.x, t.z); wk.said = stroke.said; stroke = null; if (hand && !t.put) tool = T; return; }
  if (F.ready(o)) { const r = take(o); if (r.ok) changed(); else { toast(r.why, 'bad'); snd('err'); if (r.why === 'Амбар полон') open({ t: 'barn' }); } return; }
  if (KINDS[o.k].pen && o.n && !o.f && S.inv.feed) { res(F.feed(o), () => { snd('plant'); gesture('sow', o.x + 1.5, o.z + 1.5, 'feed'); pops(o, 'feed', '−' + o.n, '#ffd98a'); }); return; } act(o);
}

/* ── Захват мыши ── */
const FINE = (() => { try { return matchMedia('(any-pointer: fine)').matches; } catch (e) { return true; } })();       // есть ли у устройства мышь вообще
function setMouse(v) { v = v && FINE; if (wk.mouse !== v) { wk.mouse = v; actKey = ''; } document.body.classList.toggle('mouse', v); }
const canLock = () => cam.walk && playing && wk.mouse && cfg.lock && !wk.noLock && !!cvO.requestPointerLock, covered = () => !!panel || !!document.querySelector('.ku-overlay.open');
function lockMouse() { if (wk.locked || !canLock() || covered()) return; try { const p = cvO.requestPointerLock(); if (p && p.catch) p.catch(lockFail); } catch (e) { lockFail(); } }
function unlockMouse() { if (document.pointerLockElement) { wk.byUs = true; try { document.exitPointerLock(); } catch (e) {} } }
/** Захват отклонён: сразу после Esc браузер просит подождать — повторим; не вышло ни разу — смотрим перетаскиванием. */
function lockFail() {
  if (wk.locked) return; if (wk.ever) { if (!wk.retry) wk.retry = setTimeout(() => { wk.retry = 0; if (canLock() && !covered() && navigator.userActivation && navigator.userActivation.isActive) lockMouse(); }, 1300); return; }
  if (!wk.noLock) { wk.noLock = true; veil(); toast('Браузер не дал захватить мышь: смотри, удерживая кнопку мыши, E — действие'); }
}
document.addEventListener('pointerlockchange', () => { wk.locked = document.pointerLockElement === cvO; if (wk.locked) { wk.ever = true; cvO.focus({ preventScroll: true }); if (!cam.walk) unlockMouse(); } else { wk.keys.clear(); wk.act = false; if (!wk.byUs) wk.escAt = performance.now(); wk.byUs = false; } document.body.classList.toggle('locked', wk.locked); veil(); });
document.addEventListener('pointerlockerror', lockFail);
/** Окно открылось — отпустить мышь; закрылось — вернуть захват (не вышло без нажатия — ждём его на экране). */
function mouseTurn(stop) { if (stop) { if (wk.locked) unlockMouse(); wk.busy = true; } else if (wk.busy) { wk.busy = false; if (wk.ever && performance.now() - wk.escAt > 1300) lockMouse(); } veil(); }
let veilOn = null; function veil() { const on = canLock() && !wk.locked && !covered(); if (on === veilOn) return; veilOn = on; $('veil').hidden = !on; $('veil-t').textContent = wk.ever ? 'Нажмите, чтобы продолжить' : 'Нажмите, чтобы ходить по ферме'; }
document.addEventListener('mousemove', e => { if (wk.locked) { const x = e.movementX || 0, y = e.movementY || 0; if (Math.abs(x) < 500 && Math.abs(y) < 500) walkLook(x * .42, y * .42); } });   // скачок больше 500 px — сбой браузера, не рука
document.addEventListener('mousedown', e => { if (!wk.locked) return; e.preventDefault(); audio(); if (e.button === 0) { wk.last = ''; const g = !!ghost; doAct(); wk.act = !g; } else if (e.button === 2) { if (ghost) turnGhost(1); else nextSeed(); } else if (e.button === 1) $('btn-eye').click(); });
document.addEventListener('mouseup', e => { if (e.button === 0 && wk.act !== 'hand') wk.act = false; });
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !wk.mouse && (e.movementX || e.movementY)) setMouse(true); }, { passive: true });

/* ── Панель инструментов: рука, семена, лейка, компост, стройка, перенос ── */
const BAR = [['hand', '✋', 'Рука'], ['seed', '🌱', 'Семена'], ['water', '💧', 'Лейка'], ['fert', '🌿', 'Компост'], ['build', '🔨', 'Стройка'], ['grab', '✥', 'Перенос']], seedsOpen = () => Object.keys(CROPS).filter(c => F.lvl() >= CROPS[c].lvl);
const hotNow = () => !tool ? 'hand' : tool.t === 'move' ? 'grab' : tool.t;
function useHot(k) { audio(); snd('click'); if (panel) close(); if (k === 'hand') setTool(null); else if (k === 'seed') { const L = seedsOpen(); setTool({ t: 'seed', c: L.includes(cfg.seed) ? cfg.seed : 'wheat' }); } else if (k === 'build') { setTool(null); open({ t: 'shop' }); } else setTool({ t: k }); wk.last = ''; }
/** Правая кнопка: взять семена, а если они уже в руке — следующие. */
function nextSeed(s = 1) { if (!tool || tool.t !== 'seed') { useHot('seed'); return; } const L = seedsOpen(), i = L.indexOf(tool.c); snd('click'); setTool({ t: 'seed', c: L[(i + s + L.length) % L.length] }); wk.last = ''; }
/** Колесо: по кругу рука → все семена → лейка → компост → перенос; с призраком — поворот. */
function walkWheel(dy) {
  const t = performance.now(); if (!dy || panel || t - wk.wheel < 70) return; wk.wheel = t; const s = dy > 0 ? 1 : -1; if (ghost) { turnGhost(s); return; } const L = [null, ...seedsOpen().map(c => ({ t: 'seed', c })), { t: 'water' }, { t: 'fert' }, { t: 'grab' }], i = L.findIndex(q => !q ? !tool : tool && q.t === tool.t && q.c === tool.c); snd('click'); setTool(L[(Math.max(0, i) + s + L.length) % L.length]); wk.last = '';
}
let hotKey = ''; function hotbar() {
  if (!cam.walk && !wide()) { $('seeds').hidden = true; hotKey = ''; return; } const now = hotNow(), L = seedsOpen(), c = tool && tool.t === 'seed' ? tool.c : L.includes(cfg.seed) ? cfg.seed : 'wheat', k = [now, c, L.length, S.inv.compost || 0].join(), row = now === 'seed'; $('seeds').hidden = !row; if (k === hotKey) return; hotKey = k;
  $('hot').innerHTML = BAR.map(([id, i, n], j) => `<button data-hot="${id}" class="${id === now ? 'on' : ''}" aria-pressed="${id === now}" aria-label="${n}" title="${n} (${j + 1})"><i>${j + 1}</i>${id === 'seed' ? ico(c) : `<span class="ic">${i}</span>`}<small>${n}</small>${id === 'fert' && S.inv.compost ? `<em>${S.inv.compost}</em>` : ''}</button>`).join('');
  if (row) { $('seeds').innerHTML = L.map(q => `<button data-seed="${q}" class="${q === c ? 'on' : ''}" aria-pressed="${q === c}" aria-label="${CROPS[q].n}">${ico(q)}<small>${CROPS[q].cost} мон.</small></button>`).join(''); const b = $('seeds').querySelector('.on'); if (b) $('seeds').scrollLeft = b.offsetLeft - ($('seeds').clientWidth - b.offsetWidth) / 2; }
}
$('hot').addEventListener('click', e => { const b = e.target.closest('[data-hot]'); if (b) useHot(b.dataset.hot); }); $('seeds').addEventListener('click', e => { const b = e.target.closest('[data-seed]'); if (b) { audio(); snd('click'); setTool({ t: 'seed', c: b.dataset.seed }); wk.last = ''; } });

/* ── Кнопки ── */
let told = false; function walkTold() { if (told) return; told = true; if (!wk.mouse) toast('Джойстик — идти, палец по экрану — смотреть, круглая кнопка — работать'); }
(function () {
  const j = $('joy'), knob = j.firstElementChild; let id = null; const put = e => { const r = j.getBoundingClientRect(), R = r.width * .36; let x = (e.clientX - r.left - r.width / 2) / R, y = (e.clientY - r.top - r.height / 2) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } wk.jx = x; wk.jy = y; knob.style.transform = `translate(${x * R}px,${y * R}px)`; }, off = e => { if (e.pointerId !== id) return; id = null; wk.jx = wk.jy = 0; knob.style.transform = ''; };
  j.addEventListener('pointerdown', e => { e.preventDefault(); audio(); id = e.pointerId; try { j.setPointerCapture(id); } catch (x) {} put(e); }); j.addEventListener('pointermove', e => { if (e.pointerId === id) put(e); }); j.addEventListener('pointerup', off); j.addEventListener('pointercancel', off);
  const b = $('btn-act'); let tapped = 0; const end = () => { wk.act = false; }; b.addEventListener('pointerdown', e => { e.preventDefault(); audio(); tapped = 1; wk.last = ''; const g = !!ghost; doAct(); wk.act = !g; }); b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('pointerleave', end); b.addEventListener('contextmenu', e => e.preventDefault()); b.onclick = () => { if (tapped) tapped = 0; else doAct(); };
  $('btn-walk').onclick = () => { audio(); snd('click'); setWalk(!cam.walk); $('btn-walk').blur(); if (cam.walk) walkTold(); }; $('btn-eye').onclick = () => { snd('click'); wk.dist = walkFirst() ? 3.6 : 1.3; wk.pitch = walkFirst() ? .3 : .42; $('btn-eye').blur(); };
  addEventListener('keyup', e => { wk.keys.delete(e.code); if (e.code === 'KeyE' || e.code === 'Enter') wk.act = false; }); addEventListener('blur', () => { wk.keys.clear(); wk.act = false; }); setMouse(wk.mouse);
})();
/** Клавиши от лица фермера; true — клавиша занята. */
const WINS = { KeyB: 'shop', KeyO: 'orders', KeyM: 'market', KeyI: 'barn', KeyJ: 'quests', KeyN: 'map', KeyK: 'tale' };
function walkKey(e) {
  const c = e.code; if (c === 'KeyF') { if (!e.repeat) $('btn-walk').click(); return true; } if (!cam.walk) return false; if (e.target !== document.body && e.target !== cvO && /^(Space|Enter|Tab|Arrow)/.test(c)) return true;
  if (/^(Key[WASD]|Arrow|Shift)/.test(c)) { e.preventDefault(); if (panel && !c.startsWith('Shift')) close(); wk.keys.add(c); return true; } if (c === 'Space') { e.preventDefault(); if (!e.repeat && !panel && !wk.h) { wk.vy = 3.1; wk.h = .001; } return true; }
  if (e.repeat) return !/^(Equal|Minus)$/.test(c) || (walkZoom(c === 'Equal' ? 1.1 : .9), true); if (c === 'KeyE' || c === 'Enter') { e.preventDefault(); audio(); if (panel) { close(); return true; } wk.last = ''; const g = !!ghost; doAct(false, !g); if (!g) wk.act = 'hand'; return true; }
  if (WINS[c]) { audio(); snd('click'); if (panel && panel.t === WINS[c]) close(); else { if (tool) setTool(null); open({ t: WINS[c] }); } return true; } if (/^Digit[1-6]$/.test(c)) { const k = BAR[c.slice(-1) - 1][0]; if (k === 'seed' && hotNow() === 'seed') nextSeed(); else useHot(k); return true; }
  if (c === 'KeyH') ride(); else if (c === 'KeyV') $('btn-eye').click(); else if (c === 'KeyQ') { if (tool) { snd('click'); setTool(null); } } else if (c === 'KeyR') turnGhost(1); else if (c === 'Equal' || c === 'Minus') walkZoom(c === 'Equal' ? 1.15 : .87); return true;
}
