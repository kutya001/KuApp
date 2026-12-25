'use strict';
/* ═══ ОБЛЁТ ДОЛИНЫ при входе: живая картинка игры, а не ролик ═══
 * Камера проходит над горами, ставкой Манаса, озером и караван-сараем, показывает, каким может стать айыл (временная ферма-образец),
 * и сквозь туман плавно опускается к настоящей ферме игрока. Пропуск — нажатием. Повторный вход — короткий спуск камеры. */
let fly = null;
/** Плавно перевести камеру обзора: to — куда (x, z, y, yaw, pitch, dist, zoom), d — секунд. */
function camFly(to, d = 1.1, cb) { if (cam.walk) { if (cb) cb(); return; } const from = {}; for (const k in to) from[k] = cam[k]; if (to.yaw !== undefined) { let q = to.yaw - cam.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); to = Object.assign({}, to, { yaw: cam.yaw + q }); } fly = { from, to, t: 0, d: reduced ? .01 : d, cb }; camGo = false; }
function flyStep(dt) { const f = fly; if (!f) return; f.t += dt; const k = Math.min(1, f.t / f.d), e = k * k * (3 - 2 * k); for (const n in f.to) cam[n] = f.from[n] + (f.to[n] - f.from[n]) * e; if (k >= 1) { fly = null; if (f.cb) f.cb(); } }
const camFree = () => { fly = null; camGo = false; };
/* За фермером, когда он уходит далеко: камера обзора идёт следом, пока игрок сам её не сдвинет. */
let camGo = false; function camFollow(x, z) { if (!cam.walk && Math.hypot(x - cam.x, z - cam.z) > 9) camGo = true; }
function followStep(dt) { if (!camGo || cam.walk || fly || busyScene()) return; const q = 1 - Math.exp(-2.6 * dt); cam.x += (farmer.x - cam.x) * q; cam.z += (farmer.z - cam.z) * q; if (cam.dist > 24) cam.dist += (24 - cam.dist) * q * .5; clampCam(); if (!farmer.path.length && Plan.idle && Math.hypot(farmer.x - cam.x, farmer.z - cam.z) < .5) camGo = false; }

/** Широкие полосы и спрятанные кнопки: сцена идёт. */
function cineOn(k) { document.body.classList.add('cine', 'cine-' + k); $('mini-x').hidden = k !== 'mini'; } function cineOff() { document.body.classList.remove('cine', 'cine-intro', 'cine-talk', 'cine-mini'); $('mini-x').hidden = true; }
const busyScene = () => Intro.on || !!Mini.on || Talk.on;

