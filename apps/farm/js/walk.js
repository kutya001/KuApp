'use strict';
/* ═══ ПРОГУЛКА: полный 3D — идёшь фермером, вид от третьего или первого лица ═══
 * Джойстик или WASD — шаг, проведение по экрану — взгляд, кнопка действия — собрать, посадить, открыть.
 * Кнопку можно держать и идти вдоль грядок. Фермер и деньги те же, что в обзоре: меняется только камера и ввод. */
const wk = { dist: 3.6, pitch: .3, jx: 0, jy: 0, vx: 0, vz: 0, keys: new Set(), act: false, last: '', tgt: null, acc: 0, foot: 0, back: null };
const walkFirst = () => wk.dist < 1.5, WALK_R = 31, EYE = .93;
const TREES = (() => { const m = new Map(), add = (o, own) => { if (o.k !== 'forest') return; const k = Math.floor(o.x) + ',' + Math.floor(o.z); (m.get(k) || m.set(k, []).get(k)).push({ x: o.x, z: o.z, c: own ? o.c : -1 }); }; WILD.forEach(o => add(o, 1)); OUTER.forEach(o => add(o)); return m; })();
const HOUSES = VILLAGE.map(([k, , x, z]) => ({ x, z, r: k === 'lamp' || k === 'hay' || k === 'well' ? .5 : k === 'yurt' ? 1.35 : k === 'mill' ? .95 : 1.45 }));
/** Можно ли здесь стоять: постройки, деревья, река (кроме моста), край долины. */
function walkFree(x, z) {
  const r = .2; if (Math.hypot(x - 12 - 5, z - 12) > WALK_R) return false; if (Math.abs(x - RIVER(z)) < 2.3) { if (Math.abs(z - BRIDGE.z) > .7) return false; } else if (Math.abs(x - BRIDGE.x) < 3 && Math.abs(Math.abs(z - BRIDGE.z) - .82) < .18) return false;
  for (const a of [-r, r]) for (const b of [-r, r]) { const X = Math.floor(x + a), Z = Math.floor(z + b); if (inMap(X, Z) && solid(X, Z)) return false; }
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const X = Math.floor(x) + i, Z = Math.floor(z) + j; for (const t of TREES.get(X + ',' + Z) || []) if ((t.c < 0 || (!S.land[t.c] && !F.at(X, Z))) && Math.hypot(t.x - x, t.z - z) < .34) return false; } for (const h of HOUSES) if (Math.hypot(h.x - x, h.z - z) < h.r) return false; return true;
}
function setWalk(on) {
  on = !!on && cam.mode === '3d'; if (on === cam.walk) return; wk.keys.clear(); wk.act = false; wk.jx = wk.jy = wk.vx = wk.vz = 0; wk.last = '';
  if (on) { wk.back = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }; farmer.path = []; cam.walk = true; if (!walkFree(farmer.x, farmer.z)) unstick(); }
  else { cam.walk = false; if (wk.back) Object.assign(cam, wk.back); if (!inMap(farmer.x, farmer.z)) { farmer.x = Math.max(.5, Math.min(N - .5, farmer.x)); farmer.z = Math.max(.5, Math.min(N - .5, farmer.z)); if (!walkFree(farmer.x, farmer.z)) unstick(); } farmer.y = 0; farmer.path = []; clampCam(); }
  document.body.classList.toggle('walk', on); for (const [id, h] of [['btn-rot', on || cam.mode === '2d'], ['btn-eye', !on], ['btn-walk', cam.mode !== '3d'], ['joy', !on], ['btn-act', true]]) $(id).hidden = h; $('btn-walk').classList.toggle('active', on); $('btn-walk').setAttribute('aria-pressed', on);
}
/** На место фермера поставили дом — отойти на ближайшую свободную клетку. */
function unstick() { let best = null, bd = 1e9; for (let i = 0; i < N * N; i++) { const x = i % N + .5, z = (i / N | 0) + .5, d = Math.hypot(x - farmer.x, z - farmer.z); if (d < bd && walkFree(x, z)) { bd = d; best = [x, z]; } } if (best) [farmer.x, farmer.z] = best; }
function walkInput() {
  let f = -wk.jy, r = wk.jx, run = Math.hypot(wk.jx, wk.jy) > .92; const k = wk.keys; if (k.has('KeyW') || k.has('ArrowUp')) f += 1; if (k.has('KeyS') || k.has('ArrowDown')) f -= 1; if (k.has('KeyD') || k.has('ArrowRight')) r += 1; if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1; if (k.has('ShiftLeft') || k.has('ShiftRight')) run = true; const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; } return { f, r, run };
}
/** Шаг по 1/60 с: на медленном телефоне фермер не проскакивает сквозь стены. */
function walkStep(dt) {
  if (!cam.walk || !playing) return; const i = document.querySelector('.ku-overlay.open') || panel ? { f: 0, r: 0 } : walkInput(), go = Math.hypot(i.f, i.r) > .08; if (go) farmer.path = []; let moved = 0; wk.acc = Math.min(.1, wk.acc + dt);
  while (wk.acc >= 1 / 60) {
    const h = 1 / 60; wk.acc -= h; const v = i.run ? 4.7 : 2.7, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), tx = (-s * i.f + c * i.r) * v, tz = (-c * i.f - s * i.r) * v, q = Math.min(1, h * 11); wk.vx += (tx - wk.vx) * q; wk.vz += (tz - wk.vz) * q; const dx = wk.vx * h, dz = wk.vz * h; if (Math.hypot(dx, dz) < 2e-4) continue;
    const stuck = !walkFree(farmer.x, farmer.z), x0 = farmer.x, z0 = farmer.z; if (stuck || walkFree(x0 + dx, z0)) farmer.x += dx; if (stuck || walkFree(farmer.x, z0 + dz)) farmer.z += dz; moved += Math.hypot(farmer.x - x0, farmer.z - z0);
    if (go) { let a = Math.atan2(-wk.vz, wk.vx) - farmer.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); farmer.ry += a * Math.min(1, h * 12); if (!drag) cam.yaw -= i.r * h * .75; }
  }
  if (walkFirst() && !go) farmer.ry = Math.atan2(Math.cos(cam.yaw), -Math.sin(cam.yaw));
  if (go || moved > 1e-3) { farmer.f = (farmer.f + moved * (i.run ? .95 : 1.25)) % 1; farmer.move = moved > 1e-4; wk.foot += moved; if (wk.foot > .55) { wk.foot = 0; step(); } }
  farmer.y = deckY(farmer.x, farmer.z); dog.y = deckY(dog.x, dog.z); cam.x = farmer.x; cam.z = farmer.z; wk.tgt = findTarget(); follow(); actButton(); if (wk.act) doAct(true);
}
function step() { const o = inMap(farmer.x, farmer.z) && F.at(Math.floor(farmer.x), Math.floor(farmer.z)), hard = o && o.k === 'path' || farmer.y > 0; if (!hard) spark(farmer.x, (farmer.y || 0) + .03, farmer.z, 3, 0xb9a06a, .5); if (cfg.snd && ac && ac.state === 'running') { const t = ac.currentTime, a = ac.createOscillator(), g = ac.createGain(); a.type = 'sine'; a.frequency.setValueAtTime(hard ? 210 : 120, t); a.frequency.exponentialRampToValueAtTime(60, t + .06); g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .07); a.connect(g); g.connect(master); a.start(t); a.stop(t + .08); } }
/** Камера: за спиной, ближе — если мешает стена; совсем близко — глазами фермера. */
function walkCamera() {
  const b = basis(cam.yaw, wk.pitch), first = walkFirst(), y = (farmer.y || 0) + (first ? EYE : 1.12), p = [farmer.x, y, farmer.z]; camF = b.f; camR = b.r; camU = b.u; let D = first ? 0 : wk.dist;
  if (D) for (const o of S.objs) { const pen = KINDS[o.k].pen, h = pen ? 1.75 : TALL[o.k]; if (!h || o.k === 'lamp') continue; const s = KINDS[o.k].s, lo = [o.x - .08, 0, o.z - .08], hi = [o.x + s + .08, h, o.z + (pen ? 1.6 : s) + .08]; /* у загона высок только сарай сзади */ let t0 = 0, t1 = D, ok = true; for (let i = 0; i < 3 && ok; i++) { const d = -camF[i]; if (Math.abs(d) < 1e-6) { if (p[i] < lo[i] || p[i] > hi[i]) ok = false; continue; } let a = (lo[i] - p[i]) / d, c = (hi[i] - p[i]) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) ok = false; } if (ok && t0 > .02) D = Math.min(D, Math.max(.6, t0 - .1)); }
  eye = [p[0] - camF[0] * D, Math.max(.16, y - camF[1] * D), p[2] - camF[2] * D]; lookAt(VIEW, eye, camR, camU, camF); persp(W < H ? 1.12 : .95, .06); mul(VP, PROJ, VIEW);
}
function walkZoom(k) { wk.dist = Math.max(1.3, Math.min(8, wk.dist / k)); if (wk.dist < 1.5) wk.dist = k > 1 ? 1.3 : 1.7; }
function walkLook(dx, dy) { cam.yaw -= dx * .0062; wk.pitch = Math.max(walkFirst() ? -1.1 : -.12, Math.min(1.25, wk.pitch + dy * .0052)); }

