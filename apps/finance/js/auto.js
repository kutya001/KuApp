'use strict';
/* Авто: пробег по датам и километры за месяц. */
Pages.auto = {
  title: 'Авто', tab: 'more', up: 'more',
  head: () => `<button type="button" class="icon-btn boxed" data-act="addKm" aria-label="Записать пробег">${ic('plus')}</button>`,
  draw(main) {
    const A = Store.data.auto, name = id => A.cars.find(c => c.id === id)?.n || 'Без машины', cars = [...new Set([...A.cars.map(c => c.id), ...A.log.map(x => x.c)])], km = n => n.toLocaleString('ru-RU') + '\u00a0км';
    main.innerHTML = `<div class="narrow">${cars.map(id => {
      const log = A.log.filter(x => x.c === id), last = log.at(-1), first = log[0], end = new Map(); for (const x of log) end.set(x.d.slice(0, 7), x.km);
      const ms = [...end.keys()], run = ms.map((m, i) => ({ m, km: i ? end.get(m) - end.get(ms[i - 1]) : end.get(m) - first.km })).slice(-12).reverse(), max = Math.max(1, ...run.map(r => r.km));
      return `<section class="card"><h3>${esc(name(id))}</h3>${last ? `<p class="big mid">${km(last.km)}</p><p class="hint">на ${dateRu(last.d)}, с ${dateRu(first.d)} пройдено ${km(last.km - first.km)}</p>
        <h4>За месяц</h4>${run.map(r => `<div class="meter"><span class="line"><span>${monthName(r.m)}</span><span class="sum">${km(r.km)}</span></span>${bar(r.km / max)}</div>`).join('')}
        <details><summary>Записи (${log.length})</summary><div class="rows">${log.slice().reverse().map(x => `<button type="button" class="row" data-act="editKm" data-id="${esc(x.id)}"><span>${dateRu(x.d)}${x.n ? `<small>${esc(x.n)}</small>` : ''}</span><span class="sum">${km(x.km)}</span></button>`).join('')}</div></details>` : '<p class="empty">Пробег ещё не записан</p>'}</section>`; }).join('') || '<section class="card"><p class="empty">Запишите пробег — появится история по месяцам</p></section>'}
      <button type="button" class="btn" data-act="addKm">${ic('plus')}Записать пробег</button></div>`;
  }
};
Acts.addKm = () => kmSheet(null);
Acts.editKm = d => kmSheet(Store.data.auto.log.find(x => x.id === d.id));
function kmSheet(x) {
  const cars = Store.data.auto.cars, s = openSheet({ title: x ? 'Изменить пробег' : 'Записать пробег', cls: 'small', focus: '#k-km', body: `<form class="form"><label>Пробег, км<input id="k-km" inputmode="numeric" autocomplete="off" value="${x ? x.km : ''}"></label><label>Дата<input id="k-d" type="date" value="${x ? x.d : FinCore.today()}"></label>
    <label>Машина${cars.length ? `<select id="k-c">${cars.map(c => `<option value="${esc(c.id)}" ${x?.c === c.id ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select>` : '<input id="k-new" maxlength="80" value="Моя машина">'}</label><label>Примечание<input id="k-n" maxlength="200" autocomplete="off" value="${esc(x?.n || '')}"></label><button hidden></button></form>`,
    foot: (x ? '<button type="button" class="btn danger" id="k-del">Удалить</button>' : '') + '<button type="button" class="btn main" id="k-ok">Сохранить</button>' });
  const put = fn => { if (Store.change(D => { fn(D.auto); D.auto.log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km); })) { s.close(); refresh(); return true; } };
  const save = () => {
    const km = +s.$('#k-km').value.replace(/\s/g, ''), d = s.$('#k-d').value;
    if (!Number.isInteger(km) || km < 0 || km > 1e7 || !s.$('#k-km').value.trim()) return toast('Введите пробег целым числом');
    if (!FinCore.isDate(d)) return toast('Укажите дату');
    if (put(A => { let c = s.$('#k-c')?.value; if (!c) { c = FinCore.newId(); A.cars.push({ id: c, n: s.$('#k-new').value.trim() || 'Моя машина' }); }
      const r = { id: x ? x.id : FinCore.newId(), d, c, km, n: s.$('#k-n').value.trim() }; if (x) A.log = A.log.map(o => o.id === x.id ? r : o); else A.log.push(r); })) toast('Пробег записан');
  };
  s.$('#k-ok').onclick = save; s.$('form').onsubmit = e => { e.preventDefault(); save(); };
  if (x) s.$('#k-del').onclick = () => { if (put(A => { A.log = A.log.filter(o => o.id !== x.id); })) toast('Запись удалена', 'Отменить', () => { if (Store.change(D => { D.auto.log.push(x); D.auto.log.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.km - b.km); })) refresh(); }); };
}
