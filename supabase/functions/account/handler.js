/* Функция account: то, что нельзя доверить браузеру, — создание аккаунта и новый пароль от администратора.
 *   { action: 'register', login, password, name }             — любой посетитель, с ограничением по адресу
 *   { action: 'create', login, password, name, playerId? }    — администратор; playerId — выдать аккаунт прежнему игроку
 *   { action: 'password', playerId, password }                — администратор; игрок выходит на всех устройствах
 * Ответ всегда { ok: true, … } или { ok: false, code, error }. Без библиотек: холодный старт быстрее.
 * Работает и в Deno (Supabase), и в Node (стенд tests/supabase-stack.mjs). */

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' };
const DOMAIN = 'players.kuapp.invalid';
const fail = (code, error) => ({ ok: false, code, error });

function secretKey(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY;
  try { return JSON.parse(env.SUPABASE_SECRET_KEYS).default; } catch { return ''; }
}
async function call(url, key, token, method, body) {
  const headers = { apikey: key, 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetch(url, { method, headers, body: JSON.stringify(body) });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  return { ok: r.ok, status: r.status, data };
}
async function hashIp(ip, salt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
}
function badPassword(p, login) {
  if (typeof p !== 'string' || p.length < 8) return 'Пароль — не короче 8 знаков';
  if (new TextEncoder().encode(p).length > 72) return 'Пароль слишком длинный';
  if (p.toLowerCase() === String(login).toLowerCase()) return 'Пароль не должен совпадать с логином';
  if (/^(.)\1+$/.test(p) || /^(12345678|123456789|1234567890|password|qwertyui|qwerty123)$/i.test(p)) return 'Этот пароль слишком простой';
  return '';
}

async function run(req, env) {
  let b; try { b = await req.json(); } catch { return fail('INVALID', 'Пустой запрос'); }
  const base = env.SUPABASE_URL, key = secretKey(env), jwt = key.startsWith('eyJ') ? key : '';
  if (!base || !key) return fail('NOT_READY', 'Сервер не настроен');
  const service = (path, method, body) => call(base + path, key, jwt, method, body);
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
  /** От имени вызывающего: права проверяет сама база. */
  const asCaller = (fn, args) => call(`${base}/rest/v1/rpc/${fn}`, req.headers.get('apikey') || key, token, 'POST', args);

  const login = String(b.login || '').trim().toLowerCase(), admin = b.action === 'create' || b.action === 'password';
  if (!admin && b.action !== 'register') return fail('INVALID', 'Неизвестное действие');
  let target = null;
  if (admin) {
    if (!/^eyJ/.test(token)) return fail('AUTH_REQUIRED', 'Войдите в аккаунт');
    const r = await asCaller('admin_account', { p_id: b.playerId || null, p_action: b.action });
    if (!r.ok) return fail(r.data?.hint || 'FORBIDDEN', r.data?.message || 'Нужны права администратора');
    target = r.data;
  }
  const bad = badPassword(b.password, target?.login || login);
  if (bad) return fail('BAD_PASSWORD', bad);

  if (b.action === 'password') {
    if (!target.uid) return fail('NOT_FOUND', 'У игрока ещё нет аккаунта');
    const r = await service('/auth/v1/admin/users/' + target.uid, 'PUT', { password: b.password });
    if (!r.ok) return fail('ERROR', 'Не удалось сменить пароль');
    const out = await asCaller('admin_end_sessions', { p_id: b.playerId });
    return out.ok ? { ok: true } : fail('PARTIAL', 'Пароль изменён, но прежние устройства не отключились: ' + (out.data?.message || ''));
  }

  const ip = admin ? '' : await hashIp(req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '?').split(',')[0].trim(), key);
  const t = await service('/rest/v1/rpc/signup_begin', 'POST', { p_login: login, p_name: String(b.name || ''), p_ip: ip, p_player: b.playerId || null });
  if (!t.ok) { console.error('signup_begin', t.status, t.data?.message); return fail('ERROR', 'Сервер не ответил, попробуйте ещё раз'); }
  if (!t.data.ok) return t.data;
  const u = await service('/auth/v1/admin/users', 'POST', { email: `${login}@${DOMAIN}`, password: b.password, email_confirm: true, user_metadata: { ticket: t.data.ticket } });
  if (u.ok) return { ok: true, login };
  if (u.data?.error_code === 'email_exists') return fail('LOGIN_TAKEN', 'Такой логин уже занят');
  if (u.data?.error_code === 'weak_password') return fail('BAD_PASSWORD', 'Этот пароль слишком простой');
  console.error('createUser', u.status, u.data?.error_code, u.data?.msg);
  return fail('ERROR', 'Не удалось создать аккаунт, попробуйте ещё раз');
}

export async function handle(req, env) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let out;
  try { out = req.method === 'POST' ? await run(req, env) : fail('INVALID', 'Нужен POST'); }
  catch (e) { console.error(e); out = fail('ERROR', 'Ошибка сервера, попробуйте ещё раз'); }
  return new Response(JSON.stringify(out), { headers: { ...CORS, 'content-type': 'application/json' } });
}
