'use strict';
/* Общее для модулей платформы: ключи хранилища, состояние, мелкие функции.
 * Модули — обычные скрипты с общей областью видимости; порядок подключения — в index.html. */
const LS = { access: 'kuapp_access', launches: 'mcg_launches', favs: 'kuapp_favs', guest: 'kuapp_guest', guestScores: 'mcg_guest_scores', view: 'kuapp_view', sync: 'kuapp_sync', theme: 'kuapp_theme', news: 'kuapp_news', full: 'kuapp_fullscreen', art: 'kuapp_art', turn: 'kuapp_turn', mine: 'kuapp_private_owner', xpQueue: 'kuapp_xp_queue' };
/* Ключи самой платформы: «очистить данные игр» их не трогает */
const PLATFORM_KEYS = new Set([...Object.values(LS), 'kuapp_user', 'kuapp_pid', 'kuapp_auth', 'kuapp_lock']);

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
  json(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } },
  keys() { try { return Object.keys(localStorage).sort(); } catch { return []; } }
};
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Экранирует текст для HTML, включая кавычки — безопасно и в атрибутах. */
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ESC_MAP[ch]);
const fmt = n => (Number(n) || 0).toLocaleString('ru-RU');
const normText = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
/** 1 игра, 2 игры, 5 игр */
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}
function formatTs(ts) {
  const d = new Date(ts);
  return isNaN(d) ? '' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function formatDuration(sec) {
  sec = Math.round(sec);
  if (sec < 60) return sec + ' с';
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${fmt(h)} ч${m % 60 ? ' ' + m % 60 + ' мин' : ''}` : m + ' мин';
}
function formatRelative(ts) {
  if (!ts) return '';
  const min = Math.floor((Date.now() - ts) / 60000), hr = Math.floor(min / 60), days = Math.floor(hr / 24);
  if (min < 1) return 'только что';
  if (min < 60) return min + ' мин назад';
  if (hr < 24) return hr + ' ч назад';
  if (days === 1) return 'вчера';
  return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
}
function initials(name) {
  const p = String(name || '').trim().split(/[\s_\-·]+/).filter(Boolean);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || 'Г';
}
const isAdmin = () => KuCloud.isAdmin();

/* ── Страницы ── */
let page = 'home';
const PAGES = {
  home:     { label: 'Главная',    icon: 'home', catalog: true },
  games:    { label: 'Игры',       icon: 'game', catalog: true },
  tools:    { label: 'Приложения', icon: 'grid', catalog: true },
  online:   { label: 'Онлайн',     icon: 'net',  render: () => Online.render() },
  stats:    { label: 'Рейтинг',    icon: 'cup',  render: () => renderStats(), up: 'online' },          // вкладка «Онлайн»
  admin:    { label: 'Управление', icon: 'shield', render: () => renderAdmin(), admin: true, up: 'profile' },
  profile:  { label: 'Профиль',    icon: 'user', render: () => renderProfile() },
  settings: { label: 'Настройки',  icon: 'gear', render: () => renderSettings(), up: 'profile', back: () => settBack() }
};
/** Компьютер: слева есть меню. */
const wide = matchMedia('(min-width:960px)');
function go(name) {
  if (!PAGES[name] || (PAGES[name].admin && !isAdmin())) name = 'home';
  const p = PAGES[name], tab = p.catalog ? 'apps' : name;       // Главная, Игры и Приложения — один каталог
  if (Access.peek && !PAGES[name].catalog) { Access.look(null); if (name === 'admin') return; }      // чужое меню — только каталог
  if (page !== name) { resetCatalog(); settOpen = false; }
  page = name;
  $('shell').dataset.page = name;
  $('shell').classList.toggle('catalog-page', !!p.catalog);
  for (const id of ['apps', 'online', 'stats', 'admin', 'profile', 'settings']) $('tab-' + id).hidden = id !== tab;
  $('net-seg').hidden = name !== 'online' && name !== 'stats';
  $('net-seg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.go === name));
  renderTitle();
  renderNav();
  if (p.catalog) { renderCatalog(); $('tab-apps').scrollTop = 0; } else p.render();
}
/** Шапка: заголовок страницы, а на телефоне в «Настройках» и «Управлении» — ещё и «←». */
function renderTitle() {
  const p = PAGES[page];
  $('page-title').hidden = !!p.catalog;
  $('page-title').textContent = page === 'stats' ? PAGES.online.label : page === 'settings' && settOpen && !wide.matches ? SETT[settTab][1] : p.label;
  $('btn-up').hidden = p.up !== 'profile' || wide.matches;
}
wide.addEventListener('change', () => { renderTitle(); if (page === 'settings' && !appOpen()) renderSettings(); });
function renderNav() {
  const now = page === 'stats' ? 'online' : page;
  const html = (cls, ids, on = now) => ids.map(id => `<button class="${cls}" data-go="${id}"${id === on ? ' aria-current="page"' : ''}>${icon(PAGES[id].icon)}<span>${PAGES[id].label}</span></button>`).join('');
  $('side-nav').innerHTML = html('item', ['home', 'games', 'tools', 'online', ...(isAdmin() ? ['admin'] : [])]);
  $('side-sett').innerHTML = html('item', ['settings']);
  $('side-user').toggleAttribute('aria-current', page === 'profile');
  // на телефоне «Управление» и «Настройки» открываются из профиля
  $('bnav').innerHTML = html('', ['home', 'games', 'tools', 'online', 'profile'], PAGES[page].up === 'profile' ? 'profile' : now);
}
$('btn-up').addEventListener('click', () => { if (!PAGES[page].back?.()) go('profile'); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (b) { e.preventDefault(); Wanted.clear(); Solo.leave(); go(b.dataset.go); }
});
