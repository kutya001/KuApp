'use strict';
/* Каталог на трёх страницах: Главная (последние и избранное), Игры (фильтры, плитки или список), Приложения. Поиск — по всему сразу */
let fullCatalog = [];        // все категории и игры каталога — для «Управления»
let catalog = [];            // то же, но только видимое этому человеку: открытое и, с пометкой lock, то, что откроет регистрация
let denied = '';             // открыли по ссылке закрытое: вместо каталога — «Нет доступа»
let appMeta = {};            // id → запись полного каталога; можно ли запускать — canPlay(id)
let filter = 'all', query = '';
const TAGS = { online: 'По сети', duo: 'Вдвоём', daily: 'Игра дня' };
const PALETTE = ['#00b8d4', '#e0a800', '#a05be0', '#2fb36a', '#5b8cff', '#f0506e', '#ff9f43'];
const RETIRED = { clicker: 'Атлет' };             // убранные игры: имя нужно только прошлой статистике
const appName = id => appMeta[id]?.name || RETIRED[id] || id;
const canPlay = id => !!appMeta[id] && Access.open(id);
const launches = () => store.json(LS.launches, {});
const favs = () => { const a = store.json(LS.favs, []); return Array.isArray(a) ? a.filter(id => typeof id === 'string') : []; };
const allGames = () => catalog.flatMap(c => c.games);
/** Два раздела: категория tools каталога — приложения, все остальные — игры. */
const isTools = c => c.id === 'tools';
const gameCats = () => catalog.filter(c => !isTools(c)), gameList = () => gameCats().flatMap(c => c.games), toolList = () => catalog.filter(isTools).flatMap(c => c.games);
const tagsOf = g => Array.isArray(g.tags) ? g.tags : [];
const catLabel = c => String(c.label || '').replace(/^[^\p{L}\p{N}]+/u, '').trim() || c.id;

