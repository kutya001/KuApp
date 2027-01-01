'use strict';
/* «Управление» — раздел администратора: обзор, игроки с карточкой, доступ (admin-access.js), Telegram (telegram.js), комнаты, время, журнал, таблицы (data.js).
 * Права проверяет база: каждая функция admin_* начинается с проверки роли.
 * На телефоне вверху три главные вкладки, остальные разделы — строками в обзоре; на компьютере видны все. */
let adminTab = 'home';
const ADMIN_TABS = { home: 'Обзор', players: 'Игроки', access: 'Доступ', telegram: 'Telegram', rooms: 'Комнаты', time: 'Время', log: 'Журнал', tables: 'Данные' };
const ADMIN_MORE = { telegram: 'Бот, привязки и просьбы', rooms: 'Партии по сети прямо сейчас', time: 'Кто и сколько играет', log: 'Что и когда произошло', tables: 'Таблицы базы' };
const PLAYER_FILTERS = { all: 'Все', kid: 'Дети', online: 'На сайте', new: 'Новые', admin: 'Администраторы', blocked: 'Заблокированные', nologin: 'Без логина' };
let adm = { find: '', filter: 'all', from: 0, total: 0, rows: [], log: '' };
const PLAYERS_PAGE = 50, admWide = matchMedia('(min-width:960px)');

function adminBar() {
  const main = Object.keys(ADMIN_TABS).filter(id => admWide.matches || !ADMIN_MORE[id] || id === adminTab);
  $('admin-tabs').innerHTML = main.map(id => `<button data-adm="${id}" class="${id === adminTab ? 'on' : ''}">${ADMIN_TABS[id]}</button>`).join('');
}
admWide.addEventListener('change', () => { if (page === 'admin') { adminBar(); if (adminTab === 'home') adminHome(); } });
function renderAdmin() {
  adminBar(); AdminUndo.draw();
  $('tab-data').hidden = adminTab !== 'tables'; $('admin-body').hidden = adminTab === 'tables';
  if (adminTab === 'tables') { renderData(); return; }
  $('admin-body').innerHTML = '<div class="spin"></div>';
  ({ home: adminHome, players: adminPlayers, access: () => AdminAccess.render(), rooms: adminRooms, time: adminTime, log: adminLog, telegram: () => KuTelegram.admin() })[adminTab]();
}
/** Выполнить запрос и показать результат, если вкладка ещё открыта. */
async function adminShow(tab, load, html) {
  let out;
  try { out = html(await load()); } catch (e) { out = errorState(e, 'renderAdmin'); }
  if (page === 'admin' && adminTab === tab) $(tab === 'players' ? 'adm-list' : 'admin-body').innerHTML = out;
}

/* Последнее действие и его отмена. Строка видна под вкладками и в открытом окне, пока не сделано следующее действие. */
const AdminUndo = (() => {
  let last = null;
  const bar = document.createElement('div'); bar.className = 'adm-undo'; $('admin-tabs').after(bar);
  function draw() {
    document.querySelectorAll('.adm-undo').forEach(el => {
      el.hidden = !last; el.classList.toggle('bad', !!last?.bad);
      el.innerHTML = last ? `<span role="status">${esc(last.text)}</span>${last.back ? '<button type="button" class="btn sm" data-undo>Отменить</button>' : ''}<button type="button" class="icon-btn sm" data-undo-x aria-label="Скрыть">${icon('close')}</button>` : '';
    });
  }
  let hide = 0;
  const set = (text, back) => { last = { text, back }; draw(); clearTimeout(hide); const mine = last; if (!back) hide = setTimeout(() => { if (last === mine) { last = null; draw(); } }, 5000); }, fail = e => { last = { text: e.message, bad: true }; draw(); toast(e.message, 'err'); };
  async function run() { const b = last?.back; if (!b) return; last = null; draw(); $('toast').className = 'toast'; try { await b(); if (!last) set('Отменено'); } catch (e) { fail(e); } }
  document.addEventListener('click', e => { if (e.target.closest('[data-undo]')) run(); else if (e.target.closest('[data-undo-x]')) { last = null; draw(); } });
  KuCloud.onUser(u => { if (last && u?.role !== 'admin') { last = null; draw(); } });
  return { set, fail, run, draw };
})();

