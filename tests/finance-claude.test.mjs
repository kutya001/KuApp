/* «Мой учёт» через Claude: соединение правок (changes.js), вход и доступ (OAuth → база), инструменты сервера. Данные выдуманные. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startStack, missing, ADMIN } from './supabase-stack.mjs';
const C = globalThis.FinCore, X = globalThis.FinChanges;                     // подключены функцией finance

/* ── Соединение правок ── */
const D0 = () => {
  const D = C.starter(); D.ref.wallets[1].open = 1000000; D.ref.kinds[0].b = 500000;
  const [cash, card] = D.ref.wallets, it = n => D.ref.items.find(x => x.n === n), tx = (id, d, a, i, w = card) => ({ id, t: 'e', d, a, w: w.id, w2: '', k: it(i).k, i: it(i).id, p: '', n: '', m: '' });
  D.tx = [tx('T1', '2025-12-30', 10000, 'Продукты'), tx('T2', '2026-12-20', 38000, 'Кафе и обеды'), tx('T3', '2026-12-21', 5000, 'Такси', cash)];
  D.auto.cars.push({ id: 'C1', n: 'Машина' }); D.auto.log.push({ id: 'K1', d: '2026-12-01', c: 'C1', km: 1000, n: '' }); return D;
};
const copy = D => C.deserialize(C.serialize(D)).data, ids = D => D.tx.map(x => x.id).sort().join();
test('соединение: добавленное, исправленное и удалённое с двух сторон не теряется', () => {
  const b = copy(D0()), m = copy(b), c = copy(b), T = (D, id) => D.tx.find(x => x.id === id);
  m.tx.push({ ...T(m, 'T3'), id: 'M1' }); c.tx.push({ ...T(c, 'T3'), id: 'K9' });          // добавили обе стороны
  m.tx = m.tx.filter(x => x.id !== 'T1');                                                  // телефон удалил
  T(m, 'T2').n = 'с Аней'; T(c, 'T2').a = 39000;                                           // разные поля одной записи
  c.auto.log.push({ id: 'K2', d: '2026-12-10', c: 'C1', km: 1200, n: '' });
  const r = X.merge(b, m, c); assert.equal(ids(r), 'K9,M1,T2,T3'); assert.deepEqual([T(r, 'T2').a, T(r, 'T2').n], [39000, 'с Аней']); assert.equal(r.auto.log.length, 2);
  assert.deepEqual(C.deserialize(X.mergeRaw(C.serialize(b), C.serialize(m), C.serialize(c))).data.tx.length, 4);
});
test('соединение: спор об одном поле — устройство, удаление уступает правке, ссылки не рвутся, основной кошелёк один', () => {
  const b = copy(D0()), m = copy(b), c = copy(b), T = (D, id) => D.tx.find(x => x.id === id);
  T(m, 'T2').a = 1; T(c, 'T2').a = 2; m.tx = m.tx.filter(x => x.id !== 'T3'); T(c, 'T3').a = 7;
  const it = m.ref.items.find(x => x.n === 'Аптека'); m.ref.items = m.ref.items.filter(x => x !== it); c.tx.push({ ...T(c, 'T1'), id: 'K9', i: it.id, k: it.k });
  delete m.ref.wallets[0].def; m.ref.wallets[1].def = 1; c.ref.wallets.push({ id: 'W3', n: 'Новый' }); m.ref.dead.push('E1'); c.ref.dead.push('E2'); m.ref.cur = '$';
  const r = X.merge(b, m, c); assert.equal(T(r, 'T2').a, 1); assert.equal(T(r, 'T3').a, 7); assert.ok(r.ref.items.some(x => x.id === it.id)); assert.equal(r.ref.wallets.filter(w => w.def).length, 1); assert.equal(r.ref.wallets.length, 3);
  assert.deepEqual([r.ref.dead.sort(), r.ref.cur], [['E1', 'E2'], '$']);
  assert.equal(X.mergeRaw(C.serialize(b), { finance_ref: '{' }, C.serialize(c)), null, 'нечитаемое не соединяем');
});
test('соединение: перенос записи между годами не раздваивает её', () => {
  const b = copy(D0()), m = copy(b), c = copy(b); c.tx.find(x => x.id === 'T1').d = '2026-01-02'; m.tx.find(x => x.id === 'T2').a = 5;
  const r = C.deserialize(X.mergeRaw(C.serialize(b), C.serialize(m), C.serialize(c))).data; assert.equal(ids(r), 'T1,T2,T3'); assert.equal(r.tx.find(x => x.id === 'T1').d, '2026-01-02');
});
test('отмена: возвращает всё, но не трогает исправленное потом и нужное другим', () => {
  const a = copy(D0()), b = copy(a); b.ref.parties.push({ id: 'P1', n: 'Кафе' }); b.tx.push({ ...b.tx[1], id: 'N1', p: 'P1' }, { ...b.tx[1], id: 'N2', p: 'P1' }); b.tx = b.tx.filter(x => x.id !== 'T3'); b.ref.dead.push('T3');
  const ops = JSON.parse(JSON.stringify(X.diff(a, b))), full = copy(b); assert.deepEqual(X.undo(full, ops), { done: 4, kept: 0 }); assert.deepEqual(C.serialize(full), C.serialize(a));
  const part = copy(b); part.tx.find(x => x.id === 'N1').a = 1; assert.deepEqual(X.undo(part, ops), { done: 2, kept: 2 }); assert.ok(part.tx.some(x => x.id === 'N1') && part.ref.parties.length === 1);
});

