/* «Учёт компаний» в базе: кто что может, чужая компания не видна, пачка пишется целиком, чужая правка не затирается, история, люди, напоминания. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';

const skip = missing() || false, t = (name, fn) => test(name, { skip }, fn), PASS = 'надёжный-пароль-1';
let S, boss, own, book, view, alien, co; const V = '00000000-0000-4000-8000-000000000000';
async function http(token, path, body) { const r = await fetch(S.url + path, { method: body === undefined ? 'GET' : 'POST', headers: { apikey: S.key, authorization: 'Bearer ' + (token || S.key), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), x = await r.text(); let data = null; try { data = JSON.parse(x); } catch {} return { status: r.status, data }; }
async function rpc(who, fn, args = {}) { const r = await http(who?.token, '/rest/v1/rpc/' + fn, args); if (r.status >= 300) throw Object.assign(new Error(r.data?.message), { hint: r.data?.hint, status: r.status }); return r.data; }
async function enter(login, password) { const s = (await http(null, '/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password })).data; return { token: s.access_token, login, ...(await rpc({ token: s.access_token }, 'session_start')).data }; }
async function person(login) { await http(null, '/functions/v1/account', { action: 'register', login, password: PASS, name: 'Имя ' + login }); return enter(login, PASS); }
const save = (who, items, note = '', c = co) => rpc(who, 'company_save', { p_company: c, p_items: items, p_note: note }), pull = (who, since = 0, c = co) => rpc(who, 'company_pull', { p_company: c, p_since: since });
const it = (k, i, d, r = 0) => ({ k, i, r, d }), op = (d) => ({ t: 'out', d: '2026-05-02', m: '2026-05', a: 100, w: 'w1', ...d }), hint = (h) => (e) => { assert.equal(e.hint, h, e.message); return true; }, says = (re) => (e) => { assert.match(e.message, re); return true; };
const count = (q) => Number(S.sql(`select count(*) from ${q}`)), me = async (w) => (await rpc(w, 'company_list')).map((c) => c.role);
before(async () => {
  if (skip) return; S = await startStack(); boss = await enter(ADMIN.login, ADMIN.password); own = await person('vladelec'); book = await person('buhgalter'); view = await person('zritel'); alien = await person('chuzhoy');
  S.sql("insert into private.access_rules values ('company', true, true) on conflict do nothing");
  co = await rpc(own, 'company_create', { p_name: ' ОсОО  «Ромашка» ', p_items: [it('wallet', 'w1', { n: 'Счёт', cur: 'KGS' }), it('wallet', 'w2', { n: 'Касса', cur: 'KGS' }), it('group', 'g', { n: 'Прочее' }), it('art', 'a1', { n: 'Аренда', t: 'out', g: 'g' }), it('party', 'p1', { n: 'Хозяин' })] });
  await rpc(own, 'company_person', { p_company: co, p_login: ' Buhgalter ', p_role: 'book', p_title: 'Бухгалтер' }); await rpc(own, 'company_person', { p_company: co, p_login: 'zritel', p_role: 'view', p_title: 'Учредитель' });
});
after(async () => { await S?.stop(); });

t('роли: владелец и бухгалтер пишут, зритель только смотрит, чужой и администратор сайта не видят', async () => {
  assert.deepEqual([await me(own), await me(book), await me(view), await me(alien), await me(boss)], [['owner'], ['book'], ['view'], [], []]);
  assert.equal((await pull(view)).name, 'ОсОО «Ромашка»'); assert.equal((await pull(view)).rows.length, 5);
  await save(book, [it('op', 'r1', op())]); await assert.rejects(save(view, [it('op', 'r2', op())]), hint('NO_ROLE'));
  for (const who of [alien, boss]) for (const [fn, a] of [['company_pull', {}], ['company_save', { p_items: [it('op', 'x', op())] }], ['company_log', {}], ['company_people', {}], ['company_rename', { p_name: 'Взлом' }], ['company_delete', { p_name: 'ОсОО «Ромашка»' }], ['company_person', { p_login: who.login, p_role: 'owner' }], ['company_remind', { p_on: true }]]) {
    await assert.rejects(rpc(who, fn, { p_company: co, ...a }), hint('NO_COMPANY'), fn); await assert.rejects(rpc(who, fn, { p_company: V, ...a }), hint('NO_COMPANY'), fn + ' несуществующая');
  }
  for (const who of [book, view]) { await assert.rejects(rpc(who, 'company_rename', { p_company: co, p_name: 'Другая' }), hint('NO_ROLE')); await assert.rejects(rpc(who, 'company_delete', { p_company: co, p_name: 'ОсОО «Ромашка»' }), hint('NO_ROLE')); await assert.rejects(rpc(who, 'company_person', { p_company: co, p_login: who.login, p_role: 'owner' }), hint('NO_ROLE')); await assert.rejects(rpc(who, 'company_person', { p_company: co, p_login: 'chuzhoy', p_role: 'view' }), hint('NO_ROLE')); }
  assert.ok((await http(null, '/rest/v1/rpc/company_list', {})).status >= 400, 'без входа — отказ'); for (const x of ['co_rows', 'co_members', 'co_companies', 'co_log', 'co_src']) assert.ok((await http(own.token, '/rest/v1/' + x)).status >= 400, x + ' напрямую закрыта');
  assert.equal(S.sql("select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'co\\_%' and n.nspname = 'private' and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))"), '0');
});
t('приложение закрыто в «Доступе» — закрыта и база', async () => {
  S.sql("delete from private.access_rules where app_id = 'company'"); await assert.rejects(rpc(own, 'company_list')); await assert.rejects(pull(own)); S.sql("insert into private.access_rules values ('company', true, true)"); assert.equal((await me(own)).length, 1);
});
t('чужая свежая правка не затирается, повтор после обрыва не задваивает', async () => {
  const at = (await pull(own)).rev, x = it('op', 'c1', op({ a: 5000 })); await save(own, [x]); const r1 = (await pull(own, at)).rows; assert.equal(r1.length, 1); await save(own, [x]); assert.equal(count("private.co_log where row_id = 'c1'"), 1, 'повтор — не новое изменение');
  await save(book, [it('op', 'c1', op({ a: 6000 }), r1[0].r)]); await assert.rejects(save(own, [it('op', 'c1', op({ a: 7000 }), r1[0].r)]), hint('CONFLICT')); await assert.rejects(save(own, [it('op', 'c1', null, r1[0].r)]), hint('CONFLICT'));
  const now = (await pull(own)).rows.find((q) => q.i === 'c1'); assert.equal(now.d.a, 6000); await save(own, [it('op', 'c1', null, now.r)]); assert.deepEqual((await pull(own, now.r)).rows.map((q) => [q.i, q.x]), [['c1', 1]]); assert.ok(!(await pull(own)).rows.some((q) => q.i === 'c1'), 'новому устройству удалённое не нужно');
  await assert.rejects(save(own, [it('op', 'c1', op({ a: 1 }), now.r)]), hint('CONFLICT'), 'старая правка удалённое не воскрешает'); await save(own, [it('op', 'c1', op({ a: 6000 }))]); assert.equal((await pull(own)).rows.find((q) => q.i === 'c1').d.a, 6000, 'отмена удаления');
});
t('пачка — целиком или никак; строка выписки только один раз', async () => {
  const was = (await pull(own)).rev; await assert.rejects(save(own, [it('op', 'b1', op()), it('op', 'b2', op({ a: 0 }))]), hint('BAD_ROW')); await assert.rejects(save(own, [it('op', 'b1', op()), it('op', 'b2', op({ art: 'нет' }))]), hint('NO_REF')); assert.equal((await pull(own)).rev, was); assert.equal(count("private.co_rows where id in ('b1','b2')"), 0);
  await save(own, [it('op', 's1', op({ src: ['k1'] }))]); await assert.rejects(save(book, [it('op', 's2', op({ src: ['k1'] }))]), hint('CONFLICT')); await assert.rejects(save(own, [it('op', 's3', op({ src: ['k2'] })), it('op', 's4', op({ src: ['k2'] }))]), hint('CONFLICT'));
  const r = (await pull(own)).rows.find((q) => q.i === 's1').r; await save(own, [it('op', 's1', { t: 'move', d: '2026-05-02', m: '2026-05', a: 100, w: 'w1', w2: 'w2', src: ['k1', 'k3'] }, r)]); await assert.rejects(save(own, [it('op', 's5', op({ src: ['k3'] }))]), hint('CONFLICT'));
  const r2 = (await pull(own)).rows.find((q) => q.i === 's1').r; await save(own, [it('op', 's1', null, r2)]); await save(own, [it('op', 's6', op({ src: ['k1'] }))]);
});
t('непонятные записи не принимаются', async () => {
  const bad = [['op', op({ d: '2026-02-30' })], ['op', op({ m: '2026-13' })], ['op', op({ a: 1.5 })], ['op', op({ a: -5 })], ['op', op({ a: '100' })], ['op', op({ t: 'x' })], ['op', op({ w2: 'w2' })], ['op', op({ t: 'move' })], ['op', op({ t: 'move', w2: 'w1' })], ['op', op({ link: 'javascript:alert(1)' })], ['op', op({ n: 'я'.repeat(501) })], ['op', op({ n: { a: 1 } })], ['op', []], ['op', op({ src: [] })], ['wallet', { n: 'К', cur: 'сом' }], ['wallet', { n: '', cur: 'KGS' }], ['art', { n: 'С', t: 'move' }], ['rate', { c: 'USD', d: '2026-01-01', v: 0 }], ['rate', { c: 'USD', d: 'вчера', v: 5 }], ['repeat', { n: 'П', a: 5, day: 32, ev: 1, m: '2026-01', w: 'w1' }], ['repeat', { n: 'П', a: 5, day: 3, ev: 2, m: '2026-01', w: 'w1' }], ['repeat', { n: 'П', a: 5, day: 3, ev: 1, t: 'move', m: '2026-01', w: 'w1' }],
    ['op', op({ life: 0 })], ['op', op({ life: 601 })], ['op', op({ life: '36' })], ['op', op({ wo: '2026-13' })], ['op', op({ wo: 202601 })], ['art', { n: 'С', t: 'in', pl: 'cogs' }], ['art', { n: 'С', t: 'out', pl: 'rev' }], ['art', { n: 'С', t: 'out', pl: null }], ['art', { n: 'С', t: 'out', cf: 'x' }], ['art', { n: 'С', t: 'out', cf: null }], ['art', { n: 'С', t: 'out', life: 1.5 }]];
  for (const [k, d] of bad) await assert.rejects(save(own, [it(k, 'bad', d)]), hint('BAD_ROW'), JSON.stringify(d).slice(0, 80)); await assert.rejects(save(own, [it('чужое', 'x', { n: 'x' })])); await assert.rejects(save(own, [it('party', 'кавычка"', { n: 'x' })])); await assert.rejects(save(own, [])); await assert.rejects(save(own, 'x'));
  const good = [['art', 'as1', { n: 'Станок', t: 'out', pl: 'cogs', cf: 'inv', life: 60, np: 1 }], ['art', 'as2', { n: 'Аренда нам', t: 'in', pl: 'oinc', cf: 'op' }], ['op', 'as3', op({ life: 24, wo: '2026-05' })]]; await save(own, good.map(([k, i, d]) => it(k, i, d))); const got = (await pull(own)).rows; for (const [, i, d] of good) assert.deepEqual(got.find((q) => q.i === i).d, d);
});
t('имущество и настройка амортизации: годное принимается, непонятное — нет, зритель не меняет', async () => {
  const A = (d) => ({ n: 'Станок', v: 5000, d: '2026-01-10', ...d }), bad = [A({ v: undefined }), A({ v: 0 }), A({ v: '5' }), A({ d: '2026-02-30' }), A({ d: undefined }), A({ n: '' }), A({ life: 0 }), A({ res: -1 }), A({ got: 1.5 }), A({ m: '2026-13' }), A({ wo: 202601 }), A({ sop: 5 }), A({ ops: ['x'] }), A({ who: 'я'.repeat(301) }), { n: 'С', ops: [] }, { n: 'С', ops: 'as' }, { n: 'С', ops: [5] }, { n: 'С', ops: [''] }, { n: 'С', ops: Array(51).fill('x') }, { n: 'С', ops: { a: 1 } }];
  for (const d of bad) await assert.rejects(save(own, [it('asset', 'bad', d)]), hint('BAD_ROW'), JSON.stringify(d).slice(0, 80)); for (const d of [{ life: 0 }, { life: '12' }, { min: 0 }, { min: 1.5 }, { same: 2 }]) await assert.rejects(save(own, [it('set', 'assets', d)]), hint('BAD_ROW'), JSON.stringify(d));
  const good = [['asset', 'im1', A({ life: 24, res: 100, m: '2026-02', wo: '2026-05', got: 300, art: 'a1', p: 'p1', who: 'Офис', det: 'Серый' })], ['asset', 'im2', { n: 'Сайт', ops: ['r1', 'c1'], sop: 'r1' }], ['set', 'assets', { life: 48, min: 500000, same: 1 }]]; await save(book, good.map(([k, i, d]) => it(k, i, d)));
  const got = (await pull(view)).rows; for (const [k, i, d] of good) assert.deepEqual(got.find((q) => q.k === k && q.i === i).d, d); await assert.rejects(save(view, [it('set', 'assets', { life: 12 }, got.find((q) => q.k === 'set').r)]), hint('NO_ROLE')); await assert.rejects(save(own, [it('asset', 'im3', A({ art: 'нет' }))]), hint('NO_REF')); await assert.rejects(save(own, [it('party', 'p1', null, got.find((q) => q.i === 'p1').r)]), hint('IN_USE'));
  await save(own, ['im1', 'im2'].map((i) => it('asset', i, null, got.find((q) => q.i === i).r))); assert.ok((await pull(own)).rows.filter((q) => q.k === 'asset').every((q) => q.x));
});
t('«Не предлагать»: скрытый повтор записывается, читается и убирается', async () => {
  const d = { n: 'Хостинг', a: 5000, day: 5, ev: 3, m: '2026-01', p: 'p1', off: 1, no: 1 }; await save(book, [it('repeat', 'no1', d)]);
  const r = (await pull(view)).rows.find((q) => q.i === 'no1'); assert.deepEqual(r.d, d); await save(own, [it('repeat', 'no1', null, r.r)]);
});
t('справочник, на который есть записи, не удалить; скрыть можно', async () => {
  await save(own, [it('op', 'u1', op({ art: 'a1', p: 'p1' }))]); const g = async (i) => (await pull(own)).rows.find((q) => q.i === i).r; for (const [k, i] of [['wallet', 'w1'], ['art', 'a1'], ['party', 'p1'], ['group', 'g']]) await assert.rejects(save(own, [it(k, i, null, await g(i))]), hint('IN_USE'));
  await save(own, [it('party', 'p1', { n: 'Хозяин', off: 1 }, await g('p1'))]); await save(own, [it('party', 'p9', { n: 'Лишний' })]); await save(own, [it('party', 'p9', null, await g('p9'))]);
});
t('повтор заведения компании не создаёт вторую, чужой номер не отдаёт', async () => {
  const id = '11111111-2222-4333-8444-555555555555', a = { p_name: 'Третья', p_items: [it('wallet', 'z', { n: 'Касса', cur: 'KGS' })], p_id: id }; assert.equal(await rpc(own, 'company_create', a), id); assert.equal(await rpc(own, 'company_create', a), id); assert.equal((await me(own)).length, 2);
  await assert.rejects(rpc(alien, 'company_create', a)); assert.equal((await me(alien)).length, 0); await rpc(own, 'company_delete', { p_company: id, p_name: 'Третья' });
});
t('перевод между валютами без второй суммы не принимается', async () => {
  await save(own, [it('wallet', 'usd', { n: 'Доллары', cur: 'USD' })]); const m = { t: 'move', d: '2026-05-02', m: '2026-05', a: 100, w: 'usd', w2: 'w1' }; await assert.rejects(save(own, [it('op', 'fx', m)]), hint('BAD_ROW')); await save(own, [it('op', 'fx', { ...m, a2: 8700 })]);
});
t('заблокированного человека можно убрать из компании', async () => {
  const x = await person('ushel'); await rpc(own, 'company_person', { p_company: co, p_login: 'ushel', p_role: 'view' }); S.sql(`update public.players set status = 'blocked' where id = '${x.playerId}'`); await rpc(own, 'company_person', { p_company: co, p_login: 'ushel', p_role: null }); assert.equal(count(`private.co_members where player_id = '${x.playerId}'`), 0);
  await assert.rejects(rpc(own, 'company_person', { p_company: co, p_login: 'ushel', p_role: 'view' }), says(/нет/));
});
t('оплаченные платежи: сервер и приложение считают одинаково', async () => {
  const js = (n) => fs.readFileSync(new URL('../apps/' + n, import.meta.url), 'utf8'), C = new Function(js('finance/js/engine.js') + js('finance/js/plan-core.js') + js('company/js/core.js') + '; return CoCore;')(); let z = 7; const rnd = (n) => (z = z * 1103515245 + 12345 & 0x7fffffff) % n, pick = (l) => l[rnd(l.length)], M = ['2026-04', '2026-05', '2026-06'];
  const items = [it('wallet', 'w1', { n: 'Касса', cur: 'KGS' }), ...['p1', 'p2', 'p3'].map((i) => it('party', i, { n: i })), ...['a1', 'a2'].map((i) => it('art', i, { n: i, t: 'out' }))];
  for (let i = 0; i < 48; i++) items.push(it('repeat', 'r' + i, { n: 'п' + i, a: 100, day: 5, m: pick(['2026-04', '2026-05']), w: 'w1', ...(rnd(3) ? { ev: 1 } : {}), ...(rnd(3) ? {} : { t: 'in' }), ...(rnd(4) ? { p: pick(['p1', 'p2', 'p3']) } : {}), ...(rnd(2) ? { art: pick(['a1', 'a2']) } : {}), ...(rnd(4) ? {} : { skip: [pick(M)] }), ...(rnd(2) ? { ap: 1, ...(rnd(2) ? { on: pick(M) + '-10' } : {}) } : {}), ...(rnd(3) ? {} : { w: undefined }) }));
  for (let i = 0; i < 40; i++) { const m = pick(M); items.push(it('op', 'o' + i, { t: rnd(5) ? 'out' : 'in', d: m + '-0' + (1 + rnd(9)), m, a: rnd(4) ? 100 : 90, w: 'w1', ...(rnd(3) ? { p: pick(['p1', 'p2', 'p3']) } : {}), ...(rnd(2) ? { art: pick(['a1', 'a2']) } : {}), ...(rnd(4) ? {} : { rep: 'r' + rnd(14), ...(rnd(2) ? { per: pick(M) } : {}) }) })); }
  const c = await rpc(own, 'company_create', { p_name: 'Платежи', p_items: items }), D = C.build((await pull(own, 0, c)).rows), mine = []; for (const r of D.repeat.values()) for (const m of r.ev ? M : [...new Set([r.m, ...(r.skip || [])])]) if (C.paid(D, r, m)) mine.push(r.id + ' ' + m);
  const base = S.sql(`select string_agg(id || ' ' || ym, ',') from private.co_paid('${c}', '2026-04') where ym <= '2026-06'`).split(','); assert.ok(mine.length > 8 && mine.length < 144); assert.deepEqual(base.sort(), mine.sort()); await rpc(own, 'company_delete', { p_company: c, p_name: 'Платежи' });
});
t('большая компания: одна запись — быстро', async () => {
  const c = await rpc(own, 'company_create', { p_name: 'Много', p_items: [it('wallet', 'w1', { n: 'Касса', cur: 'KGS' }), it('party', 'p1', { n: 'Кто' }), ...Array.from({ length: 15 }, (_, i) => it('repeat', 'r' + i, { n: 'п' + i, a: 100, day: 5, ev: 1, m: '2026-04', w: 'w1', p: 'p1' }))] });
  S.sql(`insert into private.co_rows (company_id, kind, id, rev, data) select '${c}', 'op', 'n' || i, 1, jsonb_build_object('t', 'out', 'd', '2026-05-02', 'm', '2026-05', 'a', i, 'w', 'w1', 'who', repeat('слово ', 20)) from generate_series(1, 20000) i`);
  const at = Date.now(); await save(own, [it('op', 'one', op())], '', c); const ms = Date.now() - at; assert.ok(ms < 1500, `${ms} мс`); await rpc(own, 'company_delete', { p_company: c, p_name: 'Много' });
});
t('ссылка на строку другой компании не проходит', async () => {
  const c2 = await rpc(own, 'company_create', { p_name: 'Вторая', p_items: [it('wallet', 'z', { n: 'Касса', cur: 'KGS' })] }); await assert.rejects(save(own, [it('op', 'q', op({ w: 'w1' }))], '', c2), hint('NO_REF')); assert.equal((await pull(own, 0, c2)).rows.length, 1); await assert.rejects(pull(book, 0, c2), hint('NO_COMPANY'));
  await save(own, [it('op', 'q', op({ w: 'z', src: ['k1'] }))], '', c2);      // та же строка выписки в другой компании — не помеха
  await assert.rejects(rpc(own, 'company_delete', { p_company: c2, p_name: 'Не та' }), says(/не совпадает/)); await rpc(own, 'company_delete', { p_company: c2, p_name: 'Вторая' }); for (const x of ['co_rows', 'co_members', 'co_log', 'co_src']) assert.equal(count(`private.${x} where company_id = '${c2}'`), 0, x); assert.equal((await me(own)).length, 1);
});
t('история: кто, что было и стало, пачка одной строкой', async () => {
  await save(book, [it('op', 'h1', op({ a: 1 })), it('op', 'h2', op({ a: 2 }))], 'Выписка'); const [top] = await rpc(view, 'company_log', { p_company: co }); assert.deepEqual([top.n, top.note, top.who], [2, 'Выписка', 'Имя buhgalter']); assert.deepEqual((await rpc(own, 'company_log', { p_company: co, p_rev: top.rev })).map((x) => [x.i, x.was, x.now.a]), [['h1', null, 1], ['h2', null, 2]]);
  await save(own, [it('op', 'h1', op({ a: 3 }), top.rev)]); const l = await rpc(own, 'company_log', { p_company: co, p_kind: 'op', p_id: 'h1' }); assert.deepEqual(l.map((x) => [x.who, x.was?.a, x.now.a]), [['Имя vladelec', 1, 3], ['Имя buhgalter', undefined, 1]]); assert.ok((await rpc(own, 'company_log', { p_company: co, p_before: top.rev })).every((x) => x.rev < top.rev));
});
t('загрузка частями: пачка между страницами не рвётся', async () => {
  const c = await rpc(own, 'company_create', { p_name: 'Большая', p_items: [it('wallet', 'w1', { n: 'Касса', cur: 'KGS' })] }); for (let i = 0; i < 3; i++) await save(own, Array.from({ length: 2100 }, (_, n) => it('op', `m${i}-${n}`, op())), '', c); await save(own, [it('op', 'last', op())], '', c);
  let since = 0, got = new Set(), pages = 0; for (let more = true; more; pages++) { const r = await pull(own, since, c); for (const x of r.rows) { assert.ok(!got.has(x.i)); got.add(x.i); } since = r.rev; more = r.more; } assert.equal(got.size, 6302); assert.equal(pages, 2); await rpc(own, 'company_delete', { p_company: c, p_name: 'Большая' });
});
t('напоминания о разовом платеже и поступлении; дни «Моего учёта» — только свои', async () => {
  const day = S.sql("select to_char((now() at time zone 'Asia/Bishkek') + interval '40 days', 'YYYY-MM-DD')"), at = { m: day.slice(0, 7), day: +day.slice(8) }, c = await rpc(own, 'company_create', { p_name: 'Разовые', p_items: [it('wallet', 'w1', { n: 'Касса', cur: 'KGS' }), it('party', 'p1', { n: 'Кто' }), it('repeat', 'one', { n: 'Тайна', a: 700, w: 'w1', p: 'p1', ...at }), it('repeat', 'get', { n: 'Тайна', a: 900, w: 'w1', t: 'in', ...at })] });
  const texts = () => S.sql(`select coalesce(string_agg(text, '|' order by text), '') from private.reminders where key like 'co:${c}:%' and sent_at is null`); assert.equal(texts(), 'Сегодня день платежа|Сегодня ждём поступление');
  await rpc(own, 'company_save', { p_company: c, p_items: [it('op', 'x', { t: 'out', d: day, m: at.m, a: 700, w: 'w1', p: 'p1' })] }); assert.equal(texts(), 'Сегодня ждём поступление'); await rpc(own, 'company_delete', { p_company: c, p_name: 'Разовые' });
  const mine = (w) => S.sql(`select coalesce(string_agg(key || ' ' || to_char(due_at at time zone 'Asia/Bishkek', 'HH24:MI') || ' ' || text, ',' order by key), '') from private.reminders where app = 'finance' and sent_at is null and player_id = '${w.playerId}'`), next = S.sql(`select ('${day}'::date + 1)::text`);
  assert.deepEqual(await rpc(own, 'finance_remind', { p_days: [day, day, '2020-01-01', '2999-01-01'] }), { telegram: false }); assert.equal(mine(own), `plan:${day} 09:00 Сегодня день платежа`); await rpc(book, 'finance_remind', { p_days: [day] }); await rpc(own, 'finance_remind', { p_days: [next] }); assert.equal(mine(own), `plan:${next} 09:00 Сегодня день платежа`); assert.ok(mine(book).includes(day), 'чужие дни не тронуты'); await rpc(own, 'finance_remind', { p_days: [] }); assert.equal(mine(own), '');
  await assert.rejects(rpc(own, 'finance_remind', { p_days: Array(201).fill(day) })); assert.equal(S.sql("select has_function_privilege('anon', 'public.finance_remind(date[])', 'execute')"), 'f');
});
t('напоминания: в день оплаты в 9 утра, без названий; оплатили — сняты; зрителю не идут', async () => {
  const month = S.sql("select to_char(now() at time zone 'Asia/Bishkek', 'YYYY-MM')"), rem = (w) => count(`private.reminders where app = 'company' and sent_at is null and player_id = '${w.playerId}'`);
  await save(own, [it('repeat', 'rent', { n: 'Аренда', a: 500, day: 31, ev: 1, m: month, w: 'w1', p: 'p1', art: 'a1' })]); const n = rem(own); assert.ok(n >= 12); assert.equal(rem(book), n); assert.equal(rem(view), 0);
  assert.equal(S.sql(`select count(*) from private.reminders where app = 'company' and (extract(hour from due_at at time zone 'Asia/Bishkek') <> 9 or text ~ 'Аренда|500|Ромашка')`), '0'); assert.equal(S.sql("select private.tg_title('company')"), 'Учёт компаний');
  const next = S.sql("select to_char((now() at time zone 'Asia/Bishkek') + interval '1 month', 'YYYY-MM')"); await save(own, [it('op', 'pay', op({ d: next + '-05', m: next, art: 'a1', p: 'p1' }))]); assert.equal(rem(own), n - 1, 'тому же получателю по той же статье — оплачено'); const r = (await pull(own)).rows.find((x) => x.i === 'pay').r; await save(own, [it('op', 'pay', null, r)]); assert.equal(rem(own), n, 'удалили оплату — напоминание вернулось');
  await rpc(book, 'company_remind', { p_company: co, p_on: false }); assert.deepEqual([rem(book), rem(own)], [0, n]); await rpc(book, 'company_remind', { p_company: co, p_on: true }); await rpc(own, 'company_person', { p_company: co, p_login: 'buhgalter', p_role: null }); assert.equal(rem(book), 0, 'убрали человека — напоминаний нет'); await assert.rejects(pull(book), hint('NO_COMPANY')); await rpc(own, 'company_person', { p_company: co, p_login: 'buhgalter', p_role: 'book' });
});
t('люди: последний владелец остаётся, уйти может каждый, удалили аккаунт — компания не теряется', async () => {
  await assert.rejects(rpc(own, 'company_person', { p_company: co, p_login: 'vladelec', p_role: null }), says(/хотя бы один владелец/)); await assert.rejects(rpc(own, 'company_person', { p_company: co, p_login: 'vladelec', p_role: 'view' }), says(/хотя бы один владелец/)); await assert.rejects(rpc(own, 'company_person', { p_company: co, p_login: 'нет-такого', p_role: 'view' }), says(/нет/)); await assert.rejects(rpc(own, 'company_person', { p_company: co, p_login: 'zritel', p_role: 'бог' }), says(/роль/));
  assert.deepEqual(await rpc(view, 'company_person', { p_company: co, p_login: 'zritel', p_role: null }), []); assert.deepEqual(await me(view), []); await rpc(own, 'company_person', { p_company: co, p_login: 'zritel', p_role: 'view' });
  S.sql(`delete from public.players where id = '${own.playerId}'`); assert.deepEqual(await me(book), ['owner']); assert.deepEqual(await me(view), ['view']); assert.ok((await pull(book)).rows.length > 5); S.sql(`delete from public.players where id in ('${book.playerId}', '${view.playerId}')`); assert.equal(count('private.co_companies'), 0); assert.equal(count("private.reminders where app = 'company'"), 0);
});
