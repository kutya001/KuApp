'use strict';
/* Общее для экранов: значки, окна, выбор из списка, сообщения, переходы. Тот же порядок, что в «Моём учёте»: таблицы и графики оттуда ждут этих имён. */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const { fmt, fmtShort, monthName, dateRu } = FinCore;
const plural = (n, one, few, many) => { const a = n % 100, b = n % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
const opsWord = n => n.toLocaleString('ru-RU') + ' ' + plural(n, 'операция', 'операции', 'операций');
const sign = c => CoCore.CUR[c] || c, cur = () => sign(Store.D.base);
const ICONS = {
  theme: 'M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.5-1-2.6 0-.9.7-1.6 1.7-1.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3zM7.5 11.5h.01M10.500 7.500h.01M15 7.800h.01',
  home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', chart: 'M4 20h16M7 20v-7M12 20V5M17 20v-10', more: 'M4 7h16M4 12h16M4 17h16',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', filter: 'M4 6h16M7 12h10M10 18h4', close: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9l6 6 6-6', swap: 'M4 8h14l-4-4M20 16H6l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', check: 'M5 13l5 5L19 7', wallet: 'M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l11-3v3M16 13h.01',
  tag: 'M4 12V4h8l8 8-8 8zM8 8h.01', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', income: 'M12 4v12M7 11l5 5 5-5M5 20h14', file: 'M6 3h8l5 5v13H6zM14 3v5h5', save: 'M12 4v11M7 11l5 5 5-5M4 19h16',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10.5 21h3', repeat: 'M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3',
  edit: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', calendar: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', layers: 'M12 4l9 4.5-9 4.5-9-4.5zM3 13l9 4.5 9-4.5', line: 'M4 18l5-6 4 3 7-9M4 21h16', up: 'M12 20V5M6 11l6-6 6 6', undo: 'M9 8H4V3M4 8a9 9 0 1 1-1 6', goal: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', key: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12.5 19.5 4M16 7.5l3 3'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

/* ── Названия и суммы ── */
const nameOf = (k, id) => id ? Store.D[k].get(id)?.n ?? 'Не найдено' : '';
const opName = x => x.t === 'move' ? 'Перевод' : x.tech ? (x.t === 'in' ? 'Технический приход' : 'Технический расход') : nameOf('art', x.art) || 'Без статьи';
const visible = (k, sel) => [...Store.D[k].values()].filter(x => !x.off || x.id === sel).sort((a, b) => a.n.localeCompare(b.n, 'ru'));
const sumOf = (a, c) => `${fmtShort(a)} ${esc(sign(c))}`;
/** Сумма в основной валюте и рядом в долларах по курсу дня d. */
const usd = (a, d) => { const u = Store.D.base === 'USD' ? null : CoCore.fromBase(Store.D, a, 'USD', d); return u === null ? '' : '≈ ' + fmtShort(Math.round(u / 100) * 100) + ' $'; };
const noRate = miss => miss.size ? `<p class="hint bad">Нет курса: ${[...miss].map(esc).join(', ')}. Эти суммы в итог не вошли. ${Store.edit ? '<button type="button" class="link" data-act="go" data-page="rates">Добавить курс</button>' : ''}</p>` : '';
const signed = a => `<span class="${a < 0 ? 'bad' : a ? 'good' : ''}">${a > 0 ? '+' : ''}${fmtShort(a)}</span>`;
function amount(x) {
  const c = CoCore.curOf(Store.D, x.w), s = x.t === 'move' || x.tech ? 'soft' : x.t === 'in' ? 'good' : '', z = x.t === 'move' ? '' : x.t === 'in' ? '+' : '−';
  return `<span class="sum ${s}">${z}${fmt(x.a)}${c === Store.D.base ? '' : ' ' + esc(sign(c))}${x.a2 ? `<small>→ ${fmt(x.a2)} ${esc(sign(CoCore.curOf(Store.D, x.w2)))}</small>` : ''}</span>`;
}
function txRow(x, withDate) {
  const w = x.t === 'move' ? `${nameOf('wallet', x.w)} → ${nameOf('wallet', x.w2)}` : nameOf('wallet', x.w), late = x.t !== 'move' && !x.tech && x.m !== x.d.slice(0, 7) ? 'за ' + monthName(x.m).toLowerCase() : '';
  return `<button type="button" class="tx" data-act="openOp" data-id="${esc(x.id)}"><span class="tx-main"><b>${esc(opName(x))}</b><small>${esc([withDate && dateRu(x.d), nameOf('party', x.p), w, nameOf('project', x.pr), late].filter(Boolean).join(' · '))}</small>${x.n || !x.art && x.det ? `<small class="note">${esc(x.n || x.det)}</small>` : ''}</span>${amount(x)}</button>`;
}

/* ── Действия ── */
const Acts = {};
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && !el.disabled && Acts[el.dataset.act]) Acts[el.dataset.act](el.dataset, el); });
const Undo = { add: fn => ({ fn }), run: u => u.fn(), last: () => toast('Отменять нечего') };      // правок прямо в таблицах здесь нет

