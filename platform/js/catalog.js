'use strict';
/* Каталог: поиск, фильтры, «Продолжить», избранное и недавние, плитки или список */
let catalog = [];            // категории из apps/index.json
let appMeta = {};            // id → запись каталога
let filter = 'all', query = '';
const TAGS = { online: 'По сети', duo: 'Вдвоём', daily: 'Игра дня' };
const PALETTE = ['#00b8d4', '#e0a800', '#a05be0', '#2fb36a', '#5b8cff', '#f0506e', '#ff9f43'];
const RETIRED = { clicker: 'Атлет' };             // убранные игры: имя нужно только прошлой статистике
const appName = id => appMeta[id]?.name || RETIRED[id] || id;
const launches = () => store.json(LS.launches, {});
const favs = () => { const a = store.json(LS.favs, []); return Array.isArray(a) ? a.filter(id => typeof id === 'string') : []; };
const allGames = () => catalog.flatMap(c => c.games);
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
  catalog = data.categories.map(c => ({ ...c, games: (c.games || []).filter(g => g && g.file && g.name && !g.hidden && !RETIRED[g.id])
    .map(g => ({ ...g, id: g.id || g.file, file: modernPath(g.file) })) })).filter(c => c.games.length);
  appMeta = Object.fromEntries(allGames().map(g => [g.id, g]));
  if (page === 'apps') renderCatalog();
}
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
  const all = allGames(), f = favs(), out = [{ id: 'all', label: 'Все', n: all.length }];
  const favN = f.filter(id => appMeta[id]).length;
  if (favN) out.push({ id: 'fav', label: 'Избранное', n: favN });
  for (const t in TAGS) { const n = all.filter(g => tagsOf(g).includes(t)).length; if (n) out.push({ id: t, label: TAGS[t], n }); }
  return out.concat(catalog.map(c => ({ id: c.id, label: catLabel(c), n: c.games.length, cat: true })));
}
function setFilter(id) {
  filter = id; query = ''; $('apps-search').value = ''; $('apps-search-clear').hidden = true;
  renderCatalog(); $('tab-apps').scrollTop = 0;
}
function renderFilters() {
  const list = filters();
  if (!list.some(c => c.id === filter)) filter = 'all';
  const n = c => `<span class="n">${c.n}</span>`, on = c => `data-filter="${esc(c.id)}" aria-pressed="${!query && c.id === filter}"`;
  const bar = $('apps-chips'), x = bar.scrollLeft;
  bar.innerHTML = list.map(c => `<button class="chip${c.cat ? ' cat' : ''}" ${on(c)}>${esc(c.label)}${n(c)}</button>`).join('');
  bar.scrollLeft = x;
  $('side-cats').innerHTML = list.filter(c => c.cat).map(c => `<button class="item" ${on(c)}>${esc(c.label)}${n(c)}</button>`).join('');
}

const art = g => { const i = g.icon || '🎮'; return `<span class="art${/\p{Extended_Pictographic}/u.test(i) ? '' : ' txt'}">${esc(i)}</span>`; };
function tile(g) {
  const fav = favs().includes(g.id), tags = tagsOf(g).filter(t => TAGS[t]).map(t => TAGS[t]);
  return `<div class="tile" style="${cardVars(g)}" data-id="${esc(g.id)}" role="button" tabindex="0" aria-label="${esc(g.name)}" title="${esc(g.desc || '')}">
    ${art(g)}<div class="name">${esc(g.name)}</div><div class="desc">${esc(g.desc || '')}</div>${tags.length ? `<div class="tags">${tags.join(' · ')}</div>` : ''}
    ${tagsOf(g).includes('online') ? `<span class="net" title="Есть игра по сети">${icon('net')}</span>` : ''}
    <button class="fav" data-fav="${esc(g.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}: ${esc(g.name)}">${icon('star')}</button></div>`;
}
const section = (title, body, n) => `<div class="sec"><h2 class="sec-h">${esc(title)}${n ? `<span class="n">${n}</span>` : ''}</h2>${body}</div>`;
const grid = list => `<div class="grid">${list.map(tile).join('')}</div>`;
const row = list => `<div class="row">${list.map(g => `<button class="mini" style="${cardVars(g)}" data-id="${esc(g.id)}">${art(g)}<span>${esc(g.name)}</span></button>`).join('')}</div>`;

