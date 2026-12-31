'use strict';
/* «Онлайн»: кто сейчас на сайте, приглашения, быстрая игра, итоги партий.
 * Нагрузка: одна короткая отметка в минуту, пока вкладка на экране; списки запрашиваются, только пока открыт раздел.
 * Приглашение приходит мгновенно в личный канал; без Realtime — с ближайшей отметкой. */
const Online = (() => {
  const PING_LIVE = 55000, PING_POLL = 15000, LIST_EVERY = 15000;
  let timer = null, listTimer = null, off = null, topic = null, live = false, count = 0, home = null, homeErr = null;
  let inRoom = '';                                    // комната, в которую уже вошли: приглашение в неё не показываем
  let want = null, find = '', found = null, findNo = 0;      // открыть по ссылке из Telegram; поиск игрока
  const queue = [], seen = new Set();                 // приглашения на показ; уже показанные
  const ready = () => KuCloud.configured && !!KuCloud.user;

  /* ── Отметка и личный канал ── */
  async function ping() {
    clearTimeout(timer);
    if (!ready() || document.hidden) return;
    try {
      const r = await KuCloud.rpc('online_ping', { p_app: session?.appId || '' });
      if (r) { count = r.online; Chat.count(r.chat); r.invites.forEach(receive); }
    } catch {}
    clearTimeout(timer);
    timer = setTimeout(ping, live ? PING_LIVE : PING_POLL);
  }
  function listen() {
    const t = ready() ? 'player:' + KuCloud.user.playerId : null;
    if (t === topic) return;
    if (off) { off(); off = null; }
    topic = t; live = false; home = null;
    if (!t) { clearTimeout(timer); queue.length = 0; drawInvite(); return; }
    KuCloud.channel(t, '*', (m, event) => {
      if (event === 'invite') receive(m);
      else if (event === 'joined') { if (!(appOpen() && session.appId === m.app)) receive({ ...m, joined: true }); }
      else if (event === 'declined') toast(`${m.name}: сейчас не может играть`);
    }, on => { live = on; }).then(f => { if (topic === t) off = f; else f(); }, () => {});
    ping();
  }

  /* ── Приглашение поверх любой игры ── */
  function receive(i) {
    if (!i || seen.has(i.id) || !canPlay(i.app) || i.room === inRoom && appOpen()) return;
    seen.add(i.id); queue.push(i); drawInvite();
    setTimeout(() => drop(i.id), 90000);
  }
  function drop(id) { const n = queue.findIndex(q => q.id === id); if (n >= 0) { queue.splice(n, 1); drawInvite(); } }
  function drawInvite() {
    const i = queue[0], el = $('invite');
    el.hidden = !i;
    if (!i || el.dataset.id === i.id) return;
    el.dataset.id = i.id;
    el.innerHTML = `<span class="avatar">${esc(initials(i.name))}</span><div><b>${esc(i.name)}</b><small>${i.joined ? 'уже в комнате' : 'зовёт в игру'}: ${esc(appName(i.app))}${i.label ? ' · ' + esc(i.label) : ''}</small></div>
      <div class="btns"><button class="btn sm ghost" data-inv="no">${i.joined ? 'Закрыть' : 'Отказаться'}</button><button class="btn sm primary" data-inv="yes">Играть</button></div>`;
  }
  $('invite').addEventListener('click', e => {
    const b = e.target.closest('[data-inv]'), i = queue[0];
    if (!b || !i) return;
    drop(i.id);
    if (b.dataset.inv === 'yes') play(i.app, { join: i.room });
    else if (!i.joined) KuCloud.rpc('invite_decline', { p_id: i.id }).catch(() => {});
  });

  /** Открыть игру сразу с нужным действием: { join } | { invite } | { quick }. */
  function play(appId, intent) {
    inRoom = intent?.join || ''; queue.filter(i => i.room === inRoom).forEach(i => drop(i.id));
    launchApp(appId, intent);
  }

  /** Ссылка из Telegram: ?play=игра&room=КОД — в комнату, &call=ИД — позвать в ответ. Не вошёл — сначала вход. */
  function arrive(q) {
    const app = q.get('play'); if (!app) return;
    const room = q.get('room'), call = q.get('call');
    want = { app, intent: room ? { join: room } : call ? { invite: { id: call, name: 'Игрок' } } : null };
    if (KuCloud.user) goWant(); else openLogin('login');
  }
  function goWant() { if (want && ready() && !KuCloud.user.gate) { const w = want; want = null; Access.load().then(() => play(w.app, w.intent)); } }      // что открыто этому игроку, известно только после ответа

  /* ── Позвать любого игрока: поиск не перерисовывается вместе со страницей, чтобы не сбивать набор ── */
  async function search() {
    const no = ++findNo, q = find.trim();
    try { const r = await KuCloud.rpc('players_find', { p_find: q }); if (no === findNo) { found = r; drawFound(); } } catch (e) { if (no === findNo && $('on-found')) $('on-found').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  function drawFound() {
    const el = $('on-found'); if (!el || !found) return;
    const list = found.map((p, i) => [p, i]).filter(([p]) => find.trim() || !p.online).slice(0, find.trim() ? 30 : 6);      // кто на сайте, показан выше
    el.innerHTML = list.map(([p, i]) => `<div class="user-row"><span class="avatar${p.online ? ' dot' : ''}">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><small>${p.online ? 'в сети' : 'не в сети' + (p.seen ? ' · заходил(а) ' + formatRelative(new Date(p.seen)) : '')}</small></div><button class="btn sm${p.online ? ' primary' : ''}" data-ask="${i}">Позвать</button></div>`).join('')
      || `<p class="muted">${find.trim() ? 'Никого не нашлось. Проверьте имя или логин.' : 'Введите имя или логин.'}</p>`;
  }

  /* ── Страница ── */
  const games = () => allGames().filter(g => tagsOf(g).includes('online') && !g.lock);
  const RESULT = { w: ['Победа', 'good'], l: ['Поражение', 'bad'], d: ['Ничья', ''] };
  async function load() {
    clearTimeout(listTimer);
    if (page !== 'online' || !ready() || document.hidden || appOpen()) return;
    try { home = await KuCloud.rpc('online_home'); homeErr = null; } catch (e) { homeErr = e; }
    draw();
    clearTimeout(listTimer);
    listTimer = setTimeout(load, LIST_EVERY);
  }
  function draw() {
    if (page !== 'online') return;
    const root = $('tab-online');
    if (!$('on-top')) {
      root.innerHTML = `<div id="on-top"></div><div class="panel" id="on-find" hidden><h3>Позвать в игру</h3><input class="inp" id="on-q" type="search" maxlength="40" placeholder="Имя или логин любого игрока" aria-label="Найти игрока" autocomplete="off"><div id="on-found"></div></div><div id="on-rest"></div>`;
      let t; $('on-q').value = find; $('on-q').oninput = e => { find = e.target.value; clearTimeout(t); t = setTimeout(search, 300); };
    }
    const c = $('on-top'), rest = $('on-rest'); rest.innerHTML = ''; $('on-find').hidden = !ready() || !home;
    const quick = `<div class="panel"><h3>Быстрая игра</h3><p class="muted small">Найдём того, кто уже ждёт, или откроем комнату для вас.</p>
      <div class="quick">${games().map(g => `<button class="mini" style="${cardVars(g)}" data-quick="${esc(g.id)}">${art(g)}<span>${esc(g.name)}</span></button>`).join('')}</div></div>`;
    if (!ready()) {
      c.innerHTML = `<div class="panel"><h3>Играйте с другими</h3><p class="muted">${KuCloud.configured ? 'Создайте аккаунт — нужны только логин и пароль. После входа здесь появятся игроки, комнаты и ваши победы.' : 'Игра по сети появится, когда администратор подключит сервер.'}</p>
        ${KuCloud.configured ? '<div class="btns"><button class="btn primary" data-login="register">Создать аккаунт</button><button class="btn" data-login="login">Войти</button></div>' : ''}</div>`;
      return;
    }
    if (!home) { c.innerHTML = quick + (homeErr ? errorState(homeErr, 'Online.load') : '<div class="spin"></div>'); return; }
    const { players: ps, rooms, stats, recent } = home;
    c.innerHTML = quick
      + `<div class="panel"><h3>Сейчас на сайте <span class="muted">${ps.length ? ps.length : ''}</span></h3>${ps.length ? ps.map((p, i) => `<div class="user-row"><span class="avatar dot">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><small>${p.app ? (canPlay(p.app) ? 'в игре: ' + esc(appName(p.app)) : 'в игре') : 'выбирает игру'} · ${fmt(p.xp)} опыта</small></div><button class="btn sm primary" data-call="${i}">Позвать</button></div>`).join('')
        : '<p class="muted">Других игроков пока нет. Создайте комнату и отправьте код другу.</p>'}</div>`
    ;
    rest.innerHTML = (rooms.length ? `<div class="panel"><h3>Ждут соперника</h3>${rooms.map((r, i) => { const id = gameApp(r.game); return `<div class="user-row"><div><b>${esc(appName(id))}</b><small>${esc(r.host)}${r.meta?.label ? ' · ' + esc(r.meta.label) : ''}</small></div><button class="btn sm primary" data-join="${i}">Играть</button></div>`; }).join('')}</div>` : '')
      + `<div class="panel"><h3>Ваши партии по сети</h3>${stats.length ? `<div class="tbl-wrap"><table><tr><th>Игра</th><th>Победы</th><th>Поражения</th><th>Ничьи</th></tr>${stats.map(s => `<tr><td>${esc(appName(s.app))}</td><td class="num">${s.wins}</td><td class="num">${s.losses}</td><td class="num">${s.draws}</td></tr>`).join('')}</table></div>
        <div>${recent.map(m => `<div class="line"><span>${esc(appName(m.app))} · ${esc(m.name)}</span><span class="${RESULT[m.result][1]}">${RESULT[m.result][0]} · ${formatRelative(m.at)}</span></div>`).join('')}</div>` : '<p class="muted">Здесь появятся победы и поражения в партиях с другими игроками.</p>'}</div>`;
  }
  /** Выбор игры для приглашения. */
  function pickGame(p) {
    const d = document.createElement('dialog');
    d.className = 'dlg';
    d.innerHTML = `<form method="dialog"><h2>Во что сыграть?</h2><p class="muted">${esc(p.name)}: ${p.online === false ? 'не в сети. Приглашение отправим в Telegram' : 'в сети. Приглашение появится на экране'}.</p>
      <div class="quick">${games().map(g => `<button class="mini" style="${cardVars(g)}" value="${esc(g.id)}">${art(g)}<span>${esc(g.name)}</span></button>`).join('')}</div>
      <div class="dlg-btns"><button class="btn ghost" value="">Отмена</button></div></form>`;
    document.body.append(d);
    d.onclose = () => { d.remove(); if (d.returnValue) play(d.returnValue, { invite: { id: p.id, name: p.name } }); };
    d.showModal();
  }
  $('tab-online').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.login) openLogin(d.login);
    else if (d.quick) play(d.quick, { quick: true });
    else if (d.call) pickGame(home.players[d.call]);
    else if (d.ask) pickGame(found[d.ask]);
    else if (d.join) play(gameApp(home.rooms[d.join].game), { join: home.rooms[d.join].id });
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) { ping(); load(); } });
  KuCloud.onUser(() => { listen(); goWant(); if (page === 'online') { draw(); load(); } });
  return { start: listen, ping, load, render: () => { draw(); load(); if (ready()) search(); }, arrive, get count() { return count; } };
})();
/** «tictac_u» → «tictac», «billiard2» → «billiard» — как private.game_app в базе */
const gameApp = g => String(g).replace(/(_.*|\d+)$/, '');
