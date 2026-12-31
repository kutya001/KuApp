'use strict';
/* Прямая ссылка, «Поделиться» и отдельная установка каждого приложения.
 * Адрес …/a/<id>/ отдаёт ту же index.html (перенаправление в vercel.json), но сразу открывает приложение и показывает своё
 * описание links/a/<id>.json: своё имя, значок и область адресов — поэтому игры ставятся на телефон и компьютер порознь.
 * Сам KuApp устанавливается по адресу …/app/: области адресов не должны вкладываться. Пока он занимал весь сайт, браузер считал
 * каждое приложение уже установленным и установку не предлагал.
 * На копии сайта без таких перенаправлений (GitHub Pages) остаются прежние ссылки …/?app=<id> и страница link.html. */
const ROOT = new URL('./', document.baseURI).pathname, DIRECT = !/\.github\.io$/.test(location.hostname);
const isStandalone = () => matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches && !document.fullscreenElement || navigator.standalone === true;
const appLink = id => location.origin + ROOT + (DIRECT ? `a/${encodeURIComponent(id)}/` : '?app=' + encodeURIComponent(id));

/** Приложение, за которым пришли по ссылке, но без входа оно закрыто: откроется, как только появится доступ. */
const Wanted = { id: '', set(id) { this.id = id; }, clear() { this.id = ''; denied = ''; } };

/** Режим одного приложения: адрес /a/<id>/, общего меню нет. */
const Solo = {
  id: window.KuSolo || '', stuck: false, installing: !!window.KuSolo && new URLSearchParams(location.search).has('install'), done: false,
  /** Перейти в обычный KuApp, не перезагружая страницу. */
  leave() {
    if (!this.id) return;
    this.id = ''; this.installing = false;
    document.documentElement.classList.remove('solo'); document.title = 'KuApp';
    document.querySelector('link[rel=manifest]').href = 'manifest.json';
    history.replaceState({ kuBack: history.state?.kuBack || 0 }, '', ROOT);
  },
  /** «←» на первом экране: в обычной вкладке — в каталог, в отдельно установленном приложении сначала спросить. */
  async out() {
    if (!this.id) return;
    if (isStandalone() && !await ask({ title: 'Открыть весь KuApp?', text: 'Это приложение установлено отдельно. Можно перейти к остальным играм и приложениям.', ok: 'Открыть KuApp', cancel: 'Остаться' })) return;
    this.leave(); closeApp(); go('home');
  },
  named() { const g = appMeta[this.id]; if (g) { document.title = g.name; document.querySelector('meta[name=apple-mobile-web-app-title]').content = g.name; } },
  /** Нажали «Установить», а браузер не ответил: что сделать руками. */
  stuckHtml: () => `<div class="inst-help" role="status"><b>Браузер не показал окно установки</b>${steps(thisDevice(), true)}<p class="muted small">Такого пункта нет? Если KuApp установлен давно, откройте его один раз и вернитесь сюда.${thisDevice() === 'android' ? ' Не помогло — удалите значок KuApp и установите KuApp заново: данные аккаунта останутся на сервере.' : ''}</p></div>`,
  installed() { if (this.installing) { this.done = true; renderCatalog(); } },
  installHtml() {
    const g = appMeta[this.id];
    if (!g) return '<div class="empty"><b>Такого приложения нет</b>Возможно, в ссылке ошибка.<br><button class="btn sm" data-go="home">Открыть KuApp</button></div>';
    return `<div class="inst panel" style="${cardVars(g)}">${art(g)}<h2>${esc(g.name)}</h2>${this.done ? '<p class="muted">Готово: значок появится через несколько секунд.</p>'
      : `<p class="muted">Свой значок и своё окно, без меню KuApp.</p>${thisDevice() === 'ios' ? steps('ios', true) : `<button class="btn primary" data-install>Установить</button>${this.stuck ? this.stuckHtml() : ''}`}`}
      <button class="btn" data-id="${esc(g.id)}">Открыть сейчас</button></div>`;
  }
};

const thisDevice = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'pc';
/* Устройство → название и шаги. Первый шаг на самой странице установки уже сделан. */
const STEPS = {
  pc: ['Компьютер', ['Откройте прямую ссылку в Chrome или Edge.', 'Нажмите значок установки в адресной строке или «Установить» в меню браузера.', 'Значок появится на рабочем столе, приложение откроется своим окном.']],
  android: ['Android', ['Откройте прямую ссылку в Chrome.', 'Откройте меню ⋮ и выберите «Установить приложение» или «Добавить на главный экран».', 'Подтвердите. Значок появится среди приложений телефона.']],
  ios: ['iPhone', ['Откройте прямую ссылку в Safari.', 'Нажмите «Поделиться», затем «На экран Домой».', 'Нажмите «Добавить». На iPhone сайт не может сделать это сам.']]
};
const steps = (dev, here) => `<ol class="steps">${STEPS[dev][1].slice(here ? 1 : 0).map(s => `<li><span>${s}</span></li>`).join('')}</ol>`;

/** Дождаться, пока браузер разрешит установку: он сообщает об этом только после первого нажатия на странице. */
const installReady = (ms = 4000) => new Promise(ok => { const t0 = Date.now(), look = () => installEvt || Date.now() - t0 > ms ? ok(!!installEvt) : setTimeout(look, 100); look(); });

