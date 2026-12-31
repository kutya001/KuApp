'use strict';
/* Таблицы по месяцам и платёжный календарь на экране. Общие для «Моего учёта» и «Учёта компаний»: данные и действия приходят от приложения (A). */
const planRound = a => fmtShort(Math.round(a / 100) * 100);

/* ── Таблица по месяцам: сводная, ОПУ, ОДДС. Строки и столбцы сворачиваются, как в Excel ── */
const CrossT = {};                                    // по каждой таблице: { A, R, L, own, F — отбор { per, t, f }, rows, cols — что развёрнуто не так, как задано уровнем, left, top, at — ячейка, откуда ушли в операции }
const CROSS_SET = ['by', 'dims', 'lv', 'cols', 'no', 'hide', 'sort', 'pc'], SORTS = { sum: 'По сумме, крупные сверху', last: 'По сумме последнего месяца', name: 'По названию' };
const crossState = A => { const S = CrossT[A.id], own = A.own || ''; return S && S.own === own ? S : CrossT[A.id] = { own, F: {}, rows: new Set(), cols: new Set(), left: null, top: 0, at: null }; };
/** Как настроена таблица: помнит устройство, битое заменяется обычным. */
const crossLook = A => {
  const l = Grid.look('cross-' + A.id), dims = Array.isArray(l.dims) ? [...new Set(l.dims)].filter(k => A.dims[k]).slice(0, 3) : [], no = Array.isArray(l.no) ? l.no : [];
  return { by: A.by?.some(([k]) => k === l.by) ? l.by : A.by?.[0][0], dims: dims.length ? dims : A.def, lv: Number.isInteger(l.lv) && l.lv >= 0 && l.lv <= 4 ? l.lv : A.lv ?? 4, cols: ['y', 'q', 'm'].includes(l.cols) && !(l.cols === 'q' && no.includes('q')) ? l.cols : '', no, hide: !!l.hide, sort: SORTS[l.sort] ? l.sort : 'sum', pc: !!l.pc };
};
/** Название столбца словами. */
const crossPer = k => !k ? 'всё время' : k.length === 4 ? k + ' год' : k.includes('Q') ? `${PlanCore.quarterName(k)}. ${k.slice(0, 4)}` : monthName(k).toLowerCase();
const CROSS_PER = { '': 'Всё время', year: 'Этот год', prev: 'Прошлый год', 3: 'Последние 3 месяца', 12: 'Последние 12 месяцев' }, perText = p => { if (CROSS_PER[p || '']) return CROSS_PER[p || '']; const { from, to } = PlanCore.range(p, FinCore.today()), n = m => m ? FinCore.monthShort(m) + ' ' + m.slice(0, 4) : '…'; return from === to ? monthName(from) : `${n(from)} – ${n(to)}`; };
const crossOn = F => !!(F.per || F.t || Object.values(F.f || {}).some(l => l.length)), crossPart = F => !!(F.t || Object.values(F.f || {}).some(l => l.length));
/** A: { id, own — чьи данные (отбор и виды одной компании к другой не подходят), build({ by, dims, sort, only, sift }) → { months, lines, items — операции до отбора, extra — предупреждение над таблицей }, title, by: [[ключ, название]],
 *  dims: { поле: название }, def — поля по умолчанию, sided — поля, где номера доходов и расходов из разных списков, name(поле, t, номер), lv — сколько уровней раскрыто сразу, from — с какого уровня кнопки, share — от какого уровня доли,
 *  tail — строки остатков и разницы можно убрать, per — свой отбор по периоду, noT — без выбора стороны, heads(dims) — столбцы файла, open({ ids, idn, t }), file, hint(by), note — что сказать про отбор }. */
