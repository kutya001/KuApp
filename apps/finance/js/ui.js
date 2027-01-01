'use strict';
/* Общее для экранов: значки, имена из справочников, окна, выбор из списка, сообщения, переходы. */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const { fmt, fmtShort, monthName, dateRu } = FinCore;
const plural = (n, one, few, many) => { const a = n % 100, b = n % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
const opsWord = n => n.toLocaleString('ru-RU') + ' ' + plural(n, 'операция', 'операции', 'операций');
const cur = () => Store.data.ref.cur || 'сом';

const ICONS = {
  theme: 'M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.5-1-2.6 0-.9.7-1.6 1.7-1.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3zM7.5 11.5h.01M10.500 7.500h.01M15 7.800h.01',
  home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', chart: 'M4 20h16M7 20v-7M12 20V5M17 20v-10', more: 'M4 7h16M4 12h16M4 17h16',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', filter: 'M4 6h16M7 12h10M10 18h4', close: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9l6 6 6-6', swap: 'M4 8h14l-4-4M20 16H6l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', erase: 'M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4', check: 'M5 13l5 5L19 7', wallet: 'M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l11-3v3M16 13h.01',
  tag: 'M4 12V4h8l8 8-8 8zM8 8h.01', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', income: 'M12 4v12M7 11l5 5 5-5M5 20h14', file: 'M6 3h8l5 5v13H6zM14 3v5h5', save: 'M12 4v11M7 11l5 5 5-5M4 19h16',
  cart: 'M3 4h3l2 11h10l2-8H7M9.5 19.5h.01M16.5 19.5h.01', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10.5 21h3',
  repeat: 'M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3', edit: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', cloud: 'M7 18a4.5 4.5 0 0 1-.6-8.9 6 6 0 0 1 11.5 1.2A3.9 3.9 0 0 1 17.5 18z', calendar: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', layers: 'M12 4l9 4.5-9 4.5-9-4.5zM3 13l9 4.5 9-4.5', line: 'M4 18l5-6 4 3 7-9M4 21h16', up: 'M12 20V5M6 11l6-6 6 6',
  spark: 'M10 3.5l1.9 5.1 5.1 1.9-5.1 1.9L10 17.5l-1.9-5.1L3 10.5l5.1-1.9zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z', mic: 'M12 14.5a3 3 0 0 0 3-3V6.5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3', camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 3-3L20 17M15 9h.01', key: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12.5 19.5 4M16 7.5l3 3',
  car: 'M4 16v-4l2-5h12l2 5v4zM4 16v3M20 16v3M7.5 13h.01M16.5 13h.01', undo: 'M9 8H4V3M4 8a9 9 0 1 1-1 6', goal: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

/* Записи справочников по ID: пересобираются, когда данные изменились */
let idxRev = -1, idx = {};
function refs() {
  if (idxRev !== Store.rev) { idxRev = Store.rev; idx = {}; for (const l of FinCore.ALL) idx[l] = new Map(Store.data.ref[l].map(x => [x.id, x])); }
  return idx;
}
const nameOf = (list, id) => !id ? '' : refs()[list].get(id)?.n ?? 'Не найдено';
const walletName = id => id === FinCore.OFF ? 'Скрытые кошельки' : id && id !== '-' ? nameOf('wallets', id) : 'Без кошелька';
/** Что открыть по строке кошелька: его карточку, операции без кошелька или, для скрытых, — справочник. */
const walletAct = id => id === FinCore.OFF ? 'data-act="go" data-page="list" data-arg="wallets"' : id ? `data-act="openRef" data-l="wallets" data-id="${esc(id)}"` : 'data-act="openOps" data-w="-"';
const itemName = x => x.t === 'm' ? 'Перевод' : x.t === 'e' ? nameOf('items', x.i) || nameOf('kinds', x.k) || 'Без статьи' : nameOf('srcs', x.i) || FinCore.TYPES[x.t];
/** Видимые записи списка (и та, что уже выбрана), по алфавиту. */
/** Что выбирать само в новой записи: отмечена может быть одна запись списка. Кошелёк без отметки — первый по списку, статья — никакая. */
const defOf = l => Store.data.ref[l].find(x => x.def && !x.off) || (l === 'wallets' && Store.data.ref.wallets.find(w => !w.off)) || null;
/** Отметить запись id (пусто — снять отметку) прямо в данных D. */
const markDef = (D, l, id) => { const d = Grid.state('ops'); if (d.draft && !d.draft.a && !d.draft.n) d.draft = null;      // пустая строка добавления в таблице соберётся заново
  D.ref[l] = D.ref[l].map(x => { if (x.id === id) return x.def ? x : { ...x, def: 1 }; if (!x.def) return x; const { def, ...y } = x; return y; }); };
const visible = (list, sel) => Store.data.ref[list].filter(x => !x.off || x.id === sel).sort((a, b) => a.n.localeCompare(b.n, 'ru'));

/* ── Действия: <button data-act="имя" data-…> ── */
const Acts = {};
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && !el.disabled && Acts[el.dataset.act]) Acts[el.dataset.act](el.dataset, el); });

