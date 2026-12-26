/* Функция telegram: связь базы с ботом. Решает всё база (миграция 20261226001600), здесь только запросы туда и обратно.
 *   POST /hook   — сообщения от Telegram; заголовок X-Telegram-Bot-Api-Secret-Token сверяет база
 *   POST /flush  — раз в минуту по расписанию: очередь сообщений, напоминания, проверка связи; секрет — в x-flush-secret
 *   POST /setup  — администратор: { action: 'connect', token } | { action: 'disconnect' } | { action: 'test' }
 * Токен бота стоит в адресе каждого запроса к Telegram, поэтому ошибки fetch никогда не пишутся в журнал и не отдаются наружу.
 * Без библиотек; работает и в Deno, и в Node (стенд). TELEGRAM_API — адрес Telegram, SITE_URL — адрес сайта для кнопок. */

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' };
const SITE = 'https://kuapp-mu.vercel.app', PORTION = 25, MAX_BODY = 200000;
const fail = (code, error) => ({ ok: false, code, error });
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });

function secretKey(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY;
  try { return JSON.parse(env.SUPABASE_SECRET_KEYS).default; } catch { return ''; }
}
async function rpc(env, fn, args = {}, as) {
  const key = secretKey(env), token = as ? as.token : key.startsWith('eyJ') ? key : '';
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args), signal: AbortSignal.timeout(20000),
    headers: { apikey: as?.apikey || key, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (r.ok) return data;
  throw Object.assign(new Error(`${fn}: ${data?.message || r.status}`), { hint: data?.hint, own: data?.code === 'P0001', text: data?.message });
}
/** Запрос к Telegram. Нет ответа — code 0. Причину не сохраняем: в ней бывает адрес с токеном. */
async function tg(env, token, method, body = {}) {
  try {
    const r = await fetch(`${env.TELEGRAM_API || 'https://api.telegram.org'}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    const d = await r.json().catch(() => null);
    return d?.ok ? { ok: true, result: d.result } : { ok: false, code: d?.error_code || (r.status < 400 ? 0 : r.status), retry: d?.parameters?.retry_after };
  } catch { return { ok: false, code: 0 }; }
}

/** Разослать очередь. Два одновременных вызова не мешают друг другу: строки делит база. */
async function flush(env) {
  for (let i = 0, checked = false; i < 4; i++) {
    const c = await rpc(env, 'tg_claim', { p_limit: PORTION });
    if (c.check && !checked) {
      checked = true;
      const r = await tg(env, c.token, 'getWebhookInfo'), ours = r.ok && r.result?.url === c.hook;
      await rpc(env, 'tg_health', { p_epoch: c.epoch, p_ok: ours, p_code: r.ok ? 409 : r.code });
      if (ours && !c.rows.length) continue;                                       // бот ожил: очередь можно слать сразу
    }
    if (!c.rows.length) return;
    const done = []; let stop = null;
    for (const m of c.rows) {
      const r = stop || await tg(env, c.token, m.method, m.body);
      done.push({ id: m.id, ok: r.ok, message_id: Number(r.result?.message_id) || null, code: r.code ?? null, retry: r.retry ?? null });
      if (!r.ok && [401, 404, 429].includes(r.code)) stop = r;                    // дальше слать нельзя: остаток вернётся в очередь
    }
    await rpc(env, 'tg_done', { p_epoch: c.epoch, p_results: done });
    if (stop || c.rows.length < PORTION) return;
  }
}

async function hook(req, env) {
  const text = await req.text(); let b = null;
  try { b = text.length <= MAX_BODY ? JSON.parse(text) : null; } catch {}
  if (!b || typeof b !== 'object') return json(400, { ok: false });
  const r = await rpc(env, 'tg_hook', { p_secret: req.headers.get('x-telegram-bot-api-secret-token') || '', p_update: b });
  if (!r.ok) return json(401, { ok: false });
  if (r.calls.length) { const { token } = await rpc(env, 'tg_token'); for (const c of r.calls) await tg(env, token, c.method, c.body); }
  await flush(env).catch((e) => console.error('flush', e.message));               // не вышло — разошлёт расписание
  return json(200, { ok: true });
}

async function connect(env, b, admin) {
  const token = String(b.token || '').trim();
  const bad = fail('BAD_TOKEN', 'Telegram не принял этот токен. Скопируйте его у @BotFather целиком, вместе с цифрами до двоеточия.');
  if (!/^\d{5,20}:[\w-]{30,100}$/.test(token)) return bad;
  const me = await tg(env, token, 'getMe');
  if (!me.ok) return [400, 401, 404].includes(me.code) ? bad : fail('ERROR', 'Telegram сейчас не отвечает. Попробуйте ещё раз');
  if (!me.result?.is_bot || !me.result.username) return bad;
  const old = await rpc(env, 'tg_token'), secret = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join(''), url = env.SUPABASE_URL + '/functions/v1/telegram';
  const set = await tg(env, token, 'setWebhook', { url: url + '/hook', secret_token: secret, allowed_updates: ['message', 'callback_query', 'my_chat_member'], drop_pending_updates: true, max_connections: 10 });
  if (!set.ok) return fail('ERROR', 'Telegram не дал подключить бота. Попробуйте ещё раз');
  await rpc(env, 'tg_connect', { p_admin: admin.me, p_token: token, p_bot_id: me.result.id, p_bot: me.result.username, p_title: me.result.first_name || '', p_hook: secret, p_url: url, p_site: env.SITE_URL || SITE });
  if (old.token && old.status !== 'off' && old.bot_id !== me.result.id) await tg(env, old.token, 'deleteWebhook');
  await tg(env, token, 'setMyCommands', { commands: [{ command: 'reminders', description: 'Что я присылаю' }, { command: 'stop', description: 'Выключить напоминания и приглашения' }, { command: 'start', description: 'Включить снова' }] });
  return { ok: true, bot: me.result.username };
}

async function setup(req, env) {
  let b; try { b = await req.json(); } catch { return fail('INVALID', 'Пустой запрос'); }
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
  if (!/^eyJ/.test(token)) return fail('AUTH_REQUIRED', 'Войдите в аккаунт');
  let admin; try { admin = await rpc(env, 'admin_telegram', {}, { token, apikey: req.headers.get('apikey') }); }
  catch (e) { return fail(e.hint || 'FORBIDDEN', e.own ? e.text : 'Нужны права администратора'); }
  if (b.action === 'connect') return connect(env, b, admin);
  if (b.action === 'disconnect') {
    const old = await rpc(env, 'tg_token'); await rpc(env, 'tg_disconnect', { p_admin: admin.me });
    if (old.token && old.status !== 'off') await tg(env, old.token, 'deleteWebhook');
    return { ok: true };
  }
  if (b.action === 'test') {
    if (!await rpc(env, 'tg_test', { p_admin: admin.me })) return fail('NOT_LINKED', 'Сначала привяжите свой Telegram');
    await flush(env); return { ok: true };
  }
  return fail('INVALID', 'Неизвестное действие');
}

export async function handle(req, env) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const path = new URL(req.url).pathname;
  if (req.method !== 'POST') return json(405, { ok: false });
  try {
    if (path.endsWith('/hook')) return await hook(req, env);
    if (path.endsWith('/setup')) return json(200, await setup(req, env));
    if (path.endsWith('/flush')) {
      if (!await rpc(env, 'tg_flush_ok', { p_secret: req.headers.get('x-flush-secret') || '' })) return json(401, { ok: false });
      await flush(env); return json(200, { ok: true });
    }
    return json(404, { ok: false });
  } catch (e) { console.error('telegram', e.message); return json(path.endsWith('/setup') ? 200 : 500, fail('ERROR', 'Ошибка сервера, попробуйте ещё раз')); }
}
