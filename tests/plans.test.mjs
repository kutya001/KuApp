/* Сводная таблица и платёжный календарь без браузера и базы: общий расчёт и обе стороны — «Мой учёт» и «Учёт компаний». Все данные выдуманные. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const js = n => fs.readFileSync(new URL('../apps/' + n, import.meta.url), 'utf8');
const { F, X, P, C, I } = new Function(['finance/js/engine.js', 'finance/js/changes.js', 'finance/js/plan-core.js', 'finance/js/import.js', 'company/js/core.js'].map(js).join('\n') + '; return { F: FinCore, X: FinChanges, P: PlanCore, C: CoCore, I: FinImport };')();
const row = (k, i, d) => ({ k, i, r: 1, d }), copy = o => JSON.parse(JSON.stringify(o));
const fin = (tx, plans = []) => { const D = F.emptyData(); D.ref.wallets = [{ id: 'k', n: 'Карта', open: 1000 }]; D.ref.kinds = [{ id: 'home', n: 'Дом' }]; D.ref.items = [{ id: 'net', n: 'Интернет', k: 'home' }]; D.ref.srcs = [{ id: 'pay', n: 'Зарплата', t: 'a' }]; D.ref.parties = [{ id: 'job', n: 'Работа' }, { id: 'isp', n: 'Провайдер' }]; D.tx = F.sortTx(tx); D.plans = plans; return D; };

test('дни платежей: месяц, квартал, год, один раз, короткий месяц', () => {
  const at = (r, to = '2027-12-31') => P.agenda([{ id: 'r', a: 1, ...r }], { now: '2026-01-10', to, paid: () => null }).map(e => e.d + (e.late ? '!' : ''));
  assert.deepEqual(at({ ev: 1, m: '2026-01', day: 31 }, '2026-04-30'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']); assert.deepEqual(at({ ev: 3, m: '2025-12', day: 5 }, '2026-06-30'), ['2025-12-05!', '2026-03-05', '2026-06-05']);
  assert.deepEqual(at({ ev: 12, m: '2025-02', day: 29 }), ['2026-02-28', '2027-02-28']); assert.deepEqual(at({ m: '2026-01', day: 15 }), ['2026-01-15']);
  assert.deepEqual(at({ m: '2024-03', day: 1 }), ['2024-03-01!'], 'разовый долг не пропадает со временем'); assert.deepEqual(at({ ev: 1, m: '2024-01', day: 1 }, '2026-01-31').length, 7, 'постоянный — за полгода'); assert.deepEqual(at({ m: '2026-02', day: 1, off: 1 }), []);
});

test('что останется: просроченный платёж считается, опоздавшее поступление — нет, видно, когда не хватит', () => {
  const l = [{ id: 'a', a: 300, m: '2026-01', day: 5 }, { id: 'b', t: 'in', a: 900, m: '2026-01', day: 6 }, { id: 'c', a: 800, m: '2026-01', day: 20 }, { id: 'd', t: 'in', a: 500, m: '2026-01', day: 25 }], E = P.agenda(l, { now: '2026-01-10', to: '2026-01-31', paid: () => null });
  assert.deepEqual(P.forecast(E, 1000, '2026-01-10'), { pay: 1100, get: 500, left: 400, low: { d: '2026-01-20', a: 100 }, wait: 900 });
  assert.deepEqual(P.forecast(E, 100, '2026-01-10').low, { d: '2026-01-10', a: 200 }, 'просроченное нужно уже сегодня'); assert.equal(P.forecast(E.map(e => ({ ...e, paid: {} })), 7, '2026-01-10').left, 7);
});

test('«Мой учёт»: чем оплачен платёж', () => {
  const e = (id, d, a, o) => ({ id, t: 'e', d, a, w: 'k', k: 'home', i: 'net', p: '', ...o }), tx = [e('1', '2026-01-03', 500), e('2', '2026-02-03', 700), e('3', '2026-02-04', 900, { p: 'isp' }), e('4', '2026-03-01', 500, { t: 'i' })], r = { id: 'r', a: 500, ev: 1, m: '2026-01', day: 5, i: 'net' }, who = (r, ym, all = [r]) => { const x = P.matcher(tx, all)(r, ym); return x?.id || x; };
  assert.deepEqual([who(r, '2026-01'), who(r, '2026-02'), who(r, '2026-03')], ['1', null, null], 'без контрагента нужна та же сумма, приход не подходит'); assert.equal(who({ ...r, p: 'isp' }, '2026-02'), '3', 'с контрагентом сумма может отличаться');
  assert.equal(who({ ...r, 'x2026-01': '-' }, '2026-01'), true); assert.equal(who({ ...r, 'x2026-03': '2' }, '2026-03'), '2'); assert.equal(who({ ...r, 'x2026-03': 'нет такой' }, '2026-01'), '1'); assert.equal(who({ ...r, 'x2025-12': '1' }, '2026-01'), null, 'операция за декабрь январь не закрывает');
  assert.equal(who({ ...r, ev: 0, m: '2026-02' }, '2026-02'), null); assert.equal(who({ ...r, ev: 0, a: 700 }, '2026-01'), '2', 'разовый — та же сумма, можно позже'); assert.equal(who({ id: 'z', a: 500, ev: 1, m: '2026-01', day: 1 }, '2026-01'), null, 'ни статьи, ни контрагента — только вручную');
});

test('две одинаковые рассрочки: одна оплата закрывает одну; возврат платёж не закрывает; операции с будущей датой в прогнозе', () => {
  const e = (id, d, a) => ({ id, t: 'e', d, a, w: 'k', p: 'isp' }), one = { a: 500, m: '2026-12', p: 'isp' }, A = { ...one, id: 'a', day: 25 }, B = { ...one, id: 'b', day: 10 };
  let f = P.matcher([e('1', '2026-12-09', 500)], [A, B]); assert.equal(f(B, '2026-12')?.id, '1'); assert.equal(f(A, '2026-12'), null, 'вторая ещё не оплачена'); f = P.matcher([e('1', '2026-12-09', 500), e('2', '2026-12-20', 500)], [A, B]); assert.equal(f(A, '2026-12')?.id, '2');
  assert.equal(P.matcher([e('1', '2026-12-09', -50)], [{ ...A, ev: 1 }])({ ...A, ev: 1 }, '2026-12'), null);
  const D = C.build([row('wallet', 'w', { n: 'С', cur: 'KGS' }), row('party', 'p', { n: 'К' }), ...['a', 'b'].map((i, n) => row('repeat', i, { n: i, a: 5, day: 10 + n, m: '2026-12', w: 'w', p: 'p' })), row('repeat', 'c', { n: 'c', a: 9, day: 1, m: '2027-03', w: 'w' }), row('op', 'x', { t: 'out', d: '2026-12-09', m: '2026-12', a: 5, w: 'w', p: 'p' }), row('op', 'y', { t: 'out', d: '2026-10-09', m: '2026-10', a: 9, w: 'w', rep: 'c', per: '2026-10' })]);
  assert.deepEqual(C.dues(D, '2026-12-12').map(e => e.r.id), ['b', 'c'], 'постоянный сделали разовым: старая оплата новый срок не закрывает');
  assert.deepEqual(P.forecast(P.agenda([{ id: 'r', a: 700, m: '2026-12', day: 31 }], { now: '2026-12-30', to: '2026-12-31', paid: () => null }), 1000, '2026-12-30', undefined, [{ d: '2026-12-31', in: 0, out: 400 }]), { pay: 1100, get: 0, left: -100, low: { d: '2026-12-31', a: 100 }, wait: 0 });
});

test('ошибка в дате не ломает таблицу: столбцы только там, где есть записи', () => {
  const q = F.crossData(fin([{ id: '1', t: 'e', d: '1970-02-01', a: 5, w: 'k' }, { id: '2', t: 'e', d: '2026-11-01', a: 7, w: 'k' }]), 'd', '2026-12-30'), R = P.pivot(q.items, ['k'], q.rows, id); assert.deepEqual(q.months, ['1970-02', '2026-11', '2026-12']); assert.equal(R.at(-1).v[''], 988);
});

const id = (k, t, i) => i || 'Без ' + k, at = (l, n) => l.find(x => x.n === n && !x.lv)?.v, view = l => l.map(x => [x.c, x.lv, ...x.path.slice(-2), x.many ? '±' : ''].join('|'));
test('сводная таблица: годы, кварталы, месяцы, итоги, до трёх уровней в любом порядке, Excel', () => {
  const it = [['out', 'g1', 'a', 'p1', '2025-12', 100], ['out', 'g1', 'b', 'p1', '2026-01', 500], ['out', '', '', '', '2026-01', 9000], ['in', 'g2', 'c', 'p2', '2026-02', 700], ['out', 'g1', 'b', 'p2', '2026-04', 60]].map(([t, g, i, p, m, a], x) => ({ t, g, i, p, m, a, x }));
  const rows = [{ m: '2025-12', was: 50, now: -50 }, { m: '2026-01', was: -50, now: -9550 }, { m: '2026-02', was: -9550, now: -8850 }, { m: '2026-03', was: -8850, now: -8850, tech: 400 }, { m: '2026-04', was: -8850, now: -8910 }], months = rows.map(r => r.m), L = P.pivot(it, ['g', 'i'], rows, id);
  assert.deepEqual(at(L, 'Расходы'), { '2025-12': 100, '2025-Q4': 100, 2025: 100, '': 9660, '2026-01': 9500, '2026-Q1': 9500, 2026: 9560, '2026-04': 60, '2026-Q2': 60 }); assert.deepEqual([at(L, 'Разница')[''], at(L, 'Было на начало')['2026-Q2'], at(L, 'Стало на конец')['2026-Q1'], at(L, 'Стало на конец')['']], [-8960, -8850, -8850, -8910]);
  assert.deepEqual(view(L), ['s|0|Доходы|±', 'g|1|Доходы|g2|±', 'a|2|g2|c|', 's|0|Расходы|±', 'g|1|Расходы|g1|±', 'a|2|g1|b|', 'a|2|g1|a|', 'g|1|Расходы|Без g|±', 'a|2|Без g|Без i|', 'r|0|Разница|', 'm|0|Было на начало|', 'm|0|Технические суммы|', 's|0|Стало на конец|'], 'единственная статья стоит внутри своей группы');
  const T3 = P.pivot(it, ['p', 'g', 'i'], null, id).filter(l => l.t === 'out'); assert.deepEqual(view(T3), ['s|0|Расходы|±', 'g|1|Расходы|p1|±', 'a|2|p1|g1|±', 'a|3|g1|b|', 'a|3|g1|a|', 'g|1|Расходы|p2|±', 'a|2|p2|g1|±', 'a|3|g1|b|', 'g|1|Расходы|Без p|±', 'a|2|Без p|Без g|±', 'a|3|Без g|Без i|']); assert.deepEqual(T3[3].up, ['out', 'out/p1', 'out/p1/g1']); assert.deepEqual(P.pivot(it, ['w'], null, id).map(l => l.lv), [0, 1, 0, 1, 0]);
  for (const dims of [['g'], ['p', 'g'], ['i', 'p', 'g']]) { const l = P.pivot(it, dims, null, id); for (const k of ['', '2026', '2026-Q1', '2026-01']) for (let lv = 1; lv <= dims.length; lv++) { const q = l.filter(x => x.t === 'out' && (x.lv === lv || x.lv < lv && x.lv && !x.many)); assert.equal(q.reduce((s, x) => s + (x.v[k] || 0), 0), at(l, 'Расходы')[k] || 0, `${dims} ${k} уровень ${lv}`); } }
  const T = P.csv(months, [...L, { path: ['Расходы', '=1+1', 'x;y'], v: {} }, { c: 'p', path: ['Доля'], v: { '': -.125 } }], ['Раздел', 'Вид', 'Статья']).split('\r\n').map(r => r.split(';'));
  assert.deepEqual(T[0], ['\ufeffРаздел', 'Вид', 'Статья', '12.2025', 'IV кв 2025', '2025, итог', '01.2026', '02.2026', '03.2026', 'I кв 2026', '04.2026', 'II кв 2026', '2026, итог', 'Всего']); assert.deepEqual(T[5], ['Расходы', 'g1', 'Всего', '1,00', '1,00', '1,00', '5,00', '0,00', '0,00', '5,00', '0,60', '0,60', '5,60', '6,60']); assert.deepEqual(T.at(-2).slice(0, 4), ['Расходы', "'=1+1", '"x', 'y"']); assert.equal(T.at(-1).at(-1), '-12,5%');
});

test('отбор, порядок и доли: стороны, месяцы, статьи; остатки — только при отборе по времени', () => {
  const it = [['out', 'a', 'p1', '2026-01', 300], ['out', 'b', 'p1', '2026-02', 100], ['in', 'a', 'p2', '2026-02', 900], ['out', '', '', '2026-03', 50]].map(([t, i, p, m, a], x) => ({ t, i, p, m, a, x })), rows = ['2026-01', '2026-02', '2026-03'].map((m, i) => ({ m, was: i, now: i + 1 })), q = { items: it, months: rows.map(r => r.m), rows }, f = o => { const z = P.sift(q, o, ['i']); return [z.items.map(x => x.x).join(''), z.months.length, z.rows && z.rows.length]; };
  assert.deepEqual([f({}), f({ from: '2026-02' }), f({ to: '2026-01' }), f({ t: 'out' }), f({ f: { i: ['out/a'] } }), f({ f: { i: ['in/a', 'out/'], p: [] } }), f({ f: { p: ['p1'], i: ['out/b'] } }), f({ from: '2027-01' })], [['0123', 3, 3], ['123', 2, 2], ['0', 1, 1], ['013', 3, null], ['0', 3, null], ['23', 3, null], ['1', 3, null], ['', 1, null]]);
  assert.deepEqual(['', 'year', 'prev', '3', '12', '2026-02:', '2026-01:2026-04'].map(p => { const r = P.range(p, '2026-12-31'); return [r.from, r.to].join('..'); }), ['..', '2026-01..2026-12', '2025-01..2025-12', '2026-10..2026-12', '2026-01..2026-12', '2026-02..', '2026-01..2026-04']);
  const by = m => P.pivot(it, ['i'], null, (k, t, i) => ({ a: 'Яблоки', b: 'Абрикосы' })[i] || '—', { sort: P.order(m, '2026-02', (k, t, i) => ({ a: 'Яблоки', b: 'Абрикосы' })[i] || '—'), only: 'out' }).map(l => l.n); assert.deepEqual([by('sum'), by('last'), by('name')], [['Расходы', 'Яблоки', 'Абрикосы', '—'], ['Расходы', 'Абрикосы', 'Яблоки', '—'], ['Расходы', 'Абрикосы', 'Яблоки', '—']], 'без разницы: одна сторона');
  const S = P.shares(P.pivot(it, ['p', 'i'], null, id)); assert.deepEqual([S.find(l => l.n === 'p1').pc[''], S.find(l => l.key === 'out/p1/b').pc['2026-02'], S[0].pc], [400 / 450, 1, undefined]); assert.match(P.csv(q.months, S, ['a', 'b', 'c']), /Расходы;p1;Всего;100,0%/);
  const c = P.shares(P.cashflow(it.map(x => ({ ...x, s: 'op' })), ['p'], null, id), 1); assert.deepEqual([c.find(l => l.key === 'op/out').pc, c.find(l => l.key === 'op/out/p1').pc[''], c.some(l => l.c === 'm')], [undefined, 400 / 450, false], 'без остатков');
});

test('примерная сумма: закрывает любая, разовый не цепляет прошлые покупки', () => {
  const e = (id, d, a, o) => ({ id, t: 'e', d, a, w: 'k', i: '', p: '', ...o }), tx = [e('1', '2026-12-02', 900, { p: 'isp' }), e('2', '2026-12-14', 1300, { p: 'isp' }), e('3', '2026-12-15', 77, { i: 'net' })], r = { id: 'r', ap: 1, a: 1000, m: '2026-12', day: 20 }, who = o => P.matcher(tx, [{ ...r, ...o }])({ ...r, ...o }, '2026-12')?.id || null;
  assert.deepEqual([who({ p: 'isp', on: '2026-12-10' }), who({ i: 'net', on: '2026-12-10' }), who({ i: 'net', on: '2026-12-10', ap: 0 }), who({ i: 'net', ev: 1 }), who({ i: 'net', ev: 1, ap: 0 }), who({ p: 'isp', ev: 1 }), who({})], ['2', '3', null, '3', null, '1', null]);
  const D = o => C.build([row('wallet', 'w', { n: 'С', cur: 'KGS' }), row('art', 'net', { n: 'Связь', t: 'out' }), ...tx.map(x => row('op', x.id, { t: 'out', d: x.d, m: '2026-12', a: x.a, w: 'w', ...(x.p ? { p: x.p } : {}), ...(x.i ? { art: x.i } : {}) })), row('repeat', 'r', { n: 'П', a: 1000, m: '2026-12', day: 20, ap: 1, ...o })]), co = o => { const d = D(o); return C.paidBy ? C.paidBy(d, d.repeat.get('r'), '2026-12')?.id || null : C.paidFor(d)(d.repeat.get('r'), '2026-12')?.id || null; };
  assert.deepEqual([co({ p: 'isp', on: '2026-12-10' }), co({ art: 'net', on: '2026-12-10' }), co({ art: 'net', ev: 1 }), co({ p: 'isp', ev: 1 }), co({})], ['2', '3', '3', '1', null], 'кошелёк не указан — не мешает');
});

test('повторяющиеся: три месяца подряд, средняя сумма, заведённое не предлагаем', () => {
  const l = []; for (const [i, m] of ['2026-08', '2026-09', '2026-10', '2026-11'].entries()) { l.push({ t: 'out', d: m + '-05', a: 150000, w: 'k', p: 'isp', i: 'net' }, { t: 'out', d: m + '-1' + i, a: 200000 + i * 10000, w: i % 2 ? 'k' : 'c', p: '', i: 'gas' }, { t: 'in', d: m + '-03', a: 900000, w: 'k', p: 'job', i: '' }); for (let k = 1; k < 6; k++) l.push({ t: 'out', d: `${m}-${10 + k}`, a: 5000, w: 'k', p: '', i: 'food' }); }
  l.push({ t: 'out', d: '2026-10-01', a: 9, p: 'x', i: '' }, { t: 'out', d: '2026-11-01', a: 9, p: 'x', i: '' }, ...['2026-05', '2026-06', '2026-07'].map(m => ({ t: 'out', d: m + '-01', a: 9, p: 'old', i: '' }))); l.sort((a, b) => a.d < b.d ? -1 : 1);
  const R = P.repeats(l, [], '2026-12-12'); assert.deepEqual(R.map(q => [q.t, q.p || q.i, q.a, q.ap, q.day, q.w, q.n, q.m]), [['in', 'job', 900000, 0, 3, 'k', 4, '2026-12'], ['out', 'gas', 215000, 1, 12, '', 4, '2026-12'], ['out', 'isp', 150000, 0, 5, 'k', 4, '2026-12']], 'частые покупки, два месяца и давно кончившееся — нет');
  assert.deepEqual(P.repeats(l, [{ ev: 1, p: 'isp' }, { ev: 1, i: 'gas' }, { p: 'job', t: 'in' }, { ev: 1, off: 1, p: 'job', t: 'in' }], '2026-12-12').map(q => q.p || q.i), ['job'], 'разовый и закрытый не считаются'); assert.deepEqual(['2026-12-05', '2026-10-05', '2026-10-20'].map(d => P.firstMonth(d, '2026-12-12')), ['2026-12', '2027-01', '2026-12']);
});

test('повторяющиеся раз в квартал и раз в год: ежемесячное и случайное не путаем, «не предлагать» помним', () => {
  let n = 0; const o = (p, d, a, i = '') => ({ id: 'x' + ++n, t: 'out', d, a, w: 'k', p, i }), l = [...['2026-02-10', '2026-05-12', '2026-08-11', '2026-11-10'].map(d => o('tax', d, 500000)), ...['2024-12-20', '2025-12-18'].map(d => o('ins', d, 850000)), ...['2025-03-01', '2026-03-03'].map(d => o('dom', d, 1000)),
    ...['2026-08-05', '2026-11-05'].map(d => o('two', d, 700)), ...['2025-12-10', '2026-12-10'].map((d, i) => o('gift', d, i ? 9000 : 2000)), ...['2026-01-10', '2026-04-10', '2026-07-10'].map(d => o('gone', d, 100)), ...['2026-02-01', '2026-05-01', '2026-08-01', '2026-10-20', '2026-11-01'].map(d => o('odd', d, 100))].sort((a, b) => a.d < b.d ? -1 : 1);
  const R = P.repeats(l, [], '2026-12-12'); assert.deepEqual(R.map(q => [q.p, q.ev, q.n, q.day, q.m, q.ops.length]), [['ins', 12, 2, 20, '2026-12', 2], ['tax', 3, 4, 11, '2027-02', 4], ['dom', 12, 2, 3, '2027-03', 2]]); assert.ok(R[1].ops.every(x => x.p === 'tax' && x.id), 'видно, по каким оплатам нашли');
  assert.deepEqual(P.repeats(l, [{ id: 'n', no: 1, off: 1, ev: 3, p: 'tax' }, { id: 'm', no: 1, off: 1, ev: 12, p: 'ins', i: 'другая' }], '2026-12-12').map(q => q.p), ['ins', 'dom'], 'скрыто ровно то, что просили');
  assert.deepEqual(P.agenda([{ id: 'n', no: 1, off: 1, ev: 1, m: '2026-01', day: 1, a: 1 }], { now: '2026-12-12', to: '2026-12-31', paid: () => null }), [], 'в календаре скрытого нет');
});

test('таблица платежей: ближайший срок и состояние', () => {
  const now = '2026-12-12', due = (r, paid = () => null) => { const s = P.nextDue({ a: 1, day: 10, m: '2026-10', ...r }, { now, paid }); return [s.k, s.d || '', !!s.late].join(); };
  assert.deepEqual([due({ ev: 1 }), due({ ev: 1 }, (r, m) => m < '2027-01'), due({ ev: 3 }, (r, m) => m === '2026-10'), due({ ev: 12, m: '2026-01' }), due({ ev: 1, m: '2027-05' }), due({}), due({ m: '2027-01' }), due({}, () => true), due({}, () => ({ d: '2026-10-11' })), due({ ev: 1, off: 1 })],
    ['wait,2026-10-10,true', 'wait,2027-01-10,false', 'wait,2027-01-10,false', 'wait,2027-01-10,false', 'wait,2027-05-10,false', 'wait,2026-10-10,true', 'wait,2027-01-10,false', 'skip,2026-10-10,false', 'done,2026-10-10,false', 'off,,false']);
});

test('движение денег: три раздела вместе дают всё движение, остатки сходятся', () => {
  const it = [['in', 'op', 900], ['out', 'op', 300], ['out', 'inv', 250], ['in', 'fin', 1000], ['out', 'fin', 100]].map(([t, s, a], x) => ({ t, s, a, x, m: '2026-01', k: 'g' + x, i: 'i' + x })), L = P.cashflow(it, ['k', 'i'], [{ m: '2026-01', was: 10, now: 1260, tech: 0, diff: 0 }], id);
  assert.deepEqual(L.filter(l => !l.lv).map(l => [l.n, l.v['']]), [['Было на начало', 10], ['Операционная деятельность', 600], ['Инвестиционная деятельность', -250], ['Финансовая деятельность', 900], ['Чистый денежный поток', 1250], ['Стало на конец', 1260]]); assert.deepEqual(L.filter(l => l.lv === 1).map(l => l.n), ['Поступило', 'Заплачено', 'Заплачено', 'Поступило', 'Заплачено']); assert.equal(new Set(L.map(l => l.key)).size, L.length, 'ключи строк не повторяются');
});

test('«Мой учёт»: таблица сходится с кошельками; по начислению — начислено минус удержано', () => {
  const D = fin([{ id: '1', t: 'e', d: '2025-12-30', a: 200, w: 'k', k: 'home', i: 'net' }, { id: '2', t: 'a', d: '2026-02-05', m: '2026-01', a: 5000, p: 'job', i: 'pay' }, { id: '3', t: 'h', d: '2026-02-05', m: '2026-01', a: 700, p: 'job', i: 'tax' }, { id: '4', t: 'i', d: '2026-02-06', m: '2026-01', a: 4000, w: 'k', p: 'job', i: 'pay' }, { id: '5', t: 'i', d: '2026-02-07', m: '2026-02', a: 300, w: 'k', i: 'gift' }, { id: '6', t: 'm', d: '2026-02-08', a: 50, w: 'k', w2: '' }]);
  const d = F.crossData(D, 'd', '2026-03-01'), R = P.pivot(d.items, ['k', 'i'], d.rows, id); assert.deepEqual(d.months, ['2025-12', '2026-01', '2026-02', '2026-03']); assert.deepEqual(['Доходы', 'Расходы', 'Было на начало', 'Стало на конец'].map(n => at(R, n)['']), [4300, 200, 1000, 5100]); assert.equal(at(R, 'Стало на конец')[''], [...F.balances(D).values()].reduce((a, b) => a + b, 0));
  const m = F.crossData(D, 'm', '2026-03-01'), Q = P.pivot(m.items, ['k'], m.rows, id); assert.deepEqual([at(Q, 'Доходы')['2026-01'], at(Q, 'Доходы')['2026-02'], m.rows], [4300, 300, null], 'выплата от работы второй раз не считается, подарок остаётся');
  const f = o => F.filter(D.tx, o).map(x => x.id).join(''); assert.equal(f({ type: 'calc', by: 'm', from: '2026-01-01', to: '2026-01-31' }), '32'); assert.equal(f({ type: 'calc', from: '2026-01-01', to: '2026-01-31' }), ''); assert.equal(f({ type: 'pay', p: '-' }), '5'); assert.equal(f({ ids: ['1', '4'] }), '41'); assert.equal(f({ ids: ['1', '4'], type: 'exp' }), '1'); assert.equal(f({ ids: [] }), '');
  const ref = { kinds: [{ id: 'k', n: 'Кредиты' }, { id: 'h', n: 'Дом' }], items: [{ id: 'a', n: 'Платёж банку', k: 'k' }, { id: 'b', n: 'Вклад', k: 'h' }, { id: 'c', n: 'Вклад', k: 'h', cf: 'op' }, { id: 'd', n: 'Еда' }], srcs: [{ id: 'z', n: 'Займ от друга' }, { id: 'y', n: 'Зарплата' }] }, cf = (t, i, k) => F.cashOf(ref, { t, i, k }); assert.deepEqual([cf('e', 'a', 'k'), cf('e', 'b', 'h'), cf('e', 'c', 'h'), cf('e', 'd', ''), cf('e', '', ''), cf('i', 'z'), cf('i', 'y')], ['fin', 'inv', 'op', 'op', 'op', 'fin', 'op']);
});

test('платежи «Моего учёта» хранятся отдельно, соединяются с двух устройств и отменяются', () => {
  const r = { id: 'r', n: 'Интернет', a: 500, ev: 1, m: '2026-01', day: 5, w: 'k', i: 'net', p: 'isp' }, D = fin([], [r]), raw = F.serialize(D); assert.deepEqual(Object.keys(raw).sort(), ['finance_plan', 'finance_ref']); assert.deepEqual(F.deserialize(raw).data.plans, [r]); assert.ok(X.own('finance_plan'));
  assert.deepEqual(F.deserialize({ ...raw, finance_plan: JSON.stringify({ v: 99, plans: [] }) }).bad, { finance_plan: 'Данные записаны более новой версией приложения' }); for (const bad of [{ day: 0 }, { m: 'x' }, { ev: 2 }, { a: 1.5 }]) assert.ok(F.deserialize({ finance_plan: JSON.stringify({ v: 1, plans: [{ ...r, ...bad }] }) }).bad.finance_plan);
  const A = copy(D), B = copy(D); A.plans[0]['x2026-01'] = 't1'; B.plans[0]['x2026-02'] = 't2'; B.plans[0].a = 600; B.plans.push({ ...r, id: 'q' }); B.ref.parties = B.ref.parties.filter(p => p.id !== 'isp');
  const M = X.merge(D, A, B); assert.deepEqual(M.plans.map(p => [p.id, p.a, p['x2026-01'], p['x2026-02']]), [['r', 600, 't1', 't2'], ['q', 500, undefined, undefined]]); assert.ok(M.ref.parties.some(p => p.id === 'isp'), 'контрагент платежа вернулся');
  const ops = X.diff(D, M), N = copy(M); X.undo(N, ops); assert.deepEqual(N.plans, [r]);
  const plan = mode => I.plan({ sheets: [{ name: 'Кошельки', rows: [{ r: 1, c: ['ID', 'Кошелёк'] }, { r: 2, c: ['w9', 'Новый'] }] }] }, D, mode).next.plans[0]; assert.equal(plan('merge').w, 'k'); const y = plan('replace'); assert.deepEqual([y.id, y.w, y.p], ['r', undefined, undefined]);
});

test('«Учёт компаний»: поступления, разовые платежи и таблица', () => {
  const REF = [row('wallet', 'w', { n: 'Счёт', cur: 'KGS', open: 100 }), row('group', 'g', { n: 'Вид' }), row('art', 'a', { n: 'Аренда', t: 'out', g: 'g' }), row('art', 'b', { n: 'Прочее', t: 'out' }), row('party', 'p', { n: 'Кто' })], op = (i, d, a, o) => row('op', i, { t: 'out', d, m: d.slice(0, 7), a, w: 'w', ...o });
  const D = C.build([...REF, op('1', '2026-01-10', 500, { art: 'a', p: 'p' }), op('2', '2026-02-10', 70, { art: 'b', m: '2026-01' }), op('3', '2026-02-11', 40), op('4', '2026-02-12', 900, { t: 'in', p: 'p' }), op('5', '2026-02-13', 3000, { t: 'in', tech: 1 })]);
  const q = C.crossData(D, 'd', '2026-02-20'), R = P.pivot(q.items, ['g', 'art'], q.rows, id); assert.deepEqual(R.filter(l => l.t === 'out').map(l => [...l.path.slice(1), l.v['']]), [[610], ['g', 500], ['g', 'a', 500], ['~', 70], ['~', 'b', 70], ['Без g', 40], ['Без g', 'Без art', 40]]); assert.deepEqual(['Разница', 'Технические суммы', 'Было на начало', 'Стало на конец'].map(n => at(R, n)['']), [290, 3000, 100, 3390]);
  assert.deepEqual(C.filter(D, { ids: ['1', '4'] }).map(x => x.id), ['1', '4']); assert.deepEqual(C.filter(D, { ids: ['1', '4'], t: 'in' }).map(x => x.id), ['4']); const y = C.crossData(D, 'd', '2026-02-20', '2025'); assert.deepEqual([y.items, y.months, y.rows[0].now], [[], ['2025-01'], 100], 'год без записей');
  assert.deepEqual(C.crossData(D, 'm', '2026-02-20').items.filter(x => x.m === '2026-01').map(x => x.a), [500, 70]);
  const due = o => { const Q = C.build([...REF, ...[...D.op.values()].map(({ id, r, ...d }) => row('op', id, d)), row('repeat', 'r', { n: 'П', a: 500, day: 15, m: '2026-01', w: 'w', p: 'p', ...o })]); return C.dues(Q, '2026-02-20').map(e => e.d + (e.late ? '!' : '')); };
  assert.deepEqual(due({}), [], 'разовый: тот же получатель и сумма'); assert.deepEqual(due({ a: 501 }), ['2026-01-15!']); assert.deepEqual(due({ m: '2026-02' }), ['2026-02-15!'], 'более ранняя оплата не подходит'); assert.deepEqual(due({ t: 'in', ev: 1, m: '2026-02' }), ['2026-03-15'], 'приход закрывает поступление'); assert.deepEqual(due({ ev: 1, m: '2026-02' }), ['2026-02-15!', '2026-03-15']); assert.deepEqual(due({ a: 9, skip: ['2026-01'] }), []);
});

test('деньги по дням сходятся с прогнозом; план и оплата по месяцам', () => {
  const l = [{ id: 'a', a: 300, m: '2026-01', day: 5 }, { id: 'b', t: 'in', a: 900, m: '2026-01', day: 6 }, { id: 'c', a: 800, m: '2026-01', day: 20 }, { id: 'd', t: 'in', a: 500, m: '2026-01', day: 25 }], now = '2026-01-10', E = P.agenda(l, { now, to: '2026-01-31', paid: () => null }), ahead = [{ d: '2026-01-15', in: 50, out: 20 }];
  const D = P.daily(E, 1000, now, '2026-01-31', undefined, ahead); assert.equal(D.length, 22); assert.equal(D[0].a, 700, 'просроченное — сегодня'); assert.equal(D.at(-1).a, P.forecast(E, 1000, now, undefined, ahead).left); assert.deepEqual(D.filter(x => x.ev.length).map(x => x.d), ['2026-01-10', '2026-01-20', '2026-01-25']);
  const r = [{ id: 'r', a: 100, ev: 1, m: '2025-11', day: 5 }, { id: 's', t: 'in', a: 700, ev: 1, m: '2026-01', day: 8 }, { id: 'q', a: 40, m: '2026-01', day: 28 }], paid = (x, m) => x.id === 'r' && m === '2025-12' ? { a: 130 } : x.id === 's' && m === '2026-01' ? { a: 650 } : null;
  const M = P.planned(r, { now, from: '2025-11', to: '2026-02', paid }); assert.deepEqual(M.map(x => [x.m, x.need, x.paid, x.late, x.n, x.wait, x.got]), [['2025-11', 100, 0, 100, 1, 0, 0], ['2025-12', 130, 130, 0, 1, 0, 0], ['2026-01', 140, 0, 100, 2, 650, 650], ['2026-02', 100, 0, 0, 1, 700, 0]]);
});

test('графики сводной: прежний период, итоги, группы', () => {
  const b = (from, to, now = '2026-04-12', first = '2024-01') => P.before({ from, to }, now, first);
  assert.deepEqual(b('2026-01', '2026-12'), { from: '2025-01', to: '2025-04', day: '12' }, 'этот год — с тем же куском прошлого'); assert.deepEqual(b('2025-01', '2025-12'), { from: '2024-01', to: '2024-12', day: '' }); assert.deepEqual(b('2026-02', '2026-04'), { from: '2025-11', to: '2026-01', day: '12' });
  assert.deepEqual(b('2026-03', '2026-03'), { from: '2026-02', to: '2026-02', day: '' }); assert.equal(b('', '2026-03'), null); assert.equal(b('2024-01', '2024-12'), null, 'раньше записей не вели'); assert.equal(b('2026-04', '2026-04', '2026-04-30').day, '');
  const x = (i, t, m, a, k, d = m + '-05') => ({ x: i, t, m, a, k, d }), l = [x('1', 'in', '2026-03', 900, 'p'), x('2', 'out', '2026-03', 300, 'h'), x('3', 'out', '2026-04', 50, 'h'), x('4', 'out', '2026-02', 100, 'f')], B = P.board(l, ['2026-02', '2026-03', '2026-04'], '2026-04-12');
  assert.deepEqual([B.inc, B.exp, B.n, B.avg], [900, 450, 4, 200], 'в среднем — по законченным месяцам'); assert.deepEqual(P.groups(l.filter(q => q.t === 'out'), [x('0', 'out', '2025-03', 70, 'h')], 'k', ['2026-02', '2026-03', '2026-04'], ['k']), [{ id: 'h', k: 'out/h', t: 'out', a: 350, was: 70, v: [0, 300, 50] }, { id: 'f', k: 'out/f', t: 'out', a: 100, was: 0, v: [100, 0, 0] }]);
  assert.deepEqual(['2026-01-12', '2026-01-13'].map(d => P.inBefore(x('9', 'out', '2026-01', 1, '', d), b('2026-02', '2026-04'))), [true, false]);
});
