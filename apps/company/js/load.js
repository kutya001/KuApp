'use strict';
/* Загрузка выписок: файл → что в нём нового → статьи сразу группам похожих строк → запись одной пачкой. Разбирает CoBank, здесь только экран. */
let Load = null;                                      // { list выписки, accs: счёт → { w id кошелька, fresh новый? }, items, pick: группа → выбор, fix: счёт → исправить остаток, say: строка → то же или другое, unread: непрочитанные файлы }
Acts.pickFile = () => { $('file').value = ''; $('file').click(); };
$('file').onchange = async e => {
  const files = [...e.target.files]; if (!files.length) return;
  if (files.some(f => /\.(zip|rar|7z)$/i.test(f.name))) return toast('Это архив: распакуйте его и выберите файл .xlsx');
  if (files.reduce((s, f) => s + f.size, 0) > 30e6) return toast('Файлы слишком большие: не больше 30 МБ за раз');
  await busy(async () => {
    const list = [], tables = [], bad = []; let why = null;
    for (const f of files) try {      // каждый файл отдельно: непрочитанный называем, а не пропускаем молча
      const book = await FinXlsx.readBook([{ name: f.name, buf: await f.arrayBuffer() }]); if (CoBank.isTable(book)) { tables.push(...book.sheets); continue; }
      for (const s of CoBank.parse(book)) { const W = [...Store.D.wallet.values()].find(x => x.acc === s.acc); if (W && W.cur !== s.cur) throw new Error(`Выписка в ${s.cur}, а кошелёк «${W.n}» — в ${W.cur}`); if (!list.some(q => q.acc === s.acc && q.from === s.from && q.to === s.to && q.rows.length === s.rows.length)) list.push(s); }
    } catch (e) { why ||= e; bad.push([f.name, e.message]); }
    if (!list.length && !tables.length) throw why; if (list.length && tables.length) throw new Error('Свою таблицу и выписки загружайте по отдельности');
    if (tables.length) { Load = { table: CoBank.table({ sheets: tables }, Store.D), unread: bad, done: 0 }; go('load'); return; }
    Load = { list, accs: {}, pick: {}, fix: {}, say: {}, unread: bad };
    for (const s of list) if (!Load.accs[s.acc]) {
      const flat = t => CoCore.low(t).replace(/\s+/g, ' ').trim(), all = [...Store.D.wallet.values()], w = all.find(x => x.acc === s.acc), n = s.acc === 'finik' ? 'Finik' : `${s.bank.replace(/ /g, '\u00a0')}\u00a0${s.acc.slice(-4)}`;
      const fresh = { n, cur: s.cur, acc: s.acc, open: [...list].filter(q => q.acc === s.acc).sort((a, b) => a.from < b.from ? -1 : 1)[0].open || 0 }, same = all.find(x => !x.acc && x.cur === s.cur && flat(x.n) === flat(n));      // кошелёк из своей таблицы: номера счёта у него ещё нет
      Load.accs[s.acc] = w ? { w: w.id } : same ? { w: same.id, acc: s.acc, keep: fresh } : { w: FinCore.newId(), fresh };
    }
    replan(); go('load');
  }, 'Читаем файл…');
};
/** Справочники вместе с кошельками, которые появятся при записи. */
const loadData = () => { const D = { ...Store.D, wallet: new Map(Store.D.wallet) }; for (const a of Object.values(Load.accs)) if (a.fresh) D.wallet.set(a.w, { ...a.fresh, id: a.w }); else if (a.acc) D.wallet.set(a.w, { ...D.wallet.get(a.w), acc: a.acc }); return D; };
const loadMap = () => Object.fromEntries(Object.entries(Load.accs).map(([k, a]) => [k, a.w]));
function replan() { Load.items = CoBank.plan(Load.list, loadData(), loadMap(), Load.say); Load.ver = Store.ver; }
/** Операция строки вместе с тем, что выбрано для её группы. */
function loadOp(it) {
  const c = it.like && Load.pick[it.like]; if (!it.op || !c || it.st !== 'new') return it.op; const o = { ...it.op };
  if (c.w2) { delete o.art; delete o.p; delete o.tech; return { ...o, t: 'move', ...(o.t === 'out' ? { w: o.w, w2: c.w2 } : { w: c.w2, w2: o.w }) }; }
  if (c.tech) { delete o.art; o.tech = 1; return o; } delete o.tech;
  for (const k of ['art', 'p', 'pr']) if (k in c) { if (c[k]) o[k] = c[k]; else delete o[k]; } return o;
}
/** Новые строки, которым нужна статья, группами. */
function loadGroups() {
  const m = new Map(); for (const it of Load.items) if (it.st === 'new' && it.like && !it.r.tech) { const g = m.get(it.like) || m.set(it.like, { id: it.like, items: [], sum: 0, t: it.r.t }).get(it.like); g.items.push(it); g.sum += it.r.a; }
  for (const g of m.values()) { g.op = loadOp(g.items[0]); g.ready = !!(g.op.art || g.op.t === 'move' || g.op.tech && Load.pick[g.id]?.tech); }
  return [...m.values()];
}
const cardName = r => { const s = r.det.replace(/\s+/g, ' '); const m = /Торговая точка (?:другого банка)?\s*(.+)$/i.exec(s); return m ? m[1] : r.who.replace(/\b\d{16}\b/g, '').trim() || s; };
Pages.load = {
  title: 'Выписки', tab: 'more', up: 'more', add: () => Load ? [] : [{ act: 'pickFile', n: 'Файл' }],
  dock: () => Load && Store.edit ? `<div class="save-bar"><button type="button" class="btn" data-act="loadStop">Отмена</button><button type="button" class="btn main" data-act="${Load.table ? 'tableSave' : 'loadSave'}" ${Load.ready ? '' : 'disabled'}>${Load.ready || 'Новых строк нет'}</button></div>` : '',
  draw(main) {
    if (!Store.edit) { main.innerHTML = '<div class="narrow"><section class="card"><p class="empty">Загружать выписки могут владелец и бухгалтер.</p></section></div>'; return; }
    if (Load?.table) return drawTable(main);
    if (!Load) {
      const last = [...Store.D.wallet.values()].filter(w => w.acc).map(w => [w, Store.D.ops.findLast ? Store.D.ops.findLast(x => x.src && (x.w === w.id || x.w2 === w.id)) : [...Store.D.ops].reverse().find(x => x.src && (x.w === w.id || x.w2 === w.id))]).filter(x => x[1]);
      main.innerHTML = `<div class="narrow"><section class="card start"><h2>Загрузите выписку</h2><p>Понимаю выписки Бакай Банка и Finik в .xlsx. Можно выбрать сразу несколько файлов: переводы между своими счетами тогда соединятся в одну запись.</p><button type="button" class="btn main" data-act="pickFile">Выбрать файлы</button><p class="hint">Повторно загружать не страшно: то, что уже записано, пропускается. Файл читается на этом устройстве, на сервер уходят только записи.</p></section>
        ${last.length ? `<section class="card rows"><h3>Что уже загружено</h3>${last.map(([w, x]) => `<div class="row"><span>${esc(w.n)}</span><span class="soft">по ${dateRu(x.d)}</span></div>`).join('')}</section>` : ''}
        <section class="card"><h3>Своя таблица</h3><p class="hint" style="margin-top:6px">Можно загрузить .xlsx или .csv со столбцами «Дата», «Тип» (приход, расход, перевод), «Сумма», «Кошелёк», а по желанию — «Кошелёк на», «Статья», «Вид операции», «Контрагент», «Проект», «Месяц начисления», «Примечание». В таком же виде KuApp выгружает операции в Excel.</p></section></div>`; return;
    }
    if (Load.ver !== Store.ver) replan();
    const D = loadData(), map = loadMap(), withPick = Load.items.map(i => ({ ...i, op: loadOp(i) })), C = CoBank.checks(Load.list, withPick, D, map), G = loadGroups(), n = s => Load.items.filter(i => i.st === s).length, moves = withPick.filter(i => i.op && i.op.t === 'move'), tech = withPick.filter(i => i.st === 'new' && i.op?.tech), fresh = withPick.filter(i => i.op).length, todo = G.filter(g => !g.ready), ok = G.filter(g => g.ready);
    const list = (name, l, sub) => l.length ? `<details><summary>${name}: ${l.length}</summary><p class="hint">${sub}</p>${l.map(i => `<div class="row"><span>${esc(i.op.t === 'move' ? `${D.wallet.get(i.op.w)?.n} → ${D.wallet.get(i.op.w2)?.n}` : cardName(i.r))}<small>${dateRu(i.r.d)} · ${esc(i.r.det.slice(0, 90))}</small></span><span class="sum">${fmt(i.r.a)}</span></div>`).join('')}</details>` : '';
    const st = C.map(c => { const a = Load.accs[c.S.acc], m = Load.items.filter(i => i.S === c.S), news = m.filter(i => i.st !== 'done').length;
      return `<section class="card st"><div class="card-head"><h3>${esc(c.S.bank)}${c.S.acc.length > 5 ? ' …' + c.S.acc.slice(-4) : ''}</h3><small>${dateRu(c.S.from)} — ${dateRu(c.S.to)}</small></div>${a.fresh || a.acc ? `<div class="fld"><span class="lbl" id="l-acc">Этот счёт — кошелёк</span><button type="button" class="field-btn" data-act="loadWallet" data-id="${esc(c.S.acc)}" aria-labelledby="l-acc v-acc"><span id="v-acc">${a.fresh ? `Новый: ${esc(a.fresh.n)}` : esc(D.wallet.get(a.w)?.n)}</span>${ic('down')}</button></div>` : `<p>${esc(D.wallet.get(a.w)?.n)}</p>`}
        <p class="hint">Строк ${c.S.rows.length}: новых ${news}${m.length - news ? `, уже записано ${m.length - news}` : ''}${c.S.skipped ? `, неуспешных пропущено ${c.S.skipped}` : ''}</p>${c.S.broken ? `<p class="no">В файле не сходится остаток между строками (${c.S.broken}): похоже, часть строк пропала. Скачайте выписку заново.</p>` : ''}
        ${c.diff === null ? `<p class="hint">Остатка в этой выписке нет. По записям на ${dateRu(c.S.to)} будет ${fmt(c.bal)} ${esc(sign(c.S.cur))} — сверьте с приложением.</p>` : !c.diff ? `<p class="ok">Остаток сходится с банком: ${fmt(c.close)} ${esc(sign(c.S.cur))}</p>` : Load.fix[c.S.acc] ? `<p class="ok">Начальный остаток будет исправлен на ${fmt(c.diff)}, и на ${dateRu(c.S.to)} всё сойдётся: ${fmt(c.close)}</p>` : `<p class="no">Не сходится: в банке ${fmt(c.close)}, по записям ${fmt(c.bal)}, разница ${fmt(c.diff)} ${esc(sign(c.S.cur))}.</p><p class="hint">${c.early ? 'Есть записи раньше начала этой выписки. Если какой-то выписки не хватает, загрузите сначала её.' : 'Обычно это значит, что не хватает более ранней выписки или начальный остаток другой.'}</p>${C.every(q => q.S.acc !== c.S.acc || q.diff === c.diff) ? `<button type="button" class="link act" data-act="loadFix" data-id="${esc(c.S.acc)}">Исправить начальный остаток</button>` : '<p class="hint">У выписок этого счёта разница разная: похоже, не хватает выписки между ними.</p>'}`}</section>`; }).join('');
    const asks = Load.items.filter(i => i.ask), yes = i => i.st === 'join', askCard = asks.length ? `<section class="card"><h3>Проверьте: ${asks.length}</h3><p class="hint">Эти строки похожи на то, что уже записано. «То же» — останется одна запись, «Разные» — будет две.</p>${asks.map(i => `<div class="grp"><div class="line"><span><b>${esc(cardName(i.r))}</b></span><span class="sum ${i.r.t === 'in' ? 'good' : ''}">${i.r.t === 'in' ? '+' : '−'}${fmtShort(i.r.a)}</span></div><small class="det">${dateRu(i.r.d)} · ${esc(i.r.det)}</small><p class="hint">Уже есть: ${dateRu(i.ask.x.d)}, ${esc(CoCore.TYPES[i.ask.x.t].toLowerCase())}, ${esc(opName(i.ask.x))}${i.ask.x.n ? '. ' + esc(i.ask.x.n) : ''}</p><div class="chips"><button type="button" class="chip" data-act="loadSay" data-v="same" data-id="${esc(i.key)}" aria-pressed="${yes(i)}">То же</button><button type="button" class="chip" data-act="loadSay" data-v="other" data-id="${esc(i.key)}" aria-pressed="${!yes(i)}">Разные</button></div></div>`).join('')}</section>` : '';
    const grp = g => { const r = g.items.at(-1).r, o = g.op, act = f => `data-act="loadPick" data-k="${f}" data-id="${esc(g.id)}"`; return `<div class="grp"><div class="line"><span><b>${esc(cardName(r))}</b></span><span class="sum ${g.t === 'in' ? 'good' : ''}">${g.t === 'in' ? '+' : '−'}${fmtShort(g.sum)}</span></div><small class="det">${g.items.length > 1 ? `${g.items.length} ${plural(g.items.length, 'раз', 'раза', 'раз')}, последний ${dateRu(r.d)}` : dateRu(r.d)} · ${esc(r.det)}</small>
      <div class="chips"><button type="button" class="chip ${g.ready ? '' : 'none'}" ${act('art')}>${esc(o.t === 'move' ? `Перевод: ${D.wallet.get(o.t === 'move' && g.t === 'out' ? o.w2 : o.w)?.n}` : o.tech ? 'Технические' : nameOf('art', o.art) || 'Выбрать статью')}</button>${o.t === 'move' || o.tech ? '' : `<button type="button" class="chip ${o.p ? '' : 'none'}" ${act('p')}>${esc(nameOf('party', o.p) || 'Контрагент')}</button>`}</div></div>`; };
    Load.ready = fresh ? `Записать ${fresh}` : C.some(c => Load.fix[c.S.acc] && c.diff) ? 'Исправить остаток' : '';
    main.innerHTML = `<div class="narrow">${unread()}${st}${askCard}${todo.length ? `<section class="card"><h3>Что это было? ${todo.length}</h3><p class="hint">Выберите статью — она поставится всем похожим строкам, а в следующий раз подставится сама. Можно и пропустить: запись попадёт в «Без статьи».</p>${todo.map(grp).join('')}</section>` : ''}${ok.length ? `<section class="card"><h3>Разнесено: ${ok.length}</h3><p class="hint">По прошлым записям и вашему выбору. Нажмите, чтобы изменить.</p>${ok.map(grp).join('')}</section>` : ''}
      ${moves.length || tech.length ? `<section class="card">${list('Переводы между своими кошельками', moves, 'Одна запись на перевод: не доход и не расход.')}${list('Технические суммы банка', tech, 'Деньги, которые банк на время добавил и забрал, и переводы самой себе без второй стороны. Меняют остаток, но не прибыль.')}</section>` : ''}</div>`;
  }
};
Acts.loadStop = async () => { if (Object.keys(Load?.pick || {}).length && !await KuArcade.confirm('Выбранные статьи не сохранятся.', { title: 'Отменить загрузку?', ok: 'Отменить загрузку', cancel: 'Продолжить' })) return; Load = null; refresh(); };
Acts.loadSay = ({ id, v }) => { Load.say[id] = v; replan(); refresh(); };
const unread = () => Load.unread?.length ? `<section class="card"><p class="no">Не прочитано файлов: ${Load.unread.length}</p>${Load.unread.map(([n, t]) => `<p class="hint"><b>${esc(n)}</b>: ${esc(t)}</p>`).join('')}</section>` : '';
Acts.loadFix = ({ id }) => { Load.fix[id] = 1; refresh(); };
Acts.loadWallet = ({ id }) => { const a = Load.accs[id], S = Load.list.find(s => s.acc === id); a.keep ||= a.fresh;
  openPicker({ title: 'Какой это кошелёк?', sel: a.fresh ? '+' : a.w, groups: [{ head: null, list: [{ id: '+', n: `Новый: ${a.keep.n}` }, ...visible('wallet').filter(w => !w.acc && w.cur === S.cur && !Object.entries(Load.accs).some(([k, q]) => k !== id && q.w === w.id))] }], onPick: v => { Load.accs[id] = v === '+' ? { w: FinCore.newId(), fresh: a.keep, keep: a.keep } : { w: v, acc: id, keep: a.keep }; replan(); refresh(); } }); };
