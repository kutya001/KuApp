'use strict';
/* «Профиль»: аккаунт, тема, сохранения, память устройства, обновление; администратору — памятка разработчика */
let settTab = 'general';

function themeButtons() {
  return KuTheme.list.map(t => `<button class="theme-opt" data-theme-id="${t.id}" aria-pressed="${KuTheme.get() === t.id}"><span class="swatch ${t.id}"></span><span>${t.name}</span>${icon('check')}</button>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-theme-id]');
  if (b) { KuTheme.set(b.dataset.themeId); document.querySelectorAll('[data-theme-id]').forEach(x => x.setAttribute('aria-pressed', x.dataset.themeId === KuTheme.get())); }
});

function renderSettings() {
  const tabs = [['general', 'Профиль'], ['memory', 'Память'], ['update', 'Обновление']];
  if (isAdmin()) tabs.push(['guide', 'Разработчику']);
  if (!tabs.some(t => t[0] === settTab)) settTab = 'general';
  $('tab-settings').innerHTML = `<div class="seg">${tabs.map(([id, l]) => `<button data-sett="${id}" class="${id === settTab ? 'on' : ''}">${l}</button>`).join('')}</div><div id="sett-body"></div>`;
  ({ general: settGeneral, memory: settMemory, update: settUpdate, guide: settGuide })[settTab]($('sett-body'));
  const bar = $('tab-settings').firstElementChild, on = bar.querySelector('.on');      // выбранная вкладка видна и на узком экране
  bar.scrollLeft = on.offsetLeft - bar.offsetLeft - 40;
}

function settGeneral(c) {
  const u = KuCloud.user;
  setTimeout(() => { if ($('tg-profile')) KuTelegram.profileBlock($('tg-profile')); if ($('tg-notify')) KuTelegram.notifyBlock($('tg-notify')); });      // временно: свои страницы делает поток menu
  c.innerHTML = `<div class="panel">${u ? `
      <div class="me"><span class="avatar">${esc(initials(userLabel(u)))}</span><div><b>${esc(userLabel(u))}</b><span class="muted">${fmt(u.total_xp)} XP · ${u.role === 'admin' ? 'администратор' : 'игрок'}</span></div></div>
      <div class="line"><span>Логин</span><span>${esc(u.login)}</span></div>
      <div class="btns"><button class="btn sm" data-act="name">Изменить имя</button><button class="btn sm" data-act="password">Сменить пароль</button>${isAdmin() ? '<button class="btn sm" data-go="admin">Управление сайтом</button>' : ''}<button class="btn sm danger" data-act="logout">Выйти</button></div>`
    : `<div class="me"><span class="avatar guest">Г</span><div><b>Гость</b><span class="muted">${fmt(guestXP())} XP на этом устройстве</span></div></div>
      <p class="muted">Все игры доступны без входа. С аккаунтом открываются игры по сети, общий рейтинг и сохранения в облаке.</p>
      <div class="btns"><button class="btn primary" data-act="register">Создать аккаунт</button><button class="btn" data-act="login">Войти</button></div>`}</div>
    ${u ? '<div id="tg-profile"></div><div id="tg-notify"></div>' : ''}
    <div class="panel"><h3>Тема оформления</h3><div class="themes">${themeButtons()}</div><p class="muted small">Действует на платформу и на все приложения.</p></div>
    <div class="panel"><h3>Графика игр</h3><div class="seg" id="art-seg"><button data-act="art-original" class="${KuTheme.art() === 'original' ? 'on' : ''}">Оригинальная</button><button data-act="art-neon" class="${KuTheme.art() === 'neon' ? 'on' : ''}">Неон</button></div>
      <p class="muted small">Оригинальная — у каждой игры свой классический вид. Можно выбрать отдельно в настройках самой игры.</p></div>
    <div class="panel"><h3>Ярлыки на рабочий стол</h3><p class="muted">Любая игра или приложение отдельным значком: одно нажатие — и она открыта.</p><div class="btns"><button class="btn sm" data-act="shortcuts">Выбрать</button></div></div>
    ${FullScreen.touch.matches ? `<div class="panel"><h3>Игры на весь экран</h3>${FullScreen.can ? `<div class="seg" id="full-seg"><button data-act="full-on" class="${FullScreen.enabled ? 'on' : ''}">Включено</button><button data-act="full-off" class="${FullScreen.enabled ? '' : 'on'}">Выключено</button></div><p class="muted small">Строка состояния и адресная строка скрываются, пока игра открыта.</p>`
    : '<p class="muted">В этом браузере сайт не может занять весь экран. Установите KuApp: «Поделиться» → «На экран Домой» — адресной строки не будет.</p>'}</div>` : ''}
    ${u ? `<div class="panel"><h3>Сохранения в облаке</h3><p class="muted" id="sync-status">${esc(Saves.status)}</p><div class="btns"><button class="btn sm" data-act="sync">Синхронизировать сейчас</button></div></div>
    ${isAdmin() ? '' : '<div class="panel"><h3>Удаление аккаунта</h3><div class="btns"><button class="btn sm danger" data-act="remove">Удалить аккаунт</button></div></div>'}` : ''}`;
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
  const keys = store.keys().filter(k => k !== 'kuapp_auth' && k !== 'kuapp_device_ai');       // ключи входа и Claude не показываем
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
  if (!await ask({ title: 'Удалить сохранения игр?', text: `Рекорды, настройки и начатые партии всех игр на этом устройстве. Записи «Моего учёта» останутся.${cloud}`, ok: 'Удалить', danger: true })) return;
  const worlds = await kucraftWorldCount();
  if (worlds && await ask({ title: `Удалить и миры КуКрафта (${worlds})?`, text: 'Миры, которых нет в облаке, вернуть будет нельзя.', ok: 'Удалить миры', cancel: 'Оставить', danger: true }) && !await deleteKucraftWorlds()) toast('Миры удалить не удалось: закройте другие вкладки с игрой', 'err');
  for (const k of store.keys()) if (!k.startsWith('finance_') && !k.startsWith('kuapp_keep_') && (!PLATFORM_KEYS.has(k) || k === LS.sync)) store.del(k);       // без метки синхронизации облако вернёт прогресс
  toast('Сохранения удалены', 'ok'); renderSettings();
}
async function resetAll() {
  if (!await ask({ title: 'Сбросить всё?', text: 'С этого устройства удалятся вход, сохранения игр, миры КуКрафта и настройки. Прогресс в облаке останется.', ok: 'Сбросить', danger: true })) return;
  if (await kucraftWorldCount()) await deleteKucraftWorlds();
  try { indexedDB.deleteDatabase('finance_undo'); indexedDB.deleteDatabase('kuapp_base'); indexedDB.deleteDatabase('kuapp_diary'); } catch {}
  await KuCloud.logout();
  for (const k of store.keys()) store.del(k);
  await dropCaches(); location.reload();
}

/* ── Обновление ── */
function settUpdate(c) {
  c.innerHTML = `<div class="panel"><h3>Приложение</h3><div class="line"><span>Версия</span><span>KuApp ${APP_VERSION}</span></div><div class="line"><span>Работа без сети</span><span id="sw-state">…</span></div><div class="line"><span>Сервер</span><span>${KuCloud.configured ? 'Supabase' : 'не подключён'}</span></div>
    <div class="btns"><button class="btn sm" data-act="news">Что нового</button><button class="btn sm" data-act="update">Проверить обновление</button><button class="btn sm" data-act="reinstall">Скачать все файлы заново</button></div></div>`;
  navigator.serviceWorker?.getRegistration().then(r => { const el = $('sw-state'); if (el) el.textContent = r ? 'включена' : 'выключена'; });
  if (!navigator.serviceWorker) $('sw-state').textContent = 'недоступна';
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
  else ({
    login: () => openLogin('login'), register: () => openLogin('register'), logout: doLogout, name: editName, password: openPassword, remove: removeAccount, sync: () => Saves.sync(), 'clear-games': clearGames, reset: resetAll, update: checkForUpdate, news: openNews, reinstall: reinstall,
    'art-original': () => { KuTheme.setArt('original'); renderSettings(); }, 'art-neon': () => { KuTheme.setArt('neon'); renderSettings(); }, shortcuts: openShortcuts,
    'full-on': () => { store.set(LS.full, '1'); renderSettings(); }, 'full-off': () => { store.set(LS.full, '0'); renderSettings(); },
    'key-close': () => { editKey = null; renderSettings(); },
    'key-save': () => { toast(store.set(editKey, $('key-val').value) ? 'Сохранено' : 'Не хватило места', 'ok'); editKey = null; renderSettings(); },
    'key-del': async () => { if (await ask({ title: 'Удалить запись?', text: editKey, ok: 'Удалить', danger: true })) { store.del(editKey); editKey = null; renderSettings(); } },
    'copy-guide': () => navigator.clipboard.writeText(DEV_GUIDE).then(() => toast('Скопировано', 'ok'), () => toast('Браузер не дал доступ к буферу обмена', 'err'))
  })[d.act]?.();
});
