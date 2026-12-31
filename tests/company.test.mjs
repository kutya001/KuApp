/* «Учёт компаний» без браузера и базы: расчёты, разбор выписок, соединение переводов, своя таблица. Все данные выдуманные. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const js = n => fs.readFileSync(new URL('../apps/' + n, import.meta.url), 'utf8');
const { F, C, B, X } = new Function(['finance/js/engine.js', 'finance/js/plan-core.js', 'company/js/core.js', 'company/js/bank.js'].map(js).join('\n') + '; return { F: FinCore, C: CoCore, B: CoBank, X: PlanCore };')();
const sheet = (name, ...rows) => ({ name, rows: rows.map((c, i) => ({ r: i + 1, c })) }), row = (k, i, d, r = 1) => ({ k, i, r, d });
const A1 = '1111222233334444', A2 = '5555666677778888', TECH = '9999000011112222', FIRM = 'ОсОО Ромашка';
/** Выписка Бакай Банка: строки [дата, время, док, приход, расход, от кого, детали]. */
function bakai(acc, open, list, { spoil } = {}) {
  let bal = open; const rows = list.map(([d, t, doc, a, b, who, det], i) => { bal += (a || 0) - (b || 0); return [d, doc, who, a || null, b || null, spoil === i ? bal + 1 : bal, det, `${d} ${t}`]; });
  return sheet('Лист', ['Выписка по счету'], [`KGS ${acc}`], ['с 01.05.2026 по 31.05.2026'], [`Клиент: ${FIRM}`], [`Входящий остаток: ${open}`], ['Дата операции', '№ док.', 'Отправитель/получатель', 'Пополнение', 'Списание', 'Остаток', 'Детализация', 'Дата исполнения'], ...rows, [`Исходящий остаток: ${bal}`]);
}
const finik = (...rows) => sheet('Finik', ['Отчёт за период с 01.05.2026 по 31.05.2026'], ['Дата', 'Сумма', 'Тип транзакции', 'Статус', 'Отправитель', 'Получатель', 'Название', 'Услуга', 'Комментарий', 'ID'], ...rows);
const W = [row('wallet', 'w1', { n: 'Счёт', cur: 'KGS', acc: A1, open: 10000 }), row('wallet', 'w2', { n: 'Карта', cur: 'KGS', acc: A2 }), row('wallet', 'fk', { n: 'Finik', cur: 'KGS', acc: 'finik' })], MAP = { [A1]: 'w1', [A2]: 'w2', finik: 'fk' };
const main = () => bakai(A1, 100, [['02.05.2026', '10:00:00', '1', 50000, 0, 'Иванов Иван', 'Взнос по договору займа'], ['03.05.2026', '11:00:00', '2', 0, 20000, `${FIRM} ${A2}`, 'Перевод между своими счетами'], ['04.05.2026', '12:00:00', '3', 0, 1500, 'Кафе Пример', 'Оплата по QR'], ['05.05.2026', '09:00:00', '4', 3000, 0, 'QUICKPAY', 'Quickpay вывод средств']]);
const card = () => bakai(A2, 0, [['03.05.2026', '11:02:00', '9', 20000, 0, `${FIRM} ${A1}`, 'Перевод между своими счетами'], ['06.05.2026', '08:00:00', '10', 700, 0, `Банк ${TECH}`, 'Техническое превышение остатка'], ['06.05.2026', '08:01:00', '11', 0, 700, `Банк ${TECH}`, 'Погашение технического превышения'], ['07.05.2026', '08:00:00', '12', 0, 450.5, 'SERVICE.EXAMPLE', 'Торговая точка SERVICE.EXAMPLE']]);
const fin = () => finik(['05.05.2026 08:55:00', 3000, 'Списание', 'Успешно', '', 'Счёт', 'Вывод средств', '', A1, 'f3'], ['04.05.2026 10:00:00', 40, 'Комиссия', 'Успешно', '', '', 'Абонентская плата', '', '', 'f2'], ['04.05.2026 10:00:00', 4000, 'Пополнение', 'Успешно', 'Клиент Один', '', 'Абонентская плата', '', '', 'f1'], ['04.05.2026 09:00:00', 99, 'Пополнение', 'Отклонено', 'Клиент Два', '', 'Абонентская плата', '', '', 'f0']);
const read = (...s) => B.parse({ sheets: s });
/** Записать план в строки, как это сделает база. */
let seq = 0;
function save(rows, items) { let r = [...rows]; for (const i of items) if (i.op) { const id = i.id || 'o' + ++seq; r = r.filter(x => x.i !== id); r.push(row('op', id, JSON.parse(JSON.stringify(i.op)), 2)); } return r; }
const load = (rows, list) => { const D = C.build(rows), items = B.plan(list, D, MAP); return { D, items, next: save(rows, items), checks: B.checks(list, items, D, MAP) }; };
const sums = D => ({ in: D.ops.filter(x => C.MONEY(x) && x.t === 'in').reduce((s, x) => s + x.a, 0), out: D.ops.filter(x => C.MONEY(x) && x.t === 'out').reduce((s, x) => s + x.a, 0), move: D.ops.filter(x => x.t === 'move').length, tech: D.ops.filter(x => x.tech).length });

