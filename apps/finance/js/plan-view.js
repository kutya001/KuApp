'use strict';
/* Таблицы по месяцам и платёжный календарь на экране. Общие для «Моего учёта» и «Учёта компаний»: данные и действия приходят от приложения (A). */
const planRound = a => fmtShort(Math.round(a / 100) * 100);

/* ── Таблица по месяцам: сводная, ОПУ, ОДДС. Строки и столбцы сворачиваются, как в Excel ── */
const CrossT = {};                                    // по каждой таблице: { A, R, rows, cols — что развёрнуто не так, как задано уровнем, left, top }
const crossLook = A => { const l = Grid.look('cross-' + A.id), max = A.dims ? 3 : 4, dims = A.dims && Array.isArray(l.dims) ? [...new Set(l.dims)].filter(k => A.dims[k]).slice(0, 3) : []; return { by: A.by?.some(([k]) => k === l.by) ? l.by : A.by?.[0][0], dims: dims.length ? dims : A.def || [], lv: Number.isInteger(l.lv) && l.lv >= 0 && l.lv <= max ? l.lv : A.lv ?? max, cols: ['y', 'q', 'm'].includes(l.cols) ? l.cols : '' }; };
/** Название столбца словами. */
const crossPer = k => !k ? 'всё время' : k.length === 4 ? k + ' год' : k.includes('Q') ? `${PlanCore.quarterName(k)}. ${k.slice(0, 4)}` : monthName(k).toLowerCase();
/** A: { id, build({ by, dims }) → { months, lines, extra — предупреждение над таблицей }, title, by: [[ключ, название]], dims: { поле: название }, def — поля по умолчанию, lv — сколько уровней раскрыто сразу, heads(dims) — столбцы файла, open({ ids, idn, t }), file, hint(by) }.
 *  Уровень строки: 0 — разделы и итоги, 1–3 — внутри. В сводной таблице разделы раскрыты всегда, поэтому её кнопки начинаются с первого уровня. */
