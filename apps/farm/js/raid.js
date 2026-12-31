'use strict';
/* ═══ НАБЕГИ И СОБЫТИЯ ДНЯ ═══
 * Бой — отдельная модель без экрана (Raid ниже): её же гоняет проверка баланса в tests/games.test.mjs.
 * У врага не «здоровье», а смелость: стрела, камча, лай и всадники её сбивают; кончилась — враг бросает добычу и удирает. Никого не ранят.
 * Когда приходят, что уносят и чем платят — engine.js (F.raidPlan, F.steal, F.raidEnd). */

/* ═══ ЯДРО НАБЕГА */
const FOES = {
  wolf:  { n: 'Волк', h: 2, v: 2.5, run: 6.2, load: 4.4, work: 6 },
  thief: { n: 'Барымтач', h: 3, v: 3, run: 6, load: 3.4, work: 6 },
  rival: { n: 'Соперник', h: 4, v: 2.7, run: 5.6, load: 3.2, work: 7 }
};
const RAID = { step: 1 / 30, gap: 26, towerR: 9.5, towerT: 3.8, dogR: 13, dogT: 2.6, menT: 1.7, heroR: 11, heroT: .75, whip: 1.9 };
/** Бой. plan — F.raidPlan; W — мир вокруг: route(n) → [дорога, цель], hero, towers, dogs, men, walk(кто, x, z, скорость, dt), take(враг, цель), back(добыча), lost(добыча), fear(цель), fence(цель), ev(что, враг, …). */
function makeRaid(plan, W) {
  const R = { k: plan.k, lv: plan.lv, all: plan.all, t: -plan.warn, wave: 0, waves: plan.waves, foes: [], beat: 0, lost: 0, over: false, aim: null, cd: 0, acc: 0, nid: 1 }, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); let next = 0;
  const spawn = () => { const n = plan.waves[R.wave++], r = W.route(plan.k); next = R.t + RAID.gap; if (!r) return; const kind = { wolves: 'wolf', thieves: 'thief', rivals: 'rival' }[plan.k], D = FOES[kind], h = D.h + (plan.grit || 0); for (let i = 0; i < n; i++) { const a = i * 2.4, q = i ? .55 + (i % 3) * .2 : 0, off = [Math.cos(a) * q, Math.sin(a) * q], way = r.way.map(([x, z], j) => j > r.way.length - 3 ? [x, z] : [x + off[0], z + off[1]]); R.foes.push({ id: 'foe' + R.nid++, kind, x: way[0][0], z: way[0][1], ry: 0, f: 0, h, h0: h, st: 'come', wait: i * .45, way: way.slice(1), back: way.slice().reverse(), to: r.to, t: 0, loot: null, move: false, run: false, i }); } W.ev('wave', null, R.wave); };
  const flee = f => { f.st = 'flee'; f.t = 0; let b = 0, bd = 1e9; f.back.forEach((p, i) => { const d = Math.hypot(p[0] - f.x, p[1] - f.z); if (d < bd) { bd = d; b = i; } }); f.way = f.back.slice(Math.min(b + 1, f.back.length - 1)); };
  /** Сбить смелость: by — кто (hero, tower, dog, men). */
  R.hit = (f, n, by) => { if (f.st === 'gone' || f.h <= 0) return false; f.h -= n; f.sh = R.t; W.ev('hit', f, by); if (f.h > 0) return true; if (f.loot) { W.back(f.loot, f); f.loot = null; } R.beat++; flee(f); W.ev('beat', f, by); return true; };
  R.live = () => R.foes.filter(f => f.st !== 'gone' && f.h > 0);
  const near = (p, r) => { let b = null, bd = r; for (const f of R.foes) if (f.st !== 'gone' && f.h > 0) { const d = dist(p, f) - (f.loot ? 2 : 0); if (d < bd) { bd = d; b = f; } } return b; };
  R.near = near;
  /** Герой стреляет или, вблизи, щёлкает камчой. */
  R.shoot = f => { const H = W.hero; if (R.cd > 0 || !f || f.h <= 0 || f.st === 'gone' || dist(H, f) > RAID.heroR) return false; const close = dist(H, f) < RAID.whip; R.cd = RAID.heroT; W.ev(close ? 'whip' : 'arrow', f, H); R.hit(f, close ? 2 : 1, 'hero'); return true; };
  function tick(dt) {
    R.t += dt; if (R.t < 0) return; R.cd = Math.max(0, R.cd - dt); if (R.wave < R.waves.length && (!R.wave || R.t >= next || !R.live().length && R.t > next - RAID.gap + 4)) spawn();
    for (const f of R.foes) {
      const D = FOES[f.kind]; if (f.st === 'gone') continue; f.t += dt; f.run = false; if (f.wait > 0) { f.wait -= dt; f.move = false; continue; }
      if (f.st === 'come') { let left = dt * D.v; while (left > 0 && f.way.length) { const d = Math.hypot(f.way[0][0] - f.x, f.way[0][1] - f.z); W.walk(f, f.way[0][0], f.way[0][1], left / dt, dt); if (d > left) break; left -= d; f.way.shift(); } if (!f.way.length) { f.st = 'work'; f.t = 0; f.move = false; f.need = D.work + W.fence(f.to) * .8; W.ev('work', f); } }
      else if (f.st === 'work') { f.move = false; if (f.t >= f.need) { f.loot = f.kind === 'wolf' ? null : W.take(f, f.to); if (f.kind === 'wolf') { W.fear(f.to); R.lost++; f.sly = 1; } flee(f); W.ev('steal', f); } }
      else { f.run = !f.loot; let left = dt * (f.loot ? D.load : D.run); while (left > 0 && f.way.length) { const d = Math.hypot(f.way[0][0] - f.x, f.way[0][1] - f.z); W.walk(f, f.way[0][0], f.way[0][1], left / dt, dt); if (d > left) break; left -= d; f.way.shift(); } if (!f.way.length) { f.st = 'gone'; if (f.loot) { R.lost++; W.lost(f.loot); W.ev('lost', f); } } }
    }
    for (const w of W.towers) { w.cd = (w.cd || 0) - dt; if (w.cd <= 0) { const f = near(w, RAID.towerR); if (f) { w.cd = RAID.towerT; W.ev('arrow', f, w); R.hit(f, 1, 'tower'); } } }
    for (const [L, reach, T, v, by] of [[W.dogs, RAID.dogR, RAID.dogT, 5.6, 'dog'], [W.men, 60, RAID.menT, 7, 'men']]) for (const a of L) {
      a.cd = Math.max(0, (a.cd || 0) - dt); a.push = by === 'men' && a.cd > RAID.menT - .5; const f = near(by === 'dog' ? a.home || a : a, reach); a.busy = !!f; if (!f) continue; if (dist(a, f) > 1.35) { a.run = true; W.walk(a, f.x, f.z, v, dt); } else { a.move = a.run = false; if (a.cd <= 0) { a.cd = T; W.ev(by, f, a); R.hit(f, 1, by); } }
    }
    if (R.aim) { if (R.aim.h <= 0 || R.aim.st === 'gone') R.aim = null; else R.shoot(R.aim); }
    if (R.wave >= R.waves.length && R.foes.every(f => f.st === 'gone' || f.h <= 0 && f.t > 1.2)) R.over = true;
  }
  R.step = dt => { R.acc = Math.min(.25, R.acc + dt); while (R.acc >= RAID.step && !R.over) { R.acc -= RAID.step; tick(RAID.step); } };
  return R;
}
/* ═══ КОНЕЦ ЯДРА НАБЕГА ═══ */

