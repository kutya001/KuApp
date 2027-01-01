// «Рубеж»: расчёт боя без браузера — карты проходимы, боты воюют во всех режимах, поиск пути верен и не тормозит.
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const code = fs.readFileSync(new URL('../apps/rubezh/js/sim.js', import.meta.url), 'utf8');
const G = vm.runInNewContext(code + '\n;({ MAPS, MODES, Match, makeMap, STEP, WEAPONS, World, vec, dirOf, dropCtrl, BINDINGS, keyLabel, browserKey })', { performance, console, Math, window: {}, navigator: {}, matchMedia: () => ({ matches: false }) });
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
