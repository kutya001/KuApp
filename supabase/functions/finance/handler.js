/* Функция finance: «Мой учёт» для Claude по протоколу MCP (Streamable HTTP, без состояния, ответы обычным JSON).
 *
 * Кто пришёл, решает база: пропуск внешнего приложения действует только в finance_pull / finance_commit / finance_log
 * (миграция 20261225000900), подпись пропуска проверяет Data API. Секретный ключ проекта здесь не нужен и не используется.
 * Без пропуска — ответ 401 с адресом описания, по нему Claude сам находит вход (connect.html).
 * Работает и в Deno (Supabase), и в Node (стенд tests/supabase-stack.mjs). Что умеет — tools.js. */
import { TOOLS, INSTRUCTIONS, run } from './tools.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'], MAX_BODY = 1000000;
const json = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

function publicKey(env) {
  if (env.SUPABASE_ANON_KEY) return env.SUPABASE_ANON_KEY;
  try { return JSON.parse(env.SUPABASE_PUBLISHABLE_KEYS).default; } catch { return ''; }
}
/** Что написано в пропуске. Подпись проверит база — здесь только отсеиваем явно не то. */
const claims = token => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))) || {}; } catch { return {}; } };
class NoAccess extends Error {}

/** Вызов функции базы от имени того, чей пропуск пришёл. */
const rpc = (env, token) => async (name, args = {}) => {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args), signal: AbortSignal.timeout(20000),
    headers: { apikey: publicKey(env), authorization: 'Bearer ' + token, 'content-type': 'application/json' } });
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (r.ok) return data;
  if (r.status === 401 || data?.hint === 'AUTH_REQUIRED') throw new NoAccess(data?.message);
  if (data?.code === 'P0001') throw Object.assign(new Error(data.message), { own: true });
  console.error(name, r.status, data?.code, data?.message); throw new Error('База не ответила');
};

async function answer(m, db) {
  const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), no = (code, message) => ({ jsonrpc: '2.0', id: m?.id ?? null, error: { code, message } });
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return m && m.jsonrpc === '2.0' && ('result' in m || 'error' in m) ? null : no(-32600, 'Invalid Request');
  if (m.id === undefined || m.id === null) return null;                    // уведомление: ответа не ждут
  switch (m.method) {
    case 'initialize':
      await db('finance_log', { p_limit: 1 });                             // пропуск ещё действует?
      return ok({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'kuapp-finance', title: 'Мой учёт — KuApp', version: '1.0.0' }, instructions: INSTRUCTIONS });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      if (!TOOLS.some(t => t.name === m.params?.name)) return no(-32602, 'Unknown tool');
      const text = (v, isError) => ok({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }], ...(isError ? { isError } : {}) });
      try { return text(await run(m.params.name, m.params.arguments || {}, db)); }
      catch (e) {
        if (e instanceof NoAccess) throw e;
        if (!e.own) console.error(m.params.name, e);
        return text(e.own ? e.message : 'Сервер учёта не справился. Запись могла не пройти: проверь finance_history, прежде чем повторять.', true);
      }
    }
    default: return no(-32601, 'Method not found');
  }
}

export async function handle(req, env) {
  const self = env.SUPABASE_URL + '/functions/v1/finance', meta = self + '/.well-known/oauth-protected-resource', url = new URL(req.url);
  if (req.method === 'GET' && url.pathname.endsWith('/.well-known/oauth-protected-resource'))
    return json(200, { resource: self, authorization_servers: [env.SUPABASE_URL + '/auth/v1'], bearer_methods_supported: ['header'], resource_name: 'Мой учёт — KuApp' });
  const enter = (why) => json(401, { error: why ? 'invalid_token' : 'unauthorized', error_description: why || 'Нужен вход в KuApp' }, { 'www-authenticate': `Bearer ${why ? 'error="invalid_token", ' : ''}resource_metadata="${meta}"` });
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') || '')?.[1];
  if (!token) return enter();
  if (!claims(token).client_id) return enter('this token was not issued to an external app');      // пропуск самого сайта здесь не нужен
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
  if (Number(req.headers.get('content-length')) > MAX_BODY) return json(413, { error: 'too_large' });
  let body; try { const t = await req.text(); if (t.length > MAX_BODY) return json(413, { error: 'too_large' }); body = JSON.parse(t); } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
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
