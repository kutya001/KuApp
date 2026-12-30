'use strict';
/* Отчёты: движение денег, прибыль, статьи, контрагенты, проекты, кошельки, вложения. Только то, что было на самом деле: планов здесь нет. */
const REPORTS = {
  cross: { n: 'Сводная таблица', ic: 'layers', per: '', sub: 'Все доходы и расходы по годам и месяцам', draw: repCross },
  profit: { n: 'Прибыль по месяцам', ic: 'chart', per: 'ya', sub: 'Доходы и расходы по месяцу начисления', draw: repProfit }, flow: { n: 'Движение денег', ic: 'line', per: 'ya', sub: 'Было, пришло, ушло, стало', draw: repFlow },
  arts: { n: 'По статьям', ic: 'tag', per: 'mya', sub: 'На что ушло и откуда пришло', draw: (b, p) => repBy(b, p, 'art') }, parties: { n: 'По контрагентам', ic: 'people', per: 'mya', sub: 'Кому платили и от кого получали', draw: (b, p) => repBy(b, p, 'p') },
  projects: { n: 'По проектам', ic: 'goal', per: 'mya', sub: 'Доход и расход каждого проекта', draw: (b, p) => repBy(b, p, 'pr') }, wallets: { n: 'Кошельки', ic: 'wallet', per: 'mya', sub: 'Остатки и обороты', draw: repWallets }, invest: { n: 'Вложения', ic: 'income', per: 'ya', sub: 'Кто, когда и сколько вложил', draw: repInvest }
};
const share = (a, all) => all > 0 && a > 0 ? (a / all < .01 ? '<1' : Math.round(a / all * 100)) + '%' : '', short = ym => FinCore.monthShort(ym) + ' ' + ym.slice(2, 4);
const chartBox = '<div class="chart"></div><p class="hint read" aria-live="polite"></p>', legend = list => `<p class="legend">${list.map(([c, n]) => `<span><i class="key ${c}"></i>${esc(n)}</span>`).join('')}</p>`;
/** Месяцы периода, в которых что-то могло быть. */
const repMonths = (p, by = 'd') => { const n = FinCore.today().slice(0, 7), l = Store.D.ops.map(x => by === 'm' ? x.m : x.d.slice(0, 7)), a = l.reduce((r, m) => m < r ? m : r, n), z = l.reduce((r, m) => m > r ? m : r, n), r = CoCore.span(p && p + '-01' > a ? p + '-01' : a, p && p + '-12' < z ? p + '-12' : z); return r.length ? r : [p + (p + '-12' < a ? '-12' : '-01')]; };
Pages.reports = {
  title: 'Отчёты',
  draw(main) { main.innerHTML = `<div class="narrow">${Store.D.ops.length ? '' : '<section class="card"><p class="empty">Отчёты появятся после первых операций</p></section>'}<div class="tiles">${Object.entries(REPORTS).map(([id, r]) => `<button type="button" class="card tile" data-act="go" data-page="rep" data-arg="${id}">${ic(r.ic)}<b>${r.n}</b><small>${r.sub}</small></button>`).join('')}</div></div>`; }
};
const repPer = () => { const r = REPORTS[pageArg]; if (!r.per.includes(Per.scope[0])) return Per.scope === 'month' ? Per.m.slice(0, 4) : ''; return Per.p; };
Pages.rep = {
  title: k => REPORTS[k].n, tab: 'reports', up: 'reports',
  dock() { const r = REPORTS[pageArg]; if (!r.per) return ''; if (!r.per.includes(Per.scope[0])) Per.scope = 'year'; return perDock(r.per); },
  draw(main, k) { main.innerHTML = '<div class="report" id="rep"></div>'; if (!Store.D.ops.length) { $('rep').innerHTML = '<section class="card"><p class="empty">Операций пока нет</p></section>'; return; } REPORTS[k].draw($('rep'), repPer()); }
};

/** Доллары под таблицей: по курсу на последний день периода. */
const usdLine = (n, a, d) => { const u = usd(a, d); return u ? `<p class="hint usd">${n}: ${u}</p>` : ''; };
const endOf = p => { const t = FinCore.today(), z = !p ? t : p.length === 4 ? p + '-12-31' : CoCore.lastDay(p); return z < t ? z : t; };

