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
  const q = F.crossData(fin([{ id: '1', t: 'e', d: '1970-02-01', a: 5, w: 'k' }, { id: '2', t: 'e', d: '2026-11-01', a: 7, w: 'k' }]), 'd', '2026-12-30'), R = P.cross(q.items, q.months, q.rows); assert.deepEqual(q.months, ['1970-02', '2026-11', '2026-12']); assert.equal(R.now.v[''], 988);
});

test('сводная таблица: годы, месяцы, итоги, порядок строк, Excel', () => {
  const it = [['out', 'g1', 'a', '2025-12', 100], ['out', 'g1', 'b', '2026-01', 500], ['out', '', '', '2026-01', 9000], ['in', 'g2', 'c', '2026-02', 700]].map(([t, g, i, m, a]) => ({ t, g, i, m, a }));
  const R = P.cross(it, P.span('2025-12', '2026-02'), [{ m: '2025-12', was: 50, now: -50 }, { m: '2026-01', was: -50, now: -9550 }, { m: '2026-02', was: -9550, now: -8850 }]);
  assert.deepEqual([R.out.v, R.net.v[''], R.was.v['2026'], R.now.v['2025'], R.now.v['']], [{ '2025-12': 100, 2025: 100, '': 9600, '2026-01': 9500, 2026: 9500 }, -8900, -50, -50, -8850]);
  const L = P.lines(R, (t, g) => g || 'Без вида', (t, i) => i || 'Без статьи'); assert.deepEqual(L.map(l => [l.c, l.a, l.b].join('|')), ['s|Доходы|', 'g|g2|c', 's|Расходы|', 'g|g1|Всего', 'a|g1|b', 'a|g1|a', 'g|Без вида|Без статьи', 's|Разница|', 'm|Было на начало|', 's|Стало на конец|']);
  assert.deepEqual([L[6].g, L[6].i, L[3].many, L[3].i], ['-', '-', 1, undefined]); const T = P.csv(R, [...L, { t: 'out', c: 'a', a: '=1+1', b: 'x;y', v: {} }], ['Вид', 'Статья']).split('\r\n').map(r => r.split(';')); assert.deepEqual(T[0], ['\ufeffРаздел', 'Вид', 'Статья', '12.2025', '2025, итог', '01.2026', '02.2026', '2026, итог', 'Всего']); assert.deepEqual(T[4], ['Расходы', 'g1', 'Всего', '1,00', '1,00', '5,00', '0,00', '5,00', '6,00']); assert.deepEqual(T.at(-1).slice(0, 4), ['Расходы', "'=1+1", '"x', 'y"']);
});

test('«Мой учёт»: таблица сходится с кошельками; по начислению — начислено минус удержано', () => {
  const D = fin([{ id: '1', t: 'e', d: '2025-12-30', a: 200, w: 'k', k: 'home', i: 'net' }, { id: '2', t: 'a', d: '2026-02-05', m: '2026-01', a: 5000, p: 'job', i: 'pay' }, { id: '3', t: 'h', d: '2026-02-05', m: '2026-01', a: 700, p: 'job', i: 'tax' }, { id: '4', t: 'i', d: '2026-02-06', m: '2026-01', a: 4000, w: 'k', p: 'job', i: 'pay' }, { id: '5', t: 'i', d: '2026-02-07', m: '2026-02', a: 300, w: 'k', i: 'gift' }, { id: '6', t: 'm', d: '2026-02-08', a: 50, w: 'k', w2: '' }]);
  const d = F.crossData(D, 'd', '2026-03-01'), R = P.cross(d.items, d.months, d.rows); assert.deepEqual(d.months, ['2025-12', '2026-01', '2026-02', '2026-03']); assert.deepEqual([R.in.v[''], R.out.v[''], R.was.v[''], R.now.v['']], [4300, 200, 1000, 5100]); assert.equal(R.now.v[''], [...F.balances(D).values()].reduce((a, b) => a + b, 0));
  const m = F.crossData(D, 'm', '2026-03-01'), Q = P.cross(m.items, m.months); assert.deepEqual([Q.in.v['2026-01'], Q.in.v['2026-02'], m.rows], [4300, 300, null], 'выплата от работы второй раз не считается, подарок остаётся');
  const f = o => F.filter(D.tx, o).map(x => x.id).join(''); assert.equal(f({ type: 'calc', by: 'm', from: '2026-01-01', to: '2026-01-31' }), '32'); assert.equal(f({ type: 'calc', from: '2026-01-01', to: '2026-01-31' }), ''); assert.equal(f({ type: 'pay', p: '-' }), '5');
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
  const D = C.build([...REF, op('1', '2026-01-10', 500, { art: 'a', p: 'p' }), op('2', '2026-02-10', 70, { art: 'b', m: '2026-01' }), op('3', '2026-02-11', 40), op('4', '2026-02-12', 900, { t: 'in', p: 'p' }), op('5', '2026-02-13', 30, { t: 'in', tech: 1 })]);
  const R = P.cross(...(q => [q.items, q.months, q.rows])(C.crossData(D, 'd', '2026-02-20'))), L = P.lines(R, (t, g) => g, (t, i) => i || ''); assert.deepEqual(L.filter(l => l.t === 'out').map(l => [l.g, l.i, l.v['']]), [[undefined, undefined, 610], ['g', 'a', 500], ['~', 'b', 70], ['-', '-', 40]]); assert.deepEqual([R.net.v[''], R.tech.v[''], R.was.v[''], R.now.v['']], [290, 30, 100, 420]);
  assert.deepEqual(C.crossData(D, 'm', '2026-02-20').items.filter(x => x.m === '2026-01').map(x => x.a), [500, 70]);
  const due = o => { const Q = C.build([...REF, ...[...D.op.values()].map(({ id, r, ...d }) => row('op', id, d)), row('repeat', 'r', { n: 'П', a: 500, day: 15, m: '2026-01', w: 'w', p: 'p', ...o })]); return C.dues(Q, '2026-02-20').map(e => e.d + (e.late ? '!' : '')); };
  assert.deepEqual(due({}), [], 'разовый: тот же получатель и сумма'); assert.deepEqual(due({ a: 501 }), ['2026-01-15!']); assert.deepEqual(due({ m: '2026-02' }), ['2026-02-15!'], 'более ранняя оплата не подходит'); assert.deepEqual(due({ t: 'in', ev: 1, m: '2026-02' }), ['2026-03-15'], 'приход закрывает поступление'); assert.deepEqual(due({ ev: 1, m: '2026-02' }), ['2026-02-15!', '2026-03-15']); assert.deepEqual(due({ a: 9, skip: ['2026-01'] }), []);
});