/* ── Обзор ── */
const kidUse = s => `${minText(Math.floor(s.used / 60))}${s.minutes ? ` из ${minText(s.minutes + s.extra)}` : ''}`;
const adminHome = () => adminShow('home', () => KuCloud.rpc('admin_overview'), s => {
  const n = (v, label, to = '') => `<${to ? `button data-open="${to}"` : 'div'}><b>${fmt(v)}</b><span>${label}</span></${to ? 'button' : 'div'}>`;
  const row = (attr, title, small, count = '') => `<button class="user-row" ${attr}><div><b>${title}</b><small>${small}</small></div>${count ? `<span class="badge">${count}</span>` : ''}<span class="go">${icon('go')}</span></button>`;
  const fresh = fullCatalog.flatMap(c => c.games).filter(a => !s.rules.includes(a.id)), todo = [
    s.tg.requests && row('data-adm="telegram"', 'Просят сменить Telegram', 'Подтвердите, что это тот же человек', fmt(s.tg.requests)),
    s.tg.asked && row('data-adm="telegram"', 'Просят вход без Telegram', 'Можно сделать исключение', fmt(s.tg.asked)),
    s.tg.status !== 'off' && !s.tg.works && row('data-adm="telegram"', 'Бот Telegram не отвечает', 'Проверьте подключение'),
    fresh.length && row('data-adm="access"', 'Новое, пока закрыто для всех', esc(fresh.slice(0, 4).map(a => a.name).join(', ')) + (fresh.length > 4 ? ` и ещё ${fresh.length - 4}` : ''), fmt(fresh.length)),
    s.nologin && row('data-open="nologin"', 'Игроки без логина', 'Не смогут войти, пока вы не выдадите логин и пароль', fmt(s.nologin))].filter(Boolean);
  return `<section class="adm-s"><h3>Ждёт внимания</h3>${todo.length ? `<div class="panel tight">${todo.join('')}</div>` : '<p class="muted">Ничего срочного.</p>'}</section>
    ${s.kids.length ? `<section class="adm-s"><h3>Дети сегодня</h3><div class="panel tight">${s.kids.map(k => `<div class="user-row"><button class="who-b" data-card="${esc(k.id)}"><span class="avatar${k.app !== null ? ' dot' : ''}">${esc(initials(k.name))}</span><span><b>${esc(k.name)}</b><small>${kidUse(k.state)}${k.app ? ' · ' + esc(appName(k.app)) : k.state.stop ? ' · время вышло' : ''}</small></span></button>${k.state.minutes ? `<button class="btn sm" data-extra="${esc(k.id)}" aria-label="Добавить 15 минут: ${esc(k.name)}">+15 мин</button>` : ''}</div>`).join('')}</div></section>` : ''}
    <div class="totals">${n(s.online, 'сейчас на сайте', 'online')}${n(s.active_day, 'заходили за сутки')}${n(s.players, 'всего игроков', 'all')}${n(s.new_week, 'новых за неделю', 'new')}
    ${n(s.rooms, 'партий идёт сейчас', 'rooms')}${n(s.matches_day, 'партий за сутки')}${n(s.matches, 'партий всего')}${n(s.blocked, 'заблокировано', 'blocked')}</div>
    ${admWide.matches ? '' : `<section class="adm-s"><h3>Разделы</h3><div class="panel tight">${Object.entries(ADMIN_MORE).map(([id, t]) => row(`data-adm="${id}"`, ADMIN_TABS[id], t)).join('')}</div></section>`}`;
});

