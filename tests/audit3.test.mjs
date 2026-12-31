/* Проверка версии 9.0: деньги сверяются отдельным простым расчётом на 10 000 выдуманных операций, текст переживает выгрузку в .csv и обратно. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const js = n => fs.readFileSync(new URL('../apps/' + n, import.meta.url), 'utf8');
const { F, I, X, P, C, B } = new Function(['finance/js/engine.js', 'finance/js/changes.js', 'finance/js/import.js', 'finance/js/plan-core.js', 'company/js/core.js', 'company/js/bank.js'].map(js).join('\n') + '; return { F: FinCore, I: FinImport, X: FinChanges, P: PlanCore, C: CoCore, B: CoBank };')();
let seed = 7; const rnd = n => (seed = seed * 48271 % 2147483647) % n, two = n => String(n).padStart(2, '0'), day = () => `${2023 + rnd(4)}-${two(1 + rnd(12))}-${two(1 + rnd(28))}`;
const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v), plain = m => Object.fromEntries([...m].filter(x => x[1]).sort());
const N = 10000;

function money() {
  const D = F.emptyData(); D.ref.wallets = [1, 2, 3].map(i => ({ id: 'w' + i, n: 'Кошелёк ' + i, open: i * 1000 })); D.ref.kinds = [1, 2, 3].map(i => ({ id: 'k' + i, n: 'Вид ' + i }));
  D.ref.items = [1, 2, 3, 4, 5, 6].map(i => ({ id: 'i' + i, n: 'Статья ' + i, k: 'k' + (i % 3 + 1) })); D.ref.srcs = [{ id: 's1', n: 'Зарплата', t: 'i' }, { id: 's2', n: 'Начислено', t: 'a' }, { id: 's3', n: 'Удержано', t: 'h' }]; D.ref.parties = [{ id: 'p1', n: 'Контрагент 1' }, { id: 'p2', n: 'Контрагент 2' }];
  for (let n = 0; n < N; n++) {
    const t = 'eeeeeeiiahm'[rnd(11)], d = day(), i = rnd(6) + 1, x = { id: 'T' + n, t, d, a: 1 + rnd(5e6), w: 'w' + (rnd(3) + 1), w2: '', k: '', i: '', p: '', n: '', m: '' };
    if (t === 'e') { x.i = 'i' + i; x.k = 'k' + (i % 3 + 1); } else if (t === 'm') x.w2 = 'w' + (+x.w[1] % 3 + 1); else { x.i = { i: 's1', a: 's2', h: 's3' }[t]; x.p = 'p' + (rnd(2) + 1); x.m = d.slice(0, 7); if (t !== 'i') x.w = ''; }
    D.tx.push(x);
  }
  F.sortTx(D.tx); return D;
}

test('Мой учёт: остатки, месяцы, сводная и сохранение 10 000 операций сходятся с простым расчётом', () => {
  const D = money(), bal = new Map([['w1', 1000], ['w2', 2000], ['w3', 3000]]), inc = new Map(), exp = new Map();
  for (const x of D.tx) { if (x.t === 'e' || x.t === 'm') add(bal, x.w, -x.a); if (x.t === 'i') add(bal, x.w, x.a); if (x.t === 'm') add(bal, x.w2, x.a); if (x.t === 'i') add(inc, x.d.slice(0, 7), x.a); if (x.t === 'e') add(exp, x.d.slice(0, 7), x.a); }
  assert.deepEqual(plain(F.balances(D)), plain(bal)); const M = F.months(D.tx); assert.deepEqual([plain(new Map([...M].map(([k, v]) => [k, v.inc]))), plain(new Map([...M].map(([k, v]) => [k, v.exp])))], [plain(inc), plain(exp)]);
  const q = F.crossData(D, 'd', '2026-12-31'), got = { in: new Map(), out: new Map() }; for (const x of q.items) add(got[x.t], x.m, x.a); assert.deepEqual([plain(got.in), plain(got.out)], [plain(inc), plain(exp)]);
  assert.equal(q.rows.at(-1).now, [...bal.values()].reduce((s, a) => s + a), 'остаток на конец сводной — сумма кошельков');
  assert.deepEqual(F.deserialize(F.serialize(D)).data.tx, D.tx, 'сохранение и чтение ничего не теряют');
});

test('Мой учёт: две вкладки записали одновременно — обе записи на месте', () => {
  const D = money(); D.tx.length = 50; const raw = F.serialize(D), side = id => { const E = F.deserialize(raw).data; E.tx.push({ ...E.tx[0], id }); F.sortTx(E.tx); return F.serialize(E); }, R = F.deserialize(X.mergeRaw(raw, side('A'), side('B'))).data;
  assert.equal(R.tx.length, 52); assert.ok(R.tx.some(x => x.id === 'A') && R.tx.some(x => x.id === 'B'));
});

test('Мой учёт: примечание, которое начинается со знака, после выгрузки в .csv и обратно не меняется', () => {
  const D = money(), notes = ['+996 700 000 000', '-50 % скидка', '=итого', '@имя', "'в кавычке", 'обычное; с «точкой с запятой»']; D.tx = notes.map((n, i) => ({ ...D.tx.find(x => x.t === 'e'), id: 'N' + i, n }));
  const csv = F.toCsv(D.tx, (l, id) => D.ref[l].find(x => x.id === id)?.n || ''), rows = csv.replace(/^\ufeff/, '').trim().split('\r\n').map(l => [...l.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)].map(m => m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]));
  const plan = I.plan({ d1904: false, sheets: [{ name: 'Мой учёт', csv: true, rows: rows.map((c, i) => ({ r: i + 1, c })) }] }, F.emptyData(), 'replace');
  assert.deepEqual(plan.next.tx.map(x => x.n).sort(), [...notes].sort());
});

test('Учёт компаний: остатки, движение денег и сводная по 10 000 операций сходятся с простым расчётом', () => {
  const row = (k, i, d) => ({ k, i, r: 1, d }), rows = [row('wallet', 'w1', { n: 'Счёт', cur: 'KGS', open: 500 }), row('wallet', 'w2', { n: 'Касса', cur: 'KGS' }), row('group', 'g1', { n: 'Обычные' }), row('art', 'a1', { n: 'Услуги', t: 'in', g: 'g1' }), row('art', 'a2', { n: 'Аренда', t: 'out', g: 'g1' })];
  const bal = new Map([['w1', 500], ['w2', 0]]), inc = new Map(), out = new Map();
  for (let n = 0; n < N; n++) {
    const t = ['in', 'out', 'out', 'move'][rnd(4)], d = day(), a = 1 + rnd(9e6), w = 'w' + (rnd(2) + 1), w2 = w === 'w1' ? 'w2' : 'w1', x = { t, d, m: d.slice(0, 7), a, w }; if (t === 'move') x.w2 = w2; else x.art = t === 'in' ? 'a1' : 'a2'; rows.push(row('op', 'o' + n, x));
    if (t === 'in') { add(bal, w, a); add(inc, x.m, a); } else add(bal, w, -a); if (t === 'out') add(out, x.m, a); if (t === 'move') add(bal, w2, a);
  }
  const D = C.build(rows); assert.deepEqual(plain(C.balances(D)), plain(bal));
  const q = C.crossData(D, 'd', '2026-12-31'), got = { in: new Map(), out: new Map() }; for (const x of q.items) add(got[x.t], x.m, x.a); assert.deepEqual([plain(got.in), plain(got.out)], [plain(inc), plain(out)]);
  const months = [...new Set([...inc.keys(), ...out.keys()])].sort(), at = Date.now(), fl = C.flow(D, months); assert.ok(Date.now() - at < 1500, 'движение денег за четыре года считается быстро');
  assert.deepEqual([fl.rows.map(r => [r.in, r.out, r.diff]), fl.rows.at(-1).now], [months.map(m => [inc.get(m) || 0, out.get(m) || 0, 0]), [...bal.values()].reduce((s, a) => s + a)]);
});
