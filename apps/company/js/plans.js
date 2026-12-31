'use strict';
/* Сводная таблица и платёжный календарь компании: данные для общих экранов (apps/finance/js/plan-view.js), окно платежа. */
const PLAN_ADD = [{ act: 'editRepeat', t: 'out', n: 'Платёж', ic: 'up' }, { act: 'editRepeat', t: 'in', n: 'Поступление', ic: 'income' }];

const CROSS_DIMS = { g: 'Вид операции', art: 'Статья', p: 'Контрагент', pr: 'Проект', w: 'Кошелёк' }, CROSS_K = { g: ['group', 'Без статьи'], art: ['art', 'Без статьи'], p: ['party', 'Без контрагента'], pr: ['project', 'Без проекта'], w: ['wallet', 'Без кошелька'] };
const crossName = (k, t, id) => !id ? CROSS_K[k][1] : id === '~' ? 'Без вида' : id === '~off' ? 'Списано досрочно' : nameOf(CROSS_K[k][0], id), crossOps = ({ ids, idn, t }) => {
  if (ids.some(i => i.startsWith('asset:'))) { const own = new Map(CoCore.assets(Store.D, now().slice(0, 7)).map(a => ['asset:' + a.id, a])), l = ids.filter(i => own.has(i)), all = [...new Set(ids.flatMap(i => own.has(i) ? [...own.get(i).ops.map(x => x.id), own.get(i).sale?.op] : i))].filter(Boolean); if (!all.length) return l.length > 1 ? go('assets') : Acts.asset({ id: own.get(l[0])?.id }); ids = all; t = ''; }      // имущество показываем его покупками, а добавленное вручную — карточкой
  Ops.f = { ids, idn, ...(t === 'in' || t === 'out' ? { t } : {}) }; Grid.reset('co-ops'); opsTop(); go('ops'); };
