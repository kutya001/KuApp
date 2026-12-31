'use strict';
/* Экраны: начало, обзор, постоянные платежи, справочники, курсы, «Ещё». */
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
    const pay = D.repeat.size ? `<section class="card"><div class="card-head"><h3>Платежи</h3><button type="button" class="link" data-act="go" data-page="calendar">Календарь</button></div>${due.slice(0, 4).map(dueRow).join('') || '<p class="empty">Всё оплачено</p>'}</section>` : '';
    const recent = `<section class="card"><div class="card-head"><h3>Последние операции</h3>${D.ops.length ? '<button type="button" class="link" data-act="go" data-page="ops">Все</button>' : ''}</div>${last.map(x => txRow(x, true)).join('') || `<p class="empty">Операций пока нет. ${Store.edit ? 'Загрузите выписку или нажмите «+»' : ''}</p>${Store.edit ? '<button type="button" class="btn" data-act="go" data-page="load">Загрузить выписку</button>' : ''}`}</section>`;
    const wallets = `<div class="pairs wallets">${ws.map(w => `<button type="button" class="card" data-act="opsBy" data-w="${esc(w.id)}"><small>${esc(w.n)}</small><b class="sum">${fmtShort(bal.get(w.id))} ${esc(sign(w.cur))}</b></button>`).join('')}</div>`;
    main.innerHTML = `<div class="narrow"><button type="button" class="hero" data-act="go" data-page="rep" data-arg="wallets"><small>Денег у компании</small><span class="big">${fmtShort(all)} <small>${esc(cur())}</small></span><small class="usd">${usd(all, t)}</small>${line.length > 1 && new Set(line.map(x => x.v ?? x)).size > 1 ? Chart.spark(line, 'net') : ''}</button>${noRate(miss)}${wallets}${money}${sort}${pay}${recent}</div>`;
  }
};
const dueRow = ({ r, ym, d, late }) => `<div class="row ${late ? 'late' : ''}"><button type="button" class="act" style="flex:1;min-width:0" data-act="dueOpen" data-id="${esc(r.id)}" data-m="${ym}"><span><b>${esc(r.n)}</b><small>${late ? (r.t === 'in' ? 'не пришло, ждали ' : 'не оплачено, было ') : d === now() ? 'сегодня, ' : ''}${dateRu(d)}${r.p ? ' · ' + esc(nameOf('party', r.p)) : ''}</small></span></button><span class="sum">${r.t === 'in' ? '+' : ''}${fmtShort(r.a)} ${esc(sign(CoCore.curOf(Store.D, r.w)))}</span></div>`;
Acts.dueOpen = ({ id, m }) => {
  const r = Store.D.repeat.get(id); if (!r) return; const edit = Store.edit;
  const s = openSheet({ title: r.n, cls: 'small', focus: edit ? '.btn.main' : 'header button', body: `<div class="big mid">${fmtShort(r.a)} <small>${esc(sign(CoCore.curOf(Store.D, r.w)))}</small></div><p class="what">${dateRu(CoCore.dueDay(r, m))}${r.p ? ', ' + esc(nameOf('party', r.p)) : ''}</p>${!edit ? `<p class="hint">${r.ev ? CoCore.EVERY[r.ev] + `, ${r.day} числа` : 'Один раз'}</p>` : `<p class="hint">${r.t === 'in' ? 'Когда деньги придут на счёт, поступление отметится само после загрузки выписки.' : 'Если заплатили через банк, платёж отметится сам после загрузки выписки.'}</p><div class="btns"><button type="button" class="btn main" id="d-pay">${r.t === 'in' ? 'Записать приход' : 'Записать оплату'}</button><button type="button" class="btn" id="d-skip">${r.ev ? 'Пропустить ' + monthName(m).toLowerCase() : 'Больше не нужно'}</button><button type="button" class="btn" id="d-edit">Изменить</button></div>`}` });
  if (!edit) return; s.$('#d-pay').onclick = () => { s.close(); Acts.payDue({ id, m }); }; s.$('#d-skip').onclick = () => { s.close(); Acts.skipDue({ id, m }); }; s.$('#d-edit').onclick = () => { s.close(); editRepeat(r); };
};

/* ── Все платежи и поступления ── */
Pages.repeats = {
  title: 'Все платежи', tab: 'more', up: 'calendar', add: () => PLAN_ADD,
  draw(main) {
    const D = Store.D, due = CoCore.dues(D, now()), gone = r => r.off || !r.ev && CoCore.paid(D, r, r.m), list = visible('repeat').concat([...D.repeat.values()].filter(r => r.off)), all = [...list.filter(r => !gone(r)), ...list.filter(gone)], me = Store.list.find(c => c.id === Store.id);
    main.innerHTML = `<div class="narrow">${all.length ? `<section class="card"><div class="card-head"><h3>Ждут оплаты</h3></div>${due.map(dueRow).join('') || '<p class="empty">Всё оплачено</p>'}</section><section class="card rows"><div class="card-head"><h3>Все платежи</h3></div>${all.map(r => `<button type="button" class="row ref ${gone(r) ? 'off' : ''}" data-act="editRepeat" data-id="${esc(r.id)}"><span><b>${esc(r.n)}</b><small>${esc([r.t === 'in' && 'поступление', r.ev ? CoCore.EVERY[r.ev] + `, ${r.day} числа` : dateRu(CoCore.dueDay(r, r.m)), nameOf('party', r.p), r.off ? 'больше не нужен' : gone(r) && 'закрыт'].filter(Boolean).join(' · '))}</small></span><span class="sum">${r.t === 'in' ? '+' : ''}${fmtShort(r.a)} ${esc(sign(CoCore.curOf(D, r.w)))}</span></button>`).join('')}</section>` : `<section class="card start"><p>Здесь — то, что компания должна заплатить или получить: каждый месяц или один раз. KuApp напомнит в этот день и сам отметит платёж, когда увидит его в выписке.</p>${Store.edit ? '<button type="button" class="btn main" data-act="editRepeat">Добавить платёж</button>' : ''}</section>`}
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
    main.innerHTML = `<div class="narrow"><div class="tiles">${tile('load', 'income', 'Выписки', 'Загрузить из банка', 1)}${tile('calendar', 'calendar', 'Платёжный календарь', n ? `Ждут: ${n}` : 'Что и когда платить')}${tile('assets', 'goal', 'Имущество', 'Крупные покупки и амортизация')}${tile('refs', 'tag', 'Справочники', 'Кошельки, статьи, контрагенты')}${tile('log', 'undo', 'История', 'Кто и что менял')}${tile('people', 'people', 'Компания и люди', 'Доступ и роли')}</div>
      <section class="card rows"><button type="button" class="row nav-row" data-act="companies">${ic('layers')}<span>Другая компания</span>${ic('next')}</button><button type="button" class="row nav-row" data-act="allCsv">${ic('save')}<span>Выгрузить все операции в Excel</span></button><button type="button" class="row nav-row" data-act="lock">${ic('key')}<span>Код на вход</span></button><button type="button" class="row nav-row" data-act="theme">${ic('theme')}<span>Тема</span></button></section></div>`;
  }
};
Acts.allCsv = () => { Ops.f = {}; Acts.saveCsv(); };
Acts.lock = () => KuLock.settings();
