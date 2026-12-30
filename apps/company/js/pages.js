'use strict';
/* Экраны: начало, обзор, операции, постоянные платежи, справочники, курсы, «Ещё». */
const fold = (n, v) => `<span>${esc(n)}: <b>${v}</b></span>`;
Pages.start = {
  title: 'Учёт компаний',
  draw(main) {
    const S = Store.state, box = h => `<div class="narrow"><section class="card start">${h}</section></div>`;
    main.innerHTML = S === 'load' ? '<p class="empty" style="text-align:center">Загружаем…</p>' : S === 'guest' ? box('<h2>Войдите в аккаунт</h2><p>Учёт компании хранится в вашем аккаунте KuApp: тогда его видят только те, кому вы открыли доступ.</p>')
      : S === 'error' || S === 'offline' ? box(`<h2>Не получилось загрузить</h2><p>${esc(Store.error)}</p><button type="button" class="btn main" data-act="again">Повторить</button>`)
      : box('<h2>Заведите первую компанию</h2><ol><li>Впишите название. Справочники статей заполнятся сами, потом их можно изменить.</li><li>Загрузите выписки банка: из них получатся записи.</li><li>Добавьте людей: кому вести учёт, кому только смотреть.</li></ol><button type="button" class="btn main" data-act="newCompany">Завести компанию</button><p class="hint">Если компанию уже ведёт кто-то другой, попросите владельца добавить ваш логин.</p>');
  }
};

/* ── Обзор ── */
Pages.home = {
  title: 'Обзор', add: () => QUICK,
  draw(main) {
    const D = Store.D, t = now(), ym = t.slice(0, 7), miss = new Set(), bal = CoCore.balances(D, t), all = CoCore.total(D, bal, t, miss), F = CoCore.flow(D, [ym]).rows[0], ws = [...D.wallet.values()].filter(w => !w.off || bal.get(w.id)), todo = CoCore.filter(D, { art: '-' }), due = CoCore.dues(D, t), last = D.ops.slice(-6).reverse();
    const months = CoCore.span(FinCore.addMonths(ym, -11), ym).filter(m => m >= firstMonth()), line = months.length > 1 ? CoCore.flow(D, months).rows.map(r => r.now) : [];
    const money = `<button type="button" class="card" data-act="go" data-page="rep" data-arg="flow"><small>${monthName(ym)}</small><dl class="trio"><div><dt><i class="key"></i>Пришло</dt><dd>${fmtShort(F.in)}</dd></div><div><dt><i class="key exp"></i>Ушло</dt><dd>${fmtShort(F.out)}</dd></div><div><dt>Разница</dt><dd>${signed(F.in - F.out)}</dd></div></dl></button>`;
    const sort = todo.length ? `<button type="button" class="card nav-row" data-act="opsBy" data-art="-">${ic('tag')}<span><b>Без статьи: ${todo.length}</b><small>Разнесите, чтобы отчёты были точными</small></span>${ic('next')}</button>` : '';
    const pay = D.repeat.size ? `<section class="card"><div class="card-head"><h3>Постоянные платежи</h3><button type="button" class="link" data-act="go" data-page="repeats">Все</button></div>${due.slice(0, 4).map(dueRow).join('') || '<p class="empty">Всё оплачено</p>'}</section>` : '';
    const recent = `<section class="card"><div class="card-head"><h3>Последние операции</h3>${D.ops.length ? '<button type="button" class="link" data-act="go" data-page="ops">Все</button>' : ''}</div>${last.map(x => txRow(x, true)).join('') || `<p class="empty">Операций пока нет. ${Store.edit ? 'Загрузите выписку или нажмите «+»' : ''}</p>${Store.edit ? '<button type="button" class="btn" data-act="go" data-page="load">Загрузить выписку</button>' : ''}`}</section>`;
    const wallets = `<div class="pairs wallets">${ws.map(w => `<button type="button" class="card" data-act="opsBy" data-w="${esc(w.id)}"><small>${esc(w.n)}</small><b class="sum">${fmtShort(bal.get(w.id))} ${esc(sign(w.cur))}</b></button>`).join('')}</div>`;
    main.innerHTML = `<div class="narrow"><button type="button" class="hero" data-act="go" data-page="rep" data-arg="wallets"><small>Денег у компании</small><span class="big">${fmtShort(all)} <small>${esc(cur())}</small></span><small class="usd">${usd(all, t)}</small>${line.length > 1 && new Set(line.map(x => x.v ?? x)).size > 1 ? Chart.spark(line, 'net') : ''}</button>${noRate(miss)}${wallets}${money}${sort}${pay}${recent}</div>`;
  }
};
const dueRow = ({ r, ym, d, late }) => `<div class="row ${late ? 'late' : ''}"><button type="button" class="act" style="flex:1;min-width:0" data-act="dueOpen" data-id="${esc(r.id)}" data-m="${ym}"><span><b>${esc(r.n)}</b><small>${late ? 'не оплачено, было ' : d === now() ? 'сегодня, ' : ''}${dateRu(d)}${r.p ? ' · ' + esc(nameOf('party', r.p)) : ''}</small></span></button><span class="sum">${fmtShort(r.a)} ${esc(sign(CoCore.curOf(Store.D, r.w)))}</span></div>`;
Acts.dueOpen = ({ id, m }) => {
  const r = Store.D.repeat.get(id); if (!r) return; if (!Store.edit) return;
  const s = openSheet({ title: r.n, cls: 'small', focus: '.btn.main', body: `<div class="big mid">${fmtShort(r.a)} <small>${esc(sign(CoCore.curOf(Store.D, r.w)))}</small></div><p class="what">${dateRu(CoCore.dueDay(r, m))}${r.p ? ', ' + esc(nameOf('party', r.p)) : ''}</p><p class="hint">Если заплатили через банк, платёж отметится сам после загрузки выписки.</p><div class="btns"><button type="button" class="btn main" id="d-pay">Записать оплату</button><button type="button" class="btn" id="d-skip">Пропустить ${monthName(m).toLowerCase()}</button><button type="button" class="btn" id="d-edit">Изменить платёж</button></div>` });
  s.$('#d-pay').onclick = () => { s.close(); Acts.payDue({ id, m }); }; s.$('#d-skip').onclick = () => { s.close(); Acts.skipDue({ id, m }); }; s.$('#d-edit').onclick = () => { s.close(); editRepeat(r); };
};

