'use strict';
/* Просмотры резюме: журнал посещений сайта-визитки, перенесённый из таблицы. Только просмотр: сводка и карточка каждого визита. */
const Views = { shown: 0, STEP: 60 };
const viewCol = name => Store.data.views.cols.findIndex(c => FinCore.norm(c) === FinCore.norm(name));
const viewVal = (row, name) => { const v = row[viewCol(name)]; return v === null || v === undefined || v === '—' || v === 'Unknown' ? '' : String(v); };
/** Адрес источника коротко: «l.instagram.com» вместо полной ссылки. */
const viewSrc = s => /^https?:/.test(s) ? s.replace(/^https?:\/\/(www\.|m\.|l\.|lm\.)?/, '').replace(/\/.*$/, '') : s || 'Не указан';
Pages.views = {
  title: 'Просмотры резюме', tab: 'more', up: 'more',
  draw(main) {
    const rows = Store.data.views.rows, count = fn => { const m = new Map(); for (const r of rows) { const k = fn(r); m.set(k, (m.get(k) || 0) + 1); } return [...m]; };
    if (!rows.length) { main.innerHTML = '<div class="narrow"><section class="card"><p class="empty">Просмотров нет. Они появятся после переноса таблицы с листом «Просмотры Резюме»</p></section></div>'; return; }
    const day = r => viewVal(r, 'Дата записи').slice(0, 10), people = new Set(rows.map(r => viewVal(r, 'IP-адрес')).filter(ip => /\d[.:]|:[\da-f]/i.test(ip))).size, num = n => n.toLocaleString('ru-RU');
    const top = (title, list, n = 6) => { const l = list.sort((a, b) => b[1] - a[1]).slice(0, n); return `<section class="card"><h3>${title}</h3>${l.map(([k, c]) => `<div class="meter"><span class="line"><span>${esc(k || 'Не указано')}</span><span class="sum">${num(c)}</span></span>${bar(c / l[0][1])}</div>`).join('')}</section>`; };
    const ms = count(r => day(r).slice(0, 7)).filter(m => FinCore.isMonth(m[0])).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 12), max = Math.max(1, ...ms.map(m => m[1]));
    main.innerHTML = `<div class="cols"><div><section class="card"><p class="big mid">${num(rows.length)} ${plural(rows.length, 'просмотр', 'просмотра', 'просмотров')}</p><p class="hint">Разных адресов: ${num(people)}, с ${dateRu(day(rows[0]))} по ${dateRu(day(rows.at(-1)))}</p>
        <h4>По месяцам</h4>${ms.map(([m, c]) => `<div class="meter"><span class="line"><span>${monthName(m)}</span><span class="sum">${num(c)}</span></span>${bar(c / max)}</div>`).join('')}</section>
      ${top('Откуда перешли', count(r => viewSrc(viewVal(r, 'Источник (Ref)'))))}${top('Города', count(r => [viewVal(r, 'Город'), viewVal(r, 'Страна')].filter(Boolean).join(', ')))}${top('Устройства', count(r => viewVal(r, 'Бренд') || viewVal(r, 'ОС')))}</div>
      <div><section class="card"><h3>Все просмотры</h3><div class="rows" id="v-list"></div><button type="button" class="link" id="v-more" data-act="moreViews">Показать ещё</button></section></div></div>`;
    const was = Views.shown; Views.shown = 0; moreViews(Math.max(was, Views.STEP));
  }
};
function moreViews(n = Views.STEP) {
  const rows = Store.data.views.rows, from = Views.shown, to = Math.min(rows.length, from + n);
  let h = ''; for (let i = from; i < to; i++) { const at = rows.length - 1 - i, r = rows[at], d = viewVal(r, 'Дата записи');
    h += `<button type="button" class="tx" data-act="openView" data-i="${at}"><span class="tx-main"><b>${esc([viewVal(r, 'Город'), viewVal(r, 'Страна')].filter(Boolean).join(', ') || 'Место не определено')}</b><small>${esc([viewVal(r, 'Полное имя модели') || viewVal(r, 'ОС') || 'Устройство не определено', viewSrc(viewVal(r, 'Источник (Ref)'))].filter(Boolean).join(' · '))}</small></span><small class="sum">${FinCore.isDate(d.slice(0, 10)) ? dateRu(d.slice(0, 10)) + ', ' + d.slice(11, 16) : esc(d)}</small></button>`; }
  Views.shown = to; $('v-list').insertAdjacentHTML('beforeend', h); $('v-more').hidden = to >= rows.length;
}
Acts.moreViews = () => moreViews();
Acts.openView = d => {
  const { cols, rows } = Store.data.views, r = rows[+d.i]; if (!r) return;
  openSheet({ title: 'Просмотр', focus: 'header button', body: `<table class="plain facts"><tbody>${cols.map((c, i) => [c, r[i]]).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== '—').map(([c, v]) => `<tr><th scope="row">${esc(c)}</th><td>${esc(typeof v === 'boolean' ? v ? 'Да' : 'Нет' : v)}</td></tr>`).join('')}</tbody></table>` });
};
