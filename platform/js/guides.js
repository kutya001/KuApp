'use strict';
/* Инструкции: раздел меню, обучение при первом запуске и «Как играть» из рамки открытого приложения.
 * Тексты — shared/guides/<id>.json, окно с шагами — shared/js/ku-guide.js. Знакомство и общие темы — platform.json (поле topics).
 * Нет файла — обучения просто нет, приложение открывается как обычно. */
const Guides = (() => {
  const got = new Map();                     // id → запись или null
  let find = '', all = false;
  async function load(id) {
    if (got.has(id)) return got.get(id);
    try {
      const r = await fetch(`./shared/guides/${encodeURIComponent(id)}.json`);
      if (!r.ok && r.status !== 404) return null;                       // сервер занят или нет сети — в другой раз
      const d = r.ok ? await r.json() : null, ok = KuGuide.valid(d) ? d : null;
      got.set(id, ok); return ok;
    } catch { return null; }
  }
  const titleOf = id => id === 'platform' ? 'KuApp' : appName(id);
  /** Клавиатура снова у игры: окно забрало её на себя. */
  const refocus = () => { if (appOpen()) try { const f = $('app-iframe'); f.focus({ preventScroll: true }); f.contentWindow.focus(); } catch {} };

  /** «Как играть»: из плитки, меню и открытой игры. */
  async function open(id) {
    const d = await load(id);
    if (!d) { toast(navigator.onLine ? `Инструкции к «${titleOf(id)}» пока нет` : 'Нет связи: инструкция не загрузилась'); return; }
    Seen.add(id); KuGuide.open(id, d, { title: titleOf(id), onclose: refocus });
  }
  /** Первый запуск. first — на этом устройстве приложение ещё не открывали; остальным обучение уже ни к чему. */
  async function first(id, isFirst) {
    if (Seen.has(id)) return;
    if (!isFirst) { Seen.add(id); return; }
    const mine = session, d = await load(id);
    if (!d) return;
    await new Promise(r => setTimeout(r, 700));                         // заставка ушла, игра видна
    if (session !== mine || !mine || document.querySelector('dialog[open]')) return;
    Seen.add(id); KuGuide.open(id, d, { title: titleOf(id), note: 'Открыть снова: удерживайте кнопку «←».', onclose: refocus });
  }

  /* ── Раздел «Инструкции» ── */
  const topics = () => got.get('platform')?.topics?.filter(KuGuide.valid) || [];
  const text = d => d ? [d.about, ...d.steps.flatMap(s => [s.title, s.text, s.pc]), ...(d.tips || [])].join(' ') : '';
  const apps = () => catalog.flatMap(c => c.games.filter(g => !g.lock).map(g => ({ g, tool: isTools(c) })));
  const row = (ic, title, sub, attrs) => `<button class="row-b" ${attrs}>${ic}<span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icon('go').replace('<svg', '<svg class="go"')}</button>`;
  function list() {
    const q = normText(find).trim(), hit = (...s) => !q || normText(s.join(' ')).includes(q);
    const t = topics().filter(x => hit(x.title, text(x))), a = apps().filter(({ g }) => hit(g.name, g.desc, text(got.get(g.id))));
    const part = tool => a.filter(x => x.tool === tool).map(({ g }) => row(`<span class="gd-a" style="${cardVars(g)}">${art(g)}</span>`, g.name, got.get(g.id)?.about || g.desc, `data-howto="${esc(g.id)}"`)).join('');
    const box = (h, rows) => rows ? `<div class="sec"><h2 class="sec-h">${h}</h2><div class="panel rows gd-rows">${rows}</div></div>` : '';
    $('gd-list').innerHTML = box('KuApp', (hit('знакомство', 'первые шаги') ? row('<span class="gd-a">👋</span>', 'Первые шаги', 'Что где находится', 'data-howto="platform"') : '') + t.map(x => row(`<span class="gd-a">${esc(x.icon || '•')}</span>`, x.title, x.about, `data-topic="${esc(x.id)}"`)).join(''))
      + box('Приложения', part(true)) + box('Игры', part(false)) || empty('Ничего не нашлось', `По запросу «${esc(find.trim())}» инструкций нет.<br>`, '<button class="btn sm" data-gd="clear">Очистить поиск</button>');
  }
  const autoHtml = () => { const on = store.get(LS.noGuide) !== '1'; return `<h3>Обучение при первом запуске</h3><div class="seg"><button data-gd="on" class="${on ? 'on' : ''}">Показывать</button><button data-gd="off" class="${on ? '' : 'on'}">Не показывать</button></div>`; };
  function render() {
    find = '';
    $('tab-guides').innerHTML = `<div class="gd"><div class="search gd-q">${icon('search')}<input type="search" id="gd-find" placeholder="Найти инструкцию" autocomplete="off" enterkeyhint="search" aria-label="Поиск по инструкциям"></div>
      <div id="gd-list"></div><div class="panel" id="gd-auto">${autoHtml()}</div></div>`;
    list();
    load('platform').then(d => { if (page === 'guides') d ? list() : toast('Нет связи: общие инструкции не загрузились'); });
  }
  /** «Назад»: сначала снять поиск. */
  function back() { if (!find) return false; find = ''; $('gd-find').value = ''; list(); return true; }

  $('tab-guides').addEventListener('input', e => {
    if (e.target.id !== 'gd-find') return;
    find = e.target.value; list();
    // ищем и внутри текстов: по первому запросу догружаем их все
    if (!all) { all = true; Promise.all(apps().map(({ g }) => load(g.id))).then(() => { if (page === 'guides') list(); }); }
  });
  $('tab-guides').addEventListener('click', e => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.howto) open(d.howto);
    else if (d.topic) { const t = topics().find(x => x.id === d.topic); if (t) KuGuide.open('platform-' + t.id, t, { title: t.title }); }
    else if (d.gd === 'clear') back();
    else if (d.gd) { d.gd === 'off' ? store.set(LS.noGuide, '1') : store.del(LS.noGuide); $('gd-auto').innerHTML = autoHtml(); }
  });

  /* ── «←» удерживают (на компьютере — правая кнопка): меню рамки. Обычное нажатие, как и раньше, один шаг назад ── */
  function frameMenu() {
    if (!appOpen() || document.querySelector('dialog[open]')) return;
    const id = session.appId, d = document.createElement('dialog');
    d.className = 'dlg fr-menu'; d.setAttribute('aria-label', appName(id));
    d.innerHTML = `<div class="rows">${rowB('help', NO_FULL.has(id) ? 'Как пользоваться' : 'Как играть', '', 'data-f="howto"', '', '')}${rowB('close', 'Закрыть приложение', '', 'data-f="close"', '', '')}</div>`;
    d.addEventListener('click', e => { const f = e.target.closest('[data-f]')?.dataset.f; if (f || e.target === d) d.close(); if (f === 'howto') open(id); else if (f === 'close') Solo.id ? Solo.out() : closeApp(); });
    d.addEventListener('close', () => { d.remove(); if (!document.querySelector('dialog[open]')) refocus(); });
    document.body.append(d); d.showModal();
  }
  {
    const b = $('btn-float-back'); let timer = 0, held = false;
    b.addEventListener('pointerdown', () => { held = false; clearTimeout(timer); timer = setTimeout(() => { held = true; frameMenu(); }, 480); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => clearTimeout(timer));
    b.addEventListener('contextmenu', e => { e.preventDefault(); clearTimeout(timer); held = true; frameMenu(); });
    // отпустили после удержания: это не шаг назад и не нажатие мимо только что открытого окна
    addEventListener('click', e => { if (held && (e.target === b || b.contains(e.target) || e.target.matches?.('.fr-menu'))) { e.preventDefault(); e.stopPropagation(); } held = false; }, true);
    addEventListener('pointerdown', e => { if (!b.contains(e.target)) held = false; }, true);
  }
  /** Зовёт игра из своего окна «Тема» (ku-arcade.js). */
  window.KuHowTo = () => { if (session) open(session.appId); };

  return { load, open, first, render, back, frameMenu };
})();
