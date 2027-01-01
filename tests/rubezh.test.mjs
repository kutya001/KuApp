// «Рубеж»: расчёт боя без браузера — карты проходимы, боты воюют во всех режимах, поиск пути верен и не тормозит.
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const code = ['sim', 'replay'].map((f) => fs.readFileSync(new URL(`../apps/rubezh/js/${f}.js`, import.meta.url), 'utf8').replace("'use strict';", '')).join('\n');
const G = vm.runInNewContext(code + '\n;({ MAPS, MODES, Match, makeMap, STEP, WEAPONS, World, vec, dirOf, dropCtrl, BINDINGS, keyLabel, browserKey, MATERIALS, stepBullet, bulletDamage, weaponStats, attachFor, BTN, Controls, Replay, CLASSES })', { performance, console, Math, window: {}, navigator: {}, matchMedia: () => ({ matches: false }) });
const battle = (map, mode, bots = 9) => new G.Match({ map, mode, difficulty: 2, botCount: bots, seed: 7 });
const run = (m, sec) => { const log = []; for (let i = 0; i < sec * 60; i++) { m.step(new Map()); log.push(...m.drain()); } return log; };

for (const { id: map } of G.MAPS) test(`карта ${map}: есть путь между всеми местами появления, бой идёт`, () => {
  const m = battle(map, 'tdm'), all = m.map.spawns.flat ? m.map.spawns.flat() : Object.values(m.map.spawns).flat(), spots = all.map((s) => s.pos || s);
  assert.ok(spots.length >= 4, 'мест появления ' + spots.length);
  for (const p of spots) { const way = m.nav.path(spots[0], p), end = way.at(-1); if (p !== spots[0]) assert.ok(way.length > 0 || Math.hypot(p.x - spots[0].x, p.z - spots[0].z) < 1, `нет пути к ${p.x}, ${p.z}`); if (end) assert.ok(Math.hypot(end.x - p.x, end.z - p.z) < 3); }
  for (const a of spots.slice(0, 3)) { const way = m.nav.path(a, spots.at(-1)); let prev = null; for (const q of way) { if (prev) assert.ok(Math.hypot(q.x - prev.x, q.z - prev.z) < 1, 'разрыв пути'); prev = q; } }
  const from = m.actors.map((a) => ({ ...a.pos })), log = run(m, 40);
  assert.ok(m.actors.filter((a, i) => Math.hypot(a.pos.x - from[i].x, a.pos.z - from[i].z) > 1).length >= 5, 'боты стоят');
  assert.ok(log.some((e) => e.e === 'shot') && log.some((e) => e.e === 'hit'), 'никто не стреляет');
  for (const a of m.actors) assert.ok([a.pos.x, a.pos.y, a.pos.z].every(Number.isFinite) && Math.abs(a.pos.x) <= m.map.half.x + 1 && Math.abs(a.pos.z) <= m.map.half.z + 1 && a.pos.y > -1, 'боец вне карты');
});

for (const mode of Object.keys(G.MODES)) test(`режим ${mode}: минута боя без сбоев`, () => { const m = battle('quarter', mode), log = run(m, 60); assert.ok(log.some((e) => e.e === 'kill')); });

test('каждый предмет карты знает, из чего сделан: рисование не теряет стены', () => {
  for (const { id } of G.MAPS) { const map = G.makeMap(id); assert.ok(map.props.length > 10, id); for (const p of map.props) assert.ok(p.kind && p.args, id); assert.ok(map.boxes.every((b) => b.max.x > b.min.x && b.max.y > b.min.y && b.max.z > b.min.z), id); }
});

test('за один шаг путь ищет не больше одного бойца: нет рывков', () => {
  const m = battle('village', 'tdm', 11), real = m.nav.path.bind(m.nav); let now = 0, most = 0, total = 0;
  m.nav.path = (a, b) => { now++; total++; return real(a, b); };
  for (let i = 0; i < 60 * 30; i++) { now = 0; m.step(new Map()); m.drain(); most = Math.max(most, now); }
  assert.ok(total > 10, 'поисков ' + total); assert.equal(most, 1);
});

test('два мира с одними ящиками не мешают друг другу', () => {
  const map = G.makeMap('quarter'), a = new G.World(map.boxes), b = new G.World(map.boxes), o = G.vec(0, 1.2, 0);
  for (let i = 0; i < 200; i++) { const d = G.dirOf(i * 0.3, 0), x = a.raycast(o, d, 60), y = b.raycast(o, d, 60); assert.equal(x?.t, y?.t); assert.equal(x?.box, y?.box); }
});

