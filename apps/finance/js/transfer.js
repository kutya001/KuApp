'use strict';
/* Данные: импорт с предпросмотром и отменой, выгрузка .csv, резервная копия .json, повреждённые записи. */
function pickFiles(accept, fn) {
  const i = $('file'); i.accept = accept; i.value = ''; i.multiple = accept.includes('csv');
  i.onchange = async () => { const fs = [...i.files]; if (fs.length) { try { busy(true); await new Promise(r => setTimeout(r, 30)); await fn(await Promise.all(fs.map(async f => ({ name: f.name, buf: await f.arrayBuffer() })))); } catch (e) { KuArcade.alert(e.message || 'Файл не читается', { title: 'Не получилось открыть' }); } finally { busy(false); } } };
  i.click();
}
const busy = on => { $('busy').hidden = !on; };
Acts.pickFile = () => pickFiles('.xlsx,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv', async files => { const book = await FinXlsx.readBook(files); previewImport(book, files.map(f => f.name).join(', ')); });
Acts.restoreFile = () => pickFiles('.json,application/json', async ([f]) => {
  const b = FinCore.readBackup(new TextDecoder().decode(f.buf)), n = Store.data.tx.length;
  if (!await KuArcade.confirm(`В копии ${b.at ? 'от ' + dateRu(b.at.slice(0, 10)) + ' ' : ''}— ${opsWord(b.data.tx.length)}.${n ? ` Нынешние данные (${opsWord(n)}) будут заменены; это можно отменить.` : ''}`, { title: 'Восстановить из копии?', ok: 'Восстановить' })) return;
  await replaceAll(b.data, 'восстановление из копии'); go('home'); toast('Данные восстановлены');
});
/** Замена данных со снимком прежних. */
async function replaceAll(next, label) {
  const was = await Store.undo.keep(label);
  try { Store.save(next); } catch (e) { await Store.undo.back(was); throw e; }
}

