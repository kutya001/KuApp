'use strict';
/* Запись операции: сумма своей клавиатурой, недавние статьи, кошелёк по умолчанию, дата. То же окно — для правки. */
let En = null;
const sumOf = s => s.split('+').reduce((r, p) => { const a = p ? FinCore.parseMoney(p) : 0; return a === null || r === null ? null : r + a; }, 0);
const showSum = s => s.split('+').map(p => { const [a, b] = p.split(','); return a.replace(/\B(?=(\d{3})+$)/g, '\u00a0') + (b === undefined ? '' : ',' + b); }).join(' + ');
/** Набранное → допустимая запись: до 9 цифр, два знака после запятой, суммы через «+». */
function cleanSum(v) {
  return v.replace(/[.юб]/gi, ',').replace(/[^\d,+]/g, '').replace(/^\++/, '').replace(/\++/g, '+').split('+').map(p => {
    const i = p.indexOf(','); const a = (i < 0 ? p : p.slice(0, i)).replace(/^0+(?=\d)/, '').slice(0, 9);
    return i < 0 ? a : (a || '0') + ',' + p.slice(i + 1).replace(/,/g, '').slice(0, 2);
  }).join('+');
}
/** Часто используемые недавно статьи: из последних 150 операций этого вида. k — только статьи этого вида расхода. */
function recent(t, limit, k = '') {
  const m = new Map(), tx = Store.data.tx, l = t === 'e' ? 'items' : 'srcs'; let n = 0;
  for (let i = tx.length - 1; i >= 0 && n < 150; i--) if (tx[i].t === t && tx[i].i && (!k || tx[i].k === k)) { n++; m.set(tx[i].i, (m.get(tx[i].i) || 0) + 1 - n / 400); }
  const seen = [...m].sort((a, b) => b[1] - a[1]).map(e => refs()[l].get(e[0])).filter(x => x && !x.off && (!k || x.k === k));
  for (const x of Store.data.ref[l]) if (seen.length < limit && !x.off && !seen.includes(x) && (l === 'items' ? !k || x.k === k : !x.t || x.t === t)) seen.push(x);
  return seen.slice(0, limit);
}
/** Виды расходов: чаще используемые — ближе. */
function kindsByUse(sel) {
  const m = new Map(), tx = Store.data.tx; let n = 0;
  for (let i = tx.length - 1; i >= 0 && n < 150; i--) if (tx[i].t === 'e' && tx[i].k) { n++; m.set(tx[i].k, (m.get(tx[i].k) || 0) + 1); }
  return visible('kinds', sel).sort((a, b) => (m.get(b.id) || 0) - (m.get(a.id) || 0));
}
/** Статья расхода по умолчанию вместе с её видом. */
const defItem = () => { const x = defOf('items'); return { i: x?.id || '', k: x?.k || '' }; };
/* En.view — чьи статьи показаны: id вида расхода, пусто — недавние любого вида. Это только вид окна, в запись не идёт */
function openEntry(x, type = 'e', preset) {
  const def = defOf('wallets'), d = FinCore.today();
  En = x ? { ...x, edit: x.id, neg: x.a < 0, sum: fmt(Math.abs(x.a)).replace(/\u00a0/g, '').replace(/,00$/, '') }
    : { t: type, sum: '', d, w: def?.id || '', w2: '', k: '', i: '', p: '', n: '', m: d.slice(0, 7), ...(type === 'e' ? defItem() : {}), ...preset };
  En.view = En.t === 'e' ? En.k : '';
  En.was = JSON.stringify(En);
  const keys = ['7', '8', '9', 'del', '4', '5', '6', '+', '1', '2', '3', ',', '0', '00', 'ok'];
  const s = En.sheet = openSheet({
    title: x ? 'Правка операции' : preset ? 'Повторить операцию' : 'Новая операция', cls: 'entry', focus: '#en-sum',
    guard: async () => { const { sheet, was, lit, ...now } = En; now.view = JSON.parse(was).view; return JSON.stringify(now) === was || !En.sum || KuArcade.confirm('Введённое не сохранится.', { title: 'Закрыть без записи?', ok: 'Закрыть', cancel: 'Продолжить ввод' }); },
    body: `<div class="en-top"><div id="en-type"></div><div class="en-sum"><label for="en-sum" class="lbl">Сумма, ${esc(cur())}</label><input id="en-sum" inputmode="none" autocomplete="off" placeholder="0" maxlength="60" aria-describedby="en-total"><output id="en-total"></output></div></div>
      <div class="en-fields" id="en-fields"></div>
      <div class="en-pad" role="group" aria-label="Клавиатура суммы">${keys.map(k => k === 'ok' ? `<button type="button" class="ok" id="en-ok">${x ? 'Сохранить' : 'Записать'}</button>` : `<button type="button" data-key="${k}" ${k === 'del' ? 'aria-label="Стереть"' : ''}>${k === 'del' ? ic('erase') : k}</button>`).join('')}</div>`
  });
  const inp = s.$('#en-sum');
  const setSum = v => { En.sum = cleanSum(v); inp.value = showSum(En.sum); const a = sumOf(En.sum); s.$('#en-total').textContent = En.sum.includes('+') && a ? '= ' + fmt(a) : En.neg ? 'возврат, со знаком минус' : ''; litPrice(); };
  s.drop = dropEntry;
  inp.oninput = () => setSum(inp.value); setSum(En.sum);
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); saveEntry(); } };
  s.$('.en-pad').onclick = e => { const k = e.target.closest('[data-key]')?.dataset.key; if (k) setSum(k === 'del' ? En.sum.slice(0, -1) : En.sum + k); };
  s.$('#en-ok').onclick = saveEntry;
  drawEntry();
}
function drawEntry() {
  const s = En.sheet, big = En.t === 'e' ? 'e' : En.t === 'm' ? 'm' : 'i', chip = (act, v, n, on) => `<button type="button" class="chip" data-act="${act}" data-v="${esc(v)}" aria-pressed="${on}">${esc(n)}</button>`;
  s.$('#en-type').innerHTML = seg('enType', [['e', 'Расход'], ['i', 'Доход'], ['m', 'Перевод']], big, 'Вид операции') + (big === 'i' ? seg('enType', [['i', 'Выплата'], ['a', 'Начисление'], ['h', 'Удержание']], En.t, 'Вид дохода') : '');
  const wal = (key, label) => `<div class="fld"><span class="lbl">${label}</span><div class="chips">${visible('wallets', En[key]).sort((a, b) => (b.def || 0) - (a.def || 0)).map(w => chip('enWallet', key + ':' + w.id, w.n, En[key] === w.id)).join('')}</div></div>`;
  const y = FinCore.addDays(FinCore.today(), -1), t = FinCore.today();
  let h = '';
  if (big !== 'm') {
    const list = En.t === 'e' ? 'items' : 'srcs', rec = recent(En.t, En.view ? 14 : 7, En.view), sel = refs()[list].get(En.i);
    if (sel && !rec.includes(sel)) rec.unshift(sel);
    if (En.t === 'e') { const kinds = kindsByUse(En.k); if (kinds.length) h += `<div class="fld"><span class="lbl">Вид расхода</span><div class="chips line" id="en-kinds">${chip('enKind', '', 'Недавние', !En.view)}${kinds.map(k => chip('enKind', k.id, k.n, En.view === k.id)).join('')}</div></div>`; }
    h += `<div class="fld"><span class="lbl">Статья${sel && En.t === 'e' && En.k && !En.view ? `: ${esc(nameOf('kinds', En.k))}` : ''}</span><div class="chips" id="en-items">${rec.map(r => chip('enItem', r.id, r.n, En.i === r.id)).join('')}<button type="button" class="chip more" data-act="enAll">Все статьи…</button></div></div>`;
  }
  const isFuel = En.t === 'e' && FinCore.isFuel(refs().items.get(En.i)), lit = isFuel && FinCore.parseLitres(En.n);
  if (!isFuel && En.lit && En.n === En.lit) En.n = En.lit = '';                                                   // выбрали другую статью — литры от топлива не нужны
  if (isFuel) h += `<div class="fld"><label class="lbl" for="en-l">Литры</label><div class="en-lit"><input id="en-l" inputmode="decimal" autocomplete="off" maxlength="7" placeholder="0" value="${lit ? String(lit.l).replace('.', ',') : ''}" aria-describedby="en-price"><output id="en-price" class="hint"></output></div></div>`;
  h += big === 'm' ? wal('w', 'Откуда') + wal('w2', 'Куда') : 'ei'.includes(En.t) ? wal('w', En.t === 'e' ? 'Из кошелька' : 'В кошелёк') : '<p class="hint">Расчёт с работодателем: остаток кошелька не меняется.</p>';
  h += `<div class="fld"><span class="lbl">Дата</span><div class="chips">${chip('enDate', t, 'Сегодня', En.d === t)}${chip('enDate', y, 'Вчера', En.d === y)}<input type="date" id="en-date" aria-label="Дата" value="${En.d}"></div></div>`;
  if (big === 'i') { const months = []; for (let i = 1; i > -24; i--) months.push(FinCore.addMonths(t.slice(0, 7), i)); if (!months.includes(En.m)) months.push(En.m);
    h += `<label class="fld"><span class="lbl">За какой месяц</span><select id="en-m">${months.map(m => `<option value="${m}" ${m === En.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>`; }
  if (big !== 'm') h += `<div class="fld"><span class="lbl">Контрагент</span><button type="button" class="field-btn" data-act="enParty"><span>${esc(nameOf('parties', En.p) || 'Не указан')}</span>${ic('down')}</button></div>`;
  h += `<label class="fld"><span class="lbl">Примечание</span><input id="en-n" maxlength="500" autocomplete="off" value="${esc(En.n)}" placeholder="Необязательно"></label>`;
  const box = s.$('#en-fields'), top = box.scrollTop, left = s.$('#en-kinds')?.scrollLeft || 0; box.innerHTML = h; box.scrollTop = top;
  const line = s.$('#en-kinds'), on = line?.querySelector('[aria-pressed=true]'); if (on) { line.scrollLeft = left; const a = on.offsetLeft - line.offsetLeft, w = line.clientWidth; if (a < line.scrollLeft || a + on.offsetWidth > line.scrollLeft + w) line.scrollLeft = a - (w - on.offsetWidth) / 2; }
  s.$('#en-date').onchange = e => { if (FinCore.isDate(e.target.value)) { const same = En.m === En.d.slice(0, 7); En.d = e.target.value; if (same && !En.edit) En.m = En.d.slice(0, 7); drawEntry(); } };
  s.$('#en-n').oninput = e => { En.n = e.target.value; if (isFuel) { const p = FinCore.parseLitres(En.n); s.$('#en-l').value = p ? String(p.l).replace('.', ',') : ''; litPrice(); } };
  if (isFuel) s.$('#en-l').oninput = e => { const v = e.target.value.trim(), l = v ? FinCore.parseQty(v) : 0; if (l === null || l > 500) return litPrice('Число не распознано'); En.n = En.lit = FinCore.setLitres(En.n, l, lastFuel()); s.$('#en-n').value = En.n; litPrice(); };
  litPrice();
  if (s.$('#en-m')) s.$('#en-m').onchange = e => { En.m = e.target.value; };
}
/** Чем заправлялись в прошлый раз: с этого слова начнётся примечание. */
const lastFuel = () => { const ids = FinCore.fuelIds(Store.data), tx = Store.data.tx; for (let i = tx.length - 1; i >= 0; i--) if (tx[i].t === 'e' && ids.has(tx[i].i)) { const n = FinCore.parseLitres(tx[i].n)?.n; if (n) return n; } return 'Бензин'; };
/** Рядом с литрами — цена за литр: видно, если ошиблись цифрой. */
function litPrice(err) { const o = En.sheet?.$('#en-price'); if (!o) return; const p = FinCore.parseLitres(En.n), a = sumOf(En.sum); o.textContent = err || (p && a ? `${fmtShort(Math.round(a / p.l))} ${cur()} за литр` : 'запишем в примечание'); }
/** После нажатия перерисовываем поля и возвращаем фокус на ту же кнопку. */
function redrawEntry(act, v) { drawEntry(); [...En.sheet.el.querySelectorAll(`[data-act="${act}"]`)].find(b => b.dataset.v === v)?.focus({ preventScroll: true }); }
Acts.enType = d => { if (d.v === En.t) return; if ((d.v === 'e') !== (En.t === 'e') || d.v === 'm') { En.i = ''; En.k = ''; En.view = ''; if (d.v === 'e' && !En.edit) { Object.assign(En, defItem()); En.view = En.k; } } En.t = d.v; if (d.v === 'm') { if (En.w2 === En.w) En.w2 = ''; } if (!En.w) En.w = defOf('wallets')?.id || ''; redrawEntry('enType', d.v); };
Acts.enWallet = d => { const i = d.v.indexOf(':'), key = d.v.slice(0, i), id = d.v.slice(i + 1), other = key === 'w' ? 'w2' : 'w'; if (En.t === 'm' && En[other] === id) En[other] = En[key]; En[key] = id; redrawEntry('enWallet', d.v); };
Acts.enItem = d => { if (En.i === d.v) { En.i = ''; En.k = En.view; } else setItem(d.v); redrawEntry('enItem', d.v); };
/** Сначала вид, потом статья. Без статьи запись уйдёт на сам вид; «Недавние» — статьи любых видов. */
Acts.enKind = d => { En.view = d.v; if (d.v ? En.k !== d.v : !En.i) { En.i = ''; En.k = d.v; } redrawEntry('enKind', d.v); };
function setItem(id) { En.i = id; if (En.t === 'e') En.k = refs().items.get(id)?.k || ''; else if (!En.edit) { const t = refs().srcs.get(id)?.t; if (t) En.t = t; } }
Acts.enDate = d => { const same = En.m === En.d.slice(0, 7); En.d = d.v; if (same && !En.edit) En.m = d.v.slice(0, 7); redrawEntry('enDate', d.v); };
Acts.enAll = () => {
  if (En.t !== 'e') return openPicker({ title: 'Статья дохода', none: 'Без статьи', sel: En.i, groups: [['a', 'Начисления'], ['h', 'Удержания'], ['i', 'Выплаты'], ['', 'Прочие']].map(([t, n]) => ({ head: { n }, list: visible('srcs', En.i).filter(x => (x.t || '') === t) })),
    onPick: id => { if (id) setItem(id); else En.i = ''; drawEntry(); }, onNew: n => editRef('srcs', null, { n, t: En.t }, id => { setItem(id); drawEntry(); }) });
  const items = visible('items', En.i), kinds = visible('kinds', En.k), loose = items.filter(x => !kinds.some(k => k.id === x.k));
  openPicker({ title: 'Статья расхода', none: 'Без статьи', sel: En.i || En.k, groups: [...kinds.map(k => ({ head: k, list: items.filter(x => x.k === k.id) })), { head: { n: 'Без вида' }, list: loose }],
    onPick: id => { if (refs().kinds.has(id) && !refs().items.has(id)) { En.k = id; En.i = ''; } else if (id) setItem(id); else { En.i = ''; En.k = ''; } En.view = En.k; drawEntry(); },
    onNew: n => editRef('items', null, { n, k: En.k }, id => { setItem(id); En.view = En.k; drawEntry(); }) });
};
Acts.enParty = () => {
  const all = visible('parties', En.p), kinds = visible('pkinds');
  openPicker({ title: 'Контрагент', none: 'Не указан', sel: En.p, groups: [...kinds.map(k => ({ head: { n: k.n }, list: all.filter(x => x.k === k.id) })), { head: kinds.length ? { n: 'Без вида' } : null, list: all.filter(x => !kinds.some(k => k.id === x.k)) }],
    onPick: id => { En.p = id; drawEntry(); }, onNew: n => editRef('parties', null, { n }, id => { En.p = id; drawEntry(); }) });
};
/** «Назад» второй раз подряд: закрываем без вопроса, но введённое можно вернуть. */
function dropEntry() {
  const { sheet, was, ...v } = En; sheet.close();
  toast('Операция не записана', 'Вернуть', () => { const x = v.edit && Store.data.tx.find(y => y.id === v.edit); if (v.edit && !x) return toast('Этой операции уже нет'); openEntry(x || null, v.t); Object.assign(En, v); const i = En.sheet.$('#en-sum'); i.value = v.sum; i.oninput(); drawEntry(); });
}
function saveEntry() {
  const a = sumOf(En.sum), bad = !a ? 'Введите сумму' : a > FinCore.MAX_SUM ? 'Сумма слишком большая' : En.t === 'm' && (!En.w || !En.w2) ? 'Выберите, откуда и куда перевод' : En.t === 'm' && En.w === En.w2 ? 'Кошельки должны быть разными' : 'ei'.includes(En.t) && !En.w && !En.edit ? 'Выберите кошелёк' : '';
  if (bad) { toast(bad); if (!a) En.sheet.$('#en-sum').focus(); return; }
  const x = { id: En.edit || FinCore.newId(), t: En.t, d: En.d, a: En.neg ? -a : a, w: 'ah'.includes(En.t) && !En.edit ? '' : En.w, w2: En.t === 'm' ? En.w2 : '', k: En.t === 'e' ? En.k : '', i: En.t === 'm' ? '' : En.i, p: En.t === 'm' ? '' : En.p, n: En.n.trim(), m: 'iah'.includes(En.t) ? En.m || En.d.slice(0, 7) : '' };
  const ts = En.edit ? En.ts : FinCore.nowStamp(); if (ts) x.ts = ts;
  const plan = !En.edit && En.plan && (x.t === 'e' || x.t === 'i') ? En.plan : null;      // запись из календаря закрывает платёж
  const old = En.edit && Store.data.tx.find(y => y.id === En.edit);
  const put = (from, to) => Store.change(D => { if (plan && to && !from) D.plans = D.plans.map(r => r.id === plan.id ? { ...r, ['x' + plan.ym]: to.id } : r); const i = from ? D.tx.findIndex(y => y.id === from.id) : -1; if (from && i < 0) return; if (from && to) D.tx[i] = to; else if (from) D.tx.splice(i, 1); else D.tx.push(to); });
  if (!put(old || null, x)) return;
  En.sheet.close(); refresh();
  toast(`${old ? 'Изменено' : 'Записано'}: ${itemName(x).toLowerCase()}, ${fmtShort(x.a)}`, 'Отменить', () => { if (put(x, old || null)) { refresh(); toast('Отменено'); } });
}
Acts.delTx = d => {
  const x = Store.data.tx.find(y => y.id === d.id), imported = x && /^[EIM]/.test(x.id); if (!x) return;
  const at = Store.data.tx.indexOf(x);
  if (!Store.change(D => { D.tx.splice(D.tx.indexOf(x), 1); if (imported) D.ref.dead.push(x.id); })) return;      // помним удалённые: повторный импорт их не вернёт
  refresh();
  toast('Операция удалена', 'Отменить', () => { if (Store.change(D => { D.tx.splice(at, 0, x); D.ref.dead = D.ref.dead.filter(id => id !== x.id); })) { refresh(); toast('Операция возвращена'); } });
};
Acts.addTx = d => { if (Store.empty) return go('home'); openEntry(null, d.t || 'e'); };
/** Такая же операция сегодняшним числом: сумму можно поправить перед записью. */
Acts.copyTx = d => { const x = Store.data.tx.find(y => y.id === d.id); if (!x) return; sheets.at(-1)?.close(); const { t, w, w2, k, i, p, n } = x; openEntry(null, t, { t, w: refs().wallets.get(w)?.off ? '' : w, w2: refs().wallets.get(w2)?.off ? '' : w2, k, i, p, n, neg: x.a < 0, sum: fmt(Math.abs(x.a)).replace(/\u00a0/g, '').replace(/,00$/, '') }); };
Acts.editTx = d => { const x = Store.data.tx.find(y => y.id === d.id); if (x) openEntry(x); };