test('Ctrl: сохранённая привязка один раз уходит на свободную клавишу, остальное и новый выбор игрока не трогаем', () => {
  const keys = (x) => ({ ...G.BINDINGS, ...x }), plain = (x) => JSON.parse(JSON.stringify(x));
  assert.ok(!Object.values(G.BINDINGS).some(G.browserKey), 'по умолчанию Ctrl, Alt и Win не заняты');
  let s = { keys: keys({ crouch: 'ControlLeft' }) }; assert.equal(G.dropCtrl(s), true); assert.deepEqual(plain(s), { keys: plain(G.BINDINGS), ctrlMoved: true });
  s.keys.crouch = 'ControlLeft'; assert.equal(G.dropCtrl(s), false); assert.equal(s.keys.crouch, 'ControlLeft');
  s = { keys: keys({ crouch: 'ControlLeft', use: 'KeyC', melee: 'ControlRight' }) }; G.dropCtrl(s);
  assert.equal(s.keys.use, 'KeyC'); assert.equal(s.keys.melee, 'KeyV'); assert.equal(new Set(Object.values(s.keys)).size, Object.keys(s.keys).length, 'две команды на одной клавише');
  s = { keys: keys({ crouch: 'KeyX' }) }; assert.equal(G.dropCtrl(s), false); assert.equal(s.keys.crouch, 'KeyX');
  assert.equal(G.keyLabel('ControlLeft'), 'Ctrl'); assert.equal(G.keyLabel('KeyC'), 'C');
});

/* Выстрел в стену толщиной deep: сколько урона дошло до бойца за ней */
function through(id, mat, deep) {
  const w = G.weaponStats(id, 'none'), box = { min: G.vec(-3, 0, -5 - deep), max: G.vec(3, 4, -5), mat, solid: true }, foe = { pos: G.vec(0, 0, -6 - deep), yaw: 0, height: 1.8 }, events = [];
  const b = { pos: G.vec(0, 1.2, 0), vel: G.vec(0, 0, -w.velocity), age: 0, travelled: 0, damage: w.damage, speed0: w.velocity, pen: w.penetration, drag: w.drag }; let hit = 0;
  for (let i = 0; i < 40 && !b.dead; i++) G.stepBullet(b, G.STEP, { world: new G.World([box]), rng: { next: () => 1, range: () => 0 }, events, targets: () => [foe], damage: (x) => { hit = G.bulletDamage(x); } });
  return { hit, share: hit / w.damage, wall: !!b.wall, out: events.filter((e) => e.out).length };
}
test('пробитие: кирпич берут пулемёты и снайперские, автоматы — тонкое, толстый бетон никто', () => {
  for (const w of G.WEAPONS) {
    const big = w.cls === 'sniper' || w.cls === 'lmg', rifle = w.cls === 'rifle', brick = through(w.id, 'brick', 0.3);
    assert.equal(brick.hit > 0, big, w.id + ' и кирпич'); if (big) { assert.ok(brick.share < 0.9, 'урон теряется'); assert.ok(brick.wall); assert.equal(brick.out, 1, 'сквозная дырка'); }
    for (const [m, d] of [['plaster', 0.3], ['planks', 0.4], ['metal', 0.3], ['wood', 1.1]]) if (big || rifle) assert.ok(through(w.id, m, d).hit > 0, `${w.id} и ${m}`);
    for (const [m, d] of [['concrete', 0.3], ['tank', 5], ['sandbag', 0.7]]) assert.equal(through(w.id, m, d).hit, 0, `${w.id} и ${m}`);
  }
});

test('20 видов оружия: у каждого свой номер и название, с любым обвесом стреляет и перезаряжается', () => {
  assert.equal(G.WEAPONS.length, 20); assert.equal(new Set(G.WEAPONS.map((w) => w.id)).size, 20); assert.equal(new Set(G.WEAPONS.map((w) => w.name)).size, 20);
  for (const c of G.CLASSES) assert.ok([c.loadout.primary, c.loadout.secondary].every((id) => G.WEAPONS.some((w) => w.id === id)), c.name);
  for (const w of G.WEAPONS) for (const att of G.attachFor(w)) {
    const m = new G.Match({ map: 'quarter', mode: 'ffa', difficulty: 0, botCount: 0, seed: 1 }), a = m.addActor('Боец', false, { primary: w.slot === 'primary' ? w.id : 'kv74', pAtt: w.slot === 'primary' ? att : 'none', secondary: w.slot === 'primary' ? 'p9' : w.id, sAtt: w.slot === 'primary' ? 'none' : att }, 0);
    m.spawn(a); a.cur = w.slot === 'primary' ? 0 : 1; a.switching = 0; const gun = a.weapons[a.cur], full = gun.mag; let shots = 0, back = false;
    for (let i = 0; i < 60 * 60 && !back; i++) { m.step(new Map([[a.id, { seq: i, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: shots < full && (G.weaponStats(w.id, att).auto || i & 1) ? G.BTN.fire : 0 }]])); shots += m.drain().filter((e) => e.e === 'shot' && e.w === w.id).length; back = shots >= full && gun.mag === full; }
    assert.ok(shots >= full, `${w.id} ${att}: выстрелов ${shots} из ${full}`); assert.ok(back, `${w.id} ${att}: перезарядка`);
  }
});

