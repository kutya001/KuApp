'use strict';
/* Окна записи и правки: операция, строка справочника, постоянный платёж, курс. */
const now = () => FinCore.today();
/** Поле-кнопка, которая открывает список. */
const pickBtn = (k, label, text, none) => `<div class="fld"><span class="lbl" id="l-${k}">${label}</span><button type="button" class="field-btn ${text ? '' : 'none'}" data-pick="${k}" aria-labelledby="l-${k} v-${k}"><span id="v-${k}">${esc(text || none)}</span>${ic('down')}</button></div>`;
const listOf = (k, sel) => [{ head: null, list: visible(k, sel) }];
/** Статьи нужного вида, разложенные по видам операций. */
function artGroups(t, sel) {
  const arts = visible('art', sel).filter(a => a.t === t), known = visible('group').filter(g => arts.some(a => a.g === g.id)), rest = arts.filter(a => !known.some(g => g.id === a.g));
  return [...known.map(g => ({ head: { n: g.n }, list: arts.filter(a => a.g === g.id) })), ...(rest.length ? [{ head: known.length ? { n: 'Без вида' } : null, list: rest }] : [])];
}
/** Номер новой строки один на все попытки: связь оборвалась после записи — повтор не заведёт вторую. */
const quickIds = new Map();
/** Завести строку справочника прямо из записи. */
async function quickNew(k, n, more, done) {
  if (!n) return editRef(k, null, more, done); const same = [...Store.D[k].values()].find(x => CoCore.low(x.n) === CoCore.low(n) && (!more?.t || x.t === more.t)); if (same) return done(same.id);
  const key = [Store.id, k, more?.t || '', CoCore.low(n)].join('|'), i = quickIds.get(key) || FinCore.newId(); quickIds.set(key, i);
  if (await put([{ k, i, d: { n, ...more } }], '', '')) { done(i); toast(`Добавлено: ${n}`); }
}
const sumText = a => a ? fmtShort(a).replace(/\u00a0/g, ' ') : '';
/** Сумма из поля: можно складывать через «+». null — не читается. */
const readSum = s => { let r = 0; for (const p of String(s).split('+')) { const a = p.trim() ? FinCore.parseMoney(p) : 0; if (a === null || a === undefined || a < 0) return null; r += a; } return r; };

/* ── Операция: просмотр ── */
Acts.openOp = ({ id }) => {
  const x = Store.D.op.get(id); if (!x) return; const base = Store.D.base, c = CoCore.curOf(Store.D, x.w), v = CoCore.val(Store.D, x), row = (n, s) => s ? `<div><dt>${n}</dt><dd>${s}</dd></div>` : '', art = Store.D.art.get(x.art);
  const s = openSheet({ title: x.tech ? 'Техническая сумма банка' : CoCore.TYPES[x.t], cls: 'view nar', body: `<div class="big">${amount(x)}${c === base ? ' <small>' + esc(cur()) + '</small>' : ''}</div><p class="hint usd">${esc([c !== base && v ? `${fmtShort(v)} ${cur()} по курсу` : '', c === 'USD' ? '' : usd(v, x.d)].filter(Boolean).join(' · '))}</p><p class="what">${esc(opName(x))}</p>
    <dl class="facts">${row('Дата оплаты', dateRu(x.d))}${x.t === 'move' ? row('Откуда', esc(nameOf('wallet', x.w))) + row('Куда', esc(nameOf('wallet', x.w2))) : row('Кошелёк', esc(nameOf('wallet', x.w))) + (x.tech ? '' : row('Месяц начисления', monthName(x.m)) + row('Вид операции', esc(nameOf('group', art?.g))) + row('В прибыли', art?.np ? 'не участвует' : 'участвует'))}${row(art?.inv ? 'Инвестор' : 'Контрагент', esc(nameOf('party', x.p)))}${row('Проект', esc(nameOf('project', x.pr)))}${row('Постоянный платёж', esc(nameOf('repeat', x.rep)))}${row('Примечание', esc(x.n))}${x.link ? row('Документ', `<a class="link act" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Открыть</a>`) : ''}${x.src ? row('В выписке', esc(x.who || '—')) + row('Описание банка', esc(x.det)) + row('Время', x.at ? dateRu(x.at.slice(0, 10)) + ' ' + x.at.slice(11, 16) : '') : ''}</dl>
    ${x.t === 'move' && x.src?.length === 1 ? '<p class="hint">Вторая сторона перевода присоединится сама, когда загрузите выписку второго счёта.</p>' : ''}${x.tech ? '<p class="hint">Меняет остаток, но не считается ни доходом, ни расходом.</p>' : ''}
    <button type="button" class="link act" data-act="rowLog" data-k="op" data-id="${esc(id)}">Кто и когда менял</button>`,
    foot: Store.edit ? `<button type="button" class="btn danger" aria-label="Удалить" id="v-del">${ic('trash')}</button><button type="button" class="btn" id="v-copy">Повторить</button><button type="button" class="btn main" id="v-edit">Изменить</button>` : '' });
  if (!Store.edit) return;
  s.$('#v-edit').onclick = () => { s.close(); opForm(x); };
  s.$('#v-copy').onclick = () => { s.close(); const { id: _, r, src, who, det, at, rep, per, tech, ...y } = x; opForm({ ...y, d: now(), m: now().slice(0, 7) }, true); };
  s.$('#v-del').onclick = async () => { if (!await KuArcade.confirm(x.src ? 'Запись пришла из выписки. Если загрузить выписку снова, она вернётся.' : 'Запись можно будет вернуть в «Истории».', { title: 'Удалить операцию?', ok: 'Удалить', danger: true })) return; const d = clean(x); if (await put([{ k: 'op', i: x.id, r: x.r, d: null }], 'Операция удалена', '', () => [{ k: 'op', i: x.id, d }])) s.close(); };
};
Acts.newOp = d => opForm({ t: d.t || 'out', d: now(), m: now().slice(0, 7) }, true);

