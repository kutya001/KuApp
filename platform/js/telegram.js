'use strict';
/* Telegram на сайте: экран привязки, «Забыли пароль?», смена Telegram, настройки сообщений, вкладка в «Управлении».
 *   KuTelegram.profileBlock(host)  — блок для «Профиля»;  KuTelegram.notifyBlock(host) — для «Настроек»
 *   KuTelegram.forgot(логин), .hint() — окно входа;       KuTelegram.admin() — вкладка «Telegram»
 * Требует ли сервер привязку, говорит KuCloud.user.gate. Экран — только подсказка: пускает или нет сама база. */
Object.assign(ICONS, {
  plane: '<path d="M22 2 15 22l-4-9-9-4z"/><path d="M22 2 11 13"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.500 7 2.500 7h-17S6 15 6 9zM10 20h4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
});
window.KuTelegram = (() => {
  const POLL = 2500;
  const btn = (act, label, cls = '', more = '') => `<button type="button" class="btn ${cls}" data-t="${act}" ${more}>${label}</button>`;
  const note = (t, cls = '', ic = 'alert') => `<div class="note ${cls}">${icon(ic)}<div>${t}</div></div>`;
  const field = (id, label, o = {}) => `<label class="field ${o.cls || ''}"><span>${label}</span>${o.pass ? '<span class="pass">' : ''}<input id="tg-${id}" type="${o.pass ? 'password' : 'text'}" value="${esc(o.val || '')}" placeholder="${esc(o.ph || '')}" maxlength="${o.max || 72}" autocomplete="${o.auto || 'off'}" autocapitalize="none" autocorrect="off" spellcheck="false" ${o.more || ''}>${o.pass ? `<button type="button" class="icon-btn sm" data-t="eye" aria-label="Показать пароль" aria-pressed="false">${icon('eye')}</button></span>` : ''}</label>`;
  const codeField = label => field('code', label, { cls: 'fcode', ph: '••• •••', max: 7, auto: 'one-time-code', more: 'inputmode="numeric"' });
  const done = (t, p, b) => `<div class="done"><span class="pl big ok">${icon('check')}</span><h2>${t}</h2><p>${p}</p></div>${b}`;
  const state = () => KuCloud.rpc('telegram_state');
  const val = id => $('tg-' + id)?.value.trim() || '';

  /* ── Окно: содержимое меняется по шагам, on — что делает каждая кнопка ── */
  function modal(cls = '') {
    const d = document.createElement('dialog'), w = { d, on: {}, live: true };
    d.className = 'dlg tg ' + cls; d.setAttribute('aria-labelledby', 'tg-title');
    w.show = (title, html, on = {}, x) => {
      w.on = on; d.innerHTML = (x ? `<button type="button" class="icon-btn sm dlg-x" data-t="x" aria-label="Закрыть">${icon('close')}</button>` : '') + (title ? `<h2 id="tg-title" class="${x ? 'x' : ''}">${title}</h2>` : '') + html; d.scrollTop = 0;
      const i = d.querySelector('input'); if (i) i.focus();
    };
    w.err = t => { const e = d.querySelector('.err'); if (e) e.textContent = t || ''; };
    /** Кнопка с запросом: пока идёт, нажать второй раз нельзя; ошибка — под полями. */
    w.run = async (b, label, fn) => {
      const was = b.innerHTML; b.disabled = true; b.textContent = label; w.err();
      try { await fn(); } catch (e) { w.err(e.message); } finally { if (b.isConnected) { b.disabled = false; b.innerHTML = was; } }
    };
    w.close = () => { w.live = false; if (d.open) d.close(); d.remove(); };
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      if (b.dataset.t === 'eye') { const i = b.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', show); }
      else if (b.dataset.t === 'x') w.close(); else w.on[b.dataset.t]?.(b);
    });
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); d.querySelector('.btn.primary:not(:disabled)')?.click(); } });
    // обязательный экран не закрыть ни клавишей, ни жестом «Назад»: второй раз подряд браузер не спрашивает, поэтому открываем снова
    const must = () => w.live && !d.querySelector('.dlg-x');
    d.addEventListener('cancel', e => { if (must()) e.preventDefault(); });
    d.addEventListener('close', () => { if (must() && d.isConnected) d.showModal(); else { w.live = false; d.remove(); } });
    document.body.append(d); d.showModal(); return w;
  }

  /** Привязка: ссылка на бота и ожидание «Да, это я». o: { title, intro, links, on, x, ok(state) } */
  async function linkStep(w, o) {
    let link, waiting = false, timer, busyNow = false;
    const mine = w.step = {}, here = () => w.live && w.step === mine, stop = () => { clearTimeout(timer); document.removeEventListener('visibilitychange', wake); };
    const onOff = { ...o.on }; for (const k in onOff) { const f = onOff[k]; onOff[k] = b => { stop(); w.step = null; f(b); }; }
    const draw = () => {
      const open = label => `<a class="btn ${waiting ? 'sm' : 'primary full'}" href="${esc(link.url)}" target="_blank" rel="noopener" data-t="open">${label}</a>`;
      w.show(o.title, waiting ? `<div class="wait" role="status"><div class="spin"></div><div><b>Ждём подтверждения</b><small>Нажмите в чате с ботом «Да, это я». Страница обновится сама.</small></div></div><div class="btns">${open('Открыть ещё раз')}${btn('back', 'Назад', 'sm ghost')}</div>`
        : `${o.intro}<div class="linkbox">${open(icon('plane') + 'Открыть Telegram')}<p>Откроется бот @${esc(link.bot)}. Нажмите в нём «Начать» и подтвердите, что это вы.</p>
          <details class="hand"><summary>Не открывается? Введите код вручную</summary><p>Найдите в Telegram @${esc(link.bot)} и отправьте ему этот код. Он действует 10 минут.</p><div class="code">${esc(link.code)}${btn('copy', 'Скопировать', 'sm')}</div></details></div>${o.links ? `<div class="links">${o.links}</div>` : ''}`,
        { ...onOff, open: () => { setTimeout(() => { if (here() && !waiting) { waiting = true; draw(); } }, 400); }, back: () => { waiting = false; draw(); },
          copy: async b => { try { await navigator.clipboard.writeText(link.code); b.textContent = 'Скопировано'; } catch { toast('Выделите код и скопируйте вручную'); } } }, o.x);
    };
    const problem = (title, html, on) => { stop(); w.show(title, html, on, o.x); };
    const again = () => linkStep(w, o);
    async function poll() {
      clearTimeout(timer); if (!here() || busyNow) return;
      busyNow = true;
      try {
        const s = document.hidden ? null : await state(); if (!here()) return;
        if (s?.code === 'done') { stop(); w.ok = true; await KuCloud.refresh(); if (w.live) o.ok(s); return; }
        if (s && !s.gate && o.gate) { stop(); w.ok = true; await KuCloud.refresh(); o.free(); return; }      // бота отключили или сделали исключение
        if (s?.code === 'busy') return problem('Этот Telegram уже занят', `${note('К нему привязан другой аккаунт KuApp. Один Telegram подходит только к одному аккаунту.', 'bad')}<p class="muted">Если прежний аккаунт ваш, войдите в него. Пароль можно восстановить через Telegram.</p>${o.gate ? btn('other', 'Войти в прежний аккаунт', 'primary') : ''}${btn('again', 'Привязать другой Telegram', o.gate ? '' : 'primary')}`, { again, other: async () => { w.close(); await KuCloud.logout(); openLogin('login'); } });
        if (s?.code === 'no') return problem('Привязка отменена', `<p class="muted">В чате с ботом нажали «Нет». Ничего не изменилось.</p>${btn('again', 'Попробовать ещё раз', 'primary')}`, { again });
        if (s && (s.code === 'old' || !s.code)) return again();
        if (s?.code === 'ask' && !waiting) { waiting = true; draw(); }
      } catch (e) { if (e.code === 'AUTH_REQUIRED') { stop(); w.close(); return; } }
      finally { busyNow = false; }
      timer = setTimeout(poll, POLL);
    }
    const wake = () => { if (!document.hidden) poll(); };
    w.show(o.title, '<div class="spin"></div>', {}, o.x);
    try { link = await KuCloud.rpc('telegram_link'); } catch (e) { if (here()) problem(o.title, `${note(esc(e.message), 'bad')}${btn('again', 'Повторить', 'primary')}${o.links ? `<div class="links">${o.links}</div>` : ''}`, { ...onOff, again }); return; }
    if (!here()) return;
    draw(); document.addEventListener('visibilitychange', wake); timer = setTimeout(poll, POLL);
  }

  /* ── Обязательный экран ── */
  let gate = null, gateBusy = false, gateTimer = null;
  const api = { newcomer: false };
  /** Показать, если сервер подтвердил требование. Нет связи — играть не мешаем. Идёт игра — подождём её конца. */
  async function checkGate() {
    clearTimeout(gateTimer);
    if (!KuCloud.user?.gate) { if (gate?.live && !gate.ok) gate.close(); if (!gate?.live) gate = null; return; }
    if (gate?.live || gateBusy) return;
    if (appOpen()) { gateTimer = setTimeout(checkGate, 1500); return; }
    gateBusy = true;
    try {
      const s = await state(); if (!KuCloud.user) return;
      if (!s.gate) { await KuCloud.refresh(); opened(); return; }
      if ($('login').open) $('login').close();
      gate = modal('gate'); gate.who = s.playerId; gateLink(s);
    } catch (e) { if (KuCloud.user && e.code !== 'AUTH_REQUIRED') gateTimer = setTimeout(checkGate, 15000); }
    finally { gateBusy = false; }
  }
  /** Сервер снова пускает: взять доступ, приглашения и сохранения. */
  function opened() { api.newcomer = false; Access.load(); Online.ping(); Saves.sync(); go(page); }
  function gateLink(s) {
    const u = KuCloud.user, name = esc(u.name || u.login), fresh = api.newcomer;
    const leave = async () => { gate.close(); await KuCloud.logout(); toast('Вы играете гостем. Войти можно в любой момент.', 'ok'); go('home'); };
    linkStep(gate, { gate: true, title: fresh ? 'Привяжите Telegram' : 'Чтобы продолжить, привяжите Telegram',
      intro: fresh ? `<p class="muted">Логин ${esc(u.login)} ваш. Остался один шаг, и можно играть.</p>`
        : `<p class="muted">${name}, теперь вход работает вместе с Telegram. Это делается один раз.</p>${note(`<b>Ваш прогресс на месте:</b> ${fmt(u.total_xp)} опыта, победы и сохранения. После привязки всё откроется.`, 'good', 'check')}`,
      links: btn('guest', 'Выйти и играть гостем', 'ghost sm') + btn('none', 'Нет Telegram', 'ghost sm'),
      on: { guest: leave, none: () => gateNone(s) },
      free: () => { gate.close(); opened(); },
      ok: () => { opened(); gate.show('', done(fresh ? `Готово, ${name}!` : `С возвращением, ${name}!`, fresh ? 'Telegram привязан. Если забудете пароль, код придёт туда.' : 'Telegram привязан. Очки, победы и сохранения на месте.', btn('x', fresh ? 'Играть' : 'Продолжить', 'primary'))); } });
  }
  function gateNone(s) {
    const back = () => gateLink(s), asked = () => gate.show('Нет Telegram', `${note('<b>Администратор увидит вашу просьбу.</b> Когда вам сделают исключение, войдите со своим логином и паролем.', 'good', 'check')}${btn('guest', 'Пока играть гостем', 'primary')}${btn('back', 'Назад', 'ghost')}`, { back, guest: async () => { gate.close(); await KuCloud.logout(); go('home'); } });
    if (s.asked) return asked();
    gate.show('Нет Telegram', `<p class="muted">Без Telegram войти нельзя, но администратор может сделать для вас исключение.</p><p class="muted">Тогда забытый пароль сможет заменить только он, а напоминаний и приглашений не будет.</p><p class="err" role="alert"></p>${btn('ask', 'Попросить администратора', 'primary')}${btn('back', 'Назад', 'ghost')}`,
      { back, ask: b => gate.run(b, 'Отправляем…', async () => { await KuCloud.rpc('telegram_ask'); s.asked = true; asked(); }) });
  }
  window.addEventListener('online', checkGate);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && KuCloud.user?.gate) checkGate(); });
  let blocks = [];                                            // блоки профиля и настроек, которые сейчас на странице
  const redraw = () => { blocks = blocks.filter(b => b.host.isConnected); blocks.forEach(b => b.draw()); };
  KuCloud.onUser(() => { checkGate(); });

  /* ── Забыли пароль ── */
  /** Подсказки окна входа зависят от того, работает ли бот. */
  api.hint = async () => {
    try { api.on = await KuCloud.rpc('telegram_on'); } catch { return; }
    $('login-hint').textContent = 'Не короче 8 знаков. ' + (api.on ? 'Дальше попросим привязать Telegram: через него вернёте доступ, если забудете пароль.' : 'Почта не нужна, поэтому запишите пароль: забытый сможет заменить только администратор.');
  };
  api.forgot = login => {
    $('login').close(); const w = modal();
    const toLogin = () => { w.close(); openLogin('login'); };
    const ask = () => w.show('Забыли пароль', `<p class="muted">Введите логин. Код для нового пароля придёт в ваш Telegram.</p>${field('login', 'Логин', { val: login, max: 20, auto: 'username' })}<p class="err" role="alert"></p>${btn('send', 'Прислать код', 'primary')}${btn('back', 'Назад', 'ghost')}`,
      { back: toLogin, send: b => { login = val('login'); if (!login) return w.err('Введите логин'); w.run(b, 'Отправляем…', async () => { await KuCloud.account({ action: 'forgot', login }); code(); }); } });
    const code = () => w.show('Код и новый пароль', `${note(`Если логин «${esc(login)}» есть на сайте и к нему привязан Telegram, код уже там. Он действует 10 минут.`, '', 'plane')}${codeField('Код из Telegram')}${field('new', 'Новый пароль, не короче 8 знаков', { pass: true, auto: 'new-password' })}<p class="err" role="alert"></p>${btn('save', 'Сохранить пароль', 'primary')}
      <div class="links">${btn('more', 'Прислать ещё раз', 'ghost sm')}${btn('help', 'Код не пришёл', 'ghost sm')}</div><p class="muted small" id="tg-help" hidden>Проверьте логин и чат с ботом. Если Telegram не привязан, новый пароль выдаст администратор.</p>`,
      { help: () => { $('tg-help').hidden = false; }, more: b => w.run(b, 'Отправляем…', async () => { await KuCloud.account({ action: 'forgot', login }); toast('Если логин верный, новый код уже в Telegram', 'ok'); }),
        save: b => {
          const c = val('code').replace(/\D/g, ''), p = $('tg-new').value;
          if (c.length !== 6) return w.err('Введите 6 цифр из Telegram'); if (p.length < 8) return w.err('Пароль — не короче 8 знаков');
          w.run(b, 'Сохраняем…', async () => { await KuCloud.account({ action: 'reset', login, code: c, password: p }); ready(p); });
        } }, true);
    const ready = p => w.show('', done('Пароль изменён', 'На других устройствах нужно войти заново.', `<p class="err" role="alert"></p>${btn('enter', 'Войти', 'primary')}`), { enter: b => w.run(b, 'Входим…', async () => { const u = await KuCloud.login(login, p); w.close(); toast(`С возвращением, ${userLabel(u)}!`, 'ok'); go(page); Saves.sync(); }) });
    if (api.on === false) w.show('Забыли пароль', `<p class="muted">Попросите администратора выдать новый: сейчас пароль через Telegram не восстановить.</p>${btn('back', 'Понятно', 'primary')}`, { back: toLogin }); else ask();
  };

  /* ── Смена и привязка по желанию ── */
  const linkSelf = (title, intro, okText) => { const w = modal('gate2'); linkStep(w, { title, intro, x: true, ok: () => { redraw(); if (page === 'admin' && adminTab === 'telegram') renderAdmin(); w.show('', done(okText, 'Коды для пароля, приглашения и напоминания приходят в этот чат.', btn('x', 'Хорошо', 'primary'))); } }); };
  const newLink = () => linkSelf('Теперь новый Telegram', '<p class="muted">Откройте бота с того Telegram, который хотите привязать. Прежний отвяжется сам.</p>', 'Telegram сменён');
  async function change() {
    const w = modal();
    const code = () => w.show('Сменить Telegram', `<p class="muted">Прислали код в прежний чат с ботом. Так мы проверяем, что это вы.</p>${codeField('Код из прежнего чата')}<p class="err" role="alert"></p>${btn('go', 'Продолжить', 'primary')}${btn('lost', 'Прежнего Telegram больше нет', 'ghost')}`,
      { lost, go: b => w.run(b, 'Проверяем…', async () => { const r = await KuCloud.rpc('telegram_change', { p_code: val('code') }); if (!r.ok) throw new Error(r.error); w.close(); newLink(); }) }, true);
    const lost = () => w.show('Прежнего Telegram нет', `<p class="muted">Введите пароль, и просьба уйдёт администратору. Он убедится, что это вы, и разрешит привязать новый.</p>${field('pass', 'Пароль', { pass: true, auto: 'current-password' })}${field('why', 'Что случилось', { ph: 'Например, сменился номер', max: 200 })}<p class="err" role="alert"></p>${btn('send', 'Отправить администратору', 'primary')}${btn('back', 'Назад', 'ghost')}`,
      { back: start, send: b => w.run(b, 'Отправляем…', async () => {
        await KuCloud.account({ action: 'tg-request', password: $('tg-pass').value, why: val('why') }); redraw();
        w.show('Просьба отправлена', `${note('Ждём решения администратора. Пока играйте как обычно: на этом устройстве вы не выйдете.', 'good', 'check')}<p class="muted">Когда разрешат, в профиле появится кнопка привязки нового Telegram. Если телефон потерян, смените и пароль.</p>${btn('x', 'Хорошо', 'primary')}`);
      }) }, true);
    async function start() {
      w.show('Сменить Telegram', '<div class="spin"></div>', {}, true);
      try { await KuCloud.account({ action: 'tg-code' }); if (w.live) code(); }
      catch (e) { if (w.live) w.show('Сменить Telegram', `${note(esc(e.message), 'bad')}${btn('have', 'Код уже есть', 'primary')}${btn('lost', 'Прежнего Telegram больше нет', 'ghost')}`, { lost, have: code }, true); }
    }
    start();
  }

  /* ── Блоки для «Профиля» и «Настроек» ── */
  /** Блок сам берёт данные и перерисовывается; пока идёт запрос, на экране прежнее. */
  function block(host, html, on) {
    host.classList.add('tg');
    const b = { host, async draw() {
      if (!KuCloud.user) { host.innerHTML = ''; return; }
      try { b.s = await state(); if (host.isConnected) host.innerHTML = html(b.s); } catch { if (!b.s) host.innerHTML = ''; }
    } };
    blocks = blocks.filter(x => x.host.isConnected && x.host !== host); blocks.push(b);
    host.onclick = e => { const t = e.target.closest('[data-t]'); if (t && b.s) on(t.dataset.t, b, t); };
    b.draw(); return host;
  }
  api.profileBlock = host => block(host, s => {
    if (!s.on && !s.linked) return '';
    const card = (cls, title, small, st, body) => `<div class="panel"><h3>Telegram</h3><div class="head"><span class="pl ${cls}">${icon('plane')}</span><div><b>${title}</b><small>${small}</small></div>${st}</div>${body}</div>`;
    if (!s.linked) return card('', 'Не привязан', s.exempt ? 'Вам разрешён вход без него' : 'Сюда придут коды и приглашения', '<span class="st off">Нет</span>', `<p class="muted">Через Telegram возвращают забытый пароль, приходят приглашения в игру и напоминания.</p><div class="btns">${btn('link', icon('plane') + 'Привязать Telegram', 'primary')}</div>`);
    return card(s.active ? 'ok' : 'no', esc(s.name || 'Telegram'), 'Привязан ' + formatRelative(new Date(s.at)), `<span class="st ${s.works && s.active ? 'good' : 'bad'}">${!s.works ? 'Бот не отвечает' : s.active ? 'Работает' : 'Бот остановлен'}</span>`,
      (s.active ? '<p class="muted">Сюда приходят коды для пароля, приглашения и напоминания.</p>' : note(`Вы остановили бота, поэтому сообщения не приходят. Откройте <a href="https://t.me/${esc(s.bot)}" target="_blank" rel="noopener">@${esc(s.bot)}</a> и нажмите «Начать».`, 'bad'))
      + (s.request === 'wait' ? note('Просьба сменить Telegram отправлена. Ждём решения администратора.') : s.request === 'ok' ? note('<b>Администратор разрешил сменить Telegram.</b>', 'good', 'check') : '')
      + `<div class="btns">${s.request === 'ok' ? btn('new', 'Привязать новый Telegram', 'primary') : btn('change', 'Сменить Telegram')}</div>`);
  }, act => { if (act === 'link') linkSelf('Привязать Telegram', '<p class="muted">Один раз откройте бота и подтвердите, что это вы.</p>', 'Telegram привязан'); if (act === 'new') newLink(); if (act === 'change') change(); });

  const APPS = [['diary', '📔', 'Мой дневник', 'Задачи: только название и срок'], ['finance', '💰', 'Мой учёт', 'Обслуживание машины по пробегу'], ['net', '', 'Игры по сети', 'Приглашения в игру'], ['chat', '', 'Чат', 'Личные сообщения, отправленные с уведомлением'], ['visits', '👀', 'Просмотры резюме и визитки', 'Каждый визит. Заявки приходят всегда']];
  const sw = (act, ic, t, s, on, off) => `<button type="button" class="sw" role="switch" aria-checked="${!!on}" data-t="${act}" ${off ? 'disabled' : ''}><em>${ic}</em><span><b>${t}</b><small>${s}</small></span><i></i></button>`;
  const hours = (id, v) => `<select data-hour="${id}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v ? ' selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select>`;
  api.notifyBlock = host => {
    const save = async (b, change, args) => {
      const was = { ...b.s }; Object.assign(b.s, change); host.innerHTML = html(b.s);
      try { await KuCloud.rpc('telegram_prefs', args); } catch (e) { b.s = was; host.innerHTML = html(was); toast(e.message, 'err'); }
    };
    const html = s => !s.linked ? (s.on ? `<div class="panel"><h3>Сообщения в Telegram</h3><p class="muted">Привяжите Telegram в профиле, и здесь можно будет выбрать, что присылать.</p></div>` : '')
      : `${s.stopped ? note(`<b>Напоминания выключены командой /stop.</b> Коды для пароля приходят всё равно.<br>${btn('start', 'Включить снова', 'sm')}`, '', 'bell') : ''}
      <div class="panel"><h3>Что присылать в Telegram</h3><div>${APPS.filter(a => a[0] === 'visits' ? isAdmin() : ['net', 'chat'].includes(a[0]) || canPlay(a[0])).map(a => sw('app:' + a[0], a[1] || icon(a[0]), a[2], a[3], !s.off.includes(a[0]) && !s.stopped, s.stopped)).join('')}</div></div>
      <div class="panel"><h3>Тихие часы</h3><div>${sw('quiet', icon('clock'), 'Не беспокоить ночью', 'Напоминания придут одним сообщением утром', s.quiet)}</div>${s.quiet ? `<div class="times"><label class="field"><span>С</span>${hours('from', s.from)}</label><label class="field"><span>До</span>${hours('to', s.to)}</label></div>` : ''}
        <p class="muted small">Время Бишкека. Приглашения в тихие часы не отправляем. Задача, которой вы сами назначили время, приходит всегда, и коды для пароля тоже.</p></div>`;
    block(host, html, (act, b) => {
      if (act === 'start') save(b, { stopped: false }, { p_stopped: false });
      if (act === 'quiet') save(b, { quiet: !b.s.quiet }, { p_quiet: !b.s.quiet });
      if (act.startsWith('app:')) { const id = act.slice(4), off = b.s.off.includes(id) ? b.s.off.filter(x => x !== id) : [...b.s.off, id]; save(b, { off }, { p_off: off }); }
    });
    host.onchange = e => { const k = e.target.dataset.hour, b = blocks.find(x => x.host === host); if (k && b) save(b, { [k]: +e.target.value }, { ['p_' + k]: +e.target.value }); };
    return host;
  };

  /* ── «Управление» → «Telegram» ── */
  let find = '', people = [], peopleNo = 0, replacing = false;
  const when = t => t ? formatRelative(new Date(t)) : 'ещё не было';
  const line = (a, b) => `<div class="line"><span>${a}</span><span>${b}</span></div>`;
  const person = (p, small, btns, badge = '') => `<div class="user-row"><span class="avatar">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b>${badge}<small>${small}</small></div><div class="btns">${btns}</div></div>`;
  function adminHtml(a) {
    const down = a.status !== 'off' && !a.works, form = `<ol class="steps"><li><span>Откройте в Telegram чат с @BotFather и отправьте ему /newbot.</span></li><li><span>Придумайте боту имя. BotFather пришлёт длинный токен.</span></li><li><span>Скопируйте токен и вставьте сюда.</span></li></ol>
      ${field('token', 'Токен бота', { pass: true, ph: '123456789:AA…', max: 200 }).replace(/<button type="button" class="icon-btn sm" data-t="eye"[\s\S]*?<\/button>/, '')}
      <p class="muted small">Токен как пароль: кто его знает, тот управляет ботом. После сохранения его больше не увидит никто, даже вы.</p><div id="tg-bad" role="alert"></div>`;
    if (a.status === 'off' || replacing) return `<div class="tg"><div class="panel"><div class="head"><span class="pl">${icon('plane')}</span><div><b>${replacing ? 'Новый токен' : 'Telegram-бот'}</b><small>${replacing ? 'Прежний перестанет действовать' : 'Один бот на весь сайт'}</small></div>${replacing ? '' : '<span class="st off">Не подключён</span>'}</div>
      ${replacing ? '' : '<p class="muted">Через бота люди восстанавливают пароль, получают приглашения в игру и напоминания, а вам приходят сообщения о новых игроках.</p>'}${form}
      <div class="btns">${btn('connect', 'Проверить и подключить', 'primary')}${replacing ? btn('keep', 'Отмена', 'ghost') : ''}</div>
      ${replacing ? note('Если это другой бот, каждому нужно один раз открыть его и нажать «Начать», иначе сообщения не дойдут. Вход при этом не закроется.') : note('Сразу после подключения Telegram станет обязательным: без него игроки не войдут. Вас это не касается, вход администратора всегда открыт.')}</div></div>`;
    return `<div class="tg"><div class="panel"><div class="head"><span class="pl ${down ? 'no' : 'ok'}">${icon('plane')}</span><div><b>@${esc(a.bot)}</b><small>${esc(a.title || 'Бот сайта')}</small></div><span class="st ${down ? 'bad' : 'good'}">${down ? 'Не отвечает' : 'Подключён'}</span></div>
        ${down ? note(`<b>Бот не отвечает с ${formatTs(a.down)}.</b> ${esc(a.error || 'Рассылка по расписанию не работает')}. Пока связи нет, люди входят только по паролю, а сообщения ждут в очереди.`, 'bad') : ''}
        <div>${line('Последняя отправка', when(a.sent))}${line('Ждут отправки', a.queue || 'нет')}${line('Ошибки за сутки', a.bad ? `<b class="bad">${a.bad}</b>` : 'нет')}${line('Привязали Telegram', `${a.linked} из ${a.players}`)}${line('Токен', 'сохранён, скрыт')}</div>
        <div class="btns">${down ? '' : btn('test', 'Отправить проверку себе', 'sm')}${btn('replace', down ? 'Вставить новый токен' : 'Заменить токен', 'sm' + (down ? ' primary' : ''))}${btn('off', 'Отключить бота', 'sm danger')}</div></div>
      <div class="panel"><h3>Ваш Telegram</h3>${a.mine ? `<div class="head"><span class="avatar">${esc(initials(a.mine.name))}</span><div><b>${esc(a.mine.name)}</b><small>${a.mine.active ? 'Привязан. Сюда приходят сообщения о новых игроках.' : 'Вы остановили бота. Откройте чат с ним и нажмите «Начать».'}</small></div></div>`
        : `<p class="muted">Привяжите себя, чтобы получать сообщения о новых игроках и просьбах. Войти вы сможете и без этого.</p><div class="btns">${btn('self', icon('plane') + 'Привязать себя', 'primary')}</div>`}</div>
      ${a.requests.length ? `<div class="panel"><h3>Просит сменить Telegram</h3><div>${a.requests.map(r => person(r, `${esc(r.login)} · прежнего чата нет, пароль введён верно · ${when(r.at)}${r.why ? `<br>«${esc(r.why)}»` : ''}`, btn('yes:' + r.id, 'Разрешить', 'sm primary') + btn('no:' + r.id, 'Отказать', 'sm'))).join('')}</div><p class="muted small">Сначала убедитесь, что это тот самый человек: позвоните или спросите лично.</p></div>` : ''}
      <div class="panel"><h3>Без Telegram <span class="muted">${a.left ? (a.works ? 'не войдут: ' : 'ещё не привязали: ') + a.left : 'все могут войти'}</span></h3><p class="muted small">У кого Telegram нет совсем, тому сделайте исключение: вход останется по логину и паролю.</p>
        <input class="inp" id="tg-find" type="search" placeholder="Имя или логин" aria-label="Найти человека" autocomplete="off" value="${esc(find)}"><div id="tg-people"></div></div>
      <details class="panel"><summary>Очередь и ошибки</summary><div>${a.queue ? line('Ждут отправки', a.queue) : ''}${a.issues.map(i => line(esc(i.name), `${esc(i.text)} · ${when(i.at)}`)).join('') || '<p class="muted">Ошибок за неделю не было.</p>'}</div></details></div>`;
  }
  async function loadPeople() {
    const no = ++peopleNo; let r;
    try { r = await KuCloud.rpc('admin_telegram_people', { p_find: find }); } catch { return; }
    if (no !== peopleNo || !$('tg-people')) return;
    people = r;
    $('tg-people').innerHTML = r.map(p => person(p, `${esc(p.login)} · ${p.exempt ? 'входит без Telegram' : p.asked ? 'просит сделать исключение' : p.seen ? 'видел(а) просьбу привязать' : 'ещё не заходил(а) после подключения бота'}`, btn((p.exempt ? 'ban:' : 'let:') + p.id, p.exempt ? 'Убрать исключение' : 'Сделать исключение', 'sm' + (p.asked ? ' primary' : '')), p.exempt ? ' <span class="badge">исключение</span>' : '')).join('') || '<p class="muted">Никого не нашлось</p>';
  }
  api.admin = async () => {
    const bar = $('admin-tabs'), tab = bar.querySelector('.on'); bar.scrollLeft = tab.offsetLeft - bar.offsetLeft - 40;      // вкладка видна и на узком экране
    await adminShow('telegram', () => KuCloud.rpc('admin_telegram'), adminHtml);
    if (!$('tg-people')) return;
    let t; $('tg-find').oninput = e => { find = e.target.value; clearTimeout(t); t = setTimeout(loadPeople, 300); }; loadPeople();
  };
  async function adminAct(b) {
    const [act, id] = b.dataset.t.split(':'), was = b.innerHTML;
    if (act === 'replace') { replacing = true; return renderAdmin(); }
    if (act === 'keep') { replacing = false; return renderAdmin(); }
    if (act === 'self') return linkSelf('Привязать себя', '<p class="muted">Сюда будут приходить сообщения о новых игроках и просьбах.</p>', 'Telegram привязан');
    if (act === 'off' && !await ask({ title: 'Отключить бота?', text: 'Остановятся напоминания, приглашения в Telegram и восстановление пароля.\nИгроки снова будут входить только по паролю. Привязки сохранятся: подключите того же бота, и всё продолжит работать.', ok: 'Отключить', danger: true })) return;
    b.disabled = true;
    try {
      if (act === 'connect') {
        const token = $('tg-token').value.trim(); b.textContent = 'Проверяем…'; $('tg-bad').innerHTML = '';
        try { const r = await KuCloud.telegram({ action: 'connect', token }); replacing = false; toast(`Бот @${r.bot} подключён`, 'ok'); }
        catch (e) { $('tg-token').value = ''; $('tg-bad').innerHTML = note(esc(e.message), 'bad'); return; }
      }
      if (act === 'off') { await KuCloud.telegram({ action: 'disconnect' }); toast('Бот отключён', 'ok'); }
      if (act === 'test') { await KuCloud.telegram({ action: 'test' }); toast('Сообщение отправлено, проверьте чат с ботом', 'ok'); }
      if (act === 'let' || act === 'ban') { await KuCloud.rpc('admin_telegram_exempt', { p_id: id, p_on: act === 'let' }); toast(act === 'let' ? 'Теперь можно войти без Telegram' : 'Telegram снова обязателен', 'ok'); }
      if (act === 'yes' || act === 'no') { await KuCloud.rpc('admin_telegram_decide', { p_id: id, p_yes: act === 'yes' }); toast(act === 'yes' ? 'Можно привязать новый Telegram' : 'Просьба отклонена', 'ok'); }
      renderAdmin();
    } catch (e) { toast(e.message, 'err'); }
    finally { if (b.isConnected) { b.disabled = false; b.innerHTML = was; } }
  }
  $('admin-body').addEventListener('click', e => { const b = e.target.closest('.tg [data-t]'); if (b && adminTab === 'telegram') adminAct(b); });
  return api;
})();
