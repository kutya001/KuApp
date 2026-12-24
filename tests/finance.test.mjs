/* «Мой учёт»: перенос таблицы без браузера. Данные выдуманные. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const js = n => fs.readFileSync(new URL('../apps/finance/js/' + n, import.meta.url), 'utf8');
const { C, I } = new Function(js('engine.js') + js('import.js') + '; return { C: FinCore, I: FinImport };')();
const sheet = (name, ...rows) => ({ name, rows: rows.map((c, i) => ({ r: i + 1, c })) });
const book = () => ({ d1904: false, sheets: [
  sheet('Кошельки', ['ID', 'Кошелёк', 'Почта'], [1, 'Карта', 'x']),
  sheet('Статьи', ['ID', 'Статья', 'Вид операции'], [12, 'Переработка', 'Начисление'], [12, 'Взнос', 'Удержание'], [3, 'Зарплата', 'Выплата']),
  sheet('ДОХОДЫ', ['ID', 'Отметка Времени', 'Дата', 'Вид операции', 'Статья', 'Сумма', 'Кошелёк'],
    [1, '2026-01-05 09:30:00', '2026-01-05', 'Начисление', 12, 1000, 1], [2, '2026-01-05 09:31:00', '2026-01-05', 'Удержание', 12, 100, 1], [3, null, '2026-01-06', 'Выплата', 3, 900, 1]),
  sheet('Категории Продуктов', ['ID', 'Категория продукта'], [1, 'Овощи']),
  sheet('Продукты', ['ID', 'Категория продукта', 'Продукт'], [1, 1, 'Морковь'], [2, 1, 'Свёкла']),
  sheet('Закупки', ['ID', 'Дата Запроса', 'Дата Факт', 'Категория продукта', 'Продукт', 'Кол-во Запрос', 'Кол-во Факт', 'Цена Запрос', 'Цена Факт', 'Сумма Запрос', 'Сумма Факт', 'Примечание', 'Статус'],
    ['a', '2026-01-02', '2026-01-03', 1, 1, 2, 1.5, 40, 50, 80, 75, 'рынок', '2.Выполнен'], ['b', '2026-01-04', null, 1, 2, 1, null, 30, null, 30, 0, null, '1.Открыт']),
  sheet('Машины', ['ID', 'Название', 'Дата покупки', 'Активность'], ['c1', 'Первая', '2023-01-01', false], ['c2', 'Вторая', '2025-01-01', true]),
  sheet('Пробег', ['ID', 'Дата', 'Пробег', 'Машина'], [1, '2026-01-01', 1000, 'c2'], [2, '2026-01-02', 1600, 'c2']),
  sheet('События по пробегу', ['UID', 'Дата и время', 'Напомнить за', 'Пробег', 'Описание', 'Примечание', 'Машина'], ['v', '2026-01-01 08:00:00', 500, 2000, 'Масло', 'синтетика', 'c2']),
  sheet('Просмотры Резюме', ['Дата записи', 'Время (клиент)', 'IP-адрес', 'ОС'], ['2026-01-01 10:00:00', 0.25, '192.0.2.1', 'X'], ['2026-01-01 10:00:00', 0.25, '192.0.2.1', 'X'], ['2026-01-02 10:00:00', 0.5, '192.0.2.2', null])
] });
const first = () => I.plan(book(), C.emptyData(), 'merge');

test('Мой учёт: переносятся все листы таблицы', () => {
  const p = first(), D = p.next;
  assert.deepEqual([p.skipped, p.notMoved], [[], []]);
  assert.deepEqual([D.tx.length, D.ref.prods.length, D.ref.pcats.length, D.buys.length, D.auto.cars.length, D.auto.log.length, D.auto.ev.length, D.views.rows.length], [3, 2, 1, 2, 2, 2, 1, 3]);
  assert.deepEqual(D.buys.map(x => [x.s, C.buySum(x)]), [['d', 7500], ['o', 3000]]);
  assert.equal(D.auto.cars[1].buy, '2025-01-01');
  assert.deepEqual(C.due(D.auto, D.auto.ev[0]), { left: 400, st: 'soon' });
  assert.equal(D.views.rows[0][1], '06:00:00');
  assert.deepEqual(p.left, [{ name: 'Кошельки', cols: ['Почта'] }], 'непереносимые столбцы названы');
});
test('Мой учёт: статьи с одним ID разносятся по виду операции', () => {
  const D = first().next, name = t => D.ref.srcs.find(s => s.id === D.tx.find(x => x.t === t).i).n;
  assert.deepEqual([name('a'), name('h'), name('i')], ['Переработка', 'Взнос', 'Зарплата']);
});
test('Мой учёт: запись и чтение без потерь, повторный перенос ничего не меняет', () => {
  const D = first().next, r = C.deserialize(C.serialize(D)); assert.deepEqual(r.bad, {}); assert.deepEqual(r.data, D);
  const q = I.plan(book(), r.data, 'merge'); assert.deepEqual([q.added, q.more, q.changed], [0, 0, 0]); assert.deepEqual(q.next, D);
  assert.deepEqual(C.readBackup(C.makeBackup(D)).data, D);
});
test('Мой учёт: данные версии 4.6 читаются и дополняются', () => {
  const D = first().next, raw = C.serialize(D), old = { finance_ref: raw.finance_ref, finance_auto: raw.finance_auto, finance_tx_2026: raw.finance_tx_2026 };
  const ref = JSON.parse(old.finance_ref), auto = JSON.parse(old.finance_auto), tx = JSON.parse(old.finance_tx_2026);
  assert.ok(!('prods' in ref.ref) && !('ev' in auto), 'прежние ключи остались в прежнем виде');
  ref.ref.srcs = ref.ref.srcs.filter(s => s.id !== '12~2'); auto.cars.forEach(c => delete c.buy); tx.r = tx.r.map(id => id === '12~2' ? '12' : id); tx.t = tx.t.map(row => row.slice(0, 10));
  const { data, bad } = C.deserialize({ finance_ref: JSON.stringify(ref), finance_auto: JSON.stringify(auto), finance_tx_2026: JSON.stringify(tx) });
  assert.deepEqual(bad, {}); const p = I.plan(book(), data, 'merge');
  assert.equal(p.added, 0); assert.deepEqual(p.next.tx, D.tx); assert.deepEqual([p.next.auto, p.next.buys, p.next.views], [D.auto, D.buys, D.views]);
});
test('Мой учёт: удалённое не возвращается, своё не теряется', () => {
  const D = first().next; D.ref.dead.push('Ba', 'Vv', 'O1'); D.buys = D.buys.filter(x => x.id !== 'Ba'); D.auto.ev = []; D.auto.log = D.auto.log.filter(x => x.id !== 'O1');
  D.buys.push({ id: 'Lmy', s: 'o', d: '2026-02-01', p: '1', q: 1, a: 100, n: '' });
  const p = I.plan(book(), D, 'merge'); assert.deepEqual(p.next.buys.map(x => x.id), ['Bb', 'Lmy']); assert.equal(p.next.auto.ev.length, 0); assert.equal(p.next.auto.log.length, 1); assert.equal(p.removed, 3);
});