/* ── Операция: запись ── */
function opForm(x, fresh = !x.id, done) {
  const last = [...Store.D.ops].reverse().find(o => o.t === x.t)?.w, F = { ...x, w: x.w || (Store.D.wallet.get(last)?.off ? '' : last) || visible('wallet')[0]?.id || '' }; let mTouched = !fresh || x.m && x.m !== x.d.slice(0, 7), before = '';
  const i = x.id || FinCore.newId();
  if (!Store.D.wallet.size) return toast('Сначала заведите кошелёк', 'Добавить', () => editRef('wallet'));
  const s = openSheet({ title: fresh ? 'Новая операция' : 'Правка операции', cls: 'nar', focus: '#f-sum', guard: async () => state() === before || KuArcade.confirm('Введённое не сохранится.', { title: 'Закрыть без записи?', ok: 'Закрыть', cancel: 'Продолжить' }),
    body: '<div id="f-type"></div><div class="form" id="f" style="margin-top:12px"></div>', foot: `<button type="button" class="btn main" id="f-ok">${fresh ? 'Записать' : 'Сохранить'}</button>` });
  const state = () => { read(); const { m, ...o } = F; return JSON.stringify([m, clean(o), s.$('#f-sum')?.value]); }, val = k => s.$('#f-' + k)?.value ?? '';
  const read = () => { if (!s.$('#f-sum')) return; F.sum = val('sum'); F.sum2 = val('sum2'); F.d = val('d'); if (s.$('#f-m')) { F.m = val('m') || F.m; F.n = val('n').trim(); } else F.n = val('n').trim(); F.link = val('link').trim(); if (s.$('#f-tech')) F.tech = s.$('#f-tech').checked ? 1 : 0; };
  function draw() {
    const mv = F.t === 'move', c = CoCore.curOf(Store.D, F.w), c2 = CoCore.curOf(Store.D, F.w2), two = mv && F.w2 && c !== c2, art = Store.D.art.get(F.art), months = []; for (let i = 2; i > -30; i--) months.push(FinCore.addMonths(now().slice(0, 7), i)); if (!months.includes(F.m)) months.push(F.m);
    s.$('#f-type').innerHTML = F.src?.length === 2 ? '' : seg('fType', [['out', 'Расход'], ['in', 'Приход'], ['move', 'Перевод']], F.t, 'Вид операции');
    s.$('#f').innerHTML = `<label>${two ? 'Ушло' : 'Сумма'}, ${esc(sign(c))}<input id="f-sum" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="40" value="${esc(F.sum ?? sumText(F.a))}"></label>${two ? `<label>Пришло, ${esc(sign(c2))}<input id="f-sum2" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="40" value="${esc(F.sum2 || sumText(F.a2))}"></label>` : ''}
      ${mv ? `<div class="form-2">${pickBtn('w', 'Откуда', nameOf('wallet', F.w), 'Выберите')}${pickBtn('w2', 'Куда', nameOf('wallet', F.w2), 'Выберите')}</div>` : pickBtn('w', F.t === 'in' ? 'В кошелёк' : 'Из кошелька', nameOf('wallet', F.w), 'Выберите')}
      ${mv ? '' : pickBtn('art', 'Статья', nameOf('art', F.art), 'Без статьи')}
      <div class="pair"><label>Дата оплаты<input type="date" id="f-d" value="${esc(F.d)}"></label>${mv ? '' : `<label>Месяц начисления<select id="f-m">${months.map(m => `<option value="${m}" ${m === F.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>`}</div>
      ${mv ? '' : `<div class="form-2">${pickBtn('p', art?.inv ? 'Инвестор' : 'Контрагент', nameOf('party', F.p), 'Не указан')}${pickBtn('pr', 'Проект', nameOf('project', F.pr), 'Без проекта')}</div>`}
      <label>Примечание<textarea id="f-n" maxlength="500" rows="2">${esc(F.n || '')}</textarea></label>
      <details ${F.link || F.rep || F.tech ? 'open' : ''}><summary>Ещё</summary><div class="form">${F.t === 'out' && Store.D.repeat.size ? pickBtn('rep', 'Это постоянный платёж', F.rep ? `${nameOf('repeat', F.rep)}, ${monthName(F.per || F.d.slice(0, 7)).toLowerCase()}` : '', 'Определится само') : ''}<label>Ссылка на документ<input id="f-link" type="url" inputmode="url" maxlength="500" placeholder="https://…" value="${esc(F.link || '')}"></label>${mv ? '' : `<label class="check"><input type="checkbox" id="f-tech" ${F.tech ? 'checked' : ''}><span>Техническая сумма банка<small>меняет остаток, но не доход и не расход</small></span></label>`}</div></details>
      ${F.src ? `<p class="hint">Из выписки: ${esc([F.who, F.det].filter(Boolean).join('. '))}</p>` : ''}`;
    s.$('#f-d').onchange = () => { const v = val('d'); if (v && !mTouched && s.$('#f-m')) { F.m = v.slice(0, 7); if ([...s.$('#f-m').options].some(o => o.value === F.m)) s.$('#f-m').value = F.m; else { read(); F.m = v.slice(0, 7); draw(); } } };
    if (s.$('#f-m')) s.$('#f-m').onchange = () => { mTouched = true; };
  }
  s.el.addEventListener('click', e => {
    const t = e.target.closest('[data-act=fType]'), b = e.target.closest('[data-pick]');
    if (t) { e.stopPropagation(); read(); if (t.dataset.v === F.t) return; F.t = t.dataset.v; F.art = ''; if (F.t !== 'move') F.w2 = F.a2 = F.sum2 = ''; else F.tech = 0; if (F.t !== 'out') F.rep = F.per = ''; draw(); return; }
    if (!b) return; read(); const k = b.dataset.pick, set = v => { F[k] = v; draw(); s.$(`[data-pick="${k}"]`)?.focus({ preventScroll: true }); };
    if (k === 'art') openPicker({ title: 'Статья', groups: artGroups(F.t, F.art), sel: F.art, none: 'Без статьи', onPick: set, onNew: n => quickNew('art', n, { t: F.t }, set) });
    else if (k === 'w' || k === 'w2') openPicker({ title: 'Кошелёк', groups: listOf('wallet', F[k]), sel: F[k], onPick: set, onNew: () => editRef('wallet', null, null, set) });
    else if (k === 'p') openPicker({ title: 'Контрагент', groups: listOf('party', F.p), sel: F.p, none: 'Не указан', onPick: set, onNew: n => quickNew('party', n, {}, set) });
    else if (k === 'pr') openPicker({ title: 'Проект', groups: listOf('project', F.pr), sel: F.pr, none: 'Без проекта', onPick: set, onNew: n => quickNew('project', n, {}, set) });
    else if (k === 'rep') openPicker({ title: 'Постоянный платёж', groups: listOf('repeat', F.rep), sel: F.rep, none: 'Определится само', onPick: id => { F.per = ''; set(id); if (id) perChoice(id); } });
  }, true);
  /** За какой месяц этот платёж: предлагаем неоплаченные. */
  const perChoice = id => { const r = Store.D.repeat.get(id), at = F.d.slice(0, 7), l = CoCore.span(FinCore.addMonths(at, -6), FinCore.addMonths(at, 3)).filter(m => CoCore.isDue(r, m) && !CoCore.paid(Store.D, r, m)); if (l.length < 2) { F.per = l[0] || at; return draw(); } openPicker({ title: 'За какой месяц?', groups: [{ head: null, list: l.map(m => ({ id: m, n: monthName(m) })) }], sel: at, onPick: m => { F.per = m; draw(); } }); };
  draw(); before = state();
  s.$('#f-ok').onclick = async () => {
    read(); const a = readSum(F.sum), c = CoCore.curOf(Store.D, F.w), two = F.t === 'move' && c !== CoCore.curOf(Store.D, F.w2), b = two ? readSum(F.sum2) : 0, bad = (t, q) => { toast(t); s.$(q)?.focus(); };
    if (!a) return bad(a === null ? 'Сумма не читается' : 'Впишите сумму', '#f-sum'); if (!FinCore.isDate(F.d)) return bad('Проверьте дату', '#f-d'); if (!F.w) return bad('Выберите кошелёк', '[data-pick=w]');
    if (F.t === 'move' && (!F.w2 || F.w2 === F.w)) return bad('Выберите, куда переводите', '[data-pick=w2]'); if (two && !b) return bad('Впишите, сколько пришло', '#f-sum2'); if (F.link && !/^https?:\/\//i.test(F.link)) return bad('Ссылка должна начинаться с https://', '#f-link');
    const { sum, sum2, ...o } = F, d = clean({ ...o, a, a2: two ? b : 0, m: F.t === 'move' || F.tech ? F.d.slice(0, 7) : F.m, ...(F.t === 'move' ? { art: '', p: '', pr: '', w2: F.w2 } : { w2: '' }), ...(F.tech ? { art: '', rep: '', per: '' } : {}), ...(F.rep && F.t === 'out' ? { per: F.per || F.d.slice(0, 7) } : { rep: '', per: '' }) });
    const was = x.id && clean(x);
    if (await put([{ k: 'op', i, d, ...(x.id ? { r: x.r } : {}) }], fresh ? 'Записано' : 'Сохранено', '', () => [{ k: 'op', i, d: was || null }])) { before = state(); s.close(); done?.(i); }
  };
}

/* ── Справочники ── */
const REFS = {
  wallet: { n: 'Кошельки', one: 'Кошелёк', ic: 'wallet', uses: x => x.w, sub: x => [sign(x.cur), x.acc && (x.acc === 'finik' ? 'Finik' : 'счёт …' + x.acc.slice(-4))].filter(Boolean).join(' · ') },
  art: { n: 'Статьи', one: 'Статья', ic: 'tag', sub: x => [x.t === 'in' ? 'приход' : 'расход', nameOf('group', x.g), x.inv ? 'вложения' : x.np ? 'не в прибыли' : ''].filter(Boolean).join(' · ') },
  group: { n: 'Виды операций', one: 'Вид операций', ic: 'layers', sub: x => { const n = [...Store.D.art.values()].filter(a => a.g === x.id).length; return n ? `${n} ${plural(n, 'статья', 'статьи', 'статей')}` : 'статей нет'; } },
  party: { n: 'Контрагенты', one: 'Контрагент', ic: 'people', sub: x => nameOf('ptype', x.ty) },
  ptype: { n: 'Виды контрагентов', one: 'Вид контрагентов', ic: 'people', sub: () => '' },
  project: { n: 'Проекты', one: 'Проект', ic: 'goal', sub: x => [nameOf('party', x.p), x.a && 'бюджет ' + fmtShort(x.a) + ' ' + cur()].filter(Boolean).join(' · ') }
};
function editRef(k, x, more, done) {
  if (k === 'repeat') return editRepeat(x, done); const R = REFS[k], i = x?.id || FinCore.newId(), F = { ...(k === 'wallet' ? { cur: Store.D.base } : k === 'art' ? { t: 'out' } : {}), ...more, ...x };
  const s = openSheet({ title: x ? R.one : `${R.one}: добавить`, cls: 'nar', focus: '#r-n', guard: () => unsaved(() => { read(); return F; }, before), body: '<div class="form" id="r"></div>', foot: `${x ? `<button type="button" class="btn danger" aria-label="Удалить" id="r-del">${ic('trash')}</button>` : ''}<button type="button" class="btn main" id="r-ok">${x ? 'Сохранить' : 'Добавить'}</button>` });
  const check = (id, text, sub, on) => `<label class="check"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${text}<small>${sub}</small></span></label>`, q = i => s.$('#r-' + i);
  const read = () => { if (!q('n')) return; F.n = q('n').value.trim(); if (q('cur')) F.cur = q('cur').value; if (q('open')) F.sum = q('open').value; if (q('acc')) F.acc = q('acc').value.replace(/\s/g, ''); if (q('t')) F.t = q('t').value; if (q('np')) { F.inv = q('inv').checked ? 1 : 0; F.np = q('np').checked || F.inv ? 1 : 0; } if (q('a')) F.sum = q('a').value; if (q('note')) F.det = q('note').value.trim(); if (q('off')) F.off = q('off').checked ? 1 : 0; };
  const draw = () => {
    const used = x && Store.D.ops.some(o => o[k === 'wallet' ? 'w' : k] === x.id || k === 'wallet' && o.w2 === x.id);
    s.$('#r').innerHTML = `<label>Название<input id="r-n" maxlength="200" autocomplete="off" value="${esc(F.n || '')}"></label>` + (k === 'wallet' ? `<div class="pair"><label>Валюта<select id="r-cur" ${used ? 'disabled' : ''}>${Object.keys(CoCore.CUR).map(c => `<option value="${c}" ${c === F.cur ? 'selected' : ''}>${c}${sign(c) === c ? '' : ', ' + sign(c)}</option>`).join('')}</select></label><label>Начальный остаток<input id="r-open" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.sum ?? (F.open ? (F.open < 0 ? '-' : '') + sumText(Math.abs(F.open)) : ''))}"></label></div><label>Номер счёта — по нему узнаются выписки<input id="r-acc" autocomplete="off" maxlength="40" placeholder="16 цифр, для Finik — слово finik" value="${esc(F.acc || '')}"></label>` : '')
      + (k === 'art' ? `<label>Что это<select id="r-t" ${used ? 'disabled' : ''}><option value="out" ${F.t === 'out' ? 'selected' : ''}>Расход</option><option value="in" ${F.t === 'in' ? 'selected' : ''}>Приход</option></select></label>${pickBtn('g', 'Вид операций', nameOf('group', F.g), 'Без вида')}${check('r-np', 'Не считать в прибыли', 'вложения, займы, крупные покупки', F.np)}${check('r-inv', 'Это вложения', 'попадёт в отчёт «Вложения»: кто, когда и сколько', F.inv)}` : '')
      + (k === 'party' ? pickBtn('ty', 'Вид', nameOf('ptype', F.ty), 'Не указан') : '')
      + (k === 'project' ? `${pickBtn('p', 'Заказчик', nameOf('party', F.p), 'Не указан')}<label>Бюджет, ${esc(cur())} — для справки<input id="r-a" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.sum ?? sumText(F.a))}"></label>` : '')
      + (k === 'party' || k === 'project' ? `<label>Заметка<textarea id="r-note" maxlength="700" rows="2">${esc(F.det || '')}</textarea></label>` : '') + (x ? check('r-off', 'Скрыть', 'не предлагать в новых записях, старые останутся', F.off) : '');
  };
  s.el.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; read(); const f = b.dataset.pick, K = { g: 'group', ty: 'ptype', p: 'party' }[f], set = v => { F[f] = v; draw(); }; openPicker({ title: REFS[K].one, groups: listOf(K, F[f]), sel: F[f], none: 'Не указано', onPick: set, onNew: n => n ? quickNew(K, n, {}, set) : editRef(K, null, null, set) }); });
  draw(); read(); const before = JSON.stringify(clean(F));
  s.$('#r-ok').onclick = async () => {
    read(); if (!F.n) { toast('Впишите название'); return q('n').focus(); }
    const { sum, ...o } = F, d = { ...o }; if (k === 'wallet') { const t = String(sum ?? '').trim(), a = readSum(t.replace(/^[-−]/, '')); if (a === null) { toast('Начальный остаток не читается'); return q('open').focus(); } d.open = /^[-−]/.test(t) ? -a : a; if (d.acc && [...Store.D.wallet.values()].some(w => w.acc === d.acc && w.id !== x?.id)) return toast('Этот счёт уже есть у другого кошелька'); }
    if (k === 'project') { d.a = readSum(sum ?? ''); if (d.a === null) { toast('Бюджет не читается'); return q('a').focus(); } }
    if ([...Store.D[k].values()].some(y => y.id !== x?.id && CoCore.low(y.n) === CoCore.low(d.n) && (k !== 'art' || y.t === d.t))) return toast('Такое название уже есть');
    if (await put([{ k, i, d: clean(d), ...(x ? { r: x.r } : {}) }], x ? 'Сохранено' : 'Добавлено', '')) { s.close(); done?.(i); }
  };
  if (x) s.$('#r-del').onclick = async () => { if (await KuArcade.confirm('Удалить можно, только если записей с ней нет. Иначе её можно скрыть.', { title: `Удалить «${x.n}»?`, ok: 'Удалить', danger: true }) && await put([{ k, i: x.id, r: x.r, d: null }], 'Удалено', '')) s.close(); };
}
Acts.editRef = ({ k, id }) => Store.edit && editRef(k, id ? Store.D[k].get(id) : null);

