'use strict';
/* Отчёты компании: что дэшборд (apps/finance/js/board.js) берёт из её учёта, прибыль (ОПУ), движение денег (ОДДС), вложения. Только то, что было на самом деле; планы — на вкладке «Платежи». */
const REPORTS = {
  dash: { n: 'Дэшборд', board: 1 }, pay: { n: 'Платежи', board: 1 },
  profit: { n: 'ОПУ', per: 'ya', draw: repProfit }, flow: { n: 'ОДДС', per: 'ya', draw: repFlow }, invest: { n: 'Вложения', per: 'ya', draw: repInvest }
};
const short = ym => FinCore.monthShort(ym) + ' ' + ym.slice(2, 4);
const chartBox = '<div class="chart"></div><p class="hint read" aria-live="polite"></p>', legend = list => `<p class="legend">${list.map(([c, n]) => `<span><i class="key ${c}"></i>${esc(n)}</span>`).join('')}</p>`;
/** Срок вкладки: месяц им не подходит — берём его год. */
const repPer = tab => REPORTS[tab].per.includes(Per.scope[0]) ? Per.p : Per.m.slice(0, 4), repDock = tab => { const { per } = REPORTS[tab]; if (!per.includes(Per.scope[0])) Per.scope = 'year'; return perDock(per); };

/** Доллары под таблицей: по курсу на последний день периода. */
const usdLine = (n, a, d) => { const u = usd(a, d); return u ? `<p class="hint usd">${n}: ${u}</p>` : ''; };
const endOf = p => { const t = FinCore.today(), z = !p ? t : p.length === 4 ? p + '-12-31' : CoCore.lastDay(p); return z < t ? z : t; };