/** Страница установки. Из установленного KuApp новый значок не поставить — на Android просим открыть обычный Chrome. */
function openInstall(id) {
  const url = new URL(DIRECT ? appLink(id) + '?install' : 'link.html?app=' + encodeURIComponent(id), document.baseURI);
  if (isStandalone() && thisDevice() === 'android') location.href = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
  else if (isStandalone() && thisDevice() === 'ios') location.href = 'x-safari-' + url.href;      // из значка на iPhone страницу открывает Safari
  else window.open(url.href, '_blank', 'noopener');
}
async function copyLink(id) {
  try { await navigator.clipboard.writeText(appLink(id)); toast('Ссылка скопирована', 'ok'); }
  catch { toast('Не получилось скопировать: выделите ссылку и скопируйте вручную', 'err'); }
}
async function shareLink(id) {
  if (!navigator.share) return copyLink(id);
  try { await navigator.share({ title: appName(id), url: appLink(id) }); } catch (e) { if (e.name !== 'AbortError') copyLink(id); }
}

/** Окно приложения: ссылка, «Поделиться», установка, избранное. */
function appSheet(id) {
  const g = appMeta[id];
  if (!g || !canPlay(id) || document.querySelector('dialog[open]')) return;
  const d = document.createElement('dialog'), cat = fullCatalog.find(c => c.games.some(x => x.id === id)), mine = thisDevice();
  d.className = 'dlg app'; d.setAttribute('aria-label', g.name);
  const head = `<button type="button" class="icon-btn dlg-x" data-k="close" aria-label="Закрыть">${icon('close')}</button><div class="app-h" style="${cardVars(g)}">${art(g)}<div><h2>${esc(g.name)}</h2><span class="muted small">${isTools(cat) ? 'Приложение' : esc(catLabel(cat))}</span></div></div>`;
  const main = () => { d.innerHTML = `${head}<span class="link-box">${esc(appLink(id))}</span><div class="rows">${rowB('play', 'Открыть', '', 'data-k="open"')}${rowB('help', isTools(cat) ? 'Как пользоваться' : 'Как играть', 'Короткое обучение и советы', 'data-k="howto"')}${rowB('link', 'Скопировать ссылку', 'Сразу открывает это приложение', 'data-k="copy"', '', '')}${rowB('share', 'Поделиться', 'Отправить ссылку другу', 'data-k="share"', '', '')}${rowB('install', 'Установить отдельно', 'Свой значок и своё окно, без меню KuApp', 'data-k="inst"')}${rowB('star', favs().includes(id) ? 'Убрать из избранного' : 'В избранное', '', 'data-k="fav"', '', '')}</div>`; };
  const inst = dev => {
    const here = dev === mine;       // на другом устройстве помогает только ссылка
    d.innerHTML = `${head}<h3>Установить отдельно</h3><div class="seg">${Object.entries(STEPS).map(([k, s]) => `<button data-dev="${k}" class="${k === dev ? 'on' : ''}">${s[0]}</button>`).join('')}</div>${steps(dev)}
      <button class="btn primary wide" data-k="${here ? 'install' : 'copy'}">${here ? 'Открыть страницу установки' : 'Скопировать ссылку'}</button>${here && mine === 'ios' ? '<p class="muted small">Не открылся Safari? Скопируйте ссылку и вставьте её в Safari.</p><button class="btn wide" data-k="copy">Скопировать ссылку</button>' : ''}<button class="btn ghost wide" data-k="main">Назад</button>`;
  };
  const show = fn => (...a) => { fn(...a); d.scrollTop = 0; };
  const act = { close: () => d.close(), open: () => { d.close(); launchApp(id); }, howto: () => { d.close(); Later.use(() => Guides.open(id)); }, copy: () => copyLink(id), share: () => shareLink(id), inst: () => show(inst)(mine), main: show(main), install: () => { d.close(); openInstall(id); }, fav: () => { toggleFav(id); main(); } };
  d.addEventListener('click', e => {
    if (e.target === d) { d.close(); return; }
    const b = e.target.closest('[data-k],[data-dev]');
    if (b) b.dataset.dev ? show(inst)(b.dataset.dev) : act[b.dataset.k]();
  });
  d.addEventListener('close', () => d.remove());
  main(); document.body.append(d); d.showModal();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-more]');
  if (b) appSheet(b.dataset.more); else if (e.target.closest('[data-install]')) installNow();
});
/* Правая кнопка или долгое нажатие на плитке. iPhone о долгом нажатии сайту не сообщает — считаем сами. */
$('apps-body').addEventListener('contextmenu', e => { const t = e.target.closest('.tile[data-id],.last[data-id]'); if (t) { e.preventDefault(); appSheet(t.dataset.id); } });
{
  let timer = 0, x = 0, y = 0, held = false;
  const stop = () => clearTimeout(timer);
  $('apps-body').addEventListener('pointerdown', e => {
    stop();
    const t = e.target.closest('.tile[data-id],.last[data-id]');
    if (e.pointerType === 'mouse' || !t || e.target.closest('[data-fav],[data-more]')) return;
    x = e.clientX; y = e.clientY;
    timer = setTimeout(() => { held = true; appSheet(t.dataset.id); }, 500);
  });
  addEventListener('pointerdown', () => { held = false; }, true);
  addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) stop(); });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { stop(); setTimeout(() => { held = false; }, 60); });
  addEventListener('click', e => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);      // отпустили палец — это не запуск и не закрытие окна
}
