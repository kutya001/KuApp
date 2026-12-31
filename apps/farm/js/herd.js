'use strict';
/* ═══ ПОВЕДЕНИЕ ЖИВНОСТИ: загоны и выпас, тайган, кошка, конь, волк, лесные находки ═══
 * Агент: { id, k, v, x, y, z, ry, f, move, run, pose, … }; rec — запись животного из сохранения (имя, привязанность), o — его загон.
 * Модели и позы — beasts.js, правила заботы — engine.js (F.care, F.graze, F.wolfDue). Здесь только «кто куда идёт и что делает». */
const AK = { hen: ['hen', .2, .5], cow: ['cow', .42, .35], sheep: ['sheepA', .3, .4], horse: ['horse', .42, .6], goat: ['goat', .28, .55], yak: ['yak', .46, .3] };
const STRIDE = { hen: 4, cow: 1.1, sheepA: 1.7, horse: .85, goat: 1.7, yak: .95, dog: 1.6, cat: 2, wolf: 1.2 };
const dog = { k: 'dog', id: 'dog', v: 0, x: 11.4, z: 11.2, ry: 0, f: 0, R: .24, wait: 0, s: 1, still: 0 }, steed = { k: 'horse', id: 'horse', v: 0, x: 8, z: 26.6, ry: 0, f: 0, R: .42, wait: 1, s: 1, saddle: 1 };
Object.assign(cat, { id: 'cat', pose: '' }); let wolf = null, wolfCd = 0, stick = null, wilds = [], wildKey = ''; const flocks = new Map(), HOME = { x: 8, z: 26.6 };
const away_ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), sleepy = () => { const h = F.hour(); return h > 21.2 || h < 5.2; }, kindOf = a => a.o ? KINDS[a.o.k].pen : a.id, turnTo = (a, x, z, dt) => { let q = Math.atan2(-(z - a.z), x - a.x) - a.ry; q = Math.atan2(Math.sin(q), Math.cos(q)); a.ry += q * Math.min(1, dt * 6); };
/** Сколько кругов шага на клетку пути: копыта не скользят по земле. */
const gait = a => { const B = BEAST[a.k]; return a === farmer || !B ? STRIDE[a.k] || 1.6 : (a.run ? B.run : B.walk) * (a.baby ? 1.4 : 1); };
function walk(a, tx, tz, v, dt) { const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz); if (d < .06) { a.move = false; return true; } const st = Math.min(d, v * dt); a.x += dx / d * st; a.z += dz / d * st; let q = Math.atan2(-dz, dx) - a.ry; q = Math.atan2(Math.sin(q), Math.cos(q)); a.ry += q * Math.min(1, dt * 9); a.f = (a.f + st * gait(a)) % 1; a.move = true; return false; }
/** Идти по точкам; true — пришёл. */
function along(a, way, v, dt) { if (!way.length) return true; if (walk(a, way[0][0], way[0][1], v, dt)) way.shift(); return !way.length; }