function previewImport(book, file) {
  const has = Store.data.tx.length > 0; let mode = 'merge', plan;
  const s = openSheet({ title: 'Что нашлось в файле', cls: 'import', focus: 'header button', body: '<div id="imp"></div>', foot: '<button type="button" class="btn" id="imp-no">Отмена</button><button type="button" class="btn main" id="imp-ok"></button>' });
  const num = n => n.toLocaleString('ru-RU'), fold = (title, body, open) => `<details class="card" ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  const draw = () => {
    plan = FinImport.plan(book, Store.data, mode); const p = plan, ok = s.$('#imp-ok');
    if (!p.found) { s.$('#imp').innerHTML = `<p>Файл открылся, но листов «Моего учёта» в нём нет.</p><p class="hint">Ожидаются листы «ТРАНЗАКЦИИ РАСХОДОВ», «ДОХОДЫ», «Переводы», «Кошельки» и справочники. В файле: ${esc(book.sheets.map(x => x.name).join(', ') || 'ничего')}.</p>${warns(p)}`; ok.hidden = true; return; }
    const reasons = new Map(); for (const x of p.skipped) { const k = x.sheet + ': ' + x.reason; reasons.set(k, [...(reasons.get(k) || []), x.row]); }
    const have = l => l.filter(k => p.counts[k] !== undefined), lines = l => `<table class="plain"><tbody>${l.map(k => `<tr><th scope="row">${FinImport.TITLE[k]}</th><td>${num(p.counts[k])}</td></tr>`).join('')}</tbody></table>`;
    const ops = have(['exp', 'inc', 'mov', 'own', 'buys', 'odo', 'ev', 'views']), lists = have(['wallets', 'kinds', 'items', 'srcs', 'parties', 'pkinds', 'ikinds', 'pcats', 'prods', 'cars']), K = p.kassa, badK = K ? K.rows.filter(r => r.diff) : [];
    s.$('#imp').innerHTML = `<p class="hint">${esc(file)}${p.period ? `<br>Период: ${dateRu(p.period.from)} – ${dateRu(p.period.to)}` : ''}</p>
      ${has ? `<fieldset class="modes"><legend class="sr">Как перенести</legend>
        <label class="check"><input type="radio" name="mode" value="merge" ${mode === 'merge' ? 'checked' : ''}><span><b>Добавить только новое</b><small>Ваши записи и правки останутся, дублей не будет</small></span></label>
        <label class="check"><input type="radio" name="mode" value="replace" ${mode === 'replace' ? 'checked' : ''}><span><b>Заменить всё</b><small>Нынешние ${opsWord(Store.data.tx.length)} и справочники уступят место файлу</small></span></label></fieldset>` : ''}
      ${lines(ops)}
      ${mode === 'merge' && has ? `<p><b>Новых операций: ${num(p.added)}.</b> Уже есть: ${num(p.dup)}${p.changed ? `, из них отличаются от файла ${num(p.changed)} — останутся ваши` : ''}${p.removed ? `. Удалены вами раньше и не вернутся: ${num(p.removed)}` : ''}.${p.more ? ` Прочих записей добавится или дополнится: ${num(p.more)}.` : ''}</p>` : ''}
      ${K ? fold(K.ok ? `${ic('check')}Остатки сошлись с листом «Касса»` : `Остатки: расхождение с листом «Касса» (${badK.length} из ${K.rows.length})`, `<table><thead><tr><th scope="col">Кошелёк</th><th scope="col">В таблице</th><th scope="col">Получится</th></tr></thead><tbody>${K.rows.map(r => `<tr><th scope="row">${esc(plan.next.ref.wallets.find(w => w.id === r.w)?.n)}<small>на ${dateRu(r.d)}</small></th><td>${fmt(r.theirs)}</td><td class="${r.diff ? 'bad' : ''}">${fmt(r.ours)}${r.diff ? `<small>разница ${fmt(r.diff)}, с ${dateRu(r.since)}</small>` : ''}</td></tr>`).join('')}</tbody></table>${K.ok ? '' : '<p class="hint">Обычная причина — пропущенные строки (ниже) или «Касса», пересчитанная раньше последних правок.</p>'}`, !K.ok) : ''}
      ${p.skipped.length ? fold(`Не перенесено строк: ${p.skipped.length}`, `<ul>${[...reasons].map(([k, r]) => `<li>${esc(k)} — ${r.length > 1 ? r.length + ' ' + plural(r.length, 'строка', 'строки', 'строк') + ': ' : 'строка '}${r.slice(0, 8).join(', ')}${r.length > 8 ? '…' : ''}</li>`).join('')}</ul>`, true) : ''}
      ${warns(p)}
      ${lists.length ? fold(`Справочники: ${num(lists.reduce((n, k) => n + p.counts[k], 0))} записей`, lines(lists)) : ''}
      ${p.notMoved.length ? fold(`Пока не переносится листов: ${p.notMoved.length}`, `<ul>${p.notMoved.map(x => `<li>${esc(x.name)} — ${num(x.rows)} ${plural(x.rows, 'строка', 'строки', 'строк')}</li>`).join('')}</ul>`) : ''}
      ${p.left.length ? fold('Служебные столбцы, которых в приложении нет', `<ul>${p.left.map(x => `<li>${esc(x.name)}: ${esc(x.cols.join(', '))}</li>`).join('')}</ul>`) : ''}
      ${K ? '<p class="hint">Лист «Касса» не переносится строками: остатки приложение считает само и сверяет с ним.</p>' : ''}`;
    ok.hidden = false; ok.disabled = mode === 'merge' && has && !p.added && JSON.stringify(p.next) === JSON.stringify(Store.data); ok.textContent = ok.disabled ? 'Нового нет' : mode === 'replace' ? 'Заменить' : 'Перенести';
  };
  const warns = p => p.warnings.length ? fold(`Обратите внимание: ${p.warnings.length}`, `<ul>${p.warnings.map(w => `<li>${esc(w.text)}${w.n > 1 ? ` — ${num(w.n)}` : ''}${w.ex.length ? `<small>${esc(w.ex.join('; '))}${w.n > w.ex.length ? '…' : ''}</small>` : ''}</li>`).join('')}</ul>`, true) : '';
  draw();
  s.$('#imp').onchange = e => { if (e.target.name === 'mode') { mode = e.target.value; draw(); s.$(`input[value=${mode}]`).focus(); } };
  s.$('#imp-no').onclick = () => s.close();
  s.$('#imp-ok').onclick = async () => {
    if (mode === 'replace' && has && !await KuArcade.confirm(`${opsWord(Store.data.tx.length)} в приложении будут заменены данными из файла. Импорт можно отменить в разделе «Данные».`, { title: 'Заменить всё?', ok: 'Заменить', danger: true })) return;
    s.$('#imp-ok').disabled = true;
    try { await replaceAll(plan.next, 'импорт'); } catch (e) { s.$('#imp-ok').disabled = false; return KuArcade.alert(e.message, { title: 'Импорт не выполнен' }); }
    s.close(); Home.month = ''; Ops.f = { type: '', q: '' }; go('home');
    toast(plan.added ? `Перенесено: ${opsWord(plan.added)}${plan.more ? ` и прочих записей: ${num(plan.more)}` : ''}` : `Перенесено записей: ${num(plan.more)}`, 'Отменить', undoImport);
  };
}
async function undoImport() {
  try { if (await Store.undo.restore()) { go(Store.empty ? 'home' : page); toast('Прежние данные возвращены'); } } catch (e) { KuArcade.alert(e.message, { title: 'Не отменено' }); }
}
Acts.undoImport = async () => {
  const m = await Store.undo.get(); if (!m) return;
  if (await KuArcade.confirm(`Вернётся состояние на ${new Date(m.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}. Всё, что записано после этого, пропадёт.`, { title: `Отменить ${m.label}?`, ok: 'Вернуть прежнее', danger: true })) undoImport();
};

/* ── Выгрузка ── */
function download(name, text, type) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
Acts.saveCsv = () => { download(`Мой учёт ${FinCore.today()}.csv`, FinCore.toCsv(Store.data.tx, nameOf), 'text/csv;charset=utf-8'); toast('Файл .csv сохранён в загрузках'); };
Acts.saveJson = () => { download(`Мой учёт копия ${FinCore.today()}.json`, FinCore.makeBackup(Store.data), 'application/json'); toast('Резервная копия сохранена в загрузках'); };
Acts.saveBad = d => download(d.k + '.txt', Store.raw[d.k] || '', 'text/plain;charset=utf-8');
Acts.dropBad = async d => {
  if (!await KuArcade.confirm(`Запись «${d.k}» будет удалена с устройства${KuArcade.embedded ? ' и из облака' : ''}. Сначала сохраните её файлом.`, { title: 'Убрать повреждённую запись?', ok: 'Убрать', danger: true })) return;
  try { Store.dropBad(d.k); refresh(); toast('Запись убрана'); } catch (e) { KuArcade.alert(e.message, { title: 'Не получилось' }); }
};
Acts.wipe = async () => {
  if (!await KuArcade.confirm(`${opsWord(Store.data.tx.length)} и всё остальное в «Моём учёте» (справочники, закупки, авто, просмотры) будет удалено. Это можно отменить в этом же разделе.`, { title: 'Удалить все записи?', ok: 'Удалить', danger: true })) return;
  try { await replaceAll(FinCore.emptyData(), 'удаление'); go('data'); toast('Записи удалены', 'Отменить', undoImport); } catch (e) { KuArcade.alert(e.message, { title: 'Не удалено' }); }
};
/** Сколько чего хранится — теми же словами, что в окне переноса: удобно сверить с таблицей. */
const kept = () => { const D = Store.data, t = s => D.tx.filter(x => s.includes(x.t)).length, T = FinImport.TITLE;
  return [[T.exp, t('e')], [T.inc, t('iah')], [T.mov, t('m')], [T.buys, D.buys.length], ['Платежи календаря', D.plans.length], ['Продукты и категории', D.ref.prods.length + D.ref.pcats.length], [T.odo, D.auto.log.length], [T.ev, D.auto.ev.length], [T.views, D.views.rows.length]].filter(r => r[1]); };
Pages.data = {
  title: 'Данные', tab: 'more', up: 'more', add: () => [],
  draw(main) {
    const D = Store.data, n = D.tx.length, bad = Object.entries(Store.bad), size = Object.values(Store.raw).reduce((s, v) => s + v.length, 0);
    main.innerHTML = `<div class="narrow">${bad.map(([k, why]) => k ? `<section class="card warn"><h3>Запись не читается: ${esc(k)}</h3><p>${esc(why)}. Она сохранена как есть, приложение её не меняет${k.startsWith(FinCore.PFX) ? ` — операции за ${esc(k.slice(11, 15))} год сейчас не видны` : ''}.</p><div class="btns"><button type="button" class="btn" data-act="saveBad" data-k="${esc(k)}">Сохранить файлом</button><button type="button" class="btn danger" data-act="dropBad" data-k="${esc(k)}">Убрать запись</button></div></section>` : `<section class="card warn"><p>${esc(why)}</p></section>`).join('')}
      ${Chat.card()}${Ai.card()}<section class="card"><h3>Импорт</h3><p>Файл .xlsx из Google Таблицы «Мой учёт» или листы, сохранённые как .csv (можно несколько сразу).</p><div class="btns"><button type="button" class="btn main" data-act="pickFile">${ic('file')}Выбрать файл</button><button type="button" class="btn" data-act="undoImport" id="undo-btn" hidden>${ic('undo')}<span></span></button></div></section>
      <section class="card"><h3>Выгрузка</h3><p>${n ? `${opsWord(n)}, с ${dateRu(D.tx[0].d)} по ${dateRu(D.tx[n - 1].d)}.` : 'Операций пока нет.'} В таблице .csv — операции, в резервной копии — все записи.</p><div class="btns"><button type="button" class="btn" data-act="saveCsv" ${n ? '' : 'disabled'}>${ic('save')}Таблица .csv</button><button type="button" class="btn" data-act="saveJson" ${Store.empty ? 'disabled' : ''}>${ic('save')}Резервная копия</button><button type="button" class="btn" data-act="restoreFile">${ic('undo')}Восстановить из копии</button></div></section>
      ${Store.empty ? '' : `<section class="card"><h3>Что записано</h3>${Cloud.line()}<table class="plain"><tbody>${kept().map(([t, c]) => `<tr><th scope="row">${t}</th><td>${c.toLocaleString('ru-RU')}</td></tr>`).join('')}</tbody></table><p class="hint">Занимает ${Math.max(1, Math.round(size / 1024))} КБ на этом устройстве</p></section>`}
      <section class="card" ${Store.empty ? 'hidden' : ''}><h3>Начать заново</h3><p>Удалит всё в «Моём учёте» на этом устройстве и в облаке. Это можно отменить.</p>${Store.empty ? '' : `<button type="button" class="btn danger" data-act="wipe" ${bad.length ? 'disabled' : ''}>${ic('trash')}Удалить все записи</button>`}</section></div>`;
    Store.undo.get().then(m => { const b = $('undo-btn'); if (b && m) { b.hidden = false; b.lastChild.textContent = 'Отменить ' + m.label; } });
  }
};
