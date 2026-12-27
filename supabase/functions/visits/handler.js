/* Функция visits: визиты и заявки с резюме и визитки. Вызывается без входа, поэтому умеет только записывать:
 *   { t: 'open',  id, who, site, … } — визит;  { t: 'leave', id, sec, scroll, sections, acts, lang } — дополнить его;  { t: 'lead', id, visit, site, name, contact, message } — заявка
 * Тело — JSON с типом text/plain (так его шлёт и navigator.sendBeacon, предварительного запроса нет). Ответ: { ok: true } либо { ok: false, code, error }.
 * Адрес сайта в Origin легко подделать: это лишь отсев случайных. Защита — предел размера, проверка каждого поля, лимиты в базе, ловушка в форме.
 * IP — только из cf-connecting-ip: Cloudflare ставит его сам, а запрос с чужим значением отклоняет (проверено 27.12.2026). x-forwarded-for подделывается.
 * В журнал не попадает ни IP, ни содержимое. VISITS_ORIGINS — сайты через запятую, VISITS_GEO — сервис «место по IP»; обе нужны только стенду. */
import { agent } from './agent.js';

const MAX_BODY = 16384, SITES = ['resume', 'services'], ACTS = ['pdf', 'contact', 'whatsapp', 'telegram', 'phone', 'email', 'other'], LANGS = ['ru', 'kg', 'en'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS = { ORIGIN: 403, METHOD: 405, TOO_LARGE: 413, TOO_MANY: 429, ERROR: 503 };
const fail = (code, error, field) => ({ ok: false, code, error, ...(field ? { field } : {}) });

/** Строка для записи: без управляющих и невидимых знаков, не длиннее n. lines — сохранить переносы. */
export function clean(v, n, lines) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  let s = String(v).slice(0, n * 4 + 200).replace(/\r\n?/g, '\n').replace(/\p{Cs}/gu, '');
  s = lines ? s.replace(/[^\P{C}\n]/gu, '').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ').replace(/\p{C}/gu, '');
  return [...s.trim()].slice(0, n).join('').trim();
}
const int = (v, max) => Number.isFinite(+v) ? Math.min(max, Math.max(0, Math.round(+v))) : 0;
const uuid = (v) => typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null;
const list = (v, ok, n) => Array.isArray(v) ? [...new Set(v.slice(0, 60).filter((x) => typeof x === 'string' && ok(x)))].slice(0, n) : [];
/** Откуда пришли: без параметров адреса — в них бывает чужое личное. */
const referrer = (v) => { const s = clean(v, 1000); return /^(https?|android-app|ios-app):\/\//i.test(s) ? clean(s.replace(/[?#].*$/, ''), 300) : ''; };

function secretKey(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY;
  try { return JSON.parse(env.SUPABASE_SECRET_KEYS).default; } catch { return ''; }
}
async function rpc(env, fn, args) {
  const key = secretKey(env), r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args), signal: AbortSignal.timeout(8000),
    headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}) } });
  const text = await r.text(); if (!r.ok) throw new Error(`${fn}: ${r.status}`);      // текст ошибки базы может содержать присланное
  return text ? JSON.parse(text) : null;
}
/** Страна есть всегда — её называет Cloudflare; город и провайдер — ответ сервиса. Не ответил за 2,5 секунды — обойдёмся. */
async function place(env, ip, cc) {
  let country = ''; try { if (/^[A-Z]{2}$/.test(cc) && cc !== 'XX') country = new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) || ''; } catch {}
  if (country === cc) country = '';
  try {
    if (!ip) throw 0;
    const r = await fetch(`${env.VISITS_GEO || 'https://ipwho.is'}/${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(2500) }), d = await r.json();
    if (r.ok && d?.success === true) return { country: clean(d.country, 60) || country, city: clean(d.city, 80), isp: clean(d.connection?.isp || d.connection?.org, 120), save: true };
  } catch {}
  return { country, city: '', isp: '', save: false };
}

/** Тело не длиннее MAX_BODY байт: заголовку длины не верим, считаем сами. */
async function read(req) {
  if (+req.headers.get('content-length') > MAX_BODY) return null;
  const parts = []; let n = 0;
  if (req.body) for await (const c of req.body) { n += c.length; if (n > MAX_BODY) return null; parts.push(c); }
  const all = new Uint8Array(n); let at = 0; for (const c of parts) { all.set(c, at); at += c.length; }
  return new TextDecoder().decode(all);
}

async function open(b, env, req, ip) {
  const id = uuid(b.id); if (!id) return fail('INVALID', 'Нет номера визита', 'id');
  const ua = clean(req.headers.get('user-agent'), 400), a = agent(ua, b.touch === true);
  const r = await rpc(env, 'visit_open', { p_ip: ip, p_visit: { id, site: b.site, who: uuid(b.who), device: a.device, model: clean(a.model, 60), os: clean(a.os, 40), browser: clean(a.browser, 40), bot: a.bot || b.auto === true, ua,
    screen: typeof b.screen === 'string' && /^\d{2,5}x\d{2,5}$/.test(b.screen) ? b.screen : '', locale: clean(b.locale, 20), tz: clean(b.tz, 50), ref: referrer(b.ref), src: clean(b.src, 40), utm_source: clean(b.utm_source, 60), utm_medium: clean(b.utm_medium, 60), utm_campaign: clean(b.utm_campaign, 60),
    lang: LANGS.includes(b.lang) ? b.lang : '' } });
  if (!r.ok || r.again) return r.ok ? { ok: true } : r;
  const p = r.place || await place(env, ip, req.headers.get('cf-ipcountry') || '');
  // визит уже записан: сбой здесь не повод отвечать ошибкой
  const ready = () => rpc(env, 'visit_ready', { p_id: id, p_country: p.country, p_city: p.city, p_isp: p.isp, p_save: !!p.save });
  await ready().catch(ready).catch((e) => console.error('visits', e.message));
  return { ok: true };
}
async function leave(b, env, req, ip) {
  const id = uuid(b.id); if (!id) return fail('INVALID', 'Нет номера визита', 'id');
  return rpc(env, 'visit_leave', { p_id: id, p_ip: ip, p_sec: int(b.sec, 86400), p_scroll: int(b.scroll, 100), p_sections: list(b.sections, (x) => /^[a-z][a-z0-9-]{0,29}$/.test(x), 30), p_acts: list(b.acts, (x) => ACTS.includes(x), 10), p_lang: LANGS.includes(b.lang) ? b.lang : '' });
}
async function lead(b, env, req, ip) {
  const id = uuid(b.id), name = clean(b.name, 100), contact = clean(b.contact, 150);
  if (!id) return fail('INVALID', 'Нет номера заявки', 'id');
  if (b.website) return fail('SPAM', 'Заявка не принята');                 // поле-ловушка: человек его не видит. Отвечаем честно: вдруг его заполнил сам браузер
  if (!name) return fail('INVALID', 'Напишите имя', 'name');
  if (!contact) return fail('INVALID', 'Напишите, как с вами связаться', 'contact');
  return rpc(env, 'visit_lead', { p_ip: ip, p_lead: { id, site: b.site, name, contact, message: clean(b.message, 2000, true), src: clean(b.src, 40), visit: uuid(b.visit) } });
}
const DO = { open, leave, lead };

export async function handle(req, env) {
  const origin = req.headers.get('origin') || '', ours = (env.VISITS_ORIGINS || 'https://kutya001.github.io').split(',').includes(origin);
  const head = { ...(ours ? { 'access-control-allow-origin': origin } : {}), vary: 'Origin', 'cache-control': 'no-store' };
  const send = (o) => new Response(JSON.stringify(o), { status: o.ok ? 200 : STATUS[o.code] || 400, headers: { ...head, 'content-type': 'application/json; charset=utf-8', ...(o.code === 'TOO_MANY' ? { 'retry-after': '600' } : {}) } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
  if (req.method !== 'POST') return send(fail('METHOD', 'Только POST'));
  if (!ours) return send(fail('ORIGIN', 'Запрос не с нашего сайта'));
  try {
    const text = await read(req); if (text === null) return send(fail('TOO_LARGE', 'Слишком большой запрос'));
    let b = null; try { b = JSON.parse(text); } catch {}
    if (!b || typeof b !== 'object' || !Object.hasOwn(DO, b.t)) return send(fail('INVALID', 'Непонятный запрос'));
    if (b.t !== 'leave' && !SITES.includes(b.site)) return send(fail('INVALID', 'Неизвестный сайт', 'site'));
    return send(await DO[b.t](b, env, req, clean(req.headers.get('cf-connecting-ip'), 45)));
  } catch (e) { console.error('visits', e.message); return send(fail('ERROR', 'Не получилось записать. Попробуйте ещё раз')); }
}
