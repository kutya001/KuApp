/* Тема оформления платформы и всех приложений. Подключается в <head> до стилей, чтобы страница не мигала.
 * Цвета тем — shared/css/themes.css. Выбор хранится в localStorage и сразу доходит до открытой игры. */
(function () {
  'use strict';
  var KEY = 'kuapp_theme', root = document.documentElement;
  var LIST = [
    { id: 'neon', name: 'Неон', bar: '#070b24' },
    { id: 'light', name: 'Светлая', bar: '#eef2f9' },
    { id: 'dark', name: 'Тёмная', bar: '#131417' },
    { id: 'warm', name: 'Тёплая', bar: '#f6e9d6' }
  ];
  var listeners = [];
  function find(id) { return LIST.filter(function (t) { return t.id === id; })[0]; }
  function get() { var v = null; try { v = localStorage.getItem(KEY); } catch (e) {} return find(v) ? v : (root.dataset.theme || 'neon'); }
  function apply(id) {
    var t = find(id) || LIST[0];
    var changed = root.dataset.theme && root.dataset.theme !== t.id;
    root.dataset.theme = t.id;
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t.bar;
    if (changed) {
      listeners.forEach(function (fn) { try { fn(t.id); } catch (e) {} });
      try { window.dispatchEvent(new CustomEvent('ku-theme', { detail: t.id })); window.dispatchEvent(new Event('resize')); } catch (e) {}   // холсты перечитают цвета
    }
  }
  function set(id) { if (!find(id)) return; try { localStorage.setItem(KEY, id); } catch (e) {} apply(id); }
  apply(get());
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(get()); });
  window.KuTheme = { list: LIST, get: get, set: set, onChange: function (fn) { listeners.push(fn); } };
})();
