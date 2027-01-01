'use strict';
/* Авто: пробег по датам, километры за месяц, напоминания по пробегу («замена масла на 180 000 км») и сами машины. */
const kmText = n => n.toLocaleString('ru-RU') + '\u00a0км';
const litres = n => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + '\u00a0л';
/** Строка «Литры» в карточке операции. */
const fuelFact = x => { const p = x.t === 'e' && FinCore.isFuel(refs().items.get(x.i)) && FinCore.parseLitres(x.n); return p && ['Литры', `${p.l.toLocaleString('ru-RU')}\u00a0л по ${fmtShort(Math.round(Math.abs(x.a) / p.l))}`]; };
/** Остров «Топливо» в «Авто»: этот год, подробности — в отчёте. */
function fuelCard() {
  const y = FinCore.today().slice(0, 4), f = FinCore.fuel(Store.shown, y); if (!f.l) return '';
  return `<section class="card fuel"><div class="card-head"><h3>Топливо, ${y} год</h3><button type="button" class="link" data-act="repFuel" data-p="${y}">Подробно</button></div>${fuelStat(f)}</section>`;
}
/** Напоминания, которым пора или скоро, — только у машин, на которых ездят. */
const autoAlarms = () => { const A = Store.data.auto, off = new Set(A.cars.filter(c => c.off).map(c => c.id)); return A.ev.filter(x => !off.has(x.c) && ['late', 'soon'].includes(FinCore.due(A, x).st)); };
Pages.auto = {
  title: 'Авто', tab: 'more', up: 'more',
  add: () => Store.data.auto.cars.length ? [{ act: 'addKm', n: 'Пробег', ic: 'car' }, { act: 'addEv', n: 'Напоминание', ic: 'bell', c: lastCar() }, { act: 'addCar', n: 'Машина', ic: 'plus' }] : [{ act: 'addKm', n: 'Пробег' }],
  draw(main) {
    const A = Store.data.auto, car = id => A.cars.find(c => c.id === id), km = kmText;
    const cars = [...new Set([...A.cars.map(c => c.id), ...A.log.map(x => x.c), ...A.ev.map(x => x.c)])].sort((a, b) => (car(a)?.off || 0) - (car(b)?.off || 0));
    main.innerHTML = `<div class="narrow">${fuelCard()}${cars.map(id => {
      const c = car(id), log = A.log.filter(x => x.c === id), last = log.at(-1), first = log[0], end = new Map(); for (const x of log) end.set(x.d.slice(0, 7), x.km);
      const ms = [...end.keys()], run = ms.map((m, i) => ({ m, km: i ? end.get(m) - end.get(ms[i - 1]) : end.get(m) - first.km })).slice(-12).reverse(), max = Math.max(1, ...run.map(r => r.km));
      const ev = A.ev.filter(x => x.c === id).sort((a, b) => (a.ok || 0) - (b.ok || 0) || a.km - b.km), title = esc(c?.n || 'Без машины');
      return `<section class="card ${c?.off ? 'dim' : ''}"><div class="card-head"><h3>${title}</h3>${c ? `<button type="button" class="icon-btn" data-act="editCar" data-id="${esc(id)}" aria-label="Изменить: ${title}">${ic('edit')}</button>` : ''}</div>
        ${last ? `<p class="big">${km(last.km)}</p><p class="hint">${dateRu(last.d)}. С ${dateRu(first.d)} пройдено ${km(last.km - first.km)}</p>` : '<p class="empty">Пробег ещё не записан</p>'}${c?.off || c?.buy ? `<p class="hint">${[c.buy && 'Куплена ' + dateRu(c.buy), c.off && 'больше не используется'].filter(Boolean).join(', ')}</p>` : ''}
        ${ev.length ? `<h4>Напоминания</h4><div class="rows">${ev.map(x => { const r = FinCore.due(A, x), hot = !c?.off && (r.st === 'late' || r.st === 'soon'); return `<button type="button" class="row ref ${x.ok ? 'off' : ''}" data-act="openEv" data-id="${esc(x.id)}"><span><b>${esc(x.n)}</b><small class="${hot ? 'bad' : ''}">${evWord(r)}</small></span><span class="sum">${km(x.km)}</span></button>`; }).join('')}</div>` : ''}
        ${last ? `<details class="more" ${c?.off ? '' : 'open'}><summary>Пройдено за месяц</summary>${run.map(r => `<div class="meter"><span class="line"><span>${monthName(r.m)}</span><span class="sum">${km(r.km)}</span></span>${bar(r.km / max, 'net')}</div>`).join('')}</details>
        <details class="more"><summary>Все записи пробега: ${log.length}</summary><div class="rows">${log.slice().reverse().map(x => `<button type="button" class="row" data-act="editKm" data-id="${esc(x.id)}"><span>${dateRu(x.d)}${x.n ? `<small>${esc(x.n)}</small>` : ''}</span><span class="sum">${km(x.km)}</span></button>`).join('')}</div></details>` : ''}</section>`; }).join('') || '<section class="card"><p class="empty">Запишите пробег кнопкой «+» — появится история по месяцам</p></section>'}</div>`;
  }
};
/** Машины для выбора: сначала те, на которых ездят; скрытая — только если уже выбрана. */
const carOpts = sel => { const all = Store.data.auto.cars, on = all.filter(c => !c.off || c.id === sel); return (on.length ? on : all).map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.n)}</option>`).join(''); };
const lastCar = () => { const A = Store.data.auto, on = id => A.cars.some(c => c.id === id && !c.off); for (let i = A.log.length - 1; i >= 0; i--) if (on(A.log[i].c)) return A.log[i].c; return ''; };
Acts.addKm = () => kmSheet(null);
Acts.editKm = d => kmSheet(Store.data.auto.log.find(x => x.id === d.id));
function kmSheet(x) {
  const cars = Store.data.auto.cars, s = openSheet({ title: x ? 'Изменить пробег' : 'Записать пробег', cls: 'small', focus: '#k-km', body: `<form class="form"><label>Пробег, км<input id="k-km" inputmode="numeric" autocomplete="off" value="${x ? x.km : ''}"></label><label>Дата<input id="k-d" type="date" value="${x ? x.d : FinCore.today()}"></label>
    <label>Машина${cars.length ? `<select id="k-c">${carOpts(x ? x.c : lastCar())}</select>` : '<input id="k-new" maxlength="80" value="Моя машина">'}</label><label>Примечание<input id="k-n" maxlength="200" autocomplete="off" value="${esc(x?.n || '')}"></label><button hidden></button></form>`,
    foot: (x ? '<button type="button" class="btn danger" id="k-del">Удалить</button>' : '') + '<button type="button" class="btn main" id="k-ok">Сохранить</button>' });
  const put = fn => { if (Store.change(D => { fn(D.auto, D); D.auto.log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km); })) { s.close(); refresh(); return true; } };
  const save = () => {
    const km = +s.$('#k-km').value.replace(/\s/g, ''), d = s.$('#k-d').value;
    if (!Number.isInteger(km) || km < 0 || km > 1e7 || !s.$('#k-km').value.trim()) return toast('Введите пробег целым числом');
    if (!FinCore.isDate(d)) return toast('Укажите дату');
    if (put(A => { let c = s.$('#k-c')?.value; if (!c) { c = FinCore.newId(); A.cars.push({ id: c, n: s.$('#k-new').value.trim() || 'Моя машина' }); }
      const r = { id: x ? x.id : FinCore.newId(), d, c, km, n: s.$('#k-n').value.trim() }; if (x) A.log = A.log.map(o => o.id === x.id ? r : o); else A.log.push(r); })) toast('Пробег записан');
  };
  s.$('#k-ok').onclick = save; s.$('form').onsubmit = e => { e.preventDefault(); save(); };
  if (x) s.$('#k-del').onclick = () => { if (put((A, D) => { A.log = A.log.filter(o => o.id !== x.id); if (/^O/.test(x.id)) D.ref.dead.push(x.id); })) toast('Запись удалена', 'Отменить', () => { if (Store.change(D => { D.ref.dead = D.ref.dead.filter(id => id !== x.id); D.auto.log.push(x); D.auto.log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km); })) refresh(); }); };
}

/* ── Напоминания ── */
Acts.addEv = d => evSheet(null, d.c);
Acts.editEv = d => { const x = Store.data.auto.ev.find(x => x.id === d.id); if (x) evSheet(x, x.c); };
function evSheet(x, c) {
  const s = openSheet({ title: x ? 'Изменить напоминание' : 'Новое напоминание', cls: 'small', focus: '#e-n', body: `<form class="form"><label>Что сделать<input id="e-n" maxlength="200" autocomplete="off" placeholder="Замена масла" value="${esc(x?.n || '')}"></label>
    <div class="pair"><label>На пробеге, км<input id="e-km" inputmode="numeric" autocomplete="off" value="${x ? x.km : ''}"></label><label>Напомнить за, км<input id="e-b" inputmode="numeric" autocomplete="off" value="${x ? x.b : 500}"></label></div>
    ${Store.data.auto.cars.length ? `<label>Машина<select id="e-c">${carOpts(c)}</select></label>` : ''}<label>Примечание<input id="e-x" maxlength="300" autocomplete="off" value="${esc(x?.x || '')}"></label>
    ${x ? `<label class="check"><input type="checkbox" id="e-ok" ${x.ok ? 'checked' : ''}>Сделано</label>` : ''}${x?.ts ? `<p class="hint">Записано ${FinCore.stampRu(x.ts)}</p>` : ''}<button hidden></button></form>`,
    foot: '<button type="button" class="btn main" id="e-ok2">Сохранить</button>' });
  const int = q => { const v = s.$(q).value.replace(/\s/g, ''); return /^\d{1,7}$/.test(v) ? +v : null; };
  const save = () => {
    const n = s.$('#e-n').value.trim(), km = int('#e-km'), b = s.$('#e-b').value.trim() ? int('#e-b') : 0;
    if (!n) return toast('Напишите, что сделать');
    if (!km || b === null) return toast('Введите километры целым числом');
    const y = { id: x ? x.id : FinCore.newId(), n, km, b, c: s.$('#e-c')?.value ?? c ?? '', x: s.$('#e-x').value.trim() }, ts = x ? x.ts : FinCore.nowStamp(); if (ts) y.ts = ts; if (s.$('#e-ok')?.checked) y.ok = 1;
    if (Store.change(D => { if (x) D.auto.ev = D.auto.ev.map(o => o.id === x.id ? y : o); else D.auto.ev.push(y); })) { s.close(); refresh(); toast('Сохранено'); }
  };
  s.$('#e-ok2').onclick = save; s.$('form').onsubmit = e => { e.preventDefault(); save(); };
}
Acts.delEv = d => {
  const x = Store.data.auto.ev.find(e => e.id === d.id); if (!x || !Store.change(D => { D.auto.ev = D.auto.ev.filter(o => o.id !== x.id); if (/^V/.test(x.id)) D.ref.dead.push(x.id); })) return;
  refresh(); toast('Напоминание удалено', 'Отменить', () => { if (Store.change(D => { D.auto.ev.push(x); D.ref.dead = D.ref.dead.filter(id => id !== x.id); })) refresh(); });
};
Acts.evDone = d => { const x = Store.data.auto.ev.find(e => e.id === d.id), y = { ...x }; if (x.ok) delete y.ok; else y.ok = 1; if (Store.change(D => { D.auto.ev = D.auto.ev.map(o => o.id === x.id ? y : o); })) { sheets.at(-1)?.close(); refresh(); toast(y.ok ? 'Сделано: ' + x.n : 'Напоминание снова ждёт'); } };

/* ── Машины ── */
Acts.addCar = () => carSheet(null);
Acts.editCar = d => { const c = Store.data.auto.cars.find(c => c.id === d.id); if (c) carSheet(c); };
function carSheet(c) {
  const used = c && (Store.data.auto.log.some(x => x.c === c.id) || Store.data.auto.ev.some(x => x.c === c.id));
  const s = openSheet({ title: c ? 'Изменить машину' : 'Новая машина', cls: 'small', focus: '#c-n', body: `<form class="form"><label>Название<input id="c-n" maxlength="80" autocomplete="off" value="${esc(c?.n || '')}"></label><label>Дата покупки<input type="date" id="c-buy" value="${c?.buy || ''}"></label>
    ${c ? `<label class="check"><input type="checkbox" id="c-off" ${c.off ? 'checked' : ''}>Больше не используется</label>` : ''}<button hidden></button></form>`,
    foot: (c ? `<button type="button" class="btn danger" id="c-del" ${used ? 'disabled' : ''}>Удалить</button>` : '') + '<button type="button" class="btn main" id="c-ok">Сохранить</button>' + (used ? '<p class="hint">Удалить нельзя: есть пробег или напоминания.</p>' : '') });
  const save = () => {
    const n = s.$('#c-n').value.trim(), buy = s.$('#c-buy').value; if (!n) return toast('Введите название');
    const y = { id: c ? c.id : FinCore.newId(), n }; if (s.$('#c-off')?.checked) y.off = 1; if (FinCore.isDate(buy)) y.buy = buy;
    if (Store.change(D => { if (c) D.auto.cars = D.auto.cars.map(o => o.id === c.id ? y : o); else D.auto.cars.push(y); })) { s.close(); refresh(); toast('Сохранено'); }
  };
  s.$('#c-ok').onclick = save; s.$('form').onsubmit = e => { e.preventDefault(); save(); };
  if (c && !used) s.$('#c-del').onclick = () => { if (Store.change(D => { D.auto.cars = D.auto.cars.filter(o => o.id !== c.id); })) { s.close(); refresh(); toast('Машина удалена', 'Отменить', () => { if (Store.change(D => { D.auto.cars.push(c); })) refresh(); }); } };
}
