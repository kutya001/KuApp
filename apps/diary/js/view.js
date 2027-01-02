'use strict';
/* Экран: панель разделов, список, страница; на широком месте ещё календарь с задачами. На телефоне список и страница — по очереди. */
const I = { sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11', main: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z', star: 'M12 3.600l2.600 5.300 5.800.800-4.200 4.100 1 5.800L12 16.900l-5.200 2.700 1-5.800L3.600 9.700l5.800-.800z', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', tune: 'M4 8h9M17 8h3M15 10.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM4 16h3M11 16h9M9 18.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', more: 'M5 12h.01M12 12h.01M19 12h.01', cal: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', me: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4.5 3.4-6.5 7.5-6.5s7.5 2 7.5 6.5', home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', note: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5', edit: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', hist: 'M9 8H4V3M4 8a9 9 0 1 1-1 6M12 8v5l3 2', mic: 'M12 14.5a3 3 0 0 0 3-3V6.5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3', check: 'M5 13l5 5L19 7', box: 'M6 6h12v12H6z', save: 'M12 4v11M7 11l5 5 5-5M4 19h16', tree: 'M12 4v5M6 15v-3h12v3M12 9v3M9.5 3.5h5v4h-5zM3.5 15.5h5v5h-5zM15.5 15.5h5v5h-5z', graph: 'M6 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.4 6.6l7.2 1.9M6.5 8.5l2 7M10.8 16.2l5.4-5.2', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700L12 17', pin: 'M12 21c-4.500-4.600-6.500-8-6.500-11a6.500 6.500 0 0 1 13 0c0 3-2 6.400-6.500 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', book: 'M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9', sort: 'M8 5v14M4 15l4 4 4-4M16 19V5M12 9l4-4 4 4', minus: 'M5 12h14', aim: 'M12 4v3M12 17v3M4 12h3M17 12h3M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', chat: 'M4 5h16v11H10l-5 4v-4H4z',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16', panel: 'M4 5h16v14H4zM9.500 5v14M16 9.500 13.500 12l2.500 2.500', filter: 'M4 6h16M7 12h10M10 18h4', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14', ul: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01', ol: 'M10 6h10M10 12h10M10 18h10M4 4.500l1.500-.8V9M3.800 14.500c.3-1.700 3-1.500 2.700.2-.2 1.100-2.700 2-2.700 3.300h3', quote: 'M4 5v14M8.500 8H20M8.500 12H20M8.500 16H16', hr: 'M4 12h16M8 6h8M8 18h8', table: 'M4 5h16v14H4zM4 10h16M4 14.500h16M12 5v14', inn: 'M10 6h10M10 12h10M10 18h10M3.500 9l3 3-3 3', out: 'M10 6h10M10 12h10M10 18h10M6.500 9l-3 3 3 3', undo: 'M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9', redo: 'M16 5l4 4-4 4M20 9H10a5.500 5.500 0 0 0 0 11h5', toc: 'M4 6h16M8 12h12M12 18h8', theme: 'M12 3a9 9 0 0 0 0 18c1.200 0 1.800-.8 1.800-1.700 0-1.200-1-1.500-1-2.600 0-.9.700-1.600 1.700-1.600H17a4 4 0 0 0 4-4C21 6.500 17 3 12 3zM7.500 11.500h.01M10.500 7.500h.01M15 7.800h.01', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10 21h4', list: 'M4 7l1.500 1.500L8 6M4 16l1.500 1.500L8 15M12 7h8M12 16h8', tick: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.300l2.800 2.800L16.200 9.500', late: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V13M12 16.500h.01', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.500 5.500l1.300 1.300M17.200 17.200l1.300 1.300M5.500 18.500l1.300-1.300M17.200 6.800l1.300-1.300' };
const $ = s => document.querySelector(s), ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`, esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SEC = [['main', 'Главное', 'main'], ['day', 'Дни', 'cal'], ['task', 'Задачи', 'tick'], ['work', 'Работа', 'work'], ['notes', 'Заметки', 'note'], ['people', 'Люди', 'people'], ['family', 'Семья', 'home'], ['me', 'Я', 'me']], TABS = ['main', 'day', 'task', 'notes'],      // остальное на телефоне — в «Заметках» и в «Ещё»
  secName = id => id === 'places' ? 'Места' : SEC.find(s => s[0] === id)?.[1] || 'Другое';      // раздел из будущей версии не должен ронять приложение
const MG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], MN = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'], W2 = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const two = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, today = () => iso(new Date()), dt = d => new Date(d + 'T12:00:00');
const yearOf = d => d.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + d.slice(0, 4), long = d => `${dt(d).getDate()} ${MG[dt(d).getMonth()]}${yearOf(d)}`, short = d => `${dt(d).getDate()} ${MG[dt(d).getMonth()].slice(0, 3)}${yearOf(d)}`;
const when = v => { const d = new Date(v), day = iso(d); return `${day === today() ? '' : short(day) + ', '}${two(d.getHours())}:${two(d.getMinutes())}`; };
const titleOf = p => p.title || (p.day ? 'Без названия' : ''), headOf = p => p.day ? long(p.day) : p.title;
const near = d => d === today() ? 'сегодня' : d === shift(1) ? 'завтра' : d === shift(-1) ? 'вчера' : long(d), shift = (n, from = today()) => { const d = dt(from); d.setDate(d.getDate() + n); return iso(d); }, plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c;
const wide = matchMedia('(min-width:1000px)');
/* Что помещается: wide — компьютер, slim — панель значками, strip — телефон лёжа (разделы слева), duo — список и страница рядом, trio — ещё и календарь. */
let slim = (v => v ? v === 'mini' : null)(localStorage.getItem('kuapp_device_side')), peek = false;                              // slim — выбор владельца, общий с учётами, помнит устройство; peek — панель раскрыта только на время поиска
const is = c => document.body.classList.contains(c), duo = () => is('duo');
function fit() {
  const w = innerWidth, W = wide.matches, strip = !W && innerHeight <= 480 && w >= 560, thin = W && !peek && (slim ?? w < 1200), room = w - (W ? thin ? 92 : 240 : strip ? 80 : 0), was = document.body.className;
  for (const [c, on] of Object.entries({ wide: W, strip, slim: thin, duo: room >= 700, trio: W && room >= 1040, roomy: room >= 900 })) document.body.classList.toggle(c, on);
  return was !== document.body.className;
}

/* ── Markdown → HTML. Всё сначала экранируется; ссылки наружу — только http(s). */
const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*\*(?=\S)([^*]+?)\*\*\*/g, '<strong><em>$1</em></strong>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/~~(.+?)~~/g, '<del>$1</del>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(DiaryText.LINK, (m, a, b) => { const p = Store.named(a.replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n))); return p ? `<a role="link" tabindex="0" data-go="${p.id}">${b || a}</a>` : b || a; });
/** live — квадратики нажимаются; after(line, n) — что показать за делом (срок задачи); mark — у кусков номер строки (data-l), чтобы редактор не терял место. */
function md(text, live, after, mark) {
  let h = '', tag = ''; const end = () => { if (tag) h += `</${tag}>`; tag = ''; }, start = t => { if (tag !== t) { end(); h += `<${t}>`; tag = t; } }, L = text.split('\n'), at = n => mark ? ` data-l="${n}"` : '', deep = s => { const d = DiaryEdit.depth(s); return d ? ` style="--deep:${d}"` : ''; };
  let para = [], p0 = 0; const flush = () => { if (para.length) h += `<p${at(p0)}>${para.map(inline).join('<br>')}</p>`; para = []; };
  for (let n = 0; n < L.length; n++) {
    const r = L[n]; let m;
    if (m = /^(\s*)[-*]\s+(?:\[([ xXхХ])\]\s+)?(.*)/.exec(r)) {
      flush(); start('ul'); const on = m[2] && m[2] !== ' ', name = m[3];
      h += m[2] ? `<li class="t${on ? '' : ' off'}"${at(n)}${deep(m[1])}>${live ? `<button type="button" role="checkbox" aria-checked="${!!on}" aria-label="${esc(DiaryText.plain(name))}" data-act="tick" data-line="${n}">${ic(on ? 'check' : 'box')}</button>` : ic(on ? 'check' : 'box')}<span>${inline(name)}${after && !on ? after(name.trim(), n) : ''}</span></li>` : `<li${at(n)}${deep(m[1])}>${inline(name)}</li>`; continue;
    }
    if (m = /^(\s*)(\d+)\.\s+(.*)/.exec(r)) { flush(); start('ol'); h += `<li value="${+m[2]}"${at(n)}${deep(m[1])}>${inline(m[3])}</li>`; continue; }
    end(); if (!r.trim()) { flush(); continue; }
    if (m = DiaryEdit.table(L, n)) { flush(); h += tableOf(m, at(n)); n += m.n - 1; continue; }
    if (m = /^(#{1,6})\s+(.*)/.exec(r)) { flush(); const l = Math.min(3, m[1].length); h += `<h${l}${at(n)}>${inline(m[2])}</h${l}>`; } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(r)) { flush(); h += `<hr${at(n)}>`; } else if (m = /^>\s?(.*)/.exec(r)) { flush(); h += `<blockquote${at(n)}>${inline(m[1])}</blockquote>`; } else { if (!para.length) p0 = n; para.push(r); }
  }
  flush(); end(); return h;
}
const tableOf = (t, at = '') => { const row = (r, c) => `<tr>${r.map((x, i) => `<${c}${t.align[i] ? ` style="text-align:${t.align[i]}"` : ''}>${inline(x)}</${c}>`).join('')}</tr>`; return `<div class="tbl"${at}><table><thead>${row(t.rows[0], 'th')}</thead><tbody>${t.rows.slice(1).map(r => row(r, 'td')).join('')}</tbody></table></div>`; };

/* ── Состояние ── */
let sec = 'main', tab = { family: 'list', day: 'cal', notes: 'all' }, cur = 0, q = null, month = today().slice(0, 7), monthOpen = false, feed = 60, shown = '';
const chosen = p => p.id === cur && duo(), lead = p => DiaryText.lead(p.body);
const row = (p, sub) => `<button type="button" class="row isle ${chosen(p) ? 'sel' : ''}" data-go="${p.id}">${/family|people/.test(p.section) ? `<span class="ava" aria-hidden="true">${esc(p.title.split(' ').map(w => [...w][0]).join('').slice(0, 2).toUpperCase())}</span>` : ''}<span class="txt"><h3>${esc(titleOf(p))}</h3><p>${esc(sub || p.note || lead(p))}</p></span>${ic('next')}</button>`;
/** Календарь: week — одна неделя с кнопкой «Месяц». Полоска — есть запись, точка — есть задача. Пустой день можно записать, на будущий — поставить задачу. */
function calendar(week) {
  const [y, m] = month.split('-').map(Number), t = today(), has = new Map(Store.days().map(p => [p.day, p])), due = new Set(Store.tasks.filter(x => x.status !== 'done').map(x => x.day));
  const cell = d => { const p = has.get(d), c = `${p ? 'has' : 'n'}${due.has(d) ? ' job' : ''}${d === t ? ' today' : ''}${p && chosen(p) ? ' on' : ''}`, say = `${long(d)}${p ? ', есть запись' : ''}${due.has(d) ? ', есть задачи' : ''}`; return `<button type="button" class="${c}" ${p ? `data-go="${p.id}"` : `data-act="${d > t ? 'newTask' : 'add'}" data-day="${d}"`} aria-label="${say}${p ? '' : d > t ? ', поставить задачу' : ', записать'}">${dt(d).getDate()}</button>`; };
  let cells = ''; if (week) { const mo = shift(-((new Date().getDay() + 6) % 7)); for (let i = 0; i < 7; i++) cells += cell(shift(i, mo)); } else { cells = '<i></i>'.repeat((new Date(y, m - 1, 1).getDay() + 6) % 7); for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) cells += cell(`${month}-${two(d)}`); }
  return `<section class="cal isle"><header><h2>${week ? 'Эта неделя' : `${MN[m - 1]} ${y}`}</h2>${week === undefined ? '' : `<button type="button" class="btn q" data-act="calOpen" aria-expanded="${!week}">${week ? 'Месяц' : 'Неделя'}</button>`}${week ? '' : `<button type="button" class="ib" data-act="month" data-n="-1" aria-label="Прошлый месяц">${ic('back')}</button><button type="button" class="ib" data-act="month" data-n="1" aria-label="Следующий месяц">${ic('next')}</button>`}</header><div class="g">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<small>${x}</small>`).join('')}${cells}</div>${week ? '' : '<div class="key"><span><i></i>запись</span><span><i class="t"></i>задача</span></div>'}</section>`;
}
const dayCard = p => { const who = [...new Set(DiaryText.links(p.body).map(Store.named).filter(Boolean).map(x => x.title))].slice(0, 6);
  return `<button type="button" class="day isle ${chosen(p) ? 'sel' : ''}" data-go="${p.id}"><span class="num"><b>${dt(p.day).getDate()}</b><small>${W2[dt(p.day).getDay()]}</small></span><span class="txt"><h3>${esc(titleOf(p))}</h3><p>${esc(lead(p))}</p>${who.length ? `<span class="who">${who.map(w => `<span class="tag">${esc(w)}</span>`).join('')}</span>` : ''}</span></button>`; };
