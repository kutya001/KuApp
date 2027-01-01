'use strict';
/* Отчёты «Моего учёта»: что дэшборд (board.js) берёт из этого учёта, вкладка «Топливо», расчёты по доходам. ОДДС — plans.js. */
const Rep = { scope: 'all', m: '', open: new Set() };
const thisMonth = () => FinCore.today().slice(0, 7);
const curShort = () => esc(cur());
const perName = p => p.length === 7 ? monthName(p) : p ? p + ' год' : 'За всё время';
const signed = a => `<span class="${a < 0 ? 'bad' : a ? 'good' : ''}">${a > 0 ? '+' : ''}${fmtShort(a)}</span>`;
const round = a => Math.round(a / 100) * 100;
const chartBox = '<div class="chart"></div><p class="hint read" aria-live="polite"></p>';
const legend = list => `<p class="legend">${list.map(([c, n]) => `<span><i class="key ${c}"></i>${esc(n)}</span>`).join('')}</p>`;

const pairRead = (n, r) => `<b>${n}:</b> доходы ${fmtShort(r.inc)}, расходы ${fmtShort(r.exp)}, итог ${fmtShort(r.inc - r.exp)}`;
const payOf = r => `<dl class="quad"><div><dt>Начислено</dt><dd>${fmtShort(r.acc)}</dd></div><div><dt>Удержано</dt><dd>${fmtShort(r.hold)}</dd></div><div><dt>Выплачено</dt><dd>${fmtShort(r.paid)}</dd></div><div><dt>${r.debt < 0 ? 'Выплачено вперёд' : 'Осталось выплатить'}</dt><dd class="${r.debt > 0 ? 'bad' : ''}">${fmtShort(Math.abs(r.debt))}</dd></div></dl>`;

/* board — рисует board.js, per — какие сроки понимает остальное: y год, a всё время */
const REPORTS = {
  dash: { n: 'Дэшборд', board: 1 }, pay: { n: 'Платежи', board: 1 }, fuel: { n: 'Топливо', board: 1 },
  cash: { n: 'ОДДС', per: '', draw: box => repCash(box) }, settle: { n: 'Расчёты', per: 'ya', draw: repSettle }
};
/** Срок вкладки: выбранный, а если она такого не понимает — ближайший подходящий. */
const repScope = tab => { const per = REPORTS[tab].per; return per.includes(Rep.scope[0]) ? Rep.scope : { y: 'year', a: 'all' }[per[0]] || 'all'; };
const repPeriod = tab => { Rep.m = Rep.m || thisMonth(); return { month: Rep.m, year: Rep.m.slice(0, 4), all: '' }[repScope(tab)]; };
function repDock(tab) {
  const p = repPeriod(tab); if (!REPORTS[tab].per) return ''; const n = p.length, first = Store.data.tx[0]?.d.slice(0, n) || '';
  return `<button type="button" class="icon-btn" data-act="repStep" data-v="-1" aria-label="Раньше" ${n && p > first ? '' : 'disabled'}>${ic('back')}</button><button type="button" class="dock-label" data-act="repPick" aria-label="Период: ${perName(p)}. Выбрать другой"><span>${perName(p)}</span>${ic('down')}</button><button type="button" class="icon-btn" data-act="repStep" data-v="1" aria-label="Позже" ${n && p < thisMonth().slice(0, n) ? '' : 'disabled'}>${ic('next')}</button>`;
}
Acts.repStep = d => { const m = FinCore.addMonths(Rep.m, +d.v * (repScope(Board.tab) === 'year' ? 12 : 1)); Rep.m = m > thisMonth() ? thisMonth() : m; refresh(); };
Acts.repMonth = d => Board.show(d.m);
Acts.repPick = () => {
  const per = REPORTS[Board.tab].per, cm = thisMonth(), first = Store.data.tx[0]?.d.slice(0, 7) || cm; let scope = repScope(Board.tab), y = +Rep.m.slice(0, 4);
  const s = openSheet({ title: 'Период', cls: 'small', focus: '[aria-pressed=true]', body: '<div id="per"></div>' });
  const draw = () => {
    const names = { month: 'Месяц', year: 'Год', all: 'Всё время' }, have = Object.keys(names).filter(k => per.includes(k[0]));
    let h = have.length > 1 ? `<div class="seg">${have.map(k => `<button type="button" data-s="${k}" aria-pressed="${k === scope}">${names[k]}</button>`).join('')}</div>` : '';
    if (scope === 'month') h += `<div class="stepper"><button type="button" class="icon-btn" data-y="-1" aria-label="Прошлый год" ${y > +first.slice(0, 4) ? '' : 'disabled'}>${ic('back')}</button><b>${y}</b><button type="button" class="icon-btn" data-y="1" aria-label="Следующий год" ${y < +cm.slice(0, 4) ? '' : 'disabled'}>${ic('next')}</button></div>
      <div class="grid3">${FinCore.MONTHS.map((n, i) => { const m = `${y}-${String(i + 1).padStart(2, '0')}`; return `<button type="button" class="chip" data-m="${m}" aria-pressed="${m === Rep.m}" ${m > cm || m < first ? 'disabled' : ''}>${n}</button>`; }).join('')}</div>`;
    if (scope === 'year') { let l = ''; for (let i = +cm.slice(0, 4); i >= +first.slice(0, 4); i--) l += `<button type="button" class="chip" data-m="${i === +cm.slice(0, 4) ? cm : i + '-12'}" aria-pressed="${String(i) === Rep.m.slice(0, 4)}">${i}</button>`; h += `<div class="grid3">${l}</div>`; }
    if (scope === 'all') h += '<button type="button" class="btn main wide" data-m="">Показать за всё время</button>';
    s.$('#per').innerHTML = h;
  };
  draw();
  s.$('#per').onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.s) { scope = d.s; draw(); s.$(`[data-s=${scope}]`)?.focus(); } else if (d.y) { y += +d.y; draw(); s.$(`[data-y="${d.y}"]`)?.focus(); }
    else { Rep.scope = scope; if (d.m) Rep.m = d.m; s.close(); refresh(); } };
};

