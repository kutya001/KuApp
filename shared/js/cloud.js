/* KuCloud — единственная точка связи с Supabase для платформы и приложений.
 *
 *   KuCloud.configured            — заданы ли адрес и ключ (shared/js/config.js)
 *   KuCloud.user                  — профиль вошедшего игрока или null
 *   await KuCloud.rpc('имя', {…}) — вызвать функцию базы
 *   await KuCloud.query(db => db.from('таблица').select()) — запрос к таблице
 *   await KuCloud.login(code, name) / linkLogin(code) / logout() / refresh()
 *   KuCloud.onUser(fn)            — вход, выход, новые XP
 *   await KuCloud.channel(тема, событие, fn, onStatus) → функция отписки (Realtime)
 *
 * Внутри платформы приложение получает тот же объект, что и платформа: одно подключение и один вход.
 * Ошибки приходят с понятным текстом, в e.code — машинный код (OFFLINE, AUTH_REQUIRED, CONFLICT …). */
(function () {
  'use strict';
  try { if (window.parent !== window && window.parent.KuCloud) { window.KuCloud = window.parent.KuCloud; return; } } catch (e) {}

  var self = document.currentScript, base = self ? self.src.replace(/js\/cloud\.js.*$/, '') : 'shared/';
  var LS_USER = 'kuapp_user', LS_PID = 'kuapp_pid', LS_SECRET = 'kuapp_secret';
  var cfg = window.KUAPP_CONFIG || {}, clientPromise = null, listeners = [];

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function err(message, code) { var e = new Error(message); e.code = code; return e; }
  function readUser() { try { var u = JSON.parse(lsGet(LS_USER)); return u && u.playerId ? u : null; } catch (e) { return null; } }

  function sdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = base + 'vendor/supabase-2.121.0.min.js';
      s.onload = function () { resolve(window.supabase); };
      s.onerror = function () { s.remove(); reject(err('Нет связи с сервером, проверьте интернет', 'OFFLINE')); };
      document.head.appendChild(s);
    });
  }
  function client() {
    if (!api.configured) return Promise.reject(err('Сервер ещё не подключён: играть можно, но без входа и сети', 'NOT_CONFIGURED'));
    if (!clientPromise) {
      clientPromise = sdk().then(function (lib) {
        return lib.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { storageKey: 'kuapp_auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
      });
      clientPromise.catch(function () { clientPromise = null; });
    }
    return clientPromise;
  }

  function translate(e) {
    var msg = String((e && e.message) || e || '');
    if (e && e.code === 'OFFLINE' || e && e.code === 'NOT_CONFIGURED') return e;
    if (/failed to fetch|networkerror|load failed|fetch failed|aborted|timed? ?out/i.test(msg)) return err('Нет связи с сервером, проверьте интернет', 'OFFLINE');
    if (/anonymous sign-ins are disabled/i.test(msg)) return err('Вход ещё не включён в настройках Supabase (Anonymous sign-ins)', 'NOT_READY');
    if (/jwt expired|invalid jwt|pgrst30/i.test(msg)) return err('Сессия истекла, войдите снова', 'AUTH_REQUIRED');
    if (e && e.code === '42501') return err('Для этого действия нужно войти по коду', 'AUTH_REQUIRED');
    if (/could not find the (function|table)/i.test(msg)) return err('База данных ещё не подготовлена: примените миграции Supabase', 'NOT_READY');
    if (/violates check constraint|value too long|invalid input syntax/i.test(msg)) return err('Проверьте введённые данные: значение не подходит', 'INVALID');
    if (/duplicate key/i.test(msg)) return err('Такая запись уже есть', 'DUPLICATE');
    return err(msg || 'Ошибка сервера', (e && e.hint && /^[A-Z_]+$/.test(e.hint)) ? e.hint : (e && e.code) || 'ERROR');
  }
  function query(build) {
    return client().then(function (c) {
      var q = build(c);
      return q.abortSignal && window.AbortSignal && AbortSignal.timeout ? q.abortSignal(AbortSignal.timeout(20000)) : q;
    }).then(function (r) { if (r.error) throw r.error; return r.data; }).catch(function (e) {
      e = translate(e);
      if (e.code === 'AUTH_REQUIRED' && api.user) refresh();        // сервер не узнал игрока — уточнить профиль
      throw e;
    });
  }
  function rpc(name, args) { return query(function (c) { return c.rpc(name, args || {}); }); }

  function setUser(u) {
    api.user = u || null;
    lsSet(LS_USER, u ? JSON.stringify(u) : null);
    listeners.slice().forEach(function (fn) { try { fn(api.user); } catch (e) { console.error(e); } });
  }
  /** Анонимная сессия Supabase: без неё код проверять не у кого. */
  function ensureSession() {
    return client().then(function (c) {
      return c.auth.getSession().then(function (r) {
        if (r.data && r.data.session) return;
        return c.auth.signInAnonymously().then(function (s) { if (s.error) throw s.error; });
      });
    }).catch(function (e) { throw translate(e); });
  }
  function finish(r) {
    if (!r || !r.ok) throw err((r && r.error) || 'Не удалось войти', r && r.code);
    var u = r.data;
    if (u.secret) lsSet(LS_SECRET, u.secret);
    lsSet(LS_PID, u.playerId); delete u.secret;
    setUser(u);
    return u;
  }
  function login(code, name) {
    return ensureSession().then(function () {
      return rpc('login_with_code', { p_code: code, p_name: name || '', p_player_id: lsGet(LS_PID) || '', p_secret: lsGet(LS_SECRET) || '' });
    }).then(finish);
  }
  function linkLogin(code) { return ensureSession().then(function () { return rpc('login_with_link', { p_code: code }); }).then(finish); }
  function logout() {
    setUser(null);
    if (!api.configured) return Promise.resolve();
    return rpc('logout_player').catch(function () {}).then(client).then(function (c) { return c.auth.signOut({ scope: 'local' }); }).catch(function () {});
  }
  /** Свежие роль, имя и XP. Нет связи — остаёмся с тем, что было; сервер не знает сессию — выходим. */
  var refreshing = null;
  function refresh() {
    if (!api.user || !api.configured) return Promise.resolve(api.user);
    return refreshing || (refreshing = rpc('current_profile').then(function (u) { setUser(u && u.playerId ? u : null); return api.user; }, function () { return api.user; })
      .then(function (u) { refreshing = null; return u; }));
  }

  function channel(topic, event, fn, onStatus) {
    return client().then(function (c) {
      var ch = c.channel(topic, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: event }, function (m) { fn(m.payload); })
        .subscribe(function (s) { if (onStatus) onStatus(s === 'SUBSCRIBED'); });
      return function () { c.removeChannel(ch); };
    });
  }
  /** Вызов при закрытии вкладки: ответа не ждём. */
  function beacon(name, args) {
    if (!api.configured) return;
    try {
      fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + name, { method: 'POST', keepalive: true, headers: { apikey: cfg.supabaseKey, 'content-type': 'application/json' }, body: JSON.stringify(args) }).catch(function () {});
    } catch (e) {}
  }

  var api = window.KuCloud = {
    configured: !!(cfg.supabaseUrl && cfg.supabaseKey), user: null,
    client: client, query: query, rpc: rpc, login: login, linkLogin: linkLogin, logout: logout, refresh: refresh, channel: channel, beacon: beacon,
    get playerId() { return lsGet(LS_PID) || ''; },
    isAdmin: function () { return !!api.user && api.user.role === 'admin'; },
    onUser: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    patchUser: function (p) { if (api.user) setUser(Object.assign({}, api.user, p)); }
  };
  api.user = api.configured ? readUser() : null;
  window.addEventListener('storage', function (e) { if (e.key === LS_USER) { api.user = readUser(); listeners.slice().forEach(function (fn) { fn(api.user); }); } });
})();
