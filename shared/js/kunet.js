/**
 * KuNet — сетевая игра для пошаговых игр KuApp через Supabase.
 *
 * Подключение в игре:   <script src="../../shared/js/config.js"></script>
 *                       <script src="../../shared/js/cloud.js"></script>
 *                       <script src="../../shared/js/kunet.js"></script>
 *
 *   const sess = KuNet.session('tictac');
 *   KuNet.openLobby({
 *     game: 'tictac', title: 'Крестики-нолики',
 *     initialState: () => ({ board: Array(9).fill(null) }),
 *     onStart: (sess) => { ... }        // комната укомплектована, можно играть
 *   });
 *
 *   sess.seat            // 0 — создатель комнаты (ходит первым), 1 — гость
 *   sess.isMyTurn()
 *   sess.move(state, nextTurn, moveInfo, finished)   // мой ход
 *   sess.reset(state, turn)                          // новая партия
 *   sess.leave()
 *   sess.onUpdate = (room) => { ... }   // пришло новое состояние
 *   sess.onClosed = (room) => { ... }   // соперник вышел
 *   sess.startPolling(); sess.stopPolling();
 *
 * Сервер: функции room_* (supabase/migrations/*_rooms.sql); о ходе соперника сообщает Realtime.
 */
(function () {
  'use strict';

  function cloud() { return window.KuCloud || null; }

  /** Вошёл ли пользователь по коду (гостям сеть недоступна). */
  function isLoggedIn() { var c = cloud(); return !!(c && c.user); }

  function platform() {
    try { return (window.parent && window.parent !== window && window.parent.PlatformAPI) || null; }
    catch (e) { return null; }
  }

  function myName() {
    var c = cloud(), u = c && c.user;
    if (u) return String(u.name || u.playerId);
    var g = null;
    try { g = sessionStorage.getItem('kunet_guest'); } catch (e) {}
    if (!g) {
      g = 'Гость-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      try { sessionStorage.setItem('kunet_guest', g); } catch (e) {}
    }
    return g;
  }

  /* Действия комнат → функции базы (supabase/migrations/*_rooms.sql) */
  var ACTIONS = {
    roomCreate: ['room_create', function (p) { return { p_game: p.game, p_player: p.player, p_state: p.state, p_meta: p.meta }; }],
    roomJoin:   ['room_join',   function (p) { return { p_id: p.id, p_player: p.player }; }],
    roomGet:    ['room_get',    function (p) { return { p_id: p.id, p_ver: p.ver, p_token: p.token }; }],
    roomMove:   ['room_move',   function (p) { return { p_id: p.id, p_token: p.token, p_ver: p.ver, p_state: p.state, p_turn: p.turn, p_move: p.move, p_finished: p.finished }; }],
    roomReset:  ['room_reset',  function (p) { return { p_id: p.id, p_token: p.token, p_state: p.state, p_round: p.round, p_turn: p.turn }; }],
    roomLeave:  ['room_leave',  function (p) { return { p_id: p.id, p_token: p.token }; }],
    roomList:   ['room_list',   function (p) { return { p_game: p.game }; }]
  };
  function call(action, params) {
    var c = cloud(), a = ACTIONS[action];
    if (!c) return Promise.reject(new Error('Нет связи с сервером'));
    return c.rpc(a[0], a[1](params || {}));
  }

  /* ───────────────────────── Session ───────────────────────── */

  function Session(game) {
    this.game = game;
    this.room = null;
    this.token = null;
    this.seat = -1;
    this.onUpdate = null;      // (room) => void — новое состояние от соперника
    this.onClosed = null;      // (room) => void — соперник вышел
    this.onError = null;       // (err) => void — ошибка сети при опросе
    this.pollTimer = null;
    this.polling = false;
    this.busy = false;         // идёт запрос, который меняет состояние
    this.pollInterval = 2000;
    this.pollIntervalIdle = 4000;
    this.lastError = null;
    this.live = false;         // работает мгновенное уведомление о ходах (Realtime): опрос нужен реже
    this._off = null;
  }

  /** Подписка на сигнал «в комнате новая версия». Не вышло — игра продолжает работать на опросе. */
  Session.prototype._listen = function () {
    var self = this, c = cloud(), id = this.room && this.room.id;
    if (!id || this._topic === id || !c || !c.channel) return;
    this._unlisten(); this._topic = id;
    c.channel('room:' + id, 'changed', function (m) {
      if (self.room && self.room.id === id && !self.busy && self.polling && (!m || m.ver !== self.room.ver)) self.refresh();
    }, function (on) { self.live = on; }).then(function (off) { if (self._topic === id) self._off = off; else off(); }, function () {});
  };
  Session.prototype._unlisten = function () {
    this._topic = null; this.live = false;
    if (this._off) { try { this._off(); } catch (e) {} this._off = null; }
  };

  Session.prototype._apply = function (room) {
    if (!room || room.unchanged) return false;
    if (room.token) this.token = room.token;
    if (typeof room.seat === 'number' && room.seat >= 0) this.seat = room.seat;
    var prevVer = this.room ? this.room.ver : -1;
    this.room = room;
    return room.ver !== prevVer;
  };

  Session.prototype.create = function (state, meta) {
    var self = this;
    return call('roomCreate', { game: this.game, player: myName(), state: state, meta: meta || null })
      .then(function (room) { self._apply(room); return room; });
  };

  Session.prototype.join = function (id) {
    var self = this;
    return call('roomJoin', { id: String(id || '').toUpperCase().trim(), player: myName() })
      .then(function (room) { self._apply(room); return room; });
  };

  Session.prototype.list = function () {
    return call('roomList', { game: this.game }).then(function (d) { return d.rooms || []; });
  };

  Session.prototype.isMyTurn = function () {
    return !!this.room && this.room.status === 'playing' && this.room.turn === this.seat;
  };
  Session.prototype.opponentName = function () {
    if (!this.room || this.seat < 0) return '';
    return this.room.players[1 - this.seat] || '';
  };
  Session.prototype.status = function () { return this.room ? this.room.status : 'none'; };

  /** Отправить мой ход: новое состояние целиком + кому ходить дальше. */
  Session.prototype.move = function (state, nextTurn, moveInfo, finished) {
    var self = this;
    if (!this.room) return Promise.reject(new Error('Нет комнаты'));
    this.busy = true;
    return call('roomMove', {
      id: this.room.id, token: this.token, ver: this.room.ver,
      state: state, turn: nextTurn, move: moveInfo === undefined ? null : moveInfo, finished: !!finished
    }).then(function (room) {
      var stale = !!room.stale;
      self._apply(room);
      if (stale) { if (self.onUpdate) self.onUpdate(room, true); throw new Error('Ход отклонён: состояние устарело'); }
      return room;
    }).finally(function () { self.busy = false; });
  };

  /** Новая партия в той же комнате. round — раунд, который заканчиваем (по умолчанию текущий):
   *  если соперник уже начал новый раунд, сервер вернёт его, а не начнёт ещё один. */
  Session.prototype.reset = function (state, turn, round) {
    var self = this;
    if (!this.room) return Promise.reject(new Error('Нет комнаты'));
    this.busy = true;
    return call('roomReset', { id: this.room.id, token: this.token, state: state, round: typeof round === 'number' ? round : this.room.round, turn: turn || 0 })
      .then(function (room) { self._apply(room); return room; })
      .finally(function () { self.busy = false; });
  };

  Session.prototype.leave = function () {
    var self = this;
    this.stopPolling();
    this._unlisten();
    if (!this.room || !this.token) return Promise.resolve();
    var id = this.room.id, token = this.token;
    this.room = null; this.token = null; this.seat = -1;
    return call('roomLeave', { id: id, token: token }).catch(function () {});
  };

  /** Попытка уведомить сервер при закрытии вкладки (best effort). */
  Session.prototype.leaveBeacon = function () {
    var c = cloud();
    if (this.room && this.token && c && c.beacon) c.beacon('room_leave', { p_id: this.room.id, p_token: this.token });
  };

  Session.prototype.refresh = function () {
    var self = this;
    if (!this.room) return Promise.resolve(null);
    return call('roomGet', { id: this.room.id, ver: this.room.ver, token: this.token }).then(function (room) {
      self.lastError = null;
      if (room.unchanged) return null;
      var changed = self._apply(room);
      if (room.status === 'closed') { if (self.onClosed) self.onClosed(room); return room; }
      if (changed && self.onUpdate) self.onUpdate(room, false);
      return room;
    }).catch(function (e) {
      self.lastError = e;
      if (self.onError) self.onError(e);
      return null;
    });
  };

  Session.prototype.startPolling = function () {
    var self = this;
    this.stopPolling();
    this.polling = true;
    this._listen();
    var tick = function () {
      if (!self.polling) return;
      var p = (self.busy || !self.room) ? Promise.resolve(null) : self.refresh();
      p.then(function () {
        if (!self.polling) return;
        var idle = self.isMyTurn() && self.room && self.room.status === 'playing';
        var wait = idle ? self.pollIntervalIdle : self.pollInterval;
        if (self.live) wait = 10000;
        if (document.hidden) wait = Math.max(wait, 6000);
        self.pollTimer = setTimeout(tick, wait);
      });
    };
    this.pollTimer = setTimeout(tick, 300);
  };

  Session.prototype.stopPolling = function () {
    this.polling = false;
    if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
  };

  /* ───────────────────────── Lobby UI ───────────────────────── */

  // Стиль лобби = единый стиль игр (ku-arcade.css). Переменные с запасными значениями,
  // поэтому лобби выглядит так же и в игре без ku-arcade.css.
  var CSS = [
    '.kn-ov{position:fixed;inset:0;z-index:9000;background:rgba(3,5,16,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;font-family:var(--font-body,"Rubik",system-ui,sans-serif);color:var(--text,#eef2ff);padding:16px;animation:kn-fade .22s ease}',
    '@keyframes kn-fade{from{opacity:0}}@keyframes kn-pop{from{transform:scale(.9);opacity:0}}',
    '.kn-box{width:100%;max-width:360px;background:linear-gradient(170deg,var(--bg2,#151038),var(--bg1,#070b24));border:1px solid var(--panel-border,rgba(255,255,255,.13));border-radius:22px;padding:24px 22px;box-shadow:0 20px 80px rgba(0,0,0,.65),0 0 50px rgba(0,229,255,.1);max-height:92vh;overflow:auto;-webkit-overflow-scrolling:touch;animation:kn-pop .3s ease;text-align:center}',
    '.kn-h{font-family:var(--font-display,"Russo One",sans-serif);font-weight:400;font-size:22px;letter-spacing:1px;margin-bottom:6px;background:linear-gradient(90deg,var(--accent,#00e5ff),var(--accent2,#ff4dd2));-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.kn-sub{font-size:13px;color:var(--muted,#8f9ac2);margin-bottom:16px;line-height:1.45}',
    '.kn-btn{display:flex;align-items:center;justify-content:center;width:100%;padding:12px 18px;margin:10px 0 0;border-radius:14px;border:1px solid var(--panel-border,rgba(255,255,255,.13));background:linear-gradient(160deg,rgba(255,255,255,.10),rgba(255,255,255,.03));color:var(--text,#eef2ff);font:inherit;font-weight:600;font-size:15px;cursor:pointer;transition:transform .15s,filter .2s;box-shadow:0 4px 18px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.08)}',
    '.kn-btn:active{transform:scale(.96)}',
    '.kn-btn.p{background:linear-gradient(135deg,var(--accent,#00e5ff),#7fa6ff);color:#041018;border:none}',
    '.kn-btn.dim{background:transparent;color:var(--muted,#8f9ac2)}',
    '.kn-btn:disabled{opacity:.45;cursor:default;transform:none}',
    '.kn-row{display:flex;gap:8px;margin:10px 0 0}',
    '.kn-inp{flex:1;min-width:0;padding:11px 12px;border-radius:14px;border:1px solid var(--panel-border,rgba(255,255,255,.13));background:rgba(255,255,255,.05);color:var(--text,#eef2ff);font-family:var(--font-display,"Russo One",sans-serif);font-size:18px;letter-spacing:.3em;text-transform:uppercase;text-align:center;outline:none;transition:border-color .2s,box-shadow .2s}',
    '.kn-inp::placeholder{color:var(--muted,#8f9ac2);opacity:.6}',
    '.kn-inp:focus{border-color:var(--accent,#00e5ff);box-shadow:0 0 14px rgba(0,229,255,.25)}',
    '.kn-row .kn-btn{width:auto;margin:0;padding:11px 18px}',
    '.kn-lbl{font-family:var(--font-display,"Russo One",sans-serif);font-size:10px;color:var(--muted,#8f9ac2);text-transform:uppercase;letter-spacing:1.5px;margin:18px 0 8px;text-align:left}',
    '.kn-list{display:flex;flex-direction:column;gap:6px;min-height:40px}',
    '.kn-room{display:flex;align-items:center;justify-content:space-between;gap:10px;background:linear-gradient(160deg,rgba(255,255,255,.09),rgba(255,255,255,.03));border:1px solid var(--panel-border,rgba(255,255,255,.13));border-radius:12px;padding:9px 10px 9px 14px;font-size:13px;text-align:left}',
    '.kn-room b{font-family:var(--font-display,"Russo One",sans-serif);font-weight:400;color:var(--accent,#00e5ff);letter-spacing:.2em}',
    '.kn-room small{color:var(--muted,#8f9ac2);display:block;font-size:11px;letter-spacing:0;margin-top:2px}',
    '.kn-room button{background:linear-gradient(135deg,#51f58b,#00c2a8);border:none;color:#03210f;font:inherit;font-weight:700;padding:8px 14px;border-radius:10px;cursor:pointer;flex:none}',
    '.kn-empty{font-size:12px;color:var(--muted,#8f9ac2);text-align:center;padding:10px;line-height:1.5}',
    '.kn-code{font-family:var(--font-display,"Russo One",sans-serif);font-size:42px;letter-spacing:.3em;padding-left:.3em;text-align:center;color:var(--gold,#ffd60a);margin:10px 0 4px;text-shadow:0 0 18px rgba(255,214,10,.45)}',
    '.kn-wait{font-size:13px;color:var(--muted,#8f9ac2);text-align:center;margin-bottom:8px}',
    '.kn-wait::after{content:"";display:inline-block;width:1.2em;text-align:left;animation:kn-dots 1.2s steps(4) infinite}',
    '@keyframes kn-dots{0%{content:""}25%{content:"."}50%{content:".."}75%{content:"..."}}',
    '.kn-err{font-size:12px;color:var(--bad,#ff5d7d);text-align:center;min-height:1.2em;margin-top:8px}',
    '.kn-me{font-size:12px;color:var(--muted,#8f9ac2);text-align:center;margin-bottom:6px}.kn-me b{color:var(--text,#eef2ff)}'
  ].join('\n');

  function injectCss() {
    if (document.getElementById('kn-css')) return;
    var st = document.createElement('style'); st.id = 'kn-css'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /**
   * Открыть лобби. opts:
   *   game, title, initialState(): object | Promise<object>, meta?: object (настройки партии, задаёт создатель),
   *   onStart(sess), onClose()
   */
  function openLobby(opts) {
    injectCss();
    var sess = new Session(opts.game);
    var ov = el('div', 'kn-ov'), box = el('div', 'kn-box');
    ov.appendChild(box);
    document.body.appendChild(ov);
    var listTimer = null, waitTimer = null, closed = false;

    function destroy() {
      closed = true;
      if (listTimer) clearTimeout(listTimer);
      if (waitTimer) clearTimeout(waitTimer);
      if (ov.parentNode) ov.parentNode.removeChild(ov);
    }

    function renderLoginRequired() {
      box.innerHTML = '';
      box.appendChild(el('div', 'kn-h', opts.title || 'ИГРА ПО СЕТИ'));
      box.appendChild(el('div', 'kn-sub', 'Игра по сети доступна после входа по коду'));
      box.appendChild(el('div', 'kn-empty', 'Вы играете как гость. Введите код игрока на платформе KuApp, чтобы создавать комнаты и присоединяться к ним.'));
      var api = platform();
      if (api && api.ui && api.ui.openLogin) {
        var btnLogin = el('button', 'kn-btn p', 'Войти по коду');
        btnLogin.onclick = function () { destroy(); if (opts.onClose) opts.onClose(); api.ui.openLogin(); };
        box.appendChild(btnLogin);
      }
      var btnBack = el('button', 'kn-btn dim', 'Назад'); box.appendChild(btnBack);
      btnBack.onclick = function () { destroy(); if (opts.onClose) opts.onClose(); };
    }

    function renderMain() {
      if (!isLoggedIn()) { renderLoginRequired(); return; }
      box.innerHTML = '';
      box.appendChild(el('div', 'kn-h', opts.title || 'ИГРА ПО СЕТИ'));
      box.appendChild(el('div', 'kn-sub', 'Создайте комнату или войдите в открытую'));
      var me = el('div', 'kn-me', 'Вы: '); var b = el('b', '', myName()); me.appendChild(b); box.appendChild(me);

      var btnCreate = el('button', 'kn-btn p', 'Создать комнату');
      box.appendChild(btnCreate);

      var row = el('div', 'kn-row');
      var inp = el('input', 'kn-inp'); inp.placeholder = 'КОД'; inp.maxLength = 4; inp.autocomplete = 'off'; inp.spellcheck = false;
      var btnJoin = el('button', 'kn-btn', 'Войти');
      row.appendChild(inp); row.appendChild(btnJoin); box.appendChild(row);

      box.appendChild(el('div', 'kn-lbl', 'Открытые комнаты'));
      var list = el('div', 'kn-list'); box.appendChild(list);
      var err = el('div', 'kn-err'); box.appendChild(err);
      var btnBack = el('button', 'kn-btn dim', 'Назад'); box.appendChild(btnBack);

      function setErr(e) { err.textContent = e ? (e.message || String(e)) : ''; }
      function lock(on) { btnCreate.disabled = btnJoin.disabled = on; }

      btnCreate.onclick = function () {
        lock(true); setErr('');
        // initialState может вернуть Promise (например, игра готовит головоломку) — пока ждём, кнопка занята
        var label = btnCreate.textContent;
        btnCreate.textContent = 'Подготовка…';
        Promise.resolve(opts.initialState ? opts.initialState() : null)
          .then(function (state) { if (closed) throw null; return sess.create(state, opts.meta || null); })
          .then(function (room) {
            btnCreate.textContent = label;
            if (closed) { sess.leave(); return; }
            renderWaiting(room);
          })
          .catch(function (e) { btnCreate.textContent = label; if (closed || e === null) return; setErr(e); lock(false); });
      };
      var doJoin = function (code) {
        code = String(code || '').toUpperCase().trim();
        if (code.length < 4) { setErr('Введите код из 4 символов'); return; }
        lock(true); setErr('');
        sess.join(code)
          .then(function () { destroy(); opts.onStart(sess); })
          .catch(function (e) { setErr(e); lock(false); });
      };
      btnJoin.onclick = function () { doJoin(inp.value); };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') doJoin(inp.value); });
      btnBack.onclick = function () { destroy(); if (opts.onClose) opts.onClose(); };

      function refreshList() {
        if (closed) return;
        sess.list().then(function (rooms) {
          if (closed) return;
          list.innerHTML = '';
          if (!rooms.length) { list.appendChild(el('div', 'kn-empty', 'Пока нет открытых комнат')); }
          rooms.forEach(function (r) {
            var it = el('div', 'kn-room');
            var left = el('div'); var code = el('b', '', r.id); left.appendChild(code);
            var host = el('small', '', r.host + (r.meta && r.meta.label ? ' · ' + r.meta.label : '')); left.appendChild(host);
            var jb = el('button', '', 'Играть'); jb.onclick = function () { doJoin(r.id); };
            it.appendChild(left); it.appendChild(jb); list.appendChild(it);
          });
          setErr('');
        }).catch(function (e) { if (!closed) setErr(e); })
          .then(function () { if (!closed) listTimer = setTimeout(refreshList, 5000); });
      }
      refreshList();
    }

    function renderWaiting(room) {
      box.innerHTML = '';
      box.appendChild(el('div', 'kn-h', 'КОМНАТА СОЗДАНА'));
      box.appendChild(el('div', 'kn-sub', 'Сообщите код сопернику'));
      box.appendChild(el('div', 'kn-code', room.id));
      box.appendChild(el('div', 'kn-wait', 'Ждём соперника'));
      var err = el('div', 'kn-err'); box.appendChild(err);
      var btnCancel = el('button', 'kn-btn dim', 'Отменить'); box.appendChild(btnCancel);
      btnCancel.onclick = function () { sess.leave(); renderMain(); };

      var poll = function () {
        if (closed) return;
        if (!sess.room) { return; }
        call('roomGet', { id: sess.room.id, ver: sess.room.ver, token: sess.token }).then(function (r) {
          if (closed || !sess.room) return;
          err.textContent = '';
          if (!r.unchanged) {
            sess._apply(r);
            if (r.status === 'playing') { destroy(); opts.onStart(sess); return; }
            if (r.status === 'closed') { err.textContent = 'Комната закрыта'; return; }
          }
          waitTimer = setTimeout(poll, 2500);
        }).catch(function (e) {
          if (closed) return;
          err.textContent = e.message || String(e);
          waitTimer = setTimeout(poll, 4000);
        });
      };
      waitTimer = setTimeout(poll, 2000);
    }

    renderMain();
    return { close: destroy, session: sess };
  }

  window.KuNet = {
    call: call,
    myName: myName,
    isLoggedIn: isLoggedIn,
    session: function (game) { return new Session(game); },
    openLobby: openLobby,
    Session: Session
  };
})();