function crossTable(box, A) {
  const S = CrossT[A.id] ||= { rows: new Set(), cols: new Set(), left: null, top: 0 }, L = crossLook(A), R = A.build(L), { months, lines } = R, years = PlanCore.yearsOf(months), lastY = years.at(-1); S.A = A; S.R = R; S.L = L;
  const deep = Math.max(0, ...lines.map(l => l.lv)), from = A.dims ? 1 : 0, lv = Math.min(L.lv, deep), flip = (set, k, on) => set.has(k) ? !on : on;
  const rowOn = l => flip(S.rows, l.key, l.lv < Math.max(lv, from)), yearOn = y => flip(S.cols, y, L.cols ? L.cols !== 'y' : y === lastY), quarterOn = q => flip(S.cols, q, L.cols !== 'q'); S.rowOn = rowOn;
  const cols = [...(years.length > 1 ? [''] : []), ...years.flatMap(y => [y, ...(yearOn(y) ? PlanCore.quartersOf(months, y).flatMap(q => [q, ...(quarterOn(q) ? PlanCore.inQuarter(months, q) : [])]) : [])])], shut = new Set(lines.filter(l => l.many && !rowOn(l)).map(l => l.key));
  const kind = k => !k ? 'k-all' : k.length === 4 ? 'k-y' : k.includes('Q') ? 'k-q' : '', pair = L.dims.length > 1, sign = on => `<i class="pm">${ic(on ? 'minus' : 'plus')}</i>`;
  const cell = (l, i, k) => { if (l.c === 'p') return `<td class="${kind(k)}${l.v[k] < 0 ? ' bad' : ''}">${l.v[k] === undefined ? '<span class="soft">—</span>' : (Math.round(l.v[k] * 1000) / 10).toLocaleString('ru-RU') + '%'}</td>`;
    const a = Math.round((l.v[k] || 0) / 100) * 100, neg = a < 0 && !l.t && l.c !== 'm' ? ' bad' : ''; return `<td class="${kind(k)}${neg}">${!a ? '<span class="soft">—</span>' : l.items ? `<button type="button" data-act="crossOpen" data-id="${A.id}" data-n="${i}" data-m="${k}">${fmtShort(a)}</button>` : fmtShort(a)}</td>`; };
  const name = (l, text) => l.many ? `<button type="button" data-act="crossFold" data-id="${A.id}" data-k="${esc(l.key)}" aria-expanded="${!shut.has(l.key)}">${sign(!shut.has(l.key))}<span>${esc(text)}</span></button>` : esc(text);
  const row = (l, i) => { if (l.up.some(k => shut.has(k))) return ''; const wide = !l.lv || !pair || l.lv === 1 && l.many;
    const head = wide ? `<th scope="row" colspan="2" class="c1 l${l.lv}">${name(l, l.n)}</th>` : l.lv === 1 ? `<th scope="row" class="c1">${esc(l.n)}</th><th scope="row" class="c2">${esc(l.n2 || '')}</th>` : `<th scope="row" class="c1"><span class="hid">${esc(l.path[1])}</span></th><th scope="row" class="c2 l${l.lv}">${name(l, l.n)}</th>`;
    return `<tr class="${l.c}">${head}${cols.map(k => cell(l, i, k)).join('')}</tr>`; };
  const set = (act, label, list, on) => `<span class="lv" role="group" aria-label="${label}">${list.map(([v, n, a]) => `<button type="button" data-act="${act}" data-id="${A.id}" data-v="${v}" aria-pressed="${v === on}" aria-label="${a}">${n}</button>`).join('')}</span>`;
  const DEEP = ['Только итоги', 'Раскрыть до первого уровня', 'Раскрыть до второго уровня', 'Раскрыть до третьего уровня'], levels = Array.from({ length: deep - from + 1 }, (_, i) => [i + from, i + 1, A.dims ? DEEP[i + 1] : i ? DEEP[i] : DEEP[0]]);
  const save = `<button type="button" class="icon-btn boxed" data-act="crossCsv" data-id="${A.id}" aria-label="Выгрузить в Excel" title="Выгрузить в Excel">${ic('save')}</button>`;
  box.insertAdjacentHTML('beforeend', `<section class="card cross-c">${A.title ? `<div class="card-head"><h3>${A.title}</h3>${save}</div>` : ''}<div class="cross-top">${A.by ? seg('crossBy', A.by, L.by, 'По какой дате') : ''}${A.dims ? `<button type="button" class="chip cut dim" data-act="crossDims" data-id="${A.id}" aria-label="Группировка: ${esc(L.dims.map(k => A.dims[k]).join(', '))}. Изменить">${ic('layers')}<span>${esc(L.dims.map(k => A.dims[k]).join(' → '))}</span>${ic('down')}</button>` : ''}<span class="cross-b">${levels.length > 1 ? set('crossLv', 'Сколько уровней строк показать', levels, S.rows.size ? -1 : lv) : ''}${set('crossCols', 'Столбцы', [['y', 'Год', 'Только годы'], ['q', 'Кв', 'По кварталам'], ['m', 'Мес', 'По месяцам']], S.cols.size ? '' : L.cols || (years.length > 1 ? '' : 'm'))}${A.title ? '' : save}</span></div>${R.extra || ''}
    <div class="wide-t cross" id="cross-${A.id}" tabindex="0" role="region" aria-label="${esc(A.label || 'Таблица по месяцам')}, ${esc(cur())}"><table><thead><tr>${pair ? `<th class="c1" rowspan="2" scope="col">${esc(A.dims[L.dims[0]])}</th><th class="c2" rowspan="2" scope="col">${esc(L.dims.slice(1).map(k => A.dims[k]).join(', '))}</th>` : `<th class="c1" colspan="2" rowspan="2" scope="col">${esc(A.dims ? A.dims[L.dims[0]] : 'Статья')}</th>`}${years.length > 1 ? '<th rowspan="2" class="k-all" scope="col">Всего</th>' : ''}${years.map(y => { const on = yearOn(y); return `<th class="yr" scope="colgroup" colspan="${cols.filter(k => k.startsWith(y)).length}"><button type="button" data-act="crossYear" data-id="${A.id}" data-y="${y}" aria-expanded="${on}" aria-label="${y} год: ${on ? 'свернуть' : 'показать'} кварталы">${sign(on)}<span>${y}</span></button></th>`; }).join('')}</tr>
      <tr>${cols.filter(Boolean).map(k => `<th class="${kind(k)}" scope="col">${k.length === 4 ? 'Итог' : k.includes('Q') ? `<button type="button" data-act="crossYear" data-id="${A.id}" data-y="${k}" aria-expanded="${quarterOn(k)}" aria-label="${crossPer(k)}: ${quarterOn(k) ? 'свернуть' : 'показать'} месяцы">${sign(quarterOn(k))}<span>${PlanCore.quarterName(k)}</span></button>` : FinCore.monthShort(k)}</th>`).join('')}</tr></thead><tbody>${lines.map(row).join('')}</tbody></table></div><p class="hint">${A.hint(L.by)}</p></section>`);
  const w = $('cross-' + A.id); w.scrollLeft = S.left ?? w.scrollWidth; w.scrollTop = S.top; w.onscroll = () => { S.left = w.scrollLeft; S.top = w.scrollTop; };
}