/* ── Постоянный платёж ── */
function editRepeat(x, done) {
  const last = Store.D.ops.findLast?.(o => o.t === 'out')?.w, F = { day: 1, ev: 1, m: now().slice(0, 7), w: last || visible('wallet')[0]?.id || '', ...x };
  const i = x?.id || FinCore.newId(); if (!Store.D.wallet.size) return toast('Сначала заведите кошелёк');
  const s = openSheet({ title: x?.id ? 'Постоянный платёж' : 'Новый постоянный платёж', cls: 'nar', focus: '#p-n', guard: () => unsaved(() => { read(); return F; }, before), body: '<div class="form" id="p"></div>', foot: `${x?.id ? `<button type="button" class="btn danger" aria-label="Удалить" id="p-del">${ic('trash')}</button>` : ''}<button type="button" class="btn main" id="p-ok">${x?.id ? 'Сохранить' : 'Добавить'}</button>` }), q = i => s.$('#p-' + i);
  const read = () => { if (q('n')) Object.assign(F, { n: q('n').value.trim(), sum: q('a').value, day: +q('day').value, ev: +q('ev').value, m: q('m').value, quiet: q('bell').checked ? 0 : 1, off: q('off')?.checked ? 1 : 0 }); };
  const draw = () => {
    const c = CoCore.curOf(Store.D, F.w), months = []; for (let i = 3; i > -24; i--) months.push(FinCore.addMonths(now().slice(0, 7), i)); if (!months.includes(F.m)) months.push(F.m);
    s.$('#p').innerHTML = `<label>За что<input id="p-n" maxlength="200" autocomplete="off" placeholder="Например, аренда офиса" value="${esc(F.n || '')}"></label><label>Сумма, ${esc(sign(c))}<input id="p-a" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.sum ?? sumText(F.a))}"></label>
      <div class="form-2">${pickBtn('p', 'Кому', nameOf('party', F.p), 'Не указан')}${pickBtn('art', 'Статья', nameOf('art', F.art), 'Любая')}</div>${pickBtn('w', 'Из кошелька', nameOf('wallet', F.w), 'Выберите')}
      <div class="pair"><label>Как часто<select id="p-ev">${Object.entries(CoCore.EVERY).map(([v, n]) => `<option value="${v}" ${+v === F.ev ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>День месяца<select id="p-day">${Array.from({ length: 31 }, (_, i) => `<option ${i + 1 === F.day ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label></div>
      <label>Начиная с<select id="p-m">${months.map(m => `<option value="${m}" ${m === F.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="p-bell" ${F.quiet ? '' : 'checked'}><span>Напоминать в Telegram<small>в 9 утра в день оплаты, если ещё не оплачено</small></span></label>${x?.id ? `<label class="check"><input type="checkbox" id="p-off" ${F.off ? 'checked' : ''}><span>Больше не платим<small>останется в прошлых записях</small></span></label>` : ''}
      <p class="hint">Платёж отметится сам, когда появится расход этому же получателю${F.art ? ' по этой статье' : ''} в этом месяце.</p>`;
  };
  s.el.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; read(); const f = b.dataset.pick, set = v => { F[f] = v; draw(); };
    if (f === 'art') openPicker({ title: 'Статья', groups: artGroups('out', F.art), sel: F.art, none: 'Любая', onPick: set, onNew: n => quickNew('art', n, { t: 'out' }, set) }); else openPicker({ title: f === 'p' ? 'Кому' : 'Кошелёк', groups: listOf(f === 'p' ? 'party' : 'wallet', F[f]), sel: F[f], none: f === 'p' ? 'Не указан' : '', onPick: set, onNew: n => f === 'p' ? quickNew('party', n, {}, set) : editRef('wallet', null, null, set) }); });
  draw(); read(); const before = JSON.stringify(clean(F));
  s.$('#p-ok').onclick = async () => {
    read(); const a = readSum(F.sum ?? sumText(F.a)); if (!F.n) { toast('Впишите, за что платите'); return q('n').focus(); } if (!a) { toast('Впишите сумму'); return q('a').focus(); } if (!F.w) return toast('Выберите кошелёк');
    const { sum, ...o } = F; if (await put([{ k: 'repeat', i, d: clean({ ...o, a }), ...(x?.id ? { r: x.r } : {}) }], x?.id ? 'Сохранено' : 'Добавлено', '')) { s.close(); done?.(i); }
  };
  if (x?.id) s.$('#p-del').onclick = async () => { if (await KuArcade.confirm('Записи об оплате останутся.', { title: `Удалить «${x.n}»?`, ok: 'Удалить', danger: true }) && await put([{ k: 'repeat', i: x.id, r: x.r, d: null }], 'Удалено', '')) s.close(); };
}
Acts.editRepeat = ({ id }) => Store.edit && editRepeat(id ? Store.D.repeat.get(id) : null);
/** Оплатить: готовая запись, остаётся проверить сумму и дату. */
Acts.payDue = ({ id, m }) => { const r = Store.D.repeat.get(id); if (r) opForm({ t: 'out', d: now(), m, a: r.a, w: r.w, art: r.art, p: r.p, rep: id, per: m, n: '' }, true); };
Acts.skipDue = async ({ id, m }) => { const r = Store.D.repeat.get(id); if (r) await put([{ k: 'repeat', i: id, r: r.r, d: clean({ ...r, skip: [...(r.skip || []), m] }) }], `${monthName(m)} пропущен`, '', () => [{ k: 'repeat', i: id, d: clean(r) }]); };

/* ── Курс ── */
Acts.newRate = () => {
  const s = openSheet({ title: 'Курс валюты', cls: 'small', focus: '#k-v', body: `<div class="form"><div class="pair"><label>Валюта<select id="k-c">${Object.keys(CoCore.CUR).filter(c => c !== Store.D.base).map(c => `<option>${c}</option>`).join('')}</select></label><label>Дата<input type="date" id="k-d" value="${now()}"></label></div><label>Сколько ${esc(cur())} за единицу<input id="k-v" inputmode="decimal" autocomplete="off" placeholder="Например, 87,45"></label><p class="hint">Действует с этого дня до следующего курса.</p></div>`, foot: '<button type="button" class="btn main" id="k-ok">Записать</button>' });
  s.$('#k-ok').onclick = async () => { const c = s.$('#k-c').value, d = s.$('#k-d').value, v = Number(s.$('#k-v').value.replace(',', '.').replace(/\s/g, '')); if (!(v > 0) || v > 1e6) { toast('Курс не читается'); return s.$('#k-v').focus(); } if (!FinCore.isDate(d)) return toast('Проверьте дату'); if (await put([{ k: 'rate', i: `${c}:${d}`, d: { c, d, v } }], 'Курс записан', '')) s.close(); };
};
