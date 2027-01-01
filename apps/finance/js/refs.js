'use strict';
/* «Ещё» и справочники: добавить, переименовать, скрыть; у кошелька — сальдо, у вида расхода — лимит. */
const LIST_INFO = {
  wallets: { n: 'Кошельки', one2: 'Кошелёк', one: 'кошелёк', add: 'Новый кошелёк', ic: 'wallet' }, kinds: { n: 'Виды и статьи расходов', one2: 'Вид расхода', one: 'вид расхода', add: 'Новый вид расхода', ic: 'tag' },
  items: { n: 'Статьи расходов', one2: 'Статья', one: 'статью расхода', add: 'Новая статья расхода' }, srcs: { n: 'Статьи доходов', one2: 'Статья дохода', one: 'статью дохода', add: 'Новая статья дохода', ic: 'income' },
  parties: { n: 'Контрагенты', one2: 'Контрагент', one: 'контрагента', add: 'Новый контрагент', ic: 'people' }, pkinds: { n: 'Виды контрагентов', one2: 'Вид контрагента', one: 'вид контрагента', add: 'Новый вид контрагента', ic: 'list' },
  pcats: { n: 'Продукты и категории', one2: 'Категория', one: 'категорию', add: 'Новая категория' }, prods: { n: 'Продукты', one2: 'Продукт', one: 'продукт', add: 'Новый продукт' }
};
Pages.more = {
  title: 'Ещё',
  draw(main) {
    const row = (page, arg, icon, n, sub) => `<button type="button" class="row nav-row" data-act="go" data-page="${page}" data-arg="${arg}">${ic(icon)}<span><b>${n}</b><small>${sub}</small></span>${ic('next')}</button>`;
    const tile = (page, icon, n, sub, hot) => `<button type="button" class="card tile" data-act="go" data-page="${page}">${ic(icon)}<b>${n}</b><small class="${hot ? 'bad' : ''}">${sub}</small></button>`;
    const c = l => Store.data.ref[l].filter(x => !x.off).length, open = Store.data.buys.filter(x => x.s === 'o').length, alarms = autoAlarms().length, seen = Store.data.views.rows.length;
    main.innerHTML = `<div class="narrow"><div class="tiles">${tile('plans', 'calendar', 'Платёжный календарь', plansLine().text, plansLine().late)}${tile('buys', 'cart', 'Закупки', open ? `Купить: ${open}` : 'Список покупок')}${tile('auto', 'car', 'Авто', alarms ? `Пора по пробегу: ${alarms}` : 'Пробег, напоминания', alarms)}${seen || Visits.mine ? tile('views', 'eye', Visits.mine ? 'Просмотры и заявки' : 'Просмотры резюме', Visits.fresh ? `Новых заявок: ${Visits.fresh}` : Visits.mine ? 'Резюме и визитка' : seen.toLocaleString('ru-RU') + ' в журнале', Visits.fresh) : ''}${tile('data', 'save', 'Данные', 'Импорт, копия, облако')}</div>
    <section class="card"><h3>Справочники</h3><div class="rows">${['wallets', 'kinds', 'srcs', 'parties', 'pkinds'].map(l => row('list', l, LIST_INFO[l].ic, LIST_INFO[l].n, l === 'kinds' ? `${c('kinds')} ${plural(c('kinds'), 'вид', 'вида', 'видов')}, ${c('items')} ${plural(c('items'), 'статья', 'статьи', 'статей')}` : `${c(l)} в списке`)).join('')}</div></section>
    <section class="card"><h3>В новой записи сразу выбрано</h3><label class="row"><span>Кошелёк</span><select id="def-w">${visible('wallets').map(w => `<option value="${esc(w.id)}" ${w === defOf('wallets') ? 'selected' : ''}>${esc(w.n)}</option>`).join('')}</select></label>
      <label class="row"><span>Статья расхода</span><select id="def-i"><option value="">Не выбирать</option>${defItems()}</select></label></section>
    <section class="card"><button type="button" class="row nav-row" data-act="theme">${ic('theme')}<span><b>Тема</b><small>${KuTheme.list.find(t => t.id === KuTheme.get()).name}</small></span>${ic('next')}</button></section>
    <section class="card"><label class="row"><span>Валюта в подписях</span><select id="cur">${['сом', '₽', '₸', '$', '€'].map(v => `<option ${v === cur() ? 'selected' : ''}>${v}</option>`).join('')}</select></label></section></div>`;
    $('cur').onchange = e => { if (Store.change(D => { D.ref.cur = e.target.value; })) toast('Валюта: ' + cur()); };
    for (const [q, l] of [['def-w', 'wallets'], ['def-i', 'items']]) $(q).onchange = e => setDefault(l, e.target.value);
  }
};
const setDefault = (l, id) => { if (Store.change(D => markDef(D, l, id))) toast(id ? 'По умолчанию: ' + nameOf(l, id) : 'Статья выбираться не будет'); };
/** Статьи расходов для списка выбора, по видам. */
function defItems() {
  const now = defOf('items'), items = visible('items'), kinds = visible('kinds'), o = l => l.map(x => `<option value="${esc(x.id)}" ${x === now ? 'selected' : ''}>${esc(x.n)}</option>`).join(''), loose = items.filter(x => !kinds.some(k => k.id === x.k));
  return kinds.map(k => { const l = items.filter(x => x.k === k.id); return l.length ? `<optgroup label="${esc(k.n)}">${o(l)}</optgroup>` : ''; }).join('') + (loose.length ? `<optgroup label="Без вида">${o(loose)}</optgroup>` : '');
}
/** Сколько операций ссылается на запись. */
function usage() {
  if (usage.rev === Store.rev) return usage.map;
  const m = new Map(), add = (l, id) => { if (id) m.set(l + id, (m.get(l + id) || 0) + 1); };
  for (const x of Store.data.tx) { add('wallets', x.w); add('wallets', x.w2); add('kinds', x.k); add(x.t === 'e' ? 'items' : 'srcs', x.i); add('parties', x.p); }
  for (const x of Store.data.ref.parties) add('pkinds', x.k);
  for (const x of Store.data.buys) add('prods', x.p);
  for (const x of Store.data.ref.prods) add('pcats', x.k);
  for (const x of Store.data.plans) { add('wallets', x.w); add('kinds', x.k); add(x.t === 'in' ? 'srcs' : 'items', x.i); add('parties', x.p); }
  usage.rev = Store.rev; return (usage.map = m);
}
const CHILD = { kinds: 'items', pcats: 'prods' };
Pages.list = {
  get title() { return Desk.on ? 'Справочники' : LIST_INFO[pageArg || 'wallets'].n; }, tab: 'more', get up() { return pageArg === 'pcats' ? 'buys' : 'more'; },
  add: () => (CHILD[pageArg] ? [CHILD[pageArg], pageArg] : [pageArg]).map(l => ({ act: 'addRef', l, n: LIST_INFO[l].one2, ic: LIST_INFO[l].ic || 'plus' })),
  draw(main) {
    const l = pageArg, U = usage(), D = Store.data, sort = a => [...a].sort((x, y) => (x.off || 0) - (y.off || 0) || x.n.localeCompare(y.n, 'ru')), bal = l === 'wallets' ? FinCore.balances(D) : null;
    const row = (list, x) => { const n = U.get(list + x.id) || 0, sub = [x.off && 'скрыт', x.def && 'по умолчанию', x.b && `лимит ${fmtShort(x.b)} в месяц`, list === 'srcs' && FinCore.TYPES[x.t], list === 'parties' && nameOf('pkinds', x.k), list === 'pkinds' || list === 'pcats' ? `${n} в списке` : list === 'prods' ? (n ? `закупок: ${n}` : '') : opsWord(n)].filter(Boolean).join(' · ');
      return `<button type="button" class="row ref ${x.off ? 'off' : ''}" data-act="${['pkinds', 'pcats'].includes(list) ? 'editRef' : 'openRef'}" data-l="${list}" data-id="${esc(x.id)}"><span><b>${esc(x.n)}</b><small>${esc(sub)}</small></span>${bal ? `<span class="sum ${bal.get(x.id) < 0 ? 'bad' : ''}">${fmt(bal.get(x.id) || 0)}</span>` : ''}</button>`; };
    let h;
    const kid = CHILD[l];
    if (kid) {
      const loose = D.ref[kid].filter(x => !refs()[l].has(x.k));
      h = sort(D.ref[l]).map(k => `<section class="card">${row(l, k)}<div class="sub rows">${sort(D.ref[kid].filter(x => x.k === k.id)).map(x => row(kid, x)).join('')}<button type="button" class="link" data-act="addRef" data-l="${kid}" data-k="${esc(k.id)}">${kid === 'items' ? 'Добавить статью' : 'Добавить продукт'}</button></div></section>`).join('') + (loose.length ? `<section class="card"><h3>${l === 'kinds' ? 'Без вида' : 'Без категории'}</h3><div class="rows">${loose.map(x => row(kid, x)).join('')}</div></section>` : '');
    } else h = D.ref[l].length ? `<section class="card"><div class="rows">${sort(D.ref[l]).map(x => row(l, x)).join('')}</div></section>` : '';
    main.innerHTML = `<div class="narrow">${h || '<section class="card"><p class="empty">Список пуст</p></section>'}${bal && Store.shown.off ? '<p class="hint">Скрытые кошельки видны только здесь. Чтобы вернуть, откройте кошелёк → «Изменить» и снимите отметку.</p>' : ''}</div>`;
  }
};
Acts.addRef = d => editRef(d.l, null, { n: '', k: d.k || '' });
Acts.editRef = d => editRef(d.l, d.id);
/** Окно записи справочника. id пустой — новая с заготовкой preset; done(id) — после сохранения. */
function editRef(l, id, preset = {}, done) {
  const x = id ? refs()[l].get(id) : preset, I = LIST_INFO[l], n = id ? usage().get(l + id) || 0 : 0; if (!x) return;
  const opt = (list, sel, none) => (none ? `<option value="">${none}</option>` : '') + visible(list, sel).map(o => `<option value="${esc(o.id)}" ${o.id === sel ? 'selected' : ''}>${esc(o.n)}</option>`).join('');
  const kid = CHILD[l], up = FinCore.NEST[l], nested = kid && id ? Store.data.ref[kid].filter(i => i.k === id).length : 0;
  const s = openSheet({ title: id ? 'Изменить ' + I.one : I.add, cls: 'small', focus: '#r-n', body: `<form class="form"><label>Название<input id="r-n" maxlength="80" autocomplete="off" value="${esc(x.n || '')}"></label>
    ${up ? `<label>${l === 'items' ? 'Вид расхода' : 'Категория'}<select id="r-k">${opt(up, x.k, l === 'items' ? 'Без вида' : 'Без категории')}</select></label>` : ''}${l === 'parties' ? `<label>Вид контрагента<select id="r-k">${opt('pkinds', x.k, 'Не указан')}</select></label>` : ''}
    ${l === 'srcs' ? `<label>Вид операции<select id="r-t">${[['i', 'Выплата'], ['a', 'Начисление'], ['h', 'Удержание']].map(([v, t]) => `<option value="${v}" ${v === (x.t || 'i') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    ${l === 'items' || l === 'srcs' ? `<label>Раздел в отчёте о движении денег<select id="r-cf"><option value="">Определить по названию</option>${Object.entries(PlanCore.FLOWS).map(([v, t]) => `<option value="${v}" ${v === x.cf ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    ${l === 'kinds' ? `<label>Лимит в месяц, ${esc(cur())}<input id="r-b" inputmode="decimal" autocomplete="off" placeholder="Без лимита" value="${x.b ? fmtShort(x.b) : ''}"></label>` : ''}
    ${l === 'wallets' ? `<label>Сальдо на начало учёта, ${esc(cur())}<input id="r-open" inputmode="text" autocomplete="off" placeholder="0" value="${x.open ? fmtShort(x.open) : ''}"></label><label class="check"><input type="checkbox" id="r-def" ${x.def ? 'checked' : ''}>Выбирать по умолчанию</label>` : ''}${l === 'items' ? `<label class="check"><input type="checkbox" id="r-def" ${x.def ? 'checked' : ''}>Выбирать по умолчанию</label>` : ''}
    ${id ? `<label class="check"><input type="checkbox" id="r-off" ${x.off ? 'checked' : ''}>${l === 'wallets' ? 'Скрыть везде: остаток и операции уйдут с главной и из отчётов. Записи останутся' : 'Скрыть из выбора (записи останутся)'}</label>` : ''}<button hidden></button></form>`,
    foot: (id ? `<button type="button" class="btn danger" id="r-del" ${n || nested ? 'disabled' : ''}>Удалить</button>` : '') + '<button type="button" class="btn main" id="r-ok">Сохранить</button>' + (id && (n || nested) ? '<p class="hint">Удалить нельзя: запись используется. Её можно скрыть.</p>' : '') });
  const was = !!x.off, v = q => s.$(q)?.value.trim() ?? '', save = () => {
    const name = v('#r-n'), money = q => v(q) ? FinCore.parseMoney(v(q)) : 0, b = money('#r-b'), open = money('#r-open');
    if (!name) { toast('Введите название'); return s.$('#r-n').focus(); }
    const k = s.$('#r-k') ? v('#r-k') : undefined;
    if (Store.data.ref[l].some(o => o.id !== id && FinCore.norm(o.n) === FinCore.norm(name) && (!up || (o.k || '') === k))) return toast('Такое название уже есть');
    if (b === null || b < 0 || open === null) return toast('Сумма не распознана');
    const nid = id || FinCore.newId();
    if (!Store.change(D => {
      let o = D.ref[l].find(o => o.id === id); if (!o) D.ref[l].push(o = { id: nid });
      o.n = name; const put = (f, val) => { if (val) o[f] = val; else delete o[f]; };
      if (k !== undefined) { if (l === 'items' && id && k !== (o.k || '')) for (let i = 0; i < D.tx.length; i++) if (D.tx[i].t === 'e' && D.tx[i].i === id) D.tx[i] = { ...D.tx[i], k }; put('k', k); }      // статья переехала — операции за ней
      if (l === 'srcs') o.t = v('#r-t'); if (s.$('#r-cf')) put('cf', v('#r-cf')); if (l === 'kinds') put('b', b);
      if (l === 'wallets') put('open', open);
      if (id) put('off', s.$('#r-off').checked ? 1 : 0);
      if (s.$('#r-def')) { if (s.$('#r-def').checked) markDef(D, l, nid); else delete o.def; }
    })) return;
    const hid = l === 'wallets' && !was && refs().wallets.get(nid)?.off; if (hid) walletHidden(nid); s.close(); refresh(); if (done) done(nid); else toast(hid ? `«${name}» скрыт везде, записи целы` : 'Сохранено');
  };
  s.$('#r-ok').onclick = save; s.$('form').onsubmit = e => { e.preventDefault(); save(); };
  if (id) s.$('#r-del').onclick = () => {
    const at = Store.data.ref[l].findIndex(o => o.id === id), copy = { ...x };
    if (!Store.change(D => { D.ref[l].splice(at, 1); })) return;
    s.close(); refresh(); toast(`«${copy.n}» удалено`, 'Отменить', () => { if (Store.change(D => { D.ref[l].splice(at, 0, copy); })) refresh(); });
  };
}
