'use strict';
/* Запуск платформы: тема, клавиатура, Service Worker, установка */

/* ── Быстрый выбор темы ── */
const themePop = $('theme-pop'), themeBtn = $('btn-theme');
function closeThemePop() { themePop.hidden = true; themeBtn.setAttribute('aria-expanded', 'false'); }
themeBtn.addEventListener('click', e => {
  e.stopPropagation();
  if (!themePop.hidden) { closeThemePop(); return; }
  themePop.innerHTML = themeButtons(); themePop.hidden = false; themeBtn.setAttribute('aria-expanded', 'true');
  const r = themeBtn.getBoundingClientRect();
  themePop.style.top = r.bottom + 6 + 'px';
  themePop.style.left = Math.max(8, Math.min(innerWidth - themePop.offsetWidth - 8, r.right - themePop.offsetWidth)) + 'px';
});
document.addEventListener('click', e => { if (!themePop.hidden && !themePop.contains(e.target)) closeThemePop(); });

/* Окно «Что нового» догружается после меню: первое нажатие может его опередить (дальше кнопку слушает changelog.js) */
$('btn-news').addEventListener('click', () => { if (!Later.done) Later.use(openNews); });

/* ── Клавиатура ── */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!themePop.hidden) closeThemePop(); else if (appOpen() && !document.querySelector('dialog[open]')) Back.step(); return; }
  // «/» — к поиску
  if (e.key === '/' && !appOpen() && !document.querySelector('dialog[open]') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) {
    e.preventDefault(); if (!PAGES[page].catalog) go('home'); $('apps-search').focus();
  }
});

/* ── Service Worker: работа без сети и обновления ── */
let swReg = null;
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      swReg = reg;
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller && !appOpen()) $('update-bar').classList.add('show'); });
      });
    }).catch(e => console.warn('Service Worker:', e.message));
  });
}
$('btn-update').addEventListener('click', () => location.reload());
async function checkForUpdate() {
  if (!swReg) { toast('Обновления проверяются только на сайте, открытом по https'); return; }
  try { await swReg.update(); if (!swReg.installing && !swReg.waiting) toast('У вас последняя версия', 'ok'); } catch { toast('Нет связи — попробуйте позже', 'err'); }
}
async function reinstall() {
  if (!navigator.onLine) { toast('Нет связи — без неё файлы не скачать', 'err'); return; }
  await dropCaches(); await swReg?.unregister(); location.reload();
}
/** Догрузить все приложения в кэш — после первого визита они открываются без сети. */
function precacheApps() {
  if (!navigator.serviceWorker || navigator.connection?.saveData || !catalog.length) return;
  const pages = allGames().filter(g => !g.lock).map(g => g.file).filter(f => !/^https?:/.test(f)).map(f => './apps/' + f);
  if (Solo.id) pages.splice(0, 99, ...pages.filter(p => p.includes(`/${Solo.id}/`)));      // отдельно открытому приложению остальные ни к чему
  (Solo.id && Solo.id !== 'trainer' ? Promise.resolve([]) : fetch('./workouts/index.json').then(r => r.json())).catch(() => [])
    .then(list => ['./workouts/index.json', ...list.filter(w => w?.file).map(w => './workouts/' + w.file)])
    .then(files => [...files, ...pages.map(p => './shared/guides/' + p.split('/')[2] + '.json')])
    .then(async files => [...files, ...'caches' in window && await caches.has('ku-voice-supertonic-3') ? ['./shared/js/ku-voice-worker.js', './shared/vendor/ort-1.31.1.webgpu.min.js'] : []])      // голос скачан — пусть читает и без сети
    .then(files => navigator.serviceWorker.ready.then(reg => reg.active?.postMessage({ type: 'PRECACHE', pages, files }))).catch(() => {});
}

/* ── Установка как приложения (Android, компьютер) ── */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('btn-install').hidden = false; if (Solo.installing && !document.querySelector('[data-install]:disabled')) renderCatalog(); });
async function installNow() {
  if (!installEvt) {
    if (!Solo.installing) return;
    const b = document.querySelector('[data-install]'); if (b) { b.disabled = true; b.textContent = 'Готовлю установку…'; }
    if (!await installReady()) { Solo.stuck = true; return renderCatalog(); }
  }
  installEvt.prompt();
  try { await installEvt.userChoice; } catch {}
  installEvt = null; $('btn-install').hidden = true;
  if (Solo.installing) renderCatalog();
}
$('btn-install').addEventListener('click', installNow);
window.addEventListener('appinstalled', () => { $('btn-install').hidden = true; Solo.installed(); });

/* ── Старт ── */
(async function start() {
  ['mcg_config', 'mcg_user'].forEach(store.del);              // адрес и сессия старого сервера
  const q = new URLSearchParams(location.search), deep = Solo.id || q.get('app') || decodeURIComponent(location.hash.slice(1));     // прямая ссылка: …/a/snake/, прежние: …/#snake и ярлык …/?app=snake
  history.replaceState({ kuBack: history.state?.kuBack || 0 }, '', Solo.id ? `${ROOT}a/${Solo.id}/` : location.pathname);
  renderUser(); Share.want(q);
  if (q.get('go') === 'admin') Later.use(() => { adminTab = 'telegram'; go('admin'); });          // кнопка «Открыть в Управлении» из Telegram
  go(q.get('go') === 'online' ? 'online' : 'home');
  const profile = KuCloud.refresh(), access = Access.load();
  await loadCatalog();
  await access;                                               // по ссылке открываем, только когда известно, что доступно
  if (Solo.installing) renderCatalog(); else if (KuShare.due || deep) launchApp(KuShare.due ? 'diary' : deep); else Online.arrive(q);
  Share.after();
  Xp.flush();
  (window.requestIdleCallback || setTimeout)(() => Later.load().catch(() => {}));      // меню на экране — можно догружать остальное
  await profile;
  Online.start();
  Saves.sync();
  setTimeout(precacheApps, 5000);
})();