test('выписка банка: счёт, период, остатки, суммы, пропавшая строка заметна', () => {
  const [S] = read(main()); assert.deepEqual([S.bank, S.acc, S.cur, S.from, S.to, S.open, S.close, S.rows.length, S.broken], ['Бакай Банк', A1, 'KGS', '2026-05-01', '2026-05-31', 10000, 3160000, 4, 0]);
  assert.deepEqual([S.rows[0].t, S.rows[0].a, S.rows[0].d, S.rows[0].at], ['in', 5000000, '2026-05-02', '2026-05-02 10:00:00']);
  assert.ok(read(bakai(A1, 100, [['02.05.2026', '10:00:00', '1', 5, 0, 'Кто', 'Что'], ['02.05.2026', '10:01:00', '2', 5, 0, 'Кто', 'Что']], { spoil: 0 }))[0].broken > 0);
  const [K] = read(fin()); assert.deepEqual([K.bank, K.rows.length, K.skipped, K.close], ['Finik', 3, 1, null]); assert.throws(() => read(sheet('x', ['а', 'б'])), /не похоже на выписку/);
});
test('выписки вместе и по одной в любом порядке дают одно и то же', () => {
  const S = [read(main())[0], read(card())[0], read(fin())[0]], want = { in: 5400000, out: 150000 + 45050 + 4000, move: 2, tech: 2 };
  for (const order of [[[0, 1, 2]], [[0], [1], [2]], [[2], [1], [0]], [[1], [0], [2]], [[2], [0], [1]], [[1, 2], [0]]]) {
    let rows = W; for (const part of order) rows = load(rows, part.map(i => S[i])).next; const D = C.build(rows), b = C.balances(D);
    assert.deepEqual(sums(D), want, JSON.stringify(order)); assert.deepEqual([b.get('w1'), b.get('w2'), b.get('fk')], [3160000, 1954950, 96000], JSON.stringify(order));
    assert.ok(D.ops.filter(x => x.t === 'move').every(x => x.src.length === 2), 'обе строки перевода — в одной записи');
    const again = load(rows, S); assert.ok(again.items.every(i => i.st === 'done'), 'повторная загрузка ничего не добавляет'); assert.deepEqual(again.checks.map(c => c.diff), [0, 0, null]);
  }
});
test('оплата по QR со своим счётом в описании — расход, а не техническая сумма', () => {
  const [S] = read(bakai(A1, 100, [['02.05.2026', '10:00:00', '1', 0, 50, `${FIRM} ${A1}`, 'Оплата по QR MBank'], ['03.05.2026', '10:00:00', '2', 0, 10, `${FIRM}`, 'Оплата услуг']])), { items } = load(W, [S]); assert.ok(items.every(i => i.op.t === 'out' && !i.op.tech));
});
test('две одинаковые строки за день не теряются', () => {
  const [S] = read(bakai(A1, 100, [['02.05.2026', '10:00:00', '7', 50, 0, 'Кто', 'Что'], ['02.05.2026', '10:00:00', '7', 50, 0, 'Кто', 'Что']])), r = load(W, [S]); assert.equal(r.items.length, 2); assert.equal(new Set(r.items.map(i => i.key)).size, 2); assert.equal(r.checks[0].diff, 0);
});
test('статья подставляется по прошлым записям того же получателя, чужая — нет', () => {
  const [S] = read(main()), first = load([...W, row('art', 'food', { n: 'Питание', t: 'out' }), row('party', 'cafe', { n: 'Кафе' })], [S]); const op = first.next.find(x => x.d.who === 'Кафе Пример'); op.d.art = 'food'; op.d.p = 'cafe';
  const more = read(bakai(A1, 100, [['20.05.2026', '12:00:00', '30', 0, 900, 'Кафе Пример', 'Оплата по QR'], ['21.05.2026', '12:00:00', '31', 0, 900, 'Магазин Пример', 'Оплата по QR'], ['22.05.2026', '12:00:00', '32', 900, 0, 'Кафе Пример', 'Оплата по QR']])), l = load(first.next, more).items;
  assert.deepEqual(l.map(i => [i.op.art, i.op.p]), [['food', 'cafe'], [undefined, undefined], [undefined, undefined]]);
});
test('не сходится с банком: разница видна', () => {
  const [S] = read(main()), rows = [row('wallet', 'w1', { n: 'Счёт', cur: 'KGS', acc: A1, open: 0 }), ...W.slice(1)]; assert.equal(load(rows, [S]).checks[0].diff, 10000);
});

const REF = [row('group', 'g1', { n: 'Продажи' }), row('art', 'sale', { n: 'Оплата', t: 'in', g: 'g1' }), row('art', 'rent', { n: 'Аренда', t: 'out' }), row('art', 'inv', { n: 'Взнос', t: 'in', np: 1, inv: 1 }), row('art', 'back', { n: 'Возврат взноса', t: 'out', np: 1, inv: 1 }), row('party', 'p1', { n: 'Первый' }), row('party', 'p2', { n: 'Второй' }),
  row('wallet', 'k', { n: 'Касса', cur: 'KGS', open: 1000 }), row('wallet', 'u', { n: 'Доллары', cur: 'USD' }), row('rate', 'USD:2026-01-10', { c: 'USD', d: '2026-01-10', v: 87.5 }), row('rate', 'USD:2026-03-01', { c: 'USD', d: '2026-03-01', v: 88 })];
const op = (i, d) => row('op', i, { m: d.d.slice(0, 7), ...d });
const OPS = [op('1', { t: 'in', d: '2026-01-15', a: 100000, w: 'k', art: 'inv', p: 'p1' }), op('2', { t: 'in', d: '2026-01-20', a: 10000, w: 'u', art: 'sale', p: 'p2' }), op('3', { t: 'out', d: '2026-02-01', m: '2026-01', a: 30000, w: 'k', art: 'rent', p: 'p2' }), op('4', { t: 'move', d: '2026-02-10', a: 8800, w: 'u', w2: 'k', a2: 770000 }),
  op('5', { t: 'in', d: '2026-02-11', a: 500, w: 'k', tech: 1 }), op('6', { t: 'out', d: '2026-02-11', a: 500, w: 'k', tech: 1 }), op('7', { t: 'out', d: '2026-02-20', a: 20000, w: 'k', art: 'back', p: 'p1' }), op('8', { t: 'out', d: '2026-02-25', a: 700, w: 'k' })];
