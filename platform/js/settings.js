'use strict';
/* «Настройки»: вид, экран, ярлыки, уведомления, память, обновление; администратору — памятка разработчика.
 * На телефоне сначала список разделов, на компьютере список слева, раздел справа. */
let settTab = 'view', settOpen = false;

function themeButtons() {
  return KuTheme.list.map(t => `<button class="theme-opt" data-theme-id="${t.id}" aria-pressed="${KuTheme.get() === t.id}"><span class="swatch ${t.id}"></span><span>${t.name}</span>${icon('check')}</button>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-theme-id]');
  if (b) { KuTheme.set(b.dataset.themeId); document.querySelectorAll('[data-theme-id]').forEach(x => x.setAttribute('aria-pressed', x.dataset.themeId === KuTheme.get())); }
});

/* id → значок, название, пояснение, раздел. Разработчику — только администратору, Telegram — когда подключён его модуль. */
const SETT = {
  view: ['theme', 'Внешний вид', 'Тема и графика игр', settView],
  screen: ['screen', 'Экран', 'Игры на весь экран', settScreen],
  voice: ['sound', 'Голос', 'Кто читает вслух', settVoice],
  links: ['install', 'Ярлыки', 'Игра отдельным значком', settLinks],
  tg: ['send', 'Уведомления Telegram', 'Что присылать', settTelegram],
  memory: ['db', 'Память', 'Сохранения и облако', settMemory],
  update: ['redo', 'Обновление', 'Версия и проверка', c => Later.use(() => settUpdate(c))],
  guide: ['code', 'Разработчику', 'Памятка', c => Later.use(() => settGuide(c))]
};
const settShown = id => id === 'guide' ? isAdmin() : id === 'tg' ? !!KuCloud.user && !!window.KuTelegram?.notifyBlock : id === 'screen' ? FullScreen.touch.matches : true;
function renderSettings() {
  if (!settShown(settTab)) settTab = 'view';
  const list = Object.entries(SETT).filter(([id]) => settShown(id));
  $('tab-settings').innerHTML = `<div class="sett" data-open="${+settOpen}"><div class="sett-list"><div class="panel rows">${list.map(([id, [ic, t, sub]]) => rowB(ic, t, sub, `data-sett="${id}"${wide.matches && id === settTab ? ' aria-current="true"' : ''}`)).join('')}</div></div><div class="sett-body" id="sett-body"></div></div>`;
  SETT[settTab][3]($('sett-body'));
  renderTitle();
}
/** Открыть «Настройки» сразу на нужном разделе. */
function openSett(id) { go('settings'); settTab = id; settOpen = true; editKey = null; renderSettings(); $('tab-settings').scrollTop = 0; }
/** «Назад» на телефоне: из записи памяти — к списку записей, из раздела — к списку разделов. */
function settBack() {
  if (editKey !== null) { editKey = null; renderSettings(); return true; }
  if (!settOpen || wide.matches) return false;
  settOpen = false; renderSettings(); return true;
}

function settView(c) {
  c.innerHTML = `<div class="panel"><h3>Тема оформления</h3><div class="themes">${themeButtons()}</div><p class="muted small">Действует на меню, игры и приложения.</p></div>
    <div class="panel"><h3>Графика игр</h3><div class="seg" id="art-seg"><button data-act="art-original" class="${KuTheme.art() === 'original' ? 'on' : ''}">Оригинальная</button><button data-act="art-neon" class="${KuTheme.art() === 'neon' ? 'on' : ''}">Неон</button></div>
      <p class="muted small">Оригинальная: у каждой игры свой классический вид. Можно выбрать отдельно в настройках самой игры.</p></div>
    <div class="panel"><h3>Матовые панели</h3><div class="seg" id="glass-seg"><button data-act="glass-on" class="${Glass.on ? 'on' : ''}">Прозрачные</button><button data-act="glass-off" class="${Glass.on ? '' : 'on'}">Сплошные</button></div>
      <p class="muted small">Если меню листается рывками, выберите сплошные.</p></div>`;
}
function settScreen(c) {
  c.innerHTML = `<div class="panel"><h3>Игры на весь экран</h3>${FullScreen.can ? `<div class="seg" id="full-seg"><button data-act="full-on" class="${FullScreen.enabled ? 'on' : ''}">Включено</button><button data-act="full-off" class="${FullScreen.enabled ? '' : 'on'}">Выключено</button></div><p class="muted small">Строка состояния и адресная строка скрываются, пока игра открыта.</p>`
    : '<p class="muted">В этом браузере сайт не может занять весь экран. Установите KuApp: «Поделиться», затем «На экран Домой», и адресной строки не будет.</p>'}</div>`;
}
function settVoice(c) {
  c.innerHTML = '<div class="panel"><h3>Голос для чтения вслух</h3><div></div></div>';
  Later.use(() => { const el = c.querySelector('.panel>div'); if (el) KuVoice.panel(el); });
}
function settLinks(c) {
  c.innerHTML = `<div class="panel"><h3>Ярлыки и отдельная установка</h3><p class="muted">Выберите игру или приложение: можно скопировать прямую ссылку или поставить отдельным значком.</p></div>`
    + catalog.map(k => [k, k.games.filter(g => !g.lock)]).filter(([, l]) => l.length).map(([k, l]) => `<div class="panel"><h3>${esc(catLabel(k))}</h3><div class="sc-row">${l.map(g => `<button class="mini" style="${cardVars(g)}" data-more="${esc(g.id)}">${art(g)}<span>${esc(g.name)}</span></button>`).join('')}</div></div>`).join('');
}
function settTelegram(c) { c.innerHTML = '<div id="tg-notify"></div>'; try { KuTelegram.notifyBlock(c.firstChild); } catch (e) { console.error(e); } }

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
  c.innerHTML = `${KuCloud.user ? `<div class="panel"><h3>Сохранения в облаке</h3><p class="muted" id="sync-status">${esc(Saves.status)}</p><div class="btns"><button class="btn sm" data-act="sync">Синхронизировать сейчас</button></div></div>` : ''}
    <div class="panel"><h3>Память этого устройства</h3><div class="line"><span>Сохранения и настройки</span><span>${sizeLabel(size)}</span></div>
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
/** Сохранённые файлы. Скачанный голос большой, поэтому переустановка его не трогает. */
const dropCaches = async all => { if ('caches' in window) await Promise.all((await caches.keys()).filter(n => all || !n.startsWith('ku-voice')).map(n => caches.delete(n))); };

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
  try { indexedDB.deleteDatabase('finance_undo'); indexedDB.deleteDatabase('kuapp_base'); indexedDB.deleteDatabase('kuapp_diary'); indexedDB.deleteDatabase('kuapp_company'); indexedDB.deleteDatabase('kuapp_share'); } catch {}
  await KuCloud.logout();
  for (const k of store.keys()) store.del(k);
  await dropCaches(true); location.reload();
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
  if (d.sett) { settTab = d.sett; settOpen = true; editKey = null; renderSettings(); $('tab-settings').scrollTop = 0; }
  else if (d.key !== undefined) { editKey = d.key; renderSettings(); }
  else ({
    sync: () => Saves.sync(), 'clear-games': clearGames, reset: resetAll, update: checkForUpdate, news: () => openNews(), 'glass-on': () => { Glass.set(true); renderSettings(); }, 'glass-off': () => { Glass.set(false); renderSettings(); }, reinstall: reinstall,
    'art-original': () => { KuTheme.setArt('original'); renderSettings(); }, 'art-neon': () => { KuTheme.setArt('neon'); renderSettings(); },
    'full-on': () => { store.set(LS.full, '1'); renderSettings(); }, 'full-off': () => { store.set(LS.full, '0'); renderSettings(); },
    'key-close': () => { editKey = null; renderSettings(); },
    'key-save': () => { toast(store.set(editKey, $('key-val').value) ? 'Сохранено' : 'Не хватило места', 'ok'); editKey = null; renderSettings(); },
    'key-del': async () => { if (await ask({ title: 'Удалить запись?', text: editKey, ok: 'Удалить', danger: true })) { store.del(editKey); editKey = null; renderSettings(); } },
    'copy-guide': () => navigator.clipboard.writeText(DEV_GUIDE).then(() => toast('Скопировано', 'ok'), () => toast('Браузер не дал доступ к буферу обмена', 'err'))
  })[d.act]?.();
});
