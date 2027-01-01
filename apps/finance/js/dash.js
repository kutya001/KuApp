'use strict';
/* «Мой учёт»: графики под сводной таблицей и отчётом «По месяцам». Считают только то, что отобрано над отчётом; нажатие на месяц или строку меняет тот же отбор.
 * S — состояние таблицы (CrossT): z — отобранное { items, months, rows }, R.items — всё до отбора, F — сам отбор. Расчёты — PlanCore.board, groups, before. */
const DASH = [['out', 'k', 'Расходы по видам'], ['out', 'i', 'Расходы по статьям'], ['out', 'p', 'Кому заплатили'], ['out', 'w', 'Из каких кошельков'], ['in', 'k', 'От кого доходы'], ['in', 'i', 'Доходы по статьям']];
const dashPct = (a, b) => { if (!b) return ''; const p = Math.round((a - b) / Math.abs(b) * 100); return !p ? 'как раньше' : `${p > 0 ? '+' : '−'}${Math.abs(p).toLocaleString('ru-RU')}%`; };
/** Прежний период с тем же отбором: { items, text } или null. */
function dashWas(S, per) {
  const now = FinCore.today(), all = S.R.items, first = all.reduce((m, x) => !m || x.m < m ? x.m : m, ''), b = PlanCore.before(per, now, first); if (!b) return null;
  const q = PlanCore.sift({ items: all, months: [b.from], rows: null }, { t: S.F.t, f: S.F.f }, S.A.sided).items.filter(x => PlanCore.inBefore(x, b));
  return { items: q, sum: PlanCore.board(q, [b.from], now), text: `${perText(b.from + ':' + b.to)}${b.day ? `, до ${+b.day} числа` : ''}` };
}
/** Числа сверху. */
function dashKpi(S, per) {
  const now = FinCore.today(), { items, months } = S.z, B = PlanCore.board(items, months, now), W = dashWas(S, per), t = S.F.t, net = B.inc - B.exp, cell = (n, v, sub = '') => `<div><dt>${n}</dt><dd>${v}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`, d = k => W ? dashPct(B[k], W.sum[k]) : '';
  return `<dl class="kpi dash-k">${t === 'out' ? '' : cell('<i class="key inc"></i>Доходы', planRound(B.inc), d('inc'))}${t === 'in' ? '' : cell('<i class="key exp"></i>Расходы', planRound(B.exp), d('exp'))}${t ? '' : cell('Разница', signed(round(net)), W ? `было ${planRound(W.sum.inc - W.sum.exp)}` : '')}${crossPart(S.F) || B.inc <= 0 ? '' : cell('Отложено', Math.round(net / B.inc * 100) + '%', 'от доходов')}${t === 'in' ? '' : cell('Расход в месяц', planRound(B.avg), 'в среднем')}${cell('Операций', B.n.toLocaleString('ru-RU'))}</dl>${W ? `<p class="hint">Сравнение: ${esc(W.text)}</p>` : ''}`;
}
const dashUnit = months => months.length > (Desk.on ? 60 : 24) ? 'y' : 'm';
/** Строки графика: месяцы, а если их слишком много — годы. */
const dashRows = (months, sum) => { if (dashUnit(months) === 'm') return months.map(m => ({ key: m, name: monthName(m), tick: FinCore.monthShort(m), ...sum([m]) })); return PlanCore.yearsOf(months).map(y => ({ key: y, name: y + ' год', tick: y, ...sum(months.filter(m => m.startsWith(y))) })); };
/** Всё под таблицей. o.own — сверху уже есть свои числа и график по месяцам. */
function dashDraw(box, S, o = {}) {
  const { A, F } = S, { items, months: all, rows } = S.z, now = FinCore.today(), cm = now.slice(0, 7), months = all.filter(m => m <= cm || items.some(x => x.m >= m)), per = o.per || PlanCore.range(F.per, now), W = dashWas(S, per), t = F.t;
  if (!items.length) { box.insertAdjacentHTML('beforeend', '<div class="dash"><section class="card"><p class="empty">Под такой отбор ничего не подходит</p></section></div>'); return; }
  const list = ([side, k, title]) => {
    const l = PlanCore.groups(items.filter(x => x.t === side), W ? W.items.filter(x => x.t === side) : [], k, months, A.sided); if (!l.length || l.length === 1 && !F.f?.[k]?.length) return ''; const sum = l.reduce((s, g) => s + g.a, 0), key = side + k, open = S.more?.has(key), n = 6, show = open || l.length <= n + 1 ? l : l.slice(0, n), rest = l.slice(show.length), on = new Set(F.f?.[k] || []), cls = side === 'in' ? 'inc' : 'exp';
    return `<section class="card dash-l" data-dash="${key}"><h3>${title}</h3><div class="list">${show.map(g => `<button type="button" class="meter" data-act="dashPick" data-id="${A.id}" data-k="${k}" data-v="${esc(g.k)}" aria-pressed="${on.has(g.k)}"><span class="line"><span>${esc(A.name(k, side, g.id))}</span><span class="sum">${planRound(g.a)}</span></span><span class="dash-b">${bar(g.a / l[0].a, side === 'in' ? 'inc' : '')}${months.length > 2 ? Chart.spark(g.v, cls) : ''}</span><small>${[share(g.a, sum), W && (g.was ? dashPct(g.a, g.was) : 'раньше не было')].filter(Boolean).join(' · ')}</small></button>`).join('')}</div>
      ${rest.length ? `<button type="button" class="link" data-act="dashMore" data-id="${A.id}" data-k="${key}">Ещё ${rest.length}: ${planRound(rest.reduce((s, g) => s + g.a, 0))}</button>` : open && l.length > n + 1 ? `<button type="button" class="link" data-act="dashMore" data-id="${A.id}" data-k="${key}">Свернуть</button>` : ''}</section>`;
  };
  const end = rows ? 'Деньги на конец месяца' : t === 'out' ? 'Расходы нарастающим итогом' : t === 'in' ? 'Доходы нарастающим итогом' : 'Разница нарастающим итогом', yr = dashUnit(months) === 'y';
  box.insertAdjacentHTML('beforeend', `<div class="dash">${o.own ? '' : `<section class="card dash-t"><h3>${crossOn(F) ? 'По отобранному' : 'За всё время'}</h3>${dashKpi(S, per)}</section><section class="card dash-c"><h3>${t === 'in' ? 'Доходы' : t === 'out' ? 'Расходы' : 'Доходы и расходы'} по ${yr ? 'годам' : 'месяцам'}</h3>${t ? '' : legend([['inc', 'Доходы'], ['exp', 'Расходы']])}<div class="chart" data-h="230"></div><p class="hint read" aria-live="polite"></p></section>`}
    ${months.length > 1 ? `<section class="card dash-e"><h3>${yr ? end.replace('месяца', 'года') : end}</h3><div class="chart" data-h="230"></div><p class="hint read" aria-live="polite"></p></section>` : ''}${DASH.filter(d => A.dims[d[1]]).map(list).join('')}</div>`);
  const B = PlanCore.board(items, months, now), at = new Map(B.rows.map(r => [r.m, r])), c = box.querySelector('.dash-c .chart'), e = box.querySelector('.dash-e .chart'), on = months.includes(cm) ? yr ? cm.slice(0, 4) : cm : yr ? months.at(-1).slice(0, 4) : months.at(-1), pick = k => Acts.dashPer({ id: A.id, v: k }), more = k => dashRows(months, () => ({})).length > 1 ? ` <button type="button" class="link" data-act="dashPer" data-id="${A.id}" data-v="${k}">Только ${k.length === 4 ? 'этот год' : 'этот месяц'}</button>` : '';
  const two = l => l.reduce((s, m) => ({ inc: s.inc + at.get(m).inc, exp: s.exp + at.get(m).exp }), { inc: 0, exp: 0 }), D = dashRows(months, two), lines = t === 'in' ? ['inc'] : t === 'out' ? ['exp'] : ['inc', 'exp'];
  if (c) Chart.trend(c, D.map(r => ({ ...r, v: lines.map(k => r[k]) })), { cls: lines, label: 'Доходы и расходы', on, pick: 1, open: pick, more, read: r => t ? `<b>${r.name}:</b> ${planRound(r[lines[0]])}` : pairRead(r.name, r) });
  if (e) { let s = 0; const left = new Map((rows || []).map(r => [r.m, r.now])), v = months.map(m => rows ? left.get(m) ?? 0 : s += t === 'out' ? at.get(m).exp : at.get(m).inc - at.get(m).exp), E = dashRows(months, l => ({ v: [v[months.indexOf(l.at(-1))]] }));
    Chart.trend(e, E, { cls: [t === 'out' ? 'exp' : t === 'in' ? 'inc' : 'net'], label: end, on, read: r => `<b>${r.name}:</b> ${planRound(r.v[0])}` }); }
}
Acts.dashMore = d => { const S = CrossT[d.id]; S.more ||= new Set(); if (!S.more.delete(d.k)) S.more.add(d.k); crossAgain(`[data-dash=${d.k}] [data-act=dashMore]`); };
/** Строка под таблицей — тот же отбор, что кнопками сверху; второе нажатие его снимает. */
Acts.dashPick = d => { const S = CrossT[d.id], l = S.F.f?.[d.k] || [], y = $('main').scrollTop; crossSift(d.id, { f: { ...S.F.f, [d.k]: l.includes(d.v) ? l.filter(v => v !== d.v) : [...l, d.v] } }); crossAgain(`[data-act=dashPick][data-k=${d.k}][data-v="${CSS.escape(d.v)}"]`); $('main').scrollTop = y; };
/** Месяц или год с графика. В отчёте «По месяцам» год выбран наверху, поэтому месяц открывается своим отчётом. */
Acts.dashPer = d => { if (d.id === 'months') return Acts.repMonth({ m: d.v }); crossSift(d.id, { per: d.v.length === 4 ? `${d.v}-01:${d.v}-12` : `${d.v}:${d.v}` }); crossAgain(`[data-act=crossFilter][data-id=${d.id}][data-k=per]`); };
