'use strict';
/* Сводная таблица и платёжный календарь на экране. Общие для «Моего учёта» и «Учёта компаний»: данные и действия приходят от приложения (A). */
const planRound = a => fmtShort(Math.round(a / 100) * 100);

/* ── Сводная таблица: слева вид и статья, вправо — годы и месяцы ── */
const CrossT = { by: 'd', years: null, shut: new Set(), left: null, top: 0, A: null };
/** A: { get(by) → { items, months, rows }, name, item, heads, open(d), file, hint(by), can(строка, by) — есть ли что открыть, extra — предупреждение над таблицей } */
function crossTable(box, A) {
  const S = CrossT, q = A.get(S.by), R = PlanCore.cross(q.items, q.months, S.by === 'd' ? q.rows : null), all = PlanCore.lines(R, A.name, A.item), lastY = R.years.at(-1); S.A = A; S.R = R; S.all = all;
  S.years ||= new Set([lastY]);                                          // раскрыт последний год, прошлые — одним столбцом
  const cols = [...(R.years.length > 1 ? [''] : []), ...R.years.flatMap(y => [y, ...(S.years.has(y) ? R.months.filter(m => m.startsWith(y)) : [])])], groups = all.filter(l => l.many), closed = groups.length && groups.every(l => S.shut.has(l.t + l.g));
  const kind = k => !k ? 'k-all' : k.length === 4 ? 'k-y' : '', cell = (l, k) => { const a = Math.round((l.v[k] || 0) / 100) * 100, neg = a < 0 && !(l.t || l.c === 'm') ? ' bad' : ''; return `<td class="${kind(k)}${neg}">${!a ? '<span class="soft">—</span>' : l.t && (!A.can || A.can(l, S.by)) ? `<button type="button" data-act="crossOpen" data-t="${l.t}" ${l.g ? `data-g="${esc(l.g)}"` : ''} ${l.i ? `data-i="${esc(l.i)}"` : ''} data-m="${k}">${fmtShort(a)}</button>` : fmtShort(a)}</td>`; };
  const row = l => { const id = l.t + l.g, shut = S.shut.has(id); if (l.c === 'a' && shut) return '';
    const head = l.c === 's' || l.c === 'm' ? `<th scope="row" colspan="2" class="c1">${esc(l.a)}</th>` : `<th scope="row" class="c1">${l.many ? `<button type="button" data-act="crossFold" data-k="${esc(id)}" aria-expanded="${!shut}">${ic('down')}<span>${esc(l.a)}</span></button>` : l.c === 'a' ? `<span class="hid">${esc(l.a)}</span>` : esc(l.a)}</th><th scope="row" class="c2">${esc(l.b)}</th>`;
    return `<tr class="${l.c}">${head}${cols.map(k => cell(l, k)).join('')}</tr>`; };
  box.innerHTML = `<section class="card cross-c"><div class="cross-top">${seg('crossBy', [['d', 'По дате оплаты'], ['m', 'По начислению']], S.by, 'По какой дате')}<span class="cross-b">${groups.length ? `<button type="button" class="chip" data-act="crossAll">${closed ? 'Развернуть статьи' : 'Свернуть статьи'}</button>` : ''}<button type="button" class="icon-btn boxed" data-act="crossCsv" aria-label="Выгрузить в Excel" title="Выгрузить в Excel">${ic('save')}</button></span></div>${A.extra || ''}
    <div class="wide-t cross" tabindex="0" role="region" aria-label="Доходы и расходы по месяцам, ${esc(cur())}"><table><thead><tr><th class="c1" rowspan="2" scope="col">${esc(A.heads[0])}</th><th class="c2" rowspan="2" scope="col">${esc(A.heads[1])}</th>${R.years.length > 1 ? '<th rowspan="2" class="k-all" scope="col">Всего</th>' : ''}${R.years.map(y => { const on = S.years.has(y); return `<th class="yr" scope="colgroup" colspan="${on ? 1 + R.months.filter(m => m.startsWith(y)).length : 1}"><button type="button" data-act="crossYear" data-y="${y}" aria-expanded="${on}" aria-label="${y} год: ${on ? 'свернуть' : 'показать'} месяцы">${ic('next')}<span>${y}</span></button></th>`; }).join('')}</tr>
      <tr>${cols.filter(Boolean).map(k => `<th class="${kind(k)}" scope="col">${k.length === 4 ? 'Итог' : FinCore.monthShort(k)}</th>`).join('')}</tr></thead><tbody>${all.map(row).join('')}</tbody></table></div><p class="hint">${A.hint(S.by)}</p></section>`;
  const w = box.querySelector('.cross'); w.scrollLeft = S.left ?? w.scrollWidth; w.scrollTop = S.top; w.onscroll = () => { S.left = w.scrollLeft; S.top = w.scrollTop; };
}

