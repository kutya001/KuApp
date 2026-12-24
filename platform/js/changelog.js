'use strict';
/* Версии платформы и окно «Что нового» (кнопка «?» в шапке).
 * Перед каждой выкладкой с заметными для игроков изменениями — новая запись СВЕРХУ. Номер первой записи и есть версия платформы.
 *   v     — номер: 5.0 — большое обновление платформы, 4.4 — новые возможности, 4.3.1 — только исправления
 *   date  — день выкладки, ГГГГ-ММ-ДД;  title — главное в двух-трёх словах
 *   items — [вид, текст, приложение]: вид new | better | fix; приложение — id из apps/index.json, если есть что открыть.
 * Писать для игроков: что изменилось для них, а не как это сделано. Старые записи не менять. */
const CHANGELOG = [
  { v: '4.5', date: '2026-12-24', title: 'Восемь обновлённых игр', items: [
    ['better', 'Баскетбол: арена с трибунами и настоящий игрок вместо палочки, при серии попаданий мяч горит', 'basketball'],
    ['better', 'Дино: новый динозавр, живой бег, горы, закат, ночной город и вулкан, все скины перерисованы', 'dino'],
    ['better', 'Сортировка цветов: жидкость льётся струёй и покачивается, не нужно ждать конца переливания', 'watersort'],
    ['better', 'Змейка-головоломка: живая змея, ночное небо с луной и холмами, отмена проигрывает ход назад', 'snakepuzzle'],
    ['better', 'Найди пару: объёмные карты разлетаются из колоды, найденные пары рассыпают искры', 'memory'],
    ['better', 'Крестики-нолики: объёмные ✕ и ○ рисуются штрихом, победный ряд вспыхивает', 'tictac'],
    ['better', 'Pac-Man: ровное движение без дрожи, объёмные герои, искры и всплывающие очки', 'pacman'],
    ['better', 'Флаппи: холмы, горы и город на заднем плане, объёмные трубы, «Новый рекорд!» прямо в полёте', 'flappy'],
    ['fix', 'Сортировка цветов: касание больше не обрывает чужое переливание', 'watersort'],
    ['fix', 'Баскетбол: надпись «Чистый» не обрезается краем поля', 'basketball']
  ] },
  { v: '4.4', date: '2026-12-24', title: 'Плавные игры и полный экран', items: [
    ['new', 'На телефоне игры открываются на весь экран, без адресной строки. Выключить: Профиль → «Игры на весь экран»'],
    ['better', 'Тетрис: фигуры плавно двигаются и поворачиваются, ряды падают после очистки, новые блоки и поле', 'tetris'],
    ['better', 'Змейка: гладкое живое тело, следит глазами за едой, новые яблоки, бонусы и стены', 'snake'],
    ['better', 'Block Blast: фигура мягко идёт за пальцем и встаёт на место, линии взрываются волной', 'blockblast'],
    ['better', 'Тетрис стал заметно легче для телефона', 'tetris']
  ] },
  { v: '4.3', date: '2026-12-24', title: 'Версии и новости', items: [
    ['new', 'Кнопка «?» вверху: версия KuApp и история изменений'],
    ['new', 'Точка на кнопке «?» подскажет, что вышла новая версия']
  ] },
  { v: '4.2', date: '2026-12-24', title: 'Ферма в полном 3D', items: [
    ['new', 'Прогулка: ходите фермером по хозяйству, со стороны или от первого лица', 'farm'],
    ['new', 'За рекой — мост и деревня, вокруг — горы и лес', 'farm'],
    ['better', 'Новая графика: солнце и тени по времени суток, вода, трава, облака, огни ночью', 'farm'],
    ['better', 'Подробнее фермер, животные, дома, деревья и грядки', 'farm']
  ] },
  { v: '4.1', date: '2026-12-24', title: 'Аккаунты и онлайн', items: [
    ['new', 'Регистрация с логином и паролем, почта не нужна'],
    ['new', 'Раздел «Онлайн»: кто на сайте, приглашения, быстрая игра и открытые комнаты'],
    ['better', 'В играх по сети ходы приходят почти сразу']
  ] },
  { v: '4.0', date: '2026-12-24', title: 'Новая платформа', items: [
    ['new', 'Четыре темы: неон, светлая, тёмная и тёплая — для меню и всех приложений'],
    ['new', 'Новое главное меню для телефона и компьютера'],
    ['new', 'Сохранения в облаке: прогресс переходит на другое устройство'],
    ['better', 'Объявления и миры хранятся в новой, более быстрой базе']
  ] },
  { v: '3.4', date: '2026-12-23', title: 'Ферма и головоломки', items: [
    ['new', 'Ферма: хозяйство с рынком, заказами и мастерскими', 'farm'],
    ['new', 'Block Blast', 'blockblast'],
    ['new', 'Математический кроссворд', 'mathcross'],
    ['new', 'Русский бильярд: игра против компьютера и тренировка', 'billiard'],
    ['fix', 'Змейка-головоломка: заменены девять слишком простых уровней', 'snakepuzzle'],
    ['fix', 'Словарь: исправлены правка и удаление слов', 'dictionary']
  ] },
  { v: '3.3', date: '2026-12-14', title: 'КуКрафт', items: [
    ['new', 'КуКрафт: мир из блоков', 'kucraft'],
    ['new', 'Змейка-головоломка', 'snakepuzzle']
  ] },
  { v: '3.2', date: '2026-11-12', title: 'Игры без интернета', items: [
    ['new', 'Приложения открываются без сети'],
    ['new', 'В каталоге: «Продолжить», избранное, фильтры и случайная игра'],
    ['better', 'Кнопка «Назад» на телефоне закрывает игру, а не всю платформу'],
    ['better', 'Русский бильярд: удобное прицеливание пальцем', 'billiard'],
    ['fix', 'Окна и кнопки игр помещаются на маленьких экранах']
  ] },
  { v: '3.1', date: '2026-10-23', title: 'Большая переделка игр', items: [
    ['better', '16 игр переделаны: полные правила, режимы и статистика'],
    ['new', 'Судоку', 'sudoku'],
    ['new', 'Bounce Classic', 'bounce'],
    ['better', 'Сапёр сделан заново', 'minesweeper'],
    ['better', 'Русский бильярд: реалистичная физика, 3D-вид и московская пирамида', 'billiard']
  ] },
  { v: '3.0', date: '2026-10-17', title: 'Игры по сети', items: [
    ['new', 'Пошаговые игры вдвоём по сети'],
    ['new', 'Wall Rush: стройте стены и обгоняйте соперника', 'wallrush'],
    ['better', 'Новое оформление платформы']
  ] },
  { v: '2.0', date: '2026-07-22', title: 'Удобнее на телефоне', items: [
    ['better', 'Тетрис управляется жестами и помещается на один экран', 'tetris'],
    ['new', 'Недавние игры в каталоге'],
    ['better', 'Настройки и значки обновлены']
  ] }
];
const APP_VERSION = CHANGELOG[0].v;
const CHANGE_KINDS = { new: 'Новое', better: 'Улучшено', fix: 'Исправлено' };