/* ── Выпас: у каждого загона своя поляна рядом с айылом ── */
const grazing = o => !!o.g && o.f > 0 && S.clock < o.e - 40e3;
function herdOf(o) {
  const key = o.x + ',' + o.z; let H = flocks.get(o.id); if (H && H.key === key) return H; const L = [[-6, 9], [29.5, 30], [-7, 18], [4, 31], [-5, 1], [18, 30.5]];
  let c = L[0], bs = -1; L.forEach((p, i) => { let n = 0; for (let j = 0; j < 12; j++) if (walkFree(p[0] + Math.cos(j) * (1 + j % 3), p[1] + Math.sin(j) * (1 + j % 3))) n++; n += (i + o.id) % L.length * .5; if (n > bs) { bs = n; c = p; } });
  const s = KINDS[o.k].s, f = spotOf(o, s / 2, s + .6), r = route({ t: 'go', x: c[0], z: c[1], s: 0 }, { x: f[0], z: f[1] }); H = { key, c, path: [f, ...r.p] }; flocks.set(o.id, H); return H;
}
const nearC = (c, R) => { for (let i = 0; i < 6; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * R, x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r; if (walkFree(x, z)) return [x, z]; } return c; };
function syncAgents() {
  dog.rec = S.pets.dog; cat.rec = S.pets.cat; steed.rec = S.pets.horse; const keep = farmer.ride ? [] : [farmer]; keep.push(dog, cat, ...npcAgents()); if (S.pets.horse) keep.push(steed); if (wolf) keep.push(wolf); syncWild(); keep.push(...wilds, ...raidAgents(), ...(Mini.actors || []), ...(Intro.actors || []));
  for (const o of S.objs) if (o.n) { const [k, R, v] = AK[KINDS[o.k].pen], recs = F.herd(o), mine = agents.filter(a => a.o === o); for (let i = 0; i < o.n; i++) { let a = mine.find(a => a.i === i); if (!a) { a = { id: o.id + '.' + i, i, o, k, v: k === 'horse' ? (o.id + i) % 4 : i === 1 && k !== 'cow' ? 1 : k === 'cow' ? (o.id + i) % 2 : 0, R, sp: v, f: 0, ry: Math.random() * 6, wait: Math.random() * 3, s: 1, eat: true, pose: 'eat', ph: Math.random() * 4, way: [] }; [a.x, a.z] = grazing(o) ? nearC(herdOf(o).c, 3) : spotOf(o, .5 + Math.random() * 2, 1.6 + Math.random() * .8); a.out = grazing(o); } a.rec = recs[i]; a.baby = F.young(a.rec) ? 1 : 0; a.R = a.baby ? R * .6 : R; keep.push(a); } }
  agents = keep;
}
const byId = id => agents.find(a => a.id === id);
function penStep(a, dt) {
  const o = a.o, out = grazing(o), night_ = sleepy(); a.run = false;
  if (out !== a.out) { a.out = out; const P = herdOf(o).path, j = [(a.i % 3 - 1) * .35, ((a.i / 3 | 0) - .5) * .35]; a.way = (out ? P : P.slice().reverse()).map(([x, z], n, L) => n && n < L.length - 1 ? [x + j[0], z + j[1]] : [x, z]); a.way.push(out ? nearC(herdOf(o).c, 3) : spotOf(o, .5 + Math.random() * 2, 1.6 + Math.random() * .8)); a.wait = a.i * .7; a.tx = undefined; a.pose = ''; }
  if (a.hold > tNow) { a.move = false; turnTo(a, farmer.x, farmer.z, dt); a.pose = a.joy > tNow ? 'happy' : ''; a.eat = false; return; }
  if (a.way.length) { if ((a.wait -= dt) > 0) { a.move = false; return; } a.pose = ''; along(a, a.way, a.sp * 2 + .9, dt); return; }
  if (a.tx !== undefined) { a.run = a.dash; if (walk(a, a.tx, a.tz, a.dash ? a.sp * 4 : a.sp, dt)) { a.tx = undefined; a.dash = false; const r = Math.random(), hungry = o.n && !o.f; a.pose = night_ ? 'sleep' : hungry ? r < .5 ? '' : 'alert' : r < .5 ? 'eat' : r < .62 && !out ? 'drink' : r < .8 ? 'lie' : ''; if (a.pose === 'alert') a.pose = ''; a.eat = a.pose === 'eat'; a.wait = night_ ? 30 + Math.random() * 60 : a.pose === 'lie' ? 9 + Math.random() * 12 : 2.5 + Math.random() * 6; } return; }
  a.move = false; if (a.pose === 'sleep' && !night_) a.wait = Math.min(a.wait, Math.random() * 3); if ((a.wait -= dt) > 0) return;
  // ласковые идут к хозяину, малыши носятся
  const love = F.love(a.rec), d = away_(a, farmer); if (!out && !farmer.ride && love > 1 && d < 5 && d > 1.2) { const s = KINDS[o.k].s, p = spotOf(o, Math.min(s - .5, Math.max(.5, .6 + Math.random() * 1.8)), s - .5); [a.tx, a.tz] = p; a.pose = ''; return; }
  a.pose = ''; a.dash = !!a.baby && !night_ && Math.random() < .6; [a.tx, a.tz] = out ? nearC(herdOf(o).c, 3.4) : spotOf(o, .4 + Math.random() * 2.2, 1.5 + Math.random() * 1.1);
}