let toastT = 0;
function toast(text, action, fn) {
  const el = $('toast'); el.innerHTML = `<span>${esc(text)}</span>` + (action ? `<button type="button">${esc(action)}</button>` : '');
  if (action) el.lastChild.onclick = () => { el.classList.remove('show'); fn(); };
  el.classList.toggle('top', sheets.length > 0); el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), action ? 7000 : 3500);
}
/** Долгое действие: завеса, понятная ошибка. → результат или undefined, если не вышло. */
async function busy(fn, text = 'Минутку…') {
  if (!$('busy').hidden) return undefined; $('busy').firstElementChild.textContent = text; $('busy').hidden = false;
  try { return await fn() ?? true; } catch (e) { toast(e.code === 'OFFLINE' ? 'Нет связи: запись не сохранена. Повторите, когда появится сеть' : e.message); return undefined; } finally { $('busy').hidden = true; }
}
/** Записать и сказать, что вышло. undo — чем вернуть: пачка для Store.save. */
async function put(items, said, note, undo) {
  const ok = await busy(() => Store.save(items, note), 'Записываем…'); if (!ok) return false;
  if (undo) toast(said, 'Отменить', () => put(undo(), 'Отменено', 'Отмена')); else if (said) toast(said); return true;
}
const clean = x => { const { id, r, ...d } = x; for (const k in d) if (d[k] === '' || d[k] === undefined || d[k] === null || d[k] === 0 && k !== 'open' || Array.isArray(d[k]) && !d[k].length) delete d[k]; return d; };

/** Закрыть окно с введённым: read() отдаёт то, что в нём сейчас, before — что было при открытии. */
const unsaved = (read, before) => JSON.stringify(clean(read())) === before || KuArcade.confirm('Введённое не сохранится.', { title: 'Закрыть без записи?', ok: 'Закрыть', cancel: 'Продолжить' });

/* ── Окна ── */
const sheets = [];
function openSheet(o) {
  const el = document.createElement('div'), from = document.activeElement; el.className = 'sheet-bg ' + (o.cls || '');
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(o.title)}"><header><h2>${esc(o.title)}</h2><button type="button" class="icon-btn" aria-label="Закрыть">${ic('close')}</button></header><div class="sheet-body">${o.body}</div>${o.foot ? `<footer>${o.foot}</footer>` : ''}</div>`;
  const s = { el, $: q => el.querySelector(q), close() {
    const i = sheets.indexOf(s); if (i < 0) return; sheets.splice(i, 1); el.remove(); Side.fade(); inert(); o.onClose?.();
    if (from && from.isConnected && from !== document.body) from.focus({ preventScroll: true }); else if (!sheets.length) Grid.refocus();
  }, async ask() { if (!o.guard || await o.guard()) s.close(); } };
  el.querySelector('header button').onclick = () => s.ask();
  el.addEventListener('pointerdown', e => { if (e.target === el) { e.preventDefault(); s.ask(); } });
  $('toast').classList.remove('show'); sheets.push(s); document.body.appendChild(el); inert();
  (el.querySelector(o.focus || '.sheet-body input, .sheet-body button') || el.querySelector('header button')).focus({ preventScroll: true });
  return s;
}
function inert() { $('app').inert = sheets.length > 0; sheets.forEach((s, i) => { s.el.inert = i < sheets.length - 1; }); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheets.length && $('busy').hidden) { e.preventDefault(); sheets.at(-1).ask(); } });

