'use strict';
/* «Управление» — раздел администратора: сводка, игроки, комнаты, журнал, таблицы базы (data.js).
 * Права проверяет база: каждая функция admin_* начинается с проверки роли. */
let adminTab = 'home';
const ADMIN_TABS = { home: 'Сводка', players: 'Игроки', access: 'Доступ', rooms: 'Комнаты', time: 'Время и запуски', log: 'Журнал', telegram: 'Telegram', tables: 'Таблицы' };
const PLAYER_FILTERS = { all: 'Все', online: 'На сайте', admin: 'Администраторы', blocked: 'Заблокированные', nologin: 'Без логина' };
let adm = { find: '', filter: 'all', from: 0, total: 0, rows: [], log: '' };
const PLAYERS_PAGE = 50;

function renderAdmin() {
  $('admin-tabs').innerHTML = Object.entries(ADMIN_TABS).map(([id, l]) => `<button data-adm="${id}" class="${id === adminTab ? 'on' : ''}">${l}</button>`).join('');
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

const adminHome = () => adminShow('home', () => KuCloud.rpc('admin_overview'), s => {
  const n = (v, label, to = '') => `<${to ? `button data-open="${to}"` : 'div'}><b>${fmt(v)}</b><span>${label}</span></${to ? 'button' : 'div'}>`;
  return `<div class="totals">${n(s.online, 'сейчас на сайте', 'online')}${n(s.active_day, 'заходили за сутки')}${n(s.players, 'всего игроков', 'all')}${n(s.new_week, 'новых за неделю')}
    ${n(s.rooms, 'партий идёт сейчас', 'rooms')}${n(s.matches_day, 'партий за сутки')}${n(s.matches, 'партий всего')}${n(s.blocked, 'заблокировано', 'blocked')}</div>`;
});

/* ── Игроки ── */
function adminPlayers() {
  $('admin-body').innerHTML = `<div class="tbl-tools"><input class="inp" id="adm-find" type="search" placeholder="Имя, логин или ID" value="${esc(adm.find)}" aria-label="Найти игрока">
      <select class="inp" id="adm-filter" aria-label="Показать">${Object.entries(PLAYER_FILTERS).map(([k, v]) => `<option value="${k}"${k === adm.filter ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <button class="btn sm primary" data-new>Создать аккаунт</button></div><div id="adm-list"><div class="spin"></div></div>`;
  loadPlayers();
}
let playersReq = 0;
async function loadPlayers() {
  const mine = ++playersReq;
  await adminShow('players', async () => {
    const r = await KuCloud.rpc('admin_players', { p_find: adm.find, p_filter: adm.filter, p_offset: adm.from });
    if (mine === playersReq) Object.assign(adm, r);
    return adm;
  }, () => (adm.rows.length ? `<div class="panel tight">${adm.rows.map((p, i) => `<button class="user-row" data-player="${i}"><span class="avatar${p.online ? ' dot' : ''}">${esc(initials(p.name || p.id))}</span>
      <div><b>${esc(p.name || p.id)}</b>${p.role === 'admin' ? ' <span class="badge">администратор</span>' : ''}${p.status === 'blocked' ? ' <span class="badge bad">заблокирован</span>' : ''}
      <small>${p.login ? esc(p.login) : 'нет логина'} · ${fmt(p.xp)} опыта · ${p.online ? (p.app ? 'в игре: ' + esc(appName(p.app)) : 'на сайте') : p.seen ? 'заходил(а) ' + formatRelative(new Date(p.seen)) : 'ещё не входил(а)'}</small></div></button>`).join('')}</div>` : '<div class="empty"><b>Никого не нашлось</b></div>')
    + `<div class="btns">${adm.from ? '<button class="btn sm" data-more="-1">Назад</button>' : ''}${adm.from + adm.rows.length < adm.total ? '<button class="btn sm" data-more="1">Дальше</button>' : ''}<span class="muted small">Найдено: ${fmt(adm.total)}</span></div>`);
}

/** Карточка игрока со всеми действиями. */
function openPlayer(p) {
  const me = p.id === KuCloud.user.playerId, d = document.createElement('dialog');
  const act = (id, label, cls = '') => `<button class="btn sm ${cls}" type="button" data-act="${id}">${label}</button>`;
  d.className = 'dlg wide';
  d.innerHTML = `<form method="dialog"><button class="icon-btn sm dlg-x" aria-label="Закрыть">${icon('close')}</button><h2>${esc(p.name || p.id)}</h2>
    <div class="panel tight">${[['Логин', p.login || 'не выдан'], ['ID', p.id], ['Роль', p.role === 'admin' ? 'администратор' : 'игрок'], ['Доступ', p.status === 'blocked' ? 'заблокирован' : 'открыт'], ['Опыт', fmt(p.xp)],
      ['Партии по сети', `${p.games}, побед ${p.wins}`], ['Регистрация', formatTs(p.created)], ['Был(а)', p.seen ? formatTs(p.seen) : 'ещё не входил(а)']].map(([k, v]) => `<div class="line"><span>${k}</span><span>${esc(v)}</span></div>`).join('')}</div>
    <div class="btns">${act('name', 'Изменить имя')}${me ? '' : (p.account ? act('password', 'Новый пароль') + act('sessions', 'Выйти на всех устройствах') : act('account', 'Выдать логин и пароль', 'primary'))
      + act('role', p.role === 'admin' ? 'Сделать игроком' : 'Сделать администратором') + act('block', p.status === 'blocked' ? 'Разблокировать' : 'Заблокировать', p.status === 'blocked' ? '' : 'danger') + act('delete', 'Удалить', 'danger')}</div>
    ${me ? '<p class="muted small">Это вы. Свой пароль меняйте в профиле.</p>' : ''}</form>`;
  document.body.append(d);
  d.onclose = () => d.remove();
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (b && await playerAction(p, b.dataset.act)) { d.close(); loadPlayers(); }
  });
  d.showModal();
}
/** Пароль, который легко продиктовать: без похожих знаков. */
const easyPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const tellAccess = (login, password) => ask({ title: 'Передайте игроку', text: `Логин: ${login}\nПароль: ${password}\nПосле входа пароль можно сменить в профиле. Больше он нигде не показывается.`, ok: 'Готово', cancel: null });

/** true — действие выполнено, список нужно обновить. */
async function playerAction(p, what) {
  const name = p.name || p.id, admin = p.role === 'admin', blocked = p.status === 'blocked';
  try {
    if (what === 'account') return await createAccount(p);
    if (what === 'name') {
      const v = await ask({ title: 'Имя игрока', label: 'От 2 до 24 знаков', input: p.name, ok: 'Сохранить', max: 24 });
      if (!v) return false;
      await KuCloud.rpc('admin_update_player', { p_id: p.id, p_name: v });
    } else if (what === 'password') {
      const v = await ask({ title: `Новый пароль для «${name}»`, text: 'Старый перестанет действовать, игрок выйдет на всех устройствах.', label: 'Не короче 8 знаков', input: easyPassword(), ok: 'Сменить', max: 72 });
      if (!v) return false;
      await KuCloud.account({ action: 'password', playerId: p.id, password: v });
      await tellAccess(p.login, v);
      return true;
    } else {
      const q = {
        role: { title: admin ? `Сделать «${name}» игроком?` : `Сделать «${name}» администратором?`, text: admin ? '' : 'Администратор видит все данные и управляет всеми игроками.', ok: 'Сменить роль', fn: 'admin_update_player', args: { p_role: admin ? 'player' : 'admin' } },
        block: { title: `${blocked ? 'Разблокировать' : 'Заблокировать'} «${name}»?`, text: blocked ? '' : 'Игрок сразу выйдет из аккаунта и не сможет войти.', ok: blocked ? 'Разблокировать' : 'Заблокировать', danger: !blocked, fn: 'admin_update_player', args: { p_status: blocked ? 'active' : 'blocked' } },
        sessions: { title: `Завершить все входы «${name}»?`, text: 'Игроку понадобится снова ввести логин и пароль.', ok: 'Завершить', fn: 'admin_end_sessions' },
        delete: { title: `Удалить «${name}» навсегда?`, text: 'Исчезнут аккаунт, очки, сохранения в облаке, миры КуКрафта и товары. Вернуть будет нельзя.', ok: 'Удалить', danger: true, fn: 'admin_delete_player' }
      }[what];
      if (!await ask(q)) return false;
      await KuCloud.rpc(q.fn, { p_id: p.id, ...q.args });
    }
    toast('Готово', 'ok');
    return true;
  } catch (e) { toast(e.message, 'err'); return false; }
}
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
const LOG_TYPES = { '': 'Все события', register: 'Регистрации', login: 'Входы', admin_player: 'Действия администраторов', admin_access: 'Изменения доступа', session: 'Время в играх' };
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
  else if (d.player) openPlayer(adm.rows[d.player]);
  else if (d.more) { adm.from = Math.max(0, adm.from + d.more * PLAYERS_PAGE); loadPlayers(); }
  else if (d.new !== undefined) { if (await createAccount()) loadPlayers(); }
  else if (d.room && await ask({ title: `Закрыть комнату ${d.room}?`, text: 'Партия у обоих игроков прервётся.', ok: 'Закрыть', danger: true })) {
    try { await KuCloud.rpc('admin_close_room', { p_id: d.room }); } catch (x) { toast(x.message, 'err'); }
    adminRooms();
  }
});
$('tab-admin').addEventListener('input', e => {
  if (e.target.id !== 'adm-find') return;
  adm.find = e.target.value; adm.from = 0;
  clearTimeout(adm.wait); adm.wait = setTimeout(loadPlayers, 250);
});
$('tab-admin').addEventListener('change', e => {
  if (e.target.id === 'adm-filter') { adm.filter = e.target.value; adm.from = 0; loadPlayers(); }
  if (e.target.id === 'adm-log') { adm.log = e.target.value; adminLog(); }
});
