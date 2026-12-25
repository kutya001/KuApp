'use strict';
/* Запуск и закрытие приложений. Каждый запуск — новый iframe (а не смена src): так он не добавляет записей
 * в историю браузера, и «Назад» на телефоне закрывает игру, а не всю платформу. */
const SANDBOX = 'allow-scripts allow-same-origin allow-modals allow-downloads allow-pointer-lock';
const CLOSE_WAIT_MS = 20000;
const closing = new Map();                  // id → Promise: прошлый запуск ещё сохраняет данные
let session = null;                         // { appId, startTime }
let splashAt = 0, skipPop = false;

const appOpen = () => $('app-view').classList.contains('open');

/* Полный экран на телефоне и планшете: игра занимает всё, без адресной строки и строки состояния.
 * Браузер разрешает его только в ответ на касание, поэтому просим при запуске, а если не вышло или телефон повернули, —
 * при следующем касании в игре. Вышел сам (жест «Назад») — в портрете не настаиваем, в альбоме места мало, вернёмся.
 * На iPhone такой возможности у сайтов нет: там помогает установка на экран «Домой». */
const NO_FULL = new Set(['trainer', 'dictionary', 'tpb', 'marketplace', 'finance']);      // приложения с текстом и формами
const FullScreen = {
  can: !!(document.documentElement.requestFullscreen && document.fullscreenEnabled),
  touch: matchMedia('(pointer:coarse)'), wide: matchMedia('(orientation:landscape)'), left: false,
  get enabled() { return this.can && this.touch.matches && store.get(LS.full) !== '0'; },
  get wanted() { return this.enabled && appOpen() && !!session && !NO_FULL.has(session.appId) && (!this.left || this.wide.matches); },
  enter() { if (this.wanted && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); },
  exit() { this.left = false; Turn.stop(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); },
  watch(fr) { try { fr.contentDocument.addEventListener('pointerup', () => this.enter(), true); } catch {} }
};
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && appOpen()) FullScreen.left = true; });
FullScreen.wide.addEventListener('change', () => { FullScreen.left = false; });

/* Как лучше держать телефон: поле orient в apps/index.json (landscape | portrait). Если телефон повёрнут иначе, внизу
 * игры появляется подсказка. «Повернуть» закрепляет положение (Android, только в полном экране) и запоминается для игры. */
const Turn = {
  timer: 0,
  get need() { const o = session && appMeta[session.appId]?.orient; return o && FullScreen.touch.matches && (o === 'landscape') !== FullScreen.wide.matches ? o : ''; },
  get can() { return FullScreen.enabled && !!screen.orientation?.lock; },
  saved: () => store.json(LS.turn, {}),
  remember(v) { const m = this.saved(); m[session.appId] = v; store.set(LS.turn, JSON.stringify(m)); },
  async lock(o) {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock(o); return true;
    } catch { return false; }
  },
  start() {
    this.stop();
    const o = this.need, mine = session; if (!o) return;
    const was = this.saved()[mine.appId];
    if (was === 'no') return;
    if (was === 'lock' && this.can) { this.lock(o).then(ok => { if (session === mine) ok ? this.show('Экран повёрнут для этой игры', 'Вернуть', () => { this.remember('no'); this.stop(); }) : this.hint(o); }); return; }
    this.timer = setTimeout(() => { if (session === mine && this.need) this.hint(o); }, 900);
  },
  hint(o) {
    const text = o === 'landscape' ? 'Удобнее играть горизонтально' : 'Удобнее играть вертикально';
    if (!this.can) { this.show(text + ' — поверните телефон'); return; }
    this.show(text, 'Повернуть', async () => { const id = session?.appId; if (await this.lock(o)) { if (session?.appId === id) this.remember('lock'); this.hide(); } else this.show('Поверните телефон'); });
  },
  show(text, label, act) {
    clearTimeout(this.timer);
    const b = $('turn-tip'); b.hidden = false;
    b.innerHTML = `${icon('turn')}<span>${esc(text)}</span>${label ? `<button type="button" class="btn sm primary">${esc(label)}</button>` : ''}<button type="button" class="icon-btn sm" aria-label="Больше не показывать для этой игры">${icon('close')}</button>`;
    if (label) b.querySelector('.primary').addEventListener('click', act);
    b.lastElementChild.addEventListener('click', () => { if (label !== 'Вернуть') this.remember('no'); this.hide(); });
    this.timer = setTimeout(() => this.hide(), 7000);
  },
  hide() { clearTimeout(this.timer); $('turn-tip').hidden = true; },
  stop() { this.hide(); try { screen.orientation?.unlock?.(); } catch {} }
};
FullScreen.wide.addEventListener('change', () => { if (!Turn.need) Turn.hide(); });

