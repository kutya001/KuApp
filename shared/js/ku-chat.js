/* KuChat — чат KuApp: общий для всех и свой в каждой комнате сетевой игры. Один компонент для меню и для игр.
 *
 *   KuChat.mount(элемент, { notify, onClose })   — общий чат целиком (меню); notify — показать «Уведомить в Telegram». Вернёт { destroy }
 *   KuChat.attach(сессия) / detach(сессия)       — кнопка чата поверх сетевой игры. Зовёт kunet.js, самой игре делать ничего не нужно
 *   KuChat.button(кнопка)                        — сделать кнопку входом в чат (лобби); спрятана, пока не ясно, что чат открыт этому игроку
 *   KuChat.key(событие)                          — нажатие внутри чата: до игры его не пускает kunet.js
 *
 * Права, частоту и длину проверяет база (supabase/migrations/*_chat.sql). Realtime приносит только сигнал «есть новое», текст всегда берёт chat_feed.
 * Чужой текст попадает на экран только через textContent: ни разметка, ни ссылки в нём не работают. */
(function () {
  'use strict';
  if (window.KuChat) return;
  var me = document.currentScript, base = me ? me.src.replace(/js\/ku-chat\.js.*$/, '') : 'shared/';
  if (!document.querySelector('link[href*="ku-chat.css"]')) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = base + 'css/ku-chat.css'; document.head.appendChild(l); }

  var MAX = 500, FATAL = { CHAT_OFF: 1, NOT_MEMBER: 1, NOT_READY: 1, TELEGRAM_REQUIRED: 1, AUTH_REQUIRED: 1 };
  var cloud = function () { return window.KuCloud; };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }
  function svg(d) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.appendChild(p); return s; }
  var BUBBLE = 'M20 5H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3v4l5-4h8a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z', CROSS = 'M18 6 6 18M6 6l12 12', SEND = 'M4 12h15M13 6l6 6-6 6';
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

  /* ── Лента одного канала: сообщения, опрос, отправка ── */
  function Feed(room, token) {
    this.room = room || null; this.token = token || null; this.items = []; this.pend = []; this.last = 0; this.more = false; this.loaded = false; this.open = true; this.user = null; this.unread = 0;
    this.err = null; this.dead = false; this.at = 0; this.fails = 0; this.live = false; this.shown = 0; this.on = false; this.timer = null; this.busy = null; this.again = false; this.fns = [];
    this.key = 'ku_chat_seen_' + this.room; try { this.seen = +sessionStorage.getItem(this.key) || 0; } catch (e) { this.seen = 0; }
  }
  Feed.prototype = {
    args: function (o) { if (this.room) { o.p_room = this.room; o.p_token = this.token; } return o; },
    say: function (what) { this.fns.slice().forEach(function (f) { f(what); }); },
    start: function () {
      if (this.on) return; this.on = true; var self = this;
      this.off = hub.on('chat:' + (this.room || 'all'), function (event, m) {
        if (event === 'live') { var was = self.live; self.live = m; if (m && !was) self.poll(); return; }
        if (event === 'gone') { self.drop([m.id]); return; }
        if (m.id > self.last) self.poll();
      });
      this.wake = function () { if (!document.hidden) self.poll(); }; document.addEventListener('visibilitychange', this.wake); window.addEventListener('online', this.wake); this.poll();
    },
    stop: function () { if (!this.on) return; this.on = false; clearTimeout(this.timer); this.off(); document.removeEventListener('visibilitychange', this.wake); window.removeEventListener('online', this.wake); },
    /** Лента на экране (n = 1) или уже нет (−1): от этого зависят частота опроса и отметка «прочитано». */
    show: function (n) { this.shown += n; if (this.shown) { this.start(); this.read(); this.poll(); } else if (!this.room) this.stop(); },
    read: function () { if (!this.shown || document.hidden) return; if (this.room && this.last > this.seen) { this.seen = this.last; try { sessionStorage.setItem(this.key, this.seen); } catch (e) {} } this.count(); },
    count: function () { var self = this, n = this.room ? this.items.filter(function (m) { return m.id > self.seen && m.who !== self.user.id; }).length : this.unread; if (n !== this.n) { this.n = n; this.say('count'); } },
    poll: function () {
      var self = this; clearTimeout(this.timer); if (!this.on || this.dead || document.hidden) return Promise.resolve();
      if (this.busy) { this.again = true; return this.busy; }
      if (this.loaded && Date.now() - this.at > 9 * 60000) { this.items = []; this.last = 0; this.loaded = false; }      // долго не спрашивали: про удалённое сервер помнит 10 минут, берём заново
      var first = !this.loaded, p = this.busy = cloud().rpc('chat_feed', this.args({ p_after: first ? null : this.last, p_limit: first ? 40 : 100, p_read: !this.room && !!this.shown })).then(function (d) {
        self.busy = null; self.fresh = !first; if (first) self.more = d.more; self.loaded = true; self.at = Date.now(); self.fails = 0; self.err = null; self.user = d.me; self.open = d.open; self.unread = d.unread; self.take(d.items); self.drop(d.gone, true); self.read(); self.count(); self.say('feed');
        if (!first && d.more) self.again = true;
      }, function (e) { self.busy = null; self.fails++; self.err = e; if (FATAL[e.code]) self.dead = true; self.say('feed'); }).then(function () {
        clearTimeout(self.timer); if (!self.on || self.dead) return; if (self.again && !self.fails) { self.again = false; return self.poll(); } self.again = false;
        var wait = self.fails ? Math.min(60000, 3000 * Math.pow(2, self.fails - 1)) : self.live ? 45000 : self.shown ? 4000 : 10000; self.timer = setTimeout(function () { self.poll(); }, wait);
      });
      return p;
    },
    take: function (list) {
      var self = this, fresh = [];
      list.forEach(function (m) {
        self.pend = self.pend.filter(function (p) { return p.uid !== m.uid || m.who !== self.user.id; });
        if (!self.items.some(function (x) { return x.id === m.id; })) { self.items.push(m); if (m.id > self.last) { if (self.fresh && m.who !== self.user.id) fresh.push(m); } }
      });
      self.items.sort(function (a, b) { return a.id - b.id; }); if (self.items.length) self.last = Math.max(self.last, self.items[self.items.length - 1].id);
      if (fresh.length) self.fns.slice().forEach(function (f) { f('new', fresh[fresh.length - 1]); });
    },
    drop: function (ids, quiet) { var n = this.items.length; this.items = this.items.filter(function (m) { return ids.indexOf(m.id) < 0; }); if (n !== this.items.length && this.user) { this.count(); if (!quiet) this.say('feed'); } },
    older: function () {
      var self = this; if (!this.more || this.old || !this.items.length) return Promise.resolve(); this.old = true;
      return cloud().rpc('chat_feed', this.args({ p_before: this.items[0].id })).then(function (d) { self.old = false; self.more = d.more; self.take(d.items); self.say('older'); }, function (e) { self.old = false; self.say('feed'); throw e; });
    },
    /** Своё сообщение видно сразу; номер у повтора тот же, поэтому дважды оно не запишется. */
    send: function (text, notify) { var p = { uid: uuid(), text: text, at: Date.now(), notify: !!notify }; this.pend.push(p); return this.push(p); },
    push: function (p) {
      var self = this; p.err = null; p.wait = true; this.say('feed');
      return cloud().rpc('chat_send', this.args({ p_id: p.uid, p_text: p.text, p_notify: p.notify })).then(function (m) {
        self.pend = self.pend.filter(function (x) { return x !== p; });
        // между последним известным и своим могло прийти чужое: последним своё не считаем, опрос доберёт остальное
        if (!m.gone && !self.items.some(function (x) { return x.id === m.id; })) { self.items.push(m); self.items.sort(function (a, b) { return a.id - b.id; }); } self.say('feed'); self.poll(); return m;
      }, function (e) { p.wait = false; p.err = e; self.say('feed'); throw e; });
    },
    cancel: function (p) { this.pend = this.pend.filter(function (x) { return x !== p; }); this.say('feed'); },
    remove: function (id) { var self = this; return cloud().rpc('chat_delete', { p_id: id }).then(function () { self.drop([id]); }); }
  };
  var general = null; function all() { return general && !general.dead ? general : (general = new Feed()); }
  if (cloud() && cloud().onUser) cloud().onUser(function (u) { if (general && general.user && (!u || u.playerId !== general.user.id)) { general.stop(); general.dead = true; } });

  /* ── Экран чата: вкладки, лента, поле ── */
  function mount(host, o) {
    o = o || {};
    var tabs = o.room ? [['room', 'Комната', o.room], ['all', 'Общий', all()]] : [['all', 'Чат', all()]], cur = null, pick = 0, step = '', note = '', noteBad = false, draft = {}, gone = false, offs = [], admin = null;
    var root = el('div', 'kc'), head = el('div', 'kc-head'), bar = el('div', 'kc-tabs'), tools = el('div', 'kc-tools'), list = el('div', 'kc-list'), msg = el('div', 'kc-note'), form = el('div', 'kc-form'), inp = el('textarea', 'kc-inp'), go = el('button', 'kc-send'), tell = el('label', 'kc-tell'), box = el('input');
    list.setAttribute('role', 'log'); list.setAttribute('aria-live', 'polite'); list.tabIndex = 0; list.setAttribute('aria-label', 'Сообщения'); msg.setAttribute('role', 'status');
    inp.rows = 1; inp.maxLength = MAX; inp.placeholder = 'Сообщение'; inp.setAttribute('aria-label', 'Сообщение'); inp.setAttribute('enterkeyhint', 'send'); inp.autocomplete = 'off'; go.setAttribute('aria-label', 'Отправить'); go.appendChild(svg(SEND));
    box.type = 'checkbox'; tell.appendChild(box); tell.appendChild(el('span', '', 'Уведомить в Telegram')); tell.hidden = true;
    tabs.forEach(function (t) {
      var b = el(o.room ? 'button' : 'b', 'kc-tab', t[1]), n = el('i', 'kc-n'); n.hidden = true; b.appendChild(n); t.btn = b; t.n = n; bar.appendChild(b); if (o.room) { b.setAttribute('role', 'tab'); b.onclick = function () { tab(t); }; }
      var f = function (what) { if (what === 'count' || what === 'feed') badge(); if (t === cur && what !== 'count' && what !== 'new') draw(what === 'older'); }; t[2].fns.push(f); offs.push(function () { t[2].fns = t[2].fns.filter(function (x) { return x !== f; }); });
    });
    if (o.room) bar.setAttribute('role', 'tablist');
    head.appendChild(bar); head.appendChild(tools);
    if (o.onClose) { var x = el('button', 'kc-x'); x.setAttribute('aria-label', 'Закрыть чат'); x.appendChild(svg(CROSS)); x.onclick = o.onClose; head.appendChild(x); }
    form.appendChild(inp); form.appendChild(go); [head, list, msg, tell, form].forEach(function (e) { root.appendChild(e); }); host.appendChild(root);
    ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'wheel', 'contextmenu', 'click'].forEach(function (e) { root.addEventListener(e, function (ev) { ev.stopPropagation(); }, { passive: true }); });      // игра под чатом касаний не видит

    function badge() { tabs.forEach(function (t) { var n = t[0] === 'all' && o.room ? (t[2].on ? t[2].n || 0 : o.room.unread) : t[2].n || 0; t.n.textContent = many(n); t.n.hidden = !n || t === cur || !o.room; }); }
    function tab(t) {
      if (cur === t) return; if (cur) { draft[cur[0]] = inp.value; cur[2].show(-1); }
      cur = t; pick = 0; step = ''; note = ''; tabs.forEach(function (q) { q.btn.classList.toggle('on', q === t); if (o.room) q.btn.setAttribute('aria-selected', q === t); });
      inp.value = draft[t[0]] || ''; size(); t[2].show(1); badge(); draw(false, true);
    }
    function size() { inp.style.height = 'auto'; inp.style.height = Math.min(110, inp.scrollHeight + 2) + 'px'; go.disabled = !inp.value.trim() || inp.disabled; }
    function tellUser(text, bad) { note = text || ''; noteBad = !!bad; status(); }
    function status() {
      var f = cur[2], u = f.user, e = f.err, text = note, bad = noteBad, off = false;
      if (f.dead) { text = e.message; bad = true; off = true; }
      else if (navigator.onLine === false || e && e.code === 'OFFLINE') { text = 'Нет связи. Новые сообщения появятся, когда она вернётся'; bad = true; }
      else if (e) { text = e.message; bad = true; }
      else if (u && u.muted) { text = 'Администратор запретил вам писать' + (u.muted - Date.now() < 86400000 * 365 ? ' до ' + new Date(u.muted).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''); off = true; }
      else if (!f.open) { text = 'Соперник вышел, комната закрыта'; off = true; }
      msg.textContent = text; msg.hidden = !text; msg.classList.toggle('bad', bad); if (inp.disabled !== off) { inp.disabled = off; size(); }
      tell.hidden = !(o.notify && !cur[2].room && u && u.tg && !off);
      tools.textContent = ''; if (!o.notify || !u) return;
      if (u.tg && u.linked) { var b = el('button', 'kc-link', u.notify ? 'Уведомления: да' : 'Уведомления: нет'); b.setAttribute('aria-pressed', u.notify); b.title = 'Присылать ли вам в Telegram сообщения чата'; b.onclick = function () { b.disabled = true; cloud().rpc('chat_prefs', { p_notify: !u.notify }).then(function () { u.notify = !u.notify; status(); }, function (er) { tellUser(er.message, true); }); }; tools.appendChild(b); }
      if (u.admin) { var a = el('button', 'kc-link', admin ? 'Сообщения' : 'Запреты'); a.onclick = function () { if (admin) { admin = null; draw(false, true); } else mutes(); }; tools.appendChild(a); }
    }
    /** Администратор: кому запрещено писать. */
    function mutes() { cloud().rpc('chat_muted').then(function (rows) { admin = rows; draw(); }, function (e) { tellUser(e.message, true); }); }
    function act(text, fn, cls) { var b = el('button', 'kc-act' + (cls ? ' ' + cls : ''), text); b.onclick = function (e) { e.stopPropagation(); fn(b); }; return b; }
    function run(p, ok) { p.then(function () { pick = 0; step = ''; tellUser(ok); draw(); }, function (e) { tellUser(e.message, true); }); }
    function acts(m) {
      var f = cur[2], mine = m.who === f.user.id, a = el('div', 'kc-acts');
      if (step === 'mute') [['На час', 1], ['На день', 24], ['Навсегда', null]].forEach(function (h) { a.appendChild(act(h[0], function () { run(cloud().rpc('chat_mute', { p_player: m.who, p_hours: h[1] }), m.name + ': писать запрещено'); })); });
      else if (step === 'del') a.appendChild(act('Точно удалить', function (b) { b.disabled = true; run(f.remove(m.id), ''); }, 'bad'));
      else { a.appendChild(act('Удалить', function () { step = 'del'; draw(); })); if (f.user.admin && !mine) a.appendChild(act('Запретить писать', function () { step = 'mute'; draw(); })); }
      a.appendChild(act('Отмена', function () { pick = 0; step = ''; draw(); })); return a;
    }
    function row(m, prev, mine) {
      var f = cur[2], r = el('div', 'kc-m' + (mine ? ' me' : '')), can = m.id && (mine || f.user.admin), b = el('div', 'kc-b'), same = prev && prev.who === m.who && m.at - prev.at < 300000 && day(prev.at) === day(m.at);
      if (!mine && !same) r.appendChild(el('span', 'kc-who', m.name));
      b.appendChild(el('span', 'kc-t', m.text)); b.appendChild(el('time', '', m.id ? clock(m.at) : m.wait ? 'отправляется' : 'не отправлено')); r.appendChild(b); if (same) r.classList.add('same');
      if (can) { b.tabIndex = 0; b.setAttribute('role', 'button'); b.setAttribute('aria-expanded', pick === m.id); b.onclick = function () { if (String(window.getSelection && getSelection())) return; pick = pick === m.id ? 0 : m.id; step = ''; draw(); }; if (pick === m.id) r.appendChild(acts(m)); }
      if (m.err) { r.classList.add('fail'); var a = el('div', 'kc-acts'); a.appendChild(el('span', 'kc-why', m.err.message)); a.appendChild(act('Повторить', function () { f.push(m).then(told, function () {}); })); a.appendChild(act('Убрать', function () { f.cancel(m); })); r.appendChild(a); }
      return r;
    }
    function draw(older, down) {
      if (gone) return; var f = cur[2], end = down || list.scrollHeight - list.scrollTop - list.clientHeight < 60, was = list.scrollHeight - list.scrollTop, focus = document.activeElement && document.activeElement.dataset && list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      status(); list.textContent = '';
      if (admin) {
        if (!admin.length) list.appendChild(el('div', 'kc-empty', 'Писать никому не запрещено. Чтобы запретить, нажмите на сообщение игрока.'));
        admin.forEach(function (p) { var r = el('div', 'kc-mute'), n = el('div'); n.appendChild(el('b', '', p.name)); n.appendChild(el('small', '', p.until - Date.now() > 86400000 * 365 ? 'навсегда' : 'до ' + day(p.until).toLowerCase() + ' ' + clock(p.until))); r.appendChild(n); r.appendChild(act('Разрешить', function (b) { b.disabled = true; cloud().rpc('chat_mute', { p_player: p.id, p_hours: 0 }).then(mutes, function (e) { b.disabled = false; tellUser(e.message, true); }); })); list.appendChild(r); });
        return;
      }
      if (!f.loaded) { if (!f.err) list.appendChild(el('div', 'kc-empty', 'Загрузка…')); return; }
      if (f.more) { var b = act('Показать раньше', function () { b.disabled = true; f.older().catch(function (e) { tellUser(e.message, true); }); }, 'kc-more'); list.appendChild(b); }
      if (!f.items.length && !f.pend.length) list.appendChild(el('div', 'kc-empty', f.room ? 'Здесь пишут только игроки этой комнаты' : 'Пока никто ничего не написал'));
      var prev = null; f.items.concat(f.pend).forEach(function (m) { if (!prev || day(prev.at) !== day(m.at)) list.appendChild(el('div', 'kc-day', day(m.at))); var r = row(m, prev, !m.id || m.who === f.user.id); if (m.id) r.querySelector('.kc-b').dataset.id = m.id; list.appendChild(r); prev = m; });
      list.scrollTop = older ? list.scrollHeight - was : end ? list.scrollHeight : list.scrollHeight - was; if (!older && !end) list.scrollTop = Math.max(0, list.scrollTop);
      if (focus) { var q = list.querySelector('[data-id="' + focus + '"]'); if (q) q.focus({ preventScroll: true }); }
    }
    function told(m) {
      if (!m || !m.text) return; if (m.told === null || m.told === undefined) return tellUser('');
      tellUser(m.told > 0 ? 'Уведомление в Telegram отправлено: ' + m.told : m.told < 0 ? 'Сообщение отправлено без уведомления: их можно посылать раз в 10 минут и не больше пяти в день' : 'Сообщение отправлено, но уведомить некого: Telegram не привязан или уведомления выключены', false);
    }
    function send() { var t = inp.value.trim(); if (!t || inp.disabled) return; var n = box.checked && !tell.hidden; admin = null; inp.value = ''; box.checked = false; size(); note = ''; cur[2].send(t, n).then(told, function () {}); draw(false, true); if (!inp.disabled) inp.focus({ preventScroll: true }); }
    go.onclick = send; inp.oninput = size;
    root.kcKey = function (e) {
      if (e.type !== 'keydown') return; if (e.key === 'Escape') { if (pick) { pick = 0; step = ''; draw(); } else if (o.onClose) o.onClose(); e.preventDefault(); return; }
      if (e.target === inp && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
      if (e.target.classList.contains('kc-b') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); }
    };
    tab(tabs[o.tab === 'all' && o.room ? 1 : 0]);
    return { root: root, focus: function () { inp.focus({ preventScroll: true }); }, destroy: function () { if (gone) return; gone = true; cur[2].show(-1); offs.forEach(function (f) { f(); }); root.remove(); } };
  }
  /** Нажатие внутри чата разбираем сами; игре его видеть незачем: пробел и стрелки — это ходы. */
  function key(e) { var r = e.target && e.target.closest && e.target.closest('.kc'); if (!r) return false; if (r.kcKey) r.kcKey(e); return true; }

  /* ── В игре: круглая кнопка и лист чата ── */
  var S = null, feed = null, fab = null, num = null, peek = null, panel = null, view = null, timer = null, bad = 0, back = null, buttons = [], POS = 'ku_chat_pos', SIZE = 46;
  function closePanel() { if (!panel) return; view.destroy(); panel.remove(); panel = view = null; if (window.kuBack && window.kuBack.kc) window.kuBack = back; vv(); if (fab) { fab.hidden = false; place(); } count(); }
  function openPanel(tabName) {
    if (panel) return; panel = el('div', 'kc-dock'); document.body.appendChild(panel);
    view = mount(panel, { room: feed, tab: tabName, onClose: closePanel }); hidePeek(); if (fab) fab.hidden = true;
    back = window.kuBack; window.kuBack = function () { closePanel(); return true; }; window.kuBack.kc = true;      // «Назад» сначала закрывает чат
    vv(); if (matchMedia('(pointer:fine)').matches) view.focus();
  }
  /** Экранная клавиатура закрывает низ: лист поднимается над ней. Размер знает только верхняя страница. */
  function vv() { var w = window; try { if (window.parent.visualViewport) w = window.parent; } catch (e) {} var v = w.visualViewport; if (!v) return; if (!vv.on) { vv.on = true; v.addEventListener('resize', vv); } document.documentElement.style.setProperty('--kc-kb', Math.max(0, Math.round(w.innerHeight - v.height - v.offsetTop)) + 'px'); }
  function hidePeek() { clearTimeout(hidePeek.t); if (peek) { peek.remove(); peek = null; } }
  function showPeek(m) {
    hidePeek(); if (panel || !fab || fab.hidden) return; peek = el('div', 'kc-peek'); peek.appendChild(el('b', '', m.name)); peek.appendChild(el('span', '', m.text)); document.body.appendChild(peek);
    var r = fab.getBoundingClientRect(), left = r.left > innerWidth / 2; peek.style.top = Math.max(4, Math.min(innerHeight - peek.offsetHeight - 4, r.top + (r.height - peek.offsetHeight) / 2)) + 'px'; if (left) peek.style.right = innerWidth - r.left + 8 + 'px'; else peek.style.left = r.right + 8 + 'px'; hidePeek.t = setTimeout(hidePeek, 4500);
  }
  function count() { var n = feed ? feed.n || 0 : 0; if (num) { num.textContent = many(n); num.hidden = !n; fab.setAttribute('aria-label', n ? 'Чат, новых: ' + n : 'Чат'); } buttons = buttons.filter(function (b) { return b.isConnected; }); buttons.forEach(function (b) { b.textContent = 'Чат' + (n ? ' · ' + many(n) : ''); }); }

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
    if (!fab) return; var lobby = !!document.querySelector('.kn-ov'), hide = lobby || !!panel; if (fab.hidden !== hide) { fab.hidden = hide; if (!hide) place(); }
    if (S && !S.room) { detach(S); return; } if (hide || document.hidden || fab.drag || saved()) return; var r = fab.getBoundingClientRect(); bad = cost(r.left, r.top, things()) >= 10 ? bad + 1 : 0; if (bad > 1) place();
  }
  function makeFab() {
    fab = el('button', 'kc-fab'); fab.appendChild(svg(BUBBLE)); num = el('i', 'kc-n'); num.hidden = true; fab.appendChild(num); fab.title = 'Чат. Кнопку можно передвинуть'; fab.hidden = !!document.querySelector('.kn-ov'); document.body.appendChild(fab);
    var d = null; ['pointerdown', 'touchstart', 'mousedown', 'touchmove', 'keyup'].forEach(function (e) { fab.addEventListener(e, function (ev) { ev.stopPropagation(); }, { passive: true }); });
    fab.addEventListener('pointerdown', function (e) { var r = fab.getBoundingClientRect(); d = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, go: false }; fab.drag = true; try { fab.setPointerCapture(e.pointerId); } catch (x) {} });
    fab.addEventListener('pointermove', function (e) { if (!d) return; var dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.go && Math.hypot(dx, dy) < 9) return; d.go = true; hidePeek(); var p = clamp(d.l + dx, d.t + dy); put(p[0], p[1]); });
    var end = function (e) { if (!d) return; var went = d.go; d = null; fab.drag = false; if (went) { fab.moved = Date.now(); var r = fab.getBoundingClientRect(), all = {}; try { all = JSON.parse(localStorage.getItem(POS)) || {}; } catch (x) {} all[innerWidth > innerHeight ? 'l' : 'p'] = [r.left / innerWidth, r.top / innerHeight]; try { localStorage.setItem(POS, JSON.stringify(all)); } catch (x) {} } e.stopPropagation(); };
    fab.addEventListener('pointerup', end); fab.addEventListener('pointercancel', end);
    fab.addEventListener('click', function (e) { e.stopPropagation(); if (Date.now() - (fab.moved || 0) < 400) return; openPanel(); });
    place(); timer = setInterval(watch, 900); window.addEventListener('resize', place);
  }
  function attach(sess) {
    if (!cloud() || !cloud().user || !sess.room || !sess.token) return; S = sess; if (feed && feed.room === sess.room.id && feed.token === sess.token) return;
    drop(); S = sess; var f = feed = new Feed(sess.room.id, sess.token);
    f.fns.push(function (what, m) { if (f !== feed) return; if (what === 'count') count(); if (what === 'new') showPeek(m); if (what === 'feed') { if (f.dead) drop(); else if (f.loaded && !fab) { makeFab(); count(); } } });
    f.start();
  }
  function drop() { closePanel(); hidePeek(); clearInterval(timer); if (fab) { fab.remove(); fab = num = null; window.removeEventListener('resize', place); } if (feed) { feed.stop(); feed = null; } S = null; count(); }
  function detach(sess) { if (S && S === sess) drop(); }
  var can = null;
  function button(b) {
    b.hidden = true; b.textContent = 'Чат'; b.onclick = function () { openPanel(feed ? 'room' : 'all'); }; if (!cloud() || !cloud().user) return;
    (can || (can = cloud().rpc('chat_feed', { p_limit: 1 }).catch(function (e) { can = null; throw e; }))).then(function () { b.hidden = false; buttons.push(b); count(); }, function () {});
  }
  window.KuChat = { mount: mount, attach: attach, detach: detach, button: button, open: openPanel, close: closePanel, key: key, hub: hub, get feed() { return feed; } };
})();