test('у кошелька нет начального остатка: сверка не верит выписке на слово', () => {
  const D = C.build([row('wallet', 'w1', { n: 'Счёт', cur: 'KGS', acc: A1 }), ...W.slice(1)]), S = read(bakai(A1, 100, [['04.05.2026', '12:00:00', '3', 0, 40, 'Кафе', 'Оплата по QR']])); assert.equal(B.checks(S, B.plan(S, D, MAP), D, MAP)[0].diff, 10000);
});
test('остатки, курсы, прибыль и движение денег', () => {
  const D = C.build([...REF, ...OPS]), b = C.balances(D); assert.deepEqual([b.get('k'), b.get('u')], [1000 + 100000 - 30000 + 770000 - 20000 - 700, 1200]);
  assert.deepEqual(['2026-01-01', '2026-02-28', '2026-03-01', '2027-01-01'].map(d => C.rate(D, 'USD', d)), [87.5, 87.5, 88, 88]); assert.equal(C.rate(D, 'EUR', '2026-01-01'), null);
  const P = C.profit(D, '2026-02-28'); assert.deepEqual([P.V.net['2026-01'], P.V.net['2026-02'], P.V.net[''], P.rest], [845000, -700 - 0, 844300, { in: 100000, out: 20000 }], 'по месяцу начисления; вложения и перевод не доход'); assert.deepEqual(P.bare, ['8']);
  const { rows } = C.flow(D, ['2026-01', '2026-02', '2026-03']); for (const r of rows) assert.equal(r.was + r.in - r.out + r.tech + r.diff, r.now); assert.deepEqual([rows[0].was, rows[0].in, rows[1].out, rows[1].tech], [1000, 975000, 50700, 0]); assert.equal(rows[0].now, rows[1].was); assert.equal(rows[2].now, C.total(D, C.balances(D), '2026-03-31'));
  const w = C.wallets(D, '2026-02').find(r => r.w.id === 'k'); assert.equal(w.was + w.in - w.out + w.move + w.tech, w.now);
  assert.deepEqual(C.invest(D).rows.map(r => [r.id, r.in, r.out, r.n]), [['p1', 100000, 20000, 2]]); assert.equal(C.by(D, 'p', '2026').rows.find(r => r.id === 'p2').in, 875000);
});
test('без курса сумма не выдумывается, а валюта названа', () => {
  const D = C.build([...REF.filter(x => x.k !== 'rate'), ...OPS]), miss = new Set(); C.total(D, C.balances(D), '2026-12-31', miss); assert.deepEqual([...miss], ['USD']); assert.ok(C.profit(D, '2026-01-31').miss.has('USD'));
});
const NAMES = [['g1', 'Продажи'], ['g2', 'Прочие доходы'], ['g3', 'Себестоимость'], ['g4', 'Зарплата'], ['g5', 'Банк и налоги'], ['g6', 'Крупные покупки'], ['g7', 'Возвраты и выплаты'], ['g8', 'Вложения']].map(([i, n]) => row('group', i, { n })), art = (i, n, t, g, o) => row('art', i, { n, t, g, ...o });
const ARTS = [art('rev', 'Оплата от клиентов', 'in', 'g1'), art('oth', 'Проценты банка', 'in', 'g2'), art('cog', 'Подрядчики', 'out', 'g3'), art('sal', 'Взносы и налоги с зарплаты', 'out', 'g4'), art('tax', 'Комиссия банка', 'out', 'g5'), art('eq', 'Оборудование', 'out', 'g6', { np: 1 }), art('dev', 'Разработка продукта', 'out', 'g6', { np: 1 }), art('div', 'Дивиденды', 'out', 'g7', { np: 1 }), art('inv', 'Вложения инвестора', 'in', 'g8', { np: 1, inv: 1 }), art('mine', 'Подрядчики', 'out', '', { pl: 'oth', cf: 'fin' }), art('bad', 'Услуги', 'in', 'g1', { pl: 'cogs' })];
const co = ops => C.build([row('wallet', 'w', { n: 'Счёт', cur: 'KGS' }), ...NAMES, ...ARTS, ...ops.map(([t, m, a, art, o], i) => row('op', 'x' + i, { t, d: m + '-10', m, a, w: 'w', art, ...o }))]), key = (P, k) => P.lines.find(l => l.key === k);
test('ОПУ: статьи встают в строки по названию, своя строка сильнее', () => {
  const D = co([]), pl = (i, t = D.art.get(i)?.t) => C.plOf(D, t, D.art.get(i)), cf = (i, t = D.art.get(i)?.t) => C.cfOf(D, t, D.art.get(i)); assert.deepEqual(['rev', 'oth', 'cog', 'sal', 'tax', 'mine', 'bad'].map(i => pl(i)), ['rev', 'oinc', 'cogs', 'opex', 'oth', 'oth', 'rev']); assert.deepEqual([pl('', 'in'), pl('', 'out')], ['oinc', 'opex']);
  assert.deepEqual(['rev', 'sal', 'tax', 'eq', 'dev', 'div', 'inv', 'mine'].map(i => cf(i)), ['op', 'op', 'op', 'inv', 'inv', 'fin', 'fin', 'fin']);
  const S = C.build(C.seed((n => () => 's' + ++n)(0)).map(x => ({ ...x, r: 1 }))), by = f => [...S.art.values()].filter(f).map(a => a.n); assert.deepEqual(by(a => a.np && C.cfOf(S, a.t, a) === 'inv'), ['Оборудование', 'Разработка продукта']); assert.deepEqual(by(a => !a.np && C.plOf(S, a.t, a) === 'cogs').length, 4); assert.deepEqual(by(a => !a.np && C.plOf(S, a.t, a) === 'oth'), ['Комиссия банка', 'Налоги']);
});
test('ОПУ: лестница прибыли сходится, проценты от выручки', () => {
  const D = co([['in', '2026-01', 1000000, 'rev'], ['in', '2026-02', 500000, 'rev'], ['out', '2026-01', 200000, 'cog'], ['out', '2026-01', 300000, 'sal'], ['out', '2026-01', 50000, 'tax'], ['in', '2026-01', 7000, 'oth'], ['in', '2026-01', 900000, 'inv'], ['out', '2026-02', 40000, 'div'], ['out', '2026-02', 11000, '']]), P = C.profit(D, '2026-02-15'), v = (k, m = '') => P.V[k][m] || 0;
  assert.deepEqual(['rev', 'cogs', 'gross', 'opex', 'ebitda', 'am', 'oper', 'oinc', 'oth', 'net'].map(k => v(k)), [1500000, 200000, 1300000, 311000, 989000, 0, 989000, 7000, 50000, 946000]); assert.equal(v('net', '2026-01') + v('net', '2026-02'), v('net')); assert.equal(v('net', '2026-Q1'), v('net')); assert.equal(key(P, 'gross%').v['2026-01'], .8); assert.deepEqual(P.rest, { in: 900000, out: 40000 });
  const none = C.profit(co([['out', '2026-01', 5, 'sal']]), '2026-01-15'); assert.deepEqual(key(none, 'net%').v, {}, 'без выручки процентов нет'); assert.equal(new Set(P.lines.map(l => l.key)).size, P.lines.length); const Y = C.profit(D, '2026-02-15', '2025'); assert.deepEqual([Y.months, Y.V.net], [['2025-01'], {}]);
  const lines = P.lines.filter(l => l.lv === 0 && l.items).map(l => l.key); assert.deepEqual(lines, ['rev', 'cogs', 'opex', 'am', 'oinc', 'oth']); for (const s of lines) assert.equal(P.lines.filter(l => l.lv === 1 && l.up[0] === s).reduce((a, l) => a + l.v[''], 0), v(s), s);
});
test('амортизация: поровну со следующего месяца, до копейки, сама заканчивается', () => {
  const D = co([['out', '2026-01', 10000001, 'dev']]), [a] = C.assets(D, '2026-03'); assert.deepEqual([a.life, a.from, a.to, a.items.length, a.done, a.left], [36, '2026-02', '2029-01', 2, 555556, 9444445]); assert.equal(a.items[0].m, '2026-02'); const [z] = C.assets(D, '2040-01'); assert.deepEqual([z.items.length, z.done, z.left, z.items.at(-1).m], [36, 10000001, 0, '2029-01']); assert.ok(z.items.every(i => Math.abs(i.a - 10000001 / 36) < 1)); assert.deepEqual(C.assets(D, '2026-01')[0].items, []);
  const P = C.profit(D, '2026-03-20'); assert.deepEqual([P.months, P.V.am['2026-01'], P.V.am['2026-02'], P.V.net[''], P.rest.out], [['2026-01', '2026-02', '2026-03'], undefined, 277778, -555556, 10000001]); assert.deepEqual(key(P, 'am').items.map(x => x.x), ['x0', 'x0'], 'сумма ведёт к покупке'); assert.equal(C.profit(D, '2027-05-20', '2027').V.am[''], C.assets(D, '2027-05')[0].items.filter(i => i.m.startsWith('2027')).reduce((s, i) => s + i.a, 0));
});
test('амортизация: порог, свой срок, продажа, займы и вложения имуществом не становятся', () => {
  const ids = (ops, m = '2026-12') => C.assets(co(ops), m).map(a => a.id + ':' + a.life); assert.deepEqual(ids([['out', '2026-01', 999999, 'eq'], ['out', '2026-01', 1000000, 'eq'], ['out', '2026-01', 5000, 'eq', { life: 12 }], ['out', '2026-01', 9000000, 'div'], ['out', '2026-01', 9000000, 'sal'], ['out', '2026-01', 9000000, ''], ['out', '2026-01', 9000000, 'eq', { tech: 1 }]]), ['x1:36', 'x2:12']);
  const P = C.profit(co([['out', '2026-01', 999999, 'eq']]), '2026-03-01'); assert.deepEqual([P.V.opex['2026-01'], P.V.am[''], P.rest.out], [999999, undefined, 0], 'мелкое — сразу расход');
  const sold = (wo, now = '2026-06') => { const [a] = C.assets(co([['out', '2026-01', 3600000, 'eq', { wo }]]), now); return [a.items.map(i => i.m.slice(5) + (i.off ? '!' : '') + i.a / 100000).join(' '), a.left]; }; assert.deepEqual(sold('2026-04'), ['02' + '1 031 04!34', 0]); assert.deepEqual(sold('2026-01'), ['01!36', 0]); assert.deepEqual(sold('2025-05'), ['01!36', 0]); assert.equal(sold('2026-07')[1], 3100000, 'месяц продажи ещё не наступил');
  const S = C.profit(co([['out', '2026-01', 3600000, 'eq', { wo: '2026-04' }]]), '2026-06-01'); assert.deepEqual(S.lines.filter(l => l.lv && l.up[0] === 'am').map(l => [l.lv, l.n, l.v['']]), [[1, 'g6', 3600000], [2, '~off', 3400000], [2, 'eq', 200000]]); assert.equal(S.V.am[''], 3600000);
  const life = C.build([row('wallet', 'w', { n: 'С', cur: 'KGS' }), ...NAMES, art('eq', 'Станок', 'out', 'g6', { np: 1, life: 60 }), row('op', 'a', { t: 'out', d: '2026-01-10', m: '2026-01', a: 6000000, w: 'w', art: 'eq' }), row('op', 'b', { t: 'out', d: '2026-01-10', m: '2026-01', a: 6000000, w: 'w', art: 'eq', life: 24 })]); assert.deepEqual(C.assets(life, '2026-02').map(a => a.per), [100000, 250000]);
});
test('ОДДС: разделы дают всё движение, покупка — целиком в день оплаты', () => {
  const D = co([['in', '2026-01', 1000000, 'rev'], ['in', '2026-01', 5000000, 'inv'], ['out', '2026-02', 3600000, 'eq'], ['out', '2026-02', 100000, 'div'], ['out', '2026-02', 70000, '']]), q = C.crossData(D, 'd', '2026-02-15'), L = X.cashflow(q.items, ['g', 'art'], q.rows, (k, t, i) => i), v = k => L.find(l => l.key === k).v; assert.deepEqual([v('op')[''], v('inv')['2026-02'], v('fin')[''], v('Чистый денежный поток')[''], v('Стало на конец')['']], [930000, -3600000, 4900000, 2230000, 2230000]); assert.equal(C.total(D, C.balances(D), '2026-02-28'), 2230000);
});
test('оплаты картой различаются по магазину, а не по общему тексту банка', () => {
  const pay = (n, shop) => [`${10 + n}.05.2026`, '10:00:00', String(100 + n), 0, 10 + n, `Банк ${TECH}`, `2026-05-0${n} 12:00:00 Оплата товаров и услуг. Карта VISA 111122******3333 Торговая точка другого банка ${shop}`];
  const book = (...shops) => read(bakai(A2, 5000, shops.map((s, i) => pay(i + 1, s)))), R = [...W, row('group', 'g', { n: 'Прочее' }), ...['ads', 'soft', 'food'].map(i => row('art', i, { n: i, t: 'out', g: 'g' }))];
  const was = load(R, book('MUSICBOX.EXAMPLE/BILL', 'ADSHOP *5AB2CUS4', 'ADSHOP* 7XK9QUS4 PURCHASE', 'KIOSK24 GOROD', 'MUSICBOX.EXAMPLE/BILL PURCHASE')), like = was.items.map(i => i.like);
  assert.ok(was.items.every(i => !i.op.art)); assert.equal(like[1], like[2]); assert.equal(like[0], like[4]); assert.equal(new Set(like).size, 3);
  ['soft', 'ads', 'ads', 'food', 'soft'].forEach((a, i) => { was.items[i].op.art = a; });
  const next = B.plan(read(bakai(A2, 5000, ['ADSHOP *9ZZ1AUS4 PURCHASE', 'MUSICBOX.EXAMPLE/BILL', 'KIOSK24 GOROD', 'KIOSK77 GOROD', 'NEWSHOP.EXAMPLE'].map((s, i) => pay(i + 11, s)))), C.build(save(R, was.items)), MAP);
  assert.deepEqual(next.map(i => i.op.art), ['ads', 'soft', 'food', undefined, undefined]);
});