const crossAgain = q => { refresh(); q && document.querySelector(q)?.focus({ preventScroll: true }); };
Acts.crossBy = d => { CrossT.by = d.v; crossAgain(`[data-act=crossBy][data-v=${d.v}]`); };
/** Раскрыли год — он встаёт сразу за названиями, свернули — видны последние месяцы. */
Acts.crossYear = d => {
  const S = CrossT, q = `[data-act=crossYear][data-y="${d.y}"]`; if (!S.years.delete(d.y)) S.years.add(d.y); S.left = null; crossAgain(q);
  const w = document.querySelector('.cross'), b = w?.querySelector(q); if (b && S.years.has(d.y)) w.scrollLeft += b.closest('th').getBoundingClientRect().left - w.querySelector('thead .c2').getBoundingClientRect().right;
};
Acts.crossFold = d => { if (!CrossT.shut.delete(d.k)) CrossT.shut.add(d.k); crossAgain(`[data-act=crossFold][data-k="${CSS.escape(d.k)}"]`); };
Acts.crossAll = () => { const l = CrossT.all.filter(l => l.many).map(l => l.t + l.g), on = l.every(k => CrossT.shut.has(k)); CrossT.shut = new Set(on ? [] : l); crossAgain('[data-act=crossAll]'); };
Acts.crossOpen = d => CrossT.A.open({ t: d.t, g: d.g || '', i: d.i || '', m: d.m, by: CrossT.by });
Acts.crossCsv = () => { const S = CrossT; download(`${S.A.file} по месяцам ${FinCore.today()}.csv`, PlanCore.csv(S.R, S.all, S.A.heads), 'text/csv;charset=utf-8'); toast('Таблица сохранена в загрузках'); };

