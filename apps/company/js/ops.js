'use strict';
/* Операции: вкладки, отбор и срезы — по дням, месяцам, статьям, контрагентам, проектам, кошелькам. На телефоне срез — сворачиваемые группы, на компьютере — список слева и группы в таблице. */
const Ops = { f: {}, show: 100, open: new Set(), shut: new Set(), act: [], more: new Map(), top: 0 };
const FNAMES = { ids: () => Ops.f.idn, t: v => ({ in: 'Приход', out: 'Расход', move: 'Переводы', tech: 'Технические' })[v], w: v => nameOf('wallet', v), art: v => v === '-' ? 'Без статьи' : nameOf('art', v), g: v => v === '-' ? 'Без вида' : nameOf('group', v), p: v => v === '-' ? 'Без контрагента' : nameOf('party', v), ty: v => v === '-' ? 'Вид контрагента не указан' : nameOf('ptype', v), pr: v => v === '-' ? 'Без проекта' : nameOf('project', v), m: v => (Ops.f.by === 'm' ? 'начислено за ' : '') + perName(v) };
const OPS_TABS = [['', 'Все'], ['out', 'Расходы'], ['in', 'Приход'], ['move', 'Переводы']], NOMONEY = 'Переводы и технические';
const opsTabs = () => seg('opsTab', OPS_TABS, Ops.f.t || '', 'Вид операций');
/** Срез помнит устройство, как и порядок столбцов. */
const opsBy = () => { const b = Grid.look('co-ops').by; return CoCore.SLICES[b] ? b : 'd'; };
/** Показать с начала: отбор или срез сменился. */
const opsTop = () => { Grid.flush(); const S = Grid.state('co-ops'); S.p = 0; S.top = 0; S.at = null; Ops.show = 100; Ops.more.clear(); };
Acts.opsBy = d => { Ops.f = Object.fromEntries(['t', 'w', 'art', 'g', 'p', 'ty', 'pr', 'm', 'by'].filter(k => d[k]).map(k => [k, d[k]])); Grid.reset('co-ops'); opsTop(); go('ops'); };
Acts.opsClear = d => { if (d.k) { delete Ops.f[d.k]; if (d.k === 'm') delete Ops.f.by; if (d.k === 'ids') delete Ops.f.idn; } else Ops.f = {}; opsTop(); refresh(); };
Acts.opsMore = () => { Ops.show += 200; refresh(); };
Acts.opsTab = d => {
  const f = Ops.f, D = Store.D; if (d.v) f.t = d.v; else delete f.t;
  if (d.v === 'move') for (const k of ['art', 'g', 'p', 'ty', 'pr']) delete f[k];                                        // у перевода их не бывает
  else if (d.v) { if (f.art && f.art !== '-' && D.art.get(f.art)?.t !== d.v) delete f.art; if (f.g && ![...D.art.values()].some(a => (a.g || '-') === f.g && a.t === d.v)) delete f.g; }
  const own = $('main').contains(document.activeElement); opsTop(); refresh(); if (own) $('main').querySelector('[data-act=opsTab][aria-pressed=true]')?.focus({ preventScroll: true });
};
Acts.opsSlice = () => openPicker({ title: 'Как разложить', groups: [{ head: null, list: Object.entries(CoCore.SLICES).map(([id, n]) => ({ id, n })) }], sel: opsBy(), onPick: by => { Grid.keep('co-ops', { by }); Ops.open.clear(); Ops.shut.clear(); Ops.top = 0; opsTop(); refresh(); } });
/** Периоды для выбора: быстрые, годы и месяцы, в которых что-то могло быть. */
function perGroups() {
  const t = now().slice(0, 7), a = firstMonth(), months = []; for (let m = t; m >= a; m = FinCore.addMonths(m, -1)) months.push(m);
  return [{ head: { n: 'Год' }, list: [...new Set(months.map(m => m.slice(0, 4)))].map(y => ({ id: y, n: y + ' год' })) }, { head: { n: 'Месяц' }, list: months.map(m => ({ id: m, n: monthName(m), sub: m === t ? 'этот' : m === FinCore.addMonths(t, -1) ? 'прошлый' : '' })) }];
}
Acts.opsPer = () => openPicker({ title: 'Период', groups: perGroups(), sel: Ops.f.m || '', none: 'Всё время', onPick: m => { delete Ops.f.by; if (m) Ops.f.m = m; else delete Ops.f.m; opsTop(); refresh(); } });
Acts.opsFilter = () => {
  const s = openSheet({ title: 'Отбор', cls: 'nar', body: '<div class="form" id="o"></div>', foot: '<button type="button" class="btn" id="o-no">Сбросить</button><button type="button" class="btn main" id="o-ok">Показать</button>' }), F = { ...Ops.f };
  const draw = () => { s.$('#o').innerHTML = seg('x', [['', 'Все'], ['out', 'Расход'], ['in', 'Приход'], ['move', 'Перевод']], F.t || '', 'Вид операций') + [['m', 'Период', 'Всё время'], ['w', 'Кошелёк', 'Любой'], ['art', 'Статья', 'Любая'], ['g', 'Вид операций', 'Любой'], ['p', 'Контрагент', 'Любой'], ['pr', 'Проект', 'Любой']].map(([k, n, z]) => pickBtn(k, n, F[k] ? FNAMES[k](F[k]) : '', z)).join(''); };
  draw(); s.$('#o-no').onclick = () => { s.close(); Acts.opsClear({}); }; s.$('#o-ok').onclick = () => { F.q = $('ops-q')?.value.trim() ?? F.q; Ops.f = F; for (const k in F) if (!F[k]) delete F[k]; s.close(); opsTop(); refresh(); };
  s.$('#o').onclick = e => { const v = e.target.closest('[data-v]'), b = e.target.closest('[data-pick]'); if (v) { F.t = v.dataset.v; return draw(); } if (!b) return; const k = b.dataset.pick, set = x => { F[k] = x; if (k === 'm') delete F.by; draw(); };
    const none = { id: '-', n: FNAMES[k]?.('-') };
    openPicker({ title: b.previousElementSibling.textContent, sel: F[k], none: 'Любой', onPick: set, groups: k === 'm' ? perGroups() : k === 'art' ? [{ head: null, list: [none] }, ...artGroups('in', F.art), ...artGroups('out', F.art)] : [{ head: null, list: [...(k === 'w' ? [] : [none]), ...visible({ w: 'wallet', g: 'group', p: 'party', pr: 'project' }[k], F[k])] }] }); };
};
/** Чем отобрано, кроме вкладки и периода: их видно и так. */
const opsChips = () => Object.keys(Ops.f).filter(k => FNAMES[k] && k !== 'm' && (k !== 't' || Ops.f.t === 'tech')), chipsHtml = () => opsChips().map(k => `<button type="button" class="chip on" data-act="opsClear" data-k="${k}" aria-label="Убрать отбор: ${esc(FNAMES[k](Ops.f[k]))}">${esc(FNAMES[k](Ops.f[k]))}${ic('close')}</button>`).join('');
const cutBtns = () => `<button type="button" class="chip cut" id="ops-by" data-act="opsSlice" aria-label="Как разложить: ${CoCore.SLICES[opsBy()].toLowerCase()}. Выбрать">${ic('layers')}<span>${CoCore.SLICES[opsBy()]}</span>${ic('down')}</button><button type="button" class="chip cut" id="ops-per" data-act="opsPer" aria-label="Период: ${Ops.f.m ? esc(FNAMES.m(Ops.f.m)) : 'всё время'}. Выбрать">${ic('calendar')}<span>${Ops.f.m ? esc(FNAMES.m(Ops.f.m)) : 'Всё время'}</span>${ic('down')}</button>`;
const opsSums = l => { const miss = new Set(), r = { in: 0, out: 0 }; for (const x of l) if (CoCore.MONEY(x)) r[x.t] += CoCore.val(Store.D, x, miss); return { ...r, miss }; };
const opCols = () => [{ k: 'd', n: 'Дата', t: 'date', get: x => x.d }, { k: 't', n: 'Вид', t: 'text', get: x => x.tech ? 'Техническая' : CoCore.TYPES[x.t] }, { k: 'a', n: 'Сумма, ' + cur(), t: 'money', get: x => (x.t === 'out' ? -1 : 1) * CoCore.val(Store.D, x), html: x => amount(x) }, { k: 'g', n: 'Вид операции', t: 'text', none: NOMONEY, get: x => CoCore.MONEY(x) ? nameOf('group', CoCore.artOf(Store.D, x)?.g) || (x.art ? 'Без вида' : 'Без статьи') : '' }, { k: 'art', n: 'Статья', t: 'text', none: NOMONEY, get: x => CoCore.MONEY(x) ? nameOf('art', x.art) || 'Без статьи' : '' }, { k: 'p', n: 'Контрагент', t: 'text', none: 'Без контрагента', get: x => nameOf('party', x.p) }, { k: 'w', n: 'Кошелёк', t: 'text', get: x => x.t === 'move' ? `${nameOf('wallet', x.w)} → ${nameOf('wallet', x.w2)}` : nameOf('wallet', x.w) }, { k: 'pr', n: 'Проект', t: 'text', none: 'Без проекта', get: x => nameOf('project', x.pr) }, { k: 'm', n: 'Начислено', t: 'month', get: x => CoCore.MONEY(x) ? x.m : '' }, { k: 'n', n: 'Примечание', t: 'text', get: x => x.n || x.det || '' }];
/** Сумма группы: на вкладке «Все» — со знаком, на остальных и у одних переводов — просто сколько. */
const opsNet = (l, w) => { const t = Ops.f.t || (!w && l.length && l.every(x => x.t === 'move') ? 'move' : ''), v = CoCore.sum(Store.D, l, t, w); return t && !(w && t === 'move') ? fmtShort(v) : signed(v); };

