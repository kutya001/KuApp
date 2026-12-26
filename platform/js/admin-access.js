'use strict';
/* Управление → Доступ: таблица «кто × что». Сверху общие правила, ниже игроки; личная отметка важнее правила. */
const AdminAccess = (() => {
  const RULES = { guest: 'Без регистрации', user: 'С регистрацией' }, PAGE = 50;
  let rules = {}, rows = [], total = 0, players = 0, find = '', own = false, from = 0, wait = 0, req = 0, sending = Promise.resolve(), sheet = null;
  const apps = () => fullCatalog.flatMap(c => c.games), byId = k => rows.find(r => r.id === k), nameOf = u => u.name || u.login || u.id;
  const rule = (k, a) => !!rules[a]?.[k];
  const can = (k, a) => { if (RULES[k]) return rule(k, a); const u = byId(k); return u.admin || (u.own[a] ?? rule('user', a)); };
  const tick = (on, mine) => on ? icon('check') : mine ? icon('close') : '';

  /* ── Таблица ── */
  function cell(k, a, title, off) {
    const on = can(k, a.id), mine = !RULES[k] && a.id in byId(k).own && !off;
    return `<button class="cell ${on ? 'yes' : 'no'}${mine ? ' own' : ''}" data-cell="${esc(k)}" data-a="${esc(a.id)}"${off ? ' disabled' : ''} aria-label="${esc(title)}, ${esc(a.name)}: ${on ? 'открыто' : 'закрыто'}${mine ? ' лично' : ''}"><i>${tick(on, mine)}</i></button>`;
  }
  function table() {
    const list = apps(), first = new Set(fullCatalog.map(c => c.games[0].id)), td = (a, h) => `<td${first.has(a.id) ? ' class="first"' : ''}>${h}</td>`;
    const row = (k, title, small, cls, av, off) => `<tr${cls}><th scope="row" class="nm"><button data-row="${esc(k)}">${av}<span class="t"><b>${esc(title)}</b><small>${small}</small></span></button></th>${list.map(a => td(a, cell(k, a, title, off))).join('')}</tr>`;
    return `<table><thead><tr class="cat"><th class="nm"></th>${fullCatalog.map(c => `<th colspan="${c.games.length}"><span>${esc(catLabel(c))}</span></th>`).join('')}</tr>
      <tr class="app"><th class="nm">Пользователь</th>${list.map(a => `<th${first.has(a.id) ? ' class="first"' : ''}><button data-app="${esc(a.id)}" title="${esc(a.name)}"><b>${esc(a.name)}</b><i>${esc(a.icon || '🎮')}</i></button></th>`).join('')}</tr></thead><tbody>
      ${Object.keys(RULES).map((k, i) => row(k, RULES[k], `открыто ${list.filter(a => rule(k, a.id)).length} из ${list.length}`, ` class="def d${i + 1}"`, '')).join('')}
      ${rows.map(u => { const n = list.filter(a => a.id in u.own).length;
        return row(u.id, nameOf(u), u.admin ? 'всегда всё' : u.blocked ? 'заблокирован' : n ? 'личных: ' + n : 'как у всех', '', `<span class="avatar">${esc(initials(nameOf(u)))}</span>`, u.admin); }).join('')}</tbody></table>`
      + (rows.length ? '' : '<p class="muted acc-none">Никого не нашлось</p>');
  }
  const mark = (cls, text) => `<span><span class="cell ${cls}"><i>${tick(cls.startsWith('yes'), cls.endsWith('own'))}</i></span>${text}</span>`;
  function draw() {
    const box = $('acc-list'); if (!box) return;
    const old = box.querySelector('.acc'), at = old && [old.scrollLeft, old.scrollTop], f = document.activeElement?.dataset || {};
    const fresh = apps().filter(a => !rules[a.id]);
    box.innerHTML = `${fresh.length ? `<p class="acc-new">Новое: ${fresh.map(a => esc(a.name)).join(', ')}. Пока это видите только вы. Откройте в строках «Без регистрации» и «С регистрацией».</p>` : ''}
      <div class="acc" tabindex="0" role="region" aria-label="Доступ к играм и приложениям">${table()}</div>
      ${total > PAGE ? `<div class="btns acc-pages">${from ? '<button class="btn sm" data-page="-1">Назад</button>' : ''}${from + rows.length < total ? '<button class="btn sm" data-page="1">Дальше</button>' : ''}<span class="muted small">Найдено: ${fmt(total)}</span></div>` : ''}`;
    const acc = box.querySelector('.acc'); if (at) [acc.scrollLeft, acc.scrollTop] = at;
    if (f.cell) [...acc.querySelectorAll('.cell')].find(b => b.dataset.cell === f.cell && b.dataset.a === f.a)?.focus({ preventScroll: true });
  }
  function render() {
    $('admin-body').innerHTML = `<div class="tbl-tools acc-tools"><input class="inp" id="acc-find" type="search" placeholder="Имя или логин" value="${esc(find)}" aria-label="Найти пользователя">
        <button class="chip" id="acc-own" aria-pressed="${own}">С личным доступом</button></div>
      <div class="acc-leg">${mark('yes', 'открыто')}${mark('no', 'закрыто')}${mark('yes own', 'открыто лично')}${mark('no own', 'закрыто лично')}</div><div id="acc-list"><div class="spin"></div></div>`;
    return load();
  }
  async function load() {
    const mine = ++req;
    try {
      const d = await sending.then(() => KuCloud.rpc('admin_access', { p_find: find, p_own: own, p_offset: from }));
      if (mine !== req) return;
      ({ rules, rows, total, players } = d); draw();
    } catch (e) { if (mine === req && $('acc-list')) $('acc-list').innerHTML = errorState(e, 'AdminAccess.load'); }
  }

  /* ── Изменения: сразу на экране, затем в базе; не принято — таблица перечитывается ── */
  function put([k, a, v]) {
    if (RULES[k]) { (rules[a] ||= { guest: false, user: false })[k] = v; return; }
    const u = byId(k); if (!u) return;
    if (v === null) delete u.own[a]; else u.own[a] = v;
  }
  const was = ([k, a]) => [k, a, RULES[k] ? rule(k, a) : byId(k)?.own[a] ?? null];
  function save(items, text, undo) {
    const back = items.map(was);
    items.forEach(put);
    sending = sending.then(() => KuCloud.rpc('admin_access_set', { p_items: items.map(([who, app, open]) => ({ who, app, open })) }))
      .then(() => { if (text) say(text, undo && (() => save(back, 'Отменено'))); }, e => { toast(e.message, 'err'); setTimeout(() => load().then(() => sheet?.())); });
    draw(); sheet?.();
    return sending;
  }
  function say(text, undo) {
    toast(text, 'ok');
    if (!undo) return;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Отменить';
    b.onclick = () => { $('toast').className = 'toast'; undo(); };
    $('toast').append(b);
  }
  /** Нажатие на ячейку игрока: как у всех → наоборот лично → лично как в правиле → как у всех. */
  function tap(k, a) {
    const g = appName(a);
    if (RULES[k]) { const v = !rule(k, a); return save([[k, a, v]], `${g}: ${v ? 'открыто' : 'закрыто'}, ${RULES[k].toLowerCase()}`, true); }
    const u = byId(k), v = u.own[a], all = rule('user', a), next = v === undefined ? !all : v !== all ? all : null;
    save([[k, a, next]], `${nameOf(u)}, ${g}: ${next === null ? 'как у всех' : next ? 'открыто лично' : 'закрыто лично'}`, true);
  }

  /* ── Окна: один человек, одно приложение ── */
  function tri(k, a, v) {
    const b = (s, cls, text, ic) => `<button type="button" class="${cls}" data-s="${s}" data-k="${esc(k)}" data-a="${esc(a)}" aria-pressed="${String(v) === s}" aria-label="${text}"><span class="tx">${text}</span>${ic ? `<span class="ic">${icon(ic)}</span>` : ''}</button>`;
    return `<div class="tri${RULES[k] ? ' two' : ''}" role="group">${RULES[k] ? '' : b('null', '', 'Как у всех')}${b('true', 'y', 'Открыто', 'check')}${b('false', 'n', 'Закрыто', 'close')}</div>`;
  }
  function rowSheet(k) {
    const u = byId(k), n = u ? Object.keys(u.own).filter(a => appMeta[a]).length : 0;
    const note = u?.admin ? 'Администратору всегда доступно всё.' : k === 'guest' ? 'Что открыто тем, кто зашёл без аккаунта.' : k === 'user' ? 'Что открыто каждому после регистрации. Личные отличия это правило не меняет.' : n ? `Личных отличий: ${n}. Остальное как у всех.` : 'Всё как у всех.';
    return `<h2>${esc(RULES[k] || nameOf(u))}</h2><p>${note}</p><div class="btns"><button type="button" class="btn sm" data-see="${esc(k)}">Посмотреть меню</button>${n && !u.admin ? `<button type="button" class="btn sm" data-reset="${esc(k)}">Сделать как у всех</button>` : ''}</div>`
      + (u?.admin ? '' : fullCatalog.map((c, i) => `<section class="gr"><header><h3>${esc(catLabel(c))}</h3><button type="button" class="btn sm" data-all="true" data-k="${esc(k)}" data-g="${i}">Открыть все</button><button type="button" class="btn sm" data-all="false" data-k="${esc(k)}" data-g="${i}">Закрыть все</button></header>
        ${c.games.map(a => `<div class="ln"><em>${esc(a.icon || '🎮')}</em><span>${esc(a.name)}</span>${tri(k, a.id, RULES[k] ? rule(k, a.id) : u.own[a.id] ?? null)}</div>`).join('')}</section>`).join(''));
  }
  function appSheet(a, d) {
    const g = appMeta[a];
    return `<h2>${esc(g.icon || '')} ${esc(g.name)}</h2><p>${rules[a] ? '' : 'Новое: пока видите только вы. '}${d ? `Доступно ${fmt(d.can)} из ${fmt(d.players)} пользователей.` : ' '}</p>
      <section class="gr"><header><h3>По умолчанию</h3></header>${Object.keys(RULES).map(k => `<div class="ln"><span>${RULES[k]}</span>${tri(k, a, rule(k, a))}</div>`).join('')}</section>
      <section class="gr"><header><h3>Личный доступ</h3></header>${!d ? '<div class="spin"></div>' : d.rows.map(u => `<div class="ln"><span>${esc(u.name || u.id)}</span>${tri(u.id, a, u.open)}</div>`).join('') || '<p class="muted small">Ни у кого: всё решают правила выше. Чтобы открыть одному человеку, нажмите ячейку в его строке.</p>'}</section>`;
  }
  function openSheet(html, more) {
    const d = document.createElement('dialog'); d.className = 'dlg acc-d'; let info = null;
    const paint = () => { const y = d.scrollTop, f = document.activeElement?.dataset || {};
      d.innerHTML = `<button type="button" class="icon-btn sm dlg-x" data-x aria-label="Закрыть">${icon('close')}</button>` + html(info); d.scrollTop = y;
      if (f.s) [...d.querySelectorAll('[data-s]')].find(b => b.dataset.s === f.s && b.dataset.k === f.k && b.dataset.a === f.a)?.focus({ preventScroll: true }); };
    const fill = async () => { if (!more) return; try { info = await sending.then(more); if (d.open) paint(); } catch (e) { toast(e.message, 'err'); } };
    sheet = () => { paint(); fill(); };
    d.addEventListener('click', e => {
      const b = e.target.closest('button'), t = b?.dataset;
      if (!b) { if (e.target === d) d.close(); return; }
      if ('x' in t) d.close();
      else if (t.s) { const u = info?.rows.find(r => r.id === t.k), v = JSON.parse(t.s); if (u) u.open = v; save([[t.k, t.a, v]]); }
      else if (t.all) save(fullCatalog[t.g].games.map(a => [t.k, a.id, t.all === 'true']));
      else if (t.reset) save(Object.keys(byId(t.reset).own).map(a => [t.reset, a, null]));
      else if (t.see) { d.close(); look(t.see); }
    });
    d.addEventListener('close', () => { d.remove(); sheet = null; });
    document.body.append(d); paint(); d.showModal(); d.scrollTop = 0; fill();
  }
  /** Меню глазами гостя, нового пользователя или игрока. */
  function look(k) {
    const ids = apps().map(a => a.id);
    Access.look({ name: RULES[k] || nameOf(byId(k)), guest: k === 'guest', open: new Set(ids.filter(a => can(k, a))), later: new Set(k === 'guest' ? ids.filter(a => !can(k, a) && rule('user', a)) : []) });
  }

  $('tab-admin').addEventListener('click', e => {
    const b = e.target.closest('button'), t = b?.dataset;
    if (!b || adminTab !== 'access') return;
    if (b.id === 'acc-own') { own = !own; from = 0; b.setAttribute('aria-pressed', own); load(); }
    else if (t.cell) tap(t.cell, t.a);
    else if (t.row) openSheet(() => rowSheet(t.row));
    else if (t.app) openSheet(d => appSheet(t.app, d), () => KuCloud.rpc('admin_access_app', { p_app: t.app }));
    else if (t.page) { from = Math.max(0, from + t.page * PAGE); load(); }
  });
  $('tab-admin').addEventListener('input', e => { if (e.target.id === 'acc-find') { find = e.target.value; from = 0; clearTimeout(wait); wait = setTimeout(load, 250); } });
  return { render, load };
})();
