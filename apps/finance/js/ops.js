'use strict';
/* Операции: лента по дням, поиск, отбор. Строки дорисовываются по мере прокрутки. */
const Ops = { f: { type: '', q: '' }, list: [], shown: 0, io: null, STEP: 80 };
/** Текст операции для поиска; считается один раз, пока данные не изменились. */
const searchText = (() => {
  let rev = -1, memo = new Map();
  return x => {
    if (rev !== Store.rev) { rev = Store.rev; memo = new Map(); }
    let s = memo.get(x.id);
    if (s === undefined) memo.set(x.id, s = [itemName(x), nameOf('kinds', x.k), walletName(x.w), nameOf('wallets', x.w2), nameOf('parties', x.p), x.n, fmt(x.a), fmt(x.a).replace(/\u00a0/g, ''), dateRu(x.d)].join(' ').toLowerCase().replace(/ё/g, 'е').replace(/\u00a0/g, ' '));
    return s;
  };
})();
/* Доход — это три вида записей: выплата, начисление, удержание */
const OPS_INC = [['inc', 'Все'], ['pay', 'Выплаты'], ['acc', 'Начисления'], ['hold', 'Удержания']], TYPE_TAB = { e: 'exp', i: 'pay', a: 'acc', h: 'hold' }, opsTab = () => OPS_INC.some(o => o[0] === Ops.f.type) ? 'inc' : Ops.f.type || '';
const opsTabs = () => seg('opsType', [['', 'Все'], ['exp', 'Расходы'], ['inc', 'Доходы'], ['mov', 'Переводы']], opsTab(), 'Вид операций'), opsSub = () => opsTab() === 'inc' ? seg('opsType', OPS_INC, Ops.f.type, 'Вид дохода') : '';
const PERIODS = { '': 'За всё время', month: 'Этот месяц', prev: 'Прошлый месяц', year: 'Этот год', own: 'Свой период' };
function periodOf(kind) {
  const t = FinCore.today(), m = t.slice(0, 7);
  return kind === 'month' ? [m + '-01', m + '-31'] : kind === 'prev' ? [FinCore.addMonths(m, -1) + '-01', FinCore.addMonths(m, -1) + '-31'] : kind === 'year' ? [m.slice(0, 4) + '-01-01', m.slice(0, 4) + '-12-31'] : ['', ''];
}
Pages.ops = {
  title: 'Операции',
  add: () => { const t = { inc: 'i', pay: 'i', acc: 'a', hold: 'h', mov: 'm' }[Ops.f.type] || 'e'; return [{ act: 'addTx', t, n: { e: 'Расход', i: 'Доход', m: 'Перевод', a: 'Начисление', h: 'Удержание' }[t] }]; },
  draw(main) {
    main.innerHTML = `<div class="ops"><div class="tools isle"><div class="tools-row"><label class="search">${ic('search')}<input id="ops-q" type="search" placeholder="Поиск: статья, сумма, примечание" aria-label="Поиск по операциям" autocomplete="off" value="${esc(Ops.f.q)}"></label>
      <button type="button" class="icon-btn boxed" data-act="opsFilter" aria-label="Отбор" title="Отбор">${ic('filter')}</button></div>
      <div id="ops-tabs">${opsTabs()}${opsSub()}</div>
      <div id="ops-chips"></div></div><p id="ops-sum" class="hint" role="status"></p><div id="ops-list"></div><div id="ops-end"></div></div>`;
    let t = 0; $('ops-q').oninput = e => { clearTimeout(t); t = setTimeout(() => { Ops.f.q = e.target.value; drawOps(); }, 120); };
    Ops.io?.disconnect(); Ops.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) moreOps(); }, { root: $('main'), rootMargin: '900px' });
    drawOps(); Ops.io.observe($('ops-end'));
  }
};
/** Что отобрано, кроме вида и поиска: [[подпись, поле]]. */
const opsChips = f => [[f.w !== undefined && f.w !== '' && walletName(f.w), 'w'], [f.k && nameOf('kinds', f.k), 'k'], [f.i && (f.il === 'srcs' ? refs().srcs.get(f.i) : refs().items.get(f.i) || refs().srcs.get(f.i))?.n, 'i'], [f.p && nameOf('parties', f.p), 'p'], [f.ps && f.pn, 'ps'],
  [(f.from || f.to) && (f.from && f.to && f.from.slice(0, 7) === f.to.slice(0, 7) && f.from.endsWith('-01') && f.to.endsWith('-31') ? monthName(f.from.slice(0, 7)) : `${f.from ? dateRu(f.from) : '…'} – ${f.to ? dateRu(f.to).replace(/^31(\.(02|04|06|09|11)\.)/, (m, r) => '30' + r) : '…'}`), 'from']].filter(c => c[0]);