const crossAgain = q => { refresh(); q && document.querySelector(q)?.focus({ preventScroll: true }); }, crossKeep = (id, patch) => Grid.keep('cross-' + id, patch);
Acts.crossBy = d => { crossKeep('cross', { by: d.v }); crossAgain(`[data-act=crossBy][data-v=${d.v}]`); };
Acts.crossLv = d => { crossKeep(d.id, { lv: +d.v }); CrossT[d.id].rows.clear(); CrossT[d.id].top = 0; crossAgain(`[data-act=crossLv][data-id=${d.id}][data-v="${d.v}"]`); };
Acts.crossCols = d => { crossKeep(d.id, { cols: d.v }); CrossT[d.id].cols.clear(); CrossT[d.id].left = null; crossAgain(`[data-act=crossCols][data-id=${d.id}][data-v=${d.v}]`); };
/** Раскрыли год или квартал — он встаёт сразу за названиями, свернули — видны последние месяцы. */
Acts.crossYear = d => {
  const S = CrossT[d.id], q = `#cross-${d.id} [data-act=crossYear][data-y="${d.y}"]`; if (!S.cols.delete(d.y)) S.cols.add(d.y); if (d.y.length === 4) S.left = null; crossAgain(q);
  const w = $('cross-' + d.id), b = document.querySelector(q); if (b?.getAttribute('aria-expanded') === 'true') { const a = b.closest('th').getBoundingClientRect().left - [...w.querySelectorAll('thead tr:first-child :is(.c1,.c2)')].at(-1).getBoundingClientRect().right; if (d.y.length === 4 || a < 0) w.scrollLeft += a; }
};
Acts.crossFold = d => { const S = CrossT[d.id].rows; if (!S.delete(d.k)) S.add(d.k); crossAgain(`#cross-${d.id} [data-act=crossFold][data-k="${CSS.escape(d.k)}"]`); };
/** Сумма → её операции: ровно те, из которых она сложилась. */
Acts.crossOpen = d => {
  const { A, R } = CrossT[d.id], l = R.lines[d.n], list = l.items.filter(x => !d.m || PlanCore.keysOf(x.m).includes(d.m)), names = l.path.length > 1 ? [...new Set(l.path.slice(1))] : l.path;
  A.open({ ids: [...new Set(list.map(x => x.x))], idn: `${names.join(' · ')}, ${crossPer(d.m)}`, t: [...new Set(list.map(x => x.t))].join('') });
};
Acts.crossCsv = d => { const { A, R, L } = CrossT[d.id]; download(`${A.file} ${FinCore.today()}.csv`, PlanCore.csv(R.months, R.lines, A.heads(L.dims)), 'text/csv;charset=utf-8'); toast('Таблица сохранена в загрузках'); };
/** По чему группировать строки: до трёх полей, порядок сверху вниз. Таблица под окном меняется сразу. */
Acts.crossDims = d => {
  const { A } = CrossT[d.id], s = openSheet({ title: 'Группировка строк', cls: 'nar', body: '<div class="dims"></div>', foot: '<button type="button" class="btn main" id="dm-ok">Готово</button>' }), box = s.$('.dims');
  const draw = () => {
    const l = crossLook(A).dims, rest = Object.keys(A.dims).filter(k => !l.includes(k)), btn = (act, k, icon, label, off) => `<button type="button" class="icon-btn boxed" data-dm="${act}" data-k="${k}" aria-label="${label}: ${esc(A.dims[k])}" ${off ? 'disabled' : ''}>${ic(icon)}</button>`;
    box.innerHTML = `<ol>${l.map((k, i) => `<li><span><b>${i + 1}</b>${esc(A.dims[k])}</span>${btn('up', k, 'up', 'Выше', !i)}${btn('del', k, 'close', 'Убрать', l.length === 1)}</li>`).join('')}</ol>${l.length < 3 ? `<p class="lbl">Добавить внутрь</p><div class="chips">${rest.map(k => `<button type="button" class="chip" data-dm="add" data-k="${k}">${esc(A.dims[k])}</button>`).join('')}</div>` : '<p class="hint">Больше трёх уровней не поместится. Уберите один, чтобы добавить другой.</p>'}`;
  };
  s.$('#dm-ok').onclick = () => s.close(); draw();
  box.onclick = e => { const b = e.target.closest('[data-dm]'); if (!b) return; const { dm, k } = b.dataset, l = [...crossLook(A).dims], i = l.indexOf(k); if (dm === 'add') l.push(k); else l.splice(i, 1); if (dm === 'up') l.splice(i - 1, 0, k);
    crossKeep(A.id, { dims: l, lv: undefined }); Object.assign(CrossT[A.id], { top: 0 }).rows.clear(); draw(); refresh(); (box.querySelector(`[data-dm=${dm === 'add' ? 'del' : dm}][data-k=${k}]:not(:disabled)`) || box.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true }); };
};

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
