'use strict';
/* Закупки: что купить и что куплено. План (количество и цена) и факт хранятся отдельно; продукты — справочник по категориям. */
const Buys = { tab: 'o' };
const qty = n => String(n).replace('.', ',');
const BUY_ST = { o: 'Открыт', d: 'Выполнен', x: 'Отменён' };
Pages.buys = {
  title: 'Закупки', tab: 'more', up: 'more',
  head: () => `<button type="button" class="icon-btn boxed" data-act="addBuy" aria-label="Новая закупка">${ic('plus')}</button>`,
  draw(main) {
    const D = Store.data, open = D.buys.filter(x => x.s === 'o'), past = D.buys.filter(x => x.s !== 'o'), list = Buys.tab === 'o' ? open : past, day = x => (x.s === 'd' && x.d2) || x.d;
    const sum = l => l.reduce((s, x) => s + (x.s === 'x' ? 0 : FinCore.buySum(x)), 0), groups = new Map();
    // открытые — по категориям, как ходят по магазину; прошлые — по месяцам, новые сверху
    for (const x of [...list].sort((a, b) => Buys.tab === 'o' ? nameOf('prods', a.p).localeCompare(nameOf('prods', b.p), 'ru') : day(a) < day(b) ? 1 : -1)) {
      const g = Buys.tab === 'o' ? nameOf('pcats', refs().prods.get(x.p)?.k) || 'Без категории' : monthName(day(x).slice(0, 7)); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x);
    }
    const row = x => { const q = x.s === 'd' ? x.q2 ?? x.q : x.q, a = x.s === 'd' ? x.a2 ?? x.a : x.a, sub = [x.s === 'x' && 'отменена', a ? `${qty(q)} × ${fmtShort(a)}` : `${qty(q)} шт. без цены`, dateRu(day(x)), x.n].filter(Boolean).join(' · ');
      return `<div class="buy ${x.s === 'x' ? 'off' : ''}">${x.s === 'o' ? `<button type="button" class="tick" data-act="buyDone" data-id="${esc(x.id)}" aria-label="Куплено: ${esc(nameOf('prods', x.p))}">${ic('check')}</button>` : ''}<button type="button" class="tx" data-act="editBuy" data-id="${esc(x.id)}"><span class="tx-main"><b>${esc(nameOf('prods', x.p))}</b><small>${esc(sub)}</small></span><span class="sum">${a ? fmt(FinCore.buySum(x)) : ''}</span></button></div>`; };
    const keys = [...groups.keys()]; if (Buys.tab === 'o') keys.sort((a, b) => a.localeCompare(b, 'ru'));
    main.innerHTML = `<div class="narrow">${seg('buyTab', [['o', `Купить${open.length ? ' · ' + open.length : ''}`], ['d', `Прошлые${past.length ? ' · ' + past.length : ''}`]], Buys.tab, 'Какие закупки показать')}
      ${list.length ? `<p class="hint buys-sum">${Buys.tab === 'o' ? 'По плану' : 'Потрачено'}: ${fmt(sum(list))} ${esc(cur())}</p>` : ''}
      ${keys.map(g => `<section class="card"><h3>${esc(g)}</h3><div class="rows">${groups.get(g).map(row).join('')}</div></section>`).join('') || `<section class="card"><p class="empty">${Buys.tab === 'o' ? 'Покупать нечего. Добавьте продукт — он останется в списке, пока не отметите покупку' : 'Прошлых закупок нет'}</p></section>`}
      <section class="card"><div class="rows"><button type="button" class="row nav-row" data-act="go" data-page="list" data-arg="pcats">${ic('tag')}<span><b>Продукты и категории</b><small>${prodCount()}</small></span>${ic('next')}</button></div></section>
      <button type="button" class="btn" data-act="addBuy">${ic('plus')}Новая закупка</button></div>`;
  }
};
const prodCount = () => { const p = Store.data.ref.prods.filter(x => !x.off).length, c = Store.data.ref.pcats.filter(x => !x.off).length; return `${p} ${plural(p, 'продукт', 'продукта', 'продуктов')}, ${c} ${plural(c, 'категория', 'категории', 'категорий')}`; };
Acts.buyTab = d => { Buys.tab = d.v; refresh(); };
Acts.addBuy = () => buySheet(null);
Acts.editBuy = d => { const x = Store.data.buys.find(x => x.id === d.id); if (x) buySheet(x); };
/** Заменить, добавить (from пуст) или убрать (to пуст) закупку. */
const putBuy = (from, to) => Store.change(D => {
  const i = from ? D.buys.findIndex(x => x.id === from.id) : -1; if (from && i < 0) return;
  if (!from) { D.buys.push(to); D.ref.dead = D.ref.dead.filter(id => id !== to.id); } else if (to) D.buys[i] = to; else { D.buys.splice(i, 1); if (/^B/.test(from.id)) D.ref.dead.push(from.id); }
  D.buys.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
});
Acts.buyDone = d => {
  const x = Store.data.buys.find(x => x.id === d.id); if (!x) return;
  const y = { ...x, s: 'd', d2: FinCore.today(), q2: x.q, a2: x.a };
  if (putBuy(x, y)) { refresh(); toast(`Куплено: ${nameOf('prods', x.p)}`, 'Отменить', () => { if (putBuy(y, x)) refresh(); }); }
};
function buySheet(x) {
  const v = x ? { ...x } : { s: 'o', d: FinCore.today(), p: '', q: 1, a: 0, n: '' }, price = a => a ? fmtShort(a).replace(/\u00a0/g, '') : '';
  const pair = (q, a, i) => `<div class="pair"><label>Количество<input id="b-q${i}" inputmode="decimal" autocomplete="off" value="${qty(q)}"></label><label>Цена, ${esc(cur())}<input id="b-a${i}" inputmode="decimal" autocomplete="off" placeholder="0" value="${price(a)}"></label></div>`;
  const s = openSheet({ title: x ? 'Изменить закупку' : 'Новая закупка', cls: 'small', focus: '#b-p', body: `<form class="form"><div class="fld"><span class="lbl">Продукт</span><button type="button" class="field-btn" id="b-p"></button></div>
    ${pair(v.q, v.a, '')}<label>Когда нужно<input type="date" id="b-d" value="${v.d}"></label>
    <label>Статус<select id="b-s">${Object.entries(BUY_ST).map(([k, n]) => `<option value="${k}" ${k === v.s ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div class="form" id="b-fact"><h4>Куплено на самом деле</h4>${pair(v.q2 ?? v.q, v.a2 ?? v.a, 2)}<label>Дата покупки<input type="date" id="b-d2" value="${v.d2 || FinCore.today()}"></label></div>
    <label>Примечание<input id="b-n" maxlength="300" autocomplete="off" value="${esc(v.n)}"></label><p class="hint" id="b-sum" role="status"></p><button hidden></button></form>`,
    foot: (x ? '<button type="button" class="btn danger" id="b-del">Удалить</button>' : '') + '<button type="button" class="btn main" id="b-ok">Сохранить</button>' });
  const $$ = q => s.$(q), money = q => $$(q).value.trim() ? FinCore.parseMoney($$(q).value) : 0;
  const prod = () => { $$('#b-p').innerHTML = `<span>${esc(nameOf('prods', v.p) || 'Выберите продукт')}</span>${ic('down')}`; };
  const read = () => {
    const y = { id: x ? x.id : FinCore.newId(), s: $$('#b-s').value, d: $$('#b-d').value, p: v.p, q: FinCore.parseQty($$('#b-q').value), a: money('#b-a'), n: $$('#b-n').value.trim() };
    if (y.s === 'd') Object.assign(y, { d2: $$('#b-d2').value, q2: FinCore.parseQty($$('#b-q2').value), a2: money('#b-a2') });
    return y;
  };
  const show = () => { const y = read(), done = y.s === 'd', a = FinCore.buySum(y); $$('#b-fact').hidden = !done; $$('#b-sum').textContent = Number.isFinite(a) && a > 0 ? `${done ? 'Потрачено' : 'Сумма'}: ${fmt(a)} ${cur()}` : ''; };
  // выбрали «Выполнен» — факт начинается с плана
  $$('#b-s').onchange = () => { if ($$('#b-s').value === 'd' && v.s !== 'd') { $$('#b-q2').value = $$('#b-q').value; $$('#b-a2').value = $$('#b-a').value; } show(); };
  $$('form').oninput = show; prod(); show();
  $$('#b-p').onclick = () => {
    const all = visible('prods', v.p), cats = visible('pcats');
    openPicker({ title: 'Продукт', sel: v.p, groups: [...cats.map(k => ({ head: { n: k.n }, list: all.filter(p => p.k === k.id) })), { head: cats.length ? { n: 'Без категории' } : null, list: all.filter(p => !cats.some(k => k.id === p.k)) }],
      onPick: id => { v.p = id; prod(); }, onNew: n => editRef('prods', null, { n }, id => { v.p = id; prod(); }) });
  };
  const save = () => {
    const y = read(), bad = !y.p ? 'Выберите продукт' : !y.q || y.s === 'd' && !y.q2 ? 'Введите количество' : y.a === null || y.a < 0 || y.a2 === null || y.a2 < 0 ? 'Цена не распознана' : !FinCore.isDate(y.d) || y.s === 'd' && !FinCore.isDate(y.d2) ? 'Укажите дату' : '';
    if (bad) return toast(bad);
    if (putBuy(x, y)) { s.close(); if (!x) Buys.tab = y.s === 'o' ? 'o' : 'd'; refresh(); toast('Сохранено'); }
  };
  $$('#b-ok').onclick = save; $$('form').onsubmit = e => { e.preventDefault(); save(); };
  if (x) $$('#b-del').onclick = () => { if (putBuy(x, null)) { s.close(); refresh(); toast('Закупка удалена', 'Отменить', () => { if (putBuy(null, x)) refresh(); }); } };
}
