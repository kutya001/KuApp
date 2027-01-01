// Дэшборд отчётов без экрана: сроки, отбор, расстановка, подписи. node --test tests/board.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import '../apps/finance/js/engine.js';
import '../apps/finance/js/board-core.js';
const B = globalThis.BoardCore, now = '2026-04-12', first = '2024-03-05';

test('срок: год, квартал, месяц, всё, свои даты', () => {
  assert.deepEqual(B.range({ per: 'y' }, now, first), ['2026-01-01', '2026-12-31']); assert.deepEqual(B.range({ per: 'q', at: '2026q1' }, now, first), ['2026-01-01', '2026-03-31']);
  assert.deepEqual(B.range({ per: 'm', at: '2024-02' }, now, first), ['2024-02-01', '2024-02-29'], 'високосный февраль'); assert.deepEqual(B.range({ per: 'a' }, now, first, '2026-05-01'), [first, '2026-05-01'], 'записи из будущего видны');
  assert.deepEqual(B.range({ per: 'c', from: '2026-03-09', to: '2026-02-01' }, now, first), ['2026-02-01', '2026-03-09'], 'даты наоборот'); assert.deepEqual(B.range({ per: 'm', at: '2026' }, now, first), ['2026-04-01', '2026-04-30'], 'чужая запись срока — текущий');
});
test('стрелки: через границу года', () => { assert.deepEqual([B.move('y', '2026', -1), B.move('q', '2026q1', -1), B.move('q', '2025q4', 1), B.move('m', '2025-12', 1)], ['2025', '2025q4', '2026q1', '2026-01']); });
test('отрезки графика: будущих нет, если не просили', () => {
  const y = ['2026-01-01', '2026-12-31']; assert.deepEqual(B.keys('m', y, now), ['2026-01', '2026-02', '2026-03', '2026-04']); assert.equal(B.keys('m', y, now, true).length, 12); assert.deepEqual(B.keys('q', y, now), ['2026q1', '2026q2']);
  assert.equal(B.keys('d', ['2024-02-01', '2024-02-29'], now).length, 29); assert.deepEqual(B.keys('m', ['2027-01-01', '2027-12-31'], now), ['2027-01'], 'весь срок впереди — одна точка');
});
test('сравнение: незаконченный срок — с тем же куском прошлого', () => {
  assert.deepEqual(B.before({ per: 'y' }, now, first), ['2025-01-01', '2025-04-12']); assert.deepEqual(B.before({ per: 'm', at: '2026-03' }, now, first), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(B.before({ per: 'm' }, '2026-03-31', first), ['2026-02-01', '2026-02-28'], '31-го числа — не дальше конца февраля'); assert.equal(B.before({ per: 'y', at: '2024' }, now, first), null, 'раньше записей не вели'); assert.equal(B.before({ per: 'a' }, now, first), null);
});
test('отбор деревом: ветка берёт всё под собой', () => {
  const x = { t: 'out', k: 'home', i: 'rent', p: 'ann', w: 'card' }; assert.equal(B.path(x, 'c'), 'out|home|rent'); assert.equal(B.path({ t: 'in', i: 'pay' }, 'c', true), 'in|pay');
  const hit = v => B.hit(x, 'c', { c: v }); assert.deepEqual([hit(['out']), hit(['out|home']), hit(['out|home|rent']), hit(['out|hom']), hit(['in']), hit([]), hit(['in', 'out|home'])], [true, true, true, false, false, true, true]);
  assert.equal(B.hit(x, 'p', { p: ['in|ann'] }), false, 'покупатель и поставщик — разные ветки'); assert.equal(B.hit(x, 'w', { w: ['card'] }), true); assert.equal(B.path({ t: 'out', k: 'a|b', i: '' }, 'c'), 'out|a¦b|');
  assert.deepEqual([B.only('', {}), B.only('in', {}), B.only('', { c: ['out|a'], p: ['out|b'] }), B.only('', { c: ['out|a'], p: ['in|b'] })], ['', 'in', 'out', '']);
});
test('расстановка: свой порядок, новые карточки — на своё место', () => {
  const L = [{ id: 'a', w: 3, num: 1 }, { id: 'b', w: 4 }, { id: 'c', w: 6 }, { id: 'd', w: 12, spare: 1 }], ids = l => l.map(b => b.id).join('');
  assert.equal(ids(B.arrange(L)), 'abcd'); assert.equal(ids(B.arrange(L, { o: ['c', 'a', 'нет', 'c'] })), 'cdab', 'незнакомые и повторы отброшены'); const q = Object.fromEntries(B.arrange(L, { w: { a: 12, b: 5, c: 2 }, h: { b: 3, a: 3 }, off: ['b'], on: ['d'], p: { a: 2 } }).map(b => [b.id, b]));
  assert.deepEqual([q.a.cw, q.b.cw, q.c.cw, q.a.h, q.b.h, q.a.pw, q.c.pw, q.b.off, q.d.off], [12, 4, 3, 2, 3, 2, 2, true, false], 'чужая ширина не принимается, меньше наименьшей не бывает'); assert.equal(B.arrange(L).at(-1).off, true, 'запасная спрятана, пока не достали');
});
test('подписи в тысячах и ровная шкала', () => {
  assert.deepEqual([12500, 850, 40, -3200, 1250000].map(B.th).map(s => s.replace(/\s/g, ' ')), ['13', '0,9', '0,04', '−3,2', '1 250']); for (const n of [7, 99, 1234, 87000, 5e6]) { const { hi, s } = B.nice(n); assert.ok(hi >= n && hi / s <= 4 && Number.isInteger(Math.round(hi / s * 1e6) / 1e6), String(n)); }
  assert.deepEqual([B.kName('2026q2'), B.kName('2026-04'), B.kName('2026-04-09'), B.kTick('2026-01', true), B.kTick('2026q3')], ['2 квартал 2026', 'Апрель 2026', '9 апр 2026', '2026', '3 кв']);
});