const kpi = (n, v, sub = '', cls = '') => `<div><dt>${n}</dt><dd class="${cls || (v < 0 ? 'bad' : '')}">${fmtShort(Math.round(v / 100) * 100)}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`, pctText = (a, all) => all > 0 ? `${(Math.round(a / all * 1000) / 10).toLocaleString('ru-RU')}% от выручки` : '';
/** ОПУ: выручка → валовая → до амортизации → операционная → чистая прибыль, по месяцу начисления. */
function repProfit(box, p) {
  const R = CoCore.profit(Store.D, now(), p, crossName), V = R.V, N = V.net[''] || 0, rev = V.rev[''] || 0, all = m => ['cogs', 'opex', 'am', 'oth'].reduce((s, k) => s + (V[k][m] || 0), 0), inc = m => (V.rev[m] || 0) + (V.oinc[m] || 0) + (V.sale?.[m] || 0), rest = [R.rest.in && `пришло ${fmtShort(R.rest.in)}`, R.rest.out && `ушло ${fmtShort(R.rest.out)}`].filter(Boolean).join(', ');
  box.innerHTML = `<section class="card"><small>Чистая прибыль, ${p ? p + ' год' : 'за всё время'}</small><div class="big">${signed(N)} <small>${esc(cur())}</small></div>${usdLine('По курсу', N, endOf(p))}<dl class="kpi">${kpi('Выручка', rev)}${kpi('До амортизации', V.ebitda[''] || 0, pctText(V.ebitda[''] || 0, rev))}${kpi('Амортизация', V.am[''] || 0)}${kpi('Чистая', N, pctText(N, rev))}</dl>${noRate(R.miss)}</section>`;
  const chart = () => Chart.trend(box.querySelector('.chart'), R.months.map(m => ({ key: m, name: monthName(m), tick: FinCore.monthShort(m), v: [inc(m), all(m), V.net[m] || 0] })), { cls: ['inc', 'exp', 'gain'], label: 'Доходы, расходы и чистая прибыль по месяцам', on: R.months.at(-1), read: r => `${r.name}: доходы ${fmtShort(r.v[0])}, расходы ${fmtShort(r.v[1])}, чистая прибыль <b>${fmtShort(V.net[r.key] || 0)}</b>` });
  const { w, ...dims } = CROSS_DIMS;
  crossTable(box, { ...CROSS(), dims, id: 'pl', title: 'Прибыль и убытки, по начислению', per: false, noT: 1, note: 'Карточки и график — без отбора.', heads: l => ['Строка', ...l.map(k => dims[k])], file: `${fileName()} ОПУ${p ? ' ' + p : ''}`, label: 'Отчёт о прибылях и убытках', lv: 1, build: ({ dims, sort, sift }) => CoCore.profit(Store.D, now(), p, crossName, { dims, sift, sort: sort(R.months) }),
    hint: () => `${SOMS()} Крупные покупки списываются частями — это амортизация. Строка подобрана по названию статьи, поменять её можно в карточке статьи. <button type="button" class="link" data-act="go" data-page="assets">Имущество и сроки</button>` });
  box.insertAdjacentHTML('beforeend', `<section class="card"><h3>На графике</h3>${chartBox}${legend([['', 'Доходы'], ['exp', 'Расходы с амортизацией'], ['gain', 'Чистая прибыль']])}</section>${R.bare.length ? `<p class="hint">Без статьи — ${opsWord(R.bare.length)}: доходы стоят в прочих, расходы в операционных. <button type="button" class="link" data-act="opsBare">Разнести</button></p>` : ''}${rest ? `<p class="hint">Не входит в прибыль: ${rest}. Это вложения, займы и покупки, которые списываются частями.</p>` : ''}<p class="hint">Управленческий отчёт: для себя, не для налоговой.</p>`); chart();
  Acts.opsBare = () => crossOps({ ids: R.bare, idn: 'Без статьи' });
}
/** ОДДС: было → операционная, инвестиционная, финансовая деятельность → стало, по дате оплаты. */
function repFlow(box, p) {
  const q = CoCore.crossData(Store.D, 'd', now(), p), rows = q.rows, z = rows.at(-1), of = t => q.items.reduce((s, x) => x.t === t ? s + x.a : s, 0), I = of('in'), O = of('out'), tech = rows.some(r => r.tech);
  box.innerHTML = `<section class="card"><small>Осталось на ${dateRu(endOf(p))}</small><div class="big">${fmtShort(z.now)} <small>${esc(cur())}</small></div>${usdLine('По курсу', z.now, endOf(p))}<dl class="kpi">${kpi('Было', rows[0].was)}${kpi('Пришло', I)}${kpi('Ушло', O)}${kpi('Чистый поток', I - O)}</dl>${noRate(q.miss)}</section>`;
  const chart = () => Chart.trend(box.querySelector('.chart'), rows.map(r => ({ key: r.m, name: monthName(r.m), tick: FinCore.monthShort(r.m), v: [r.in, r.out] })), { cls: ['inc', 'exp'], label: 'Приход и расход по месяцам', on: z.m, read: r => { const x = rows.find(y => y.m === r.key); return `${r.name}: пришло ${fmtShort(x.in)}, ушло ${fmtShort(x.out)}, стало <b>${fmtShort(x.now)}</b>`; } });
  crossTable(box, { ...CROSS(), id: 'cash', title: 'Движение денег, по оплате', per: false, share: 1, note: 'Карточки и график — без отбора.', heads: l => ['Раздел', 'Направление', ...l.map(k => CROSS_DIMS[k])], file: `${fileName()} ОДДС${p ? ' ' + p : ''}`, label: 'Отчёт о движении денег', lv: 2, build: ({ dims, sort, sift }) => { const z = sift(q); return { months: z.months, items: q.items, lines: PlanCore.cashflow(z.items, dims, z.rows, crossName, { sort: sort(z.months) }) }; },
    hint: () => `${SOMS()} Операционная — клиенты, зарплата, обычные расходы. Инвестиционная — оборудование и разработка, целиком в день оплаты. Финансовая — деньги инвесторов, займы, дивиденды. Раздел можно поменять в карточке статьи. Переводы между своими кошельками не считаются.${tech ? ' Технические — деньги, которые банк на время добавил на счёт и забрал обратно.' : ''}` });
  box.insertAdjacentHTML('beforeend', `<section class="card"><h3>На графике</h3>${chartBox}${legend([['', 'Пришло'], ['exp', 'Ушло']])}</section>`); chart();
}
function repInvest(box, p) {
  const { rows, ops, miss } = CoCore.invest(Store.D, p), all = rows.reduce((a, r) => a + r.in - r.out, 0), back = rows.some(r => r.out);
  if (!rows.length) { box.innerHTML = `<section class="card"><p class="empty">Вложений за этот период нет. Сюда попадают операции по статьям с отметкой «Это вложения».</p></section>`; return; }
  let run = 0; const line = ops.map(x => run += x.t === 'in' ? x.v : -x.v);
  box.innerHTML = `<section class="card"><small>Вложено, ${p ? p + ' год' : 'за всё время'}</small><div class="big">${fmtShort(all)} <small>${esc(cur())}</small></div>${usdLine('По курсу', all, endOf(p))}${noRate(miss)}${Chart.spark(line, 'inc')}</section>
    <section class="card"><h3>Кто вложил</h3>${rows.map(r => `<button type="button" class="meter" data-act="invBy" data-p="${esc(r.id || '-')}"><span class="line"><span>${esc(nameOf('party', r.id) || 'Инвестор не указан')}</span><b class="sum">${fmtShort(r.in - r.out)}</b></span>${bar((r.in - r.out) / Math.max(1, rows[0].in - rows[0].out), 'inc')}<small>${r.n} ${plural(r.n, 'раз', 'раза', 'раз')}, ${dateRu(r.first)}${r.first === r.last ? '' : ' — ' + dateRu(r.last)}${r.out ? ` · вернули ${fmtShort(r.out)}` : ''}</small></button>`).join('')}</section>
    <section class="card"><h3>По датам</h3>${[...ops].reverse().map(x => txRow(x, true)).join('')}</section>${back ? '<p class="hint">Возврат вложений вычтен.</p>' : ''}`;
}
Acts.invBy = d => { const l = CoCore.invest(Store.D, repPer('invest')).ops.filter(x => (x.p || '-') === d.p).reverse(), s = openSheet({ title: nameOf('party', d.p === '-' ? '' : d.p) || 'Инвестор не указан', cls: 'nar', body: l.map(x => txRow(x, true)).join('') }); s.el.addEventListener('click', e => { if (e.target.closest('.tx')) s.close(); }, true); };


