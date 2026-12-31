/* KuLock — код из четырёх цифр на вход в личные приложения («Мой дневник», «Мой учёт», «Учёт компаний»). Подключается в <head> сразу после темы.
 *
 *   KuLock.on            — экран закрыт: приложение не должно ничего делать (window.kuBack возвращает false)
 *   KuLock.settings()    — окно «Код на вход»: включить, сменить, выбрать приложения, выключить
 *   KuLock.active()      — просит ли код это приложение
 *
 * Код один на все отмеченные приложения. Хранится отпечатком в kuapp_lock и вместе с сохранениями попадает на другие устройства владельца.
 * Это шторка от того, кто взял телефон в руки, а не шифрование: сами данные защищает вход в аккаунт. Забытый код снимает пароль аккаунта. */
(function () {
  'use strict';
  var KEY = 'kuapp_lock', AWAY = 5 * 60000, TRIES = 5, PAUSE = 30000, root = document.documentElement;
  var APPS = [['diary', 'Мой дневник'], ['finance', 'Мой учёт'], ['company', 'Учёт компаний']], app = (/\/apps\/([\w-]+)\//.exec(location.pathname) || [])[1] || '';
  var box = null, left = 0, fails = 0, until = 0, BAD = 'kuapp_pin_bad';
  /* Неверные попытки помним на устройстве: закрыть и открыть приложение — не способ обойти паузу */
  function recall() { try { var v = JSON.parse(localStorage.getItem(BAD)) || {}; fails = v.fails > 0 ? Math.min(TRIES, v.fails | 0) : 0; until = v.until > Date.now() ? Math.min(+v.until, Date.now() + PAUSE) : 0; } catch (e) {} }
  function note() { try { if (fails || until > Date.now()) localStorage.setItem(BAD, JSON.stringify({ fails: fails, until: until })); else localStorage.removeItem(BAD); } catch (e) {} }
  function read() { try { var v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v.hash === 'string' && typeof v.salt === 'string' && v.apps ? v : null; } catch (e) { return null; } }
  function write(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); return true; } catch (e) { return false; } }
  function active() { var v = read(); return !!(v && v.apps[app]); }
  function cloud() { try { return window.parent !== window && window.parent.KuCloud || window.KuCloud || null; } catch (e) { return null; } }
  function name() { return (APPS.find(function (a) { return a[0] === app; }) || ['', 'KuApp'])[1]; }
  var b64 = function (buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); };
  function digest(code, salt) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salt), function (c) { return c.charCodeAt(0); }), iterations: 150000 }, k, 256);
    }).then(b64);
  }
  var right = function (code) { var v = read(); return v ? digest(code, v.salt).then(function (h) { return h === v.hash; }) : Promise.resolve(true); };
  function store(code, apps) { var salt = b64(crypto.getRandomValues(new Uint8Array(16)).buffer); return digest(code, salt).then(function (h) { if (!write({ v: 1, salt: salt, hash: h, apps: apps })) throw new Error('На устройстве нет места'); }); }

  /* ── Окно с цифрами ── */
  function close() { if (box) box.remove(); box = null; root.removeAttribute('data-locked'); }
  /** Экран ввода кода. check(code) → Promise текста ошибки или ''. Подсказку и кнопки задаёт opt: title, text, forgot, cancel. */
  function pad(opt, check) {
    var code = '', wait = false; if (box) box.remove();
    box = document.createElement('div'); box.id = 'ku-lock'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', opt.title);
    box.innerHTML = '<div class="kl-head"><h2></h2><p class="kl-text" role="status"></p><div class="kl-dots" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div><div class="kl-pad">' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-n="' + n + '">' + n + '</button>'; }).join('') +
      '<button type="button" class="kl-z" data-x>' + (opt.cancel ? 'Отмена' : 'Забыли?') + '</button><button type="button" data-n="0">0</button><button type="button" class="kl-z" data-b aria-label="Стереть"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4"/></svg></button></div>';
    var text = box.querySelector('.kl-text'), dots = box.querySelectorAll('.kl-dots i');
    box.querySelector('h2').textContent = opt.title; text.textContent = opt.text;
    function show() { dots.forEach(function (d, i) { d.className = i < code.length ? 'f' : ''; }); }
    function say(t) { text.textContent = t; text.classList.add('kl-bad'); code = ''; show(); }
    function put(n) {
      if (wait || code.length > 3) return; if (Date.now() < until) return say('Слишком много попыток. Подождите ' + Math.ceil((until - Date.now()) / 1000) + ' с');
      code += n; show(); if (code.length < 4) return;
      wait = true; check(code).then(function (bad) { wait = false; if (bad) say(bad); }, function (e) { wait = false; say(e.message); });
    }
    box.querySelector('.kl-pad').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.n) put(b.dataset.n); else if ('b' in b.dataset) { code = code.slice(0, -1); show(); } else if (opt.cancel) opt.cancel(); else forgot();
    });
    box.addEventListener('kl-key', function (e) { if (/^\d$/.test(e.detail)) put(e.detail); else if (e.detail === 'Backspace') { code = code.slice(0, -1); show(); } else if (e.detail === 'Escape' && opt.cancel) opt.cancel(); });
    (document.body || root).appendChild(box); box.querySelector('button').focus({ preventScroll: true });
  }
  function lock() {
    root.setAttribute('data-locked', ''); recall();
    pad({ title: name(), text: 'Введите код' }, function (code) {
      return right(code).then(function (ok) {
        if (ok) { fails = 0; left = 0; note(); close(); window.dispatchEvent(new Event('ku-unlock')); return ''; }
        if (++fails >= TRIES) { fails = 0; until = Date.now() + PAUSE; note(); return 'Слишком много попыток. Подождите 30 с'; }
        note(); return 'Код не подошёл';
      });
    });
  }
  /** Забыли код: пароль от аккаунта снимает его. */
  function forgot() {
    var c = cloud(), user = c && c.user;
    box.innerHTML = '<div class="kl-form"><h2>Забыли код?</h2><p class="kl-text" role="status"></p><input type="password" autocomplete="current-password" aria-label="Пароль от аккаунта" placeholder="Пароль от аккаунта" required><button type="button" class="kl-main">Снять код</button><button type="button" class="kl-z">Назад</button></div>';
    var f = box.querySelector('.kl-form'), text = f.querySelector('p'), inp = f.querySelector('input'), ok = f.querySelector('.kl-main');
    f.querySelector('.kl-z').onclick = lock;
    if (!user) { text.textContent = 'Войдите в свой аккаунт KuApp и откройте приложение снова: код снимается паролем от аккаунта.'; inp.remove(); ok.remove(); return; }
    text.textContent = 'Введите пароль от аккаунта ' + user.login + '. Код снимется, новый можно задать сразу.'; inp.focus();
    // не <form>: во фрейме платформы отправка форм выключена
    inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } };
    ok.onclick = function () {
      if (!inp.value) return inp.focus(); ok.disabled = true; text.classList.remove('kl-bad');
      c.login(user.login, inp.value).then(function () { write(null); fails = until = 0; note(); close(); window.dispatchEvent(new Event('ku-unlock')); settings(); }, function (x) { ok.disabled = false; text.textContent = x.code === 'BAD_LOGIN' ? 'Пароль не подошёл' : x.message; text.classList.add('kl-bad'); });
    };
  }

  /* ── Настройка ── */
  function fresh(apps, done) {
    var first = '';
    var ask = function () { first = ''; pad({ title: 'Новый код', text: 'Придумайте четыре цифры', cancel: settings }, function (code) { first = code; again(); return Promise.resolve(''); }); };
    var again = function () { pad({ title: 'Новый код', text: 'Повторите код', cancel: settings }, function (code) {
      if (code !== first) { setTimeout(ask, 900); return Promise.resolve('Коды разные. Начнём сначала'); }
      return store(code, apps).then(function () { done(); return ''; });
    }); };
    ask();
  }
  function settings() {
    var v = read(), c = cloud(), apps = v ? v.apps : { diary: 1, finance: 1, company: 1 }; if (box) box.remove();
    box = document.createElement('div'); box.id = 'ku-lock'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Код на вход');
    var can = !!(v || c && c.user);
    box.innerHTML = '<div class="kl-form"><h2>Код на вход</h2><p class="kl-text" role="status">' + (can ? 'Четыре цифры, которые приложение спрашивает при открытии и после пяти минут в стороне. Один код на всё отмеченное. Claude код не нужен.' : 'Сначала войдите в аккаунт KuApp: забытый код снимается только паролем от аккаунта.') + '</p>' +
      (can ? APPS.map(function (a) { return '<label class="kl-check"><input type="checkbox" value="' + a[0] + '"' + (apps[a[0]] ? ' checked' : '') + '><span>' + a[1] + '</span></label>'; }).join('') + '<button type="button" class="kl-main">' + (v ? 'Сохранить' : 'Задать код') + '</button>' + (v ? '<button type="button" class="kl-btn" data-new>Сменить код</button><button type="button" class="kl-btn" data-off>Выключить</button>' : '') : '') +
      '<button type="button" class="kl-z">Закрыть</button></div>';
    var f = box.querySelector('.kl-form'), text = f.querySelector('p'), say = function (t) { text.textContent = t; };
    var picked = function () { var o = {}; f.querySelectorAll('input:checked').forEach(function (i) { o[i.value] = 1; }); return o; };
    /** Менять можно, только если знаешь нынешний код. */
    var known = function (then) { if (!read()) return then(); pad({ title: 'Код на вход', text: 'Введите нынешний код', cancel: settings }, function (code) { return right(code).then(function (ok) { if (!ok) { if (++fails >= TRIES) { fails = 0; until = Date.now() + PAUSE; } return 'Код не подошёл'; } fails = 0; then(); return ''; }); }); };
    var end = function (t) { settings(); box.querySelector('.kl-text').textContent = t; };
    if (can) f.querySelector('.kl-main').onclick = function () {
      var o = picked(); if (!Object.keys(o).length) return say(v ? 'Отметьте хотя бы одно или нажмите «Выключить»' : 'Отметьте хотя бы одно приложение');
      if (!v) return fresh(o, function () { end('Готово: код включён.'); });
      known(function () { var n = read(); n.apps = o; write(n); end('Сохранено.'); });
    };
    f.querySelector('.kl-z').onclick = close;
    if (v) { f.querySelector('[data-new]').onclick = function () { var o = picked(); known(function () { fresh(Object.keys(o).length ? o : v.apps, function () { end('Готово: код новый.'); }); }); };
      f.querySelector('[data-off]').onclick = function () { known(function () { write(null); end('Код выключен.'); }); }; }
    document.body.appendChild(box); (f.querySelector('button')).focus({ preventScroll: true });
  }

  var css = document.createElement('style');
  css.textContent = 'html[data-locked] body>*:not(#ku-lock){visibility:hidden!important}' +
    '#ku-lock{position:fixed;inset:0;z-index:2147483000;overflow:auto;display:grid;place-content:center;justify-items:center;gap:20px;padding:20px;background:var(--bg1,#070b24);color:var(--text,#eef1ff);text-align:center;font:400 16px/1.45 var(--font-body,Rubik,system-ui,sans-serif)}' +
    '#ku-lock *{box-sizing:border-box}#ku-lock h2{margin:0;font-size:22px;font-weight:600}#ku-lock p{margin:0;color:var(--text-soft);max-width:34ch}#ku-lock .kl-bad{color:var(--bad)}' +
    '#ku-lock .kl-head,#ku-lock .kl-form{display:grid;gap:14px;justify-items:center}#ku-lock .kl-form{width:min(340px,calc(100vw - 40px));justify-items:stretch}' +
    '#ku-lock .kl-dots{display:flex;gap:16px}#ku-lock .kl-dots i{width:15px;height:15px;border-radius:50%;border:2px solid var(--muted)}#ku-lock .kl-dots .f{background:var(--accent);border-color:var(--accent)}' +
    '#ku-lock .kl-pad{display:grid;grid-template-columns:repeat(3,76px);gap:12px}#ku-lock button{font:inherit;color:inherit;cursor:pointer;border-radius:16px;min-height:48px;padding:0 12px;border:1px solid var(--border-hi,rgba(255,255,255,.18));background:var(--surface,rgba(255,255,255,.06))}' +
    '#ku-lock .kl-pad button{height:66px;padding:0;border-radius:22px;font-size:25px}#ku-lock .kl-pad button:active{transform:scale(.95)}#ku-lock button.kl-z{background:none;border-color:transparent;font-size:15px;color:var(--accent)}' +
    '#ku-lock button.kl-main{background:var(--accent);color:var(--on-accent);border-color:transparent;font-weight:600}#ku-lock svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round;vertical-align:middle}' +
    '#ku-lock input[type=password]{width:100%;min-height:48px;padding:0 14px;border-radius:14px;border:1px solid var(--border-hi);background:var(--surface);color:inherit;font-size:16px}#ku-lock .kl-check{display:flex;align-items:center;gap:12px;min-height:48px;text-align:left;cursor:pointer}#ku-lock .kl-check input{width:24px;height:24px;margin:0;accent-color:var(--accent)}' +
    '#ku-lock :focus-visible{outline:2px solid var(--accent);outline-offset:2px}@media(max-height:480px){#ku-lock .kl-pad{gap:7px}#ku-lock .kl-pad button{height:54px}#ku-lock:has(.kl-pad){grid-auto-flow:column;align-items:center;gap:50px}}';
  document.head.appendChild(css);
  // клавиши — только замку: быстрые клавиши приложения под ним не работают
  window.addEventListener('keydown', function (e) {
    if (!box) return; e.stopImmediatePropagation();
    if (/^\d$/.test(e.key) && box.querySelector('.kl-pad') || e.key === 'Backspace' && !/INPUT/.test(e.target.tagName) || e.key === 'Escape') { e.preventDefault(); if (e.key === 'Escape' && !box.querySelector('.kl-pad') && !root.hasAttribute('data-locked')) return close(); box.dispatchEvent(new CustomEvent('kl-key', { detail: e.key })); }
    else if (e.key === 'Tab') { var l = [].slice.call(box.querySelectorAll('button,input')), a = l[0], z = l[l.length - 1]; if (e.shiftKey ? document.activeElement === a : document.activeElement === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
  }, true);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { if (!left) left = Date.now(); } else { var was = left; left = 0; if (was && Date.now() - was > AWAY && active() && !api.on) lock(); } });
  var api = window.KuLock = { get on() { return root.hasAttribute('data-locked'); }, get open() { return !!box; }, active: active, settings: settings, lock: lock,
    /** «Назад» телефона: закрыть окно настройки. true — было что закрывать. */
    back: function () { if (!box || api.on) return false; close(); return true; } };
  if (active()) { root.setAttribute('data-locked', ''); if (document.body) lock(); else document.addEventListener('DOMContentLoaded', lock); }
})();