Acts.loadPick = ({ k, id }) => {
  const g = loadGroups().find(x => x.id === id), o = g.op, set = c => { Load.pick[id] = { ...(c.w2 || c.tech ? {} : { ...Load.pick[id], w2: '', tech: 0 }), ...c }; refresh(); };
  if (k === 'p') return openPicker({ title: 'Контрагент', groups: listOf('party', o.p), sel: o.p, none: 'Не указан', onPick: v => set({ p: v }), onNew: n => quickNew('party', n, {}, v => set({ p: v })) });
  const own = [...loadData().wallet.values()].filter(w => w.id !== g.items[0].w && !w.off && w.cur === loadData().wallet.get(g.items[0].w)?.cur).map(w => ({ id: '>' + w.id, n: w.n }));
  openPicker({ title: g.t === 'in' ? 'Откуда деньги?' : 'На что?', sel: o.art, none: 'Без статьи', groups: [...artGroups(g.t, o.art), { head: { n: g.t === 'in' ? 'Не доход' : 'Не расход' }, list: [...own.map(w => ({ ...w, n: `Перевод: ${w.n}` })), { id: '!', n: 'Техническая сумма банка' }] }], onPick: v => set(v[0] === '>' ? { w2: v.slice(1) } : v === '!' ? { tech: 1 } : { art: v }), onNew: n => quickNew('art', n, { t: g.t }, v => set({ art: v })) });
};
Acts.loadSave = async () => {
  if (Load.ver !== Store.ver) replan(); const D = loadData(), map = loadMap(), list = Load.items.map(i => ({ ...i, op: loadOp(i) })), items = [], C = CoBank.checks(Load.list, list, D, map), fix = {};
  for (const c of C) if (Load.fix[c.S.acc] && c.diff) fix[c.S.acc] = c.diff;
  for (const [acc, a] of Object.entries(Load.accs)) { const W = D.wallet.get(a.w), add = fix[acc] || 0; if (a.fresh || a.acc || add) items.push({ k: 'wallet', i: a.w, d: clean({ ...W, open: (W.open || 0) + add }) }); }
  for (const i of list) if (i.op) items.push({ k: 'op', i: i.id || FinCore.newId(), d: clean(i.op) });
  if (!items.length) return; if (items.length > 3000) return toast('За один раз — не больше 3000 строк. Возьмите выписку за меньший срок');
  const n = items.filter(x => x.k === 'op').length, left = list.filter(i => i.op && CoCore.MONEY(i.op) && !i.op.art).length;
  if (await put(items, '', 'Выписка')) { Load = null; go(left ? 'ops' : 'home'); if (left) { Ops.f = { art: '-' }; refresh(); } toast(`Записано: ${opsWord(n)}${left ? `. Без статьи осталось ${left}` : ''}`); }
};