/* ── Игроки ── */
let picked = null;                                                       // Map id → игрок, пока включён выбор нескольких
const PICK_MAX = 50;
function adminPlayers() {
  picked = null;
  $('admin-body').innerHTML = `<div class="tbl-tools adm-tools"><input class="inp" id="adm-find" type="search" placeholder="Имя, логин или ID" value="${esc(adm.find)}" aria-label="Найти игрока">
      <button class="btn sm primary" data-new>Создать</button><button class="btn sm" data-pick aria-pressed="false">Выбрать</button></div>
      <div class="adm-chips">${Object.entries(PLAYER_FILTERS).map(([k, v]) => `<button class="chip" data-f="${k}" aria-pressed="${k === adm.filter}">${v}</button>`).join('')}</div><div id="adm-list"><div class="spin"></div></div>`;
  loadPlayers();
}
let playersReq = 0;
async function loadPlayers() {
  if (page !== 'admin' || adminTab !== 'players') { if (adminTab === 'home') adminHome(); return; }
  const mine = ++playersReq;
  try {
    const r = await KuCloud.rpc('admin_players', { p_find: adm.find, p_filter: adm.filter, p_offset: adm.from });
    if (mine !== playersReq) return;
    Object.assign(adm, r); drawPlayers();
  } catch (e) { if (mine === playersReq && $('adm-list')) $('adm-list').innerHTML = errorState(e, 'loadPlayers'); }
}
const playerBadges = p => (p.role === 'admin' ? ' <span class="badge">администратор</span>' : '') + (p.kid ? ' <span class="badge">ребёнок</span>' : '') + (p.status === 'blocked' ? ' <span class="badge bad">заблокирован</span>' : '');
const playerSeen = p => p.online ? (p.app ? 'в игре: ' + appName(p.app) : 'на сайте') : p.seen ? 'заходил(а) ' + formatRelative(new Date(p.seen)) : 'ещё не входил(а)';
function drawPlayers() {
  if (!$('adm-list')) return;
  $('adm-list').innerHTML = (adm.rows.length ? `<div class="panel tight">${adm.rows.map((p, i) => `<button class="user-row" data-player="${i}"${picked ? ` role="checkbox" aria-checked="${picked.has(p.id)}"` : ''}>${picked ? `<span class="tickbox">${picked.has(p.id) ? icon('check') : ''}</span>` : ''}<span class="avatar${p.online ? ' dot' : ''}">${esc(initials(p.name || p.id))}</span>
      <div><b>${esc(p.name || p.id)}</b>${playerBadges(p)}<small>${p.login ? esc(p.login) : 'нет логина'} · ${esc(playerSeen(p))}</small></div>${picked ? '' : `<span class="go">${icon('go')}</span>`}</button>`).join('')}</div>` : '<div class="empty"><b>Никого не нашлось</b></div>')
    + `<div class="btns adm-pages">${adm.from ? '<button class="btn sm" data-more="-1">Назад</button>' : ''}${adm.from + adm.rows.length < adm.total ? '<button class="btn sm" data-more="1">Дальше</button>' : ''}<span class="muted small">Найдено: ${fmt(adm.total)}</span></div>`
    + (picked ? `<div class="adm-pick"><b>Выбрано: ${picked.size}</b><button class="btn sm" data-page-all>Вся страница</button><button class="btn sm primary" data-bulk${picked.size ? '' : ' disabled'}>Действия</button></div>` : '');
}

