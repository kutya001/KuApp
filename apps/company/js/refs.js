'use strict';
/* Справочники одной таблицей: группы, галочки и списки прямо в строке, правка нескольких строк сразу. Широкий экран — таблица, телефон — те же группы карточками.
 * Каждая правка сразу уходит на сервер; не приняли — строка возвращается к прежнему. Правила — refs-core.js, полная карточка — editRef в entry.js. */
const Refs = { k: 'art', st: {} }, refWide = matchMedia('(min-width:1000px) and (min-height:481px)');
const refState = k => { const own = Store.id + k; return Refs.st[own] ||= { q: '', f: new Set(), shut: new Set(), open: new Set(), sel: new Set(), pick: false, sort: null, left: 0, top: 0 }; };
const refBy = k => { const v = Grid.look('ref-' + k).by, l = Object.keys(RefCore.BY[k]); return l.includes(v) ? v : l[0]; };
const refLife = (x, D = Store.D) => { const a = { ...x, life: 0 }; return CoCore.lifeOf ? CoCore.lifeOf(D, a) : CoCore.LIFE; };
const refOpt = (v, n, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(n)}</option>`, refAuto = x => { const D = Store.D, a = { ...x, pl: '', cf: '' }; return { pl: CoCore.PL[x.t][CoCore.plOf(D, x.t, a)], cf: PlanCore.FLOWS[CoCore.cfOf(D, x.t, a)] }; };
/** Свой выбор первым не ставим: сверху — то, что подобрано по названию. */
const refList = (all, now, auto) => refOpt('', `${auto} (по названию)`, !now) + Object.entries(all).map(([v, n]) => refOpt(v, n, v === now)).join('');
const refLinks = (f, now) => refOpt('', RefCore.LINKS[f][1], !now) + visible(RefCore.LINKS[f][0], now).map(v => refOpt(v.id, v.n, v.id === now)).join('');
/** Столбцы. as: text — поле, check — галочка, list — список (opts(x), show(x)), pick — окно выбора, see — только видно; main — на телефоне в самой строке; may(x) — можно ли менять, иначе почему нет. */
const REF_COLS = {
  n: { n: 'Название', as: 'text', len: 200, w: 230 }, det: { n: 'Заметка', as: 'text', len: 700, w: 220 }, off: { n: 'Скрыть', as: 'check', w: 76, main: 1, tip: 'Не предлагать в новых записях, старые останутся' },
  t: { n: 'Что это', as: 'list', w: 104, opts: x => refOpt('in', 'Приход', x.t === 'in') + refOpt('out', 'Расход', x.t === 'out'), show: x => x.t === 'in' ? 'Приход' : 'Расход', may: (x, u) => u ? 'Есть операции: не меняется' : '' },
  g: { n: 'Вид операций', as: 'list', w: 160, add: 1, opts: x => refLinks('g', x.g), show: x => nameOf('group', x.g) },
  np: { n: 'Не в прибыли', as: 'check', w: 82, main: 1, tip: 'Не считать в прибыли: вложения, займы, крупные покупки' }, inv: { n: 'Вложения', as: 'check', w: 84, main: 1, tip: 'Попадёт в отчёт «Вложения»: кто, когда и сколько' },
  pl: { n: 'Строка ОПУ', as: 'list', w: 200, opts: x => refList(CoCore.PL[x.t], x.pl, refAuto(x).pl), show: x => x.np ? '' : CoCore.PL[x.t][x.pl] || refAuto(x).pl, may: x => x.np ? 'Не считается в прибыли' : '', auto: x => !x.pl },
  cf: { n: 'Раздел ОДДС', as: 'list', w: 210, opts: x => refList(PlanCore.FLOWS, x.cf, refAuto(x).cf), show: x => PlanCore.FLOWS[x.cf] || refAuto(x).cf, auto: x => !x.cf },
  life: { n: 'Срок службы', as: 'list', w: 150, num: 1, opts: x => lifeOpts(x.life, refLife(x)), show: x => RefCore.buy(Store.D, x) ? lifeText(x.life || refLife(x)) : '', may: x => RefCore.buy(Store.D, x) ? '' : 'Только у крупных покупок', auto: x => !x.life },
  ty: { n: 'Вид', as: 'list', w: 160, add: 1, opts: x => refLinks('ty', x.ty), show: x => nameOf('ptype', x.ty) }, p: { n: 'Заказчик', as: 'pick', w: 180, show: x => nameOf('party', x.p) },
  a: { n: 'Бюджет', as: 'text', num: 1, w: 120, len: 40, show: x => sumText(x.a) }, cur: { n: 'Валюта', as: 'list', w: 96, opts: x => Object.keys(CoCore.CUR).map(c => refOpt(c, c, c === x.cur)).join(''), show: x => x.cur, may: (x, u) => u ? 'Есть операции: не меняется' : '' },
  acc: { n: 'Номер счёта', as: 'text', w: 170, len: 40 }, open: { n: 'Начальный остаток', as: 'text', num: 1, w: 130, len: 40, show: x => x.open ? (x.open < 0 ? '-' : '') + sumText(Math.abs(x.open)) : '' },
  now: { n: 'Сейчас', as: 'see', num: 1, w: 120, show: x => fmtShort(Refs.bal.get(x.id) || 0) }, use: { n: 'Операций', as: 'use', num: 1, w: 86 }
};
const REF_SET = { art: ['n', 'np', 'inv', 'off', 't', 'g', 'pl', 'cf', 'life', 'use'], party: ['n', 'ty', 'det', 'off', 'use'], project: ['n', 'p', 'a', 'det', 'off', 'use'], wallet: ['n', 'cur', 'acc', 'open', 'now', 'off', 'use'], group: ['n', 'off', 'use'], ptype: ['n', 'off', 'use'] };
const refHead = (k, c) => c === 'use' && k === 'group' ? 'Статей' : c === 'use' && k === 'ptype' ? 'Контрагентов' : REF_COLS[c].n;
/** Значение столбца для сортировки. */
const refVal = (x, c) => ['np', 'inv', 'off'].includes(c) ? x[c] ? 0 : 1 : c === 'use' ? Refs.use.get(x.id) || 0 : c === 'now' ? Refs.bal.get(x.id) || 0 : c === 'a' || c === 'open' ? x[c] || 0 : c === 'life' ? RefCore.buy(Store.D, x) ? x.life || refLife(x) : '' : REF_COLS[c].show ? REF_COLS[c].show(x) : x[c] || '';

/** Одна ячейка: поле, галочка, список или просто текст, если менять нельзя. */
function refCell(k, c, x, wide) {
  const C = REF_COLS[c], u = Refs.use.get(x.id) || 0, id = `rf-${c}-${x.id}`, at = `id="${esc(id)}" data-c="${c}" data-id="${esc(x.id)}"`, no = Store.edit ? C.may?.(x, u) || '' : ' ', name = `${refHead(k, c)}: ${x.n}`, lab = wide ? `aria-label="${esc(name)}"` : '';
  if (c === 'use') return u ? `<button type="button" class="link" data-act="refOps" data-id="${esc(x.id)}" aria-label="${esc(name)} — ${u}, показать">${u.toLocaleString('ru-RU')}</button>` : '<span class="soft">0</span>';
  if (C.as === 'check') return `<label class="rf-ck" title="${esc(C.tip)}"><input type="checkbox" ${at} ${x[c] ? 'checked' : ''} ${no ? 'disabled' : ''} ${lab}>${wide ? '' : `<span>${C.n}</span>`}</label>`;
  const text = C.show ? C.show(x) : x[c] || ''; if (C.as === 'see' || no) return `<span class="rf-t ${C.auto?.(x) || no.trim() ? 'soft' : ''}" ${no.trim() ? `title="${esc(no)}"` : ''}>${esc(text) || '—'}</span>`;
  if (C.as === 'pick') return `<button type="button" class="rf-in rf-p ${text ? '' : 'soft'}" ${at} data-act="refPick" ${lab}>${esc(text || RefCore.LINKS[c][1])}</button>`;
  if (C.as === 'list') return `<select class="rf-in ${C.auto?.(x) || !x[c] ? 'soft' : ''}" ${at} ${lab}>${C.opts(x)}${C.add ? '<option value="+">Новый…</option>' : ''}</select>`;
  return `<input class="rf-in" ${at} autocomplete="off" maxlength="${C.len}" ${C.num ? 'inputmode="decimal"' : ''} value="${esc(text)}" placeholder="${c === 'n' ? '' : '—'}" ${lab}>`;
}

Pages.refs = {
  title: 'Справочники', tab: 'more', up: 'more', add: () => [{ act: 'editRef', k: Refs.k, n: REFS[Refs.k].one }],
  dock() { const n = refSel(Refs.k).length; return n && Store.edit ? `<div class="save-bar rf-bar"><button type="button" class="btn" data-act="refNone">Снять</button><button type="button" class="btn main" data-act="refMany">Изменить: ${n}</button></div>` : ''; },
  draw(main, arg) {
    if (REFS[arg] && arg !== Refs.k) Refs.k = arg; const k = Refs.k, D = Store.D, S = refState(k), wide = refWide.matches, by = refBy(k), was = refTyping(main); Refs.use = RefCore.used(D, k); Refs.bal = k === 'wallet' ? CoCore.balances(D) : new Map();
    const groups = RefCore.table(D, k, { by, q: S.q, f: [...S.f], sort: S.sort, val: refVal, use: Refs.use }), many = Object.keys(RefCore.BY[k]).length > 1, F = Object.entries(RefCore.FILTERS).filter(([, v]) => v[k]), shut = groups.length && groups.every(g => S.shut.has(by + g.id));
    main.innerHTML = `<div class="rf ${wide ? 'rf-wide' : 'narrow'}" id="rf"><div class="chips line rf-tabs" role="group" aria-label="Справочник">${Object.entries(REFS).map(([v, R]) => `<button type="button" class="chip" data-act="refTab" data-v="${v}" aria-pressed="${v === k}">${R.n} <small>${D[v].size}</small></button>`).join('')}<button type="button" class="chip" data-act="go" data-page="rates">Курсы валют</button></div>
      ${Store.edit && !D.art.size ? '<section class="card start"><p>Справочник статей пуст.</p><button type="button" class="btn main" data-act="seed">Заполнить обычными статьями</button></section>' : ''}
      <section class="card rf-card"><div class="rf-tools"><label class="search">${ic('search')}<input type="search" id="rf-q" placeholder="Найти" aria-label="Найти в справочнике" autocomplete="off" value="${esc(S.q)}"></label>${many ? `<select id="rf-by" class="rf-by" aria-label="Группы">${Object.entries(RefCore.BY[k]).map(([v, n]) => refOpt(v, n, v === by)).join('')}</select>` : ''}</div>
      <div class="chips line rf-f">${F.map(([f, v]) => `<button type="button" class="chip" data-act="refFilter" data-v="${f}" aria-pressed="${S.f.has(f)}">${v[k]}</button>`).join('')}${by || groups.length > 1 ? `<button type="button" class="chip" data-act="refFold">${shut ? 'Раскрыть всё' : 'Свернуть всё'}</button>` : ''}${Store.edit && !wide ? `<button type="button" class="chip" data-act="refPickOn" aria-pressed="${S.pick}">Выбрать</button>` : ''}</div>
      ${groups.length ? wide ? refTable(k, by, groups, S) : refCards(k, by, groups, S) : `<p class="empty">${S.q || S.f.size ? 'Ничего не нашлось' : 'Пока пусто'}</p>${Store.edit && !S.q && !S.f.size ? refNew(k, by, { id: '', set: {} }, false) : ''}`}