function crossTable(box, A) {
  const S = crossState(A), L = crossLook(A), F = S.F, today = FinCore.today(), q = { ...PlanCore.range(F.per, today), t: F.t, f: F.f }, sift = z => PlanCore.sift(z, q, A.sided);
  const R = A.build({ ...L, only: F.t, sift, sort: months => PlanCore.order(L.sort, months.filter(m => m <= today.slice(0, 7)).at(-1) || months.at(-1), A.name) }), off = k => L.no.includes(k), big = (l, k) => Math.abs(l.v[k] || 0) >= 50; let { months, lines } = R;
  if (A.tail && off('tail')) lines = lines.filter(l => l.lv || l.items);
  if (L.hide) { const full = months.filter(m => lines.some(l => l.items && big(l, m))); if (full.length) months = full; lines = lines.filter(l => l.c === 'p' || !l.items || months.some(m => big(l, m))); }
  if (L.pc) lines = PlanCore.shares(lines, A.share || 0);
  const years = PlanCore.yearsOf(months), lastY = years.at(-1); Object.assign(S, { A, L, R: { ...R, months, lines } });
  const deep = Math.max(0, ...lines.map(l => l.lv)), from = A.from || 0, lv = Math.min(L.lv, deep), flip = (set, k, on) => set.has(k) ? !on : on;
  const rowOn = l => flip(S.rows, l.key, l.lv < Math.max(lv, from)), yearOn = y => flip(S.cols, y, L.cols ? L.cols !== 'y' : y === lastY), quarterOn = q => flip(S.cols, q, L.cols !== 'q');
  const inYear = y => PlanCore.quartersOf(months, y).flatMap(q => off('q') ? PlanCore.inQuarter(months, q) : [q, ...(quarterOn(q) ? PlanCore.inQuarter(months, q) : [])]), all = years.length > 1 && !off('y');
  const cols = [...(all ? [''] : []), ...years.flatMap(y => !yearOn(y) ? [y] : off('y') ? inYear(y) : [y, ...inYear(y)])], shut = new Set(lines.filter(l => l.many && !rowOn(l)).map(l => l.key));
  const kind = k => !k ? 'k-all' : k.length === 4 ? 'k-y' : k.includes('Q') ? 'k-q' : '', sign = on => `<i class="pm">${ic(on ? 'minus' : 'plus')}</i>`, size = k => `<i class="rz" data-rz="${k}" aria-hidden="true"></i>`, wide = Grid.look('cross-' + A.id).w || {}, min = k => wide[k] > 0 ? ` style="min-width:${+wide[k]}px"` : '';
  const pct = v => v === undefined ? '<span class="soft">—</span>' : (Math.round(v * 1000) / 10).toLocaleString('ru-RU') + '%';
  const cell = (l, i, k) => { if (l.c === 'p') return `<td class="${kind(k)}${l.v[k] < 0 ? ' bad' : ''}">${pct(l.v[k])}</td>`;
    const a = Math.round((l.v[k] || 0) / 100) * 100, neg = a < 0 && !l.t && l.c !== 'm' ? ' bad' : '', text = l.pc ? pct(l.pc[k]) : fmtShort(a); return `<td class="${kind(k)}${neg}">${!a ? '<span class="soft">—</span>' : l.items ? `<button type="button" data-act="crossOpen" data-id="${A.id}" data-n="${i}" data-m="${k}">${text}</button>` : text}</td>`; };
  const name = l => l.many ? `<button type="button" data-act="crossFold" data-id="${A.id}" data-k="${esc(l.key)}" aria-expanded="${!shut.has(l.key)}">${sign(!shut.has(l.key))}<span>${esc(l.n)}</span></button>` : esc(l.n);
  const row = (l, i) => l.up.some(k => shut.has(k)) ? '' : `<tr class="${l.c}"><th scope="row" class="c1 l${l.lv}">${name(l)}</th>${cols.map(k => cell(l, i, k)).join('')}</tr>`;
  const set = (act, label, list, on) => `<span class="lv" role="group" aria-label="${label}">${list.map(([v, n, a]) => `<button type="button" data-act="${act}" data-id="${A.id}" data-v="${v}" aria-pressed="${v === on}" aria-label="${a}">${n}</button>`).join('')}</span>`;
  const DEEP = ['Только итоги', 'Раскрыть до первого уровня', 'Раскрыть до второго уровня', 'Раскрыть до третьего уровня', 'Раскрыть до четвёртого уровня'], levels = Array.from({ length: deep - from + 1 }, (_, i) => [i + from, i + 1, DEEP[i + from]]);
  const save = `<button type="button" class="icon-btn boxed" data-act="crossCsv" data-id="${A.id}" aria-label="Выгрузить в Excel" title="Выгрузить в Excel">${ic('save')}</button>`, views = crossViews(A);
  const chip = (k, n, v) => `<button type="button" class="chip cut ${v ? 'on' : ''}" data-act="crossFilter" data-id="${A.id}" data-k="${k}" aria-label="Отбор. ${esc(n)}: ${esc(v || 'без отбора')}. Изменить"><span>${esc(v ? `${n}: ${v}` : n)}</span>${ic('down')}</button>`;
  const picked = k => { const l = F.f?.[k] || []; return !l.length ? '' : l.length > 1 ? String(l.length) : crossMark(A, k, l[0]); };
  const filters = `<div class="chips line cross-f" role="group" aria-label="Отбор">${crossOn(F) ? `<button type="button" class="link" data-act="crossReset" data-id="${A.id}">Сбросить</button>` : ''}${A.per === false ? '' : chip('per', 'Период', F.per && perText(F.per))}${A.noT ? '' : chip('t', 'Доходы и расходы', { in: 'только доходы', out: 'только расходы' }[F.t])}${Object.entries(A.dims).map(([k, n]) => chip(k, n, picked(k))).join('')}</div>`;
  box.insertAdjacentHTML('beforeend', `<section class="card cross-c">${A.title ? `<div class="card-head"><h3>${A.title}</h3>${save}</div>` : ''}<div class="cross-top">${A.by ? seg('crossBy', A.by, L.by, 'По какой дате') : ''}<button type="button" class="chip cut dim" data-act="crossDims" data-id="${A.id}" aria-label="Настроить таблицу: группировка, порядок, свои виды">${ic('layers')}<span>Настроить</span></button><span class="cross-b">${levels.length > 1 ? set('crossLv', 'Сколько уровней строк показать', levels, S.rows.size ? -1 : lv) : ''}${set('crossCols', 'Столбцы', [['y', 'Год', 'Только годы'], ...(off('q') ? [] : [['q', 'Кв', 'По кварталам']]), ['m', 'Мес', 'По месяцам']], S.cols.size ? '' : L.cols || (years.length > 1 ? '' : 'm'))}${A.title ? '' : save}</span></div>
    ${views.length ? `<div class="chips line cross-v" role="group" aria-label="Мои виды">${views.map(v => `<button type="button" class="chip" data-act="crossView" data-id="${A.id}" data-n="${esc(v.n)}" aria-pressed="${crossSame(S, v)}">${esc(v.n)}</button>`).join('')}</div>` : ''}${filters}${R.extra || ''}
    <div class="wide-t cross" id="cross-${A.id}" tabindex="0" role="region" aria-label="${esc(A.label || 'Таблица по месяцам')}, ${esc(cur())}"><table><thead><tr><th class="c1" rowspan="2" scope="col">${esc(L.dims.map(k => A.dims[k]).join(' → '))}${size('c1')}</th>${all ? `<th rowspan="2" class="k-all" scope="col" data-k=""${min('all')}>Всего${size('all')}</th>` : ''}${years.map(y => { const on = yearOn(y); return `<th class="yr" scope="colgroup" colspan="${cols.filter(k => k.startsWith(y)).length}"><button type="button" data-act="crossYear" data-id="${A.id}" data-y="${y}" aria-expanded="${on}" aria-label="${y} год: ${on ? 'свернуть' : 'показать'} месяцы">${sign(on)}<span>${y}</span></button></th>`; }).join('')}</tr>
      <tr>${cols.filter(Boolean).map(k => `<th class="${kind(k)}" scope="col" data-k="${k}"${min(k)}>${k.length === 4 ? 'Итог' : k.includes('Q') ? `<button type="button" data-act="crossYear" data-id="${A.id}" data-y="${k}" aria-expanded="${quarterOn(k)}" aria-label="${crossPer(k)}: ${quarterOn(k) ? 'свернуть' : 'показать'} месяцы">${sign(quarterOn(k))}<span>${PlanCore.quarterName(k)}</span></button>` : FinCore.monthShort(k)}${size(k)}</th>`).join('')}</tr></thead><tbody>${lines.map(row).join('')}</tbody></table></div>
    ${crossPart(F) ? `<p class="hint">Показана только отобранная часть: итоги посчитаны по ней${A.tail ? ', остатков поэтому нет' : ''}.${A.note ? ' ' + A.note : ''}</p>` : ''}${L.pc ? '<p class="hint">Проценты — доля строки в своём разделе.</p>' : ''}<p class="hint">${A.hint(L.by)}</p></section>`);
  const w = $('cross-' + A.id); if (wide.c1 > 0) crossC1(w, wide.c1); w.scrollLeft = S.left ?? w.scrollWidth; w.scrollTop = S.top; w.onscroll = () => { if (!w.isConnected) return; S.left = w.scrollLeft; S.top = w.scrollTop; }; crossTouch(w, A);
  if (S.at) { const { n, m } = S.at, b = w.querySelector(`[data-act=crossOpen][data-n="${n}"][data-m="${m}"]`); S.at = null; if (b) { b.focus({ preventScroll: true }); crossLit(w, b.parentNode); } }      // вернулись из операций — видно, откуда уходили
}
/** Подсветка строки и столбца под курсором или пальцем. */
function crossLit(w, c) {
  if (w.lit === c) return; w.lit = c; for (const e of w.querySelectorAll('.hl')) e.classList.remove('hl'); if (!c) return;
  const i = c.closest('tbody') ? c.cellIndex : 0, th = w.querySelectorAll('thead [data-k]')[i - 1]; if (c.closest('tbody')) c.parentNode.classList.add('hl'); if (i < 1) return;
  th?.classList.add('hl'); for (const r of w.querySelectorAll('tbody tr')) r.cells[i].classList.add('hl');
}
/** Названия не шире экрана: за ними должен оставаться хотя бы один столбец. */
const crossC1 = (w, a) => w.style.setProperty('--c1', Math.round(Math.max(80, Math.min(a, w.clientWidth - 96))) + 'px');
/** Подсветка и ширина столбцов: край заголовка тянут, двойное нажатие — по содержимому. */
function crossTouch(w, A) {
  const at = e => e.target.closest('td, tbody th'), size = (k, v) => { const l = { ...Grid.look('cross-' + A.id).w }; if (v) l[k] = Math.round(v); else delete l[k]; crossKeep(A.id, { w: Object.keys(l).length ? l : undefined }); }; let tap = { k: '', t: 0 };
  w.onpointerover = e => { if (e.pointerType !== 'touch') crossLit(w, at(e)); }; w.onpointerleave = e => { if (e.pointerType !== 'touch') crossLit(w, null); }; w.onfocusin = e => { const c = at(e); if (c) crossLit(w, c); };
  w.onpointerdown = e => {
    const h = e.target.closest('.rz'); if (!h) return crossLit(w, at(e)); if (e.button) return; e.preventDefault();
    const k = h.dataset.rz, th = h.parentNode, x0 = e.clientX, w0 = th.getBoundingClientRect().width, put = v => { if (k === 'c1') crossC1(w, v); else th.style.minWidth = v + 'px'; }; let v = 0; h.setPointerCapture(e.pointerId); w.classList.add('sizing');
    h.onpointermove = m => { const d = m.clientX - x0; if (!v && Math.abs(d) < 4) return; v = Math.max(44, Math.min(600, w0 + d)); put(v); };
    h.onpointerup = h.onpointercancel = u => {
      h.onpointermove = h.onpointerup = h.onpointercancel = null; w.classList.remove('sizing'); if (v) return size(k, k === 'c1' ? th.getBoundingClientRect().width : v); if (u.type !== 'pointerup') return;
      if (tap.k !== k || Date.now() - tap.t > 450) { tap = { k, t: Date.now() }; return; } tap = { k: '', t: 0 };
      if (k !== 'c1') { th.style.minWidth = ''; return size(k); } w.classList.add('fit'); const a = Math.ceil(th.getBoundingClientRect().width) + 1; w.classList.remove('fit'); crossC1(w, a); size(k, th.getBoundingClientRect().width);
    };
  };
}

