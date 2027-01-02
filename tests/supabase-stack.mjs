/* Локальный «Supabase» для проверок: временный Postgres с миграциями из supabase/migrations,
 * настоящий PostgREST (Data API), функция account и небольшой шлюз со входом по паролю. Он же раздаёт сайт.
 *
 *   node tests/supabase-stack.mjs [порт]      → http://127.0.0.1:8787, администратор: логин boss, пароль boss-password
 *
 * Нужны установленный PostgreSQL 16+ и бинарник PostgREST (переменная POSTGREST или postgrest в PATH):
 * https://github.com/PostgREST/postgrest/releases. Realtime не поднимается — игры по сети идут на опросе. */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handle } from '../supabase/functions/account/handler.js';
import { handle as finance } from '../supabase/functions/finance/handler.js';
import { handle as telegram } from '../supabase/functions/telegram/handler.js';
import { handle as visits } from '../supabase/functions/visits/handler.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECRET = 'local-test-secret-local-test-secret-1234';
export const ADMIN = { login: 'boss', password: 'boss-password', name: 'Админ' };
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', woff2: 'font/woff2', svg: 'image/svg+xml' };

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
export function jwt(claims) {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`;
  return `${body}.${crypto.createHmac('sha256', SECRET).update(body).digest('base64url')}`;
}
export const ANON_KEY = jwt({ role: 'anon', iss: 'local', exp: 4102444800 });
const SERVICE_KEY = jwt({ role: 'service_role', iss: 'local', exp: 4102444800 });

function pgBin(name) {
  const dirs = fs.existsSync('/usr/lib/postgresql') ? fs.readdirSync('/usr/lib/postgresql').sort((a, b) => b - a).map((v) => `/usr/lib/postgresql/${v}/bin`) : [];
  return dirs.map((d) => path.join(d, name)).find((p) => fs.existsSync(p)) || name;
}
const which = (cmd) => spawnSync('sh', ['-c', `command -v "${cmd}"`]).stdout?.toString().trim();
/** Чего не хватает для запуска; пустая строка — всё есть. */
export function missing() {
  if (!which(pgBin('initdb'))) return 'нет PostgreSQL (initdb)';
  if (!which(process.env.POSTGREST || 'postgrest')) return 'нет PostgREST (переменная POSTGREST)';
  return '';
}

const REWRITES = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).rewrites.map((w) => ({ re: new RegExp('^' + w.source.replace(/\./g, '\\.').replace(':path*', '(.*)').replace(':id', '') + '$'), to: w.destination }));

/** Поддельный Telegram: помнит вебхук и сообщения, «люди» пишут ему через stack.tg.say и tap. */
function fakeTelegram() {
  const bots = new Map([['12345678:' + 'A'.repeat(35), { id: 12345678, username: 'kuapp_test_bot' }], ['87654321:' + 'B'.repeat(35), { id: 87654321, username: 'kuapp_second_bot' }]]);
  const T = { token: [...bots.keys()][0], token2: [...bots.keys()][1], sent: [], calls: [], hooks: new Map(), fail: null, next: 1, updates: 1000 };
  /** fail(method, body) может вернуть { code, retry } или 'drop' — тогда Telegram «ломается». */
  T.answer = (path, body) => {
    const [, token, method] = /^\/bot([^/]+)\/(\w+)$/.exec(path) || [], bot = bots.get(token); T.calls.push(method);
    const bad = T.fail?.(method, body); if (bad === 'drop') return null;
    if (bad) return [bad.code, { ok: false, error_code: bad.code, description: 'fail', parameters: bad.retry ? { retry_after: bad.retry } : undefined }];
    if (!bot) return [401, { ok: false, error_code: 401, description: 'Unauthorized' }];
    const ok = (result) => [200, { ok: true, result }];
    if (method === 'getMe') return ok({ id: bot.id, is_bot: true, first_name: 'KuApp', username: bot.username });
    if (method === 'setWebhook') { T.hooks.set(bot.id, { url: body.url, secret: body.secret_token }); T.live = bot.id; return ok(true); }
    if (method === 'deleteWebhook') { T.hooks.delete(bot.id); return ok(true); }
    if (method === 'getWebhookInfo') return ok({ url: T.hooks.get(bot.id)?.url || '' });
    if (method === 'sendMessage') { const m = { id: T.next++, chat: body.chat_id, text: body.text, keys: (body.reply_markup?.inline_keyboard || []).flat(), body }; T.sent.push(m); return ok({ message_id: m.id }); }
    if (method === 'editMessageText') { const m = T.sent.find((x) => x.id === body.message_id && x.chat === body.chat_id); if (m) Object.assign(m, { text: body.text, keys: (body.reply_markup?.inline_keyboard || []).flat() }); return ok(true); }
    return ok(true);
  };
  T.update = async (u, secret) => { const h = T.hooks.get(T.live); if (!h) return 0; return (await fetch(h.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret ?? h.secret }, body: JSON.stringify({ update_id: T.updates++, ...u }) })).status; };
  const from = (id) => ({ id, is_bot: false, first_name: 'Чат', last_name: String(id) });
  T.say = (id, text) => T.update({ message: { message_id: T.next++, from: from(id), chat: { id, type: 'private' }, text } });
  T.of = (id) => T.sent.filter((m) => m.chat === id);
  T.last = (id) => T.of(id).at(-1);
  T.tap = (id, label) => { const m = T.of(id).findLast((x) => x.keys.some((k) => k.text === label && k.callback_data)); if (!m) throw new Error('нет кнопки ' + label); return T.update({ callback_query: { id: 'q' + T.updates, from: from(id), message: { message_id: m.id, chat: { id, type: 'private' } }, data: m.keys.find((k) => k.text === label).callback_data } }); };
  return T;
}

/** until — начало имени миграции: её и следующие накатит stack.migrate(), чтобы проверить переход с уже работающей базы. */
export async function startStack({ port = 0, testSql = false, until = '~' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuapp-db-'));
  const root = process.getuid?.() === 0;                      // Postgres не запускается от root
  if (root) execFileSync('chown', ['postgres', dir]);
  const asPg = (cmd, args) => (root ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [cmd, ...args].map((a) => `'${a}'`).join(' ')], { cwd: dir, stdio: 'pipe' }) : execFileSync(cmd, args, { stdio: 'pipe' }));
  const data = path.join(dir, 'data');
  asPg(pgBin('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8', '--no-sync']);
  asPg(pgBin('pg_ctl'), ['-D', data, '-w', '-l', path.join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
  const psql = (args) => execFileSync('psql', ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', ...args], { stdio: 'pipe' }).toString().trim();
  const sql = (text) => psql(['-c', text]);

  let rest, migrate;
  const stop = async () => {
    server?.close(); server?.closeAllConnections?.(); rest?.kill();
    try { asPg(pgBin('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop']); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  };
  let server;
  try {
    psql(['-f', path.join(ROOT, 'supabase/tests/stub.sql')]);
    const files = fs.readdirSync(path.join(ROOT, 'supabase/migrations')).sort(), run = (list) => { for (const f of list) psql(['-1', '-f', path.join(ROOT, 'supabase/migrations', f)]); };
    run(files.filter((f) => f < until));
    migrate = () => { run(files.filter((f) => f >= until)); sql("notify pgrst, 'reload schema'"); };
    sql(`create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;`);

    const restPort = await new Promise((ok, no) => { const n = http.createServer(); n.once('error', no); n.listen(0, '127.0.0.1', () => { const { port } = n.address(); n.close(() => ok(port)); }); });      // свободный порт выдаёт система: случайный мог быть занят
    rest = spawn(process.env.POSTGREST || 'postgrest', [], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env,
      PGRST_DB_URI: `postgres://authenticator@/postgres?host=${encodeURIComponent(dir)}`, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon',
      PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: String(restPort), PGRST_SERVER_HOST: '127.0.0.1', PGRST_DB_MAX_ROWS: '10000' } });
    let log = ''; rest.stderr.on('data', (d) => { log += d; });
    for (let i = 0; ; i++) {
      if ((await fetch(`http://127.0.0.1:${restPort}/`).catch(() => null))?.ok) break;
      if (i > 100) throw new Error('PostgREST не запустился: ' + log.slice(-500));
      await new Promise((r) => setTimeout(r, 100));
    }

    // Вход по паролю — как у Supabase Auth: пользователи и сессии в базе, пароли — в памяти стенда
    const refresh = new Map(), passwords = new Map();
    const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
    const session = (uid) => {
      const now = Math.floor(Date.now() / 1000), token = crypto.randomUUID();
      const sid = sql(`insert into auth.sessions (user_id) values (${q(uid)}) returning id`).split('\n')[0]; refresh.set(token, { uid, sid });
      const user = { id: uid, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      return { access_token: jwt({ sub: uid, role: 'authenticated', aud: 'authenticated', session_id: sid, iat: now, exp: now + 3600 }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: token, user };
    };
    const claims = (req) => { try { return JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')); } catch { return {}; } };
    const authApi = (req, url, b) => {
      const p = url.pathname.slice(8), no = (status, error_code, msg) => [status, { code: status, error_code, msg }];
      if (p.startsWith('/admin/users')) {
        if (claims(req).role !== 'service_role') return no(403, 'not_admin', 'User not allowed');
        const id = p.slice(13);
        if (id) { passwords.set(id, b.password); return [200, { id }]; }
        if (sql(`select 1 from auth.users where email = ${q(b.email)}`)) return no(422, 'email_exists', 'A user with this email address has already been registered');
        try { const uid = sql(`insert into auth.users (email, raw_user_meta_data) values (${q(b.email)}, ${q(JSON.stringify(b.user_metadata || {}))}) returning id`).split('\n')[0]; passwords.set(uid, b.password); return [200, { id: uid }]; }
        catch { return no(500, 'unexpected_failure', 'Database error creating new user'); }
      }
      if (p === '/signup') { try { sql(`insert into auth.users (email, raw_user_meta_data) values (${q(b.email || '')}, ${q(JSON.stringify(b.data || {}))})`); return [200, {}]; } catch { return no(500, 'unexpected_failure', 'Database error saving new user'); } }
      if (p === '/token' && url.searchParams.get('grant_type') === 'password') {
        const uid = sql(`select id from auth.users where email = ${q(b.email)}`);
        return uid && passwords.get(uid) === b.password ? [200, session(uid)] : no(400, 'invalid_credentials', 'Invalid login credentials');
      }
      if (p === '/token') {
        const s = refresh.get(b.refresh_token); refresh.delete(b.refresh_token);
        return s && sql(`select 1 from auth.sessions where id = ${q(s.sid)}`) ? [200, session(s.uid)] : no(400, 'refresh_token_not_found', 'Invalid Refresh Token');
      }
      if (p === '/user') {
        const uid = claims(req).sub; if (!uid) return no(401, 'no_authorization', 'No token');
        if (req.method === 'PUT' && b.password) passwords.set(uid, b.password);
        return [200, { id: uid, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }];
      }
      if (p === '/logout') return [204, ''];
      return no(404, 'not_found', p);
    };
    const T = fakeTelegram(), ENV = () => ({ SUPABASE_URL: stack.url, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, SITE_URL: stack.url, TELEGRAM_API: stack.url + '/__tg' });
    const state = { down: false, requests: [], geo: { mode: '', asked: [] } };              // down: сервер «не отвечает» — для проверок без сети
    server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://x');
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-client-info, x-supabase-api-version', 'access-control-allow-methods': '*' };
      const send = (code, body, type = 'application/json') => { res.writeHead(code, { ...cors, 'content-type': type, 'cache-control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
      if (req.method === 'OPTIONS' && url.pathname !== '/functions/v1/visits') return send(204, '');
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      if (testSql && url.pathname === '/__test/sql') { try { return send(200, sql(body.toString()), 'text/plain; charset=utf-8'); } catch (e) { return send(500, String(e.stderr || e), 'text/plain'); } }
      // адреса сайта, которые Vercel передаёт функции, — из самого vercel.json
      for (const w of REWRITES) { const m = w.re.exec(url.pathname); if (m) { url.pathname = new URL(w.to.replace(':path*', m[1] || ''), 'http://x').pathname; break; } }
      if (/^\/(rest|auth|functions)\/v1\//.test(url.pathname)) {
        state.requests.push(req.method + ' ' + url.pathname);
        if (state.down) return req.socket.destroy();
      }
      if (url.pathname.startsWith('/rest/v1/')) {
        const headers = { ...req.headers }; delete headers.host; delete headers['content-length']; delete headers.connection; delete headers['accept-encoding'];
        if (!headers.authorization) headers.authorization = 'Bearer ' + (headers.apikey || ANON_KEY);
        const r = await fetch(`http://127.0.0.1:${restPort}${url.pathname.slice(8)}${url.search}`, { method: req.method, headers, body: body.length ? body : undefined }).catch((e) => e);
        if (r instanceof Error) return send(502, { message: String(r) });
        const out = Buffer.from(await r.arrayBuffer());
        const h = { ...cors }; for (const k of ['content-type', 'content-range']) if (r.headers.get(k)) h[k] = r.headers.get(k);
        res.writeHead(r.status, h); return res.end(out);
      }
      if (url.pathname.startsWith('/auth/v1/')) { const [code, out] = authApi(req, url, JSON.parse(body.length ? body : '{}')); return send(code, out); }
      if (url.pathname.startsWith('/functions/v1/finance/')) {
        const h = new Headers(); for (const k of ['authorization', 'content-type', 'accept', 'mcp-protocol-version']) if (req.headers[k]) h.set(k, req.headers[k]);
        const r = await finance(new Request(stack.url + url.pathname, { method: req.method, headers: h, body: req.method === 'POST' ? body : undefined }), { SUPABASE_URL: stack.url, SUPABASE_ANON_KEY: ANON_KEY, SITE_URL: stack.url });
        res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (url.pathname === '/functions/v1/account') {
        // адрес посетителя у каждого запроса свой, иначе проверки упрутся в ограничение регистраций
        const h = new Headers({ 'content-type': 'application/json', 'x-forwarded-for': req.headers['x-forwarded-for'] || crypto.randomUUID() });
        for (const k of ['apikey', 'authorization']) if (req.headers[k]) h.set(k, req.headers[k]);
        const r = await handle(new Request(stack.url + url.pathname, { method: 'POST', headers: h, body }), ENV());
        return send(r.status, await r.text());
      }
      if (url.pathname.startsWith('/__tg/')) {
        const out = T.answer(url.pathname.slice(5), JSON.parse(body.length ? body : '{}')); return out ? send(...out) : req.socket.destroy();
      }
      // браузерным проверкам: написать боту, нажать кнопку, прочитать сообщения, разослать очередь
      if (testSql && url.pathname === '/__test/tg') {
        const b = JSON.parse(body); if ('fail' in b) T.fail = b.fail ? () => ({ code: b.fail }) : null; if (b.do === 'say') await T.say(b.chat, b.text); if (b.do === 'tap') await T.tap(b.chat, b.label); if (b.do === 'flush') await stack.flush();
        return send(200, { sent: b.chat ? T.of(b.chat) : T.sent, token: T.token });
      }
      if (url.pathname === '/functions/v1/visits') {
        // Cloudflare стенда: адрес и страну ставит «он», поэтому проверкам верим через x-test-*
        const h = new Headers(); for (const k of ['origin', 'user-agent', 'content-type', 'x-forwarded-for']) if (req.headers[k]) h.set(k, req.headers[k]);
        h.set('cf-connecting-ip', req.headers['x-test-ip'] || '203.0.113.5'); h.set('cf-ipcountry', req.headers['x-test-cc'] || 'KG');
        const r = await visits(new Request(stack.url + url.pathname, { method: req.method, headers: h, body: req.method === 'POST' ? body : undefined }), { ...ENV(), VISITS_ORIGINS: 'https://kutya001.github.io,' + stack.url + (process.env.VISITS_ORIGINS ? ',' + process.env.VISITS_ORIGINS : ''), VISITS_GEO: stack.url + '/__geo' });
        res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (url.pathname.startsWith('/__geo/')) {                                      // сервис «место по IP»: geo = 'drop' — не отвечает
        const ip = decodeURIComponent(url.pathname.slice(7)); state.geo.asked.push(ip); if (state.geo.mode === 'drop') return req.socket.destroy(); if (state.geo.mode === 'bad') return send(200, { success: false, message: 'limit' });
        return send(200, { success: true, ip, country: 'Kyrgyzstan', city: 'Bishkek', connection: { isp: 'Test Telecom', org: 'Test' } });
      }
      if (url.pathname.startsWith('/functions/v1/telegram')) {
        const h = new Headers(); for (const k of ['authorization', 'apikey', 'content-type', 'x-telegram-bot-api-secret-token', 'x-flush-secret']) if (req.headers[k]) h.set(k, req.headers[k]);
        const r = await telegram(new Request(stack.url + url.pathname, { method: req.method, headers: h, body: req.method === 'POST' ? body : undefined }), ENV());
        return send(r.status, await r.text());
      }
      if (url.pathname === '/shared/js/config.js') return send(200, `window.KUAPP_CONFIG=${JSON.stringify({ supabaseUrl: stack.url, supabaseKey: ANON_KEY })};`, MIME.js);
      let file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)));
      if (file.endsWith('/')) file += 'index.html';
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'not found', 'text/plain');
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || ''), data = fs.readFileSync(file);
      if (range) { const a = +range[1], b = Math.min(+range[2], data.length - 1); res.writeHead(206, { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${a}-${b}/${data.length}`, 'Accept-Ranges': 'bytes' }); return res.end(data.subarray(a, b + 1)); }      // докачка голоса, как на Vercel
      send(200, data, MIME[path.extname(file).slice(1)] || 'application/octet-stream');
    });
    await new Promise((r) => server.listen(port, '127.0.0.1', r));
    const stack = { url: `http://127.0.0.1:${server.address().port}`, sql, state, stop, migrate, key: ANON_KEY, tg: T, async flush(secret = sql("select decrypted_secret from vault.decrypted_secrets where name = 'telegram_flush'")) {
      return (await fetch(stack.url + '/functions/v1/telegram/flush', { method: 'POST', headers: { 'x-flush-secret': secret }, body: '{}' })).status;
    } };
    const boss = await (await fetch(stack.url + '/functions/v1/account', { method: 'POST', body: JSON.stringify({ action: 'register', ...ADMIN }) })).json();
    if (!boss.ok) throw new Error('Администратор не создан: ' + boss.error);
    sql(`update public.players set role = 'admin' where login = '${ADMIN.login}'; truncate public.app_events`);
    return stack;
  } catch (e) { await stop(); throw new Error(e.stderr?.toString() || e.message); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const why = missing(); if (why) { console.error(why); process.exit(1); }
  const s = await startStack({ port: Number(process.argv[2]) || 8787, testSql: process.argv.includes('--test') });
  console.log(`KuApp: ${s.url}  ·  администратор: ${ADMIN.login} / ${ADMIN.password}`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await s.stop(); process.exit(0); });
}