/* ── Дэшборд ── */
Board.use({
  key: 'company_board', own: () => Store.id, rev: () => Store.ver + '.' + Store.rev, flat: false, pr: true, reports: REPORTS, dock: repDock, per: repPer, cal: 'calendar', open: crossOps, one: 'openOp',
  warn: () => noRate(CoCore.crossData(Store.D, 'd', now()).miss),
  data: by => { const q = CoCore.crossData(Store.D, by, now()); return { ...q, items: q.items.map(x => ({ ...x, k: x.g, i: x.art })) }; },
  name: (k, t, id) => crossName({ k: 'g', i: 'art' }[k] || k, t, id),
  rest(d, ws) { const t = now() < d ? now() : d, a = this.line([d], ws)[0]; return { a, sub: [`на ${dateRu(t)}`, usd(a, t)].filter(Boolean).join(' · ') }; },
  line: (days, ws) => days.map(d => CoCore.total(Store.D, new Map([...CoCore.balances(Store.D, d)].filter(([w]) => !ws || ws.includes(w))), d < now() ? d : now())),
  turn: (a, b) => CoCore.wallets(Store.D, [a, b]).map(r => ({ id: r.w.id, n: `${r.w.n}, ${sign(r.w.cur)}`, was: r.was, in: r.in, out: r.out, move: r.move + r.tech, now: r.now })),
  pays() {
    const D = Store.D, t = now(), art = r => D.art.get(r.art);
    return { list: [...D.repeat.values()].filter(r => !r.no), paid: CoCore.paidFor(D), sum: r => CoCore.toBase(D, r.a, CoCore.curOf(D, r.w), t) || 0, got: x => CoCore.val(D, x), row: e => dueRow(e, Store.edit), field: r => ({ k: r.art ? art(r)?.g || '~' : '', i: r.art || '', p: r.p || '' }) };
  },
  who: items => items,
  cross: () => ({ ...CROSS(), heads: l => ['Раздел', ...l.map(k => CROSS_DIMS[k])], file: fileName() + ' по месяцам', hint: by => `${SOMS()} ${by === 'd' ? 'Деньги стоят в том месяце, когда их заплатили или получили.' : 'Деньги стоят в том месяце, за который они начислены, поэтому остатков здесь нет.'} Переводы между своими кошельками не считаются.` })
});
