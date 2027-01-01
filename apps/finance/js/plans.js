'use strict';
/* «Мой учёт»: сводная таблица по месяцам и платёжный календарь. Расчёты — plan-core.js, вид — plan-view.js (общие с «Учётом компаний»).
 * Платёж: { id, n, t: in (пусто — заплатить), a, ev (пусто — один раз), m, day, w, k, i, p, bell — напоминать, off, ap — сумма примерная, on — с какого дня искать оплату разового примерного } (кошелёк w может быть не выбран) и отметки x2026-01: номер операции или «-» — пропущен. */
const CROSS_DIMS = { k: 'Вид / от кого', i: 'Статья', p: 'Контрагент', w: 'Кошелёк' }, crossOps = ({ ids, idn }) => { const t = new Set(Store.shown.tx.filter(x => ids.includes(x.id)).map(x => x.t)); Acts.openOps({ ids, idn, t: t.size === 1 ? TYPE_TAB[[...t][0]] : t.has('e') ? '' : 'inc' }); };
const crossName = (k, t, id) => k === 'i' ? nameOf(t === 'out' ? 'items' : 'srcs', id) || 'Без статьи' : k === 'w' ? id ? nameOf('wallets', id) : 'Без кошелька' : k === 'p' || t === 'in' ? id === '~' ? 'Доход' : nameOf('parties', id) || 'Без контрагента' : nameOf('kinds', id) || 'Без вида';
/** Перевод в скрытый кошелёк — не расход, но остаток меняет: без пояснения итог не сошёлся бы с остатком. */
const hidNote = () => Store.shown.off && Store.shown.tx.some(x => x.t === 'm' && (walletOff(x.w) || walletOff(x.w2))) ? ' Скрытые кошельки сюда не входят; переводы с ними меняют только остаток.' : '';
const SOMS = () => `Суммы в ${cur() === 'сом' ? 'сомах' : esc(cur())}, нажмите на любую — откроются её операции.`;
/** Чья это таблица: на одном устройстве могут входить разные игроки, их виды и отбор не смешиваем. */
const crossOwn = () => { try { return window.parent !== window && window.parent.KuCloud?.user?.playerId || ''; } catch { return ''; } }, CROSS = { dims: CROSS_DIMS, def: ['k', 'i'], sided: ['k', 'i'], name: crossName, open: crossOps };
/** Контрагент выбран отдельно — второй раз под «от кого» его не повторяем. */
const crossWho = (items, dims) => dims.includes('p') ? items.map(x => x.t === 'in' ? { ...x, k: '~' } : x) : items;
function repCross(box) {
  crossTable(box, {
    ...CROSS, own: crossOwn(), id: 'cross', by: [['d', 'По дате оплаты'], ['m', 'По начислению']], from: 1, tail: 1, heads: l => ['Раздел', ...l.map(k => CROSS_DIMS[k])], file: 'Мой учёт по месяцам', label: 'Доходы и расходы по месяцам',
    build({ by, dims, sort, only, sift }) { const q = FinCore.crossData(Store.shown, by, FinCore.today()), z = sift(q); return { months: z.months, items: q.items, lines: PlanCore.pivot(crossWho(z.items, dims), dims, z.rows, crossName, { sort: sort(z.months), only }) }; },
    hint: by => `${SOMS()} ${by === 'd' ? 'Доход — то, что пришло на руки, в месяц выплаты.' : 'Доход — начисленное минус удержанное, в том месяце, за который начислено. Где начислений нет — то, что выплатили.'} Переводы между своими кошельками не считаются.${hidNote()}`
  });
}
/** Движение денег: обычная жизнь, вложения, кредиты и займы. Раздел статьи меняется в её карточке. */
function repCash(box) {
  crossTable(box, {
    ...CROSS, own: crossOwn(), id: 'cash', title: 'Движение денег по месяцам', heads: l => ['Раздел', 'Направление', ...l.map(k => CROSS_DIMS[k])], file: 'Движение денег', label: 'Движение денег по месяцам', lv: 2, share: 1,
    build({ dims, sort, sift }) { const q = FinCore.crossData(Store.shown, 'd', FinCore.today()), z = sift(q); return { months: z.months, items: q.items, lines: PlanCore.cashflow(crossWho(z.items, dims), dims, z.rows, crossName, { net: 'Накоплено', sort: sort(z.months) }) }; },
    hint: () => `${SOMS()} Операционная — обычные доходы и траты, инвестиционная — вклады и вложения, финансовая — кредиты, займы и долги. Раздел подобран по названию статьи, поменять его можно в карточке статьи.${hidNote()}`
  });
}

