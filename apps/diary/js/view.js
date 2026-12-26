'use strict';
/* Экран: список раздела слева, страница справа; на телефоне — по очереди. */
const I = { back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', more: 'M5 12h.01M12 12h.01M19 12h.01', cal: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', me: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4.5 3.4-6.5 7.5-6.5s7.5 2 7.5 6.5', home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', note: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5', edit: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', hist: 'M9 8H4V3M4 8a9 9 0 1 1-1 6M12 8v5l3 2', mic: 'M12 14.5a3 3 0 0 0 3-3V6.5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3', check: 'M5 13l5 5L19 7', box: 'M6 6h12v12H6z', save: 'M12 4v11M7 11l5 5 5-5M4 19h16', tree: 'M12 4v5M6 15v-3h12v3M12 9v3M9.5 3.5h5v4h-5zM3.5 15.5h5v5h-5zM15.5 15.5h5v5h-5z', graph: 'M6 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.4 6.6l7.2 1.9M6.5 8.5l2 7M10.8 16.2l5.4-5.2', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700L12 17', pin: 'M12 21c-4.500-4.600-6.500-8-6.500-11a6.500 6.500 0 0 1 13 0c0 3-2 6.400-6.500 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', book: 'M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9', sort: 'M8 5v14M4 15l4 4 4-4M16 19V5M12 9l4-4 4 4', minus: 'M5 12h14', aim: 'M12 4v3M12 17v3M4 12h3M17 12h3M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', chat: 'M4 5h16v11H10l-5 4v-4H4z' };
const $ = s => document.querySelector(s), ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`, esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SEC = [['day', 'Дни', 'cal'], ['me', 'Я', 'me'], ['family', 'Семья', 'home'], ['people', 'Люди', 'people'], ['notes', 'Заметки', 'note']], secName = id => id === 'places' ? 'Места' : SEC.find(s => s[0] === id)[1];
const MG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], MN = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'], W2 = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const two = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, today = () => iso(new Date()), dt = d => new Date(d + 'T12:00:00');
const yearOf = d => d.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + d.slice(0, 4), long = d => `${dt(d).getDate()} ${MG[dt(d).getMonth()]}${yearOf(d)}`, short = d => `${dt(d).getDate()} ${MG[dt(d).getMonth()].slice(0, 3)}${yearOf(d)}`;
const when = v => { const d = new Date(v), day = iso(d); return `${day === today() ? '' : short(day) + ', '}${two(d.getHours())}:${two(d.getMinutes())}`; };
const titleOf = p => p.title || (p.day ? 'Без названия' : ''), headOf = p => p.day ? long(p.day) : p.title;
const wide = matchMedia('(min-width:1000px)');

/* ── Markdown → HTML. Всё сначала экранируется; ссылки наружу — только http(s). */
const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(DiaryText.LINK, (m, a, b) => { const p = Store.named(a.replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n))); return p ? `<a role="link" tabindex="0" data-go="${p.id}">${b || a}</a>` : b || a; });
function md(text, live) {
  let h = '', tag = ''; const end = () => { if (tag) h += `</${tag}>`; tag = ''; }, start = t => { if (tag !== t) { end(); h += `<${t}>`; tag = t; } };
  let para = []; const flush = () => { if (para.length) h += `<p>${para.map(inline).join('<br>')}</p>`; para = []; };
  text.split('\n').forEach((r, n) => {
    let m;
    if (m = /^(\s*)[-*]\s+(?:\[([ xXхХ])\]\s+)?(.*)/.exec(r)) {
      flush(); start('ul'); const deep = m[1].length > 1 ? ' in' : '', on = m[2] && m[2] !== ' ', name = m[3];
      h += m[2] ? `<li class="t${on ? '' : ' off'}${deep}">${live ? `<button type="button" role="checkbox" aria-checked="${!!on}" aria-label="${esc(DiaryText.plain(name))}" data-act="tick" data-line="${n}">${ic(on ? 'check' : 'box')}</button>` : ic(on ? 'check' : 'box')}<span>${inline(name)}</span></li>` : `<li class="${deep.trim()}">${inline(name)}</li>`; return;
    }
    if (m = /^\s*(\d+)\.\s+(.*)/.exec(r)) { flush(); start('ol'); h += `<li value="${+m[1]}">${inline(m[2])}</li>`; return; }
    end(); if (!r.trim()) return flush();
    if (m = /^(#{1,6})\s+(.*)/.exec(r)) { flush(); const l = Math.min(3, m[1].length); h += `<h${l}>${inline(m[2])}</h${l}>`; } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(r)) { flush(); h += '<hr>'; } else if (m = /^>\s?(.*)/.exec(r)) { flush(); h += `<blockquote>${inline(m[1])}</blockquote>`; } else para.push(r);
  });
  flush(); end(); return h;
}

/* ── Состояние ── */
let sec = 'day', tab = { family: 'list', day: 'cal' }, cur = 0, q = null, month = today().slice(0, 7), shown = 0;
const chosen = p => p.id === cur && wide.matches, lead = p => DiaryText.lead(p.body);
const row = (p, sub) => `<button type="button" class="row isle ${chosen(p) ? 'sel' : ''}" data-go="${p.id}">${/family|people/.test(p.section) ? `<span class="ava" aria-hidden="true">${esc(p.title.split(' ').map(w => [...w][0]).join('').slice(0, 2).toUpperCase())}</span>` : ''}<span class="txt"><h3>${esc(titleOf(p))}</h3><p>${esc(sub || p.note || lead(p))}</p></span>${ic('next')}</button>`;
function calendar() {
  const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1), n = new Date(y, m, 0).getDate(), t = today(), has = new Map(Store.days().map(p => [p.day, p]));
  let cells = '<i></i>'.repeat((first.getDay() + 6) % 7);
  for (let d = 1; d <= n; d++) { const day = `${month}-${two(d)}`, p = has.get(day), c = day === t ? ' today' : ''; cells += p ? `<button type="button" class="has${c}${chosen(p) ? ' on' : ''}" data-go="${p.id}" aria-label="${long(day)}, есть запись">${d}</button>` : day <= t ? `<button type="button" class="n${c}" data-act="add" data-day="${day}" aria-label="${long(day)}, записать">${d}</button>` : `<span class="n far">${d}</span>`; }
  return `<div class="month"><h2>${MN[m - 1]} ${y}</h2><button type="button" class="ib" data-act="month" data-n="-1" aria-label="Прошлый месяц">${ic('back')}</button><button type="button" class="ib" data-act="month" data-n="1" aria-label="Следующий месяц" ${month >= t.slice(0, 7) ? 'disabled style="opacity:.35"' : ''}>${ic('next')}</button></div><div class="cal isle"><div class="g">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<small>${x}</small>`).join('')}${cells}</div></div>`;
}
const dayCard = p => { const who = [...new Set(DiaryText.links(p.body).map(Store.named).filter(Boolean).map(x => x.title))].slice(0, 6);
  return `<button type="button" class="day isle ${chosen(p) ? 'sel' : ''}" data-go="${p.id}"><span class="num"><b>${dt(p.day).getDate()}</b><small>${W2[dt(p.day).getDay()]}</small></span><span class="txt"><h3>${esc(titleOf(p))}</h3><p>${esc(lead(p))}</p>${who.length ? `<span class="who">${who.map(w => `<span class="tag">${esc(w)}</span>`).join('')}</span>` : ''}</span></button>`; };