function drawOps() {
  if (Desk.on) return refresh();
  const f = Ops.f, D = Store.data; Ops.list = FinCore.filter(D.tx, f, searchText);
  const s = FinCore.totals(Ops.list), of = t => Ops.list.reduce((a, x) => x.t === t ? a + x.a : a, 0), acc = of('a'), hold = of('h');
  $('ops-sum').textContent = opsWord(Ops.list.length) + (s.exp ? ` · расходы ${fmtShort(s.exp)}` : '') + (s.inc ? ` · ${acc || hold ? 'выплачено' : 'доходы'} ${fmtShort(s.inc)}` : '') + (acc ? ` · начислено ${fmtShort(acc)}` : '') + (hold ? ` · удержано ${fmtShort(hold)}` : '');
  const chips = opsChips(f);
  $('ops-chips').innerHTML = chips.length ? `<div class="chips">${chips.map(([n, k]) => `<button type="button" class="chip on" data-act="opsDrop" data-k="${k}" aria-label="Убрать отбор: ${esc(n)}">${esc(n)}${ic('close')}</button>`).join('')}<button type="button" class="link" data-act="opsReset">Сбросить</button></div>` : '';
  $('ops-list').innerHTML = Ops.list.length ? '' : `<p class="empty">${D.tx.length ? 'Под отбор ничего не подошло' : 'Операций пока нет — нажмите «+»'}</p>`;
  Ops.shown = 0; Ops.day = ''; moreOps();
}
function moreOps() {
  const box = $('ops-list'); if (!box || Ops.shown >= Ops.list.length) return;
  const now = FinCore.today(); let end = Math.min(Ops.list.length, Ops.shown + Ops.STEP);
  while (end < Ops.list.length && Ops.list[end].d === Ops.list[end - 1].d) end++;            // день не рвём
  let h = '', i = Ops.shown;
  while (i < end) {
    const d = Ops.list[i].d, from = i; let exp = 0, inc = 0;
    while (i < end && Ops.list[i].d === d) { const x = Ops.list[i++]; if (x.t === 'e') exp += x.a; else if (x.t === 'i') inc += x.a; }
    h += `<section class="day"><h3><span>${FinCore.dayName(d, now)}</span><span class="sum">${[inc ? '+' + fmtShort(inc) : '', exp ? '−' + fmtShort(exp) : ''].filter(Boolean).map(s => `<span>${s}</span>`).join('')}</span></h3><div class="isle">${Ops.list.slice(from, i).map(x => txRow(x)).join('')}</div></section>`;
  }
  Ops.shown = end; box.insertAdjacentHTML('beforeend', h);
  if (Ops.io && end < Ops.list.length) { Ops.io.unobserve($('ops-end')); Ops.io.observe($('ops-end')); }      // конец всё ещё виден — просим следующую порцию
}
/** Открыть ленту с отбором: { t, w, k, i, l — список статьи, p, m — месяц или год }. */
Acts.openOps = d => {
  Ops.f = { type: d.t || '', q: '', w: d.w || '', k: d.k || '', i: d.i || '', il: d.l || (d.k || d.t === 'exp' ? 'items' : d.t && d.t !== 'mov' ? 'srcs' : ''), p: d.p || '', from: d.m ? d.m + (d.m.length === 4 ? '-01-01' : '-01') : '', to: d.m ? d.m + (d.m.length === 4 ? '-12-31' : '-31') : '' };
  Grid.reset('ops'); go('ops');
};
/* Свайп по ленте: влево — следующая вкладка, вправо — предыдущая. Лента идёт за пальцем; у крайней вкладки упирается.
   От самого края экрана не начинаем: там системный жест «назад». Вбок листает только он: .ops — touch-action: pan-y */
{
  const TABS = ['', 'exp', 'inc', 'mov'], main = $('main'), next = dx => TABS[TABS.indexOf(opsTab()) + (dx < 0 ? 1 : -1)];
  let s = null; const shift = x => { const l = $('ops-list'); if (l) l.style.transform = x ? `translateX(${x}px)` : ''; };
  main.addEventListener('pointerdown', e => {
    if (s || !e.isPrimary) { if (s) { s = null; shift(0); } return; }                  // второй палец — это уже не свайп
    if (e.pointerType !== 'touch' || Desk.on || pageNow() !== Pages.ops || sheets.length || e.clientX < 24 || e.clientX > innerWidth - 24 || e.target.closest('input,select')) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false };
  });
  main.addEventListener('pointermove', e => {
    if (e.pointerId !== s?.id) return; const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) s = null; else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) s.on = true; }
    if (s?.on) shift(Math.round(next(dx) === undefined ? dx / 6 : dx * .6));
  });
  const end = e => {
    if (e.pointerId !== s?.id) return; const g = s, dx = e.clientX - g.x, to = next(dx); s = null; shift(0);
    if (!g.on || e.type !== 'pointerup' || to === undefined || Math.abs(dx) < (e.timeStamp - g.t < 300 ? 40 : 80)) return;
    Acts.opsType({ v: to }); main.scrollTop = 0;
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) $('ops-list').animate([{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  };
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, end);
}
Acts.opsType = d => { const was = opsTab(); Ops.f.type = d.v; if (was === 'inc' && opsTab() !== 'inc') { Ops.f.ps = ''; if (Ops.f.il === 'srcs') Ops.f.i = ''; if (Desk.on) Ops.f.p = ''; } const t = $('ops-tabs'), on = t?.contains(document.activeElement); if (t) t.innerHTML = opsTabs() + opsSub(); if (on) [...t.querySelectorAll('button')].filter(b => b.dataset.v === d.v).at(-1)?.focus({ preventScroll: true }); drawOps(); drawFab(); };
Acts.opsDrop = d => { Ops.f[d.k] = ''; if (d.k === 'from') Ops.f.to = ''; drawOps(); };
Acts.opsReset = () => { Ops.f = { type: Ops.f.type, q: Ops.f.q }; drawOps(); };
Acts.opsFilter = () => {
  const f = { ...Ops.f }, opts = (list, sel, all) => `<option value="">${all}</option>` + visible(list, sel).map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.n)}</option>`).join('');
  const kind = Object.keys(PERIODS).find(k => k !== 'own' && periodOf(k)[0] === (f.from || '') && periodOf(k)[1] === (f.to || '')) ?? 'own';
  const s = openSheet({ title: 'Отбор', focus: 'select', body: `<div class="form">
    <label>Период<select id="f-per">${Object.entries(PERIODS).map(([k, n]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div class="pair" id="f-own" ${kind === 'own' ? '' : 'hidden'}><label>С<input type="date" id="f-from" value="${f.from || ''}"></label><label>По<input type="date" id="f-to" value="${FinCore.isDate(f.to) ? f.to : ''}"></label></div>
    <label>Кошелёк<select id="f-w">${opts('wallets', f.w, 'Все кошельки')}</select></label>
    <label>Вид расхода<select id="f-k">${opts('kinds', f.k, 'Все виды')}</select></label>
    <label>Статья<select id="f-i"></select></label>
    <label>Контрагент<select id="f-p">${opts('parties', f.p, 'Все контрагенты')}</select></label></div>`,
    foot: '<button type="button" class="btn" id="f-clear">Сбросить</button><button type="button" class="btn main" id="f-ok">Показать</button>' });
  const items = () => { const k = s.$('#f-k').value, li = visible('items', f.i).filter(x => !k || x.k === k), o = (l, il) => l.map(x => `<option value="${il}/${esc(x.id)}" ${x.id === f.i && (f.il || il) === il ? 'selected' : ''}>${esc(x.n)}</option>`).join('');
    s.$('#f-i').innerHTML = `<option value="">Все статьи</option><optgroup label="Расходы">${o(li, 'items')}</optgroup>` + (k ? '' : `<optgroup label="Доходы">${o(visible('srcs', f.i), 'srcs')}</optgroup>`); };
  items(); s.$('#f-k').onchange = items;
  s.$('#f-per').onchange = e => { s.$('#f-own').hidden = e.target.value !== 'own'; };
  s.$('#f-clear').onclick = () => { s.close(); Acts.opsReset(); };
  s.$('#f-ok').onclick = () => {
    const per = s.$('#f-per').value; [f.from, f.to] = per === 'own' ? [s.$('#f-from').value, s.$('#f-to').value] : periodOf(per);
    if (f.from && f.to && f.from > f.to) [f.from, f.to] = [f.to, f.from];
    for (const k of ['w', 'k', 'p']) f[k] = s.$('#f-' + k).value; const it = s.$('#f-i').value, n = it.indexOf('/'); f.i = it.slice(n + 1); f.il = it.slice(0, Math.max(0, n));
    Ops.f = f; s.close(); drawOps();
  };
};