/* Отмена по шагам (Ctrl+Z на компьютере). Шаг годится, пока после него ничего другого не записано: иначе отмена задела бы чужую правку */
const Undo = (() => {
  let list = [];
  const run = u => { const i = list.indexOf(u); list = i < 0 || u.rev !== Store.rev ? [] : list.slice(0, i); u.fn(); if (list.length) list.at(-1).rev = Store.rev; };
  return { run, add(fn) { const u = { fn, rev: Store.rev }; list.push(u); if (list.length > 40) list.shift(); return u; },
    last() { const u = list.at(-1); if (u?.rev === Store.rev) { $('toast').classList.remove('show'); run(u); if (!$('toast').classList.contains('show')) toast('Отменено'); } else { list = []; toast('Отменять нечего'); } } };
})();

/* ── Сообщение внизу, можно с кнопкой «Отменить» ── */
let toastT = 0;
function toast(text, action, fn) {
  const step = action === 'Отменить' && Undo.add(fn); if (step) fn = () => Undo.run(step);
  const el = $('toast'); el.innerHTML = `<span>${esc(text)}</span>` + (action ? `<button type="button">${esc(action)}</button>` : '');
  if (action) el.lastChild.onclick = () => { el.classList.remove('show'); fn(); };
  el.classList.toggle('top', sheets.length > 0);                       // в окне низ занят клавиатурой и кнопками
  el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), action ? 7000 : 3000);
}

/* ── Окна: снизу на телефоне, по центру на широком экране ── */
const sheets = [];
/** openSheet({ title, body, foot, cls, guard }) → { el, close }. guard() → можно ли закрыть без вопроса. */
function openSheet(o) {
  const el = document.createElement('div'), from = document.activeElement; el.className = 'sheet-bg ' + (o.cls || '');
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(o.title)}"><header><h2>${esc(o.title)}</h2><button type="button" class="icon-btn" aria-label="Закрыть">${ic('close')}</button></header><div class="sheet-body">${o.body}</div>${o.foot ? `<footer>${o.foot}</footer>` : ''}</div>`;
  const s = { el, $: q => el.querySelector(q), close() {
    const i = sheets.indexOf(s); if (i < 0) return;
    sheets.splice(i, 1); el.remove(); Side.fade(); inert(); o.onClose?.();
    if (from && from.isConnected && from !== document.body) from.focus({ preventScroll: true }); else if (!sheets.length) Grid.refocus();
  }, async ask() { if (!o.guard || await o.guard()) s.close(); } };
  el.querySelector('header button').onclick = () => s.ask();
  el.addEventListener('pointerdown', e => { if (e.target === el) { e.preventDefault(); s.ask(); } });
  $('toast').classList.remove('show'); sheets.push(s); document.body.appendChild(el); inert();
  const f = el.querySelector(o.focus || '.sheet-body input, .sheet-body button') || el.querySelector('header button');
  f.focus({ preventScroll: true });
  return s;
}
function inert() { $('app').inert = sheets.length > 0; sheets.forEach((s, i) => { s.el.inert = i < sheets.length - 1; }); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheets.length) { e.preventDefault(); sheets.at(-1).ask(); } });

/** Выбор из списка с поиском. groups: [{ head: { id, n } | null, list: [{ id, n, sub }] }]; none — строка «без выбора». */
function openPicker({ title, groups, sel, none, onPick, onNew }) {
  const total = groups.reduce((s, g) => s + g.list.length + (g.head?.id ? 1 : 0), 0);
  const s = openSheet({ title, cls: 'pick', focus: total > 12 ? '.search input' : '.opt[aria-pressed=true], .opt',
    body: `<label class="search">${ic('search')}<input type="search" placeholder="Найти" aria-label="Найти в списке" autocomplete="off"></label><div class="opts"></div>` });
  const inp = s.$('input'), box = s.$('.opts');
  const opt = (x, cls = '') => `<button type="button" class="opt ${cls}" data-id="${esc(x.id)}" aria-pressed="${x.id === sel}"><span>${esc(x.n)}</span>${x.id === sel ? ic('check') : ''}</button>`;
  const draw = () => {
    const q = FinCore.norm(inp.value); let h = none && !q ? opt({ id: '', n: none }, 'soft') : '';
    for (const g of groups) {
      const whole = !!q && !!g.head && FinCore.norm(g.head.n).includes(q), list = g.list.filter(x => !q || whole || FinCore.norm(x.n).includes(q));
      if (!list.length && !(g.head?.id && (whole || !q))) continue;
      if (g.head) h += g.head.id ? opt({ id: g.head.id, n: g.head.n }, 'head') : `<div class="opt-head">${esc(g.head.n)}</div>`;
      h += list.map(x => opt(x)).join('');
    }
    box.innerHTML = (h || '<p class="empty">Ничего не нашлось</p>') + (onNew ? `<button type="button" class="opt add">${ic('plus')}<span>${inp.value.trim() ? `Добавить «${esc(inp.value.trim())}»` : 'Добавить новое'}</span></button>` : '');
  };
  inp.oninput = draw; draw();
  box.onclick = e => { const b = e.target.closest('.opt'); if (!b) return; const text = inp.value.trim(); s.close(); if (b.classList.contains('add')) onNew(text); else onPick(b.dataset.id); };
}