const LEAD = { me: 'Ваша история по темам. Рассказывайте в любом порядке: Claude сам допишет нужную страницу.', family: 'Родные и их истории.', people: 'Друзья, коллеги, знакомые.', places: 'Где вы работали, учились, бывали. Люди собираются по местам.', notes: 'Всё, что не про день. Заметку можно прикрепить к людям и местам.' }, NEW = { me: 'Новая тема', family: 'Добавить родного человека', people: 'Добавить человека', places: 'Добавить место', notes: 'Новая заметка' };
const notice = () => Store.state === 'offline' ? `<div class="says">Нет связи: показано сохранённое на устройстве<button type="button" data-act="pull">Обновить</button></div>` : '';
function results() {
  if (!q.trim()) return '<p class="none">Ищет по всем разделам и по вашим словам</p>';
  const f = Store.all().filter(p => DiaryText.found(p, q)).sort((a, b) => (b.day || '9') < (a.day || '9') ? -1 : 1), s = DiaryText.stems(q);
  const hit = p => [...p.body.split('\n'), ...p.words.map(w => w.text)].find(l => s.some(w => DiaryText.norm(l).includes(w)) && DiaryText.plain(l)), where = p => p.day ? long(p.day) : secName(p.section);
  return f.length ? f.slice(0, 100).map(p => row(p, where(p) + (hit(p) ? ': ' + DiaryText.plain(hit(p)).slice(0, 160) : ''))).join('') : '<p class="none">Ничего не нашлось. Попробуйте другое слово.</p>';
}
function list() {
  if (q !== null) return `<input class="inp" id="q" type="search" enterkeyhint="search" placeholder="Слово, имя или место" aria-label="Поиск по дневнику" value="${esc(q)}" style="margin-bottom:12px"><div id="hits">${results()}</div>`;
  if (sec === 'day') { const pick = dayTabs(); if (tab.day === 'time') return notice() + pick + timeline(); const l = Store.days().filter(p => p.day.startsWith(month)); return notice() + pick + calendar() + (l.map(dayCard).join('') || `<p class="none">${Store.days().length ? 'В этом месяце записей нет' : 'Здесь появятся ваши дни. Нажмите «Запись» или расскажите о дне в чате с Claude.'}</p>`); }
  return notice() + seg() + (Store.of(sec).length || sec === 'family' && tab.family !== 'list' ? '' : `<p class="lead">${LEAD[sec]}</p>`) + Lists[sec]();
}
const wordsOf = p => p.words.length ? `<details><summary>${ic('mic')}Моими словами<span class="soft">${p.words.length}</span>${ic('down')}</summary>${p.words.map(w => `<div class="raw"><time>${esc(when(w.at))}</time><span>${esc(w.text).replace(/\n/g, '<br>')}</span></div>`).join('')}</details>` : '';
function read() {
  const p = Store.get(cur); if (!p) return `<p class="none">${Store.all().length ? 'Выберите запись слева' : 'Пока пусто'}</p>`;
  if (!p.day) return pageView(p);
  return `<article class="paper isle"><header><small>${dt(p.day).getDate()} ${MG[dt(p.day).getMonth()]} ${p.day.slice(0, 4)}, ${WD[dt(p.day).getDay()]}</small><h2>${esc(titleOf(p))}</h2></header><div class="md">${md(p.body, true) || '<p class="soft">Страница пустая</p>'}</div>
  ${wordsOf(p)}
  <div class="acts"><button type="button" class="btn p" data-act="add" data-page="${p.id}">${ic('plus')}Дополнить</button><button type="button" class="btn" data-act="edit" data-page="${p.id}">${ic('edit')}Править</button><button type="button" class="btn" data-act="hist">${ic('hist')}Прежние версии</button></div></article>`;
}
/** Экран вместо списка: не вошли, загрузка, ошибка. */
function blank() {
  const card = (h, t, b = '') => `<section class="blank isle"><h2>${h}</h2><p>${t}</p>${b}</section>`;
  if (Store.state === 'guest') return card('Нужен аккаунт', KuCloud.configured ? 'Дневник хранится в вашем аккаунте: так его видите только вы, с любого устройства. Войдите в KuApp.' : 'Эта копия сайта работает без аккаунтов. Откройте основной сайт KuApp.', KuCloud.configured ? '<button type="button" class="btn p" data-act="login">Войти</button>' : '');
  if (Store.state === 'load') return '<p class="none">Открываем дневник…</p>';
  if (Store.state === 'error') return card('Дневник не загрузился', esc(Store.error), '<button type="button" class="btn p" data-act="pull">Повторить</button>');
  return '';
}
function draw() {
  const no = blank(), p = Store.get(cur); if (!p && document.body.dataset.view === 'read') document.body.dataset.view = 'list';
  const phoneRead = document.body.dataset.view === 'read' && !wide.matches;
  const board = !no && boardOn(); document.body.classList.toggle('board', board); $('#board').hidden = !board;
  $('#title').textContent = no ? 'Мой дневник' : graphOn ? 'Граф' : phoneRead ? headOf(p) : q !== null ? 'Поиск' : secName(sec);
  for (const s of ['#find', '#menu', '#fab', '#net', 'nav']) $(s).hidden = !!no;
  const box = $('#list'), page = $('#read'), open = [...page.querySelectorAll('details')].map(d => d.open), same = shown === cur, at = [box.scrollTop, page.scrollTop], typed = document.activeElement?.id === 'q';
  box.innerHTML = no || list(); page.innerHTML = no ? '' : read(); shown = cur;
  box.scrollTop = at[0]; if (same) { page.querySelectorAll('details').forEach((d, i) => { if (open[i] !== undefined) d.open = open[i]; }); page.scrollTop = at[1]; }
  $('nav').innerHTML = SEC.map(s => `<button type="button" data-sec="${s[0]}" ${s[0] === (sec === 'places' ? 'people' : sec) && q === null && !graphOn ? 'aria-current="page"' : ''}>${ic(s[2])}<span>${s[1]}</span></button>`).join('');
  if (board) drawBoard(); else boardKey = ''; miniGraph();
  const i = $('#q'); if (i) { i.oninput = () => { q = i.value; $('#hits').innerHTML = results(); }; if (typed) { i.focus(); i.setSelectionRange(9e3, 9e3); } }
}
function view(v) { document.body.dataset.view = v; draw(); $(v === 'read' ? '#read' : '#list').scrollTop = 0; }
let toastT = 0; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); };
