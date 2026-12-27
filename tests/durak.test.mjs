// «Дурак»: правила и компьютер. Правила базы сверяются с этими же в tests/durak-net.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), D = require('../apps/durak/js/rules.js'), AI = require('../apps/durak/js/ai.js');
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const card = t => '♠♣♦♥'.indexOf(t.at(-1)) * 9 + ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'].indexOf(t.slice(0, -1)), cards = s => s.split(' ').filter(Boolean).map(card);
/** Партия с заданными руками; козырь ♥, колода по умолчанию пуста. */
const set = (hands, o = {}) => { const n = hands.length; return { n, tr: false, trump: card('6♥'), stock: [], hands: hands.map(cards), tbl: [], att: 0, def: 1, turn: 0, max: 6, lim: Math.min(6, cards(hands[1]).length), take: false, pass: Array(n).fill(false), out: [], fool: null, ph: 'play', bout: 2, disc: 0, bin: [], kn: hands.map(() => []), ...o }; };
const go = (F, s, a, c, i) => D.apply(F, s, { a, c: c === undefined ? undefined : card(c), i });

test('дурак: раздача — по шесть, козырь последний в колоде, первым ходит младший козырь', () => {
  for (let k = 0; k < 200; k++) {
    const n = 2 + k % 3, F = D.deal(n, k % 2, D.shuffle(rng(k))); assert.ok(F.hands.every(h => h.length === 6)); assert.equal(F.stock.length, 36 - n * 6); assert.equal(F.stock.at(-1), F.trump);
    const tr = F.hands.flatMap((h, s) => h.filter(c => D.isTrump(F, c)).map(c => [D.rank(c), s])).sort((a, b) => a[0] - b[0]); if (tr.length) assert.equal(F.att, tr[0][1]);
    assert.equal(F.def, (F.att + 1) % n); assert.equal(F.lim, 5, 'в первом отбое не больше пяти карт');
  }
});
test('дурак: чем бить, что подкидывать, когда хватит', () => {
  const F = set(['7♠ 7♦ 9♠ К♣', '8♠ 9♥ Т♠ 6♣', '9♦ 6♠ 10♣ 8♣']);
  assert.ok(!go(F, 1, 'put', '8♠'), 'не его ход'); assert.ok(!go(F, 0, 'pass'), 'начать надо с карты'); assert.ok(go(F, 0, 'put', '7♠')); assert.equal(F.turn, 1);
  assert.ok(!go(F, 1, 'beat', '6♣', 0)); assert.ok(!go(F, 1, 'move', '6♣')); assert.ok(go(F, 1, 'beat', '9♥', 0), 'козырем можно'); assert.equal(F.turn, 0, 'первым подкидывает тот, кто ходил');
  assert.ok(!go(F, 0, 'put', 'К♣'), 'короля на столе нет'); assert.ok(go(F, 0, 'put', '9♠')); assert.ok(go(F, 1, 'beat', 'Т♠', 1)); assert.ok(go(F, 0, 'pass')); assert.equal(F.turn, 2, 'теперь сосед: у него девятка');
  assert.ok(go(F, 2, 'pass')); assert.deepEqual([F.disc, F.att, F.def, F.tbl.length], [4, 1, 2, 0], 'отбился — ходит сам');
});
test('дурак: «беру» — ему докидывают, ход переходит дальше', () => {
  const F = set(['7♠ 7♦ К♣', '6♣ 6♠ 8♣', '7♣ Т♦'], { stock: cards('10♠ 10♣ 6♥') });
  go(F, 0, 'put', '7♠'); assert.ok(go(F, 1, 'take')); assert.ok(!go(F, 1, 'beat', '8♣', 0)); assert.equal(F.turn, 0); assert.ok(go(F, 0, 'put', '7♦')); assert.equal(F.turn, 2, 'у первого семёрок больше нет');
  assert.ok(go(F, 2, 'put', '7♣')); assert.deepEqual([F.hands[1].length, F.att, F.def], [6, 2, 0]); assert.deepEqual(F.kn[1].slice().sort(), cards('7♠ 7♦ 7♣').sort()); assert.equal(F.stock.length, 0); assert.equal(F.hands[0].length, 4, 'ходивший добирает первым');
});
test('дурак: переводной — только пока ничего не побито и если у следующего хватает карт', () => {
  const base = { tr: true }, F = set(['7♠ К♣ Д♣', '7♦ 8♠ 9♣', '7♣ Т♠ 6♠'], base);
  go(F, 0, 'put', '7♠'); assert.ok(go(F, 1, 'move', '7♦')); assert.deepEqual([F.att, F.def, F.turn, F.tbl.length], [1, 2, 2, 2]); assert.ok(!go(F, 2, 'move', '7♣'), 'у следующего две карты, а на столе стало бы три'); assert.ok(!go(F, 2, 'beat', 'Т♠', 1)); assert.ok(go(F, 2, 'beat', 'Т♠', 0)); assert.ok(!D.canMove(F, 2, card('7♣')), 'уже начал бить');
  const G = set(['7♠ К♣', '7♦ 8♠'], base); go(G, 0, 'put', '7♠'); assert.ok(!go(G, 1, 'move', '7♦'), 'у первого осталась одна карта'); const H = set(['7♠ К♣ Д♣', '7♦ 8♠'], base); go(H, 0, 'put', '7♠'); assert.ok(go(H, 1, 'move', '7♦')); assert.deepEqual([H.att, H.def, H.lim], [1, 0, 2], 'вдвоём возвращается тому, кто ходил');
  const P = set(['7♠ К♣ Д♣', '7♦ 8♠']); go(P, 0, 'put', '7♠'); assert.ok(!go(P, 1, 'move', '7♦'), 'в подкидном не переводят');
});
test('дурак: конец — остался с картами, одновременно вышли — ничья', () => {
  const F = set(['7♠', '8♠ К♣']); go(F, 0, 'put', '7♠'); go(F, 1, 'beat', '8♠', 0); assert.deepEqual([F.ph, F.fool, F.out], ['over', 1, [0]]);
  const G = set(['7♠', '8♠']); go(G, 0, 'put', '7♠'); go(G, 1, 'beat', '8♠', 0); assert.deepEqual([G.ph, G.fool], ['over', -1]);
});
test('дурак: 600 случайных партий — карты не теряются, предел соблюдён, конец всегда есть', () => {
  for (let k = 0; k < 600; k++) {
    const r = rng(k), n = 2 + k % 3, F = D.deal(n, k % 4 > 1, D.shuffle(r)); let i = 0;
    for (; F.ph === 'play'; i++) {
      assert.ok(i < 3000, 'зациклилась ' + k); const L = D.legal(F, F.turn); assert.ok(L.length, 'нет хода'); assert.ok(L.some(m => JSON.stringify(m) === JSON.stringify(D.auto(F, F.turn))), 'простой ход разрешён');
      assert.ok(D.apply(F, F.turn, r() < .3 ? D.auto(F, F.turn) : L[Math.floor(r() * L.length)]));
      const all = [...F.hands.flat(), ...F.stock, ...F.bin, ...F.tbl.flat().filter(c => c !== null)]; assert.equal(all.length, 36); assert.equal(new Set(all).size, 36); assert.ok(F.tbl.length <= F.max); assert.equal(F.disc, F.bin.length);
      assert.ok(F.tbl.filter(p => p[1] === null).length <= F.hands[F.def].length || F.take, 'отбиться есть чем'); F.kn.forEach((q, s) => q.forEach(c => assert.ok(F.hands[s].includes(c))));
    }
    assert.ok(F.fool === -1 || !F.out.includes(F.fool));
  }
});
test('дурак: компьютер не подглядывает, а уровни отличаются', () => {
  const F = D.deal(3, true, D.shuffle(rng(5))), G = D.copy(F), h = F.turn, o = [0, 1, 2].filter(s => s !== h); [G.hands[o[0]], G.hands[o[1]]] = [G.hands[o[1]], G.hands[o[0]]]; G.stock.splice(0, 4, ...G.stock.slice(0, 4).reverse());
  assert.deepEqual(AI.pick(F, h, 'hard', rng(1), 1e4, 12), AI.pick(G, h, 'hard', rng(1), 1e4, 12), 'чужие карты поменялись — ход тот же');
  const duel = (a, b, games) => { let w = 0, m = 0; for (let k = 0; k < games; k++) { const r = rng(900 + k), F = D.deal(2, false, D.shuffle(r)), me = k % 2; while (F.ph === 'play') D.apply(F, F.turn, AI.pick(F, F.turn, F.turn === me ? a : b, r, 1e4, 14)); if (F.fool >= 0) { m++; if (F.fool !== me) w++; } } return w / m; };
  const me = duel('mid', 'easy', 200), hm = duel('hard', 'mid', 60); console.log('обычный — лёгкому', me.toFixed(2), 'сложный — обычному', hm.toFixed(2)); assert.ok(me > .56, 'обычный сильнее лёгкого: ' + me); assert.ok(hm > .54, 'сложный сильнее обычного: ' + hm);
});
