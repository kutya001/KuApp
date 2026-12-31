'use strict';
/* Управление → Доступ. Два вида: таблица «кто × что» и список приложений с переключателями. Сверху общие правила, ниже игроки; личная отметка важнее правила.
 * Ребёнок (kid) живёт по своему списку: own[app] = true — открыто, нет отметки — закрыто, общие правила на него не действуют. */
const AdminAccess = (() => {
  const RULES = { guest: 'Без регистрации', user: 'С регистрацией' }, PAGE = 50;
  let rules = {}, rows = [], total = 0, players = 0, find = '', own = false, from = 0, wait = 0, req = 0, sending = Promise.resolve(), sheet = null, guest = null, first = [], seen = [];
  let view = store.get('kuapp_admin_view') || (admWide.matches ? 'table' : 'apps');
  const ADULT = ['finance', 'company', 'diary', 'marketplace'];                       // то же в базе: private.kid_adult
  const apps = () => fullCatalog.flatMap(c => c.games), byId = k => guest?.id === k ? guest : rows.find(r => r.id === k) || seen.find(r => r.id === k), nameOf = u => u.name || u.login || u.id;
  const rule = (k, a) => !!rules[a]?.[k];
  const can = (k, a) => { if (RULES[k]) return rule(k, a); const u = byId(k); return u.admin || (u.kid ? !!u.own[a] : u.own[a] ?? rule('user', a)); };
  const tick = (on, mine) => on ? icon('check') : mine ? icon('close') : '';

  /* ── Таблица ── */
  function cell(k, a, title, off) {
    const on = can(k, a.id), mine = !RULES[k] && !byId(k).kid && a.id in byId(k).own && !off;
    return `<button class="cell ${on ? 'yes' : 'no'}${mine ? ' own' : ''}" data-cell="${esc(k)}" data-a="${esc(a.id)}"${off ? ' disabled' : ''} aria-label="${esc(title)}, ${esc(a.name)}: ${on ? 'открыто' : 'закрыто'}${mine ? ' лично' : ''}"><i>${tick(on, mine)}</i></button>`;
  }
  function table() {
    const list = apps(), first = new Set(fullCatalog.map(c => c.games[0].id)), td = (a, h) => `<td${first.has(a.id) ? ' class="first"' : ''}>${h}</td>`;
    const row = (k, title, small, cls, av, off) => `<tr${cls}><th scope="row" class="nm"><button data-row="${esc(k)}">${av}<span class="t"><b>${esc(title)}</b><small>${small}</small></span></button></th>${list.map(a => td(a, cell(k, a, title, off))).join('')}</tr>`;
    return `<table><thead><tr class="cat"><th class="nm"></th>${fullCatalog.map(c => `<th colspan="${c.games.length}"><span>${esc(catLabel(c))}</span></th>`).join('')}</tr>
      <tr class="app"><th class="nm">Пользователь</th>${list.map(a => `<th${first.has(a.id) ? ' class="first"' : ''}><button data-app="${esc(a.id)}" title="${esc(a.name)}"><b>${esc(a.name)}</b><i>${esc(a.icon || '🎮')}</i></button></th>`).join('')}</tr></thead><tbody>
      ${Object.keys(RULES).map((k, i) => row(k, RULES[k], `открыто ${list.filter(a => rule(k, a.id)).length} из ${list.length}`, ` class="def d${i + 1}"`, '')).join('')}
      ${rows.map(u => { const n = list.filter(a => a.id in u.own).length;
        return row(u.id, nameOf(u), u.admin ? 'всегда всё' : u.blocked ? 'заблокирован' : u.kid ? `ребёнок · открыто ${n}` : n ? 'личных: ' + n : 'как у всех', '', `<span class="avatar">${esc(initials(nameOf(u)))}</span>`, u.admin); }).join('')}</tbody></table>`
      + (rows.length ? '' : '<p class="muted acc-none">Никого не нашлось</p>');
  }
  const mark = (cls, text) => `<span><span class="cell ${cls}"><i>${tick(cls.startsWith('yes'), cls.endsWith('own'))}</i></span>${text}</span>`;
  function draw() {
    const box = $('acc-list'); if (!box) return;
    const old = box.querySelector('.acc'), at = old && [old.scrollLeft, old.scrollTop], f = document.activeElement?.dataset || {};
    const fresh = apps().filter(a => !rules[a.id]), few = view === 'table' ? fresh.length : 5;
    box.innerHTML = `${fresh.length ? `<p class="acc-new">Новое: ${fresh.slice(0, few).map(a => esc(a.name)).join(', ')}${fresh.length > few ? ` и ещё ${fresh.length - few}` : ''}. Пока это видите только вы.</p>` : ''}
      ${view === 'apps' ? appList() : `<div class="acc" tabindex="0" role="region" aria-label="Доступ к играм и приложениям">${table()}</div>`}
      ${view === 'table' && total > PAGE ? `<div class="btns acc-pages">${from ? '<button class="btn sm" data-page="-1">Назад</button>' : ''}${from + rows.length < total ? '<button class="btn sm" data-page="1">Дальше</button>' : ''}<span class="muted small">Найдено: ${fmt(total)}</span></div>` : ''}`;
    const acc = box.querySelector('.acc'); if (!acc) { if (f.rule) box.querySelector(`[data-rule="${f.rule}"][data-a="${f.a}"]`)?.focus({ preventScroll: true }); return; }
    if (at) [acc.scrollLeft, acc.scrollTop] = at;
    if (f.cell) [...acc.querySelectorAll('.cell')].find(b => b.dataset.cell === f.cell && b.dataset.a === f.a)?.focus({ preventScroll: true });
  }
  /** Второй вид: приложения списком, у каждого два общих переключателя; нажатие на название — кто ещё. */
  function appList() {
    const q = find.trim().toLowerCase(), sw = (k, a) => `<button class="adm-tg" role="switch" aria-checked="${rule(k, a.id)}" data-rule="${k}" data-a="${esc(a.id)}" aria-label="${esc(a.name)}: ${RULES[k].toLowerCase()}"><i></i></button>`;
    const cats = fullCatalog.map(c => [c, c.games.filter(a => !q || a.name.toLowerCase().includes(q))]).filter(x => x[1].length);
    return cats.length ? `<div class="apl"><div class="apl-h"><span></span><small>Гостям</small><small>Игрокам</small></div>${cats.map(([c, l]) => `<section><h3>${esc(catLabel(c))}</h3>${l.map(a => `<div class="apl-r"><button class="nm" data-app="${esc(a.id)}"><em>${esc(a.icon || '🎮')}</em><b>${esc(a.name)}</b>${icon('go')}</button>${sw('guest', a)}${sw('user', a)}</div>`).join('')}</section>`).join('')}</div>` : '<p class="muted acc-none">Ничего не нашлось</p>';
  }
  function render() {
    const tab = view === 'table';
    $('admin-body').innerHTML = `<div class="seg acc-view"><button data-view="apps" class="${tab ? '' : 'on'}">По приложению</button><button data-view="table" class="${tab ? 'on' : ''}">Таблица</button></div>
      <div class="tbl-tools acc-tools"><input class="inp" id="acc-find" type="search" placeholder="${tab ? 'Имя или логин' : 'Название приложения'}" value="${esc(find)}" aria-label="${tab ? 'Найти пользователя' : 'Найти приложение'}">
        ${tab ? `<button class="chip" id="acc-own" aria-pressed="${own}">С личным доступом</button>` : ''}<button class="btn sm" id="acc-sets">Наборы</button></div>
      ${tab ? `<div class="acc-leg">${mark('yes', 'открыто')}${mark('no', 'закрыто')}${mark('yes own', 'открыто лично')}${mark('no own', 'закрыто лично')}</div>` : ''}<div id="acc-list"><div class="spin"></div></div>`;
    return load();
  }
  async function load() {
    const mine = ++req;
    try {
      const d = await sending.then(() => KuCloud.rpc('admin_access', view === 'table' ? { p_find: find, p_own: own, p_offset: from } : {}));
      if (mine !== req) return;
      ({ rules, rows, total, players, first } = d); draw();
    } catch (e) { if (mine === req && $('acc-list')) $('acc-list').innerHTML = errorState(e, 'AdminAccess.load'); }
  }

  /* ── Изменения: сразу на экране, затем в базе; не принято — таблица перечитывается ── */
  function put([k, a, v]) {
    if (!RULES[k] && byId(k)?.kid && !v) v = null;
    if (RULES[k]) { (rules[a] ||= { guest: false, user: false })[k] = v; return; }
    const u = byId(k); if (!u) return;
    if (v === null) delete u.own[a]; else u.own[a] = v;
  }
  const was = ([k, a]) => [k, a, RULES[k] ? rule(k, a) : byId(k)?.own[a] ?? null];
  function save(items, text, after, sure = false) {
    const back = items.map(was);
    items.forEach(put);
    sending = sending.then(() => KuCloud.rpc('admin_access_set', { p_items: items.map(([who, app, open]) => ({ who, app, open, sure })) }))
      .then(() => { if (text) say(text, () => save(back, '', after, true)); after?.(); }, e => { AdminUndo.fail(e); setTimeout(() => load().then(() => sheet?.())); after?.(); });
    draw(); sheet?.();
    return sending;
  }
  /** Взрослое приложение ребёнку: сначала вопрос. */
  const sureKid = (u, a) => ask({ title: `Открыть «${appName(a)}» ребёнку?`, text: `${nameOf(u)}: это приложение для взрослых.`, ok: 'Открыть', danger: true });
  async function saveOne(k, a, v, text) {
    const u = RULES[k] ? null : byId(k), adult = u?.kid && v && ADULT.includes(a) && !u.own[a];
    if (adult && !await sureKid(u, a)) { sheet?.(); return; }
    return save([[k, a, v]], text, guest?.after, adult);
  }
  function say(text, undo) {
    AdminUndo.set(text, undo); toast(text, 'ok');
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Отменить';
    b.onclick = () => { $('toast').className = 'toast'; AdminUndo.run(); };
    $('toast').append(b);
  }
  /** Нажатие на ячейку игрока: как у всех → наоборот лично → лично как в правиле → как у всех. */
  function tap(k, a) {
    const g = appName(a);
    if (RULES[k]) { const v = !rule(k, a); return save([[k, a, v]], `${g}: ${v ? 'открыто' : 'закрыто'}, ${RULES[k].toLowerCase()}`); }
    const u = byId(k); if (u.kid) return saveOne(k, a, u.own[a] ? null : true, `${nameOf(u)}, ${g}: ${u.own[a] ? 'закрыто' : 'открыто'}`);
    const v = u.own[a], all = rule('user', a), next = v === undefined ? !all : v !== all ? all : null;
    save([[k, a, next]], `${nameOf(u)}, ${g}: ${next === null ? 'как у всех' : next ? 'открыто лично' : 'закрыто лично'}`);
  }

  /* ── Окна: один человек, одно приложение ── */
  const two = k => RULES[k] || byId(k)?.kid;
  function tri(k, a, v) {
    if (byId(k)?.kid) v = !!v;
    const b = (s, cls, text, ic) => `<button type="button" class="${cls}" data-s="${s}" data-k="${esc(k)}" data-a="${esc(a)}" aria-pressed="${String(v) === s}" aria-label="${text}"><span class="tx">${text}</span>${ic ? `<span class="ic">${icon(ic)}</span>` : ''}</button>`;
    return `<div class="tri${two(k) ? ' two' : ''}" role="group">${two(k) ? '' : b('null', '', 'Как у всех')}${b('true', 'y', 'Открыто', 'check')}${b('false', 'n', 'Закрыто', 'close')}</div>`;
  }
  function rowSheet(k) {
    const u = byId(k), n = u ? Object.keys(u.own).filter(a => appMeta[a]).length : 0, open = apps().filter(a => can(k, a.id)).length;
    const note = u?.admin ? 'Администратору всегда доступно всё.' : k === 'guest' ? 'Что открыто тем, кто зашёл без аккаунта.' : k === 'user' ? 'Что открыто каждому после регистрации. Личные отличия это правило не меняет.' : u.kid ? `Детский режим: открыто ${open} из ${apps().length}, остального ребёнок не видит.` : n ? `Личных отличий: ${n}. Остальное как у всех.` : 'Всё как у всех.';
    return `<h2>${esc(RULES[k] || nameOf(u))}</h2><p>${note}</p><div class="btns"><button type="button" class="btn sm" data-see="${esc(k)}">Посмотреть меню</button>${n && !u.admin && !u.kid ? `<button type="button" class="btn sm" data-reset="${esc(k)}">Сделать как у всех</button>` : ''}${u?.admin ? '' : sets(u ? u.kid ? 'kid' : 'player' : 'rule').filter(x => x[0] !== 'like').map(([id, l]) => `<button type="button" class="btn sm" data-set="${id}" data-k="${esc(k)}">${l}</button>`).join('')}</div>`
      + (u?.admin ? '' : fullCatalog.map((c, i) => `<section class="gr"><header><h3>${esc(catLabel(c))}</h3><button type="button" class="btn sm" data-all="true" data-k="${esc(k)}" data-g="${i}">Открыть все</button><button type="button" class="btn sm" data-all="false" data-k="${esc(k)}" data-g="${i}">Закрыть все</button></header>
        ${c.games.map(a => `<div class="ln"><em>${esc(a.icon || '🎮')}</em><span>${esc(a.name)}</span>${tri(k, a.id, RULES[k] ? rule(k, a.id) : u.own[a.id] ?? null)}</div>`).join('')}</section>`).join(''));
  }
  function appSheet(a, d) {
    const g = appMeta[a];
    return `<h2>${esc(g.icon || '')} ${esc(g.name)}</h2><p>${rules[a] ? '' : 'Новое: пока видите только вы. '}${d ? `Доступно ${fmt(d.can)} из ${fmt(d.players)} пользователей.` : ' '}</p>
      <section class="gr"><header><h3>По умолчанию</h3></header>${Object.keys(RULES).map(k => `<div class="ln"><span>${RULES[k]}</span>${tri(k, a, rule(k, a))}</div>`).join('')}<div class="btns">${[['true', 'Открыть всем'], ['false', 'Закрыть всем']].map(([v, l]) => `<button type="button" class="btn sm" data-both="${v}" data-a="${esc(a)}">${l}</button>`).join('')}</div></section>
      <section class="gr"><header><h3>Открыть или закрыть одному</h3></header><input class="inp" type="search" data-who placeholder="Имя или логин" aria-label="Найти человека"><div class="who">${whoHtml(a)}</div></section>
      <section class="gr"><header><h3>Личный доступ</h3></header>${!d ? '<div class="spin"></div>' : d.rows.map(u => `<div class="ln"><span>${esc(u.name || u.id)}</span>${tri(u.id, a, u.open)}</div>`).join('') || '<p class="muted small">Ни у кого: всё решают правила выше. </p>'}</section>`;
  }
  let whoText = '', whoReq = 0, sheetApp = '';
  const whoHtml = a => !whoText ? '' : seen.map(u => `<div class="ln"><span>${esc(nameOf(u))}${u.kid ? ' <span class="badge">ребёнок</span>' : ''}</span>${u.admin ? '<small class="muted">всегда открыто</small>' : tri(u.id, a, u.own[a] ?? null)}</div>`).join('') || '<p class="muted small">Никого не нашлось</p>';
  async function who(a, box) {
    const q = whoText, n = ++whoReq; let r = [];
    if (q) try { r = (await sending.then(() => KuCloud.rpc('admin_access', { p_find: q }))).rows.slice(0, 12); } catch (e) { AdminUndo.fail(e); }
    if (n === whoReq && box.isConnected) { seen = r.map(u => { const x = rows.find(y => y.id === u.id); return x ? Object.assign(x, u) : u; }); box.innerHTML = whoHtml(a); }
  }

  /* ── Наборы: готовый список одним нажатием ── */
  const SETS = { all: 'Открыть всё', games: 'Только игры', kid: 'Детский набор', none: 'Закрыть всё', like: 'Как у всех' };
  function sets(kind) { return Object.entries(SETS).filter(([k]) => k !== 'like' || kind === 'player'); }
  function setItems(k, set, kid) {
    return fullCatalog.flatMap(c => c.games.map(a => {
      const on = set === 'all' ? !(kid && ADULT.includes(a.id)) : set === 'games' ? c.id !== 'tools' : set === 'kid' ? first.includes(a.id) : false;
      return [k, a.id, set === 'like' && !kid ? null : on];
    }));
  }
  /** Набор людям. Прежнее состояние берётся из базы, чтобы отмена вернула ровно его. */
  async function applySet(list, set, after) { await many(list, u => setItems(u.id, set, u.kid), `${list.length === 1 ? nameOf(list[0]) : 'Игроков: ' + list.length}: ${SETS[set].toLowerCase()}`, after); }
  async function applyApp(list, a, open) {
    const kids = list.filter(u => u.kid), adult = open && ADULT.includes(a); let use = list;
    if (adult && kids.length) use = list.filter(u => !u.kid);                       // ребёнку взрослое — только из его карточки
    if (!use.length) throw Error('Взрослое приложение ребёнку открывают в его карточке');
    await many(use, u => [[u.id, a, u.kid && !open ? null : open]], `${appName(a)}: ${open ? 'открыто' : 'закрыто'}, игроков: ${use.length}`);
  }
  async function many(list, make, text, after) {
    const full = await Promise.all(list.map(u => KuCloud.rpc('admin_player', { p_id: u.id }))); first = full[0].first;
    const items = full.flatMap(make), back = items.map(([k, a]) => [k, a, full.find(u => u.id === k).own[a] ?? null]);
    const send = (l, sure) => KuCloud.rpc('admin_access_set', { p_items: l.map(([who, app, open]) => ({ who, app, open, sure })) });
    try { await send(items, false); say(text, async () => { await send(back, true); after?.(); loadPlayers(); }); } catch (e) { AdminUndo.fail(e); }
    after?.();
  }
  /** Окно доступа одного человека, открытое из его карточки. */
  function person(p, after) {
    guest = { ...p, admin: p.role === 'admin', blocked: p.status === 'blocked', own: { ...p.own }, after }; rules = p.rules; first = p.first;
    openSheet(() => rowSheet(p.id), null, () => { guest = null; after(); });
  }
  function setsDialog() {
    let to = 'both';
    const d = admDialog('sets', () => `<h2>Наборы</h2><p class="muted small">Меняют общие правила. Личные отметки игроков и детские списки остаются.</p>
      <div class="seg">${[['both', 'Для всех'], ['guest', 'Без регистрации'], ['user', 'С регистрацией']].map(([k, l]) => `<button type="button" data-to="${k}" class="${to === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="adm-sets">${sets('rule').map(([k, l]) => `<button type="button" class="btn" data-set="${k}">${l}</button>`).join('')}</div>`, async b => {
      if (b.dataset.to) { to = b.dataset.to; d.paint(); return; }
      const set = b.dataset.set, who = to === 'both' ? ['guest', 'user'] : [to];
      if (set === 'none' && !await ask({ title: 'Закрыть всё?', text: 'Игроки без личных отметок не увидят ни одного приложения. Это можно отменить.', ok: 'Закрыть', danger: true })) return;
      d.close(); save(who.flatMap(k => setItems(k, set)), `${to === 'both' ? 'Для всех' : RULES[to]}: ${SETS[set].toLowerCase()}`);
    });
  }

  function openSheet(html, more, done) {
    const d = document.createElement('dialog'); d.className = 'dlg acc-d'; let info = null, wait; whoText = ''; seen = [];
    const paint = () => { const y = d.scrollTop, f = document.activeElement?.dataset || {};
      const typing = 'who' in f;
      d.innerHTML = `<button type="button" class="icon-btn sm dlg-x" data-x aria-label="Закрыть">${icon('close')}</button><div class="adm-undo" hidden></div>` + html(info); d.scrollTop = y; AdminUndo.draw();
      const w = d.querySelector('[data-who]'); if (w) { w.value = whoText; if (typing) w.focus({ preventScroll: true }); }
      if (f.s) [...d.querySelectorAll('[data-s]')].find(b => b.dataset.s === f.s && b.dataset.k === f.k && b.dataset.a === f.a)?.focus({ preventScroll: true }); };
    const fill = async () => { if (!more) return; try { info = await sending.then(more); if (d.open) paint(); } catch (e) { toast(e.message, 'err'); } };
    sheet = () => { paint(); fill(); };
    d.addEventListener('click', e => {
      const b = e.target.closest('button'), t = b?.dataset;
      if (!b) { if (e.target === d) d.close(); return; }
      if ('x' in t) d.close();
      else if (t.s) { const u = info?.rows.find(r => r.id === t.k), v = JSON.parse(t.s); if (u) u.open = v; saveOne(t.k, t.a, v, `${RULES[t.k] || nameOf(byId(t.k) || u)}, ${appName(t.a)}: ${v === null ? 'как у всех' : v ? 'открыто' : 'закрыто'}`); }
      else if (t.both) save(Object.keys(RULES).map(k => [k, t.a, t.both === 'true']), `${appName(t.a)}: ${t.both === 'true' ? 'открыто' : 'закрыто'} всем`);
      else if (t.set) save(setItems(t.k, t.set, byId(t.k)?.kid), `${RULES[t.k] || nameOf(byId(t.k))}: ${SETS[t.set].toLowerCase()}`, guest?.after);
      else if (t.all) { const kid = byId(t.k)?.kid; save(fullCatalog[t.g].games.filter(a => !(kid && t.all === 'true' && ADULT.includes(a.id))).map(a => [t.k, a.id, t.all === 'true']), `${RULES[t.k] || nameOf(byId(t.k))}, ${catLabel(fullCatalog[t.g])}: ${t.all === 'true' ? 'открыто' : 'закрыто'}`, guest?.after); }
      else if (t.reset) save(Object.keys(byId(t.reset).own).map(a => [t.reset, a, null]), `${nameOf(byId(t.reset))}: как у всех`, guest?.after);
      else if (t.see) { d.close(); look(t.see); }
    });
    d.addEventListener('input', e => { if (!('who' in e.target.dataset)) return; whoText = e.target.value.trim(); clearTimeout(wait); wait = setTimeout(() => who(sheetApp, d.querySelector('.who')), 250); });
    d.addEventListener('close', () => { d.remove(); sheet = null; seen = []; done?.(); });
    document.body.append(d); paint(); d.showModal(); d.scrollTop = 0; fill();
  }
  /** Меню глазами гостя, нового пользователя или игрока. */
  function look(k) {
    const ids = apps().map(a => a.id);
    Access.look({ name: RULES[k] || nameOf(byId(k)), guest: k === 'guest', kid: !!byId(k)?.kid, open: new Set(ids.filter(a => can(k, a))), later: new Set(k === 'guest' ? ids.filter(a => !can(k, a) && rule('user', a)) : []) });
  }

  $('tab-admin').addEventListener('click', e => {
    const b = e.target.closest('button'), t = b?.dataset;
    if (!b || adminTab !== 'access') return;
    if (b.id === 'acc-own') { own = !own; from = 0; b.setAttribute('aria-pressed', own); load(); }
    else if (t.cell) tap(t.cell, t.a);
    else if (t.row) openSheet(() => rowSheet(t.row));
    else if (t.rule) save([[t.rule, t.a, !rule(t.rule, t.a)]], `${appName(t.a)}: ${rule(t.rule, t.a) ? 'закрыто' : 'открыто'}, ${RULES[t.rule].toLowerCase()}`);
    else if (t.view) { view = t.view; store.set('kuapp_admin_view', view); find = ''; from = 0; render(); }
    else if (b.id === 'acc-sets') setsDialog();
    else if (t.app) sheetApp = t.app, openSheet(d => appSheet(t.app, d), () => KuCloud.rpc('admin_access_app', { p_app: t.app }));
    else if (t.page) { from = Math.max(0, from + t.page * PAGE); load(); }
  });
  $('tab-admin').addEventListener('input', e => { if (e.target.id === 'acc-find') { find = e.target.value; if (view === 'apps') { draw(); return; } from = 0; clearTimeout(wait); wait = setTimeout(load, 250); } });
  return { render, load, person, sets, applySet, applyApp };
})();