/* ── Компьютер: таблица и срез слева ── */
const opsPicked = f => Object.entries(f).every(([k, v]) => Ops.f[k] === v) && CoCore.SLICE_F[opsBy()].every(k => (Ops.f[k] || '') === (f[k] || ''));
/** Узлы среза: весь отбор, кроме того, который задаёт сам срез, — иначе после выбора остальные узлы пропали бы. */
const cutNodes = () => { const f = { ...Ops.f }; for (const k of ['q', ...CoCore.SLICE_F[opsBy()]]) delete f[k]; const l = CoCore.filter(Store.D, f); return { rows: l, list: CoCore.slice(Store.D, l, opsBy()).filter(x => !x.f.t) }; };
function drawCut(box) {
  const T = cutNodes(); Ops.act = [];
  const row = (x, lv, on) => { const n = Ops.act.push(x) - 1, sel = opsPicked(x.f); return `<div class="t-row ${sel ? 'on' : ''}" style="--lv:${lv}">${x.sub ? `<button type="button" class="t-arr ${on ? 'on' : ''}" id="cut-a-${esc(x.id)}" data-act="cutFold" data-n="${n}" aria-expanded="${on}" aria-label="${on ? 'Свернуть' : 'Развернуть'}: ${esc(x.n)}">${ic('next')}</button>` : '<i></i>'}<button type="button" class="t-name" id="cut-${esc(x.id)}" data-act="cutPick" data-n="${n}" aria-pressed="${sel}" title="${esc(x.n)}"><span>${esc(x.n)}</span><i class="pill">${opsNet(x.rows, x.w)}</i></button></div>`; };
  const has = x => opsPicked(x.f) || !!x.sub?.some(has), first = T.list[0], walk = (l, lv) => l.map(x => { x.on = !!x.sub && !Ops.shut.has(x.id) && (Ops.open.has(x.id) || x === first || x.sub.some(has)); return row(x, lv, x.on) + (x.on ? walk(x.sub, lv + 1) : ''); }).join('');
  box.innerHTML = row({ id: 'all', n: 'Все', f: {}, rows: T.rows }, 0) + walk(T.list, 0); box.scrollTop = Ops.top; box.onscroll = () => { Ops.top = box.scrollTop; };
}
Acts.cutFold = d => { const x = Ops.act[d.n]; Ops.open.delete(x.id); Ops.shut.delete(x.id); (x.on ? Ops.shut : Ops.open).add(x.id); drawCut($('ops-tree')); $('cut-a-' + x.id)?.focus({ preventScroll: true }); };
Acts.cutPick = d => { const x = Ops.act[d.n]; opsTop(); for (const k of CoCore.SLICE_F[opsBy()]) delete Ops.f[k]; Object.assign(Ops.f, x.f); if (x.sub) { Ops.shut.delete(x.id); Ops.open.add(x.id); } refresh(); };
const cutOn = () => { const v = Grid.look('co-ops').tree; return v === undefined ? true : !!v; };
Acts.cutSide = () => { Grid.flush(); Grid.keep('co-ops', { tree: cutOn() ? 0 : 1 }); Grid.state('co-ops').w = null; refresh(); };
const CUT_G = { d: [{ k: 'd', by: 'd' }], m: [{ k: 'd', by: 'm' }], art: [{ k: 'g' }, { k: 'art' }], p: [{ k: 'p' }], pr: [{ k: 'pr' }], w: [{ k: 'w' }] };
const opsText = x => CoCore.low([CoCore.text(Store.D, x), fmt(x.a), fmt(x.a).replace(/\s/g, ''), dateRu(x.d)].join(' ')).replace(/\u00a0/g, ' ');
function opsDesk(main) {
  const side = cutOn(), by = opsBy(), f = { ...Ops.f }, rows = () => CoCore.filter(Store.D, { ...f, q: '' }).reverse(), leaf = by !== 'd' && by !== 'm' && CoCore.SLICE_F[by].at(-1) in Ops.f;
  main.className = 'full'; main.innerHTML = `<div class="ops-duo ${side ? 'side' : ''}">${side ? `<aside class="isle" id="ops-tree" aria-label="${CoCore.SLICES[by]}"></aside>` : ''}<div class="fill" id="ops-grid"></div></div>`; if (side) drawCut($('ops-tree'));
  Grid.state('co-ops').q = Ops.f.q || '';
  Grid.mount($('ops-grid'), { id: 'co-ops', bulk: null, label: 'Операции', none: 'Операций нет', tap: 1, actW: 40, rows, cols: opCols(), open: x => Acts.openOp({ id: x.id }), text: opsText, onq: q => { if (q) Ops.f.q = q; else delete Ops.f.q; }, chips: chipsHtml,
    auto: leaf ? { id: 'day', g: CUT_G.d } : Ops.f.t === 'move' && by !== 'm' && by !== 'w' ? { id: 'day', g: CUT_G.d } : { id: by, g: CUT_G[by] }, gsum: l => opsNet(l),                                      // выбран один узел — внутри него по дням
    slot: `<button type="button" class="icon-btn g-tree" id="ops-side" data-act="cutSide" aria-pressed="${side}" aria-label="Список слева" title="${side ? 'Убрать' : 'Показать'} список слева">${ic('list')}</button>${opsTabs()}${cutBtns()}<button type="button" class="icon-btn boxed" data-act="saveCsv" aria-label="Выгрузить в Excel" title="Выгрузить в Excel">${ic('save')}</button>`,
    gfoot: l => { const s = opsSums(l); return [opsWord(l.length), !Ops.f.t && s.in && fold('Приход', fmtShort(s.in)), !Ops.f.t && s.out && fold('Расход', fmtShort(s.out))]; },
    foot: q => { const s = opsSums(q), mv = q.filter(x => x.t === 'move'); return [opsWord(q.length), mv.length && fold('Переводы', fmtShort(CoCore.sum(Store.D, mv, 'move'))), s.in && fold('Приход', fmtShort(s.in)), s.out && fold('Расход', fmtShort(s.out)), !Ops.f.t && fold('Разница', fmtShort(s.in - s.out))]; } });
}

