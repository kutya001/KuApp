'use strict';
/* Имущество: крупные покупки, сколько уже списано и сколько осталось. Попадают сюда сами — из расходов по статьям «Оборудование», «Разработка продукта» и подобным. Расчёт — CoCore.assets. */
const lifeText = n => n % 12 ? `${n} ${plural(n, 'месяц', 'месяца', 'месяцев')}` : `${n / 12} ${plural(n / 12, 'год', 'года', 'лет')}`;
/** Сроки для выбора: пусто — как задано выше (def), остальные — свои. */
const lifeOpts = (on, def) => `<option value="0" ${on ? '' : 'selected'}>Обычный: ${lifeText(def)}</option>` + [...new Set([12, 24, 36, 60, 84, 120, ...(on ? [on] : [])])].sort((a, b) => a - b).map(n => `<option value="${n}" ${n === on ? 'selected' : ''}>${lifeText(n)}</option>`).join('');
const assetName = a => a.x.n || nameOf('party', a.x.p) || a.art.n, assetsNow = miss => CoCore.assets(Store.D, now().slice(0, 7), miss);
Pages.assets = {
  title: 'Имущество', tab: 'more', up: 'more',
  draw(main) {
    const miss = new Set(), all = assetsNow(miss).sort((a, b) => a.x.d < b.x.d ? 1 : -1), sum = f => all.reduce((s, a) => s + f(a), 0), cm = now().slice(0, 7), month = sum(a => a.items.reduce((s, i) => i.m === cm ? s + i.a : s, 0)), live = all.filter(a => a.left > 0), old = all.filter(a => !(a.left > 0));
    const row = a => `<button type="button" class="meter" data-act="asset" data-id="${esc(a.id)}"><span class="line"><span>${esc(assetName(a))}</span><b class="sum">${fmtShort(Math.round(a.left / 100) * 100)}</b></span>${bar(a.done / a.v)}<small>${esc(a.art.n)} · ${dateRu(a.x.d)} · стоило ${fmtShort(a.v)}${a.gone ? ` · списано ${monthName(a.gone).toLowerCase()}` : ` · по ${fmtShort(Math.round(a.per / 100) * 100)} в месяц`}</small></button>`;
    main.innerHTML = `<div class="narrow">${all.length ? `<section class="card"><small>Осталось списать</small><div class="big">${fmtShort(Math.round(sum(a => a.left) / 100) * 100)} <small>${esc(cur())}</small></div><dl class="kpi">${kpi('Куплено', sum(a => a.v))}${kpi('Списано', sum(a => a.done))}${kpi('В этом месяце', month)}</dl>${noRate(miss)}</section>${live.length ? `<section class="card"><h3>Служит</h3>${live.map(row).join('')}</section>` : ''}${old.length ? `<section class="card"><h3>Списано полностью</h3>${old.map(row).join('')}</section>` : ''}` : `<section class="card"><p class="empty">Крупных покупок пока нет</p>${noRate(miss)}</section>`}
      <p class="hint">Сюда сами попадают расходы от ${fmtShort(1000000)} ${esc(cur())} по статьям с отметкой «Не считать в прибыли» и разделом «Инвестиционная деятельность», например «Оборудование» и «Разработка продукта». Стоимость делится поровну на срок службы и со следующего месяца по частям уходит в расход — это амортизация в ОПУ. Покупки дешевле сразу становятся расходом. <button type="button" class="link" data-act="go" data-page="rep" data-arg="profit">Открыть ОПУ</button></p></div>`;
  }
};
Acts.asset = ({ id }) => {
  const a = assetsNow().find(q => q.id === id); if (!a) return; const x = a.x, row = (n, s) => s ? `<div><dt>${n}</dt><dd>${s}</dd></div>` : '', ms = CoCore.span(x.m, now().slice(0, 7)).reverse(), round = v => fmtShort(Math.round(v / 100) * 100);
  const s = openSheet({ title: 'Имущество', cls: 'nar', body: `<div class="big">${round(a.left)} <small>осталось из ${fmtShort(a.v)} ${esc(cur())}</small></div>${bar(a.done / a.v)}<p class="what">${esc(assetName(a))}</p>
    <dl class="facts">${row('Куплено', dateRu(x.d))}${row('Статья', esc(a.art.n))}${row('Контрагент', esc(nameOf('party', x.p)))}${row('В месяц', round(a.per))}${row('Списано', round(a.done))}${a.gone ? row('Продано или списано', monthName(a.gone)) : row('Списывается', `${monthName(a.from)} — ${monthName(a.to).toLowerCase()}`)}</dl>
    ${Store.edit ? `<div class="form as-form"><label>Срок службы<select id="as-life">${lifeOpts(x.life, a.art.life || CoCore.LIFE)}</select></label><label>Продано или списано<select id="as-wo"><option value="">Нет, служит</option>${ms.map(m => `<option value="${m}" ${m === x.wo ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label><p class="hint">Если продали или выбросили, остаток станет расходом в этом месяце. Деньги от продажи запишите приходом.</p></div>` : ''}<button type="button" class="link act" id="as-op">Открыть операцию</button>`,
    foot: Store.edit ? '<button type="button" class="btn main" id="as-ok">Сохранить</button>' : '' });
  s.$('#as-op').onclick = () => { s.close(); Acts.openOp({ id }); };
  if (Store.edit) s.$('#as-ok').onclick = async () => { const d = clean(x), next = clean({ ...x, life: +s.$('#as-life').value, wo: s.$('#as-wo').value }); if (JSON.stringify(d) === JSON.stringify(next) || await put([{ k: 'op', i: id, r: x.r, d: next }], 'Сохранено', '', () => [{ k: 'op', i: id, d }])) s.close(); };
};