const crossAgain = q => { refresh(); q && document.querySelector(q)?.focus({ preventScroll: true }); }, crossKeep = (id, patch) => Grid.keep('cross-' + id, patch);
/** Строки таблицы стали другими: раскрытое вручную и прокрутка больше ни к чему. */
const crossClean = S => { S.rows.clear(); S.top = 0; }, crossMark = (A, k, m) => { const i = m.indexOf('/'), s = A.sided?.includes(k); return A.name(k, s ? m.slice(0, i) : 'out', s ? m.slice(i + 1) : m); };
Acts.crossBy = d => { crossKeep('cross', { by: d.v }); crossAgain(`[data-act=crossBy][data-v=${d.v}]`); };
Acts.crossLv = d => { crossKeep(d.id, { lv: +d.v }); crossClean(CrossT[d.id]); crossAgain(`[data-act=crossLv][data-id=${d.id}][data-v="${d.v}"]`); };
Acts.crossCols = d => { crossKeep(d.id, { cols: d.v }); CrossT[d.id].cols.clear(); CrossT[d.id].left = null; crossAgain(`[data-act=crossCols][data-id=${d.id}][data-v=${d.v}]`); };
/** Раскрыли год или квартал — он встаёт сразу за названиями, свернули — видны последние месяцы. */
Acts.crossYear = d => {
  const S = CrossT[d.id], q = `#cross-${d.id} [data-act=crossYear][data-y="${d.y}"]`; if (!S.cols.delete(d.y)) S.cols.add(d.y); if (d.y.length === 4) S.left = null; crossAgain(q);
  const w = $('cross-' + d.id), b = document.querySelector(q); if (b?.getAttribute('aria-expanded') === 'true') { const a = b.closest('th').getBoundingClientRect().left - w.querySelector('thead .c1').getBoundingClientRect().right; if (d.y.length === 4 || a < 0) w.scrollLeft += a; }
};
Acts.crossFold = d => { const S = CrossT[d.id].rows; if (!S.delete(d.k)) S.add(d.k); crossAgain(`#cross-${d.id} [data-act=crossFold][data-k="${CSS.escape(d.k)}"]`); };

