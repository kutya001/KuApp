/* KuChat — чат KuApp: переписка двоих. Общего чата нет. Один компонент для меню и для сетевых игр.
 *
 *   KuChat.mount(элемент, { notify, onClose })   — чат целиком (меню): список разговоров, «Написать», переписка; notify — показать «Уведомить в Telegram».
 *                                                  Вернёт { destroy, back, open, unread }; back() — шаг назад внутри чата, false — шагать некуда
 *   KuChat.attach(сессия) / detach(сессия)       — кнопка чата поверх сетевой игры: пишет тем, кто за столом. Зовёт kunet.js, самой игре делать ничего не нужно
 *   KuChat.button(кнопка)                        — сделать кнопку входом в чат (лобби); спрятана, пока не ясно, что чат открыт этому игроку
 *   KuChat.key(событие)                          — нажатие внутри чата: до игры его не пускает kunet.js
 *
 * Права, частоту, длину и метку игры проверяет база (supabase/migrations/*_chat_direct.sql). Realtime приносит в личный канал «chat:ИГРОК» только сигнал,
 * текст всегда берёт chat_talk. Чужой текст попадает на экран только через textContent: ни разметка, ни ссылки в нём не работают. */
(function () {
  'use strict';
  if (window.KuChat) return;
  var me = document.currentScript, base = me ? me.src.replace(/js\/ku-chat\.js.*$/, '') : 'shared/';
  if (!document.querySelector('link[href*="ku-chat.css"]')) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = base + 'css/ku-chat.css'; document.head.appendChild(l); }

  var MAX = 500, FATAL = { CHAT_OFF: 1, NOT_MEMBER: 1, NO_PLAYER: 1, NOT_READY: 1, TELEGRAM_REQUIRED: 1, AUTH_REQUIRED: 1 };
  var cloud = function () { return window.KuCloud; };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }
  function svg(d) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.appendChild(p); return s; }
  var BUBBLE = 'M20 5H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3v4l5-4h8a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z', CROSS = 'M18 6 6 18M6 6l12 12', SEND = 'M4 12h15M13 6l6 6-6 6', BACK = 'M15 5l-7 7 7 7', DOTS = 'M5 12h.01M12 12h.01M19 12h.01';
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return Array.from(b, function (x, i) { return (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + (x + 256).toString(16).slice(1); }).join('');
  }
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  function clock(at) { var d = new Date(at); return two(d.getHours()) + ':' + two(d.getMinutes()); }
  function day(at) {
    var d = new Date(at), t = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    return d.toDateString() === t.toDateString() ? 'Сегодня' : d.toDateString() === y.toDateString() ? 'Вчера' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  }
  var many = function (n) { return n > 99 ? '99+' : String(n); };

  /* ── Каналы. Подключение к серверу у сайта и игры одно, поэтому и подписка на тему одна на всех: держит её страница платформы ── */
  function makeHub() {
    var T = {};
    function fan(t, event, m) { t.fns.slice().forEach(function (f) { try { f(event, m); } catch (e) { t.fns = t.fns.filter(function (x) { return x !== f; }); } }); }
    return {
      on: function (topic, fn) {
        var t = T[topic];
        if (!t) {
          t = T[topic] = { fns: [], live: false, off: null };
          cloud().channel(topic, '*', function (m, event) { fan(t, event, m || {}); }, function (on) { t.live = on; fan(t, 'live', on); })
            .then(function (off) { if (T[topic] === t) t.off = off; else off(); }, function () {});
        }
        t.fns.push(fn); if (t.live) fn('live', true);
        return function () { t.fns = t.fns.filter(function (x) { return x !== fn; }); if (!t.fns.length && T[topic] === t) { delete T[topic]; if (t.off) t.off(); } };
      }
    };
  }
  var hub = null; try { hub = window.parent !== window && window.parent.KuChat && window.parent.KuChat.hub; } catch (e) {} hub = hub || makeHub();

  var COLS = 680, where = function () { return cloud().user ? cloud().user.playerId : ''; };
  function initials(s) { return (String(s || '').match(/[\p{L}\p{N}]+/gu) || []).slice(0, 2).map(function (w) { return Array.from(w)[0]; }).join('').toUpperCase() || '?'; }
  function when(at) { var d = new Date(at); return d.toDateString() === new Date().toDateString() ? clock(at) : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }); }

  /* ── Переписка с одним человеком: сообщения, опрос, отправка. game — только написанное в этой игре ── */
  function Feed(who, game) {
    this.who = who; this.game = game || null; this.items = []; this.pend = []; this.last = 0; this.more = false; this.loaded = false; this.user = null; this.peer = null; this.games = []; this.unread = 0;
    this.err = null; this.dead = false; this.at = 0; this.fails = 0; this.live = false; this.shown = false; this.timer = null; this.busy = null; this.again = false; this.fn = null;
  }
  Feed.prototype = {
    args: function (o) { o.p_with = this.who; if (this.game) o.p_game = this.game; return o; },
    say: function (what) { if (this.fn) this.fn(what); },
    /** Спрашиваем, только пока переписка на экране. */
    show: function (on) {
      var self = this; if (on === this.shown) return; this.shown = on;
      if (!on) { clearTimeout(this.timer); this.off(); document.removeEventListener('visibilitychange', this.wake); window.removeEventListener('online', this.wake); return; }
      this.off = hub.on('chat:' + where(), function (event, m) {
        if (event === 'live') { var was = self.live; self.live = m; if (m && !was) self.poll(); return; }
        if (m.from !== self.who && m.to !== self.who) return;
        if (event === 'gone') self.drop([m.id]); else if (event === 'new' && m.id > self.last && (!self.game || m.game === self.game)) self.poll();
      });
      this.wake = function () { if (!document.hidden) self.poll(); }; document.addEventListener('visibilitychange', this.wake); window.addEventListener('online', this.wake); this.poll();
    },
    poll: function () {
      var self = this; clearTimeout(this.timer); if (!this.shown || this.dead || document.hidden) return Promise.resolve();
      if (this.busy) { this.again = true; return this.busy; }
      if (this.loaded && Date.now() - this.at > 9 * 60000) { this.items = []; this.last = 0; this.loaded = false; }      // долго не спрашивали: про удалённое сервер помнит 10 минут, берём заново
      var first = !this.loaded;
      return (this.busy = cloud().rpc('chat_talk', this.args({ p_after: first ? null : this.last, p_limit: first ? 40 : 100, p_read: true })).then(function (d) {
        self.busy = null; if (first) self.more = d.more; self.loaded = true; self.at = Date.now(); self.fails = 0; self.err = null; self.user = d.me; self.peer = d.with; self.games = d.games; self.unread = d.unread; self.take(d.items);
        self.items.forEach(function (m) { if (m.id > self.last) self.last = m.id; }); self.drop(d.gone, true); self.say('feed'); if (!first && d.more) self.again = true;
      }, function (e) { self.busy = null; self.fails++; self.err = e; if (FATAL[e.code]) self.dead = true; self.say('feed'); }).then(function () {
        clearTimeout(self.timer); if (!self.shown || self.dead) return; if (self.again && !self.fails) { self.again = false; return self.poll(); } self.again = false;
        self.timer = setTimeout(function () { self.poll(); }, self.fails ? Math.min(60000, 3000 * Math.pow(2, self.fails - 1)) : self.live ? 45000 : 4000);
      }));
    },
    take: function (list) {
      var self = this; list.forEach(function (m) { self.pend = self.pend.filter(function (p) { return p.uid !== m.uid || m.who === self.who; }); if (!self.items.some(function (x) { return x.id === m.id; })) self.items.push(m); });
      this.items.sort(function (a, b) { return a.id - b.id; });
    },
    drop: function (ids, quiet) { var n = this.items.length; this.items = this.items.filter(function (m) { return ids.indexOf(m.id) < 0; }); if (n !== this.items.length && !quiet) this.say('feed'); },
    older: function () {
      var self = this; if (!this.more || this.old || !this.items.length) return Promise.resolve(); this.old = true;
      return cloud().rpc('chat_talk', this.args({ p_before: this.items[0].id })).then(function (d) { self.old = false; self.more = d.more; self.take(d.items); self.say('older'); }, function (e) { self.old = false; self.say('feed'); throw e; });
    },
    /** Своё сообщение видно сразу; номер у повтора тот же, поэтому дважды оно не запишется. at — стол сетевой игры: сообщение получит её метку. */
    send: function (text, notify, at) { var p = { uid: uuid(), text: text, at: Date.now(), notify: !!notify, seat: at, game: at ? at.game : null, gameName: at ? at.gameName : null, room: at ? at.room : null }; this.pend.push(p); return this.push(p); },
    push: function (p) {
      var self = this, a = { p_id: p.uid, p_to: this.who, p_text: p.text, p_notify: p.notify }; if (p.seat) { a.p_room = p.seat.room; a.p_token = p.seat.token; } p.err = null; p.wait = true; this.say('feed');
      return cloud().rpc('chat_write', a).then(function (m) {
        self.pend = self.pend.filter(function (x) { return x !== p; }); if (!m.gone) self.take([m]);      // последним своё не считаем: перед ним могло прийти чужое, опрос доберёт
        self.say('feed'); self.poll(); return m;
      }, function (e) { p.wait = false; p.err = e; self.say('feed'); throw e; });
    },
    cancel: function (p) { this.pend = this.pend.filter(function (x) { return x !== p; }); this.say('feed'); },
    remove: function (id) { var self = this; return cloud().rpc('chat_erase', { p_id: id }).then(function () { self.drop([id]); self.poll(); }); }
  };

  /* ── Список: мои разговоры (chat_list) или, с table, те, кто сидит за столом сетевой игры (chat_table) ── */
  function Source(table) { this.table = table || null; this.data = null; this.err = null; this.dead = false; this.fails = 0; this.live = false; this.on = false; this.fns = []; }
  Source.prototype = {
    say: function () { this.fns.slice().forEach(function (f) { f(); }); },
    start: function () {
      var self = this; this.on = true;
      this.off = hub.on('chat:' + where(), function (event, m) { if (event === 'live') { var was = self.live; self.live = m; if (!m || was) return; } clearTimeout(self.soon); self.soon = setTimeout(function () { self.poll(); }, 120); });
      this.wake = function () { if (!document.hidden) self.poll(); }; document.addEventListener('visibilitychange', this.wake); window.addEventListener('online', this.wake); this.poll();
    },
    stop: function () { if (!this.on) return; this.on = false; this.fns = []; clearTimeout(this.timer); clearTimeout(this.soon); this.off(); document.removeEventListener('visibilitychange', this.wake); window.removeEventListener('online', this.wake); },
    poll: function () {
      var self = this, t = this.table; clearTimeout(this.timer); if (!this.on || this.dead || document.hidden) return; if (this.busy) { this.again = true; return; } this.busy = true;
      (t ? cloud().rpc('chat_table', { p_room: t.room, p_token: t.token }) : cloud().rpc('chat_list')).then(function (d) { self.data = d; self.err = null; self.fails = 0; if (t) { t.game = d.game; t.gameName = d.gameName; } }, function (e) { self.err = e; self.fails++; if (FATAL[e.code]) self.dead = true; }).then(function () {
        self.busy = false; if (!self.on) return; self.say(); if (self.dead) return; if (self.again && !self.fails) { self.again = false; self.poll(); return; } self.again = false;
        self.timer = setTimeout(function () { self.poll(); }, self.fails ? Math.min(60000, 3000 * Math.pow(2, self.fails - 1)) : self.live ? 45000 : 8000);
      });
    },
    get rows() { return this.data ? this.data.talks || this.data.people : []; },
    get unread() { return this.data ? this.data.talks ? this.data.unread : this.rows.reduce(function (n, p) { return n + p.unread; }, 0) : 0; }
  };

  /* ── Экран чата: слева люди, справа переписка; на узком — по одному, «назад» на шаг ── */
  function mount(host, o) {
    o = o || {};
    var src = o.source || new Source(), T = src.table, own = !o.source, pane = 'list', who = null, cur = null, feeds = {}, draft = {}, strip = '', pick = 0, step = '', note = '', noteBad = false, sideNote = '', gone = false, wide = false, found = null, findNo = 0, findT = null, bans = null, sigs = {}, atEnd = true;
    var root = el('div', 'kc'), side = el('div', 'kc-side'), sHead = el('div', 'kc-head'), find = el('input', 'kc-find'), rows = el('div', 'kc-rows'), sMsg = el('div', 'kc-note');
    var main = el('div', 'kc-main'), mHead = el('div', 'kc-head'), acts2 = el('div', 'kc-acts kc-strip'), chips = el('div', 'kc-chips'), list = el('div', 'kc-list'), msg = el('div', 'kc-note'), form = el('div', 'kc-form'), inp = el('textarea', 'kc-inp'), go = el('button', 'kc-send'), tell = el('label', 'kc-tell'), box = el('input'), hint = el('div', 'kc-empty', 'Выберите разговор или нажмите «Написать»');
    list.setAttribute('role', 'log'); list.setAttribute('aria-live', 'polite'); list.tabIndex = 0; list.setAttribute('aria-label', 'Сообщения'); msg.setAttribute('role', 'status'); sMsg.setAttribute('role', 'status'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Показать сообщения из игры');
    inp.rows = 1; inp.maxLength = MAX; inp.placeholder = 'Сообщение'; inp.setAttribute('aria-label', 'Сообщение'); inp.setAttribute('enterkeyhint', 'send'); inp.autocomplete = 'off'; go.setAttribute('aria-label', 'Отправить'); go.appendChild(svg(SEND));
    find.type = 'search'; find.maxLength = 40; find.placeholder = 'Имя или логин игрока'; find.setAttribute('aria-label', 'Найти игрока'); find.autocomplete = 'off';
    box.type = 'checkbox'; tell.appendChild(box); tell.appendChild(el('span', '', 'Уведомить в Telegram')); tell.hidden = true;
    form.appendChild(inp); form.appendChild(go); [sHead, find, rows, sMsg].forEach(function (e) { side.appendChild(e); }); [mHead, acts2, chips, list, hint, msg, tell, form].forEach(function (e) { main.appendChild(e); }); root.appendChild(side); root.appendChild(main); host.appendChild(root);
    ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'wheel', 'contextmenu', 'click'].forEach(function (e) { root.addEventListener(e, function (ev) { ev.stopPropagation(); }, { passive: true }); });      // игра под чатом касаний не видит

    var user = function () { return cur && cur.user || src.data && src.data.me || null; };
    function act(text, fn, cls) { var b = el('button', 'kc-act' + (cls ? ' ' + cls : ''), text); b.onclick = function (e) { e.stopPropagation(); fn(b); }; return b; }
    function icon(d, label, fn, cls) { var b = el('button', 'kc-i' + (cls ? ' ' + cls : '')); b.setAttribute('aria-label', label); b.title = label; b.appendChild(svg(d)); b.onclick = fn; return b; }
    function closer(h) { if (o.onClose) h.appendChild(icon(CROSS, 'Закрыть чат', o.onClose, 'kc-x')); }
    function same(key, v) { v = JSON.stringify(v); if (sigs[key] === v) return true; sigs[key] = v; return false; }      // то же самое второй раз не рисуем: не сбиваются фокус и касание

    /* слева */
    function open(p) {
      if (!p) return; if (cur) { draft[who.id] = inp.value; cur.show(false); }
      who = p; strip = ''; pick = 0; step = ''; note = ''; box.checked = false; cur = feed(T ? T.game : null); inp.value = draft[p.id] || ''; cur.show(true); draw(); chat(false, true); if (matchMedia('(pointer:fine)').matches) inp.focus({ preventScroll: true });
    }
    function shut() { if (!cur) return; draft[who.id] = inp.value; cur.show(false); cur = who = null; strip = ''; draw(); src.poll(); var b = rows.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
    function feed(game) {
      var id = who.id, key = id + '|' + (game || ''), f = feeds[key]; if (f && !f.dead) return f; f = feeds[key] = new Feed(id, game);
      f.fn = function (what) { if (gone) return; if (f.user) { var r = src.rows.filter(function (p) { return p.id === id; })[0]; if (f.loaded && (r ? r.unread || !T && f.items.length && (!r.last || r.last.id !== f.items[f.items.length - 1].id) : !T && f.items.length)) src.poll(); } if (f === cur) chat(what === 'older'); };
      return f;
    }
    function filter(game) { if (cur.game === (game || null)) return; cur.show(false); cur = feed(game); pick = 0; cur.show(true); chat(false, true); }
    function to(name) { pane = name; sideNote = ''; sigs.rows = null; if (name === 'people') { find.value = ''; found = null; search(); } if (name === 'bans') { bans = null; mutes(); } draw(); if (name === 'people') find.focus({ preventScroll: true }); }
    function search() { var no = ++findNo; clearTimeout(findT); cloud().rpc('chat_find', { p_find: find.value.trim() }).then(function (r) { if (no !== findNo || gone) return; found = r; sideNote = ''; draw(); }, function (e) { if (no !== findNo || gone) return; sideNote = e.message; draw(); }); }
    find.oninput = function () { clearTimeout(findT); findT = setTimeout(search, 300); };
    function mutes() { cloud().rpc('chat_muted').then(function (r) { bans = r; sideNote = ''; if (!gone) draw(); }, function (e) { sideNote = e.message; if (!gone) draw(); }); }
    function person(p, sub, right) {
      var b = el('button', 'kc-p' + (who && who.id === p.id ? ' on' : '')), t = el('span', 'kc-pt'), a = el('span', 'kc-ava' + (p.online ? ' dot' : ''), initials(p.name)); a.setAttribute('aria-hidden', 'true');
      b.dataset.id = p.id; t.appendChild(el('b', '', p.name)); if (sub) t.appendChild(el('small', '', sub)); b.appendChild(a); b.appendChild(t); if (right) b.appendChild(right); b.onclick = function () { open({ id: p.id, name: p.name }); }; return b;
    }
    function empty(text) { rows.appendChild(el('div', 'kc-empty', text)); }
    function draw() {
      if (gone) return; var d = src.data, u = user();
      root.classList.toggle('wide', wide); root.classList.toggle('talk', !!cur); root.classList.toggle('pick', pane !== 'list');
      if (!same('head', [pane, !!T, u && [u.admin, u.tg, u.linked, u.notify], !!d])) {
        sHead.textContent = ''; if (pane !== 'list') sHead.appendChild(icon(BACK, 'Назад', function () { to('list'); }));
        sHead.appendChild(el('b', 'kc-title', pane === 'people' ? 'Кому написать' : pane === 'bans' ? 'Запрещено писать' : T ? 'Кому написать' : 'Чат'));
        if (pane === 'list' && !T) { var n = el('button', 'kc-new', 'Написать'); n.onclick = function () { to('people'); }; n.disabled = !d; sHead.appendChild(n); }
        closer(sHead);
      }
      find.hidden = pane !== 'people'; var s = sideNote || src.err && (src.err.code === 'OFFLINE' ? 'Нет связи. Список обновится, когда она вернётся' : src.err.message) || ''; sMsg.textContent = s; sMsg.hidden = !s; sMsg.classList.add('bad');
      if (same('rows', [pane, pane === 'list' ? [d && src.rows, u && [u.admin, u.tg, u.linked, u.notify]] : pane === 'people' ? found : bans, who && who.id])) return;
      var f = document.activeElement, id = f && rows.contains(f) ? f.dataset.id : null, top = rows.scrollTop; rows.textContent = '';
      if (pane === 'people') { if (!found) empty(sideNote ? '' : 'Загрузка…'); else { if (!found.length) empty(find.value.trim() ? 'Никого не нашлось. Проверьте имя или логин' : 'Писать пока некому'); found.forEach(function (p) { rows.appendChild(person(p, p.online ? 'в сети' : 'не в сети')); }); } }
      else if (pane === 'bans') {
        if (!bans) empty(sideNote ? '' : 'Загрузка…'); else if (!bans.length) empty('Писать никому не запрещено. Чтобы запретить, откройте переписку с игроком и нажмите «Ещё»');
        (bans || []).forEach(function (p) { var r = el('div', 'kc-mute'), n = el('div'); n.appendChild(el('b', '', p.name)); n.appendChild(el('small', '', p.until - Date.now() > 86400000 * 365 ? 'навсегда' : 'до ' + day(p.until).toLowerCase() + ' ' + clock(p.until))); r.appendChild(n); r.appendChild(act('Разрешить', function (b) { b.disabled = true; cloud().rpc('chat_mute', { p_player: p.id, p_hours: 0 }).then(mutes, function (e) { b.disabled = false; sideNote = e.message; draw(); }); })); rows.appendChild(r); });
      } else {
        if (!d) empty(src.err ? '' : 'Загрузка…'); else if (!src.rows.length) empty(T ? 'За столом пока никого нет' : 'Переписок пока нет. Нажмите «Написать» и выберите игрока');
        src.rows.forEach(function (p) {
          var r = el('span', 'kc-pr'), l = p.last; if (l) r.appendChild(el('time', '', when(l.at))); if (p.unread) { var n = el('i', 'kc-n', many(p.unread)); n.setAttribute('aria-label', 'новых: ' + p.unread); r.appendChild(n); }
          rows.appendChild(person(p, p.blocked ? 'Вы заблокировали' : l ? (l.mine ? 'Вы: ' : '') + l.text : '', r));
        });
        if (!T && u && (u.tg && u.linked || u.admin)) {
          var foot = el('div', 'kc-foot');
          if (u.tg && u.linked) { var b = el('button', 'kc-link', u.notify ? 'Уведомления в Telegram: да' : 'Уведомления в Telegram: нет'); b.setAttribute('aria-pressed', u.notify); b.title = 'Присылать ли вам сообщения чата в Telegram'; b.onclick = function () { b.disabled = true; cloud().rpc('chat_prefs', { p_notify: !u.notify }).then(function () { if (src.data) src.data.me.notify = !u.notify; if (cur && cur.user && cur.user !== u) cur.user.notify = !u.notify; src.poll(); }, function (e) { b.disabled = false; sideNote = e.message; draw(); }); }; foot.appendChild(b); }
          if (u.admin) { var q = el('button', 'kc-link', 'Кому запрещено писать'); q.onclick = function () { to('bans'); }; foot.appendChild(q); } rows.appendChild(foot);
        }
      }
      rows.scrollTop = top; if (id) Array.prototype.forEach.call(rows.querySelectorAll('.kc-p'), function (b) { if (b.dataset.id === id) b.focus({ preventScroll: true }); });
    }

    /* справа */
    function mhead() {
      if (same('mhead', [who && who.id, who && who.name, wide, src.rows.length > 1, strip])) return; mHead.textContent = '';
      if (cur && !wide && (!T || src.rows.length > 1)) mHead.appendChild(icon(BACK, 'К списку', shut, 'kc-back'));
      mHead.appendChild(el('b', 'kc-title', who ? who.name : '')); if (cur) { var m = icon(DOTS, 'Ещё', function () { strip = strip ? '' : 'more'; chat(); }); m.setAttribute('aria-expanded', !!strip); mHead.appendChild(m); } closer(mHead);
    }
    function size() { inp.style.height = 'auto'; inp.style.height = Math.min(110, inp.scrollHeight + 2) + 'px'; go.disabled = !inp.value.trim() || inp.disabled; }
    function tellUser(text, bad) { note = text || ''; noteBad = !!bad; if (cur) status(); }
    function block(on) { var f = cur, id = who.id; cloud().rpc('chat_block', { p_player: id, p_on: on }).then(function () { Object.keys(feeds).forEach(function (k) { if (feeds[k].who === id && feeds[k].peer) feeds[k].peer.blocked = on; }); strip = ''; src.poll(); if (cur === f) { tellUser(on ? '' : 'Блокировка снята'); chat(); } }, function (e) { tellUser(e.message, true); }); }
    function status() {
      var f = cur, u = f.user, e = f.err, p = f.peer, text = note, bad = noteBad, off = false, more = null;
      if (f.dead) { text = e.message; bad = true; off = true; }
      else if (navigator.onLine === false || e && e.code === 'OFFLINE') { text = 'Нет связи. Новые сообщения появятся, когда она вернётся'; bad = true; }
      else if (e) { text = e.message; bad = true; }
      else if (u && u.muted) { text = 'Администратор запретил вам писать' + (u.muted - Date.now() < 86400000 * 365 ? ' до ' + new Date(u.muted).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''); off = true; }
      else if (p && p.blocked) { text = 'Вы заблокировали этого игрока: его сообщения не приходят'; off = true; more = act('Разблокировать', function (b) { b.disabled = true; block(false); }); }
      else if (p && !p.can) { text = 'Сейчас этому игроку написать нельзя'; off = true; }
      msg.textContent = text; if (more) msg.appendChild(more); msg.hidden = !text; msg.classList.toggle('bad', bad); if (inp.disabled !== off) { inp.disabled = off; size(); }
      tell.hidden = !(o.notify && u && u.tg && !off);
      acts2.hidden = !strip || !u; acts2.textContent = ''; if (acts2.hidden) return;
      if (strip === 'mute') [['На час', 1], ['На день', 24], ['Навсегда', null]].forEach(function (h) { acts2.appendChild(act(h[0], function (b) { b.disabled = true; cloud().rpc('chat_mute', { p_player: who.id, p_hours: h[1] }).then(function () { strip = ''; tellUser('Игроку запрещено писать в чат'); }, function (e2) { strip = ''; tellUser(e2.message, true); }); })); });
      else { if (p) acts2.appendChild(act(p.blocked ? 'Разблокировать' : 'Заблокировать', function (b) { b.disabled = true; block(!p.blocked); })); if (u.admin) acts2.appendChild(act('Запретить писать всем', function () { strip = 'mute'; status(); })); }
      acts2.appendChild(act('Отмена', function () { strip = ''; chat(); }));
    }
    function gamesBar() {
      var g = cur.games.slice(); if (T && T.game && !g.some(function (x) { return x.id === T.game; })) g.unshift({ id: T.game, name: T.gameName }); if (cur.game && !g.some(function (x) { return x.id === cur.game; })) g.unshift({ id: cur.game, name: cur.game });
      chips.hidden = !g.length; if (same('chips', [who.id, g, cur.game])) return; chips.textContent = '';
      [{ id: null, name: 'Все' }].concat(g).forEach(function (x) { var b = el('button', 'kc-chip' + (cur.game === x.id ? ' on' : ''), x.name); b.setAttribute('aria-pressed', cur.game === x.id); b.onclick = function () { filter(x.id); }; chips.appendChild(b); });
    }
    function row(m, prev, mine) {
      var f = cur, r = el('div', 'kc-m' + (mine ? ' me' : '')), b = el('div', 'kc-b');
      if (prev && prev.mine === mine && m.at - prev.at < 300000 && !prev.cut) r.classList.add('same');
      b.appendChild(el('span', 'kc-t', m.text)); b.appendChild(el('time', '', m.id ? clock(m.at) : m.wait ? 'отправляется' : 'не отправлено')); r.appendChild(b);
      if (m.id && mine) {
        b.tabIndex = 0; b.setAttribute('role', 'button'); b.setAttribute('aria-expanded', pick === m.id); b.onclick = function () { if (String(window.getSelection && getSelection())) return; pick = pick === m.id ? 0 : m.id; step = ''; chat(); };
        if (pick === m.id) { var a = el('div', 'kc-acts'); a.appendChild(step === 'del' ? act('Точно удалить', function (q) { q.disabled = true; f.remove(m.id).then(function () { pick = 0; step = ''; if (cur === f) chat(); }, function (e) { tellUser(e.message, true); }); }, 'bad') : act('Удалить', function () { step = 'del'; chat(); })); a.appendChild(act('Отмена', function () { pick = 0; step = ''; chat(); })); r.appendChild(a); }
      }
      if (m.err) { r.classList.add('fail'); var w = el('div', 'kc-acts'); w.appendChild(el('span', 'kc-why', m.err.message)); w.appendChild(act('Повторить', function () { f.push(m).then(told, function () {}); })); w.appendChild(act('Убрать', function () { f.cancel(m); })); r.appendChild(w); }
      return r;
    }
    function chat(older, down) {
      if (gone) return; mhead(); var f = cur, all = [list, form, msg, tell, chips, acts2]; hint.hidden = !!f; if (!f) { all.forEach(function (e) { e.hidden = true; }); return; } list.hidden = form.hidden = false;
      var end = down || list.scrollHeight - list.scrollTop - list.clientHeight < 60, was = list.scrollHeight - list.scrollTop, a = document.activeElement, focus = a && a.dataset && list.contains(a) ? a.dataset.id : null;
      if (f.peer && who.name !== f.peer.name) { who.name = f.peer.name; mhead(); } gamesBar(); status(); list.textContent = '';
      if (!f.loaded) { if (!f.err) list.appendChild(el('div', 'kc-empty', 'Загрузка…')); return; }
      if (f.more) list.appendChild(act('Показать раньше', function (b) { b.disabled = true; f.older().catch(function (e) { tellUser(e.message, true); }); }, 'kc-more'));
      if (!f.items.length && !f.pend.length) list.appendChild(el('div', 'kc-empty', f.game ? 'В этой игре вы ещё не переписывались' : 'Сообщений пока нет. Их увидите только вы двое'));
      var prev = null; f.items.concat(f.pend).forEach(function (m) {
        var mine = !m.id || m.who !== f.who, tag = (m.game || '') + ':' + (m.room || ''), cut = false;
        if (!prev || day(prev.at) !== day(m.at)) { list.appendChild(el('div', 'kc-day', day(m.at))); cut = true; }
        if (prev ? prev.tag !== tag : m.game) { list.appendChild(el('div', 'kc-day kc-g', m.game ? m.gameName + ' · комната ' + m.room : 'Вне игры')); cut = true; }
        var r = row(m, cut ? null : prev, mine); if (m.id) r.querySelector('.kc-b').dataset.id = m.id; list.appendChild(r); prev = { at: m.at, tag: tag, mine: mine };
      });
      list.scrollTop = older ? list.scrollHeight - was : end ? list.scrollHeight : Math.max(0, list.scrollHeight - was);
      if (focus) { var q = list.querySelector('[data-id="' + focus + '"]'); if (q) q.focus({ preventScroll: true }); }
    }
    function told(m) { if (!m || !m.text) return; tellUser(m.told === null || m.told === undefined ? '' : m.told > 0 ? 'Уведомление в Telegram отправлено' : m.told < 0 ? 'Сообщение отправлено без уведомления: их можно посылать раз в 10 минут и не больше пяти в день' : 'Сообщение отправлено, но уведомление в Telegram сейчас не доставить'); }
    function send() {
      var t = inp.value.trim(), n = box.checked && !tell.hidden; if (!t || inp.disabled || !cur) return; if (cur.game && cur.game !== (T ? T.game : null)) filter(T ? T.game : null);      // своё сообщение должно быть видно
      inp.value = ''; draft[who.id] = ''; box.checked = false; size(); note = ''; cur.send(t, n, T ? { room: T.room, token: T.token, game: T.game, gameName: T.gameName } : null).then(told, function () {}); chat(false, true); if (!inp.disabled) inp.focus({ preventScroll: true });
    }
    go.onclick = send; inp.oninput = size;
    /** Один шаг назад. false — дальше только закрыть чат. */
    function back() {
      if (strip) { strip = ''; chat(); return true; } if (pick) { pick = 0; step = ''; chat(); return true; }
      if (cur && !wide && (!T || src.rows.length > 1)) { shut(); return true; } if (pane !== 'list') { to('list'); return true; } return false;
    }
    root.kcKey = function (e) {
      if (e.type !== 'keydown') return; if (e.key === 'Escape') { e.preventDefault(); if (!back() && o.onClose) o.onClose(); return; }
      if (e.target === inp && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
      if (e.target.classList.contains('kc-b') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); }
    };
    list.onscroll = function () { atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60; };
    function measure() { if (cur && atEnd) list.scrollTop = list.scrollHeight; var w = root.clientWidth >= COLS; if (w === wide) return; wide = w; draw(); chat(); }
    function update() { if (gone) return; draw(); mhead(); if (T && !cur && src.rows.length === 1) open(src.rows[0]); }      // соперник один — выбирать не из кого
    var ro = window.ResizeObserver && new ResizeObserver(measure); if (ro) ro.observe(root); src.fns.push(update); if (own) src.start(); wide = root.clientWidth >= COLS; size(); update(); if (!cur) chat();
    return { root: root, back: back, open: open, get unread() { return src.data ? src.unread : null; },
      destroy: function () { if (gone) return; gone = true; clearTimeout(findT); if (ro) ro.disconnect(); if (cur) cur.show(false); src.fns = src.fns.filter(function (f) { return f !== update; }); if (own) src.stop(); root.remove(); } };
  }
  /** Нажатие внутри чата разбираем сами; игре его видеть незачем: пробел и стрелки — это ходы. */
  function key(e) { var r = e.target && e.target.closest && e.target.closest('.kc'); if (!r) return false; if (r.kcKey) r.kcKey(e); return true; }

  /* ── В игре: круглая кнопка и лист чата ── */
  var S = null, desk = null, sit = '', fab = null, num = null, peek = null, panel = null, view = null, timer = null, bad = 0, old = null, peeked = -1, waiting = 0, buttons = [], POS = 'ku_chat_pos', SIZE = 46;
  function closePanel() { if (!panel) return; if (view.unread !== null && !view.source) waiting = view.unread; view.destroy(); panel.remove(); panel = view = null; if (window.kuBack && window.kuBack.kc) window.kuBack = old; vv(); if (fab) { fab.hidden = false; place(); } if (desk) desk.poll(); count(); }
  /** За столом есть кому писать — пишем им; в окне ожидания — обычный список разговоров. */
  function openPanel() {
    if (panel) return; panel = el('div', 'kc-dock'); document.body.appendChild(panel); var s = desk && desk.rows.length ? desk : null;
    view = mount(panel, { source: s, onClose: closePanel }); view.source = s; hidePeek(); if (fab) fab.hidden = true;
    old = window.kuBack; window.kuBack = function () { if (!view.back()) closePanel(); return true; }; window.kuBack.kc = true; vv();      // «Назад» сначала — шаг внутри чата
  }
  /** Экранная клавиатура закрывает низ: лист поднимается над ней. Размер знает только верхняя страница. */
  function vv() { var w = window; try { if (window.parent.visualViewport) w = window.parent; } catch (e) {} var v = w.visualViewport; if (!v) return; if (!vv.on) { vv.on = true; v.addEventListener('resize', vv); } document.documentElement.style.setProperty('--kc-kb', Math.max(0, Math.round(w.innerHeight - v.height - v.offsetTop)) + 'px'); }
  function hidePeek() { clearTimeout(hidePeek.t); if (peek) { peek.remove(); peek = null; } }
  function showPeek(m) {
    hidePeek(); if (panel || !fab || fab.hidden) return; peek = el('div', 'kc-peek'); peek.appendChild(el('b', '', m.name)); peek.appendChild(el('span', '', m.text)); document.body.appendChild(peek);
    var r = fab.getBoundingClientRect(), left = r.left > innerWidth / 2; peek.style.top = Math.max(4, Math.min(innerHeight - peek.offsetHeight - 4, r.top + (r.height - peek.offsetHeight) / 2)) + 'px'; if (left) peek.style.right = innerWidth - r.left + 8 + 'px'; else peek.style.left = r.right + 8 + 'px'; hidePeek.t = setTimeout(hidePeek, 4500);
  }
  function count() { var n = desk ? desk.unread : 0; if (num) { num.textContent = many(n); num.hidden = !n; fab.setAttribute('aria-label', n ? 'Чат, новых: ' + n : 'Чат'); } buttons = buttons.filter(function (b) { return b.isConnected; }); buttons.forEach(function (b) { b.textContent = 'Чат' + (waiting ? ' · ' + many(waiting) : ''); }); }

  /** Что сейчас на экране игры: кнопки — и выключенные тоже, — надписи и поля. Открыто окно — смотрим только в него. */
  function things() {
    var ov = document.querySelectorAll('.ku-overlay.open'), top = ov.length ? ov[ov.length - 1] : document.body, out = [], w, n, range = document.createRange(), area = innerWidth * innerHeight;
    function add(r, c) { if (r.width > 2 && r.height > 2 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight) out.push([r.left, r.top, r.right, r.bottom, c]); }
    var seen = function (e) { return !e.closest('.kc-fab,.kc-peek,.kn-ov') && (!e.checkVisibility || e.checkVisibility({ opacityProperty: true, visibilityProperty: true })); };
    top.querySelectorAll('button,a,input,select,textarea,label,[role=button],[role=slider],[onclick],canvas').forEach(function (e) { if (!seen(e)) return; var r = e.getBoundingClientRect(), field = e.tagName === 'CANVAS'; if (!field) add(r, 100); else if (APP !== 'billiard' && r.width * r.height < area * .8 && getComputedStyle(e).pointerEvents !== 'none') add(r, 40); });
    w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT); while ((n = w.nextNode())) { if (!n.nodeValue.trim() || !n.parentElement || /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName) || !seen(n.parentElement)) continue; range.selectNodeContents(n); add(range.getBoundingClientRect(), 12); }
    return out;
  }
  /** Насколько плохо поставить кнопку сюда. Клетки поля бывают просто блоками: их выдаёт указатель-рука. */
  function cost(x, y, list) {
    var s = 0, i, e, stack; list.forEach(function (r) { if (Math.min(r[2], x + SIZE) - Math.max(r[0], x) > 1 && Math.min(r[3], y + SIZE) - Math.max(r[1], y) > 1) s += r[4]; });
    if (s < 100) for (i = 0; i < 9; i++) {
      stack = document.elementsFromPoint(x + 1 + (i % 3) * (SIZE - 2) / 2, y + 1 + Math.floor(i / 3) * (SIZE - 2) / 2).filter(function (q) { return !q.closest('.kc-fab,.kc-peek'); }); e = stack[0]; if (!e || e === document.body || e === document.documentElement) continue;
      if (e.tagName !== 'CANVAS' && getComputedStyle(e).cursor === 'pointer') { s += 100; break; } if (e.closest('svg') || e.tagName === 'IMG') s += 4; else if (e.tagName === 'CANVAS') s += 1;
    }
    return s;
  }
  // эти игры пишут и рисуют поле прямо на холсте, там кнопка его не распознает: место на узком экране подобрано вручную. У бильярда стол занимает весь экран, борт закрыть можно (отрицательное — от правого и нижнего края, меньше единицы — доля высоты)
  var PLACE = { sand: [-0.5, 66], checkers: [-112, 8], woodblock: [8, -8], billiard: [3, .24], sudoku: [-54, 135] }, WIDE = { billiard: [130, 2] }, APP = (/\/apps\/([\w-]+)\//.exec(location.pathname) || [])[1];
  function put(x, y) { fab.style.left = Math.round(x) + 'px'; fab.style.top = Math.round(y) + 'px'; }
  function saved() { try { var p = JSON.parse(localStorage.getItem(POS)); p = p && p[innerWidth > innerHeight ? 'l' : 'p']; return p && isFinite(p[0]) && isFinite(p[1]) ? p : null; } catch (e) { return null; } }
  function clamp(x, y) { var g = 6; x = Math.max(g, Math.min(innerWidth - SIZE - g, x)); y = Math.max(g, Math.min(innerHeight - SIZE - g, y)); if (x < 66 && y < 66) y = 66; return [x, y]; }      // слева вверху — «←» платформы
  function place() {
    if (!fab || fab.hidden) return; var p = saved(); if (p) { p = clamp(p[0] * innerWidth, p[1] * innerHeight); put(p[0], p[1]); return; }
    var W = innerWidth, H = innerHeight, L = 8, R = W - SIZE - 8, best = null, y, list = things(), q = W < H ? W < 700 && PLACE[APP] : H < 500 && WIDE[APP];
    function tryAt(x, top) { if (best && !best[2]) return; var c = cost(x, top, list); if (c < 10) c = 0; if (!best || c < best[2]) best = [x, top, c]; }
    if (q) tryAt(q[0] === -0.5 ? (W - SIZE) / 2 : q[0] < 0 ? W + q[0] : q[0], q[1] < 0 ? H - SIZE + q[1] : q[1] < 1 ? H * q[1] : q[1]);
    tryAt(L, 68); for (y = 68; y <= H - SIZE - 6; y += 24) { tryAt(R, y); tryAt(L, y); } for (var x = 70; x < R; x += 24) { tryAt(x, 8); tryAt(x, H - SIZE - 8); } put(best[0], best[1]); bad = 0;
  }
  function watch() {      // экран игры сменился, и кнопка что-то закрыла — переехать; одной случайной встречи (подсказка, фишка в полёте) мало
    if (!S || !S.room) { drop(); return; } var now = (S.room.players || []).join('|') + S.room.status; if (now !== sit) { sit = now; if (desk) desk.poll(); }      // сел новый игрок — писать можно и ему
    if (!fab) return; var hide = !!document.querySelector('.kn-ov') || !!panel; if (fab.hidden !== hide) { fab.hidden = hide; if (!hide) place(); }
    if (hide || document.hidden || fab.drag || saved()) return; var r = fab.getBoundingClientRect(); bad = cost(r.left, r.top, things()) >= 10 ? bad + 1 : 0; if (bad > 1) place();
  }
  function makeFab() {
    fab = el('button', 'kc-fab'); fab.appendChild(svg(BUBBLE)); num = el('i', 'kc-n'); num.hidden = true; fab.appendChild(num); fab.title = 'Чат. Кнопку можно передвинуть'; fab.hidden = !!document.querySelector('.kn-ov'); document.body.appendChild(fab);
    var d = null; ['pointerdown', 'touchstart', 'mousedown', 'touchmove', 'keyup'].forEach(function (e) { fab.addEventListener(e, function (ev) { ev.stopPropagation(); }, { passive: true }); });
    fab.addEventListener('pointerdown', function (e) { var r = fab.getBoundingClientRect(); d = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, go: false }; fab.drag = true; try { fab.setPointerCapture(e.pointerId); } catch (x) {} });
    fab.addEventListener('pointermove', function (e) { if (!d) return; var dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.go && Math.hypot(dx, dy) < 9) return; d.go = true; hidePeek(); var p = clamp(d.l + dx, d.t + dy); put(p[0], p[1]); });
    var end = function (e) { if (!d) return; var went = d.go; d = null; fab.drag = false; if (went) { fab.moved = Date.now(); var r = fab.getBoundingClientRect(), all = {}; try { all = JSON.parse(localStorage.getItem(POS)) || {}; } catch (x) {} all[innerWidth > innerHeight ? 'l' : 'p'] = [r.left / innerWidth, r.top / innerHeight]; try { localStorage.setItem(POS, JSON.stringify(all)); } catch (x) {} } e.stopPropagation(); };
    fab.addEventListener('pointerup', end); fab.addEventListener('pointercancel', end);
    fab.addEventListener('click', function (e) { e.stopPropagation(); if (Date.now() - (fab.moved || 0) < 400) return; openPanel(); });
    place(); window.addEventListener('resize', place);
  }
  function unfab() { hidePeek(); if (fab) { fab.remove(); fab = num = null; window.removeEventListener('resize', place); } }
  function attach(sess) {
    if (!cloud() || !cloud().user || !sess.room || !sess.token) return; S = sess; if (desk && desk.table.room === sess.room.id && desk.table.token === sess.token) return;
    drop(); S = sess; sit = ''; peeked = -1; var d = desk = new Source({ room: sess.room.id, token: sess.token });
    d.fns.push(function () {
      if (d !== desk) return; if (d.dead) { drop(); return; } if (!d.data) return; var l = d.data.last, first = peeked < 0;
      if (!d.rows.length) { if (view && view.source === d) closePanel(); unfab(); } else if (!fab) { makeFab(); fab.hidden = fab.hidden || !!panel; }
      count(); if (l && l.id > peeked && !first) showPeek(l); peeked = Math.max(peeked, l ? l.id : 0);
    });
    d.start(); timer = setInterval(watch, 900);
  }
  function drop() { closePanel(); unfab(); clearInterval(timer); if (desk) { desk.stop(); desk = null; } S = null; count(); }
  function detach(sess) { if (S && S === sess) drop(); }
  function button(b) {
    b.hidden = true; b.textContent = 'Чат'; b.onclick = openPanel; if (!cloud() || !cloud().user) return;
    cloud().rpc('chat_list').then(function (d) { waiting = d.unread; b.hidden = false; buttons.push(b); count(); }, function () {});
  }
  window.KuChat = { mount: mount, attach: attach, detach: detach, button: button, open: openPanel, close: closePanel, key: key, hub: hub, get desk() { return desk; } };
})();