/* ── Сервер ── */
const skip = missing() || false, t = (name, fn) => test(name, { skip }, fn), PASS = 'надёжный-пароль-1'; let S, n = 0;
before(async () => { if (!skip) S = await startStack(); });
after(async () => { await S?.stop(); });
const http = async (path, o = {}, token) => { const r = await fetch(S.url + path, { redirect: 'manual', ...o, headers: { apikey: S.key, ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json', ...o.headers } }), x = await r.text(); let data; try { data = JSON.parse(x); } catch { data = x; } return { status: r.status, data, headers: r.headers }; };
const post = (path, body, token, headers) => http(path, { method: 'POST', body: JSON.stringify(body), headers }, token);
const rpc = (token, fn, a = {}) => post('/rest/v1/rpc/' + fn, a, token);
async function player(admin) {
  const login = admin ? ADMIN.login : 'fin' + ++n; if (!admin) assert.equal((await post('/functions/v1/account', { action: 'register', login, password: PASS, name: 'Игрок' })).data.ok, true);
  const s = (await post('/auth/v1/token?grant_type=password', { email: login + '@players.kuapp.invalid', password: admin ? ADMIN.password : PASS })).data; return { login, token: s.access_token };
}
const BACK = 'https://claude.ai/api/mcp/auth_callback', form = (path, o) => http(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
const sha = v => crypto.createHash('sha256').update(v).digest('base64url');
/** Путь подключения до обмена кода: описание сервера → регистрация → согласие игрока → код. */
async function consent(p) {
  const meta = (await http('/.well-known/oauth-protected-resource/api/mcp')).data; assert.equal(meta.resource, S.url + '/api/mcp'); assert.deepEqual(meta.authorization_servers, [S.url]);
  const as = (await http('/.well-known/oauth-authorization-server')).data; assert.equal(as.issuer, S.url); assert.equal(as.authorization_endpoint, S.url + '/connect.html');
  const client = (await post(as.registration_endpoint.slice(S.url.length), { client_name: 'Claude', redirect_uris: [BACK] })).data.client_id, verifier = crypto.randomBytes(32).toString('base64url');
  const code = (await rpc(p.token, 'connect_approve', { p_client: client, p_name: 'Claude', p_redirect: BACK, p_challenge: sha(verifier) })).data; assert.match(code, /^kuc_[0-9a-f]{64}$/);
  return { client, verifier, code, swap: (o = {}) => form('/api/oauth/token', { grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: verifier, resource: meta.resource, ...o }) };
}
const renew = (c, refresh, o = {}) => form('/api/oauth/token', { grant_type: 'refresh_token', refresh_token: refresh, client_id: c.client, ...o });
async function connect(p) { const c = await consent(p), r = await c.swap(); assert.equal(r.status, 200); return { ...c, token: r.data.access_token, refresh: r.data.refresh_token }; }
const mcp = (token, method, params, id = 1) => post('/api/mcp', { jsonrpc: '2.0', id, method, params }, token);
const call = async (token, name, args = {}) => { const r = (await mcp(token, 'tools/call', { name, arguments: args })).data.result, x = r.content[0].text; if (r.isError) return { error: x }; return JSON.parse(x); };
const pushAll = (p, D, base = 0) => rpc(p.token, 'push_saves', { p_items: Object.entries(C.serialize(D)).map(([key, value]) => ({ key, value, base })) });
const cloud = async p => { const l = (await http('/rest/v1/player_saves?select=key,value,rev', {}, p.token)).data; return { data: C.deserialize(Object.fromEntries(l.filter(r => r.value !== null).map(r => [r.key, r.value]))).data, rev: Object.fromEntries(l.map(r => [r.key, r.rev])) }; };
async function ready(D = D0()) { const p = await player(); await pushAll(p, D); const c = await connect(p); return { p, c, t: c.token }; }

t('доступ: без пропуска — 401 с адресом входа, пропуск сайта и выдуманный не подходят', async () => {
  const r = await mcp(null, 'initialize', {}); assert.equal(r.status, 401); assert.ok(r.headers.get('www-authenticate').includes(`resource_metadata="${S.url}/.well-known/oauth-protected-resource/api/mcp"`));
  const p = await player(); for (const k of [p.token, 'aaa.bbb.ccc', 'kua_' + '0'.repeat(64)]) assert.equal((await mcp(k, 'initialize', {})).status, 401);
  const c = await connect(p); for (const k of [c.code, c.refresh]) assert.equal((await mcp(k, 'initialize', {})).status, 401, 'код и продление — не пропуск');
  for (const k of [null, p.token]) for (const a of [{}, { p_token: null }, { p_token: '' }, { p_token: 'kua_1' }]) assert.ok((await rpc(k, 'finance_pull', a)).status >= 400);
  assert.ok((await rpc(null, 'finance_log')).status >= 400); assert.equal((await rpc(p.token, 'finance_log')).status, 200);
});
t('вход: чужой адрес, неверный код, проверочное слово, приложение, адрес и сервер — отказ', async () => {
  const p = await player(), reg = u => post('/api/oauth/register', { client_name: 'Claude', redirect_uris: u }), bad = ['https://claude.ai.example.com/api/cb', 'https://example.com/', 'http://claude.ai/api/cb', 'https://claude.ai/redirect/x', 'https://claude.ai:444/api/cb', 'https://x@claude.ai/api/cb', 'http://localhost:80@example.com/', 'http://localhost.example.com/cb', 'javascript:alert(1)', 'https://claude.ai/api/cb#x'];
  for (const u of bad) { assert.equal((await reg([u])).status, 400, u); assert.ok((await rpc(p.token, 'connect_approve', { p_client: 'x', p_name: 'Claude', p_redirect: u, p_challenge: sha('x') })).status >= 400, 'база: ' + u); }
  for (const u of [[], null, [BACK, bad[0]]]) assert.equal((await reg(u)).status, 400); for (const u of ['http://localhost:5123/callback', 'http://127.0.0.1/cb', 'https://claude.com/api/mcp/auth_callback']) assert.equal((await reg([u])).status, 201, u);
  assert.ok((await rpc(null, 'connect_approve', { p_client: 'x', p_name: 'x', p_redirect: BACK, p_challenge: sha('x') })).status >= 400, 'без входа разрешить нельзя'); assert.ok((await rpc(p.token, 'connect_approve', { p_client: 'x', p_name: 'x', p_redirect: BACK, p_challenge: 'коротко' })).status >= 400);
  const c = await consent(p); assert.equal((await rpc(p.token, 'connect_list')).data.length, 0, 'код не обменян — подключения ещё нет');
  for (const o of [{ code: 'kuc_1' }, { code_verifier: 'x' }, { code_verifier: '' }, { client_id: 'x' }, { redirect_uri: 'https://claude.com/api/mcp/auth_callback' }, { resource: 'https://example.com/mcp' }, { grant_type: 'password' }]) assert.equal((await c.swap(o)).status, 400, JSON.stringify(o));
  assert.equal((await c.swap()).status, 200); assert.equal((await http('/api/oauth/token')).status, 405); assert.equal((await http('/api/oauth/other', { method: 'POST' })).status, 404); assert.equal((await http('/api/oauth/register', { method: 'POST', body: '{' })).status, 400);
  const late = await consent(p); S.sql("update private.connect_tokens set expires_at = now() - interval '1 second' where kind = 'c' and spent_at is null"); assert.equal((await late.swap()).data.error, 'invalid_grant');
});
t('вход: код одноразовый, продление меняет пропуск, старое продление у чужого отключает доступ', async () => {
  const p = await player(); await pushAll(p, D0()); const a = await connect(p); assert.equal((await a.swap()).status, 400); assert.equal((await mcp(a.token, 'ping')).status, 200); assert.equal((await mcp(a.token, 'initialize', {})).status, 401, 'код использовали дважды — подключение снято');
  const b = await connect(p), hash = "sha256(convert_to('" + b.token + "', 'UTF8'))"; S.sql(`update private.connect_tokens set expires_at = now() - interval '1 second' where hash = ${hash}`); assert.equal((await mcp(b.token, 'initialize', {})).status, 401, 'час прошёл');
  const r = (await renew(b, b.refresh)).data; assert.equal((await mcp(r.access_token, 'initialize', {})).status, 200); assert.notEqual(r.refresh_token, b.refresh); assert.equal((await renew({ client: 'x' }, r.refresh_token)).status, 400);
  assert.equal((await renew(b, b.refresh)).status, 200, 'обрыв связи: то же продление сразу ещё раз'); S.sql("update private.connect_tokens set spent_at = now() - interval '3 minutes' where spent_at is not null");
  assert.equal((await renew(b, b.refresh)).status, 400); assert.equal((await mcp(r.access_token, 'initialize', {})).status, 401); assert.equal((await rpc(p.token, 'connect_list')).data.length, 0);
  assert.equal(S.sql("select count(*) from private.connect_tokens where encode(hash, 'escape') like '%ku%'"), '0', 'сами пропуска в базе не лежат');
  for (let i = 0; i < 12; i++) await connect(p); assert.equal((await rpc(p.token, 'connect_list')).data.length, 10);
});
t('доступ: пропуск Claude открывает только учёт — даже у администратора', async () => {
  const boss = await player(true); await pushAll(boss, D0()); const c = await connect(boss); await rpc(boss.token, 'push_saves', { p_items: [{ key: 't_best', value: '5' }] });
  assert.equal((await mcp(c.token, 'initialize', { protocolVersion: '2025-06-18' })).data.result.protocolVersion, '2025-06-18');
  for (const [fn, a] of [['admin_overview'], ['push_saves', { p_items: [{ key: 't_best', value: '9' }] }], ['connect_list'], ['connect_revoke'], ['finance_undone', { p_id: 1 }], ['current_profile'], ['session_start']]) assert.ok((await rpc(c.token, fn, a)).status >= 400, fn);
  for (const path of ['/rest/v1/players?select=*', '/rest/v1/player_saves?select=*']) assert.ok((await http(path, {}, c.token)).status >= 400, path);
  assert.equal((await post('/functions/v1/account', { action: 'password', playerId: 'P-AAAAAA', password: PASS }, c.token)).data.ok, false);
  const rows = (await rpc(null, 'finance_pull', { p_token: c.token })).data; assert.ok(rows.length && rows.every(r => r.key.startsWith('finance_')));
  for (const key of ['t_best', 'finance_../x', 'farm_x']) assert.ok((await rpc(null, 'finance_commit', { p_token: c.token, p_items: [{ key, value: '1', base: 1 }], p_note: '', p_ops: [] })).status >= 400, key);
});
t('скрытый кошелёк: Claude не видит его в обзоре, отчётах и поиске, пока не назовут сам кошелёк', async () => {
  const a = await ready(), was = await call(a.t, 'finance_overview'), card = was.balances.find(w => w.wallet === 'Карта').balance; await call(a.t, 'finance_directory_save', { list: 'wallet', name: 'Карта', current_name: 'Карта', hidden: true, confirmed: true });
  const now = await call(a.t, 'finance_overview'); assert.deepEqual(now.balances.map(w => w.wallet), ['Наличные']); assert.ok(Math.abs(was.total - card - now.total) < .001); assert.equal(now.operations_total, 1);
  assert.equal((await call(a.t, 'finance_search', {})).found, 1); assert.equal((await call(a.t, 'finance_search', { wallet: 'Карта' })).found, 2); assert.ok(!JSON.stringify(await call(a.t, 'finance_report', { report: 'wallets', period: 'all' })).includes('Карта'));
  await call(a.t, 'finance_directory_save', { list: 'wallet', name: 'Карта', current_name: 'Карта', hidden: false, confirmed: true }); assert.deepEqual((await call(a.t, 'finance_overview')).total, was.total);
});
t('доступ: каждый видит только своё; отключение, блокировка и выход со всех устройств действуют сразу', async () => {
  const a = await ready(), b = await ready(); await call(a.t, 'finance_add', { operations: [{ type: 'expense', amount: 77, item: 'Такси', date: '2026-12-25' }] });
  assert.equal((await call(b.t, 'finance_overview')).operations_total, 3); assert.equal((await call(b.t, 'finance_history')).actions.length, 0);
  const act = (await call(a.t, 'finance_history')).actions[0].action; assert.match((await call(b.t, 'finance_undo', { action: act })).error, /журнале нет/); assert.equal((await rpc(b.p.token, 'finance_undone', { p_id: act })).data, false);
  const [g] = (await rpc(a.p.token, 'connect_list')).data; assert.equal((await rpc(b.p.token, 'connect_revoke', { p_id: g.id })).data, 0, 'чужое не отключить'); assert.equal((await mcp(a.t, 'initialize', {})).status, 200); assert.equal((await rpc(a.p.token, 'connect_revoke', { p_id: g.id })).data, 1); assert.equal((await renew(a.c, a.c.refresh)).status, 400); assert.equal((await mcp(a.t, 'tools/call', { name: 'finance_overview' })).status, 401);
  S.sql(`update public.players set status = 'blocked' where login = '${b.p.login}'`); assert.equal((await mcp(b.t, 'tools/call', { name: 'finance_overview' })).status, 401);
  const d = await ready(); S.sql(`select private.end_sessions(id) from public.players where login = '${d.p.login}'`); assert.equal((await mcp(d.t, 'tools/call', { name: 'finance_overview' })).status, 401);
});
t('протокол: список инструментов, уведомления, пакеты и мусор', async () => {
  const { t: k } = await ready(), l = (await mcp(k, 'tools/list')).data.result.tools; assert.equal(l.length, 14);
  for (const x of l) { assert.ok(x.title && x.annotations.title && x.description && x.name.length <= 64); assert.equal(x.annotations.readOnlyHint, /overview|directory$|search|report|lists|history/.test(x.name), x.name); }
  assert.equal((await post('/api/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, k)).status, 202); assert.equal((await mcp(k, 'server/discover')).data.error.code, -32601); assert.equal((await mcp(k, 'tools/call', { name: 'нет' })).data.error.code, -32602);
  assert.equal((await http('/api/mcp', {}, k)).status, 405); assert.equal((await http('/api/mcp', { method: 'POST', body: '{' }, k)).status, 400);
  assert.equal((await post('/api/mcp', [{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', id: 2, method: 'ping' }], k)).data.length, 2); assert.match((await call((await connect(await player())).token, 'finance_overview')).error, /Учёт пуст/);
});
t('запись: понятное — сразу, в основной кошелёк; повтор просьбы не удваивает', async () => {
  const { p, t: k } = await ready(), a = { operations: [{ type: 'expense', amount: 380.5, item: 'кафе и обеды', wallet: 'карта', note: 'обед' }] }, r = await call(k, 'finance_add', a);
  assert.equal(r.status, 'saved'); assert.equal(r.operations[0].kind, 'Питание'); assert.equal(r.balances.find(w => w.wallet === 'Карта').balance, 10000 - 100 - 380 - 380.5); assert.equal((await call(k, 'finance_add', a)).status, 'needs_confirmation');
  const D = (await cloud(p)).data, x = D.tx.find(q => q.n === 'обед'); assert.equal(D.tx.length, 4); assert.equal(x.a, 38050); assert.equal(x.d, C.today());
  const g = await call(k, 'finance_add', { operations: [{ type: 'expense', amount: 20, item: 'Проезд' }] }); assert.deepEqual([g.operations[0].wallet, g.operations[0].id.length > 5], ['Наличные', true]);
  for (const bad of [{ type: 'expense', amount: 0, item: 'Проезд' }, { type: 'expense', amount: -5 }, { type: 'трата', amount: 5 }, { type: 'expense', amount: 5, date: '2026-02-30' }, { type: 'transfer', amount: 5, wallet: 'Карта', to_wallet: 'карта' }, { type: 'transfer', amount: 5, wallet: 'Карта' }]) assert.ok((await call(k, 'finance_add', { operations: [bad] })).error, JSON.stringify(bad));
  assert.equal((await cloud(p)).data.tx.length, 5);
});
t('запись: список, новое в справочнике, повтор и будущее ждут «да»', async () => {
  const { p, t: k } = await ready(), no = async (ops, re) => { const r = await call(k, 'finance_add', { operations: ops }); assert.equal(r.status, 'needs_confirmation'); assert.match(JSON.stringify(r), re); return r; };
  await no([1, 2, 3].map(a => ({ type: 'expense', amount: a, item: 'Такси' })), /операций: 3/); await no([{ type: 'expense', amount: 5, item: 'Такси ночное', kind: 'Транспорт' }], /похожие: Такси/);
  await no([{ type: 'expense', amount: 380, date: '2026-12-20', item: 'Кафе и обеды', wallet: 'Карта' }], /Похоже на уже записанное/); await no([{ type: 'expense', amount: 5, date: '2099-01-01', item: 'Такси' }], /не наступила/);
  assert.equal((await cloud(p)).data.tx.length, 3); assert.equal((await call(k, 'finance_history')).actions.length, 0);
  const r = await call(k, 'finance_add', { confirmed: true, operations: [{ type: 'accrual', amount: 50000, item: 'Зарплата', party: 'ОсОО Пример', month: '2026-11' }, { type: 'income', amount: 40000, item: 'Выплата зарплаты', party: 'ОсОО Пример', month: '2026-11', wallet: 'Карта' }, { type: 'transfer', amount: 1000, wallet: 'Карта', to_wallet: 'Наличные' }] });
  assert.equal((await call(k, 'finance_add', { confirmed: true, operations: [{ type: 'expense', amount: 9, item: 'Такси' }] })).status, 'saved'); assert.equal((await call(k, 'finance_add', { confirmed: true, operations: [{ type: 'expense', amount: 9, item: 'Такси' }] })).status, 'already_saved');
  assert.equal(r.totals.count, 3); assert.equal((await call(k, 'finance_overview')).owed_to_user[0].debt, 10000); assert.equal((await cloud(p)).data.ref.parties.length, 1);
  const u = await call(k, 'finance_undo', { action: r.action }); assert.equal(u.restored, 4); const D = (await cloud(p)).data; assert.equal(D.tx.length, 4); assert.equal(D.ref.parties.length, 0); assert.match((await call(k, 'finance_undo', { action: r.action })).error, /уже отменено/);
});
t('правка и удаление: сначала показать, потом «да», потом можно вернуть', async () => {
  const { p, t: k } = await ready(), e = { id: 'T2', amount: 400, item: 'Продукты' }, a = await call(k, 'finance_edit', e); assert.deepEqual([a.status, a.before.amount, a.after.amount, a.after.item], ['needs_confirmation', 380, 400, 'Продукты']);
  assert.equal((await cloud(p)).data.tx.find(x => x.id === 'T2').a, 38000); assert.equal((await call(k, 'finance_edit', { ...e, confirmed: true })).status, 'saved'); assert.match((await call(k, 'finance_edit', { id: 'T2', item: 'Нету' })).error, /Не найдено/);
  const D1 = (await call(k, 'finance_delete', { what: 'operation', id: 'T1' })); assert.equal(D1.record.amount, 100); const d = await call(k, 'finance_delete', { what: 'operation', id: 'T1', confirmed: true }); assert.equal((await cloud(p)).data.tx.length, 2);
  assert.equal((await cloud(p)).data.tx.some(x => x.d < '2026'), false); await call(k, 'finance_undo', { action: d.action }); assert.equal((await cloud(p)).data.tx.length, 3); assert.match((await call(k, 'finance_delete', { what: 'operation', id: 'нет', confirmed: true })).error, /нет/);
});
t('пробег, напоминания, закупки, справочники', async () => {
  const { p, t: k } = await ready(); assert.equal((await call(k, 'finance_mileage_add', { km: 1500 })).status, 'saved'); assert.equal((await call(k, 'finance_mileage_add', { km: 900 })).status, 'needs_confirmation');
  const r = (await call(k, 'finance_reminder_save', { text: 'Масло', at_km: 1600, remind_before_km: 200 })).reminder; assert.equal(r.state, 'soon'); assert.equal((await call(k, 'finance_reminder_save', { id: r.id, at_km: 1700 })).status, 'needs_confirmation'); assert.equal((await call(k, 'finance_reminder_save', { id: r.id, done: true })).reminder.state, 'done');
  assert.equal((await call(k, 'finance_purchase_save', { product: 'Рис', quantity: 2, price: 90 })).status, 'needs_confirmation'); const b = (await call(k, 'finance_purchase_save', { product: 'Рис', quantity: 2, price: 90, confirmed: true })).purchase; assert.equal(b.total, 180);
  assert.equal((await call(k, 'finance_purchase_save', { id: b.id, status: 'done', actual_price: 95 })).purchase.total, 190); assert.equal((await call(k, 'finance_lists', { what: 'purchases', status: 'done' })).found, 1);
  assert.equal((await call(k, 'finance_directory_save', { list: 'expense_item', name: 'Бассейн', kind: 'Здоровье' })).status, 'saved'); assert.match((await call(k, 'finance_directory_save', { list: 'expense_item', name: 'бассейн', kind: 'Здоровье' })).error, /Уже есть/);
  const m = { list: 'expense_item', name: 'Такси', current_name: 'Такси', kind: 'Личное' }; assert.equal((await call(k, 'finance_directory_save', m)).operations_moved, 1); await call(k, 'finance_directory_save', { ...m, confirmed: true }); const D = (await cloud(p)).data, it = D.ref.items.find(x => x.n === 'Такси'); assert.equal(D.tx.find(x => x.id === 'T3').k, it.k);
  await call(k, 'finance_directory_save', { list: 'wallet', name: 'Карта', current_name: 'Карта', default: true, confirmed: true }); assert.equal((await cloud(p)).data.ref.wallets.filter(w => w.def).length, 1);
});
t('просмотр: поиск и отчёты совпадают с расчётами приложения', async () => {
  const { t: k } = await ready(), s = await call(k, 'finance_search', { from: '2026-12-01', text: 'кафе' }); assert.deepEqual([s.found, s.totals.expense, s.operations[0].id], [1, 380, 'T2']); assert.equal((await call(k, 'finance_search', { min_amount: 60, limit: 1 })).operations.length, 1);
  assert.equal((await call(k, 'finance_report', { report: 'summary', period: '2026-12' })).expense, 430); assert.equal((await call(k, 'finance_report', { report: 'categories', period: '2026' })).categories[0].kind, 'Питание'); assert.equal((await call(k, 'finance_report', { report: 'months', period: 'all' })).months.length, 2);
  assert.equal((await call(k, 'finance_report', { report: 'wallets', period: '2026' })).wallets[0].opening, 9900); for (const r of ['parties', 'settlements']) assert.ok(!(await call(k, 'finance_report', { report: r })).error); assert.match((await call(k, 'finance_report', { report: 'summary', period: 'вчера' })).error, /Период/);
});
t('одновременно: пять записей и правка с телефона — ничего не потеряно', async () => {
  const { p, t: k } = await ready(), D = (await cloud(p)), phone = D.data; phone.ref.kinds[0].b = 1;
  const r = await Promise.all([...[1, 2, 3, 4].map(a => call(k, 'finance_add', { operations: [{ type: 'expense', amount: 100 + a, item: 'Такси' }] })), rpc(p.token, 'push_saves', { p_items: [{ key: 'finance_ref', value: C.serialize(phone).finance_ref, base: D.rev.finance_ref }] })]);
  assert.ok(r.slice(0, 4).every(x => x.status === 'saved'), JSON.stringify(r.slice(0, 4))); const now = (await cloud(p)).data; assert.equal(now.tx.length, 7); assert.equal(now.ref.kinds[0].b, 1);
});
t('повреждённый учёт не трогаем', async () => {
  const { p, t: k } = await ready(); S.sql(`update public.player_saves set value = '{' where key = 'finance_ref' and player_id = (select id from public.players where login = '${p.login}')`);
  assert.match((await call(k, 'finance_add', { operations: [{ type: 'expense', amount: 5 }] })).error, /не читается/); assert.equal(S.sql(`select value from public.player_saves where key = 'finance_ref' and player_id = (select id from public.players where login = '${p.login}')`), '{');
});

t('топливо и виды доходов', async () => {
  const { t: k } = await ready(); await call(k, 'finance_directory_save', { list: 'expense_item', name: 'Топливо', kind: 'Транспорт', confirmed: true });
  const add = async o => { const r = await call(k, 'finance_add', { confirmed: true, operations: [o] }); assert.equal(r.status, 'saved', JSON.stringify(r)); };
  await add({ type: 'expense', amount: 4000, item: 'Топливо', note: 'Бензин-50', date: '2026-11-05' }); await add({ type: 'accrual', amount: 9000, date: '2026-11-30' }); await add({ type: 'deduction', amount: 900, date: '2026-11-30' });
  const f = await call(k, 'finance_report', { report: 'fuel', period: '2026' }); assert.deepEqual([f.litres, f.price_per_litre, f.parts.length, f.by_fuel[0].fuel], [50, 80, 1, 'Бензин']); assert.equal((await call(k, 'finance_search', { item: 'Топливо' })).operations[0].litres, 50);
  const s = await call(k, 'finance_report', { report: 'summary', period: '2026-11' }); assert.deepEqual([s.accrued, s.deducted], [9000, 900]); assert.equal((await call(k, 'finance_report', { report: 'categories', period: '2026-11', direction: 'accrual' })).categories[0].total, 9000);
});
test('Соединение: статья по умолчанию остаётся одна, побеждает устройство', () => {
  const b = C.starter(), copy = () => structuredClone(b), m = copy(), c = copy(); m.ref.items[0].def = 1; c.ref.items[1].def = 1;
  assert.deepEqual(X.merge(b, m, c).ref.items.filter(x => x.def).map(x => x.id), [b.ref.items[0].id]);
  assert.deepEqual(X.merge(b, copy(), c).ref.items.filter(x => x.def).map(x => x.id), [b.ref.items[1].id]);
});