/* ── Операции ── */
const Ops = { f: {}, show: 100 };
const FNAMES = { t: v => ({ in: 'Приход', out: 'Расход', move: 'Переводы', tech: 'Технические' })[v], w: v => nameOf('wallet', v), art: v => v === '-' ? 'Без статьи' : nameOf('art', v), g: v => v === '-' ? 'Без вида' : nameOf('group', v), p: v => v === '-' ? 'Без контрагента' : nameOf('party', v), pr: v => v === '-' ? 'Без проекта' : nameOf('project', v), m: v => (Ops.f.by === 'm' ? 'начислено за ' : '') + perName(v) };
Acts.opsBy = d => { Ops.f = Object.fromEntries(['t', 'w', 'art', 'g', 'p', 'pr', 'm', 'by'].filter(k => d[k]).map(k => [k, d[k]])); Ops.show = 100; go('ops'); };
Acts.opsClear = d => { if (d.k) { delete Ops.f[d.k]; if (d.k === 'm') delete Ops.f.by; } else Ops.f = {}; Ops.show = 100; refresh(); };
Acts.opsMore = () => { Ops.show += 200; refresh(); };
Acts.opsFilter = () => {
  const s = openSheet({ title: 'Отбор', cls: 'nar', body: '<div class="form" id="o"></div>', foot: '<button type="button" class="btn" id="o-no">Сбросить</button><button type="button" class="btn main" id="o-ok">Показать</button>' }), F = { ...Ops.f };
  const draw = () => { s.$('#o').innerHTML = seg('x', [['', 'Все'], ['out', 'Расход'], ['in', 'Приход'], ['move', 'Перевод']], F.t || '', 'Вид операций') + [['m', 'Период', 'Всё время'], ['w', 'Кошелёк', 'Любой'], ['art', 'Статья', 'Любая'], ['g', 'Вид операций', 'Любой'], ['p', 'Контрагент', 'Любой'], ['pr', 'Проект', 'Любой']].map(([k, n, z]) => pickBtn(k, n, F[k] ? FNAMES[k](F[k]) : '', z)).join(''); };
  draw(); s.$('#o-no').onclick = () => { s.close(); Acts.opsClear({}); }; s.$('#o-ok').onclick = () => { F.q = $('ops-q')?.value.trim() ?? F.q; Ops.f = F; for (const k in F) if (!F[k]) delete F[k]; Ops.show = 100; s.close(); refresh(); };
  s.$('#o').onclick = e => { const v = e.target.closest('[data-v]'), b = e.target.closest('[data-pick]'); if (v) { F.t = v.dataset.v; return draw(); } if (!b) return; const k = b.dataset.pick, set = x => { F[k] = x; if (k === 'm') delete F.by; draw(); };
    const months = [], a = firstMonth(), z = now().slice(0, 7); for (let m = z; m >= a; m = FinCore.addMonths(m, -1)) months.push(m); const none = { id: '-', n: FNAMES[k]?.('-') };
    openPicker({ title: b.previousElementSibling.textContent, sel: F[k], none: 'Любой', onPick: set, groups: k === 'm' ? [{ head: { n: 'Год' }, list: [...new Set(months.map(m => m.slice(0, 4)))].map(y => ({ id: y, n: y + ' год' })) }, { head: { n: 'Месяц' }, list: months.map(m => ({ id: m, n: monthName(m) })) }] : k === 'art' ? [{ head: null, list: [none] }, ...artGroups('in', F.art), ...artGroups('out', F.art)] : [{ head: null, list: [...(k === 'w' ? [] : [none]), ...visible({ w: 'wallet', g: 'group', p: 'party', pr: 'project' }[k], F[k])] }] }); };
};
const opsHead = () => `<div class="tools-row"><label class="search">${ic('search')}<input type="search" id="ops-q" placeholder="Сумма, слово, получатель" aria-label="Найти операцию" autocomplete="off" value="${esc(Ops.f.q || '')}"></label><button type="button" class="icon-btn boxed" data-act="opsFilter" aria-label="Отбор">${ic('filter')}</button></div>${Object.keys(Ops.f).some(k => FNAMES[k]) ? `<div class="chips">${Object.keys(Ops.f).filter(k => FNAMES[k]).map(k => `<button type="button" class="chip on" data-act="opsClear" data-k="${k}" aria-label="Убрать отбор: ${esc(FNAMES[k](Ops.f[k]))}">${esc(FNAMES[k](Ops.f[k]))}${ic('close')}</button>`).join('')}</div>` : ''}`;
const opsSums = l => { const miss = new Set(), r = { in: 0, out: 0 }; for (const x of l) if (CoCore.MONEY(x)) r[x.t] += CoCore.val(Store.D, x, miss); return { ...r, miss }; };
const opCols = () => [{ k: 'd', n: 'Дата', t: 'date', get: x => x.d }, { k: 't', n: 'Вид', t: 'text', get: x => x.tech ? 'Техническая' : CoCore.TYPES[x.t] }, { k: 'a', n: 'Сумма, ' + cur(), t: 'money', get: x => (x.t === 'out' ? -1 : 1) * CoCore.val(Store.D, x), html: x => amount(x) }, { k: 'g', n: 'Вид операции', t: 'text', get: x => nameOf('group', CoCore.artOf(Store.D, x)?.g) }, { k: 'art', n: 'Статья', t: 'text', get: x => CoCore.MONEY(x) ? nameOf('art', x.art) || 'Без статьи' : '' }, { k: 'p', n: 'Контрагент', t: 'text', get: x => nameOf('party', x.p) }, { k: 'w', n: 'Кошелёк', t: 'text', get: x => x.t === 'move' ? `${nameOf('wallet', x.w)} → ${nameOf('wallet', x.w2)}` : nameOf('wallet', x.w) }, { k: 'pr', n: 'Проект', t: 'text', get: x => nameOf('project', x.pr) }, { k: 'm', n: 'Начислено', t: 'month', get: x => CoCore.MONEY(x) ? x.m : '' }, { k: 'n', n: 'Примечание', t: 'text', get: x => x.n || x.det || '' }];
Pages.ops = {
  title: 'Операции', add: () => QUICK,
  draw(main) {
    const l = CoCore.filter(Store.D, Ops.f).reverse(), sum = opsSums(l);
    if (Desk.on) {
      main.className = 'full'; main.innerHTML = `<div class="fill card flat" id="ops-grid"></div>`;
      Grid.mount($('ops-grid'), { id: 'co-ops', title: 'Операции', label: 'Операции', none: 'Операций нет', tap: 1, actW: 40, rows: () => l, cols: opCols(), open: x => Acts.openOp({ id: x.id }), chips: () => Object.keys(Ops.f).filter(k => FNAMES[k]).map(k => `<button type="button" class="chip on" data-act="opsClear" data-k="${k}">${esc(FNAMES[k](Ops.f[k]))}${ic('close')}</button>`).join(''), slot: `<button type="button" class="link" data-act="saveCsv">Выгрузить в Excel</button>`,
        foot: q => { const s = opsSums(q); return [opsWord(q.length), fold('Приход', fmtShort(s.in)), fold('Расход', fmtShort(s.out)), fold('Разница', fmtShort(s.in - s.out))]; } });
      return;
    }
    main.innerHTML = `<div class="ops"><div class="tools isle">${opsHead()}</div><div id="ops-list"></div></div>`; opsList(l, sum);
    const q = $('ops-q'); let t = 0; q.oninput = () => { clearTimeout(t); t = setTimeout(() => { Ops.f.q = q.value.trim(); if (!Ops.f.q) delete Ops.f.q; Ops.show = 100; const f = CoCore.filter(Store.D, Ops.f).reverse(); opsList(f, opsSums(f)); }, 150); };
  }
};
function opsList(l, sum) {
  const days = []; for (const x of l.slice(0, Ops.show)) if (days.at(-1)?.[0].d === x.d) days.at(-1).push(x); else days.push([x]);
  $('ops-list').innerHTML = l.length ? `<p class="hint" id="ops-sum">${opsWord(l.length)}${sum.in ? ` · пришло ${fmtShort(sum.in)}` : ''}${sum.out ? ` · ушло ${fmtShort(sum.out)}` : ''}</p>${noRate(sum.miss)}${days.map(g => `<div class="day"><h3><span>${FinCore.dayName(g[0].d, now())}</span></h3><div class="isle">${g.map(x => txRow(x)).join('')}</div></div>`).join('')}${l.length > Ops.show ? `<button type="button" class="btn wide" data-act="opsMore">Показать ещё</button>` : ''}` : `<p class="empty">${Store.D.ops.length ? 'Ничего не нашлось' : 'Операций пока нет'}</p>`;
}
Acts.saveCsv = () => { const l = CoCore.filter(Store.D, Ops.f); if (!l.length) return toast('Выгружать нечего'); download(`${Store.name.replace(/[\\/:*?"<>|]/g, ' ').trim()} ${now()}.csv`, CoCore.toCsv(Store.D, l), 'text/csv;charset=utf-8'); toast(`В файле ${opsWord(l.length)}`); };