function renderCatalog() {
  const el = $('apps-body'), q = normText(query).trim(), listView = store.get(LS.view) === 'list';
  renderFilters();
  el.classList.toggle('list', listView);
  $('btn-view').innerHTML = icon(listView ? 'grid' : 'list');
  $('btn-view').title = listView ? 'Показать плитками' : 'Показать списком с описаниями';
  if (!catalog.length) { el.innerHTML = '<div class="spin"></div>'; return; }

  if (q) {
    const found = catalog.flatMap(c => c.games.filter(g => [g.name, g.desc, g.id, c.label, ...tagsOf(g).map(t => TAGS[t])].some(s => normText(s).includes(q))));
    el.innerHTML = found.length ? section('Найдено', grid(found), found.length)
      : `<div class="empty"><b>Ничего не нашлось</b>По запросу «${esc(query.trim())}» игр и приложений нет.<br><button class="btn sm" data-filter="all">Показать все</button></div>`;
    return;
  }
  if (filter !== 'all') {
    const cat = catalog.find(c => c.id === filter);
    const list = cat ? cat.games : filter === 'fav' ? favs().map(id => appMeta[id]).filter(Boolean) : allGames().filter(g => tagsOf(g).includes(filter));
    el.innerHTML = section(filters().find(f => f.id === filter).label, grid(list), list.length);
    return;
  }
  const t = launches(), recent = allGames().filter(g => t[g.id]).sort((a, b) => t[b.id] - t[a.id]).slice(0, 11);
  const favList = favs().map(id => appMeta[id]).filter(Boolean);
  const cont = recent[0] && `<button class="cont" style="${cardVars(recent[0])}" data-id="${esc(recent[0].id)}">${art(recent[0])}<div><small>Продолжить · ${formatRelative(t[recent[0].id])}</small><b>${esc(recent[0].name)}</b></div><span class="play">${icon('play')}</span></button>`;
  const hint = !KuCloud.user && KuCloud.configured && `<div class="hint"><p>Создайте аккаунт — появятся игры по сети, рейтинг и сохранения в облаке.</p><button class="btn sm primary" data-login="register">Создать</button></div>`;
  const now = [cont, hint].filter(Boolean);
  el.innerHTML = (now.length ? `<div class="now${now.length > 1 ? ' two' : ''}">${now.join('')}</div>` : '')
    + (favList.length ? section('Избранное', row(favList)) : '')
    + (recent.length > 1 ? section('Недавние', row(recent.slice(1))) : '')
    + catalog.map(c => section(catLabel(c), grid(c.games), c.games.length)).join('');
}

function toggleFav(id) {
  const a = favs(), i = a.indexOf(id);
  if (i >= 0) a.splice(i, 1); else a.unshift(id);
  store.set(LS.favs, JSON.stringify(a.slice(0, 100)));
  renderCatalog();
}
/** Случайная игра из показанных на экране: не та, что была последней, и не приложение. */
function launchRandom() {
  const last = Object.entries(launches()).sort((a, b) => b[1] - a[1])[0]?.[0];
  const tools = new Set(catalog.find(c => c.id === 'tools')?.games.map(g => g.id));
  const pool = [...document.querySelectorAll('#apps-body .tile')].map(el => el.dataset.id).filter(id => !tools.has(id));
  const pick = pool.filter(id => pool.length < 2 || id !== last);
  if (!pick.length) { toast('Здесь нет игр для выбора'); return; }
  launchApp(pick[Math.floor(Math.random() * pick.length)]);
}
function setQuery(v) { query = v; $('apps-search-clear').hidden = !v; renderCatalog(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-filter]'); if (b) { if (page !== 'apps') go('apps'); setFilter(b.dataset.filter); } });
$('apps-body').addEventListener('click', e => {
  const fav = e.target.closest('[data-fav]');
  if (fav) { toggleFav(fav.dataset.fav); return; }
  const lg = e.target.closest('[data-login]');
  if (lg) { openLogin(lg.dataset.login); return; }
  const t = e.target.closest('[data-id]');
  if (t) launchApp(t.dataset.id);
});
// долгое нажатие или правая кнопка на плитке — ярлык на рабочий стол
$('apps-body').addEventListener('contextmenu', e => { const t = e.target.closest('[data-id]'); if (t) { e.preventDefault(); offerShortcut(t.dataset.id); } });
$('apps-body').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tile')) { e.preventDefault(); launchApp(e.target.dataset.id); }
});
$('btn-view').addEventListener('click', () => { store.set(LS.view, store.get(LS.view) === 'list' ? 'grid' : 'list'); renderCatalog(); });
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