const SOMS = () => `Суммы в ${cur() === 'сом' ? 'сомах' : esc(cur())}, нажмите на любую — откроются её операции.`, fileName = () => Store.name.replace(/[\\/:*?"<>|]/g, ' ').trim();
const CROSS = () => ({ own: Store.id, dims: CROSS_DIMS, def: ['g', 'art'], name: crossName, open: crossOps });
function repCross(box) {
  crossTable(box, {
    ...CROSS(), id: 'cross', by: [['d', 'По дате оплаты'], ['m', 'По начислению']], from: 1, tail: 1, heads: l => ['Раздел', ...l.map(k => CROSS_DIMS[k])], file: fileName() + ' по месяцам', label: 'Доходы и расходы по месяцам',
    build({ by, dims, sort, only, sift }) { const q = CoCore.crossData(Store.D, by, now()), z = sift(q); return { months: z.months, items: q.items, lines: PlanCore.pivot(z.items, dims, z.rows, crossName, { sort: sort(z.months), only }), extra: noRate(q.miss) }; },
    hint: by => `${SOMS()} ${by === 'd' ? 'Деньги стоят в том месяце, когда их заплатили или получили.' : 'Деньги стоят в том месяце, за который они начислены, поэтому остатков здесь нет.'} Переводы между своими кошельками не считаются.`
  });
}

Pages.calendar = {
  title: 'Платёжный календарь', tab: 'more', up: 'more', add: () => PLAN_ADD,
  draw(main) {
    const D = Store.D, miss = new Set(), t = now(), base = r => { const c = CoCore.curOf(D, r.w), v = CoCore.toBase(D, r.a, c, t); if (v === null) { miss.add(c); return 0; } return v; };
    const facts = ym => { const m = new Map(); for (const x of D.ops) if (CoCore.MONEY(x) && x.d.startsWith(ym)) { const f = m.get(x.d) || { in: 0, out: 0 }; f[x.t] += CoCore.val(D, x, miss); m.set(x.d, f); } return m; }, money = CoCore.total(D, CoCore.balances(D, t), t, miss), list = [...D.repeat.values()].filter(r => !r.no), me = Store.list.find(c => c.id === Store.id); for (const r of list) base(r);
    payCalendar(main, { money, list, paid: CoCore.paidFor(D), sum: base, got: x => CoCore.val(D, x), facts, ops: d => D.ops.filter(x => x.d === d).reverse(), edit: Store.edit, extra: noRate(miss),
      row: e => dueRow(e, Store.edit), who: r => nameOf('party', r.p), art: r => nameOf('art', r.art), wal: r => nameOf('wallet', r.w), sign: r => { const c = CoCore.curOf(D, r.w); return c === D.base ? '' : sign(c); }, editAct: 'editRepeat', payAct: 'payDue', addAct: 'editRepeat',
      foot: Store.edit && list.length ? `<section class="card"><label class="check"><input type="checkbox" id="rem" ${me?.remind !== false ? 'checked' : ''}><span>Напоминать мне в Telegram<small>для этого аккаунта; в сообщении нет ни названий, ни сумм</small></span></label></section>` : '' });
    if ($('rem')) $('rem').onchange = async e => { const on = e.target.checked, r = await busy(() => KuCloud.rpc('company_remind', { p_company: Store.id, p_on: on })); if (!r) { e.target.checked = !on; return; } if (me) me.remind = on; toast(!on ? 'Напоминать не буду' : r.telegram ? 'Буду напоминать' : 'Включено. Чтобы сообщения приходили, привяжите Telegram в профиле KuApp'); };
  }
};
Acts.calAdd = ({ d }) => editRepeat(null, null, { ev: 0, m: d.slice(0, 7), day: +d.slice(8) });

/* ── Платёж или поступление: каждый месяц или один раз ── */
function editRepeat(x, done, preset) {
  const F = { t: 'out', day: 1, ev: x ? 0 : 1, m: now().slice(0, 7), quiet: preset?.t === 'in' ? 1 : 0, ...preset, ...x };
  const i = x?.id || FinCore.newId(); if (!Store.D.wallet.size) return toast('Сначала заведите кошелёк');
  const s = openSheet({ title: x?.id ? 'Изменить платёж' : F.t === 'in' ? 'Новое поступление' : 'Новый платёж', cls: 'nar', focus: '#p-n', guard: () => unsaved(() => { read(); return F; }, before), body: '<div class="form" id="p"></div>', foot: `${x?.id ? `<button type="button" class="btn danger" aria-label="Удалить" id="p-del">${ic('trash')}</button>` : ''}<button type="button" class="btn main" id="p-ok">${x?.id ? 'Сохранить' : 'Добавить'}</button>` }), q = i => s.$('#p-' + i);
  const read = () => { if (!q('n')) return; Object.assign(F, { n: q('n').value.trim(), sum: q('a').value, ev: +q('ev').value, ap: q('ap').checked ? 1 : 0, quiet: q('bell').checked ? 0 : 1, off: q('off')?.checked ? 1 : 0 }); if (q('day')) Object.assign(F, { day: +q('day').value, m: q('m').value }); else if (FinCore.isDate(q('d').value)) Object.assign(F, { m: q('d').value.slice(0, 7), day: +q('d').value.slice(8) }); };
  const draw = () => {
    const c = CoCore.curOf(Store.D, F.w), inc = F.t === 'in', months = []; for (let i = 6; i > -24; i--) months.push(FinCore.addMonths(now().slice(0, 7), i)); if (!months.includes(F.m)) months.push(F.m);
    s.$('#p').innerHTML = `<div class="seg" role="group" aria-label="Вид">${[['out', 'Заплатить'], ['in', 'Получить']].map(([v, n]) => `<button type="button" data-side="${v}" aria-pressed="${v === F.t}">${n}</button>`).join('')}</div>
      <label>За что<input id="p-n" maxlength="200" autocomplete="off" placeholder="${inc ? 'Например, оплата от клиента' : 'Например, аренда офиса'}" value="${esc(F.n || '')}"></label><label>Сумма, ${esc(sign(c))}<input id="p-a" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.sum ?? sumText(F.a))}"></label><label class="check"><input type="checkbox" id="p-ap" ${F.ap ? 'checked' : ''}><span>Сумма примерная<small>точную впишете при оплате</small></span></label>
      <div class="form-2">${pickBtn('p', inc ? 'От кого' : 'Кому', nameOf('party', F.p), 'Не указан')}${pickBtn('art', 'Статья', nameOf('art', F.art), 'Любая')}</div>${pickBtn('w', inc ? 'В кошелёк' : 'Из кошелька', nameOf('wallet', F.w), inc ? 'Решу, когда придут' : 'Решу при оплате')}
      <div class="pair"><label>Как часто<select id="p-ev">${[1, 3, 12, 0].map(v => `<option value="${v}" ${v === (F.ev || 0) ? 'selected' : ''}>${CoCore.EVERY[v]}</option>`).join('')}</select></label>${F.ev ? `<label>День месяца<select id="p-day">${Array.from({ length: 31 }, (_, i) => `<option ${i + 1 === F.day ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>` : `<label>Дата<input type="date" id="p-d" min="2000-01-01" max="2099-12-31" value="${CoCore.dueDay(F, F.m)}"></label>`}</div>
      ${F.ev ? `<label>Начиная с<select id="p-m">${months.map(m => `<option value="${m}" ${m === F.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>` : ''}
      <label class="check"><input type="checkbox" id="p-bell" ${F.quiet ? '' : 'checked'}><span>Напоминать в Telegram<small>в 9 утра в этот день, если ещё не ${inc ? 'пришло' : 'оплачено'}</small></span></label>${x?.id ? `<label class="check"><input type="checkbox" id="p-off" ${F.off ? 'checked' : ''}><span>${inc ? 'Больше не ждём' : 'Больше не платим'}<small>останется в прошлых записях</small></span></label>` : ''}
      <p class="hint">Отметится само, когда появится ${F.ap && !F.p ? inc ? 'приход' : 'расход' : inc ? 'приход от этого же контрагента' : 'расход этому же получателю'}${F.art || F.ap && !F.p ? ' по этой статье' : ''} ${F.ev ? 'в этом месяце' : F.ap ? 'на любую сумму' : 'на эту же сумму'}.</p>`;
    for (const k of ['ev', 'ap']) q(k).onchange = () => { read(); draw(); q(k).focus(); };
  };
  s.el.addEventListener('click', e => {
    const t = e.target.closest('[data-side]'); if (t) { read(); if (t.dataset.side !== F.t) { F.t = t.dataset.side; F.art = ''; draw(); s.$(`[data-side=${F.t}]`).focus(); } return; }
    const b = e.target.closest('[data-pick]'); if (!b) return; read(); const f = b.dataset.pick, set = v => { F[f] = v; draw(); };
    if (f === 'art') openPicker({ title: 'Статья', groups: artGroups(F.t, F.art), sel: F.art, none: 'Любая', onPick: set, onNew: n => quickNew('art', n, { t: F.t }, set) }); else openPicker({ title: f === 'p' ? 'Контрагент' : 'Кошелёк', groups: listOf(f === 'p' ? 'party' : 'wallet', F[f]), sel: F[f], none: f === 'p' ? 'Не указан' : 'Решу при оплате', onPick: set, onNew: n => f === 'p' ? quickNew('party', n, {}, set) : editRef('wallet', null, null, set) });
  });
  draw(); read(); const before = JSON.stringify(clean(F));
  s.$('#p-ok').onclick = async () => {
    if (q('d') && !FinCore.isDate(q('d').value)) { toast('Проверьте дату'); return q('d').focus(); }
    read(); const a = readSum(F.sum ?? sumText(F.a)); if (!F.n) { toast('Впишите, за что'); return q('n').focus(); } if (!a) { toast('Впишите сумму'); return q('a').focus(); }
    const { sum, ...o } = F; if (o.t === 'out') delete o.t; const due = PlanCore.dueDay(o, o.m); o.on = o.ap && !o.ev ? o.on || (due < now() ? due : now()) : '';
    if (!x?.id) PayCal.tab = o.ev ? 'reg' : 'once';      // созданный платёж сразу виден в таблице
    if (await put([{ k: 'repeat', i, d: clean({ ...o, a }), ...(x?.id ? { r: x.r } : {}) }], x?.id ? 'Сохранено' : 'Добавлено', '')) { s.close(); done?.(i); }
  };
  if (x?.id) s.$('#p-del').onclick = async () => { if (await KuArcade.confirm('Записи об оплате останутся.', { title: `Удалить «${x.n}»?`, ok: 'Удалить', danger: true }) && await put([{ k: 'repeat', i: x.id, r: x.r, d: null }], 'Удалено', '')) s.close(); };
}
Acts.editRepeat = ({ id, t }) => !Store.edit ? id && Acts.dueOpen({ id, m: Store.D.repeat.get(id)?.m }) : editRepeat(id ? Store.D.repeat.get(id) : null, null, id ? null : { t: t || 'out' });
/** Оплатить: готовая запись, остаётся проверить сумму и дату. */
Acts.payDue = ({ id, m }) => { const r = Store.D.repeat.get(id); if (r) opForm({ t: PlanCore.side(r), d: now(), m, a: r.ap ? '' : r.a, w: r.w, art: r.art, p: r.p, rep: id, per: m, n: '' }, true); if (r?.ap && $('f-sum')) $('f-sum').placeholder = '≈ ' + fmtShort(r.a); };
/** Из операции — постоянный платёж. */
Acts.planFrom = ({ id }) => { const x = Store.D.op.get(id); if (!x) return; while (sheets.length) sheets.at(-1).close(); editRepeat(null, null, { t: x.t, n: planName({ i: x.art, p: x.p }), a: x.a, ev: 1, m: PlanCore.firstMonth(x.d, now()), day: +x.d.slice(8), w: x.w, art: x.art || '', p: x.p || '' }); };
const planName = q => [nameOf('art', q.i), nameOf('party', q.p)].filter(Boolean).join(', ') || 'Платёж';
/** Повторяющиеся: то, что просили не предлагать, — платёж с отметками off и no. */
Pages.planfind = {
  title: 'Повторяющиеся', tab: 'more', up: 'calendar', dock: () => findDock(),
  draw(main) {
    const D = Store.D, KIND = { i: 'art', p: 'party', w: 'wallet' }, foreign = w => { const v = CoCore.curOf(D, w); return v === D.base ? '' : v; }, plans = [...D.repeat.values()], pack = F => ({ n: F.n.slice(0, 200), t: F.t === 'in' ? 'in' : '', a: F.a, ev: F.ev, m: F.m, day: F.day, art: F.i, p: F.p });
    payFindPage(main, { own: Store.id, edit: Store.edit, back: 'calendar', len: 200, hidden: plans.filter(r => r.no), name: planName, sign: F => sign(CoCore.curOf(D, F.w)), opSum: x => `${fmtShort(x.a)} ${esc(sign(CoCore.curOf(D, x.w)))}`, opAct: 'openOp', parse: readSum,
      list: !Store.edit ? [] : PlanCore.repeats(D.ops.filter(x => CoCore.MONEY(x) && !x.rep).map(x => ({ id: x.id, t: x.t, d: x.d, a: x.a, w: x.w, p: x.p, i: x.art, c: foreign(x.w) })), plans.map(r => ({ ...r, i: r.art })), now()),
      label: (f, F) => nameOf(KIND[f], F[f]),
      pick(f, F, done) { openPicker({ title: { i: 'Статья', p: 'Контрагент', w: 'Кошелёк' }[f], sel: F[f], none: { i: 'Любая', p: 'Не указан', w: 'Решу при оплате' }[f], groups: f === 'i' ? artGroups(F.t, F.i) : listOf(KIND[f], F[f]), onPick: done, onNew: n => f === 'w' ? editRef('wallet', null, null, done) : quickNew(KIND[f], n, f === 'i' ? { t: F.t } : {}, done) }); },
      add: l => put(l.map(F => ({ k: 'repeat', i: FinCore.newId(), d: clean({ ...pack(F), ap: F.ap, w: F.w, quiet: F.bell ? 0 : 1 }) })), '', ''),
      hide(q, F) { const i = FinCore.newId(); return put([{ k: 'repeat', i, d: clean({ ...pack({ ...F, ...q, n: F.n || planName(q) }), quiet: 1, off: 1, no: 1 }) }], 'Больше не предложим', '', () => [{ k: 'repeat', i, d: null }]); },
      show: id => put([{ k: 'repeat', i: id, d: null }], 'Снова предлагаем', '')
    });
  }
};
Acts.skipDue = async ({ id, m }) => { const r = Store.D.repeat.get(id); if (r) await put([{ k: 'repeat', i: id, r: r.r, d: clean({ ...r, skip: [...(r.skip || []), m] }) }], r.ev ? `${monthName(m)} пропущен` : 'Убрано из календаря', '', () => [{ k: 'repeat', i: id, d: clean(r) }]); };
