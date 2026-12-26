/* Функция account: то, что нельзя доверить браузеру, — создание аккаунта и новый пароль от администратора.
 *   { action: 'register', login, password, name }             — любой посетитель, с ограничением по адресу
 *   { action: 'create', login, password, name, playerId? }    — администратор; playerId — выдать аккаунт прежнему игроку
 *   { action: 'password', playerId, password }                — администратор; игрок выходит на всех устройствах
 *   { action: 'forgot', login }                              — код для нового пароля в Telegram; ответ одинаков для любого логина
 *   { action: 'reset', login, code, password }               — новый пароль по коду; игрок выходит на всех устройствах
 *   { action: 'tg-code' }                                    — игрок меняет Telegram: код в прежний чат
 *   { action: 'tg-request', password, why }                  — прежнего чата нет: просьба администратору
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

/** Отправить код сразу, мимо очереди: в базе его нет. Ответа посетитель не ждёт — по времени не понять, есть ли такой логин. */
function sendCode(env, service, body) {
  const work = (async () => {
    const { data } = await service('/rest/v1/rpc/tg_token', 'POST', {}); if (!data?.token) return;
    const r = await fetch(`${env.TELEGRAM_API || 'https://api.telegram.org'}/bot${data.token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!r.ok) console.error('код не отправлен', r.status);
  })().catch(() => console.error('код не отправлен: нет связи'));                  // причину не пишем: в ней бывает адрес с токеном
  globalThis.EdgeRuntime?.waitUntil?.(work);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function telegram(b, { env, base, key, jwt, service, asCaller, ip }) {
  const db = async (fn, args) => { const r = await service('/rest/v1/rpc/' + fn, 'POST', args); if (!r.ok) { console.error(fn, r.status, r.data?.message); throw new Error(fn); } return r.data; };
  const login = String(b.login || '').trim().toLowerCase();
  if (b.action === 'forgot') {
    const r = await db('tg_reset_ask', { p_login: login, p_ip: ip });
    if (r.ok && r.send) sendCode(env, service, r.send);
    return r.ok ? { ok: true } : r;
  }
  if (b.action === 'reset') {
    const bad = badPassword(b.password, login); if (bad) return fail('BAD_PASSWORD', bad);
    const c = await db('tg_reset_check', { p_login: login, p_code: String(b.code || '').slice(0, 20), p_ip: ip });
    if (!c.ok) return c;
    const r = await service('/auth/v1/admin/users/' + c.uid, 'PUT', { password: b.password });
    await db('tg_reset_done', { p_id: c.id, p_ok: r.ok });
    if (!r.ok) return r.data?.error_code === 'weak_password' ? fail('BAD_PASSWORD', 'Этот пароль слишком простой') : fail('ERROR', 'Не удалось сменить пароль, попробуйте ещё раз');
    await wait(1100);                                                             // прежние пропуска гаснут с точностью до секунды: новый вход не должен попасть под них
    return { ok: true };
  }
  const me = await asCaller('telegram_state', {});
  if (!me.ok) return fail(me.data?.hint || 'AUTH_REQUIRED', me.data?.hint ? me.data.message : 'Войдите в аккаунт');
  const { playerId, login: mine } = me.data;
  if (b.action === 'tg-code') {
    const r = await db('tg_change_ask', { p_player: playerId });
    if (r.ok) sendCode(env, service, r.send);
    return r.ok ? { ok: true } : r;
  }
  if (!await db('tg_allow', { p_key: 'password:' + playerId, p_max: 10, p_minutes: 60 })) return fail('TOO_MANY', 'Слишком много попыток. Подождите час');
  const s = await call(base + '/auth/v1/token?grant_type=password', key, jwt, 'POST', { email: `${mine}@${DOMAIN}`, password: String(b.password || '') });
  if (!s.ok) return s.status === 400 ? fail('BAD_PASSWORD', 'Пароль не подошёл') : fail('ERROR', 'Сервер не ответил, попробуйте ещё раз');
  await call(base + '/auth/v1/logout?scope=local', key, s.data.access_token, 'POST', {});       // вход был только для проверки
  return db('tg_change_request', { p_player: playerId, p_why: String(b.why || '') });
}

async function run(req, env) {
  let b; try { b = await req.json(); } catch { return fail('INVALID', 'Пустой запрос'); }
  const base = env.SUPABASE_URL, key = secretKey(env), jwt = key.startsWith('eyJ') ? key : '';
  if (!base || !key) return fail('NOT_READY', 'Сервер не настроен');
  const service = (path, method, body) => call(base + path, key, jwt, method, body);
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
  /** От имени вызывающего: права проверяет сама база. */
  const asCaller = (fn, args) => call(`${base}/rest/v1/rpc/${fn}`, req.headers.get('apikey') || key, token, 'POST', args);

  const visitor = () => hashIp(req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '?').split(',')[0].trim(), key);
  if (['forgot', 'reset', 'tg-code', 'tg-request'].includes(b.action)) return telegram(b, { env, base, key, jwt, service, asCaller, ip: await visitor() });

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

  const ip = admin ? '' : await visitor();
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
