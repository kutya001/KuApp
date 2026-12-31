'use strict';
/* Сводная таблица и платёжный календарь компании: данные для общих экранов (apps/finance/js/plan-view.js), окно платежа. */
const PLAN_ADD = [{ act: 'editRepeat', t: 'out', n: 'Платёж', ic: 'up' }, { act: 'editRepeat', t: 'in', n: 'Поступление', ic: 'income' }];

const CROSS_DIMS = { g: 'Вид операции', art: 'Статья', p: 'Контрагент', pr: 'Проект', w: 'Кошелёк' }, CROSS_K = { g: ['group', 'Без статьи'], art: ['art', 'Без статьи'], p: ['party', 'Без контрагента'], pr: ['project', 'Без проекта'], w: ['wallet', 'Без кошелька'] };
const crossName = (k, t, id) => !id ? CROSS_K[k][1] : id === '~' ? 'Без вида' : id === '~off' ? 'Списано досрочно' : nameOf(CROSS_K[k][0], id), crossOps = ({ ids, idn, t }) => { Ops.f = { ids, idn, ...(t === 'in' || t === 'out' ? { t } : {}) }; Grid.reset('co-ops'); opsTop(); go('ops'); };
const SOMS = () => `Суммы в ${cur() === 'сом' ? 'сомах' : esc(cur())}, нажмите на любую — откроются её операции.`, fileName = () => Store.name.replace(/[\\/:*?"<>|]/g, ' ').trim();
function repCross(box) {
  crossTable(box, {
    id: 'cross', by: [['d', 'По дате оплаты'], ['m', 'По начислению']], dims: CROSS_DIMS, def: ['g', 'art'], heads: l => ['Раздел', ...l.map(k => CROSS_DIMS[k])], file: fileName() + ' по месяцам', label: 'Доходы и расходы по месяцам', open: crossOps,
    build({ by, dims }) { const q = CoCore.crossData(Store.D, by, now()); return { months: q.months, lines: PlanCore.pivot(q.items, dims, q.rows, crossName), extra: noRate(q.miss) }; },
    hint: by => `${SOMS()} ${by === 'd' ? 'Деньги стоят в том месяце, когда их заплатили или получили.' : 'Деньги стоят в том месяце, за который они начислены, поэтому остатков здесь нет.'} Переводы между своими кошельками не считаются.`
  });
}

Pages.calendar = {
  title: 'Платёжный календарь', tab: 'more', up: 'more', add: () => PLAN_ADD,
  draw(main) {
    const D = Store.D, miss = new Set(), t = now(), base = r => { const c = CoCore.curOf(D, r.w), v = CoCore.toBase(D, r.a, c, t); if (v === null) { miss.add(c); return 0; } return v; };
    const facts = ym => { const m = new Map(); for (const x of D.ops) if (CoCore.MONEY(x) && x.d.startsWith(ym)) { const f = m.get(x.d) || { in: 0, out: 0 }; f[x.t] += CoCore.val(D, x, miss); m.set(x.d, f); } return m; }, money = CoCore.total(D, CoCore.balances(D, t), t, miss), list = [...D.repeat.values()]; for (const r of list) base(r);
    payCalendar(main, { money, list, paid: CoCore.paidFor(D), sum: base, facts, ops: d => D.ops.filter(x => x.d === d).reverse(), edit: Store.edit, extra: noRate(miss),
      row: e => e.paid ? `<div class="row"><button type="button" class="act" style="flex:1;min-width:0" data-act="openOp" data-id="${esc(e.paid.id)}"><span><b>${esc(e.r.n)}</b><small>${e.r.t === 'in' ? 'пришло' : 'оплачено'} ${dateRu(e.paid.d)}</small></span></button><span class="sum">${e.r.t === 'in' ? '+' : ''}${fmtShort(e.paid.a)} ${esc(sign(CoCore.curOf(D, e.paid.w)))}</span></div>` : dueRow(e),
      foot: `<section class="card rows"><button type="button" class="row nav-row" data-act="go" data-page="repeats">${ic('repeat')}<span><b>Все платежи</b><small>${list.length ? 'Изменить, убрать, напоминания' : 'Пока пусто'}</small></span>${ic('next')}</button></section>` });
  }
};
Acts.calAdd = ({ d }) => editRepeat(null, null, { ev: 0, m: d.slice(0, 7), day: +d.slice(8) });

/* ── Платёж или поступление: каждый месяц или один раз ── */
function editRepeat(x, done, preset) {
  const last = Store.D.ops.findLast?.(o => o.t !== 'move')?.w, F = { t: 'out', day: 1, ev: x ? 0 : 1, m: now().slice(0, 7), w: last || visible('wallet')[0]?.id || '', quiet: preset?.t === 'in' ? 1 : 0, ...preset, ...x };
  const i = x?.id || FinCore.newId(); if (!Store.D.wallet.size) return toast('Сначала заведите кошелёк');
  const s = openSheet({ title: x?.id ? 'Изменить платёж' : F.t === 'in' ? 'Новое поступление' : 'Новый платёж', cls: 'nar', focus: '#p-n', guard: () => unsaved(() => { read(); return F; }, before), body: '<div class="form" id="p"></div>', foot: `${x?.id ? `<button type="button" class="btn danger" aria-label="Удалить" id="p-del">${ic('trash')}</button>` : ''}<button type="button" class="btn main" id="p-ok">${x?.id ? 'Сохранить' : 'Добавить'}</button>` }), q = i => s.$('#p-' + i);
  const read = () => { if (!q('n')) return; Object.assign(F, { n: q('n').value.trim(), sum: q('a').value, ev: +q('ev').value, quiet: q('bell').checked ? 0 : 1, off: q('off')?.checked ? 1 : 0 }); if (q('day')) Object.assign(F, { day: +q('day').value, m: q('m').value }); else if (FinCore.isDate(q('d').value)) Object.assign(F, { m: q('d').value.slice(0, 7), day: +q('d').value.slice(8) }); };
  const draw = () => {
    const c = CoCore.curOf(Store.D, F.w), inc = F.t === 'in', months = []; for (let i = 6; i > -24; i--) months.push(FinCore.addMonths(now().slice(0, 7), i)); if (!months.includes(F.m)) months.push(F.m);
    s.$('#p').innerHTML = `<div class="seg" role="group" aria-label="Вид">${[['out', 'Заплатить'], ['in', 'Получить']].map(([v, n]) => `<button type="button" data-side="${v}" aria-pressed="${v === F.t}">${n}</button>`).join('')}</div>
      <label>За что<input id="p-n" maxlength="200" autocomplete="off" placeholder="${inc ? 'Например, оплата от клиента' : 'Например, аренда офиса'}" value="${esc(F.n || '')}"></label><label>Сумма, ${esc(sign(c))}<input id="p-a" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.sum ?? sumText(F.a))}"></label>
      <div class="form-2">${pickBtn('p', inc ? 'От кого' : 'Кому', nameOf('party', F.p), 'Не указан')}${pickBtn('art', 'Статья', nameOf('art', F.art), 'Любая')}</div>${pickBtn('w', inc ? 'В кошелёк' : 'Из кошелька', nameOf('wallet', F.w), 'Выберите')}
      <div class="pair"><label>Как часто<select id="p-ev">${[1, 3, 12, 0].map(v => `<option value="${v}" ${v === (F.ev || 0) ? 'selected' : ''}>${CoCore.EVERY[v]}</option>`).join('')}</select></label>${F.ev ? `<label>День месяца<select id="p-day">${Array.from({ length: 31 }, (_, i) => `<option ${i + 1 === F.day ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>` : `<label>Дата<input type="date" id="p-d" min="2000-01-01" max="2099-12-31" value="${CoCore.dueDay(F, F.m)}"></label>`}</div>
      ${F.ev ? `<label>Начиная с<select id="p-m">${months.map(m => `<option value="${m}" ${m === F.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>` : ''}
      <label class="check"><input type="checkbox" id="p-bell" ${F.quiet ? '' : 'checked'}><span>Напоминать в Telegram<small>в 9 утра в этот день, если ещё не ${inc ? 'пришло' : 'оплачено'}</small></span></label>${x?.id ? `<label class="check"><input type="checkbox" id="p-off" ${F.off ? 'checked' : ''}><span>${inc ? 'Больше не ждём' : 'Больше не платим'}<small>останется в прошлых записях</small></span></label>` : ''}
      <p class="hint">Отметится само, когда появится ${inc ? 'приход от этого же контрагента' : 'расход этому же получателю'}${F.art ? ' по этой статье' : ''} ${F.ev ? 'в этом месяце' : 'на эту же сумму'}.</p>`;
    q('ev').onchange = () => { read(); draw(); q('ev').focus(); };
  };
  s.el.addEventListener('click', e => {
    const t = e.target.closest('[data-side]'); if (t) { read(); if (t.dataset.side !== F.t) { F.t = t.dataset.side; F.art = ''; draw(); s.$(`[data-side=${F.t}]`).focus(); } return; }
    const b = e.target.closest('[data-pick]'); if (!b) return; read(); const f = b.dataset.pick, set = v => { F[f] = v; draw(); };
    if (f === 'art') openPicker({ title: 'Статья', groups: artGroups(F.t, F.art), sel: F.art, none: 'Любая', onPick: set, onNew: n => quickNew('art', n, { t: F.t }, set) }); else openPicker({ title: f === 'p' ? 'Контрагент' : 'Кошелёк', groups: listOf(f === 'p' ? 'party' : 'wallet', F[f]), sel: F[f], none: f === 'p' ? 'Не указан' : '', onPick: set, onNew: n => f === 'p' ? quickNew('party', n, {}, set) : editRef('wallet', null, null, set) });
  });
  draw(); read(); const before = JSON.stringify(clean(F));
  s.$('#p-ok').onclick = async () => {
    if (q('d') && !FinCore.isDate(q('d').value)) { toast('Проверьте дату'); return q('d').focus(); }
    read(); const a = readSum(F.sum ?? sumText(F.a)); if (!F.n) { toast('Впишите, за что'); return q('n').focus(); } if (!a) { toast('Впишите сумму'); return q('a').focus(); } if (!F.w) return toast('Выберите кошелёк');
    const { sum, ...o } = F; if (o.t === 'out') delete o.t;
    if (await put([{ k: 'repeat', i, d: clean({ ...o, a }), ...(x?.id ? { r: x.r } : {}) }], x?.id ? 'Сохранено' : 'Добавлено', '')) { s.close(); done?.(i); }
  };
  if (x?.id) s.$('#p-del').onclick = async () => { if (await KuArcade.confirm('Записи об оплате останутся.', { title: `Удалить «${x.n}»?`, ok: 'Удалить', danger: true }) && await put([{ k: 'repeat', i: x.id, r: x.r, d: null }], 'Удалено', '')) s.close(); };
}
Acts.editRepeat = ({ id, t }) => !Store.edit ? id && Acts.dueOpen({ id, m: Store.D.repeat.get(id)?.m }) : editRepeat(id ? Store.D.repeat.get(id) : null, null, id ? null : { t: t || 'out' });
/** Оплатить: готовая запись, остаётся проверить сумму и дату. */
Acts.payDue = ({ id, m }) => { const r = Store.D.repeat.get(id); if (r) opForm({ t: PlanCore.side(r), d: now(), m, a: r.a, w: r.w, art: r.art, p: r.p, rep: id, per: m, n: '' }, true); };
Acts.skipDue = async ({ id, m }) => { const r = Store.D.repeat.get(id); if (r) await put([{ k: 'repeat', i: id, r: r.r, d: clean({ ...r, skip: [...(r.skip || []), m] }) }], r.ev ? `${monthName(m)} пропущен` : 'Убрано из календаря', '', () => [{ k: 'repeat', i: id, d: clean(r) }]); };