/* ── Платёжный календарь ── */
const PayCal = { m: '', day: '' };
/** Сумма для клетки: 15 000 → 15к. */
const calSum = a => { const v = Math.round(Math.abs(a) / 100), s = n => String(Math.round(n * 10) / 10).replace('.', ','); return v >= 999500 ? s(v / 1e6) + 'м' : v >= 9950 ? Math.round(v / 1000) + 'к' : v >= 1000 ? s(v / 1000) + 'к' : String(v); };
/** A: { money — денег сейчас, list — платежи, paid(r, ym), sum(r) — в основной валюте, facts(ym) → Map день → { in, out }, ops(d) — операции дня, row(e) — строка платежа, edit, extra, foot } */
function payCalendar(box, A) {
  const now = FinCore.today(), cm = now.slice(0, 7), m = PayCal.m ||= cm, past = m < cm, end = PlanCore.lastDay(m), all = PlanCore.agenda(A.list, { now, to: end > now ? end : now, paid: A.paid, back: Math.max(6, PlanCore.span(m, cm).length) }), mine = all.filter(e => e.d.startsWith(m)), facts = A.facts(m), ahead = past ? [] : PlanCore.span(cm, m).flatMap(k => [...(k === m ? facts : A.facts(k))]).filter(([d]) => d > now).map(([d, x]) => ({ d, ...x })).sort((a, b) => a.d < b.d ? -1 : 1), F = PlanCore.forecast(past ? [] : all, A.money, now, A.sum, ahead);
  const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7, days = Array.from({ length: +end.slice(8) }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`), got = [...facts.values()].reduce((s, x) => ({ in: s.in + x.in, out: s.out + x.out }), { in: 0, out: 0 });
  if (PayCal.day && !PayCal.day.startsWith(m)) PayCal.day = '';
  const cell = (d, i) => {
    const ev = mine.filter(e => e.d === d && !e.paid), f = facts.get(d) || { in: 0, out: 0 }, of = (t, l) => ev.filter(e => PlanCore.side(e.r) === t && e.late === l).reduce((s, e) => s + A.sum(e.r), 0), late = of('out', true), pay = of('out', false), get = of('in', false) + of('in', true);
    const marks = [late && ['late', '', late, 'просрочено'], pay && ['pay', '', pay, 'заплатить'], get && ['get', '+', get, 'ждём'], f.out > 0 && ['', '−', f.out, 'ушло'], f.in > 0 && ['', '+', f.in, 'пришло']].filter(Boolean);
    return `<button type="button" class="cell${d === now ? ' now' : ''}" data-act="calDay" data-d="${d}" ${i ? '' : `style="grid-column:${wd(d) + 1}"`} aria-pressed="${d === PayCal.day}" aria-label="${esc([dayText(d), ...marks.map(k => `${k[3]} ${planRound(k[2])}`)].join(', '))}"><b>${i + 1}</b>${marks.slice(0, 2).map(k => `<span class="${k[0]}">${k[1]}${calSum(k[2])}</span>`).join('')}</button>`;
  };
  const kpi = (n, v, cls = '', sub = '') => `<div><dt>${n}</dt><dd class="${cls}">${v}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`, name = monthName(m).toLowerCase(), late = all.filter(e => e.late), lateOut = late.filter(e => PlanCore.side(e.r) === 'out').reduce((s, e) => s + A.sum(e.r), 0);
  const sum = past ? kpi('Пришло', planRound(got.in)) + kpi('Ушло', planRound(got.out)) : kpi('Денег сейчас', planRound(A.money)) + kpi('Заплатить', planRound(F.pay), '', lateOut ? `из них просрочено ${planRound(lateOut)}` : '') + kpi('Придёт', planRound(F.get)) + kpi('Останется', planRound(F.left), F.left < 0 ? 'bad' : '');
  const D = PayCal.day, part = (h, l) => l.length ? `<h3>${h}</h3>${l.map(A.row).join('')}` : '', wait = mine.filter(e => !e.late && !e.paid), done = mine.filter(e => e.paid);
  const list = D ? (l => { const e = mine.filter(e => e.d === D); return `<div class="card-head"><h3>${dayText(D)}</h3><button type="button" class="link" data-act="calDay" data-d="${D}">Весь месяц</button></div>${e.map(A.row).join('')}${l.length ? (e.length ? '<h3>Операции</h3>' : '') + l.map(x => txRow(x)).join('') : e.length ? '' : '<p class="empty">В этот день ничего нет</p>'}${A.edit && D >= now ? `<button type="button" class="btn" data-act="calAdd" data-d="${D}">Добавить платёж на этот день</button>` : ''}`; })(A.ops(D))
    : part('Просрочено', past ? late.filter(e => e.d.startsWith(m)) : late) + part(m === cm ? 'Дальше в этом месяце' : 'В этом месяце', wait) + part('Оплачено', done) || `<p class="empty">${A.list.length ? 'В этом месяце платежей нет' : 'Здесь появятся платежи и поступления, которые вы добавите'}</p>`;
  box.innerHTML = `<div class="paycal"><section class="card"><div class="stepper"><button type="button" class="icon-btn" data-act="calStep" data-v="-1" aria-label="Раньше">${ic('back')}</button><b aria-live="polite">${monthName(m)}</b><button type="button" class="icon-btn" data-act="calStep" data-v="1" aria-label="Позже" ${m >= FinCore.addMonths(cm, 24) ? 'disabled' : ''}>${ic('next')}</button></div>
      <div class="cal" role="group" aria-label="Платежи по дням, ${name}">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(n => `<small aria-hidden="true">${n}</small>`).join('')}${days.map(cell).join('')}</div>
      <p class="legend"><span><i class="key k-pay"></i>Заплатить</span><span><i class="key k-get"></i>Ждём</span><span><i class="key k-late"></i>Просрочено</span></p></section>
    <div>${D ? `<section class="card">${list}</section>` : ''}<section class="card"><p class="lbl">${past ? monthName(m) : m === cm ? 'До конца месяца' : `Сегодня – ${dateRu(end)}`}</p><dl class="kpi">${sum}</dl>${F.low ? `<p class="warn-t">${ic('bell')}<span>Не хватит ${planRound(F.low.a)} ${esc(cur())}: деньги закончатся ${dayText(F.low.d)}</span></p>` : ''}${F.wait && !past ? `<p class="hint">Не пришло вовремя ${planRound(F.wait)}. В «Останется» эти деньги не входят.</p>` : ''}${A.extra || ''}</section>
      ${D ? '' : `<section class="card">${list}</section>`}${A.foot || ''}</div></div>`;
}
const dayText = d => `${+d.slice(8)} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][+d.slice(5, 7) - 1]}`;
Acts.calStep = d => { PayCal.m = FinCore.addMonths(PayCal.m, +d.v); PayCal.day = ''; crossAgain(`[data-act=calStep][data-v="${d.v}"]`); };
Acts.calDay = d => { PayCal.day = PayCal.day === d.d ? '' : d.d; crossAgain(`.cal [data-d="${d.d}"]`); };