</section><p class="hint">${refHint(k)}</p></div>`;
    refBind(main, k, S, was);
  }
};
const refHint = k => `${Store.edit ? 'Изменения сохраняются сразу. ' : ''}${{ art: 'Строка ОПУ и раздел ОДДС с пометкой «по названию» подобраны сами, их можно выбрать свои. Срок службы есть только у крупных покупок: на него делится стоимость.', wallet: 'По номеру счёта узнаются выписки. Для Finik впишите слово finik.', party: '', project: 'Бюджет — для справки, рядом с итогом проекта.', group: 'Скрытый вид остаётся в старых записях и отчётах.', ptype: '' }[k]}`;
/** Строка добавления внутри группы. */
const refNew = (k, by, g, table) => { const id = `rf-new-${g.id}`, h = `<div class="rf-new"><input class="rf-in" id="${esc(id)}" data-g="${esc(g.id)}" maxlength="200" autocomplete="off" placeholder="${esc(REFS[k].one)}: добавить" aria-label="${esc(REFS[k].one)}: добавить${g.n ? ` в «${esc(g.n)}»` : ''}"><button type="button" class="icon-btn" data-act="refAdd" data-g="${esc(g.id)}" aria-label="Добавить${g.n ? ` в «${esc(g.n)}»` : ''}">${ic('plus')}</button></div>`; return table ? `<tr class="rf-n"><td></td><td colspan="${REF_SET[k].length + 1}">${h}</td></tr>` : h; };
const refGroupN = (k, g) => g.rows.length + (k === 'wallet' && g.rows.length ? ` · ${fmtShort(g.rows.reduce((s, x) => s + (Refs.bal.get(x.id) || 0), 0))} ${esc(sign(g.id))}` : '');
const refAll = (g, S) => Store.edit && g.rows.length ? `<label class="rf-ck"><input type="checkbox" data-all="${esc(g.id)}" ${g.rows.every(x => S.sel.has(x.id)) ? 'checked' : ''} aria-label="Отметить всё: ${esc(g.n || 'справочник')}"></label>` : '';
const refOne = (x, S) => `<label class="rf-ck"><input type="checkbox" data-sel="${esc(x.id)}" ${S.sel.has(x.id) ? 'checked' : ''} aria-label="Отметить: ${esc(x.n)}"></label>`;
const refCard = (k, x) => Store.edit ? `<button type="button" class="icon-btn" data-act="editRef" data-k="${k}" data-id="${esc(x.id)}" aria-label="Карточка: ${esc(x.n)}" title="Карточка и удаление">${ic('edit')}</button>` : '';
function refTable(k, by, groups, S) {
  const cols = REF_SET[k], w = Grid.look('ref-' + k).w || {}, size = c => Math.max(56, Math.min(600, +w[c] || REF_COLS[c].w)), num = c => REF_COLS[c].num ? 'num' : REF_COLS[c].as === 'check' ? 'mid' : '';
  const head = c => `<th class="${num(c)}" ${S.sort?.k === c ? `aria-sort="${S.sort.d > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" data-act="refSort" data-v="${c}">${refHead(k, c)}${S.sort?.k === c ? `<i>${S.sort.d > 0 ? '↑' : '↓'}</i>` : ''}</button><i class="rz" data-rz="${c}"></i></th>`;
  return `<div class="rf-scroll" tabindex="0" role="region" aria-label="${REFS[k].n}"><table style="width:${cols.reduce((s, c) => s + size(c), 44 + 48)}px"><colgroup><col style="width:44px">${cols.map(c => `<col data-w="${c}" style="width:${size(c)}px">`).join('')}<col style="width:48px"></colgroup><thead><tr><th><span class="sr">Отметить</span></th>${cols.map(head).join('')}<th><span class="sr">Карточка</span></th></tr></thead>
    ${groups.map(g => { const on = !S.shut.has(by + g.id); return `<tbody>${by ? `<tr class="rf-g"><td>${refAll(g, S)}</td><th colspan="${cols.length + 1}" scope="rowgroup"><button type="button" data-act="refShut" data-v="${esc(by + g.id)}" aria-expanded="${on}">${ic('down')}<b>${esc(g.n)}</b><small>${refGroupN(k, g)}</small></button></th></tr>` : ''}${on ? g.rows.map(x => `<tr class="${x.off ? 'off' : ''} ${S.sel.has(x.id) ? 'sel' : ''}" data-row="${esc(x.id)}"><td>${Store.edit ? refOne(x, S) : ''}</td>${cols.map(c => `<td class="${num(c)}">${refCell(k, c, x, true)}</td>`).join('')}<td>${refCard(k, x)}</td></tr>`).join('') + (Store.edit && !S.q && !S.f.size ? refNew(k, by, g, true) : '') : ''}</tbody>`; }).join('')}</table></div>`;
}
/** Телефон: название и галочки сразу, остальное — под строкой. */
function refCards(k, by, groups, S) {
  const cols = REF_SET[k], main = cols.filter(c => REF_COLS[c].main), rest = x => cols.filter(c => !REF_COLS[c].main && (c !== 'life' || RefCore.buy(Store.D, x)));
  const row = x => { const on = S.open.has(x.id), u = Refs.use.get(x.id) || 0, word = k === 'group' ? REFS.group.sub(x) : k === 'ptype' ? u ? `${u} ${plural(u, 'контрагент', 'контрагента', 'контрагентов')}` : 'контрагентов нет' : u ? opsWord(u) : 'операций нет', sub = [k === 'art' && by !== 't' && (x.t === 'in' ? 'приход' : 'расход'), k === 'art' && by !== 'g' && nameOf('group', x.g), k === 'party' && by !== 'ty' && nameOf('ptype', x.ty), k === 'project' && by !== 'p' && nameOf('party', x.p), k === 'project' && x.a && `бюджет ${fmtShort(x.a)}`, k === 'wallet' && x.acc && REFS.wallet.sub(x).split(' · ')[1], word].filter(Boolean).join(' · ');
    return `<div class="rf-row ${x.off ? 'off' : ''} ${main.length > 1 ? 'two' : ''}" data-row="${esc(x.id)}">${S.pick && Store.edit ? refOne(x, S) : ''}<button type="button" class="rf-name" id="rf-more-${esc(x.id)}" data-act="refMore" data-id="${esc(x.id)}" aria-expanded="${on}"><span><b>${esc(x.n)}</b><small>${esc(sub)}${k === 'wallet' ? ` · ${fmtShort(Refs.bal.get(x.id) || 0)}` : ''}</small></span>${ic('down')}</button><div class="rf-cks">${main.map(c => refCell(k, c, x, false)).join('')}</div>${on ? `<div class="rf-more">${rest(x).map(c => `<${REF_COLS[c].as === 'use' || REF_COLS[c].as === 'see' || REF_COLS[c].as === 'pick' ? 'div' : 'label'} class="rf-f1"><small>${refHead(k, c)}</small>${refCell(k, c, x, REF_COLS[c].as === 'pick')}</${REF_COLS[c].as === 'use' || REF_COLS[c].as === 'see' || REF_COLS[c].as === 'pick' ? 'div' : 'label'}>`).join('')}${Store.edit ? `<button type="button" class="btn" data-act="editRef" data-k="${k}" data-id="${esc(x.id)}">Карточка и удаление</button>` : ''}</div>` : ''}</div>`; };
  return groups.map(g => { const on = !S.shut.has(by + g.id); return `<div class="rf-gr">${by ? `<div class="rf-gh">${S.pick ? refAll(g, S) : ''}<button type="button" data-act="refShut" data-v="${esc(by + g.id)}" aria-expanded="${on}">${ic('down')}<b>${esc(g.n)}</b><small>${refGroupN(k, g)}</small></button></div>` : ''}${on ? g.rows.map(row).join('') + (Store.edit && !S.q && !S.f.size ? refNew(k, by, g, false) : '') : ''}</div>`; }).join('');
}