/* ── Сумма → её операции → обратно в то же место таблицы ── */
let CrossBack = null;                                 // { page, arg, y, id, at }: куда вернёт «К отчёту»; go() его забывает
Acts.crossOpen = d => {
  const { A, R } = CrossT[d.id], l = R.lines[d.n], list = l.items.filter(x => !d.m || PlanCore.keysOf(x.m).includes(d.m)), shown = d.m ? list : list.filter(x => R.months.includes(x.m)), names = l.path.length > 1 ? [...new Set(l.path.slice(1))] : l.path, b = { page, arg: pageArg, y: $('main').scrollTop, id: d.id, at: { n: d.n, m: d.m } };
  const S = CrossT[d.id], w = $('cross-' + d.id), per = S.F.per; S.left = w.scrollLeft; S.top = w.scrollTop; A.open({ ids: [...new Set(shown.map(x => x.x))], idn: `${names.join(' · ')}, ${d.m || !per ? crossPer(d.m) : perText(per).toLowerCase()}`, t: [...new Set(shown.map(x => x.t))].join('') }); CrossBack = b; crossHead();
};
Acts.crossBack = () => { const b = CrossBack; if (!b) return; if (CrossT[b.id]) CrossT[b.id].at = b.at; go(b.page, b.arg); $('main').scrollTop = b.y; };
/** Кнопка «Назад» в шапке: из операций отчёта ведёт обратно к отчёту. Зовётся после каждой перерисовки. */
function crossHead() {
  const b = $('head-back'), on = !!CrossBack; b.classList.toggle('word', on); b.dataset.act = on ? 'crossBack' : 'go'; b.setAttribute('aria-label', on ? 'Назад к отчёту' : 'Назад к разделу'); b.querySelector('span')?.remove();
  if (on) { b.hidden = false; b.insertAdjacentHTML('beforeend', '<span>К отчёту</span>'); }
}
Acts.crossCsv = d => { const { A, R, L } = CrossT[d.id]; download(`${A.file} ${FinCore.today()}.csv`, PlanCore.csv(R.months, R.lines, A.heads(L.dims)), 'text/csv;charset=utf-8'); toast('Таблица сохранена в загрузках'); };

/* ── Отбор над таблицей ── */
const crossSift = (id, patch) => { const S = CrossT[id]; S.F = { ...S.F, ...patch }; crossClean(S); S.left = null; };
Acts.crossReset = d => { CrossT[d.id].F = {}; crossSift(d.id, {}); crossAgain(`[data-act=crossFilter][data-id=${d.id}]`); };
Acts.crossFilter = d => {
  const { A, R, F } = CrossT[d.id], back = () => crossAgain(`[data-act=crossFilter][data-id=${d.id}][data-k=${d.k}]`);
  if (d.k === 't') return openPicker({ title: 'Что показать', groups: [{ head: null, list: [{ id: 'in', n: 'Только доходы' }, { id: 'out', n: 'Только расходы' }] }], sel: F.t || '', none: 'Доходы и расходы', onPick: t => { crossSift(d.id, { t }); back(); } });
  if (d.k === 'per') return crossPeriod(R, F.per || '', per => { crossSift(d.id, { per }); back(); });
  const m = new Map(); for (const x of R.items) { const k = PlanCore.mark(x, d.k, A.sided), e = m.get(k) || { id: k, t: x.t, a: 0 }; e.a += x.a; m.set(k, e); } for (const k of F.f?.[d.k] || []) if (!m.has(k)) m.set(k, { id: k, t: k.startsWith('in/') ? 'in' : 'out', a: 0 });
  const l = [...m.values()].map(e => ({ ...e, n: crossMark(A, d.k, e.id) })).sort((a, b) => b.a - a.a), of = t => l.filter(e => e.t === t), two = A.sided?.includes(d.k);
  pickMany({ title: A.dims[d.k], groups: two ? [{ n: 'Расходы', list: of('out') }, { n: 'Доходы', list: of('in') }].filter(g => g.list.length) : [{ list: l }], sel: F.f?.[d.k] || [], onOk: v => { crossSift(d.id, { f: { ...F.f, [d.k]: v } }); back(); } });
};
/** Выбор нескольких: отметки остаются, пока ищешь. */
function pickMany({ title, groups, sel, onOk }) {
  const on = new Set(sel), n = groups.reduce((s, g) => s + g.list.length, 0), s = openSheet({ title, cls: 'pick many', focus: n > 12 ? '.search input' : '.check input', body: `${n > 12 ? `<label class="search">${ic('search')}<input type="search" placeholder="Найти" aria-label="Найти в списке" autocomplete="off"></label>` : ''}<div class="opts"></div>`, foot: '<button type="button" class="btn" id="pm-no">Сбросить</button><button type="button" class="btn main" id="pm-ok">Показать</button>' }), inp = s.$('.search input'), box = s.$('.opts');
  const draw = () => { const q = FinCore.norm(inp?.value || ''); box.innerHTML = groups.map(g => { const l = g.list.filter(x => FinCore.norm(x.n).includes(q)); return l.length ? (g.n ? `<div class="opt-head">${g.n}</div>` : '') + l.map(x => `<label class="check"><input type="checkbox" value="${esc(x.id)}" ${on.has(x.id) ? 'checked' : ''}><span>${esc(x.n)}</span></label>`).join('') : ''; }).join('') || '<p class="empty">Ничего не нашлось</p>'; };
  draw(); if (inp) inp.oninput = draw; box.onchange = e => { if (e.target.checked) on.add(e.target.value); else on.delete(e.target.value); }; s.$('#pm-no').onclick = () => { s.close(); onOk([]); }; s.$('#pm-ok').onclick = () => { s.close(); onOk([...on]); };
}
function crossPeriod(R, per, onPick) {
  const l = [...new Set(R.items.map(x => x.m))].sort(), now = FinCore.today().slice(0, 7), all = PlanCore.span(l[0] || now, l.at(-1) > now ? l.at(-1) : now), Q = PlanCore.range(per, FinCore.today()), opt = (v, none) => `<option value="">${none}</option>` + [...new Set([...all, v])].filter(Boolean).sort().reverse().map(m => `<option value="${m}" ${m === v ? 'selected' : ''}>${monthName(m)}</option>`).join('');
  const s = openSheet({ title: 'Период', cls: 'small', focus: '[aria-pressed=true]', body: `<div class="chips">${['', 'year', 'prev', '3', '12'].map(k => `<button type="button" class="chip" data-per="${k}" aria-pressed="${k === per}">${CROSS_PER[k]}</button>`).join('')}</div><div class="form"><div class="pair"><label>С месяца<select id="cp-a">${opt(Q.from, 'С начала')}</select></label><label>По месяц<select id="cp-b">${opt(Q.to, 'По сегодня')}</select></label></div></div>`, foot: '<button type="button" class="btn main" id="cp-ok">Показать</button>' });
  s.$('.chips').onclick = e => { const b = e.target.closest('[data-per]'); if (b) { s.close(); onPick(b.dataset.per); } };
  s.$('#cp-ok').onclick = () => { let a = s.$('#cp-a').value, b = s.$('#cp-b').value; if (a && b && a > b) [a, b] = [b, a]; s.close(); onPick(a === (Q.from || '') && b === (Q.to || '') ? per : a || b ? a + ':' + b : ''); };
}