test('отбор: статья, без статьи, период, слова и сумма', () => {
  const D = C.build([...REF, ...OPS]), f = o => C.filter(D, o).map(x => x.id).join(''); assert.deepEqual([f({ art: '-' }), f({ art: 'rent' }), f({ m: '2026-02' }), f({ m: '2026-01', by: 'm', t: 'out' }), f({ t: 'tech' }), f({ q: 'ПЕРВЫЙ' }), f({ q: '300' }), f({ g: 'g1' })], ['8', '3', '345678', '3', '56', '17', '3', '2']);
});
test('постоянные платежи: когда платить, когда оплачено, пропуск, короткий месяц', () => {
  const rep = d => C.build([...REF, ...OPS, row('repeat', 'r', { n: 'Аренда', a: 30000, day: 31, ev: 1, m: '2026-01', w: 'k', p: 'p2', art: 'rent', ...d })]), months = (D, now) => C.dues(D, now).map(x => x.d);
  assert.deepEqual(months(rep(), '2026-03-05'), ['2026-01-31', '2026-03-31'], 'оплата 1 февраля засчиталась февралю'); assert.deepEqual(months(rep({ skip: ['2026-01'] }), '2026-03-05'), ['2026-03-31']); assert.deepEqual(months(rep({ ev: 3 }), '2026-02-05'), ['2026-01-31', '2026-04-30']); assert.deepEqual(months(rep({ off: 1 }), '2026-03-05'), []);
  const D = C.build([...REF, op('9', { t: 'out', d: '2026-02-03', per: '2026-01', rep: 'r', a: 5, w: 'k' }), row('repeat', 'r', { n: 'Аренда', a: 30000, day: 28, ev: 1, m: '2026-01', w: 'k' })]); assert.deepEqual(months(D, '2026-02-05'), ['2026-02-28'], 'указан месяц — засчитан ему');
});
test('таблица: выгрузили и загрузили в пустую компанию — то же самое, повтор ничего не добавляет', () => {
  const first = load([...W, ...REF.filter(x => x.k !== 'wallet')], [read(main())[0], read(card())[0], read(fin())[0]]).next; first.push(op('m', { t: 'out', d: '2026-06-01', m: '2026-05', a: 12345, w: 'w1', art: 'rent', p: 'p1', n: '=2+2; "кавычки"\nстрока', link: 'https://example.com/a' }), row('project', 'pj', { n: 'Проект' })); first.at(-2).d.pr = 'pj';
  const D = C.build(first), csv = C.toCsv(D); assert.ok(csv.includes(`"'=2+2; ""кавычки""`), 'формула не выполнится'); const book = { sheets: [{ name: 'csv', rows: csvRows(csv) }] }; assert.ok(B.isTable(book));
  const R = B.table(book, C.empty()); assert.deepEqual(R.bad, []); assert.equal(R.n, D.ops.length); const E = C.build(R.items.map(x => ({ ...x, r: 1 })));
  const plain = d => d.ops.map(x => [x.d, x.t, x.a, x.m, d.wallet.get(x.w).n, d.wallet.get(x.w2)?.n, d.art.get(x.art)?.n, d.party.get(x.p)?.n, d.project.get(x.pr)?.n, x.tech, (x.n || '').replace(/\s+/g, ' '), x.link, x.src, x.who, x.det, x.at]); assert.deepEqual(plain(E).sort(), plain(D).sort());
  assert.deepEqual([B.table(book, E).n, B.table(book, E).same], [0, D.ops.length], 'ничего не задваивается: ни строки выписок, ни записи без них');
});
test('таблица: плохие строки названы, курсы читаются', () => {
  const R = B.table({ sheets: [sheet('Операции', ['Дата', 'Тип', 'Сумма', 'Кошелёк', 'Статья'], ['2026-01-02', 'Расход', '1 200,50', 'Касса', 'Аренда'], ['', 'Расход', 5, 'Касса'], ['02.01.2026', 'Что-то', 5, 'Касса'], ['02.01.2026', 'Приход', 0, 'Касса'], ['02.01.2026', 'Перевод', 5, 'Касса']), sheet('Курсы', ['Дата', 'Валюта', 'Курс'], ['02.01.2026', 'USD', '87,45'], ['02.01.2026', 'доллар', 5])] }, C.build(REF));
  assert.deepEqual(R.bad.map(b => b[0]), [3, 4, 5, 6, 3]); assert.equal(R.made, 0, '«Касса» и «Аренда» уже есть'); assert.deepEqual(R.items.map(x => [x.k, x.d.a ?? x.d.v]), [['op', 120050], ['rate', 87.45]]);
});
test('номер документа повторился в другой день, одинаковый и пустой ID в Finik — строки на месте', () => {
  const one = (d) => bakai(A1, 100, [[d, '10:00:00', '1', 0, 5, 'Кто', 'Что']]), S = read(one('02.05.2026'), one('03.05.2026')); let r = load(W, S); assert.equal(r.items.filter(i => i.op).length, 2); r = load(load(W, [S[0]]).next, [S[1]]); assert.deepEqual(r.items.map(i => i.st), ['new']);
  const f = (id, a, type = 'Пополнение') => ['04.05.2026 10:00:00', a, type, 'Успешно', 'Клиент', '', 'Плата', '', '', id], K = read(finik(f('t1', 4000), f('t1', 40, 'Комиссия'), f('', 7), f('', 7))); r = load(W, K); assert.equal(r.items.filter(i => i.op).length, 4); assert.ok(load(r.next, K).items.every(i => i.st === 'done'));
});
test('перевод дошёл на следующий день — одна запись, вместе и по одной выписке', () => {
  const a = read(finik(['05.05.2026 18:00:00', 3000, 'Списание', 'Успешно', '', 'Счёт', 'Вывод средств', '', A1, 'f3']))[0], b = read(bakai(A1, 100, [['06.05.2026', '09:00:00', '4', 3000, 0, 'QUICKPAY', 'Quickpay вывод средств']]))[0];
  for (const parts of [[[a, b]], [[a], [b]], [[b], [a]]]) { let rows = W; for (const p of parts) rows = load(rows, p).next; const D = C.build(rows); assert.deepEqual([D.ops.length, D.ops[0].t, D.ops[0].src.length, C.balances(D).get('fk')], [1, 'move', 2, -300000]); }
});
test('покупка не занимает место перевода, приход от клиента не становится переводом молча', () => {
  const half = load(W, read(bakai(A2, 0, [['03.05.2026', '10:10:00', '9', 500, 0, `${FIRM} ${A1}`, 'Перевод между своими счетами']]))).next, two = read(bakai(A1, 100, [['03.05.2026', '10:05:00', '1', 0, 500, 'Кафе', 'Оплата по QR'], ['03.05.2026', '10:10:00', '2', 0, 500, `${FIRM} ${A2}`, 'Перевод между своими счетами']]));
  let D = C.build(load(half, two).next); assert.deepEqual([D.ops.length, D.ops.filter(x => x.t === 'move').length, D.ops.find(x => x.t === 'out').who], [2, 1, 'Кафе']);
  const sale = [...W, ...REF.filter(x => x.i !== 'k'), row('op', 'c', { t: 'in', d: '2026-05-03', m: '2026-05', at: '2026-05-03 11:30:00', a: 50000, w: 'w2', art: 'sale', p: 'p2', src: ['x:1'], who: 'Клиент', det: 'Оплата' })], r = load(sale, read(bakai(A1, 100, [['03.05.2026', '11:00:00', '2', 0, 500, `${FIRM} ${A2}`, 'Перевод между своими счетами']])));
  assert.equal(r.items[0].ask.def, 'other'); D = C.build(r.next); assert.equal(D.op.get('c').art, 'sale'); assert.equal(D.ops.length, 2);
});
test('перевод между валютами: суммы свои у каждой стороны, без второй стороны ничего не выдумываем', () => {
  const U = [row('wallet', 'w1', { n: 'Счёт', cur: 'USD', acc: A1, open: 1000000 }), ...W.slice(1)], usd = bakai(A1, 100, [['03.05.2026', '10:00:00', '1', 0, 1000, `${FIRM} ${A2}`, 'Перевод между своими счетами']]); usd.rows[1].c = [`USD ${A1}`];
  const S = [read(usd)[0], read(bakai(A2, 0, [['03.05.2026', '10:02:00', '9', 87000, 0, `${FIRM} ${A1}`, 'Перевод между своими счетами']]))[0]];
  for (const parts of [[S], [[S[0]], [S[1]]], [[S[1]], [S[0]]]]) { let rows = U; for (const p of parts) rows = load(rows, p).next; const D = C.build(rows), b = C.balances(D); assert.deepEqual([D.ops.length, b.get('w1'), b.get('w2')], [1, 900000, 8700000]); }
  const D = C.build(load(U, [S[0]]).next); assert.deepEqual([D.ops[0].tech, C.balances(D).get('w2')], [1, 0]);
});
test('записано руками и пришло в выписке: в тот же день — то же, рядом — спросить, ответ человека важнее', () => {
  const by = d => [...W, row('op', 'h', { t: 'out', d, m: '2026-05', a: 150000, w: 'w1', n: 'Обед' })], [S] = read(bakai(A1, 100, [['04.05.2026', '12:00:00', '3', 0, 1500, 'Кафе', 'Оплата по QR']])), go = (d, say) => { const D = C.build(by(d)), l = B.plan([S], D, MAP, say); return [l[0].ask?.def, C.build(save(by(d), l)).ops.length]; };
  assert.deepEqual([go('2026-05-04'), go('2026-05-06'), go('2026-05-10'), go('2026-05-04', { [S.rows[0].key]: 'other' }), go('2026-05-06', { [S.rows[0].key]: 'same' })], [['same', 1], ['other', 2], [undefined, 2], ['same', 2], ['other', 1]]);
});
test('чужая фирма с похожим названием — доход, а не техническая сумма', () => {
  const l = load(W, read(bakai(A1, 100, [['03.05.2026', '10:00:00', '1', 500, 0, `${FIRM} Плюс`, 'Перевод по договору'], ['04.05.2026', '10:00:00', '2', 500, 0, `${FIRM} 1234567812345678`, 'Перевод средств']]))).items; assert.deepEqual(l.map(i => i.op.tech), [undefined, 1]);
});
test('таблица: чужая валюта и непонятный месяц не проходят молча, валюты кошельков возвращаются', () => {
  const H = ['Дата', 'Тип', 'Сумма', 'Валюта', 'Кошелёк', 'Кошелёк на', 'Пришло', 'Месяц начисления'], go = (...r) => B.table({ sheets: [sheet('x', H, ...r)] }, C.build(REF));
  const R = go(['02.01.2026', 'Расход', 5, 'USD', 'Касса', '', '', ''], ['02.01.2026', 'Расход', 5, '', 'Касса', '', '', 'Май 2026'], ['02.01.2026', 'Расход', 5, '', 'Касса', '', '', 'когда-то'], ['02.01.2026', 'Перевод', 5, 'USD', 'Доллары', 'Касса', '', '']); assert.deepEqual(R.bad.map(b => b[0]), [2, 4, 5]); assert.equal(R.items[0].d.m, '2026-05');
  const D = C.build([...REF, op('4', { t: 'move', d: '2026-02-10', a: 770000, a2: 8800, w: 'k', w2: 'u' })]), E = B.table({ sheets: [{ name: 'c', rows: csvRows(C.toCsv(D)) }] }, C.empty()); assert.deepEqual(E.items.filter(x => x.k === 'wallet').map(x => [x.d.n, x.d.cur]), [['Касса', 'KGS'], ['Доллары', 'USD']]);
});