/* ── Поведение ── */
/** Недописанное поле: чужая правка с сервера перерисовывает экран, а текст под курсором остаётся. */
const refTyping = main => { const e = document.activeElement; if (!e?.id || !main.contains(e) || !e.matches('#rf input:not([type=checkbox])')) return null; const v = { id: e.id, v: e.value, a: e.selectionStart, dirty: e.value !== e.defaultValue }; Refs.mute = true; e.blur(); Refs.mute = false; return v; };
let refQT = 0;
function refBind(main, k, S, was) {
  const box = $('rf'), sc = box.querySelector('.rf-scroll');
  if (was) { const e = $(was.id); if (e) { if (was.dirty) e.value = was.v; e.focus({ preventScroll: true }); try { e.setSelectionRange(was.a, was.a); } catch {} } }
  if (sc) { sc.scrollLeft = S.left; sc.scrollTop = S.top; sc.onscroll = () => { if (sc.isConnected) { S.left = sc.scrollLeft; S.top = sc.scrollTop; } }; refSizes(sc, k); }
  $('rf-q').oninput = e => { S.q = e.target.value; clearTimeout(refQT); refQT = setTimeout(() => { if (page === 'refs') refresh(); }, 200); };
  box.onkeydown = e => { const t = e.target; if (e.key === 'Enter' && t.dataset.g !== undefined && t.matches('input')) { e.preventDefault(); refAdd(t.dataset.g); } else if (e.key === 'Enter' && t.matches('input.rf-in')) { e.preventDefault(); t.blur(); } else if (e.key === 'Escape' && t.matches('input.rf-in') && t.value !== t.defaultValue) { e.preventDefault(); t.value = t.defaultValue; } };
  box.onchange = e => {
    const t = e.target, d = t.dataset; if (Refs.mute) return;
    if (t.id === 'rf-by') { Grid.keep('ref-' + k, { by: t.value }); return refresh(); }
    if (d.sel) { if (t.checked) S.sel.add(d.sel); else S.sel.delete(d.sel); return refSelDraw(k, S); }
    if (d.all !== undefined) { const g = [...t.closest('tbody, .rf-gr').querySelectorAll('[data-sel]')].map(q => q.dataset.sel), l = g.length ? g : RefCore.table(Store.D, k, { by: refBy(k), q: S.q, f: [...S.f], use: Refs.use }).find(q => q.id === d.all)?.rows.map(x => x.id) || []; for (const id of l) if (t.checked) S.sel.add(id); else S.sel.delete(id); return refSelDraw(k, S); }
    if (d.c) refEdit(k, d.id, d.c, t);
  };
}
/** Отметки меняются без перерисовки таблицы: прокрутка и фокус на месте. */
function refSelDraw(k, S) {
  for (const e of document.querySelectorAll('#rf [data-sel]')) { e.checked = S.sel.has(e.dataset.sel); e.closest('tr')?.classList.toggle('sel', e.checked); }
  for (const e of document.querySelectorAll('#rf [data-all]')) { const l = [...e.closest('tbody, .rf-gr').querySelectorAll('[data-sel]')]; if (l.length) e.checked = l.every(q => q.checked); } drawFab();
}
/** Отмеченные строки, которые ещё есть. */
const refSel = k => [...refState(k).sel].map(id => Store.D[k].get(id)).filter(Boolean);
function refSizes(sc, k) {
  sc.onpointerdown = e => {
    const h = e.target.closest('.rz'); if (!h || e.button) return; e.preventDefault(); const c = h.dataset.rz, col = sc.querySelector(`col[data-w="${c}"]`), t = sc.querySelector('table'), x0 = e.clientX, w0 = parseFloat(col.style.width), all = parseFloat(t.style.width); let v = w0; h.setPointerCapture(e.pointerId);
    h.onpointermove = m => { v = Math.max(56, Math.min(600, Math.round(w0 + m.clientX - x0))); col.style.width = v + 'px'; t.style.width = all + v - w0 + 'px'; };
    h.onpointerup = h.onpointercancel = () => { h.onpointermove = h.onpointerup = h.onpointercancel = null; if (v !== w0) Grid.keep('ref-' + k, { w: { ...Grid.look('ref-' + k).w, [c]: v } }); };
  };
  sc.ondblclick = e => { const h = e.target.closest('.rz'); if (!h) return; const w = { ...Grid.look('ref-' + k).w }; delete w[h.dataset.rz]; Grid.keep('ref-' + k, { w }); refresh(); };
}
/** Правка одной ячейки. */
function refEdit(k, id, c, t) {
  const x = Store.D[k].get(id); if (!x) return refresh(); const no = m => { toast(m); refresh(); }, v = t.value.trim();
  if (t.type === 'checkbox') return refSave(k, [x], { [c]: t.checked ? 1 : 0 });
  if (v === '+') { t.value = x[c] || ''; return editRef(RefCore.LINKS[c][0], null, null, n => refSave(k, [x], { [c]: n })); }
  if (c === 'open' || c === 'a') { const a = readSum(v.replace(/^[-−]/, '')); if (a === null || c === 'a' && /^[-−]/.test(v)) return no(c === 'a' ? 'Бюджет не читается' : 'Начальный остаток не читается'); return refSave(k, [x], { [c]: /^[-−]/.test(v) ? -a : a }); }
  return refSave(k, [x], { [c]: c === 'life' ? +v : c === 'acc' ? v.replace(/\s/g, '') : v });
}
/** Чистая прибыль за всё время: сказать, на сколько её поменяла правка. */
const refNet = () => CoCore.profit(Store.D, now()).V.net[''] || 0;
const refDelta = (k, was) => { if (was === null) return ''; const d = Math.round((refNet() - was) / 100) * 100; return d ? `. Чистая прибыль за всё время ${d > 0 ? 'больше' : 'меньше'} на ${fmtShort(Math.abs(d))} ${cur()}` : ''; };
/** Записать правку p у всех строк list одной пачкой. → true, если вышло. Не вышло — на экране снова прежнее. */
async function refSave(k, list, p) {
  const D = Store.D, items = [], back = [];
  for (const x of list) {
    const was = clean(x), o = RefCore.patch(D, k, x, p), d = clean(o); if (JSON.stringify(Object.entries(was).sort()) === JSON.stringify(Object.entries(d).sort())) continue;
    const no = RefCore.bad(D, k, o, x.id, Refs.use.get(x.id) || (k === 'wallet' || k === 'art' ? RefCore.used(D, k).get(x.id) : 0)); if (no) { toast(list.length > 1 ? `«${x.n}»: ${no.toLowerCase()}` : no); refresh(); return false; }
    items.push({ k, i: x.id, r: x.r, d }); back.push({ k, i: x.id, d: was });
  }
  if (!items.length) { if (list.length > 1) toast('Менять нечего: у отмеченных уже так'); else refresh(); return false; }
  const was = k === 'art' || k === 'group' ? refNet() : null, n = items.length, ok = await busy(() => Store.save(items, ''), 'Записываем…'); if (!ok) { refresh(); return false; }
  toast(`${list.length > 1 ? `Изменено: ${n} ${plural(n, 'строка', 'строки', 'строк')}` : 'Сохранено'}${refDelta(k, was)}`, 'Отменить', () => put(back, 'Отменено', 'Отмена')); return true;
}
async function refAdd(gid) {
  const k = Refs.k, e = $('rf-new-' + gid); if (!e) return; const n = e.value.trim(); if (!n) { toast('Впишите название'); return e.focus(); }
  const by = refBy(k), g = RefCore.table(Store.D, k, { by }).find(q => q.id === gid), d = { ...(k === 'art' ? { t: 'out' } : k === 'wallet' ? { cur: Store.D.base } : {}), ...g?.set, n }, no = RefCore.bad(Store.D, k, d); if (no) { toast(no); return e.focus(); }
  const i = FinCore.newId(), ok = await busy(() => Store.save([{ k, i, d: clean(d) }], ''), 'Записываем…'); if (!ok) return; const q = $('rf-new-' + gid); if (q) { q.value = ''; q.focus({ preventScroll: true }); }
  toast('Добавлено', 'Отменить', () => put([{ k, i, d: null }], 'Отменено', 'Отмена'));
}
Acts.refAdd = d => refAdd(d.g);
Acts.refPick = ({ id }) => { const k = Refs.k, x = Store.D[k].get(id); if (x) openPicker({ title: 'Заказчик', groups: listOf('party', x.p), sel: x.p, none: 'Без заказчика', onPick: v => refSave(k, [x], { p: v }), onNew: n => n ? quickNew('party', n, {}, v => refSave(k, [x], { p: v })) : editRef('party', null, null, v => refSave(k, [x], { p: v })) }); };
Acts.refTab = d => { Refs.k = pageArg = d.v; refresh(); $('main').scrollTop = 0; document.querySelector(`[data-act=refTab][data-v=${d.v}]`)?.scrollIntoView({ block: 'nearest', inline: 'center' }); };
Acts.refFilter = d => { const f = refState(Refs.k).f; if (!f.delete(d.v)) f.add(d.v); crossAgain(`[data-act=refFilter][data-v=${d.v}]`); };
Acts.refSort = d => { const S = refState(Refs.k), s = S.sort; S.sort = s?.k !== d.v ? { k: d.v, d: 1 } : s.d > 0 ? { k: d.v, d: -1 } : null; crossAgain(`[data-act=refSort][data-v=${d.v}]`); };
Acts.refShut = d => { const s = refState(Refs.k).shut; if (!s.delete(d.v)) s.add(d.v); crossAgain(`[data-act=refShut][data-v="${CSS.escape(d.v)}"]`); };
Acts.refFold = () => { const k = Refs.k, S = refState(k), by = refBy(k), l = RefCore.table(Store.D, k, { by, q: S.q, f: [...S.f] }).map(g => by + g.id); if (l.every(g => S.shut.has(g))) S.shut.clear(); else for (const g of l) S.shut.add(g); crossAgain('[data-act=refFold]'); };
Acts.refMore = d => { const s = refState(Refs.k).open; if (!s.delete(d.id)) s.add(d.id); refresh(); };
Acts.refPickOn = () => { const S = refState(Refs.k); S.pick = !S.pick; if (!S.pick) S.sel.clear(); crossAgain('[data-act=refPickOn]'); };
Acts.refNone = () => { const S = refState(Refs.k); S.sel.clear(); refSelDraw(Refs.k, S); };
/** Число в строке: операции по ней, а у видов — их статьи или контрагенты. */
Acts.refOps = ({ id }) => { const k = Refs.k; if (k === 'group' || k === 'ptype') { const to = k === 'group' ? 'art' : 'party', S = refState(to); Grid.keep('ref-' + to, { by: k === 'group' ? 'g' : 'ty' }); S.q = ''; S.f.clear(); for (const g of [...Store.D[k].keys(), '']) S.shut.add((k === 'group' ? 'g' : 'ty') + g); S.shut.delete((k === 'group' ? 'g' : 'ty') + id); return Acts.refTab({ v: to }); } Acts.opsBy({ [{ art: 'art', party: 'p', project: 'pr', wallet: 'w' }[k]]: id }); };
/** Одна правка для всех отмеченных: меняется только то, что выбрали. */
Acts.refMany = () => {
  const k = Refs.k, list = refSel(k); if (!list.length) return; const D = Store.D, ts = new Set(list.map(x => x.t)), t = ts.size === 1 ? list[0].t : '', yes = [['1', 'Да'], ['0', 'Нет']], F = [];
  const add = (c, n, opts, hint) => F.push(`<label>${n}<select data-m="${c}"><option value="*">Не менять</option>${opts.map(([v, q]) => `<option value="${esc(v)}">${esc(q)}</option>`).join('')}</select>${hint ? `<small class="hint">${hint}</small>` : ''}</label>`), links = f => [['', RefCore.LINKS[f][1]], ...visible(RefCore.LINKS[f][0]).map(v => [v.id, v.n])];
  if (k === 'art') { add('g', 'Вид операций', links('g')); add('np', 'Не считать в прибыли', yes); add('inv', 'Это вложения', yes); if (t) add('pl', 'Строка ОПУ', [['', 'По названию'], ...Object.entries(CoCore.PL[t])], 'Для статей, которые считаются в прибыли'); add('cf', 'Раздел ОДДС', [['', 'По названию'], ...Object.entries(PlanCore.FLOWS)]); if (list.some(x => RefCore.buy(D, x))) add('life', 'Срок службы', [['0', 'Обычный'], ...[12, 24, 36, 60, 84, 120].map(n => [String(n), lifeText(n)])], 'Только у крупных покупок'); }
  if (k === 'party') add('ty', 'Вид', links('ty')); if (k === 'project') add('p', 'Заказчик', links('p')); add('off', 'Скрыть', yes);
  const s = openSheet({ title: `Изменить: ${list.length} ${plural(list.length, 'строка', 'строки', 'строк')}`, cls: 'nar', focus: 'select', body: `<div class="form" id="rf-m"><p class="hint">${list.slice(0, 4).map(x => esc(x.n)).join(', ')}${list.length > 4 ? ` и ещё ${list.length - 4}` : ''}</p>${F.join('')}</div>`, foot: '<button type="button" class="btn main" id="rf-ok">Изменить</button>' });
  s.$('#rf-ok').onclick = async () => {
    const p = {}; for (const e of s.el.querySelectorAll('[data-m]')) if (e.value !== '*') p[e.dataset.m] = ['np', 'inv', 'off', 'life'].includes(e.dataset.m) ? +e.value : e.value;
    if (!Object.keys(p).length) return toast('Выберите, что изменить'); if (p.inv === 1 && p.np === 0) return toast('Вложения в прибыли не считаются: выберите что-то одно'); if (await refSave(k, list, p)) { s.close(); refState(k).sel.clear(); refresh(); }
  };
};
Acts.seed = () => put(CoCore.seed().filter(x => x.k !== 'wallet' || !Store.D.wallet.size), 'Справочники заполнены', '');
refWide.addEventListener('change', () => { if (page === 'refs') refresh(); });
