'use strict';
/* ═══ ОЧЕРЕДЬ ДЕЛ: всё на ферме делает сам фермер ═══
 * Нажатие записывает дело в очередь. Фермер по порядку подходит к месту, делает движение — и только тогда меняется хозяйство.
 * Дело: { id, t, x, z, s, … } — t вид, (x, z, s) место; o — постройка, c — культура, k — что строить, r — рецепт или поворот, p — какое окно открыть, npc — сосед.
 * «Подойти», разговор и животное — быстрые: идут вне очереди и работают даже на паузе. От лица фермера (walk.js) игрок действует сам.
 *
 * ПРАВИЛО НАЖАТИЙ — одно на всю игру, ни одно нажатие не пропадает:
 * 1. Окно (магазин, базар, заказы, амбар, дом, постройка, участок) открывается сразу, где бы ни был фермер. Ходит он только за работой рук и к живым собеседникам.
 * 2. Идёт разговор или открыто окно соседа, а игрок нажал мимо него — разговор заканчивается, и это же нажатие выполняется (Talk.leave, leave).
 *    Ждут ответа на выбор — первое нажатие показывает ответы: выбор делает только игрок.
 * 3. Новый путь заменяет прежний путь; то же нажатие ещё раз ничего не сбивает. Окна и инструмент пути не отменяют.
 * 4. Дошёл к собеседнику, а игрок занят (окно, инструмент) — фермер делает другие дела, а разговор начнётся, когда игрок освободится. */
const JOBS = {
  go: { i: '👣', q: 1 }, open: { i: '🚪', q: 1 }, talk: { i: '💬', q: 1 },
  pick: { i: '🧺', g: 'pick', col: '#ffd257' }, sow: { i: '🌱', g: 'sow', tool: 'bag', col: '#8fe06a' }, water: { i: '💧', g: 'water', col: '#7fd0ff' }, fert: { i: '🌿', g: 'sow', tool: 'sack', col: '#c79a6b' },
  feed: { i: '🌾', g: 'sow', tool: 'feed', col: '#ffe08a' }, build: { i: '🔨', g: 'hit', col: '#ffab5e' }, move: { i: '✥', g: 'hit', col: '#ffab5e' }, craft: { i: '⚒️', g: 'use', col: '#e6c3ff' }, up: { i: '⬆️', g: 'hit', col: '#ffab5e' }, rm: { i: '🧹', g: 'hit', col: '#ff9a80' },
  care: { i: '🤲', g: 'use', col: '#ff9db0' }, graze: { i: '⛰️', g: 'use', col: '#a8e07a' }, wild: { i: '🌿', g: 'pick', col: '#8fe06a' }, chase: { i: '🐺', q: 1 }, tie: { i: '🪢', g: 'hit', col: '#ffc46b' }
};
const PLAN_MAX = 400;

/* ── Дорога: по клеткам всей долины; по дорожкам охотнее, по грядкам неохотно, сквозь постройки — только если иначе не пройти ── */
const RX = -48, RZ = -52, RW = 128, RH = 128; let outKey = '', outFree = null;
function costGrid() {
  const key = S.land.join('') + (F.here('merch') ? 1 : 0); if (key !== outKey) { outKey = key; outFree = new Uint8Array(RW * RH); for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) outFree[j * RW + i] = walkFree(i + RX + .5, j + RZ + .5) || inMap(i + RX, j + RZ) ? 1 : 0; }
  const G = new Uint16Array(RW * RH); for (let c = 0; c < G.length; c++) G[c] = outFree[c] ? 3 : 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const o = F.at(x, z), c = (z - RZ) * RW + x - RX; G[c] = o ? OPEN[o.k] ? o.k === 'path' || o.k === 'shyrdak' ? 2 : 5 : KINDS[o.k].s > 1 ? 400 : 90 : walkFree(x + .5, z + .5) ? 3 : 60; } return G;
}
/** Расстояние от точки до квадрата места. */
const gapTo = (j, x, z) => Math.hypot(Math.max(j.x - x, 0, x - j.x - j.s), Math.max(j.z - z, 0, z - j.z - j.s));
const jobReach = j => j.t === 'go' ? j.p ? 1.2 : .12 : j.who ? j.who.o && !j.who.out ? 2.6 : 1.15 : j.npc ? 1.35 : .98;
function route(j, from = farmer) {
  const G = costGrid(), n = RW * RH, D = new Float64Array(n).fill(1e9), P = new Int32Array(n).fill(-1), clampI = (v, m) => Math.max(0, Math.min(m - 1, v)), st = clampI(Math.floor(from.z) - RZ, RH) * RW + clampI(Math.floor(from.x) - RX, RW), R = Math.max(.75, jobReach(j)), o = j.o;
  // к двери: окно открывают спереди; остальные стороны — чуть «дальше»
  const front = o && j.t === 'open' && KINDS[o.k].s > 1 ? spotOf(o, KINDS[o.k].s / 2, KINDS[o.k].s + .5) : null; let best = -1, bd = 1e9, near = st, nd = 1e9; const H = [[0, st]]; D[st] = 0;
  const up = v => { let i = H.push(v) - 1; while (i) { const p = i - 1 >> 1; if (H[p][0] <= v[0]) break; H[i] = H[p]; i = p; } H[i] = v; }, pop = () => { const a = H[0], v = H.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= v[0]) break; H[i] = H[c]; i = c; } H[i] = v; } return a; };
  while (H.length) {
    const [d, c] = pop(); if (d > D[c]) continue; if (d >= bd) break; const x = c % RW + RX, z = (c / RW | 0) + RZ, g = gapTo(j, x + .5, z + .5);
    if (G[c] < 60 || c === st) { if (g < nd - .01) { nd = g; near = c; } if (j.t === 'go' ? x === Math.floor(j.x) && z === Math.floor(j.z) : g <= R) { const e = d + (front ? Math.min(14, Math.hypot(front[0] - x - .5, front[1] - z - .5) * 4) : 0); if (e < bd) { bd = e; best = c; } } }
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { if (!a && !b) continue; const X = x - RX + a, Z = z - RZ + b; if (X < 0 || Z < 0 || X >= RW || Z >= RH) continue; const m = Z * RW + X; if (!G[m]) continue; if (a && b && (!G[c + a] || !G[c + b * RW] || G[c + a] > 50 || G[c + b * RW] > 50 || G[m] > 50)) continue; const e = d + G[m] * (a && b ? 1.42 : 1); if (e < D[m]) { D[m] = e; P[m] = c; up([e, m]); } }
  }
  const end = best < 0 ? near : best, p = []; for (let c = end; c !== st && c >= 0; c = P[c]) p.unshift([c % RW + RX + .5, (c / RW | 0) + RZ + .5]);
  if (j.t === 'go' && best >= 0 && walkFree(j.x, j.z)) { p.pop(); p.push([j.x, j.z]); } if (j.t === 'go' && j.p && best < 0) return { p, ok: nd < 3 }; return { p, ok: best >= 0 };
}

