/* Тема оформления платформы и всех приложений. Подключается в <head> до стилей, чтобы страница не мигала.
 * Цвета тем — shared/css/themes.css. Выбор хранится в localStorage и сразу доходит до открытой игры. */
(function () {
  'use strict';
  var KEY = 'kuapp_theme', root = document.documentElement;
  var LIST = [
    { id: 'light', name: 'Светлая', bar: '#eef2f9' },
    { id: 'neon', name: 'Неон', bar: '#070b24' },
    { id: 'dark', name: 'Тёмная', bar: '#131417' },
    { id: 'warm', name: 'Тёплая', bar: '#f6e9d6' }
  ];
  /* Графика игр: 'original' — у каждой игры свой классический вид, 'neon' — общая неоновая аркада.
   * Общий выбор — kuapp_art (меняется в «Профиле»), выбор внутри игры — kuapp_art_<id>, он важнее общего. */
  var ART = 'kuapp_art', app = (/\/apps\/([\w-]+)\//.exec(location.pathname) || [])[1] || '';
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function isArt(v) { return v === 'original' || v === 'neon'; }
  function art() { var own = app && read(ART + '_' + app), all = read(ART); return isArt(own) ? own : isArt(all) ? all : 'original'; }
  function applyArt() {
    var v = art(), was = root.dataset.art;
    root.dataset.art = v;
    if (was && was !== v) try { window.dispatchEvent(new CustomEvent('ku-art', { detail: v })); window.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  function setArt(v) {
    if (!isArt(v)) return;
    try {
      if (app) localStorage.setItem(ART + '_' + app, v);
      else {                                                   // общий выбор отменяет выбор в отдельных играх
        Object.keys(localStorage).forEach(function (k) { if (k.indexOf(ART + '_') === 0) localStorage.removeItem(k); });
        localStorage.setItem(ART, v);
      }
    } catch (e) {}
    applyArt();
  }
  var listeners = [];
  function find(id) { return LIST.filter(function (t) { return t.id === id; })[0]; }
  function get() { var v = null; try { v = localStorage.getItem(KEY); } catch (e) {} return find(v) ? v : (root.dataset.theme || 'light'); }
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
  apply(get()); applyArt();
  window.addEventListener('storage', function (e) { if (e.key === null || e.key.indexOf(ART) === 0) applyArt(); if (e.key === KEY || e.key === null) apply(get()); });
  window.KuTheme = { list: LIST, get: get, set: set, art: art, setArt: setArt, onChange: function (fn) { listeners.push(fn); } };
})();