/* ── Постоянные платежи ── */
Pages.repeats = {
  title: 'Постоянные платежи', tab: 'more', up: 'more', add: () => [{ act: 'editRepeat', n: 'Платёж' }],
  draw(main) {
    const D = Store.D, due = CoCore.dues(D, now()), all = visible('repeat').concat([...D.repeat.values()].filter(r => r.off)), me = Store.list.find(c => c.id === Store.id);
    main.innerHTML = `<div class="narrow">${all.length ? `<section class="card"><div class="card-head"><h3>Что платить</h3></div>${due.map(dueRow).join('') || '<p class="empty">Всё оплачено</p>'}</section><section class="card rows"><div class="card-head"><h3>Все платежи</h3></div>${all.map(r => `<button type="button" class="row ref ${r.off ? 'off' : ''}" data-act="editRepeat" data-id="${esc(r.id)}"><span><b>${esc(r.n)}</b><small>${esc([CoCore.EVERY[r.ev] + `, ${r.day} числа`, nameOf('party', r.p), r.off && 'больше не платим'].filter(Boolean).join(' · '))}</small></span><span class="sum">${fmtShort(r.a)} ${esc(sign(CoCore.curOf(D, r.w)))}</span></button>`).join('')}</section>` : `<section class="card start"><p>Здесь — то, что компания платит из месяца в месяц: аренда, бухгалтерия, связь. KuApp напомнит в день оплаты и сам отметит платёж, когда увидит его в выписке.</p>${Store.edit ? '<button type="button" class="btn main" data-act="editRepeat">Добавить платёж</button>' : ''}</section>`}
      ${Store.edit && all.length ? `<section class="card"><label class="check"><input type="checkbox" id="rem" ${me?.remind !== false ? 'checked' : ''}><span>Напоминать мне в Telegram<small>для этого аккаунта; в сообщении нет ни названий, ни сумм</small></span></label></section>` : ''}</div>`;
    if ($('rem')) $('rem').onchange = async e => { const on = e.target.checked, r = await busy(() => KuCloud.rpc('company_remind', { p_company: Store.id, p_on: on })); if (!r) { e.target.checked = !on; return; } if (me) me.remind = on; toast(!on ? 'Напоминать не буду' : r.telegram ? 'Буду напоминать' : 'Включено. Чтобы сообщения приходили, привяжите Telegram в профиле KuApp'); };
  }
};