function mountFrame(src) {
  const fr = document.createElement('iframe');
  fr.id = 'app-iframe';
  fr.title = session ? appName(session.appId) : 'Приложение';
  if (src) {
    fr.setAttribute('sandbox', SANDBOX);
    fr.allowFullscreen = true;
    fr.addEventListener('load', () => {
      hideSplash(); SaveMark.hello(); FullScreen.watch(fr); Saves.watch(fr);
      try { fr.focus({ preventScroll: true }); fr.contentWindow.focus(); } catch {}      // клавиатура работает сразу
    }, { once: true });
    fr.src = src;
  }
  $('app-iframe').replaceWith(fr);
}

/** Приложение может объявить window.kuBeforeClose() → Promise: прячем его сразу, выгружаем после записи данных. */
function retireFrame(appId) {
  const old = $('app-iframe');
  let job = null;
  try { const f = old.contentWindow.kuBeforeClose; if (typeof f === 'function') job = f(); } catch {}
  if (!job || typeof job.then !== 'function') { mountFrame(''); return Promise.resolve(); }
  old.removeAttribute('id'); old.className = 'retired'; old.inert = true;        // переносить iframe нельзя — перезагрузится
  const fr = document.createElement('iframe'); fr.id = 'app-iframe'; old.after(fr);
  const done = Promise.race([Promise.resolve(job).catch(() => {}), new Promise(r => setTimeout(r, CLOSE_WAIT_MS))])
    .then(() => { old.remove(); if (closing.get(appId) === done) closing.delete(appId); });
  closing.set(appId, done);
  return done;
}
window.addEventListener('beforeunload', e => { if (closing.size) { e.preventDefault(); e.returnValue = ''; } });

function showSplash(g) {
  const s = $('app-splash'), ico = $('splash-ico');
  s.setAttribute('style', cardVars(g));
  ico.textContent = g.icon || '🎮';
  $('splash-name').textContent = g.name || '';
  clearTimeout(s._t);
  s.classList.remove('hide'); s.hidden = false; splashAt = Date.now();
  s._t = setTimeout(hideSplash, 8000);
}
function hideSplash(now) {
  const s = $('app-splash');
  clearTimeout(s._t);
  if (now === true || s.hidden) { s.hidden = true; return; }
  s._t = setTimeout(() => { s.classList.add('hide'); s._t = setTimeout(() => { s.hidden = true; }, 280); }, Math.max(0, 380 - (Date.now() - splashAt)));   // не мигать на быстрых загрузках
}

/** intent — что игра должна сделать сразу после запуска (см. KuNet.entry). */
function launchApp(appId, intent) {
  const g = appMeta[appId];
  if (!g) return;
  if (appOpen()) closeApp('switch');
  window.KuIntent = intent || null;
  const mine = session = { appId, startTime: Date.now() };
  const d = store.json(LS.launches, {}); d[appId] = Date.now(); store.set(LS.launches, JSON.stringify(d));
  $('update-bar').classList.remove('show');
  showSplash(g); SaveMark.start(appId);
  $('app-view').classList.add('open');
  FullScreen.left = false; FullScreen.enter(); Turn.start();
  const src = /^https?:\/\//.test(g.file) ? g.file : './apps/' + g.file, wait = [closing.get(appId), Saves.fresh()].filter(Boolean);
  if (wait.length) Promise.all(wait).then(() => { if (session === mine) { showSplash(g); mountFrame(src); } });      // дождаться записи прошлого запуска и прогресса из облака
  else mountFrame(src);
  try { history[history.state?.kuApp ? 'replaceState' : 'pushState']({ kuApp: appId }, '', '#' + encodeURIComponent(appId)); } catch {}
  Online.ping();
}

/** fromHistory — вызвано переходом «Назад»: запись истории уже снята. 'switch' — сразу откроется другое приложение. */
function closeApp(fromHistory) {
  if (!appOpen()) return;
  const { appId, startTime } = session;
  const sec = Math.round((Date.now() - startTime) / 1000);
  if (sec > 5) window.PlatformAPI.system.logSession(appId, sec);
  const mark = SaveMark.run; session = null; SaveMark.stop();
  $('app-view').classList.remove('open');
  hideSplash(true); if (fromHistory !== 'switch') FullScreen.exit();
  retireFrame(appId).then(() => Saves.push()).then(() => SaveMark.leave(mark));
  if (!fromHistory && history.state?.kuApp) { skipPop = true; history.back(); }
  if (page === 'apps') renderCatalog();
  if (page === 'online') Online.load();
  Online.ping();
}
$('btn-float-back').insertAdjacentHTML('beforeend', '<i id="save-dot"></i>');
$('btn-float-back').addEventListener('click', () => closeApp());
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop = false; return; }
  if (appOpen()) closeApp(true);
});