/* ── Тайган: идёт за хозяином, сторожит загоны, пасёт стадо, гонит волка, приносит палку ── */
function dogStep(dt) {
  if (raidDog()) { dog.pose = ''; return; }
  const r = S.pets.dog, d = away_(dog, farmer); dog.run = false; if (d > 34) { dog.x = farmer.x - 5; dog.z = farmer.z + 4; }
  if (wolf && wolf.st !== 'flee' && (F.love(r) > 0 || away_(dog, wolf) < 9)) { dog.t = (dog.t || 0) + dt; if (away_(dog, wolf) > 1.5) { dog.run = true; dog.pose = ''; walk(dog, wolf.x, wolf.z, 6, dt); } else { dog.move = false; dog.pose = 'alert'; turnTo(dog, wolf.x, wolf.z, dt); if (dog.t > .7) { dog.t = 0; cry('dog'); dog.brave = (dog.brave || 0) + 1; if (F.love(r) > 2 && dog.brave > 3) chaseWolf(false); } } return; } dog.brave = 0;
  if (stick) { const q = stick; dog.pose = ''; if (q.st < 1) { dog.run = true; if (walk(dog, q.x, q.z, 6.5, dt)) { q.st = 1; dog.wait = .4; dog.pose = 'eat'; } } else if ((dog.wait -= dt) > 0) dog.move = false; else { dog.run = true; q.x = dog.x; q.z = dog.z; if (d < 1.1) { stick = null; dog.hold = dog.joy = tNow + 4; if (F.canCare(r, 'pet')) doCare(dog, 'pet'); else { cry('dog'); fx.push({ x: dog.x, z: dog.z, y: .9, it: null, txt: '♥', col: '#ff7d95', t: 0 }); } } else walk(dog, farmer.x, farmer.z, 5.5, dt); } return; }
  if (dog.hold > tNow) { dog.move = false; turnTo(dog, farmer.x, farmer.z, dt); dog.pose = dog.joy > tNow ? 'happy' : 'sit'; return; }
  const G = S.objs.find(o => o.n && grazing(o)), P = G || (r.m === 'guard' || sleepy()) && S.objs.find(o => o.n); let to = null; if (r.m === 'guard' || !cam.walk && G) { if (P) to = grazing(P) ? [herdOf(P).c[0] + 2.6, herdOf(P).c[1] + 1.4] : spotOf(P, KINDS[P.k].s / 2 + .9, KINDS[P.k].s + .7); }
  if (to) { if (Math.hypot(to[0] - dog.x, to[1] - dog.z) > .5) { dog.pose = ''; dog.still = 0; walk(dog, to[0], to[1], 2.6, dt); } else { dog.move = false; dog.still += dt; dog.pose = sleepy() ? 'lie' : dog.still % 26 < 15 ? 'sit' : 'lie'; } return; }
  if (d > (dog.move ? 1.1 : 1.7)) { dog.run = d > 3.5; dog.still = 0; dog.pose = ''; walk(dog, farmer.x + .5, farmer.z + .4, Math.min(farmer.ride ? 11 : 6, 1 + d * 1.3), dt); } else { dog.move = false; dog.still += dt; dog.pose = dog.still < 1.2 ? '' : dog.still < 14 ? 'sit' : 'lie'; if (dog.still > 14 && sleepy()) dog.pose = 'sleep'; }
}
function throwStick() { const a = cam.walk ? farmer.ry : Math.random() * 6.28; for (let i = 0; i < 12; i++) { const q = a + i * .5, x = farmer.x + Math.cos(q) * 6, z = farmer.z - Math.sin(q) * 6; if (walkFree(x, z)) { stick = { x, z, st: 0, x0: farmer.x, z0: farmer.z, t: 0 }; farmer.face = q; gesture('use', x, z); snd('plant'); return true; } } return false; }
function catLife(dt) { if (cat.hold > tNow) { cat.move = false; turnTo(cat, farmer.x, farmer.z, dt); cat.pose = cat.joy > tNow ? 'happy' : 'sit'; return; } catStep(dt); if (cat.move) cat.pose = ''; else { const k = hash(Math.floor(cat.x * 7), Math.floor(cat.z * 7)); cat.pose = sleepy() ? 'sleep' : k < .35 ? 'sit' : k < .6 ? 'lie' : k < .8 ? 'sleep' : 'eat'; } }

