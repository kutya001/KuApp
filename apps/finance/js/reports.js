'use strict';
/* Отчёты: год по месяцам (SVG и таблица), виды и статьи с прошлым периодом, расчёты с работодателями. */
const Rep = { tab: 'months', year: 0, scope: 'month', month: '', kind: 'e', open: new Set(), settle: '', focus: '' };
const thisMonth = () => FinCore.today().slice(0, 7);
Pages.reports = {
  title: 'Отчёты',
  draw(main) {
    Rep.year = Rep.year || +thisMonth().slice(0, 4); Rep.month = Rep.month || thisMonth();
    main.innerHTML = `<div class="report">${seg('repTab', [['months', 'По месяцам'], ['kinds', 'По статьям'], ['settle', 'Расчёты']], Rep.tab, 'Отчёт')}<div id="rep"></div></div>`;
    ({ months: drawMonths, kinds: drawKinds, settle: drawSettle })[Rep.tab]($('rep'));
  }
};
Acts.repTab = d => { Rep.tab = d.v; refresh(); };
Acts.repYear = d => { Rep.year += +d.v; Rep.focus = ''; refresh(); };

/* ── По месяцам ── */
function drawMonths(box) {
  const all = FinCore.months(Store.data.tx), cm = thisMonth(), list = [];
  for (let i = 1; i <= 12; i++) { const m = Rep.year + '-' + String(i).padStart(2, '0'); list.push({ m, inc: 0, exp: 0, ...all.get(m) }); }
  const sum = list.reduce((s, r) => ({ inc: s.inc + r.inc, exp: s.exp + r.exp }), { inc: 0, exp: 0 }), rows = list.filter(r => r.inc || r.exp), n = rows.length || 1;
  const net = r => `<span class="${r.inc - r.exp < 0 ? 'bad' : 'good'}">${fmtShort(r.inc - r.exp)}</span>`;
  box.innerHTML = `<section class="card"><div class="card-head">${stepper('repYear', String(Rep.year), Rep.year < +cm.slice(0, 4))}</div>
    <dl class="trio${sum.inc >= 1e8 || sum.exp >= 1e8 ? ' long' : ''}"><div><dt><i class="key inc"></i>Доходы</dt><dd>${fmtShort(sum.inc)}</dd></div><div><dt><i class="key exp"></i>Расходы</dt><dd>${fmtShort(sum.exp)}</dd></div><div><dt>Итог</dt><dd>${net(sum)}</dd></div></dl>
    <div id="chart"></div><p class="hint read" id="chart-read" aria-live="polite">Коснитесь месяца, чтобы увидеть суммы</p></section>
    <section class="card"><h3>Месяцы ${Rep.year}</h3>${rows.length ? `<div class="scroll"><table><thead><tr><th scope="col">Месяц</th><th scope="col">Доходы</th><th scope="col">Расходы</th><th scope="col">Итог</th></tr></thead><tbody>${rows.map(r => `<tr><th scope="row"><button type="button" class="link" data-act="repMonth" data-m="${r.m}">${FinCore.MONTHS[+r.m.slice(5) - 1]}</button></th><td>${fmtShort(r.inc)}</td><td>${fmtShort(r.exp)}</td><td>${net(r)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">В среднем</th><td>${fmtShort(Math.round(sum.inc / n / 100) * 100)}</td><td>${fmtShort(Math.round(sum.exp / n / 100) * 100)}</td><td>${fmtShort(Math.round((sum.inc - sum.exp) / n / 100) * 100)}</td></tr></tfoot></table></div>` : '<p class="empty">За этот год записей нет</p>'}</section>`;
  if (rows.length) drawChart($('chart'), list); else $('chart-read').remove();
}
Acts.repMonth = d => { Rep.tab = 'kinds'; Rep.scope = 'month'; Rep.month = d.m; go('reports'); };
function drawChart(box, list) {
  const W = Math.max(280, box.clientWidth), H = W > 700 ? 260 : 200, L = 58, B = 22, T = 8, max = Math.max(1, ...list.flatMap(r => [r.inc, r.exp]));
  const pow = 10 ** Math.floor(Math.log10(max)), step = [.25, .5, 1, 2.5].map(k => k * pow).find(s => max / s <= 4) || pow * 5, top = Math.ceil(max / step) * step;
  const y = a => T + (H - T - B) * (1 - Math.max(0, a) / top), bw = (W - L) / 12, w = Math.min(22, Math.floor(bw / 2 - 3));
  const col = (x, a, cls) => { const h = y(0) - y(a), r = Math.min(4, h, w / 2); return h > .5 ? `<path class="${cls}" d="M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>` : ''; };
  let s = '';
  for (let a = 0; a <= top + 1; a += step) s += `<line class="grid" x1="${L}" x2="${W}" y1="${y(a)}" y2="${y(a)}"/><text x="${L - 6}" y="${y(a) + 4}" text-anchor="end">${FinCore.fmtAxis(a)}</text>`;
  s += list.map((r, i) => {
    const x = L + i * bw, c = x + bw / 2, name = FinCore.MONTHS[i];
    return `<g class="band" role="button" tabindex="0" data-m="${r.m}" aria-label="${name}: доходы ${fmtShort(r.inc)}, расходы ${fmtShort(r.exp)}, итог ${fmtShort(r.inc - r.exp)}"><rect class="hit" x="${x}" y="0" width="${bw}" height="${H}"/>${col(c - w - 1, r.inc, 'inc')}${col(c + 1, r.exp, 'exp')}<text x="${c}" y="${H - 6}" text-anchor="middle">${bw < 30 ? name[0] : FinCore.monthShort(r.m)}</text></g>`;
  }).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="Доходы и расходы по месяцам ${Rep.year} года, ${esc(cur())}">${s}</svg>`;
  const read = g => { if (!g) return; const r = list.find(q => q.m === g.dataset.m); box.querySelectorAll('.band').forEach(b => b.classList.toggle('on', b === g)); Rep.focus = r.m;
    $('chart-read').innerHTML = `<b>${monthName(r.m)}:</b> доходы ${fmtShort(r.inc)}, расходы ${fmtShort(r.exp)}, итог ${fmtShort(r.inc - r.exp)}`; };
  const at = e => read(e.target.closest('.band'));
  box.onpointerover = at; box.onclick = at; box.onfocusin = at;
  box.onkeydown = e => { const g = e.target.closest('.band'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); Acts.repMonth({ m: g.dataset.m }); } else if (g && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); const n = e.key === 'ArrowLeft' ? g.previousElementSibling : g.nextElementSibling; if (n?.classList.contains('band')) n.focus(); } };
  const cm = thisMonth(), first = Rep.focus || (cm.startsWith(Rep.year + '-') ? cm : ''); if (first) read(box.querySelector(`[data-m="${first}"]`));
}

/* ── По видам и статьям ── */
Acts.repScope = d => { Rep.scope = d.v; refresh(); };
Acts.repKind = d => { Rep.kind = d.v; refresh(); };
Acts.repStep = d => { Rep.month = FinCore.addMonths(Rep.month, +d.v * (Rep.scope === 'year' ? 12 : 1)); if (Rep.month > thisMonth()) Rep.month = thisMonth(); refresh(); };
Acts.repOpen = (d, el) => { const on = !Rep.open.delete(d.k); if (on) Rep.open.add(d.k); el.setAttribute('aria-expanded', on); el.nextElementSibling.hidden = !on; };
function drawKinds(box) {
  const Y = Rep.scope === 'year', per = Y ? Rep.month.slice(0, 4) : Rep.month, prev = Y ? String(+per - 1) : FinCore.addMonths(per, -1), t = Rep.kind, tx = Store.data.tx;
  const now = FinCore.byKind(tx, per, t), was = FinCore.byKind(tx, prev, t), sum = l => l.reduce((s, k) => s + k.a, 0), all = sum(now), old = sum(was);
  const wasK = new Map(was.map(k => [k.id, k])), delta = (a, b) => { const d = a - b; return !b ? (a ? 'не было раньше' : '') : !d ? 'без изменений' : `${d > 0 ? '+' : ''}${fmtShort(Math.round(d / 100) * 100)} к прошлому`; };
  const pct = a => all > 0 ? (a / all < .01 && a > 0 ? '<1' : Math.round(a / all * 100)) + '%' : '';
  const item = (it, k, max, before) => `<button type="button" class="meter" data-act="openOps" data-t="${t === 'e' ? 'exp' : 'inc'}" data-k="${esc(k)}" data-i="${esc(it.id)}" data-m="${per}"><span class="line"><span>${esc((t === 'e' ? nameOf('items', it.id) : nameOf('srcs', it.id)) || 'Без статьи')}</span><span class="sum">${fmtShort(it.a)}</span></span>${bar(it.a / max)}<small>${opsWord(it.c)}${delta(it.a, before) ? ' · ' + delta(it.a, before) : ''}</small></button>`;
  let rows = '';
  if (t === 'i') { const its = now[0]?.items || [], b = new Map((was[0]?.items || []).map(i => [i.id, i.a])); rows = its.map(i => item(i, '', its[0].a, b.get(i.id) || 0)).join(''); }
  else rows = now.map(k => { const b = wasK.get(k.id), its = new Map((b?.items || []).map(i => [i.id, i.a])), on = Rep.open.has(k.id);
    return `<div class="kind"><button type="button" class="meter" data-act="repOpen" data-k="${esc(k.id)}" aria-expanded="${on}"><span class="line"><span>${ic('down')}<b>${esc(nameOf('kinds', k.id) || 'Без вида')}</b></span><span class="sum">${fmtShort(k.a)}</span></span>${bar(k.a / now[0].a)}<small>${pct(k.a)}${delta(k.a, b?.a || 0) ? ' · ' + delta(k.a, b?.a || 0) : ''}</small></button><div class="sub" ${on ? '' : 'hidden'}>${k.items.map(i => item(i, k.id, k.items[0].a, its.get(i.id) || 0)).join('')}</div></div>`; }).join('');
  const gone = was.filter(k => !now.some(n => n.id === k.id));
  box.innerHTML = `<section class="card"><div class="card-head">${stepper('repStep', Y ? per : monthName(per), per < thisMonth().slice(0, per.length))}</div>
    <div class="two">${seg('repScope', [['month', 'Месяц'], ['year', 'Год']], Rep.scope, 'Период')}${seg('repKind', [['e', 'Расходы'], ['i', 'Доходы']], t, 'Что считать')}</div>
    <p class="big mid">${fmtShort(all)} <small>${esc(cur())}</small></p><p class="hint">${old ? `${Y ? 'Годом' : 'Месяцем'} раньше — ${fmtShort(old)}${all !== old ? `, ${all > old ? 'больше' : 'меньше'} на ${fmtShort(Math.abs(all - old))} (${Math.round(Math.abs(all - old) / Math.abs(old) * 100)}%)` : ''}` : `За ${Y ? 'прошлый год' : 'прошлый месяц'} записей нет`}</p></section>
    <section class="card">${rows || '<p class="empty">За этот период записей нет</p>'}${t === 'e' && gone.length ? `<p class="hint">Были раньше, теперь нет: ${gone.map(k => esc(nameOf('kinds', k.id) || 'Без вида') + ' ' + fmtShort(k.a)).join(', ')}</p>` : ''}</section>`;
}

/* ── Расчёты с работодателями ── */
Acts.repSettle = d => { Rep.open.has('s' + d.p) ? Rep.open.delete('s' + d.p) : Rep.open.add('s' + d.p); refresh(); };
function drawSettle(box) {
  const years = [...new Set(Store.data.tx.filter(x => 'iah'.includes(x.t)).map(x => (x.m || x.d).slice(0, 4)))].sort().reverse(), list = FinCore.settle(Store.data.tx, Rep.settle), work = list.filter(r => r.acc || r.hold), rest = list.filter(r => !r.acc && !r.hold);
  const debt = work.reduce((s, r) => s + r.debt, 0), word = d => d > 0 ? 'Вам должны' : d < 0 ? 'Выплачено вперёд' : 'Расчёт закрыт';
  box.innerHTML = `<section class="card"><div class="card-head"><p class="lbl">${word(debt)}</p><label class="mini"><span class="sr">Период</span><select id="set-year"><option value="">За всё время</option>${years.map(y => `<option ${y === Rep.settle ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div>
    <p class="big mid">${fmtShort(Math.abs(debt))} <small>${esc(cur())}</small></p><p class="hint">Начислено − удержано − выплачено${Rep.settle ? ', по месяцам начисления ' + Rep.settle + ' года' : ''}</p></section>
    ${work.map(r => { const on = Rep.open.has('s' + r.p), show = on ? r.months : r.months.slice(0, 6); return `<section class="card"><div class="card-head"><h3>${esc(nameOf('parties', r.p) || 'Контрагент не указан')}</h3><button type="button" class="link" data-act="openOps" data-p="${esc(r.p)}" ${r.p ? '' : 'hidden'}>Операции</button></div>
      <dl class="quad"><div><dt>Начислено</dt><dd>${fmtShort(r.acc)}</dd></div><div><dt>Удержано</dt><dd>${fmtShort(r.hold)}</dd></div><div><dt>Выплачено</dt><dd>${fmtShort(r.paid)}</dd></div><div><dt>${word(r.debt)}</dt><dd class="${r.debt > 0 ? 'bad' : ''}">${fmtShort(Math.abs(r.debt))}</dd></div></dl>
      <div class="scroll"><table><thead><tr><th scope="col">Месяц</th><th scope="col">Начисл.</th><th scope="col">Удерж.</th><th scope="col">Выплач.</th><th scope="col">Остаток</th></tr></thead><tbody>${show.map(m => `<tr><th scope="row">${FinCore.monthShort(m.m)} ${m.m.slice(0, 4)}</th><td>${fmtShort(m.acc)}</td><td>${fmtShort(m.hold)}</td><td>${fmtShort(m.paid)}</td><td class="${m.debt > 0 ? 'bad' : ''}">${fmtShort(m.debt)}</td></tr>`).join('')}</tbody></table></div>
      ${r.months.length > 6 ? `<button type="button" class="link" data-act="repSettle" data-p="${esc(r.p)}">${on ? 'Свернуть' : `Все месяцы (${r.months.length})`}</button>` : ''}</section>`; }).join('') || '<section class="card"><p class="empty">Начислений пока нет. Добавьте их: «+» → Доход → Начисление</p></section>'}
    ${rest.length ? `<section class="card"><h3>Выплаты без начислений</h3><div class="rows">${rest.map(r => `<button type="button" class="row" data-act="openOps" data-t="inc" data-p="${esc(r.p)}"><span>${esc(nameOf('parties', r.p) || 'Контрагент не указан')}</span><span class="sum">${fmtShort(r.paid)}</span></button>`).join('')}</div></section>` : ''}`;
  $('set-year').onchange = e => { Rep.settle = e.target.value; refresh(); };
}