const Plan = (() => {
  let jobs = [], cur = null, paused = false, why = '', until = null, nid = 1, last = '', dirty = true, hot = null, sheet = false, busy = false, held = false, dragging = null, lastXZ = null; const openSet = new Set();
  const quick = j => !!JOBS[j.t].q, taken = () => !!(tool || stroke || panel), near = j => gapTo(j, farmer.x, farmer.z) <= jobReach(j);
  const label = j => { const o = j.o, D = o && KINDS[o.k]; switch (j.t) {
    case 'go': return j.p ? 'В путь: ' + (j.p === 'home' ? 'домой' : PLACES[j.p].n) : 'Подойти сюда'; case 'care': return ({ pet: 'Погладить', brush: 'Почистить', treat: 'Угостить' })[j.how] + ': ' + j.who.rec.n; case 'graze': return 'Выпустить на луг: ' + PENS[D.pen].k.toLowerCase(); case 'wild': return 'Собрать: ' + ITEMS[WILDS[j.who.v]].n.toLowerCase(); case 'chase': return 'Прогнать волка'; case 'talk': return NPCS[j.npc].n; case 'tie': return 'Закрепить: ' + D.n.toLowerCase(); case 'open': return j.who ? j.who.rec.n : D.n;
    case 'pick': return D.fac ? 'Забрать: ' + D.n : 'Собрать: ' + ITEMS[o.c || D.tree || PENS[D.pen].item].n.toLowerCase(); case 'sow': return 'Посадить: ' + CROPS[j.c].n.toLowerCase(); case 'water': return 'Полить грядки'; case 'fert': return 'Удобрить грядки'; case 'feed': return 'Покормить: ' + PENS[D.pen].k.toLowerCase();
    case 'build': return 'Построить: ' + KINDS[j.k].n.toLowerCase(); case 'move': return 'Перенести: ' + D.n.toLowerCase(); case 'craft': return 'Сделать: ' + ITEMS[j.r].n.toLowerCase(); case 'up': return 'Улучшить: ' + D.n.toLowerCase(); case 'rm': return 'Убрать: ' + D.n.toLowerCase(); } return ''; };
  const spot = j => { if (j.who) { j.x = j.who.x; j.z = j.who.z; j.s = 0; } else if (j.o && j.t !== 'move') { j.x = j.o.x; j.z = j.o.z; j.s = KINDS[j.o.k].s; } else if (j.t === 'build' || j.t === 'move') j.s = KINDS[j.k || j.o.k].s; else if (j.s === undefined) j.s = 0; return j; };
  const ping = () => { dirty = true; if (!saveT) saveT = Date.now() + 1200; };
  function add(j, first) {
    if (jobs.length >= PLAN_MAX) { toast('В очереди уже ' + PLAN_MAX + ' дел', 'bad'); return null; } spot(j); j.id = nid++; j.n = label(j); if (first) jobs.splice(cur && cur.doing && jobs[0] === cur ? 1 : 0, 0, j); else jobs.push(j); lastXZ = null; ping(); return j;
  }
  const find = (t, x, z) => jobs.find(j => j.t === t && j.x === x && j.z === z && !j.doing);
  /** Сколько монет уже обещано делам в очереди. */
  const owed = () => jobs.reduce((n, j) => n + (j.t === 'sow' ? CROPS[j.c].cost : j.t === 'build' ? F.price(j.k) : 0), 0);
  /** Место под стройку уже занято другим делом. */
  const reserved = (k, x, z, but) => { const s = KINDS[k].s; return jobs.some(j => j !== but && (j.t === 'build' || j.t === 'move') && x < j.x + j.s && j.x < x + s && z < j.z + j.s && j.z < z + s); };
  function canBuild(k) { const c = F.canBuy(k); if (!c.ok) return c; if (k === 'bed' && F.count('bed') + jobs.filter(j => j.t === 'build' && j.k === 'bed').length >= bedMax(F.lvl())) return { ok: false, why: 'Больше грядок — на уровне ' + (F.lvl() + 1) }; const m = F.price(k) + owed(); return S.coins < m ? { ok: false, why: 'На всё не хватит монет: нужно ' + fmt(m) } : c; }

  /* ── Что делает фермер, когда дошёл ── */
  function effect(j) {
    const o = j.o; if (o && !S.objs.includes(o)) return { ok: true };
    if (j.t === 'pick') { if (!F.ready(o)) return { ok: true }; const r = take(o, true); if (r.ok) changed(); return r; }
    if (j.t === 'sow') { if (o.c && F.ready(o)) { const r = take(o, true); if (!r.ok) return r; } if (o.c) return { ok: true }; const r = F.plant(o, j.c); if (r.ok) { snd('plant'); pops(o, null, '−' + CROPS[j.c].cost, '#ffd98a'); changed(); } return r; }
    if ((j.t === 'water' || j.t === 'fert') && !o.c) { if (jobs.some(q => q.t === 'sow' && q.o === o)) add({ t: j.t, o }); return { ok: true }; }     // ещё не посажено — вернёмся после посева
    if (j.t === 'water') { if (F.water(o).ok) { snd('water'); pops(o, null, '💧'); changed(); } return { ok: true }; }
    if (j.t === 'fert') { const r = F.fert(o); if (r.ok) { snd('plant'); pops(o, 'compost', '+1'); changed(); } return r.ok || !/^Нет компоста/.test(r.why) ? { ok: true } : r; }
    if (j.t === 'feed') { if (o.f) return { ok: true }; const r = F.feed(o); if (r.ok) { snd('plant'); pops(o, 'feed', '−' + r.n, '#ffd98a'); changed(); } return r; }
    if (j.t === 'craft') { const r = F.craft(o, j.r); if (r.ok) { snd('plant'); changed(); } return r; }
    if (j.t === 'up') { const r = F.upgrade(o); if (r.ok) { snd('build'); toast('Улучшено!', 'gold'); pops(o, null, '★', '#ffe08a'); changed(); } return r; }
    if (j.t === 'rm') { const r = F.remove(o); if (r.ok) { snd('plant'); if (panel && panel.id === o.id) close(); changed(); } return r; }
    if (j.t === 'build') { const r = F.build(j.k, j.x, j.z); if (r.ok) { snd('build'); F.turn(r.o, j.r || 0); spark(j.x + j.s / 2, .3, j.z + j.s / 2, 12 * j.s, 0xe8c98a, 2); j.o2 = r.o; aside(j); changed(); } return r; }
    if (j.t === 'move') { const r = F.move(o, j.x, j.z); if (r.ok) { snd('build'); F.turn(o, j.r || 0); if (o.n) agents = agents.filter(a => a.o !== o); aside(j); changed(); } return r; }
    if (j.t === 'graze') { const r = F.graze(o); if (r.ok) { snd('pop'); toast(PENS[KINDS[o.k].pen].k + ' ушли на луг: вернутся сытыми', 'good'); changed(); } return r; }
    if (j.t === 'tie') { if (F.tie(o).ok) { snd('build'); pops(o, null, '🪢'); changed(); } return { ok: true }; }
    if (j.t === 'care') return doCare(j.who, j.how, j.it);
    if (j.t === 'wild') { const r = F.pickWild(j.who.i); if (r.ok) { snd('pop'); fx.push({ x: j.x, z: j.z, y: .6 + groundY(j.x, j.z), it: r.it, txt: '+' + r.n, col: '#fff', t: 0 }); changed(); } return r.ok || !/^Здесь/.test(r.why) ? r : { ok: true }; }
    return { ok: true };
  }
  /** Построил на своём же месте — выйти из-под постройки. */
  const aside = () => { if (solid(Math.floor(farmer.x), Math.floor(farmer.z))) unstick(); };
  function arrive(j) {                                     // быстрые дела: окно, разговор, просто подойти
    if ((j.t === 'talk' || j.t === 'open' || j.p && j.p !== 'home') && taken()) { j.wait = true; j.tries = 0; cur = null; ping(); return; }
    jobs.splice(jobs.indexOf(j), 1); cur = null; ping(); if (j.t === 'go') { if (!cam.walk && !jobs.length) farmer.path = []; if (j.p && j.p !== 'home') open({ t: 'place', p: j.p, at: 1 }); return; } if (j.t === 'chase') { chaseWolf(true); return; } const c = [j.x + j.s / 2, j.z + j.s / 2]; gesture('use', ...c); snd('click');
    if (j.t === 'talk') { meet(j.npc); return; } if (j.who) { j.who.hold = tNow + 1.5; open({ t: 'beast', id: j.who.id, at: 1 }); return; } if (j.o && !S.objs.includes(j.o)) return; open(Object.assign({}, j.p || { t: 'obj', id: j.o.id }, { at: 1 }));
  }
  function stop(text, f) { paused = true; why = text; until = f || null; ping(); }
  function fail(j, r) {
    snd('err'); if (r.why === 'Амбар полон') { stop('Амбар полон', () => F.space() >= 6); toast('Амбар полон: очередь ждёт. Продай что-нибудь на базаре', 'bad'); return; }
    if (/^Не хватает монет/.test(r.why)) { const m = S.coins; stop('Не хватает монет', () => S.coins > m + 3); toast('Не хватает монет: очередь ждёт', 'bad'); return; }
    toast(r.why, 'bad'); drop(j);
  }
  function drop(j) { const i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1); if (cur === j) { cur = null; farmer.path = []; } ping(); }
  function step(dt) {
    if (dirty) paintList(); if (!playing) return; if (paused && until && until()) resume();
    if (cur && !jobs.includes(cur)) { cur = null; farmer.path = []; } const hold = !!panel && !!panel.at; if (hold !== busy) { busy = hold; dirty = true; } const j = cur && cur.doing ? cur : jobs.find(q => q.now || (!hold && !(q.wait && taken()) && (quick(q) || (!paused && !cam.walk)))) || null;
    if (!j) { if (cur) { cur = null; farmer.path = []; ping(); } return; } if (j !== cur) { cur = j; j.tries = 0; farmer.path = []; ping(); }
    if (!j.doing) {
      if (j.o && !S.objs.includes(j.o)) { drop(j); return; } if (j.who && !agents.includes(j.who) && j.who !== steed) { drop(j); return; } if (j.o && j.t !== 'move' || j.who) spot(j); if (j.who && Math.hypot(j.x - farmer.x, j.z - farmer.z) < 4) j.who.hold = tNow + 1;
      const close_ = near(j); if (j.who && close_) farmer.path = []; if (farmer.path.length && !(j.who && Math.hypot(farmer.path[farmer.path.length - 1][0] - j.x, farmer.path[farmer.path.length - 1][1] - j.z) > 2.5)) return; if (!close_ && !j.tries++) { const r = route(j); j.lost = !r.ok; farmer.path = r.p; if (r.p.length) return; }
      if (!close_ && !j.lost && j.tries < (j.who ? 40 : 3) && j.t !== 'go') { j.tries++; farmer.path = route(j).p; if (farmer.path.length) return; }
      if (j.lost && !close_) { if (j.t !== 'go') toast('Туда не пройти', 'bad'); drop(j); return; }
      if (quick(j)) { arrive(j); return; } const J = JOBS[j.t]; farmer.act = null; if (J.tool === 'bag') cfg.seed = j.c; gesture(J.g, j.x + j.s / 2, j.z + j.s / 2, J.tool); j.doing = true; j.a = 0; if (j.who) j.who.hold = tNow + 2; j.d = last === j.t + (j.c || '') && j.s < 2 ? .4 : farmer.act.d; farmer.act.d = j.d; return;
    }
    j.a += dt; if (!j.done && j.a >= j.d * .5) { j.done = 1; const r = effect(j); if (!r.ok) { j.doing = false; j.done = 0; j.tries = 0; cur = null; fail(j, r); return; } last = j.t + (j.c || ''); }
    if (j.a >= j.d * .94) { drop(j); const o = j.o2 || j.o; if (j.show && !jobs.length && !tool && !panel && S.objs.includes(o)) open({ t: 'obj', id: o.id }); }
  }
  function resume() { paused = false; until = null; why = ''; ping(); }

  /* ── Что записать в очередь ── */
  /** Нажали на постройку: спелое — в очередь собрать; окно — сразу. */
  function visit(o, p) {
    const D = KINDS[o.k]; if (!p && o.k === 'bed') { if (F.ready(o)) { if (!find('pick', o.x, o.z)) add({ t: 'pick', o }); snd('click'); } else { snd('click'); open({ t: 'obj', id: o.id }); } return; }
    snd('click'); if (!p && F.ready(o)) { if (!find('pick', o.x, o.z)) { const j = add({ t: 'pick', o }, cam.walk); if (j && cam.walk) j.now = 1; } if (!D.tree) open({ t: 'obj', id: o.id }); return; }
    if ((o.k === 'path' || o.k === 'shyrdak') && !p && gapTo({ x: o.x, z: o.z, s: 1 }, farmer.x, farmer.z) > .6) { go(o.x + .5, o.z + .5); return; }
    open(p || { stall: { t: 'market' }, board: { t: 'orders' }, barn: { t: 'barn' }, house: { t: 'house' } }[o.k] || { t: 'obj', id: o.id });
  }
  /** Собеседник уже в пути — то же нажатие его не сбивает. */
  const same = f => { const j = jobs.find(j => quick(j) && f(j)); if (j) j.wait = false; if (j && panel) close(); return !!j; };
  const windows = () => { for (const j of jobs.filter(j => quick(j) && !j.doing)) drop(j); if (panel) close(); };     // путь один: новое нажатие заменяет прежний
  function go(x, z, more) { if (!more) for (const j of jobs.filter(j => quick(j))) drop(j); add({ t: 'go', x, z, s: 0 }, !more); }
  function talk(id) { snd('click'); if (!F.here(id)) { toast('Караван в пути, вернётся через ' + dur(F.merchIn())); return; } if (same(j => j.npc === id)) return; windows(); const q = NPCS[id]; add({ t: 'talk', npc: id, x: q.x, z: q.z, s: 0 }, true); camFollow(q.x, q.z); }
  /** Подойти к животному и открыть его карточку; волка — прогнать; находку — собрать. */
  function beast(a) { if (a.foe) { raidHit(a); return; } if (a.k === 'wild') { if (!jobs.some(j => j.who === a)) { const j = add({ t: 'wild', who: a }, cam.walk); if (j && cam.walk) j.now = 1; camFollow(a.x, a.z); } snd('click'); return; } snd('click'); if (same(j => j.who === a)) return; windows(); if (a.k === 'wolf') { const j = add({ t: 'chase', who: a }, true); if (cur && cur !== j && !cur.doing) farmer.path = []; return; } add({ t: 'open', who: a, p: { t: 'beast', id: a.id } }, true); }
  /** В путь: к месту долины или домой. */
  function travel(p) { snd('click'); windows(); const q = p === 'home' ? { x: 12.5, z: 24.6 } : SPOT(p); add({ t: 'go', x: q.x, z: q.z, s: 0, p }, true); camFollow(q.x, q.z); }
  function land(c) { snd('click'); open({ t: 'land', c }); }
  /** Клетка под пальцем или мышью: посадить, полить, удобрить, собрать, поставить дорожку. */
  function cell(x, z) {
    const o = F.at(x, z), say = t => { if (!stroke || !stroke.said) { toast(t, 'bad'); snd('err'); } if (stroke) stroke.said = 1; };
    if (tool && tool.t === 'build') { if (o || !inMap(x, z) || !F.fits(tool.k, x, z) || reserved(tool.k, x, z)) return; const c = canBuild(tool.k); if (!c.ok) { say(c.why); return; } add({ t: 'build', k: tool.k, x, z }); snd('click'); return; }
    if (!o || o.k !== 'bed') return; const ripe = o.c && F.ready(o), T = tool ? tool.t : ''; let n = 0;
    if (ripe && !find('pick', x, z)) { add({ t: 'pick', o }); n = 1; } const free = !o.c || ripe || find('pick', x, z), sown = find('sow', x, z);
    if (T === 'seed' && free) { if (sown) { if (sown.c !== tool.c) { sown.c = tool.c; sown.n = label(sown); ping(); n = 1; } } else if (S.coins < owed() + CROPS[tool.c].cost) say('Не хватает монет на семена'); else { add({ t: 'sow', o, c: tool.c }); n = 1; } }
    if (T === 'water' && (sown || (o.c && !ripe && !o.w)) && !find('water', x, z)) { add({ t: 'water', o }); n = 1; }
    if (T === 'fert' && (sown || (o.c && !ripe && !o.m)) && !find('fert', x, z)) { if ((S.inv.compost || 0) <= jobs.filter(j => j.t === 'fert').length) say('Нет компоста: его дают животные'); else { add({ t: 'fert', o }); n = 1; } }
    if (n) snd('click');
  }
  /** Поставить или перенести большую постройку. */
  function put(g) { const k = g.k; if (reserved(k, g.x, g.z)) return { ok: false, why: 'Место занято другим делом' }; if (g.o) { add({ t: 'move', o: g.o, x: g.x, z: g.z, r: g.r }); return { ok: true }; } const c = canBuild(k); if (!c.ok) return c; if (!F.fits(k, g.x, g.z)) return { ok: false, why: 'Здесь занято' }; add({ t: 'build', k, x: g.x, z: g.z, r: g.r, show: !!(KINDS[k].pen || KINDS[k].fac) }); return { ok: true }; }
  /** Кнопка в окне постройки: рядом — сразу, издалека — сначала подойти. */
  function now(j) { spot(j); j.n = label(j); if (gapTo(j, farmer.x, farmer.z) <= 1.4 && !(cur && cur.doing)) { const J = JOBS[j.t]; farmer.path = []; if (cur) { cur.tries = 0; cur = null; } gesture(J.g, j.x + j.s / 2, j.z + j.s / 2, J.tool); const r = effect(j); if (!r.ok) { toast(r.why, 'bad'); snd('err'); } return; } j.now = 1; add(j, true); }
  const ready = () => S.objs.filter(o => F.ready(o) && !find('pick', o.x, o.z));
  /** Цепочка «от ближайшего к ближайшему»; дела одного места остаются в своём порядке. */
  function chain(list) { const m = new Map(); for (const j of list) { const k = j.x + ',' + j.z; (m.get(k) || m.set(k, []).get(k)).push(j); } const a = [...m.values()], out = []; let x = farmer.x, z = farmer.z; while (a.length) { let b = 0, bd = 1e9; a.forEach((g, i) => { const d = Math.hypot(g[0].x + g[0].s / 2 - x, g[0].z + g[0].s / 2 - z); if (d < bd) { bd = d; b = i; } }); const g = a.splice(b, 1)[0]; x = g[0].x + g[0].s / 2; z = g[0].z + g[0].s / 2; out.push(...g); } return out; }
  function all() { const L = chain(ready().map(o => spot({ t: 'pick', o }))); for (const j of L) { if (cam.walk) j.now = 1; if (!add(j)) break; } if (L.length) { snd('click'); if (paused && !until) toast('Очередь на паузе: нажми ▶'); } hud(); }
  function sort() { const c = cur && cur.doing ? [cur] : [], r = jobs.filter(j => !c.includes(j)); jobs = [...c, ...chain(r)]; if (cur && !cur.doing) { cur = null; farmer.path = []; } ping(); }

  /* ── Список: подряд идущие одинаковые дела собраны в одну строку ── */
  const groups = () => { const G = []; for (const j of jobs) { const g = G[G.length - 1]; if (g && g[0].n === j.n && !quick(j)) g.push(j); else G.push([j]); } return G; };
  function moveGroup(i, to) { const G = groups(), g = G.splice(i, 1)[0]; if (!g) return; G.splice(Math.max(0, Math.min(G.length, to)), 0, g); jobs = G.flat(); if (cur && cur.doing) { jobs.splice(jobs.indexOf(cur), 1); jobs.unshift(cur); } else if (cur && jobs[0] !== cur) { cur = null; farmer.path = []; } ping(); }
  const icon = j => j.t === 'sow' ? ico(j.c) : j.t === 'craft' ? ico(j.r) : j.t === 'talk' ? `<span class="ic">${NPCS[j.npc].e}</span>` : `<span class="ic">${JOBS[j.t].i}</span>`, esc_ = s => String(s).replace(/[&<>"]/g, '');
  function paintList() {
    if (dragging || held) return; dirty = false; const G = groups(), n = jobs.length, e = $('plan'), b = $('btn-plan'); b.hidden = !n; b.classList.toggle('stop', paused); const h = `${paused ? '⏸' : '📜'} <b>${n}</b> <span>${n ? esc_(cur ? cur.n : why || (paused ? 'Пауза' : jobs[0].n)) : ''}</span>`; if (b.innerHTML !== h) b.innerHTML = h; if (!n && sheet && !document.body.classList.contains('wide')) show(false);
    e.classList.toggle('empty', !n); $('plan-n').textContent = n ? `${n}` : ''; $('plan-stop').textContent = paused ? '▶' : '❚❚'; $('plan-stop').setAttribute('aria-label', paused ? 'Продолжить' : 'Пауза'); $('plan-stop').disabled = $('plan-clear').disabled = !n; $('plan-sort').disabled = n < 3; $('plan-why').hidden = !n || !(paused || busy); $('plan-why').textContent = !paused ? 'Закрой окно, и фермер продолжит' : why ? why + ': очередь ждёт' : 'Пауза: фермер ждёт';
    let k = 0; const html = G.map((g, i) => { const j = g[0], from = k + 1; k += g.length; const ex = g.length > 1 && g.some(q => openSet.has(q.id)), nm = esc_(j.n), row = `<li class="q-row${g.includes(cur) ? ' now' : ''}" data-i="${i}"><span class="q-h" aria-hidden="true" title="Перетащить">⠿</span>${icon(j)}<button class="q-t" data-q="ex:${i}"${g.length > 1 ? ` aria-expanded="${ex}"` : ''}><b>${nm}</b><small>${g.length > 1 ? `№ ${from}–${k} · ${g.length} ${g.length % 10 > 1 && g.length % 10 < 5 && (g.length % 100 < 12 || g.length % 100 > 14) ? 'места' : g.length % 10 === 1 && g.length % 100 !== 11 ? 'место' : 'мест'} ${ex ? '▴' : '▾'}` : '№ ' + from}</small></button><span class="q-b"><button data-q="up:${i}" aria-label="Раньше: ${nm}" title="Раньше"${i ? '' : ' disabled'}>↑</button><button data-q="dn:${i}" aria-label="Позже: ${nm}" title="Позже"${i < G.length - 1 ? '' : ' disabled'}>↓</button><button data-q="del:${i}" aria-label="Убрать из очереди: ${nm}" title="Убрать">✕</button></span></li>`;
      return row + (ex ? `<li class="q-sub">${g.slice(0, 60).map((q, m) => `<button data-q="one:${q.id}" title="Убрать это дело" aria-label="Убрать дело № ${from + m}">${from + m} ✕</button>`).join('')}${g.length > 60 ? `<i>и ещё ${g.length - 60}</i>` : ''}</li>` : ''); }).join('');
    const L = $('plan-list'); if (L.dataset.h !== html) { const f = document.activeElement && L.contains(document.activeElement) ? document.activeElement.dataset.q : null, y = L.scrollTop; L.dataset.h = html; L.innerHTML = html; L.scrollTop = y; if (f) { const q = L.querySelector(`[data-q="${f}"]`); if (q && !q.disabled) q.focus({ preventScroll: true }); } }
  }
  function show(on) { sheet = on; $('plan').classList.toggle('open', on); if (on && panel && !document.body.classList.contains('wide')) close(); }
  function press(a, v) {
    const G = groups(); if (a === 'one') { const j = jobs.find(j => j.id === +v); if (j) drop(j); } else { const i = +v, g = G[i]; if (!g) return; if (a === 'ex') { if (g.length > 1) { const on = g.some(j => openSet.has(j.id)); for (const j of g) on ? openSet.delete(j.id) : openSet.add(j.id); } else { cam.x = g[0].x + g[0].s / 2; cam.z = g[0].z + g[0].s / 2; clampCam(); } } else if (a === 'up') moveGroup(i, i - 1); else if (a === 'dn') moveGroup(i, i + 1); else if (a === 'del') for (const j of g) drop(j); } dirty = true; paintList();
  }
  function wire() {
    // пока кнопка нажата, список не перерисовывается: иначе нажатие терялось бы, когда фермер доделал дело
    const L = $('plan-list'), free = () => setTimeout(() => { held = false; dirty = true; }); L.addEventListener('pointerdown', () => { held = true; }, true); addEventListener('pointerup', free, true); addEventListener('pointercancel', free, true); L.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b || b.disabled) return; audio(); snd('click'); held = false; press(...b.dataset.q.split(':')); });
    L.addEventListener('pointerover', e => { const r = e.target.closest('.q-row'); hot = r ? (groups()[r.dataset.i] || []).slice() : null; }); L.addEventListener('pointerleave', () => { hot = null; });
    // перетаскивание за «⠿»: мышью и пальцем
    L.addEventListener('pointerdown', e => { const h = e.target.closest('.q-h'); if (!h) return; e.preventDefault(); const row = h.closest('.q-row'); dragging = { i: +row.dataset.i, to: +row.dataset.i, row, id: e.pointerId }; row.classList.add('drag'); try { L.setPointerCapture(e.pointerId); } catch (x) {} });
    L.addEventListener('pointermove', e => { const d = dragging; if (!d || e.pointerId !== d.id) return; const R = [...L.querySelectorAll('.q-row')], b = L.getBoundingClientRect(); if (e.clientY < b.top + 26) L.scrollTop -= 9; else if (e.clientY > b.bottom - 26) L.scrollTop += 9; let to = R.length; for (let i = 0; i < R.length; i++) { const r = R[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { to = i; break; } } R.forEach((r, i) => { r.classList.toggle('over', i === to); r.classList.toggle('under', to === R.length && i === to - 1); }); d.to = to; });
    const end = ok => e => { const d = dragging; if (!d || e.pointerId !== d.id) return; dragging = null; dirty = true; if (ok && d.to !== d.i && d.to !== d.i + 1) { snd('click'); moveGroup(d.i, d.to > d.i ? d.to - 1 : d.to); } held = false; delete L.dataset.h; paintList(); }; L.addEventListener('pointerup', end(true)); L.addEventListener('pointercancel', end(false));
    $('plan-stop').onclick = () => { audio(); snd('click'); if (paused) resume(); else stop(''); paintList(); }; $('plan-clear').onclick = () => { snd('click'); clear(); paintList(); }; $('plan-sort').onclick = () => { snd('click'); sort(); paintList(); toast('Дела расставлены по пути', 'good'); }; $('plan-x').onclick = () => show(false); $('btn-plan').onclick = () => { snd('click'); show(!sheet); $('btn-plan').blur(); };
  }
  function clear() { jobs = cur && cur.doing ? [cur] : []; if (!jobs.length) { cur = null; farmer.path = []; } openSet.clear(); hot = null; resume(); }

  /* ── Пометки на земле: номер дела, место стройки, путь фермера ── */
  function draw() {
    if (!jobs.length) return; const T = tNow, P = farmer.path, line = (a, b) => { if (a && b) { co.moveTo(a[0], a[1]); co.lineTo(b[0], b[1]); } };
    if (P.length && !cam.walk) { co.strokeStyle = 'rgba(255,250,225,.75)'; co.lineWidth = 3; co.lineCap = 'round'; co.setLineDash([2, 9]); co.lineDashOffset = -T * 22; co.beginPath(); let a = project(farmer.x, .06 + groundY(farmer.x, farmer.z), farmer.z); for (const [x, z] of P) { const b = project(x, .06 + groundY(x, z), z); line(a, b); a = b; } co.stroke(); co.setLineDash([]); if (cur && cur.t === 'go' && a) { const r = 9 + Math.sin(T * 6) * 2; co.strokeStyle = '#ffd257'; co.lineWidth = 3; co.beginPath(); co.ellipse(a[0], a[1], r * 1.3, r * .75, 0, 0, 7); co.stroke(); } }
    for (const j of jobs) if (j.t === 'build' || j.t === 'move') { const s = j.s, q = [project(j.x + .05, .04, j.z + .05), project(j.x + s - .05, .04, j.z + .05), project(j.x + s - .05, .04, j.z + s - .05), project(j.x + .05, .04, j.z + s - .05)]; if (q.some(v => !v)) continue; co.beginPath(); q.forEach((v, i) => i ? co.lineTo(v[0], v[1]) : co.moveTo(v[0], v[1])); co.closePath(); co.fillStyle = 'rgba(255,190,110,.24)'; co.fill(); co.strokeStyle = 'rgba(255,214,140,.95)'; co.lineWidth = 2; co.setLineDash([6, 5]); co.stroke(); co.setLineDash([]); }
    const seen_ = new Map(); co.lineWidth = 2; for (let i = Math.min(jobs.length, PLAN_MAX) - 1; i >= 0; i--) {
      const j = jobs[i]; if (quick(j)) continue; const big = j.s > 1, key = j.x + ',' + j.z, up = seen_.get(key) || 0; seen_.set(key, up + 1); const p = project(j.x + j.s / 2, big ? .5 : .32, j.z + j.s / 2); if (!p || p[0] < -20 || p[1] < -20 || p[0] > W + 20 || p[1] > H + 20 || (cam.walk && Math.hypot(j.x - farmer.x, j.z - farmer.z) > 9)) continue;
      const lit = hot && hot.includes(j), text = i < 99 && (i < 40 || lit), r = lit ? 13 : text ? 10 : 5, x = p[0] + (up % 3) * 13, y = p[1] - (up % 3) * 6; co.beginPath(); co.arc(x, y, j === cur ? r + 1.5 + Math.sin(T * 7) : r, 0, 7); co.fillStyle = JOBS[j.t].col; co.fill(); co.strokeStyle = 'rgba(52,30,12,.85)'; co.stroke(); if (text) { co.fillStyle = '#2f1a08'; co.font = '700 11px Rubik,sans-serif'; co.fillText(i + 1, x, y + .5); }
    }
  }
  /* ── Сохранение: рабочие дела записываются вместе с фермой ── */
  const dump = () => jobs.filter(j => !quick(j) && !j.done && !j.now).map(j => { const q = { t: j.t, x: j.x, z: j.z }; if (j.t === 'care' || j.t === 'wild') return null; for (const k of ['c', 'k', 'r']) if (j[k] !== undefined && j[k] !== null) q[k] = j[k]; if (j.t === 'move') q.a = j.o.z * N + j.o.x; return q; }).filter(Boolean);
  function load(a) {
    jobs = []; cur = null; paused = false; until = null; why = ''; openSet.clear(); for (const q of a || []) { const J = JOBS[q.t]; if (!J || J.q || q.t === 'care' || q.t === 'wild') continue; const j = { t: q.t, x: q.x, z: q.z }; if (q.t === 'build') { const D = KINDS[q.k]; if (!D || D.fixed || !F.fits(q.k, q.x, q.z)) continue; j.k = q.k; j.r = q.r | 0; } else { j.o = q.t === 'move' ? F.at(q.a % N, q.a / N | 0) : F.at(q.x, q.z); if (!j.o) continue; const D = KINDS[j.o.k], bed = j.o.k === 'bed'; if (q.t === 'move') { if (!F.fits(j.o.k, q.x, q.z, j.o.id)) continue; j.r = q.r | 0; } if (q.t === 'sow') { if (!bed || !CROPS[q.c]) continue; j.c = q.c; } if ((q.t === 'water' || q.t === 'fert') && !bed) continue; if ((q.t === 'feed' || q.t === 'graze') && !D.pen) continue; if (q.t === 'pick' && !(j.o.c || D.tree || D.pen || D.fac)) continue; if (q.t === 'craft') { if (!RECIPES[q.r] || RECIPES[q.r].at !== j.o.k) continue; j.r = q.r; } } spot(j); j.id = nid++; j.n = label(j); jobs.push(j); } dirty = true;
  }
  return { add, beast, travel, step, draw, visit, go, talk, land, cell, put, now, all, sort, clear, load, dump, wire, paintList, moveGroup, groups, ready, show, resume,
    undo() { const j = jobs[jobs.length - 1]; if (j && !j.doing) { drop(j); snd('click'); } }, toggle() { if (jobs.length) $('plan-stop').click(); },
    /** Игрок взял управление (прогулка): быстрые дела отменяются, остальные ждут. */
    hold() { if (!jobs.length) return; for (const j of jobs.filter(j => (quick(j) || j.now) && !j.doing)) drop(j); },
    get jobs() { return jobs; }, get cur() { return cur; }, get paused() { return paused; }, get idle() { return !jobs.length && !farmer.path.length; } };
})();