/* ── Конь: пасётся у айыла, приходит на свист, возит хозяина ── */
const pathLen = p => { let l = 0, a = [farmer.x, farmer.z]; for (const q of p) { l += Math.hypot(q[0] - a[0], q[1] - a[1]); a = q; } return l; }, rideV = () => 7.4 + F.love(S.pets.horse) * .5;
function whistle(up) { if (!S.pets.horse || farmer.ride) return; steed.call = 1; steed.up = !!up; steed.home = null; steed.hold = 0; steed.pose = ''; if (away_(steed, farmer) > 26) { for (let i = 0; i < 10; i++) { const a = i * .63 + 1, x = farmer.x + Math.cos(a) * 13, z = farmer.z + Math.sin(a) * 13; if (walkFree(x, z)) { steed.x = x; steed.z = z; break; } } } steed.way = route({ t: 'go', x: farmer.x, z: farmer.z, s: 0 }, steed).p; cry('whistle'); }
function mount() { if (!S.pets.horse || farmer.ride) return; farmer.ride = true; steed.call = 0; steed.rider = 0; steed.x = farmer.x; steed.z = farmer.z; cry('horse'); syncAgents(); rideBtn(); }
function dismount() { if (!farmer.ride) return; farmer.ride = false; delete steed.rider; steed.move = steed.run = false; steed.hold = tNow + 5; steed.x = farmer.x; steed.z = farmer.z; const c = Math.cos(farmer.ry + 1.57), s = -Math.sin(farmer.ry + 1.57); for (const k of [.9, -.9]) if (walkFree(farmer.x + c * k, farmer.z + s * k)) { farmer.x += c * k; farmer.z += s * k; break; } syncAgents(); rideBtn(); }
/** Кнопка и клавиша «верхом»: позвать коня, сесть, слезть. */
function ride() { audio(); if (!S.pets.horse) { toast('Коня подарит Бакай ата: пройди первую главу сказания', 'bad'); return; } if (farmer.ride) dismount(); else if (away_(steed, farmer) < 2.2) mount(); else { whistle(true); toast(S.pets.horse.n + ' скачет к тебе'); } }
function rideBtn() { const b = $('btn-ride'); b.hidden = !S.pets.horse || !cam.walk; b.classList.toggle('active', !!farmer.ride); b.setAttribute('aria-pressed', !!farmer.ride); }
function steedStep(dt) {
  if (!S.pets.horse) return; if (farmer.ride) { const m = away_(steed, farmer); steed.f = (steed.f + m * gait(steed)) % 1; steed.x = farmer.x; steed.z = farmer.z; steed.ry = farmer.ry; steed.move = m > .001; steed.run = steed.move && m / Math.max(dt, .001) > 5.6; steed.pose = ''; if (!cam.walk && !farmer.path.length && !Mini.on) dismount(); return; }
  if (steed.call) { steed.run = true; steed.pose = ''; const d = away_(steed, farmer); if (d < 1.5) { steed.call = 0; steed.run = steed.move = false; if (steed.up && (cam.walk || farmer.path.length)) mount(); else steed.hold = tNow + 8; return; } if (!steed.way.length || d < 6) walk(steed, farmer.x, farmer.z, 11, dt); else along(steed, steed.way, 11, dt); return; }
  steed.run = false; if (steed.hold > tNow) { steed.move = false; turnTo(steed, farmer.x, farmer.z, dt * .5); steed.pose = steed.joy > tNow ? 'happy' : ''; return; }
  const h = Math.hypot(steed.x - HOME.x, steed.z - HOME.z); if (h > 6 && !steed.home && away_(steed, farmer) > 11) steed.home = route({ t: 'go', x: HOME.x, z: HOME.z, s: 0 }, steed).p; if (steed.home) { steed.pose = ''; if (along(steed, steed.home, 3, dt)) steed.home = null; return; }
  if (steed.tx !== undefined) { if (walk(steed, steed.tx, steed.tz, .7, dt)) { steed.tx = undefined; steed.wait = 4 + Math.random() * 9; steed.pose = sleepy() ? 'sleep' : Math.random() < .75 ? 'eat' : ''; } return; } steed.move = false; if ((steed.wait -= dt) < 0) { steed.pose = ''; [steed.tx, steed.tz] = nearC(h > 6 ? [steed.x, steed.z] : [HOME.x, HOME.z], 2.4); }
}