/* ── Сцена: враги, псы и всадники ходят как обычные агенты (herd.js), стрелы и метки — поверх поля ── */
let raid = null, arrows = [], guards = [], guests = [], stormT = 0;     // raid: { R — бой, plan, led — угоняемый скот, auto — герой сам ищет врага }
const FOE_ICON = { wolf: '🐺', thief: '🐎', rival: '🚩' }, raidHot = () => !!raid && raid.R.t >= 0, countT = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
/** Дорога врага: от края долины к стаду или амбару. Обхода нет — напрямик. */
function raidRoute(k) {
  const L = S.objs.filter(o => k === 'rivals' ? o.k === 'barn' : o.n), o = L[Math.floor(Math.random() * L.length)]; if (!o) return null; const s = KINDS[o.k].s, c = k !== 'rivals' && grazing(o) ? herdOf(o).c : spotOf(o, s / 2, s + .8);
  for (let i = 0; i < 24; i++) { const a = Math.random() * TAU, r = 19 + Math.random() * 7, x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r; if (inMap(x, z) || !walkFree(x, z)) continue; const q = route({ t: 'go', x: c[0], z: c[1], s: 0 }, { x, z }); if (q.ok && q.p.length > 7) return { way: [[x, z], ...q.p], to: o }; }
  const d = c[0] < N / 2 ? -1 : 1; return { way: Array.from({ length: 9 }, (_, i) => [c[0] + d * (20 - i * 2.5), c[1]]), to: o };
}
/** Тобеты живут у конур всегда, джигиты — пока сыты. Нужны и без набега: сторожат, лежат, ездят у стана. */
function syncGuards() {
  const men = F.menOn() > 0, L = []; for (const o of S.objs) if (o.k === 'kennel' || o.k === 'camp' && men) for (let i = 0; i < (o.k === 'camp' ? 2 : 1); i++) { const id = 'g' + o.id + '.' + i, p = o.k === 'camp' ? spotOf(o, .4 + i * 1.2, 2.5) : spotOf(o, .5, 1.25); let a = guards.find(a => a.id === id); if (!a) a = Object.assign({ id, x: p[0], z: p[1], ry: i, f: 0, s: 1, ph: i, pose: '', guard: o.k }, o.k === 'camp' ? { k: 'horse', v: (o.id + i) % 4, rider: 6 + i, R: .5 } : { k: 'dog', v: 1, R: .3 }); a.home = { x: p[0], z: p[1] }; L.push(a); } guards = L;
}
const raidAgents = () => [...guards, ...guests, ...(raid ? [...raid.R.foes.filter(f => f.st !== 'gone' && !(f.wait > 0)), ...raid.led] : [])];
function raidStart(k) {
  const plan = F.raidPlan(k), R = {}; raid = { plan, led: [], auto: false, R }; syncGuards(); const D = RAIDERS[plan.k], tw = S.objs.filter(o => o.k === 'tower').map(o => { const [x, z] = mid(o); return { x, z, y: 2.5 }; }), dogs = guards.filter(a => a.guard === 'kennel');
  if (F.love(S.pets.dog) > 0) dogs.push(dog);
  raid.R = makeRaid(plan, { hero: farmer, towers: tw, dogs, men: guards.filter(a => a.guard === 'camp'), walk, route: raidRoute, fence: F.fences,
    take: (f, o) => { if (f.kind === 'thief') { const q = F.steal(o); if (!q) return null; const [k, r, v] = AK[q.k]; raid.led.push({ k, id: 'led' + f.id, v: 0, sp: v, R: r, s: 1, x: f.x, z: f.z, ry: 0, f: 0, pose: '', by: f, q }); changed(); syncAgents(); return q; } const q = F.grab(); changed(); return q; },
    back: (q, f) => { raid.led = raid.led.filter(a => a.by !== f); if (q.it) { F.ungrab(q); toast(`Отбили: ${ITEMS[q.it].n.toLowerCase()} ×${q.n}`, 'good'); } else { const r = F.bring(q); toast(r.c ? `${q.a.n}: загона нет, отдано монетами — ${fmt(r.c)}` : `${q.a.n} снова дома!`, 'good'); } changed(); syncAgents(); },
    lost: q => { raid.led = raid.led.filter(a => a.q !== q); if (!q.it) F.gone(q); }, fear: o => F.scared(o), ev: raidEv });
  snd('err'); cry(plan.k === 'wolves' ? 'wolf' : 'horse'); if (coach) hideCoach(); toast(`${D.e} ${D.n}! ${D.t}`, 'bad'); alarm(); syncAgents();
}
function raidEv(k, f, a) {
  if (k === 'wave') { for (const f of raid.R.foes) if (!f.foe) Object.assign(f, { foe: 1, v: f.i % 4, R: f.kind === 'wolf' ? .3 : .5, s: 1, pose: '', ph: f.i }, f.kind === 'wolf' ? { k: 'wolf' } : { k: 'horse', rider: f.kind === 'thief' ? 8 + f.i % 2 : 10 + f.i % 2 }); cry(raid.plan.k === 'wolves' ? 'wolf' : 'horse'); syncAgents(); if (raid.plan.waves.length > 1) toast(`Заход ${a} из ${raid.plan.waves.length}`, 'bad'); return; }
  if (k === 'arrow') { if (a === farmer) { gesture('use', f.x, f.z); snd('click'); } arrows.push({ x: a.x, z: a.z, y: a.y > 1 ? a.y : .9 + groundY(a.x, a.z), f, t: 0 }); } else if (k === 'whip') { gesture('hit', f.x, f.z); snd('build'); }
  else if (k === 'dog') cry('dog'); else if (k === 'work') { f.pose = f.kind === 'wolf' ? 'alert' : ''; if (f.kind === 'wolf') cry('wolf'); }
  else if (k === 'steal') { f.pose = ''; toast(f.kind === 'wolf' ? 'Волк напугал скот' : f.loot ? f.loot.it ? `Уносят из амбара: ${ITEMS[f.loot.it].n.toLowerCase()} ×${f.loot.n}. Догони!` : `Уводят: ${f.loot.a.n}. Догони, пока не ушли!` : 'Соперник уехал ни с чем', f.loot || f.kind === 'wolf' ? 'bad' : ''); }
  else if (k === 'beat') { f.pose = ''; spark(f.x, .9, f.z, 10, 0xffe08a, 1.6); fx.push({ x: f.x, z: f.z, y: 1.2, it: null, txt: 'Удирает!', col: '#ffe08a', t: 0 }); if (a === 'hero') snd('coin'); }
  else if (k === 'hit') spark(f.x, .8, f.z, 4, 0xe8d8b0, 1);
}
/** Нажали на врага: герой стреляет, пока враг не дрогнет; далеко — сам подойдёт на выстрел. */
function raidHit(f) { if (!raid || f.h <= 0 || f.st === 'gone') return; raid.R.aim = f; raid.go = 0; if (!cam.walk) farmer.path = []; raid.R.shoot(f); }
const raidAim = () => raidHot() && !!raid.R.aim && !cam.walk, raidDog = () => raidHot() && dog.busy;
function raidStep(dt) {
  for (const a of guards) if (!raidHot() || !a.busy) { a.run = false; a.push = false; if (Math.hypot(a.x - a.home.x, a.z - a.home.z) > .3) walk(a, a.home.x, a.home.z, 2.6, dt); else { a.move = false; a.pose = a.guard === 'kennel' ? raid ? 'alert' : night > .5 ? 'sleep' : 'lie' : ''; } } else a.pose = '';
  for (const a of guests) guestStep(a, dt);
  for (const a of arrows) a.t += dt * 4; if (arrows.length) arrows = arrows.filter(a => a.t < 1);
  if (!raid || busyScene()) return; const R = raid.R; R.step(dt); if (R.aim && R.aim.st === 'gone') R.aim = null;
  if (raid.auto && !R.aim && R.t >= 0) R.aim = R.near(farmer, 60);
  if (raidAim()) { const f = R.aim, d = away_(farmer, f); if (d < RAID.heroR - 1.5) { farmer.path = []; farmer.move = false; } else if (tNow > (raid.go || 0)) { raid.go = tNow + .7; farmer.path = route({ t: 'go', x: f.x, z: f.z, s: 0 }).p; } }
  for (const a of raid.led) { const d = away_(a, a.by); if (d > .95) walk(a, a.by.x, a.by.z, d > 2 ? 6 : 3.6, dt); else a.move = false; }
  for (const a of raidAgents()) a.y = groundY(a.x, a.z); const n = R.foes.filter(f => f.st !== 'gone' && !(f.wait > 0)).length; if (n !== raid.seen) { raid.seen = n; syncAgents(); } if (R.over) raidDone();
}
function raidDone() {
  const R = raid.R, first = !S.raid.n, r = F.raidEnd(R), g = S.raid.gone.length; raid = null; dog.busy = false; for (const a of guards) a.busy = false; farmer.path = []; syncAgents(); snd(r.win ? 'level' : 'coin');
  toast(`${r.win ? 'Набег отбит!' : 'Набег закончился.'} Отогнали ${R.beat} из ${R.all}. +${fmt(r.c)} монет, ⭐ ${r.xp}${g ? `. Угнано: ${g}, скот вернётся сам` : ''}`, r.win ? 'gold' : ''); if (first && !panel) open({ t: 'raid' }); changed(); alarm();
}
/** Раз в четверть секунды: кто вернулся, что началось и что закончилось. */
function raidTick() {
  for (const q of F.home()) { toast(q.c ? `${q.n}: загона нет, отдано монетами — ${fmt(q.c)}` : `${q.n} вернулся из угона домой`, 'good'); changed(); }
  const e = F.eventEnd(); if (e) { if (e.t === 'toiend') toast(e.on ? 'Той отгуляли на славу!' : 'Гости уехали: на той не успели собрать угощение'); else { snd('coin'); toast(e.n ? `Буря прошла. Закреплено ${e.n} из ${e.m}: +${fmt(e.c)} монет` : 'Буря прошла. Скот напуган: в следующий раз закрепи загоны', e.n ? 'gold' : 'bad'); } changed(); syncAgents(); }
  if (!busyScene() && !anyOv()) { if (!raid && !wolf && !S.storm && !(S.toi && S.toi.on) && F.raidDue()) raidStart(); else if (!raid) { const e = F.dayEvent(); if (e) { snd('level'); toast(e.t === 'toi' ? '📯 Гонец: соседи зовут на той! Помоги с угощением' : '🌪 Идёт буря! Закрепи юрты и загоны', e.t === 'toi' ? 'gold' : 'bad'); changed(); } } }
  const n = S.objs.reduce((a, o) => a + (o.k === 'kennel' || o.k === 'camp' ? o.id : 0), 0) + F.menOn() * 1e6; if (n !== raidTick.n) { raidTick.n = n; syncGuards(); syncAgents(); } syncGuests(); alarm();
}
/** Гости тоя: стоят кругом у боз үй и танцуют; первый — гонец верхом, ждёт с приглашением. */
function syncGuests() {
  const T = S.toi, want = !T ? 0 : T.on ? 7 : 1; if (guests.length === want && (!want || guests.key === T.on)) return; guests = []; guests.key = T ? T.on : 0; const h = S.objs.find(o => o.k === 'house'), [cx, cz] = spotOf(h, 1.5, 5.6);
  if (T && !T.on) guests.push({ k: 'horse', id: 'guest0', v: 1, rider: 7, R: .5, s: 1, ry: Math.PI / 2, f: 0, pose: '', ph: 0, x: cx - 13, z: cz + 1, to: [cx + 1.6, cz - .6] });
  else if (T) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; guests.push({ k: 'npc', id: 'guest' + i, v: [1, 3, 5, 2, 4, 0, 5][i], R: .3, s: 1, f: 0, pose: '', c: [cx, cz], a, x: cx + Math.cos(a) * 1.5, z: cz + Math.sin(a) * 1.5, ry: 0 }); } syncAgents();
}
function guestStep(a, dt) { if (a.to) { a.run = false; if (walk(a, ...a.to, 3.6, dt)) a.move = false; } else { a.a += reduced ? 0 : dt * .35; a.x = a.c[0] + Math.cos(a.a) * 1.5; a.z = a.c[1] + Math.sin(a.a) * 1.5; a.ry = -a.a + Math.PI; } a.y = groundY(a.x, a.z) + (a.to || reduced ? 0 : Math.abs(Math.sin(tNow * 5 + a.a * 3)) * .06); }
/** Полоска над нижней панелью: что происходит и одна главная кнопка. Нажатие на текст открывает подробности. */
function alarm() {
  const e = $('alarm'), T = S.toi, W = S.storm; let h = '', t = '';
  if (raid) { const R = raid.R, D = RAIDERS[raid.plan.k]; t = 'raid'; h = R.t < 0 ? `<b>${D.e} ${D.n}</b><small>Будут через ${countT(-R.t * 1000)}</small>` : `<b>${D.e} ${D.n}</b><small>Отогнали ${R.beat} из ${R.all}</small>`; h = `<button data-w="raid">${h}</button>` + (cam.walk || R.t < 0 && raid.auto ? '' : `<button class="ku-btn sm ${raid.auto ? '' : 'green'}" data-go="auto">${raid.auto ? 'Хватит' : 'Защищать'}</button>`); }
  else if (W && S.clock < W.end) { t = 'storm'; const n = F.untied().length; h = S.clock < W.at ? `<button data-w="storm"><b>🌪 Буря через ${countT(W.at - S.clock)}</b><small>Закреплено ${W.ok.length} из ${W.ids.length}</small></button>` + (n && !cam.walk ? '<button class="ku-btn sm green" data-go="tie">Закрепить всё</button>' : '') : '<button data-w="storm"><b>🌪 Буря</b><small>Переждём</small></button>'; }
  else if (T) { t = 'toi'; h = `<button data-w="toi"><b>${T.on ? '🎉 Той идёт' : '📯 Зовут на той'}</b><small>${T.on ? 'Заказы дороже, пока играет музыка' : (F.has(T.need) ? 'Угощение собрано' : 'Нужно угощение') + `, ${dur(T.till - S.clock)}`}</small></button>` + (!T.on && F.has(T.need) ? '<button class="ku-btn sm gold" data-go="toi">Отдать</button>' : ''); }
  e.hidden = !t || busyScene() || !!tool; $('game').classList.toggle('alarmed', !e.hidden); const sm = /<small>.*?<\/small>/, key = h.replace(sm, '');
  if (e.dataset.h !== key) { e.dataset.h = key; e.innerHTML = h; } else if (h) { const m = e.querySelector('small'), v = h.match(sm)[0].slice(7, -8); if (m.textContent !== v) m.textContent = v; }      // отсчёт меняет только текст: пересозданная под пальцем кнопка теряла бы нажатие
  e.classList.toggle('bad', t === 'raid' || t === 'storm');
}
function tieAll() { leave(); for (const o of F.untied()) if (!Plan.jobs.some(j => j.t === 'tie' && j.o === o)) Plan.add({ t: 'tie', o }, true); snd('click'); }
function autoRaid() { if (!raid) return; raid.auto = !raid.auto; raid.R.aim = null; farmer.path = []; snd('click'); alarm(); }
function giveToi() { res(F.giveToi(), r => { snd('level'); toast(`Той начался! +${fmt(r.c)} монет, соседи довольны`, 'gold'); syncGuests(); alarm(); }); }
$('alarm').onclick = e => { audio(); const b = e.target.closest('button'); if (!b) return; const g = b.dataset.go; if (g === 'auto') autoRaid(); else if (g === 'tie') tieAll(); else if (g === 'toi') giveToi(); else open({ t: b.dataset.w }); };
/** Стрелы и метки врагов; за краем экрана — стрелка в ту сторону. */
function raidDraw() {
  for (const a of arrows) { const k = a.t, P = q => project(a.x + (a.f.x - a.x) * q, a.y + ((a.f.y || 0) + .7 - a.y) * q + Math.sin(q * 3.14) * 1.1, a.z + (a.f.z - a.z) * q), p = P(k), q = P(Math.max(0, k - .1)); if (p && q) { co.strokeStyle = '#4a2c14'; co.lineWidth = 3; co.lineCap = 'round'; co.beginPath(); co.moveTo(...q); co.lineTo(...p); co.stroke(); co.strokeStyle = '#f4ead0'; co.lineWidth = 1.2; co.stroke(); } }
  if (S.storm) for (const o of F.untied()) { const [x, z] = mid(o), p = project(x, (TALL[o.k] || 1) + .3, z); if (p) foeMark(p[0], p[1] - 34, '🪢', '#d98a1f', { tie: o }); }
  if (!raidHot()) return; for (const f of raid.R.foes) {
    if (f.st === 'gone' || f.h <= 0 || f.wait > 0) continue; const p = project(f.x, (f.kind === 'wolf' ? 1 : 1.75) + (f.y || 0), f.z), on = p && p[0] > 12 && p[1] > 60 && p[0] < W - 12 && p[1] < H - 90;
    if (!on) { if (cam.mode === '3d' && !p) continue; const x = Math.max(30, Math.min(W - 70, p[0])), y = Math.max(200, Math.min(H - 170, p[1])); foeMark(x, y, FOE_ICON[f.kind], '#b3372e', { beast: f }, 14); continue; }
    const y = p[1] - 16, aim = raid.R.aim === f; foeMark(p[0], y, f.loot ? '❗' : FOE_ICON[f.kind], f.loot ? '#e8a01f' : '#c8402f', { beast: f }, 15, aim); for (let i = 0; i < f.h0; i++) { co.fillStyle = i < f.h ? '#ffd257' : 'rgba(20,16,12,.55)'; co.beginPath(); co.arc(p[0] + (i - (f.h0 - 1) / 2) * 8, y + 21, 3, 0, 7); co.fill(); }
  }
}
function foeMark(x, y, ic, col, hit, r = 16, ring) { co.fillStyle = col; co.strokeStyle = ring ? '#ffe08a' : '#fff'; co.lineWidth = ring ? 4 : 2; co.beginPath(); co.arc(x, y, r, 0, 7); co.fill(); co.stroke(); co.font = `${r + 1}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; co.fillStyle = '#000'; co.fillText(ic, x, y + 1); bubbles.push(Object.assign({ x, y, r: Math.max(22, r + 6) }, hit)); }
/** Закрыли игру посреди набега: то, что у врагов в руках, не пропадает — скот вернётся сам, товар снова в амбаре. */
function raidSave() {
  const L = raid ? raid.R.foes.filter(f => f.loot && f.st !== 'gone').map(f => f.loot) : []; if (!L.length) return S; const inv = Object.assign({}, S.inv), gone = S.raid.gone.slice();
  for (const q of L) if (q.it) inv[q.it] = (inv[q.it] || 0) + q.n; else gone.push({ k: q.k, id: q.id, a: q.a, e: S.clock + 2 * MIN }); return Object.assign({}, S, { inv, raid: Object.assign({}, S.raid, { gone }) });
}
function raidReset(ms) { raid = null; arrows = []; guards = []; guests = []; raidTick.n = -1; if (ms) F.raidWait(ms); alarm(); }
/* ── Окна ── */
const EPANELS = {
  raid() {
    const R = S.raid, l = F.lvl(), c = k => F.count(k), row = (e, n, t, b) => `<div class="qst"><span class="ic">${e}</span><div><b>${n}</b><small>${t}</small></div>${b || ''}</div>`, buy = k => btn('buy:' + k, 'Поставить', !F.canBuy(k).ok, 'green'), fen = S.objs.filter(o => o.n).map(F.fences), G = R.gone; let h = '';
    if (raid) { const D = RAIDERS[raid.plan.k]; h += `<p class="note">${D.t}. Нажми на врага: герой стреляет издали, а рядом щёлкает камчой. Жёлтые точки — смелость: кончится, и враг удерёт, бросив добычу.</p>` + btn('rauto', raid.auto ? 'Больше не гнаться' : 'Защищать самому', false, 'green'); }
    else h += `<p class="note">${R.off ? 'Мирная жизнь: набегов нет.' : l < RAID_MIN ? `До ${RAID_MIN}-го уровня набегов не бывает.` : S.guard > S.clock ? `Чоро Манаса стерегут айыл ещё ${left(S.guard)}.` : !S.objs.some(o => o.n) ? 'Пока нет скота, набегов не будет.' : 'Следующий набег — не раньше чем через ' + left(Math.max(S.clock + 1000, R.next)) + '. Дозорный предупредит.'}</p>`;
    if (G.length) h += `<h3>Угнанный скот</h3>` + G.map(q => row('🐾', esc(q.a.n), `вернётся через ${left(q.e)}`)).join('') + btn('chase', 'Послать погоню', !G.some(q => q.e > S.clock + 2 * MIN) || !F.menOn() && !S.pets.horse, 'green');
    h += '<h3>Защита</h3>' + row('🏹', `Башни: ${c('tower')} из 3`, KINDS.tower.d, buy('tower')) + row('🪵', `Ограда у загонов: ${fen.length ? Math.round(Math.min(...fen)) : 0} из 12`, KINDS.stake.d, buy('stake')) + row('🐕', `Тобеты: ${c('kennel')} из 3`, KINDS.kennel.d, buy('kennel')) + row('🐎', `Джигиты: ${F.menOn()} из ${c('camp') * 2}`, F.menOn() ? `На посту ещё ${left(R.men)}` : KINDS.camp.d, c('camp') ? btn('men', `Хлеб ×${3 * c('camp')}`, R.men > S.clock + DAY || (S.inv.bread || 0) < 3 * c('camp'), 'gold') : buy('camp'));
    return ['Дозор', h + `<p class="note">Отбито набегов: ${S.st.raids}. Угнанное не пропадает насовсем: скот вернётся сам. Силу набегов и мирную жизнь выбирают в настройках.</p>`];
  },
  toi() { const T = S.toi; if (!T) return ['Той', '<p class="note">Сейчас никто не празднует. Гонец приедет сам.</p>']; return ['Той', `<p class="note">${TOI[T.w]}. ${T.on ? 'Праздник идёт у твоей боз үй: пока играет музыка, заказы дороже.' : 'Просят помочь с угощением. Соседи запомнят добро, и заказы станут дороже.'}</p>` + (T.on ? '' : `<div class="ord ${F.has(T.need) ? 'ok' : ''}"><div class="nds">${need(T.need)}</div><div class="row"><span>${coin(T.c)} · ждут ${left(T.till)}</span>${btn('toi', 'Отдать', !F.has(T.need), 'green')}</div></div>`)]; },
  storm() { const T = S.storm; if (!T) return ['Буря', '<p class="note">Небо спокойное.</p>']; const L = F.untied(); return ['Буря', `<p class="note">${S.clock < T.at ? `Начнётся через ${left(T.at)}. За каждую закреплённую постройку — награда. В незакреплённых загонах скот испугается; постройки не ломаются.` : 'Ветер стихнет сам.'}</p>` + T.ids.map(id => F.byId(id)).filter(Boolean).map(o => `<div class="qst">${thumb(o.k)}<div><b>${KINDS[o.k].n}</b><small>${T.ok.includes(o.id) ? 'Закреплено' : 'Не закреплено'}</small></div></div>`).join('') + btn('tieall', 'Закрепить всё', !L.length, 'green')]; }
};
const EA = { rauto: autoRaid, men: () => res(F.feedMen(), () => { snd('coin'); toast('Джигиты сыты и встали на пост', 'good'); syncGuards(); syncAgents(); }), chase: () => res(F.chase(), () => { snd('click'); cry('horse'); toast('Погоня ушла по следу: скот скоро вернут', 'good'); }), toi: giveToi, tieall: tieAll };