/* ── Что перед фермером ── */
const walkTarget = () => wk.tgt;
function findTarget() {
  const first = walkFirst(), dx = first ? -Math.sin(cam.yaw) : Math.cos(farmer.ry), dz = first ? -Math.cos(cam.yaw) : -Math.sin(farmer.ry), bed = tool && ['seed', 'water', 'fert'].includes(tool.t), put = tool && tool.t === 'build' && !ghost; if (ghost) return null; let land = null;
  for (let t = bed || put ? .12 : .3; t < 1.45; t += .12) {
    const x = Math.floor(farmer.x + dx * t), z = Math.floor(farmer.z + dz * t); if (!inMap(x, z)) continue; const o = F.at(x, z); if (put) { if (!o && t > .55 && S.land[chunkOf(x, z)]) return { x, z, s: 1, put: 1, id: 'p' + x + ',' + z }; continue; }
    if (o) { if (bed ? o.k === 'bed' : o.k !== 'path') return { o, x: o.x, z: o.z, s: KINDS[o.k].s, id: o.id }; } else if (!tool && !land) { const c = chunkOf(x, z); if (F.landNear(c)) land = { land: c, x, z, s: 0, id: 'l' + c }; }
  }
  if (!tool && !land) { const d = Math.hypot(dog.x - farmer.x, dog.z - farmer.z); if (d < 1.2 && ((dog.x - farmer.x) * dx + (dog.z - farmer.z) * dz) / (d || 1) > .6) return { dog: 1, x: dog.x, z: dog.z, s: 0, id: 'dog' }; } return land;
}
/** Ставим большую постройку: она стоит перед фермером. */
function follow() { if (!ghost) return; const s = KINDS[ghost.k].s, d = s / 2 + .75, x = Math.round(farmer.x - Math.sin(cam.yaw) * d - s / 2), z = Math.round(farmer.z - Math.cos(cam.yaw) * d - s / 2); if (x !== ghost.x || z !== ghost.z) { ghost.x = x; ghost.z = z; checkGhost(); } }
function actInfo(t) {
  if (!t) return null; if (t.dog) return ['🐶', 'Погладить']; if (t.land !== undefined) return ['🪧', 'Участок']; if (t.put) return ['🔨', 'Поставить']; const o = t.o, D = KINDS[o.k];
  if (tool && tool.t === 'seed') return F.ready(o) ? ['🧺', 'Собрать'] : o.c ? null : ['🌱', 'Посадить']; if (tool && tool.t === 'water') return o.c && !o.w && !F.ready(o) ? ['💧', 'Полить'] : null; if (tool && tool.t === 'fert') return o.c && !o.m && !F.ready(o) ? ['🌿', 'Удобрить'] : null;
  if (F.ready(o)) return ['🧺', 'Собрать']; if (o.k === 'bed') return o.c ? ['🔍', 'Осмотреть'] : ['🌱', 'Посадить']; if (D.pen && o.n && !o.f && S.inv.feed) return ['🌾', 'Покормить']; if (o.k === 'stall') return ['⚖️', 'Рынок']; if (o.k === 'board') return ['📋', 'Заказы']; if (o.k === 'barn') return ['📦', 'Амбар']; if (o.k === 'house') return ['🏠', 'Дом']; return ['✋', D.n];
}
let actKey = ''; function actButton() { const i = panel ? null : actInfo(wk.tgt), k = i ? i.join() : ''; if (k === actKey && $('btn-act').hidden === !i) return; actKey = k; $('btn-act').hidden = !i; if (i) { $('act-i').textContent = i[0]; $('act-t').textContent = i[1]; } }
function doAct(hold) {
  const t = wk.tgt; if (!t || panel || !actInfo(t)) return; const many = t.put || (t.o && t.o.k === 'bed' && (tool || F.ready(t.o))); if (hold && (t.id === wk.last || !many)) return; wk.last = t.id;
  if (t.dog) { snd('pop'); fx.push({ x: dog.x, z: dog.z, y: .6, it: null, txt: '❤', col: '#ff7d95', t: 0 }); return; } if (t.land !== undefined) { snd('click'); open({ t: 'land', c: t.land }); return; }
  if (many) { stroke = new Set(); strokeCell(t.x, t.z); stroke = null; return; } const o = t.o; if (KINDS[o.k].pen && o.n && !o.f && S.inv.feed) { res(F.feed(o), () => { snd('plant'); pops(o, 'feed', '−' + o.n, '#ffd98a'); }); return; } act(o);
}