test('очередь: одно нажатие — три пули, удержание новой очереди не даёт', () => {
  const m = new G.Match({ map: 'quarter', mode: 'ffa', difficulty: 0, botCount: 0, seed: 1 }), a = m.addActor('Боец', false, { primary: 'kaskad', pAtt: 'none', secondary: 'p9', sAtt: 'none' }, 0); m.spawn(a); a.switching = 0;
  const press = (n, on) => { let k = 0; for (let i = 0; i < n; i++) { m.step(new Map([[a.id, { seq: i, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: on(i) ? G.BTN.fire : 0 }]])); k += m.drain().filter((e) => e.e === 'shot').length; } return k; };
  assert.equal(press(5, () => false), 0); assert.equal(press(60, (i) => i === 0), 3, 'короткое нажатие'); assert.equal(press(60, () => true), 3, 'удержание'); assert.equal(press(5, () => false), 0); assert.equal(press(60, (i) => i === 0), 3);
});

test('прицел по нажатию: держится сам, снимается вторым нажатием, бегом, сменой оружия и паузой', () => {
  const on = {}, canvas = { addEventListener: (k, f) => (on[k] = f) }, doc = { pointerLockElement: canvas, addEventListener() {}, exitPointerLock() {} }, win = { addEventListener: (k, f) => (on[k] = f) };
  const H = vm.runInNewContext(code + '\n;({ Controls, BTN, BINDINGS })', { performance, console, Math, window: win, document: doc, navigator: {}, matchMedia: () => ({ matches: false }) });
  const s = { keys: { ...H.BINDINGS }, sensitivity: 1, adsHold: false }, c = new H.Controls(canvas, s), ads = () => !!(c.command().buttons & H.BTN.ads), right = () => { on.mousedown({ button: 2 }); on.mouseup({ button: 2 }); };
  c.enabled = true; assert.equal(ads(), false); right(); assert.ok(ads() && ads() && ads(), 'держится без кнопки'); right(); assert.equal(ads(), false);
  const key = (code) => { on.keydown({ code, preventDefault() {} }); on.keyup({ code }); };
  for (const k of ['ShiftLeft', 'Digit1']) { right(); assert.ok(ads()); key(k); assert.equal(ads(), false, k); }
  right(); assert.ok(ads()); c.unlock(); c.enabled = true; assert.equal(ads(), false, 'пауза');
  s.adsHold = true; on.mousedown({ button: 2 }); assert.ok(ads() && ads()); on.mouseup({ button: 2 }); assert.equal(ads(), false, 'режим «Удерживать»');
});

test('повтор убийства: глазами убийцы, последние секунды, бой не ждёт; без убийцы повтора нет', () => {
  const m = battle('quarter', 'ffa', 7), me = m.addActor('Боец', false, { ...G.CLASSES[0].loadout }, 0), rp = new G.Replay(); m.spawn(me); me.protect = 1e6;
  const step = (n) => { for (let i = 0; i < n; i++) { m.step(new Map()); rp.record(m, m.drain()); } };
  step(60 * 8); const foe = m.actors.find((a) => a.alive && a.id !== me.id), path = [];
  me.protect = 0; m.hurt(me, foe, 500, 'orlan', true, foe.pos, true); const ev = m.drain(), kill = ev.find((e) => e.e === 'kill'); assert.ok(kill.wall && kill.head && kill.v === me.id); rp.record(m, ev);
  assert.ok(rp.start(m, kill, me)); assert.equal(rp.now.name, foe.name); const began = m.time, full = [];
  while (rp.now && path.length < 600) { const s = rp.state(0.008); assert.ok(s, 'кадр есть'); assert.equal(s.me.id, foe.id); for (const a of s.actors) assert.ok([a.pos.x, a.pos.y, a.pos.z, a.yaw, a.pitch, a.height].every(Number.isFinite)); path.push(s.me.pos); full.push(s.actors.find((a) => a.id === me.id).alive); m.step(new Map()); rp.record(m, m.drain()); rp.step(G.STEP); }
  const long = m.time - began; assert.ok(long > 1 && long < 4, 'длится ' + long); assert.ok(full[0] && (path.length < 220 || !full.at(-1)), 'сначала игрок ещё жив');
  for (let i = 1; i < path.length; i++) assert.ok(Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z) < 0.6, 'движение без рывков');
  assert.equal(rp.start(m, { a: me.id, v: me.id }, me), false, 'упал сам'); rp.reset(); assert.equal(rp.start(m, kill, me), false, 'после сброса записи нет');
});