/* ── Экраны ── */
const Pages = {};                                    // имя → { title, tab, up, draw(main), add() — что добавляет «+», dock() — выбор периода внизу }
let page = 'home', pageArg = null;
function go(name, arg) {
  Grid.flush(); while (sheets.length) sheets.at(-1).close(); CrossBack = null;
  page = name; pageArg = arg || null; render(); $('main').scrollTop = 0;
}
Acts.go = d => go(d.page, d.arg);
Acts.theme = () => KuArcade.theme(); KuTheme.onChange(() => refresh());
function render() {
  const start = Store.empty && !['data', 'home', 'chat', ...(Visits.mine ? ['views'] : [])].includes(page) ? 'home' : page, p = Pages[start];
  $('title').textContent = p.title; document.title = p.title + ' — Мой учёт';
  // на компьютере в меню помещаются все разделы — «назад» нужна только внутри отчётов
  const own = Desk.on && !!document.querySelector(`nav .wide[data-page="${start}"]`), at = own ? start : p.tab || start; $('nav-views').hidden = !Store.data.views.rows.length && !Visits.mine;
  $('head-back').hidden = !p.up || own; $('head-back').dataset.page = p.up || ''; crossHead();
  for (const b of document.querySelectorAll('nav [data-page]')) b.toggleAttribute('aria-current', b.dataset.page === at);
  document.body.classList.toggle('fresh', Store.empty);
  const bad = Object.keys(Store.bad);
  $('alert').innerHTML = bad.length && start !== 'data' ? `<button type="button" data-act="go" data-page="data" class="warn-bar">Часть записей не читается (${bad.length}). Они сохранены и не изменяются — посмотреть</button>` : '';
  Grid.clear(); $('main').className = ''; p.draw($('main')); drawFab(); PlanBell.soon();
}
/** Перерисовать, не сбивая прокрутку. */
function refresh() { const y = $('main').scrollTop, was = Desk.on && $('main').contains(document.activeElement) && document.activeElement.id; render(); $('main').scrollTop = y; if (was) $(was)?.focus({ preventScroll: true }); for (const s of [...sheets]) s.draw?.(); }