/** Окно управления: остаётся открытым, само перерисовывается; act получает нажатую кнопку. */
function admDialog(cls, html, act) {
  const d = document.createElement('dialog'); d.className = 'dlg adm-d ' + cls; const box = document.createElement('div');
  d.innerHTML = `<button type="button" class="icon-btn sm dlg-x" data-x aria-label="Закрыть">${icon('close')}</button><div class="adm-undo" hidden></div>`; d.append(box);
  d.paint = () => {      // перерисовка не сбивает прокрутку и поле, в котором печатают
    const y = d.scrollTop, f = box.contains(document.activeElement) && document.activeElement.matches('input') ? document.activeElement : null, at = f && [...box.querySelectorAll('input')].indexOf(f), pos = f?.type === 'search' ? f.selectionStart : null;
    box.innerHTML = html(); d.scrollTop = y;
    const n = f && box.querySelectorAll('input')[at]; if (n) { n.focus({ preventScroll: true }); if (pos !== null && n.type === 'search') n.setSelectionRange(pos, pos); }
  };
  d.addEventListener('click', e => { const b = e.target.closest('button'); if (e.target === d || b && 'x' in b.dataset) d.close(); else if (b && box.contains(b)) act(b, d); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.paint(); d.showModal(); d.scrollTop = 0; AdminUndo.draw();
  return d;
}
const swRow = (id, on, title, small) => `<button type="button" class="adm-sw" role="switch" aria-checked="${!!on}" data-sw="${id}"><span><b>${title}</b>${small ? `<small>${small}</small>` : ''}</span><i></i></button>`;

/* ── Карточка игрока: всё на одном экране ── */
const KID_MINUTES = [30, 45, 60, 90, 120, 180];
const toMin = v => v ? +v.slice(0, 2) * 60 + +v.slice(3, 5) : null;
async function openPlayer(id) {
  let p, hits = [], find = '', closed = false, hours = {};                 // hours — введённое, но ещё не полное время
  try { p = await KuCloud.rpc('admin_player', { p_id: id }); } catch (e) { toast(e.message, 'err'); return; }
  const act = (a, label, cls = '') => `<button class="btn sm ${cls}" type="button" data-act="${a}">${label}</button>`;
  const line = (k, v) => `<div class="line"><span>${k}</span><span>${esc(v)}</span></div>`;
  const apps = () => fullCatalog.flatMap(c => c.games);
  function kidHtml(s) {
    const day = p.days[0], custom = s.minutes && !KID_MINUTES.includes(s.minutes);
    return `<div class="adm-kid"><p class="use"><span>Сегодня: <b>${kidUse(s)}</b>${s.stop ? ' · время вышло' : ''}</span>${s.minutes ? act('extra', '+15 мин') : ''}</p>
      <div class="f"><span>Время в день</span><div class="adm-opts">${KID_MINUTES.map(m => `<button type="button" data-min="${m}" aria-pressed="${s.minutes === m}">${minText(m)}</button>`).join('')}<button type="button" data-min="own" aria-pressed="${!!custom}">${custom ? minText(s.minutes) : 'Своё'}</button><button type="button" data-min="" aria-pressed="${!s.minutes}">Без ограничения</button></div></div>
      <div class="f"><span>Когда можно играть</span><div class="hours"><input class="inp" type="time" data-h="from" value="${hours.from ?? (s.from === null ? '' : clockText(s.from))}" aria-label="С какого времени"><span>—</span><input class="inp" type="time" data-h="to" value="${hours.to ?? (s.to === null ? '' : clockText(s.to))}" aria-label="До какого времени">${s.from === null ? '<small class="muted">в любое время</small>' : act('anytime', 'В любое время')}</div></div>
      ${swRow('net', s.net, 'Играть по сети с незнакомыми', 'Выключено — только с теми, кто в списке ниже')}
      <div class="f"><span>С кем можно играть</span><div class="adm-fr">${s.friends.map(f => `<button type="button" data-unfriend="${esc(f.id)}" aria-label="Убрать: ${esc(f.name)}">${esc(f.name)}${icon('close')}</button>`).join('') || '<small class="muted">Пока никого</small>'}</div>
        <input class="inp" type="search" data-friend-find placeholder="Добавить: имя или логин" aria-label="Кого добавить" value="${esc(find)}"><div class="adm-hits">${hitsHtml()}</div></div>
      ${swRow('chat', s.chat, 'Чат', 'Переписка только с теми, с кем ему можно играть')}
      ${p.days.length > 1 || day?.seconds > 59 ? `<div class="f"><span>За последние дни</span><div class="adm-days">${p.days.map(d => `<span><small>${d.day.slice(8)}.${d.day.slice(5, 7)}</small> ${minText(Math.floor(d.seconds / 60))}</span>`).join('')}</div></div>` : ''}</div>`;
  }
  const hitsHtml = () => hits.map(h => `<button type="button" class="btn sm" data-friend="${esc(h.id)}">${esc(h.name)} <small>${esc(h.login || '')}</small></button>`).join('') || (find ? '<small class="muted">Никого не нашлось</small>' : '');
  function html() {
    const me = p.id === KuCloud.user.playerId, admin = p.role === 'admin', n = apps().filter(a => p.kid ? p.own[a.id] : admin || (p.own[a.id] ?? p.rules[a.id]?.user)).length, own = apps().filter(a => a.id in p.own).length;
    return `<header class="adm-h"><span class="avatar${p.online ? ' dot' : ''}">${esc(initials(p.name || p.id))}</span><div><h2>${esc(p.name || p.id)}</h2><small>${esc(p.login || 'логин не выдан')} · ${esc(playerSeen(p))}</small>${playerBadges(p)}</div></header>
      <div class="btns">${me ? '' : p.account ? act('password', 'Новый пароль') : act('account', 'Выдать логин и пароль', 'primary')}${act('name', 'Имя')}${me || !p.account ? '' : act('sessions', 'Выйти на всех устройствах')}</div>
      ${me ? '<p class="muted small">Это вы. Свой пароль меняйте в профиле.</p>' : ''}
      ${admin ? '' : `<section>${swRow('on', p.kid, 'Детский режим', p.kid ? 'Видно только то, что открыли вы' : 'Простой экран, свой список игр и время')}${p.state ? kidHtml(p.state) : ''}</section>`}
      <section><h3>Доступ</h3><p class="muted small">${admin ? 'Администратору открыто всё.' : `Открыто ${n} из ${apps().length}${p.kid ? '' : own ? `, личных отличий: ${own}` : ', как у всех'}`}</p>
        ${admin ? '' : `<div class="btns">${act('apps', 'Настроить по одному', 'primary')}${AdminAccess.sets(p.kid ? 'kid' : 'player').map(([k, l]) => `<button type="button" class="btn sm" data-set="${k}">${l}</button>`).join('')}</div>`}</section>
      ${p.tg.on && !admin ? `<section><h3>Telegram</h3><p class="muted small">${p.kid ? 'Ребёнку не нужен.' : p.tg.name ? 'Привязан: ' + esc(p.tg.name) : p.tg.asked ? 'Не привязан, просит вход без Telegram' : 'Не привязан'}</p>${p.kid ? '' : swRow('exempt', p.tg.exempt, 'Входит без Telegram', '')}</section>` : ''}
      <section><h3>Сведения</h3>${line('ID', p.id)}${line('Опыт', fmt(p.xp))}${line('Партии по сети', `${p.games}, побед ${p.wins}`)}${line('Регистрация', formatTs(p.created))}${line('Был(а)', p.seen ? formatTs(p.seen) : 'ещё не входил(а)')}</section>
      ${me ? '' : `<section class="btns">${p.kid ? '' : act('role', admin ? 'Сделать игроком' : 'Сделать администратором')}${act('block', p.status === 'blocked' ? 'Разблокировать' : 'Заблокировать', p.status === 'blocked' ? '' : 'danger')}${act('delete', 'Удалить', 'danger')}</section>`}`;
  }
  const name = () => p.name || p.id;
  async function again() { loadPlayers(); if (closed) return; try { p = await KuCloud.rpc('admin_player', { p_id: id }); if (!closed) d.paint(); } catch (e) { AdminUndo.fail(e); } }
  /** Выполнить и запомнить, как вернуть. Ошибка — карточка перечитывается. */
  async function put(fn, args, text, back) {
    try { await KuCloud.rpc(fn, { p_id: id, ...args }); AdminUndo.set(`${name()}: ${text}`, back && (async () => { await KuCloud.rpc(fn, { p_id: id, ...back }); await again(); })); }
    catch (e) { AdminUndo.fail(e); }
    await again();
  }
  const kid = (set, text, back) => put('admin_kid_set', { p_set: set }, text, { p_set: back });
  const friends = (list, text) => kid({ friends: list }, text, { friends: p.state.friends.map(f => f.id) });
  const d = admDialog('card', html, async b => {
    const t = b.dataset, s = p.state;
    if (t.sw === 'on') return kid({ on: !p.kid }, p.kid ? 'детский режим выключен' : 'детский режим включён', { on: p.kid });
    if (t.sw === 'exempt') return put('admin_telegram_exempt', { p_on: !p.tg.exempt }, p.tg.exempt ? 'Telegram снова нужен' : 'входит без Telegram', { p_on: p.tg.exempt });
    if (t.sw) return kid({ [t.sw]: !s[t.sw] }, `${t.sw === 'net' ? 'игра с незнакомыми' : 'чат'} — ${s[t.sw] ? 'закрыто' : 'открыто'}`, { [t.sw]: s[t.sw] });
    if ('min' in t) {
      let m = t.min ? +t.min : null;
      if (t.min === 'own') { const v = await ask({ title: 'Время в день', label: 'Сколько минут, от 5 до 1440', input: s.minutes || 60, ok: 'Сохранить', max: 4 }); if (!v) return; m = Math.round(+v); if (!(m >= 5 && m <= 1440)) return AdminUndo.fail(Error('Время в день — от 5 до 1440 минут')); }
      return kid({ minutes: m }, m ? `${minText(m)} в день` : 'время без ограничения', { minutes: s.minutes });
    }
    if (t.unfriend) return friends(s.friends.map(f => f.id).filter(x => x !== t.unfriend), 'список для игры изменён');
    if (t.friend) { const ids = [...s.friends.map(f => f.id), t.friend]; find = ''; hits = []; return friends(ids, 'список для игры изменён'); }
    if (t.set) return AdminAccess.applySet([p], t.set, again);
    if (t.act === 'apps') return AdminAccess.person(p, again);
    if (t.act === 'extra') return put('admin_kid_extra', { p_minutes: 15 }, '+15 минут на сегодня', { p_minutes: -15 });
    if (t.act === 'anytime') return hours = {}, kid({ from: null, to: null }, 'играть можно в любое время', { from: s.from, to: s.to });
    if (t.act && await playerAction(p, t.act)) { if (t.act === 'delete') { d.close(); loadPlayers(); } else again(); }
  });
  d.addEventListener('close', () => { closed = true; });
  d.addEventListener('change', e => {
    if (!e.target.dataset.h) return;
    hours[e.target.dataset.h] = e.target.value;
    const v = k => toMin(d.querySelector(`[data-h=${k}]`).value), from = v('from'), to = v('to');
    if (from !== null && to !== null && from !== to && (from !== p.state.from || to !== p.state.to)) hours = {}, kid({ from, to }, `играть можно с ${clockText(from)} до ${clockText(to)}`, { from: p.state.from, to: p.state.to });
  });
  let wait;
  d.addEventListener('input', e => {
    if (!('friendFind' in e.target.dataset)) return;
    find = e.target.value.trim(); clearTimeout(wait);
    wait = setTimeout(async () => {
      const q = find; let r = []; if (q) try { r = (await KuCloud.rpc('admin_players', { p_find: q })).rows; } catch (x) { AdminUndo.fail(x); }
      if (q !== find || closed || !p.state) return;
      hits = r.filter(x => x.id !== id && !p.state.friends.some(f => f.id === x.id)).slice(0, 6); d.querySelector('.adm-hits').innerHTML = hitsHtml();
    }, 250);
  });
  return d;
}
/** Пароль, который легко продиктовать: без похожих знаков. */
const easyPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const tellAccess = (login, password) => ask({ title: 'Передайте игроку', text: `Логин: ${login}\nПароль: ${password}\nПосле входа пароль можно сменить в профиле. Больше он нигде не показывается.`, ok: 'Готово', cancel: null });

/** true — действие выполнено, карточку нужно обновить. */
async function playerAction(p, what) {
  const name = p.name || p.id, admin = p.role === 'admin', blocked = p.status === 'blocked';
  const update = async (args, text, back) => { await KuCloud.rpc('admin_update_player', { p_id: p.id, ...args }); AdminUndo.set(`${name}: ${text}`, async () => { await KuCloud.rpc('admin_update_player', { p_id: p.id, ...back }); loadPlayers(); }); return true; };
  try {
    if (what === 'account') return await createAccount(p);
    if (what === 'name') {
      const v = await ask({ title: 'Имя игрока', label: 'От 2 до 24 знаков', input: p.name, ok: 'Сохранить', max: 24 });
      return !!v && v !== p.name && await update({ p_name: v }, `теперь «${v}»`, { p_name: p.name });
    }
    if (what === 'password') {
      const v = await ask({ title: `Новый пароль для «${name}»`, text: 'Старый перестанет действовать, игрок выйдет на всех устройствах.', label: 'Не короче 8 знаков', input: easyPassword(), ok: 'Сменить', max: 72 });
      if (!v) return false;
      await KuCloud.account({ action: 'password', playerId: p.id, password: v });
      AdminUndo.set(`${name}: пароль изменён`); await tellAccess(p.login, v);
      return true;
    }
    if (what === 'block' && blocked) return await update({ p_status: 'active' }, 'разблокирован', { p_status: 'blocked' });
    const q = {
      role: { title: admin ? `Сделать «${name}» игроком?` : `Сделать «${name}» администратором?`, text: admin ? '' : 'Администратор видит все данные и управляет всеми игроками.', ok: 'Сменить роль' },
      block: { title: `Заблокировать «${name}»?`, text: 'Игрок сразу выйдет из аккаунта и не сможет войти.', ok: 'Заблокировать', danger: true },
      sessions: { title: `Завершить все входы «${name}»?`, text: 'Игроку понадобится снова ввести логин и пароль.', ok: 'Завершить' },
      delete: { title: `Удалить «${name}» навсегда?`, text: 'Исчезнут аккаунт, очки, сохранения в облаке, миры КуКрафта и товары. Вернуть будет нельзя.', ok: 'Удалить', danger: true }
    }[what];
    if (!q || !await ask(q)) return false;
    if (what === 'role') return await update({ p_role: admin ? 'player' : 'admin' }, admin ? 'теперь игрок' : 'теперь администратор', { p_role: p.role });
    if (what === 'block') return await update({ p_status: 'blocked' }, 'заблокирован', { p_status: 'active' });
    await KuCloud.rpc(what === 'delete' ? 'admin_delete_player' : 'admin_end_sessions', { p_id: p.id });
    AdminUndo.set(what === 'delete' ? `${name}: удалён` : `${name}: все входы завершены`);
    return true;
  } catch (e) { AdminUndo.fail(e); return false; }
}

/* ── Действия сразу для нескольких ── */
function openBulk() {
  const list = [...picked.values()].filter(p => p.role !== 'admin'), skip = picked.size - list.length;
  if (!list.length) { toast('Администраторам ничего менять не нужно'); return; }
  const kids = list.filter(p => p.kid).length, b = (k, l, cls = '') => `<button type="button" class="btn sm ${cls}" data-b="${k}">${l}</button>`;
  const people = `${fmt(list.length)} ${plural(list.length, 'игрок', 'игрока', 'игроков')}`;
  /** Одно и то же действие по очереди; отмена возвращает тех, у кого получилось. */
  async function each(who, fn, args, back, text) {
    const done = []; let bad = null;
    for (const p of who) try { await KuCloud.rpc(fn, { p_id: p.id, ...args }); done.push(p); } catch (e) { bad = e; break; }
    if (done.length) AdminUndo.set(`${text}: ${done.length}${bad ? `. Остальные — нет: ${bad.message}` : ''}`, back && (async () => { for (const p of done) await KuCloud.rpc(fn, { p_id: p.id, ...back }); loadPlayers(); }));
    else if (bad) AdminUndo.fail(bad);
  }
  const d = admDialog('bulk', () => `<h2>${people}</h2>${skip ? '<p class="muted small">Администраторы пропущены.</p>' : ''}
    <section><h3>Доступ</h3><div class="btns">${AdminAccess.sets('player').map(([k, l]) => `<button type="button" class="btn sm" data-set="${k}">${l}</button>`).join('')}</div>
      <div class="one"><select class="inp" aria-label="Приложение">${fullCatalog.map(c => `<optgroup label="${esc(catLabel(c))}">${c.games.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</optgroup>`).join('')}</select>${b('open', 'Открыть')}${b('shut', 'Закрыть')}</div></section>
    <section><h3>Детский режим</h3><div class="btns">${kids < list.length ? b('kid', 'Включить') : ''}${kids ? b('adult', 'Выключить') : ''}</div></section>
    <section><h3>Вход</h3><div class="btns">${b('sessions', 'Выйти на всех устройствах')}${list.some(p => p.status === 'blocked') ? b('unblock', 'Разблокировать') : ''}${b('block', 'Заблокировать', 'danger')}</div></section>`, async btn => {
    const t = btn.dataset, app = d.querySelector('select').value;
    d.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try {
      if (t.set) await AdminAccess.applySet(list, t.set);
      else if (t.b === 'open' || t.b === 'shut') await AdminAccess.applyApp(list, app, t.b === 'open');
      else if (t.b === 'kid') await each(list.filter(p => !p.kid), 'admin_kid_set', { p_set: { on: true } }, { p_set: { on: false } }, 'Детский режим включён');
      else if (t.b === 'adult') await each(list.filter(p => p.kid), 'admin_kid_set', { p_set: { on: false } }, { p_set: { on: true } }, 'Детский режим выключен');
      else if (t.b === 'unblock') await each(list.filter(p => p.status === 'blocked'), 'admin_update_player', { p_status: 'active' }, { p_status: 'blocked' }, 'Разблокированы');
      else if (await ask({ title: t.b === 'block' ? `Заблокировать: ${people}?` : `Завершить все входы: ${people}?`, text: t.b === 'block' ? 'Они сразу выйдут и не смогут войти.' : 'Понадобится снова ввести логин и пароль.', ok: t.b === 'block' ? 'Заблокировать' : 'Завершить', danger: t.b === 'block' }))
        await each(t.b === 'block' ? list.filter(p => p.status !== 'blocked') : list, ...(t.b === 'block' ? ['admin_update_player', { p_status: 'blocked' }, { p_status: 'active' }, 'Заблокированы'] : ['admin_end_sessions', {}, null, 'Входы завершены']));
      else { d.paint(); d.querySelectorAll('button').forEach(x => { x.disabled = false; }); return; }
    } catch (e) { AdminUndo.fail(e); }
    d.close(); setPick(false); loadPlayers();
  });
}
function setPick(on) { picked = on ? new Map() : null; const b = $('admin-body').querySelector('[data-pick]'); if (b) { b.setAttribute('aria-pressed', on); b.textContent = on ? 'Готово' : 'Выбрать'; } drawPlayers(); }
function pick(p) { if (picked.has(p.id)) picked.delete(p.id); else if (picked.size < PICK_MAX) picked.set(p.id, p); else toast(`Не больше ${PICK_MAX} за раз`); }

/** Новый игрок или логин для того, кто перенесён из прежней таблицы. */
async function createAccount(p) {
  const name = p ? p.name : await ask({ title: 'Новый игрок', label: 'Имя, от 2 до 24 знаков', input: '', ok: 'Дальше', max: 24 });
  if (name === false) return false;
  const login = await ask({ title: 'Логин', label: 'Латинские буквы и цифры, от 3 до 20 знаков', input: '', ok: 'Дальше', max: 20 });
  if (!login) return false;
  const password = await ask({ title: 'Пароль', label: 'Не короче 8 знаков', input: easyPassword(), ok: 'Создать', max: 72 });
  if (!password) return false;
  try { await KuCloud.account({ action: 'create', login, password, name: name || login, playerId: p?.id }); } catch (e) { toast(e.message, 'err'); return false; }
  await tellAccess(login.toLowerCase(), password);
  return true;
}

/* ── Комнаты и журнал ── */
const ROOM_STATUS = { waiting: 'ждёт соперника', playing: 'идёт', finished: 'доиграна' };
const adminRooms = () => adminShow('rooms', () => KuCloud.rpc('admin_rooms'), rooms => rooms.length
  ? `<div class="panel tight">${rooms.map(r => `<div class="user-row"><div><b>${esc(appName(r.app))}</b> <span class="muted">${esc(r.id)}</span><small>${esc(r.names.join(' — '))}${r.label ? ' · ' + esc(r.label) : ''} · ${ROOM_STATUS[r.status]} · ${formatRelative(new Date(r.updated))}</small></div><button class="btn sm danger" data-room="${esc(r.id)}">Закрыть</button></div>`).join('')}</div>`
  : '<div class="empty"><b>Комнат сейчас нет</b></div>');

/** «user1: открыто — tetris, snake» → названия вместо кодов. */
const accessNote = s => { const i = s.indexOf(' — '); return i < 0 ? s : s.slice(0, i + 3) + s.slice(i + 3).split(', ').map(appName).join(', '); };
const LOG_TYPES = { '': 'Все события', register: 'Регистрации', login: 'Входы', admin_player: 'Действия администраторов', admin_access: 'Изменения доступа', admin_kid: 'Детский режим', session: 'Время в играх' };
const adminLog = () => adminShow('log', () => KuCloud.query(db => { let q = db.from('app_events').select('*'); if (adm.log) q = q.eq('type', adm.log); return q.order('id', { ascending: false }).limit(200); }), rows =>
  `<div class="tbl-tools"><select class="inp" id="adm-log" aria-label="Тип события">${Object.entries(LOG_TYPES).map(([k, v]) => `<option value="${k}"${k === adm.log ? ' selected' : ''}>${v}</option>`).join('')}</select></div>`
  + (rows.length ? `<div class="tbl-wrap"><table><tr><th>Время</th><th>Кто</th><th>Где</th><th>Событие</th><th>Подробности</th></tr>${rows.map(r => `<tr><td class="nw">${formatTs(r.created_at)}</td><td>${esc(r.who)}</td><td>${esc(appName(r.app_id))}</td><td>${esc(r.type)}</td><td>${esc(r.type === 'admin_access' ? accessNote(r.details) : r.details)}</td></tr>`).join('')}</table></div>` : '<div class="empty"><b>Событий пока нет</b></div>'));

$('tab-admin').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.time) drawTime(d.time);
  else if (d.adm) { adminTab = d.adm; renderAdmin(); }
  else if (d.open) { if (d.open === 'rooms') adminTab = 'rooms'; else { adminTab = 'players'; Object.assign(adm, { filter: d.open, find: '', from: 0 }); } renderAdmin(); }
  else if (d.card) openPlayer(d.card);
  else if (d.extra) {
    try { await KuCloud.rpc('admin_kid_extra', { p_id: d.extra, p_minutes: 15 }); AdminUndo.set('+15 минут на сегодня', async () => { await KuCloud.rpc('admin_kid_extra', { p_id: d.extra, p_minutes: -15 }); adminHome(); }); } catch (x) { AdminUndo.fail(x); }
    adminHome();
  }
  else if (d.player) { const p = adm.rows[d.player]; if (picked) { pick(p); drawPlayers(); } else openPlayer(p.id); }
  else if (d.pick !== undefined) setPick(!picked);
  else if (d.pageAll !== undefined) { const all = adm.rows.every(p => picked.has(p.id)); adm.rows.forEach(p => { if (picked.has(p.id) === all) pick(p); }); drawPlayers(); }
  else if (d.bulk !== undefined) openBulk();
  else if (d.f) { adm.filter = d.f; adm.from = 0; b.parentNode.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); loadPlayers(); }
  else if (d.more) { adm.from = Math.max(0, adm.from + d.more * PLAYERS_PAGE); loadPlayers(); }
  else if (d.new !== undefined) { if (await createAccount()) loadPlayers(); }
  else if (d.room && await ask({ title: `Закрыть комнату ${d.room}?`, text: 'Партия у всех игроков прервётся.', ok: 'Закрыть', danger: true })) {
    try { await KuCloud.rpc('admin_close_room', { p_id: d.room }); } catch (x) { toast(x.message, 'err'); }
    adminRooms();
  }
});
$('tab-admin').addEventListener('input', e => {
  if (e.target.id !== 'adm-find') return;
  adm.find = e.target.value; adm.from = 0;
  clearTimeout(adm.wait); adm.wait = setTimeout(loadPlayers, 250);
});
$('tab-admin').addEventListener('change', e => { if (e.target.id === 'adm-log') { adm.log = e.target.value; adminLog(); } });
