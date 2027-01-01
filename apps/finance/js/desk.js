'use strict';
/* Экраны для компьютера: те же данные и действия, что на телефоне, но списки — таблицами (js/table.js), а Обзор и Отчёты — на всю ширину. */
(() => {
  const D = () => Store.data, sumOf = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0), fold = (n, v, cls = '') => `${n} <b class="${cls}">${v}</b>`, one = (list, id) => refs()[list].get(id);
  const optsOf = (list, k, sub) => y => visible(list, y[k]).map(x => ({ id: x.id, n: x.n, sub: sub?.(x) }));
  const neu = list => (n, y, done) => editRef(list, null, { n, k: list === 'items' ? y.k : '', t: y.t }, done);
  const page = (name, draw) => { const was = Pages[name].phone = Pages[name].draw; Pages[name].draw = main => Desk.on && !(Store.empty && name === 'home') ? draw(main) : was(main); };
  /** Действие «добавить» на компьютере ставит на строку добавления, если таблица на экране; иначе — обычное окно. */
  const toRow = (act, id, preset) => { const was = Acts[act]; Acts[act] = d => { const g = Desk.on && Grid.of(typeof id === 'function' ? id(d) : id); if (g) g.add(preset?.(d) || {}); else was(d); }; };
  const undoable = (put, was, text) => { if (!put(was, null)) return; refresh(); toast(text, 'Отменить', () => { if (put(null, was)) refresh(); }); };

  /* ── Операции ── */
  const defWallet = () => defOf('wallets')?.id || '', CLS = { e: 'exp', i: 'paid', a: 'acc', h: 'hold', m: 'soft' };
  const OPS = [
    { k: 'd', n: 'Дата', t: 'date', get: x => x.d, set: (y, v, fresh) => { if (fresh && y.m === y.d.slice(0, 7)) y.m = v.slice(0, 7); y.d = v; } },
    { k: 't', n: 'Тип', t: 'pick', fit: 1, get: x => x.t, show: x => FinCore.TYPES[x.t], pad: 17, html: x => `<i class="key ${CLS[x.t]}"></i>${FinCore.TYPES[x.t]}`, opts: () => Object.entries(FinCore.TYPES).map(([id, n]) => ({ id, n })),
      set: (y, v) => { if ((v === 'e') !== (y.t === 'e') || v === 'm' || y.t === 'm') { y.i = ''; y.k = ''; } y.t = v; if (v === 'm') { y.p = ''; y.m = ''; if (y.w2 === y.w) y.w2 = ''; } else y.w2 = ''; if (v === 'e') y.m = ''; else if (v !== 'm') y.m = y.m || y.d.slice(0, 7); y.w = 'ah'.includes(v) ? '' : y.w || defWallet(); } },
    { k: 'i', n: 'Статья', t: 'pick', by: y => y.t, get: x => x.i, show: x => x.t === 'e' ? nameOf('items', x.i) : x.t === 'm' ? '' : nameOf('srcs', x.i), none: 'Без статьи', can: x => x.t !== 'm',
      opts: y => y.t === 'e' ? optsOf('items', 'i', x => nameOf('kinds', x.k))(y) : visible('srcs', y.i).sort((a, b) => (b.t === y.t) - (a.t === y.t)).map(x => ({ id: x.id, n: x.n, sub: FinCore.TYPES[x.t] })),
      neu: (n, y, done) => neu(y.t === 'e' ? 'items' : 'srcs')(n, y, done), set: (y, v, fresh) => { y.i = v; if (y.t === 'e') y.k = v ? one('items', v)?.k || '' : fresh ? '' : y.k; else if (fresh && v) y.t = one('srcs', v)?.t || y.t; if ('ah'.includes(y.t)) y.w = ''; } },
    { k: 'k', n: 'Вид расхода', t: 'pick', get: x => x.k, show: x => nameOf('kinds', x.k), none: 'Без вида', can: x => x.t === 'e', skip: y => !!y.i, opts: optsOf('kinds', 'k'), neu: neu('kinds'), set: (y, v) => { y.k = v; if (y.i && one('items', y.i)?.k !== v) y.i = ''; } },
    { k: 'w', n: 'Кошелёк', t: 'pick', get: x => x.w, show: x => 'eim'.includes(x.t) || x.w ? walletName(x.w) : '', can: x => 'eim'.includes(x.t), opts: optsOf('wallets', 'w'), neu: neu('wallets'), set: (y, v) => { if (y.t === 'm' && y.w2 === v) y.w2 = y.w; y.w = v; } },
    { k: 'w2', n: 'Куда', t: 'pick', get: x => x.w2, show: x => x.w2 ? walletName(x.w2) : '', can: x => x.t === 'm', opts: optsOf('wallets', 'w2'), neu: neu('wallets'), set: (y, v) => { if (y.w === v) y.w = y.w2; y.w2 = v; } },
    { k: 'p', n: 'Контрагент', t: 'pick', get: x => x.p, show: x => nameOf('parties', x.p), none: 'Не указан', can: x => x.t !== 'm', opts: optsOf('parties', 'p', x => nameOf('pkinds', x.k)), neu: neu('parties'), set: (y, v) => { y.p = v; } },
    { k: 'm', n: 'За месяц', t: 'month', get: x => x.m, can: x => 'iah'.includes(x.t), set: (y, v) => { y.m = v; } },
    { k: 'n', n: 'Примечание', t: 'text', len: 500, get: x => x.n, none: '', set: (y, v) => { y.n = v; } },
    { k: 'a', n: 'Сумма', t: 'money', sg: x => 'eh'.includes(x.t) ? -1 : 1, get: x => x.a, show: x => x.a ? amount(x).replace(/<[^>]+>/g, '') : '', html: amount, set: (y, v) => { y.a = v; } }
  ];
  const checkTx = (y, x) => !y.a ? ['a', 'Введите сумму'] : y.t === 'm' && (!y.w || !y.w2) ? [y.w ? 'w2' : 'w', 'Выберите, откуда и куда перевод'] : y.t === 'm' && y.w === y.w2 ? ['w2', 'Кошельки должны быть разными'] : 'ei'.includes(y.t) && !y.w && !(x && !x.w && x.t === y.t) ? ['w', 'Выберите кошелёк'] : null;
  const putTx = (from, to) => Store.change(S => {
    const i = from ? S.tx.findIndex(y => y.id === from.id) : -1; if (from && i < 0) return;
    if (to) { const { id, t, d, a, w, w2, k, i: it, p, n, m } = to, y = { id, t, d, a, w: w || '', w2: t === 'm' ? w2 : '', k: t === 'e' ? k || '' : '', i: t === 'm' ? '' : it || '', p: t === 'm' ? '' : p || '', n: n || '', m: 'iah'.includes(t) ? m || d.slice(0, 7) : '' }, ts = to.ts || !from && FinCore.nowStamp(); if (ts) y.ts = ts; if (from) S.tx[i] = y; else S.tx.push(y); } else S.tx.splice(i, 1);
  });
  const blankTx = prev => { const t = prev?.t || Pages.ops.add()[0].t, d = prev?.d || FinCore.today(); return { id: FinCore.newId(), t, d, a: 0, w: 'ah'.includes(t) ? '' : prev?.w || defWallet(), w2: prev?.w2 || '', k: '', i: '', ...(t === 'e' ? defItem() : {}), p: 'iah'.includes(t) && opsTab() === 'inc' && Ops.f.p || '', n: '', m: 'iah'.includes(t) ? prev?.m || d.slice(0, 7) : '' }; };
  /* Дерево слева от операций: у доходов — контрагенты с остатком, у остального — годы и месяцы. Щелчок отбирает, стрелка раскрывает */
  const Tree = { open: new Set(), shut: new Set(), top: 0, act: [] }, pay = l => sumOf(l, x => x.t === 'a' ? x.a : x.t === 'm' || x.t === 'e' ? 0 : -x.a);
  const total = (l, tab) => tab === 'inc' ? pay(l) : tab ? sumOf(l, x => x.a) : sumOf(l, x => x.t === 'i' ? x.a : x.t === 'e' ? -x.a : 0);
  const split = (l, f) => { const m = new Map(); for (const x of l) { const k = f(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); } return m; };
  function treeNodes(tab) {
    const f = Ops.f, tx = FinCore.filter(D().tx, tab === 'inc' ? { type: 'inc', w: f.w, from: f.from, to: f.to, by: f.by } : { ...f, q: '', from: '', to: '' }, searchText), az = (a, b) => a.n.localeCompare(b.n, 'ru');
    if (tab !== 'inc') { const span = p => ({ from: p + (p.length === 4 ? '-01-01' : '-01'), to: p + (p.length === 4 ? '-12-31' : '-31') });
      return { all: { from: '', to: '' }, tx, list: [...split(tx, x => x.d.slice(0, 4))].map(([y, l], i) => ({ id: y, n: y, l, on: !i, f: span(y), sub: [...split(l, x => x.d.slice(0, 7))].map(([m, q]) => ({ id: m, n: FinCore.MONTHS[+m.slice(5) - 1], l: q, f: span(m) })) })) }; }
    const none = { type: 'inc', p: '', ps: '', pn: '', i: '', il: '' }, COL = { i: 'paid', a: 'acc', h: 'hold' };
    const party = ([p, l]) => { const base = p ? { ...none, p } : { ...none, ps: [''], pn: 'Контрагент не указан' };
      return { id: 'p' + p, n: nameOf('parties', p) || 'Не указан', l, f: base, sub: ['i', 'a', 'h'].map(t => [t, l.filter(x => x.t === t)]).filter(e => e[1].length).map(([t, q]) => ({ id: 'p' + p + t, n: FinCore.TYPES[t], cls: COL[t], l: q, f: { ...base, type: TYPE_TAB[t] },
        sub: [...split(q, x => x.i)].filter(e => e[0]).map(([i, z]) => ({ id: 'p' + p + t + i, n: nameOf('srcs', i), l: z, f: { ...base, type: TYPE_TAB[t], i, il: 'srcs' } })).sort(az) })) }; };
    const all = [...split(tx, x => x.p)], off = p => !!(p && one('parties', p)?.off), some = (on, id, n) => { const m = all.filter(e => off(e[0]) !== on); return m.length ? [{ id, n, on, l: m.flatMap(e => e[1]), f: { ...none, ps: m.map(e => e[0]), pn: n + ' контрагенты' }, sub: m.map(party).sort(az) }] : []; };
    return { all: none, tx, list: all.some(e => off(e[0])) ? [...some(true, 'on', 'Актуальные'), ...some(false, 'off', 'Неактуальные')] : all.map(party).sort(az) };
  }
  const picked = f => Object.entries(f).every(([k, v]) => k === 'pn' || JSON.stringify(Ops.f[k] || '') === JSON.stringify(v));
  function drawTree(box, tab) {
    const T = treeNodes(tab), acts = Tree.act = [], money = l => { const v = round(total(l, tab)); return tab ? fmtShort(v) : signed(v); };
    const row = (x, lv, more, on) => { const n = acts.push(x) - 1, sel = picked(x.f); return `<div class="t-row ${sel ? 'on' : ''}" style="--lv:${lv}">${more ? `<button type="button" class="t-arr ${on ? 'on' : ''}" id="tree-a-${esc(x.id)}" data-act="treeFold" data-n="${n}" aria-expanded="${on}" aria-label="${on ? 'Свернуть' : 'Развернуть'}: ${esc(x.n)}">${ic('next')}</button>` : '<i></i>'}<button type="button" class="t-name ${x.cls || ''}" id="tree-${esc(x.id)}" data-act="treePick" data-n="${n}" aria-pressed="${sel}" title="${esc(x.n)}"><span>${esc(x.n)}</span><i class="pill">${money(x.l)}</i></button></div>`; };
    const has = x => picked(x.f) || !!x.sub?.some(has), walk = (l, lv) => l.map(x => { x.is = !Tree.shut.has(tab + x.id) && (Tree.open.has(tab + x.id) || x.on || !!x.sub?.some(has)); return row(x, lv, x.sub?.length, x.is) + (x.sub?.length && x.is ? walk(x.sub, lv + 1) : ''); }).join('');
    box.innerHTML = row({ id: 'all', n: 'Все', l: T.tx, f: T.all }, 0) + walk(T.list, 0); box.scrollTop = Tree.tab === tab ? Tree.top : 0; Tree.tab = tab; box.onscroll = () => { Tree.top = box.scrollTop; };
  }
  Acts.treeFold = d => { const x = Tree.act[d.n], k = opsTab() + x.id; Tree.open.delete(k); Tree.shut.delete(k); (x.is ? Tree.shut : Tree.open).add(k); drawTree($('ops-tree'), opsTab()); $('tree-a-' + x.id)?.focus({ preventScroll: true }); };
  Acts.treePick = d => { const x = Tree.act[d.n]; Grid.flush(); Object.assign(Ops.f, x.f); if (x.sub) { const k = opsTab() + x.id; Tree.shut.delete(k); Tree.open.add(k); } const S = Grid.state('ops'); S.p = 0; S.top = 0; S.at = null; refresh(); drawFab(); };
  /** Дерево видно, пока для столбцов хватает места; кнопкой его можно убрать или вернуть. */
  const treeOn = tab => { const v = Grid.look('ops').tree; return v === undefined ? !!tab || innerWidth >= 1500 : !!v; };
  Acts.opsTree = () => { Grid.flush(); Grid.keep('ops', { tree: treeOn(opsTab()) ? 0 : 1 }); Grid.state('ops').w = null; refresh(); };
  /* Столбцы, которые на вкладке всегда пустые или одинаковые, не показываем */
  const NOCOL = { exp: 'tm', inc: 'k', mov: 'tikpm' }, FITS = { exp: 'e', inc: 'iah', pay: 'i', acc: 'a', hold: 'h', mov: 'm' };
  page('ops', main => {
    const tab = opsTab(), side = treeOn(tab), S0 = Grid.state('ops'); const who = tab === 'inc' && Ops.f.p || '', now0 = tab + who, d0 = S0.draft; if (S0.tab !== now0 && d0 && !d0.a && !d0.n && (d0.t !== Pages.ops.add()[0].t || d0.p !== who)) S0.draft = null; S0.tab = now0;      // пустая заготовка — под новую вкладку и контрагента
    const cols = OPS.filter(c => !(NOCOL[tab] || '').includes(c.k) && !(c.k === 'w2' && 'exp,inc'.includes(tab) && tab)), drf = Grid.state('ops').draft, fit = FITS[Ops.f.type];
    if (drf && fit && !fit.includes(drf.t)) OPS[1].set(drf, fit[0]);                                                 // недописанная строка — того же вида, что и вкладка
    main.innerHTML = `<div class="ops-duo ${side ? 'side' : ''}">${side ? `<aside class="isle" id="ops-tree" aria-label="${tab === 'inc' ? 'Контрагенты' : 'Годы и месяцы'}"></aside>` : ''}<div class="fill" id="ops-grid"></div></div>`; if (side) drawTree($('ops-tree'), tab);
    const f = Ops.f, now = Object.keys(PERIODS).find(k => k !== 'own' && periodOf(k)[0] === (f.from || '') && periodOf(k)[1] === (f.to || '')); main.className = 'full'; Grid.state('ops').q = f.q || '';
    Grid.mount($('ops-grid'), {
      auto: tab === 'inc' ? { id: 'inc', g: [{ k: 'm' }] } : { id: tab || 'all', g: [{ k: 'd', by: 'd' }] }, gsum: tab && (l => fmtShort(round(total(l, tab)))),
      id: 'ops', label: 'Операции', find: 'Поиск: статья, сумма, примечание', cols: innerWidth < 1200 ? [...cols.slice(0, 3), cols.at(-1), ...cols.slice(3, -1)] : cols,         // в узком окне сумма ближе: остальное листается вбок
      none: 'Операций пока нет — заполните первую строку', text: searchText, onq: q => { Ops.f.q = q; },
      slot: `<button type="button" class="icon-btn g-tree" id="ops-side" data-act="opsTree" aria-pressed="${side}" aria-label="Список слева" title="${side ? 'Убрать' : 'Показать'} список слева">${ic('list')}</button>${opsTabs()}${opsSub()}<select id="ops-per" aria-label="Период">${Object.entries(PERIODS).filter(([k]) => k !== 'own').map(([k, n]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${n}</option>`).join('')}${now === undefined ? `<option value="own" selected>${esc(opsChips(f).find(c => c[1] === 'from')?.[0] || 'Свой период')}</option>` : ''}</select>`,
      chips: () => opsChips(f).filter(c => c[1] !== 'from').map(([n, k]) => `<button type="button" class="chip on" data-act="opsDrop" data-k="${k}" aria-label="Убрать отбор: ${esc(n)}">${esc(n)}${ic('close')}</button>`).join(''),
      rows: () => FinCore.filter(D().tx, { ...f, q: '' }, searchText), row: (x, was, s) => was && was.d !== x.d && (!s || s.k === 'd') ? 'day-1' : '',
      foot: l => { const s = FinCore.totals(l), rest = t => sumOf(l, x => x.t === t && x.a); return [opsWord(l.length), rest('m') && fold('Переводы', fmtShort(rest('m'))), rest('a') && fold('Начислено', fmtShort(rest('a'))), rest('h') && fold('Удержано', fmtShort(rest('h'))), ...(tab === 'inc' ? Ops.f.type !== 'inc' ? s.inc ? [fold('Выплачено', fmtShort(s.inc), 'good')] : [] : [fold('Выплачено', fmtShort(s.inc), 'good'), fold(pay(l) < 0 ? 'Выплачено вперёд' : 'Осталось выплатить', fmtShort(Math.abs(round(pay(l)))))] : tab === 'exp' ? [fold('Расходы', fmtShort(s.exp))] : tab ? [] : [fold('Доходы', fmtShort(s.inc), 'good'), fold('Расходы', fmtShort(s.exp)), fold('Итог', signed(s.inc - s.exp))])]; },
      gfoot: l => { if (tab && tab !== 'inc') return [opsWord(l.length)]; const s = FinCore.totals(l), rest = t => sumOf(l, x => x.t === t && x.a); return [opsWord(l.length), rest('m') && fold('Переводы', fmtShort(rest('m'))), rest('a') && fold('Начислено', fmtShort(rest('a'))), rest('h') && fold('Удержано', fmtShort(rest('h'))), s.inc && fold(tab ? 'Выплачено' : 'Доходы', fmtShort(s.inc), 'good'), s.exp && fold('Расходы', fmtShort(s.exp))]; },
      blank: blankTx, first: tab === 'mov' ? 'w' : 'i', stop: 'a', check: checkTx, save: putTx, bulk: Store.batch, word: ['операцию', 'операции', 'операций'], said: (x, y) => `${x ? 'Изменено' : 'Записано'}: ${itemName(y).toLowerCase()}, ${fmtShort(y.a)}`,
      open: x => Acts.openTx({ id: x.id }), copy: x => ({ ...x, id: FinCore.newId(), d: FinCore.today(), m: x.m ? FinCore.today().slice(0, 7) : '', w: one('wallets', x.w)?.off ? defWallet() : x.w, ts: undefined }), del: x => Acts.delTx({ id: x.id })
    });
    $('ops-per').onchange = e => { if (e.target.value !== 'own') { [Ops.f.from, Ops.f.to] = periodOf(e.target.value); Ops.f.by = ''; } refresh(); };
  });
  toRow('addTx', 'ops', d => d.t ? blankTx({ t: d.t }) : {});

  /* ── Закупки: план и факт рядом ── */
  const DONE = x => x.s === 'd', BUYS = [
    { k: 'p', n: 'Продукт', t: 'pick', get: x => x.p, show: x => nameOf('prods', x.p), opts: optsOf('prods', 'p', x => nameOf('pcats', x.k)), neu: neu('prods'), set: (y, v) => { y.p = v; } },
    { k: 'c', n: 'Категория', t: 'pick', get: x => one('prods', x.p)?.k || '', show: x => nameOf('pcats', one('prods', x.p)?.k) },
    { k: 's', n: 'Статус', t: 'pick', fit: 1, get: x => x.s, show: x => BUY_ST[x.s], pad: 18, html: x => `<span class="tag ${x.s}">${BUY_ST[x.s]}</span>`, opts: () => Object.entries(BUY_ST).map(([id, n]) => ({ id, n })), skip: () => true,
      set: (y, v) => { if (v === 'd' && y.s !== 'd') Object.assign(y, { d2: FinCore.today(), q2: y.q, a2: y.a }); if (v !== 'd') { delete y.d2; delete y.q2; delete y.a2; } y.s = v; } },
    { k: 'd', n: 'Нужно', u: 'план', t: 'date', get: x => x.d, set: (y, v) => { y.d = v; } },
    { k: 'q', n: 'Кол-во', u: 'план', t: 'num', get: x => x.q, show: x => qty(x.q), set: (y, v, fresh) => { if (fresh && y.s === 'd' && y.q2 === y.q) y.q2 = v; y.q = v; } },
    { k: 'a', n: 'Цена', u: 'план', t: 'money', none: '', get: x => x.a, set: (y, v, fresh) => { if (fresh && y.s === 'd' && y.a2 === y.a) y.a2 = v; y.a = v; } },
    { k: 'x1', n: 'Сумма', u: 'план', t: 'money', get: x => Math.round(x.q * x.a) },
    { k: 'd2', n: 'Куплено', u: 'факт', t: 'date', get: x => DONE(x) ? x.d2 || '' : '', can: DONE, set: (y, v) => { y.d2 = v; } },
    { k: 'q2', n: 'Кол-во', u: 'факт', t: 'num', get: x => DONE(x) ? x.q2 ?? x.q : '', show: x => DONE(x) ? qty(x.q2 ?? x.q) : '', can: DONE, set: (y, v) => { y.q2 = v; } },
    { k: 'a2', n: 'Цена', u: 'факт', t: 'money', none: '', get: x => DONE(x) ? x.a2 ?? x.a : 0, can: DONE, set: (y, v) => { y.a2 = v; } },
    { k: 'x2', n: 'Сумма', u: 'факт', t: 'money', get: x => DONE(x) ? FinCore.buySum(x) : 0, cls: x => DONE(x) && x.a && FinCore.buySum(x) > Math.round(x.q * x.a) ? 'bad' : '' },
    { k: 'n', n: 'Примечание', t: 'text', len: 300, none: '', get: x => x.n, set: (y, v) => { y.n = v; } }
  ];
  const checkBuy = y => !y.p ? ['p', 'Выберите продукт'] : !y.q ? ['q', 'Введите количество'] : y.a < 0 ? ['a', 'Цена не может быть меньше нуля'] : y.s === 'd' && !y.q2 ? ['q2', 'Введите, сколько купили'] : y.s === 'd' && y.a2 < 0 ? ['a2', 'Цена не может быть меньше нуля'] : null;
  page('buys', main => {
    const B = D().buys, n = s => B.filter(x => s === 'o' ? x.s === 'o' : x.s !== 'o').length, T = Buys.tab; main.className = 'full';
    Grid.mount(main, {
      id: 'buys', label: 'Закупки', cols: T === 'o' ? BUYS.filter(c => c.u !== 'факт') : BUYS, none: T === 'o' ? 'Покупать нечего. Впишите продукт в первую строку' : 'Прошлых закупок нет', actW: 126, slot: seg('buyTab', [['o', `Купить · ${n('o')}`], ['d', `Прошлые · ${n('d')}`], ['a', 'Все']], T, 'Какие закупки показать'),
      rows: () => T === 'o' ? B.filter(x => x.s === 'o').sort((a, b) => nameOf('pcats', one('prods', a.p)?.k).localeCompare(nameOf('pcats', one('prods', b.p)?.k), 'ru') || nameOf('prods', a.p).localeCompare(nameOf('prods', b.p), 'ru')) : B.filter(x => T === 'a' || x.s !== 'o').sort((a, b) => buyDay(a) < buyDay(b) ? 1 : buyDay(a) > buyDay(b) ? -1 : 0),
      row: x => x.s === 'x' ? 'off' : '', foot: l => { const on = l.filter(x => x.s !== 'x'), done = on.filter(DONE), plan = sumOf(on, x => Math.round(x.q * x.a)), a = sumOf(done, x => Math.round(x.q * x.a)), b = sumOf(done, FinCore.buySum); return [`${Grid.num(l.length)} ${plural(l.length, 'закупка', 'закупки', 'закупок')}`, fold('По плану', fmtShort(plan)), done.length && fold('Куплено', fmtShort(b)), done.length && a !== b && fold(b > a ? 'Дороже плана на' : 'Дешевле плана на', fmtShort(Math.abs(b - a)), b > a ? 'bad' : 'good')]; },
      blank: p => ({ id: FinCore.newId(), s: T === 'd' ? 'd' : 'o', d: p?.d || FinCore.today(), p: '', q: 1, a: 0, n: '', ...(T === 'd' ? { d2: p?.d2 || FinCore.today(), q2: 1, a2: 0 } : {}) }), first: 'p', stop: 'q', check: checkBuy, save: putBuy, bulk: Store.batch, word: ['закупку', 'закупки', 'закупок'], said: (x, y) => `${x ? 'Изменено' : 'Записано'}: ${nameOf('prods', y.p)}`,
      acts: x => x.s === 'o' ? Grid.btn('buyDone', x.id, 'check', 'Куплено') : '', open: x => Acts.openBuy({ id: x.id }), copy: x => { const { d2, q2, a2, ...y } = x; return { ...y, id: FinCore.newId(), d: FinCore.today(), ...(T === 'd' ? { s: 'd', d2: FinCore.today(), q2: q2 ?? x.q, a2: a2 ?? x.a } : { s: 'o' }) }; }, del: x => Acts.delBuy({ id: x.id })
    });
  });
  toRow('addBuy', 'buys');

  /* ── Авто: машины и напоминания слева, пробег справа ── */
  const byDay = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km, inList = (list, pre) => (from, to) => Store.change(S => {
    const L = S.auto[list], i = from ? L.findIndex(x => x.id === from.id) : -1; if (from && i < 0) return;
    if (from && to) L[i] = to; else if (to) { L.push(to); S.ref.dead = S.ref.dead.filter(id => id !== to.id); } else { L.splice(i, 1); if (pre && from.id.startsWith(pre)) S.ref.dead.push(from.id); }
    if (list === 'log') L.sort(byDay);
  });
  const putKm = inList('log', 'O'), putEv = inList('ev', 'V'), putCar = inList('cars'), carName = id => D().auto.cars.find(c => c.id === id)?.n || (id ? 'Не найдена' : '');
  const carCol = { k: 'c', n: 'Машина', t: 'pick', get: x => x.c, show: x => carName(x.c), opts: y => D().auto.cars.filter(c => !c.off || c.id === y.c).map(c => ({ id: c.id, n: c.n })), neu: (n, y, done) => { const id = FinCore.newId(); if (putCar(null, { id, n })) { refresh(); done(id); } }, set: (y, v) => { y.c = v; } };
  const newCar = () => lastCar() || D().auto.cars.find(c => !c.off)?.id || '';
  page('auto', main => {
    const A = D().auto, cm = thisMonth(), prev = new Map(), was = new Map(), month = new Map(); main.className = 'full';
    for (const x of A.log) { const p = was.get(x.c); if (p !== undefined) { prev.set(x.id, x.km - p); const k = x.d.slice(0, 7) + x.c; month.set(k, (month.get(k) || 0) + x.km - p); } was.set(x.c, x.km); }
    const live = A.cars.filter(c => !c.off), ms = Array.from({ length: 12 }, (_, i) => FinCore.addMonths(cm, i - 11)), run = m => live.reduce((s, c) => s + (month.get(m + c.id) || 0), 0), chart = ms.some(run);
    main.innerHTML = `<div class="duo auto"><div class="col"><div id="g-ev" class="fill"></div><div id="g-cars"></div></div><div class="col">${fuelCard()}${chart ? `<section class="card"><h3>Пройдено за месяц, км</h3><div class="chart" data-h="170"></div><p class="hint read" aria-live="polite"></p></section>` : ''}<div id="g-log" class="fill"></div></div></div>`;
    if (chart) Chart.trend(main.querySelector('.chart'), ms.map(m => ({ key: m, name: m, tick: FinCore.monthShort(m), v: [run(m) * 100] })), { cls: ['net'], label: 'Пройдено за месяц', on: cm, read: r => `<b>${monthName(r.key)}:</b> ${kmText(r.v[0] / 100)}` });
    const left = x => FinCore.due(A, x);
    Grid.mount($('g-ev'), { id: 'ev', title: 'Напоминания', label: 'Напоминания по пробегу', none: 'Напоминаний нет', cols: [
      { k: 'n', n: 'Что сделать', t: 'text', len: 200, get: x => x.n, set: (y, v) => { y.n = v; } }, carCol,
      { k: 'km', n: 'Пробег', u: 'когда, км', t: 'num', int: 1, get: x => x.km || '', set: (y, v) => { y.km = v; } }, { k: 'b', n: 'Заранее', u: 'за, км', t: 'num', int: 1, none: '', get: x => x.b || 0, set: (y, v) => { y.b = v; } },
      { k: 'l', n: 'Осталось', u: 'км', t: 'num', get: x => left(x).left ?? '', show: x => { const r = left(x); return x.ok ? '' : r.left === null ? '' : Grid.num(r.left).replace('-', '−'); }, cls: x => !x.ok && ['late', 'soon'].includes(left(x).st) ? 'bad' : '' },
      { k: 'x', n: 'Примечание', t: 'text', len: 300, none: '', get: x => x.x, set: (y, v) => { y.x = v; } }, { k: 'ok', n: 'Сделано', t: 'check', get: x => x.ok, set: (y, v) => { if (v) y.ok = 1; else delete y.ok; } }],
      bulk: Store.batch, word: ['напоминание', 'напоминания', 'напоминаний'], rows: () => [...A.ev].sort((a, b) => (a.ok || 0) - (b.ok || 0) || a.km - b.km), row: x => x.ok ? 'off' : '', blank: p => ({ id: FinCore.newId(), n: '', km: 0, b: p?.b ?? 500, c: p?.c || newCar(), x: '' }), first: 'n',
      check: y => !y.n ? ['n', 'Напишите, что сделать'] : !y.km ? ['km', 'Введите, на каком пробеге'] : null, save: (from, to) => putEv(from, to && !from && !to.ts ? { ...to, ts: FinCore.nowStamp() } : to), open: x => Acts.openEv({ id: x.id }), copy: x => { const { ok, ts, ...y } = x; return { ...y, id: FinCore.newId() }; }, stop: 'km', del: x => Acts.delEv({ id: x.id }), actW: 98 });
    Grid.mount($('g-cars'), { id: 'cars', title: 'Машины', label: 'Машины', none: 'Впишите машину в первую строку', cols: [{ k: 'n', n: 'Название', t: 'text', len: 80, get: x => x.n, set: (y, v) => { y.n = v; } }, { k: 'buy', n: 'Куплена', t: 'date', none: '', get: x => x.buy || '', set: (y, v) => { if (v) y.buy = v; else delete y.buy; } },
      { k: 'km', n: 'Пробег сейчас', t: 'num', get: x => FinCore.lastKm(A, x.id) ?? '' }, { k: 'mo', n: 'За месяц', t: 'num', get: x => month.get(cm + x.id) || 0 }, { k: 'off', n: 'Не ездим', t: 'check', get: x => x.off, set: (y, v) => { if (v) y.off = 1; else delete y.off; } }],
      bulk: Store.batch, word: ['машину', 'машины', 'машин'], rows: () => [...A.cars].sort((a, b) => (a.off || 0) - (b.off || 0)), row: x => x.off ? 'off' : '', blank: () => ({ id: FinCore.newId(), n: '' }), first: 'n', check: y => !y.n ? ['n', 'Введите название'] : null, save: putCar, actW: 48, quiet: 1,
      del: x => A.log.some(l => l.c === x.id) || A.ev.some(l => l.c === x.id) ? toast('Удалить нельзя: есть пробег или напоминания. Можно отметить «Не ездим»') : undoable(putCar, x, 'Машина удалена') });
    Grid.mount($('g-log'), { id: 'log', title: 'Пробег', label: 'Записи пробега', none: 'Впишите пробег в первую строку', cols: [{ k: 'd', n: 'Дата', t: 'date', get: x => x.d, set: (y, v) => { y.d = v; } }, carCol, { k: 'km', n: 'Пробег', t: 'num', int: 1, get: x => x.km || '', set: (y, v) => { y.km = v; } },
      { k: 'run', n: 'Пройдено', t: 'num', get: x => prev.get(x.id) ?? '', cls: x => prev.get(x.id) < 0 ? 'bad' : '' }, { k: 'n', n: 'Примечание', t: 'text', len: 200, none: '', get: x => x.n || '', set: (y, v) => { y.n = v; } }],
      bulk: Store.batch, word: ['запись', 'записи', 'записей'], rows: () => [...A.log].reverse(), foot: l => [`${Grid.num(l.length)} ${plural(l.length, 'запись', 'записи', 'записей')}`, fold('Пройдено', kmText(sumOf(l, x => prev.get(x.id))))], blank: p => ({ id: FinCore.newId(), d: FinCore.today(), c: p?.c || newCar(), km: 0, n: '' }), first: 'km', actW: 68, quiet: 1,
      check: y => !y.c ? ['c', 'Выберите машину'] : !y.km ? ['km', 'Введите пробег целым числом'] : null, save: putKm, copy: x => ({ ...x, id: FinCore.newId(), d: FinCore.today() }), stop: 'km', del: x => undoable(putKm, x, 'Запись удалена') });
  });
  toRow('addKm', 'log'); toRow('addEv', 'ev', d => d.c ? { c: d.c } : {}); toRow('addCar', 'cars');

  /* ── Справочники ── */
  const TABS = { wallets: ['wallets'], kinds: ['kinds', 'items'], srcs: ['srcs'], parties: ['parties', 'pkinds'], pcats: ['prods', 'pcats'] }, tabOf = l => Object.keys(TABS).find(t => TABS[t].includes(l)) || 'wallets';
  const TITLE = { wallets: 'Кошельки', kinds: 'Виды расходов', items: 'Статьи расходов', srcs: 'Статьи доходов', parties: 'Контрагенты', pkinds: 'Виды контрагентов', prods: 'Продукты', pcats: 'Категории' };
  /** Суммы по справочникам за этот месяц и за 12 месяцев. */
  const stat = () => {
    if (stat.rev === Store.rev) return stat.map; const cm = thisMonth(), y = FinCore.addMonths(cm, -11), m = new Map(), add = (k, x) => { const r = m.get(k) || { m: 0, y: 0 }; r.y += x.a; if (x.d.startsWith(cm)) r.m += x.a; m.set(k, r); };
    for (let i = D().tx.length - 1; i >= 0; i--) { const x = D().tx[i], M = x.d.slice(0, 7); if (M < y) break; if (M > cm) continue; if (x.t === 'e') { add('kinds' + x.k, x); add('items' + x.i, x); add('out' + x.w, x); if (x.p) add('paid' + x.p, x); } else if (x.t === 'm') { add('out' + x.w, x); add('in' + x.w2, x); } else { add('srcs' + x.i, x); if (x.t === 'i') { add('in' + x.w, x); if (x.p) add('got' + x.p, x); } } }
    stat.rev = Store.rev; return (stat.map = m);
  };
  const clean = o => { const y = { ...o }; for (const f of ['k', 'b', 'open', 'def', 'off']) if (!y[f]) delete y[f]; return y; };
  /** Заменить, добавить или убрать запись справочника. Возвращает отмену: вместе с записью вернутся прежняя отметка «по умолчанию» и виды у операций. */
  const putRef = l => (from, to) => {
    const at = from ? D().ref[l].findIndex(x => x.id === from.id) : -1, hasDef = l === 'wallets' || l === 'items', def = D().ref[l].find(w => w.def)?.id, moved = new Map(); if (from && at < 0) return false;
    if (!Store.change(S => {
      const L = S.ref[l]; if (from && to) L[at] = clean(to); else if (to) L.push(clean(to)); else L.splice(at, 1);
      if (hasDef && to?.def && !from?.def) markDef(S, l, to.id);
      if (l === 'items' && from && to && (from.k || '') !== (to.k || '')) S.tx.forEach((x, i) => { if (x.t === 'e' && x.i === to.id) { moved.set(x.id, x.k); S.tx[i] = { ...x, k: to.k || '' }; } });      // статья переехала — операции за ней
    })) return false;
    return () => Store.change(S => { const L = S.ref[l], i = to ? L.findIndex(x => x.id === to.id) : -1; if (from && to) L[i] = from; else if (to) L.splice(i, 1); else L.splice(at, 0, from); if (hasDef) markDef(S, l, def); if (moved.size) S.tx.forEach((x, i) => { if (moved.has(x.id)) S.tx[i] = { ...x, k: moved.get(x.id) }; }); });
  };
  /** Правка многих записей сразу: одинаковых названий не бывает, основной — один. */
  const refsAlso = up => pairs => { const names = new Map(), key = y => FinCore.norm(y.n) + (up ? '|' + (y.k || '') : ''), defs = pairs.filter(([x, y]) => y.def && !x?.def); for (const [, y] of pairs) names.set(key(y), (names.get(key(y)) || 0) + 1); return [...pairs.filter(([, y]) => names.get(key(y)) > 1).map(([, y]) => [y, 'n', 'такое название уже есть']), ...(defs.length > 1 ? defs.map(([, y]) => [y, 'def', 'основной может быть только один']) : [])]; };
  function refGrid(box, l) {
    const U = usage(), R = stat(), up = FinCore.NEST[l], bal = l === 'wallets' && FinCore.balances(D()), used = x => U.get(l + x.id) || 0, S = (k, f) => x => R.get(k + x.id)?.[f] || 0, kids = CHILD[l] && new Map(); if (kids) for (const x of D().ref[CHILD[l]]) kids.set(x.k, (kids.get(x.k) || 0) + 1);
    const name = { k: 'n', n: 'Название', t: 'text', len: 80, get: x => x.n || '', set: (y, v) => { y.n = v; } }, count = n => ({ k: 'c', n, t: 'num', get: used }), off = { k: 'off', n: 'Скрыть', t: 'check', get: x => x.off, set: (y, v) => { y.off = v; } }, sum = (k, n, u, get, cls) => ({ k, n, u, t: 'money', get, cls }), pick = (n, list, none) => ({ k: 'k', n, t: 'pick', get: x => x.k || '', show: x => nameOf(list, x.k), none, opts: optsOf(list, 'k'), neu: neu(list), set: (y, v) => { y.k = v; } });
    const cols = {
      wallets: () => [name, { ...sum('bal', 'Остаток', 'сейчас', x => bal.get(x.id) || 0, x => bal.get(x.id) < 0 ? 'bad' : ''), show: x => fmtShort(bal.get(x.id) || 0) }, { ...sum('open', 'Сальдо', 'на начало', x => x.open || 0), none: '', set: (y, v) => { y.open = v; } }, sum('in', 'Пришло', 'за месяц', S('in', 'm')), sum('out', 'Ушло', 'за месяц', S('out', 'm')), count('Операций'), { k: 'def', n: 'Основной', t: 'check', get: x => x.def, set: (y, v) => { y.def = v; } }, off],
      kinds: () => [name, { ...sum('b', 'Лимит', 'в месяц', x => x.b || 0), none: '', ph: 'Нет', set: (y, v) => { y.b = Math.max(0, v); } }, sum('m', 'Траты', 'за месяц', S('kinds', 'm'), x => x.b && S('kinds', 'm')(x) > x.b ? 'bad' : ''), sum('y', 'Траты', 'за год', S('kinds', 'y')), { k: 'kid', n: 'Статей', t: 'num', get: x => kids.get(x.id) || 0 }, off],
      items: () => [name, pick('Вид расхода', 'kinds', 'Без вида'), sum('m', 'Траты', 'за месяц', S('items', 'm')), sum('y', 'Траты', 'за год', S('items', 'y')), count('Операций'), off],
      srcs: () => [name, { k: 't', n: 'Вид операции', t: 'pick', fit: 1, get: x => x.t || 'i', show: x => FinCore.TYPES[x.t || 'i'], opts: () => ['i', 'a', 'h'].map(id => ({ id, n: FinCore.TYPES[id] })), set: (y, v) => { y.t = v; } }, sum('m', 'Сумма', 'за месяц', S('srcs', 'm')), sum('y', 'Сумма', 'за год', S('srcs', 'y')), count('Операций'), off],
      parties: () => [name, pick('Вид', 'pkinds', 'Не указан'), sum('p', 'Заплачено', 'за год', S('paid', 'y')), sum('g', 'Получено', 'за год', S('got', 'y')), count('Операций'), off],
      pkinds: () => [name, count('Контрагентов'), off], pcats: () => [name, count('Продуктов'), off],
      prods: () => { const last = new Map(); for (const b of D().buys) if (b.s !== 'x') last.set(b.p, b.s === 'd' ? b.a2 ?? b.a : b.a); return [name, pick('Категория', 'pcats', 'Без категории'), sum('a', 'Цена', 'последняя', x => last.get(x.id) || 0), count('Закупок'), off]; }
    }[l]();
    Grid.mount(box, {
      id: 'ref-' + l, title: TABS[tabOf(l)].length > 1 ? TITLE[l] : '', label: TITLE[l], cols, none: 'Список пуст — впишите название в первую строку', actW: ['pkinds', 'pcats'].includes(l) ? 48 : 68, quiet: ['items', 'pkinds', 'pcats'].includes(l), slot: l === 'wallets' ? `<label class="g-cur">Валюта <select id="cur">${['сом', '₽', '₸', '$', '€'].map(v => `<option ${v === cur() ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : l === 'items' ? `<label class="g-cur">По умолчанию <select id="def-i"><option value="">Не выбирать</option>${defItems()}</select></label>` : '',
      rows: () => [...D().ref[l]].sort((a, b) => (a.off || 0) - (b.off || 0) || a.n.localeCompare(b.n, 'ru')), row: x => x.off ? 'off' : '', blank: p => ({ id: FinCore.newId(), n: '', ...(up || l === 'parties' ? { k: p?.k || '' } : {}), ...(l === 'srcs' ? { t: p?.t || 'i' } : {}) }), first: 'n',
      check: y => !y.n ? ['n', 'Введите название'] : D().ref[l].some(o => o.id !== y.id && FinCore.norm(o.n) === FinCore.norm(y.n) && (!up || (o.k || '') === (y.k || ''))) ? ['n', 'Такое название уже есть'] : null, save: putRef(l), bulk: Store.batch, also: refsAlso(up), said: (x, y) => `${x ? 'Изменено' : 'Добавлено'}: ${y.n}`,
      foot: n => [`${Grid.num(n.length)} в списке`, l === 'wallets' && fold('Всего', fmtShort(sumOf(n, x => bal.get(x.id)))), l === 'kinds' && n.some(x => x.b) && fold('Лимиты', fmtShort(sumOf(n, x => x.b))), ['kinds', 'items'].includes(l) && fold('За месяц', fmtShort(sumOf(n, S(l, 'm'))))],
      open: ['pkinds', 'pcats'].includes(l) ? null : x => Acts.openRef({ l, id: x.id }),
      del: x => { if (used(x) || kids?.get(x.id)) return toast('Удалить нельзя: запись используется. Её можно скрыть'); const back = putRef(l)(x, null); if (back) { refresh(); toast(`«${x.n}» удалено`, 'Отменить', () => { if (back()) refresh(); }); } }
    });
    if (l === 'items') $('def-i').onchange = e => setDefault('items', e.target.value);
    if (l === 'wallets') $('cur').onchange = e => { if (Store.change(S => { S.ref.cur = e.target.value; })) toast('Валюта: ' + cur()); };
  }
  page('list', main => {
    const t = tabOf(pageArg), L = TABS[t]; main.className = 'full';
    main.innerHTML = `<div class="tabs">${seg('listTab', [['wallets', 'Кошельки'], ['kinds', 'Расходы'], ['srcs', 'Доходы'], ['parties', 'Контрагенты'], ['pcats', 'Продукты']], t, 'Справочник')}</div><div class="${L.length > 1 ? 'duo' : 'solo'} ${t}">${L.map(l => `<div class="fill" id="g-${l}"></div>`).join('')}</div>`; for (const l of L) refGrid($('g-' + l), l);
  });
  Acts.listTab = d => go('list', d.v);
  { const was = Pages.list.add; Pages.list.add = () => Desk.on ? TABS[tabOf(pageArg)].map(l => ({ act: 'addRef', l, n: LIST_INFO[l].one2, ic: LIST_INFO[l].ic || 'plus' })) : was(); }
  toRow('addRef', d => 'ref-' + d.l, d => d.k ? { k: d.k } : {});

  /* ── Просмотры и заявки ── */
  page('views', main => {
    Visits.load(); main.className = 'full'; const head = `<div class="v-head">${viewsSeg()}${viewsTab() === 'seen' && viewList().length ? viewsFilter() : ''}${viewsNote()}</div>`;
    const when = { k: 'at', n: 'Когда', t: 'text', fit: 1, get: x => x.at, key: x => x.at, show: x => FinCore.isDate(x.at.slice(0, 10)) ? dateRu(x.at.slice(0, 10)) + ' ' + x.at.slice(11, 16) : x.at }, c = (k, n, get, t = 'text', e = {}) => ({ k, n, t, get, ...e });
    if (viewsTab() === 'leads') {
      main.innerHTML = head + '<div class="fill" id="g-leads"></div>'; const cols = [when, c('st', 'Состояние', x => LEAD_ST[x.status], 'text', { fit: 1, html: leadPill, pad: 14 }), c('nm', 'Имя', x => x.name), c('ct', 'Контакт', x => x.contact), c('ms', 'Сообщение', x => x.message.replace(/\s+/g, ' ')), c('si', 'Сайт', x => SITES[x.site], 'text', { fit: 1 }), c('sr', 'Метка', x => x.src)];
      return Grid.mount($('g-leads'), { id: 'leads', label: 'Заявки', cols, rows: () => Visits.leads, tap: 1, open: x => Acts.openLead({ id: x.id }), actW: 40, none: leadsNone(), foot: l => [`${Grid.num(l.length)} ${plural(l.length, 'заявка', 'заявки', 'заявок')}`, fold('Новых', Grid.num(l.filter(x => x.status === 'new').length))] });
    }
    if (!viewList().length) { main.innerHTML = head + `<section class="card"><p class="empty">${VIEWS_NONE()}</p></section>`; return; }
    const rows = viewPass(), has = k => rows.some(v => v[k] !== '');
    const cols = [when, has('site') && c('si', 'Сайт', x => SITES[x.site] || '', 'text', { fit: 1 }), c('ip', 'IP-адрес', x => x.ip, 'text', { fit: 1 }), c('ci', 'Город', x => x.ci), c('co', 'Страна', x => x.co), c('ref', 'Источник', x => x.ref, 'text', { show: x => viewSrc(x.ref) }), has('src') && c('src', 'Метка', x => x.src), c('mo', 'Устройство', x => x.mo || VDEV[x.ty] || x.ty), c('os', 'ОС', x => x.os), c('app', 'Приложение', x => x.app), c('sec', 'Секунд', x => x.sec, 'num'), c('scr', 'Прокрутка', x => x.scr, 'num', { u: '%' }), c('cl', 'Действия', x => x.cl), c('n', 'Визитов', x => x.n, 'num')].filter(Boolean);
    const top = (n, l) => `<section class="card"><h3>${n}</h3>${l.slice(0, 3).map(([k, v]) => `<div class="meter"><span class="line"><span>${esc(k || 'Не указано')}</span><span class="sum">${Grid.num(v)}</span></span>${bar(v / l[0][1], 'net')}</div>`).join('') || '<p class="empty">Пусто</p>'}</section>`;
    const ms = new Map(viewCount(rows, v => v.at.slice(0, 7)).filter(m => FinCore.isMonth(m[0]))), end = [...ms.keys()].sort().at(-1), line = end ? Array.from({ length: 12 }, (_, i) => FinCore.addMonths(end, i - 11)) : [];
    main.innerHTML = `${head}<div class="trio-c four">${end ? '<section class="card"><h3>По месяцам</h3><div class="chart" data-h="120"></div><p class="hint read" aria-live="polite"></p></section>' : ''}${top('Откуда перешли', viewCount(rows, v => viewSrc(v.ref)))}${top('Города', viewCount(rows, viewPlace))}${top('Устройства', viewCount(rows, v => v.mo || v.os))}</div><div class="fill" id="g-views"></div>`;
    if (end) Chart.trend(main.querySelector('.chart'), line.map(m => ({ key: m, name: m, tick: FinCore.monthShort(m), v: [(ms.get(m) || 0) * 100] })), { cls: ['net'], label: 'Просмотры по месяцам', on: end, read: r => `<b>${monthName(r.key)}:</b> ${Grid.num(r.v[0] / 100)}` });
    Grid.mount($('g-views'), { id: 'views', label: 'Просмотры', cols, rows: () => rows, tap: 1, open: x => Acts.openView({ id: x.id }), actW: 40, foot: l => [`${Grid.num(l.length)} ${plural(l.length, 'просмотр', 'просмотра', 'просмотров')}`, fold('Разных посетителей', Grid.num(viewPeople(l)))] });
  });

  /* ── Обзор ── */
  page('home', main => {
    const P = homeParts(), cm = thisMonth(), all = FinCore.months(D().tx), ms = Array.from({ length: 12 }, (_, i) => FinCore.addMonths(cm, i - 11)).map(m => ({ m, inc: 0, exp: 0, ...all.get(m) }));
    main.innerHTML = `<div class="board"><div class="wide-c"><div class="pair-c"><section class="card">${P.hero}</section>${P.month}</div>
        <section class="card"><h3>Доходы и расходы за год</h3>${legend([['inc', 'Доходы'], ['exp', 'Расходы']])}${all.size ? `<div class="chart" data-h="${innerHeight > 900 ? 270 : 210}"></div><p class="hint read" aria-live="polite"></p>` : '<p class="empty">График появится после первой операции</p>'}</section>
        <section class="card flat"><div class="card-head"><h3>Последние операции</h3><button type="button" class="link" data-act="openOps">Все операции</button></div><div id="g-last"></div></section></div>
      <div class="side-c">${P.cloud}${P.alarms}<section class="card"><h3>Кошельки</h3><div class="rows">${P.list.map(([id, a]) => `<button type="button" class="row" ${walletAct(id)}><span>${esc(walletName(id))}</span><span class="sum ${a < 0 ? 'bad' : ''}"><b>${fmt(a)}</b></span></button>`).join('')}</div></section>${P.plans}${P.limits}${P.top}</div></div>`;
    if (all.size) Chart.trend(main.querySelector('.chart'), ms.map(r => ({ key: r.m, name: r.m, tick: FinCore.monthShort(r.m), v: [r.inc, r.exp] })), { cls: ['inc', 'exp'], label: 'Доходы и расходы за 12 месяцев', on: cm, read: r => pairRead(monthName(r.key), ms.find(x => x.m === r.key)), open: m => Acts.repMonth({ m }) });
    Grid.mount($('g-last'), { id: 'last', label: 'Последние операции', bare: 1, tap: 1, cols: ['d', 'i', 'k', 'w', 'p', 'n', 'a'].map(k => k === 'i' ? { ...OPS.find(c => c.k === k), show: itemName } : OPS.find(c => c.k === k)), rows: () => D().tx.slice(-12).reverse(), open: x => Acts.openTx({ id: x.id }), none: 'Пока пусто', actW: 40 });
  });

  page('reports', main => {
    Pages.reports.phone(main); const tx = D().tx, cm = thisMonth(); if (!tx.length) return; const line = FinCore.balanceLine(D(), cm).slice(-13), from = FinCore.addMonths(cm, -11), year = new Map(); for (const x of tx) if (x.t === 'e' && x.d.slice(0, 7) >= from && x.d.slice(0, 7) <= cm) year.set(x.k, (year.get(x.k) || 0) + x.a);
    const top = [...year].sort((a, b) => b[1] - a[1]).slice(0, 8);
    main.insertAdjacentHTML('beforeend', `<div class="pair-c more-c"><section class="card"><h3>Остаток за год</h3><div class="chart" data-h="240"></div><p class="hint read" aria-live="polite"></p></section><section class="card"><h3>Куда уходят деньги, за 12 месяцев</h3>${top.map(([k, a]) => `<div class="meter"><span class="line"><span>${esc(nameOf('kinds', k) || 'Без вида')}</span><span class="sum">${fmtShort(round(a))}</span></span>${bar(a / top[0][1])}</div>`).join('') || '<p class="empty">Трат нет</p>'}</section></div>`);
    if (line.length) Chart.line(main.querySelector('.chart'), { lines: [{ cls: 'net', v: line.map(r => r.a) }], area: true, label: 'Остаток на конец месяца', tick: i => i % 2 === 0 ? FinCore.monthShort(line[i].m) : '', read: i => `<b>${monthName(line[i].m)}:</b> ${fmtShort(line[i].a)}` });
  });

  /* ── Отчёты: переключатель сверху, острова рядом, списки — таблицами ── */
  const WIDE = new Set(['kinds', 'flow', 'who', 'top']);
  { const was = Pages.rep.draw; Pages.rep.draw = main => { if (!Desk.on) return was(main);
    main.innerHTML = `<div class="tabs">${seg('repTab', Object.entries(REPORTS).map(([id, r]) => [id, r.tab || r.n]), pageArg, 'Отчёт')}</div><div class="report r-${pageArg}" id="rep"></div>`; if (WIDE.has(pageArg)) main.className = 'full'; REPORTS[pageArg].draw($('rep'), repPeriod()); }; }
  Acts.repTab = d => go('rep', d.v);
  const rep = (id, draw) => { const was = REPORTS[id].draw; REPORTS[id].draw = (box, p) => Desk.on ? draw(box, p) : was(box, p); };
  const pct = (a, all) => ({ k: 'pc', n: 'Доля', t: 'num', get: x => all > 0 ? x.a / all : 0, show: x => share(x.a, all) }), money = (k, n, u, e) => ({ k, n, u, t: 'money', get: x => x[k], ...e }), num = (k, n) => ({ k, n, t: 'num', get: x => x[k] }), diff = { k: 'df', n: 'Изменение', t: 'money', get: x => x.a - x.b, show: x => (x.a > x.b ? '+' : '') + fmtShort(x.a - x.b) };
  rep('kinds', (box, p) => {
    const t = Rep.kind, tx = D().tx, prev = p.length === 7 ? FinCore.addMonths(p, -1) : p ? String(+p - 1) : null, now = FinCore.byKind(tx, p, t), was = prev ? FinCore.byKind(tx, prev, t) : [], all = sumOf(now, k => k.a), old = sumOf(was, k => k.a);
    const flat = (l, items) => { const m = new Map(); for (const [src, f] of [[now, 'a'], [was, 'b']]) for (const k of src) for (const i of items ? k.items : [{ id: k.id, a: k.a, c: sumOf(k.items, i => i.c) }]) { const id = items && t === 'e' ? k.id + '/' + i.id : i.id, r = m.get(id) || { id: 'r' + id, ref: i.id, k: k.id, a: 0, b: 0, c: 0 }; r[f] += i.a; if (f === 'a') r.c += i.c; m.set(id, r); } return [...m.values()].sort((x, y) => y.a - x.a || y.b - x.b); };
    const kinds = flat(now, false), items = flat(now, true), list = t === 'e' ? 'items' : 'srcs', part = { ...pct(null, all), pad: 64, html: x => `<span class="share">${bar(all > 0 ? x.a / all : 0, t === 'e' ? '' : 'inc')}<span>${share(x.a, all)}</span></span>` };
    const foot = l => [fold('Итого', fmtShort(sumOf(l, x => x.a))), prev && fold('Раньше', fmtShort(sumOf(l, x => x.b)))], tail = [...(innerWidth < 1500 ? [] : [num('c', 'Операций')]), money('a', 'Сумма'), part, ...(prev ? [money('b', 'Раньше', p.length === 4 ? 'год назад' : 'месяц назад'), { ...diff, cls: x => x.a === x.b ? '' : x.a > x.b === (t !== 'e') ? 'good' : 'bad' }] : [])];
    box.innerHTML = `<div class="strip">${expInc()}<p class="big">${fmtShort(all)} <small>${curShort()}</small></p>${prev && old ? `<p class="hint">${p.length === 4 ? 'Годом' : 'Месяцем'} раньше — ${fmtShort(old)}${all !== old ? `, ${all > old ? 'больше' : 'меньше'} на ${fmtShort(Math.abs(all - old))} (${Math.round(Math.abs(all - old) / Math.abs(old) * 100)}%)` : ''}</p>` : ''}</div><div class="${t === 'e' ? 'duo' : 'solo'}">${t === 'e' ? '<div class="fill" id="g-k"></div>' : ''}<div class="fill" id="g-i"></div></div>`;
    const open = x => Acts.openOps({ t: TYPE_TAB[t], k: t === 'e' ? x.k : '', m: p, i: x.i });
    if (t === 'e') Grid.mount($('g-k'), { id: 'rep-k', title: 'Виды расходов', label: 'Виды расходов', none: 'За этот период записей нет', tap: 1, cols: [{ k: 'n', n: 'Вид', t: 'text', get: x => nameOf('kinds', x.k) || 'Без вида' }, ...tail], rows: () => kinds, foot, open: x => open({ k: x.k }), actW: 40 });
    Grid.mount($('g-i'), { id: 'rep-i-' + t, title: t === 'e' ? 'Статьи' : 'Статьи доходов', label: 'Статьи', none: 'За этот период записей нет', tap: 1, cols: [{ k: 'n', n: 'Статья', t: 'text', get: x => nameOf(list, x.ref) || 'Без статьи' }, ...(t === 'e' ? [{ k: 'k', n: 'Вид', t: 'text', get: x => nameOf('kinds', x.k) || 'Без вида' }] : []), ...tail.map(c => c === part ? pct(null, all) : c)], rows: () => items, foot, open: x => open({ k: x.k, i: x.ref }), actW: 40 });
  });
  rep('flow', (box, p) => {
    const rows = FinCore.tuck(D(), FinCore.turnover(D(), p)).map(r => ({ ...r, wid: r.id, id: 'w' + r.id })), z = (k, n, e) => money(k, n, '', { show: x => fmtShort(x[k]), ...e });
    box.innerHTML = '<div class="fill" id="g-f"></div>'; Grid.mount($('g-f'), { id: 'rep-f', label: 'Кошельки за период', none: 'Кошельков с деньгами нет', tap: 1, rows: () => rows, open: x => x.wid === FinCore.OFF ? go('list', 'wallets') : Acts.openOps({ w: x.wid || '-', m: p }), actW: 40, cols: [{ k: 'n', n: 'Кошелёк', t: 'text', get: x => walletName(x.wid) }, z('open', 'Было'), z('inc', 'Пришло', { cls: x => x.inc ? 'good' : '' }), z('exp', 'Ушло'), z('into', 'Переведено сюда'), z('out', 'Переведено отсюда'), { ...diff, get: x => x.close - x.open, html: x => signed(x.close - x.open), show: x => (x.close > x.open ? '+' : '') + fmtShort(x.close - x.open) }, z('close', 'Стало', { cls: x => x.close < 0 ? 'bad' : 'strong' })],
      foot: l => [fold('Было', fmtShort(sumOf(l, x => x.open))), fold('Пришло', fmtShort(sumOf(l, x => x.inc)), 'good'), fold('Ушло', fmtShort(sumOf(l, x => x.exp))), fold('Стало', fmtShort(sumOf(l, x => x.close)))] });
  });
  const BIG = { e: 'Крупные расходы', i: 'Крупные выплаты', a: 'Крупные начисления', h: 'Крупные удержания' }, both = (box, make) => { box.innerHTML = `<div class="strip right">${incKind(Rep.kind === 'e' ? 'i' : Rep.kind)}</div>` + '<div class="duo"><div class="fill" id="g-e"></div><div class="fill" id="g-in"></div></div>'; const t = Rep.kind === 'e' ? 'i' : Rep.kind; make($('g-e'), 'e', 'exp'); make($('g-in'), t, TYPE_TAB[t]); };
  rep('who', (box, p) => {
    box.innerHTML = '<div class="duo who"><div class="fill" id="g-in"></div><div class="fill" id="g-e"></div></div>'; const { list } = payList(p), rows = list.map(r => ({ ...r, pid: r.p, id: 'p' + r.p, left: r.acc || r.hold ? r.debt : 0 })), exp = FinCore.byParty(D().tx, p, 'e').map(r => ({ ...r, pid: r.id, id: 'p' + r.id })), all = sumOf(exp, r => r.a), name = { k: 'n', n: 'Контрагент', t: 'text', get: x => nameOf('parties', x.pid) || 'Не указан' }, z = (k, n, e) => money(k, n, '', e), total = (l, k) => fmtShort(sumOf(l, x => x[k]));
    Grid.mount($('g-in'), { id: 'rep-w-i', title: 'От кого доход', label: 'От кого доход', none: 'За этот период доходов нет', tap: 1, rows: () => rows, actW: 40, open: x => x.pid && Acts.openRef({ l: 'parties', id: x.pid }), cols: [name, z('acc', 'Начислено'), z('hold', 'Удержано'), z('paid', 'Выплачено'), z('left', 'Осталось', { cls: x => x.left > 0 ? 'bad' : '' })],
      foot: l => [`${Grid.num(l.length)} в списке`, fold('Начислено', total(l, 'acc')), fold('Удержано', total(l, 'hold')), fold('Выплачено', total(l, 'paid')), fold('Осталось выплатить', total(l, 'left'))] });
    Grid.mount($('g-e'), { id: 'rep-w-e', title: 'Кому заплатили', label: 'Кому заплатили', none: 'За этот период записей нет', tap: 1, rows: () => exp, actW: 40, open: x => x.pid && Acts.openOps({ t: 'exp', p: x.pid, m: p }), cols: [name, num('c', 'Операций'), money('a', 'Сумма'), pct(null, all)], foot: l => [`${Grid.num(l.length)} в списке`, fold('Всего', total(l, 'a'))] });
  });
  rep('top', (box, p) => both(box, (el, t) => { const rows = FinCore.largest(D().tx, p, t, 200);
    Grid.mount(el, { id: 'rep-t-' + t, title: BIG[t], label: BIG[t], none: 'За этот период записей нет', tap: 1, rows: () => rows, actW: 40, open: x => Acts.openTx({ id: x.id }), cols: ['d', 'i', 'p', 'n', 'a'].map(k => OPS.find(c => c.k === k)), foot: l => [opsWord(l.length), fold('Всего', fmtShort(sumOf(l, x => x.a)))] }); }));
})();