const newsDate = d => new Date(d + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
/** 4.10 новее 4.9: части сравниваются как числа. */
function versionNewer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

function newsVersion(r, open, fresh) {
  const kinds = Object.keys(CHANGE_KINDS).map(k => [k, r.items.filter(i => i[0] === k)]).filter(([, l]) => l.length), linked = new Set();
  const link = app => { if (!app || !appMeta[app] || linked.has(app)) return ''; linked.add(app); return ` <button type="button" data-news-app="${esc(app)}">Открыть</button>`; };      // одна ссылка на игру
  return `<details class="ver"${open ? ' open' : ''}><summary><b class="num">${esc(r.v)}</b><span><span>${esc(r.title)}${fresh ? ' <i class="ver-new">новая</i>' : ''}</span><time datetime="${r.date}">${newsDate(r.date)}</time></span></summary>
    ${kinds.map(([k, list]) => `<h4 class="${k}">${CHANGE_KINDS[k]}</h4><ul>${list.map(([, text, app]) => `<li>${esc(text)}${link(app)}</li>`).join('')}</ul>`).join('')}</details>`;
}

/** Окно «Что нового»: раскрыты версии, которых игрок ещё не видел, или последняя. */
function openNews() {
  const seen = store.get(LS.news) || APP_VERSION, d = document.createElement('dialog');
  d.className = 'dlg wide news'; d.setAttribute('aria-labelledby', 'news-title');
  d.innerHTML = `<header><div><h2 id="news-title">Что нового</h2><p class="muted small">У вас версия ${esc(APP_VERSION)}</p></div><button type="button" class="icon-btn" data-news-close aria-label="Закрыть">${icon('close')}</button></header>
    <div class="news-list" tabindex="-1">${CHANGELOG.map((r, i) => { const fresh = versionNewer(r.v, seen); return newsVersion(r, !i || fresh, fresh); }).join('')}</div>`;
  d.addEventListener('click', e => {
    const app = e.target.closest('[data-news-app]')?.dataset.newsApp;
    if (app || e.target === d || e.target.closest('[data-news-close]')) d.close();
    if (app) launchApp(app);
  });
  d.addEventListener('close', () => { d.remove(); });
  document.body.append(d); d.showModal(); d.querySelector('.news-list').focus();
  store.set(LS.news, APP_VERSION); newsDot();
}
/** Точка на «?»: вышла версия, которую игрок ещё не открывал. */
function newsDot() {
  const seen = store.get(LS.news), fresh = !!seen && versionNewer(APP_VERSION, seen), b = $('btn-news');
  b.classList.toggle('dot', fresh); b.setAttribute('aria-label', fresh ? 'Что нового: вышла версия ' + APP_VERSION : 'Что нового');
}
(function () {
  // первый визит — новостей нет; кто играл до появления этой кнопки, увидит точку
  if (!store.get(LS.news)) store.set(LS.news, store.get(LS.launches) ? '4.1' : APP_VERSION);
  $('btn-news').addEventListener('click', openNews); newsDot();
})();