/* ── Кнопки ── */
(function () {
  const j = $('joy'), knob = j.firstElementChild; let id = null; const put = e => { const r = j.getBoundingClientRect(), R = r.width * .36; let x = (e.clientX - r.left - r.width / 2) / R, y = (e.clientY - r.top - r.height / 2) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } wk.jx = x; wk.jy = y; knob.style.transform = `translate(${x * R}px,${y * R}px)`; }, off = e => { if (e.pointerId !== id) return; id = null; wk.jx = wk.jy = 0; knob.style.transform = ''; };
  j.addEventListener('pointerdown', e => { e.preventDefault(); audio(); id = e.pointerId; try { j.setPointerCapture(id); } catch (x) {} put(e); }); j.addEventListener('pointermove', e => { if (e.pointerId === id) put(e); }); j.addEventListener('pointerup', off); j.addEventListener('pointercancel', off);
  const b = $('btn-act'); let tapped = 0; const end = () => { wk.act = false; }; b.addEventListener('pointerdown', e => { e.preventDefault(); audio(); tapped = 1; wk.last = ''; doAct(); wk.act = true; }); b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('pointerleave', end); b.addEventListener('contextmenu', e => e.preventDefault()); b.onclick = () => { if (tapped) tapped = 0; else doAct(); };
  let told = false; $('btn-walk').onclick = () => { audio(); snd('click'); setWalk(!cam.walk); $('btn-walk').blur(); if (cam.walk && !told) { told = true; toast(matchMedia('(pointer: coarse)').matches ? 'Джойстик — идти, палец по экрану — смотреть' : 'WASD — идти, мышь с нажатой кнопкой — смотреть, E — действие'); } }; $('btn-eye').onclick = () => { snd('click'); wk.dist = walkFirst() ? 3.6 : 1.3; wk.pitch = walkFirst() ? .12 : .3; $('btn-eye').blur(); };
  addEventListener('keyup', e => { wk.keys.delete(e.code); if (e.code === 'KeyE' || e.code === 'Space') wk.act = false; }); addEventListener('blur', () => { wk.keys.clear(); wk.act = false; });
})();
/** Клавиши прогулки; true — клавиша занята. */
function walkKey(e) {
  const c = e.code; if (c === 'KeyF') { if (!e.repeat) $('btn-walk').click(); return true; } if (!cam.walk) return false; if (e.target !== document.body && e.target !== cvO) return false;
  if (/^(Key[WASD]|Arrow|Shift)/.test(c)) { e.preventDefault(); if (panel && !c.startsWith('Shift')) close(); wk.keys.add(c); return true; } if (c === 'KeyE' || c === 'Space' || (c === 'Enter' && !ghost)) { e.preventDefault(); if (e.repeat) return true; audio(); wk.last = ''; if (ghost) placeGhost(); else { doAct(); wk.act = c !== 'Enter'; } return true; } if (c === 'KeyV') { $('btn-eye').click(); return true; } if (c === 'KeyQ') return true; return false;
}