/* ── Справочники и курсы ── */
Pages.refs = {
  title: 'Справочники', tab: 'more', up: 'more',
  draw(main) { main.innerHTML = `<div class="narrow"><div class="tiles">${Object.entries(REFS).map(([k, R]) => `<button type="button" class="card tile" data-act="go" data-page="ref" data-arg="${k}">${ic(R.ic)}<b>${R.n}</b><small>${Store.D[k].size}</small></button>`).join('')}<button type="button" class="card tile" data-act="go" data-page="rates">${ic('line')}<b>Курсы валют</b><small>${Object.keys(Store.D.rates).sort().join(', ') || 'пока нет'}</small></button></div>${Store.edit && !Store.D.art.size ? '<section class="card start"><p>Справочник статей пуст.</p><button type="button" class="btn main" data-act="seed">Заполнить обычными статьями</button></section>' : ''}</div>`; }
};
Acts.seed = () => put(CoCore.seed().filter(x => x.k !== 'wallet' || !Store.D.wallet.size), 'Справочники заполнены', '');
Pages.ref = {
  title: k => REFS[k].n, tab: 'refs', up: 'refs', add: () => [{ act: 'editRef', k: pageArg, n: REFS[pageArg].one }],
  draw(main, k) {
    const R = REFS[k], all = [...Store.D[k].values()].sort((a, b) => (a.off || 0) - (b.off || 0) || a.n.localeCompare(b.n, 'ru')), bal = k === 'wallet' && CoCore.balances(Store.D), row = x => `<button type="button" class="row ref ${x.off ? 'off' : ''}" data-act="editRef" data-k="${k}" data-id="${esc(x.id)}"><span><b>${esc(x.n)}</b><small>${esc([R.sub(x), x.off && 'скрыто'].filter(Boolean).join(' · '))}</small></span>${bal ? `<span class="sum">${fmtShort(bal.get(x.id))}</span>` : ''}</button>`;
    const parts = k === 'art' ? [['Приход', all.filter(x => x.t === 'in')], ['Расход', all.filter(x => x.t === 'out')]] : [['', all]];
    main.innerHTML = `<div class="narrow">${parts.map(([n, l]) => l.length ? `<section class="card rows">${n ? `<div class="card-head"><h3>${n}</h3></div>` : ''}${l.map(row).join('')}</section>` : '').join('') || `<section class="card"><p class="empty">Пока пусто${Store.edit ? ' — нажмите «+»' : ''}</p></section>`}</div>`;
  }
};
Pages.rates = {
  title: 'Курсы валют', tab: 'refs', up: 'refs', add: () => [{ act: 'newRate', n: 'Курс' }],
  draw(main) {
    const R = Object.entries(Store.D.rates).sort((a, b) => a[0] < b[0] ? 1 : -1);
    main.innerHTML = `<div class="narrow"><p class="hint" style="margin:0 6px 12px">Сколько ${esc(cur())} стоит единица валюты. По курсу доллара рядом с суммами видно, сколько это в долларах. Много курсов сразу можно загрузить таблицей в «Выписках»: столбцы «Дата», «Валюта», «Курс».</p>${R.map(([c, l]) => `<section class="card rows"><div class="card-head"><h3>${c}, ${esc(sign(c))}</h3></div>${l.slice(-30).reverse().map(([d, v]) => `<div class="row"><span>${dateRu(d)}</span><span class="sum">${String(v).replace('.', ',')}</span>${Store.edit ? `<button type="button" class="icon-btn" data-act="delRate" data-id="${c}:${d}" aria-label="Удалить курс ${c} за ${dateRu(d)}">${ic('trash')}</button>` : ''}</div>`).join('')}${l.length > 30 ? `<p class="hint">Показаны последние 30 из ${l.length}</p>` : ''}</section>`).join('') || `<section class="card"><p class="empty">Курсов пока нет</p></section>`}</div>`;
  }
};
Acts.delRate = ({ id }) => { const d = Store.rows.get('rate ' + id)?.d; if (d) put([{ k: 'rate', i: id, d: null }], 'Курс удалён', '', () => [{ k: 'rate', i: id, d }]); };

