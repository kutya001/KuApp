'use strict';
/* Отчёты: список с живыми цифрами и все отчёты. Период выбирается внизу, рядом с «+», — под большим пальцем. */
const Rep = { scope: 'month', m: '', kind: 'e', open: new Set(), focus: '', day: '', wallet: '', all: false };
const thisMonth = () => FinCore.today().slice(0, 7);
const curShort = () => esc(cur());
const perName = p => p.length === 7 ? monthName(p) : p ? p + ' год' : 'За всё время';
const share = (a, all) => all > 0 && a > 0 ? (a / all < .01 ? '<1' : Math.round(a / all * 100)) + '%' : '';
const signed = a => `<span class="${a < 0 ? 'bad' : a ? 'good' : ''}">${a > 0 ? '+' : ''}${fmtShort(a)}</span>`;
const round = a => Math.round(a / 100) * 100;
/** Отличие от прошлого периода словами. */
const delta = (a, b) => { const d = round(a - b); return !b ? (a ? 'раньше не было' : '') : !d ? 'как раньше' : `${d > 0 ? '+' : ''}${fmtShort(d)} к прошлому`; };
const chartBox = '<div class="chart"></div><p class="hint read" aria-live="polite"></p>';
const legend = list => `<p class="legend">${list.map(([c, n]) => `<span><i class="key ${c}"></i>${esc(n)}</span>`).join('')}</p>`;

/* per: какие периоды понимает отчёт — m месяц, y год, a всё время */
const REPORTS = {
  sum: { n: 'Сводка', per: 'my', draw: repSum },
  cross: { n: 'Сводная таблица', tab: 'Таблица', ic: 'layers', per: '', draw: repCross, mini: () => 'Доходы и расходы по годам и месяцам' },
  cash: { n: 'Движение денег (ОДДС)', head: 'ОДДС', tab: 'ОДДС', ic: 'line', per: '', draw: repCash, mini: () => 'Обычная жизнь, вложения, кредиты' },
  kinds: { n: 'По статьям', ic: 'tag', per: 'mya', draw: repKinds, mini: c => { const k = FinCore.byKind(c.tx, c.m)[0]; return k ? `${nameOf('kinds', k.id) || 'Без вида'} — ${share(k.a, c.s.exp)}` : 'Трат пока нет'; } },
  days: { n: 'По дням', ic: 'calendar', per: 'm', draw: repDays, mini: c => c.s.days ? `${fmtShort(round(c.s.exp / c.s.days))} в день` : 'Календарь трат' },
  months: { n: 'По месяцам', ic: 'chart', per: 'y', draw: repMonths, mini: c => { const y = c.m.slice(0, 4), s = FinCore.summary(c.tx, y, c.now); return `${y}: ${s.inc - s.exp > 0 ? '+' : ''}${fmtShort(round(s.inc - s.exp))}`; } },
  years: { n: 'По годам', ic: 'layers', per: '', draw: repYears, mini: c => { const a = c.tx[0].d.slice(0, 4), b = c.now.slice(0, 4); return a < b ? `${a}–${b}` : a; } },
  line: { n: 'Остатки', ic: 'line', per: '', draw: repLine, mini: () => { let a = 0; for (const v of FinCore.balances(Store.data).values()) a += v; return fmtShort(round(a)); } },
  flow: { n: 'Кошельки', ic: 'wallet', per: 'mya', draw: repFlow, mini: () => 'Было, пришло, ушло, стало' },
  who: { n: 'Контрагенты', ic: 'people', per: 'mya', draw: repWho, mini: c => { const p = FinCore.byParty(c.tx, c.m, 'e').find(r => r.id); return p ? nameOf('parties', p.id) : 'Кому и от кого'; } },
  top: { n: 'Крупные суммы', tab: 'Крупные', ic: 'up', per: 'mya', draw: repTop, mini: c => c.s.big ? `${fmtShort(round(c.s.big.a))} — ${itemName(c.s.big)}` : 'Самые большие траты' },
  fuel: { n: 'Топливо', ic: 'car', per: 'mya', draw: repFuel, mini: c => { const f = FinCore.fuel(Store.data, c.m.slice(0, 4)); return f.l ? `${litres(f.l)} за ${c.m.slice(0, 4)} год` : 'Литры, цена, расход на 100 км'; } },
  settle: { n: 'Расчёты по доходам', tab: 'Расчёты', ic: 'income', per: 'ya', draw: repSettle, mini: c => { const d = FinCore.settle(c.tx).filter(r => r.acc || r.hold).reduce((s, r) => s + r.debt, 0); return d > 0 ? `Вам должны ${fmtShort(round(d))}` : d < 0 ? `Выплачено вперёд ${fmtShort(round(-d))}` : 'Расчёт закрыт'; } }
};
Pages.reports = {
  title: 'Отчёты',
  draw(main) {
    const now = FinCore.today(), m = now.slice(0, 7), c = { tx: Store.data.tx, now, m, s: FinCore.summary(Store.data.tx, m, now) };
    if (!c.tx.length) { main.innerHTML = '<div class="report"><section class="card"><p class="empty">Отчёты появятся после первой операции — нажмите «+»</p></section></div>'; return; }
    main.innerHTML = `<div class="report"><button type="button" class="card tile wide" data-act="go" data-page="rep" data-arg="sum"><b>Сводка, ${monthName(m).toLowerCase()}</b><span class="two-sums"><span><small>Доходы</small>${fmtShort(round(c.s.inc))}</span><span><small>Расходы</small>${fmtShort(round(c.s.exp))}</span></span>${Chart.spark(FinCore.running(c.tx, m, now).filter(a => a !== null), 'exp')}</button>
      <div class="tiles">${Object.entries(REPORTS).slice(1).map(([id, r]) => `<button type="button" class="card tile" data-act="go" data-page="rep" data-arg="${id}">${ic(r.ic)}<b>${r.n}</b><small>${esc(r.mini(c))}</small></button>`).join('')}</div></div>`;
  }
};
Pages.rep = {
  get title() { return REPORTS[pageArg].head || REPORTS[pageArg].n; }, tab: 'reports', up: 'reports',
  dock() { const p = repPeriod(); if (!REPORTS[pageArg].per) return '';
    const n = p.length, first = Store.data.tx[0]?.d.slice(0, n) || '';
    return `<button type="button" class="icon-btn" data-act="repStep" data-v="-1" aria-label="Раньше" ${n && p > first ? '' : 'disabled'}>${ic('back')}</button><button type="button" class="dock-label" data-act="repPick" aria-label="Период: ${perName(p)}. Выбрать другой"><span>${perName(p)}</span>${ic('down')}</button><button type="button" class="icon-btn" data-act="repStep" data-v="1" aria-label="Позже" ${n && p < thisMonth().slice(0, n) ? '' : 'disabled'}>${ic('next')}</button>`; },
  draw(main) { main.innerHTML = '<div class="report" id="rep"></div>'; REPORTS[pageArg].draw($('rep'), repPeriod()); }
};
/** Период открытого отчёта: выбранный, а если отчёт такого не понимает — ближайший подходящий. */
function repScope() { const per = REPORTS[pageArg].per; return per.includes(Rep.scope[0]) ? Rep.scope : { m: 'month', y: 'year', a: 'all' }[per[0]] || 'all'; }
function repPeriod() { Rep.m = Rep.m || thisMonth(); return { month: Rep.m, year: Rep.m.slice(0, 4), all: '' }[repScope()]; }
Acts.repStep = d => { const m = FinCore.addMonths(Rep.m, +d.v * (repScope() === 'year' ? 12 : 1)); Rep.m = m > thisMonth() ? thisMonth() : m; Rep.day = Rep.focus = ''; refresh(); };
Acts.repKind = d => { Rep.kind = d.v; refresh(); };
Acts.repMonth = d => { Rep.scope = 'month'; Rep.m = d.m; go('rep', 'kinds'); };
Acts.repYear = d => { Rep.scope = 'year'; Rep.m = d.y === thisMonth().slice(0, 4) ? thisMonth() : d.y + '-12'; go('rep', 'months'); };
Acts.repPick = () => {
  const per = REPORTS[pageArg].per, cm = thisMonth(), first = Store.data.tx[0]?.d.slice(0, 7) || cm; let scope = repScope(), y = +Rep.m.slice(0, 4);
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
    else { Rep.scope = scope; if (d.m) Rep.m = d.m; Rep.day = Rep.focus = ''; s.close(); refresh(); } };
};