/** Выбор из списка с поиском. groups: [{ head: { n } | null, list: [{ id, n }] }]; none — строка «без выбора»; onNew(текст) — завести новое. */
function openPicker({ title, groups, sel, none, onPick, onNew }) {
  const total = groups.reduce((s, g) => s + g.list.length, 0);
  const s = openSheet({ title, cls: 'pick', focus: total > 12 && Desk.on ? '.search input' : '.opt[aria-pressed=true], .opt', body: `<label class="search">${ic('search')}<input type="search" placeholder="Найти" aria-label="Найти в списке" autocomplete="off"></label><div class="opts"></div>` });
  const inp = s.$('input'), box = s.$('.opts'), opt = (x, cls = '') => `<button type="button" class="opt ${cls}" data-id="${esc(x.id)}" aria-pressed="${x.id === sel}"><span>${esc(x.n)}${x.sub ? `<small class="hint"> ${esc(x.sub)}</small>` : ''}</span>${x.id === sel ? ic('check') : ''}</button>`;
  const draw = () => {
    const q = CoCore.low(inp.value).trim(); let h = none && !q ? opt({ id: '', n: none }, 'soft') : '';
    for (const g of groups) { const whole = q && g.head && CoCore.low(g.head.n).includes(q), list = g.list.filter(x => !q || whole || CoCore.low(x.n).includes(q)); if (list.length) h += (g.head ? `<div class="opt-head">${esc(g.head.n)}</div>` : '') + list.map(x => opt(x)).join(''); }
    box.innerHTML = (h || '<p class="empty">Ничего не нашлось</p>') + (onNew ? `<button type="button" class="opt add">${ic('plus')}<span>${inp.value.trim() ? `Добавить «${esc(inp.value.trim())}»` : 'Добавить новое'}</span></button>` : '');
  };
  inp.oninput = draw; draw();
  box.onclick = e => { const b = e.target.closest('.opt'); if (!b) return; const text = inp.value.trim(); s.close(); if (b.classList.contains('add')) onNew(text); else onPick(b.dataset.id); };
}