/* ── Волк: приходит к загону ночью; его прогоняют, но не бьют ── */
function wolfTick() {
  if (wolf || tNow < wolfCd || busyScene() || !F.wolfDue()) return; const L = S.objs.filter(o => o.n), o = L[Math.floor(Math.random() * L.length)], c = grazing(o) ? herdOf(o).c : spotOf(o, KINDS[o.k].s / 2, KINDS[o.k].s + .8); let p = null;
  for (let i = 0; i < 40 && !p; i++) { const a = Math.random() * 6.283, r = 17 + Math.random() * 7, x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r; if (!inMap(x, z) && walkFree(x, z)) { const q = route({ t: 'go', x: c[0], z: c[1], s: 0 }, { x, z }); if (q.ok && q.p.length > 6) p = [x, z, q.p]; } } if (!p) { wolfCd = tNow + 20; return; }
  wolf = { k: 'wolf', id: 'wolf', v: 0, x: p[0], z: p[1], ry: 0, f: 0, R: .3, s: 1, st: 'come', way: p[2], back: p[2].slice().reverse().concat([[p[0], p[1]]]), o, t: 0, pose: '', ph: 0 }; cry('wolf'); toast('🐺 Волк крадётся к загону! Нажми на него и прогони', 'bad'); syncAgents();
}
function chaseWolf(man) { const w = wolf; if (!w || w.st === 'flee') return; if (man) gesture('hit', w.x, w.z); w.st = 'flee'; w.t = 0; w.way = w.back.filter(p => Math.hypot(p[0] - w.x, p[1] - w.z) > .5); const r = F.wolfEnd(w.o, true); snd('coin'); cry('dog'); toast(`${man ? 'Волк удрал!' : S.pets.dog.n + ' прогнал волка!'} Награда: ${fmt(r.c)} монет`, 'gold'); changed(); }
function wolfStep(dt) {
  const w = wolf; if (!w) return; w.t += dt; if (w.st === 'flee') { w.run = true; w.pose = ''; if (along(w, w.way, 6.5, dt) || w.t > 9) { wolf = null; wolfCd = tNow + 30; syncAgents(); } return; }
  if (away_(w, farmer) < 1.5 && cam.walk) { chaseWolf(true); return; } if (w.st === 'come') { if (along(w, w.way, 1.9, dt)) { w.st = 'wait'; w.t = 0; cry('wolf'); } return; }
  w.move = false; w.pose = 'alert'; const s = KINDS[w.o.k].s / 2; turnTo(w, w.o.x + s, w.o.z + s, dt); if (w.t > 32) { F.wolfEnd(w.o, false); wolfCd = tNow + 45; w.st = 'flee'; w.t = 0; w.way = w.back; toast('Волк распугал скот и ушёл. Животные обижены: приласкай их', 'bad'); changed(); }
}

