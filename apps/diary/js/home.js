'use strict';
/* «Главное» — первый экран дневника: большой календарь, важные и ближайшие задачи, последняя запись с её связями, недавнее и счёт.
 * Своих данных здесь нет: всё считается из Store, поэтому личное, пока оно скрыто, сюда не попадает. */
const Home = (() => {
  let month = '', pick = '', memo = null;                          // пусто — нынешний месяц и сегодня: в полночь меняются сами
  const H = { top: 0, back: false }, mon = () => month || today().slice(0, 7), on = () => pick || (mon() === today().slice(0, 7) ? today() : mon() + '-01');      // top — где стояла прокрутка; back — страницу открыли отсюда, «Назад» вернёт сюда
  const open = () => Store.tasks.filter(t => t.status !== 'done'), last = () => Store.all().filter(p => p.at).sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id);
  const card = (cls, h, link, body, label = h) => `<section class="isle hc ${cls}" aria-label="${label}"><header><h2>${h}</h2>${link}</header>${body}</section>`, lk = (a, t) => `<button type="button" class="btn q" ${a}>${t}</button>`;
  const day = v => { const d = new Date(v), x = iso(d); return [x, `${two(d.getHours())}:${two(d.getMinutes())}`]; }, kind = p => p.day ? 'День' : Work.isNote(p) ? Store.get(p.own)?.title || 'Работа' : p.section === 'work' ? 'Работа' : p.own ? nameOf(Store.get(p.own)) : { notes: 'Заметка', family: 'Семья', people: 'Человек', places: 'Место', me: 'О себе' }[p.section] || secName(p.section);

  /* ── Календарь ── */
  /** Клетка: запись дня и задачи со сроком. На телефоне — только знаки, содержание дня показываем под календарём. */
  function cell(d, p, t, big) {
    const now = today(), e = p && (titleOf(p) !== 'Без названия' ? p.title : lead(p).replace(/\.$/, '') || 'Запись'), n = p && t.length > 1 ? 1 : 2, star = t.some(x => x.star), say = long(d) + (p ? ', запись: ' + e : '') + (t.length ? `, задач: ${t.length}${star ? ', есть важная' : ''}` : '');
    const cls = `hd${p ? ' has' : ''}${d === now ? ' now' : ''}${!big && d === on() ? ' hp' : ''}`;
    if (!big) return `<button type="button" class="${cls}" data-act="homeDay" data-day="${d}" aria-pressed="${d === on()}" aria-label="${esc(say)}"><b>${dt(d).getDate()}</b><span class="dots">${p ? '<i></i>' : ''}${star ? ic('star') : t.length ? '<u></u>' : ''}</span></button>`;
    return `<button type="button" class="${cls}" ${p ? `data-go="${p.id}"` : `data-act="${d > now ? 'newTask' : 'add'}" data-day="${d}"`} aria-label="${esc(say)}${p ? '' : d > now ? ', поставить задачу' : ', записать'}"><b>${dt(d).getDate()}</b>${p ? `<span class="en${n === 1 ? ' one' : ''}">${esc(e)}</span>` : ''}${t.slice(0, n).map(x => `<span class="ht${x.star ? ' imp' : ''}">${x.star ? ic('star') : ''}<span>${esc(x.title)}</span></span>`).join('')}${t.length > n ? `<small>и ещё ${t.length - n}</small>` : ''}</button>`;
  }
  function cal() {
    const m = mon(), [y, k] = m.split('-').map(Number), big = duo(), has = new Map(Store.days().map(p => [p.day, p])), due = new Map(); for (const t of open()) if (t.day) (due.get(t.day) || due.set(t.day, []).get(t.day)).push(t);
    let g = '<i></i>'.repeat((new Date(y, k - 1, 1).getDay() + 6) % 7); for (let i = 1, n = new Date(y, k, 0).getDate(); i <= n; i++) { const d = `${m}-${two(i)}`; g += cell(d, has.get(d), due.get(d) || [], big); }
    const d = on(), p = has.get(d), t = due.get(d) || [], under = big ? '<div class="key"><span><i></i>запись дня</span><span><i class="t"></i>задача</span><span><i class="t imp"></i>важная задача</span></div>'
      : `<div class="hday"><h3>${cap(near(d))}</h3>${p ? `<button type="button" class="lnb" data-go="${p.id}"><i class="mark s-day"></i><span class="txt"><b>${esc(titleOf(p))}</b><small>${esc(lead(p).slice(0, 90))}</small></span>${ic('next')}</button>` : ''}${t.map(x => Work.row(x, { day: false })).join('')}${p ? '' : d > today() ? lk(`data-act="newTask" data-day="${d}"`, ic('plus') + 'Задача на этот день') : lk(`data-act="add" data-day="${d}"`, ic('plus') + 'Записать этот день')}</div>`;
    return card('h-cal', `${MN[k - 1]} ${y}`, `${m === today().slice(0, 7) ? '' : lk('data-act="homeMonth" data-n="0"', 'Сегодня')}<button type="button" class="ib" data-act="homeMonth" data-n="-1" aria-label="Прошлый месяц">${ic('back')}</button><button type="button" class="ib" data-act="homeMonth" data-n="1" aria-label="Следующий месяц">${ic('next')}</button>`, `<div class="hg">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<small>${x}</small>`).join('')}${g}</div>${under}`, 'Календарь');
  }

  /* ── Задачи ── */
  function tasks() {
    const l = open(), now = today(), imp = l.filter(t => t.star), soon = l.filter(t => !t.star && t.day && t.day <= now), next = l.filter(t => !t.star && t.day > now).slice(0, 3), rows = a => a.map(t => Work.row(t)).join(''), none = t => `<p class="soft hno">${t}</p>`;
    return card('h-imp', 'Важное', lk('data-sec="task"', 'Все задачи'), (rows(imp) || none('Отметьте задачу звёздочкой, и она появится здесь')) + `<h3>Сегодня и просроченные${soon.length ? `<span class="cnt${soon.some(Work.isLate) ? ' late' : ''}">${soon.length}</span>` : ''}</h3>${rows(soon) || none('На сегодня всё сделано')}` + (next.length ? `<h3>Дальше</h3>${rows(next)}` : ''));
  }
  const count = () => {
    const all = Store.tasks, n = f => all.filter(f).length, late = n(Work.isLate), a = [['Новые', n(t => t.status === 'new'), '--accent', 'lists'], ['В работе', n(t => t.status === 'doing'), '--gold', 'lists'], ['Готово', n(t => t.status === 'done'), '--good', 'done']];
    const b = (t, k, mark, to) => `<button type="button" data-act="tasks" data-t="${to}"><b>${k}</b><small>${mark}${t}</small></button>`, box = c => `<i style="--c:var(${c})"></i>`;
    return card('h-ts', 'Задачи', `<small>всего ${all.length}</small>`, `<div class="hline" aria-hidden="true">${a.filter(x => x[1]).map(x => `<i style="--c:var(${x[2]});flex:${x[1]}"></i>`).join('')}</div><div class="hsts">${a.map(x => b(x[0], x[1], box(x[2]), x[3])).join('')}${b('Просрочено', late, box('--bad'), late ? 'late' : 'days')}${b('Важные', n(t => t.star && t.status !== 'done'), ic('star'), 'imp')}</div>`, 'Сколько задач');
  };

  /* ── Последняя запись и недавние ── */
  /** Начало текста целыми строками; длинную обрываем по слову, не разрывая ссылку и жирный. */
  function bit(body, max = 420) {
    const out = []; let n = 0;
    for (const s of body.split('\n')) {
      if (n + s.length <= max) { out.push(s); n += s.length; continue; } if (n > max / 2) break;
      let x = s.slice(0, max - n); if (x.lastIndexOf('[[') > x.lastIndexOf(']]')) x = x.slice(0, x.lastIndexOf('[[')); else x = x.replace(/\s\S*$/, ''); if ((x.match(/\*\*/g) || []).length % 2) x += '**'; out.push(x.trimEnd() + '…'); break;
    }
    return out.join('\n');
  }
  function note(p) {
    if (!p) return card('h-note', 'Последняя заметка', '', '<p class="soft hno">Здесь появится ваша последняя запись. Нажмите «Добавить» или расскажите о дне в чате с Claude.</p>');
    const [d, h] = day(p.at), who = around1(p).slice(0, 8);
    return card('h-note', 'Последняя заметка', lk(`data-go="${p.id}"`, 'Открыть'), `<div class="hwhen"><i class="mark s-${p.section}"></i>${esc([kind(p), `${near(d)}, ${h}`].join(', '))}</div><h3 class="ht1">${esc(p.day ? titleOf(p) === 'Без названия' ? cap(long(p.day)) : titleOf(p) : nameOf(p))}</h3><div class="md">${md(bit(p.body)) || '<p class="soft">Текста пока нет</p>'}</div>${who.length ? `<div class="who">${who.map(x => `<span class="tag">${esc(nameOf(x))}</span>`).join('')}</div>` : ''}`);
  }
  const recent = l => card('h-rec', 'Недавние', lk('data-act="homeAll"', 'Все'), l.length ? `<div class="hrec">${l.map(p => `<button type="button" class="lnb" data-go="${p.id}"><i class="mark s-${p.section}"></i><span class="txt"><b>${esc(p.day && titleOf(p) === 'Без названия' ? cap(long(p.day)) : p.day ? titleOf(p) : nameOf(p))}</b><small>${esc(`${kind(p)}, ${near(day(p.at)[0])}`)}</small></span></button>`).join('')}</div>` : '<p class="soft hno">Остальные записи появятся здесь</p>');

  /* ── Связи и счёт: один раз на каждое изменение дневника ── */
  function facts() {
    if (memo?.ver === Store.ver) return memo; const all = Store.all(), E = Graph.data(all, Store.links(), new Set()).E, by = new Map(), put = (a, b) => (by.get(a.id) || by.set(a.id, []).get(a.id)).push(b.p);
    for (const e of E) { put(e.a, e.b); put(e.b, e.a); } const me = self(), kin = Store.kin(), card1 = p => /family|people|places/.test(p.section) && !p.own || p.self;
    /** Записи о людях раздела: их страницы с рассказом, главы и всё, где они названы. */
    const of = s => all.filter(p => p.section === s && (p.own || p.body.trim()) || !card1(p) && (by.get(p.id) || []).some(x => x.section === s));
    const known = me ? [...new Set(Store.links().filter(l => DiaryKin.KINDS[l.kind].group === 'soc' && (l.a === me.id || l.b === me.id)).map(l => l.a === me.id ? l.b : l.a))].map(Store.get).filter(p => p && p.section !== 'family' && !kin.has(p.id)) : [];
    return memo = { ver: Store.ver, by, E, all, family: of('family'), people: of('people'), work: all.filter(Work.isNote), who: Store.of('people'), known, places: Store.of('places') };
  }
  /** Соседи записи: сначала названные в ней, потом остальные; дни не показываем. */
  const around1 = p => { const t = DiaryText.links(p.body).map(Store.named).filter(Boolean).map(x => x.id); return [...new Set(facts().by.get(p.id) || [])].filter(x => x.section !== 'day' && x.id !== p.id).sort((a, b) => (t.indexOf(a.id) + 1 || 99) - (t.indexOf(b.id) + 1 || 99)); };
  const net = p => card('h-net', 'Связи заметки', lk(`data-act="net" ${p && !p.day ? `data-page="${p.id}"` : ''}`, 'Весь граф'), p && around1(p).length ? '<div class="hnet"><svg id="hnet" role="group" aria-label="Связи последней заметки"></svg></div>' : '<p class="soft hno">У этой записи пока нет связей. Напишите имя в двойных скобках, например [[Мама]], и связь появится сама.</p>');
  /** Рисунок связей: запись в середине, соседи вокруг. Цвета — из темы, нажать можно на любую точку. */
  H.edges = () => facts().E; H.net = () => {
    const s = $('#hnet'), w = s?.clientWidth, h = s?.clientHeight, p = last()[0]; if (!w || !p) return; const l = around1(p).slice(0, w < 330 ? 6 : 8), n = l.length, step = 360 / n, cx = w / 2, cy = h / 2, sin = a => Math.sin(a * Math.PI / 180), cut = (t, k) => t.length > k ? t.slice(0, k - 1).trimEnd() + '…' : t;
    let best = 0, top = -1; for (let o = 0; o < step; o += 3) { const q0 = Math.min(...l.map((x, i) => Math.abs(sin(o + i * step)))); if (q0 > top + 1e-6) { top = q0; best = o; } }      // никто не стоит вровень с серединой: подписи не сходятся
    const at = new Map(l.map((x, i) => [x.id, { p: x, r: 9 + Math.min(6, (facts().by.get(x.id) || []).length), x: cx + Math.min(w / 2 - 52, 160) * Math.cos((best + i * step) * Math.PI / 180), y: cy - 6 + (h / 2 - 40) * sin(best + i * step) }])), me = { p, r: 19, x: cx, y: cy - 6, me: true }; at.set(p.id, me);
    const E = facts().E.filter(e => at.has(e.a.id) && at.has(e.b.id)).map(e => [at.get(e.a.id), at.get(e.b.id)]), name = x => cut(x.me && p.day ? titleOf(p) === 'Без названия' ? long(p.day) : titleOf(p) : nameOf(x.p), x.me ? 20 : 14);
    s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.innerHTML = E.map(([a, b]) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`).join('') + [...at.values()].map(x => `<g class="${x.me ? 'me' : ''}" role="link" tabindex="0" data-go="${x.p.id}" aria-label="${esc(nameOf(x.p))}"><circle class="hit" cx="${x.x}" cy="${x.y}" r="24"/><circle cx="${x.x}" cy="${x.y}" r="${x.r}" style="fill:var(--g-${x.p.section})"/><text x="${x.x}" y="${x.y + x.r + 15}">${esc(name(x))}</text></g>`).join('');
  };
  const STAT = [['all', 'Записей всего', 'note', 'notes'], ['family', 'О семье', 'home', 'family'], ['people', 'О людях', 'people', 'people'], ['work', 'По работе', 'work', 'work'], ['who', 'Людей', 'me', 'people'], ['known', 'Знакомств', 'graph', 'me'], ['places', 'Мест', 'pin', 'places']];
  const stat = () => { const f = facts(); return card('h-st', 'В дневнике', '', `<div class="htot">${STAT.map(([k, t, i, c], n) => `<button type="button" class="hst${n ? '' : ' big'}" style="--c:var(--g-${c})" data-act="homeStat" data-t="${k}"><i>${ic(i)}</i><span><b>${f[k].length}</b><small>${t}</small></span></button>`).join('')}</div>`); };

  H.view = () => { const l = last(), d = `${WD[new Date().getDay()]}, ${dt(today()).getDate()} ${MG[dt(today()).getMonth()]}`; return ptop('Главное', `<span class="soft">${d}</span>`) + `<p class="soft hdate">${cap(d)}</p>` + notice() + `<div class="home"><div class="hgrid">${cal() + tasks() + note(l[0]) + net(l[0]) + recent(l.slice(1, 6)) + stat() + count()}</div></div>`; };
  H.reset = () => { month = pick = ''; memo = null; H.top = 0; H.back = false; };
  const people = { family: 'Записи, в которых есть родные: их истории и всё, где они названы.', people: 'Записи, в которых есть люди из раздела «Люди»: их истории и всё, где они названы.', known: 'Люди, связанные с вами: друзья, коллеги, знакомые. Родные считаются отдельно.' };
  Object.assign(Acts, {
    homeDay: d => { pick = d.day; draw(); }, homeMonth: d => { const [y, m] = mon().split('-').map(Number); month = +d.n ? iso(new Date(y, m - 1 + +d.n, 1)).slice(0, 7) : ''; if (month === today().slice(0, 7)) month = ''; pick = ''; draw(); },
    homeAll: () => { tab.notes = 'all'; Acts.part({ t: 'notes' }); hub0 = false; },
    homeStat: d => {
      const to = { all: 'notes', work: 'work', who: 'people', places: 'places' }[d.t]; if (to === 'notes') return Acts.homeAll(); if (to) { Acts.part({ t: to }); hub0 = false; return; }
      const l = [...facts()[d.t]].sort((a, b) => d.t === 'known' ? nameOf(a).localeCompare(nameOf(b), 'ru') : (a.at || '') < (b.at || '') ? 1 : -1), name = STAT.find(x => x[0] === d.t)[1];
      sheet(`${name}: ${l.length}`, `<p class="soft">${people[d.t]}</p>${l.length ? `<div class="isle lns">${l.slice(0, 200).map(p => line(p, d.t === 'known' ? p.note : kind(p) + (p.day ? ', ' + long(p.day) : ''))).join('')}</div>` : '<p class="none">Пока пусто</p>'}`);
    }
  });
  addEventListener('resize', () => H.net());
  return H;
})();
