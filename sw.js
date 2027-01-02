// sw.js — Service Worker
// Свои файлы: «кэш сразу, обновление в фоне» — приложение открывается мгновенно и работает без сети,
// свежая версия подтягивается к следующему запуску. Запросы к Supabase не перехватываются.
// При сборке (scripts/build.mjs) VERSION заменяется отпечатком содержимого: новая выкладка — новый кэш.

const VERSION = 'dev-43';
const CACHE_NAME = 'app-' + VERSION;
importScripts('./platform/js/share.js');      // приём «Поделиться» (KuShare)

// Страницы, которые кэшируются при установке вместе со всеми своими скриптами, стилями и шрифтами
const SHELL_PAGES = ['./'];
const SHELL_FILES = [
  './index.html', './manifest.json', './icon-256.png', './icon-512.png', './apps/index.json',
  './shared/css/ku-arcade.css', './shared/js/ku-arcade.js', './shared/js/kunet.js', './shared/js/ku-chat.js', './shared/css/ku-chat.css', './shared/js/lock.js', './shared/css/ku-game.css', './shared/js/ku-game.js', './shared/guides/platform.json',
  './shared/js/cloud.js', './shared/vendor/supabase-2.121.0.min.js',
  './shared/fonts/rubik-cyrillic.woff2', './shared/fonts/rubik-latin.woff2',
  './shared/fonts/russo-one-cyrillic.woff2', './shared/fonts/russo-one-latin.woff2',
];

const OFFLINE_PAGE = '<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Нет сети</title></head>' +
  '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;' +
  'background:#131417;color:#eceef2;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
  '<div><h2 style="margin:12px 0 6px">Нет подключения</h2>' +
  '<p style="color:#9aa0ac;margin:0">Эта страница ещё не сохранена для работы без сети.<br>Подключитесь к интернету и откройте её снова.</p></div></body></html>';

const own = url => new URL(url, self.location.href).origin === self.location.origin;
const cacheable = r => r && r.status === 200 && r.type === 'basic' && !r.redirected;

/** Файлы, на которые ссылается страница: src и href локальных скриптов, стилей, картинок. */
function assetsOf(html, base) {
  const out = [];
  for (const m of html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)="([^"#]+)"/g)) {
    if (/^(data|https?|mailto):/.test(m[1])) continue;
    out.push(new URL(m[1], base).href);
  }
  return out;
}

/** Сохранить файл, если его ещё нет. fresh — мимо кэша браузера. Возвращает ответ. */
async function keep(cache, url, fresh) {
  const had = !fresh && await cache.match(url);
  if (had) return had;
  const r = await fetch(url, fresh ? { cache: 'reload' } : undefined);
  if (!cacheable(r)) throw new Error(`${r.status} ${url}`);
  await cache.put(url, r.clone());
  return r;
}
async function keepPage(cache, page, fresh) {
  const url = new URL(page, self.location.href).href;
  const html = await (await keep(cache, url, fresh)).text();
  await Promise.all(assetsOf(html, url).map(u => keep(cache, u, fresh)));
}

self.addEventListener('install', event => {
  // Ошибка не глотается: неполная установка хуже, чем повтор при следующем визите
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all([...SHELL_PAGES.map(p => keepPage(cache, p, true)), ...SHELL_FILES.map(f => keep(cache, new URL(f, self.location.href).href, true))]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('app-') && k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function respond(event) {
  const { request } = event;
  const cache = await caches.open(CACHE_NAME);
  // адреса /a/<id>/ и /app/ — та же index.html, что и главная
  const key = request.mode === 'navigate' && request.destination !== 'iframe' && /\/(a\/[\w-]+|app)\/?$/.test(new URL(request.url).pathname) ? new URL('./', self.location.href).href : request;
  const cached = await cache.match(key);
  const network = fetch(key).then(r => { if (cacheable(r)) cache.put(key, r.clone()).catch(() => {}); return r; }).catch(() => null);
  if (cached) { event.waitUntil(network); return cached; }
  const fresh = await network;
  if (fresh) return fresh;
  if (request.mode === 'navigate') {
    const alt = request.destination === 'iframe' ? await cache.match(request, { ignoreSearch: true }) : await cache.match('./');
    return alt || new Response(OFFLINE_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  return await cache.match(request, { ignoreSearch: true }) || new Response('Offline', { status: 503, statusText: 'Offline' });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method === 'POST' && own(request.url) && KuShare.mine(new URL(request.url).pathname)) return event.respondWith(KuShare.receive(request));
  if (request.method !== 'GET' || !own(request.url) || request.headers.has('range')) return;
  if (/^\/(api|\.well-known)\/|\/connect\.html$|\/shared\/(voice|vendor\/mediapipe)\//.test(new URL(request.url).pathname)) return;      // вход Claude: только из сети, адреса с кодами в кэш не кладём. Голос хранит ku-voice.js сам, распознавание позы — apps/namaz/js/camera.js
  event.respondWith(respond(event));
});

self.addEventListener('message', event => {
  const { type, pages = [], files = [] } = event.data || {};
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'PRECACHE') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      // по очереди: фоновая загрузка не должна мешать игре
      for (const p of pages.slice(0, 200)) if (own(p)) await keepPage(cache, p).catch(() => {});
      for (const f of files.slice(0, 200)) if (own(f)) await keep(cache, new URL(f, self.location.href).href).catch(() => {});
    })());
  }
});