/* ── Телефон: лента или группы ── */
Pages.ops = {
  title: 'Операции', add: () => { const t = Ops.f.t, q = QUICK.filter(x => x.t === t); return q.length ? q : QUICK; },
  draw(main) {
    if (Desk.on) return opsDesk(main);
    main.innerHTML = `<div class="ops"><div class="tools isle"><div class="tools-row"><label class="search">${ic('search')}<input type="search" id="ops-q" placeholder="Сумма, слово, получатель" aria-label="Найти операцию" autocomplete="off" value="${esc(Ops.f.q || '')}"></label><button type="button" class="icon-btn boxed" data-act="opsFilter" aria-label="Отбор">${ic('filter')}</button></div>${opsTabs()}<div class="cuts">${cutBtns()}</div>${opsChips().length ? `<div class="chips">${chipsHtml()}</div>` : ''}</div><div id="ops-list"></div></div>`; opsList();
    const q = $('ops-q'); let t = 0; q.oninput = () => { clearTimeout(t); t = setTimeout(() => { Ops.f.q = q.value.trim(); if (!Ops.f.q) delete Ops.f.q; Ops.show = 100; opsList(); }, 150); };
  }
};
function opsList() {
  const l = CoCore.filter(Store.D, Ops.f).reverse(), sum = opsSums(l), by = opsBy();
  const top = `<p class="hint" id="ops-sum">${opsWord(l.length)}${sum.in ? ` · пришло ${fmtShort(sum.in)}` : ''}${sum.out ? ` · ушло ${fmtShort(sum.out)}` : ''}</p>${noRate(sum.miss)}`;
  $('ops-list').innerHTML = !l.length ? `<p class="empty">${Store.D.ops.length ? 'Ничего не нашлось' : 'Операций пока нет'}</p>` : top + (by === 'd' ? opsDays(l) : opsCuts(l, by));
}
function opsDays(l) {
  const days = []; for (const x of l.slice(0, Ops.show)) if (days.at(-1)?.[0].d === x.d) days.at(-1).push(x); else days.push([x]);
  const cut = l.length > Ops.show && days.at(-1), whole = g => g === cut ? l.filter(x => x.d === g[0].d) : g, day = g => { const s = opsSums(whole(g)); return [s.in && '+' + fmtShort(s.in), s.out && '−' + fmtShort(s.out)].filter(Boolean).map(v => `<span>${v}</span>`).join(''); };
  return days.map(g => `<div class="day"><h3><span>${FinCore.dayName(g[0].d, now())}</span><span class="sum">${day(g)}</span></h3><div class="isle">${g.map(x => txRow(x)).join('')}</div></div>`).join('') + (l.length > Ops.show ? `<button type="button" class="btn wide" data-act="opsMore">Показать ещё</button>` : '');
}
/** Группы: нажал — раскрылась. Внутри группы — следующие группы или операции, по полсотни. */
function opsCuts(l, by) {
  Ops.act = []; const N = by === 'm' ? CoCore.slice(Store.D, l, by).flatMap(y => y.sub.map(m => ({ ...m, n: monthName(m.f.m) }))) : CoCore.slice(Store.D, l, by), big = Math.max(1, ...N.map(x => Math.abs(CoCore.sum(Store.D, x.rows, Ops.f.t, x.w))));
  const line = v => bar(Math.abs(v) / big, Ops.f.t === 'in' || !Ops.f.t && v > 0 ? 'inc' : '');
  const inside = x => { if (x.sub) return x.sub.map(q => group(q, x.sub.length === 1)).join(''); const n = Ops.more.get(x.id) || 50; return x.rows.slice(0, n).map(q => txRow(q, true)).join('') + (x.rows.length > n ? `<button type="button" class="btn wide" data-act="cutMore" data-id="${esc(x.id)}">Показать ещё</button>` : ''); };
  const group = (x, only, lead) => { const on = !Ops.shut.has(x.id) && (Ops.open.has(x.id) || only), n = Ops.act.push({ ...x, on }) - 1; return `<div class="kind"><button type="button" class="meter" id="cut-${esc(x.id)}" data-act="cutOpen" data-n="${n}" aria-expanded="${on}"><span class="line"><span>${ic('down')}<b>${esc(x.n)}</b></span><span class="sum">${opsNet(x.rows, x.w)}</span></span>${lead && !x.f.t ? line(CoCore.sum(Store.D, x.rows, Ops.f.t, x.w)) : ''}<small>${opsWord(x.rows.length)}</small></button>${on ? `<div class="sub">${inside(x)}</div>` : ''}</div>`; };
  return `<section class="isle cuts-l">${N.map(x => group(x, N.length === 1, true)).join('')}</section>`;
}
Acts.cutOpen = d => { const x = Ops.act[d.n]; Ops.open.delete(x.id); Ops.shut.delete(x.id); (x.on ? Ops.shut : Ops.open).add(x.id); opsList(); $('cut-' + x.id)?.focus({ preventScroll: true }); };
Acts.cutMore = d => { Ops.more.set(d.id, (Ops.more.get(d.id) || 50) + 100); opsList(); };
tabSwipe({ tabs: OPS_TABS.map(t => t[0]), now: () => Ops.f.t || '', on: () => pageNow() === Pages.ops, pick: v => Acts.opsTab({ v }) });
/** В файл идёт то же, что на экране: на компьютере поиск понимает ещё и дату. */
Acts.saveCsv = () => { const q = CoCore.low(Ops.f.q).split(/\s+/).filter(Boolean), l = Desk.on ? CoCore.filter(Store.D, { ...Ops.f, q: '' }).filter(x => q.every(w => opsText(x).includes(w))) : CoCore.filter(Store.D, Ops.f); if (!l.length) return toast('Выгружать нечего'); download(`${Store.name.replace(/[\\/:*?"<>|]/g, ' ').trim()} ${now()}.csv`, CoCore.toCsv(Store.D, l), 'text/csv;charset=utf-8'); toast(`В файле ${opsWord(l.length)}`); };