const seg = (act, list, val, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${list.map(([v, n]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${v === val}">${n}</button>`).join('')}</div>`;
const stepper = (act, text, canNext = true) => `<div class="stepper"><button type="button" class="icon-btn" data-act="${act}" data-v="-1" aria-label="Раньше">${ic('back')}</button><b aria-live="polite">${esc(text)}</b><button type="button" class="icon-btn" data-act="${act}" data-v="1" aria-label="Позже" ${canNext ? '' : 'disabled'}>${ic('next')}</button></div>`;
const bar = (part, cls = '') => `<i class="bar ${cls}" aria-hidden="true"><i style="width:${Math.max(part > 0 ? 1 : 0, Math.min(100, part * 100)).toFixed(1)}%"></i></i>`;
/** Сумма операции в ленте: знак и цвет по смыслу. */
function amount(x) {
  const s = { e: ['−', ''], i: ['+', 'good'], a: ['', 'soft'], h: ['−', 'soft'], m: ['', 'soft'] }[x.t], neg = x.a < 0 && s[0];
  return `<span class="sum ${s[1]}">${neg ? (s[0] === '+' ? '−' : '+') + fmt(-x.a) : s[0] + fmt(x.a)}</span>`;
}
function txRow(x, withDate) {
  const w = x.t === 'm' ? `${walletName(x.w)} → ${walletName(x.w2)}` : x.w ? walletName(x.w) : x.t === 'e' || x.t === 'i' ? 'Без кошелька' : '';
  const kind = x.t === 'e' ? (x.i ? nameOf('kinds', x.k) : '') : x.t === 'm' ? '' : FinCore.TYPES[x.t] + (x.m !== x.d.slice(0, 7) ? ' за ' + monthName(x.m).toLowerCase() : '');
  const sub = [withDate && dateRu(x.d), kind, w, nameOf('parties', x.p)].filter(Boolean).join(' · ');
  return `<button type="button" class="tx" data-act="openTx" data-id="${esc(x.id)}"><span class="tx-main"><b>${esc(itemName(x))}</b><small>${esc(sub)}</small>${x.n ? `<small class="note">${esc(x.n)}</small>` : ''}</span>${amount(x)}</button>`;
}

/* ── «Добавить»: справа внизу, под большим пальцем. На каждом экране добавляет своё; где вариантов несколько — раскрывает список ── */
const QUICK = [{ act: 'addTx', t: 'e', n: 'Расход', ic: 'up' }, { act: 'addTx', t: 'i', n: 'Доход', ic: 'income' }, { act: 'addTx', t: 'm', n: 'Перевод', ic: 'swap' }, { act: 'addBuy', n: 'Закупка', ic: 'cart' }, { act: 'addKm', n: 'Пробег', ic: 'car' }, { act: 'aiOpen', n: 'Разнести', ic: 'spark' }];
const pageNow = () => Pages[Store.empty && !['data', 'home', 'chat', ...(Visits.mine ? ['views'] : [])].includes(page) ? 'home' : page];
const fabList = () => { const p = pageNow(); return Store.empty ? [] : p.add ? p.add() : [{ act: 'addTx', n: 'Операция' }]; };
function drawFab() {
  const list = fabList(), dock = Store.empty ? '' : pageNow().dock?.() || '', f = $('fab');
  f.hidden = !list.length; f.setAttribute('aria-label', list.length > 1 ? 'Добавить' : 'Добавить: ' + (list[0]?.n || '').toLowerCase()); f.lastElementChild.textContent = list.length === 1 ? list[0].n : 'Добавить';
  if (list.length > 1) f.setAttribute('aria-haspopup', 'menu'); else f.removeAttribute('aria-haspopup');
  const ai = $('ai-fab'), left = Ai.count; ai.hidden = f.hidden || !['home', 'ops'].includes(page); ai.classList.toggle('has', left > 0); ai.setAttribute('aria-label', left ? `Разнести: не записано ${left}` : 'Разнести');
  $('dock').innerHTML = dock; $('dock').hidden = !dock; document.body.classList.toggle('has-dock', !!dock);
}
function fabMenu(list, pressed) {
  const el = document.createElement('div'); el.className = 'fab-bg';
  el.innerHTML = `<div class="fab-list" role="menu" aria-label="Добавить">${list.map(x => `<button type="button" role="menuitem" data-act="${x.act}" ${['t', 'l', 'k', 'c'].filter(k => x[k]).map(k => `data-${k}="${esc(x[k])}"`).join(' ')}><span>${esc(x.n)}</span>${ic(x.ic || 'plus')}</button>`)[Desk.on ? 'slice' : 'reverse']().join('')}</div><button type="button" class="fab open" aria-label="Закрыть">${ic('plus')}</button>`;
  const s = { el, close() { const i = sheets.indexOf(s); if (i < 0) return; sheets.splice(i, 1); el.remove(); inert(); $('fab').focus({ preventScroll: true }); }, ask() { s.close(); } };
  // открыто долгим нажатием: палец ещё на экране, и его отпускание — не выбор. Ждём нового касания или клавиши
  if (pressed) { let armed = false; for (const e of ['pointerdown', 'keydown']) el.addEventListener(e, () => armed = true, true); el.addEventListener('click', e => { if (!armed) e.stopPropagation(); }, true); el.oncontextmenu = e => e.preventDefault(); }
  el.addEventListener('click', () => s.close());                         // действие выполнит общий обработчик: событие уже в пути
  el.onkeydown = e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); const b = [...el.querySelectorAll('[role=menuitem]')]; b[(b.indexOf(document.activeElement) + d + b.length) % b.length].focus(); } };
  $('toast').classList.remove('show'); sheets.push(s); document.body.appendChild(el); inert(); el.querySelector('.fab-list')[Desk.on ? 'firstElementChild' : 'lastElementChild'].focus({ preventScroll: true });   // ближайшее к «+»: на телефоне список над ней, на компьютере под ней
}
/** Долгое нажатие — всё, что вообще можно добавить, с любого экрана. */
function setupFab() {
  const f = $('fab'); let t = 0, held = false;
  f.onclick = () => { if (held && sheets.length) return; const l = fabList(); if (l.length > 1) fabMenu(l); else if (l.length) Acts[l[0].act](l[0], f); };
  f.onpointerdown = () => { held = false; clearTimeout(t); t = setTimeout(() => { held = true; navigator.vibrate?.(12); fabMenu(QUICK, true); }, 450); };
  for (const e of ['pointerup', 'pointerleave', 'pointercancel']) f.addEventListener(e, () => clearTimeout(t));
  f.oncontextmenu = e => e.preventDefault();
}