const LEAD = { me: 'Ваша история по темам. Рассказывайте в любом порядке: Claude сам допишет нужную страницу.', family: 'Родные и их истории.', people: 'Друзья, коллеги, знакомые.', places: 'Где вы работали, учились, бывали. Люди собираются по местам.', notes: 'Всё, что не про день и не про работу. Заметку можно прикрепить к людям и местам.' }, NEW = { me: 'Новая тема', family: 'Добавить родного человека', people: 'Добавить человека', places: 'Добавить место', notes: 'Новая заметка' };
const notice = () => Store.state === 'offline' ? `<div class="says">Нет связи: показано сохранённое на устройстве<button type="button" data-act="pull">Обновить</button></div>` : '';
function results() {
  if (!q.trim()) return '<p class="none">Ищет по дням, людям, заметкам, работе, задачам и по вашим словам</p>';
  const f = Store.all().filter(p => DiaryText.found(p, q) && !Work.isNote(p)).sort((a, b) => (b.day || '9') < (a.day || '9') ? -1 : 1), s = DiaryText.stems(q);
  const hit = p => [...p.body.split('\n'), ...p.words.map(w => w.text)].find(l => s.some(w => DiaryText.norm(l).includes(w)) && DiaryText.plain(l)), where = p => p.day ? long(p.day) : secName(p.section);
  const own = Work.found(q), pages = f.slice(0, 100).map(p => row(p, where(p) + (hit(p) ? ': ' + DiaryText.plain(hit(p)).slice(0, 160) : ''))).join('');
  return own + (pages && own ? '<h2 class="mon">Записи</h2>' : '') + pages || '<p class="none">Ничего не нашлось. Попробуйте другое слово.</p>';
}
const ptop = (h, x = '') => `<div class="ptop"><h1>${h}</h1>${x}</div>`;      // заголовок колонки; на телефоне стоя его место занимает шапка
function list() {
  if (q !== null) return ptop('Поиск') + `<div id="hits">${results()}</div>`;
  if (sec === 'main') return Home.view(); if (sec === 'work') return notice() + Work.list(); if (sec === 'task') return duo() ? '' : notice() + Work.tasks();
  if (sec === 'notes' && tab.notes === 'all') return ptop('Заметки') + notice() + seg() + hub();
  if (sec !== 'day') return ptop(secName(sec === 'places' ? 'people' : sec)) + notice() + seg() + (Store.of(sec).length || sec === 'family' && tab.family !== 'list' ? '' : `<p class="lead">${LEAD[sec] || ''}</p>`) + (Lists[sec]?.() || '');
  const top = ptop('Дни') + notice() + dayTabs(); if (tab.day === 'time') return top + timeline();
  let m = ''; const l = Store.days(), days = l.slice(0, feed).map(p => { const k = p.day.slice(0, 7), h = k === m ? '' : `<h2 class="mon">${MN[+k.slice(5) - 1]} ${k.slice(0, 4)}</h2>`; m = k; return h + dayCard(p); }).join('');
  return top + (is('trio') ? '' : Work.today() + calendar(!monthOpen)) + (days || '<p class="none">Здесь появятся ваши дни. Нажмите «Добавить» или расскажите о дне в чате с Claude.</p>') + (l.length > feed ? `<button type="button" class="add" data-act="older">${ic('down')}Показать раньше</button>` : '');
}
/** «Заметки → Все»: весь дневник по видам и то, что менялось последним. Личное сюда не попадает, как и в остальные списки. */
function hub() {
  const n = s => s === 'work' ? Store.all().filter(Work.isNote).length : Store.of(s).length, W = { day: ['день', 'дня', 'дней'], work: ['запись', 'записи', 'записей'], me: ['тема', 'темы', 'тем'], places: ['место', 'места', 'мест'], x: ['человек', 'человека', 'человек'] };
  const tile = s => { const k = n(s), w = W[s] || W.x; return `<button type="button" class="tile isle" data-act="part" data-t="${s}"><i class="s-${s}">${ic(s === 'places' ? 'pin' : SEC.find(x => x[0] === s)[2])}</i><b>${secName(s)}</b><small>${k ? `${k} ${plural(k, ...w)}` : 'пока пусто'}</small></button>`; };
  const l = Store.all().filter(p => p.at).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 30);
  return `<div class="tiles">${['people', 'family', 'me', 'places', 'work', 'day'].map(tile).join('')}</div>${l.length ? `<h2 class="mon">Недавнее</h2><div class="isle lns">${l.map(p => `<button type="button" class="lnb" data-go="${p.id}" ${chosen(p) ? 'aria-current="true"' : ''}><i class="mark s-${p.section}"></i><span class="txt"><b>${esc(p.day ? titleOf(p) : nameOf(p))}</b><small>${esc([p.day ? long(p.day) : p.section === 'work' ? Work.isNote(p) ? Store.get(p.own)?.title : 'Работа' : p.own ? nameOf(Store.get(p.own)) : p.section === 'notes' ? 'Заметка' : secName(p.section), p.day ? '' : p.note].filter(Boolean).join(', '))}</small></span></button>`).join('')}</div>` : '<p class="none">Здесь соберётся всё, что вы запишете: дни, люди, семья, места, работа и обычные заметки.</p>'}`;
}
const wordsOf = p => p.words.length ? `<details><summary>${ic('mic')}Моими словами<span class="soft">${p.words.length}</span>${ic('down')}</summary>${p.words.map(w => `<div class="raw"><time>${esc(when(w.at))}</time><span>${esc(w.text).replace(/\n/g, '<br>')}</span></div>`).join('')}</details>` : '';
/** Кнопки страницы. На телефоне их нет в конце текста: они внизу, под пальцем (dock). */
const actsOf = p => !duo() ? '' : `<div class="acts"><button type="button" class="btn p" data-act="add" data-page="${p.id}">${ic('plus')}Дополнить</button><button type="button" class="btn" data-act="edit" data-page="${p.id}">${ic('edit')}Править</button><button type="button" class="btn" data-act="hist">${ic('hist')}Версии</button></div>`;
/** Планы на странице дня: рядом срок задачи, у плана без задачи — «В задачи». */
const planMark = p => { const by = new Map(Store.tasks.filter(t => t.src === p.id).map(t => [t.line, t])); return (l, n) => { const t = by.get(l); return t ? ` <button type="button" class="due${Work.isLate(t) ? ' late' : ''}" data-act="task" data-id="${t.id}" aria-label="Задача, ${Work.dueText(t)}">${ic('tick')}${t.day ? Work.dueText(t) : 'задача'}</button>` : ` <button type="button" class="due no" data-act="toPlan" data-line="${n}">В задачи</button>`; }; };
/** Соседние дни: раньше и позже. */
const around = p => { const l = Store.days(), i = l.findIndex(x => x.id === p.id); return [l[i + 1], l[i - 1]]; };
/** «Слушать» — под заголовком страницы, на которой есть что читать. Вслух идут название и текст, без кнопок и списков связей. */
const hearBtn = p => p.body.trim() ? `<button type="button" class="btn hear" data-act="hear" data-hear="${p.id}" aria-pressed="false">${ic('sound')}<span>Слушать</span></button>` : '';
const hearPage = id => [...document.querySelectorAll(`[data-hear="${id}"]`)].find(e => e.checkVisibility())?.closest('.paper,.job');
function dock(p) {
  if (!p || p.section === 'work' && !p.own) return ''; const b = (a, i, t, big = '') => `<button type="button" class="btn ${big ? big : 'i'}" data-act="${a}" data-page="${p.id}" ${big ? '' : `aria-label="${t}" title="${t}"`}>${ic(i)}${big ? t : ''}</button>`;
  return b('add', 'plus', 'Дополнить', 'p') + b('edit', 'edit', 'Править', 's') + (p.day ? '' : p.section === 'work' ? b('toTask', 'tick', 'Сделать задачей') : b('taskFor', 'tick', 'Поставить задачу')) + b('hist', 'hist', 'Версии');
}
function read() {
  if (sec === 'main' && q === null) return '';
  if (sec === 'task' && q === null) return duo() ? notice() + Work.tasks() : '';
  const p = Store.get(cur); if (!p) return `<p class="none">${Store.all().length ? 'Выберите запись слева' : 'Пока пусто'}</p>`; return pageOf(p);
}
/** Страница любого вида: для чтения и для панели на графе. */
function pageOf(p) {
  if (p.section === 'work') return Work.view(p); if (!p.day) return pageView(p);
  const [a, z] = around(p), step = (x, i, t) => `<button type="button" class="ib" ${x ? `data-go="${x.id}"` : 'disabled'} aria-label="${t}${x ? ': ' + long(x.day) : ''}">${ic(i)}</button>`;
  return `<article class="paper isle"><header class="dayh"><div><small>${dt(p.day).getDate()} ${MG[dt(p.day).getMonth()]} ${p.day.slice(0, 4)}, ${WD[dt(p.day).getDay()]}</small><h2>${esc(titleOf(p))}</h2></div>${step(a, 'back', 'Раньше')}${step(z, 'next', 'Позже')}</header>${hearBtn(p)}<div class="md">${md(p.body, true, planMark(p)) || '<p class="soft">Страница пустая</p>'}</div>
  ${Work.ofDay(p)}${wordsOf(p)}${actsOf(p)}</article>`;
}
/** Экран вместо списка: не вошли, загрузка, ошибка. */
function blank() {
  const card = (h, t, b = '') => `<section class="blank isle"><h2>${h}</h2><p>${t}</p>${b}</section>`;
  if (Store.state === 'guest') return card('Нужен аккаунт', KuCloud.configured ? 'Дневник хранится в вашем аккаунте: так его видите только вы, с любого устройства. Войдите в KuApp.' : 'Эта копия сайта работает без аккаунтов. Откройте основной сайт KuApp.', KuCloud.configured ? '<button type="button" class="btn p" data-act="login">Войти</button>' : '');
  if (Store.state === 'load') return '<p class="none">Открываем дневник…</p>';
  if (Store.state === 'error') return card('Дневник не загрузился', esc(Store.error), '<button type="button" class="btn p" data-act="pull">Повторить</button>');
  return '';
}
/** Где на экране нажатая кнопка: после перерисовки фокус возвращается на неё же. */
const spot = e => e?.dataset && e.closest('#list,#read,#side,#dock,nav') ? e.id === 'menu' ? '#menu' : ['go', 'sec', 'act', 'id', 't', 'day', 'list', 'n', 's', 'line'].filter(k => e.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(e.dataset[k])}"]`).join('') : '';
/** Ничего не изменилось — не перерисовываем: кнопка не исчезает из-под пальца, пока подтягивается свежее. */
const paint = (e, html) => { if (e.html !== html) e.innerHTML = e.html = html; };
function draw() {
  Motion.before(); fit(); const no = blank(), p = Store.get(cur), B = document.body; if (!p && B.dataset.view === 'read') B.dataset.view = 'list';
  const phoneRead = B.dataset.view === 'read' && !duo(), seek = q !== null, board = !no && boardOn(); B.dataset.at = sec; for (const [c, on] of Object.entries({ board, seek, blanked: !!no, side: is('trio') && sec === 'day' && !seek && !no })) B.classList.toggle(c, on); $('#board').hidden = !board;
  $('#title').textContent = no ? 'Мой дневник' : graphOn ? 'Граф связей' : phoneRead ? p.day ? long(p.day) : p.section === 'work' ? 'Работа' : headOf(p) : seek ? 'Поиск' : secName(sec);
  const dk = $('#dock'), dh = phoneRead && !no && !board ? dock(p) : ''; paint(dk, dh); dk.hidden = !dh; B.classList.toggle('docked', !!dh);
  for (const s of ['#find', '#fab', '#sbox', '#thin', 'nav']) $(s).hidden = !!no; if ($('#q').value !== (q ?? '')) $('#q').value = q ?? '';
  const box = $('#list'), page = $('#read'), side = $('#side'), key = [sec, cur, Work.key()].join(), from = shown.split(',')[0], had = document.activeElement, was = spot(had), open = [...page.querySelectorAll('details')].map(d => d.open), same = shown === key, at = [box, page, side].map(e => e.scrollTop), runs = [...document.querySelectorAll('.flt')].map(e => e.scrollLeft);
  if (sec !== from) Home.back = B.dataset.view === 'read' && !duo() && (from === 'main' || Home.back); else if (B.dataset.view === 'list') Home.back = false;      // страницу открыли с «Главного»
  paint(box, no || list()); paint(page, no || graphOn ? '' : read()); paint(side, is('side') ? calendar() + Work.today() : ''); shown = key;
  box.scrollTop = at[0]; side.scrollTop = at[2]; if (same) { page.querySelectorAll('details').forEach((d, i) => { if (open[i] !== undefined) d.open = open[i]; }); page.scrollTop = at[1]; [...document.querySelectorAll('.flt')].forEach((e, i) => { e.scrollLeft = runs[i] || 0; }); }
  const chip = box.querySelector('.flt [data-act=taskCol][aria-pressed=true]'); if (chip) { const r = chip.parentElement; r.scrollLeft = Math.max(same ? Math.min(r.scrollLeft, chip.offsetLeft - 12) : 0, chip.offsetLeft - (r.clientWidth - chip.offsetWidth) / 2); }      // открытый столбец всегда виден в ряду
  const here = graphOn ? 'net' : !wide.matches && !TABS.includes(sec) ? 'notes' : sec === 'places' ? 'people' : sec, now = s => s === here && !seek ? 'aria-current="page"' : '', late = no ? 0 : Work.late(), W = wide.matches;
  paint($('nav'), SEC.filter(s => W || TABS.includes(s[0])).map(s => `<button type="button" data-sec="${s[0]}" title="${s[1]}" ${now(s[0])}>${ic(s[2])}<span>${s[1]}</span>${s[0] === 'task' && late ? `<b class="cnt late" title="Просрочено">${late}</b>` : ''}</button>`).join('')
    + (W ? `<button type="button" id="net" data-act="net" title="Граф связей" ${now('net')}>${ic('graph')}<span>Граф связей</span></button>` : '') + `<button type="button" id="menu" data-act="menu" aria-haspopup="dialog" title="Ещё" ${W || TABS.includes(here) || seek ? '' : 'aria-current="page"'}>${ic('more')}<span>Ещё</span></button>`);
  const m = $('#thin'); m.title = is('slim') ? 'Развернуть панель' : 'Свернуть панель'; m.setAttribute('aria-label', m.title);
  if (board) drawBoard(); else { boardKey = ''; B.classList.remove('leafed'); } miniGraph(); Home.net(); Motion.after(); hearMark();
  if (was && !had.isConnected) document.querySelector(was)?.focus({ preventScroll: true });
}
/** Кнопка показывает, что страницу читают; ушли со страницы — чтение кончается. */
function hearMark() {
  const id = KuVoice.reading; if (id !== null && !hearPage(id)) { KuVoice.close(); return; }
  for (const b of document.querySelectorAll('[data-hear]')) { const on = b.dataset.hear === String(id), t = on ? 'Закончить' : 'Слушать'; b.setAttribute('aria-pressed', on); if (b.lastElementChild.textContent !== t) b.lastElementChild.textContent = t; }
}
addEventListener('ku-voice-end', hearMark);
const showAt = v => view(v);      // в work.js своё имя view
function view(v) { document.body.dataset.view = v; draw(); $(v === 'read' ? '#read' : '#list').scrollTop = 0; }
/** Короткое сообщение. undo — номер действия: рядом появится «Отменить». */
let toastT = 0; const hush = () => $('#toast').classList.remove('on'); function toast(t, undo) {
  const e = $('#toast'); e.textContent = t; if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Отменить'; b.onclick = () => busy(b, async () => { await Store.undo(undo); hush(); draw(); }); e.append(b); }
  e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(hush, undo ? 6000 : 3200);
}
