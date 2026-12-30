/* KuCloud — единственная точка связи с Supabase для платформы и приложений.
 *
 *   KuCloud.configured            — заданы ли адрес и ключ (shared/js/config.js)
 *   KuCloud.user                  — профиль вошедшего игрока или null
 *   await KuCloud.rpc('имя', {…}) — вызвать функцию базы
 *   await KuCloud.query(db => db.from('таблица').select()) — запрос к таблице
 *   await KuCloud.register(login, password, name) / login(login, password) / logout() / refresh()
 *   await KuCloud.changePassword(старый, новый) / rename(имя) / deleteAccount(логин)
 *   await KuCloud.account({action, …}) — серверная функция account (создание аккаунтов, пароли)
 *   await KuCloud.telegram({action, …}) — серверная функция telegram (подключение бота, администратор)
 *   KuCloud.onUser(fn)            — вход, выход, новые XP
 *   await KuCloud.channel(тема, событие, fn, onStatus) → функция отписки (закрытый канал Realtime)
 *
 * Внутри платформы приложение получает тот же объект, что и платформа: одно подключение и один вход.
 * Ошибки приходят с понятным текстом, в e.code — машинный код (OFFLINE, AUTH_REQUIRED, CONFLICT …). */
(function () {
  'use strict';
  try { if (window.parent !== window && window.parent.KuCloud) { window.KuCloud = window.parent.KuCloud; return; } } catch (e) {}

  var self = document.currentScript, base = self ? self.src.replace(/js\/cloud\.js.*$/, '') : 'shared/';
  var LS_USER = 'kuapp_user', LS_PID = 'kuapp_pid', DOMAIN = '@players.kuapp.invalid';      // логин → адрес для Supabase Auth, писем нет
  var cfg = window.KUAPP_CONFIG || {}, clientPromise = null, listeners = [];

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function err(message, code) { var e = new Error(message); e.code = code; e.own = true; return e; }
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
    if (e && e.own) return e;
    if (/failed to fetch|networkerror|load failed|fetch failed|aborted|timed? ?out/i.test(msg)) return err('Нет связи с сервером, проверьте интернет', 'OFFLINE');
    if (e && e.code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return err('Неверный логин или пароль', 'BAD_LOGIN');
    if (e && (e.status === 429 || /rate_limit/.test(e.code || '')) || /rate limit/i.test(msg)) return err('Слишком много попыток. Подождите несколько минут', 'TOO_MANY');
    if (e && e.code === 'same_password') return err('Новый пароль совпадает со старым', 'BAD_PASSWORD');
    if (e && e.code === 'weak_password') return err('Этот пароль слишком простой', 'BAD_PASSWORD');
    if (/jwt expired|invalid jwt|pgrst30/i.test(msg)) return err('Сессия истекла, войдите снова', 'AUTH_REQUIRED');
    if (e && e.code === '42501') return err('Для этого действия нужно войти в аккаунт', 'AUTH_REQUIRED');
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
      if (e.code === 'TELEGRAM_REQUIRED' && api.user && !api.user.gate) api.patchUser({ gate: true });      // нужна привязка — экран покажет telegram.js
      throw e;
    });
  }
  function rpc(name, args) { return query(function (c) { return c.rpc(name, args || {}); }); }

  /** Копии личных приложений для чтения без сети живут, только пока владелец вошёл. */
  function dropCopies() { try { indexedDB.deleteDatabase('kuapp_diary'); indexedDB.deleteDatabase('kuapp_company'); } catch (e) {} }
  function setUser(u) {
    if (!u && api.user) dropCopies();
    api.user = u || null;
    lsSet(LS_USER, u ? JSON.stringify(u) : null);
    listeners.slice().forEach(function (fn) { try { fn(api.user); } catch (e) { console.error(e); } });
  }
  function auth(run) {
    return client().then(function (c) { return run(c.auth); }).then(function (r) { if (r.error) throw r.error; return r.data; }).catch(function (e) { throw translate(e); });
  }
  var cleanLogin = function (v) { return String(v || '').trim().toLowerCase(); };
  function signIn(login, password) { return auth(function (a) { return a.signInWithPassword({ email: cleanLogin(login) + DOMAIN, password: String(password) }); }); }

  function login(name, password) {
    if (!/^[a-z0-9_-]{3,20}$/.test(cleanLogin(name))) return Promise.reject(err('Неверный логин или пароль', 'BAD_LOGIN'));
    return signIn(name, password).then(function () { return rpc('session_start'); }).then(function (r) {
      if (!r || !r.ok) return dropSession().then(function () { throw err((r && r.error) || 'Не удалось войти', r && r.code); });
      lsSet(LS_PID, r.data.playerId); setUser(r.data);
      return r.data;
    });
  }
  function register(name, password, nick) {
    return account({ action: 'register', login: cleanLogin(name), password: password, name: nick }).then(function () { return login(name, password); });
  }
  /** Старый пароль проверяется входом; остальные устройства выходят из аккаунта, доступ Claude отключается. */
  function changePassword(old, next) {
    if (!api.user) return Promise.reject(err('Войдите в аккаунт', 'AUTH_REQUIRED'));
    if (String(next).length < 8) return Promise.reject(err('Пароль — не короче 8 знаков', 'BAD_PASSWORD'));
    return signIn(api.user.login, old).catch(function (e) { throw e.code === 'BAD_LOGIN' ? err('Текущий пароль неверный', 'BAD_PASSWORD') : e; })
      .then(function () { return auth(function (a) { return a.updateUser({ password: String(next) }); }); })
      .then(function () { return auth(function (a) { return a.signOut({ scope: 'others' }); }).catch(function () {}); })
      .then(function () { return rpc('connect_revoke').catch(function () {}); });
  }
  function rename(nick) { return rpc('update_profile', { p_name: nick }).then(function (u) { setUser(u); return u; }); }
  function deleteAccount(name) { return rpc('delete_my_account', { p_login: name }).then(function () { setUser(null); return dropSession(); }); }
  /** Функции account и telegram на сервере: ответ {ok:false,code,error} превращается в обычную ошибку. */
  function account(body) { return edge('account', body); }
  function edge(path, body) {
    return client().then(function (c) { return c.auth.getSession(); }).then(function (r) {
      var h = { apikey: cfg.supabaseKey, 'content-type': 'application/json' }, s = r.data && r.data.session;
      if (s) h.authorization = 'Bearer ' + s.access_token;
      return fetch(cfg.supabaseUrl + '/functions/v1/' + path, { method: 'POST', headers: h, body: JSON.stringify(body), signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
    }).then(function (r) { return r.json().catch(function () { return null; }); }).then(function (d) {
      if (!d || !d.ok) throw err((d && d.error) || 'Сервер не ответил, попробуйте ещё раз', (d && d.code) || 'ERROR');
      return d;
    }).catch(function (e) { throw translate(e); });
  }
  function dropSession() { return client().then(function (c) { return c.auth.signOut({ scope: 'local' }); }).catch(function () {}); }
  function logout() {
    dropCopies(); setUser(null);
    return api.configured ? rpc('online_leave').catch(function () {}).then(dropSession) : Promise.resolve();
  }
  /** Свежие роль, имя и XP. Нет связи — остаёмся с тем, что было; сервер не знает сессию — выходим. */
  var refreshing = null;
  function refresh() {
    if (!api.user || !api.configured) return Promise.resolve(api.user);
    return refreshing || (refreshing = rpc('current_profile').then(function (u) { setUser(u && u.playerId ? u : null); return u ? api.user : dropSession().then(function () { return null; }); }, function () { return api.user; })
      .then(function (u) { refreshing = null; return u; }));
  }

  function channel(topic, event, fn, onStatus) {
    return client().then(function (c) {
      return c.realtime.setAuth().then(function () {          // закрытый канал: сервер проверяет, что игрок — его участник
        var ch = c.channel(topic, { config: { private: true } })
          .on('broadcast', { event: event }, function (m) { fn(m.payload, m.event); })
          .subscribe(function (s) { if (onStatus) onStatus(s === 'SUBSCRIBED'); });
        return function () { c.removeChannel(ch); };
      });
    });
  }
  /** Вызов при закрытии вкладки: ответа не ждём. */
  function beacon(name, args) {
    if (!api.configured) return;
    try {
      fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + name, { method: 'POST', keepalive: true, headers: { apikey: cfg.supabaseKey, 'content-type': 'application/json' }, body: JSON.stringify(args) }).catch(function () {});
    } catch (e) {}
  }

  /** Вызов от имени игрока, который браузер доведёт до конца, даже если вкладку закрыли (keepalive, до ~60 КБ).
   *  null — так нельзя: большая посылка или пропуск вот-вот истечёт; тогда нужен обычный rpc. */
  function lastRpc(name, args) {
    var s = null, body = JSON.stringify(args); try { s = JSON.parse(lsGet('kuapp_auth')); } catch (e) {}
    if (!api.configured || !s || !s.access_token || !(s.expires_at * 1000 > Date.now() + 30000) || new Blob([body]).size > 60000) return null;
    return fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + name, { method: 'POST', keepalive: true, headers: { apikey: cfg.supabaseKey, authorization: 'Bearer ' + s.access_token, 'content-type': 'application/json' }, body: body })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw d; return d; }); }).catch(function (e) { throw translate(e); });
  }

  var api = window.KuCloud = {
    configured: !!(cfg.supabaseUrl && cfg.supabaseKey), user: null,
    client: client, query: query, rpc: rpc, login: login, register: register, changePassword: changePassword, rename: rename, deleteAccount: deleteAccount, account: account, telegram: function (body) { return edge('telegram/setup', body); }, logout: logout, refresh: refresh, channel: channel, beacon: beacon, lastRpc: lastRpc,
    get playerId() { return lsGet(LS_PID) || ''; },
    isAdmin: function () { return !!api.user && api.user.role === 'admin'; },
    onUser: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    patchUser: function (p) { if (api.user) setUser(Object.assign({}, api.user, p)); }
  };
  lsSet('kuapp_secret', null);                                   // остаток прежнего входа по коду
  api.user = api.configured ? readUser() : null;
  window.addEventListener('storage', function (e) { if (e.key === LS_USER) { api.user = readUser(); listeners.slice().forEach(function (fn) { fn(api.user); }); } });
})();