/* ── Сводка ── */
function repSum(box, p) {
  const tx = Store.data.tx, now = FinCore.today(), Y = p.length === 4, on = now.startsWith(p), prev = Y ? String(+p - 1) : FinCore.addMonths(p, -1), s = FinCore.summary(tx, p, now), net = s.inc - s.exp;
  const upto = on ? prev + now.slice(p.length) : prev + '~', was = { inc: 0, exp: 0 }; for (const x of tx) if (x.d.startsWith(prev) && x.d <= upto) { if (x.t === 'i') was.inc += x.a; else if (x.t === 'e') was.exp += x.a; }
  const left = on ? (Y ? 365 : new Date(+p.slice(0, 4), +p.slice(5), 0).getDate()) : 0, plan = on && s.days >= 3 && s.days < left ? round(s.exp / s.days * left) : 0;
  const pay = FinCore.settle(tx, p).filter(r => r.acc || r.hold).reduce((o, r) => ({ acc: o.acc + r.acc, hold: o.hold + r.hold, paid: o.paid + r.paid, debt: o.debt + r.debt }), { acc: 0, hold: 0, paid: 0, debt: 0 });
  const cell = (n, v, sub = '') => `<div><dt>${n}</dt><dd>${v}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`;
  if (!s.c) { box.innerHTML = '<section class="card"><p class="empty">За этот период записей нет</p></section>'; return; }
  box.innerHTML = `<section class="card"><p class="lbl">${net < 0 ? 'Потрачено больше, чем пришло' : 'Осталось после расходов'}</p><p class="big">${signed(net)} <small>${curShort()}</small></p>
      <dl class="kpi">${cell('<i class="key inc"></i>Доходы', fmtShort(s.inc), delta(s.inc, was.inc))}${cell('<i class="key exp"></i>Расходы', fmtShort(s.exp), delta(s.exp, was.exp))}${cell('В среднем в день', fmtShort(round(s.exp / Math.max(1, s.days))))}${plan ? cell(Y ? 'Прогноз расходов на год' : 'Прогноз расходов на месяц', fmtShort(plan), 'если тратить так же') : cell('Отложено', s.inc > 0 ? Math.round(net / s.inc * 100) + '%' : '—', 'от доходов')}${cell('Дней без трат', `${s.idle} из ${s.days}`)}${cell('Операций', s.c.toLocaleString('ru-RU'))}</dl>
      ${on ? `<p class="hint">Сравнение — с тем же числом ${Y ? 'прошлого года' : 'прошлого месяца'}</p>` : ''}</section>
    ${pay.acc || pay.hold ? `<section class="card"><div class="card-head"><h3>Расчёты по доходам</h3><button type="button" class="link" data-act="go" data-page="rep" data-arg="settle">Подробно</button></div>${payOf(pay)}<p class="hint">По месяцу начисления, а не по дню выплаты</p></section>` : ''}
    <section class="card"><h3>Как росли расходы</h3>${legend([['exp', perName(p)], ['prev', perName(prev)]])}${chartBox}</section>
    ${s.big ? `<section class="card"><h3>Самая большая трата</h3>${txRow(s.big, true)}</section>` : ''}
    <button type="button" class="btn wide" data-act="go" data-page="rep" data-arg="kinds">На что ушли деньги${ic('next')}</button>`;
  const a = FinCore.running(tx, p, now), b = FinCore.running(tx, prev, now), n = Math.max(a.length, b.length), val = v => v === null || v === undefined ? '—' : fmtShort(v);
  Chart.line(box.querySelector('.chart'), { lines: [{ cls: 'prev', v: b }, { cls: 'exp', v: a }], label: 'Расходы нарастающим итогом', tick: i => Y ? (n && i % 2 === 0 ? FinCore.MONTHS[i].slice(0, 3).toLowerCase() : '') : i === 0 || (i + 1) % 5 === 0 && i < 30 ? String(i + 1) : '',
    read: i => `<b>${Y ? `${FinCore.MONTHS[i]}, итог` : `К ${i + 1} числу`}:</b> ${val(a[i])}, ${Y ? 'годом' : 'месяцем'} раньше ${val(b[i])}` });
}

