'use strict';
/* Обучение и инструкции: окно с листаемыми шагами. Вид — shared/css/ku-guide.css, тексты — shared/guides/<id>.json:
 *   { "about": "одна фраза", "steps": [{ "icon": "👆", "title": "…", "text": "…", "pc": "то же для компьютера" }], "tips": ["…"] }
 *
 *   KuGuide.open(id, data, { title, note, onclose }) — показать; листается пальцем, стрелками и кнопкой «Дальше»
 *   KuGuide.valid(data) — годится ли запись
 * Закрывает окно и системная «Назад»: это обычный <dialog>. Тексты попадают на экран только через экранирование. */
window.KuGuide = (function () {
  var MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return MAP[c]; }); }
  function valid(d) { return !!d && Array.isArray(d.steps) && d.steps.length > 0 && d.steps.every(function (s) { return s && s.title && s.text; }); }
  /** Телефон или планшет: подсказки про пальцы. Мышь и клавиатура — вариант pc. */
  function touch() { return matchMedia('(pointer:coarse)').matches; }

  function open(id, data, opt) {
    opt = opt || {};
    if (!valid(data) || document.querySelector('.kg-d')) return null;
    var pc = !touch(), tips = (data.tips || []).filter(Boolean), at = 0, aim = -1;              // aim — шаг, к которому лента едет сама: на полпути положение не считаем
    var pages = data.steps.map(function (s, i) {
      return '<section class="kg-p" aria-label="Шаг ' + (i + 1) + '"><span class="kg-i" aria-hidden="true">' + esc(s.icon || '•') + '</span><div><h3>' + esc(s.title) + '</h3><p>' + esc(pc && s.pc || s.text) + '</p></div></section>';
    });
    if (tips.length) pages.push('<section class="kg-p kg-tips" aria-label="Советы"><div><h3>Полезно знать</h3><ul>' + tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div></section>');
    var n = pages.length, d = document.createElement('dialog');
    d.className = 'dlg kg-d'; d.dataset.guide = id; d.setAttribute('aria-label', 'Обучение: ' + (opt.title || ''));
    d.innerHTML = '<header><b>' + esc(opt.title || '') + '</b><button type="button" class="kg-skip" data-g="close">Пропустить</button></header>' +
      '<div class="kg-t" tabindex="0">' + pages.join('') + '</div>' +
      '<footer><div class="kg-dots" role="group" aria-label="Шаги">' + pages.map(function (p, i) { return '<button type="button" data-at="' + i + '" aria-label="Шаг ' + (i + 1) + ' из ' + n + '"><i></i></button>'; }).join('') + '</div>' +
      '<button type="button" class="btn primary" data-g="next"></button></footer>' + (opt.note ? '<p class="kg-n">' + esc(opt.note) + '</p>' : '');
    var track = d.querySelector('.kg-t'), next = d.querySelector('[data-g=next]'), skip = d.querySelector('.kg-skip');
    function mark() {
      d.querySelectorAll('[data-at]').forEach(function (b, i) { if (i === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
      Array.prototype.forEach.call(track.children, function (p, i) { p.setAttribute('aria-hidden', i !== at); });
      next.textContent = at === n - 1 ? 'Понятно' : 'Дальше'; skip.textContent = at === n - 1 ? 'Закрыть' : 'Пропустить';
    }
    function to(i) {
      at = aim = Math.max(0, Math.min(n - 1, i)); mark();
      track.scrollTo({ left: at * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
    // листали пальцем: шаг определяем, когда лента остановилась
    var t = 0;
    track.addEventListener('scroll', function () { clearTimeout(t); t = setTimeout(function () { if (!track.clientWidth) return; var x = track.scrollLeft / track.clientWidth; if (aim >= 0) { if (Math.abs(x - aim) < .02) aim = -1; return; } at = Math.max(0, Math.min(n - 1, Math.round(x))); mark(); }, 90); });
    ['pointerdown', 'touchstart', 'wheel'].forEach(function (k) { track.addEventListener(k, function () { aim = -1; }, { passive: true }); });
    d.addEventListener('click', function (e) {
      if (e.target === d) { d.close(); return; }
      var b = e.target.closest('[data-g],[data-at]'); if (!b) return;
      if (b.dataset.at) to(+b.dataset.at); else if (b.dataset.g === 'close' || at === n - 1) d.close(); else to(at + 1);
    });
    d.addEventListener('keydown', function (e) { var s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { e.preventDefault(); to(at + s); } });
    var resize = function () { track.scrollTo({ left: at * track.clientWidth }); };
    addEventListener('resize', resize);
    d.addEventListener('close', function () { clearTimeout(t); removeEventListener('resize', resize); d.remove(); if (opt.onclose) opt.onclose(); });
    document.body.appendChild(d); mark(); d.showModal(); next.focus({ preventScroll: true });
    return d;
  }
  return { open: open, valid: valid };
})();