const Intro = (() => {
  const I = { on: false, actors: null }; let real = null, scene = 0, t = 0, done = null, mus = null, list = null, veil = 0, swapped = false, last = null;
  /* широкий экран и узкий телефон: на узком камера дальше */
  const far = () => W < H ? 1.35 : 1;
  const SHOTS = [
    { d: 6.2, a: [16, 16, .45, .13, 60, 13], b: [14, 14, .12, .3, 45, 4], h: 'Ала-Тоо', s: 'Говорят, это было, когда кыргызы возвращались на землю предков' },
    { d: 5, a: [61, 5, -.95, .2, 21, 1.6], b: [62, 4, -.35, .17, 15, 1.9], h: 'Манас баатыр', s: 'собирал рассыпанный народ, как зерно в ладонь' },
    { d: 4.4, a: [-27, 37, -2.6, .32, 25, 1], b: [-28, 38, -2.2, .27, 20, .8], h: 'Кең-Көл', s: 'У чистой воды ставили юрты и пасли скот' },
    { d: 4.2, a: [57, 22, .8, .32, 23, 1], b: [59, 20, .4, .3, 17, .8], h: 'Шёлковый путь', s: 'По большой дороге снова шли караваны' },
    { d: 7, a: [12, 12, 1.15, .56, 40, .4], b: [12, 13, .35, .4, 25, .6], h: 'Твой айыл', s: 'Таким он может стать. А начнётся всё с одной грядки', demo: 1 }];
  /** Ферма-образец: большой ухоженный айыл. Живёт только в памяти, в сохранение не попадает. */
  function showcase() {
    const s = newState(77); useState(s); s.coins = 5e6; s.xp = xpAt[30]; s.barn = 20; s.house = 4; s.land.fill(1); s.quest = 99; s.pets.horse = mkPet('horse'); s.tale = { c: TALE.length, s: 0, b: 0 };
    const near = (k, x, z) => { let b = null, bd = 1e9; for (let i = 0; i < N * N; i++) { const X = i % N, Z = i / N | 0, d = Math.hypot(X - x, Z - z); if (d < bd && F.fits(k, X, Z)) { bd = d; b = [X, Z]; } } if (!b || bd > 5) return null; const r = F.build(k, b[0], b[1]); if (r.ok && r.o.l) r.o.l = 3; return r.ok ? r.o : null; };
    for (const [k, x, z] of [['tent_k', 1, 1], ['yurt', 18, 1], ['coop', 1, 6], ['cows', 5, 1], ['sheep', 19, 6], ['stable', 19, 11], ['goats', 1, 10], ['yaks', 19, 16], ['mill', 15, 1], ['bakery', 9, 1], ['dairy', 1, 14], ['loom', 15, 6], ['kitchen', 1, 18], ['press', 20, 20], ['fount', 11, 13], ['tuu', 6, 6], ['jamby', 9, 6], ['juk', 13, 5], ['petro', 17, 5], ['pond', 5, 12], ['swing', 16, 14], ['well', 9, 12]]) { const o = near(k, x, z); if (o && KINDS[k].pen) { while (F.buyAnimal(o).ok); for (const a of F.herd(o)) a.l = 60; o.f = o.n; o.s = 0; o.e = 1e12; } if (o && o.q) { const r = Object.keys(RECIPES).find(r => RECIPES[r].at === k); o.q.push({ r, s: 0, e: 1e12 }); } }
    const cs = Object.keys(CROPS); for (let z = 16; z < 23; z++) if (z !== 19) for (let x = 5; x < 18; x++) if (x !== 11 && F.fits('bed', x, z)) { const r = F.build('bed', x, z); if (r.ok) { F.plant(r.o, cs[(z * 3 + (x > 11 ? 5 : 0)) % cs.length]); r.o.w = 1; r.o.s = -1e6; r.o.e = z % 3 ? -1 : 1e6 * (x % 3); } }
    for (const o of s.objs) if (o.k === 'bed' && !o.c) F.plant(o, cs[o.x % cs.length]); for (let z = 15; z < 24; z++) if (F.fits('path', 11, z)) F.build('path', 11, z); for (let x = 5; x < 18; x++) if (F.fits('path', x, 19)) F.build('path', x, 19);
    for (const [x, z] of [[4, 15], [18, 15], [4, 23], [18, 23], [11, 15], [7, 9], [16, 9]]) near('lamp', x, z); for (const [k, x, z] of [['apple_t', 13, 9], ['apple_t', 14, 10], ['cherry_t', 5, 9], ['cherry_t', 6, 10], ['flowers', 12, 12], ['flowers', 10, 12], ['flowers', 13, 13], ['bush', 8, 14], ['bush', 15, 13], ['hive', 13, 7], ['hive', 14, 7], ['shyrdak', 10, 8], ['shyrdak', 11, 8]]) near(k, x, z);
    s.clock = 6.2 * MIN; for (let i = 0; i < 40 && F.weather() !== 'sun'; i++) s.clock += DAY; for (const o of s.objs) { if (o.e === 1e12 || o.e > 1e5) o.e += s.clock; for (const q of o.q || []) q.e = 1e15; } F.ev.length = 0;
  }
  const fresh = () => { seen.clear(); flocks.clear(); wildKey = ''; agents = []; touch(); sync(); };
  /** Музыка: щипки комуза по пентатонике, без записей. */
  function melody(len) { if (!cfg.snd || !ac) return; mus = ac.createGain(); mus.gain.value = .0001; mus.gain.linearRampToValueAtTime(.75, ac.currentTime + 1); mus.connect(master); const t0 = ac.currentTime + .3, P = [0, 3, 5, 7, 10, 12, 15], M = [0, 2, 3, 4, 3, 2, 1, 0, 0, 3, 4, 5, 4, 3, 4, 2, 3, 5, 6, 5, 4, 3, 2, 3, 1, 0], pl = (f, at, d, v) => { const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), b = ac.createBiquadFilter(); o.type = 'triangle'; o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 1.003; b.type = 'lowpass'; b.frequency.setValueAtTime(f * 7, at); b.frequency.exponentialRampToValueAtTime(f * 1.4, at + d); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + .006); g.gain.exponentialRampToValueAtTime(.001, at + d); o.connect(b); o2.connect(b); b.connect(g); g.connect(mus); o.start(at); o2.start(at); o.stop(at + d); o2.stop(at + d); };
    let a = 0, i = 0; while (a < len) { const long = i % 8 === 7, n = M[i % M.length], f = 196 * Math.pow(2, P[n] / 12); pl(f, t0 + a, 1.1, .3); if (i % 2 === 0) pl(98, t0 + a, 1.6, .24); if (i % 4 === 0) pl(147, t0 + a + .03, 1.4, .16); if (i % 8 === 4) { pl(f, t0 + a + .16, .5, .16); pl(f, t0 + a + .28, .5, .13); } a += long ? .95 : i % 4 === 3 ? .5 : .36; i++; } }
  const hush = () => { if (mus) { const g = mus; mus = null; g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + 1.2); setTimeout(() => g.disconnect(), 1500); } };
  const say = q => { const e = $('cine-t'); e.classList.remove('in'); if (!q) return; setTimeout(() => { if (!I.on) return; $('cine-h').textContent = q.h; $('cine-s').textContent = q.s; e.classList.add('in'); }, 260); };
  const put = (c, k) => { const f = far(); [cam.x, cam.z, cam.yaw, cam.pitch, cam.dist, cam.y] = c.a.map((v, i) => { const r = v + (c.b[i] - v) * k; return i === 4 ? r * (i === 4 ? f : 1) : r; }); };
  /** Вход в игру. full — весь облёт; иначе только спуск камеры к ферме. */
  function play(full, cb) {
    if (I.on) return; I.on = true; done = cb; scene = 0; t = 0; swapped = false; veil = 1; cam.walk = false; last = { x: 12, z: 11.5, yaw: .5, pitch: .78, dist: W < H ? 25 : 21, y: .4 }; list = full ? SHOTS : []; cineOn('intro'); $('cine').hidden = false; $('cine').classList.toggle('short', !full);
    if (full) { real = { S, F }; if (S.pets.horse === undefined) S.pets.horse = null; showcase(); fresh(); melody(27); put(SHOTS[0], 0); say(SHOTS[0]); } else { real = null; swapped = true; }
  }
  function home() { if (!swapped && real) { S = real.S; F = real.F; swapped = true; farmer.x = 12.5; farmer.z = 10.8; farmer.path = []; farmer.act = null; farmer.ride = false; fresh(); } }
  function finish() { if (!I.on) return; home(); hush(); I.on = false; real = null; Object.assign(cam, last); $('cine').hidden = true; $('cine-v').style.opacity = 0; cineOff(); const f = done; done = null; if (f) f(); }
  function skip() { if (!I.on || !list.length || scene >= list.length) return; veil = Math.max(veil, .001); scene = list.length; t = -.45; say(null); }
  function step(dt) {
    if (!I.on) return; dt = Math.min(dt, .1); t += dt; const q = list[scene]; if (q) {
      put(q, Math.max(0, Math.min(1, t / q.d)) ** 1.02); S.clock += dt * MIN * .13; veil = scene ? Math.max(0, 1 - t / .5, 1 - (q.d - t) / .45) : Math.max(0, 1 - t / 1.4, 1 - (q.d - t) / .45);
      if (q.demo && !farmer.path.length && !farmer.act) { const b = S.objs.filter(o => o.k === 'bed'), o = b[Math.floor(Math.random() * b.length)]; sendFarmer(o, true); gesture('water', ...mid(o)); }
      if (t >= q.d) { scene++; t = 0; say(list[scene]); }
    } else {                                                // туман → своя ферма → камера опускается
      if (t < 0) { veil = 1 + t / .45; $('cine-v').style.opacity = Math.max(0, Math.min(1, veil)); return; } home(); const D = 3.1, k = Math.min(1, t / D), e = 1 - Math.pow(1 - k, 3); cam.x = last.x; cam.z = last.z; cam.y = last.y; cam.yaw = last.yaw + (1 - e) * 1.1; cam.pitch = last.pitch + (1 - e) * .12; cam.dist = last.dist + (1 - e) * 34; veil = Math.max(0, 1 - t / 1.1); if (k >= 1) { finish(); return; }
    } $('cine-v').style.opacity = Math.max(0, Math.min(1, veil));
  }
  return Object.assign(I, { play, back() { if (list.length && scene >= list.length || !list.length) finish(); else skip(); }, skip, step, finish, SHOTS });
})();