/* ── Хранилище: сервер и устройство — заглушки ── */
function shop(rpc) {
  const cloud = { configured: true, user: { playerId: 'я' }, rpc }, q = (fn) => { const r = {}; queueMicrotask(() => { r.result = fn(); r.onsuccess?.(); }); return r; }, disk = new Map();
  const db = { transaction: () => ({ objectStore: () => ({ get: k => q(() => disk.get(k)), put: (v, k) => q(() => { disk.set(k, v); }), delete: k => q(() => { disk.delete(k); }), clear: () => q(() => { disk.clear(); }), getAllKeys: () => q(() => [...disk.keys()]) }) }) };
  const S = new Function('FinCore', 'CoCore', 'KuCloud', 'indexedDB', 'window', 'localStorage', 'Event', js('company/js/store.js') + '; return Store;')(F, C, cloud, { open: () => q(() => db) }, { dispatchEvent() {} }, { getItem: () => '', setItem() {} }, class {}); return { S, cloud, disk };
}
const later = (ms, v) => new Promise(ok => setTimeout(ok, ms, v)), lost = Object.assign(new Error('нет'), { code: 'NO_COMPANY' }), answer = (id, role = 'owner') => ({ rev: 1, more: false, name: id, role, rows: [{ k: 'wallet', i: id, r: 1, d: { n: id, cur: 'KGS' } }] });
test('доступ к одной из компаний забрали: открывается другая, ничего не зависает', { timeout: 5000 }, async () => {
  let list = [{ id: 'a', name: 'a', role: 'owner' }, { id: 'b', name: 'b', role: 'view' }]; const { S, disk } = shop(async (fn, p) => { if (fn === 'company_list') return list; if (!list.some(c => c.id === p.p_company)) throw lost; return answer(p.p_company); });
  await S.start(); assert.equal(S.id, 'a'); list = list.slice(1); await S.pull(); assert.deepEqual([S.id, S.state, S.D.wallet.size], ['b', 'ok', 1]); await S.pull(); assert.deepEqual([...disk.keys()].sort(), ['b', 'list']);
});
test('другую компанию открыли, пока обновлялась первая: данные второй загружаются сразу', { timeout: 5000 }, async () => {
  const { S } = shop(async (fn, p) => fn === 'company_list' ? [{ id: 'a', name: 'a', role: 'owner' }, { id: 'b', name: 'b', role: 'view' }] : later(30, answer(p.p_company))); await S.start(); const slow = S.pull(); await S.open('b'); await slow; assert.deepEqual([S.id, S.state, [...S.D.wallet.keys()]], ['b', 'ok', ['b']]);
});
test('вышли из аккаунта посреди загрузки: данных нет ни на экране, ни на устройстве', { timeout: 5000 }, async () => {
  const { S, cloud, disk } = shop((fn, p) => later(30, fn === 'company_list' ? [{ id: 'a', name: 'a', role: 'owner' }] : answer(p.p_company))); for (const ms of [5, 40]) { cloud.user = { playerId: 'я' }; const go = S.start(); await later(ms); cloud.user = null; await S.start(); await go; await later(80); assert.deepEqual([S.state, S.id, S.D.wallet.size, disk.size], ['guest', '', 0, 0]); }
});
test('приложение закрыли в «Доступе»: пустой компании на экране нет', async () => {
  let shut = false; const { S, disk } = shop(async (fn, p) => { if (shut) throw Object.assign(new Error('Закрыто'), { code: 'NO_ACCESS' }); return fn === 'company_list' ? [{ id: 'a', name: 'a', role: 'owner' }] : answer(p.p_company); }); await S.start(); shut = true; await S.pull(); await later(5); assert.deepEqual([S.state, S.id, S.error, disk.size], ['error', '', 'Закрыто', 0]);
});
test('срезы: каждая запись в одном узле, узел — это готовый отбор, суммы сходятся', () => {
  const op = (i, d) => row('op', i, { d: '2026-05-02', m: d.d?.slice(0, 7) || '2026-05', w: 'w1', a: 100, ...d }), D = C.build([...W, row('group', 'g1', { n: 'Обычные' }), row('group', 'g2', { n: 'Налоги' }), row('art', 'a1', { n: 'Аренда', t: 'out', g: 'g1' }), row('art', 'a2', { n: 'Связь', t: 'out', g: 'g1' }), row('art', 'a3', { n: 'Без группы', t: 'out' }), row('art', 'a4', { n: 'Оплата', t: 'in', g: 'g2' }),
    row('ptype', 't1', { n: 'Клиенты' }), row('party', 'p1', { n: 'Клиент', ty: 't1' }), row('party', 'p2', { n: 'Сосед' }), row('project', 'r1', { n: 'Сайт' }),
    op('1', { t: 'out', art: 'a1', p: 'p2', a: 500 }), op('2', { t: 'out', art: 'a2', d: '2026-06-01', a: 300 }), op('3', { t: 'out', art: 'a3', pr: 'r1' }), op('4', { t: 'out' }), op('5', { t: 'in', art: 'a4', p: 'p1', a: 2000, d: '2025-12-31' }), op('6', { t: 'move', w2: 'w2', a: 700 }), op('7', { t: 'in', tech: 1, a: 50, w: 'w2' }), op('8', { t: 'out', art: 'нет', p: 'нет' })]);
  const leaves = l => l.flatMap(x => x.sub ? leaves(x.sub) : [x]), ids = l => l.map(x => x.id).sort().join();
  for (const t of ['', 'out', 'in', 'move', 'tech']) for (const by of Object.keys(C.SLICES)) {
    const list = C.filter(D, { t }), N = C.slice(D, list, by); if (by !== 'w') assert.equal(ids(leaves(N).flatMap(x => x.rows)), ids(list), `${by} ${t}: ничего не потеряно и не задвоено`);
    const walk = l => l.forEach(x => { assert.equal(ids(C.filter(D, { t, ...x.f })), ids(x.rows), `${by} ${t}: ${x.n}`); if (x.sub) { assert.equal(x.sub.reduce((s, q) => s + C.sum(D, q.rows, t), 0), C.sum(D, x.rows, t)); walk(x.sub); } }); walk(N);
    assert.equal(new Set(N.map(x => x.id)).size, N.length); for (const x of leaves(N)) assert.ok(Object.keys(x.f).every(k => k === 't' || C.SLICE_F[by].includes(k)), 'срез знает свои поля');
  }
  const art = C.slice(D, D.ops, 'art'); assert.deepEqual(art.map(x => x.n), ['Налоги', 'Обычные', 'Без вида', 'Без статьи', 'Переводы', 'Технические']); assert.deepEqual(art[1].sub.map(x => [x.n, C.sum(D, x.rows, 'out')]), [['Аренда', 500], ['Связь', 300]]);
  assert.deepEqual(C.slice(D, D.ops, 'm').map(x => [x.n, x.sub.map(q => q.n)]), [['2026', ['Июнь', 'Май']], ['2025', ['Декабрь']]]);
  assert.equal(C.sum(D, D.ops, ''), 2000 - 500 - 300 - 300); assert.deepEqual(['w1', 'w2'].map(w => C.sum(D, C.filter(D, { w }), '', w)), [2000 - 1100 - 700, 700 + 50], 'у кошелька — насколько изменился остаток');
});
test('начальные справочники: ссылки целы, вложения не в прибыли', () => {
  const l = C.seed(), id = new Set(l.map(x => x.i)); assert.equal(id.size, l.length); assert.ok(l.filter(x => x.k === 'art').every(x => id.has(x.d.g))); assert.ok(l.filter(x => x.d.inv).every(x => x.d.np)); assert.equal(new Set(l.filter(x => x.k === 'art').map(x => x.d.t + x.d.n)).size, l.filter(x => x.k === 'art').length);
});
/** Разбор CSV для проверки. */
function csvRows(s) { const rows = [], q = s.replace(/^\ufeff/, ''); let r = [], c = '', on = false; for (let i = 0; i < q.length; i++) { const x = q[i]; if (on) { if (x === '"') { if (q[i + 1] === '"') { c += '"'; i++; } else on = false; } else c += x; } else if (x === '"') on = true; else if (x === ';') { r.push(c); c = ''; } else if (x === '\n') { r.push(c); rows.push(r); r = []; c = ''; } else if (x !== '\r') c += x; } r.push(c); rows.push(r); return rows.map((c, i) => ({ r: i + 1, c })); }
/* ── Справочники таблицей ── */
const { R } = new Function(['finance/js/engine.js', 'finance/js/plan-core.js', 'company/js/core.js', 'company/js/refs-core.js'].map(js).join('\n') + '; return { R: RefCore };')();
const refD = () => C.build([row('wallet', 'w', { n: 'Счёт', cur: 'KGS', acc: '11' }), row('wallet', 'u', { n: 'Доллары', cur: 'USD' }), row('group', 'gs', { n: 'Продажи' }), row('group', 'ga', { n: 'Офис' }), row('group', 'gb', { n: 'Крупные покупки' }), row('group', 'ge', { n: 'Пустой вид' }), row('group', 'gh', { n: 'Старый', off: 1 }),
  row('art', 's', { n: 'Оплата', t: 'in', g: 'gs' }), row('art', 'r', { n: 'Аренда', t: 'out', g: 'ga', pl: 'cogs' }), row('art', 'c', { n: 'Чай', t: 'out', g: 'ga', off: 1 }), row('art', 'b', { n: 'Станки', t: 'out', g: 'gb', np: 1, life: 60 }), row('art', 'i', { n: 'Взнос', t: 'in', np: 1, inv: 1 }),
  row('ptype', 't', { n: 'Клиенты' }), row('party', 'p', { n: 'Ромашка', ty: 't', det: 'Ёлка у входа' }), row('party', 'q', { n: 'Сосед' }), row('project', 'k', { n: 'Сайт', p: 'p' }),
  row('op', '1', { t: 'out', d: '2026-05-02', m: '2026-05', w: 'w', a: 500, art: 'r', p: 'q' }), row('op', '2', { t: 'move', d: '2026-05-02', m: '2026-05', w: 'w', w2: 'u', a: 100, a2: 1 })]);