/* ── Лесные находки: травы, облепиха, козу карын; место у каждой своё, раз в 12 минут новые ── */
function syncWild() {
  const s = F.wildSlot(), key = s + ':' + (S.wild.s === s ? S.wild.got.join() : ''); if (key === wildKey) return; wildKey = key; const had = new Map(wilds.map(a => [a.i + '/' + a.sl, a])); wilds = [];
  for (let i = 0; i < WILD_N; i++) { if (!F.wildHas(i)) continue; let a = had.get(i + '/' + s); if (!a) for (let t = 0; t < 14 && !a; t++) { const q = hash(s * 41 + i, t * 3 + 1) * 6.283, r = 15 + hash(s * 43 + i, t * 3 + 2) * (i < 7 ? 14 : 42), x = 12 + Math.cos(q) * r, z = 12 + Math.sin(q) * r; if (!inMap(x, z) && walkFree(x, z) && [0, 1, 2, 3].every(n => walkFree(x + [1, -1, 0, 0][n] * .8, z + [0, 0, 1, -1][n] * .8))) a = { k: 'wild', id: 'w' + i, i, sl: s, v: F.wildKind(i), x, z, y: groundY(x, z), ry: q, f: 0, R: .3, s: 1 }; } if (a) wilds.push(a); }
}

/* ── Забота ── */
function mood(a) {
  const o = a.o, r = a.rec, l = F.love(r); if (a.pose === 'sleep') return 'спит'; if (r.y > S.clock) return 'малыш, подрастает'; if (o && o.n && !o.f) return 'проголодался'; if (a.joy > tNow) return 'счастлив'; if (o && a.out) return 'пасётся'; return l > 3 ? 'обожает тебя' : l > 1 ? 'доволен' : l ? 'привыкает' : 'дичится, приласкай';
}
/** Погладить, почистить или угостить: сердца над животным, тёплый звук. */
function doCare(a, how, it) {
  const r = F.care(a.rec, kindOf(a), how, it); if (!r.ok) return r; a.hold = tNow + 4.5; a.joy = tNow + 3.5; for (let i = 0; i < (r.n > 8 ? 3 : 2); i++) setTimeout(() => fx.push({ x: a.x + (i - 1) * .25, z: a.z, y: .9 + (a.y || 0), it: i ? null : it || null, txt: '♥', col: '#ff7d95', t: 0 }), i * 220);
  cry(kindOf(a)); if (r.up) { snd('level'); toast(`${a.rec.n}: привязанность ${'♥'.repeat(r.h)}`, 'gold'); } else if (how === 'treat') toast(r.like ? a.rec.n + ' в восторге!' : a.rec.n + ' съел, но любит другое'); changed(); return r;
}
/** Животное, волк или находка под пальцем. В загоне — только вблизи: издалека нажатие открывает загон. */
function beastAt(px, py) { let best = null, bd = 1; for (const a of agents) { if (!a.rec && !a.foe && a.k !== 'wild' && a.k !== 'wolf' || a.foe && a.h <= 0) continue; if (a.o && !a.out && !cam.walk && (cam.mode === '3d' ? cam.dist > 13 : cam.zoom < 1.6)) continue; const y = a.y || 0, p = project(a.x, y + a.R * .9, a.z), q = project(a.x, y + a.R * 2.6, a.z); if (!p || !q) continue; const r = Math.max(a.o ? 13 : 19, Math.min(60, (p[1] - q[1]) * .95)), d = Math.hypot(p[0] - px, p[1] - py) / r; if (d < bd) { bd = d; best = a; } } return best; }