/* ── Своя таблица ── */
function drawTable(main) {
  const R = Load.table; Load.ready = R.n ? `Записать ${R.n}` : '';
  main.innerHTML = `<div class="narrow">${unread()}<section class="card"><h3>Таблица прочитана</h3><p>Новых записей: <b>${R.n}</b>${R.same ? `, уже были: ${R.same}` : ''}${R.made ? `. В справочники добавится: ${R.made}` : ''}</p>${R.bad.length ? `<details open><summary>Не записать: ${R.bad.length}</summary>${R.bad.slice(0, 50).map(([r, t]) => `<div class="row"><span>Строка ${r}</span><span class="soft">${esc(t)}</span></div>`).join('')}</details>` : ''}</section></div>`;
}
Acts.tableSave = async () => {
  const R = Load.table, refs = R.items.filter(x => x.k !== 'op' && x.k !== 'rate'), rest = R.items.filter(x => x.k === 'op' || x.k === 'rate'); if (refs.length > 3000) return toast('Слишком много новых названий в справочниках');
  const all = [...refs, ...rest];   const ok = await busy(async () => { for (; Load.done < all.length; Load.done += 3000) await Store.save(all.slice(Load.done, Load.done + 3000), 'Таблица'); }, 'Записываем…');
  if (!ok) { if (Load.done) toast(`Записано ${Load.done} из ${all.length}. Нажмите «Записать» ещё раз — продолжим с этого места`); return; }
  Load = null; go('home'); toast(`Записано: ${R.n}`);
};