test('справочники: правка тянет за собой нужное', () => {
  const D = refD(), art = i => D.art.get(i), pick = (o, ...k) => k.map(f => o[f] || 0);
  assert.deepEqual(pick(R.patch(D, 'art', art('r'), { inv: 1 }), 'np', 'inv', 'pl'), [1, 1, 0], 'вложения — всегда не в прибыли, строка ОПУ не нужна'); assert.deepEqual(pick(R.patch(D, 'art', art('i'), { np: 0 }), 'np', 'inv'), [0, 0]);
  assert.equal(R.patch(D, 'art', art('r'), { t: 'in' }).pl, '', 'строки расходов у прихода нет'); assert.equal(R.patch(D, 'art', art('r'), { off: 1 }).pl, 'cogs');
  assert.equal(R.patch(D, 'art', art('b'), { off: 1 }).life, 60); for (const p of [{ cf: 'fin' }, { np: 0 }, { inv: 1 }]) assert.equal(R.patch(D, 'art', art('b'), p).life, 0, 'срок — только у крупных покупок');
  assert.deepEqual(['s', 'r', 'b', 'i'].map(i => R.buy(D, art(i))), [false, false, true, false]);
});
test('справочники: чего нельзя', () => {
  const D = refD(), no = (k, i, p, u) => R.bad(D, k, { ...D[k].get(i), ...p }, i, u);
  assert.equal(no('art', 'r', {}, 1), ''); assert.match(no('art', 'r', { n: '  ' }), /Впишите/); assert.match(no('art', 'r', { n: 'чай' }), /уже есть/); assert.equal(no('art', 's', { n: 'чай' }), '', 'приход и расход могут называться одинаково');
  assert.match(no('art', 'r', { t: 'in' }, 1), /операции/); assert.equal(no('art', 'c', { t: 'in' }, 0), ''); assert.match(no('wallet', 'u', { acc: '11' }), /счёт/); assert.match(no('wallet', 'u', { cur: 'EUR' }, 1), /валюта/); assert.match(R.bad(D, 'party', { n: 'СОСЕД' }), /уже есть/);
});
test('справочники: группы, отбор, порядок, счётчики', () => {
  const D = refD(), show = (k, o) => R.table(D, k, o).map(g => [g.n, g.rows.map(x => x.n).join()]);
  assert.deepEqual(show('art', { by: 'g' }), [['Крупные покупки', 'Станки'], ['Офис', 'Аренда,Чай'], ['Продажи', 'Оплата'], ['Пустой вид', ''], ['Без вида', 'Взнос']].sort((a, b) => (a[0] === 'Без вида') - (b[0] === 'Без вида') || a[0].localeCompare(b[0], 'ru')), 'пустой вид виден, скрытый без статей — нет, скрытая статья — в конце');
  assert.deepEqual(show('art', { by: 't' }), [['Приход', 'Взнос,Оплата'], ['Расход', 'Аренда,Станки,Чай']]); assert.deepEqual(show('art', { by: 'pl' }), [['Выручка', 'Оплата'], ['Себестоимость', 'Аренда'], ['Операционные расходы', 'Чай'], ['Не в прибыли', 'Взнос,Станки']]);
  assert.deepEqual(show('art', { by: 'cf' }).map(g => g[1]), ['Аренда,Оплата,Чай', 'Станки', 'Взнос']); assert.deepEqual(show('wallet', { by: 'cur' }), [['KGS', 'Счёт'], ['USD', 'Доллары']]);
  for (const k in R.BY) for (const by in R.BY[k]) assert.equal(R.table(D, k, { by }).reduce((s, g) => s + g.rows.length, 0), D[k].size, `${k} ${by}: каждая строка в одной группе`);
  assert.deepEqual(show('art', { by: 'g', f: ['none'] }), [['Без вида', 'Взнос']]); assert.deepEqual(show('art', { by: 'g', f: ['off'] }), [['Офис', 'Чай']]); assert.deepEqual(show('art', { by: 'g', f: ['idle', 'off'], q: 'офис' }), [['Офис', 'Чай']]); assert.deepEqual(show('party', { by: '', q: 'елка' }), [['', 'Ромашка']]); assert.deepEqual(show('group', { f: ['idle'] }), [['', 'Пустой вид,Старый']]);
  assert.deepEqual([...R.used(D, 'wallet')], [['w', 2], ['u', 1]]); assert.equal(R.used(D, 'group').get('ga'), 2); assert.equal(R.used(D, 'party').get('q'), 1);
  assert.deepEqual(R.table(D, 'art', { by: 't', sort: { k: 'n', d: -1 }, val: (x, k) => x[k] })[1].rows.map(x => x.n), ['Чай', 'Станки', 'Аренда']);
  const set = (by, id) => R.table(D, 'art', { by }).find(g => g.id === id).set; assert.deepEqual([set('g', 'gs'), set('g', 'ga'), set('pl', 'cogs'), set('cf', 'inv')], [{ g: 'gs', t: 'in' }, { g: 'ga', t: 'out' }, { t: 'out', pl: 'cogs' }, { t: 'out', cf: 'inv' }], 'новая строка сразу попадает в свою группу');
});

