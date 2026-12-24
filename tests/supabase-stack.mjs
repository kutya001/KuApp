/* Локальный «Supabase» для проверок: временный Postgres с миграциями из supabase/migrations,
 * настоящий PostgREST (Data API) и небольшой шлюз с анонимным входом. Он же раздаёт сайт.
 *
 *   node tests/supabase-stack.mjs [порт]      → http://127.0.0.1:8787, коды: игрок player-code, админ admin-code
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

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECRET = 'local-test-secret-local-test-secret-1234';
export const CODES = { player: 'player-code', admin: 'admin-code' };
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', woff2: 'font/woff2', svg: 'image/svg+xml' };

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
export function jwt(claims) {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`;
  return `${body}.${crypto.createHmac('sha256', SECRET).update(body).digest('base64url')}`;
}
export const ANON_KEY = jwt({ role: 'anon', iss: 'local', exp: 4102444800 });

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
    sql(`create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
         select private.set_access_code('player','${CODES.player}'); select private.set_access_code('admin','${CODES.admin}');`);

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

    const refresh = new Map();
    const session = (uid) => {
      const now = Math.floor(Date.now() / 1000), token = crypto.randomUUID(); refresh.set(token, uid);
      const user = { id: uid, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      return { access_token: jwt({ sub: uid, role: 'authenticated', aud: 'authenticated', is_anonymous: true, iat: now, exp: now + 3600 }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: token, user };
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
      if (/^\/(rest|auth)\/v1\//.test(url.pathname)) {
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
      if (url.pathname === '/auth/v1/signup') { const uid = sql("insert into auth.users default values returning id").split('\n')[0]; return send(200, session(uid)); }
      if (url.pathname === '/auth/v1/token') {
        const uid = refresh.get(JSON.parse(body || '{}').refresh_token);
        return uid ? send(200, session(uid)) : send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      }
      if (url.pathname === '/auth/v1/logout') return send(204, '');
      if (url.pathname === '/shared/js/config.js') return send(200, `window.KUAPP_CONFIG=${JSON.stringify({ supabaseUrl: stack.url, supabaseKey: ANON_KEY })};`, MIME.js);
      let file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)));
      if (file.endsWith('/')) file += 'index.html';
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'not found', 'text/plain');
      send(200, fs.readFileSync(file), MIME[path.extname(file).slice(1)] || 'application/octet-stream');
    });
    await new Promise((r) => server.listen(port, '127.0.0.1', r));
    const stack = { url: `http://127.0.0.1:${server.address().port}`, sql, state, stop, key: ANON_KEY };
    return stack;
  } catch (e) { await stop(); throw new Error(e.stderr?.toString() || e.message); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const why = missing(); if (why) { console.error(why); process.exit(1); }
  const s = await startStack({ port: Number(process.argv[2]) || 8787, testSql: process.argv.includes('--test') });
  console.log(`KuApp: ${s.url}  ·  код игрока ${CODES.player}, код администратора ${CODES.admin}`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await s.stop(); process.exit(0); });
}
