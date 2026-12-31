'use strict';
/* Детский вид: крупные карточки разрешённого, остаток времени и мягкое окончание. Включает его администратор (Управление → игрок → «Детский режим»).
 * Что открыто, сколько осталось и с кем играть, решает база; здесь — показать и вовремя закрыть. Раз в полминуты и при каждом открытии
 * и закрытии игры уходит сигнал kid_beat: по нему сервер считает время. Без связи секунды копятся на устройстве и уходят со следующим сигналом. */
ICONS.kid = '<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500a4.300 4.300 0 0 0 7 0M9 10h.01M15 10h.01"/>';
ICONS.clock = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>';
const minText = m => m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 ? ' ' + m % 60 + ' мин' : ''}` : m + ' мин';
const clockText = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

window.KuKids = (() => {
  const BEAT_MS = 30000, LAST_S = 30, KEY = 'kuapp_access_kid';      // у ключа начало LS.access: он служебный и в облако не уходит
  let st = null, on = false, cur = '', played = 0, at = 0, beatAt = 0, busy = null, again = false, warned = 0, end = 0, friends = [], drawn = '';
  const root = document.createElement('section'); root.id = 'kids'; root.hidden = true; root.setAttribute('aria-label', 'Детский экран');
  const bar = document.createElement('div'); bar.id = 'kid-bar'; bar.hidden = true; bar.setAttribute('role', 'status');
  $('app-view').before(root); document.body.append(bar);
  const me = () => KuCloud.user?.playerId || '', app = () => appOpen() && session && !document.hidden ? session.appId : '';
  const apps = () => fullCatalog.flatMap(c => c.games.map(g => ({ ...g, cat: c.id }))).filter(g => Access.open(g.id));
  const over = () => !!st && st.left !== null && st.left <= 0;

  /* ── Состояние с сервера ── */
  function keep() { if (st) store.set(KEY, JSON.stringify({ who: me(), day: kgDay(), played, st })); }
  function recall() {
    const o = store.json(KEY, null); if (!o || o.who !== me() || !o.st) return;
    st = o.st; played = o.day === kgDay() ? o.played || 0 : 0;
    if (o.day !== kgDay()) { st.used = 0; st.extra = 0; st.stop = null; st.left = st.minutes ? st.minutes * 60 : null; }      // новый день без связи
  }
  function set(s) {
    if (!s) return;
    const was = st?.left; st = { ...s, left: s.left === null ? null : Math.max(0, s.left - played) }; at = Date.now();
    if (st.left === null || st.left > 300) warned = 0; if (!over() && end) { end = 0; hideBar(); }
    keep(); if (on && (was === undefined || Math.ceil((was ?? -60) / 60) !== Math.ceil((st.left ?? -60) / 60))) draw();
  }
  async function beat() {
    if (!on || !KuCloud.user) return;
    if (busy) { again = true; return busy; }
    const sent = Math.round(played), mine = me(), a = cur; beatAt = Date.now();
    busy = KuCloud.rpc('kid_beat', { p_app: a, p_played: sent }).then(s => {
      if (mine !== me()) return;
      played = Math.max(0, played - sent);
      if (!s) { Access.load(); return; }                                   // режим выключили
      set(s); if (s.closed && a && app() === a) { closeApp(); toast('Эту игру закрыли взрослые'); Access.load(); }
    }, () => keep()).finally(() => { busy = null; if (again) { again = false; beat(); } });
    return busy;
  }

  /* ── Ход времени ── */
  function tick() {
    if (!on) return;
    const now = Date.now(), dt = Math.min(90, Math.max(0, (now - at) / 1000)); at = now;
    if (cur) { played += dt; if (st && st.left !== null) st.left = Math.max(0, st.left - dt); }
    const a = app();
    if (a !== cur) { cur = a; beat(); if (!a) { draw(); loadFriends(); } }
    else if (now - beatAt > (cur ? BEAT_MS : 2 * BEAT_MS) && !document.hidden) beat();
    if (cur && Math.round(played) % 10 === 0) keep();
    if (!cur || !st || st.left === null) return;
    if (st.left <= 0) {
      end ||= now + LAST_S * 1000; const s = Math.max(0, Math.ceil((end - now) / 1000));
      showBar(`Время вышло. Доиграй ход, игра закроется через ${s} с`, true);
      if (!s) finish();
    } else if (st.left <= 60 && warned < 2) { warned = 2; showBar('Осталась одна минута'); }
    else if (st.left <= 300 && !warned) { warned = 1; showBar('Осталось 5 минут. Самое время доиграть'); }
  }
  /** Закрыть игру так же, как кнопка «←»: приложение дописывает сохранение, оно уходит в облако. */
  function finish() { end = 0; hideBar(); document.querySelectorAll('dialog[open]').forEach(d => d.close()); closeApp(); cur = ''; beat(); draw(); }
  function showBar(text, stay) { bar.textContent = text; bar.hidden = false; clearTimeout(bar._t); if (!stay) bar._t = setTimeout(hideBar, 7000); }
  function hideBar() { clearTimeout(bar._t); bar.hidden = true; }

  /* ── Экран ── */
  const card = g => `<button class="kid-c" data-kid="${esc(g.id)}" style="${cardVars(g)}">${art(g)}<b>${esc(g.name)}</b></button>`;
  const block = (title, list) => list.length ? `<h2>${title}</h2><div class="kid-g">${list.map(card).join('')}</div>` : '';
  function timeHtml() {
    if (!st || st.left === null) return '';
    const all = (st.minutes + (st.extra || 0)) * 60, part = st.minutes ? Math.min(1, st.left / all) : 1;
    return `<div class="kid-t${st.left <= 300 ? ' low' : ''}">${icon('clock')}<span>${over() ? 'Время вышло' : `Осталось <b>${minText(Math.max(1, Math.ceil(st.left / 60)))}</b>`}</span><i><i style="width:${over() ? 0 : Math.max(3, part * 100)}%"></i></i></div>`;
  }
  function draw() {
    if (!on) return;
    const u = KuCloud.user, list = apps(), teach = g => g.id === 'kidschool' || g.cat === 'tools', nets = list.filter(g => tagsOf(g).includes('online'));
    const wait = !fullCatalog.length || !Access.ready(), hours = st && st.from !== null && st.from !== undefined ? `Играть можно с ${clockText(st.from)} до ${clockText(st.to)}.` : '';
    const html = `<header><span class="avatar">${esc(initials(userLabel(u)))}</span><h1>Привет, ${esc(userLabel(u))}!</h1>${timeHtml()}<span class="kid-b">${st?.chat && typeof Chat === 'object' ? `<button class="btn" data-kid-act="chat">Чат</button>` : ''}<button class="icon-btn" data-kid-act="more" aria-label="Тема и выход">${icon('gear')}</button></span></header>
      ${wait ? '<div class="spin"></div>' : over() ? `<div class="kid-end">${icon('clock')}<h2>${st.stop === 'hours' ? 'Сейчас время отдыха' : 'На сегодня всё'}</h2><p>${st.stop === 'hours' ? hours : 'Время игр закончилось. Всё сохранено, продолжим завтра.'}</p></div>`
      : (block('Учиться', list.filter(teach)) + block('Играть', list.filter(g => !teach(g))) || '<div class="kid-end"><h2>Пока пусто</h2><p>Попроси взрослых открыть игры.</p></div>')
        + (friends.length && nets.length ? `<h2>Играть вместе</h2><div class="kid-f">${friends.map((f, i) => `<button data-kid-friend="${i}"><span class="avatar${f.online ? ' dot' : ''}">${esc(initials(f.name))}</span><span><b>${esc(f.name)}</b><small>${f.online ? 'на сайте' : 'не на сайте'}</small></span></button>`).join('')}</div>` : '')}`;
    if (html === drawn) return;
    const y = root.scrollTop; drawn = html; root.innerHTML = html; root.scrollTop = y;
  }
  async function loadFriends() {
    if (!on || !st?.friends?.length) { friends = []; draw(); return; }
    let seen = []; try { seen = await KuCloud.rpc('online_players'); } catch {}
    if (!on || !st) return;                                                // пока ждали ответ, режим выключили
    const here = new Set(seen.map(p => p.id));
    friends = (st.friends || []).map(f => ({ ...f, online: here.has(f.id) })).sort((a, b) => b.online - a.online); draw();
  }
  function dialog(html, act) {
    const d = document.createElement('dialog'); d.className = 'dlg kid-d';
    d.innerHTML = `<button type="button" class="icon-btn sm dlg-x" data-x aria-label="Закрыть">${icon('close')}</button>${html}`;
    d.addEventListener('click', e => { const b = e.target.closest('button'); if (e.target === d || b && 'x' in b.dataset) d.close(); else if (b) act(b, d); });
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const t = b.dataset;
    if (t.kid) { if (over()) draw(); else launchApp(t.kid); }
    else if (t.kidFriend) {
      const f = friends[t.kidFriend];
      dialog(`<h2>Во что сыграем?</h2><p class="muted">${esc(f.name)} получит приглашение.</p><div class="kid-g">${apps().filter(g => tagsOf(g).includes('online')).map(card).join('')}</div>`, (c, d) => { d.close(); Online.play(c.dataset.kid, { invite: { id: f.id, name: f.name } }); });
    } else if (t.kidAct === 'chat') Chat.open();
    else if (t.kidAct === 'more') dialog(`<h2>Настройки</h2><div class="kid-themes">${themeButtons()}</div><div class="btns"><button type="button" class="btn" data-out>${icon('exit')}Выйти из аккаунта</button></div>`, (c, d) => { if ('out' in c.dataset) { d.close(); doLogout(); } });
  });

  /* ── Включение ── */
  function sync() {
    const next = Access.kid;
    if (next !== on) {
      on = next; document.documentElement.classList.toggle('kid', on); root.hidden = !on; $('shell').inert = on; hideBar(); cur = ''; played = 0; end = warned = 0; drawn = ''; friends = []; at = Date.now();
      if (on) { st = null; recall(); go('home'); beat(); } else { st = null; store.del(KEY); }
    }
    if (on) { draw(); if (!cur) loadFriends(); }
  }
  KuCloud.onUser(() => setTimeout(sync));
  document.addEventListener('visibilitychange', () => { if (on) { tick(); if (!document.hidden) beat(); } });
  setInterval(tick, 1000);
  setTimeout(sync);
  return { set(s) { if (s && Access.kid && !on) sync(); set(s); sync(); }, sync, get on() { return on; }, get state() { return st; }, beat };
})();
