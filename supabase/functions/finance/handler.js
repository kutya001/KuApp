/* Функция finance: «Мой учёт» и «Мой дневник» для Claude по протоколу MCP (Streamable HTTP, без состояния, ответы обычным JSON) и вход для него (OAuth 2.1).
 *
 * Снаружи всё это — адреса сайта (rewrites в vercel.json):
 *   /api/mcp                                  — сам сервер; без пропуска отвечает 401 с адресом описания, по нему Claude находит вход
 *   /.well-known/oauth-protected-resource     — кого спрашивать о доступе;  /.well-known/oauth-authorization-server — как получить доступ
 *   /connect.html                             — согласие игрока;  /api/oauth/register, /api/oauth/token — регистрация приложения и обмен кода
 * Коды и пропуска выдаёт и проверяет база (миграции 20261225000900 и 20261225001000). Секретный ключ проекта здесь не нужен и не используется.
 * Работает и в Deno (Supabase), и в Node (стенд tests/supabase-stack.mjs). Что умеет учёт — tools.js, дневник — diary.js.
 * Что из этого видно Claude, решают галочки владельца: права подключения finance и diary. */
import * as finance from './tools.js';
import * as diary from './diary.js';

const PARTS = { finance, diary }, NAMES = { finance: 'Мой учёт', diary: 'Мой дневник' };
const partOf = (tool) => Object.values(PARTS).find((p) => p.TOOLS.some((t) => t.name === tool));

const SITE = 'https://kuapp-mu.vercel.app';                                 // другой домен — переменная SITE_URL у функции
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'], MAX_BODY = 1000000;
const json = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

function publicKey(env) {
  if (env.SUPABASE_ANON_KEY) return env.SUPABASE_ANON_KEY;
  try { return JSON.parse(env.SUPABASE_PUBLISHABLE_KEYS).default; } catch { return ''; }
}
class NoAccess extends Error {}

/** Вызов функции базы. Право даёт пропуск p_token, ключ — публичный. */
const rpc = (env, token) => async (name, args = {}) => {
  if (token) args = { ...args, p_token: token }; const key = publicKey(env);
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args), signal: AbortSignal.timeout(20000),
    headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json' } });
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (r.ok) return data;
  if (r.status === 401 || data?.hint === 'AUTH_REQUIRED') throw new NoAccess(data?.message);
  if (data?.code === 'P0001') throw Object.assign(new Error(data.message), { own: true });
  console.error(name, r.status, data?.code, data?.message); throw new Error('База не ответила');
};

/** Описание для Claude по разрешённым разделам. */
function about(scope) {
  const no = Object.keys(PARTS).filter((k) => !scope.includes(k)).map((k) => `Раздел «${NAMES[k]}» не разрешён. Если пользователь просит о нём, скажи: отключить KuApp в настройках коннекторов, подключить заново и отметить «${NAMES[k]}».`);
  return [...scope.map((k) => PARTS[k].INSTRUCTIONS), ...no].join('\n\n');
}

async function answer(m, db) {
  const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), no = (code, message) => ({ jsonrpc: '2.0', id: m?.id ?? null, error: { code, message } });
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return m && m.jsonrpc === '2.0' && ('result' in m || 'error' in m) ? null : no(-32600, 'Invalid Request');
  if (m.id === undefined || m.id === null) return null;                    // уведомление: ответа не ждут
  switch (m.method) {
    case 'initialize': {
      const scope = (await db('connect_scope')).split(' ');                // заодно проверка, что пропуск ещё действует
      return ok({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'kuapp-finance', title: 'KuApp', version: '1.1.0' }, instructions: about(scope) });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: (await db('connect_scope')).split(' ').flatMap((k) => PARTS[k].TOOLS) });
    case 'tools/call': {
      const part = partOf(m.params?.name);
      if (!part) return no(-32602, 'Unknown tool');
      const text = (v, isError) => ok({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }], ...(isError ? { isError } : {}) });
      try { return text(await part.run(m.params.name, m.params.arguments || {}, db)); }
      catch (e) {
        if (e instanceof NoAccess) throw e;
        if (!e.own) console.error(m.params.name, e);
        return text(e.own ? e.message : `Сервер не справился. Запись могла не пройти: проверь ${part === diary ? 'diary' : 'finance'}_history, прежде чем повторять.`, true);
      }
    }
    default: return no(-32601, 'Method not found');
  }
}

