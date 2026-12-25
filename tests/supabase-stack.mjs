/* Локальный «Supabase» для проверок: временный Postgres с миграциями из supabase/migrations,
 * настоящий PostgREST (Data API), функция account и небольшой шлюз со входом по паролю. Он же раздаёт сайт.
 *
 *   node tests/supabase-stack.mjs [порт]      → http://127.0.0.1:8787, администратор: логин boss, пароль boss-password
 *
 * Нужны установленный PostgreSQL 16+ и бинарник PostgREST (переменная POSTGREST или postgrest в PATH):
 * https://github.com/PostgREST/postgrest/releases. Вход для внешних приложений (OAuth 2.1, как у Supabase Auth) — упрощённый, для функции finance. Realtime не поднимается — игры по сети идут на опросе. */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handle } from '../supabase/functions/account/handler.js';
import { handle as finance } from '../supabase/functions/finance/handler.js';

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

export async function startStack({ port = 0, testSql = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuapp-db-'));
  const root = process.getuid?.() === 0;                      // Postgres не запускается от root
  if (root) execFileSync('chown', ['postgres', dir]);
  const asPg = (cmd, args) => (root ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [cmd, ...args].map((a) => `'${a}'`).join(' ')], { cwd: dir, stdio: 'pipe' }) : execFileSync(cmd, args, { stdio: 'pipe' }));
  const data = path.join(dir, 'data');
  asPg(pgBin('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8', '--no-sync']);
  asPg(pgBin('pg_ctl'), ['-D', data, '-w', '-l', path.join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
  const psql = (args) => execFileSync('psql', ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', ...args], { stdio: 'pipe' }).toString().trim();
  const sql = (text) => psql(['-c', text]);

  let rest;
  const stop = async () => {
    server?.close(); server?.closeAllConnections?.(); rest?.kill();
    try { asPg(pgBin('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop']); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  };
  let server;
  try {
    psql(['-f', path.join(ROOT, 'supabase/tests/stub.sql')]);
    for (const f of fs.readdirSync(path.join(ROOT, 'supabase/migrations')).sort()) psql(['-1', '-f', path.join(ROOT, 'supabase/migrations', f)]);
    sql(`create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;`);

    const restPort = 20000 + Math.floor(Math.random() * 20000);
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
    const oauth = { clients: new Map(), asks: new Map(), codes: new Map(), grants: new Map() };
    const session = (uid, client) => {
      const now = Math.floor(Date.now() / 1000), token = crypto.randomUUID();
      const sid = sql(`insert into auth.sessions (user_id) values (${q(uid)}) returning id`).split('\n')[0]; refresh.set(token, { uid, sid, client });
      const user = { id: uid, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      return { access_token: jwt({ sub: uid, role: 'authenticated', aud: 'authenticated', session_id: sid, ...(client ? { client_id: client } : {}), iat: now, exp: now + 3600 }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: token, user };
    };
    const claims = (req) => { try { return JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')); } catch { return {}; } };
    /** OAuth 2.1 как у Supabase Auth: регистрация приложения, запрос согласия на connect.html, код с PKCE, список и отзыв доступов. */
    const oauthApi = (req, url, b, p) => {
      const bad = (e) => [400, { error: e }], me = () => { const c = claims(req); return c.sub && !c.client_id ? c.sub : null; };
      if (p === '/oauth/clients/register') { const id = crypto.randomUUID(); oauth.clients.set(id, { id, name: b.client_name, redirects: b.redirect_uris }); return [201, { ...b, client_id: id, token_endpoint_auth_method: 'none' }]; }
      if (p === '/oauth/authorize') {
        const q = Object.fromEntries(url.searchParams), c = oauth.clients.get(q.client_id); if (!c || !c.redirects.includes(q.redirect_uri) || q.code_challenge_method !== 'S256') return bad('invalid_request');
        const id = crypto.randomUUID(); oauth.asks.set(id, { ...q, client: c }); return [302, '', { location: `${stack.url}/connect.html?authorization_id=${id}` }];
      }
      if (p === '/oauth/token') {
        const f = Object.fromEntries(new URLSearchParams(b.raw));
        if (f.grant_type === 'refresh_token') { const s = refresh.get(f.refresh_token); refresh.delete(f.refresh_token); return s?.client && sql(`select 1 from auth.sessions where id = ${q(s.sid)}`) ? [200, session(s.uid, s.client)] : bad('invalid_grant'); }
        const c = oauth.codes.get(f.code); oauth.codes.delete(f.code);
        if (!c || c.redirect_uri !== f.redirect_uri || crypto.createHash('sha256').update(f.code_verifier || '').digest('base64url') !== c.code_challenge) return bad('invalid_grant');
        return [200, session(c.uid, c.client.id)];
      }
      if (p === '/user/oauth/grants') {
        const uid = me(); if (!uid) return [401, { msg: 'No token' }]; const mine = oauth.grants.get(uid) || oauth.grants.set(uid, new Map()).get(uid);
        if (req.method === 'GET') return [200, [...mine.values()]];
        const id = url.searchParams.get('client_id'); mine.delete(id); for (const [t, s] of refresh) if (s.uid === uid && s.client === id) { sql(`delete from auth.sessions where id = ${q(s.sid)}`); refresh.delete(t); } return [204, ''];
      }
      const m = /^\/oauth\/authorizations\/([\w-]+)(\/consent)?$/.exec(p), a = m && oauth.asks.get(m[1]), uid = me(); if (!a) return [404, { msg: 'authorization not found' }]; if (!uid) return [401, { msg: 'No token' }];
      const go = (o) => { const u = new URL(a.redirect_uri); for (const k in o) u.searchParams.set(k, o[k]); if (a.state) u.searchParams.set('state', a.state); return [200, { redirect_url: u.href }]; };
      if (!m[2]) return [200, { authorization_id: m[1], redirect_uri: a.redirect_uri, client: { id: a.client.id, name: a.client.name }, scope: a.scope || 'email', user: { id: uid } }];
      oauth.asks.delete(m[1]); if (b.action !== 'approve') return go({ error: 'access_denied' });
      const code = crypto.randomUUID(); oauth.codes.set(code, { ...a, uid }); if (!oauth.grants.has(uid)) oauth.grants.set(uid, new Map()); oauth.grants.get(uid).set(a.client.id, { client: { id: a.client.id, name: a.client.name }, scopes: ['email'], granted_at: new Date().toISOString() });
      return go({ code });
    };
    const authApi = (req, url, b) => {
      const p = url.pathname.slice(8), no = (status, error_code, msg) => [status, { code: status, error_code, msg }];
      if (/^\/(user\/)?oauth\//.test(p)) return oauthApi(req, url, b, p);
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
        return s && sql(`select 1 from auth.sessions where id = ${q(s.sid)}`) ? [200, session(s.uid, s.client)] : no(400, 'refresh_token_not_found', 'Invalid Refresh Token');
      }
      if (p === '/user') {
        const uid = claims(req).sub; if (!uid) return no(401, 'no_authorization', 'No token');
        if (req.method === 'PUT' && b.password) { if (passwords.get(uid) !== b.current_password) return no(400, 'current_password_invalid', 'Current password required'); passwords.set(uid, b.password); }      // как при включённой «Require current password»
        return [200, { id: uid, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }];
      }
      if (p === '/logout') return [204, ''];
      return no(404, 'not_found', p);
    };
    const state = { down: false, requests: [] };              // down: сервер «не отвечает» — для проверок без сети
    server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://x');
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-client-info, x-supabase-api-version', 'access-control-allow-methods': '*' };
      const send = (code, body, type = 'application/json') => { res.writeHead(code, { ...cors, 'content-type': type, 'cache-control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
      if (req.method === 'OPTIONS') return send(204, '');
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      if (testSql && url.pathname === '/__test/sql') { try { return send(200, sql(body.toString()), 'text/plain; charset=utf-8'); } catch (e) { return send(500, String(e.stderr || e), 'text/plain'); } }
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
      if (url.pathname === '/.well-known/oauth-authorization-server/auth/v1') { const a = stack.url + '/auth/v1'; return send(200, { issuer: a, authorization_endpoint: a + '/oauth/authorize', token_endpoint: a + '/oauth/token', registration_endpoint: a + '/oauth/clients/register', response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] }); }
      if (url.pathname.startsWith('/auth/v1/')) {
        const form = /urlencoded/.test(req.headers['content-type'] || ''), [code, out, head] = authApi(req, url, form ? { raw: body.toString() } : JSON.parse(body.length ? body : '{}'));
        if (head) { res.writeHead(code, { ...cors, ...head }); return res.end(); }
        return send(code, out);
      }
      if (/^\/functions\/v1\/finance(\/|$)/.test(url.pathname)) {
        const h = new Headers(); for (const k of ['authorization', 'content-type', 'accept', 'mcp-protocol-version']) if (req.headers[k]) h.set(k, req.headers[k]);
        const r = await finance(new Request(stack.url + url.pathname, { method: req.method, headers: h, body: req.method === 'POST' ? body : undefined }), { SUPABASE_URL: stack.url, SUPABASE_ANON_KEY: ANON_KEY });
        res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (url.pathname === '/functions/v1/account') {
        // адрес посетителя у каждого запроса свой, иначе проверки упрутся в ограничение регистраций
        const h = new Headers({ 'content-type': 'application/json', 'x-forwarded-for': req.headers['x-forwarded-for'] || crypto.randomUUID() });
        for (const k of ['apikey', 'authorization']) if (req.headers[k]) h.set(k, req.headers[k]);
        const r = await handle(new Request(stack.url + url.pathname, { method: 'POST', headers: h, body }), { SUPABASE_URL: stack.url, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
        return send(r.status, await r.text());
      }
      if (url.pathname === '/shared/js/config.js') return send(200, `window.KUAPP_CONFIG=${JSON.stringify({ supabaseUrl: stack.url, supabaseKey: ANON_KEY })};`, MIME.js);
      let file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)));
      if (file.endsWith('/')) file += 'index.html';
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'not found', 'text/plain');
      send(200, fs.readFileSync(file), MIME[path.extname(file).slice(1)] || 'application/octet-stream');
    });
    await new Promise((r) => server.listen(port, '127.0.0.1', r));
    const stack = { url: `http://127.0.0.1:${server.address().port}`, sql, state, stop, key: ANON_KEY };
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
