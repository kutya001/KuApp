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

/* ── Отчёты ── */
const T = (id, t, d, a, o = {}) => ({ id, t, d, a, w: 'A', w2: '', k: '', i: '', p: '', n: '', m: '', ...o });
const rep = () => { const D = C.emptyData(); D.ref.wallets = [{ id: 'A', n: 'А', open: 1000 }, { id: 'B', n: 'Б' }];
  D.tx = [T('1', 'i', '2025-12-30', 50000, { p: 'P' }), T('2', 'e', '2025-12-31', 20000), T('3', 'e', '2026-02-01', 3000, { k: 'k', p: 'Q' }), T('4', 'm', '2026-02-02', 10000, { w2: 'B' }), T('5', 'e', '2026-02-03', 7000, { w: 'B', k: 'k' }), T('6', 'a', '2026-02-03', 99999), T('7', 'e', '2026-02-20', 100)]; return D; };
test('Отчёты: оборот кошельков сходится с остатками', () => {
  const D = rep(), f = C.turnover(D, '2026-02'), a = f.find(r => r.id === 'A'), b = f.find(r => r.id === 'B');
  assert.deepEqual(a, { id: 'A', open: 31000, inc: 0, exp: 3100, out: 10000, into: 0, close: 17900 }); assert.deepEqual([b.open, b.into, b.exp, b.close], [0, 10000, 7000, 3000]);
  for (const p of ['', '2026', '2026-02']) for (const r of C.turnover(D, p)) assert.equal(r.close, C.balances(D).get(r.id), p + r.id);
});
test('Отчёты: остатки по месяцам идут без пропусков', () => {
  const D = rep(); assert.deepEqual(C.balanceLine(D, '2026-03'), [{ m: '2025-12', a: 31000 }, { m: '2026-01', a: 31000 }, { m: '2026-02', a: 20900 }, { m: '2026-03', a: 20900 }]);
  assert.deepEqual(C.balanceLine(D, '2026-02', 'B').map(r => r.a), [0, 0, 3000]); assert.deepEqual(C.balanceLine(C.emptyData(), '2026-01'), []);
});
test('Отчёты: дни, нарастающий итог, сводка', () => {
  const { tx } = rep(), d = C.days(tx, '2026-02'); assert.equal(d.length, 28); assert.deepEqual(d[2], { d: '2026-02-03', exp: 7000, inc: 0, c: 1 });
  const r = C.running(tx, '2026-02', '2026-02-04'); assert.deepEqual(r.slice(0, 5), [3000, 3000, 10000, 10000, null]); assert.equal(C.running(tx, '2026', '2026-03-05')[1], 10100); assert.equal(C.running(tx, '2026', '2026-03-05')[3], null);
  const s = C.summary(tx, '2026-02', '2026-02-10'); assert.deepEqual([s.exp, s.c, s.days, s.idle, s.big.id], [10100, 5, 10, 8, '5']); assert.equal(C.summary(tx, '2025', '2026-02-10').days, 2); assert.equal(C.summary(tx, '2026', '2026-02-10').days, 41);
  assert.equal(C.summary([], '', '2026-02-10').days, 0);
});
test('Таблица: дата и месяц, набранные в ячейке', () => {
  const day = v => C.dayIn(v, '2026-02-10'); assert.equal(day('24'), '2026-02-24'); assert.equal(day('5.11'), '2026-11-05'); assert.equal(day('05.11.25'), '2025-11-05'); assert.equal(day('05.11.2025'), '2025-11-05'); assert.equal(day('2025-11-05'), '2025-11-05');
  assert.equal(day('сегодня'), C.today()); assert.equal(day('вчера'), C.addDays(C.today(), -1)); for (const v of ['30', '31.02', '0', '12.13', 'завтрак', '1.1.1.1']) assert.equal(day(v), null, v);
  const m = v => C.monthIn(v, '2026-02-10'); assert.equal(m('12'), '2026-12'); assert.equal(m('12.2025'), '2025-12'); assert.equal(m('декабрь'), '2026-12'); assert.equal(m('дек 2025'), '2025-12'); assert.equal(m('Май'), '2026-05'); for (const v of ['13', '0', 'абв']) assert.equal(m(v), null, v);
});
test('Отчёты: контрагенты, крупные траты, ряд по месяцам', () => {
  const { tx } = rep(); assert.deepEqual(C.byParty(tx, '2026-02', 'e'), [{ id: '', a: 7100, c: 2 }, { id: 'Q', a: 3000, c: 1 }]); assert.deepEqual(C.largest(tx, '', 'e', 2).map(x => x.id), ['2', '5']);
  assert.deepEqual(C.series(tx, '2026-02', 3, x => x.t === 'e' && x.k === 'k'), [{ m: '2025-12', a: 0 }, { m: '2026-01', a: 0 }, { m: '2026-02', a: 10000 }]);
});