function repProfit(box, p) {
  const months = repMonths(p, 'm'), R = CoCore.profit(Store.D, months), sum = l => l.reduce((a, b) => a + b, 0), one = months.length > 1, N = sum(R.net), I = sum(R.in.sum), O = sum(R.out.sum);
  const line = (cls, name, l, act = '') => `<tr class="${cls}"><th>${act ? `<button type="button" class="link" data-act="opsBy" ${act}>${esc(name)}</button>` : esc(name)}</th>${one ? `<td><b>${fmtShort(sum(l))}</b></td>` : ''}${l.map(a => `<td>${a ? fmtShort(a) : '<span class="soft">—</span>'}</td>`).join('')}</tr>`;
  const at = (f, id, t) => `data-t="${t}" data-${f}="${esc(id || '-')}" data-m="${p}" data-by="m"`, side = (t, name, S) => line('s', name, S.sum) + S.groups.map(g => line('g', nameOf('group', g.id) || (g.arts.every(a => !a.id) ? 'Без статьи' : 'Без вида'), g.sum) + g.arts.filter(a => a.id).map(a => line('a', nameOf('art', a.id), a.sum, at('art', a.id, t))).join('')).join('');
  const rest = sum(R.rest.in) + sum(R.rest.out);
  box.innerHTML = `<section class="card"><small>Прибыль, ${p ? p + ' год' : 'за всё время'}</small><div class="big">${signed(N)} <small>${esc(cur())}</small></div>${usdLine('По курсу', N, endOf(p))}<dl class="trio long"><div><dt><i class="key"></i>Доходы</dt><dd>${fmtShort(I)}</dd></div><div><dt><i class="key exp"></i>Расходы</dt><dd>${fmtShort(O)}</dd></div></dl>${noRate(R.miss)}${chartBox}${legend([['', 'Доходы'], ['exp', 'Расходы']])}</section>
    <section class="card"><h3>По статьям, ${esc(cur())}</h3><div class="wide-t"><table><thead><tr><th>Статья</th>${one ? '<td>Всего</td>' : ''}${months.map(m => `<td>${short(m)}</td>`).join('')}</tr></thead><tbody>${side('in', 'Доходы', R.in)}${side('out', 'Расходы', R.out)}${line('s', 'Прибыль', R.net)}</tbody></table></div>${rest ? `<p class="hint">Не входит в прибыль: ${sum(R.rest.in) ? `пришло ${fmtShort(sum(R.rest.in))}` : ''}${sum(R.rest.in) && sum(R.rest.out) ? ', ' : ''}${sum(R.rest.out) ? `ушло ${fmtShort(sum(R.rest.out))}` : ''}. Это вложения, займы и крупные покупки: так отмечены их статьи.</p>` : ''}</section>`;
  const c = box.querySelector('.chart'); Chart.bars(c, months.map((m, i) => ({ key: m, name: monthName(m), tick: FinCore.monthShort(m), v: [R.in.sum[i], R.out.sum[i]] })), { cls: ['inc', 'exp'], label: 'Доходы и расходы по месяцам', on: months.at(-1), read: r => { const i = months.indexOf(r.key); return `${r.name}: доходы ${fmtShort(r.v[0])}, расходы ${fmtShort(r.v[1])}, прибыль <b>${fmtShort(R.net[i])}</b>`; } });
}
function repFlow(box, p) {
  const months = repMonths(p), { rows, miss } = CoCore.flow(Store.D, months), I = rows.reduce((a, r) => a + r.in, 0), O = rows.reduce((a, r) => a + r.out, 0), T = rows.reduce((a, r) => a + r.tech, 0), X = rows.reduce((a, r) => a + r.diff, 0), z = rows.at(-1), tech = rows.some(r => r.tech), diff = rows.some(r => Math.abs(r.diff) > 1);
  const cell = a => `<td>${a ? fmtShort(a) : '<span class="soft">—</span>'}</td>`;
  box.innerHTML = `<section class="card"><small>Осталось на ${dateRu(endOf(p))}</small><div class="big">${fmtShort(z.now)} <small>${esc(cur())}</small></div>${usdLine('По курсу', z.now, endOf(p))}<dl class="trio long"><div><dt>Было</dt><dd>${fmtShort(rows[0].was)}</dd></div><div><dt><i class="key"></i>Пришло</dt><dd>${fmtShort(I)}</dd></div><div><dt><i class="key exp"></i>Ушло</dt><dd>${fmtShort(O)}</dd></div></dl>${noRate(miss)}${chartBox}${legend([['', 'Пришло'], ['exp', 'Ушло']])}</section>
    <section class="card"><h3>По месяцам, ${esc(cur())}</h3><div class="wide-t"><table><thead><tr><th>Месяц</th><td>Было</td><td>Пришло</td><td>Ушло</td>${tech ? '<td>Технические</td>' : ''}${diff ? '<td>Курсовая разница</td>' : ''}<td>Стало</td></tr></thead><tbody>${[...rows].reverse().map(r => `<tr><th><button type="button" class="link" data-act="opsBy" data-m="${r.m}">${monthName(r.m)}</button></th>${cell(r.was)}${cell(r.in)}${cell(r.out)}${tech ? cell(r.tech) : ''}${diff ? cell(r.diff) : ''}<td><b>${fmtShort(r.now)}</b></td></tr>`).join('')}</tbody><tfoot><tr class="s"><th>Итого</th>${cell(rows[0].was)}${cell(I)}${cell(O)}${tech ? cell(T) : ''}${diff ? cell(X) : ''}<td><b>${fmtShort(z.now)}</b></td></tr></tfoot></table></div><p class="hint">Переводы между своими кошельками не считаются ни приходом, ни расходом.${tech ? ' Технические — деньги, которые банк на время добавил на счёт и забрал обратно.' : ''}</p></section>`;
  Chart.bars(box.querySelector('.chart'), rows.map(r => ({ key: r.m, name: monthName(r.m), tick: FinCore.monthShort(r.m), v: [r.in, r.out] })), { cls: ['inc', 'exp'], label: 'Приход и расход по месяцам', on: z.m, read: r => { const q = rows.find(x => x.m === r.key); return `${r.name}: пришло ${fmtShort(q.in)}, ушло ${fmtShort(q.out)}, стало <b>${fmtShort(q.now)}</b>`; } });
}
const RepOpen = new Set();
Acts.repOpen = (d, el) => { const on = !RepOpen.delete(d.k); if (on) RepOpen.add(d.k); el.setAttribute('aria-expanded', on); el.nextElementSibling.hidden = !on; };
/** Вид → статьи, контрагент → статьи, проект → статьи. Рядом — насколько больше или меньше, чем за прошлый месяц или год. */
function repBy(box, p, f) {
  const { rows, miss } = CoCore.by(Store.D, f, p), D = Store.D, prev = p.length === 7 ? FinCore.addMonths(p, -1) : p ? String(+p - 1) : '', arts = l => CoCore.slice(D, l, 'art').flatMap(x => x.sub || [x]);
  const nodes = (t, per) => { const l = D.ops.filter(x => CoCore.MONEY(x) && x.t === t && x.d.startsWith(per)); return f === 'art' ? CoCore.slice(D, l, 'art') : CoCore.slice(D, l, f).flatMap(x => x.sub || [x]).map(x => ({ ...x, sub: arts(x.rows) })); };
  const sum = x => CoCore.sum(D, x.rows, x.rows[0]?.t), link = (t, x) => `data-act="opsBy" data-t="${t}" ${Object.entries(x).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} data-m="${p}"`;
  const part = t => {
    const l = nodes(t, p).map(x => ({ ...x, a: sum(x) })).sort((a, b) => b.a - a.a), all = l.reduce((s, x) => s + x.a, 0), was = new Map(); if (!l.length) return '';
    if (prev) for (const x of nodes(t, prev)) { was.set(x.id, sum(x)); for (const q of x.sub || []) was.set(x.id + q.id, sum(q)); }
    const old = [...nodes(t, prev || '-')].reduce((s, x) => s + sum(x), 0), d = (a, b) => { const v = Math.round((a - b) / 100) * 100; return !old ? '' : !b ? 'раньше не было' : !v ? 'как раньше' : `${v > 0 ? '+' : ''}${fmtShort(v)} к прошлому`; }, note = (a, id) => `<small>${[share(a, all), d(a, was.get(id) || 0)].filter(Boolean).join(' · ')}</small>`;
    const item = (x, q, max) => { const a = sum(q); return `<button type="button" class="meter" ${link(t, { ...(f === 'art' ? {} : x.f), ...q.f })}><span class="line"><span>${esc(q.n)}</span><b class="sum">${fmtShort(a)}</b></span>${bar(a / max, t === 'in' ? 'inc' : '')}${note(a, x.id + q.id)}</button>`; };
    const one = x => { const k = t + x.id, on = RepOpen.has(k), top = `<span class="line"><span>${x.sub ? ic('down') : ''}<b>${esc(x.n)}</b></span><b class="sum">${fmtShort(x.a)}</b></span>${bar(x.a / l[0].a, t === 'in' ? 'inc' : '')}${note(x.a, x.id)}`;
      return `<div class="kind">${x.sub ? `<button type="button" class="meter" data-act="repOpen" data-k="${esc(k)}" aria-expanded="${on}">${top}</button><div class="sub" ${on ? '' : 'hidden'}>${x.sub.map(q => item(x, q, sum(x.sub[0]))).join('')}<button type="button" class="link" ${link(t, x.f)}>Все ${opsWord(x.rows.length)}</button></div>` : `<button type="button" class="meter" ${link(t, x.f)}>${top}</button>`}</div>`; };
    return `<section class="card"><div class="card-head"><h3>${t === 'in' ? 'Пришло' : 'Ушло'}</h3><b class="sum">${fmtShort(all)} ${esc(cur())}</b></div>${usdLine('По курсу', all, endOf(p))}${old ? `<p class="hint">${p.length === 4 ? 'Годом' : 'Месяцем'} раньше — ${fmtShort(old)}</p>` : ''}${l.map(one).join('')}</section>`;
  };
  const net = f === 'pr' ? rows.filter(r => r.id) : [];
  box.innerHTML = noRate(miss) + (net.length ? `<section class="card"><h3>Итог по проектам, ${esc(cur())}</h3><div class="wide-t"><table><thead><tr><th>Проект</th><td>Пришло</td><td>Ушло</td><td>Разница</td><td>Бюджет</td></tr></thead><tbody>${net.map(r => `<tr><th>${esc(nameOf('project', r.id))}</th><td>${fmtShort(r.in)}</td><td>${fmtShort(r.out)}</td><td>${signed(r.in - r.out)}</td><td>${Store.D.project.get(r.id)?.a ? fmtShort(Store.D.project.get(r.id).a) : '<span class="soft">—</span>'}</td></tr>`).join('')}</tbody></table></div></section>` : '') + `<div class="cols">${part('out')}${part('in')}</div>` + (rows.length ? '' : `<section class="card"><p class="empty">За этот период операций нет</p></section>`);
}
function repWallets(box, p) {
  const rows = CoCore.wallets(Store.D, p), t = endOf(p), miss = new Set(), all = CoCore.total(Store.D, new Map(rows.map(r => [r.w.id, r.now])), t, miss), tech = rows.some(r => r.tech), c = a => `<td>${a ? fmtShort(a) : '<span class="soft">—</span>'}</td>`;
  box.innerHTML = `<section class="card"><small>Всего на ${dateRu(t)}</small><div class="big">${fmtShort(all)} <small>${esc(cur())}</small></div>${usdLine('По курсу', all, t)}${noRate(miss)}</section><section class="card"><h3>Обороты, в валюте кошелька</h3><div class="wide-t"><table><thead><tr><th>Кошелёк</th><td>Было</td><td>Пришло</td><td>Ушло</td><td>Переводы</td>${tech ? '<td>Технические</td>' : ''}<td>Стало</td></tr></thead><tbody>${rows.map(r => `<tr><th><button type="button" class="link" data-act="opsBy" data-w="${esc(r.w.id)}" data-m="${p}">${esc(r.w.n)}, ${esc(sign(r.w.cur))}</button></th>${c(r.was)}${c(r.in)}${c(r.out)}${c(r.move)}${tech ? c(r.tech) : ''}<td><b>${fmtShort(r.now)}</b></td></tr>`).join('')}</tbody></table></div></section>`;
}
function repInvest(box, p) {
  const { rows, ops, miss } = CoCore.invest(Store.D, p), all = rows.reduce((a, r) => a + r.in - r.out, 0), back = rows.some(r => r.out);
  if (!rows.length) { box.innerHTML = `<section class="card"><p class="empty">Вложений за этот период нет. Сюда попадают операции по статьям с отметкой «Это вложения».</p></section>`; return; }
  let run = 0; const line = ops.map(x => run += x.t === 'in' ? x.v : -x.v);
  box.innerHTML = `<section class="card"><small>Вложено, ${p ? p + ' год' : 'за всё время'}</small><div class="big">${fmtShort(all)} <small>${esc(cur())}</small></div>${usdLine('По курсу', all, endOf(p))}${noRate(miss)}${Chart.spark(line, 'inc')}</section>
    <section class="card"><h3>Кто вложил</h3>${rows.map(r => `<button type="button" class="meter" data-act="invBy" data-p="${esc(r.id || '-')}"><span class="line"><span>${esc(nameOf('party', r.id) || 'Инвестор не указан')}</span><b class="sum">${fmtShort(r.in - r.out)}</b></span>${bar((r.in - r.out) / Math.max(1, rows[0].in - rows[0].out), 'inc')}<small>${r.n} ${plural(r.n, 'раз', 'раза', 'раз')}, ${dateRu(r.first)}${r.first === r.last ? '' : ' — ' + dateRu(r.last)}${r.out ? ` · вернули ${fmtShort(r.out)}` : ''}</small></button>`).join('')}</section>
    <section class="card"><h3>По датам</h3>${[...ops].reverse().map(x => txRow(x, true)).join('')}</section>${back ? '<p class="hint">Возврат вложений вычтен.</p>' : ''}`;
}
Acts.invBy = d => { const l = CoCore.invest(Store.D, repPer()).ops.filter(x => (x.p || '-') === d.p).reverse(), s = openSheet({ title: nameOf('party', d.p === '-' ? '' : d.p) || 'Инвестор не указан', cls: 'nar', body: l.map(x => txRow(x, true)).join('') }); s.el.addEventListener('click', e => { if (e.target.closest('.tx')) s.close(); }, true); };