/* ── Календарь ── */
const planPaid = () => PlanCore.matcher(Store.data.tx, Store.data.plans);
/** Просроченное и ближайшее на days дней вперёд. */
const plansSoon = days => { const now = FinCore.today(); return Store.data.plans.length ? PlanCore.agenda(Store.data.plans, { now, to: FinCore.addDays(now, days), paid: planPaid() }).filter(e => !e.paid) : []; };
function plansLine() { const l = plansSoon(0), late = l.filter(e => e.late).length; return { late, text: late ? `Просрочено: ${late}` : l.length ? `Сегодня: ${l.length}` : 'Что и когда платить' }; }
const planRow = e => payRow(e, { act: e.paid ? 'openTx' : 'planOpen', id: e.paid ? e.paid.id : e.r.id, who: nameOf('parties', e.r.p), sum: fmtShort(e.paid ? Math.abs(e.paid.a) : e.r.a), pay: 'planPay' });
function plansCard() { const l = plansSoon(14); return l.length ? `<section class="card"><div class="card-head"><h3>Платежи</h3><button type="button" class="link" data-act="go" data-page="plans">Календарь</button></div>${l.slice(0, 4).map(planRow).join('')}</section>` : ''; }

Pages.plans = {
  title: 'Платёжный календарь', tab: 'more', up: 'more', add: () => [{ act: 'addPlan', t: 'out', n: 'Платёж', ic: 'up' }, { act: 'addPlan', t: 'in', n: 'Поступление', ic: 'income' }],
  draw(main) {
    const D = Store.data, now = FinCore.today(), S = Store.shown, list = D.plans.filter(r => !r.no); let money = 0; for (const a of FinCore.balances(S, now).values()) money += a;
    const facts = ym => new Map(FinCore.days(S.tx, ym).filter(r => r.c).map(r => [r.d, { in: r.inc, out: r.exp }]));
    payCalendar(main, { money, list, paid: planPaid(), sum: r => r.a, got: x => Math.abs(x.a), facts, ops: d => S.tx.filter(x => x.d === d).reverse(), edit: true, row: planRow,
      who: r => nameOf('parties', r.p), art: r => nameOf(r.t === 'in' ? 'srcs' : 'items', r.i), wal: r => walletOff(r.w) ? '' : nameOf('wallets', r.w), sign: () => '', editAct: 'editPlan', payAct: 'planPay', addAct: 'addPlan', foot: list.length ? PlanBell.hint() : '' });
  }
};
Acts.addPlan = d => editPlan(null, { t: d.t });
Acts.calAdd = d => editPlan(null, { t: 'out', ev: 0, m: d.d.slice(0, 7), day: +d.d.slice(8) });
Acts.editPlan = d => { const r = Store.data.plans.find(r => r.id === d.id); if (r) editPlan(r); };
const planOf = id => Store.data.plans.find(r => r.id === id);
/** Поменять один платёж: fn(копия). */
const setPlan = (id, fn) => Store.change(D => { D.plans = D.plans.map(r => { if (r.id !== id) return r; const o = { ...r }; fn(o); return o; }); });
function markPlan(id, ym, v, text) { const was = planOf(id)?.['x' + ym]; if (!setPlan(id, r => { r['x' + ym] = v; })) return; refresh(); toast(text, 'Отменить', () => { if (setPlan(id, r => { if (was) r['x' + ym] = was; else delete r['x' + ym]; })) refresh(); }); }
/** «Оплатить»: запись уже заполнена. Примерную сумму не подставляем — впишется настоящая. */
Acts.planPay = ({ id, m }) => { const r = planOf(id); if (!r) return; const inc = r.t === 'in'; openEntry(null, inc ? 'i' : 'e', { w: refs().wallets.get(r.w)?.off ? '' : r.w || defOf('wallets')?.id || '', k: r.k || '', i: r.i || '', p: r.p || '', n: r.i ? '' : r.n, ...(inc ? { m } : {}), sum: r.ap ? '' : fmt(r.a).replace(/\u00a0/g, '').replace(/,00$/, ''), plan: { id, ym: m } }); if (r.ap) $('en-sum').placeholder = '≈ ' + fmtShort(r.a); };
Acts.planOpen = ({ id, m }) => {
  const r = planOf(id); if (!r) return; const inc = r.t === 'in', who = nameOf('parties', r.p);
  const s = openSheet({ title: r.n, cls: 'small', focus: '.btn.main', body: `<p class="big">${r.ap ? APPROX : ''}${fmtShort(r.a)} <small>${esc(cur())}</small></p><p>${dateRu(PlanCore.dueDay(r, m))}${who ? ', ' + esc(who) : ''}</p>${r.ap ? `<p class="hint">Сумма примерная, точную впишете, когда ${inc ? 'деньги придут' : 'заплатите'}.</p>` : ''}<div class="btns col"><button type="button" class="btn main" id="d-pay">${inc ? 'Записать приход' : 'Записать оплату'}</button><button type="button" class="btn" id="d-link">Уже есть в операциях</button><button type="button" class="btn" id="d-skip">${r.ev ? 'Пропустить ' + monthName(m).toLowerCase() : 'Больше не нужно'}</button><button type="button" class="btn" id="d-edit">Изменить</button></div>` });
  s.$('#d-pay').onclick = () => { s.close(); Acts.planPay({ id, m }); };
  s.$('#d-skip').onclick = () => { s.close(); markPlan(id, m, '-', r.ev ? `${monthName(m)} пропущен` : 'Убрано из календаря'); };
  s.$('#d-edit').onclick = () => { s.close(); editPlan(r); };
  s.$('#d-link').onclick = () => {
    const D = Store.data, used = new Set(D.plans.flatMap(p => Object.keys(p).filter(k => /^x\d/.test(k)).map(k => p[k])).concat(PlanCore.agenda(D.plans, { now: FinCore.today(), to: PlanCore.lastDay(FinCore.today().slice(0, 7)), paid: planPaid(), back: 24 }).map(e => e.paid?.id))), from = FinCore.addDays(PlanCore.dueDay(r, m), -45), l = D.tx.filter(x => x.t === (inc ? 'i' : 'e') && x.a > 0 && x.d >= from && !used.has(x.id)).slice(-300).reverse(), like = x => x.a === r.a || r.p && x.p === r.p || r.ap && r.i && x.i === r.i;
    if (!l.length) return toast('Подходящих операций нет'); s.close();
    const list = q => q.map(x => ({ id: x.id, n: `${dateRu(x.d)}, ${fmtShort(x.a)} — ${[itemName(x), nameOf('parties', x.p)].filter(Boolean).join(', ')}` }));
    openPicker({ title: inc ? 'Какой приход?' : 'Какой расход?', groups: [{ head: { n: 'Похожие' }, list: list(l.filter(like)) }, { head: { n: 'Остальные' }, list: list(l.filter(x => !like(x))) }].filter(g => g.list.length), onPick: tx => markPlan(id, m, tx, inc ? 'Поступление отмечено' : 'Платёж отмечен') });
  };
};
/** Разовый примерный платёж ищет оплату с дня, когда его завели: прошлые покупки у того же продавца его не закрывают. */
const onDay = (r, now) => { const d = PlanCore.dueDay(r, r.m); return r.ap && !r.ev ? r.on || (d < now ? d : now) : ''; };
/** Из операции — постоянный платёж: всё уже заполнено, остаётся проверить. */
Acts.planFrom = ({ id }) => { const x = Store.data.tx.find(x => x.id === id); if (!x) return; while (sheets.length) sheets.at(-1).close(); editPlan(null, { t: x.t === 'i' ? 'in' : 'out', n: itemName(x), a: x.a, ev: 1, m: PlanCore.firstMonth(x.d, FinCore.today()), day: +x.d.slice(8), i: x.i || '', p: x.p || '', w: x.w || '' }); };
/** Повторяющиеся: то, что просили не предлагать, хранится среди платежей с отметкой no (off — чтобы ни календарь, ни напоминания его не видели). */
Pages.planfind = {
  title: 'Повторяющиеся', tab: 'more', up: 'plans', add: () => [], dock: () => findDock(),
  draw(main) {
    const D = Store.data, L = f => f === 'i' ? null : { p: 'parties', w: 'wallets' }[f], of = F => F.t === 'in' ? 'srcs' : 'items', pack = o => Object.fromEntries(Object.entries({ id: FinCore.newId(), ...o }).filter(e => e[1])), base = F => ({ n: F.n.slice(0, 80), t: F.t === 'in' ? 'in' : '', a: F.a, ev: F.ev, m: F.m, day: F.day, i: F.i, p: F.p, k: F.t === 'out' ? refs().items.get(F.i)?.k || '' : '' });
    payFindPage(main, { own: crossOwn(), edit: true, back: 'plans', len: 80, hidden: D.plans.filter(r => r.no), name: planName, sign: () => cur(), opSum: x => fmtShort(x.a), opAct: 'openTx', parse: t => { const a = FinCore.parseMoney(t); return a > FinCore.MAX_SUM ? null : a; },
      list: PlanCore.repeats(Store.shown.tx.filter(x => x.t === 'e' || x.t === 'i').map(x => ({ id: x.id, t: x.t === 'i' ? 'in' : 'out', d: x.d, a: x.a, w: x.w, p: x.p, i: x.i })), D.plans, FinCore.today()),
      label: (f, F) => nameOf(L(f) || of(F), F[f]),
      pick(f, F, done) {
        const l = L(f) || of(F), all = visible(l, F[f]), kinds = l === 'items' ? visible('kinds') : [], loose = all.filter(x => !kinds.some(k => k.id === x.k));
        openPicker({ title: { i: 'Статья', p: 'Контрагент', w: 'Кошелёк' }[f], sel: F[f], none: { i: 'Не указана', p: 'Не указан', w: 'Решу при оплате' }[f], onPick: done, groups: [...kinds.map(k => ({ head: { n: k.n }, list: all.filter(x => x.k === k.id) })), { head: kinds.length ? { n: 'Без вида' } : null, list: loose }].filter(g => g.list.length) });
      },
      add: l => Store.change(D => { for (const F of l) D.plans.push(pack({ ...base(F), ap: F.ap, w: F.w, bell: F.bell })); }),
      hide(q, F) { const r = pack({ ...base({ ...F, ...q, n: F.n || planName(q) }), off: 1, no: 1 }), drop = () => { if (Store.change(D => { D.plans = D.plans.filter(x => x.id !== r.id); })) refresh(); }; if (Store.change(D => { D.plans.push(r); })) { refresh(); toast('Больше не предложим', 'Отменить', drop); } },
      show(id) { if (Store.change(D => { D.plans = D.plans.filter(x => x.id !== id); })) { refresh(); toast('Снова предлагаем'); } }
    });
  }
};
const planName = q => [nameOf(q.t === 'in' ? 'srcs' : 'items', q.i), nameOf('parties', q.p)].filter(Boolean).join(', ') || 'Платёж';
/** Окно платежа. x — запись, без неё — новая с заготовкой. */
function editPlan(x, preset) {
  const now = FinCore.today(), F = { t: 'out', ev: x ? 0 : 1, m: now.slice(0, 7), day: +now.slice(8), w: '', ap: 0, bell: preset?.t === 'in' ? 0 : 1, ...preset, ...(x ? { bell: 0, ...x } : {}) }; F.t ||= 'out';
  const opt = (l, sel, none) => `<option value="">${none}</option>` + visible(l, sel).map(o => `<option value="${esc(o.id)}" ${o.id === sel ? 'selected' : ''}>${esc(o.n)}</option>`).join('');
  const items = () => { const l = visible('items', F.i), kinds = visible('kinds', F.k), o = q => q.map(i => `<option value="${esc(i.id)}" ${i.id === F.i ? 'selected' : ''}>${esc(i.n)}</option>`).join(''), loose = l.filter(i => !kinds.some(k => k.id === i.k)); return '<option value="">Не указана</option>' + kinds.map(k => { const q = l.filter(i => i.k === k.id); return q.length ? `<optgroup label="${esc(k.n)}">${o(q)}</optgroup>` : ''; }).join('') + (loose.length ? `<optgroup label="Без вида">${o(loose)}</optgroup>` : ''); };
  const s = openSheet({ title: x ? 'Изменить платёж' : F.t === 'in' ? 'Новое поступление' : 'Новый платёж', focus: '#p-n', guard: async () => { read(); return JSON.stringify(F) === before || KuArcade.confirm('Введённое не сохранится.', { title: 'Закрыть без записи?', ok: 'Закрыть', cancel: 'Продолжить ввод' }); }, body: '<div class="form" id="p"></div>',
    foot: (x ? '<button type="button" class="btn danger" id="p-del">Удалить</button>' : '') + `<button type="button" class="btn main" id="p-ok">${x ? 'Сохранить' : 'Добавить'}</button>` }), q = i => s.$('#p-' + i);
  const read = () => { if (!q('n')) return; Object.assign(F, { n: q('n').value.trim(), sum: q('a').value.trim(), ev: +q('ev').value, w: q('w').value, ap: q('ap').checked ? 1 : 0, i: q('i').value, p: q('p').value, bell: q('bell').checked ? 1 : 0, off: q('off')?.checked ? 1 : 0 }); if (q('day')) Object.assign(F, { day: +q('day').value, m: q('m').value }); else if (FinCore.isDate(q('d').value)) Object.assign(F, { m: q('d').value.slice(0, 7), day: +q('d').value.slice(8) }); };
  const draw = () => {
    const inc = F.t === 'in', months = []; for (let i = 12; i > -24; i--) months.push(FinCore.addMonths(now.slice(0, 7), i)); if (!months.includes(F.m)) months.push(F.m);
    s.$('#p').innerHTML = `<div class="seg" role="group" aria-label="Вид">${[['out', 'Заплатить'], ['in', 'Получить']].map(([v, n]) => `<button type="button" data-side="${v}" aria-pressed="${v === F.t}">${n}</button>`).join('')}</div>
      <label>За что<input id="p-n" maxlength="80" autocomplete="off" placeholder="${inc ? 'Например, зарплата' : 'Например, интернет'}" value="${esc(F.n || '')}"></label><label>Сумма, ${esc(cur())}<input id="p-a" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.sum ?? (F.a ? fmtShort(F.a) : ''))}"></label><label class="check"><input type="checkbox" id="p-ap" ${F.ap ? 'checked' : ''}><span>Сумма примерная<small>точную впишете при оплате</small></span></label>
      <div class="pair"><label>Как часто<select id="p-ev">${[1, 3, 12, 0].map(v => `<option value="${v}" ${v === (F.ev || 0) ? 'selected' : ''}>${PlanCore.EVERY[v]}</option>`).join('')}</select></label>${F.ev ? `<label>День месяца<select id="p-day">${Array.from({ length: 31 }, (_, i) => `<option ${i + 1 === F.day ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>` : `<label>Дата<input type="date" id="p-d" min="2000-01-01" max="2099-12-31" value="${PlanCore.dueDay(F, F.m)}"></label>`}</div>
      ${F.ev ? `<label>Начиная с<select id="p-m">${months.map(m => `<option value="${m}" ${m === F.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>` : ''}
      <label>Статья<select id="p-i">${inc ? opt('srcs', F.i, 'Не указана') : items()}</select></label><label>${inc ? 'От кого' : 'Кому'}<select id="p-p">${opt('parties', F.p, 'Не указан')}</select></label><label>${inc ? 'В кошелёк' : 'Из кошелька'}<select id="p-w">${opt('wallets', F.w, inc ? 'Решу, когда придут' : 'Решу при оплате')}</select></label>
      <label class="check"><input type="checkbox" id="p-bell" ${F.bell ? 'checked' : ''}><span>Напомнить в Telegram<small>в 9 утра в этот день; в сообщении нет ни названия, ни суммы</small></span></label>${x ? `<label class="check"><input type="checkbox" id="p-off" ${F.off ? 'checked' : ''}>${inc ? 'Больше не жду' : 'Больше не плачу'}</label>` : ''}
      <p class="hint">Отметится само, когда вы запишете ${inc ? 'выплату' : 'расход'} ${inc ? 'от этого же контрагента' : 'этому же получателю'}. Если ${inc ? 'он' : 'получатель'} не указан — по той же статье${F.ap ? '' : ' и на ту же сумму'}.${F.ap ? ' Подойдёт любая сумма.' : ''}</p>`;
    for (const k of ['ev', 'ap']) q(k).onchange = () => { read(); draw(); q(k).focus(); };
  };
  s.el.addEventListener('click', e => { const t = e.target.closest('[data-side]'); if (!t) return; read(); if (t.dataset.side !== F.t) { F.t = t.dataset.side; F.i = ''; draw(); s.$(`[data-side=${F.t}]`).focus(); } });
  draw(); read(); const before = JSON.stringify(F);
  const same = x => { const o = { ...x }; for (const k in o) if (!o[k]) delete o[k]; return o; };
  s.$('#p-ok').onclick = () => {
    if (q('d') && !FinCore.isDate(q('d').value)) { toast('Проверьте дату'); return q('d').focus(); }
    read(); const a = FinCore.parseMoney(F.sum); if (!F.n) { toast('Впишите, за что'); return q('n').focus(); } if (!a || a < 0 || a > FinCore.MAX_SUM) { toast(a ? 'Проверьте сумму' : 'Впишите сумму'); return q('a').focus(); }
    const { sum, ...o } = F, id = x?.id || FinCore.newId(), next = same({ ...o, id, a, t: F.t === 'in' ? 'in' : '', k: F.t === 'out' ? refs().items.get(F.i)?.k || '' : '', on: onDay(F, now) });
    if (!Store.change(D => { const i = D.plans.findIndex(r => r.id === id); if (i < 0) D.plans.push(next); else D.plans[i] = { ...Object.fromEntries(Object.entries(D.plans[i]).filter(([k]) => /^x\d/.test(k))), ...next }; })) return;
    s.close(); if (!x) PayCal.tab = next.ev ? 'reg' : 'once'; if (!x && page === 'plans') { PayCal.m = next.m > FinCore.today().slice(0, 7) ? next.m : PayCal.m; } refresh(); toast(x ? 'Сохранено' : 'Добавлено в календарь');
  };
  if (x) s.$('#p-del').onclick = () => { const at = Store.data.plans.findIndex(r => r.id === x.id), old = Store.data.plans[at]; if (at < 0 || !Store.change(D => { D.plans.splice(at, 1); })) return s.close(); s.close(); refresh(); toast(`«${old.n}» удалено`, 'Отменить', () => { if (Store.change(D => { D.plans.splice(at, 0, old); })) refresh(); }); };
}

/* ── Напоминания: сервер знает только дни. Отправляем при открытии и когда дни поменялись ── */
const PlanBell = (() => {
  let sent = null, tg = null, t = 0, seen = -1;
  const text = () => tg === false && Store.data.plans.some(r => r.bell && !r.off) ? 'Чтобы напоминания приходили, привяжите Telegram в профиле KuApp.' : '', KEY = 'kuapp_device_plan_days';
  const cloud = () => { try { const c = window.parent !== window && window.parent.KuCloud; return c && c.configured && c.user ? c : null; } catch { return null; } };
  const days = () => { const now = FinCore.today(); return [...new Set(PlanCore.agenda(Store.data.plans.filter(r => r.bell), { now, to: FinCore.addMonths(now.slice(0, 7), 12) + '-28', paid: planPaid(), back: 0 }).filter(e => !e.paid && !e.late).map(e => e.d))].slice(0, 200); };
  async function run() {
    const c = cloud(); if (!c || !navigator.onLine) return; const l = days(), key = l.join(), who = c.user.playerId || '';
    if (sent === null) try { sent = localStorage.getItem(KEY) || ''; } catch { sent = ''; }      // этому игроку уже отправлено: пустой список тоже нужно отправить, если раньше дни были
    if (sent === who + ':' + key && (tg !== null || !key) || !key && !sent.startsWith(who + ':')) return;
    try { const r = await c.rpc('finance_remind', { p_days: l }); sent = who + ':' + key; try { localStorage.setItem(KEY, sent); } catch {} tg = !!r?.telegram; if ($('plan-tg')) $('plan-tg').textContent = text(); } catch {}      // не вышло — повторим при следующей записи или открытии
  }
  const soon = () => { if (seen === Store.rev) return; seen = Store.rev; clearTimeout(t); t = setTimeout(run, 1500); };
  for (const e of ['online', 'ku-cloud']) addEventListener(e, () => { seen = -1; soon(); });
  return { soon, hint: () => `<p class="hint" id="plan-tg">${text()}</p>` };
})();