/** Цвет приложения (поле color каталога) — тройка RGB в --c. */
function cardVars(g) {
  let c = String(g.color || '');
  if (!/^#[0-9a-f]{6}$/i.test(c)) c = PALETTE[[...String(g.id || '')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0) % PALETTE.length];
  return `--c:${[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)).join(',')}`;
}

async function loadCatalog() {
  let data = null;
  try { const r = await fetch('./apps/index.json'); if (r.ok) data = await r.json(); } catch {}
  useCatalog(data);
  // администратор мог изменить каталог в Конструкторе — версия из базы важнее файла
  if (KuCloud.configured) {
    try {
      const [doc] = await KuCloud.query(db => db.from('content_docs').select('content').eq('path', 'apps/index.json'));
      if (doc) useCatalog(withNewApps(doc.content, data));
    } catch {}
  }
}
function useCatalog(data) {
  if (!Array.isArray(data?.categories)) return;
  fullCatalog = data.categories.map(c => ({ ...c, games: (c.games || []).filter(g => g && g.file && g.name && !g.hidden && !RETIRED[g.id])
    .map(g => ({ ...g, id: g.id || g.file, file: modernPath(g.file) })) })).filter(c => c.games.length);
  appMeta = Object.fromEntries(fullCatalog.flatMap(c => c.games).map(g => [g.id, g]));
  Solo.named();
  buildCatalog();
}
/** Оставить в меню то, что доступно этому человеку. Вызывается при смене каталога, игрока и доступа. */
function buildCatalog() {
  catalog = !Access.ready() ? [] : fullCatalog.map(c => ({ ...c, games: c.games.flatMap(g => Access.open(g.id) ? [g] : Access.later(g.id) ? [{ ...g, lock: true }] : []) })).filter(c => c.games.length);
  $('peek').hidden = !Access.peek; $('peek-who').textContent = Access.peek ? 'Так видит меню: ' + Access.peek.name : '';
  if (Wanted.id && canPlay(Wanted.id) && !appOpen()) launchApp(Wanted.id);      // вошли — и доступ есть: открыть то, за чем пришли
  if (PAGES[page].catalog) renderCatalog();
}
function showDenied(id) { denied = ''; if (!PAGES[page].catalog) go('home'); resetCatalog(); denied = id; renderCatalog(); $('tab-apps').scrollTop = 0; }
/** Приложения, которые появились в файле после правки каталога в базе. Скрыть приложение — "hidden": true. */
function withNewApps(doc, file) {
  if (!Array.isArray(doc?.categories) || !Array.isArray(file?.categories)) return doc;
  const orient = Object.fromEntries(file.categories.flatMap(c => c.games || []).map(g => [g.id, g.orient]));
  for (const c of doc.categories) for (const g of c.games || []) g.orient ??= orient[g.id];
  const known = new Set(doc.categories.flatMap(c => (c.games || []).map(g => g.id)));
  for (const c of file.categories) for (const g of c.games || []) {
    if (known.has(g.id)) continue;
    const to = doc.categories.find(x => x.id === c.id);
    if (to) (to.games ||= []).push(g); else doc.categories.push({ ...c, games: [g] });
  }
  return doc;
}
/** Записи старого каталога «snake.html» → «snake/index.html». */
function modernPath(f) {
  if (/^https?:|\//.test(f)) return f;
  return (f === 'TrainingProgramBuilder.html' ? 'tpb' : f.replace(/\.html$/, '')) + '/index.html';
}

function filters() {
  const all = gameList(), out = [{ id: 'all', label: 'Все', n: all.length }, ...gameCats().map(c => ({ id: c.id, label: catLabel(c), n: c.games.length }))];
  for (const t in TAGS) { const n = all.filter(g => tagsOf(g).includes(t)).length; if (n) out.push({ id: t, label: TAGS[t], n }); }
  return out;
}
function setFilter(id) {
  filter = id; query = ''; Wanted.clear(); $('apps-search').value = ''; $('apps-search-clear').hidden = true;
  renderCatalog(); $('tab-apps').scrollTop = 0;
}
function renderFilters() {
  const list = filters();
  if (!list.some(c => c.id === filter)) filter = 'all';
  const bar = $('apps-chips'), x = bar.scrollLeft;
  bar.innerHTML = list.map(c => `<button class="chip" data-filter="${esc(c.id)}" aria-pressed="${c.id === filter}">${esc(c.label)}<span class="n">${c.n}</span></button>`).join('');
  bar.scrollLeft = x;
  const b = bar.querySelector('[aria-pressed=true]'), at = b.offsetLeft - bar.offsetLeft;      // выбранная категория видна целиком
  if (at < x || at + b.offsetWidth > x + bar.clientWidth - 24) bar.scrollLeft = at - 30;
}

const art = g => { const i = g.icon || '🎮'; return `<span class="art${/\p{Extended_Pictographic}/u.test(i) ? '' : ' txt'}">${esc(i)}</span>`; };
function tile(g) {
  const fav = favs().includes(g.id), tags = tagsOf(g).filter(t => TAGS[t]).map(t => TAGS[t]);
  return `<div class="tile${g.lock ? ' lock' : ''}" style="${cardVars(g)}" data-id="${esc(g.id)}" role="button" tabindex="0" aria-label="${esc(g.name)}" title="${esc(g.desc || '')}">
    ${art(g)}<div class="name">${esc(g.name)}</div><div class="desc">${esc(g.desc || '')}</div>${tags.length ? `<div class="tags">${tags.join(' · ')}</div>` : ''}
    ${tagsOf(g).includes('online') ? `<span class="net" title="Есть игра по сети">${icon('net')}</span>` : ''}
    ${g.lock ? `<div class="why">После регистрации</div><span class="lk">${icon('lock')}</span>` : `<button class="fav" data-fav="${esc(g.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}: ${esc(g.name)}">${icon('star')}</button><div class="more-w"><button class="more" data-more="${esc(g.id)}" aria-label="Ссылка и установка: ${esc(g.name)}" title="Ссылка и установка">${icon('more')}</button></div>`}</div>`;
}
const section = (title, body, n) => `<div class="sec"><h2 class="sec-h">${esc(title)}${n ? `<span class="n">${n}</span>` : ''}</h2>${body}</div>`;
const grid = list => `<div class="grid">${list.map(tile).join('')}</div>`;

const label = page => PAGES[page].label;
const empty = (title, text, btn = '') => `<div class="empty"><b>${title}</b>${text}${btn}</div>`;
/** Карточка «Последние»: значок, имя и когда открывали. */
const lastCard = (g, at) => `<button class="last" style="${cardVars(g)}" data-id="${esc(g.id)}">${art(g)}<span><b>${esc(g.name)}</b><small>${formatRelative(at)}</small></span></button>`;
const door = (to, text) => `<button class="door" data-go="${to}">${icon(PAGES[to].icon)}<b>${label(to)}</b><small>${text}</small></button>`;

function renderCatalog() {
  const el = $('apps-body'), q = normText(query).trim(), listView = page === 'tools' ? !q : store.get(LS.view) === 'list' && page === 'games';
  renderFilters();
  $('chips-bar').hidden = page !== 'games' || !!q;
  el.classList.toggle('list', listView);
  $('btn-view').innerHTML = icon(listView ? 'grid' : 'list');
  $('btn-view').title = listView ? 'Показать плитками' : 'Показать списком с описаниями';
  if (!fullCatalog.length || !Access.ready()) { el.innerHTML = '<div class="spin"></div>'; return; }
  if (Solo.installing) { $('chips-bar').hidden = true; el.innerHTML = Solo.installHtml(); return; }
  if (denied) {
    $('chips-bar').hidden = true;
    el.innerHTML = `<div class="deny"><span class="big">${icon('lock')}</span>${!appMeta[denied] ? '<h2>Такого приложения нет</h2><p>Возможно, в ссылке ошибка.</p>' : KuCloud.user ? '<h2>Нет доступа</h2><p>Это вам пока не открыто. Попросите администратора.</p>' : `<h2>Войдите, чтобы открыть</h2><p>${Access.later(denied) ? `«${esc(appName(denied))}» откроется сразу после входа или регистрации.` : 'Это доступно не всем. Если у вас есть аккаунт, войдите: ссылка откроется сама.'}</p>`}
      <div class="btns">${KuCloud.user || !appMeta[denied] ? '' : '<button class="btn primary" data-login="login">Войти</button><button class="btn" data-login="register">Создать аккаунт</button>'}<button class="btn${KuCloud.user ? ' primary' : ''}" data-go="home">${Solo.id ? 'Открыть KuApp' : 'На главную'}</button></div></div>`;
    return;
  }

  if (q) {                                        // поиск — сразу по играм и приложениям
    const hit = catalog.map(c => ({ c, games: c.games.filter(g => [g.name, g.desc, g.id, c.label, ...tagsOf(g).map(t => TAGS[t])].some(s => normText(s).includes(q))) }));
    const of = tools => hit.filter(h => isTools(h.c) === tools).flatMap(h => h.games), g = of(false), t = of(true);
    el.innerHTML = (g.length ? section(label('games'), grid(g), g.length) : '') + (t.length ? section(label('tools'), grid(t), t.length) : '')
      || empty('Ничего не нашлось', `По запросу «${esc(query.trim())}» игр и приложений нет.<br>`, '<button class="btn sm" data-clear>Очистить поиск</button>');
    return;
  }
  if (page === 'tools') { const list = toolList(); el.innerHTML = list.length ? section(label('tools'), grid(list), list.length) : empty('Приложений пока нет', 'Когда администратор откроет вам доступ, они появятся здесь.'); return; }
  if (page === 'games') {
    if (filter === 'all') { el.innerHTML = gameCats().map(c => section(catLabel(c), grid(c.games), c.games.length)).join('') || empty('Игр пока нет', 'Когда администратор откроет вам доступ, они появятся здесь.'); return; }
    const cat = gameCats().find(c => c.id === filter), list = cat ? cat.games : gameList().filter(g => tagsOf(g).includes(filter));
    el.innerHTML = section(filters().find(f => f.id === filter).label, grid(list), list.length);
    return;
  }
  /* Главная: сверху четыре последних, ниже избранное */
  const t = launches(), last = allGames().filter(g => t[g.id] && !g.lock).sort((a, b) => t[b.id] - t[a.id]).slice(0, 4);
  const favList = favs().filter(canPlay).map(id => appMeta[id]);
  const hint = !KuCloud.user && KuCloud.configured ? `<div class="hint"><p>Создайте аккаунт — появятся игры по сети, рейтинг и сохранения в облаке.</p><button class="btn sm primary" data-login="register">Создать</button></div>` : '';
  const g = gameList().length, a = toolList().length;
  const meet = Seen.has('platform') || last.length ? '' : '<div class="hint meet"><p><b>Впервые здесь?</b> Покажем за полминуты, что где находится.</p><button class="btn sm primary" data-meet="open">Показать</button><button class="icon-btn sm" data-meet="no" aria-label="Больше не предлагать">' + icon('close') + '</button></div>';
  el.innerHTML = meet + section('Последние', last.length ? `<div class="lasts">${last.map(x => lastCard(x, t[x.id])).join('')}</div>` : '<p class="muted blank">Здесь появятся четыре последние игры или приложения, которые вы открывали.</p>')
    + section('Избранное', favList.length ? `<div class="grid home">${favList.map(tile).join('')}</div>` : '<p class="muted blank">Нажмите звёздочку на игре или приложении — ярлык появится здесь.</p>')
    + `<div class="doors">${door('games', `${g} ${plural(g, 'игра', 'игры', 'игр')}`)}${door('tools', `${a} ${plural(a, 'приложение', 'приложения', 'приложений')}`)}${door('guides', 'Как играть и как всё устроено')}</div>` + hint;
}

/** Сброс поиска и фильтра при переходе между страницами. */
function resetCatalog() { filter = 'all'; query = ''; denied = ''; $('apps-search').value = ''; $('apps-search-clear').hidden = true; }
/** «Назад» в каталоге: сначала снять поиск, потом фильтр. */
function catalogBack() {
  if (denied) { Wanted.clear(); renderCatalog(); return true; }
  if (Access.peek && page === 'games' && !query && filter === 'all') { Access.look(null); return true; }
  if (!PAGES[page].catalog || (!query && filter === 'all')) return false;
  if (query) { $('apps-search').value = ''; $('apps-search').blur(); setQuery(''); } else setFilter('all');
  return true;
}

function toggleFav(id) {
  const a = favs(), i = a.indexOf(id);
  if (i >= 0) a.splice(i, 1); else a.unshift(id);
  store.set(LS.favs, JSON.stringify(a.slice(0, 100)));
  renderCatalog();
}
/** Случайная игра: на странице «Игры» и в поиске — из показанных, иначе из всех; не та, что была последней. */
function launchRandom() {
  const last = Object.entries(launches()).sort((a, b) => b[1] - a[1])[0]?.[0];
  const games = gameList().filter(g => !g.lock).map(g => g.id), seen = [...document.querySelectorAll('#apps-body .tile')].map(el => el.dataset.id).filter(id => games.includes(id));
  const pool = page === 'games' || query ? seen : games;
  const pick = pool.filter(id => pool.length < 2 || id !== last);
  if (!pick.length) { toast('Здесь нет игр для выбора'); return; }
  launchApp(pick[Math.floor(Math.random() * pick.length)]);
}
function setQuery(v) { query = v; Wanted.clear(); $('apps-search-clear').hidden = !v; renderCatalog(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-filter]'); if (b) { if (page !== 'games') go('games'); setFilter(b.dataset.filter === filter ? 'all' : b.dataset.filter); } });
$('apps-body').addEventListener('click', e => {
  const fav = e.target.closest('[data-fav]');
  if (fav) { toggleFav(fav.dataset.fav); return; }
  if (e.target.closest('[data-more]')) return;                // окно приложения — shortcuts.js
  const meet = e.target.closest('[data-meet]')?.dataset.meet;
  if (meet) { Seen.add('platform'); renderCatalog(); if (meet === 'open') Later.use(() => Guides.open('platform')); return; }
  if (e.target.closest('[data-clear]')) { catalogBack(); return; }
  const lg = e.target.closest('[data-login]');
  if (lg) { openLogin(lg.dataset.login); return; }
  const t = e.target.closest('[data-id]');
  if (t) launchApp(t.dataset.id);
});
$('apps-body').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tile')) { e.preventDefault(); launchApp(e.target.dataset.id); }
});
$('btn-view').addEventListener('click', () => { store.set(LS.view, store.get(LS.view) === 'list' ? 'grid' : 'list'); renderCatalog(); });
$('peek-end').addEventListener('click', () => Access.look(null));
$('btn-random').addEventListener('click', launchRandom);
$('apps-search').addEventListener('input', e => setQuery(e.target.value));
$('apps-search').addEventListener('keydown', e => {
  if (e.key === 'Escape' && query) { e.stopPropagation(); e.target.value = ''; setQuery(''); }
  if (e.key === 'Enter') {                       // Enter запускает единственный найденный результат
    const t = document.querySelectorAll('#apps-body .tile');
    if (query.trim() && t.length === 1) launchApp(t[0].dataset.id); else e.target.blur();
  }
});
$('apps-search-clear').addEventListener('click', () => { $('apps-search').value = ''; $('apps-search').focus(); setQuery(''); });