/* ── Имущество со своими настройками ── */
const buy = (i, m, a, more) => row('op', i, { t: 'out', d: m + '-10', m, a, w: 'w', art: 'eq', ...more }), own = (rows, ...more) => C.build([row('wallet', 'w', { n: 'С', cur: 'KGS' }), ...NAMES, art('eq', 'Станок', 'out', 'g6', { np: 1 }), art('sell', 'Продажа', 'in', 'g1'), ...rows, ...more]);
test('имущество: настройки компании — срок, порог, месяц начала; срок статьи и вещи важнее', () => {
  const ops = [buy('a', '2026-01', 1200000), buy('b', '2026-01', 500000)], ids = (...more) => C.assets(own(ops, ...more), '2026-03').map(a => [a.id, a.life, a.from].join());
  assert.deepEqual(ids(), ['a,36,2026-02']); assert.deepEqual(ids(row('set', 'assets', { life: 12, min: 500000, same: 1 })), ['a,12,2026-01', 'b,12,2026-01']); assert.deepEqual(ids(row('set', 'assets', { life: 12 }), row('asset', 'z', { n: 'Б', ops: ['b'], life: 24, m: '2026-03' })), ['z,24,2026-03', 'a,12,2026-02']);
  const D = own(ops, row('set', 'assets', { min: 2000000 })), P = C.profit(D, '2026-03-01'); assert.deepEqual([P.V.opex[''], P.V.am['']], [1700000, undefined], 'порог выше — всё сразу расход'); assert.equal(C.lifeOf(own([], row('set', 'assets', { life: 48 })), { life: 6 }), 6);
});
test('имущество: несколько оплат — одна вещь, стоимость в конце срока остаётся', () => {
  const D = own([buy('a', '2026-01', 300000), buy('b', '2026-02', 900000), buy('c', '2026-02', 9000000)], row('asset', 'z', { n: 'Станок', ops: ['a', 'b', 'нет'], life: 10, res: 200000 })), l = C.assets(D, '2026-04'), z = l.find(a => a.id === 'z');
  assert.deepEqual([l.length, z.v, z.per, z.from, z.to, z.done, z.left], [2, 1200000, 100000, '2026-03', '2026-12', 200000, 1000000]); const end = C.assets(D, '2030-01').find(a => a.id === 'z'); assert.deepEqual([end.done, end.left, end.items.length], [1000000, 200000, 10]);
  const P = C.profit(D, '2026-04-01'); assert.equal(P.rest.out, 10200000, 'оплаты вещи не считаются расходом дважды'); assert.equal(P.V.opex[''], undefined); assert.ok(P.items.some(i => i.x === 'asset:z')); assert.equal(C.assetKey(l.find(a => a.id === 'c')), 'c');
  const two = C.assets(own([buy('a', '2026-01', 1500000)], row('asset', 'y', { n: 'Y', ops: ['a'] }), row('asset', 'z', { n: 'Z', ops: ['a'] })), '2026-04'); assert.deepEqual(two.map(a => a.id), ['y'], 'покупка только в одной вещи'); assert.deepEqual(C.assets(own([], row('asset', 'z', { n: 'Z', ops: ['x'] })), '2026-04'), [], 'покупку удалили');
});
test('имущество: вручную — списанное до начала учёта в прибыль не попадает', () => {
  const D = own([row('op', 'i', { t: 'in', d: '2026-03-05', m: '2026-03', a: 5000000, w: 'w', art: 'sell' })], row('asset', 'z', { n: 'Стол', v: 1200000, d: '2025-12-20', life: 12 })), [a] = C.assets(D, '2026-04'); assert.deepEqual([a.done, a.left, a.ops.length], [400000, 800000, 0]);
  const P = C.profit(D, '2026-04-10'); assert.deepEqual([P.months, P.V.am['']], [['2026-03', '2026-04'], 200000]); assert.equal(C.crossData(D, 'd', '2026-04-10').items.length, 1, 'денег не прибавилось и не убавилось');
});
test('имущество: продажа — отдельная строка, приход не задваивается', () => {
  const inc = row('op', 'i', { t: 'in', d: '2026-04-15', m: '2026-04', a: 1500000, w: 'w', art: 'sell' }), base = [buy('a', '2026-01', 3600000), inc], at = (d, now = '2026-06-01') => { const D = own(base, row('asset', 'z', { n: 'Станок', ops: ['a'], ...d })); return [D, C.profit(D, now), C.assets(D, now.slice(0, 7))[0]]; };
  const [D, P, a] = at({ sop: 'i' }); assert.deepEqual([a.gone, a.done, a.left, a.sale.got, a.sale.rest], ['2026-04', 3600000, 0, 1500000, 3400000]); assert.deepEqual([P.V.sale['2026-04'], P.V.am[''], P.V.rev[''], P.V.net['']], [-1900000, 200000, undefined, 1500000 - 3600000]); assert.equal(P.V.net[''], -200000 - 1900000);
  assert.deepEqual(C.crossData(D, 'd', '2026-06-01').items.map(x => x.s), ['inv', 'inv'], 'в ОДДС продажа — инвестиционная'); const [, Q] = at({ wo: '2026-04', got: 5000000 }); assert.equal(Q.V.sale[''], 1600000); assert.equal(Q.V.rev[''], 1500000, 'сумма вписана вручную — приход остаётся как был');
  const [, R] = at({ wo: '2026-04' }); assert.deepEqual([R.V.sale, R.V.am['']], [undefined, 3600000], 'списали без продажи'); assert.equal(at({ sop: 'i' }, '2026-03-01')[1].V.sale, undefined, 'продажа ещё впереди'); assert.equal(new Set(P.lines.map(l => l.key)).size, P.lines.length);
});