/* ── Расчёты с работодателями ── */
Acts.repSettle = d => { const k = 's' + d.p; if (!Rep.open.delete(k)) Rep.open.add(k); refresh(); };
function repSettle(box, p) {
  const list = FinCore.settle(Store.data.tx, p), work = list.filter(r => r.acc || r.hold), rest = list.filter(r => !r.acc && !r.hold), debt = work.reduce((s, r) => s + r.debt, 0), word = d => d > 0 ? 'Вам должны' : d < 0 ? 'Выплачено вперёд' : 'Расчёт закрыт';
  box.innerHTML = `<section class="card"><p class="lbl">${word(debt)}</p><p class="big">${fmtShort(Math.abs(debt))} <small>${curShort()}</small></p><p class="hint">Начислено − удержано − выплачено${p ? `, по месяцам начисления ${p} года` : ''}</p></section>
    ${work.map(r => { const on = Rep.open.has('s' + r.p), show = on || Desk.on ? r.months : r.months.slice(0, 6); return `<section class="card" data-settle="${esc(r.p)}"><div class="card-head"><h3>${esc(nameOf('parties', r.p) || 'Контрагент не указан')}</h3><button type="button" class="link" data-act="openOps" data-p="${esc(r.p)}" ${r.p ? '' : 'hidden'}>Операции</button></div>
      ${payOf(r)}
      <div class="scroll"><table><thead><tr><th scope="col">Месяц</th><th scope="col">Начисл.</th><th scope="col">Удерж.</th><th scope="col">Выплач.</th><th scope="col">Остаток</th></tr></thead><tbody>${show.map(m => `<tr><th scope="row">${FinCore.monthShort(m.m)} ${m.m.slice(0, 4)}</th><td>${fmtShort(round(m.acc))}</td><td>${fmtShort(round(m.hold))}</td><td>${fmtShort(round(m.paid))}</td><td class="${round(m.debt) > 0 ? 'bad' : ''}">${fmtShort(round(m.debt))}</td></tr>`).join('')}</tbody></table></div>
      ${r.months.length > 6 && !Desk.on ? `<button type="button" class="link" data-act="repSettle" data-p="${esc(r.p)}">${on ? 'Свернуть' : `Все месяцы (${r.months.length})`}</button>` : ''}</section>`; }).join('') || '<section class="card"><p class="empty">Начислений за этот период нет. Добавить: «+» → Доход → Начисление</p></section>'}
    ${rest.length ? `<section class="card"><h3>Выплаты без начислений</h3><div class="rows">${rest.map(r => `<button type="button" class="row" data-act="openOps" data-t="pay" data-p="${esc(r.p)}"><span>${esc(nameOf('parties', r.p) || 'Контрагент не указан')}</span><span class="sum">${fmtShort(r.paid)}</span></button>`).join('')}</div></section>` : ''}`;
}

