'use strict';
/* «Задачи» и «Работа»: все задачи списком и доской, список работ, страница работы с записями и задачами, окна задачи, записи и работы.
 * Работа — страница раздела work, запись по ней — страница с own и днём work.on. Задачи лежат отдельно: Store.tasks. */
const ST = { new: 'Новая', doing: 'В работе', done: 'Готово' }, TINT = [['places', 'Зелёный'], ['people', 'Синий'], ['family', 'Розовый'], ['notes', 'Фиолетовый'], ['me', 'Янтарный']];
const Work = (() => {
  /* when — вкладка задач: списки, по дням, готовое; day, pile — открытый столбец на телефоне; shut — свёрнутые подсписки; who, of — отбор: группа и страница в ней; part — вкладка работы на узком экране; by — записи по дням или темам. */
  const start = { when: 'lists', day: 'today', pile: 'me', shut: [], who: '', of: 0, part: 'notes', by: 'day', job: 0 }, W = { ...start };
  const isNote = p => p.section === 'work' && !!p.own, isJob = p => p?.section === 'work' && !p.own, jobs = () => Store.of('work'), jobOf = t => t.page ? Store.get(t.page) : null;
  const notes = id => Store.all().filter(p => p.own === id && p.section === 'work').sort((a, b) => a.work.on === b.work.on ? b.id - a.id : a.work.on < b.work.on ? 1 : -1);
  const dot = p => `<i class="dot" style="--c:var(--g-${tint(p)})"></i>`, tint = p => p?.work?.color || 'notes', word = p => p.title.replace(/[«»"]/g, '').split(' ').map(w => [...w][0]).join('').slice(0, 2).toUpperCase();
  const ava = p => `<span class="ava sq job" style="--c:var(--g-${tint(p.own ? Store.get(p.own) : p)})" aria-hidden="true">${p.own ? ic('work') : esc(word(p))}</span>`;
  const isLate = t => t.status !== 'done' && !!t.day && t.day < today(), isNow = t => t.day === today(), live = (id = 0) => Store.tasks.filter(t => t.status !== 'done' && (!id || t.page === id)), late = () => Store.tasks.filter(isLate).length;
  const hm = x => x.replace(/^0/, ''), nowAt = () => iso(new Date()) + 'T' + two(new Date().getHours()) + ':' + two(new Date().getMinutes()), dueText = t => t.day ? near(t.day) + (t.time ? ' в ' + hm(t.time) : '') : 'без срока';
  /** Когда придёт напоминание: коротко — рядом с задачей, полностью — в окне. */
  const bellAt = (b, day) => { const [d, h] = b.split('T'); return d === day ? hm(h) : `${near(d)} в ${hm(h)}`; };
  const tasksWord = n => n ? `${n} ${plural(n, 'задача', 'задачи', 'задач')}` : 'задач нет';

  /* Место задачи — ключ: me, work, all — основной список, l5 — подсписок, j12 — работа. Основной список определяет DiaryPlans.home. */
  const HOMES = DiaryPlans.HOMES, listOf = t => t.list ? Store.lists.find(l => l.id === t.list) : null, homeOf = t => DiaryPlans.home(t, Store.lists, Store.get), inJob = t => DiaryPlans.inJob(t, Store.lists, Store.get);
  const placeOf = t => listOf(t) ? 'l' + t.list : inJob(t) ? 'j' + t.page : homeOf(t), subsOf = h => [...(h === 'work' ? jobs().map(j => ({ k: 'j' + j.id, t: j.title, job: j })) : []), ...Store.lists.filter(l => (l.home || 'all') === h).map(l => ({ k: 'l' + l.id, t: l.title, id: l.id }))];
  /** Что записать в задачу, чтобы она оказалась в этом месте. */
  const putIn = k => k[0] === 'l' ? { list: +k.slice(1), home: '' } : k[0] === 'j' ? { page: +k.slice(1), list: 0, home: '' } : { list: 0, home: k, ...(k === 'work' ? { page: 0 } : {}) };
  const mainOf = k => k[0] === 'j' ? 'work' : k[0] === 'l' ? Store.lists.find(l => l.id === +k.slice(1))?.home || 'all' : k, subName = k => k[0] === 'l' ? Store.lists.find(l => l.id === +k.slice(1))?.title : k[0] === 'j' ? Store.get(k.slice(1))?.title : '', placeName = k => [DiaryPlans.homeName(mainOf(k)), subName(k)].filter(Boolean).join(' › ');

  /* ── Задача в списке ── */
  const meta = (t, o = {}) => { const j = o.job === false ? null : jobOf(t); return `<span class="meta">${j ? `<span>${dot(j)}${esc(j.title)}</span>` : ''}${refsOf(t).filter(p => p.id !== o.but).map(p => `<span>${esc(nameOf(p))}</span>`).join('')}${o.list === false || !listOf(t) ? '' : `<span>${esc(listOf(t).title)}</span>`}${o.day === false || o.brief && !t.day ? t.time ? `<span>${hm(t.time)}</span>` : '' : `<span class="${isLate(t) ? 'late' : ''}">${dueText(t)}</span>`}${t.status === 'doing' && o.st !== false ? '<span class="st">в работе</span>' : ''}${t.status !== 'done' && t.bell > nowAt() && !j?.hidden ? `<span title="Напомнит в Telegram">${ic('bell')}${bellAt(t.bell, t.day || today())}</span>` : ''}</span>`; };
  const row = (t, o) => `<div class="task ${t.status}${t.wait ? ' wait' : ''}" ${o?.drag && !t.wait ? `draggable="true" data-drag="${t.id}"` : ''}><button type="button" class="tck" ${t.wait ? 'disabled' : ''} role="checkbox" aria-checked="${t.status === 'done'}" aria-label="Готово: ${esc(t.title)}" data-act="taskTick" data-id="${t.id}"><span>${ic('check')}</span></button><button type="button" class="x" data-act="task" data-id="${t.id}"><b>${esc(t.title)}</b>${meta(t, o)}</button></div>`;
  const pack = (h, l, o, cls = '') => l.length ? `<section class="tgrp"><h3 class="${cls}">${h}<span class="cnt ${cls}">${l.length}</span></h3><div class="isle">${l.map(t => row(t, o)).join('')}</div></section>` : '';
  const ready = (l, o) => { l = [...l].sort((a, b) => a.done < b.done ? 1 : -1); return l.length ? `<details class="donel"><summary>${ic('down')}Готово<span class="cnt">${l.length}</span></summary><div class="isle lns">${l.slice(0, 100).map(t => row(t, o)).join('')}</div></details>` : ''; };
  const packs = (l, o) => { const a = l.filter(t => t.status !== 'done'); return pack('Просрочено', a.filter(isLate), o, 'late') + pack('Сегодня', a.filter(isNow), { ...o, day: false }) + pack('Дальше', a.filter(t => t.day > today()), o) + pack('Без срока', a.filter(t => !t.day), o) + ready(l.filter(t => t.status === 'done'), o); };

  /* ── «Дни» ── */
  function todayBox() {
    const l = live().filter(isNow), n = late(); if (!Store.tasks.length) return '';
    return `<section class="tcard isle"><div class="h2r"><h2>Задачи на сегодня</h2><button type="button" class="ib" data-act="newTask" data-day="${today()}" aria-label="Добавить задачу на сегодня">${ic('plus')}</button>${n ? `<button type="button" class="btn q bad" data-act="tasks" data-t="today">Просрочено: ${n}</button>` : ''}</div>${l.map(t => row(t, { day: false })).join('') || '<p class="soft pad">На сегодня всё сделано</p>'}<button type="button" class="btn q" data-act="tasks" data-t="all">Все задачи${ic('next')}</button></section>`;
  }
  /** На странице дня: задачи со сроком в этот день и записи по работе. */
  function ofDay(at) {
    const day = at.day, l = day === today() && is('side') ? [] : Store.tasks.filter(t => t.day === day && t.src !== at.id), n = Store.all().filter(p => isNote(p) && p.work.on === day);
    return (l.length ? `<section class="part"><header><h3>Задачи этого дня</h3></header>${l.map(t => row(t, { day: false })).join('')}</section>` : '') + (n.length ? `<section class="part"><header><h3>По работе в этот день</h3></header>${n.map(p => `<button type="button" class="lnb" data-go="${p.id}">${dot(Store.get(p.own))}<span class="txt"><b>${esc(p.title)}</b><small>${esc(Store.get(p.own).title)}</small></span>${ic('next')}</button>`).join('')}</section>` : '');
  }

  /* ── Раздел «Работа» ── */
  function list() {
    const at = Store.get(cur), here = at && (at.own || at.id), J = jobs(), n = live().filter(t => jobOf(t)).length;
    return ptop('Работа') + (J.length ? `<div class="lns isle">${J.map(j => `<button type="button" class="lnb" data-go="${j.id}" ${here === j.id && duo() ? 'aria-current="true"' : ''}>${ava(j)}<span class="txt"><b>${esc(j.title)}</b><small>${tasksWord(live(j.id).length)}</small></span>${ic('next')}</button>`).join('')}</div><button type="button" class="add" data-act="newJob">${ic('plus')}Добавить работу</button>${n ? `<button type="button" class="add" data-act="tasks" data-t="all" data-who="work">${ic('tick')}Все задачи по работе<span class="cnt">${n}</span></button>` : ''}`
      : `<p class="lead">У каждой работы будет своя страница: записи по дням и задачи. Одну работу или несколько – как у вас.</p><button type="button" class="add" data-act="newJob">${ic('plus')}Добавить работу</button>`);
  }
  const noteCard = p => `<button type="button" class="jn isle" data-go="${p.id}"><h3>${esc(p.title)}</h3><p>${esc(lead(p))}</p>${W.by === 'day' ? p.note ? `<span class="who"><span class="tag">${esc(p.note)}</span></span>` : '' : `<span class="who"><span class="tag">${near(p.work.on)}</span></span>`}</button>`;
  function jobView(j) {
    const n = notes(j.id), key = p => W.by === 'day' ? cap(near(p.work.on)) : p.note || 'Без темы', heads = [...new Set(n.map(key))], t = Store.tasks.filter(x => x.page === j.id), open = live(j.id).length, back = Store.all().filter(x => x.id !== j.id && x.own !== j.id && DiaryText.links(x.body).some(y => Store.named(y)?.id === j.id));
    const tabs = (a, l, on) => `<div class="seg" role="group">${l.map(x => `<button type="button" data-act="${a}" data-t="${x[0]}" aria-pressed="${x[0] === on}">${x[1]}</button>`).join('')}</div>`;
    return `<div class="jobv" data-tab="${W.part}"><div class="jobh">${ava(j)}<span class="txt"><h2>${esc(j.title)}</h2>${j.note ? `<small>${esc(j.note)}</small>` : ''}</span><button type="button" class="ib" data-act="edit" data-page="${j.id}" aria-label="Править работу">${ic('edit')}</button></div>
    ${j.body ? `<details class="about"><summary>О работе${ic('down')}</summary><div class="md">${md(j.body, true)}</div>${wordsOf(j)}</details>` : ''}
    <div class="j-tabs">${tabs('jobPart', [['notes', 'Записи'], ['tasks', `Задачи ${open || ''}`]], W.part)}</div>
    <div class="cols"><section class="j-notes"><div class="h2r j-h"><h2>Записи</h2><button type="button" class="btn q" data-act="newNote">${ic('plus')}Запись</button></div>${n.length > 1 ? `<button type="button" class="btn q by" data-act="jobBy" data-t="${W.by === 'day' ? 'topic' : 'day'}" aria-label="Записи ${W.by === 'day' ? 'по дням. Показать по темам' : 'по темам. Показать по дням'}">${ic('sort')}${W.by === 'day' ? 'По дням' : 'По темам'}</button>` : ''}
    ${heads.map(h => `<h3 class="mon">${esc(h)}</h3>${n.filter(p => key(p) === h).map(noteCard).join('')}`).join('') || '<p class="none">Записей пока нет. Что сегодня было на работе?</p>'}</section>
    <section class="j-tasks"><div class="h2r j-h"><h2>Задачи</h2><button type="button" class="btn q" data-act="newTask">${ic('plus')}Задача</button></div>${packs(t, { job: false }) || '<p class="none">Задач пока нет</p>'}</section></div>
    ${back.length ? `<details><summary>${ic('cal')}Где упоминается<span class="soft">${back.length}</span>${ic('down')}</summary>${back.slice(0, 100).map(d => `<button type="button" class="ment" data-go="${d.id}"><b>${d.day ? short(d.day) : secName(d.section)}</b><span>${esc(titleOf(d))}</span></button>`).join('')}</details>` : ''}
    <button type="button" class="btn chr" data-act="hist">${ic('hist')}Версии страницы работы</button></div>`;
  }
  const noteView = p => { const j = Store.get(p.own); return `<article class="paper isle"><header><button type="button" class="crumb" data-go="${j.id}">${dot(j)}${esc(j.title)}</button><h2>${esc(p.title)}</h2><small>${esc([cap(near(p.work.on)), p.note].filter(Boolean).join(', '))}</small></header><div class="md">${md(p.body, true) || '<p class="soft">Страница пустая</p>'}</div>${wordsOf(p)}${duo() ? `<div class="acts"><button type="button" class="btn p" data-act="add" data-page="${p.id}">${ic('plus')}Дополнить</button><button type="button" class="btn" data-act="edit" data-page="${p.id}">${ic('edit')}Править</button><button type="button" class="btn" data-act="toTask" data-page="${p.id}">${ic('check')}Сделать задачей</button><button type="button" class="btn" data-act="hist">${ic('hist')}Версии</button></div>` : ''}</article>`; };
  const view = p => p.own ? noteView(p) : jobView(p);

  /* ── Раздел «Задачи»: все дела — свои, по работе, о родных, людях и местах ── */
  const refsOf = t => (t.refs || []).map(id => Store.get(id)).filter(Boolean), mineOnly = t => !t.page && refsOf(t).every(p => /me|notes/.test(p.section));
  const GROUPS = [['', 'Все', 'list'], ['me', 'Мои', 'me'], ['work', 'Работа', 'work'], ['family', 'Семья', 'home'], ['people', 'Люди', 'people'], ['places', 'Места', 'pin']], inside = (t, w) => !w || (w === 'work' ? !!jobOf(t) : w === 'me' ? mineOnly(t) : refsOf(t).some(p => p.section === w));
  const WHEN = [['lists', 'Списки'], ['days', 'По дням'], ['done', 'Готово']], byDone = l => [...l].sort((x, y) => x.done < y.done ? 1 : -1);
  /** Группы, в которых что-то есть, и страницы внутри группы: работы, люди, места с задачами. */
  const groups = () => GROUPS.filter(g => !g[0] || g[0] === W.who || Store.tasks.some(t => inside(t, g[0]))), within = w => w === 'work' ? jobs().filter(j => Store.tasks.some(t => t.page === j.id)) : /family|people|places/.test(w) ? [...new Set(Store.tasks.flatMap(refsOf).filter(p => p.section === w))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru')) : [];
  const picked = () => { if (W.of && !Store.get(W.of)) W.of = 0; return Store.tasks.filter(t => inside(t, W.who) && (!W.of || t.page === W.of || t.refs?.includes(W.of))); };
  /** Столбцы доски: { k, t — название, f — какие задачи, day — срок новой или перетащенной сюда }. У списков k — место (putIn). */
  const cols = () => W.when === 'lists' ? HOMES.map(([k, t]) => ({ k, t, f: x => homeOf(x) === k }))
    : [...(Store.tasks.some(isLate) ? [{ k: 'late', t: 'Просрочено', f: isLate }] : []), { k: 'today', t: 'Сегодня', f: isNow, day: today() }, { k: 'tomorrow', t: 'Завтра', f: t => t.day === shift(1), day: shift(1) }, { k: 'later', t: 'Позже', f: t => t.day > shift(1), day: shift(7) }, { k: 'none', t: 'Без срока', f: t => !t.day, day: '' }];
  /** Столбец, открытый на телефоне. */
  const colNow = () => { const c = cols(); return W.when === 'lists' ? c.find(x => x.k === W.pile) || c[0] : c.find(x => x.k === W.day) || c.find(x => x.k === 'today'); };
  function tasks() {
    const f = picked(), a = f.filter(t => t.status !== 'done'), old = Store.oldPlans(), lists = W.when === 'lists', done = W.when === 'done', C = done ? [] : cols(), now = done ? null : colNow(), who = W.of ? nameOf(Store.get(W.of)) : W.who ? GROUPS.find(g => g[0] === W.who)[1] : '';
    const none = t => `<p class="none">${t}</p>`, by = (l, key) => [...new Set(l.map(key))].map(k => [k, l.filter(t => key(t) === k)]);
    const EMPTY = { me: 'Сюда сами попадают задачи о вас, семье и людях', work: 'Сюда сами попадают задачи, у которых выбрана работа', all: 'Сюда попадает всё остальное' }, plus = k => `<button type="button" class="plus" data-act="newTask" data-place="${k}">${ic('plus')}Задача</button>`;
    /** Подсписок внутри основного: сворачивается, сам принимает перетащенную задачу. */
    const sub = (s, l) => { const open = !W.shut.includes(s.k), t = l.filter(x => placeOf(x) === s.k); return `<section class="subl" data-drop="${s.k}"><header><button type="button" class="subh" data-act="subOpen" data-k="${s.k}" aria-expanded="${open}">${ic('down')}${s.job ? dot(s.job) : ''}<b>${esc(s.t)}</b><span class="cnt">${t.length}</span></button><button type="button" class="ib" data-act="newTask" data-place="${s.k}" aria-label="Задача в «${esc(s.t)}»">${ic('plus')}</button>${s.job ? `<button type="button" class="ib" data-go="${s.job.id}" aria-label="Открыть работу «${esc(s.t)}»">${ic('next')}</button>` : `<button type="button" class="ib" data-act="listEdit" data-id="${s.id}" aria-label="Править подсписок «${esc(s.t)}»">${ic('edit')}</button>`}</header>${open ? t.map(x => row(x, { drag: true, brief: true, list: false, job: !s.job })).join('') : ''}</section>`; };
    const pile = c => { const l = a.filter(c.f), own = l.filter(t => placeOf(t) === c.k), S = subsOf(c.k); return `<section class="col" data-drop="${c.k}"><h3>${esc(c.t)}<span class="cnt">${l.length}</span></h3>${plus(c.k)}${own.map(t => row(t, { drag: true, brief: true, list: false })).join('') || (l.length || S.length ? '' : none(EMPTY[c.k] + (Store.tasks.length ? '' : '. Напишите первую или запишите план в день: он сам станет задачей')))}${S.map(s => sub(s, l)).join('')}<button type="button" class="add" data-act="listNew" data-home="${c.k}">${ic('plus')}Подсписок</button>${ready(f.filter(t => t.status === 'done' && c.f(t)))}</section>`; };
    const col = c => {
      if (lists) return pile(c);
      const l = a.filter(c.f), o = { drag: true, brief: true, day: /late|later/.test(c.k) }, fin = c.k === 'today' ? f.filter(t => t.status === 'done' && t.done === today()) : [];
      const say = !Store.tasks.length ? 'Задач пока нет. Напишите первую или запишите план в день: он сам станет задачей.' : c.k === 'today' ? 'На сегодня всё сделано' : '';
      return `<section class="col" ${c.k === 'late' ? '' : `data-drop="${c.k}"`}><h3 class="${c.k === 'late' ? 'late' : ''}">${esc(c.t)}<span class="cnt ${c.k === 'late' ? 'late' : ''}">${l.length}</span></h3>
        ${c.k === 'late' ? '' : `<button type="button" class="plus" data-act="newTask" data-day="${c.day}" data-col="${c.k}">${ic('plus')}Задача</button>`}${l.map(t => row(t, o)).join('') || (say ? none(say) : '')}${ready(fin)}</section>`;
    };
    return `<div class="all">` + (duo() ? ptop('Задачи', `<button type="button" class="btn" data-act="newTask">${ic('plus')}Задача</button>`) : '')
      + `<div class="thead"><div class="seg" role="group" aria-label="Как показать">${WHEN.map(x => `<button type="button" data-act="taskWhen" data-t="${x[0]}" aria-pressed="${x[0] === W.when}">${x[1]}</button>`).join('')}</div>${groups().length > 1 || W.who ? `<button type="button" class="ib pickw${who ? ' on' : ''}" data-act="taskFilter" aria-label="Чьи задачи${who ? ': ' + esc(who) : ''}" aria-haspopup="dialog">${ic('filter')}</button>` : ''}</div>`
      + (who ? `<div class="chips"><button type="button" data-act="taskWho" data-t="" aria-pressed="true" aria-label="Показать все задачи, сейчас ${esc(who)}">${esc(who)}${ic('close')}</button></div>` : '')
      + (old.length ? `<section class="offer isle"><b>В дневнике ${old.length} ${plural(old.length, 'невыполненный план', 'невыполненных плана', 'невыполненных планов')}</b><p>Сделать их задачами? Новые планы становятся задачами сами.</p><div class="acts"><button type="button" class="btn p" data-act="oldPlans">Посмотреть</button><button type="button" class="btn" data-act="noPlans">Не надо</button></div></section>` : '')
      + (done ? by(byDone(f.filter(t => t.status === 'done')).slice(0, 200), t => t.done >= shift(-6) ? cap(near(t.done)) : 'Раньше').map(([h, l]) => pack(h, l)).join('') || none('Готовых задач пока нет')
        : duo() ? `<div class="brd flt" style="--n:${C.length}">${C.map(col).join('')}</div>`
        : `<div class="chips flt" role="group" aria-label="${lists ? 'Списки' : 'Дни'}">${C.map(c => `<button type="button" data-act="taskCol" data-t="${c.k}" aria-pressed="${c === now || c.k === now.k}" class="${c.k === 'late' ? 'bad' : ''}">${esc(c.t)} <span class="n">${a.filter(c.f).length || ''}</span></button>`).join('')}</div>${col(now)}`) + '</div>';
  }
  /** Отбор: чьи задачи показывать. */
  function filterWin() {
    const n = f => live().filter(f).length, b = (act, on, body) => `<button type="button" class="lnb" ${act} ${on ? 'aria-current="true"' : ''}>${body}</button>`;
    sheet('Чьи задачи', groups().map(([w, t, i]) => b(`data-act="taskWho" data-t="${w}"`, W.who === w && !W.of, `${ic(i)}<span class="txt"><b>${t}</b></span><span class="cnt">${n(x => inside(x, w))}</span>`)
      + within(w).map(p => b(`data-act="taskOf" data-id="${p.id}" data-t="${w}"`, W.of === p.id, `<span class="txt sub"><b>${esc(nameOf(p))}</b></span><span class="cnt">${n(x => x.page === p.id || x.refs?.includes(p.id))}</span>`)).join('')).join(''));
  }
  /** Новый подсписок, новое название, другой основной список или удаление. */
  function listWin(l, home) {
    const o = { home: l?.home || home || W.pile };
    const el = sheet(l ? 'Подсписок' : 'Новый подсписок', `<label class="fld">Название<input class="inp big" id="l-t" data-f maxlength="40" enterkeyhint="done" autocomplete="off" value="${esc(l?.title || '')}" placeholder="Например, Покупки"></label><div class="fld">В каком списке<div class="seg" data-choose="home" role="group" aria-label="В каком списке">${HOMES.map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${k === o.home}">${n}</button>`).join('')}</div></div><div class="acts"><button type="button" class="btn p" id="l-ok">${l ? 'Сохранить' : 'Создать'}</button>${l ? '<button type="button" class="btn bad" id="l-del">Удалить</button>' : ''}</div>`), i = el.querySelector('#l-t'), ok = el.querySelector('#l-ok'), del = el.querySelector('#l-del'); picks(el, o);
    ok.onclick = () => { const t = i.value.trim(); if (!t) { i.focus(); return toast('Напишите название'); } busy(ok, async () => { const r = await Store.list('diary_list_save', { p_id: l?.id || null, p_title: t, p_home: o.home }); if (sheetEl === el) shut(); W.when = 'lists'; W.pile = r.home; draw(); toast(l ? 'Сохранено' : `Подсписок «${r.title}» создан`); }); };
    i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && !ok.disabled) { e.preventDefault(); ok.click(); } };
    if (del) del.onclick = async () => { const n = Store.tasks.filter(t => t.list === l.id).length; if (!await KuArcade.confirm(`Подсписок «${l.title}» исчезнет.${n ? ` Его задачи останутся в списке «${DiaryPlans.homeName(l.home || 'all')}».` : ''}`, { title: 'УДАЛИТЬ ПОДСПИСОК?', ok: 'Удалить', cancel: 'Отмена', danger: true })) return; busy(del, async () => { await Store.list('diary_list_drop', { p_id: l.id }); if (sheetEl === el) shut(); draw(); toast('Подсписок удалён'); }); };
  }
  /** На странице человека, места, заметки: задачи о них. */
  const about = p => { const l = Store.tasks.filter(t => t.refs?.includes(p.id)); return l.filter(t => t.status !== 'done').map(t => row(t, { but: p.id })).join('') + ready(l.filter(t => t.status === 'done'), { but: p.id }); };
  /** Разовый список прежних планов. Отмечены те, что ещё впереди или записаны недавно без срока. */
  function oldWin() {
    const l = Store.oldPlans(), G = [['Срок впереди', x => x.day >= today(), true], ['Без срока', x => !x.day, false], ['Срок уже прошёл', x => x.day && x.day < today(), false]], fresh = shift(-30);
    const el = sheet('Планы из дневника', `<p class="soft">Снимите лишнее. Текст в днях не изменится, а отметка «готово» будет общей.</p>${G.map(([h, f, on]) => { const s = l.map((x, i) => [x, i]).filter(([x]) => f(x)); return s.length ? `<h3>${h}</h3>${s.map(([x, i]) => `<label class="check"><input type="checkbox" data-i="${i}" ${on || !x.day && x.from >= fresh ? 'checked' : ''}><span><b>${esc(x.title)}</b><small>${esc([x.day && cap(near(x.day)) + (x.time ? ' в ' + hm(x.time) : ''), ...x.refs.map(r => Store.get(r)).filter(Boolean).map(nameOf), 'записано ' + short(x.from)].filter(Boolean).join(', '))}</small></span></label>`).join('')}` : ''; }).join('')}<div class="acts"><button type="button" class="btn p" id="o-ok"></button><button type="button" class="btn" data-act="noPlans">Не надо</button></div>`);
    const ok = el.querySelector('#o-ok'), on = () => [...el.querySelectorAll('[data-i]:checked')].map(x => l[x.dataset.i]), upd = () => { const n = on().length; ok.textContent = n ? `Создать (${n})` : 'Создать'; ok.disabled = !n; }; el.addEventListener('change', upd); upd();
    ok.onclick = () => busy(ok, async () => { const r = await Store.takePlans(on()); if (sheetEl === el) shut(); W.when = 'all'; draw(); toast(`Задач создано: ${r.made}`, r.id); });
  }
  /** Поиск: задачи и записи по работе отдельными списками. */
  function found(q) {
    const s = DiaryText.stems(q), t = Store.tasks.filter(x => s.length && s.every(w => DiaryText.norm([x.title, x.note, jobOf(x)?.title, ...refsOf(x).flatMap(p => [nameOf(p), p.title])].join(' ')).includes(w))), n = Store.all().filter(p => isNote(p) && DiaryText.found({ ...p, note: p.note + ' ' + Store.get(p.own).title }, q)).sort((a, b) => a.work.on < b.work.on ? 1 : -1);
    return (t.length ? `<h2 class="mon">Задачи</h2><div class="isle lns">${t.slice(0, 50).map(x => row(x)).join('')}</div>` : '') + (n.length ? `<h2 class="mon">По работе</h2>${n.slice(0, 50).map(p => `<button type="button" class="jn isle ${chosen(p) ? 'sel' : ''}" data-go="${p.id}"><span class="m">${dot(Store.get(p.own))}${esc(Store.get(p.own).title)}, ${near(p.work.on)}</span><h3>${esc(p.title)}</h3><p>${esc(lead(p))}</p></button>`).join('')}` : '');
  }
  /** Задачи для архива. */
  const text = () => '# Задачи\n' + Object.entries({ new: 'Новые', doing: 'В работе', done: 'Готово' }).map(([s, h]) => { const l = Store.tasks.filter(t => t.status === s); return l.length ? `\n## ${h}\n` + l.map(t => `- [${s === 'done' ? 'x' : ' '}] ${t.title} (${[placeName(placeOf(t)), inJob(t) ? '' : jobOf(t)?.title, ...refsOf(t).map(nameOf), t.day ? long(t.day) + (t.time ? ', ' + t.time : '') : 'без срока'].filter(Boolean).join(', ')})${t.note ? '\n  ' + t.note.replace(/\n/g, '\n  ') : ''}`).join('\n') + '\n' : ''; }).join('');

  /* ── Окна ── */
  const pickJob = (on, none) => { const J = jobs(); return J.length ? `<div class="fld">Работа<div class="chips" data-choose="page" role="group" aria-label="Работа">${none ? `<button type="button" data-v="0" aria-pressed="${!on}">Без работы</button>` : ''}${J.map(j => `<button type="button" data-v="${j.id}" aria-pressed="${on === j.id}">${dot(j)}${esc(j.title)}</button>`).join('')}</div></div>` : ''; };
  /** Выбор кнопками внутри окна: значение ложится в o, потом — fn. */
  const picks = (el, o, fn) => el.querySelectorAll('[data-choose]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; o[g.dataset.choose] = b.dataset.v; for (const x of g.querySelectorAll('[data-v]')) x.setAttribute('aria-pressed', x === b); fn?.(); }));
  const nowJob = () => { const p = sec === 'work' && Store.get(cur); return p ? p.own || p.id : sec === 'task' && isJob(Store.get(W.of)) ? W.of : 0; }, nowRefs = () => sec === 'task' && W.of && !isJob(Store.get(W.of)) ? [W.of] : [];
  const old = '<div class="says">Это ваш несохранённый текст<button type="button" id="w-reset">Сбросить</button></div>';
  /** О ком и где задача: выбранные кнопками, остальные — поиском тут же, без второго окна. */
  function refsBox(box, o, fn) {
    let open = false, s = '';
    const show = () => {
      const on = o.refs.map(id => Store.get(id)).filter(Boolean), n = DiaryText.norm(s), pool = Store.all().filter(p => !p.own && /me|family|people|places|notes/.test(p.section) && !o.refs.includes(p.id) && (p.section !== 'me' || p.self) && (n || p.section !== 'notes')), hit = (n ? pool.filter(p => DiaryText.norm([nameOf(p), p.title, p.note, ...p.names].join(' ')).includes(n)) : pool).slice(0, 6);
      box.innerHTML = `<div class="chips">${on.map(p => `<button type="button" data-off="${p.id}" aria-pressed="true" aria-label="Убрать: ${esc(nameOf(p))}">${esc(nameOf(p))}${ic('close')}</button>`).join('')}${o.refs.length < 10 && !open ? `<button type="button" data-more="1">${ic('plus')}${on.length ? 'Ещё' : 'Человек или место'}</button>` : ''}</div>${open ? `<input class="inp" type="search" data-find="1" placeholder="Имя, место или заметка" aria-label="Найти человека или место" autocomplete="off" value="${esc(s)}"><div class="isle hits">${hit.map(p => line(p, p.note, '', `data-on="${p.id}"`)).join('') || '<p class="none">Никого не нашлось</p>'}</div>` : ''}`;
    };
    box.addEventListener('input', e => { if (!e.target.dataset.find) return; e.stopPropagation(); s = e.target.value; show(); const i = box.querySelector('[data-find]'); i.focus(); i.setSelectionRange(9e3, 9e3); });
    box.addEventListener('click', e => { const b = e.target.closest('[data-off],[data-more],[data-on]'); if (!b) return; if (b.dataset.more) open = true; else { const id = +(b.dataset.on || b.dataset.off); o.refs = b.dataset.on ? [...o.refs, id] : o.refs.filter(x => x !== id); open = false; s = ''; fn(); } show(); box.querySelector('[data-find]')?.focus(); });
    show();
  }
  async function taskWin(t, d = {}) {
    const key = 'task' + (t?.id || ''), kept = d.from ? null : await Store.draft.get(key), from = t ? { ...t, page: t.page || 0, time: t.time || '', day: t.day || '', at: t.remind === 'own' ? t.bell : '' } : { title: '', note: '', page: nowJob(), refs: nowRefs(), day: '', time: '', remind: 'none', at: '', status: 'new', ...d.from }, o = { ...from, ...kept, ...(d.day ? { day: d.day } : {}) }; o.page = Store.get(o.page) ? +o.page : 0; o.list = Store.lists.some(l => l.id === +o.list) ? +o.list : 0; o.home = o.home || ''; o.refs = [...(o.refs || [])]; const day0 = t?.src && Store.get(t.src), base = kept && t ? kept.rev : t?.rev, req = kept?.req || 'site' + Date.now() + Math.random().toString(36).slice(2);      // номер хранится с черновиком: повтор после обрыва связи не создаст вторую задачу
    const el = sheet(d.any ? 'Добавить' : t ? 'Задача' : 'Новая задача', `${d.any ? kinds('task') : ''}${kept ? old : ''}<label class="fld">Что сделать<input class="inp big" id="t-title" data-f maxlength="200" value="${esc(o.title)}" placeholder="Например, позвонить поставщику"></label>${day0 ? `<button type="button" class="crumb" data-go="${day0.id}">${ic('cal')}Из плана: ${esc(long(day0.day))}</button>` : ''}<div class="fld">О ком и где<div id="t-refs"></div></div>${pickJob(o.page, true)}<div class="fld">Список<div id="t-list"></div></div>
      <div class="fld">Срок<div class="chips" id="t-quick" role="group" aria-label="Срок"><button type="button" data-d="${today()}">Сегодня</button><button type="button" data-d="${shift(1)}">Завтра</button><button type="button" data-d="">Без срока</button></div></div><div class="pair"><label class="fld">День<input class="inp" type="date" id="t-day" value="${esc(o.day)}"></label><label class="fld">Время<input class="inp" type="time" id="t-time" value="${esc(o.time)}"></label></div>
      <div class="fld">Напомнить в Telegram<div class="chips" data-choose="remind" role="group" aria-label="Напомнить в Telegram">${[['none', 'Не надо'], ['hour', 'За час'], ['morn', 'Утром в 9'], ['own', 'Своё время']].map(x => `<button type="button" data-v="${x[0]}" aria-pressed="${o.remind === x[0]}">${x[1]}</button>`).join('')}</div></div><label class="fld" id="t-own">Когда напомнить<input class="inp" type="datetime-local" id="t-at" value="${esc(o.at)}"></label><p class="tg" id="t-tg">${ic('bell')}<span></span></p>
      <div class="fld">Состояние<div class="seg" data-choose="status" role="group" aria-label="Состояние">${Object.entries(ST).map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="${v === o.status}">${n}</button>`).join('')}</div></div><label class="fld">Подробности<textarea id="t-note" maxlength="4000" placeholder="Если нужны">${esc(o.note)}</textarea></label>
      <div class="acts"><button type="button" class="btn p" id="t-ok">${t ? 'Сохранить' : 'Добавить задачу'}</button>${t ? '<button type="button" class="btn bad" id="t-del">Удалить</button>' : ''}</div>`);
    const f = s => el.querySelector(s), bell = () => o.remind === 'hour' && o.day && o.time ? (x => iso(x) + 'T' + two(x.getHours()) + ':' + two(x.getMinutes()))(new Date(+new Date(`${o.day}T${o.time}`) - 36e5)) : o.remind === 'morn' && o.day ? o.day + 'T09:00' : o.remind === 'own' ? o.at : '';
    /** Список: основной — кнопками, подсписки под ним. Пока не выбран руками, следует за работой и людьми. */
    const lay = () => { const at = homeOf(o); f('#t-list').innerHTML = `<div class="seg" role="group" aria-label="Основной список">${HOMES.map(([k, n]) => `<button type="button" data-home="${k}" aria-pressed="${k === at}">${n}</button>`).join('')}</div>${subsOf(at).some(s => s.id) ? `<div class="chips" role="group" aria-label="Подсписок"><button type="button" data-l="0" aria-pressed="${!o.list}">${esc(inJob(o) ? jobOf(o)?.title : 'Без подсписка')}</button>${subsOf(at).filter(s => s.id).map(s => `<button type="button" data-l="${s.id}" aria-pressed="${o.list === s.id}">${esc(s.t)}</button>`).join('')}</div>` : ''}`; };
    const upd = () => {
      o.title = f('#t-title').value.trim(); o.note = f('#t-note').value.trim(); o.day = f('#t-day').value; f('#t-time').disabled = !o.day; if (!o.day) f('#t-time').value = ''; o.time = f('#t-time').value; o.at = f('#t-at').value; for (const b of f('#t-quick').children) b.setAttribute('aria-pressed', b.dataset.d === o.day);
      f('#t-own').hidden = o.remind !== 'own'; f('#t-tg').hidden = o.remind === 'none'; const b = bell();
      f('#t-tg span').textContent = Store.get(o.page)?.hidden || o.refs.some(r => Store.get(r)?.hidden) ? 'Задача связана с личной страницей: по ней бот не пишет.' : !b ? { hour: 'Чтобы напомнить за час, укажите день и время', morn: 'Чтобы напомнить утром, укажите день', own: 'Выберите день и время напоминания' }[o.remind] : b <= nowAt() ? 'Это время уже прошло: напоминание не придёт' : `Бот KuApp пришлёт напоминание: ${near(b.slice(0, 10))} в ${hm(b.slice(11))}. В нём только название и срок.`;
    };
    const dr = drafts(el, key, () => { upd(); return { title: o.title, note: o.note, page: +o.page, list: +o.list, home: o.home, refs: o.refs, day: o.day, time: o.time, remind: o.remind, at: o.at, status: o.status, req }; }, base); el.addEventListener('input', upd); picks(el, o, () => { if (+o.page !== page0) { page0 = o.page = +o.page; if (!o.list) o.home = ''; lay(); } upd(); if (o.title) dr.now(); }); let page0 = o.page; upd(); lay();
    f('#t-list').onclick = e => { const b = e.target.closest('button'); if (!b) return; const at = homeOf(o); if (b.dataset.l) { o.home = +b.dataset.l ? '' : at; o.list = +b.dataset.l; } else { o.list = 0; o.home = b.dataset.home; } lay(); if (o.title) dr.now(); };
    refsBox(f('#t-refs'), o, () => { lay(); upd(); if (o.title) dr.now(); });
    f('#t-quick').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { f('#t-day').value = b.dataset.d; upd(); if (o.title) dr.now(); } }; if (kept) f('#w-reset').onclick = async () => { await dr.drop(); shut(); taskWin(t, d); };
    const ok = f('#t-ok'); ok.onclick = () => busy(ok, async () => {
      upd(); if (!o.title) { f('#t-title').focus(); return toast('Напишите, что сделать'); } if (o.remind !== 'none' && !bell()) { f(o.remind === 'own' ? '#t-at' : !o.day ? '#t-day' : '#t-time').focus(); return toast('Не хватает времени для напоминания'); }
      dr.now(); const send = rev => Store.duty('diary_task_save', t?.id, () => ({ p_task: { ...(t ? { id: t.id, base: rev } : {}), title: o.title, note: o.note, page: +o.page || null, list: +o.list || null, home: o.home, refs: o.refs, status: o.status, day: o.day, time: o.time, remind: o.remind, bell: o.remind === 'own' ? o.at : '' }, p_req: t ? '' : req }));
      let r = await send(base); if (!r.ok) { if (!Store.task(t.id)) throw new Error('Задачу удалили на другом устройстве.'); if (!await KuArcade.confirm('Пока вы правили, её изменил Claude или другое устройство. Записать ваш вариант?', { title: 'ЗАДАЧА ИЗМЕНИЛАСЬ', ok: 'Записать мой', cancel: 'Отмена' })) return; r = await send(Store.task(t.id).rev); if (!r.ok) throw new Error('Задача снова изменилась. Попробуйте ещё раз.'); }
      await dr.drop(); if (sheetEl === el) shut(); draw(); toast(t ? 'Сохранено' : 'Задача добавлена', r.id);
    });
    const del = f('#t-del'); if (del) del.onclick = () => busy(del, async () => { const r = await Store.duty('diary_task_delete', t.id, x => ({ p_id: x.id, p_base: x.rev }), true); if (!r.ok) throw new Error('Задача только что изменилась. Попробуйте ещё раз.'); await dr.drop(); shut(); draw(); toast('Задача удалена', r.id); });
  }
  /** Отметка прямо в списке; рядом с сообщением — «Отменить». */
  const mark = (id, st, say, btn) => busy(btn || {}, async () => { const r = await Store.duty('diary_task_status', id, t => ({ p_id: t.id, p_base: t.rev, p_status: st }), true); if (!r.ok) throw new Error('Не получилось, попробуйте ещё раз.'); draw(); toast(say, r.id); });

  /** Сохранить страницу работы или запись; чужую правку поверх не затираем без вопроса. */
  async function put(p, x, what) {
    const send = rev => Store.save(() => [p ? whole(p, { ...x, base: rev }) : { section: 'work', day: null, names: [], ...x }], `${p ? 'Исправлено' : 'Создано'} на сайте: ${x.title}`); let r = await send(what.base);
    if (!r.ok) {
      if (r.taken) throw new Error('Работа с таким названием уже есть.'); const now = p && Store.get(p.id); if (!now) throw new Error(p ? 'Страницу удалили на другом устройстве.' : 'Не получилось, попробуйте ещё раз.');
      if (!await KuArcade.confirm('Пока вы правили, её изменил Claude или другое устройство. Записать ваш вариант? Нынешний останется в прежних версиях.', { title: 'СТРАНИЦА ИЗМЕНИЛАСЬ', ok: 'Записать мой', cancel: 'Отмена' })) return null; r = await send(now.rev); if (!r.ok) throw new Error('Страница снова изменилась. Попробуйте ещё раз.');
    }
    return r.pages[0].id;
  }
  const erase = (btn, p, dr, ask) => { btn.onclick = async () => { if (!await KuArcade.confirm(ask + ' Вернуть можно 30 дней: «Ещё» → «Что менялось».', { title: 'УДАЛИТЬ?', ok: 'Удалить', cancel: 'Отмена', danger: true })) return;
    busy(btn, async () => { const r = await Store.save(() => [whole(Store.get(p.id) || p, { gone: true })], 'Удалено на сайте: ' + p.title); if (!r.ok) throw new Error('Страница только что изменилась. Посмотрите её ещё раз.'); await dr.drop(); shut(); if (!landed(p.own || 0)) { cur = p.own || 0; if (!p.own) enter(); showAt(p.own ? 'read' : 'list'); } toast('Удалено', r.id); }); }; };
  async function noteWin(p, d = {}) {
    const J = jobs(); if (!J.length) { toast('Сначала добавьте работу'); return jobWin(null, d); }
    const key = 'wnote' + (p?.id || ''), kept = await Store.draft.get(key), o = { title: '', body: '', topic: '', on: d.day || today(), page: nowJob() || W.job || J[0].id, ...(p ? { title: p.title, body: p.body, topic: p.note, on: p.work.on, page: p.own } : {}), ...kept }; if (!isJob(Store.get(o.page))) o.page = J[0].id; o.page = +o.page; const base = kept && p ? kept.rev : p?.rev;
    const el = sheet(d.any ? 'Добавить' : 'Запись по работе', Editor.form({ open: !p, top: `${d.any ? kinds('note') : ''}${kept ? old : ''}`, title: `<input class="inp big" id="n-title" ${p ? '' : 'data-f'} maxlength="120" value="${esc(o.title)}" placeholder="Заголовок" aria-label="Заголовок">`,
      props: `${pickJob(o.page)}<div class="pair"><label class="fld">Тема<input class="inp" id="n-topic" maxlength="60" list="n-topics" value="${esc(o.topic)}" placeholder="Например, смены" autocomplete="off"></label><label class="fld">День<input class="inp" type="date" id="n-on" value="${esc(o.on)}"></label></div><datalist id="n-topics"></datalist>${p ? '<button type="button" class="btn bad" id="n-del">Удалить</button>' : ''}`,
      text: `<textarea id="n-body" maxlength="200000" placeholder="Что было" aria-label="Что было">${esc(o.body)}</textarea>`, ok: '<button type="button" class="btn p" id="n-ok">Сохранить</button>' }), 'page'), f = s => el.querySelector(s);
    const take = () => ({ title: f('#n-title').value.trim(), body: f('#n-body').value.trim(), topic: f('#n-topic').value.trim(), on: f('#n-on').value, page: +o.page }), tops = () => { f('#n-topics').innerHTML = [...new Set(notes(+o.page).map(x => x.note).filter(Boolean))].map(t => `<option value="${esc(t)}">`).join(''); }; tops();
    const dr = drafts(el, key, take, base); Editor.mount(el, { fresh: !p }); picks(el, o, () => { tops(); const x = take(); if (x.title || x.body) dr.now(); }); if (kept) f('#w-reset').onclick = async () => { await dr.drop(); shut(); noteWin(p, d); };
    const ok = f('#n-ok'); ok.onclick = () => busy(ok, async () => {
      const x = take(); if (!x.title) x.title = DiaryText.plain(x.body).slice(0, 40).replace(/\s\S*$/, m => m.length > 12 ? m : ''); if (!x.title) { f('#n-title').focus(); return toast('Напишите хотя бы слово'); } if (!x.on) return toast('Выберите день');
      dr.now(); const id = await put(p, { title: x.title, body: x.body, note: x.topic, own: x.page, work: { on: x.on } }, { base }); if (!id) return; await dr.drop(); if (sheetEl === el) shut(); if (landed(p ? id : x.page)) return toast('Записано'); q = null; sec = 'work'; W.job = x.page; W.part = 'notes'; cur = p ? id : x.page; showAt('read'); toast('Записано');
    });
    if (p) erase(f('#n-del'), p, dr, `Запись «${p.title}» исчезнет.`);
  }
  async function jobWin(p, d = {}) {
    const key = 'job' + (p?.id || ''), kept = await Store.draft.get(key), used = new Set(jobs().map(j => j.work.color)), o = { title: '', note: '', body: '', color: TINT.find(t => !used.has(t[0]))?.[0] || 'notes', hidden: false, ...(p ? { title: p.title, note: p.note, body: p.body, color: tint(p), hidden: p.hidden } : {}), ...kept }, base = kept && p ? kept.rev : p?.rev;
    const el = sheet(p ? 'Править работу' : 'Новая работа', Editor.form({ open: true, head: p ? '' : 'Новая работа', top: kept ? old : '', title: `<input class="inp big" id="j-title" ${p ? '' : 'data-f'} maxlength="120" value="${esc(o.title)}" placeholder="Например, Кофейня «Арча»" aria-label="Название">`,
      props: `<label class="fld">Кем работаете<input class="inp" id="j-note" maxlength="300" value="${esc(o.note)}"></label><div class="fld">Цвет<div class="chips" data-choose="color" role="group" aria-label="Цвет">${TINT.map(t => `<button type="button" data-v="${t[0]}" aria-pressed="${o.color === t[0]}"><i class="dot" style="--c:var(--g-${t[0]})"></i>${t[1]}</button>`).join('')}</div></div>
      <label class="check"><input type="checkbox" id="j-hid" ${o.hidden ? 'checked' : ''}><span><b>Личное</b><small>Работа, её записи и задачи не видны, пока не включите показ. Напоминаний по ним не будет. Claude не открывает без вашей прямой просьбы.</small></span></label>${p ? '<button type="button" class="btn bad" id="j-del">Удалить</button>' : ''}`,
      text: `<textarea id="j-body" maxlength="200000" placeholder="О работе: адрес, график, договорённости – если нужно" aria-label="О работе">${esc(o.body)}</textarea>`, ok: '<button type="button" class="btn p" id="j-ok">Сохранить</button>' }), 'page'), f = s => el.querySelector(s);
    const take = () => ({ title: f('#j-title').value.trim(), note: f('#j-note').value.trim(), body: f('#j-body').value.trim(), hidden: f('#j-hid').checked, color: o.color }), dr = drafts(el, key, take, base); Editor.mount(el, { fresh: !p }); picks(el, o, () => take().title && dr.now()); if (kept) f('#w-reset').onclick = async () => { await dr.drop(); shut(); jobWin(p, d); };
    const ok = f('#j-ok'); ok.onclick = () => busy(ok, async () => {
      const { color, ...x } = take(); if (!x.title) { f('#j-title').focus(); return toast('Нужно название'); } if (jobs().some(j => j.id !== p?.id && DiaryText.norm(j.title) === DiaryText.norm(x.title))) return toast(`Работа «${x.title}» уже есть`);
      dr.now(); const id = await put(p, { ...x, own: null, work: { color } }, { base }); if (!id) return; await dr.drop(); if (sheetEl === el) shut(); if (landed(id)) return toast(x.hidden && !Store.priv ? 'Сохранено. Работа личная: показать можно через «Ещё»' : 'Сохранено'); q = null; sec = 'work'; cur = W.job = id; if (x.hidden && !Store.priv) { cur = 0; enter(); showAt('list'); return toast('Сохранено. Работа личная: показать можно через «Ещё»'); } if (!p) W.part = 'notes'; showAt('read'); toast('Сохранено');
    });
    if (p) { const n = notes(p.id).length, t = Store.tasks.filter(x => x.page === p.id).length; erase(f('#j-del'), p, dr, `«${p.title}» исчезнет${n || t ? ` вместе с записями (${n}) и задачами (${t})` : ''}.`); }
  }
  /** Зашли в раздел: на широком экране справа — последняя открытая работа. */
  function enter() { const j = Store.get(W.job), a = isJob(j) ? j : jobs()[0]; cur = duo() && a ? a.id : 0; }
  /** «Назад» с записи — к её работе. */
  function back() { const p = Store.get(cur); if (sec !== 'work' || q !== null || !p?.own || document.body.dataset.view !== 'read') return false; cur = p.own; showAt('read'); return true; }

  Object.assign(Acts, {
    task: d => { const t = Store.task(d.id); if (t) taskWin(t); }, newTask: (d, b) => {
      if (d.any) return taskWin(null, { any: d.any }); const here = sec === 'task' && !graphOn && q === null;
      const k = d.place || (here && W.when === 'lists' && !duo() ? colNow().k : ''); quick({ day: d.day ?? (k || !here || W.when === 'lists' ? '' : today()), page: nowJob(), refs: nowRefs(), ...(k ? putIn(k) : {}), at: (d.col || d.place) && duo() ? b : null });
    }, taskFilter: filterWin, subOpen: d => { W.shut = W.shut.includes(d.k) ? W.shut.filter(x => x !== d.k) : [...W.shut, d.k]; keepView(); draw(); }, listNew: d => listWin(null, d?.home), listEdit: d => { const l = Store.lists.find(x => x.id === +d.id); if (l) listWin(l); }, taskCol: d => { if (W.when === 'lists') W.pile = d.t; else W.day = d.t; draw(); }, taskFor: d => { const p = Store.get(d.page); taskWin(null, { from: { title: '', note: '', page: 0, refs: [p.id], ...(p.day ? { refs: [] } : {}) } }); }, newNote: d => noteWin(null, { any: d.any }), newJob: () => jobWin(null),
    toTask: d => { const p = Store.get(d.page); taskWin(null, { from: { title: p.title, note: DiaryText.plain(p.body).slice(0, 4000), page: p.own } }); },
    taskTick: (d, b) => { const done = Store.task(d.id)?.status === 'done'; return mark(+d.id, done ? 'new' : 'done', done ? 'Вернули в новые' : 'Готово', b); }, taskStart: (d, b) => mark(+d.id, 'doing', 'Взяли в работу', b),
    tasks: d => { shut(); graphOn = false; q = null; sec = 'task'; W.when = d.t === 'done' ? 'done' : 'days'; W.day = d.t === 'today' && late() ? 'late' : 'today'; W.who = d.who || ''; W.of = 0; showAt('list'); }, taskWhen: d => { W.when = d.t; keepView(); draw(); },
    taskWho: d => { shut(); W.who = d.t; W.of = 0; draw(); }, taskOf: d => { shut(); W.who = d.t; W.of = +d.id; draw(); }, oldPlans: oldWin,
    noPlans: (d, b) => busy(b, async () => { await Store.takePlans([]); shut(); draw(); toast('Больше не предложим. Любой план можно сделать задачей прямо в дне'); }),
    toPlan: (d, b) => busy(b, async () => { const p = Store.get(cur), l = DiaryPlans.lines(p.body).find(x => x.n === +d.line), r = await Store.save(() => [whole(p, { plans: [DiaryPlans.make(l.line, p.day, Store.all(), Store.kin())] })], 'План стал задачей: ' + l.line.slice(0, 200)); if (!r.ok) throw new Error('Страница только что изменилась. Попробуйте ещё раз.'); draw(); toast('План стал задачей', r.id); }), jobPart: d => { W.part = d.t; draw(); }, jobBy: d => { W.by = d.t; draw(); }
  });
  /* Доска: задачу перетаскивают мышью в другой день или список; пальцем срок меняют в самой задаче. */
  const over = c => document.querySelectorAll('.over').forEach(x => x !== c && x.classList.remove('over'));
  const move = (id, x, say) => busy({}, async () => { const r = await Store.duty('diary_task_save', id, t => ({ p_task: { id: t.id, base: t.rev, ...x } }), true); if (!r.ok) throw new Error('Не получилось, попробуйте ещё раз.'); draw(); toast(say, r.id); });
  document.addEventListener('dragstart', e => { const k = e.target.closest?.('[data-drag]'); if (k) e.dataTransfer.setData('text/plain', k.dataset.drag); });
  document.addEventListener('dragover', e => { const c = e.target.closest?.('[data-drop]'); over(c); if (c) { e.preventDefault(); c.classList.add('over'); } });
  document.addEventListener('dragend', () => over());
  document.addEventListener('drop', e => {
    const at = e.target.closest?.('[data-drop]'), t = Store.task(e.dataTransfer.getData('text/plain')); over(); if (!at || !t) return; e.preventDefault(); const k = at.dataset.drop;
    if (W.when === 'lists') { if (placeOf(t) === k) return; const { page, list, ...x } = putIn(k); return move(t.id, { ...x, list: list || null, ...(page === undefined ? {} : { page: page || null }) }, placeName(k)); }
    const c = cols().find(x => x.k === k); if (!c || c.f(t)) return;
    move(t.id, { day: c.day, ...(c.day ? {} : { time: '' }), ...(c.day && !t.day && t.remind === 'none' ? { remind: 'morn' } : {}) }, c.day ? `Срок: ${near(c.day)}` : 'Без срока');
  });

  /** Вид задач помнит устройство: какая вкладка открыта и что свёрнуто. */
  const keepView = () => Store.draft.set('tasks-view', { when: W.when === 'done' ? 'lists' : W.when, shut: W.shut }), wake = async () => { const v = await Store.draft.get('tasks-view'); if (v) { W.when = v.when; W.shut = v.shut; } };

  return Object.assign(W, { wake, mainOf, placeOf, placeName, subsOf, homeOf, putIn, HOMES, showCol: colNow, jobAt: nowJob, taskWin, list, view, tasks, about, isLate, dueText, cols: () => W.when === 'done' ? [] : cols().map(c => c.k), today: todayBox, ofDay, found, text, ava, isNote, late, enter, back, key: () => [W.when, W.day, W.pile, W.who, W.of, W.part, W.by].join(), kind: () => { const p = Store.get(cur); return document.body.dataset.view === 'read' && p && (is('roomy') || W.part === 'notes') ? 'note' : 'task'; }, edit: p => p.own ? noteWin(p) : jobWin(p), reset: () => Object.assign(W, start) });
})();