/* ── Экраны ── */
const Pages = {};                                    // имя → { title, tab, up, draw(main, arg), add() — что добавляет «+», dock() }
let page = 'home', pageArg = null;
function go(name, arg) { Grid.flush(); while (sheets.length) sheets.at(-1).close(); CrossBack = null; page = name; pageArg = arg || null; render(); $('main').scrollTop = 0; }
Acts.go = d => go(d.page, d.arg);
Acts.theme = () => KuArcade.theme(); KuTheme.onChange(() => refresh());
const pageNow = () => !Store.id ? Pages.start : Pages[page];
function render() {
  const p = pageNow(), many = p === Pages.home, main = $('main'), t = $('title'), text = typeof p.title === 'function' ? p.title(pageArg) : p.title;
  if (many) t.innerHTML = `<button type="button" data-act="companies" aria-label="Компания: ${esc(Store.name)}. Выбрать другую">${esc(Store.name)}${ic('down')}</button>`; else t.textContent = text;
  t.classList.toggle('pick-c', many); document.title = (many ? Store.name : text) + ' — Учёт компаний';
  const own = Desk.on && !!document.querySelector(`nav .wide[data-page="${page}"]`), up = p.up && !(Desk.on && p.up === 'more') ? p.up : '';
  $('head-back').hidden = !up || own; $('head-back').dataset.page = up || ''; crossHead();
  for (const b of document.querySelectorAll('nav [data-page]')) b.toggleAttribute('aria-current', b.dataset.page === (own ? page : p.tab || page));
  document.body.classList.toggle('fresh', !Store.id); document.body.classList.toggle('viewer', !Store.edit);
  $('alert').innerHTML = Store.id && Store.state === 'offline' ? `<button type="button" class="warn-bar" data-act="again">Нет связи с сервером. Показаны записи на прошлый раз, менять их пока нельзя. Нажмите, чтобы повторить</button>` : '';
  Grid.clear(); main.className = ''; p.draw(main, pageArg); drawFab();
}
Acts.again = () => busy(() => Store.start(), 'Подключаемся…');
function refresh() { const y = $('main').scrollTop, was = $('main').contains(document.activeElement) && document.activeElement.id; render(); $('main').scrollTop = y; if (was) $(was)?.focus({ preventScroll: true }); for (const s of [...sheets]) s.draw?.(); }
const seg = (act, list, val, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${list.map(([v, n]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${v === val}">${n}</button>`).join('')}</div>`;
const bar = (part, cls = '') => `<i class="bar ${cls}" aria-hidden="true"><i style="width:${Math.max(part > 0 ? 1 : 0, Math.min(100, part * 100)).toFixed(1)}%"></i></i>`;

/* ── «Добавить» ── */
const QUICK = [{ act: 'newOp', t: 'out', n: 'Расход', ic: 'up' }, { act: 'newOp', t: 'in', n: 'Приход', ic: 'income' }, { act: 'newOp', t: 'move', n: 'Перевод', ic: 'swap' }, { act: 'pickFile', n: 'Выписка', ic: 'file' }];
const fabList = () => Store.id && Store.edit && Store.state !== 'offline' ? pageNow().add?.() || [] : [];
function drawFab() {
  const list = fabList(), dock = Store.id ? pageNow().dock?.() || '' : '', f = $('fab'); f.hidden = !list.length;
  f.setAttribute('aria-label', list.length > 1 ? 'Добавить' : 'Добавить: ' + (list[0]?.n || '').toLowerCase()); f.lastElementChild.textContent = list.length === 1 ? list[0].n : 'Добавить';
  $('dock').innerHTML = dock; $('dock').hidden = !dock; document.body.classList.toggle('has-dock', !!dock);
}
function fabMenu(list) {
  const el = document.createElement('div'); el.className = 'fab-bg';
  el.innerHTML = `<div class="fab-list" role="menu" aria-label="Добавить">${list.map(x => `<button type="button" role="menuitem" data-act="${x.act}" ${['t', 'k'].filter(k => x[k]).map(k => `data-${k}="${esc(x[k])}"`).join(' ')}><span>${esc(x.n)}</span>${ic(x.ic || 'plus')}</button>`)[Desk.on ? 'slice' : 'reverse']().join('')}</div><button type="button" class="fab open" aria-label="Закрыть">${ic('plus')}</button>`;
  const s = { el, close() { const i = sheets.indexOf(s); if (i < 0) return; sheets.splice(i, 1); el.remove(); inert(); $('fab').focus({ preventScroll: true }); }, ask() { s.close(); } };
  el.addEventListener('click', () => s.close());
  el.onkeydown = e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); const b = [...el.querySelectorAll('[role=menuitem]')]; b[(b.indexOf(document.activeElement) + d + b.length) % b.length].focus(); } };
  $('toast').classList.remove('show'); sheets.push(s); document.body.appendChild(el); inert(); el.querySelector('.fab-list')[Desk.on ? 'firstElementChild' : 'lastElementChild'].focus({ preventScroll: true });
}
$('fab').onclick = () => { const l = fabList(); if (l.length > 1) fabMenu(l); else if (l.length) Acts[l[0].act](l[0], $('fab')); };

/* ── Период внизу: месяц, год или всё время ── */
const Per = { scope: 'month', m: FinCore.today().slice(0, 7), get p() { return { month: this.m, year: this.m.slice(0, 4), all: '' }[this.scope]; }, reset() { this.scope = 'month'; this.m = FinCore.today().slice(0, 7); } };
const perName = p => p.length === 7 ? monthName(p) : p ? p + ' год' : 'За всё время';
const firstMonth = () => { const a = Store.D.ops[0]?.d.slice(0, 7), n = FinCore.today().slice(0, 7); return a && a < n ? a : n; };
function perDock(scopes = 'mya') {
  const p = Per.p, n = p.length, now = FinCore.today().slice(0, n); if (!scopes.includes(Per.scope[0])) return '';
  return `<button type="button" class="icon-btn" data-act="perStep" data-v="-1" aria-label="Раньше" ${n && p > firstMonth().slice(0, n) ? '' : 'disabled'}>${ic('back')}</button><button type="button" class="dock-label" data-act="perPick" data-v="${scopes}" aria-label="Период: ${perName(p)}. Выбрать другой"><span>${perName(p)}</span>${ic('down')}</button><button type="button" class="icon-btn" data-act="perStep" data-v="1" aria-label="Позже" ${n && p < now ? '' : 'disabled'}>${ic('next')}</button>`;
}
Acts.perStep = d => { const now = FinCore.today().slice(0, 7), m = FinCore.addMonths(Per.m, +d.v * (Per.scope === 'year' ? 12 : 1)); Per.m = m > now ? now : m; refresh(); };
Acts.perPick = ({ v }) => {
  const now = FinCore.today().slice(0, 7), first = firstMonth(), names = { month: 'Месяц', year: 'Год', all: 'Всё время' }; let scope = Per.scope, y = +Per.m.slice(0, 4);
  const s = openSheet({ title: 'Период', cls: 'small', focus: '[aria-pressed=true]', body: '<div id="per"></div>' }), set = m => { Per.scope = scope; if (m) Per.m = m; s.close(); refresh(); };
  const draw = () => {
    let h = `<div class="seg">${Object.keys(names).filter(k => v.includes(k[0])).map(k => `<button type="button" data-s="${k}" aria-pressed="${k === scope}">${names[k]}</button>`).join('')}</div>`;
    if (scope === 'month') h += `<div class="stepper"><button type="button" class="icon-btn" data-y="-1" aria-label="Прошлый год" ${y > +first.slice(0, 4) ? '' : 'disabled'}>${ic('back')}</button><b>${y}</b><button type="button" class="icon-btn" data-y="1" aria-label="Следующий год" ${y < +now.slice(0, 4) ? '' : 'disabled'}>${ic('next')}</button></div><div class="grid3">${FinCore.MONTHS.map((n, i) => { const m = `${y}-${String(i + 1).padStart(2, '0')}`; return `<button type="button" class="chip" data-m="${m}" aria-pressed="${m === Per.m}" ${m > now || m < first ? 'disabled' : ''}>${n}</button>`; }).join('')}</div>`;
    if (scope === 'year') { let l = ''; for (let i = +now.slice(0, 4); i >= +first.slice(0, 4); i--) l += `<button type="button" class="chip" data-m="${i === +now.slice(0, 4) ? now : i + '-12'}" aria-pressed="${String(i) === Per.m.slice(0, 4)}">${i}</button>`; h += `<div class="grid3">${l}</div>`; }
    s.$('#per').innerHTML = h;
  };
  s.$('#per').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.s) { scope = b.dataset.s; if (scope === 'all') set(); else draw(); } else if (b.dataset.y) { y += +b.dataset.y; draw(); } else if (b.dataset.m) set(b.dataset.m); };
  draw();
};
function download(name, text, type) { const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