/* ── Топливо: литры берём из примечаний, расход на 100 км — по записям пробега ── */
const fuelStat = f => `<dl class="quad"><div><dt>Залито</dt><dd>${litres(f.l)}</dd></div><div><dt>Потрачено</dt><dd>${fmtShort(f.a)}</dd></div><div><dt>Цена литра</dt><dd>${f.price ? fmtShort(f.price) : '—'}</dd></div><div><dt>На 100 км</dt><dd>${f.rate ? (f.est ? '≈ ' : '') + litres(f.rate) : '—'}</dd></div></dl>`;
Acts.repFuel = d => Board.show(d.p, 'fuel');
const fuelNum = (n, d) => n.toLocaleString('ru-RU', { maximumFractionDigits: d });
/** Сколько что стоит: 100 км, 1 км, 1 литр, 1 и 100 сом — в деньгах, литрах и километрах. Всё из одних и тех же заправок, поэтому числа сходятся между собой. */
function fuelTable(f) {
  const R = f.run, l = R ? R.l : f.l, a = R ? R.a : f.a, c = curShort(); if (!(l > 0 && a > 0)) return '';
  const som = a / 100, rows = [...(R ? [['100 км', som / R.km * 100, l / R.km * 100, 100], ['1 км', som / R.km, l / R.km, 1]] : []), ['1 литр', som / l, 1, R && R.km / l], ['1 ' + c, 1, l / som, R && R.km / som], ['100 ' + c, 100, l / som * 100, R && R.km / som * 100]], dig = v => v >= 100 ? 0 : v >= 10 ? 1 : v >= 1 ? 2 : v >= .1 ? 3 : 4;
  return `<section class="card fuel-t"><h3>Сколько что стоит</h3><div class="scroll"><table><thead><tr><th scope="col">На</th><th scope="col">Денег, ${c}</th><th scope="col">Литров</th>${R ? '<th scope="col">Километров</th>' : ''}</tr></thead><tbody>${rows.map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1, R ? 4 : 3).map(v => `<td>${fuelNum(v, dig(v))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${!R ? '<p class="hint">Чтобы увидеть километры, записывайте пробег в разделе «Авто»</p>' : `<dl class="quad"><div><dt>1 км, только топливо</dt><dd>${fuelNum(R.all / R.km / 100, 2)}</dd></div><div><dt>1 км со всеми расходами</dt><dd>${fuelNum((R.all + R.car) / R.km / 100, 2)}</dd></div></dl><p class="hint">По ${kmText(R.km)} пробега${f.est ? ' — примерно: показаний на начало и конец периода нет, километры между соседними записями разделены поровну по дням' : ''}. ${R.items.length ? `Кроме топлива на машину ушло ${fmtShort(round(R.car))}: ${esc(R.items.map(i => nameOf('items', i)).join(', '))}.` : 'Других расходов на машину за это время нет.'}</p>`}</section>`;
}
/** Карточки вкладки «Топливо». B — инструменты дэшборда: срок, шаг, графики. */
function fuelBlocks(B) {
  const D = Store.data, ids = FinCore.fuelIds(D), full = r => { const q = r.run || r.est; return { ...r, run: q, est: !r.run && !!r.est, rate: q ? Math.round(q.l / q.km * 1000) / 10 : 0, km: q ? q.km : 0, cost: q ? q.all / q.km : 0 }; }, R = B.range(), F = full(FinCore.fuel(D, R, ids));
  if (!F.list.length) return [{ id: 'none', n: 'Топливо', w: 12, flat: 1, go: b => B.sect(b, `<p class="empty">${ids.size ? 'За этот период заправок нет' : 'Заведите статью расхода «Топливо» — литры можно будет вписывать прямо в запись'}</p>`) }];
  const u = B.unit() === 'd' ? 'm' : B.unit(), ks = B.keys(u, R), by = ks.map(k => full(FinCore.fuel(D, B.clip(k, u), ids))), was = B.before(), W = was && full(FinCore.fuel(D, was, ids)), ap = f => f.est ? '≈ ' : '', som = a => fuelNum(a / 100, 2), old = (a, b) => W && a && b ? B.delta(a, b) : '', KIND = { Бензин: 'Бензин', Газ: 'Газ', Дизель: 'Дизель' };
  const noKm = 'нужны записи пробега', one = { unit: 1, axis: a => fuelNum(a, 1), mark: a => fuelNum(a, 1) }, cost = { ...one, axis: a => fuelNum(a / 100, 1), mark: a => fuelNum(a / 100, 1), unit: 100 }, v = (k, zero) => by.map(r => r[k] > 0 ? r[k] : zero ? 0 : null);
  const S = [['all', 'Потрачено на топливо', B.full(F.all), 'cols', 1, 'exp', {}], ['l', 'Залито, литров', litres(F.l), 'cols', 1, 'accent', { ...one, text: litres }], ['price', 'Цена литра', F.price ? fmtShort(F.price) : '—', 'line', 0, 'exp', { ...cost, text: fmtShort }], ['rate', 'Литров на 100 км', F.rate ? ap(F) + litres(F.rate) : noKm, 'line', 0, 'accent', { ...one, text: (a, i) => ap(by[i]) + litres(a) }], ['cost', `1 км, ${curShort()}`, F.cost ? ap(F) + som(F.cost) : noKm, 'line', 0, 'exp', { ...cost, text: (a, i) => ap(by[i]) + som(a) }], ['km', 'Пробег, км', F.km ? ap(F) + kmText(F.km) : noKm, 'cols', 1, 'accent', { ...one, axis: a => fuelNum(a, 0), mark: a => fuelNum(a, 0), text: (a, i) => ap(by[i]) + kmText(a) }]];
  return [B.num('n1', 'Потрачено', B.full(F.all), old(F.all, W?.all)), B.num('n2', 'Залито', litres(F.l), F.price ? `литр в среднем ${fmtShort(F.price)}` : ''), B.num('n3', 'На 100 км', F.rate ? ap(F) + litres(F.rate) : '—', F.rate ? old(F.rate, W?.rate) || `${fuelNum(F.cost, 0)} ${curShort()}` : noKm), B.num('n4', '1 км', F.cost ? `${ap(F)}${som(F.cost)}` : '—', F.cost ? old(F.cost, W?.cost) || 'только топливо' : noKm),
    ...S.map(([k, n, sub, def, zero, c, o]) => ({ id: 'f' + k, n, w: 4, go: b => B.series(b, { id: 'f' + k, n, sub, ks, v: v(k, zero), def, c: `var(--${c})`, o }) })),
    ...(F.l ? [{ id: 'ftab', n: 'Сколько что стоит', w: 6, min: 4, flat: 1, go: b => b.insertAdjacentHTML('beforeend', fuelTable(F)) }] : []),
    ...(F.kinds.length > 1 ? [{ id: 'fkind', n: 'Чем заправляли', w: 6, min: 4, flat: 1, go: b => B.sect(b, B.head('Чем заправляли') + B.table(['Топливо', 'Литры', 'Сумма', 'Цена'], F.kinds.map(k => `<tr><th scope="row">${KIND[k.n] || 'Не указано'}</th><td>${litres(k.l)}</td><td>${fmtShort(k.a)}</td><td>${k.l > 0 ? fmtShort(Math.round(k.a / k.l)) : ''}</td></tr>`).join(''))) }] : []),
    { id: 'flist', n: 'Заправки', w: 6, min: 4, go: b => B.sect(b, B.head('Заправки', `последние ${Math.min(30, F.list.length)} из ${F.list.length}`) + `<div class="sc rows">${F.list.slice(-30).reverse().map(q => txRow(q.x, true)).join('')}</div>`) },
    ...(F.miss.length ? [{ id: 'fmiss', n: 'Без литров', w: 6, min: 4, go: b => B.sect(b, B.head(`Без литров: ${F.miss.length}`, 'В средней цене эти записи не участвуют. Откройте и впишите литры') + `<div class="sc rows">${F.miss.slice(-20).reverse().map(x => txRow(x, true)).join('')}</div>`) }] : [])];
}

/* ── Дэшборд ── */
Board.use({
  key: 'finance_board', own: crossOwn, rev: () => Store.rev, flat: true, pr: false, reports: REPORTS, dock: repDock, per: repPeriod, cal: 'plans', open: crossOps, one: 'openTx', warn: () => '',
  data: by => { const q = crossOf(by, FinCore.today()); return { ...q, items: q.items.map(x => x.t === 'in' ? { ...x, k: '' } : x) }; },
  name: (k, t, id) => k === 'i' || k === 'w' || k === 'p' ? crossName(k, t, id) : nameOf('kinds', id) || 'Без вида',
  rest(d, ws) { const now = FinCore.today(), last = Store.data.tx.at(-1)?.d || now, to = last > now ? last : now; return { a: this.line([d], ws)[0], sub: `на ${dateRu(d < to ? d : to)}` }; },
  line: (days, ws) => days.map(d => { let s = 0; for (const [id, a] of FinCore.balances(Store.data, d)) if (!ws || ws.includes(refs().wallets.get(id)?.off ? FinCore.OFF : id)) s += a; return s; }),
  turn(a, b) {
    const was = FinCore.balances(Store.data, FinCore.addDays(a, -1)), now = FinCore.balances(Store.data, b), m = new Map([...now.keys()].map(id => [id, { id, was: was.get(id) || 0, in: 0, out: 0, move: 0, now: now.get(id) }]));
    for (const x of Store.data.tx) if (x.d >= a && x.d <= b) FinCore.flow(x, (w, v) => { const r = m.get(w); if (x.t === 'm') r.move += v; else if (x.t === 'i') r.in += v; else r.out -= v; });
    return FinCore.tuck(Store.data, [...m.values()]).filter(r => r.was || r.now || r.in || r.out || r.move).map(r => ({ ...r, n: walletName(r.id) }));
  },
  pays: () => ({ list: Store.data.plans.filter(r => !r.no), paid: planPaid(), sum: r => r.a, got: x => Math.abs(x.a), row: planRow, field: r => ({ k: r.t === 'in' ? '' : r.k || refs().items.get(r.i)?.k || '', i: r.i || '', p: r.p || '' }) }),
  who: (items, dims) => items.map(x => x.t === 'in' ? { ...x, k: dims.includes('p') ? '~' : x.p } : x),
  cross: () => ({ ...CROSS, own: crossOwn(), heads: l => ['Раздел', ...l.map(k => CROSS_DIMS[k])], file: 'Мой учёт по месяцам', hint: by => `${SOMS()} ${by === 'd' ? 'Доход — то, что пришло на руки, в месяц выплаты.' : 'Доход — начисленное минус удержанное, в том месяце, за который начислено. Где начислений нет — то, что выплатили.'} Переводы между своими кошельками не считаются.` }),
  blocks: (tab, B) => tab === 'fuel' ? fuelBlocks(B) : []
});
