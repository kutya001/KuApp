'use strict';
/* Карточки: нажали на запись — видно её целиком и что с ней можно сделать. Правка — отдельной кнопкой справа внизу. */
/** make() → { title, body, foot, after } или null, если записи больше нет. После любой правки карточка перерисовывается. */
function openCard(make) {
  const v = make(); if (!v) return;
  const s = openSheet({ title: v.title, body: v.body, foot: v.foot, cls: 'small view', focus: 'header button' });
  s.draw = () => { const v = make(); if (!v) return s.close(); s.$('.sheet-body').innerHTML = v.body; if (v.foot) s.$('footer').innerHTML = v.foot; v.after?.(s); };
  v.after?.(s);
}
const facts = rows => `<dl class="facts">${rows.filter(r => r && r[1] !== '' && r[1] !== undefined && r[1] !== null).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
/** Кнопки внизу: удалить слева, главное — справа, под большим пальцем. */
const cardFoot = list => list.filter(Boolean).map(b => `<button type="button" class="btn ${b.cls || ''}" data-act="${b.act}" data-id="${esc(b.id)}" ${b.l ? `data-l="${b.l}"` : ''} ${b.icon ? `aria-label="${esc(b.n)}"` : ''}>${b.ic ? ic(b.ic) : ''}${b.icon ? '' : esc(b.n)}</button>`).join('');
const dayFull = d => dateRu(d) + ', ' + ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'][new Date(d + 'T00:00:00Z').getUTCDay()];

/** Двенадцать месяцев линиями: сколько уходило (или приходило) по месяцам; месяц on выделен. */
function yearBars(s, list, cls, on) {
  Chart.trend(s.$('.chart'), list.map(r => ({ key: r.m, name: r.m, tick: FinCore.monthShort(r.m), v: [r.a] })), { cls: [cls], label: 'По месяцам', on: on && list.some(r => r.m === on) ? on : list.at(-1).m, read: r => `<b>${monthName(r.key)}:</b> ${fmtShort(r.v[0])}` });
}

/* ── Операция ── */
Acts.openTx = d => openCard(() => {
  const x = Store.data.tx.find(y => y.id === d.id); if (!x) return null;
  const cm = FinCore.today().slice(0, 7), l = x.t === 'e' ? 'items' : 'srcs', has = x.t !== 'm' && x.i, list = has && FinCore.series(Store.shown.tx, x.d.slice(0, 7) > FinCore.addMonths(cm, -12) ? cm : x.d.slice(0, 7), 12, y => y.t === x.t && y.i === x.i), n = has ? Store.shown.tx.filter(y => y.i === x.i && y.t !== 'm' && (y.t === 'e') === (x.t === 'e')).length : 0;
  return { title: FinCore.TYPES[x.t], body: `<p class="big">${amount(x)} <small>${esc(cur())}</small></p><p class="what">${esc(itemName(x))}</p>
      ${facts([['Дата', dayFull(x.d)], x.t === 'e' && x.i && ['Вид расхода', nameOf('kinds', x.k)], x.t === 'm' ? ['Откуда', walletName(x.w)] : 'ei'.includes(x.t) && ['Кошелёк', walletName(x.w)], x.t === 'm' && ['Куда', walletName(x.w2)], ['Контрагент', nameOf('parties', x.p)], 'iah'.includes(x.t) && x.m && ['За месяц', monthName(x.m)], fuelFact(x), ['Примечание', x.n], x.ts && ['Записана', FinCore.stampRu(x.ts)]])}
      ${has && n > 1 ? `<section class="card"><div class="card-head"><h3>${esc(nameOf(l, x.i))} по месяцам</h3><button type="button" class="link" data-act="openOps" data-l="${l}" data-i="${esc(x.i)}">Все ${n.toLocaleString('ru-RU')}</button></div>${chartBox}</section>` : ''}${'ei'.includes(x.t) && x.a > 0 ? `<button type="button" class="link act" data-act="planFrom" data-id="${esc(x.id)}">${ic('repeat')}Сделать постоянным</button>` : ''}`,
    foot: cardFoot([{ act: 'delTx', id: x.id, n: 'Удалить', ic: 'trash', icon: true, cls: 'danger' }, { act: 'copyTx', id: x.id, n: 'Повторить', ic: 'repeat' }, { act: 'editTx', id: x.id, n: 'Изменить', ic: 'edit', cls: 'main' }]),
    after: s => { if (has && n > 1) yearBars(s, list, x.t === 'e' ? 'exp' : 'inc', x.d.slice(0, 7)); } };
});

/* ── Кошелёк, статья, вид, контрагент, продукт ── */
Acts.openRef = d => openCard(() => {
  const l = d.l, x = refs()[l].get(d.id); if (!x) return null;
  const D = l === 'wallets' && x.off ? Store.data : Store.shown, now = FinCore.today(), cm = now.slice(0, 7), foot = cardFoot([{ act: 'editRef', l, id: x.id, n: 'Изменить', ic: 'edit', cls: 'main' }]);
  if (l === 'prods') {
    const list = D.buys.filter(b => b.p === x.id && b.s !== 'x').reverse();
    return { title: 'Продукт', foot, body: `<p class="what">${esc(x.n)}</p>${facts([['Категория', nameOf('pcats', x.k)], ['Закупок', String(list.length)]])}${list.length ? `<section class="card"><h3>Закупки и цены</h3><div class="rows">${list.map(buyRow).join('')}</div></section>` : ''}` };
  }
  const T = { wallets: y => y.w === x.id || y.w2 === x.id, items: y => y.t === 'e' && y.i === x.id, kinds: y => y.t === 'e' && y.k === x.id, srcs: y => y.t !== 'e' && y.i === x.id, parties: y => y.p === x.id }[l], tx = D.tx.filter(T), last = tx.slice(-5).reverse(), key = { wallets: 'w', items: 'i', srcs: 'i', kinds: 'k', parties: 'p' }[l];
  const ops = last.length ? `<section class="card"><div class="card-head"><h3>Последние операции</h3><button type="button" class="link" data-act="openOps" data-l="${l}" data-${key}="${esc(x.id)}">Все ${tx.length.toLocaleString('ru-RU')}</button></div><div class="rows">${last.map(y => txRow(y, true)).join('')}</div></section>` : '<p class="empty">Операций пока нет</p>';
  if (l === 'wallets') {
    const line = FinCore.balanceLine(D, cm, x.id).slice(-13), f = FinCore.turnover(D, cm).find(r => r.id === x.id) || { inc: 0, exp: 0, into: 0, out: 0 }, a = FinCore.balances(D).get(x.id) || 0;
    return { title: 'Кошелёк', foot, body: `<p class="big ${a < 0 ? 'bad' : ''}">${fmt(a)} <small>${esc(cur())}</small></p><p class="what">${esc(x.n)}</p>
      <dl class="kpi"><div><dt>Пришло за месяц</dt><dd>${fmtShort(f.inc + f.into)}</dd></div><div><dt>Ушло за месяц</dt><dd>${fmtShort(f.exp + f.out)}</dd></div></dl>${line.length > 1 ? `<section class="card"><h3>Остаток за год</h3>${chartBox}</section>` : ''}${ops}`,
      after: s => { if (line.length > 1) Chart.line(s.$('.chart'), { lines: [{ cls: 'net', v: line.map(r => r.a) }], area: true, label: 'Остаток на конец месяца', tick: i => i % 3 === 0 ? FinCore.monthShort(line[i].m) : '', read: i => `<b>${monthName(line[i].m)}:</b> ${fmtShort(line[i].a)}` }); } };
  }
  const inc = l === 'srcs' || l === 'parties' && !tx.some(y => y.t === 'e'), t = l === 'srcs' ? x.t || 'i' : inc ? 'i' : 'e', mine = tx.filter(y => y.t === t), list = FinCore.series(mine, cm, 12, () => true), year = list.reduce((s, r) => s + r.a, 0), all = mine.reduce((s, y) => s + y.a, 0), full = list.filter(r => r.a).length;
  const pay = l === 'parties' && FinCore.settle((D.all || D.tx).filter(T)).find(r => r.acc || r.hold);
  return { title: { items: 'Статья расхода', kinds: 'Вид расхода', srcs: 'Статья дохода', parties: 'Контрагент' }[l], foot, body: `<p class="big">${fmtShort(year)} <small>${esc(cur())} за 12 месяцев</small></p><p class="what">${esc(x.n)}</p>
      <dl class="kpi"><div><dt>В среднем в месяц</dt><dd>${fmtShort(round(full ? year / 12 : 0))}</dd></div><div><dt>За всё время</dt><dd>${fmtShort(round(all))}</dd></div>${l === 'items' ? `<div><dt>Вид расхода</dt><dd class="word">${esc(nameOf('kinds', x.k) || 'Не указан')}</dd></div>` : ''}${l === 'parties' && x.k ? `<div><dt>Вид контрагента</dt><dd class="word">${esc(nameOf('pkinds', x.k))}</dd></div>` : ''}${x.b ? `<div><dt>Лимит в месяц</dt><dd>${fmtShort(x.b)}</dd></div>` : ''}</dl>
      ${pay ? `<section class="card"><div class="card-head"><h3>Расчёты за всё время</h3><button type="button" class="link" data-act="openSettle" data-p="${esc(x.id)}">По месяцам</button></div>${payOf(pay)}</section>` : ''}${year ? `<section class="card"><h3>По месяцам</h3>${chartBox}</section>` : ''}${ops}`,
    after: s => { if (year) yearBars(s, list, inc ? 'inc' : 'exp'); } };
});

/** Расчёты с контрагентом по месяцам — в отчёте, сразу раскрытые. */
Acts.openSettle = d => { while (sheets.length) sheets.at(-1).close(); Rep.scope = 'all'; Rep.open.add('s' + d.p); go('rep', 'settle'); [...document.querySelectorAll('[data-settle]')].find(e => e.dataset.settle === d.p)?.scrollIntoView({ block: 'start' }); };

/* ── Закупка ── */
Acts.openBuy = d => openCard(() => {
  const x = Store.data.buys.find(b => b.id === d.id); if (!x) return null;
  const done = x.s === 'd', plan = Math.round(x.q * x.a), fact = FinCore.buySum(x), past = Store.data.buys.filter(b => b.p === x.p && b.id !== x.id && b.s === 'd').slice(-3).reverse();
  return { title: 'Закупка', body: `<p class="big">${fact ? fmt(fact) : 'Без цены'} ${fact ? `<small>${esc(cur())}</small>` : ''}</p><p class="what">${esc(nameOf('prods', x.p))}</p><p><span class="tag ${x.s}">${BUY_ST[x.s]}</span></p>
      ${done ? `<section class="card"><table><thead><tr><th scope="col"></th><th scope="col">План</th><th scope="col">Куплено</th></tr></thead><tbody><tr><th scope="row">Количество</th><td>${qty(x.q)}</td><td>${qty(x.q2 ?? x.q)}</td></tr><tr><th scope="row">Цена</th><td>${fmtShort(x.a)}</td><td>${fmtShort(x.a2 ?? x.a)}</td></tr><tr><th scope="row">Сумма</th><td>${fmtShort(plan)}</td><td>${fmtShort(fact)}</td></tr></tbody></table>${plan && fact !== plan ? `<p class="hint">${fact > plan ? 'Дороже' : 'Дешевле'} плана на ${fmtShort(Math.abs(fact - plan))}</p>` : ''}</section>` : ''}
      ${facts([['Категория', nameOf('pcats', refs().prods.get(x.p)?.k)], !done && ['Количество', qty(x.q)], !done && x.a && ['Цена', fmtShort(x.a)], [done ? 'Планировали' : 'Когда нужно', dayFull(x.d)], done && x.d2 && ['Купили', dayFull(x.d2)], ['Примечание', x.n]])}
      ${past.length ? `<section class="card"><h3>Покупали раньше</h3><div class="rows">${past.map(buyRow).join('')}</div></section>` : ''}`,
    foot: cardFoot([{ act: 'delBuy', id: x.id, n: 'Удалить', ic: 'trash', icon: true, cls: 'danger' }, { act: 'editBuy', id: x.id, n: 'Изменить', ic: 'edit', cls: x.s === 'o' ? '' : 'main' }, x.s === 'o' && { act: 'buyDone', id: x.id, n: 'Куплено', ic: 'check', cls: 'main' }]) };
});

/* ── Напоминание по пробегу ── */
const evWord = r => r.st === 'ok' ? 'Сделано' : r.left === null ? 'Пробег ещё не записан' : r.left < 0 ? `Пора: проехали на ${kmText(-r.left)} больше` : r.left === 0 ? 'Пора' : r.st === 'soon' ? `Скоро: осталось ${kmText(r.left)}` : `Осталось ${kmText(r.left)}`;
Acts.openEv = d => openCard(() => {
  const A = Store.data.auto, x = A.ev.find(e => e.id === d.id); if (!x) return null;
  const r = FinCore.due(A, x), km = FinCore.lastKm(A, x.c), hot = r.st === 'late' || r.st === 'soon';
  return { title: 'Напоминание', body: `<p class="what">${esc(x.n)}</p><p class="big">${kmText(x.km)}</p><p class="${hot ? 'bad' : 'hint'}">${evWord(r)}</p>${km !== null && !x.ok ? bar(Math.max(0, km / x.km), r.st === 'late' ? 'over' : r.st === 'soon' ? 'near' : 'net') : ''}
      ${facts([km !== null && ['Сейчас на счётчике', kmText(km)], ['Предупредить за', kmText(x.b || 0)], ['Машина', A.cars.find(c => c.id === x.c)?.n], ['Примечание', x.x], x.ts && ['Записано', FinCore.stampRu(x.ts)]])}`,
    foot: cardFoot([{ act: 'delEv', id: x.id, n: 'Удалить', ic: 'trash', icon: true, cls: 'danger' }, { act: 'editEv', id: x.id, n: 'Изменить', ic: 'edit' }, { act: 'evDone', id: x.id, n: x.ok ? 'Вернуть' : 'Сделано', ic: x.ok ? 'undo' : 'check', cls: 'main' }]) };
});