/* ── Вход ── */
/** Куда можно вернуть ответ. То же правило — в базе: private.connect_target(). */
const target = (uri) => { try { const u = new URL(uri); return uri.length <= 500 && !u.hash && !u.username && (u.protocol === 'https:' && ['claude.ai', 'claude.com'].includes(u.host) && u.pathname.startsWith('/api/') || u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)); } catch { return false; } };
const encode = (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Регистрация ничего не хранит: номер приложения и есть его название с адресами. Подпись не нужна — назваться как угодно может любой,
 *  поэтому решает не название, а адрес возврата. */
function register(b) {
  const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris : [];
  if (!uris.length || uris.length > 5 || !uris.every((u) => typeof u === 'string' && target(u))) return json(400, { error: 'invalid_redirect_uri', error_description: 'KuApp connects only to Claude' });
  const name = String(b.client_name || 'Claude').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 60);
  return json(201, { client_id: encode({ n: name, r: uris }), client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
}
async function exchange(f, db, self) {
  const no = (error) => json(400, { error }), get = (k) => f.get(k) || '', kind = { authorization_code: 'c', refresh_token: 'r' }[get('grant_type')];
  if (!kind) return no('unsupported_grant_type');
  if (get('resource') && get('resource').replace(/\/$/, '') !== self) return no('invalid_target');
  const r = await db('connect_token', { p_kind: kind, p_token: get(kind === 'c' ? 'code' : 'refresh_token'), p_client: get('client_id'), p_redirect: get('redirect_uri'), p_verifier: get('code_verifier') });
  return r.access ? json(200, { access_token: r.access, token_type: 'Bearer', expires_in: r.expires, refresh_token: r.refresh, scope: r.scope }) : no(r.error);
}
async function read(req) {
  if (Number(req.headers.get('content-length')) > MAX_BODY) return null;
  const t = await req.text(); return t.length > MAX_BODY ? null : t;
}

export async function handle(req, env) {
  const site = (env.SITE_URL || SITE).replace(/\/+$/, ''), self = site + '/api/mcp', path = new URL(req.url).pathname, at = (p) => path.endsWith('/finance' + p);
  if (at('/meta/resource')) return json(200, { resource: self, authorization_servers: [site], bearer_methods_supported: ['header'], scopes_supported: Object.keys(PARTS), resource_name: 'KuApp' });
  if (at('/meta/server')) return json(200, { issuer: site, authorization_endpoint: site + '/connect.html', token_endpoint: site + '/api/oauth/token', registration_endpoint: site + '/api/oauth/register', scopes_supported: Object.keys(PARTS),
    response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], authorization_response_iss_parameter_supported: true });
  const oauth = at('/oauth/register') || at('/oauth/token');
  if (!oauth && !at('/mcp')) return json(404, { error: 'not_found' });
  if (oauth) {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
    const t = await read(req); if (t === null) return json(413, { error: 'too_large' });
    try { return at('/oauth/token') ? await exchange(new URLSearchParams(t), rpc(env), self) : register(JSON.parse(t)); }
    catch (e) { if (e instanceof SyntaxError) return json(400, { error: 'invalid_client_metadata' }); console.error(e); return json(503, { error: 'temporarily_unavailable' }); }
  }
  const enter = (why) => json(401, { error: why ? 'invalid_token' : 'unauthorized', error_description: why || 'Нужен вход в KuApp' }, { 'www-authenticate': `Bearer ${why ? 'error="invalid_token", ' : ''}resource_metadata="${site}/.well-known/oauth-protected-resource/api/mcp"` });
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') || '')?.[1];
  if (!token) return enter();
  if (!/^kua_[0-9a-f]{64}$/.test(token)) return enter('unknown token');
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
  const t = await read(req); if (t === null) return json(413, { error: 'too_large' });
  let body; try { body = JSON.parse(t); } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  const db = rpc(env, token);
  try {
    if (!Array.isArray(body)) { const out = await answer(body, db); return out ? json(200, out) : json(202, null); }
    if (!body.length || body.length > 20) return json(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    const out = []; for (const m of body) { const a = await answer(m, db); if (a) out.push(a); }
    return out.length ? json(200, out) : json(202, null);
  } catch (e) {
    if (e instanceof NoAccess) return enter('access is not granted or was revoked');
    console.error(e); return json(500, { jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32603, message: 'Internal error' } });
  }
}