/* ── Настройка: группировка, порядок, что показывать, свои виды ── */
const crossViews = A => { const l = Grid.look('cross-' + A.id).views; return Array.isArray(l) ? l.filter(v => v && typeof v.n === 'string' && (v.own || '') === (A.own || '')) : []; };
const crossPack = S => { const l = crossLook(S.A), F = { per: S.F.per, t: S.F.t, f: Object.fromEntries(Object.entries(S.F.f || {}).filter(e => e[1].length).sort()) }; return JSON.stringify([...CROSS_SET.map(k => Array.isArray(l[k]) && k === 'no' ? [...l[k]].sort() : l[k]), F.per || '', F.t || '', F.f]); };
const crossSame = (S, v) => v.key === crossPack(S);
/** Открыть вид: своя настройка и отбор целиком заменяются. */
const crossApply = (S, v) => { crossKeep(S.A.id, Object.fromEntries(CROSS_SET.map(k => [k, v[k]]))); S.F = JSON.parse(JSON.stringify(v.F || {})); crossClean(S); S.cols.clear(); S.left = null; };
Acts.crossView = d => { const S = CrossT[d.id], v = crossViews(S.A).find(v => v.n === d.n); if (v) { crossApply(S, v); crossAgain(`[data-act=crossView][data-id=${d.id}][data-n="${CSS.escape(d.n)}"]`); } };
/** До трёх полей, порядок сверху вниз. Таблица под окном меняется сразу. */
Acts.crossDims = d => {
  const S = CrossT[d.id], { A } = S, s = openSheet({ title: 'Настройка таблицы', cls: 'nar', body: '<div class="dims"></div>', foot: '<button type="button" class="btn main" id="dm-ok">Готово</button>' }), box = s.$('.dims'), item = A.def.at(-1), top = { p: 'По контрагентам', pr: 'По проектам', w: 'По кошелькам' };
  const ready = [['Обычный', {}], ...Object.entries(top).filter(([k]) => A.dims[k]).map(([k, n]) => [n, { dims: [k, item] }]), ['Доли, %', { pc: 1 }]];
  const draw = () => {
    const L = crossLook(A), l = L.dims, rest = Object.keys(A.dims).filter(k => !l.includes(k)), btn = (act, k, icon, label, off) => `<button type="button" class="icon-btn boxed" data-dm="${act}" data-k="${k}" aria-label="${label}: ${esc(A.dims[k])}" ${off ? 'disabled' : ''}>${ic(icon)}</button>`, views = crossViews(A);
    const check = (k, n, on) => `<label class="check"><input type="checkbox" data-set="${k}" ${on ? 'checked' : ''}><span>${n}</span></label>`;
    box.innerHTML = `<p class="lbl">Готовые</p><div class="chips">${ready.map(([n], i) => `<button type="button" class="chip" data-dm="ready" data-k="${i}">${n}</button>`).join('')}</div>
      <p class="lbl">Группировка строк</p><ol>${l.map((k, i) => `<li><span><b>${i + 1}</b>${esc(A.dims[k])}</span>${btn('up', k, 'up', 'Выше', !i)}${btn('del', k, 'close', 'Убрать', l.length === 1)}</li>`).join('')}</ol>${!rest.length ? '' : l.length < 3 ? `<p class="lbl">Добавить внутрь</p><div class="chips">${rest.map(k => `<button type="button" class="chip" data-dm="add" data-k="${k}">${esc(A.dims[k])}</button>`).join('')}</div>` : '<p class="hint">Больше трёх уровней не поместится. Уберите один, чтобы добавить другой.</p>'}
      <div class="form"><label>Порядок строк<select data-set="sort">${Object.entries(SORTS).map(([k, n]) => `<option value="${k}" ${k === L.sort ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${check('pc', 'Доли в процентах вместо сумм', L.pc)}${check('hide', 'Скрыть пустые строки и месяцы', L.hide)}${check('q', 'Кварталы', !L.no.includes('q'))}${check('y', 'Итоги за год и за всё время', !L.no.includes('y'))}${A.tail ? check('tail', 'Разница и остатки внизу', !L.no.includes('tail')) : ''}</div>
      ${Grid.look('cross-' + A.id).w ? '<button type="button" class="link act" data-dm="width">Вернуть обычную ширину столбцов</button>' : ''}
      <p class="lbl">Мои виды</p>${views.map(v => `<div class="row"><span>${esc(v.n)}</span><button type="button" class="icon-btn boxed" data-dm="drop" data-k="${esc(v.n)}" aria-label="Удалить вид: ${esc(v.n)}">${ic('trash')}</button></div>`).join('')}<div class="view-new"><input id="dm-n" maxlength="40" autocomplete="off" placeholder="Например, зарплата по годам" aria-label="Название вида"><button type="button" class="btn" data-dm="save">Сохранить</button></div><p class="hint">Запомнятся группировка, порядок и отбор. Вид появится кнопкой над таблицей на этом устройстве.</p>`;
  };
  const again = q => { draw(); refresh(); (box.querySelector(q) || box.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true }); };
  s.$('#dm-ok').onclick = () => s.close(); draw();
  box.onchange = e => { const k = e.target.dataset.set, on = e.target.checked; if (!k) return; if (k === 'sort') crossKeep(A.id, { sort: e.target.value }); else if (k === 'pc' || k === 'hide') crossKeep(A.id, { [k]: on ? 1 : undefined }); else { const no = crossLook(A).no.filter(x => x !== k); crossKeep(A.id, { no: on ? no.length ? no : undefined : [...no, k] }); S.cols.clear(); } S.left = null; again(`[data-set=${k}]`); };
  box.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'dm-n') { e.preventDefault(); box.querySelector('[data-dm=save]').click(); } };
  box.onclick = e => {
    const b = e.target.closest('[data-dm]'); if (!b) return; const { dm, k } = b.dataset, all = Grid.look('cross-' + A.id).views || [], mine = n => v => (v.own || '') === (A.own || '') && v.n === n;
    if (dm === 'ready') { crossApply(S, ready[k][1]); return again(`[data-dm=ready][data-k="${k}"]`); } if (dm === 'width') { crossKeep(A.id, { w: undefined }); return again('#dm-n'); }
    if (dm === 'drop') { const left = all.filter(v => !mine(k)(v)); crossKeep(A.id, { views: left.length ? left : undefined }); return again('#dm-n'); }
    if (dm === 'save') { const n = box.querySelector('#dm-n').value.trim(); if (!n) { toast('Впишите название'); return box.querySelector('#dm-n').focus(); } const L = Grid.look('cross-' + A.id), v = { n, own: A.own || '', key: crossPack(S), F: S.F, ...Object.fromEntries(CROSS_SET.filter(k => L[k] !== undefined).map(k => [k, L[k]])) }, i = all.findIndex(mine(n)); if (i < 0 && crossViews(A).length >= 12) return toast('Больше двенадцати видов не поместится'); crossKeep(A.id, { views: i < 0 ? [...all, v] : all.map((x, j) => j === i ? v : x) }); again('#dm-n'); return toast(i < 0 ? 'Вид сохранён' : 'Вид обновлён'); }
    const l = [...crossLook(A).dims], i = l.indexOf(k); if (dm === 'add') l.push(k); else l.splice(i, 1); if (dm === 'up') l.splice(i - 1, 0, k); crossKeep(A.id, { dims: l, lv: undefined }); crossClean(S); again(`[data-dm=${dm === 'add' ? 'del' : dm}][data-k=${k}]:not(:disabled)`);
  };
};

/* ── Платёжный календарь ── */
const PayCal = { m: '', day: '' };
/** Сумма для клетки: 15 000 → 15к. */
const calSum = a => { const v = Math.round(Math.abs(a) / 100), s = n => String(Math.round(n * 10) / 10).replace('.', ','); return v >= 999500 ? s(v / 1e6) + 'м' : v >= 9950 ? Math.round(v / 1000) + 'к' : v >= 1000 ? s(v / 1000) + 'к' : String(v); };
const dayText = d => `${+d.slice(8)} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][+d.slice(5, 7) - 1]}`;
/** Состояние платежа и его цвет: late просрочен — красный, soon сегодня и три дня вперёд — оранжевый, pay позже — синий, get ждём — фиолетовый, done оплачен — зелёный. */
const payKind = (e, now) => e.paid ? 'done' : e.late ? 'late' : PlanCore.side(e.r) === 'in' ? 'get' : e.d <= FinCore.addDays(now, 3) ? 'soon' : 'pay';
const payWhen = (e, now) => { const inc = PlanCore.side(e.r) === 'in', d = dateRu(e.d); if (e.paid) return `${inc ? 'пришло' : 'оплачено'} ${dateRu(e.paid.d)}`; if (e.late) return (inc ? 'не пришло, ждали ' : 'просрочено, было ') + d; const n = [0, 1, 2, 3].find(n => FinCore.addDays(now, n) === e.d); return (n === undefined ? inc ? 'ждём ' : '' : ['сегодня, ', 'завтра, ', 'через 2 дня, ', 'через 3 дня, '][n]) + d; };
const APPROX = '<span class="apx" aria-label="примерно">≈</span> ';
/** Строка платежа. o: { act, id — что открыть, who, sum — уже текстом, pay — действие кнопки «Оплатить» }. */
const payRow = (e, o) => { const now = FinCore.today(), k = payKind(e, now), inc = PlanCore.side(e.r) === 'in';
  return `<div class="row due k-${k}${e.r.ap && !e.paid ? ' ap' : ''}${k === 'late' ? ' late' : ''}"><button type="button" class="act" data-act="${o.act}" data-id="${esc(o.id)}" data-m="${e.ym}"><span><b>${esc(e.r.n)}</b><small>${esc([payWhen(e, now), !e.paid && o.who].filter(Boolean).join(' · '))}</small></span></button><span class="due-r"><span class="sum">${e.r.ap && !e.paid ? APPROX : ''}${inc ? '+' : ''}${o.sum}</span>${o.pay && !e.paid ? `<button type="button" class="btn mini" data-act="${o.pay}" data-id="${esc(e.r.id)}" data-m="${e.ym}" aria-label="${inc ? 'Пришло' : 'Оплатить'}: ${esc(e.r.n)}">${inc ? 'Пришло' : 'Оплатить'}</button>` : ''}</span></div>`; };
/** A: { money — денег сейчас, list — платежи, paid(r, ym), sum(r) — в основной валюте, got(x) — сумма операции в ней же, facts(ym) → Map день → { in, out }, ops(d) — операции дня, row(e) — строка платежа, edit, extra, foot } */
function payCalendar(box, A) {
  const now = FinCore.today(), cm = now.slice(0, 7), m = PayCal.m ||= cm, past = m < cm, end = PlanCore.lastDay(m), all = PlanCore.agenda(A.list, { now, to: end > now ? end : now, paid: A.paid, back: Math.max(6, PlanCore.span(m, cm).length) }), mine = all.filter(e => e.d.startsWith(m)), facts = A.facts(m), ahead = past ? [] : PlanCore.span(cm, m).flatMap(k => [...(k === m ? facts : A.facts(k))]).filter(([d]) => d > now).map(([d, x]) => ({ d, ...x })).sort((a, b) => a.d < b.d ? -1 : 1), F = PlanCore.forecast(past ? [] : all, A.money, now, A.sum, ahead);
  const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7, days = Array.from({ length: +end.slice(8) }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`), got = [...facts.values()].reduce((s, x) => ({ in: s.in + x.in, out: s.out + x.out }), { in: 0, out: 0 }), total = l => l.reduce((s, e) => s + A.sum(e.r), 0), apx = l => l.some(e => e.r.ap), side = t => e => PlanCore.side(e.r) === t;
  if (PayCal.day && !PayCal.day.startsWith(m)) PayCal.day = ''; const closed = new Map(); for (const e of all) if (e.paid) { const l = closed.get(e.paid.d) || new Map(); l.set(e.paid.id, e.paid); closed.set(e.paid.d, l); }
  const NAMES = { late: 'просрочено', soon: 'заплатить скоро', pay: 'заплатить', get: 'ждём', done: 'оплачено' };
  const cell = (d, i) => {
    const ev = mine.filter(e => e.d === d && !e.paid), f = facts.get(d) || { in: 0, out: 0 }, done = [...(closed.get(d)?.values() || [])], paidOf = t => done.reduce((s, x) => (x.t === 'in' || x.t === 'i') === (t === 'in') ? s + A.got(x) : s, 0), dIn = paidOf('in'), dOut = paidOf('out');
    const marks = [...['late', 'soon', 'pay', 'get'].map(k => { const l = ev.filter(e => payKind(e, now) === k); return l.length && [k + (apx(l) ? ' ap' : ''), k === 'get' ? '+' : '', total(l), NAMES[k] + (apx(l) ? ' примерно' : ''), apx(l)]; }), dOut > 0 && ['done', '−', dOut, NAMES.done], dIn > 0 && ['done', '+', dIn, 'пришло по плану'], f.out - dOut > 0 && ['', '−', f.out - dOut, 'ушло'], f.in - dIn > 0 && ['', '+', f.in - dIn, 'пришло']].filter(Boolean);
    return `<button type="button" class="cell${d === now ? ' now' : ''}" data-act="calDay" data-d="${d}" ${i ? '' : `style="grid-column:${wd(d) + 1}"`} aria-pressed="${d === PayCal.day}" aria-label="${esc([dayText(d), ...marks.map(k => `${k[3]} ${planRound(k[2])}`)].join(', '))}"><b>${i + 1}</b>${marks.slice(0, 2).map(k => `<span class="${k[0]}">${k[4] ? '≈' : ''}${k[1]}${calSum(k[2])}</span>`).join('')}</button>`;
  };
  const kpi = (n, v, cls = '', sub = '') => `<div><dt>${n}</dt><dd class="${cls}">${v}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`, name = monthName(m).toLowerCase(), late = all.filter(e => e.late), lateOut = total(late.filter(side('out'))), near = (l, a) => (apx(l) ? APPROX : '') + planRound(a);
  const open = past ? [] : all.filter(e => !e.paid), outs = open.filter(side('out')), ins = open.filter(e => side('in')(e) && !e.late), rough = apx([...outs, ...ins]);
  const sum = past ? kpi('Пришло', planRound(got.in)) + kpi('Ушло', planRound(got.out)) : kpi('Денег сейчас', planRound(A.money)) + kpi('Заплатить', near(outs, F.pay), '', lateOut ? `из них просрочено ${planRound(lateOut)}` : '') + kpi('Придёт', near(ins, F.get)) + kpi('Останется', (rough ? APPROX : '') + planRound(F.left), F.left < 0 ? 'bad' : '');
  /* Что срочно — видно всегда, какой бы месяц ни был открыт */
  const week = FinCore.addDays(now, 7), urgent = PlanCore.agenda(A.list, { now, to: week, paid: A.paid }).filter(e => !e.paid && side('out')(e)), tile = (n, cls, l) => `<div class="${l.length ? cls : ''}"><dt>${n}</dt><dd>${l.length ? near(l, total(l)) : '—'}</dd><small>${l.length ? payWord(l.length) : 'ничего'}</small></div>`;
  const top = !A.list.length ? '' : urgent.length ? `<section class="card pay-top"><dl class="kpi">${tile('Просрочено', 'k-late', urgent.filter(e => e.late))}${tile('Сегодня', 'k-soon', urgent.filter(e => e.d === now))}${tile('За 7 дней', 'k-pay', urgent.filter(e => e.d > now))}</dl></section>` : '<section class="card pay-top"><p class="empty">Ближайшие 7 дней платить нечего</p></section>';
  const D = PayCal.day, part = (h, l) => l.length ? `<h3>${h}</h3>${l.map(A.row).join('')}` : '', wait = mine.filter(e => !e.late && !e.paid), done = mine.filter(e => e.paid);
  const list = D ? (l => { const e = mine.filter(e => e.d === D); return `<div class="card-head"><h3>${dayText(D)}</h3><button type="button" class="link" data-act="calDay" data-d="${D}">Весь месяц</button></div>${e.map(A.row).join('')}${l.length ? (e.length ? '<h3>Операции</h3>' : '') + l.map(x => txRow(x)).join('') : e.length ? '' : '<p class="empty">В этот день ничего нет</p>'}${A.edit && D >= now ? `<button type="button" class="btn" data-act="calAdd" data-d="${D}">Добавить платёж на этот день</button>` : ''}`; })(A.ops(D))
    : part('Просрочено', past ? late.filter(e => e.d.startsWith(m)) : late) + part(m === cm ? 'Дальше в этом месяце' : 'В этом месяце', wait) + part('Оплачено', done) || `<p class="empty">${A.list.length ? 'В этом месяце платежей нет' : 'Здесь появятся платежи и поступления, которые вы добавите'}</p>`;
  const find = A.edit ? `<section class="card rows"><button type="button" class="row nav-row" data-act="planFind">${ic('search')}<span><b>Найти повторяющиеся</b><small>Покажем, что вы платите из месяца в месяц</small></span>${ic('next')}</button></section>` : '';
  box.innerHTML = `<div class="paycal">${top}<section class="card"><div class="stepper"><button type="button" class="icon-btn" data-act="calStep" data-v="-1" aria-label="Раньше">${ic('back')}</button><b aria-live="polite">${monthName(m)}</b><button type="button" class="icon-btn" data-act="calStep" data-v="1" aria-label="Позже" ${m >= FinCore.addMonths(cm, 24) ? 'disabled' : ''}>${ic('next')}</button></div>
      <div class="cal" role="group" aria-label="Платежи по дням, ${name}">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(n => `<small aria-hidden="true">${n}</small>`).join('')}${days.map(cell).join('')}</div>
      <p class="legend">${[['late', 'Просрочено'], ['soon', 'Сегодня и 3 дня'], ['pay', 'Позже'], ['get', 'Ждём'], ['done', 'Оплачено'], ['ap', '≈ Примерно']].map(([k, n]) => `<span><i class="key k-${k}"></i>${n}</span>`).join('')}</p></section>
    <div>${D ? `<section class="card">${list}</section>` : ''}<section class="card"><p class="lbl">${past ? monthName(m) : m === cm ? 'До конца месяца' : `Сегодня – ${dateRu(end)}`}</p><dl class="kpi">${sum}</dl>${F.low ? `<p class="warn-t">${ic('bell')}<span>Не хватит ${rough ? 'примерно ' : ''}${planRound(F.low.a)} ${esc(cur())}: деньги закончатся ${dayText(F.low.d)}</span></p>` : ''}${rough ? '<p class="hint">≈ Часть сумм примерная, поэтому и остаток примерный.</p>' : ''}${F.wait && !past ? `<p class="hint">Не пришло вовремя ${planRound(F.wait)}. В «Останется» эти деньги не входят.</p>` : ''}${A.extra || ''}</section>
      ${D ? '' : `<section class="card">${list}</section>`}${find}${A.foot || ''}</div></div>`;
}
const payWord = n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'платёж' : n % 10 > 1 && n % 10 < 5 && !(n % 100 > 11 && n % 100 < 15) ? 'платежа' : 'платежей'}`;
Acts.calStep = d => { PayCal.m = FinCore.addMonths(PayCal.m, +d.v); PayCal.day = ''; crossAgain(`[data-act=calStep][data-v="${d.v}"]`); };
Acts.calDay = d => { PayCal.day = PayCal.day === d.d ? '' : d.d; crossAgain(`.cal [data-d="${d.d}"]`); };
/** Повторяющиеся платежи: отметить нужные и завести разом. list — PlanCore.repeats, name(q), sum(q) — текстом, add(выбранные) → true, когда записано. */
function payFind(list, { name, sum, add }) {
  if (!list.length) return toast('Новых повторяющихся платежей не нашлось');
  const s = openSheet({ title: 'Повторяющиеся платежи', cls: 'nar', focus: '.check input', body: `<p class="hint">Шли три месяца подряд или дольше. Отметьте, что завести в календарь: добавятся только отмеченные.</p><div class="found">${list.map((q, i) => `<label class="check"><input type="checkbox" value="${i}"><span>${esc(name(q))}<small>${esc(`${q.t === 'in' ? 'поступление, ' : ''}${q.day} числа, ${q.n} мес. подряд${q.ap ? ', суммы были разные' : ''}`)}</small></span><b class="sum">${q.ap ? APPROX : ''}${sum(q)}</b></label>`).join('')}</div>`, foot: '<button type="button" class="btn main" id="pf-ok">Добавить отмеченные</button>' });
  s.$('#pf-ok').onclick = async () => { const l = [...s.el.querySelectorAll('.found input:checked')].map(e => list[e.value]); if (!l.length) return toast('Отметьте хотя бы один'); if (await add(l)) { s.close(); refresh(); toast(`Добавлено: ${payWord(l.length)}`); } };
}
