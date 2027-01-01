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
 *   sess.result(winner)                              // итог партии: место победителя (0, 1) или −1 — ничья
 *   sess.leave()
 *   sess.onUpdate = (room) => { ... }   // пришло новое состояние
 *   sess.onClosed = (room) => { ... }   // соперник вышел
 *   sess.startPolling(); sess.stopPolling();
 *
 *   KuNet.entry({ open: () => openLobby…, start: sess => … });   // в конце запуска игры: приглашение или быстрая игра с платформы
 *
 * Стол на несколько человек («Дурак»): openLobby({ …, table: true, joinFn: 'durak_join', quickFn: 'durak_quick' }) — onStart(sess, { invite }) зовётся сразу,
 *   когда игрок сел за стол (room.status ещё 'waiting'); ожидание и приглашения игра рисует сама. Для входа по приглашению — KuNet.entry({ open, start, joinFn }).
 *
 * Сервер: функции room_* (supabase/migrations/*_rooms.sql, *_online.sql). Ход соперника приходит через Realtime вместе
 * с состоянием; опрос остаётся запасным путём.
 */
(function () {
  'use strict';

  function cloud() { return window.KuCloud || null; }

  /** Вошёл ли игрок в аккаунт (гостям сеть недоступна). */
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
    roomCreate: ['room_create', function (p) { return { p_game: p.game, p_state: p.state, p_meta: p.meta, p_open: p.open !== false }; }],
    roomQuick:  ['room_quick',  function (p) { return { p_game: p.game, p_state: p.state || null, p_meta: p.meta || null }; }],
    roomResult: ['room_result', function (p) { return { p_id: p.id, p_token: p.token, p_round: p.round, p_winner: p.winner }; }],
    roomJoin:   ['room_join',   function (p) { return { p_id: p.id, p_player: p.player }; }],
    roomBack:   ['room_back',   function (p) { return { p_id: p.id }; }],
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

  /* ───────────────────────── Чат ───────────────────────── */

  // Личный чат с соперниками (ku-chat.js) — у каждой сетевой игры: кнопка появляется, как только за столом есть кому писать. Самой игре подключать ничего не нужно
  var me = document.currentScript, chatWait = [], CHAT = me ? me.src.replace(/kunet\.js.*$/, 'ku-chat.js') : '';
  function chat(fn) {
    if (window.KuChat) { try { fn(window.KuChat); } catch (e) { console.warn('Чат:', e && e.message); } return; }
    if (!CHAT || !isLoggedIn()) return;
    chatWait.push(fn); if (chatWait.length > 1) return;
    var s = document.createElement('script'); s.src = CHAT;
    s.onload = function () { var w = chatWait; chatWait = []; w.forEach(chat); };
    s.onerror = function () { s.remove(); chatWait = []; };                       // нет связи: игра идёт и без чата
    document.head.appendChild(s);
  }
  // раньше обработчиков игры: текст, набранный в чате, не должен ходить фигурами
  ['keydown', 'keyup', 'keypress'].forEach(function (t) { window.addEventListener(t, function (e) { if (window.KuChat && window.KuChat.key(e)) e.stopImmediatePropagation(); }, true); });

  /* ───────────────────────── Session ───────────────────────── */

  function Session(game) {
    this.game = game;
    this.room = null;
    this.token = null;
    this.seat = -1;
    this.joinFn = this.quickFn = null;    // своя функция базы для входа и быстрой игры: столы больше чем на двоих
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
    c.channel('room:' + id, 'changed', function (m) { self._push(id, m); }, function (on) {
      if (on && !self.live && self.polling && !self.busy) self.refresh();       // что изменилось, пока канал подключался
      self.live = on;
    }).then(function (off) { if (self._topic === id) self._off = off; else off(); }, function () {});
  };
  /** Новая версия комнаты из канала. Пока идёт свой запрос — ждёт его: ответ сервера может оказаться новее. */
  Session.prototype._push = function (id, room) {
    if (!this.room || this.room.id !== id || !room || !this.polling) return;
    if (this.busy) { this._late = room; return; }
    if (room.ver > this.room.ver) this._deliver(room);
  };
  Session.prototype._deliver = function (room) {
    var changed = this._apply(room);
    if (room.status === 'closed') { if (this.onClosed) this.onClosed(room); return; }
    if (changed && this.onUpdate) this.onUpdate(room, false);
  };
  /** Запрос, меняющий комнату: по окончании разбирается то, что пришло за это время. */
  Session.prototype._change = function (p) {
    var self = this;
    this.busy = true;
    var done = p.finally(function () {
      self.busy = false;
      var late = self._late; self._late = null;
      if (late && self.room) setTimeout(function () { self._push(late.id, late); }, 0);
    });
    this._tail = done.catch(function () {});
    return done;
  };
  Session.prototype._unlisten = function () {
    var self = this; this._topic = null; this.live = false;
    if (window.KuChat) chat(function (c) { c.detach(self); });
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

  Session.prototype.create = function (state, meta, open) {
    var self = this;
    return call('roomCreate', { game: this.game, state: state, meta: meta || null, open: open })
      .then(function (room) { self._apply(room); return room; });
  };

  Session.prototype.join = function (id) {
    var self = this;
    var code = String(id || '').toUpperCase().trim();
    return (this.joinFn ? cloud().rpc(this.joinFn, { p_id: code }) : call('roomJoin', { id: code, player: myName() }))
      .then(function (room) { self._apply(room); return room; });
  };

  /** Быстрая игра: без state только ищет соперника (null — никого), со state создаёт комнату, если никого нет. */
  Session.prototype.quick = function (state, meta) {
    var self = this;
    if (this.quickFn) return state ? this.create(state, meta, true) : cloud().rpc(this.quickFn, {}).then(function (room) { if (room) self._apply(room); return room; });
    return call('roomQuick', { game: this.game, state: state, meta: meta }).then(function (room) { if (room) self._apply(room); return room; });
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
    return this._change(call('roomMove', {
      id: this.room.id, token: this.token, ver: this.room.ver,
      state: state, turn: nextTurn, move: moveInfo === undefined ? null : moveInfo, finished: !!finished
    }).then(function (room) {
      if (room.state === undefined) room.state = state;            // своё состояние сервер обратно не присылает
      if (!self.room) return room;
      var stale = !!room.stale;
      self._apply(room);
      if (stale) { if (self.onUpdate) self.onUpdate(room, true); throw new Error('Ход отклонён: состояние устарело'); }
      return room;
    }));
  };

  /** Итог доигранной партии. Засчитывается, когда его подтвердят оба или признает проигравший. */
  Session.prototype.result = function (winner) {
    if (!this.room || !this.token) return Promise.resolve(false);
    var p = { id: this.room.id, token: this.token, round: this.room.round, winner: winner }, key = p.id + ':' + p.round;
    if (this._reported === key) return Promise.resolve(false);
    this._reported = key;
    var send = function () { return call('roomResult', p); };
    return (this._tail || Promise.resolve()).then(send).catch(function () { return new Promise(function (r) { setTimeout(r, 3000); }).then(send); }).catch(function () { return false; });
  };

  /** Новая партия в той же комнате. round — раунд, который заканчиваем (по умолчанию текущий):
   *  если соперник уже начал новый раунд, сервер вернёт его, а не начнёт ещё один. */
  Session.prototype.reset = function (state, turn, round) {
    var self = this;
    if (!this.room) return Promise.reject(new Error('Нет комнаты'));
    return this._change(call('roomReset', { id: this.room.id, token: this.token, state: state, round: typeof round === 'number' ? round : this.room.round, turn: turn || 0 })
      .then(function (room) { if (self.room) self._apply(room); return room; }));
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
      if (room.unchanged || !self.room || room.ver < self.room.ver) return null;
      self._deliver(room);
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
    chat(function (c) { if (self.polling && self.room) c.attach(self); });
    var tick = function () {
      if (!self.polling) return;
      var p = (self.busy || !self.room) ? Promise.resolve(null) : self.refresh();
      p.then(function () {
        if (!self.polling) return;
        var idle = self.isMyTurn() && self.room && self.room.status === 'playing';
        var wait = idle ? self.pollIntervalIdle : self.pollInterval;
        if (self.live) wait = 15000;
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
    '.kn-btn:disabled{opacity:.45;cursor:default;transform:none}.kn-btn[hidden]{display:none}',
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
    '.kn-room.on>div::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--good,#51f58b);margin-right:8px}',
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
   *   game, title, initialState(): object | Promise<object>, meta?: object (настройки партии, задаёт создатель; можно функцией),
   *   onStart(sess), onClose()
   */
  function openLobby(opts) {
    injectCss();
    var sess = new Session(opts.game), meta = function () { return typeof opts.meta === 'function' ? opts.meta() : opts.meta; };
    sess.joinFn = opts.joinFn || null; sess.quickFn = opts.quickFn || null;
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
      box.appendChild(el('div', 'kn-sub', 'Игра по сети доступна после входа'));
      box.appendChild(el('div', 'kn-empty', 'Вы играете как гость. Создайте аккаунт KuApp — нужны только логин и пароль, — и сможете играть с другими.'));
      var api = platform();
      if (api && api.ui && api.ui.openLogin) {
        var btnLogin = el('button', 'kn-btn p', 'Войти или создать аккаунт');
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

      var btnQuick = el('button', 'kn-btn p', 'Быстрая игра');
      box.appendChild(btnQuick);
      var btnCreate = el('button', 'kn-btn', 'Создать комнату');
      box.appendChild(btnCreate);

      var row = el('div', 'kn-row');
      var inp = el('input', 'kn-inp'); inp.placeholder = 'КОД'; inp.maxLength = 4; inp.autocomplete = 'off'; inp.spellcheck = false;
      var btnJoin = el('button', 'kn-btn', 'Войти');
      row.appendChild(inp); row.appendChild(btnJoin); box.appendChild(row);

      box.appendChild(el('div', 'kn-lbl', 'Открытые комнаты'));
      var list = el('div', 'kn-list'); box.appendChild(list);
      var err = el('div', 'kn-err'); box.appendChild(err);
      var btnChat = el('button', 'kn-btn'); btnChat.hidden = true; box.appendChild(btnChat); chat(function (c) { c.button(btnChat); });
      var btnBack = el('button', 'kn-btn dim', 'Назад'); box.appendChild(btnBack);

      function setErr(e) { err.textContent = e ? (e.message || String(e)) : ''; }
      function lock(on) { btnQuick.disabled = btnCreate.disabled = btnJoin.disabled = on; }

      // initialState может вернуть Promise (например, игра готовит головоломку) — пока ждём, кнопка занята
      function make(btn, send) {
        lock(true); setErr('');
        var label = btn.textContent;
        btn.textContent = 'Подготовка…';
        return Promise.resolve(opts.initialState ? opts.initialState() : null)
          .then(function (state) { if (closed) throw null; return send(state); })
          .then(function (room) {
            btn.textContent = label;
            if (closed) { sess.leave(); return; }
            if (room.status === 'playing' || opts.table) { begin(); return; }
            renderWaiting(room);
          })
          .catch(function (e) { btn.textContent = label; if (closed || e === null) return; setErr(e); lock(false); });
      }
      btnCreate.onclick = function () { make(btnCreate, function (state) { return sess.create(state, meta(), true); }); };
      btnQuick.onclick = function () {
        lock(true); setErr('');
        sess.quick().then(function (room) {
          if (closed) { if (room) sess.leave(); return; }
          if (room) begin(); else return make(btnQuick, function (state) { return sess.quick(state, meta()); });
        }).catch(function (e) { if (!closed) { setErr(e); lock(false); } });
      };
      var doJoin = function (code) {
        code = String(code || '').toUpperCase().trim();
        if (code.length < 4) { setErr('Введите код из 4 символов'); return; }
        lock(true); setErr('');
        sess.join(code)
          .then(begin)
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

      var want = intent; intent = null;                       // пришли с платформы: сразу делаем то, что там выбрали
      if (want && want.back) { sess._apply(want.back); renderWaiting(want.back); }
      else if (want && want.invite) { target = want.invite; make(btnCreate, function (state) { return sess.create(state, meta(), false); }); }
      else if (want && want.quick) btnQuick.click();
    }
    var target = null;                                        // кого позвать, как только комната готова
    function begin() { var t = target; target = null; destroy(); if (opts.table) opts.onStart(sess, { invite: t }); else opts.onStart(sess); }

    function renderWaiting(room) {
      if (listTimer) clearTimeout(listTimer);
      box.innerHTML = '';
      box.appendChild(el('div', 'kn-h', 'КОМНАТА СОЗДАНА'));
      var head = el('div', 'kn-sub', 'Сообщите код сопернику или позовите того, кто сейчас на сайте'), note = el('div', 'kn-sub'); box.appendChild(head);
      box.appendChild(el('div', 'kn-code', room.id));
      box.appendChild(el('div', 'kn-wait', 'Ждём соперника')); box.appendChild(note);
      var err = el('div', 'kn-err'); box.appendChild(err);
      box.appendChild(el('div', 'kn-lbl', 'Сейчас на сайте'));
      var list = el('div', 'kn-list'); list.appendChild(el('div', 'kn-empty', 'Загрузка…')); box.appendChild(list);
      var btnChat = el('button', 'kn-btn'); btnChat.hidden = true; box.appendChild(btnChat); chat(function (c) { c.button(btnChat); });
      var btnCancel = el('button', 'kn-btn dim', 'Отменить'); box.appendChild(btnCancel);
      var sent = {}, here = function () { return !closed && sess.room && sess.room.id === room.id; };
      btnCancel.onclick = function () { target = null; if (waitTimer) clearTimeout(waitTimer); if (listTimer) clearTimeout(listTimer); sess.leave(); renderMain(); };

      function invite(p, btn) {
        if (btn) btn.disabled = true;
        return cloud().rpc('invite_send', { p_to: p.id, p_room: room.id }).then(function (r) {
          if (r && r.via === 'telegram' && here()) far(p, r.reply);
          sent[p.id] = Date.now(); if (btn) btn.textContent = 'Позвали';
          if (here()) err.textContent = '';
        }).catch(function (e) { if (btn) btn.disabled = false; if (here()) err.textContent = p.name + ': ' + (e.message || e); });
      }
      /** Человек не на сайте: приглашение ушло в Telegram, комната ждёт 10 минут и без открытой вкладки. */
      function far(p, reply) {
        head.textContent = p.name + ': не в сети. Приглашение отправили в Telegram.';
        note.textContent = 'Комната ждёт 10 минут.' + (reply ? ' Сайт можно закрыть: ответ придёт вам в Telegram.' : '');
      }
      function players() {
        if (!here()) return;
        cloud().rpc('online_players').then(function (rows) {
          if (!here()) return;
          list.innerHTML = '';
          if (!rows.length) list.appendChild(el('div', 'kn-empty', 'Других игроков сейчас нет. Отправьте код другу'));
          rows.forEach(function (p) {
            var it = el('div', 'kn-room on'), left = el('div', '', p.name), was = sent[p.id] && Date.now() - sent[p.id] < 30000;
            var b = el('button', '', was ? 'Позвали' : 'Позвать'); b.disabled = !!was; b.onclick = function () { invite(p, b); };
            it.appendChild(left); it.appendChild(b); list.appendChild(it);
          });
        }).catch(function () {}).then(function () { if (here()) listTimer = setTimeout(players, 12000); });
      }
      if (target) { var t = target; target = null; invite(t).then(function () { if (here() && sent[t.id]) err.textContent = ''; }).then(players); } else players();

      // о входе соперника сообщает канал; опрос — запасной путь
      sess.onUpdate = function (r) { if (here() && r.status === 'playing') { sess.stopPolling(); sess.onUpdate = sess.onClosed = null; begin(); } };
      sess.onClosed = function () { sess.stopPolling(); if (here()) err.textContent = 'Комната закрыта'; };
      sess.startPolling();
    }

    renderMain();
    return { close: destroy, session: sess };
  }

  /* ───────────────────────── Вход с платформы ───────────────────────── */

  var intent = null;
  function overlay(text) {
    injectCss();
    var ov = el('div', 'kn-ov'), box = el('div', 'kn-box'), msg = el('div', 'kn-wait', text), b = el('button', 'kn-btn dim', 'Отмена');
    box.appendChild(el('div', 'kn-h', 'ИГРА ПО СЕТИ')); box.appendChild(msg); box.appendChild(b); ov.appendChild(box); document.body.appendChild(ov);
    return { ov: ov, msg: msg, btn: b, close: function () { ov.remove(); } };
  }
  /** Игра готова. Платформа могла открыть её ради партии: { join: 'КОД' } | { invite: {id, name} } | { quick: true }. */
  function entry(o) {
    var want = null;
    try { if (window.parent !== window) { want = window.parent.KuIntent || null; window.parent.KuIntent = null; } } catch (e) {}
    if (!want) return;
    if (!want.join) { intent = want; o.open(); intent = null; return; }
    var sess = new Session(''); sess.joinFn = o.joinFn || null;
    var w = overlay('Подключаемся к комнате ' + want.join), off = false;
    w.btn.onclick = function () { off = true; w.close(); sess.leave(); };
    sess.join(want.join).then(function (room) {
      if (off) { sess.leave(); return; }
      sess.game = room.game; w.close(); o.start(sess);
    }, function (e) {
      // своя комната: вернулись по кнопке из Telegram
      return call('roomBack', { id: want.join }).catch(function () { return null; }).then(function (room) {
        if (!room) throw e;
        if (off) return;
        w.close(); sess.game = room.game;
        if (room.status === 'playing' || o.joinFn) { sess._apply(room); o.start(sess); } else { intent = { back: room }; o.open(); intent = null; }
      });
    }).catch(function (e) { w.msg.className = 'kn-err'; w.msg.textContent = e.message || String(e); w.btn.textContent = 'Закрыть'; });
  }

  window.KuNet = {
    entry: entry,
    call: call,
    myName: myName,
    isLoggedIn: isLoggedIn,
    session: function (game) { return new Session(game); },
    openLobby: openLobby,
    Session: Session
  };
})();
