'use strict';
/* «Профиль»: аккаунт, тема, сохранения, память устройства, обновление; администратору — игроки, коды, журнал */
let settTab = 'general';
const APP_VERSION = '4.0';

function themeButtons() {
  return KuTheme.list.map(t => `<button class="theme-opt" data-theme-id="${t.id}" aria-pressed="${KuTheme.get() === t.id}"><span class="swatch ${t.id}"></span><span>${t.name}</span>${icon('check')}</button>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-theme-id]');
  if (b) { KuTheme.set(b.dataset.themeId); document.querySelectorAll('[data-theme-id]').forEach(x => x.setAttribute('aria-pressed', x.dataset.themeId === KuTheme.get())); }
});

function renderSettings() {
  const tabs = [['general', 'Профиль'], ['memory', 'Память'], ['update', 'Обновление']];
  if (isAdmin()) tabs.push(['admin', 'Управление'], ['guide', 'Разработчику']);
  if (!tabs.some(t => t[0] === settTab)) settTab = 'general';
  $('tab-settings').innerHTML = `<div class="seg">${tabs.map(([id, l]) => `<button data-sett="${id}" class="${id === settTab ? 'on' : ''}">${l}</button>`).join('')}</div><div id="sett-body"></div>`;
  ({ general: settGeneral, memory: settMemory, update: settUpdate, admin: settAdmin, guide: settGuide })[settTab]($('sett-body'));
  const bar = $('tab-settings').firstElementChild, on = bar.querySelector('.on');      // выбранная вкладка видна и на узком экране
  bar.scrollLeft = on.offsetLeft - bar.offsetLeft - 40;
}

function settGeneral(c) {
  const u = KuCloud.user;
  c.innerHTML = `<div class="panel">${u ? `
      <div class="me"><span class="avatar">${esc(initials(userLabel(u)))}</span><div><b>${esc(userLabel(u))}</b><span class="muted">${fmt(u.total_xp)} XP · ${u.role === 'admin' ? 'администратор' : 'игрок'}</span></div></div>
      <div class="line"><span>ID игрока</span><span class="num">${esc(u.playerId)}</span></div>
      <div class="btns"><button class="btn sm" data-act="link">Перенести на другое устройство</button><button class="btn sm danger" data-act="logout">Выйти</button></div><div id="link-code"></div>`
    : `<div class="me"><span class="avatar guest">Г</span><div><b>Гость</b><span class="muted">${fmt(guestXP())} XP на этом устройстве</span></div></div>
      <p class="muted">Все игры доступны без входа. Код игрока открывает игры по сети, общий рейтинг и сохранения в облаке.</p>
      <div class="btns"><button class="btn primary" data-act="login">Войти</button></div>`}</div>
    <div class="panel"><h3>Тема оформления</h3><div class="themes">${themeButtons()}</div><p class="muted small">Действует на платформу и на все приложения.</p></div>
    ${u ? `<div class="panel"><h3>Сохранения в облаке</h3><p class="muted" id="sync-status">${esc(Saves.status)}</p><div class="btns"><button class="btn sm" data-act="sync">Синхронизировать сейчас</button></div></div>` : ''}`;
}

/* ── Память ── */
let editKey = null;
const sizeLabel = n => n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : (n / 1048576).toFixed(1) + ' МБ';
function settMemory(c) {
  if (editKey !== null) {
    let v = store.get(editKey) || '';
    try { v = JSON.stringify(JSON.parse(v), null, 2); } catch {}
    c.innerHTML = `<div class="panel"><h3>${esc(editKey)}</h3><textarea class="raw" id="key-val" spellcheck="false">${esc(v)}</textarea><div class="btns"><button class="btn sm primary" data-act="key-save">Сохранить</button><button class="btn sm danger" data-act="key-del">Удалить</button><button class="btn sm ghost" data-act="key-close">Отмена</button></div></div>`;
    return;
  }
  const keys = store.keys().filter(k => k !== 'kuapp_auth' && k !== 'kuapp_secret');       // ключи входа не показываем
  const size = keys.reduce((s, k) => s + (store.get(k) || '').length * 2, 0);
  c.innerHTML = `<div class="panel"><h3>Память этого устройства</h3><div class="line"><span>Сохранения и настройки</span><span>${sizeLabel(size)}</span></div>
      <div class="btns"><button class="btn sm" data-act="clear-games">Удалить сохранения игр</button><button class="btn sm danger" data-act="reset">Сбросить всё</button></div></div>
    <div class="panel"><h3>Записи</h3><div class="keys">${keys.map(k => `<button data-key="${esc(k)}"><span>${esc(k)}</span><span>${sizeLabel((store.get(k) || '').length * 2)}</span></button>`).join('') || '<p class="muted">Пусто</p>'}</div></div>`;
}
const KUCRAFT_DB = 'kucraft';                // миры КуКрафта лежат в IndexedDB
async function kucraftWorldCount() {
  try {
    if (indexedDB.databases && !(await indexedDB.databases()).some(d => d.name === KUCRAFT_DB)) return 0;
    return await new Promise(res => {
      const q = indexedDB.open(KUCRAFT_DB);
      q.onupgradeneeded = () => q.transaction.abort();      // базы не было — не создавать пустую
      q.onerror = () => res(0);
      q.onsuccess = () => {
        const d = q.result, end = n => { d.close(); res(n); };
        if (!d.objectStoreNames.contains('worlds')) return end(0);
        const r = d.transaction('worlds').objectStore('worlds').count();
        r.onsuccess = () => end(r.result); r.onerror = () => end(0);
      };
    });
  } catch { return 0; }
}
const deleteKucraftWorlds = () => new Promise(res => { try { const q = indexedDB.deleteDatabase(KUCRAFT_DB); q.onsuccess = () => res(true); q.onerror = q.onblocked = () => res(false); } catch { res(false); } });
const dropCaches = async () => { if ('caches' in window) await Promise.all((await caches.keys()).map(n => caches.delete(n))); };

async function clearGames() {
  const cloud = KuCloud.user ? ' Прогресс в облаке останется и вернётся при синхронизации.' : '';
  if (!await ask({ title: 'Удалить сохранения игр?', text: `Рекорды, настройки и начатые партии всех игр на этом устройстве.${cloud}`, ok: 'Удалить', danger: true })) return;
  const worlds = await kucraftWorldCount();
  if (worlds && await ask({ title: `Удалить и миры КуКрафта (${worlds})?`, text: 'Миры, которых нет в облаке, вернуть будет нельзя.', ok: 'Удалить миры', cancel: 'Оставить', danger: true }) && !await deleteKucraftWorlds()) toast('Миры удалить не удалось: закройте другие вкладки с игрой', 'err');
  for (const k of store.keys()) if (!PLATFORM_KEYS.has(k) || k === LS.sync) store.del(k);       // без метки синхронизации облако вернёт прогресс
  toast('Сохранения удалены', 'ok'); renderSettings();
}
async function resetAll() {
  if (!await ask({ title: 'Сбросить всё?', text: 'С этого устройства удалятся вход, сохранения игр, миры КуКрафта и настройки. Прогресс в облаке останется.', ok: 'Сбросить', danger: true })) return;
  if (await kucraftWorldCount()) await deleteKucraftWorlds();
  await KuCloud.logout();
  for (const k of store.keys()) store.del(k);
  await dropCaches(); location.reload();
}

/* ── Обновление ── */
function settUpdate(c) {
  c.innerHTML = `<div class="panel"><h3>Приложение</h3><div class="line"><span>Версия</span><span>KuApp ${APP_VERSION}</span></div><div class="line"><span>Работа без сети</span><span id="sw-state">…</span></div><div class="line"><span>Сервер</span><span>${KuCloud.configured ? 'Supabase' : 'не подключён'}</span></div>
    <div class="btns"><button class="btn sm" data-act="update">Проверить обновление</button><button class="btn sm" data-act="reinstall">Скачать все файлы заново</button></div></div>`;
  navigator.serviceWorker?.getRegistration().then(r => { const el = $('sw-state'); if (el) el.textContent = r ? 'включена' : 'выключена'; });
  if (!navigator.serviceWorker) $('sw-state').textContent = 'недоступна';
}

/* ── Администратор ── */
let players = [];
function settAdmin(c) {
  c.innerHTML = `<div class="panel"><h3>Игроки</h3><div id="admin-players"><div class="spin"></div></div></div>
    <div class="panel"><h3>Коды доступа</h3><p class="muted small">Новый код начнёт действовать сразу. Кто уже вошёл, останется в аккаунте.</p><div class="btns"><button class="btn sm" data-code="player">Сменить код игрока</button><button class="btn sm" data-code="admin">Сменить код администратора</button></div></div>
    <div class="panel"><h3>Журнал</h3><div id="admin-log"><button class="btn sm" data-act="log">Показать последние события</button></div></div>`;
  loadPlayers();
}
async function loadPlayers() {
  const c = $('admin-players');
  try {
    players = await KuCloud.query(db => db.from('players').select('*').order('last_seen', { ascending: false, nullsFirst: false }).limit(500));
    if (!$('admin-players')) return;
    c.innerHTML = players.map((p, i) => `<div class="user-row"><div><b>${esc(p.name || p.id)}</b>${p.role === 'admin' ? ' · администратор' : ''}${p.status === 'blocked' ? ' · <span class="err">заблокирован</span>' : ''}<small>${esc(p.id)} · ${fmt(p.total_xp)} XP · ${p.last_seen ? 'был(а) ' + formatTs(p.last_seen) : 'ещё не входил(а)'}</small></div>
      ${p.id === KuCloud.user.playerId ? '<span class="muted small">это вы</span>' : `<div class="btns"><button class="btn sm" data-player="${i}" data-do="role">${p.role === 'admin' ? 'Сделать игроком' : 'Сделать администратором'}</button><button class="btn sm" data-player="${i}" data-do="link">Код для входа</button><button class="btn sm" data-player="${i}" data-do="device">Сбросить устройства</button><button class="btn sm ${p.status === 'blocked' ? '' : 'danger'}" data-player="${i}" data-do="block">${p.status === 'blocked' ? 'Разблокировать' : 'Заблокировать'}</button></div>`}</div>`).join('');
  } catch (e) { c.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
async function playerAction(i, what) {
  const p = players[i], name = p.name || p.id;
  if (what === 'link') {
    try {
      const { code } = await KuCloud.rpc('admin_create_link_code', { p_id: p.id });
      await ask({ title: `Код для «${name}»: ${code.slice(0, 4)}-${code.slice(4)}`, text: 'Передайте код игроку. Он нажимает «Войти» → «С другого устройства» и вводит его. Код действует сутки и подходит один раз.', ok: 'Готово', cancel: null });
    } catch (e) { toast(e.message, 'err'); }
    return;
  }
  const q = {
    role: { title: p.role === 'admin' ? `Сделать «${name}» игроком?` : `Сделать «${name}» администратором?`, text: p.role === 'admin' ? '' : 'Администратор видит все таблицы, управляет игроками и кодами. Входить ему нужно будет по коду администратора.', ok: 'Сменить роль', run: () => KuCloud.rpc('admin_update_player', { p_id: p.id, p_role: p.role === 'admin' ? 'player' : 'admin' }) },
    block: { title: p.status === 'blocked' ? `Разблокировать «${name}»?` : `Заблокировать «${name}»?`, text: '', ok: p.status === 'blocked' ? 'Разблокировать' : 'Заблокировать', danger: p.status !== 'blocked', run: () => KuCloud.rpc('admin_update_player', { p_id: p.id, p_status: p.status === 'blocked' ? 'active' : 'blocked' }) },
    device: { title: `Сбросить устройства «${name}»?`, text: 'Игрок выйдет из аккаунта везде. Чтобы он вошёл снова, выдайте ему «Код для входа».', ok: 'Сбросить', run: () => KuCloud.rpc('admin_reset_devices', { p_id: p.id }) }
  }[what];
  if (!await ask(q)) return;
  try { await q.run(); toast('Готово', 'ok'); loadPlayers(); } catch (e) { toast(e.message, 'err'); }
}
async function changeCode(role) {
  const code = await ask({ title: role === 'admin' ? 'Новый код администратора' : 'Новый код игрока', label: 'От 6 до 64 знаков', input: '', ok: 'Сменить', max: 64 });
  if (!code) return;
  try { await KuCloud.rpc('admin_set_access_code', { p_role: role, p_code: code }); toast('Код изменён', 'ok'); } catch (e) { toast(e.message, 'err'); }
}
async function showLog() {
  const c = $('admin-log');
  c.innerHTML = '<div class="spin"></div>';
  try {
    const rows = await KuCloud.query(db => db.from('app_events').select('*').order('id', { ascending: false }).limit(200));
    c.innerHTML = rows.length ? `<div class="tbl-wrap" style="max-height:420px"><table><tr><th>Время</th><th>Кто</th><th>Где</th><th>Событие</th><th>Подробности</th></tr>${rows.map(r => `<tr><td class="nw">${formatTs(r.created_at)}</td><td>${esc(r.who)}</td><td>${esc(appName(r.app_id))}</td><td>${esc(r.type)}</td><td>${esc(r.details)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Событий пока нет</p>';
  } catch (e) { c.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
function settGuide(c) {
  c.innerHTML = `<div class="panel"><div class="btns"><button class="btn sm primary" data-act="copy-guide">Скопировать как промт</button></div><div class="guide">${guideHtml(DEV_GUIDE)}</div></div>`;
}

$('tab-settings').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.sett) { settTab = d.sett; editKey = null; renderSettings(); }
  else if (d.key !== undefined) { editKey = d.key; renderSettings(); }
  else if (d.player) playerAction(d.player, d.do);
  else if (d.code) changeCode(d.code);
  else ({
    login: openLogin, logout: doLogout, link: showLinkCode, sync: () => Saves.sync(), 'clear-games': clearGames, reset: resetAll, log: showLog, update: checkForUpdate, reinstall: reinstall,
    'key-close': () => { editKey = null; renderSettings(); },
    'key-save': () => { toast(store.set(editKey, $('key-val').value) ? 'Сохранено' : 'Не хватило места', 'ok'); editKey = null; renderSettings(); },
    'key-del': async () => { if (await ask({ title: 'Удалить запись?', text: editKey, ok: 'Удалить', danger: true })) { store.del(editKey); editKey = null; renderSettings(); } },
    'copy-guide': () => navigator.clipboard.writeText(DEV_GUIDE).then(() => toast('Скопировано', 'ok'), () => toast('Браузер не дал доступ к буферу обмена', 'err'))
  })[d.act]?.();
});
