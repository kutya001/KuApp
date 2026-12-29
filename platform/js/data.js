'use strict';
/* «Управление» → «Таблицы»: таблицы базы для администратора: просмотр, поиск, выгрузка в CSV; словарь можно править прямо здесь. */
const TABLES = {
  matches: { label: 'Партии по сети', order: 'id', desc: true },
  scores: { label: 'Очки', order: 'id', desc: true },
  app_events: { label: 'Журнал', order: 'id', desc: true },
  dict_words: { label: 'Мои слова: слова', order: 'id', key: 'id', edit: ['category', 'lang_from', 'word_from', 'lang_to', 'word_to', 'transcription'] },
  dict_categories: { label: 'Мои слова: категории', order: 'created_at', key: 'id', edit: ['name', 'icon'] },
  dict_languages: { label: 'Мои слова: языки', order: 'created_at', key: 'code', edit: ['name'] },
  dict_ratings: { label: 'Мои слова: рейтинг', order: 'words_learned', desc: true },
  content_docs: { label: 'Документы', order: 'path' },
  market_products: { label: 'Маркет: товары', order: 'created_at', desc: true },
  market_requests: { label: 'Маркет: заявки', order: 'created_at', desc: true },
  market_profiles: { label: 'Маркет: участники', order: 'created_at', desc: true }
};
const PAGE_ROWS = 200;
let tbl = { name: 'scores', rows: [], from: 0, count: 0, find: '' };

async function renderData() {
  const c = $('tab-data'), t = TABLES[tbl.name];
  c.innerHTML = `<div class="tbl-tools"><select class="inp" id="tbl-name" aria-label="Таблица">${Object.entries(TABLES).map(([k, v]) => `<option value="${k}"${k === tbl.name ? ' selected' : ''}>${v.label}</option>`).join('')}</select>
    <input class="inp" id="tbl-find" type="search" placeholder="Найти на странице" value="${esc(tbl.find)}" aria-label="Найти на странице"><button class="btn sm" id="tbl-csv">Скачать CSV</button><span class="muted small" id="tbl-count"></span></div>
    <div id="tbl-body"><div class="spin"></div></div>`;
  try {
    const res = await KuCloud.client().then(db => db.from(tbl.name).select('*', { count: 'exact' }).order(t.order, { ascending: !t.desc }).range(tbl.from, tbl.from + PAGE_ROWS - 1));
    if (res.error) throw res.error;
    tbl.rows = res.data; tbl.count = res.count ?? res.data.length;
    if (page === 'admin') drawTable();
  } catch (e) { if ($('tbl-body')) $('tbl-body').innerHTML = errorState(e, 'renderData'); }
}
const cell = v => v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : /^\d{4}-\d\d-\d\dT/.test(v) ? formatTs(v) : String(v);
function drawTable() {
  const t = TABLES[tbl.name], q = normText(tbl.find).trim();
  const rows = tbl.rows.map((r, i) => [r, i]).filter(([r]) => !q || Object.values(r).some(v => normText(cell(v)).includes(q)));
  const from = tbl.from + 1, to = tbl.from + tbl.rows.length;
  $('tbl-count').textContent = tbl.count ? `${from}–${to} из ${fmt(tbl.count)}` : '';
  if (!rows.length) { $('tbl-body').innerHTML = `<div class="empty"><b>${q ? 'Ничего не найдено' : 'Таблица пустая'}</b></div>`; return; }
  const cols = Object.keys(tbl.rows[0]);
  $('tbl-body').innerHTML = `<div class="tbl-wrap"><table><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}${t.key ? '<th></th>' : ''}</tr></thead><tbody>
    ${rows.map(([r, i]) => `<tr>${cols.map(c => `<td${t.edit?.includes(c) ? ` data-edit="${c}" data-i="${i}" tabindex="0"` : ''}${/_at$|^id$/.test(c) ? ' class="nw"' : ''}>${esc(cell(r[c]).slice(0, 300))}</td>`).join('')}${t.key ? `<td><button class="btn sm danger" data-del="${i}">Удалить</button></td>` : ''}</tr>`).join('')}</tbody></table></div>
    <div class="btns" style="margin-top:12px">${tbl.from ? '<button class="btn sm" data-page="-1">Назад</button>' : ''}${to < tbl.count ? '<button class="btn sm" data-page="1">Дальше</button>' : ''}</div>
    ${t.edit ? '<p class="muted small" style="margin-top:12px">Нажмите на ячейку, чтобы изменить её. Новые записи добавляются в самом Словаре.</p>' : ''}`;
}
async function editCell(td) {
  const t = TABLES[tbl.name], r = tbl.rows[td.dataset.i], col = td.dataset.edit;
  const v = await ask({ title: 'Изменить значение', label: col, input: r[col] ?? '', ok: 'Сохранить', max: 300 });
  if (v === false || v === r[col]) return;
  try {
    const [saved] = await KuCloud.query(db => db.from(tbl.name).update({ [col]: v }).eq(t.key, r[t.key]).select());
    if (!saved) throw new Error('Запись не найдена — обновите таблицу');
    Object.assign(r, saved); drawTable(); toast('Сохранено', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}
async function deleteRow(i) {
  const t = TABLES[tbl.name], r = tbl.rows[i];
  if (!await ask({ title: 'Удалить запись?', text: Object.values(r).map(cell).filter(Boolean).join(' · ').slice(0, 160), ok: 'Удалить', danger: true })) return;
  try { await KuCloud.query(db => db.from(tbl.name).delete().eq(t.key, r[t.key])); toast('Удалено', 'ok'); renderData(); } catch (e) { toast(e.message, 'err'); }
}
function downloadCsv() {
  if (!tbl.rows.length) return;
  const cols = Object.keys(tbl.rows[0]);
  // значение, похожее на формулу, Excel не должен выполнить
  const q = v => { let s = v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@\t]/.test(s) && isNaN(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + [cols, ...tbl.rows.map(r => cols.map(c => r[c]))].map(l => l.map(q).join(';')).join('\r\n')], { type: 'text/csv' }));
  a.download = tbl.name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('tab-data').addEventListener('change', e => { if (e.target.id === 'tbl-name') { tbl = { name: e.target.value, rows: [], from: 0, count: 0, find: '' }; renderData(); } });
$('tab-data').addEventListener('input', e => { if (e.target.id === 'tbl-find') { tbl.find = e.target.value; drawTable(); } });
$('tab-data').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.edit) editCell(e.target); });
$('tab-data').addEventListener('click', e => {
  const b = e.target.closest('[data-del],[data-page],[data-edit],#tbl-csv');
  if (!b) return;
  if (b.id === 'tbl-csv') downloadCsv();
  else if (b.dataset.del) deleteRow(b.dataset.del);
  else if (b.dataset.page) { tbl.from = Math.max(0, tbl.from + b.dataset.page * PAGE_ROWS); renderData(); }
  else editCell(b);
});