function stepAgents(dt) {
  if (Intro.on) { Intro.step(dt); return; }
  for (const a of agents) if (a.o && a.k !== 'wolf') penStep(a, dt); catLife(dt);
  if (farmer.path.length) { const [x, z] = farmer.path[0], L = pathLen(farmer.path), far = L > 4; if (!farmer.ride && !cam.walk && L > 16 && S.pets.horse && !steed.call) whistle(true); if (walk(farmer, x, z, farmer.ride ? Math.min(rideV(), 2.5 + L * 1.6) : far ? 4.9 : 3.7, dt)) farmer.path.shift(); farmer.run = farmer.ride ? L > 3 : far; } else { farmer.move = false; if (!cam.walk) farmer.run = false; }
  if (!cam.walk) farmer.y = groundY(farmer.x, farmer.z); if (farmer.next && !farmer.path.length) { const g = farmer.next; farmer.next = null; gesture(...g); } const A = farmer.act; if (A && (A.t += dt) >= A.d) farmer.act = null;
  Mini.step(dt); steedStep(dt); dogStep(dt); wolfStep(dt); for (const a of [dog, cat, steed, wolf]) if (a) a.y = groundY(a.x, a.z); for (const a of agents) if (a.o && a.k !== 'wolf') a.y = a.out || a.way.length ? groundY(a.x, a.z) : 0;
}

/** Голоса: синтез, без записей. */
function cry(k) {
  if (!cfg.snd || !ac || ac.state !== 'running') return; const t = ac.currentTime, v = (type, f, d, at = 0, g0 = .3, lfo = 0) => { const o = ac.createOscillator(), g = ac.createGain(), b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = Math.max(700, f[0] * 5); o.type = type; o.frequency.setValueAtTime(f[0], t + at); f.slice(1).forEach((q, i) => o.frequency.linearRampToValueAtTime(q, t + at + d * (i + 1) / (f.length - 1))); if (lfo) { const l = ac.createOscillator(), m = ac.createGain(); l.frequency.value = lfo; m.gain.value = f[0] * .06; l.connect(m); m.connect(o.frequency); l.start(t + at); l.stop(t + at + d); } g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(g0, t + at + d * .15); g.gain.linearRampToValueAtTime(g0 * .7, t + at + d * .7); g.gain.linearRampToValueAtTime(0, t + at + d); o.connect(b); b.connect(g); g.connect(master); o.start(t + at); o.stop(t + at + d + .03); };
  if (k === 'dog') { v('sawtooth', [330, 480, 210], .11, 0, .35); v('sawtooth', [310, 450, 200], .12, .19, .3); } else if (k === 'cat') v('triangle', [520, 760, 480], .4, 0, .25, 9); else if (k === 'cow') v('sawtooth', [120, 165, 105], .95, 0, .3); else if (k === 'yak') v('sawtooth', [80, 100, 70], .8, 0, .32, 18); else if (k === 'sheep') v('sawtooth', [420, 440, 380], .5, 0, .2, 13); else if (k === 'goat') v('sawtooth', [540, 580, 470], .42, 0, .2, 16); else if (k === 'hen') { for (let i = 0; i < 3; i++) v('square', [700, 900, 520], .07, i * .13, .12); }
  else if (k === 'horse') v('sawtooth', [900, 1150, 700, 420], .75, 0, .2, 15); else if (k === 'wolf') v('triangle', [240, 520, 540, 360], 1.9, 0, .4, 5); else if (k === 'whistle') { v('sine', [1500, 2300], .16, 0, .25); v('sine', [2300, 1600], .28, .2, .25); }
}