/* ── По месяцам и по годам ── */
const pairRead = (n, r) => `<b>${n}:</b> доходы ${fmtShort(r.inc)}, расходы ${fmtShort(r.exp)}, итог ${fmtShort(r.inc - r.exp)}`;
const trio = s => `<dl class="trio${s.inc >= 1e8 || s.exp >= 1e8 ? ' long' : ''}"><div><dt><i class="key inc"></i>Доходы</dt><dd>${fmtShort(s.inc)}</dd></div><div><dt><i class="key exp"></i>Расходы</dt><dd>${fmtShort(s.exp)}</dd></div><div><dt>Итог</dt><dd>${signed(s.inc - s.exp)}</dd></div></dl>`;
function repMonths(box, p) {
  const A = { ...CROSS, own: crossOwn(), id: 'months', per: false }, S = crossState(A), data = crossOf('d', FinCore.today()), year = { from: p + '-01', to: p + '-12' }, cm = thisMonth();
  S.A = A; S.R = { items: data.items }; S.z = PlanCore.sift(data, { ...year, t: S.F.t, f: S.F.f }, A.sided); S.z.months = FinCore.MONTHS.map((_, i) => p + '-' + String(i + 1).padStart(2, '0')).filter(m => m <= cm || S.z.items.some(x => x.m >= m));
  if (!data.items.some(x => x.m.startsWith(p))) { box.innerHTML = '<section class="card"><p class="empty">За этот год записей нет</p></section>'; return; }
  const list = FinCore.MONTHS.map((n, i) => ({ m: p + '-' + String(i + 1).padStart(2, '0'), n, inc: 0, exp: 0 })), at = new Map(list.map(r => [r.m, r])); for (const x of S.z.items) at.get(x.m)[x.t === 'in' ? 'inc' : 'exp'] += x.a;
  const rows = list.filter(r => r.inc || r.exp), n = rows.length || 1, sum = rows.reduce((s, r) => ({ inc: s.inc + r.inc, exp: s.exp + r.exp }), { inc: 0, exp: 0 }), t = S.F.t, lines = t === 'in' ? ['inc'] : t === 'out' ? ['exp'] : ['inc', 'exp'];
  if (S.z.rows && S.z.rows.length !== S.z.months.length) { const r = new Map(S.z.rows.map(x => [x.m, x])); let was = S.z.rows[0].was; S.z.rows = S.z.months.map(m => { const x = r.get(m) || { m, was, now: was }; was = x.now; return x; }); }
  box.innerHTML = `${crossBar(A, S.F)}${rows.length ? `<section class="card">${dashKpi(S, year)}${chartBox}</section>
    <section class="card"><div class="scroll"><table><thead><tr><th scope="col">Месяц</th><th scope="col">Доходы</th><th scope="col">Расходы</th><th scope="col">Итог</th></tr></thead><tbody>${rows.map(r => `<tr><th scope="row"><button type="button" class="link" data-act="repMonth" data-m="${r.m}">${r.n}</button></th><td>${fmtShort(r.inc)}</td><td>${fmtShort(r.exp)}</td><td>${signed(r.inc - r.exp)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">Всего</th><td>${fmtShort(round(sum.inc))}</td><td>${fmtShort(round(sum.exp))}</td><td>${fmtShort(round(sum.inc - sum.exp))}</td></tr><tr><th scope="row">В среднем</th><td>${fmtShort(round(sum.inc / n))}</td><td>${fmtShort(round(sum.exp / n))}</td><td>${fmtShort(round((sum.inc - sum.exp) / n))}</td></tr></tfoot></table></div></section>` : ''}`;
  if (rows.length) Chart.trend(box.querySelector('.chart'), list.map(r => ({ key: r.m, name: r.n, tick: FinCore.monthShort(r.m), v: lines.map(k => r[k]) })), { cls: lines, label: `Доходы и расходы по месяцам ${p} года, ${cur()}`, on: cm.startsWith(p) ? cm : rows.at(-1).m,
    read: r => t ? `<b>${r.name}:</b> ${fmtShort(at.get(r.key)[lines[0]])}` : pairRead(monthName(r.key), at.get(r.key)), open: m => Acts.repMonth({ m }) });
  dashDraw(box, S, { own: 1, per: year });
}
function repYears(box) {
  const by = new Map(), cy = thisMonth().slice(0, 4);
  for (const [m, r] of FinCore.months(Store.data.tx)) { const y = m.slice(0, 4), o = by.get(y) || { y, inc: 0, exp: 0, n: 0 }; o.inc += r.inc; o.exp += r.exp; o.n++; by.set(y, o); }
  const list = [...by.values()].sort((a, b) => a.y < b.y ? -1 : 1), sum = list.reduce((s, r) => ({ inc: s.inc + r.inc, exp: s.exp + r.exp }), { inc: 0, exp: 0 });
  box.innerHTML = `<section class="card">${trio(sum)}${chartBox}</section>
    <section class="card"><div class="scroll"><table><thead><tr><th scope="col">Год</th><th scope="col">Доходы</th><th scope="col">Расходы</th><th scope="col">Итог</th></tr></thead><tbody>${[...list].reverse().map(r => `<tr><th scope="row"><button type="button" class="link" data-act="repYear" data-y="${r.y}">${r.y}</button></th><td>${fmtShort(round(r.inc))}</td><td>${fmtShort(round(r.exp))}<small>${fmtShort(round(r.exp / r.n))} в месяц</small></td><td>${signed(round(r.inc - r.exp))}</td></tr>`).join('')}</tbody></table></div></section>`;
  Chart.trend(box.querySelector('.chart'), list.map(r => ({ key: r.y, name: r.y, tick: r.y, v: [r.inc, r.exp] })), { cls: ['inc', 'exp'], label: `Доходы и расходы по годам, ${cur()}`, on: by.has(cy) ? cy : list.at(-1).y, read: r => pairRead(r.key, by.get(r.key)), open: y => Acts.repYear({ y }) });
}

/* ── По видам и статьям ── */
Acts.repOpen = (d, el) => { const on = !Rep.open.delete(d.k); if (on) Rep.open.add(d.k); el.setAttribute('aria-expanded', on); el.nextElementSibling.hidden = !on; };
const incKind = t => seg('repKind', [['i', 'Выплаты'], ['a', 'Начисления'], ['h', 'Удержания']], t, 'Вид дохода'), payOf = r => `<dl class="quad"><div><dt>Начислено</dt><dd>${fmtShort(r.acc)}</dd></div><div><dt>Удержано</dt><dd>${fmtShort(r.hold)}</dd></div><div><dt>Выплачено</dt><dd>${fmtShort(r.paid)}</dd></div><div><dt>${r.debt < 0 ? 'Выплачено вперёд' : 'Осталось выплатить'}</dt><dd class="${r.debt > 0 ? 'bad' : ''}">${fmtShort(Math.abs(r.debt))}</dd></div></dl>`, expInc = sub => seg('repKind', [['e', 'Расходы'], ['i', 'Доходы']], Rep.kind === 'e' ? 'e' : 'i', 'Что считать') + (Rep.kind === 'e' || sub === false ? '' : incKind(Rep.kind));
/** Расчёты по контрагентам и общий итог. Долг считаем только там, где были начисления или удержания. */
const payList = p => { const list = FinCore.settle(Store.data.tx, p), sum = { acc: 0, hold: 0, paid: 0, debt: 0 }; for (const r of list) { sum.acc += r.acc; sum.hold += r.hold; sum.paid += r.paid; if (r.acc || r.hold) sum.debt += r.debt; } return { list, sum }; };
function repKinds(box, p) {
  const t = Rep.kind, tx = Store.data.tx, prev = p.length === 7 ? FinCore.addMonths(p, -1) : p ? String(+p - 1) : null, now = FinCore.byKind(tx, p, t), was = prev ? FinCore.byKind(tx, prev, t) : [], sum = l => l.reduce((s, k) => s + k.a, 0), all = sum(now), old = sum(was), wasK = new Map(was.map(k => [k.id, k]));
  const d = (a, b) => prev ? delta(a, b) : '', join = l => l.filter(Boolean).join(' · ');
  const item = (it, k, max, before) => `<button type="button" class="meter" data-act="openOps" data-t="${TYPE_TAB[t]}" data-k="${esc(k)}" data-i="${esc(it.id)}" data-m="${p}"><span class="line"><span>${esc((t === 'e' ? nameOf('items', it.id) : nameOf('srcs', it.id)) || 'Без статьи')}</span><span class="sum">${fmtShort(it.a)}</span></span>${bar(it.a / max, t === 'e' ? '' : 'inc')}<small>${join([t !== 'e' && share(it.a, all), opsWord(it.c), d(it.a, before)])}</small></button>`;
  let rows;
  if (t !== 'e') { const m = new Map(), b = new Map(); for (const [l, o] of [[now, m], [was, b]]) for (const k of l) for (const i of k.items) { const r = o.get(i.id) || { id: i.id, a: 0, c: 0 }; r.a += i.a; r.c += i.c; o.set(i.id, r); }
    const its = [...m.values()].sort((x, y) => y.a - x.a); rows = its.map(i => item(i, '', its[0].a, b.get(i.id)?.a || 0)).join(''); }
  else rows = now.map(k => { const b = wasK.get(k.id), its = new Map((b?.items || []).map(i => [i.id, i.a])), on = Rep.open.has(k.id);
    return `<div class="kind"><button type="button" class="meter" data-act="repOpen" data-k="${esc(k.id)}" aria-expanded="${on}"><span class="line"><span>${ic('down')}<b>${esc(nameOf('kinds', k.id) || 'Без вида')}</b></span><span class="sum">${fmtShort(k.a)}</span></span>${bar(k.a / now[0].a)}<small>${join([share(k.a, all), d(k.a, b?.a || 0)])}</small></button><div class="sub" ${on ? '' : 'hidden'}>${k.items.map(i => item(i, k.id, k.items[0].a, its.get(i.id) || 0)).join('')}</div></div>`; }).join('');
  const gone = was.filter(k => !now.some(n => n.id === k.id));
  box.innerHTML = `${expInc()}<section class="card"><p class="big">${fmtShort(all)} <small>${curShort()}</small></p>${prev ? `<p class="hint">${old ? `${p.length === 4 ? 'Годом' : 'Месяцем'} раньше — ${fmtShort(old)}${all !== old ? `, ${all > old ? 'больше' : 'меньше'} на ${fmtShort(Math.abs(all - old))} (${Math.round(Math.abs(all - old) / Math.abs(old) * 100)}%)` : ''}` : `За ${p.length === 4 ? 'прошлый год' : 'прошлый месяц'} записей нет`}</p>` : ''}
    <div class="list">${rows || '<p class="empty">За этот период записей нет</p>'}</div>${t === 'e' && gone.length ? `<p class="hint">Были раньше, теперь нет: ${gone.map(k => esc(nameOf('kinds', k.id) || 'Без вида') + ' ' + fmtShort(k.a)).join(', ')}</p>` : ''}</section>`;
}

/* ── По дням: календарь трат ── */
const tiny = a => { const x = a / 100, c = v => String(v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).replace('.', ','); return x >= 1e6 ? c(x / 1e6) + 'м' : x >= 1e3 ? c(x / 1e3) + 'к' : String(Math.round(x)); };
Acts.repDay = d => { Rep.day = Rep.day === d.d ? '' : d.d; refresh(); $('rep').querySelector(`[data-d="${d.d}"]`)?.focus({ preventScroll: true }); };
function repDays(box, p) {
  const tx = Store.data.tx, now = FinCore.today(), days = FinCore.days(tx, p), max = Math.max(1, ...days.map(r => r.exp)), W = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
  if (Rep.day && !Rep.day.startsWith(p)) Rep.day = '';
  const day = Rep.day || (now.startsWith(p) ? now : [...days].reverse().find(r => r.c)?.d || days[0].d), list = tx.filter(x => x.d === day).reverse(), r = days[+day.slice(8) - 1];
  // средний день недели — за 12 месяцев: внутри одного месяца это всего четыре дня
  const avg = W.map(() => ({ a: 0, n: 0 })), first = tx[0]?.d || now; for (let i = 0; i < 12; i++) for (const x of FinCore.days(tx, FinCore.addMonths(p, -i))) if (x.d <= now && x.d >= first) { const o = avg[wd(x.d)]; o.a += x.exp; o.n++; }
  const mean = avg.map(o => o.n ? Math.round(o.a / o.n) : 0), top = Math.max(1, ...mean);
  box.innerHTML = `<section class="card"><div class="cal" role="group" aria-label="Расходы по дням, ${monthName(p)}">${W.map(n => `<small aria-hidden="true">${n}</small>`).join('')}${days.map((x, i) => `<button type="button" class="cell" data-act="repDay" data-d="${x.d}" ${i ? '' : `style="grid-column:${wd(x.d) + 1}"`} aria-pressed="${x.d === day}" ${x.d > now ? 'disabled' : ''} aria-label="${i + 1} число, расходы ${fmtShort(x.exp)}">${x.exp > 0 ? `<i style="opacity:${(.12 + .44 * Math.sqrt(x.exp / max)).toFixed(2)}"></i>` : ''}<b>${i + 1}</b><span>${x.exp > 0 ? tiny(x.exp) : x.inc > 0 ? '+' : ''}</span></button>`).join('')}</div>
      <p class="legend scale" aria-hidden="true"><span>меньше</span>${[.15, .28, .42, .56].map(o => `<i style="opacity:${o}"></i>`).join('')}<span>больше</span></p></section>
    <section class="card"><div class="card-head"><h3>${FinCore.dayName(day, now)}</h3><span class="sum">${r.exp ? fmtShort(r.exp) : ''}</span></div>${list.length ? `<div class="rows">${list.map(x => txRow(x)).join('')}</div>` : '<p class="empty">В этот день записей нет</p>'}</section>
    <section class="card"><h3>В какой день недели тратится больше</h3><p class="hint">В среднем за день, последние 12 месяцев</p>${mean.map((a, i) => `<div class="meter"><span class="line"><span>${['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'][i]}</span><span class="sum">${fmtShort(round(a))}</span></span>${bar(a / top)}</div>`).join('')}</section>`;
}

/* ── Остатки: линия по месяцам ── */
Acts.repWallet = d => { Rep.wallet = d.v; refresh(); };
Acts.repAll = d => { Rep.all = d.v === 'all'; refresh(); };
function repLine(box) {
  const D = Store.data, w = refs().wallets.has(Rep.wallet) && !refs().wallets.get(Rep.wallet).off ? Rep.wallet : undefined, full = FinCore.balanceLine(D, thisMonth(), w), list = Rep.all ? full : full.slice(-13), a = list.at(-1)?.a || 0, was = list[0]?.a || 0, best = list.reduce((b, r) => r.a > b.a ? r : b, list[0]);
  box.innerHTML = `<div class="chips slide"><button type="button" class="chip" data-act="repWallet" data-v="" aria-pressed="${!w}">Все кошельки</button>${visible('wallets', w).map(x => `<button type="button" class="chip" data-act="repWallet" data-v="${esc(x.id)}" aria-pressed="${x.id === w}">${esc(x.n)}</button>`).join('')}</div>
    <section class="card"><div class="card-head"><p class="lbl">Сейчас</p>${full.length > 13 ? seg('repAll', [['12', 'Год'], ['all', 'Всё время']], Rep.all ? 'all' : '12', 'За сколько показать') : ''}</div><p class="big">${fmtShort(a)} <small>${curShort()}</small></p>
      <p class="hint">${list.length > 1 ? `${a >= was ? 'Больше' : 'Меньше'} на ${fmtShort(Math.abs(a - was))}, чем в конце месяца «${monthName(list[0].m)}»` : ''}</p>${chartBox}</section>
    <section class="card"><h3>На конец месяца</h3>${best ? `<p class="hint">Больше всего было: ${fmtShort(best.a)}, ${monthName(best.m).toLowerCase()}</p>` : ''}<table><thead><tr><th scope="col">Месяц</th><th scope="col">Остаток</th><th scope="col">Изменение</th></tr></thead><tbody>${list.slice(Rep.all || list.length < 2 ? 0 : 1).map(r => { const i = full.indexOf(r); return `<tr><th scope="row">${monthName(r.m)}</th><td>${fmtShort(r.a)}</td><td>${i ? signed(r.a - full[i - 1].a) : ''}</td></tr>`; }).reverse().join('')}</tbody></table></section>`;
  const step = Math.max(1, Math.ceil(list.length / 6)), years = list.length > 24;
  if (list.length) Chart.line(box.querySelector('.chart'), { lines: [{ cls: 'net', v: list.map(r => r.a) }], area: true, label: 'Остаток на конец месяца', tick: i => years ? (list[i].m.endsWith('-01') ? list[i].m.slice(0, 4) : '') : i % step === 0 ? FinCore.monthShort(list[i].m) : '',
    read: i => `<b>${monthName(list[i].m)}:</b> ${fmtShort(list[i].a)}${i ? `, за месяц ${list[i].a >= list[i - 1].a ? '+' : ''}${fmtShort(list[i].a - list[i - 1].a)}` : ''}` });
}

/* ── Кошельки: оборот за период ── */
function repFlow(box, p) {
  const list = FinCore.tuck(Store.data, FinCore.turnover(Store.data, p)), sum = f => list.reduce((s, r) => s + r[f], 0), row = (n, v, c = '') => `<div><dt>${n}</dt><dd class="${c}">${v}</dd></div>`;
  const one = (r, name, id) => `<section class="card"><div class="card-head"><h3>${esc(name)}</h3>${id === undefined ? '' : `<button type="button" class="link" ${id === FinCore.OFF ? walletAct(id) + '>Какие' : `data-act="openOps" data-w="${esc(id || '-')}" data-m="${p}">Операции`}</button>`}</div><p class="big mid ${r.close < 0 ? 'bad' : ''}">${fmt(r.close)}</p><dl class="quad">${row('Было', fmtShort(r.open))}${row('Пришло', r.inc ? '+' + fmtShort(r.inc) : '0', r.inc ? 'good' : '')}${row('Ушло', r.exp ? '−' + fmtShort(r.exp) : '0')}${row('Переводы', signed(r.into - r.out))}</dl></section>`;
  box.innerHTML = list.length ? (list.length > 1 ? one({ open: sum('open'), inc: sum('inc'), exp: sum('exp'), into: 0, out: 0, close: sum('close') }, 'Все вместе') : '') + `<div class="pairs">${list.map(r => one(r, walletName(r.id), r.id)).join('')}</div>` : '<section class="card"><p class="empty">Кошельков с деньгами нет</p></section>';
}

/* ── Контрагенты и крупные суммы ── */
function repWho(box, p) {
  if (Rep.kind !== 'e') { const { list, sum } = payList(p), ever = p ? new Map(payList('').list.map(r => [r.p, r])) : null;
    box.innerHTML = `${expInc(false)}${list.length > 1 ? `<section class="card"><h3>Все вместе</h3>${payOf(sum)}</section>` : ''}<div class="pairs pays">${list.map(r => { const all = ever?.get(r.p), due = all && (all.acc || all.hold) && all.debt !== r.debt ? all.debt : 0; return `<section class="card"><div class="card-head"><h3>${esc(nameOf('parties', r.p) || 'Контрагент не указан')}</h3>${r.p ? `<button type="button" class="link" data-act="openRef" data-l="parties" data-id="${esc(r.p)}">Подробно</button>` : ''}</div>
      ${r.acc || r.hold ? payOf(r) : `<p class="big mid">${fmtShort(r.paid)}</p><p class="hint">Выплачено, начислений нет</p>`}${due ? `<p class="hint">За всё время ${due > 0 ? 'осталось выплатить' : 'выплачено вперёд'}: ${fmtShort(Math.abs(due))}</p>` : ''}</section>`; }).join('')}</div>${list.length ? `<p class="hint">Считаем по месяцу начисления, а не по дню выплаты</p>` : '<section class="card"><p class="empty">За этот период доходов нет</p></section>'}`; return; }
  const t = 'e', list = FinCore.byParty(Store.data.tx, p, t), all = list.reduce((s, r) => s + r.a, 0), known = list.filter(r => r.id), none = list.find(r => !r.id), max = known[0]?.a || 1;
  box.innerHTML = `${expInc()}<section class="card"><p class="lbl">Кому заплатили</p><div class="list">${known.map(r => `<button type="button" class="meter" data-act="openOps" data-t="${TYPE_TAB[t]}" data-p="${esc(r.id)}" data-m="${p}"><span class="line"><span>${esc(nameOf('parties', r.id))}</span><span class="sum">${fmtShort(r.a)}</span></span>${bar(r.a / max, t === 'e' ? '' : 'inc')}<small>${[share(r.a, all), opsWord(r.c)].filter(Boolean).join(' · ')}</small></button>`).join('') || '<p class="empty">За этот период контрагенты не указаны</p>'}</div>
    ${none ? `<p class="hint">Без контрагента: ${fmtShort(none.a)}, ${opsWord(none.c)}</p>` : ''}</section>`;
}
function repTop(box, p) {
  const t = Rep.kind, tx = Store.data.tx, list = FinCore.largest(tx, p, t, 30), all = tx.reduce((s, x) => x.t === t && x.d.startsWith(p) ? s + x.a : s, 0), sum = list.reduce((s, x) => s + x.a, 0);
  box.innerHTML = `${expInc()}<section class="card">${list.length ? `<p class="hint">${list.length < 30 ? `Операций: ${list.length}` : `30 самых больших — это ${share(sum, all)} всех ${{ e: 'расходов', i: 'выплат', a: 'начислений', h: 'удержаний' }[t]}`}</p><div class="rows">${list.map(x => txRow(x, true)).join('')}</div>` : '<p class="empty">За этот период записей нет</p>'}</section>`;
}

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
Acts.repFuel = d => { if (d.p) { Rep.scope = d.p.length === 7 ? 'month' : 'year'; Rep.m = d.p.length === 7 ? d.p : d.p === thisMonth().slice(0, 4) ? thisMonth() : d.p + '-12'; } go('rep', 'fuel'); };
const fuelNum = (n, d) => n.toLocaleString('ru-RU', { maximumFractionDigits: d }), dashFuel = [['all', 'Потрачено', 'exp', 1, r => fmtShort(round(r.all))], ['l', 'Залито, л', 'net', 100, r => litres(r.l)], ['price', 'Цена литра', 'exp', 1, r => `${fmtShort(r.price)} за литр`], ['rate', 'Литров на 100 км', 'net', 100, r => `${litres(r.rate)} на 100 км`], ['cost', 'Цена 1 км', 'exp', 1, r => `${fuelNum(r.cost / 100, 2)} ${curShort()} за 1 км`], ['km', 'Пробег, км', 'net', 100, r => kmText(r.km)]];
/** Сколько что стоит: 100 км, 1 км, 1 литр, 1 и 100 сом — в деньгах, литрах и километрах. Всё из одних и тех же заправок, поэтому числа сходятся между собой. */
function fuelTable(f) {
  const R = f.run, l = R ? R.l : f.l, a = R ? R.a : f.a, c = curShort(); if (!(l > 0 && a > 0)) return '';
  const som = a / 100, rows = [...(R ? [['100 км', som / R.km * 100, l / R.km * 100, 100], ['1 км', som / R.km, l / R.km, 1]] : []), ['1 литр', som / l, 1, R && R.km / l], ['1 ' + c, 1, l / som, R && R.km / som], ['100 ' + c, 100, l / som * 100, R && R.km / som * 100]], dig = v => v >= 100 ? 0 : v >= 10 ? 1 : v >= 1 ? 2 : v >= .1 ? 3 : 4;
  return `<section class="card fuel-t"><h3>Сколько что стоит</h3><div class="scroll"><table><thead><tr><th scope="col">На</th><th scope="col">Денег, ${c}</th><th scope="col">Литров</th>${R ? '<th scope="col">Километров</th>' : ''}</tr></thead><tbody>${rows.map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1, R ? 4 : 3).map(v => `<td>${fuelNum(v, dig(v))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${!R ? '<p class="hint">Чтобы увидеть километры, записывайте пробег в разделе «Авто»</p>' : `<dl class="quad"><div><dt>1 км, только топливо</dt><dd>${fuelNum(R.all / R.km / 100, 2)}</dd></div><div><dt>1 км со всеми расходами</dt><dd>${fuelNum((R.all + R.car) / R.km / 100, 2)}</dd></div></dl><p class="hint">По ${kmText(R.km)} пробега${f.est ? ' — примерно: показаний на начало и конец периода нет, километры между соседними записями разделены поровну по дням' : ''}. ${R.items.length ? `Кроме топлива на машину ушло ${fmtShort(round(R.car))}: ${esc(R.items.map(i => nameOf('items', i)).join(', '))}.` : 'Других расходов на машину за это время нет.'}</p>`}</section>`;
}
function repFuel(box, p) {
  const D = Store.data, ids = FinCore.fuelIds(D), raw = FinCore.fuel(D, p, ids), step = p.length === 4 ? 7 : p ? 0 : 4, full = r => { const q = r.run || r.est; return { ...r, run: q, est: !r.run && !!r.est, rate: q ? Math.round(q.l / q.km * 1000) / 10 : 0, km: q ? q.km : 0, cost: q ? q.all / q.km : 0 }; }, prev = p.length === 7 ? FinCore.addMonths(p, -1) : p ? String(+p - 1) : '', old = prev ? full(FinCore.fuel(D, prev, ids)) : null, f = full(raw), F = f, parts = step ? [...new Set(f.list.map(q => q.x.d.slice(0, step)))].sort().map(m => ({ m, ...full(FinCore.fuel(D, m, ids)) })) : [];
  if (!f.list.length) { box.innerHTML = `<section class="card"><p class="empty">${ids.size ? 'За этот период заправок нет' : 'Заведите статью расхода «Топливо» — литры можно будет вписывать прямо в запись'}</p></section>`; return; }
  const was = old ? [F.price && old.price && `литр ${fmtShort(old.price)} (${dashPct(F.price, old.price)})`, F.rate && old.rate && `на 100 км ${litres(old.rate)} (${dashPct(F.rate, old.rate)})`, F.cost && old.cost && `1 км ${fuelNum(old.cost / 100, 2)} (${dashPct(F.cost, old.cost)})`].filter(Boolean) : [];
  const name = m => m.length === 7 ? FinCore.MONTHS[+m.slice(5) - 1] : m, title = { Бензин: 'Бензин', Газ: 'Газ', Дизель: 'Дизель' }, rates = parts.some(r => r.rate);
  box.innerHTML = `<section class="card">${f.l ? fuelStat(f) : `<p class="big">${fmtShort(f.all)} <small>${curShort()}</small></p>`}${f.kinds.length > 1 ? `<div class="scroll"><table><thead><tr><th scope="col">Чем</th><th scope="col">Литры</th><th scope="col">Сумма</th><th scope="col">Цена</th></tr></thead><tbody>${f.kinds.map(k => `<tr><th scope="row">${title[k.n] || 'Не указано'}</th><td>${litres(k.l)}</td><td>${fmtShort(k.a)}</td><td>${k.l > 0 ? fmtShort(Math.round(k.a / k.l)) : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${was.length ? `<p class="hint">${p.length === 7 ? 'Месяцем' : 'Годом'} раньше: ${was.join(', ')}</p>` : ''}
      <p class="hint">${f.rate ? `Расход посчитан по пробегу: ${f.est ? '≈ ' : ''}${kmText(f.km)}${f.kinds.length > 1 ? ', всё топливо вместе' : ''}` : 'Чтобы увидеть расход на 100 км, записывайте пробег в разделе «Авто»'}</p></section>
    ${fuelTable(f)}
    ${parts.length ? `<section class="card"><div class="scroll"><table><thead><tr><th scope="col">${step === 7 ? 'Месяц' : 'Год'}</th><th scope="col">Литры</th><th scope="col">Сумма</th><th scope="col">Цена</th>${rates ? '<th scope="col">На 100 км</th><th scope="col">1 км</th>' : ''}</tr></thead><tbody>${[...parts].reverse().map(r => `<tr><th scope="row"><button type="button" class="link" data-act="repFuel" data-p="${r.m}">${name(r.m)}</button></th><td>${r.l ? litres(r.l) : ''}</td><td>${fmtShort(round(r.all))}</td><td>${r.price ? fmtShort(r.price) : ''}</td>${rates ? `<td>${r.rate ? (r.est ? '≈ ' : '') + litres(r.rate) : ''}</td><td>${r.run ? fuelNum(r.run.all / r.run.km / 100, 2) : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div></section>` : `<section class="card"><h3>Заправки</h3><div class="rows">${[...f.list].reverse().map(q => txRow(q.x, true)).join('')}</div></section>`}
    ${f.miss.length ? `<section class="card"><h3>Без литров: ${f.miss.length}</h3><p class="hint">В средней цене эти записи не участвуют. Откройте и впишите литры</p><div class="rows">${f.miss.slice(-8).reverse().map(x => txRow(x, true)).join('')}</div></section>` : ''}`;
  // динамика: у года — его месяцы, у месяца — двенадцать месяцев до него, у всего времени — годы
  const keys = step === 7 ? FinCore.MONTHS.map((_, i) => p + '-' + String(i + 1).padStart(2, '0')) : step ? parts.map(r => r.m) : PlanCore.span(FinCore.addMonths(p, -11), p), now = thisMonth(), line = keys.filter(m => m <= now.slice(0, m.length)).map(m => ({ m, ...full(FinCore.fuel(D, m, ids)) })).filter((r, i, l) => l.slice(0, i + 1).some(x => x.list.length));
  const shown = line.length > 1 ? dashFuel.filter(([k]) => line.filter(r => r[k] > 0).length > 1) : []; if (!shown.length) return;
  box.insertAdjacentHTML('beforeend', `<div class="dash">${shown.map(([k, n, , , text]) => `<section class="card fuel-c" data-f="${k}"><div class="card-head"><h3>${n}</h3></div><div class="chart" data-h="170"></div><p class="hint read" aria-live="polite"></p></section>`).join('')}</div>`);
  for (const [k, n, cls, mul, text] of shown) { const free = k === 'price' || k === 'rate' || k === 'cost', on = p.length === 7 ? p : [...line].reverse().find(r => r[k] > 0).m;
    Chart.trend(box.querySelector(`[data-f=${k}] .chart`), line.map(r => ({ key: r.m, name: step === 4 ? r.m + ' год' : monthName(r.m), tick: step === 4 ? r.m : FinCore.monthShort(r.m), v: [r[k] > 0 ? r[k] * mul : free || k === 'km' ? null : 0], r })), { cls: [cls], label: n, on, free, axis: k === 'all' ? undefined : a => fuelNum(a / 100, 2), pick: 1, open: m => Acts.repFuel({ p: m }), more: m => m === p ? '' : ` <button type="button" class="link" data-act="repFuel" data-p="${m}">Открыть</button>`,
      read: r => `<b>${r.name}:</b> ${r.r[k] > 0 ? (r.r.est && ['rate', 'cost', 'km'].includes(k) ? '≈ ' : '') + text(r.r) : k === 'all' || k === 'l' ? 'заправок нет' : 'не посчитать: нет пробега или литров'}` }); }
}