/* ── Ещё ── */
Pages.more = {
  title: 'Ещё',
  draw(main) {
    const n = CoCore.dues(Store.D, now()).filter(x => x.late || x.d === now()).length, tile = (p, i, t, s, need) => need && !Store.edit ? '' : `<button type="button" class="card tile" data-act="go" data-page="${p}">${ic(i)}<b>${t}</b><small>${s}</small></button>`;
    main.innerHTML = `<div class="narrow"><div class="tiles">${tile('load', 'income', 'Выписки', 'Загрузить из банка', 1)}${tile('repeats', 'repeat', 'Постоянные платежи', n ? `Пора платить: ${n}` : 'Аренда, услуги, связь')}${tile('refs', 'tag', 'Справочники', 'Кошельки, статьи, контрагенты')}${tile('log', 'undo', 'История', 'Кто и что менял')}${tile('people', 'people', 'Компания и люди', 'Доступ и роли')}</div>
      <section class="card rows"><button type="button" class="row nav-row" data-act="companies">${ic('layers')}<span>Другая компания</span>${ic('next')}</button><button type="button" class="row nav-row" data-act="allCsv">${ic('save')}<span>Выгрузить все операции в Excel</span></button><button type="button" class="row nav-row" data-act="lock">${ic('key')}<span>Код на вход</span></button><button type="button" class="row nav-row" data-act="theme">${ic('theme')}<span>Тема</span></button></section></div>`;
  }
};
Acts.allCsv = () => { Ops.f = {}; Acts.saveCsv(); };
Acts.lock = () => KuLock.settings();
