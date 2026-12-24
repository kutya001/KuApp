'use strict';
/* Общее для модулей платформы: ключи хранилища, состояние, мелкие функции.
 * Модули — обычные скрипты с общей областью видимости; порядок подключения — в index.html. */
const LS = { launches: 'mcg_launches', favs: 'kuapp_favs', guest: 'kuapp_guest', guestScores: 'mcg_guest_scores', view: 'kuapp_view', sync: 'kuapp_sync', theme: 'kuapp_theme', news: 'kuapp_news', full: 'kuapp_fullscreen', art: 'kuapp_art', turn: 'kuapp_turn', mine: 'kuapp_private_owner' };
/* Ключи самой платформы: «очистить данные игр» их не трогает */
const PLATFORM_KEYS = new Set([...Object.values(LS), 'kuapp_user', 'kuapp_pid', 'kuapp_auth']);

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
let page = 'apps';
const PAGES = {
  apps:     { label: 'Игры',      icon: 'grid' },
  online:   { label: 'Онлайн',    icon: 'net',  render: () => Online.render() },
  stats:    { label: 'Рейтинг',   icon: 'cup',  render: () => renderStats() },
  admin:    { label: 'Управление', icon: 'shield', render: () => renderAdmin(), admin: true },
  settings: { label: 'Профиль',   icon: 'user', render: () => renderSettings() }
};
function go(name) {
  if (!PAGES[name] || (PAGES[name].admin && !isAdmin())) name = 'apps';
  page = name;
  $('shell').dataset.page = name;
  for (const id of Object.keys(PAGES)) $('tab-' + id).hidden = id !== name;
  $('page-title').hidden = name === 'apps';
  $('page-title').textContent = PAGES[name].label;
  renderNav();
  if (name === 'apps') renderCatalog(); else PAGES[name].render();
}
function renderNav() {
  const items = Object.entries(PAGES).filter(([, p]) => !p.admin || isAdmin());
  const html = cls => items.map(([id, p]) => `<button class="${cls}" data-go="${id}"${id === page ? ' aria-current="page"' : ''}>${icon(p.icon)}<span>${p.label}</span></button>`).join('');
  $('side-nav').innerHTML = html('item');
  $('bnav').innerHTML = html('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (b) { e.preventDefault(); go(b.dataset.go); }
});
